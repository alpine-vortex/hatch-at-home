# Plan: fixes from the review of the 2026-12-14 commits

**Status: ready to build, 2026-12-15.** Written for one implementing agent (Luna). Baseline:
`origin/main` at `d0250764` (0.55.0). Two slices, one commit each, card first.

**Where this came from.** A review of the 19 commits of 2026-12-14 (`dcc45b5b` to
`d0250764`) raised eight findings. Each was then checked against the code at `d0250764`.
Two need a fix (below). Six are working as designed and need none; they are listed at the
end with the evidence, so nobody "fixes" them later.

**Rules for both slices** (AGENTS.md has the detail):

- Edit `src/card/*.js`, never the built `hatch-pet-card.js`.
- A card timer goes through the ledger (`_later`, `_hold`, `_waapi`); no bare `setTimeout`.
- No new `.pet.<cls>` animation rule, no new copy, no new option, no version bump.
- Touch only the files a slice names. If a fix seems to need another file, stop and say so.
- Commit as the repo's neutral author, with no `Co-Authored-By` line.

---

## Slice 1: a pet caught in the act gives way when something else takes it

**Commit under review:** `e9e601fe`. **Severity:** medium. **Status:** confirmed by reading.

### What is wrong

`_caught` (`src/card/card-looks.js:20`) runs for 1.65 to 3.5 s (`CAUGHT_NOTICE_MS` plus
`CAUGHT_BACK_MS`, `src/card/ui-copy.js:70`). It checks `_free(s)` once, at the start. After
that only `over()` looks again, and only at `s.scene`:

1. **The greeting still plays.** `over()` returns `done()` when a scene has started, but its
   callers carry on: the eager path runs `_animate(s, s.pet, "greethop", 1400)`, and the cool
   and shy paths still schedule `perk`. Those are `.pet.<cls>` animations on `transform`,
   played over the scene's own (the one-move-at-a-time rule in AGENTS.md).
2. **The scene's motion is undone.** `_sceneStart` (`src/card/card-actions.js:116`) does not
   know about the catch. It sets `transition: none` on the pet and the perch (line 153);
   `done()` then calls `place(0, null)`, which clears that and the pet's `translate`
   mid-scene. The scene writes `translate` again on its next frame, now eased by the pet's
   own CSS transition, for the rest of the scene.
3. **The prop stays.** The keepsake or the speck sits over the scene until the notice time.
4. **Nothing else is checked.** A pet that falls asleep, starts calling, or is taken by a
   shell mode, the status page, a link or power-on inside the window is still slid over and
   hopped or perked.

Reach: open the card 20 minutes to 2 days after this browser last saw the pet
(`CAUGHT_AWAY_MS` to `LONG_AWAY_MS`), then tap Feed (or any care) within about 3.5 s. A pet
with the plain character has no catch, so card-check's pinned pet never shows it.

### The change

In `src/card/card-looks.js`, inside `_caught`:

- Add a closure that says whether the catch may go on:
  `const live = () => s.caughtGen === gen && !s.scene && !s.asleep && !s.calling &&
  !this._owned(s) && !s.power && !s.linking && !s.screen.classList.contains("show-status");`
- Add `const end = () => this._drain(s, { group: "caught" });`. A drain stops every timer
  in the group and runs the last one's `undo`, which is `done` (so the pet is put back, the
  prop removed, `caughtUntil` zeroed). Check in `src/card/interaction-director.js`
  (`drain`, line 296) that a drain called from inside a firing timer of the same group
  behaves; `tests/js/timer_trace.js` shows how to trace it.
- Start **every** timer callback of the group with `if (!live()) return end();`: the notice
  callback, the chase's look at 500 ms, the treasure's second `rock` at 900 ms, cool's
  `perk`, and shy's `over` and `perk`.
- `over()` then needs no check of its own: drop its first line.
- `done()`: zero `s.poseUntil` when this catch set it (the doze), so an early end does not
  leave the sleepy pose held. Keep its `caughtGen` guard.

In `src/card/card-actions.js`, inside `_sceneStart`:

- Once the scene is certain to start (after the `calm()` branch, before `const held`), call
  `this._drain(s, { group: "caught" })`.
- The pet must then be at its usual place with **no transition running** before
  `s.pet.getBoundingClientRect()` is read a few lines later (the scene's geometry comes
  from it). `done()` hands the pet back to its CSS transition, so a plain drain would
  measure it mid-slide. One way: give `done` the means to snap (transition off, `translate`
  cleared, a forced reflow, then the inline transition cleared). Pick what reads cleanest;
  the result is what matters.

### Tests

`tests/js/caught_in_the_act.test.js` (its `setup()` stubs the card; add `_drain` over its
`timers` list, `_owned`, and `classList.contains` on the fake screen):

