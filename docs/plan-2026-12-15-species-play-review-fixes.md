# Plan: fixes from the review of species play (`17bc5c60`)

**Status: ready to build, 2026-12-15.** Written for Luna workers. Baseline: `origin/main` at
`0554b35b` (0.55.1). Five slices, one commit each.

**Where this came from.** The review of the 2026-12-14 commits
(`docs/plan-2026-12-15-review-fixes.md`, shipped in 0.55.1) left most of `17bc5c60`
unread. A Sol review then read `together-controller.js`, `card-together.js`, the scene and
world parts, and the commit's changes to `card-tick.js`, `world.js`, `coordinator.py` and
`model.py`. It raised five findings, each reproduced (Chromium, the bench or a Node probe).
The dispatcher re-read each against `0554b35b`; all five hold. The reviewer found no breach
of the privacy bar.

**Rules for every slice** (AGENTS.md has the detail):

- Edit `src/card/*.js`, never the built `hatch-pet-card.js`.
- A card timer goes through the ledger (`_later`, `_hold`, `_waapi`); no bare `setTimeout`.
- No new `.pet.<cls>` animation rule, no new copy, no new option, no version bump.
- Touch only the files a slice names (and its tests). If a fix seems to need another file,
  stop and say so.
- Commit as the repo's neutral author, with no `Co-Authored-By` line.

---

## Slice 1: an opening's later beat yields to the status page and a hidden tab

**Severity:** medium (a motion-rule breach and a beat played where nobody sees it).
**Files:** `src/card/card-tick.js`, `src/card/card-layout.js`, their tests.

### What is wrong

- `_openingPlay` (`src/card/card-tick.js:344`) guards its later beats with `still()`
  (line 350), which checks the slide, `scene`, `calling`, `asleep`, `_owned` and
  `_petOneShot`, but **not the status page**. Open Status during the morning yawn and the
  stretch still starts 1.6 s in, under the page. The opening group's `_later`s use the
  ledger's default `hidden: "keep"`, so a hidden tab plays it too (and sets `s.stretched`,
  which skips the woke_up moment's own stretch later).
- Closing Status (`_toggleStatus`, `src/card/card-layout.js:886`) calls `this._perk(s)`
  unconditionally. During an opening's keyframe move (the reviewer saw `.munch` and
  `.perk` on the pet at once) that is two `.pet.<cls>` animations on `transform`, and the
  later rule wins: the AGENTS.md one-move-at-a-time rule.

### The change

- `still()`: also require `!s.screen.classList.contains("show-status")`.
- The opening group's `_later`s (the basket's perk, the stretch, and any other
  `{ group: "opening" }` timer in `_openingPlay`): add `hidden: "tab"`, so a hidden tab
  drains them. Check `tests/js/hidden_policy.test.js` and add what it asks for.
- `_toggleStatus` on close: no perk while a one-shot body move runs
  (`this._petOneShot(s)`); the pet is already moving. Keep the perk otherwise.

### Tests

