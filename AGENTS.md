# Notes for coding agents

## The card is built

The card is `src/card/*.js`, joined in the order of `src/card/manifest.txt` by
`scripts/build-card.js` into `custom_components/virtual_pet/frontend/hatch-pet-card.js`
(gitignored, unminified, same name and URL). Edit the parts, never the built file: the
next build overwrites a hand edit and says so. A new part goes in `manifest.txt`.

- The manifest's order is load order. A reorder can hit a TDZ error that only card-check
  shows; `node --check` sees syntax only.
- The class is an extends chain, one link per `card-*` part (`HatchPetCardBase` ...
  `HatchPetCard`, the last link, the one defined). A method sits in one part.
- The build runs by itself from `scripts/test`, pytest, `scripts/gate`, `scripts/develop`,
  the bench and card-check. For a quick look: `node scripts/build-card.js` (`--watch`
  rebuilds on save; HA still needs a restart).
- Console stacks and card-check failures point at the built file:
  `node scripts/build-card.js --where <line>` gives the part and line.
- Release form: `node scripts/build-card.js --min` (terser mangle only, then
  the CSS strings lose their comments; needs `npm install --no-save terser@5.44.0`) writes the minified card plus `.br`/`.gz` beside
  it; HA's static handler serves those to clients that accept them. Only release.yml and
  CI use it (`HATCH_CARD_MIN=1` makes any `ensureBuilt` build it). A plain build deletes
  the siblings. `--where` is for the plain build only.
- JS tests read the joined text through `tests/js/card-source.js`.
- History before the move: `git blame -C -C src/card/<part>.js` follows the lines into
  the old file (`.git-blame-ignore-revs` lists the move commit).

Where things live:

