# Hatch at Home: feature catalog

What a player can see and do, feature by feature, with what switches it and whether it
is on. For the full rules and numbers read the [guide](guide.md); this page is the map.

**Gameplay updated for 0.54.0.**

**Keeping it current:** update this page with each release. Read the release's commits,
change the rows they touch, then re-check the "Where the docs and the code disagree"
list at the end.

Shorthands: **card** = `src/card/` (built into `frontend/hatch-pet-card.js`);
**model**, **coord**, **rates**, **notify**, **people**, **wellbeing**, **home**,
**watcher**, **intent** = the `.py` files of the same name in
`custom_components/virtual_pet/`. "Guide" = [guide.md](guide.md); "How-to" =
`docs/howto/how-to-play.html`. Code pointers are file and function names only, because
line numbers rot.

State: **live** = on by default for every player. **hidden** = built, but switched off
or not offered. **partial** = only part of it is built or reachable, or its art is a
stand-in. **not built** = planned, nothing in the code.

---

## 1. Care loop

| Feature | What the player sees or does | Where | Switches | State |
|---|---|---|---|---|
| Eight toy buttons | feed, snack, play, clean, meds, scold, praise, sleep/wake. Each button sinks and a ring pops, then the real reaction follows. The cap springs back up with its own bounce per care, dims while the press is in flight, and returns dull on a rejected press (CSS on the cap, `--rebound`; bench `--preset alive`). Feed, play, clean and a confirmed tuck-in also light a cue on the bezel (§10). | card `ACTIONS`, `_press`; `button.py` | none | live |
| Button glow when needed | Feed glows when hungry, play when bored, and so on. Meds is greyed unless the pet is sick (entity unavailable). | card `_renderSlide` | none | live |
| Refusals | "i'm full!", "i'm not sick", and so on, in the bubble. The pet also turns away: a look or a two-flip head shake ("not sleepy" yawns then hops, "too tired" flops); an unfair scold turns it away under a wagging finger | card `REFUSALS`, `REACT_REFUSALS`, `REFUSAL_VARIANTS`; model `_do_action` | none | live |
| Care scenes | Every care button gets a reaction from the pet, never only a prop. Five play as a timed scene (`SCENES`): **medicine** (sniff or not, take it, a happy hop), **clean** (a broom, or a net on water worlds, crosses the floor; the pet hops over it and shakes off in its splash pose), **feed** (the bowl arrives, the pet eats in bites, the bowl goes; four variants, now and then a lick, a pat of the tummy or a burp), **snack** (tossed and caught, or a pounce that misses; a favourite snack gets a bigger hop and sparkle; a snack it whined for is eaten, then the pet is smug) and **tuck in / wake** (the lights button: the pet yawns, turns round, lies down, a blanket falls over it, the screen dims in steps, it sighs; a wake brightens the screen, takes the blanket off and stretches). The scene starts at the tap and holds for the answer (the pet sways); a refusal turns it into a push-away, a call that fails ends it quietly. The tuck is answered by the pet really falling asleep, read live. The blanket is one of three sizes picked by the pet's body width (the bat and the otter go without it) and stays on a pet that is asleep with the lights out, also when the card opens. Under reduced motion there is no scene: the pet shows a pose. Other buttons have a short reaction: scold (flinch and a sulk), fan (leans into it), praise (a twirl), play (a one-pose beat before the picker). Children use their own pose where the art exists (§2). Bowl: 5 species (corgi, deer, fox, kitten, octopus) eat down into it, the other 25 dip it at each bite. | card `SCENES` (card-care), `_sceneStart`, `_sceneRender`, `_sceneEnd`, `_sceneAnswer`, `_lightsWatch`, `DRAPE`, `FEED_LINES`, `SNACK_LINES`, `LIGHTS_LINES`; bench `--preset care`, `bowls`, `snack`, `tuck` | none | live |
| Calls (real) | hunger or happiness under 25, energy under 20, poop over 8 hours, or sick: the pet calls, with **20 min** to answer. A miss is a care miss; it asks again every 4 h. Each need has three phrasings, one a day. An asking pet gets its own column beside the bubble; with no room (a narrow card) its head goes in the bubble instead. | model `_calls`, `_start_call` | none | live |
| Fake calls / whines | nothing is wrong; scold teaches discipline, praise spoils | model `_wants_to_whine` | sitter settles whines (option) | live |
| Discipline | a bar; fades about 4 a day; less whining when high | model `_decay`, rates | none | live |
| Praise falloff | 8, 4, 2, 0 within 30 min | model `_praise_gain` | none | live |
| Poop | about 2 h after a meal; after 10 hours it costs health. Tidepool's water "clouds" instead. | model `_digest`, `_old_poops`; worlds.json `mess` | none | live |
| Sleep | lights-out switch / sleep button; naps; dozes off an hour past bedtime; energy-out falls asleep | model `_sleep`, `set_lights_out`; `switch.py` | bedtime, wake time (options) | live |
| Own character | for life, from its id and hatching time: voice pitch (±2 semitones), talk pace (±12%), idle pace (±15%), a lean per need that tilts each day's pace (one tends to ask first), how late it notices a house moment (0-40 s, card side) and how often it lets a quiet one pass (5-25%), a baby's or child's quirk (idle moves, lines, status row), and a speech style (plain, bubbly, soft, stretchy) on the card's lines and its notifications | model `Character`, `character_for`; coord `character`; card `_character`, `_voice`, `_liveMoment`, `_quirk`, `_styled`; notify `styled`; life_stage `character` attribute (unrecorded); diagnostics `now.character` | none | live |
| Notification look | each pet's own notifications carry its picture (`icon_url`: its kind at its stage, the need's face on a call) from the integration's static path | notify `icon`, `send(icon_url=)` | none | live |
| Own rhythm | each day, each pet's hunger and happiness drain up to 10% slower (never faster) and its day runs up to 30 minutes behind the wake time and bedtime (a later wake, a later doze), new each day from its id and the date: two pets cared for together no longer call, wake and doze in the same tick, and which goes first changes day to day | model `day_rhythm`, `Rhythm`, `Settings.rhythm_id`; rates `PACE_SPREAD`, `LAG_MAX_MINUTES`; diagnostics `now.rhythm_today` | none | live |
| Weight | 0–100, healthy 25–75; snacks tip it; extremes stop healing or make it sick. Status shows a word and a hint; a heavy pet is drawn about 6% wider, says so after a snack, and a game helps run it off. When too many snacks made it sick, the bubble says so. | model `weight_band`; card `weightLabel` | none | live |
| Sickness | health under 25, 4 misses in a day, old poop, too heavy; medicine cures; **never dies** | model `_sickness` | none | live |
| Sitter / away | nobody home for 2 h: a sitter looks after the pet in the house. The pet lives on as at home: needs decay and it ages; rounds at wake + 1, 5, 9 and 13 h (the last no later than bedtime - 1 h) give medicine, clean, feed and play when needed, a gentle play at that; poop is tidied at once; no new calls, whines or misses (an open call pauses, and one whose need is met ends); an egg, a sleeping or a resting pet gets no round (a sleeper's is served when it wakes). A round is nobody's care: no bond, streak or wish credit, and a game won after one still counts for its player. The care buttons, the lights, the games and the pat work as at home, and anyone's care counts. A day the sitter looked after the pet leaves one journal memory (day only, the last 3 kept, whether or not presence is private). **On the card** every screen, a shared one too, draws the real pet (the channel's `house.sitter`, unmasked) with the sitter beside it and a small "sitter's here" label where the resting label would go (resting shows "resting" instead): the sitter walks in and waves (the pet turns to it and says "the sitter's here!" or "hi, sitter!"), plays a short cue for each care of a round ("yum! thank you, sitter", "that was fun!", "all tidy!", "i feel better"), now and then an idle (stretch, tea, laugh, water, window, tidy, pat), reads after 20 min without care, cheers a won game, and waves and leaves ("bye, sitter!") when someone is home again; at night it dozes in a chair. A card opened mid-visit shows it standing, and reduced motion shows it there or not, without the walk or the cues. The art is picked by the pet's shell: 24 finishes have a sitter of their own (gingham's also knits, with a biscuit, glasses and a nap, and its knitting goes on to a book), any other plastic gets the base sitter. A card with no private channel draws a content pet with the sitter when presence is not private, and with it private a napping pet and no sitter. The old "at the sitter's" sign is gone. With presence private, sensors, Assist and the mood say the pet is napping and the care log reads the sitter's rows as plain care; with it off the mood sensor says "away" and Assist "is with the sitter" | model `sitter_due`, `sitter_round`, `sitter_arrives`, `sitter_visit_memory`, `_sitter_slots`; rates `SITTER_*`; coordinator `_sense_home`, `_sitter_view`, channel `house.sitter`; home `Presence`; card `HATCH_SITTER` (sitter-engine), `HatchPetCardSitter` (card-sitter), `SITTER_LINES`, `SITTER_LABEL`, `_sitter`, `_live`, `MEMORY_LINES.sitter_visit`; `frontend/sitter/sitters.json` (`by_finish`); `sensor.py` (care log); `intent.py`; bench `--preset sitter-full` | the sitter comes after (h), the sitter calms a fussy pet, keep presence private | live |
| Resting | a per-pet switch, off by default: entering refills hunger, happiness and energy to 55 and settles an open call, at most once in 12 h (`REST_REFILL_HOURS`; a rest inside that only pauses); then no decay, no aging (no growing up, no laying, no birthday; the hatch day moves on by the days rested), no new calls, misses or sickness. Care, games, the link, visitors and finds go on; its day and night too. Eggs can't rest; resting wins over the sitter. Card: "resting ☁" under the pet, slow breathing, its own idle lines and a leave line; a settings row (read-only on a shared screen). Assist: "taking it easy" | model `set_resting`, `_rest_step`, `_hold_times`; `switch.py` `RestingSwitch`; ws `rest`; card `restLabel`, `restRow`, `RESTING_IDLE`, `REST_LINES` | the switch (per pet) | live |
| Pat | tap the pet. Where you tap counts: the top 40% of its box is the head, the rest the body, and it leans 5° toward the side you touched (a keyboard press counts as the head). A run is pats within 5 s of each other, 30 s at most: the first pats lean and wiggle, the third on the body is a giggle (ticklish) and on the head a heart, pats 4 to 6 are its cheer pose with its personality's praise move, 7 to 9 are a purr (eyes closed, slow breathing), the tenth says "ok ok ♥" and flops contentedly, and the next 8 s are soft pats that do not count, then the ladder starts again. It is never annoyed. An asleep pet stirs on the third pat and stays asleep; an egg rocks, twice on the third pat, with its wiggle frames where it has them; a sick pet leans slower and says "thanks... ♥". Lines still take turns day by day, at most one every 4 s, and now and then it finds "the spot" (only in the first three pats of a run). Nothing is sent to the server. Reduced motion: the pose and the line, no lean | card `_pat`, `patZone`, `patStep`, `PAT_LINES`, `PAT_RUN_LINES`; bench `patBox` | none | live |
| Blanket / fan requests | the house makes it ask (rain, thunder, too cold or warm); buttons appear only then | model `requests`, `_answer_request`; card `REQUEST_LABELS` | comfort range (options) | live |
| The house answers | if mapped heating comes on while the pet is chilly (or cooling while it is warm), the house tucks it in as a blanket or fan would, at most twice a day (heat shows as a warm glow from the floor, cool as a frost in the top corners; neither crosses the pet, and both stay under reduced motion); fires `virtual_pet_house_answered`. A blanket for rain or thunder stays the player's. | model `_answer_request`; home | options: Heating, Cooling | live (needs mapping) |
| Chore treats | a ticked to-do item gives a treat (up to 5 a day) | model `give_treats`, `chores_done` | chore lists (options) | live |
| Fast-forward | admin debug action | `services.yaml` `fast_forward`; model `fast_forward` | admin only | live (dev) |