- Opening stretch: Status opened before 1.6 s → no `stretch` animated, `s.stretched` unset.
- Opening stretch: `hidden("tab")` (or the card's `_dirPause("tab")`) before 1.6 s → the
  timer is gone and never fires.
- Status closed while a one-shot is running → no `perk`; with none running → `perk` as
  today.
- `tests/js/timer_rule.test.js` and `tests/js/motion_rule.test.js` pass.

---

## Slice 2: species play from the status page never closes it for nothing

**Severity:** medium (the tap does nothing visible but close the page).
**Files:** `src/card/together-controller.js`, `src/card/card-together.js`, their tests.

### What is wrong

`join()` (`src/card/together-controller.js:425`) checks `ready()`, then **closes Status**
(`card._toggleStatus(s)`), then checks `card._freeBody(s)`. If the body is busy (still
moving after a pat, a pose held), it calls `message(...)`, which is `()=>{}` in production
(`src/card/card-together.js:22`). So Status closes and no round opens. The entry button is
enabled by `play.ready()` alone (`_togetherLinks`, `card-together.js:125`), which does not
look at the body.

### The change

- Decide whether a round can start **before** touching Status: the body must be free in
  every way `_freeBody` checks except the status page itself (which `join` is about to
  close). Add the narrowest helper that says so (for example a `_freeBody(s, { status:
  false })` option, or a check in `join` that mirrors it); do not duplicate the whole
  list in two places.
- If it cannot start: leave Status open and do nothing else. If it can: close Status and
  begin as today.
- The entry button's `disabled` follows the same test where it is rendered, so an enabled
  entry starts a round. If the button cannot be re-rendered when the body frees up without
  new plumbing, keep `join`'s check as the guard and say so in the report.

### Tests

- Status open, body busy (`movingUntil` in the future): `join()` leaves `show-status` on,
  opens no activity.
- Status open, body free: `join()` closes Status and opens the round (as today).

---

## Slice 3: the B key's third press is still a body pat

**Severity:** low. **Files:** `src/card/card-tick.js`, `src/card/card-together.js`, tests.

### What is wrong

`_togetherBody` (`src/card/card-together.js:105`) sets `play.bodyKey` and calls
`s.pat.click()`. The synthetic click has no coordinates, so `_pat`
(`src/card/card-tick.js:1164`) computes `spot` as the head zone. `_togetherPat` handles
only steps 1 and 2 (`step.n > 2` returns false), so the third press falls to `_patMove`
with `zone: "head"` and misses the body pat's third-step reaction (the tickle).

### The change

In `_pat`, after `spot` is computed: when `s.together?.bodyKey`, the zone is `"body"`
(a copy of `spot` with `zone: "body"`), so `_togetherPat` and `_patMove` both see it.
`together-controller.js`'s own `bodyKey || contact` test can stay.

### Tests

- Three B presses inside the pat window: the third reaches `_patMove` with
  `spot.zone === "body"`.

---

## Slice 4: a spent regular visitor does not block the snail after rain

**Severity:** low. **Files:** `src/card/card-visitors.js`, tests.

### What is wrong

In the visitor tick (`src/card/card-visitors.js:138`), `v` is the day's visitor (due or
late). When `oncePerDay(visit-…)` is already spent, `v` does not start, but the rain
branch requires `!v`, so a later look in the rain window never gets the snail.

### The change

The rain branch runs when no visitor started on this tick: when `v` is null **or** its
`oncePerDay` was already spent. Keep the order (the visitor first) and the existing
`!s.lookVisit && !s.seasonVisit` guards; do not call `oncePerDay` for the visitor twice
(it marks the day).

### Tests

- `tests/js/rain_snail.test.js`: the regular visitor already seen today, a fresh look in
  the rain window → the snail starts once.
- The visitor not yet seen → the visitor still wins and no snail on that look (as today).

---

## Slice 5: variety memory prefers the newer value after a failed write

**Severity:** low. **Files:** `src/card/world.js`, tests.

### What is wrong

Three variety stores (`todayBitRead` at `src/card/world.js:414`, `freshPick` at 443,
`openingLast` at 561) read `localStorage` first and fall back to memory. Their writers keep
a value in memory only when `setItem` throws, and delete it on a successful write. So with
storage readable but full, the stale stored value wins over the newer in-memory one: lines
and openings repeat, and yesterday's bit is lost.

### The change

In each of the three readers, memory first: if the in-memory map holds the key, use it;
otherwise read storage. The writers stay as they are (memory holds only what storage
refused, and a later successful write clears it).

### Tests

`tests/js/fresh_pick.test.js` (and the opening and today-bit tests if they have a storage
stub): a storage stub whose `getItem` returns an old record and whose `setItem` throws.
After a pick or a told value, the next read returns the new value, not the stored one.

---

## Running and reporting

- For each slice: its tests with `node --test …`, then `tests/js/timer_rule.test.js` and
  `tests/js/motion_rule.test.js`. The dispatcher combines the slices on one branch and runs
  `scripts/ci-gate` there; workers do not push and do not run `ci-gate`.
- Report: each commit id, the commands run and their results, and anything chosen
  differently from this plan, with the reason.

## Checked and fine (the Sol review)

Species-play teardown on slide change, detach, shell exit and loss of eligibility; save
rejection, timeout, same-request retry, stale revisions, and Toss without another save;
round reachability across both approaches and layouts; old basket saves, find dreams, rain
credit and shared-keepsake filtering; no outbound household data or shared free text in
the reviewed changes.
