# Plan: more variety in the daily check-in, with nothing more asked of the player

**Status: approved, 2026-12-05; built 2026-12-05** (every slice, 0-7c; the closing review and known limits are at the end of the build log). The owner approved the plan, the art and the
answers under *Owner answers*. New copy ships within the copy rules below with no separate
approval step (owner, 2026-12-05); lines marked DRAFT are starting points. Baseline: main
at `26587e56` (0.53.2).

**Goal.** A player who opens the card once or twice a day for under a minute, and taps
nothing, sees something they didn't see yesterday on every look. That means a different
opening, a different first line, and on a later look the same day, one beat of its own.
No new chores, taps, settings or mapped entities: every slice is designed for an
**unmapped** home first, and anything mapped only adds to it.

**Rules that hold for every slice** (from the daily-checkins, visitors-v2, fresh-moment
and bond plans, and AGENTS.md):

- No guilt, nagging, streaks, counts or missed-day penalties. Never say a wish is still open.
- Nothing personal on a shared screen. Free-text answers are never shown, put on a sensor
  or logged (the privacy bar).
- Copy is ≤ 40 characters, asks no question, and uses none of the no-nag words: still,
  again, why, never, please, sad, cry, alone, forgot.
- New card timers go through the ledger (`tests/js/timer_rule.test.js`). A new `.pet`
  animation class goes on the motion list (`tests/js/motion_rule.test.js`). Everything
  honours reduced motion and `calm()`.
- A slice that changes something `docs/guide.md` promises updates the guide in the same
  slice.

## Where things stand

The 2026-11-01 scout audit (`~/.local/state/crew/research/fresh-moment.md`) is out of date.
Fresh-moment is built: a resumed tab counts as a new look, the first look leads with
what's new, a missed day visitor walks in live, a question no longer freezes the look,
30 plain dreams take turns, there's an evening "today" line and one move in the first
10 s. Finds are on too (`FINDS_SHOWN = true`, `src/card/world.js`). That closes the audit's
gaps 1, 2, 3, 6 and 7. Its "11 of 14 looks fresh" figures predate all of that, so
slice 0 measures again before anything else changes.

What is still thin, checked in the code on 2026-12-05:

| # | Gap | Where |
|---|---|---|
| G1 | **Per-day picks can repeat on consecutive days.** `dailyPick` hashes the date, so the same item can land two days in a row. It drives the resting mood line, the today fallback, the lantern, the game of the day and the lucky number. `turnPick` (no repeat within n days) sits next to it and is used less. | `world.js` `dailyPick`, `turnPick` |
| G2 | **The most-seen text barely moves.** The resting bubble is the server's sentence, or for a teen or adult `dailyPick([reason, reason, ...persona])`, so it is the plain sentence two days in three. The hello is `morning, {name}!` / `hi, {name}!` / `evening, {name}!` every day. The away note has one frame ("while you were out, I … and …!"). | `card-layout.js` `_say`, `card-visit.js` `_hourHello`, `_catchUp` |
| G3 | **Pure random with no memory.** Greet extras, idle lines, a visitor's greet, sky reactions and season lines are drawn with `pick`. `_fresh` avoids only the last line, only in memory, and only for pat, praise, meal and game. | `card-tick.js` `_fresh`, `card-visit.js`, `card-season.js` |
| G4 | **A later look the same day gets little.** The dream, wish, today line and visitor are spent by `oncePerDay` on the first look. Before 17:00 a second look gets only a catch-up (if something was kept) and the away note. These keys are per device, so on a wall tablet (usually one HA login) the first look of the day spends them for everyone. | `world.js` `oncePerDay`, `card-looks.js` |
| G5 | **The opening is the same.** The pet stands idle, then the first move plays at 6 s, chosen from flair or look-around. What it is doing when you arrive never varies. | `card-tick.js` `_firstMove` |
| G6 | **Slow surfaces miss a short look.** Season visitor at 60-120 s, the infrared link at 1-3 min, the wish mention at 10-15 min, a glass mark never on the first view. A weather onset echoes only within 90 s of the change, so rain that started at noon is just a still ambience at 18:00. | `interaction-director.js`, `card-season.js`, `card-link.js` |
| G7 | **The steady state has no arc.** Once-ever lines (week-old, first night) and trick news (monthly for three months) run out, and seasons cover three holidays (about 8.5 weeks a year). | `world.js` SEASONS |

## Slices, in build order

Cheapest first: card only with no art or copy, then copy, then server, then the art track.

| # | Slice | Size | Tier | New lines |
|---|---|---|---|---|
| 0 | A freshness probe: measure 14 days of looks | M | dev | none |
| 1 | Recency everywhere: turns instead of hashes, a remembered no-repeat bag | S-M | 1 | none |
| 2 | Arrive mid-something: a varied opening, from what the pet has today | M | 1 | none |
| 3 | A beat for each part of the day | M | 1 + 2 | ~10 |
| 3b | A thought of the day | S + copy | 1 | ~60 |
| 4 | Slow surfaces once a day inside a short look | S-M | 1 | none |
| 5 | Grow the most-seen pools (hello, away note, resting line) | S + copy | 1 | ~60 |
| 6 | Dreams about the pet's own finds | S | 2 | 3 |
| 7a | The pet's little project (props per world, 3 stages) | L | art + 1 | few |
| 7b | A snail after rain (a weather visitor; reuses the snail art) | M | 2 | ~6 |
| 7c | Spring, summer and new year (its own plan) | L | art + 1 | per plan |

Tier 1 is card only, tier 2 touches the server and its save, as in earlier plans.

### 0. A freshness probe

- A bench-driven script (`scripts/fresh-probe.js`, using the bench's pinned clock and
  `__hatchDayShift`) plays 14 days of an **unmapped** steady adult:
  - a 07:30 look of 45 s and an 18:30 look of 45 s;
  - each two ways, as a page reload and as a tab resumed after 3 h hidden;
  - one run with a wall tablet left on all day, looked at three times.
- It logs every bubble line, the opening move and each passive surface that played, then
  prints:
  - per look, whether it had a line or move this device hadn't shown in 3 days;
  - every line or opening repeated within 7 days;
  - for later looks, whether there was a beat not already seen that day.
