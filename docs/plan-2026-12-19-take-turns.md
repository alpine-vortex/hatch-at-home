# Take turns resting, 2026-12-19 (build plan)

Status (2026-12-19): approved by the owner; T1 to T3 built on this branch. Changed while building: the rule is "up to two awake", so with two pets left (one removed) both wake; a pet turns hasn't seen yet is noted as up from then (else it would never rest).

## Why

The owner wants a third shell from another world for variety, without more
responsibility. Every world and stage decays at the same rate (`rates.py`), and
"own rhythm" staggers calls on purpose, so a third awake pet means more separate
calls. Resting already removes a pet's needs without guilt (plan
favourite-resting). Take turns keeps **two pets awake** and rests the rest, and
moves the rest around so every shell gets its days.

## The rule

A household setting, `turns`, with three modes:

| Mode | What happens |
| --- | --- |
| off (default) | today's behaviour; the resting switches are each pet's own |
| every night | at 04:00 local the line-up moves on: the resting pet(s) wake, and the awake pet that rested longest ago rests |
| when you choose | the line-up only moves when someone flips a resting switch (below) |

With turns on, **at most 2 hatched pets are awake**; every other hatched pet rests.
Eggs never rest (they can't) and don't count toward the two. With 2 pets or fewer
the setting does nothing and the card hides it.

Flipping a resting switch while turns is on (the card row, the HA `RestingSwitch`,
the ws `rest` command) is a swap, in both modes:

- **Waking a resting pet** rests the awake pet that has been awake longest.
- **Resting an awake pet** wakes the pet that has been resting longest.

So "when you choose" needs no new button: wake the one you want to see.

Decided without asking (reversible, noted here):
- **04:00 local** for the nightly turn: inside the default night (23:00 to 07:00),
  so pets are asleep and no live game is dropped. A missed turn (HA was down) is
  caught up once at start, never several, from the stored date.
- **Longest awake rests** (fair rotation, no ranking, no favourite).
- **Turning it on** applies the rule at once: the pets awake longest rest.
  Turning it off leaves everyone as they are.
- **Anyone signed in may change it**, like the resting switch; read-only on a
  shared screen.

## Facts the owner should know

- Each pet grows at about 2/3 speed with three pets (resting pauses growing up).
- A new shell starts as an egg, so it can't be the resting one until it hatches
  (30 min); on that day three pets may be awake until the next turn.
- Resting refills needs to 55 at most once in 12 h (`REST_REFILL_HOURS`). The
  nightly turn always refills; quick back-to-back swaps only pause.

## Bug to fix first: the birthday drift

`set_resting(off)` moves `hatched_on` by `int(elapsed // 86400)`. A rest under a
whole day moves nothing, though growing up paused, so a nightly rotation (about
24 h, 23 h on a DST night) would let the birthday drift from the age by up to a
day per turn. Fix: carry the remainder (`rest_carry`, seconds, saved) and shift
by the whole days of `carry + elapsed`. This applies to every rest, manual too.

## Slices

| # | Slice | Where |
| --- | --- | --- |
| T1 | Birthday carry: `rest_carry`, test of a 24 h and a 23 h rest | `model.py`, tests |
| T2 | Turns engine: `turns.py` (pure: pick who rests, the swap), the house store (`people.py` `data["house"]["turns"]`, survives `set_open_on`'s empty-house rule), the 04:00 timer (started with the first pet, stopped with the last), the catch-up once every pet has loaded, a settle when a pet is removed, the ws `turns` command, the swap through the rest switch and ws `rest` (one internal path, no re-trigger), the channel's house view (the people store's backup already holds the house record; diagnostics leave the people store out) | server, tests |
| T3 | Card: a "take turns" row in settings (off, every night, when you choose) with 3+ pets, the resting help line when turns is on, no rest offer while it is on; copy through `scripts/copy-scan.js`; bench shot | `card-status`, `ui-copy`, `card-sheets` |
| T4 | Docs and gate: `features.md` row, `guide.md` section, `scripts/ci-gate` | docs |

Copy, positive and quiet (no "again", "still", "waiting", no counts of rest days):
row "take turns resting", options "off", "every night", "when you choose"; help
"two pets are up at a time; the others rest. wake one to swap."

## Follow-up (owner, 2026-12-19)

- **Rest until woken by default:** take turns switches itself on, "when you choose",
  when a home's third pet hatches. Once (`turns_chosen`): never after a mode was
  picked, and never in a home that had three hatched pets when every pet first loaded
  on this version (no surprise rest on an update or a retire-and-replace).
- **Wake from the screen:** a "wake ☀" pill beside "resting ☁" on a personal screen;
  a tap is the resting switch off (so a swap with take turns on).