| part | holds |
|---|---|
| prefs | VERSION, BOOT_VERSION, icons, actions, games, sound/lcd/mono/shared prefs, chirps |
| world | odds, ms, flair, SEASONS, hanukkah, turn/visitor day, once-per-day, season helpers, `daySlot` and the openings (`openingOptions`, `openingPick`), the little project (`PROJECTS`, `projectDay`, `projectAt`) |
| hop-engine | `HATCH_HOP`, Hop of the Day's rules (one frozen namespace; hop.py's twin, no `this`) |
| crate-push-engine | `HATCH_CRATE_PUSH`, the crate board's rules (one frozen namespace; crate_push.py's twin, no `this`) |
| interaction-director | `HATCH_DIRECTOR`, the device-alive director: track leases, generation tokens, `BUSY_OWNERS` (one frozen namespace, pure, no `this`, no DOM; the card creates one per card in `_build`, device-fx.js is its first adapter); and the **ledger** of the card's own timers (docs/plan-2026-11-06-director-migration.md 1.3): `later`, `every`, `frame`, `adopt`, `stop` (silent), `drain` (runs each `undo`), `has`, `hidden(why)`, `pending`, `inspect().timers`, `drainAll` (tests, bench). Undo runs only on a drain; `detach` drains, `reset()` does not. A new card timer goes through it (card-base's `_later`, `_hold`, `_waapi`), not a bare `setTimeout`: `tests/js/timer_rule.test.js` is an allowlist (a reason and a count per part and method; an unused entry fails), so a bare timer needs an entry there. Traces: `tests/js/timer_trace.js` |
| device-fx | `HATCH_DEVICE_FX`, the adapter for the director (slices 3B, 3C): wire entry to cue, the rain recipe (`dir-*` classes on the slide's `.hw.glass`), ambience paint, `live`, `enter`; and the rim cues (feed, play, clean, the confirmed tuck: `RIM`, `rim`, `dir-*` classes on the slide's `.hw.rim`) (one frozen namespace, no `this`, no DOM beyond the glass and the rim; the card's `_dir*` methods and `_rimCue` in card-visit call it) |
| sitter-engine | `HATCH_SITTER`, the sitter's rules (one frozen namespace, pure, no `this`, no DOM, no clock; sitter plan S3a: whose sitter, the cue plan, the first-snapshot rule, idles, the hold pose, the beats; `card-sitter` is its adapter) |
| lines | poses, wishes, BABY, PERSONA |
| lines-fresh | the fresh-expand copy block (scripts/copy-scan.js's COPY_TABLES) |
| ui-copy | screen copy, kindred, follow text, QUESTIONS, notes, dreams, moment consts, helpers |
| shell-modes | `SHELL_MODES` (the shell-mode table: one entry per mode, 8 slots each; the three server games ship, built by `shellGame`, and hop, built by `shellHop`), `SHELL_TINTS`, `shellCheck` (the schema), `shellIcon` (pure, no `this`, no DOM; no game words except in `shellGame` and the table, whose slot functions read `s.game`; docs/plan-2026-11-04-shell-modes.md) |
| shell-data | moulded shell, finishes, traits, server clock, `timeAgo` |
| style | `STYLE`, `SCENE_STYLE` (CSS strings; the one part over 1,000 lines) |
| card-base | setConfig, hass, connect, channel, finding pets; the ledger's adapters `_later`, `_hold`, `_waapi`, `_stop`, `_drain`, `_has` (scope first: a slide, or `this._dirCard` where there may be none) |
| card-build | `_build`, `_buildSlide`, low battery, power-on, `_update`, `_forget`, `_go` |
| card-layout | `_layout`, `_mould`, `_renderShelf`, `_dress`, `_renderSlide`, `_say`, frames, the little project's `_projectSync` |
| card-sitter | the sitter's life (`HatchPetCardSitter`): the art load (`frontend/sitter/`, `sitters.json`), `_sitterSync` (drawn by `_renderSlide`), beats, cues, idles, the one timer is `_sitterTick` (called by `_tick`), `_sitterAt` (the bench) |
| card-tick | `_tick`, ghosting, idle, tricks, promise, `_speak`, `_pat`, `_sayLine`, a slot's opening (`_openingTick`) |
| card-looks | `_firstLook`, follow-ups, gifts, welcome, wishes |
| card-visit | `_catchUp`, greet, `_visit`, `_ask`, hearts, chirp, fx |
| card-moment | `_moment`, `_care`, dreams, night/meal, `_react` |
| card-status | `_renderStatus`, `_renderSettings` |
| card-sheets | shell picker, lay sheet, name sheet, `_set*` |
| card-journal | journal, photos, every world, finds page |
| card-memory | the "things you told me" page (`HatchPetCardMemory`, memory plan M3a): its link on the status page, the confirm tap, `memory_get` / `memory_forget` (the only part that names them), `_memoryPageClose(s)` (the five teardown paths) and the 2-minute idle timer |
| card-actions | actions, the care scenes' shared frame (`_sceneStart`, `_sceneRender`, `_sceneEnd`, the answer) |
| card-mode | the shell mode engine (`HatchPetCardMode`): `_modeEnter`, `_modeExit`, `_modeSync`, `_modeClick` (the one click handler of the eight buttons), `_modeKey` (the keyboard: a slot's `keys` press it through `_modeClick`), `_modeGuard`, `_modeEscape`, and `_paintCaps`, the one writer of the eight buttons' state (no `s.game`, `_endGame` or `GAMES`: tests/js/shell_modes.test.js; "who owns the screen" is `_owned(s)` in card-base, tests/js/owned_reads.test.js) |
| card-care | `SCENES` (one entry per care scene: medicine, clean, feed), the bowl clip (`bowlCuts`), `_sceneFrames`, `_sceneArt` |
| card-games | games, dig |
| card-board | Hop of the Day's board mode (`HatchPetCardBoard`): the picker row, the board in the `gameBox` overlay (its keys are the shell's eight, the `hop` mode), park/resume, undo |
| card-crate | Crate push's board mode (`HatchPetCardCrate`, after card-board): the "Today's boards" row choice (Hop or Crate Push), the three levels, the board on Hop's overlay, letter moves parked until the server settles (`_crateSettle`: replays and pays), the `crate` shell mode |
| card-season | seasons, party, costume |
| card-visitors | world visitors, basket, reveal |
| card-link | infrared link |
| card-activity | world picker, activity panel, focus, controls and play-wish credit |
| card-fetch, card-tasting | Hearth corgi fetch and biscuit serving |
| card-pond-channel | Pond water gates and stones |
| card-outing, card-shore-crab | Tidepool routes, sea glass and crab shelter |
| card-habitat | Woodland furnishings and collection unlocks |
| card-family-bedtime, card-household-hop | family visit, saved shared board and adult relay |
| card-world-puzzles | Night Sky Star trail and Terrarium Sun shelter |
| together-* | Species play. The catalog, turn helpers and world rules feed the round and save engine. The scene parts and controller draw the board, everyday reactions and keepsakes. The offline comparison adapter and synthetic checks live in dev/bench/together/. |
| together-lead | `PlayLead`, the pet-led rule changes offered after six finishes. Pure rules with no DOM or timers. The variants keep the existing A/B save contract. |
| card-together | Per-slide species play, the Status actions, pats, care and invitations. Sends a completed approach through virtual_pet/together. |
| card-flair | trait flair, quit/end game; ends the class (`HatchPetCard`) |
| editor | `HatchPetCardEditor` |
| boot | statics on the card, `customElements.define`, `customCards`, banner |

`scripts/split-card.js` cut the old one-file card and ports a branch made before the
move: `node scripts/split-card.js --port <merge-base> <branch>` (see
docs/plan-2026-11-02-card-split.md section 6). It goes once no such branch is left.

## The phone app's API

hatch-app (its own repository) is a second client beside the card. `app_api.py` holds
the commands made for it: `virtual_pet/app/bootstrap` (the pets a login may see, their
entity ids, what it may press, the art list's URL) and `virtual_pet/app/care` (a care
button's press that answers with the result). `app_games.py` has the two for games only the
app has: `virtual_pet/app/game_start` gives a ticket, `virtual_pet/app/game_finish` settles it
once (a repeat gets the receipt). Everything else it reads as the card does:
the entities through `subscribe_entities`, and `virtual_pet/subscribe`.

- An installed app is older than the server. Only add fields, and name a new ability in
  `CAPABILITIES`. A change that breaks an older app raises `API_VERSION` and
  `MIN_CLIENT_API_VERSION`.
- `frontend/signin.html` is where Home Assistant's sign-in page returns to. It opens the
  app with the one-time code (`hatch://signin`), so no other site takes part. The app asks
  for the page first and says "update" without it. Keep its address.
- `frontend/asset_manifest.json` (gitignored) lists the art by sha256, so the app downloads
  only what changed. `scripts/build-assets.js` makes it, run by `build-card.js`. It fails
  when a `species.json` borrows a sprite that isn't there.

## Privacy bar (owner, 2026-11-03)

Hatch is a game inside one household's own Home Assistant. Plan and build to two
privacy concerns only: **nothing leaves the household** (network calls, push text sent
off the box, shipped logs, public commits or art), and **free-text answers are never
shared** (shown to another person, put on a sensor, or logged). Anything Home Assistant
already shows the household is fair game for the card, including echoes of what happened
while nobody watched. Existing player-facing privacy options (keep presence private, keep
house words off sensors, remember me) keep working as built. Don't add privacy reviews,
owner questions or limits beyond these two.

## Voice and wording

Who is talking decides how it reads. These rules win over the copy rules in older plans.

- **The pet** (bubble, phone, questions, dreams): first person, "I" and never "i". Sentences
  start lowercase; names, holidays and days of the week keep their capital ("happy New Year").
  Short, warm, never nagging. A teen's or adult's personality (`PERSONA`) sets the tone; a baby's
  misspellings ("hungy") are meant.
- **The species** shows in its sound, food and home words, and in action lines (`*coils up
  neatly*`, `SPECIES_LINES.own`: two or more idle lines per species). A new species needs its own. Say only what
  that animal does: a line every species shares names no paws, ears, fluff or feet.
- **Status and settings pages:** lowercase, notes too. The pet is "your pet", never "companion".
- **Activities and boards** (instructions, buttons, screen-reader labels): plain sentences with a
  capital. A short line the pet says on a board stays lowercase.
- **Home Assistant screens** (`strings.json`, services, repairs): plain sentence case, no pet voice.
- **One wording per message:** "hmm, that didn't work. try again soon", "Not saved yet. Tap Save.",
  "Another screen saved first.", "medicine first, please", "answer my call first". Reuse these.
- British spelling, except "cozy". Straight apostrophes.

`tests/js/copy_voice.test.js` holds the "I", spelling and "companion" rules.

## Art runs stay local

Image-model prompts, request logs, reference sheets and run scripts live only in the
gitignored `private-content/art/runs/<run>/` of the main checkout. Never commit or push
them, not even to a side branch: this repo is public. Commit only the finished art.

## Motion on the card (composition rule)

The pet's `transform` is shared, so two moves can silently cancel each other. The rule:

- **Persistent state uses the individual properties.** `translate` = position (wander,
  go-left/right, the link slide), `rotate` = a flip or a lean (`look`, `twirl`, `spin`),
  `scale` = size (the species scale, `--k`). They compose with each other and with a
  keyframe on `transform`.
- **A one-shot body move is one `.pet.<cls> { animation }` on `transform`**, one at a
  time. `_animate` restarts only the class it is given, it does not clear another one. Two
  classes with an `animation` on at once means the later rule in the CSS wins and the
  other move is lost, so a new move waits for, or replaces, the last.
- A new flip is a `@keyframes` (the bench's `petAt` can pause it), never only a
  `transition`. A new one-shot is not an infinite loop; every motion honours the OS
  reduced-motion rule at the top of `style.js`, and a JS-started one checks `calm()`.
- `tests/js/motion_rule.test.js` fails when a `.pet.<cls>` rule with an `animation` is
  not on its list. A new class goes on the list only after you have checked it cannot be
  on with another one (or says so in a comment next to the rule).

## Screenshots: use the card bench, not Home Assistant

The default for any screenshot, render, contact sheet or visual review of the card
is the **card bench** (owner, 2026-10-29). It runs the real `hatch-pet-card.js`
with a fake `hass`, with no Home Assistant, and pins every state exactly:

    NODE_PATH=/home/poe/nook-e2e/node_modules node scripts/bench.js --preset shells
    # --preset species | ui, or one-off shots by flags or a JSON shot list

See `dev/bench/README.md`. A preset takes seconds. A throwaway HA takes minutes and
its dev pets drift.

Use a real HA (`scripts/develop`, `scripts/card-check`) only for **behaviour**: the
card-check gate, server calls, the private channel and privacy, restarts and
reloads, subscriptions, and anything the bench's README lists under Limits. If a
look needs a state the bench can't pin yet, add it to the bench rather than
falling back to HA.

## Running card-check on your own HA

`scripts/gate` does all of the below for you: lint and tests, then a throwaway HA
from `dev/config` with a fresh `.storage` on a free port (never 8123), card-check with
`HA_URL`/`HA_CONFIG`/`HA_START` set, and cleanup. Arguments after `--` go to
card-check. Prefer it over a hand-built scratch HA. It prints card-check's seconds per
section, and a range that changes only Markdown and `docs/` since a gated tree skips HA
and card-check. To have commits refuse unformatted Python, run
`git config core.hooksPath scripts/hooks` once.

`scripts/ci-gate` runs the same checks on GitHub instead (push, the Validate workflow,
wait) and writes the same gate-passed marker on a pass. Prefer it for the batch gate:
it takes none of this machine's CPU, so workers aren't slowed while it runs.

**Before you report a ship branch done, run `scripts/ci-gate` on it** (owner,
2026-11-04), and again after every follow-up fix. A narrow `--only` run is for
iterating; it misses rows in other sections that test the same behaviour (two
slices reached the batch gate broken that way). Report the run's link. A FLAKE
line is fine; a FAIL is yours to fix, even in a section you didn't touch.

The manual route, if you need it:

- Never use port 8123, or another worker's port. Copy `dev/config` to a scratch
  dir. Start HA once, stop it, then set `data.stable.server_port` and
  `data.pending = null` in `<config>/.storage/http` and start it again. The yaml
  `http:` port alone reverts to 8123 after 5 minutes.
- Use a fresh `.storage` for a full run, because long-lived dev pets drift.
- With `HA_URL`, also set `HA_CONFIG=<scratch>` and
  `HA_START="exec <main>/.venv/bin/hass --config <scratch>"`. Card-check stops and
  restarts that HA to seed dev's bond and an aimed wish (section 8). Without them
  those checks FAIL. With no `HA_URL` they default to `dev/config` and
  `scripts/develop`.
- Playwright resolves with `NODE_PATH=/home/poe/nook-e2e/node_modules`.
- The venv is the main checkout's `.venv`. Symlink it into a worktree, and never
  commit the link.

## Partial card-check runs

`scripts/card-check.js --list` prints its section names; `--only a,b` runs just those.
Ship workers run `scripts/gate --auto`: `scripts/pick-sections` reads the diff against
origin/main (the card methods and constants it changes, the card-check lines it
edits, art) and runs just the sections that use them, printing why. Add a neighbour
with `scripts/gate -- --only <list>` when a section needs one. If it picks `all`
(server code), use `scripts/ci-gate`. A partial run writes no gate marker. The full
gate is the first mate's, once per merged batch, through `scripts/ci-gate`; CI runs
card-check as five parallel shards (`--shard k/5`), about 5-6 min. Login, the dashboard, stubs and the pet-finding prelude always
run, and `restart` puts dev's seeded bond and wish back. Sections lean on state their
predecessors leave (the open sheet, the bond, the slide on show), so a lone section may
need its neighbour in `--only`; `oldcard` pulls in `restart` by itself.