- `__hatchDayShift` moves only `turnNow()` picks; `oncePerDay` and the slot clock read the
  real `Date`. So the probe advances the bench's **pinned clock** (`time`) for each day and
  look, never the day shift, and carries one browser storage from look to look (the
  bench's `shot.storage`, read back after each shot) as one device would. The wall
  tablet keeps one page alive across its three looks. One extra run has no storage,
  to cover the in-memory fallback.
- The server's daily choices come from the server's own code: a small Python helper
  prints each day's plain dream (`model.plain_dream`) and a wish sequence that never
  repeats yesterday's kind, and the probe feeds them in as the shot's `dream` and `wish`.
- It's a dev tool, not a gate. Its table goes in this plan's build log before slice 1 and
  after each slice.
- **Test:** the probe runs locally with the bench's Playwright
  (`NODE_PATH=/path/to/node_modules`); aim for a 14-day run under 2 minutes.

### 1. Recency everywhere (G1, G3)

- **Day picks turn, they don't hash.** Each `dailyPick` that chooses a line or a look
  (the resting mood line, the today fallback, the lantern) moves to `turnPick`, with the
  same salt. Game of the day and lucky number stay on `dailyPick` (repeats are fine there).
- **A remembered bag for live picks.** A new `freshPick(key, list, keep)` in `world.js`
  avoids the last `keep` picks for a key on this device. It keeps a small ring of indices
  in localStorage (`hatch-bag-<key>`), pruned like the day keys, and falls back to
  memory without storage. Use it for greet extras, idle lines, a visitor's greet, sky
  reactions, season lines and the existing `_fresh` callers. `keep` is
  `min(3, list.length - 1)`.
- **The resting line's weights.** For a teen or adult, the plain server sentence takes
  one turn in the cycle instead of two (`[reason, ...persona]`), so the persona line
  shows most days. A house flag (rain, TV, chilly) still replaces it as now.
- Nothing is sent to the server; the bag is a browser's own memory, like the day keys.
- **Test:** node `tests/js/fresh_pick.test.js` (no repeat within `keep`, survives reload,
  falls back without storage, a 1-item list); card-check `personality` (the mood line
  turns over 3 shifted days); the copy scans unchanged. Probe: no resting line or greet
  extra repeats within 3 days.

### 2. Arrive mid-something (G5)

- The first look of a slot (slice 3's morning, afternoon or evening) opens with the pet
  already doing one thing, chosen by `turnPick` from what applies right now:
  - looking at the weather on the glass (rain, snow, fog, wind showing);
  - using a furnishing (Woodland habitat, which already happens on its own);
  - poking at the basket when a find is waiting (the basket still opens on a tap);
  - wearing today's costume (in season), or holding a lantern;
  - a trait's flair, a type idle add, a species nature pose;
  - a stretch-and-yawn in the morning, a sit-and-watch at dusk.
- It reuses poses, flair and furnishing moves that exist today. No new art and no line:
  the first look's lines play over it, as slice 7 of fresh-moment does now.
- It replaces `_firstMove`'s pick at 6 s with a pose from 0 s that resolves into the
  ordinary idle. Calm or reduced motion holds the pose still for its length.
- It runs on any screen (no names, nothing personal).
- **Test:** bench `--preset look` with a new `look.opening` shot strip (each opening at 0,
  2 and 6 s); card-check `moments` (the opening differs on two shifted days and never
  starts while a care scene, a call or a mode owns the screen); `motion_rule` for any new
  class. Probe: the opening doesn't repeat on consecutive days.

### 3. A beat for each part of the day (G4)

- The day has three slots by the browser's clock: **morning** (until 12:00),
  **afternoon** (12:00-17:00) and **evening** (from 17:00). The first look of each slot on
  a device gets one beat of its own. Keys are `oncePerDay(<beat>-<slot>-<device>)`, so a
  wall tablet gets each slot's beat once whoever looks. Keying by person wouldn't help a
  tablet logged in as one user.
- **Morning** stays as now: dream, then wish.
- **Evening** stays as now: the today line.
- **Afternoon** is new. The first of these that applies, unless the first look already
  said it:
  1. A find from today, not yet revealed here: the pet looks to the basket and says a
     find line. Basket entries carry no date today (`model.add_find`), so this needs a
     small server change: `add_find` writes `day` on each new basket entry; the card
     treats an entry without `day` (an older save or server) as not today, so this branch
     just doesn't fire there. The basket's reveal on tap is unchanged. Babies use the reveal's `find` pool; teens and adults get 2 new lines,
     DRAFT: "look what I found today! ♪", "I found a little something ♥".
  2. A kept house moment from today that this device hasn't told (a bit, as the today
     line uses).
  3. The day's wish, mentioned now if the wish mention hasn't fired yet (it waits 10-15
     min today). It uses the wish's own line, never "still".
  4. A persona line about the afternoon (the new copy below, about 2 per type turned).
- **One allocation rule for the first look** (it replaces the ad-hoc "when there's room"):
  the existing order fills the 3 lines (`FIRST_LOOK_LINES`) as now. The slot beat
  (afternoon) and the thought of the day (3b) go into the last free line, beat first. If
  there's no free line, they're said as their own line after the queue drains (the way
  the today line's fallback works), at most one such extra a look. A `oncePerDay` key is
  spent only when its line is actually said, never when it's dropped, so a full look
  passes it to the next look.
- A 13:00 look that is the day's first gets the dream and wish as now; the afternoon beat
  then uses the extra line, so the first afternoon look still gets its beat.
- **DRAFT** afternoon lines (one per type to start, ≤ 40, no question):
  - mellow: "a lazy sort of afternoon ♪"
  - sweet: "an afternoon hello, just for you ♥"
  - bouncy: "afternoon zoomies! ♪"
  - starry: "the afternoon show is on! ★"
  - old soul: "ah, the quiet part of the day."
  - charming, fancy, plucky: written with the slice, same rules.
- **Test:** card-check `moments`: a 13:00 look after a 07:30 look gets one afternoon beat;
  a second 14:00 look gets none; a find waiting gives the find beat; a 13:00 look that is the
  day's first gets the dream and wish as now, and its afternoon beat as the look's one extra line (the allocation rule). Copy scans for the new
  lines. Probe: every later look in a new slot has at least one beat not seen that day.

### 3b. A thought of the day (owner, 2026-12-05)

- One line a day about the day itself, said once per device as the last line of the
  day's first look when there's room, else as the afternoon beat's fallback (slice 3), so
  the two never both play.
- Pool: about 5 per persona type (40) plus about 20 shared lines tied to the weekday or the
  part of the year ("Fridays feel bouncy!", "the days are getting shorter…"). Babies and
  children say nothing new.
- Picked by `turnPick` with the pet's salt over the type's lines; a weekday or season line
  stands in on its own day by the day's hash. No name, nothing personal: fine on a shared
  screen.
- **Test:** card-check `personality` (said once a day, never alongside the afternoon
  fallback, no repeat over shifted days); copy scans.

### 4. Slow surfaces once a day inside a short look (G6)

- The first look of the day may bring **one** slow surface forward into 20-40 s, chosen in
  turn from those that apply:
  - the season visitor (Halloween ghost, turkey, snow hare): today the first comes 60-120 s
    into a page and the next every 4-7 min (`SEASON_VISITOR_MS`), so only the first moves;
  - the infrared link with 2+ pets, today at 1-3 min of a touched look;
  - a glass mark (paw, smudge), today never on the first view (**owner Q1**).
- **Weather that changed while you were away.** The card remembers the last ambience
  this browser showed (`hatch-glass-<device>`, the class name only). When the first look
  finds a different one (dry → rain, rain → snow), it plays the short onset once, as the
  90 s echo does. Nothing about the weather is stored but the class, in this browser only
  (**owner Q2**: the guide says "nothing is stored" today).
- The rest keep their own timers after that, as now. A care call, a question with
  buttons or a mode still wins.
- **Test:** card-check `winter` (in season, the day's first look brings its visitor by 40 s;
  a later look keeps today's 60-120 s first wait and 4-7 min repeat, and nothing in this
  slice promises it a visitor); card-check `infrared` for the link; card-check `devicefx` for the stored-ambience echo
  (changes once, then not again that day; reduced motion shows the still picture); the
  timer rule for the new scheduled starts. Probe: a slow surface plays in at least 4 of 7
  first looks in season.

### 5. Grow the most-seen pools (G2)

The copy slice. It ships within the copy rules (owner, 2026-12-05).

- **Hellos.** `_hourHello` turns (via `freshPick`) through 4 per slot for teens and adults.
  Babies keep their own. The bag keeps template indices, never rendered lines, and the
  line is rendered at greeting time from the name and bond in force then. A shared
  screen keeps its own nameless pool, and the warm, nickname and persona branches stay
  behind their bond conditions (`card-visit.js` `_greet`). Test both screens. DRAFT:
  - morning: "morning, {n}!", "oh! morning, {n} ♪", "{n}! good morning ♥", "*yawn* morning, {n}"
  - afternoon: "hi, {n}!", "oh, hi {n}! ♥", "{n}'s here! ♪", "hello, hello, {n}!"
  - evening: "evening, {n}!", "{n}! good evening ♥", "oh, {n}! hi! ♪", "*wave* evening, {n}"
- **Away-note frames.** 4 frames, turned, the bits unchanged. DRAFT:
  - "while you were out, I {bits}!" (today's)
  - "news! I {bits} ♪"
  - "today so far: I {bits}!"
  - "I {bits} while you were gone ♪"
- **Resting lines.** 3 more per type for content and cozy, the two moods seen most
  (8 types × 2 moods × 3 = 48 lines, written with the slice).
- **Test:** the copy scans (`scripts/copy-scan.js`, the no-nag and 40-character checks);
  card-check `personality` for the hello and frame turns; bench `--preset ui` for the
  longest frame at 300 px and big text.

### 6. Dreams about the pet's own finds (server)

- New: no find path seeds a dream today (`roll_find` returns a `found` event and the
  coordinator has no seed for it). The seed goes in `model.add_find`, the one point where
  every find (a roll, a visitor's, a gift, a game's) enters the basket or the collection:
  `{kind: "find", id, world}` through `model.dream_seed`, as a visitor's is. The label is
  not stored: the card looks up `worlds.json` by world and id, as the collection page
  does, and an unknown id falls back to the plain dream line. `dream_on_waking` already prefers a non-visitor
  seed. Finds come about 2.4 a day, so a find dream would beat a plain one most mornings:
  a find seed is chosen on 1 morning in 3 by the day (the plain cycle keeps the rest).
- The card's DREAMS gets a `find` line with the find's label. DRAFT (turned):
  - "I dreamed about my {find}! ♥"
  - "I dreamed my {find} could talk ♪"
  - "in my dream I found a giant {find}!"
- A label longer than fits drops to the plain dream. The event says only the kind, as now.
- Old saves have no find seeds and dream as before. An older card that gets a `find`
  dream it has no line for shows its generic dream line (check `DREAMS` lookup's fallback
  in the slice; add one if missing).
- **Test:** pytest `tests/test_model.py` (a find leaves a seed; 1 morning in 3 by day; the
  seed is used up; a picked dream wins); node `tests/js/dream_lines.test.js` covers
  `find`; card-check `moments` (a find dream's line names the find).

### 7a. The pet's little project (art, owner 2026-12-05)

- A day-seeded thing the pet works on by itself, shown at its stage in each slot: begun
  in the morning, bigger by afternoon, finished and enjoyed by evening (a leaf pile it
  jumps in, a pebble stack, a sandcastle…). One per world to start (6), 3 stages each.
- Card-seeded by `turnPick` over the world's projects (1 at first, more later), on about 3
  days in 7 so it stays a treat. Its stage follows the clock, never a tap. It sits on the
  floor beside the deco, never over the pet, the bubble or the buttons.
- Art: 18 prop stages, made with Sol or Luna one call at a time within the image budget
  (`private-content/art/runs/project-2026-12-05/`, nothing of the run committed).
- **Test:** bench `--preset decor` plus a `project` shot strip per world and slot at 300,
  330 and 420 px; card-check `decor` (stage by slot, absent on off days); the frontend
  palette test.

### 7b. A snail after rain (art, owner 2026-12-05)

- A weather visitor: on a day the house saw rain (the rain flag or a rain moment), a snail
  may cross the floor after the rain stops, in any world with a ground. It uses the
  visitor system (`card-visitors.js`, a server window and collection credit).
- Art: none new. Woodland already has a garden snail visitor (`visitor_woodland_snail_1/2`);
  the rain snail reuses it in every world. Lines: 2 of its own, the shared and persona greets.
- **Test:** pytest for the window and credit; card-check `visitors`; bench shot.

### 7c. Spring, summer and new year (art, owner 2026-12-05)

- Seasons in the card's SEASONS, each with costumes, a visitor and lines, as winter has.
  Its own plan: [plan-2026-12-05-more-seasons.md](plan-2026-12-05-more-seasons.md). New year
  (1-7 Jan) first. Bond level 5's unlock stays out (not about daily variety).

## Left out on purpose

- Already declined or "don't start unasked" (HANDOFF, feature-gaps, top10, memory): a
  daily diary, chore streaks, trained tricks, items or a shop, calendar celebrations,
  learning household rhythms, pets comparing notes, the "see a visitor" wish, BirdNET.
- The play-together activities (outing, channel, fetch, tasting, family bedtime,
  Household Hop) are player-started, so they're out of scope. Their zero-tap parts are
  used: the furnishing the pet uses by itself (slice 2) and the crab's calling card (a
  visible invitation that already stays through the next day).
- Anything that needs a mapped entity or a new setting.

## Owner answers (2026-12-05)

1. **A glass mark on the first view, once a day (slice 4):** yes, at most once a day,
   20-40 s in. The guide changes with it.
2. **Remember the last weather this browser showed (slice 4):** yes, the class name only,
   in localStorage. The guide line becomes "only the last look's weather, in this browser".
3. **Thought of the day:** yes, add it (slice 3b), reversing 2026-11-01's "not now".
4. **Copy:** ship within the rules, no approval step; the owner can edit in the PR.
5. **Art:** the pet's little project (7a), a snail after rain (7b), and spring, summer and
   new year (7c). Bond level 5 stays out.
6. **Build order:** 0, 1, 2, 3, 3b, 4, 5, 6, then 7a, 7b, 7c.

## Target (checked by the probe)

For an unmapped steady adult over 14 days:

- No first-look line, hello or resting line repeats within 3 days, and no opening repeats
  on consecutive days.
- Every look in a new slot (morning, afternoon, evening) has at least one beat not seen
  that day on that device, reload or resumed.
- In season, a slow surface plays inside 45 s on at least 4 of 7 first looks.

## Review (Luna, 2026-12-05)

Six findings, all confirmed in the code and folded in above: the find dream needs its
seed in `add_find` (no find seeds a dream today); basket entries have no day; one
allocation rule for the first look's lines; the season visitor's first and repeat
waits; the probe must move the pinned clock and carry storage; hellos rotate template
indices and keep the shared-screen pool.

## Build log

### Slice 0 baseline (main 26587e56 + probe)

`scripts/fresh-probe.js`, 14 days from 2027-01-11 (no season), woodland bird adult
(mellow, early_bird, 150 days old), unmapped, nobody tapping; about a minute for all four
runs. Columns as in `dev/bench/README.md` ("The fresh probe").

| run | looks | fresh3d | laterNew | rep7d | hello3d | first3d | rest3d | open1d | silent |
|---|---|---|---|---|---|---|---|---|---|
| reload | 28 | 26/28 | 14/14 | 15 | 3 | 5 | 2 | 2 | 0 |
| resumed | 28 | 23/28 | 14/14 | 14 | 2 | 3 | 2 | 2 | 0 |
| tablet | 42 | 23/42 | 24/28 | 5 | 1 | 1 | 2 | 3 | 29 |
| nostorage | 28 | 24/28 | 14/14 | 13 | 3 | 6 | 2 | 3 | 0 |

- **Fresh mostly by the server's day.** Each first look gets a new dream and wish, so
  `fresh3d` is high; what's around them repeats.
- **Most repeated (G2):** the resting line "all good" on 9 of 14 days, two days in a row;
  "today I watched the sunset! ♪", the evening's today line on all 14 evenings (an unmapped
  house's only kept moment); the hello "morning, Sam!" on 8 days (reload). "evening, Sam!",
  "mm, Sam! comfy day ♪" and "Sam... hi hi ♥" each come back within a day. Trick news
  ("I can hop higher now ♪") still comes at 150 days (4 mornings with no storage).
- **Opening (G5):** "perk>flair" (the greeting's perk, then the early_bird flair at 7 s)
  on 13-14 of 14 days in each slot, reload and resumed.
- **A wall tablet (G4):** the morning's dream and wish play at 07:00, when the pet wakes and
  nobody is watching. The 07:30 look got them on day 1 only. 29 of 42 looks said nothing
  (12 of 14 at 18:30), and 13:00 opened with the same flair on 7 days.
- **No storage:** the 18:30 reload says the morning's dream and wish again on every
  evening. In-memory keys die with the page.
- **Surfaces:** a live visitor fell inside a look only on the tablet, twice at 13:00. The
  evening's "a … came by today ♪" catch-up came on 8 of 14 days (not with no storage). The
  only other surface seen was the rare glass mark, 3 times.
- **Not measured:** finds and the basket, the server's `house.visit` and the visitor dreams it
  seeds, the wish mention (10-15 min in), any season, and mapped entities.

### Slice 1 (recency)

Built: the resting line, the today line's type fallback, the lantern and the costume take
turns (`turnPick`, same salts; each list is the same length all day). A new
`freshPick(key, list, keep)` (`world.js`) keeps a ring of list indices per key in
`hatch-bag-<device>|<pool>` (pruned with the day keys after 14 days unused, in memory
without storage; an entry equal to a recent one counts as recent). It backs `_fresh`,
`_lines`' baby and type picks, the greeting (one bag for both pools, the coin picks the pool
it prefers), idle lines, a visitor's greet, sky reactions, season and season-visitor lines,
and the house, weather, forecast, sunrise/sunset and morning moments. The resting line is
`[reason, ...persona]`. The today line skips yesterday's bit on this device
(`hatch-todaybit-<device>`, a hash, written by the look that says it), so an unmapped home's
sunset takes turns with the type's line.

| run | looks | fresh3d | laterNew | rep7d | hello3d | first3d | rest3d | open1d | silent |
|---|---|---|---|---|---|---|---|---|---|
| reload | 28 | 26/28 | 14/14 | 18 | 5 | 7 | 3 | 2 | 0 |
| resumed | 28 | 25/28 | 14/14 | 17 | 3 | 4 | 3 | 2 | 0 |
| tablet | 42 | 23/42 | 24/28 | 5 | 0 | 0 | 3 | 3 | 29 |
| nostorage | 28 | 24/28 | 14/14 | 14 | 3 | 6 | 3 | 3 | 0 |

- **Against the baseline:** the resting line is never the same two days running (was "all
  good" on 9 of 14 days, two in a row); "today I watched the sunset! ♪" is on 7 of 14
  evenings, every other day (was all 14; still 14 with no storage, where the record dies
  with the page); no hello repeats one of the last 3 hellos (0 of 28 reload and resumed).
- **Why some counts rose:** `rep7d`, `hello3d`, `first3d` and `rest3d` count distinct lines
  that come back, not repeats, so a pool that now cycles through all its lines scores
  higher. The pools are small: 5 hello templates at two hellos a day, and 3 resting lines
  (reason and two content lines), come back every 2-3 days. Growing them is slice 5.
- **Top repeats (any run):** the sunset (14 days, the no-storage run), "morning, Sam!" and
  "evening, Sam!" (7 days, the same template), "Sam... hi hi ♥", "mm, Sam! comfy day ♪",
  "Sam!! hi!", "oh hey, Sam... ♪" (6-7 days, gap 2), "all good" (5 days, gap 2). The
  gap-1 hellos are the no-storage run's only: with storage every hello is 2 or more days
  apart.
- Unchanged: the opening (slice 2) and the tablet's silent looks (slice 4).

### Slice 2 (openings)

Built: a slot's first look (`daySlot`: morning until 12:00, afternoon 12-17, evening from 17:00)
on this device opens with the pet already doing one thing, from ~0 s (the first tick after the
hello's perk). `_firstLook` marks it due when `hatch-opening-<device>-<slot>-<day>` is unspent;
`_openingTick` plays it once the body is free (`_freeBody`, no question, not the power-on screen,
no one-shot on the pet or the look's own trick or promise move due at 600 ms)
and spends the key then, so a look where a scene, a call, a question, a mode, a game or the status
holds the screen until `_firstMove`'s 6 s leaves it for the next look and gets the usual first move.
The pick is `openingPick`: `turnPick` over `openingOptions` (a fixed order, salt device + slot),
never the last opening in that slot on this device (`hatch-opening-<device>|<slot>`, pruned with
the day keys) while another applies. A line's perk and the hello's move wait it out
(`openingUntil`). No new copy, art or `.pet` class.

| opening | when it applies | what plays | calm |
|---|---|---|---|
| glass | a weather ambience on the glass | a held look (3 s) | skipped |
| furnish | a Woodland furnishing it can use | card-habitat's own act (`_habitatNext`) | its reduced act |
| basket | the basket shows a find | a walk right (`wander-r`), a perk on arrival | skipped |
| costume | in season, a hat seat | today's hat, no line (`_costume(..., null)`) | the hat |
| flair | a trait with flair | the flair | the flair |
| type | the type's idle adds (not mumble or perk) | its look, wander or hop | skipped |
| habit | the habit's idle adds (not speck or perk) | its look, wander, settle, munch or rock | skipped |
| pose | its signature (a child: its own extras) | the pose, 3 s | still frame |
| stretch | morning (sleepy frames drawn) | its sleepy frames (a yawn), then `stretch` | the yawn, still |
| dusk | the evening slot (not the sunset's time) | its cozy frames and a held look | the cozy frames |

Left out: holding a lantern (the lantern is a scene piece; holding needs art). A wall tablet
left on gets no opening at 13:00 or 18:30 (it has no new look then; slice 3's slot beats).

| run | looks | fresh3d | laterNew | rep7d | hello3d | first3d | rest3d | open1d | silent |
|---|---|---|---|---|---|---|---|---|---|
| reload | 28 | 27/28 | 14/14 | 18 | 5 | 7 | 3 | 0 | 0 |
| resumed | 28 | 26/28 | 14/14 | 17 | 3 | 4 | 3 | 0 | 0 |
| tablet | 42 | 22/42 | 24/28 | 5 | 0 | 0 | 3 | 3 | 29 |
| nostorage | 28 | 22/28 | 14/14 | 14 | 3 | 6 | 3 | 0 | 0 |

- **Against the baseline:** no opening repeats on consecutive days in a slot (`open1d` 0 in the
  reload, resumed and no-storage runs; was 2-3), where "perk>flair" opened 13-14 of 14 days. The
  bird's morning takes turns among its sing pose, its flair, a yawn and stretch, and a rock
  (performer); the evening among the cozy sit-and-watch, the sing pose, the flair and the rock,
  each on 2-4 of 14 days. The tablet is unchanged (only its day's first look is a look).
- `fresh3d` is up 1 (reload) and down 1-2 (tablet, no storage). No line changed; the idle picks
  shift with the random stream (an opening other than the flair draws no flair delay). The six
  no-storage evening looks that count as not fresh re-say the morning's dream and wish (the record
  dies with the page) and open with a move seen in the last 3 days; slice 3's evening beat is the
  fix there.
- Not yet in card-check: the plan's two `moments` checks (the opening differs on two shifted days,
  never under a scene, a call or a mode). The gate is in `tests/js/opening.test.js`; note that
  `oncePerDay` reads the real `Date`, so a day-shifted check needs the key cleared to re-arm.
- Bench: `--preset look` has a `look-opening` strip, each opening pinned (`look.opening`) at
  0.75, 2 and 6 s on the probe's virtual clock (`look.virtual`).

### Slices 3 and 3b (day beats, thought)

Built: the afternoon's beat, the one allocation rule and the thought of the day (card), and the
basket entry's `day` (server).

- **Afternoon beat** (`_afternoonBeat`, card-looks): the first look of the afternoon slot (`_daySlot`,
  slice 2's `daySlot` through a method card-check can stub) on this device, key
  `beat-afternoon-<device>`. The first that applies, never what this look already says:
  1. a find from today waiting in the basket (`house.basket_today` > 0): a teen or adult says one of
     `AFTERNOON_LINES.find` and glances over to the basket (`wander-r`, as the basket opening; not
     when calm); a baby with baby talk says `BABY.find`; a child skips it (the basket names no find);
  2. a moment from today this device hasn't told, as a bit (`earlier I watched the rain ♪`, ≤ 40),
     teens and adults; its key `toldbit-<device>-<hash>` keeps the evening's today line off it;
  3. the day's wish if its mention hasn't come (`wishmention-<device>`, spent with it), in the next
     turn of its words when a look already said it today, so not the morning's wording;
  4. the type's `afternoon` line (2 a type, turned), sharing the day's key with the thought.
- **One allocation rule** (`lookAllot`, world.js, pure): the existing order fills the look as before;
  the beat, then the thought, each take a free line at the end (free = `room`, which keeps the gift's
  and the follow-up's places); the first with no line is the look's one extra (`s.lookExtra`), queued
  by `_lookExtraTick` once the queue has drained and the pet is free (no question, follow-up or gift
  on its way), dropped unsaid after `LOOK_EXTRA_MS` (60 s); the rest wait. Every key is spent in the
  line's `then` (when said), with a `still` that drops a copy another look said first. No new timer.
- **The plan's two lines on a day's-first 13:00 look disagree** ("the afternoon beat then uses the
  extra line" vs the test's "no afternoon beat on top"). Built as the allocation rule says: the dream
  and wish as now, the beat in a free line or as the one extra. card-check asserts that.
- **Thought of the day** (`_thoughtWant`, `thoughtPick`): a teen's or adult's, `thought-<device>` once
  a day; `turnPick` over the type's 5 (salt: hatched_on), and on about 1 day in 3 (the day's hash) a
  weekday or part-of-the-year line from `DAY_THOUGHTS` stands in, never yesterday's. The year lines
  are by date (a month's 1st and 15th, early January, December), not a hemisphere's season. Babies and
  children: none. **One or the other:** the afternoon's type line and the thought share
  `thought-<device>`, so after a morning look (which says the thought) the type's afternoon lines show
  only when the day's first look is in the afternoon; branches 1-3 still come.
- **Server:** `model.add_find` writes `day` (the HA-local date it already passes for the collection) on
  each new basket entry; `basket_from` keeps a string `day` and drops any other; the tap's reply is
  unchanged (no day). The house view adds `basket_today` (known entries with today's day: a count,
  never which; stale past midnight until the next publish). An older save's entry has no day, so it
  never counts; an older server sends no key, so branch 1 never fires there.
- **Copy** (78 lines, within the rules, `scripts/copy-scan.js`): `afternoon` (2) and `thought` (5) for
  each of the 8 types in `PERSONA_FRESH`; `AFTERNOON_LINES` (2 find lines and the bit frame) and
  `DAY_THOUGHTS` (19: 13 weekday, 6 year), both in `COPY_TABLES`.
- **Tests:** `tests/js/day_beats.test.js` (the rule, the picker over 400 days and 8 types, the branch
  order, the copy's shape); pytest for the day's round trip, an old entry, `basket_today` and the house
  view. card-check (not run here): `moments` (one beat at 13:00 after 07:30, none at 14:00, the find
  beat and not for an entry with no day, a day's-first 13:00 look, the bit beat) and `personality`
  (once a day, never with the afternoon's type line, no repeat over 14 shifted days). pinAwake (and
  personality's start) count both keys as said, so older checks' looks queue what they did.
- **Left out:** a wall tablet left on gets no new first look at 13:00 or 18:30, so no slot beat there
  (its morning look is the only one, as in slice 2).

The probe now looks at 13:00 in every run (42 looks a run). `lineNew`: later looks with a line of their
own (new that day, not the hello). Before is HEAD at slice 2 with the 13:00 look added.

| run | looks | fresh3d | laterNew | lineNew | rep7d | hello3d | first3d | rest3d | open1d | silent |
|---|---|---|---|---|---|---|---|---|---|---|
| reload, before | 42 | 34/42 | 28/28 | 22/28 | 20 | 4 | 6 | 3 | 0 | 0 |
| reload | 42 | 39/42 | 28/28 | 28/28 | 26 | 4 | 6 | 3 | 0 | 0 |
| resumed, before | 42 | 36/42 | 28/28 | 23/28 | 18 | 3 | 4 | 3 | 0 | 0 |
| resumed | 42 | 39/42 | 28/28 | 28/28 | 27 | 3 | 5 | 3 | 0 | 0 |
| tablet, before | 42 | 22/42 | 24/28 | 8/28 | 5 | 0 | 0 | 3 | 3 | 29 |
| tablet | 42 | 26/42 | 27/28 | 15/28 | 8 | 0 | 0 | 3 | 1 | 21 |
| nostorage, before | 42 | 31/42 | 28/28 | 22/28 | 18 | 3 | 6 | 3 | 0 | 0 |
| nostorage | 42 | 31/42 | 28/28 | 28/28 | 23 | 3 | 7 | 3 | 0 | 0 |

- **Against before:** every 13:00 and 18:30 look on a reloaded or resumed page has a line of its own
  that day (28/28, was 22-23/28): at 13:00 the wish in other words (an unmapped house has no find or
  moment by then), and each morning the thought ("a fresh monday, a fresh start ♪", "the new year feels
  roomy ♪"). `fresh3d` 39/42 (was 34-36). `rep7d` rose as the new pools cycle (a count of distinct
  lines that come back). The tablet's changes are its idle lines' random draws: it gets no new look.
- No storage: the in-memory keys die with the page, so the evening says the morning's thought again
  (as the dream and wish already do).

### Slice 4 (slow surfaces)

Built (card only, no new timer, no copy):

- **One slow surface early.** The day's first look on a device (`slow-<device>` unspent: `_firstLook`
  calls `_slowArm`) arms one 20-40 s in (`SLOW_MS`). Then, with the body free and no question up,
  `_slowTick` picks in turn (`slowPick`: `turnPick` over `slowOptions`, salt the device) from what
  applies at that moment: the season's visitor (not under reduced motion, not a walker while the basket
  shows, not over your party), the infrared link (2+ pets, none today, a touched look: owner Q7 holds) and
  the glass mark (the switch on, not calm). Only the chosen one's wait moves: the visitor's `nextVisitor`
  to now (its repeat stays 4-7 min), the link's 1-3 min (`host.slowDue`), the mark's first-view and
  20-minute gates (`s.slowDue`; every other gate stands, owner Q1). Each starts by its own gates (`_free`,
  `_linkFree`, the director's busy owners), so a call, a question, a mode, a game, the status or a scene
  still wins. The day key is spent in `_slowStarted` when the surface starts; a look where it never could
  leaves it to the day's next look. A later look keeps the usual waits.
- **Weather that changed while away** (owner Q2). `hatch-glass-<device>` holds the weather classes the
  glass last showed in this browser (`weatherOf`: e.g. `dir-wet`, `""` when dry; nothing else). A first look
  on show compares once (`s.glassDue`, `_glassAway`); a class new since then plays the 90 s echo's
  shortened onset (`awayCue`, `away` in device-fx, offered through the director), at most once that day
  (`weatheraway-<device>`, spent when it plays). Rain to dry plays nothing. Reduced motion, the switch off,
  a busy body or an onset already on the glass: the still picture, nothing spent. The record then follows
  the glass while on show (`_glassKeep`, from `_dirSync`), never before the look's compare, so a snapshot
  or a tab back that paints first can't hide the change. Weather not known yet (none reported since a
  restart) waits, still due, and is never kept as dry. A wall tablet records what it shows while a look is
  on; weather that starts overnight (after midnight's new look, before the wake's first look) plays at the
  wake, usually to nobody.
- Guide: the marks and weather lines (owner answers 1, 2), the link's first-visit timing, and a "One slow
  surprise, early" bullet. card-check's `pinAwakeFn` spends both day keys, so nothing comes 20-40 s into an
  unrelated section.

`slow1st` (new probe column): a day's first look with the season's visitor, the link or a glass mark in its
45 s. Before is HEAD at 71141eb4 (with slice 6 in progress in the tree); after has slice 6 (deafd850).

| run | season, before | season, after | no season, before | no season, after |
|---|---|---|---|---|
| reload | 0/14 | 14/14 | 0/14 | 14/14 |
| resumed | 13/14 | 14/14 | 0/14 | 14/14 |
| tablet | 6/14 | 10/14 | 0/14 | 1/14 |
| nostorage | 0/14 | 14/14 | 0/14 | 14/14 |

- **Target met:** in season (from 2026-12-07, winter), every reloaded first look has one inside 45 s (was
  none): the glass mark and the snow hare on alternate days. A resumed tab already got the hare at once (its
  60-120 s first wait passed while hidden); it now gets the mark on the hare's off days too.
- **No season, one pet:** the mark is the only slow surface that applies, so it comes on every day's first
  look (at most once a day, as owner Q1 allows); with 2+ pets or in season it takes turns.
- **Tablet:** its day's first look is the 07:00 wake (nobody watching), so the 07:30 look gets one only on
  day 1. Its line columns move (no season: fresh3d 26 → 22, silent 21 → 24, open1d 1 → 6) with the random
  stream, not with what is said: with the arm off the run matches the baseline exactly, and a fixed 30 s
  delay instead of a random one gives a different spread (24, 27, 3). The reload, resumed and no-storage
  line columns are within one of before.
- Not exercised by the probe: the link (one pet) and the weather while away (the shot has no `device_fx`).
- **Tests:** `tests/js/slow_surfaces.test.js` (the chooser's turns, `_slowArm`/`_slowTick`/`_slowStarted`
  over fakes, the source hooks; `weatherOf`, `awayCue`, and `_glassAway`/`_glassKeep` with the real director:
  once a day, nothing kept, dry, weather not known yet, reduced motion, the switch off, a busy body, the
  record waiting for the compare); `rare_glass.test.js` (the early mark on the first view, its gates, then the usual wait).
  card-check (not run here): `winter` (the day's first look brings the hare 20-40 s in, before its own
  60-120 s, the key spent at its start; then the 4-7 min repeat; a later look arms nothing), `infrared` (the
  link at 20-40 s, touched only, its key spent at its start), `devicefx` (dry to rain plays the shortened
  onset once, the record waits for the compare; rain to snow later that day plays nothing; reduced motion
  shows the still sheen, nothing spent).

### Slice 5 (pools)

Built (card only, copy):

- **Hellos.** `HOUR_HELLO` (lines-fresh, in the copy scan): four per part of the day, named and a
  shared screen's nameless four. `_hourHellos` reads the part of the day through `_daySlot`, so the
  evening's hello now starts at 17:00 (was 18:00). A teen or an adult puts the four in the greeting's
  one bag (`[...four, "<name>!! hi!"]`): the bag keeps indices, the line is rendered at greeting time,
  and the pool's new size in the key starts a fresh bag. Babies keep their own set; a child keeps the
  slot's first hello, twice, as before (`_hourHello`, also the baby-talk sheet's). The bond and
  nickname lines and the type's hellos are unchanged.
- **Away-note frames.** `AWAY_FRAMES`, four, in turns (`_bag(s, "away")`), the bits unchanged; the
  sitter's sentence keeps its own. The plan's "today so far: I {bits}!" became "meanwhile, I {bits}!":
  the note covers the time since this device last looked, which for a morning look is mostly
  yesterday. The longest note ("I felt the first warm day and got a chore treat while you were
  gone!") takes 4 lines at 300 px, as the old frame did, and 5 with big text.
- **Resting lines.** Three more per type for `mood_content` and `mood_cozy` (48 lines), so the
  resting line turns over six (the server's sentence and five).
- Not touched: the type's own hellos (3 a type), which are now the top repeats.

| run | fresh3d | rep7d | hello3d | first3d | rest3d |
|---|---|---|---|---|---|
| reload | 39 → 41/42 | 26 → 27 | 4 → 3 | 6 → 5 | 3 → 2 |
| resumed | 38 → 41/42 | 29 → 31 | 3 → 2 | 5 → 4 | 3 → 2 |
| tablet | 22 → 24/42 | 9 → 10 | 0 → 0 | 0 → 0 | 3 → 2 |
| nostorage | 30 → 33/42 | 21 → 23 | 3 → 3 | 6 → 6 | 3 → 2 |

- **Top repeats, before:** "today I watched the sunset! ♪" (14 days), "mm, Sam! comfy day ♪" (10), "Sam!!
  hi!" (9), "Sam... hi hi ♥" (9), "oh hey, Sam... ♪" (8), "morning, Sam!" and "evening, Sam!" (7), "mm,
  prime nap hours now..." (7, gap 2). **After:** the sunset (14), "Sam... hi hi ♥" and "mm, Sam! comfy day
  ♪" (8), "oh hey, Sam... ♪" (7), "mm, prime nap hours now..." and "a lazy sort of afternoon ♪" (7, gap 2),
  "Sam!! hi!" (6), "la... la... ♪" (5). The hour's hellos left the list: 13 distinct hellos in the reload
  run's 42 looks (was 7), none on more than 4. What repeats now is the mellow type's own three hellos
  (the coin's half). The resting line spreads over six (was "all good" and "taking it easy" 15 looks
  each, now no line over 9).
- The away note never comes up in the probe (an unmapped home's only bits are naps, and the evening
  has the today line): its frames are covered by `tests/js/sitter_life.test.js` and card-check.
- Both runs had the season work's uncommitted files in the tree (the probe runs with no season).
- card-check (not run here): `types` (personality lines allow five for the two moods; the half rule's
  and the shared screen's hellos read `HOUR_HELLO`), `moments` (the away note's
  bits in any frame: the first look, the recap) and `finds` (the found bits); `photos` (the baby-talk
  greeting, any hour hello).

### Slice 6 (find dreams)

- **Seed:** `model.add_find` (now takes `now`) seeds `{kind: "find", id, world}` for every find,
  basket or straight to the collection, keeping only the latest find's seed so a day of finds
  leaves the other moments' seeds alone. Paths through it: the find clock (`roll_find`), a
  visitor's find (`leave_find`, now takes `now`), Hop's tidy and Crate push's neat round. Not
  through it: a friend's gift (the bond's, never the house collection, R3) and the outing's ridge
  sea glass (`outing.py` writes the collection itself, player-started; left alone).
- **Morning:** `find_dream_day` (crc32 of the pet plus the day's ordinal, mod
  `FIND_DREAM_EVERY_DAYS` = 3): exactly one morning in three, never two running, the same in every
  process. On that day a find seed beats every other seed (a visitor's too); a picked dream still
  wins. Any other day the find seed is ignored and the rest runs as before (no extra rng draw, so
  an old save's dreams are unchanged). The dream carries `plain` (that morning's `plain_dream`).
- **Wire:** the life stage's `dream` attribute keeps `id`, `world` and `plain` for a `find` (as a
  visitor's keeps id and world; a find names nobody). `house.dream` is unchanged (media only).
- **Card:** `DREAMS.find` names the find from worlds.json (`findOf`), `FIND_DREAMS` in turns by
  find morning: `turnPick` over `floor(day / FIND_DREAM_EVERY)` (the card's mirror of the rate,
  the node test checks they match), since find mornings fall 3 days apart and a by-day turn would
  start a fresh cycle each one; one salt, so every screen and every find agree. A name too long for
  its turn takes the next turn (the plan said straight to plain; this names the find more often);
  none fits (only "message in a bottle") or an unknown id: `DREAMS[plain]`; no plain, no line.
- **Skew:** an older card reads `DREAMS[kind]?.() || null`: a `find` dream says no dream line that
  morning, no error (it had no generic line). An older server never sends `find`. From now on
  `dreamText` (ui-copy) gives a kind with no entry the sent `plain` dream, else the trait's
  subjectless "I had such a big dream last night..."; a known entry's null (an unknown visitor)
  stays unsaid. The guide's dream paragraph says it.
- **Tests:** pytest (the seed on every path and full basket, one in three over 30 days for two
  pets, another hash seed, the pick wins, find over visitor and moments, off days unchanged, the
  save round trip, the sensor's attribute); `tests/js/dream_lines.test.js` (every find's lines
  within the copy rules, turns on find mornings at every offset, fallbacks, `dreamText`). card-check `moments` (a find dream names the acorn; an
  unknown one says the plain dream): not run here.

### Art (2026-12-05)

- 7a: all six worlds' projects drawn with Luna (6 calls, one each, no retries) and cut to
  32×32 canvases (4 px art pixels, like the floor decor): a twig den, a pebble cairn, a
  cushion fort, a sandcastle, a reed raft, a stardust jar. Not committed until slice 7a
  wires them.
- 7c new year: 3 lanterns (a red paper lantern, a pot of sparklers, a bell on a post) on
  winter's 120×104 canvas, and an iced bun (2 calls). Not committed until 7c S1.
- 7b needs no art (the woodland snail).
- Slice 1 fix after Luna's review: the greeting bag's key carries its pools' sizes, so a
  bond step or a new nickname starts a fresh bag instead of shifting indices.

### Slice 7b (snail after rain)

- **Window (server):** `model.after_rain_start` from the coordinator's `_check_ins` on a weather
  change `rain_stopped` or `rainbow` (home.py sends them only while the pet is awake and out of its
  egg): in the day visitors' hours, HA local 09:00-18:00 (`VISIT_DAY_STARTS[0]` to
  `VISIT_DAY_STARTS[1] + VISIT_HOURS`), the state gets `after_rain = {day, world, from: now,
  until: now + AFTER_RAIN_HOURS (2) h, credited}`, at most one a local day (a later stop that day
  keeps the first window). Saved and loaded like `visit` (`_after_rain` sanitizer: an old or
  damaged save loads None; salvage keeps it; `lay_egg` carries it). Not dependent on the day's
  regular visit.
- **View:** `house.after_rain = {day, from, until}` only while open (absent otherwise, never on a
  sensor); `day` is HA's, for the card's once-a-day key.
- **Credit (decision):** at the window's end (the `_daily_visit` tick, seen or not, any stage) the
  snail joins the collection with `setdefault` (a first meeting keeps its day), only in a world whose
  roster has a `snail`: today woodland. The other worlds get no credit, since their finds pages
  have no snail art. A window from another world (the device moved worlds) credits nothing.
- **Worlds with a ground:** all six. Every world in worlds.json has a `ground` and walkers on the
  `.vis.walk` floor line, so none is left out, nightsky included: the screen's night or dim class
  comes from the scene (the clock and sleep), not the world, so by day its screen is a day screen
  like any other. The snail plays only on a day screen (`_screenDark`), as a day visitor does.
- **Card:** `_visitorTick` after the day's visitor fails: `_rainSnailDue` (the window open by
  `serverNow`, a day screen, no season visitor on), then `oncePerDay("visit-rain-<device>")` on the
  window's day, then `_visitorStart(s, snail, {world: "woodland", count: false, rain: true})`. That
  uses woodland's art in every world, VISITOR_PLAY.snail's walk and pace, and the visitor's guards,
  ledger timers and reduced motion (the still visit). Under `rain` there is no pair, no
  `virtual_pet/greeted`, no friend count and no "seen today" entry. The greet is its own
  `rainsnail` (its two lines `RAIN_SNAIL_LINES` and `VISIT_LINES` in a bag of their own, baby talk
  and persona through `_lines`; never the favourite's or a friend's line).
- **One a look:** `_visitorStart` marks `s.lookVisit` ("visit" or "rain"; a party guest doesn't), and
  `_newLook` clears it. While it is set, no other world visitor starts on that look: the snail
  never comes on the day's visitor's look, and the reverse holds too (a late visit is dropped). On a
  wall tablet that never starts a new look, that means one or the other that day.
- **Tests:** pytest `tests/test_visit.py` (once a day, not before 09:00 or from 18:00, kept on a
  second stop, credit in woodland at the end and its first day kept, none in pond or from another
  world, credit before the next day's window, save, load, salvage and damage, HA: the view, a
  reload, expiry and credit). `tests/js/rain_snail.test.js` (live, once, reload, before, after,
  none sent, dark, season visitor, the day's visitor's look, not free; the start's options and
  art; the greet's bag; copy rules). Bench: `--preset visitors --only visitors/rain-` (all six
  worlds; pond and terrarium checked: the snail sits on the floor line). card-check `visitors`:
  one row (in the window, once, woodland's snail walking; none after it), and `hush` pins
  `_rainSnailDue` off for the other sections. Not run here.

### Slice 7a (little project)

- **Days:** `projectDay(device, date)` (world.js): each device's 7-day cycle starts on a weekday of
  its own and takes one of the four ways to put 3 days in its first 6 with a gap between each
  (`PROJECT_WEEKS`), picked by a mixed hash of the cycle; the 7th is always off, so exactly 3 in 7
  and never two days running, across cycles too. By `dayOrdinal(turnNow())`, so card-check's day
  shift moves it. (Plain `turnHash % 4` was not enough: FNV's low bits barely move between cycle
  numbers one apart, so most devices shared the same weeks; the hash is mixed once more.)
- **Which and what stage:** `PROJECTS` (one per world: twig den, pebble cairn, cushion fort,
  sandcastle, reed raft, stardust jar; art `project_<world>_<1|2|3>`), picked by `turnPick` over the
  world's list so more can join. `projectAt(world, device, slot, date)`: the stage is the slot's
  (`_daySlot`: morning 1, afternoon 2, evening 3). Night: stage 3 stays, dimmed with the room
  (`.night`, `.dim`, `.faded` filters as the background's); the bench's night, asleep and night-sky
  shots read naturally (the stardust jar glows). The small hours (a "morning" before 05:00) are the
  evening before's: its project finished, or none, never a new one begun at midnight.
- **Card:** `<img class="project">` right after the screen's background, so the pet, poops,
  visitors, the season and the basket all stand in front of it. `_projectSync` (card-layout) from
  `_renderSlide` and every `_tick`, so a slot turning on a wall tablet grows it with no timer of its
  own; none on an empty, reloading or egg slide, in a care scene, a game or mode (`_owned`), or the
  infrared link; hidden under the status page and in fetch (CSS). Shown on shared screens (not
  personal). Static, so reduced motion changes nothing (its .5 s fade is a transition the global rule
  drops).
- **Placement rule:** the floor line left of the pet's box (which starts at 26.75%): `left: 2.5%`,
  `bottom: 4%`, 23.25% wide (32 world cells, so its art pixels are the pet's size), in percent so
  `--px` rounding never pushes it into the pet; the porthole 10.2% in from its round corner and 16%
  wide. The right side is the basket's, the season's lantern and sweet, a right-hand visitor's and
  the balloons'. It fades out (`:has`) while a walker visitor stands on the left (`.vis.walk.ltr`).
  It is off (`_projectSync`, so the afternoon line doesn't name it) while the sitter is in or your party
  is on (the cake is on the left). Checked on the bench at 300, 330 and 420.
- **The right side (coordinator, 2026-12-05):** with a furnishing in the left habitat spot (woodland)
  the project goes right (`data-side="right"`, the CSS places it): `right: 2.5%`, the same width,
  so it starts at 74.25%, clear of the pet's box (73.25%); the porthole mirrors its left rule. The
  right is taken (then it is off: both sides held) by a furnishing in the right spot, the season's
  lantern or sweet, or the basket and its reveal (nothing fits between the pet's box and a lantern at
  78% or the basket at 86%); it fades for a visitor standing on the right, as on the left.
  Bench `furnished-*` at 300, 330 and 420 (left: on the right, stages 1-3; both: none; left with
  spring's or winter's lantern: none; left with the basket: none; a right visitor: faded), in Chromium
  and Firefox: the `.json` boxes show no overlap but the pet's CSS box (75% against its 76.7%, the
  robin's drawn body ends before it in the shots).
- **Line:** the afternoon beat's branch 3b, after the wish and before the type's line, teens and
  adults, while it shows: `AFTERNOON_LINES.project[id]` ("my twig den is coming along ♪"; six lines
  within the copy rules, scanned by copy-scan as part of AFTERNOON_LINES). No opening change.
- **Tests:** `tests/js/little_project.test.js` (70 days per device: 28-32 on, never two running;
  700 days: exactly 300; devices not in step and weeks that vary; stage by slot; the small hours;
  off days; one project per world and its art on disk; `_projectSync`'s hides; called from render
  and tick with no timer; the CSS spot clear of the pet's box and its yields; the lines' copy; the
  beat's order). Bench `--preset project` (66 shots, `project` pin, `<shot>.json` with boxes and
  overlaps): all six worlds × three stages at 330, woodland and tidepool at 300 and 420, spring and
  winter lanterns, the basket, visitors left (yields) and right, the sitter, furnishings left (yields)
  and right, the party (yields), three messes (drawn in front of it; reads fine), night, asleep, 02:00 and a day off; read by eye, no overlap with the
  pet's drawn body, the bubble, the basket or a lantern. The fresh probe lists `project:<stage>`
  among a look's surfaces. card-check `decor`: two rows (out on some of 14 shifted days and off on
  others, never two running; stage by slot), and `hush` pins `_projectDay` off for the other sections.
  Not run here.

### Closing review (2026-12-05, at `492ae7cb`)

Luna reviewed slices 1-2, 3-3b, 4+6 and 5+7b+7c; every confirmed finding is fixed (`0c2e0cbd`,
`86318eaa`, `1b5869b1`, `0fcedc0e`, `e83c6b5c`). One was rejected: in a one-pet home out of season
the glass mark is the only slow surface, so it comes early on most days' first look. That is owner
answer 1 (at most once a day), and the regular wait starts again after it. An independent reviewer
then reran everything: node 1,421 pass (9 skipped), pytest 3,158 pass, ruff and the copy scan
clean, no new network call, timer or motion class outside the rules. Verdict: ready with notes.

Probe at `492ae7cb` (14 days, unmapped adult, no season):

| run | fresh3d | laterNew | lineNew | hello3d | first3d | rest3d | open1d | slow1st |
|---|---|---|---|---|---|---|---|---|
| reload | 40/42 | 28/28 | 28/28 | 0 | 2 | 2 | 0 | 14/14 |
| resumed | 40/42 | 28/28 | 28/28 | 0 | 2 | 2 | 0 | 14/14 |
| tablet | 24/42 | 25/28 | 11/28 | 0 | 0 | 2 | 6 | 1/14 |
| nostorage | 34/42 | 28/28 | 28/28 | 3 | 6 | 2 | 0 | 14/14 |

**Known limits (against the Target):**

- **Resting lines within 3 days: settled 2026-12-21.** This list first said that 6 lines over
  about 3 looks a day must repeat. That was wrong: the line changes once a day, not once a look,
  and every repeat came from the join between two of `turnPick`'s shuffled cycles (6 lines: 2.3
  repeats in 14 days; 20 lines: 0.2, over 200 pets). `turnPick` now keeps any list of 7 or more
  over 3 days apart across the join, and each type has 6 lines for each of content, excited, cozy
  and bored (80 new lines), 7 with the server's sentence. Probe: `rest3d` 2 → 0 in all four runs.
- **First-look lines within 3 days:** 2 in 14 days (reload, resumed), 6 with no storage.
- **A wall tablet left on:** it makes no new look after its 07:00 wake, which nobody watches, so
  it gets no part-of-day beat, no early slow surface (1/14) and its openings repeat on
  consecutive days (6). The fix is a "someone is looking" signal (a touch, or presence near
  the screen) that starts a look; tracked in TODO.md.
- **No storage:** hellos and first lines repeat more (3 and 6), as expected with no memory.