- For each greeting (eager, cool, shy): a scene starts before the notice time. After the
  whole window has run, no `greethop` or `perk` was animated, the prop is removed, the pet's
  `translate` is `""` and `caughtUntil` is 0.
- The same when the pet is asleep, and when it is calling, by the notice time.
- Shy: the pet is taken between the look away and the walk over; no `perk` follows.
- `_sceneStart` drains the group `caught` (a source assertion, as the file already does for
  `_sayQueued`).
- The four tests already in the file still pass unchanged.

Run `node --test tests/js/caught_in_the_act.test.js`, then `scripts/gate --auto`.
`tests/js/timer_rule.test.js` and `tests/js/motion_rule.test.js` must pass with no new
allowlist entry.

**Look at it once** on the bench: a `look` shot with `seenAgo` and `timers: true`
(`dev/bench/README.md`, the `look` row) for an eager and a shy pet, to see the plain catch
is unchanged.

---

## Slice 2: the evening note waits until Home Assistant has started

**Commit under review:** `074ab6b9`. **Severity:** low. **Status:** the ordering is
confirmed; the loss at start-up is the likely case, not reproduced.

### What is wrong

`_evening_note` (`custom_components/virtual_pet/coordinator.py:1974`) marks the day sent
and saves **before** it sends. The send is a background task, and `notify.send` only logs a
failure. So a note that cannot go out is not tried again that evening. This is the same
at-most-once contract as `_send_off` just above it, and it stays.

The one predictable loss is a restart of Home Assistant inside the hour before bedtime: the
pet's first tick runs during start-up, when the phones' notify services may not be
registered yet.

### The change

In `_evening_note`, return early while `self.hass.state is not CoreState.running`, before
`model.evening_of` and `model.evening_mark` are called. Nothing is marked, so the next tick
(5 minutes on, `R.TICK_MINUTES`) sends it. `CoreState` is already imported, and line 690
uses the same test for the power-on gag.

Do not add a retry, a second mark or a delivery check.

### Tests

`tests/test_evening_note.py`: with the option on and the time inside the window,

- while Home Assistant is starting, a tick sends nothing and leaves the day unmarked;
- once it is running, the next tick sends the note once, and a further tick sends nothing.

`tests/test_power_on.py:29` shows how to set the state (`hass.set_state(CoreState.starting)`).
Run `pytest tests/test_evening_note.py -q` with the main checkout's `.venv` (symlink it into
a worktree; never commit the link).

---

## Before reporting done

1. Both slices committed on one branch from `origin/main`.
2. `scripts/ci-gate` on the branch (AGENTS.md: a narrow run is for iterating only). Do not
   push to the branch while it runs: a push cancels the run. A FLAKE line is fine; a FAIL is
   yours to fix.
3. Report: the two commit ids, the gate run's link, and anything you chose differently from
   this plan, with the reason.

---

## Checked and left alone (no fix)

| Finding | Why it stays |
|---|---|
| Two pets can wake in the same 5-minute tick (`df1e71a8`) | Accepted in the commit ("about one in six" mornings) and held by `test_no_two_pets_share_their_mornings_for_long` in `tests/test_rhythm.py` (a fifth or less). The promise is "never the same pair day after day", not "never". |
| Two pets with close daily paces call in the same tick (`943c3eeb`) | Same trade-off: `test_most_pairs_of_pets_call_apart`. A wider spread breaks `balance_sim`'s bands (commit `dcc45b5b`). |
| A delayed house moment is dropped if the pet is asleep by then (`3495c895`) | Every delayed moment (`NOTICE_MOMENTS`, `src/card/ui-copy.js:541`) is flavour class in `MOMENT_CLASS`; none is kept. The comment in `_liveMoment` says to let it go. |
| The stretchy style stretches a kind or food word ("pandaaa!") (`63e3d73b`) | It is what `notify.styled`'s docstring promises: the last word ending in a, o or y. Copy, not a defect; the owner may ask for a change. |
| A signed badge or postcard URL could 404 (`0b3e21e5`, `b8c2c47e`) | Not reachable: all 30 kinds with a `species.json` have all 24 badge frames, a `content` pose at every stage and a backdrop (checked on disk, 2026-12-15). `tests/test_look.py` and `tests/test_notify.py` already loop over them. The beetle has baby art only and no `species.json`, so it cannot hatch. |
| Species play closes when the tab is hidden (`17bc5c60`) | On purpose: `_onHidden` (`src/card/card-base.js:125`) drops it itself. |

Also checked: the catch cannot start on a wandering pet, since `_free(s)` waits for
`movingUntil`, and `_wander` holds that for longer than its class is on.

## Not covered

The review did not read most of `17bc5c60` beyond the server handler, the version strings
and the load order: most of `src/card/together-controller.js`, the scene and world parts,
and that commit's changes to `src/card/card-tick.js` and `coordinator.py`. That is review
still owed, not part of this plan.
