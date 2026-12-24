# Card bench

Screenshots of the **real** `hatch-pet-card.js` (built from `src/card/` by
`scripts/bench.js` itself) without Home Assistant: fast
(about 100 ms a shot) and deterministic. For art reviews, shell work and README
shots. It loads the card unchanged, gives it a fake `hass`, and serves sprites,
`worlds.json` and fonts from this repo. Nothing leaves localhost.

## Run

The repo has no `node_modules`; point `NODE_PATH` at a checkout with Playwright
(and its Chromium). `BENCH_BROWSER=firefox` runs the same shots in Playwright's Firefox (Gecko,
the owner's browser; desktop Firefox at the shot's width, not Firefox for Android):

```sh
export NODE_PATH=/path/to/node_modules
node scripts/bench.js --preset shells     # 144 shots, ~8 s
node scripts/bench.js --preset species    # 1230 shots, ~35 s
node scripts/bench.js --preset signature  # species nature N4: every adult with a `signature`, content beside pose frames 1 and 2, a day and a night sheet
node scripts/bench.js --preset nature     # species nature N1: each sky's reaction line (both lines, 330 and 300, calm), the sunset and morning lines per clock, a baby and a child with none; **N2** adds 39 shots: an idle species line per habit and the two glow cells (330 and 300, calm so the line is the shot), a solo, a social watcher's and a social explorer's visitor greeting, a builder host's link line, the longest lines in mono and big text, a baby and a child with none; **N3** adds 34 shots (`--only nature/note-`): the status page's "nature" row (the longest note per world at 420, 330, 300, big text and the porthole; a teen, a child, a baby, and an egg with no row)
node scripts/bench.js --preset ui         # status, game picker, bubble
node scripts/bench.js --preset mode-icons # shell modes 4A: the four table modes (left_right, higher_lower, dig, hop) with their pixel icons at 284/300/330/420 and dpr 1-3, plus Hop's armed special and blocked keys; writes `mode-pass.json` (the .toy and .cap rects, caption fit, the per-width .toy floor 39.5/43/44, each icon a 96x96 `icon_mode_*` at 24 px). Shot fields: `mode: "table"` + `modeId`, `modeSpecial`, `modeKeys` (blocked keys), `modeCount`; `--mode probe` is the probe mode
node scripts/bench.js --preset sitter-looks # sitter S3b: every finish's sitter in stand and wave, each at night (doze in the chair), a slide in and a round, grove.
node scripts/bench.js --preset sitter-full # sitter S3c: each full sitter's arrive, one round pose, night doze and one idle (rotated), a few walk-outs, then the gingham granny in every pose of her row.
node scripts/bench.js --preset sitter-life # sitter S3a: every pose of the base sitter beside three species (two frames each), the arrive, leave and round beats at fixed times, night, reduced motion. One-off: `--sitter-pose <pose>[:frame]`, `--sitter-look <finish|base>` (whose sitter: a look, else the base; default the pet's own shell), `--sitter-beat arrive|leave|round-feed|round-play|round-clean|round-medicine:<ms>`; each implies `--sitter day`
node scripts/bench.js --preset alive     # device-alive slice 2: the caps at rest, pressed, pending, failed and mixed, 420/300, day and reduced motion (the still tones); slice 3B adds `alive/rain-*`: the rain on the glass at rest, onset, echo, clear, with a line, the status sheet and the game picker open, night, backlight, reduced motion and the switch off, 420/300; slice 4B adds `alive/<snow|fog|storm|wind>-*` (rest, onset frames, echo, end, a line open, a dark shell, reduced motion, switch off) and `alive/moon-*`
node scripts/bench.js --preset finishes   # 576 shots: every shell finish, every world
node scripts/bench.js --preset settings         # the gear's sheet, 420/330, day/night (every section open), then folded: as it opens and each section open at 420/330/300, mono, night, big text
node scripts/bench.js --preset settings-shared  # the same on a shared screen
node scripts/bench.js --preset resting    # 21 shots (R1): the label and breathing pose at 420/330/300, night, mono, idle and baby lines, sick and asleep (no label), the status line, the settings row at 420/330/300, night, mono, big text, off, shared (read-only)
node scripts/bench.js --preset settings-s7 # 18 shots: the sheet's sub-headings, bedtime row (12/24 h) and N24 at 330 and 300, day, night, mono, big text
node scripts/bench.js --preset lay        # 9 shots: the lay sheet (settings S2), two worlds at 420/330, big text, a pick, a pick made in HA, a waiting world
node scripts/bench.js --preset name        # 25 shots: the name sheet (settings S3) at 420/330/300, empty and 20-character, each error line, baby, night, dim, big text, mono; the status page's name row
node scripts/bench.js --preset picker     # the shell picker: egg (locked) and teen, 420/330
node scripts/bench.js --preset winter     # winter lights at 330: worlds day/night, mono night, hats, snow hare, auto, holiday names
node scripts/bench.js --preset seasons    # ha-signals H7: the eight season-start lines at 330, the journal's season labels at 420/330
node scripts/bench.js --preset visitors   # 34 shots at 330: every world visitor greeting, beats, night, calm, baby, child, the snail after rain per world
node scripts/bench.js --preset visitors-friends --sheet   # 18 shots: every visitor greeting as a friend (fresh-expand E3), a sheet per world
node scripts/bench.js --preset visitors-rare --sheet      # 11 shots: a pair day per world and a guest from the next world (fresh-expand E10)
node scripts/bench.js --preset finds      # Every find, the baskets, sparkle, V3, baby, calm, compact. --only request- checks the basket, lay and close targets together on all six shells at 284/300/330/420 px.
node scripts/bench.js --preset gifts      # 11 shots: a gift's first look, V5 (longest name), V6 made/found, V7 baby, calm, compact, asleep
node scripts/bench.js --preset look       # at 330: a fresh morning look and a resumed tab at 5, 10, 20, 30 s (fresh-moment); each slot opening at 0.75, 2 and 6 s (daily-variety 2)
node scripts/bench.js --preset collection # 21 shots: the finds page, each world at 420/330, shared, empty, all met, mono, an older server
node scripts/bench.js --preset memorytags # 17 shots: the big day's typed step in two screens (memory's tag chips, then the field with the pick over it) at 420/330/300, weekend, porthole, big text, mono, memory off
node scripts/bench.js --preset deeds      # deeds D1-D5 and memory M1, M3, M4: 55 shots, each deed's line in the bubble (a cure, a granted wish, a best, a first, games together, the shell, name or furnishings you picked, a tidy board, an answered call, an outing, the pat flop; a tuck and a wish by someone else's name), later the same day, the day after and "the other day", the longest line at 300/420, big text, porthole, mono, a child. Shot field `visitNote`: one note of the visit reply through the card's own `_note`
node scripts/bench.js --preset memory     # 13 shots: the "things you told me" page (memory M3a): the link, the gate, the shared fixture at 420/330/300, empty, one pattern, long (top and end), failed, big text, mono, memory off
node scripts/bench.js --preset bigtext    # 18 shots: "big text" on, every status-box page at 420, 330 and 260
node scripts/bench.js --preset everyworld # 10 shots: the journal's "every world" page, none / some / all raised, 420 and 330, big text
node scripts/bench.js --preset dig        # 22 shots: the Berry dig at 420/330/300, calm bee, the picker at 300-420
node scripts/bench.js --preset crate      # Crate push: 45 shots, each world's skin at 300/330/420 (the board at the start and solved) and the three levels in woodland. Shot field: `view: "crate"`, `crate: {level, moves, take}` (`moves`: "win" or letters, played through the card's `_crateMove`); `crate.hint` ({kind: step, letter, push} or {kind: stuck, back}) answers the hint key and shoots the pulse; `--preset cratehint` is its 6 shots (320 and 420, three levels); boards are `dev/bench/crate-boards.json`, made by `scripts/crate_bench_boards.py` from crate_push.py
node scripts/bench.js --preset hop        # Hop ships 2b-4b: 156 shots, the picker with the Hop row at 300/330/420 (open, solved, tidy), a reload on a solved and a tidy day, then per family the board at start, a lit cell, spent, solved and tidy at each width, a blocked key, a baby, calm, and per twist world the board at start and its twist's state: woodland's stumps and hearth's rug after a move that lands off its named cell, terrarium's crackle half-sunk, tidepool's pools as stones and as water, pond's ripple after its chain sinks, nightsky's dark cells unlit and lit
node scripts/bench.js --preset decor     # art S5: 77 shots, each world's three floor pieces on the left at 420 and 300 (300 is compact: no decor), day and night, one in-season shot per season, and the feed and snack scenes with a piece on the left. Shot field `deco`: a piece name (left) or `{left, right}`, each a pool of one; without it the world's own pools stand
node scripts/bench.js --preset project   # daily-variety 7a: 66 shots, the pet's little project in each world at its three stages at 330, woodland and tidepool (the porthole) at 300 and 420, then beside a season's lantern, the basket, a visitor (left: it yields; right), the sitter, a furnishing, your party, three messes, at night, asleep, the small hours and a day off; and a furnishing on the left at 300, 330 and 420 (the project on the right; none with both furnished, a lantern or the basket on the right; faded for a right visitor). Each writes `<shot>.json` (`project`: its art, stage, boxes in screen percent and the boxes it overlaps)
node scripts/bench.js --preset feed       # care B1: 135 shots of the feed scene: variants A-D every 200 ms, the push-away before and after the gate, the hold and exit, 300 px with poops, the child ladder, water and night-sky worlds, extras, breakfast and supper, resting, big text, mono, reduced motion
node scripts/bench.js --preset bowls      # care B1: 480 close-ups, every feed bowl at full, 2/3, 1/3, gone (330/420, day/night), a sheet per world and scene, and the clip's pass rule (bowl-pass.json); care B2: and, for the 25 species with no bowl_rim, the feed scene just before, at, and after a bite's whole-bowl dip (a sheet per world, `bowls-<world>-dip`)
node scripts/bench.js --preset motion2    # motion ship 2: 35 shots at 330, the edge-on swap (egg, baby, teen, adult at 0-150 ms), the sheet closing, the counter flipping, a find landing, each paused mid-motion and once under reduced motion
node scripts/bench.js --preset mono       # the mono screen: 2498 shots, ~2.5 min, plus the pass rule
```

