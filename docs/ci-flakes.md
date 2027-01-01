# CI flakes

Card-check failures that passed on the gate's one re-run (scripts/ci-gate adds a line each time:
date, run id, shard, check). A check listed twice gets fixed next.

- 2026-11-04 run 41957198275 shard 4/5: UX8 F2: the pet faces a visitor from the left through the greet, and never turns from one on the right
- 2026-11-05 run 42174965607 shard 3/5: baby talk starts off: a baby's greeting and idle lines are the normal ones
- 2026-11-05 run 42174965607 shard 3/5: baby talk on, a baby: baby greeting and idle lines, the greeting with its sound
- 2026-11-05 run 42174965607 shard 3/5: baby talk on: a child, a teen and an adult greet and idle in the normal words
- 2026-11-05 run 42174965607 shard 3/5: baby talk is kept per person: another person on this browser hears the normal lines (mm... sleepy)
- 2026-11-05 run 42174965607 shard 3/5: screen readers hear a baby line once, as shown, without its sound; reduced motion: no typing
- 2026-11-05 run 42174965607 shard 3/5: the half rule: heads a type's own hello and moments, tails the normal ones, for all eight (mellow hello: yay! I'm so glad ♥ {"free":false,
- 2026-11-05 run 42174965607 shard 3/5: hellos by type: nameless on a shared screen and never a bond line; bond lines only with the viewer's own bond (mellow shared: my wish came t
- 2026-11-06 run 42230595419 shard 2/5: game on the shell: higher_lower: the F13 restart keeps the mode: one announcement, from kept, the eight restored
- 2026-11-06 run 42266085194 shard 4/5: the pat box sits on the pet's box, shown, named for the pet
- 2026-11-08 run 42493311918 shard 2/5: game on the shell: higher_lower: the F13 restart keeps the mode: one announcement, from kept, the eight restored
- 2026-11-08 run 42517501264 shard 2/5: game on the shell: higher_lower: the F13 restart keeps the mode: one announcement, from kept, the eight restored
- 2026-11-08 run 42508478494 shard 4/5: the pat box sits on the pet's box, shown, named for the pet
- 2026-11-08 run 42510055913 shard 2/5: game on the shell: higher_lower: the F13 restart keeps the mode: one announcement, from kept, the eight restored
- 2026-11-08 (crate push merge candidate, ci-gate of 8b330c5e) shard 2/5: game on the shell: higher_lower: the F13 restart keeps the mode (third time in two days: worth fixing next)
- 2026-11-20 run 44782777516 shard 1/5: dig: after the x, reopening carries on from the parked pile (thinking… -> round 1/5
- 2026-11-20 run 44782777516 shard 1/5: dig F16: the second screen of one person adopts the server's round, and both keep playing
- 2026-11-20 run 44782777516 shard 1/5: dig F16: the other screen's x closes this one quietly with the parked line
- 2026-12-14 run 49336858370 shard 1/5: crash: locator.evaluate: TypeError: Cannot read properties of null (reading 'click') (at card-check.js:2897)
- 2026-12-05 run 47521429599 shard 5/5: the day's first link waits for a touched, shown look 1-3 min in (420px) — every try false: two of three dev pets were asleep (not free) on that tick, so no link could start; the check assumes an awake pet
- 2026-12-19 run 50514116642 shard 4/5: UX8 F2: the pet faces a visitor from the left through the greet, and never turns from one on the right — fixed 2026-12-21: an idle look (1.8 s) begun under 0.4 s before the visit took the shared `look` class off mid-visit; only the check could start a visit mid-move, and it now quiets idle first (`quietIdle`)
- 2026-12-22 run 51097626870 shard 5/5: UX8 F8: a cut-short visit leaves no hello to an empty room (420px)
- 2026-12-22 run 51125330505 shard 2/5: fresh-moment 7: a first look's one move comes within 10 s, over a line — fixed 2026-12-22: a pet update replaced the injected traits; the check now hands the trait over
- 2026-12-23 run 51405772588 shard 2/5: the wish is on the status screen — failed both tries (so the gate said FAIL), each try on different checks; run 51409408307 passed first time 20 minutes later. Fixed 2026-12-23: a pet made by card-check is an egg (it notices no season), the 1 h fast-forward hatches it, and its next real tick (within 5 minutes) said the season's start in whatever check was reading; the fast-forward now spends the season's start quietly (`tests/test_init.py`, "a fast forward lives through a season's first day quietly")
- 2026-12-23 run 51405772588 shard 2/5: a wish coming true is celebrated over the sunset said with it (first day of winter! ❄ | best day ever! ♥)
- 2026-12-23 run 51405772588 shard 2/5: halloween extras show (ghost true (winter's here! ❄)) — second try
- 2026-12-23 run 51405772588 shard 2/5: a turkey walks by and geese fly over (turkey true (a treat! ♪)) — second try
- 2026-12-30 run 52923777465 shard 2/5: fresh-moment 1: a tab back after 3 h hidden looks again (the dream and wish once, after fresh states); 1 min changes nothing
- 2026-12-30 run 52923777465 shard 2/5: the wish is on the status screen
- 2026-12-31 run 53014601953 shard 3/5: memory M3a: localStorage and sessionStorage are byte-identical before, during and after the page (a together-offer entry changed meanwhile)
- 2026-12-31 run 53092463850 shard 5/5: both pets speak, each in their own voice (420px)