## 2. Moods and needs

| Feature | What the player sees | Where | State |
|---|---|---|---|
| Mood | egg, away, sick, asleep, calling, hungry, dirty, sleepy, bored, excited, cozy, content: a sprite and a bubble line (`reason`). Mood lines read as plain speech, and cozy and bored have lines per personality type. | model `mood_keyed`, `_reason`; `sensor.<pet>_mood` | live |
| "would like" row | the top need on the status page | card `_renderStatus` | live |
| Idle life | looks around, wanders, chases a speck, mutters, poses; a bounce after treats; now and then a line about a neighbour on the shelf | card `_idle`, `IDLE_ADDS` | live |
| Signature idle pose | All 30 species have one, in `species.json` `signature`, for the adult stage only (two frames, 2.5 s): its habit made visible, e.g. kitten kneads, bird sings, squirrel caches, seal basks, owl turns its head, gecko licks its eye, tarantula digs, corgi fetches a ball. It is one of the idle moves an adult picks from (a child keeps its own extras; the code reads a teen's too, but none ships, and a baby has none), and never a reaction. Idle moves wait until the pet is free (awake, not calling, no scene or game, no line being said) | `species.json` `signature`; card `_idle` (card-tick); `frontend/sprites/README.md`; bench `--preset signature` | live |
| Reactions to moments | hatching, growing up, a new trait, a missed call ("…oh, there you are ♥", never guilt); a new baby's first bedtime says "my first night here... ♥" once (live, on a baby under a day old, once per pet and generation on this browser) | card `_moment`, `FIRST_NIGHT` | live |
| Per-species acts | Every species has its own `eat`, `pat`, `cheer`, `refuse`, `splash` (the clean scene's shake-off), `ready` (the play-bow when a game starts) and `aww` ("aww, oh well" when a game is lost) poses at baby, teen and adult. A child has its own `pat` pose for all 30 species and its own `eat` pose for 20; elsewhere it uses its mood frames. Some children also keep extras (the squirrel stuffs its cheeks). | species.json `acts`; card `_reactFrames`, `_actPose`, `_patPose` | live (where art exists) |

## 3. Life stages and species

| Feature | What the player sees | Where | Switches | State |
|---|---|---|---|---|
| Stages | egg 30 min → baby → child (1 d) → teen (5 d) → adult (14 d). The header shows "Bird · adult · day 13"; a child's or teen's status page counts down to the next stage ("grows up: in about 3 days"). | model `life_stage`, rates `STAGE_STARTS` | none | live |
| 30 species, 6 worlds | 5 per world (the roster file lists 6 for Terrarium) | worlds.json `roster`; 30 `species.json` with `ready: true` | none | live |
| Beetle | on Terrarium's roster with sprites but no species.json, so filtered out | sprites/beetle; species.py `load_catalog` | none | hidden/partial |
| Egg choice | `select.<pet>_next_egg`: Surprise me or a creature of the egg's world. The lay confirm also offers the creatures this device has raised in that world, plus "surprise me" ("set in home assistant" if the pick was made there); the egg's screen says "a <creature> is coming". | `select.py`; model `lay_egg`; card `_eggOffer`, `SETUP_COPY`; `egg_roster` on the life stage sensor | the lay sheet, or the select | live |
| Lay an egg / generations | from day 21, a well, active adult offers "lay an egg?". Retire & replace sends the adult to the journal, hatch in a separate shell keeps both, and cancel closes the sheet. The egg can inherit a trait. | card `_renderLaySheet`; `virtual_pet/lay_egg`; model `can_lay_egg` | adding a separate shell requires a Home Assistant admin | live |
| Traits (16, ★–★★★) | learned from the house, up to 4; inherited ones deepen | model `_learn`, `trait_progress`; rates | depends on mapped entities | live |
| Trait flair | drawn around the pet (clouds, notes, embers…) about once a minute | card `FLAIR`, `_flair` | reduced motion: still | live |
| Upbringing | devoted / steady / scrappy, set at adulthood; small stat effect | model `upbringing`, `_score` | none | live |
| Temperament | per-pet trait-threshold multipliers ×0.6–1.6 | model (hatch) | none | live (invisible) |
| Species nature | each species has four fixed facts in `species.json` `nature`: `clock` (day 10, dusk 5, night 15), `sky` (sun, rain, snow, fog, wind, fire, moon), `company` (solo or social, 15 each) and `habit` (watcher, basker, groomer, performer, hoarder, builder, explorer), plus the `pace` of its voice. They show as body language, flavour only. A teen or adult's idle moves are reweighted by habit and paced by pace. When the house has its sky up (a fire species: the fireplace, else cosy, else sun) it reacts once a day with a short action line ("*listens to the pitter patter*") and a perk, or a settle for a slow one; none for an egg, baby or child, a resting pet, on a day the favourite-weather note was said, or within a minute of a weather line. The sunset and good-morning lines have variants by clock. A teen or adult says an action line of its habit in about 1 call in 4 of an opted-in line (idle, find, visit, link host) and plays the move; a solo pet "peeks first" at a visitor, a social watcher's ears go up. A child gets none of the action lines. The status page shows a one-line field note for the pet's own species ("up with the day · perks up in rain · grooms often"), at every stage but an egg, and Assist's status answer carries the same note. | `species.json` `nature`, `field_note`; card `nature`, `_idleMoves`, `_skyReact`, `_clockLines`, `_natureCell`, `SKY_REACT`, `CLOCK_LINES`, `SPECIES_LINES`, `SPECIES_LINE_ODDS`, `_renderStatus`; coord `species_notes`; `intent.py` `species_note` | none | live |
| Birthdays | monthly in year one, then a yearly party with hat and confetti | model `pet_birthday`; card `PARTY` | none | live |
| Favourite snack | picked at hatch; "hazelnuts, my favourite!!" at most once a day | model `favourite_snack` | none | live |
| Tricks and promises | an adult learns a trick a month for its first three months and shows it off; every three weeks a teen or adult promises to practise something and shows it days later | model (fresh-expand); card | none | live |
| World change / rename in HA | Reconfigure (⋮ next to the pet): "Rename the pet or change its world". A pet still in its egg moves at once; a hatched pet's form labels the world "World for the next egg" and its next egg hatches there. A rename keeps the entity IDs; a name another pet here already has is refused (`name_taken`), and a card rename made while the form is open is not written back over. | `config_flow.py` `reconfigure`, `reconfigure_hatched`; `CONF_NEXT_WORLD` | HA dialog | live |
| Name the new generation | an egg or a baby can be named by anyone who may control the pet: after "lay the egg" a name sheet opens ("a name for the egg", "name it" / "keep <name>"), and the status page has a "name" row with "change" for the first day. The pet answers "<name>! i like it ♥". 1–20 characters with at least one visible one; refused with "another pet here has that name", "keep it short, and not blank", "only a new egg or baby can be named" or "this login can't name, sorry". | card `_renderNameSheet`, `_openName`, `SETUP_COPY`; `virtual_pet/rename`; `coordinator.async_rename`; `names.py` | per pet, first day only | live |

## 4. Worlds and shells

| Feature | What the player sees | Where | Switches | State |
|---|---|---|---|---|
| Six device shapes | egg, tank, house, porthole, lily pad, moon, each with a backdrop, deco and trim | worlds.json `shell/backdrop/deco/trim`; card `_mould`, `_dress` | none | live |
| Scene follows the sun and lights | day, night, dim; rain overlay; wind; at night and dim the status sheet and the bubble sink into the dark LCD; the backlight still lifts the sheet. | card `_renderSlide`; home `evaluate` | `sun.sun` | live |
| Shell picker | settings → "shell": preview, then **use**. Glitter, glow, smoke, sunset, constellation and stars unlock at teen, after five days of growth. | card `_renderPicker`, `_saveShell`; `virtual_pet/set_shell`; model `shell_options` | per pet; read-only on a shared screen | live |
| "Earned" shells | glitter, glow, smoke, sunset, constellation, stars unlock **at teen by age** (the glow finish lights up in Home Assistant's dark theme, the OS's when HA has none) | model `shell_unlocked`, rates `SHELL_UNLOCKS` | none | live |

## 5. Games

| Feature | What the player does | Where | Switches | State |
|---|---|---|---|---|
| Game picker | play opens a picker (three short games, a world activity when available and Today’s boards, fits 284–420 px; at 284 px it falls back to two even 36 px columns, with labels on two lines) that remembers the last game. The picker has no close button: the play button pressed again, a tap on the screen outside its list (a swipe does not count; it never opens the status sheet) or Escape closes it. The play button first gives a short play beat, then the picker. A game start shows the species' `ready` play-bow; a lost game its `aww` pose | card `_pickGame`, `_fitPicker`, `LAST_GAME_KEY` | none | live |
| Games on the shell's buttons | While a game is on, the eight round buttons under the screen change for its length (a short rebound on all eight, one screen-reader announcement "game buttons on: ...", the focus moved to the first live one if it was on this pet) and come back when it ends. **Left or right**: left (slot 1) and right (4); **Higher or lower**: lo (down arrow icon) and hi (up arrow icon); **Berry dig**: keep (1, blocked while the basket is empty) and dig (4); Higher or Lower offers Near (N) in slot 2 on the final turn. In all three **quit** is slot 8 and unused controls are off (empty, not focusable); the guess buttons are blocked while a request is out. Hop uses all eight: left, up, down, right, special (its cap is the count left), undo, restart, quit. The icons are pixel icons (`icon_mode_*`). Keyboard, with the focus in the device: Left or right takes ArrowLeft / ArrowRight; Higher or lower ArrowDown or ArrowLeft for lo and ArrowUp or ArrowRight for hi; the dig ArrowLeft keep, ArrowRight dig; Hop the four arrows, `s` special, `z` undo, `r` restart; Escape is quit in every game. A key does nothing while the status sheet or the lay sheet is open, with a modifier held, or from a text field; a held key acts once. A game ends by itself when the pet falls asleep (or is an egg), and after 3 min without a press (the dig says its idle line; Hop is kept parked). Reduced motion: no rebound | card `SHELL_MODES`, `shellGame`, `shellHop`, `shellCheck` (shell-modes), `HatchPetCardMode` (card-mode: `_modeEnter`, `_modeExit`, `_modeClick`, `_modeKey`, `_modeGuard`, `_paintCaps`), `GAME_IDLE_MS`; `frontend/ui/icon_mode_*.png`; bench `--preset mode-icons` | none | live |
| Left or right | 5 rounds, 3 wins; mostly luck; a win cheers more than plain play | card `GAMES`, `_guess`; model `play_game`; rates | none | live |
| Higher or lower | 1–9, guess lo or hi; mostly skill | same | none | live |
| Berry dig | each round a leaf pile hides 6 berries and 2 bees: **dig** a leaf or **keep** the basket; 5 berries banked wins; pays a little more than higher or lower. **quit** (the shell's eighth button, or Escape) **parks** a started dig and the pet says "ok! i'll keep our pile safe ♪": your next dig resumes it, however much later; each person has their own, and a second screen of the same person joins the dig already going ("oh! you dug there too ♪"). | card `GAMES` (`dig`); model `play_game` | none | live |
| Game of the day | each day a favourite game leads the list; a lucky number sparkles in Higher or Lower; a shiny berry now and then in the dig; a teen or adult sometimes adds a word after a game | card (fresh-expand); model | none | live |
| Game records | per-person best, favourite game (bond 6), games played and won in the journal | model `game_record`, `favourite_game` | none | live |
| Hop of the Day | a board puzzle (up to 6 × 4 cells: pads that sink behind the pet, finds to pick up, a nest to reach; solved, or tidy with every pad sunk), the same board for every screen of a pet that day; played on the shell's eight buttons or the keyboard (left, up, down, right, a special move, undo, start again, quit; see above), and a parked board resumes (the moves are kept in this browser only). From a child up, each world's board carries one **twist** (a baby's has none): woodland **stump holes** in pairs (stepping onto one puts the pet on its twin in the same move), hearth a **rug** (a step onto it slides the pet one more cell the same way, if that cell is walkable and unsunk), terrarium **crackle pads** (sink on the second leaving, cracked after the first; tidy needs them fully sunk), tidepool a **pool** (a stone when the move into it makes the count of moves odd, water when even), pond a **ripple** pad (leaving it also sinks the ripples to its right and the first plain pad after them) and nightsky a **lantern** (its dark cells can't be entered until the lantern is lit). The cells are drawn from pixel tiles (20 × 20 art px) in all six worlds' own look. Hop of the Day is under Today’s boards, for every card (the old `experimental_hop` YAML key is ignored). Reaching the nest shows the solved view at once and sends the move list (`virtual_pet.hop`, `action: settle`): the server replays it and pays (the first win of the day pays 23 happiness; a tidy list adds one world find). The list stays parked in this browser until the server answers `ok`, and a refused one (asleep) is sent again when the board is reopened; "try for tidy" (a free restart) is off while a win is unanswered. The row says where the day stands ("Hop of the Day", "Hop ✓", "Hop ✓ tidy"), read from the life-stage sensor's `hop_day` and today in Home Assistant's time zone. The service `virtual_pet.hop` (`action: board`) answers with today's board | card `HatchPetCardBoard` (card-board), `_hopRow`, `_hopSettle`, `hopSettleOutcome`, `_hopOn`, `HATCH_HOP`; `hop.py` (`WORLD_TWIST`, `GEN_VERSION`), coord `async_hop_board`, `async_hop_settle`; `services.yaml` `hop`; `HOP_ART`, `frontend/ui/hop_<world>_*.png` (style.js) | none | live |
| Crate Push | Three paying levels and free practice. A step or stuck hint rules out a neat find for this round across the household. | card-crate, crate_push.py | Today's boards | live |
| Household Hop | Shared board with saved turns. Adults can invite a one-step relay. | card-household-hop, household_hop.py | Today's boards | live |
| World play | Pond Channel, Tidepool Outing and shore crab, Hearth corgi fetch and biscuits, Woodland hideout, maple seed and acorn cup, Night Sky star trail and Terrarium sun shelter | [Play guide](guide.md#using-the-card), card-activity | world and species | live |
| `play_game` service | start without a guess, then include the latest `session` and `revision` on each guess or end | `services.yaml` | none | live |
| Catch | removed | — | — | removed (was a hidden prototype) |

## 6. Personality and lines

| Feature | What the player hears | Where | Switches | State |
|---|---|---|---|---|
| 8 personalities (teen+) | mellow, sweet, bouncy, starry, old soul, fancy, charming, plucky. About half the time they reword hello, good morning, good night, sunset, a granted wish and the favourite snack. Idle moves are reweighted; cozy and bored mood lines and visitor greetings have lines per type. | card `PERSONA`, `_persona`, `IDLE_ADDS`; model `personality_for` | none | **partial** by design: idle chatter keeps the plain words (guide "Personality") |
| Upbringing lines | at most weekly, e.g. "you always looked after me ♥" | card `UPBRINGING_LINES` | none | live |
| Its own words, in turns | most everyday lines (waking, pat, praise, meals, wish, answer to "how was your day?") take turns day by day; a teen or adult often says them its own way | card `turnPick`, `_fresh` | none | live |
| Voice and typing | per-species opener ("tweet!"), typed at its own speed | card `_speak`, `OPENERS` | babble (this screen) | live |
| Babble | a tiny sound per letter, ramped in; its settings row shows "needs sounds" and is disabled while "sounds here" is off | card `BABBLE_KEY` | off by default, per browser; needs sounds here | live |
| Catchphrase | a per-species tag; at bond 7 the friend picks a new one | card `QUESTIONS`; rates `CATCHPHRASE_LEVEL` | none | live |
| Baby talk | simpler lines for babies and children | card `BABY`, `_babySet`; `virtual_pet/baby_talk` | per person, off by default | live |
| Greeting by name | "morning, Alex!" at most every few hours | card `_greet` | shared screen: no name | live |
| Wish of the day | up to 11 kinds, only ones the house can grant; reminded once; granting gives a sparkle and happiness | model `pick_wish`, `grant_wish`; card `WISHES`, `_wishMention` | depends on mapping | live |
| Dreams | about yesterday (a show, rain, a won game, a wish…), a visitor on a quiet day, or a dream of its own (a different one each morning for a month); the journal shows today's dream | model `dream_on_waking`; coord `DREAM_OF`; card `DREAMS` | none | live |
| Its day, in the evening | from 17:00 a teen or adult tells its day once per screen; the status page shows it too (before 17:00, today's dream) | card `_renderStatus` (`stoday`) | none | live |
| While you were out | after 3 h away, at most two bits; after two days away, a hop and the news first | card `_awayNote` | none | live |
| Passing moments | sunrise and sunset, TV ("ooh, Bluey!"), weather changes, forecasts, first snow, frost, fog and the first warm day | home `HouseMoments`, `forecast_moment`; coord | mapping | live |
| Season starts | "first day of spring! ♪" once a season (first three days, awake; none in the tropics), a sparkle and a journal memory; today bit "saw spring begin" | people `season_start`, model `season_start`; card `SEASON_START_LINES` | none | live |
| House signals | a robot vacuum goes by ("a robot's zooming around!"), a washer, dryer or dishwasher finishes ("the dishes are all done!"); a doorbell press makes it startle (Notice doorbells, on by default, existing pets too; any `event.*` with device class doorbell; at most one per 30 minutes per pet; said live on open cards and kept nowhere, never on the bus); the moon from the date when no sensor is mapped (full and new moon nights) | home (vacuum, appliance and moon logic); card | options: Notice robot vacuums (on), Notice doorbells (on), Washer/dryer/dishwasher, Idle power, Moon | live (appliances need mapping) |
| News | `virtual_pet.share_news` headline in the bubble. It sits on the last-care sensor for a while unless Keep house words off sensors is on (then open cards only). | home `news_text`; `services.yaml` | automation; privacy: Keep house words off sensors (off) | live |
| House moments | `virtual_pet.react` or the house moment blueprint: pick an entity and what it is (15 categories plus Custom; no garage door), and the pet says a line, reacts and shows a house effect. Oven, coffee, EV charger, delivery and timer are card only (never on a sensor or event). Steps aside (`native`) for entities in its Heating, Cooling or appliance settings. | `react.py` (rules); coord `react`; card `HOUSE_MOMENT_LINES`, `HOUSE_CATEGORY`; guide "House moments" | automation or blueprint; privacy: Keep house words off sensors (off) | live |

## 7. Bonds and people (per HA login)

| Feature | What the player sees | Where | Switches | State |
|---|---|---|---|---|
| Bond levels 1–10 | "you two" in 5 hearts; warmer hello (2), hop (3), nickname (4), favourite game (6), catchphrase choice (7), hearts (8), photo (10) | model `add_bond`, `bond_level`; rates; card `BOND` | not on a shared screen | live |
| Friend home | cheers when you come home (level 3+) | coord; card `CHANNEL_ONLY` | person linked to the login | live |
| Aimed wish | some wishes are "for" a close friend | model `pick_wish` (`WISH_FOR_CHANCE`) | none | live |
| Questions | sleep, day, dream pick, rain or sun guess, favourite weather, season and visitor; at most one in the morning and one later; level 2+ | people `choose_question`; card `QUESTIONS`, `_ask` | level 2+ | live |
| Follow-ups | "anything big this week?" (cheers you on that day, asks how it went), "anything fun this weekend?", "what should we play tomorrow?", "should I learn a new trick?"; a softer morning after a tough day. Only the date or the pick is kept. | people; `virtual_pet/follow`; guide "Privacy" | level 2+ | live |
| Remembered favourites | "it's snowing, your favourite!!"; your favourite visitor gets its own hello. Each favourite (weather, season) has an "ask me again" row in settings, two taps, which drops it so the pet asks afresh; a dated ask that is due goes before the came-home "how was your day?"; "forget my data" also clears the dream pick | card `NOTES.fav_weather/season`, `SETTINGS_AGAIN`; ws `ask_again` | none | live |
| Your birthday | asked at level 4; a line and a tune on the day; optional phone message | model `birthday_today`; card settings rows | birthday on my phone (off) | live |
| Friendship anniversary | "we've been friends for a month! ♥" | model `friends_for` | none | live |
| Best-friend photo | level 10, teen+, once per generation; in the journal; save | model `take_photo`; card `_renderPhoto` | not on a shared screen | live |
| My day | positive notes from phone health data (steps, bike, sleep, rain walk, zone return, early alarm, send-off) | wellbeing `notice`; people; card `NOTES` | per person, opt-in | live |
| Friends this week | status row of 5 hearts for the pet's week beyond the house: a visitor the card played (any screen, `virtual_pet/greeted`; a look inside the window still counts), a neighbour met over the infrared link. A tap on the row says what it counts. Cosmetic, hides until there is a friend. | model (social days); card `_renderStatus`, `_visitorReport`; `virtual_pet/greeted` | none | live |
| Shared screen | per browser: nothing personal, no visit counted; a note under the switch says which setup suits a family tablet | card `SHARED_KEY`, `_goShared` | settings → this screen | live |
| Memory | per person: picks and fixed tags with dates, kept until forgotten (no typed words, no names); the household's option per pet. settings row "remember me" (two-tap off); M1a: the record, the switch, the option and its erase; M1b: the one-time ask at bond 4 ("can i remember what you tell me?", held while baby talk is on), "great" kept for door 2, picks from the person's own screen, doors 2, 4, 5, 12 and door 6 (favourite weather or season, once each); M2: tag chips inside the big day's and weekend's "what is it?" box (eight fixed tags, kept with the day on the one "yes"), door 3 (a year after a tagged big day), door 1 (a week after), door 10 (the eve of a weekday that 3 of the last 5 matches, shows or lessons fell on, the latest within 8 weeks; once in 28 days), door 11 (the 12-month friends line names one tag); M3a: `memory_get` (the person's own entries, the favourites' told days and the weekday patterns door 10 reads, refused where the pet's option is off) and `memory_forget` (one entry, or a weekday pattern's entries in the last-5 window; works with the option off), and the daily prune drops the memory of a removed HA user; the status screen's "things you told me ›" page (own screen, memory on, the pet allows it): one confirm tap, then the favourites' told days (with "ask me again"), tagged days, picks (great included) and weekday patterns, each with a two-tap "forget this"; read on open, kept nowhere, closed with the sheet, a swipe, a hidden tab, 2 minutes idle or memory going off | people `memory`, `remember`, `memory_door`, `memory_ask_due`; `virtual_pet/memory`, `virtual_pet/answer` `tag`; options "Pets may remember"; `memory_recap`, `memory_patterns`, `memory_view`, `forget_pattern`, `async_prune_users`; `virtual_pet/memory_get`, `virtual_pet/memory_forget`; card `MEMORY_ASK`, `MEMORY_DOORS`, `MEMORY_TOLD`, `MEMORY_TAG_CHIPS`, `MEMORY_TAG_DOORS`, `_tagChips`, `MEMORY_PAGE`, `HatchPetCardMemory` (card-memory); bench `--preset memorytags`; guide "Privacy" | per person (off); per pet option (on) | live |
| Favourite pet (open on) | per person: the pet their card opens on (beats the shelf's place on every load; a copy under `hatch-open-<user>` opens it before the channel speaks), a ♥ on its head dot (own screens, 2+ pets), the settings row "♥ open on <pet>"; it speaks for them on the phone for the birthday and the send-off when it may. An admin's household default "shared screens open on <pet>" (copy `hatch-open-house`). No ranking word; never on a state, the bus or diagnostics; "forget my data" takes the person's, not the house's | people `open_on`, `house`; coordinator `async_set_open_on`, `_voice_pet`; ws `open_on` (scope me / house, admins only); card `_openOnSync`, `openOnKey` | settings → for you (2+ pets) | live |
| Rest offer | The first time you pick which pet your card opens on, and you have other pets that can rest, the settings sheet asks whether to rest them. "rest them" switches resting on for the other pets on that card; "not now" leaves them as they are. It asks until you answer, then not again ("Forget my data" starts it fresh). Resting pets won't get any hungrier and don't grow up until they're back, and anyone can wake one from its own settings. Card state only (leaving the sheet is not an answer); never on a shared screen, for the household default or when the favourite moves; answered if one rest went through, saved at once | people `rest_offer`; coordinator `async_set_rest_offer`, `has_open_on`; ws `rest_offer`, `rest`; card `_offerRest`, `_answerRestOffer`, `_restOfferRow` | settings → for you, under "♥ open on <pet>" | live |
| Forget my data / birthday | two-tap erase | `virtual_pet/forget_me`, `forget_birthday` | not on a shared screen | live |
| Private channel | the bond and the rest only over the user's own websocket | `channel.py`; `virtual_pet/subscribe` | none | live |
| "Can I call your phone?" | after a missed call, asks once (HA app users, never someone already notified) to turn "notify me" on | card `QUESTIONS` (`phone`) | asked once | live |

## 8. Visitors, finds and gifts

| Feature | What the player sees | Where | Switches | State |
|---|---|---|---|---|
| World visitors | 4 days in 7, a world creature (robin, heron, shooting star…; 3 per world, 18 in all) drops by in a 3 h window. The pet greets it. A visitor whose window passed unseen still comes by live when you next look in that day (a night or dimmed screen gets a line instead). | model `daily_visit`, `credit_visit`; card `VISITOR_PLAY`, `_visitorStart`, `_visitorGreet`, `_visitorMissed` | none | live |
| Visitors become friends | seen on three days on a screen, a visitor greets with its own lines; stays longer on a shared screen; rare days bring two together, or a guest from another world; the pet may save a crumb, let it watch a dig or tell a linked pet | model; card (fresh-expand) | none | live |
| Finds and basket | about 2.4 finds a day go in a basket on the screen; a tap reveals them | model `roll_find`, `pick_find`, `collect_basket`; card `_basketTap`; `virtual_pet/collect` | release switch `FINDS_SHOWN` in the card is **on** | live |
| Visitor leaves a find | a third of the time when its window ends | model `leave_find` | same | live |
| Gifts | bond 3+: every 6–8 days a find set aside for one person; "made this for you ♥" | model `gift_tick`, `pick_gift`, `take_gift`; card `_giftTake` | with the switch off a gift **waits on the server** | live |
| Collection page | journal → "visitors ›" (reads "finds ›" while finds are shown): the world's visitors (met or silhouette) and its finds | card `_renderFinds`, `collectionTiles`; `virtual_pet/collection` | with the switch off: **visitors only** | live |
| Find art | the find and basket pictures are final in all six worlds | frontend/ui | none | live |
| Bird visits from BirdNET-Pi | on the roadmap | guide "Roadmap" | none | not built |

## 9. Seasons and holidays

| Feature | What the player sees | Where | Switches | State |
|---|---|---|---|---|
| Halloween (20–31 Oct) | bunting, a carved jack-o'-lantern of the day, cobwebs, bats, mist, costumes, a ghost, candy snacks, countdown, trick or treat | card `SEASONS`, `_renderSeason`, `_costume`, `_seasonVisitor` | card `seasonal: false` or the editor's "Seasonal decorations"; holiday names | live |
| Thanksgiving (US, 12 days before to the Sunday after) | garland, leaves, geese, a turkey, pumpkin pie, thanks | same | same | live |
| Winter lights (1–31 December) | lights, a lamp, frost, a snow hare, star cookies; names Christmas, Hanukkah and New Year's Eve | same; `HANUKKAH` | holiday names | live |
| Holiday phone mornings | Halloween, Thanksgiving, and winter lights on 1 and 21 December | notify `HOLIDAY_MORNINGS` | notify me | live |
| Seasons for favourites | "it's autumn, your favourite!"; no season talk in the tropics | people `season` | none | live |
| Spring and summer events | none | `SEASONS` has 3 entries | none | not built |

## 10. Device charm

| Feature | What the player sees | Where | Switches | State |
|---|---|---|---|---|
| Power-on boot | pale LCD, the HATCH logo, "▶ tap to start"; once per browser and version | card `_bootStart`, `BOOT_KEY` | reduced motion skips the fill | live |
| LCD grid | dot-matrix overlay | card `LCD_KEY`, `_lcdPitch` | screen effects here; off with high contrast | live |
| Ghosting | a fading trace on moves | card `_ghosting` | screen effects; off on mono and with reduced motion | live |
| Mono screen | four greens | card `MONO_KEY` | per browser; Safari and iOS can't draw it | live/partial (no Safari) |
| Backlight | a shell nub lights the screen for 3 s | card `_backlight`, `BACKLIGHT_MS` | none | live |
| Infrared link | two or more pets: once a day per pair, a beam and a visit; kindred personality pairs get an extra line; the day's first waits for someone watching; with exactly three pets the end pets meet across the wrap; a guest from the left mirrors the visit | card `_linkStart`, `KINDRED`, `LINK_AFTER_MS` | none | live |
| Low battery after an HA restart | flicker and a battery gag | card `_powerGag`, `POWER_KEY` | reduced motion: no flicker | live |
| Sounds (chirps) | call, hatch, trait, win; quiet 21:00–08:00. Chirps stay square but run through one 3 kHz lowpass and ramp in over 5 ms; two cards on one pet chirp once. "sounds here" is the master: babble plays only with it on. | card `SOUND_KEY`, `_chirp` | sounds here (off) | live |
| Swipe, arrows, dots | multi-pet shelf; the dots are the pets' heads (the one on show in full colour); on a swipe the name and line change when the new pet is half there | card `_layout` | card `devices` | live |
| Weather on the glass | the shell has a glass layer in front of the screen, and the house's weather shows on it, still while it lasts and with a short onset when you see it start or end: **rain** (beads; a drop runs down, the last bead clears), **snow** (frost in the corners forms and thaws), **fog** (gathers at the rim), **storm** (a dim shiver, never a flash) and **wind** (flecks lean across). Needs a mapped weather entity (rain also a rain sensor); a storm condition shows the storm and not the rain. An unknown reading is not dry: nothing is painted and nothing invented after an outage or restart. If you open the card within 90 s of a change, one shortened echo plays, once per pet and change, also after Home Assistant re-creates the card. The house's state rides in every screen's view, a shared one too. Nothing is stored, and nothing goes on a sensor, the event bus or diagnostics | card `HATCH_DEVICE_FX` (device-fx), `HATCH_DIRECTOR` (interaction-director), `_dirSync`, `_dirLive`, `_dirView`; `device_fx.py` `DEVICE_SIGNAL_MAP`; coord `device_fx`; bench `deviceFx` | screen effects here; reduced motion: still ambience, no onset or echo; options: Weather and air | live (needs mapping) |
| The moon on the glass | a halo on the glass on the full-moon and new-moon days, worked out on the card from the server's clock; no sensor or option | card `moonOf`, `MOON` | screen effects here | live |
| The room on the bezel and glass | the room shows in the shell's plastic and glass while it lasts, with a short onset and echo like the weather: room **lights** (the rim lit or dimmed, never over the backlight; lamps brighten or dim in turn), the **fireplace** (embers along the bottom), **heating** and **cooling** (a warm or cool tint only), the **TV** (a reflected rectangle at the screen's edge) and **music** (a few bars rise and fall) | card `ROOM`, `rim` layer; `device_fx.py` | screen effects here; options: The pet's room, The house helps | live (needs mapping) |
| Cues on the bezel | a short light on the bezel answers your press: **feed** (the delivery path glows in turn), **play** (two points pulse), **clean** (a sweep along the top), and a confirmed **tuck-in** (the lamps dim in sequence). Moments of the house have one too, from the same moment as their screen effect: a doorbell chime along the top edge, a machine's finishing tick (left for the washer, middle for the dryer, right for the dishwasher), the vacuum's rotor turning out and slowing home, and a warm or cool wash when the heating or cooling answers the pet. No sound, no buzz; none under reduced motion; a care scene already running wins; never on the buttons | card `RIM`, `HOUSE_RIM`, `_rimCue`, `_momentCue` | screen effects here | live |
| Marks on the glass | about once per 20 minutes of watching the pet (in memory only), a faint paw, smudge or edge shadow shows in the screen's margin for 20 s and fades; never over the pet, bubble or buttons, never on the first view, waits under reduced motion or while an effect runs | card `_rareGlass`, `MARK` | screen effects here | live |
| Motion polish | a pet that walks left turns first, then slides; a new call's icon pops in once; a pet that falls asleep while you watch settles in step with the dim; an idle egg rocks every 40–90 s; a season visitor from the left faces in. A stage that changes live (hatch, growing up, a new egg) turns edge-on and swaps its art; the status page wipes up when closed; the game counter flips like a clock; a find drops into the basket with a pop (rocks once when it is fuller). Reduced motion: the plain change | card `_swapFlip`, `_afterTurn`, `_wipe`, `_eggWobble`, `.gnum.flip`; motion rule in AGENTS.md | OS reduced motion | live |

## 11. Journal, collection, status and settings

| Screen | Contents | Where | State |
|---|---|---|---|
| Header | name, species · stage · day N, "Status" pill; a long name wraps and the pill keeps its size | card `_build` | live |
| Status (tap the screen or the pill) | would like, wish, today (its day, or the dream), you two, name (an egg or a baby: "change"), friends (below the meters, a 44 px target), hunger and happy hearts, energy, health and discipline bars, weight word and hint, traits n/4, learning, upbringing with "missed calls" and "ignored whines", personality, a one-line field note about its species (not for an egg; on a narrow card the label sits above the note), next egg and stage countdown, last 3 care lines, journal › | card `_renderStatus` | live |
| Settings (gear) | In this order. **This screen**, in two parts: *sound* (sounds here, babble) and *look* (screen effects here, holiday names, mono screen, big text). **For you** (not on a shared screen): notify me, my day, remember me (where the pet allows memory, or while it is on), my birthday, birthday on my phone, baby talk, the remembered favourites (each with "ask me again"), ♥ open on <pet> (2+ pets; admins also "shared screens open on <pet>"), my data. **For <pet>**: notices (the kinds of thing the house shows it, never an entity; admins get "connect more ›", which opens that pet's own entry), bedtime (read only, "about … · up …" in the viewer's 12 or 24 hour format, also on a shared screen), resting (not for an egg; read-only on a shared screen), shell (read only on a shared screen). **Shared screen**, at the foot: the switch, a note about a family tablet, and for an admin "sensor privacy is in the pet's options". The sheet ends with one line, "Hatch <version> · <id>": the id is the first 7 hex of a hash of the card's text, so a card that is out of date shows a different id from a fresh one. | card `_renderSettings`, `sleepLine`; life stage sensor `sleep_times` | live |
| Big text | larger words on status, journal and settings; per browser, off by default | card `bigtext` class | live |
| Journal | "this week" strip (dream, weather, and the visitor once finds are shown), the world's roster (silhouettes if unraised in this home), "every world ›" page, photos, generations (latest 4 + older), memories (first snow, frost, fog, first warm day, each season's first day, and the days the sitter looked after the pet, "The sitter looked after <name>": up to 2 shown), visitors/finds › | card `_renderJournal`, `_weekStrip`, `_renderEveryWorld` | live |
| Collection | see §8 | card `_renderFinds` | live |
| Card editor | picks devices and has a "Seasonal decorations" switch | card `HatchPetCardEditor` | live |
| Empty card | no pet found: an admin gets "add a pet ›", which opens Home Assistant's add-integration dialog for this integration | card `SETUP_COPY.addPet`, `ADD_PET_PATH` | live |

## 12. Notifications and phones

| Feature | What | Where | Switches | State |
|---|---|---|---|---|
| Calls with action buttons | Feed, Medicine, Lights out, Play or Scold; cleared when answered | notify `CALLS`, `actions` | notify me (per person, per pet) | live |
| Re-call | an ordinary notification | notify `Recalls` | same | live |
| Life events | hatch, grow up, traits, first snow and frost, new egg | notify `message` | same | live |
| Holiday mornings | Halloween, Thanksgiving, winter lights (1 and 21 December) | notify `HOLIDAY_MORNINGS` | same | live |
| Send-off | "rain today, take an umbrella", at most 3 a week, from the closest pet or the one the person's card opens on | notify | notify me + my day | live |
| Birthday | from the closest pet | notify `birthday` | birthday on my phone | live |
| Welcome | sidebar note (titled "<name> moved in ♥") + phones of people who turned on notify me for another pet. The note says where the pet shows: with no dashboard named by any setup it asks you to add the pet shelf card to one; the first pet with a dashboard gets the link plus "If it isn't there, add the Hatch at Home pet shelf card."; a later pet on a dashboard the house already named gets the link alone. | notify `welcome`, `welcome_no_dashboard`; coord `_welcome` | none | live |
| Dashboard to open | the tap target | options → notifications | config | live |
| Visitors, finds, gifts, appliances, robots | **no** phone message | — | — | not built |

## 13. HA side

| Feature | Where | State |
|---|---|---|
| Sensors: hunger, happiness, energy, health, discipline, weight, mood, life_stage (many attributes, incl. `senses`, `sleep_times`, `week` and `hop_day`), poop, care_misses, last_care, debug (off by default) | `sensor.py`; strings.json `entity.sensor` | live |
| Binary sensors asleep, calling, sick; switches lights_out and resting; select next_egg | `binary_sensor.py`, `switch.py`, `select.py` | live |
| Buttons feed, snack, play, clean, medicine, scold, praise, blanket, fan, lay_egg | `button.py` | live |
| Services fast_forward, notify_me, visit, my_day, set_shell, play_game, hop, share_news, react (`hop` is Hop of the Day's: `action: board` answers with today's board and changes nothing but the day's pin; `action: settle` with `id` and `moves` replays a played board and pays; also serves Crate Push) | `services.yaml` | live |
| Websocket commands answer, follow, ask_again, memory, memory_get, memory_forget, open_on, rest_offer, forget_birthday, birthday_phone, baby_talk, photos, forget_me, subscribe, notify_me, linked, greeted, my_day, rest, set_shell, rename, collect, collection | `__init__.py` | live |
| About 50 bus events (`virtual_pet_*`), including `virtual_pet_season_start`, `virtual_pet_house_answered`, `_robot_out`, `_robot_home`, `_appliance_done`, `_house_moment`, `_call_settled`, `_found`, `_rest_started`, `_rest_ended` | coord `_fire`; guide "Events" | live (all in the guide) |
| Options "What <name> notices": a menu of seven topics, each its own page: Bedtime (bedtime, wake time, bedtime lights, motion), People and privacy (home zone, the sitter comes after, sitter calms a fussy pet, keep presence private, keep house words off sensors), Weather and air, The pet's room (lights, fireplace, light sensors, TVs, music), The house helps (heating, cooling, robot vacuums, doorbells, machines, idle power, chore lists), Moon and sky, Where notifications open | `config_flow.py` `PetOptionsFlow`; `topics.py`; strings.json | live |
| Repairs: missing entities (fixable: submit to forget them; the text names the topics to open instead), world not ready, damaged save (×3), people damaged | strings.json `issues`; `repairs.py`; `backup.py` | live |
| Diagnostics (redacted) | `diagnostics.py` | live |
| The card file: served at `?v=<version>-<8 hex of the file's hash>`, so a changed card is fetched even when the version was not bumped (taken once at start-up; a missing file is logged, and the URL carries the version alone) | `__init__.py` `_card_hash` | live |
| The house view carries `device_fx` (`version`, `current`: which of rain, snow, fog, storm, wind, lights, heating, cooling, fireplace, tv and music are on; a key is missing until it has been known, and the whole key until a source is mapped), and the private channel's snapshot a ring of the last 90 s of changes (`device_fx_recent`) plus a live `{"fx": entry}`; all in memory, never on a state, event or diagnostics | `device_fx.py`; coord `_house_view`, `device_fx` | live |
| Display name "Hatch at Home" in `manifest.json` and `hacs.json` (domain `virtual_pet` and every entity ID unchanged) | manifest | live |
| Assist: VirtualPetStatus and VirtualPetCare intents (stage and day, wish, the day's visitor; a word that fits two pets gets "Which pet, A or B?"), sentences file, LLM tools | `intent.py`, `llm.py`, `docs/custom_sentences` | live (English only) |
| Blueprint "Hatch at Home: calls into the house" (lamps, sound) | `blueprints/automation/virtual_pet/call_response.yaml` | live (import by hand) |
| Blueprint "Hatch at Home: house moment" (an entity and what it is) | `blueprints/automation/virtual_pet/house_moment.yaml` | live (import by hand) |

## 14. Accessibility

| Feature | Where | State |
|---|---|---|
| Reduced motion: calm visitors, link, battery, no typing, no ghosting, still flair, no care scene (a pose instead), no onset, echo or bezel cue on the glass (the still ambience stays), no pat lean | card (`prefers-reduced-motion` rules, each checked by the card-check) | live |
| 44 px hit areas: toys, game buttons, back rows, journal links, backlight, slide dots | card CSS | live |
| aria labels on hearts and bars ("54 of 100"), aria-pressed switches, `role=status` feedback | card `_renderStatus`, `_renderSettings` | live |
| Screen readers hear words, not babble | guide "Its voice" | live |
| Big text switch for status, journal and settings | card `bigtext` | live |
| Text size: status, journal and collection text is a 10–13 px pixel font (Tiny5) inside the LCD | card CSS | live; readability is a concern, big text helps |

---

## Where the docs and the code disagree

Checked against the guide, README and how-to at `7b5fa614`. Items fixed since 0.41.0
(switch locations, care misses on the status page, rosters, `virtual_pet_found` in the
events list, how-to button names and meters, Catch and its YAML flag) are gone from this
list, and so are the care scenes and touch, the glass and the bezel, species nature and
the settings' version line: the guide now describes them.

1. **Collection page.** The guide explains board finds and the basket, but still lacks
   a walkthrough of the journal’s “visitors ›” page.
2. **Roadmap is thin.** Phase 4 still says "in progress" with BirdNET-Pi visits to come;
   phase 7 does not name the daily extras (evening line, tricks, promises, dream stories),
   the friends-this-week row, or the house signals (robot vacuums, machines, the house
   answering a request).
3. **"screen effects here" location.** "Little touches" says the switch is "on the status
   screen"; it is in the settings sheet's "this screen" part, under "look" (the other
   paragraphs say so correctly).
4. **How-to status view.** It promises "age" on the status view. Age is in the header
   ("day 13"); the status page has a countdown to the next stage instead.
5. **Time-relative wording in the guide.** The weather-forecast option row says "a pet
   made before this update"; "this update" has no date and will mislead later readers.
6. **Terrarium's beetle.** `worlds.json` lists six Terrarium creatures; the beetle has
   sprites but no `species.json`, so the game offers five and the guide's "five per
   world, 30 in all" is right in practice.

## Gameplay release checklist

- [ ] Compare the fresh-install picker with each world's activity-capable view.
      Check entry points, egg, sleep, illness, pending care and 14/15 energy.
- [ ] Check the guide against actual costs, capped rewards, finds, hints and practice.
- [ ] Leave mid-round, reload and try a second viewer. Confirm what resumes
      locally, what is shared and which session can still act.
- [ ] Exercise keyboard, focus return, reduced motion, large text and touch at
      300, 330 and 420 px in both themes. Listen at low volume on a phone and tablet.