PNGs land in `dev/bench/out/` (gitignored; `--out DIR` to move it). A preset
also writes contact sheets to `out/sheets/` (`--no-sheet` to skip): `shells-420`,
`shells-330`, `ui`, `picker-card` and `picker-screen`, one `finishes-<world>` per world (each finish on that
world's own shape, 420 and 330, day and night), and one `species-<id>` per species (rows run stage by stage,
columns mood by mood). `--only TEXT` keeps only shots whose name contains TEXT.

## One-off shots

```sh
node scripts/bench.js --species fox --stage adult --mood hungry --world woodland \
  --shape moon --color '#aa3366' --scene night --width 330 --dpr 2 --name fox-night
node scripts/bench.js --shots my-shots.json
```

A shot list is an array of shots, or `{ "defaults": {...}, "shots": [...] }`.
A shot (all optional):

| field | meaning |
| --- | --- |
| `name` | output path under `out/`, without `.png` |
| `species`, `stage`, `mood`, `world` | the first pet (default: the world's first species, adult, content, woodland). Stages: egg baby child teen adult. |
| `pet` | more of the first pet: `keepsake` (a find id of its world: the find it treasures), `name`, `age_days`, `flags`, `energy`, `weight` (none by default: the row shows –), `hunger` (none by default; a feed scene needs one), `hatch_minutes`, `raised` (ids, or `"world"`: three of its world's), `next_egg` (a name), `next_world` (a name), `lay` (`true` or `{egg_world}`: the lay request, the next-egg select and `egg_roster`; settings S2)... |
| `pets` | a number (extra pets are children from the world's roster) or an array of pet overrides; the first is on show, the card gets its dots |
| `empty`, `admin` | `empty: true`: no pets at all (the first-run card, its "add a pet ›" for an admin); `admin: false`: the viewer is not an admin (default admin). The fake devices carry a `config_entries` id |
| `shell` | `{shape, color, bezel, finish}` over the world's own; `finish: "none"` drops it. Shapes: egg tank house porthole pad moon |
| `scene` | `day` (default), `night`, `dim` (lights out), `rain` |
| `project` | the pet's little project (daily-variety 7a): `1`, `2` or `3` pins it out at that stage (its slot through the card's own `_daySlot`), `false` off. Unset: off, so no other shot changes with the pinned day, except a `look` (the fresh probe: the card's own day pick, and `project:<stage>` among its surfaces). `projectSmall: true` leaves `_daySlot` to the clock (a `time` before 05:00 shows the evening's). Writes `<shot>.json` (`project`) |
| `season` | `false` (default: no seasonal touches), `"auto"` (by `time`), or a season key such as `halloween` |
| `time` | pinned clock, ISO (default `2026-06-15T12:00:00Z`; the browser runs in UTC) |
| `width` | card width in px (420, or 330 for the compact layout); `dpr` pixel ratio |
| `view` | `card`, `status` (status screen), `settings` (the status screen's gear sheet), `picker` (the sheet's shell picker; needs `shellOptions`), `journal` (see below), `everyworld` (the journal's "every world ›" page; `journal: {raised}` sets what's drawn), `collection` (the journal's "finds ›" page; see `collection`), `games` (game picker), `lay` (the lay sheet: needs `pet: {lay: true}`), `name` (the name sheet a lay opens, settings S3: an egg or baby pet with a `generation`; `nameText` is what is typed in the field, `rename` an error code the fake server answers a tap on "name it" with) |
| `shellOptions`, `shellFinish`, `shellLocked` | the lead pet's `shell_finish_options` (finish keys it may wear), `shell_finish` (its pick, default none: the world's own) and `shell_locked` (`{key: stage}`). Without `shellOptions` the card has no shell row, as with an older server |
| `board` | with `view: "board"` (opens the board through the card's own `_hopOpen`): `{fixture, moves, take, spent, special, lit, reply}`. `fixture` names a board in `dev/bench/hop-boards.json` (made by `scripts/hop_bench_boards.py` from the server's own generator, never a random draw; a board in another world than woodland is named `<world>-<family>-<stage>`, and each fixture's `landing` is the shortest move list whose last move lands off the cell it names, a stump's twin or past a rug, or null; `acted` is the shortest move list that shows the board's twist acting, the landing on a stump or rug board, a crackle half-sunk or a ripple's chain sunk, or null); `moves` is `"win"`, `"tidy"` or a letters string played through the card's `_hopMove`; `take` takes that many back; `spent` plays until the specials are used; `special: true` arms the special key; `lit: "first"` or a cell index taps a cell once (the lit state); `reply` replaces the `hop` service's answer (a refusal or a malformed board); `parity: 0` or `1` pins the move count's parity (a tide pool is a stone on 0, water on 1); `lantern: "lit"` sinks the lantern, so the dark cells are lit. `done: true` or `"tidy"` makes the board reply say the day is already solved or tidy (a reload on the same day: the nest, no path). The fake `settle` answers a plain `ok` (`settleReply` in a shot replaces it); `hopDay: "solved"` or `"tidy"` sets the life-stage sensor's `hop_day` for today, so the picker's Hop row reads that state. Writes `<shot>.json` (`hopInfo`): the overlay (`box`), the cell and the key size (the shell's `.toy` width, the keys are the shell's eight buttons since shell modes slice 3), the grid's `margins`, `centred`, `clipped`, `mode`, boxes, overlaps, each key's on/off state, aria label and caption (`keyState`), each labelled cell's aria label (`labels`), and the twist state (`parity`, `half`) when the board has it. `view: "games"` with `hop: true` shoots the picker with the Hop row (`pickWait: 2600` holds it until the long prompt has become "pick a game!"; every picker shot writes its rects and overlaps to `<shot>.json`) |
| `preview` | in the picker, the tile tapped: that finish on the live shell, unsaved (`""` is the world's own) |
| `fold` | with `view: "settings"`: which section of the folding sheet is open, `"screen"`, `"you"`, `"pet"` or `"shared"`, or `"none"` for the sheet as it opens (four headings). Unset: every section open, as the sheet was before it folded, so a `scroll` to any row still finds it |
| `scroll` | a selector in the status box brought into view (the picker scrolls), e.g. `.tile.now` or `.sec[data-group="specials"]` (its top just under the back row) |
| `lines` | a selector in the card: how many lines its text wraps to, written to the shot's `.json` as `{lines}` (N3's note-length measure, e.g. `.naturerow > span:last-child`) |
| `journal` | `true` (`--journal`, which also sets `view: "journal"`) or an object over the journal attributes the card reads (`raised`, `journal`, `generation`, `traits`, `memories`) |
| `mine` | `true` (`--mine`) or an object over it: the viewer's own view the private channel would send (a bond, notify me, my day, my birthday kept), so `you two` and the sheet's personal rows show. An array gives each pet its own (`[{open_on: true}, {}]`: the favourite's heart on the first pet's dot only) |
| `parties`, `houseBirthdayIn` | `--parties 2025,2026` (mine's keepsake years, journal 4.3; with `--journal` the shot waits for the party prints, 7.2: `--journal --parties 2026 --journal-scroll .pparty`; the `birthday` preset's `birthday/journal-*` shots, fox adult at 420/330 and axolotl child) and `--house-birthday-in <1-3>` (the visit reply's tip-off through the card, 4.4) |
| `yourBirthdayIn`, `callMe` | `--your-birthday-in <0-5>` and `--call-me <name>`: mine's `birthday_in` (with `birthday_year`, the page's year) and `call_me`, as the private channel sends them (birthday plan 3.6); they give the slides a `mine` if there is none |
| `yourBirthdayAfter` | `--your-birthday-after`: mine's `birthday_after` (with `birthday_after_year`, the page's year), the day after your party (plan 7.4): a `care: "feed"` shot serves the leftover slice (`birthday/after-feed-1800` in the birthday preset) |
| `power` | the low-battery gag pinned mid-play: `battery` (one bar, first line) or `line` (full battery, second line) |
| `partyDay` | `{treatToday?, season?}` (birthday plan 3.6): runs the card's `_seasonTick` and `_partyTick` three times on the frozen slide, so a `--your-birthday-in 0` shot shows the first look's confetti and hat and the props; `treatToday` pins the season's treat to today first (Thanksgiving's turkey); `blow` taps the cake and waits out the wish's beat (the candles out, plans 4.1, 8.1), `blow: "ask"` shows the wish's ask instead; `pop: n` taps the balloons n times (plan 7.1), the shot 120 ms after the last tap so its puff shows. `bench.js` writes `party: {costumes, props, confetti}` to `<name>.json` |
| `costume` | `{season, art, frame}`: the costume put on through the card's own `_costume` (frame 1 or 2 showing). `bench.js` writes the seat it used (`_frames(s)[0]`, `drawn`, `_hatSeat`) to `<name>.json` beside the PNG |
| `pet.character` | the first pet's own character as `sensor.life_stage` carries it (`{quirk, style, voice_semitones, talk_pace, idle_pace, notice_seconds, shrug}`, model.character_for): a baby's or child's quirk row on `view: "status"`, its style on an `idle` or `moment` line. Unset: the plain pet, as before |
| `pet.personality`, `hatched_on`, `upbringing` | the first pet's type (teen or adult), birth date and upbringing as `sensor.life_stage` carries them; `pet.reason` / `pet.reason_key` put the server's mood sentence on `sensor.mood`, so the mood line (P2b) shows through the card's own `_say` |
| `idle` | `{mood, draw}`: the pet's idle mumble through the card's own `_idle` (a mumble, the type's side of the coin). With the pet's sky flag up (`pet.flags`) it is the sky reaction instead (species nature N1); `draw` (0..1) is the draw after the delay, which picks one of its two lines. `species: true` (N2) forces the species' own action line instead: the persona's coin to fail and the species roll to pass (draws: the delay 0, the move 0, [a neighbour roll over the odds, with a second pet], pick(lines) 0.1, [the coin 0.9, a typed pet only], the roll 0.1, then `draw` for the cell pick: 0 the first cell, .99 the second). `pose` (1 or 2, N4) makes "pose" the only move, so the child's own extra or the adult's `signature` plays through `_idle`, held on that frame |
| `moment` | a public moment (`{type: "sunset"}`, `{type: "good_morning"}`) put through the card's own `_moment`, the line it says shown in the bubble (species nature N1: the clock lines) |
| `ask` | a question kind (`catchphrase`) put through the card's own `_ask`, so its answer buttons show |
| `textStep` | `{kind, day, tag}`: the big day's (`kind: "big_day"`, `day` the picked ISO day) or weekend's typed step through the card's own `_askTextStart` and `_askText`, its line in the bubble and the box held (no timer). With `mine: {memory_on: true, memory_allowed: true}` the step opens on memory's tag chips, a screen of their own (memory plan M2; UX audit 2026-12-23, U12); `tag` (`"show"`, or `""` for "no tag") taps one, which goes on to the field with the pick over it. Without them the step is the field alone |
| `memory` | memory_get's answer for the "things you told me" page (memory M3a), the shape of `tests/fixtures/memory_get.json`, or `"error"`. With `view: "memory"` (and `mine: {memory_on: true, memory_allowed: true}`) the shot taps the status sheet's link and the gate's one tap, then waits for the rows; `memoryGate: true` stops at the gate |
| `view: "addshell"`, `shellWorlds`, `addShell`, `addWorld` | the settings sheet's "add a shell ›" (plan world-pick): `shellWorlds` is the server's `shell_worlds` answer (default: the bench's worlds, the first pet's used; `"error"`: the call fails); `addWorld` taps that world's button; `addShell` is an error code the fake `add_shell` answers with (`egg_pending`), else it answers "Biscuit". With `view: "lay"` and an admin, the lay sheet's world select fills from the same answer |
| `note` | on `settings` / `picker`: a line shown in the feedback bubble (the pet's head and the note, under the back row), through the card's own `_statusMessage` |
| `afterChange`, `afterWait` | on `settings`: the sheet closed after that change (a `SETTINGS_REACT` key: `monoOn`, `monoOff`, `effectsOff`, `shell`, `sharedOn`, `notifyOn`), through the card's own `_settingsChanged` and Status chip, so the pet perks and says its line (settings UX F14); `afterWait` ms to let it type (default 1500) |
| `view: "activity"`, `slots` | Open the world's Play activity and press one-based shell slots in order. Example: `{"world":"terrarium","view":"activity","slots":[2,3,4]}`. Supply `house.gameplay` for server capabilities. |
| `haDark`, `os` | HA's dark mode (`hass.themes.darkMode`: `true`, `false`; unset = HA says nothing) and the OS's colour scheme (`"dark"` / `"light"`), for the glow finish's dark look (UX7 F6) |
| `say` | text put in the bubble (`""` clears it) |
| `fx` | a house effect class held on the screen (`fx-heat`, `fx-cool`, `fx-suds`, `fx-tumble`, `fx-chime`), its animation paused 1 s in; with `motion: reduce` there is none, so it just shows |
| `clip` | `card` (whole card, default), `device` (the toy), `screen` (the LCD only) |
| `crop`, `tile` | `crop`: `[x0, y0, x1, y1]`, fractions of the clip, for a close-up (the bowls preset's bowl); `tile`: its width in px on a contact sheet |
| `motion` | `reduce` emulates `prefers-reduced-motion: reduce` (`--motion reduce`) |
| `game`, `digReplies`, `digTaps` | `game: "dig"`: a Berry dig started through the picker, answered by `digReplies` (play_game replies in order; default: round 2, 2 banked, basket 2), then `digTaps` (`"dig"`/`"keep"`) played; held on the last reply (a bee still shows). `game: "left_right"` / `"higher_lower"` the same way (default start: round 0, number 5; `digTaps` `"left"`/`"right"`, or `"lower"`/`"higher"`; a reply is `{result: "ok", game, round, rounds: 5, wins, correct, went / number}`) |
| `lcd`, `booted`, `mono` | per-browser settings, see below |
| `senses` | the kinds the house shows the pet (`["weather", "tv"]`; `[]`: "just the clock"), for the sheet's "notices" row |
| `sleepTimes`, `timeFormat` | the sheet's "bedtime" row (settings S7): `sleepTimes` is `{bedtime, wake}` as `sensor.life_stage` carries them (default 23:00 and 07:00; `false`: an older server, no row); `timeFormat` is `hass.locale.time_format` (`"12"`, `"24"`; unset: the language's own) |
| `social` | the social meter's level, 0-10 (`7`: three and a half hearts), for the status page's "friends" row |
| `bigText` | `true` (`--big-text`): the "big text" switch on (larger words on the status box's pages) |
| `classes` | an array of classes put on `.screen` last, before the transitions finish: `faded`, `raining`, `lit`... (the bench's `scene: "rain"` is woodland's rain backdrop without `raining`) |
| `capClasses` | `{feed: ["pressed"], clean: ["failed"]}`: classes put on a toy button by action key (`lights` too), the press states `pressed`, `pending` and `failed` that the bench cannot hold with `:active` (a `pending` pulse is held at its first frame). `--preset alive` pins them |
| `deviceFx` | `{rain: true, current: {snow: true}, key: "snow", onset: "start", echo: "start", at: 600}` (device-alive 3B, 4B; `alive/rain-*`, `alive/<key>-*`): `rain` and `current` set `house.device_fx.current` (leave both out for "no device_fx": nothing to paint); `key` names the key the onset and echo are about (`rain` by default; `snow`, `fog`, `storm`, `wind`, and from 4D the room's: `lights`, `fireplace`, `tv`, `music`), `kinds` its wire kinds when they are not `<key>_started`/`_stopped` (`["lights_on", "lights_off"]`); `current` also takes the room's (`{lights: "on"}`, `{fireplace: true}`, `{heating: true}`); `onset` (`"start"` or `"end"`) sends a live `{fx}` through `_channel`; `echo` plays a first view 20 s after the change from the ring; `at` ms is where the glass's animations are paused (default 600). All through the card's own `_dirSync`, `_channel`, `_dirView`; `bench.info` (the JSON beside the PNG) holds the glass classes, the effect id and the director's tracks. The switch comes from `lcd`, reduced motion from `motion` |
| `moon` | `"full"` or `"new"` (device-alive 4B, `alive/moon-*`): pins the card's server clock to a full (2026-11-24) or a new (2026-11-09) moon day for its own `_dirEnv`, so the halo shows. Without it the bench holds the moon off, because the default pinned day (2026-06-15) is a real new moon and every shot would carry the halo |
| `momentCue` | `{moment: "appliance_done", variant: "washer", at: 500}` (device-alive 4D, `alive/moment-*`): the card's own `_momentCue`, what the doorbell (`doorbell_live`), the appliance (`appliance_done`, the kind as the variant), the vacuum (`robot_out`, `robot_home`) and the heating's wash (`house_answered`, `heating` or `cooling`) call from their moment's callback; the rim layer's animations paused `at` ms in (default 500). Use `clip: "device"`. The switch comes from `lcd`, reduced motion from `motion`. `bench.info.rim` holds the rim's classes |
| `rimCue` | `{action: "feed", at: 450}` (device-alive 3C, `alive/rim-*`): the card's own `_rimCue` for a toy's data-action (`feed`, `play`, `clean`, `lights`; any other has none), the rim layer's animations paused `at` ms in (default 500). Use `clip: "device"` (the rim lies in the bezel). With `care` (a scene seeked first) the scene wins and nothing plays; the switch comes from `lcd`, reduced motion from `motion`. `bench.info.rim` holds the rim's classes, the effect id, the scene and the busy owners |
| `petClasses`, `petAt` | classes put on the pet itself (`["droop"]`), and `petAt` ms to pause its animations at (keyframes and the pet's own CSS transitions: `look`, `wander-l`), so a mid-motion frame is the same every run |
| `attentionAt` | ms: the call icon as it arrives (`.attention.arrive`: the pop, then the pulse), paused that many ms in. Needs a calling pet (`mood: "calling"`) |
| `statusClose` | ms (with `view: "status"`): the sheet closed through the card's own `_toggleStatus`, its wipe-up (motion ship 2) paused that many ms in; its 170 ms timer is stopped. With `motion: reduce` it just closes |
| `gnumFlip` | `{at, win}` (with `game: "higher_lower"`): the game counter as the next number comes in, through `_flipNumber`, paused `at` ms into its .16 s flip-clock (the old digit before 80, the new from 80; `win` adds the perk after it) |
| `basketLands` | `{at, more}` (with `basket: n`): a find landing, the basket's `lands` pop and rock paused `at` ms in; `more`: a fuller basket, the rock alone. The `motion2` preset has every one |
| `petStretch` | a mockup only (gaps-seams Q2): the pet drawn that many times wider (`1.06`), its height kept, over the species' own scale |
| `react` | `fed`, `praised`, `refused` or `tucked`: that care reaction (PR 3c, teen/adult/baby only) started through the card's own `_reactFrames`: the stage's excited/bored/cozy frame and its move; `petAt` pauses the move mid-way |
| `patBox` | `true`: the pat's clear hit box (PR 3b) outlined in dashed magenta; it moves with `petClasses` such as `go-left` or `wander-r`, and a state that hides it shows no outline |
| `beam` | `true`: the infrared beam held mid-flight (400 ms in, the head over the host's shell) by the card's own `_linkBeam`, no visit around it. Use `pets: 2` and `clip: "card"`. `_linkBeam` takes its timers from the built card's ledger (`_dirCard`, group `link`; slice 12), and the shot stops that group to hold the beam, so it needs a card that `_build` has run (the bench's always is) |
| `link` | the infrared visit greeting caught as the visit screen opens: `{waves, wait, rolls, say}` (`waves` is put on both species, `wait` is ms to hold, default 150; `rolls`: what `Math.random` gives `_linkStart` first, all 0 for type lines and a kindred extra (N2: for an untyped builder host `[0.1, 0.1, 0]` is the normal hello's pick, the species roll, the cell pick, so `say: "host"` shows "*shows off the burrow*"; a typed host adds the persona's coin >= 0.5 before the roll); `say: "host"` or `"extra"` puts the host's queued line in its bubble and holds the visit there; with `wait: 1900` the guest's reply shows too, until the extra hides it). Give the guest `pets: [{}, {stage: "adult", personality: "sweet"}]` for a kindred pair |
| `care`, `careAt` | a `medicine`, `clean`, `feed`, `snack` or `lights` (tuck, or wake for a pet that is asleep: `scene: "dim"`, `pet.mood: "asleep"`) scene paused at `careAt` ms (default 1500); a scene over before `careAt` is ended, so the shot is the card after it. A feed needs `pet.hunger` (under 95). A medicine or clean shot with no `answer` gets an ok at 100 ms (they hold at their gate without one, as feed does); `answer: null` is the call that hangs. It is played from 0 on the bench's own clock (10 ms steps; a beat's timers and CSS animations seeked with it), so a shot is byte-identical every run |
| `live`, `calledAt` | a lights scene's answer, the card's own way (care D): `live: [{at, asleep: true\|false, lights?}]` flips the fake hass's `binary_sensor.asleep`, `switch.lights_out` (it follows `asleep` unless `lights` says) and `sensor.mood` at that scene ms and draws the slide from it, so `_lightsWatch` reads the live state as on a hass update; `calledAt` (default 60; `false`: never) is the ms `_call` came back true, which the 600 ms quiet exit counts from. A refusal is still `answer: {at, result: "not_sleepy"}`. With `motion: reduce` there is no scene: every `live` event up to `careAt` is applied and a tap's pose is over by 700 ms |
| `animsEnd`, `lightsAlign` | `animsEnd: true` runs every animation to its end after the seek (a compare against a plain state is not about a move half way); `lightsAlign: true` writes the lights info (`<shot>.json`, `lights`: the pet's frame, the drape, the dim, the pet's and the drape's boxes) for a shot with no `care` (a settle or a pat on a tucked pet). `--preset tuck` is the tuck and wake sheet and its pass rules (`lightsPass`: calm frames by name, the scene's dim step and end within 2% of the plain state, the drape within 1 px of the pet through a settle and a pat, every species' drape on frame 3 as `DRAPE` says) |
| `bowlStep`, `bowlRim` | the feed bowl on the floor at step 0 (full) to 3 (the food above the rim gone) of its clip, through the card's own `_bowlClip`; `bowlRim` stands in for species.json `bowl_rim` |
| `answer` | `{at, result}`, or a list of them (an ok, then a full: the push-away after the gate): the server's answer to a `care` scene at that scene ms, through the card's own `_sceneAnswer` (`"ok"`, `"full"`...). With none, a scene with a gate (feed 650 ms) holds there: `careAt` past the gate is the waiting sway, 2000 ms past it the exit beat |
| `acts`, `missing`, `reactWait` | a fake species.json `acts` (`{eat: [stages], cheer: [...]}`) on every pet; sprite names (`adult_eat_1`) the server 404s; ms to wait for sprite probes before the shot. `link.cheer: true` runs the full visit (not calm) so the "hi hi" cheer plays: use `wait: 2000` |
| `bubblePop` | a clean's extra bubble (fresh-expand M-b) through the card's own `_bubblePop`, paused at a share of its 1.2 s (`true`: .7, up and about to pop) |
| `patTap` | `true`: one keyboard pat (the head, no side) through the card's own `_pat` (R2: `acts.pat` shows ~900 ms). An object `{n, zone: "head"\|"body", side: "left"\|"right", gap, at}` runs n pats `gap` ms apart (default 600, a pinned clock) landing in that zone of the pat box (touch, care ship C: `--preset touch` is the ladder), lets the lean finish and, with `at`, seeks the animations to `at` ms. With `acts`, the new poses (`pat refuse aww ready splash`) are served the species' `eat` frames, bench only. `react` also takes `lost` (acts.aww) and `ready` (acts.ready); `care: "clean"` with `careAt: 2000` shows `acts.splash` |
| `visitor` | a world visitor pinned through the card's own `_visitorStart`/`_visitorGreet`, timers stopped, moves paused: `{id, beat: "arrive"\|"greet"\|"leave", frame: 1\|2, side: "left"\|"right"}` (default its world's first, `greet`, left). With `motion: reduce` it is the still visit. Baby talk needs `storage: {"hatch-baby-talk-bench-user": "on"}`. `friend: true` seeds this pet's sighting days (E3) so the greet is a friend line. `species: true` (N2) pins `Math.random` to 0 for the greet, so the species' visit cell is taken (an untyped pet: a solo species says "peeks first", a social watcher "ears up", a social explorer "sniffs the air"). `pair: true` makes it a pair day (E10 V-b: a friend of its world comes in from the other side); `guest: "<world>"` brings `id` from that world as a guest (V-c) ; `party: true` is a party guest in a hat (birthday plan 7.3, `visitor_<world>_<id>_party_<n>`); `pet: "<species>"` with `party: true` is a stranger pet at this pet's stage in its hat (7.5); `rain: true` is the snail after rain (daily-variety 7b: woodland's snail in this pet's world, its own greet; `visitors/rain-<world>` in the `visitors` preset) |
| `seasonVisitor` | the season's own visitor (the turkey, the snow hare) through the card's own `_seasonFly`, paused: `{season, at, frame, side}` (`at` 0-1 of its crossing, default .45; its first greet in the bubble) ; `party: true` in its party hat (birthday plan 7.3) |
| `collection` | the finds page's `virtual_pet/collection` reply (`--collection` also sets `view: "collection"`): `true`, part met (two visitors; three plain finds and one with a `when`; gifts on a met find, an unfound one and the gift-only one), `"empty"`, `"error"` (the page stays open and shows Retry), or `{visitors, finds, gifts}` (`finds` ids or an `{id: day}` map). `gifts` reach only an unshared screen, as from the server. `scrollEnd: true` scrolls the status box to its foot |
| `house`, `basket` | the house view the private channel would send (`house`, an object over it), and `basket`: how many finds wait (`house.basket`, 0-3), so the basket shows (visitors v2 §3) |
| `look` | a look played over time by the card's own tick: `{at, resumed, seenAgo}`. The driver moves the pinned clock in 250 ms steps to `at` seconds and ticks each step (the first look, greeting, idle and flair run; the channel counts as heard). `resumed: true` is a tab back after 3 h hidden (fresh-moment 1); `seenAgo` is hours since this device last looked (the away note; from 20 minutes to 2 days, a pet with a `pet.character` `pastime` and `greeting` is caught in the act). `timers: true` runs the card's own timers on the pinned clock and seeks every move begun in the look to its age at the shot (the caught moment's notice and walk over need it). `carry: true` keeps this browser's greet keys (the fresh probe); `opening: "<id>"` pins a slot's opening (daily-variety 2: glass, furnish, basket, costume, flair, type, habit, pose, stretch, dusk; none when it doesn't apply); `virtual: true` runs the page's timers on the pinned clock, as the probe does (the next shot gets a fresh page load). Without `timers`, the pet’s transitions finish before the shot. Writes `<shot>.json`: `{said, moves}`, and the probe's finer `rest` (the resting line), `acts` (each move by name, a furnishing in use as `habitat:<prop>`), `surfaces` (a visitor, the basket, a glass mark...) and `opening` (the slot's opening that played, by id). The pet's `wish`, `dream`, `traits`, `trait_levels` and `moments` (`[{type, ago}]`, minutes) fill it |
| `gift` | a gift waiting for the viewer (visitors v2 §5): `{id, world}` set as `mine.gift`, the card's own first look forced (its other lines dropped), the take answered by the fake `callWS` (only `collect {gift: true, shared: false}`), the line said and the pop paused just in. `--gift woodland/pinecone` on the command line. Writes `<shot>.json` beside the PNG: `{lookedFirst, said, pop}`. An asleep, away or egg pet's first look doesn't run, so nothing is said |
| `giftOpen` | with `gift`: the second queued line said too (birthday plan 8.3: on a party day the present's box, then the find) |
| `lookLine` | `n`: the card's own first look run, its line `n` said (0 the first); `<shot>.json` gets `{look: [every line queued]}` (plan 8.2's party dream) |
| `findsShown` | sets the card's `FINDS_SHOWN` release switch (on by default; `false` shows the off path: no basket, reveal, gift or finds grid). `--finds-shown` on the command line sets it true; `--preset finds`, `gifts` and `collection` set it themselves |
| `reveal` | the basket's reveal pinned through the card's own `_revealStart`/`_revealFind`, timers stopped: `{id, world?, new?, from?}` (one find; `world` defaults to the pet's) or `{finds: [...], at}` (shown up to the find at `at`). Its line in the bubble, its pop and a `new` find's sparkle paused just in; with `motion: reduce` it is still |
| `storage` | any other localStorage keys to seed (`hatch-named-holidays: "off"` turns holiday names off) |
| `config` | extra card config (`setConfig`) |
| `visit` | the reply the fake `virtual_pet.visit` service gives (`{notes: [...]}` makes the pet tell the viewer things) |
| `seed` | `Math.random` seed (default 7) |
| `group`, `label` | contact-sheet file and caption |

Per-browser settings (localStorage, seeded per shot): `booted` (default true)
sets `hatch-booted` so the power-on boot screen never covers the shot; `--boot`
(or `"booted": false`) shows it (the page reloads for that shot, since the card
shows it once per page load). `lcd` sets `hatch-lcd`: `"off"` turns the LCD
grid and ghosting off, anything else leaves them on. `mono` (`--mono on`; `--mono off`
leaves it off) sets `hatch-mono` to `"4"`, the mono screen switch, and the shot is
measured for the pass rule below. `storage` seeds any other key. If the card changes these keys or values, update `normalize` in
`scripts/bench.js`.

## The fresh probe

`scripts/fresh-probe.js` (daily-variety slice 0) measures how fresh the daily check-in is
for an unmapped steady adult: 14 days of 45 s looks on the real card, nobody tapping. A
dev tool, not a gate. About a minute for all four runs:

```sh
node scripts/fresh-probe.js   # --days N, --run reload|resumed|tablet|nostorage|all, --start YYYY-MM-DD, --season auto
```

- Runs: `reload` (a 07:30, a 13:00 and an 18:30 look, a page load each), `resumed` (one page, the tab
  hidden between looks and shown again), `tablet` (one page left on, ticked a minute at a
  time unwatched, asleep 23:00-07:00, looked at 07:30, 13:00 and 18:30) and `nostorage`
  (reload with the storage cleared before each look). Each run is one browser's storage.
- Each look moves the pinned clock (`time`), never `__hatchDayShift`; the page's timers run
  on that clock (`bench.virtual`, probe only) and the card ticks every 700 ms, as it does.
- The server's day comes from `model.py` (a Python helper: the venv's, else the main
  checkout's, or `HATCH_PYTHON`): `plain_dream`, and `pick_wish` over an unmapped house's
  wishes. The visitor is the card's own fallback (no `house.visit`).
- It prints a table and writes `out/fresh-probe.json` (every look's `said`, `rest`, `acts`,
  `surfaces`). Columns: `fresh3d` looks with a line or move not shown in 3 days; `laterNew`
  later looks that day with a beat not shown earlier that day; `lineNew` those with a line
  of their own (new that day, not the look's hello); `rep7d` lines on two days
  within 7; `hello3d`, `first3d`, `rest3d` the hello, first-look lines and resting lines
  again within 3 days; `open1d` a slot's opening (moves in the first 10 s) on two days
  running; `slow1st` a day's first look with a slow surface in its 45 s (the season's visitor,
  the link, a glass mark: daily-variety 4). A line is counted without the sound it may open
  with ("tweet! ").
- Not seen: finds and the basket, the server's `house.visit` and the dreams it seeds,
  mapped entities, and anything that needs a tap.

## The mono preset

`--preset mono` shoots the species sheet (frame 1, as `species`) and then a 19-shot
state strip of one adult in woodland, at 420 and 330, all with the mono screen on:
day, night, dim, faded, raining, rain-scene, lit, lit-night, lit-rain-scene, status,
journal, picker, games, bubble, boot, sick, dirty, attention, effects-off and beam
(2498 shots, about 2.5 minutes). Sheets land in `out/sheets/` as `mono-species-<id>-<width>`
and `mono-strip-<width>`.

Each shot is measured against the card's four tones and the run prints the failures
and the ten worst, and writes `mono-pass.json` to the out dir (every shot's numbers
and its `.screen` classes). The numbers:

- `apart`: the mean tone steps between each pet pixel and the pixel behind it (0
  where the pet is lost). A pet fails under 0.5.
- `lost`: the share of pet pixels that came out the same tone as the background.
- `delta`: the mean luma difference between pet and background, in tone steps.
- flat: one tone over 97 % of the screen. A flat shot fails.

The run also checks the backlight: each lit strip shot (day, night, rain) must differ
from its unlit twin on more than 5 % of its pixels, or the run exits non-zero.

## What is pinned

- `Date` is fixed (so seasons, countdowns and "day N" text hold still) and
  `Math.random` is seeded.
- The status's LCD wipes (open and between its pages) are run to their end before a shot, so a
  shot never catches a half-drawn page.
- The card's tick timer is stopped after one manual tick: frame 1 of every
  animation, no wandering, no idle chatter, no hop. The greeting from that one
  tick is what the bubble shows unless you set `say`.
- Lines are written whole (typing needs a running clock).

## Limits

Looks only. There is no server logic: no mood or care rules, no privacy
checks, no restarts, no real Home Assistant theme or fonts around the card
(it sits on a dark page). The fake entities are the minimum the card reads;
a screen that needs data this fake does not set (the private channel's
bond and aimed wish, wishes, photos) shows its empty state. The shell picker's `use`, `world default`
and its error lines need the server: card-check covers them. The journal has a fixture: `--journal`
(`journal: true` or an object over it) fills the lead pet's `life_stage` with
every creature of the world raised, two past generations, traits and a
memory, and opens the journal screen (`view: "journal"`). It has no photos row,
and the roster keeps only species that have a species.json (the beetle is left
out), as the server's `catalog.roster` does. Press-and-play flows are not
driven: `callService`/`callWS` answer with empty replies. The bench calls a
few card internals (`_tick`, `_frames`, `_write`, `_startGame`, `_stopTyping`,
`_slides`, `_timer`, `_powerGag`); if the card renames one, `page.js` is the place to fix.

Files: `server.js` (static server, no dependencies), `index.html` and
`page.js` (the page and the fake `hass`), `../../scripts/bench.js` (driver).
