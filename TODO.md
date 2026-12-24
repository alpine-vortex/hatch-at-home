# hatch-at-home to-do

## Open

- [ ] Check foods on a phone card at 1/1 odds, and 6a/6b crate rows [owner]

- [ ] Start a look on a wall tablet when someone is there — part-of-day beats, openings; docs/plan-2026-12-05-daily-variety.md (closing review)

- [ ] Let past pets visit — a retired or departed pet pays a visit to the current one [someday]

- [ ] Wish a corrected birthday on the card too, not only the phone — "Known and left" in docs/audit-2026-12-22.md

- [ ] Don't offer Crate Push's retry to a read-only login — "Known and left" in docs/audit-2026-12-22.md

### UX rough edges (2026-12-23)

From docs/audit-2026-12-23-ux.md; each slice is in docs/plan-2026-12-23-ux-rough-edges.md.

- [x] Fix the lines that can't be read or go missing — slice 1: U1, U6, U16, U17, U18, U23 (2026-12-23)
- [x] Fix a care press that fails, hangs or isn't allowed — slice 2: U4, U5, U10 (2026-12-23)
- [x] Fix the typed box's timer — slice 3: U7 (2026-12-23)
- [x] Give the big day's tag chips a layout with room — U12: two steps, the owner's pick (2026-12-23)
- [x] Fix today's boards: a lost Hop win, opening, labels — slice 4: U11, U21, U15 (2026-12-23)
- [x] Fix the server and Home Assistant screens — slice 5: U2, U3, U13, U14, U19, U20, U24 (2026-12-23)
- [x] Shorten the settings sheet and show what each switch does — slice 6: U8, U9 (2026-12-23)
- [x] Run ci-gate on the branch and add the audit's Fixed table — after slice 6 (2026-12-23)

### UX rough edges, second pass (2026-12-23)

From docs/audit-2026-12-23-ux-2.md; the owner chose to fix all 20.

- [x] Fix the boards: a Hop board's end shows its words, a refused win, "opening…" and the levels at 300 px — V1, V7, V8, V17 (2026-12-23)
- [x] Fix the typed step and a hung care press — V4, V5, V6 (2026-12-23)
- [x] Fix the settings sheet: the jump, the picker's way back, the heading's mark, the no-phone note — V3, V9, V16, V18 (2026-12-23)
- [x] Fix the server and Home Assistant screens — V2, V9, V10, V11, V12, V13, V14, V15, V19, V20 (2026-12-23)
- [x] Run ci-gate and add the second audit's Fixed table — after the four above (2026-12-23)

### Review fixes (2026-12-19)

From the Opus review in bb thread thr_sf2ymiu6rv (repro steps there). Each fix
gets a regression test. Slice A is server code, so `scripts/ci-gate` runs every section.

Slice A, server:

- [x] Stop a Hop or Crate win paying twice across a pet reload — `_current()` check after the awaits (2026-12-19)
  - `coordinator.py:4077` (`async_hop_settle`), `:4273` (`async_crate_push_settle`); return `not_ready` like `habitat.py:138`
  - Test: slow board build, `async_reload`, release; the second settle must not pay
- [x] Move timers back when HA boots with the clock behind the save — `catch_up` in `model.py:1281` (2026-12-19)
  - When `elapsed < 0`, run `shift_times(state, elapsed)` as `advance` does (`test_clock_going_back_moves_timers_back`)
- [x] Mask `calling` and `requests` when away with privacy on — `binary_sensor.py:35`, `sensor.py:129`, `intent.py:294` (2026-12-19)
  - Same check as `current_mood_keyed` (`coordinator.py:550`)
- [x] Redact the news `topic` in diagnostics — add `"topic"` to `PRIVATE_READINGS` (`const.py:87`) (2026-12-19)

Slice B, card:

- [x] Clear per-pet slide state in `_forget` when a slide changes pet — `card-build.js:900` (2026-12-19)
  - `hopSeen` (B's Hop opens solved, its parked moves are lost), plus `followEve`, `followRetry`,
    `trickSaid`, `followTrick`, `stageSeen`, `wasAsleep`, `moodState`, `memoryAllowed`; or key them by `s.ids.device`
- [x] End a live game when the tired check refuses a new one — `card-games.js:285`, `:415` (2026-12-19)
  - Server lost the game at energy < 15: the screen sticks on "thinking…" and the idle exit is held
- [x] Skip the leave-slide teardown when `_go` stays on the same pet — `card-build.js:1175` (2026-12-19)
  - One-pet swipe or a tap on the current dot cuts a care scene, the shell picker and a link visit

Slice C, check before fixing:

- [x] Check the 5 unverified review leads — photos after reconnect, editor double form, Hop fetch deadline (2026-12-19)
  - Photos row empty after reconnect (`card-base.js:289`); `editor.js:21-42` double `ha-form`;
    no deadline on `_hopFetch`/`_hopSend` (`card-board.js:180`, `:590`); "forget my data" with a
    disabled pet replies `erase_pending` (`__init__.py:906`); `card-care.js` only skimmed
  - All 5 real: photos reload on reconnect; one `ha-form`; Hop shares Crate's 10 s deadline
    (`_boardRequest`); a pet that isn't running no longer fails "forget my data"; care scenes: a quiet
    end now marks the slide for redraw, and the reduced-motion fade is on the ledger

### Hatch performance plan

Baseline at `1722e74a`. The pinned minified card measured 757,357 B, with 184,984 B Brotli and 224,492 B gzip siblings. The previous release guard rejected anything over 700,000 B. The full zip measured 20.23 MB. On a cold Chromium card bench at 430 px, one pet used 94 kB of PNG bodies and 181 shadow DOM elements. Eight pets used 472 kB and 1,182 elements. The bench has synthetic pets and local assets.

- [x] **1. Restore release validation.** Validate and Release share the same checker for the pinned mangle-only card. It requires valid JavaScript over 100,000 B and caps JavaScript at 930,000 B, Brotli at 235,000 B and gzip at 285,000 B. Both encodings must decompress byte for byte to the card. The 0.55.0 budgets allow about 3% above the combined species play and daily check-in build. The 30 MB release zip ceiling still applies. Local verification covered the packaged build, rejection of each missing, corrupt, stale or oversized encoding, and recovery on a repeat minified build.
- [x] **2. Bound event deduplication.** Keep ten private moments for the first look and up to 64 replay keys per slide. Private keys use timestamp and type. Media keys use timestamp. Live keys expire after 15 seconds on the server-adjusted clock, with up to five seconds of future skew allowed. If a burst fills the history, skip cues through the newest untracked timestamp until newer cues have room. Snapshot and live duplicates, pet resets, out-of-order messages, and 10,000 arrivals of each kind are covered by tests.
- [x] **3. Defer the globally registered payload.** The automatically registered loader publishes picker metadata and shares a versioned fetch between the editor and cards. A legacy manual resource still works as a classic script. A fresh Home Assistant dashboard without Hatch requested only the 3.1 kB loader. Browser checks covered loading the editor first, sharing the request, coexistence with a manual resource, and recovery after a failed request.
- [x] **4. Defer distant shelf slides.** Keep lightweight records and subscriptions for every pet. Build controls and art as pets enter the visible shelf, and retain slides once visited. Faraway pets use plain navigation rings until their art loads. In the eight-pet Chromium fixture, cold startup dropped from 472 kB to 100 kB of PNG bodies, from 1,182 to 336 shadow DOM elements, and from eight species requests to two. The offscreen fixture built zero slides until it entered view. Browser checks covered opening on a favourite, jumping to the last pet, keyboard navigation, and reordering while offscreen.
- [x] **5. Avoid building unused channel views.** At zero subscribers the coordinator drains the live effects and skips building the house view. A first watcher still gets the snapshot echo. The completed seven-move Household Hop fixture spent about 41 µs per view in the Home Assistant test environment. Board validation still runs when building a watched view.

#### Loading less on first open

The 0.55.0 size investigation used the same Terser settings and compression as Release. These estimates omit whole sections before minifying. They exclude the code needed to load those sections later and do not represent working split builds.

| Code deferred | Initial JS (B) | Brotli (B) | gzip (B) |
|---|---:|---:|---:|
| Species play alone | 819,904 | 201,100 | 244,662 |
| Species play and boards | 769,976 | 189,273 | 230,050 |
| Play picker, server games, boards, picker activities and their main CSS | 798,825 | 202,838 | 245,073 |
| Same plus journal views and photos | 781,987 | 199,053 | 240,061 |

The old limits were 800,000 / 200,000 / 250,000 B. Moving all species code would delay ordinary pats, care and keepsakes for every supported pet. Prefer a trial loading games on Play and journal views on demand. The last estimate leaves less than 1 kB of Brotli headroom, so measure again with the actual imports. Keep the shared picker exit, foreground sync and teardown available. The class chain and shared styles currently assume synchronous loading. Check both the loader and manual card, a failed import and retry, a pet switch during loading and first-tap latency on a cold phone before adopting a split.

### Hatch sound cues

- [x] **1. Palette.** Use local synthesis through “sounds here” and the existing quiet hours. Keep routine cues short and softer than the call and hatch.
- [x] **2. Care.** Cue the first confirmed meal bite and the confirmed sweep or net pass. Check held replies, refusals, skipped scenes, and the reduced-motion equivalent.
- [x] **3. Board and basket.** Cue a crate seating on a goal and the first new find shown in each basket reveal. Keep the board win melody and check replay, cancellation, and multi-find baskets.
- [x] **Touch feedback.** Give controls, pats, board selections, and shelf swipes a soft click. Use the specific cue for an action that already sounds immediately.
- [ ] **4. Audition.** The card suite and Chromium audio rendering passed. Listen through a meal, both cleans, a crate round, and a mixed basket on a phone and shared tablet. Keep synthesis if the cues are clear at low volume. Compare a local sample only for a texture that still needs work.

## Done

- [x] Audit 0.57.7 and fix what it found, 37 findings — docs/audit-2026-12-22.md (2026-12-22)
- [x] Grow each mood's resting pool past 6 lines so none repeats within 3 days — docs/plan-2026-12-05-daily-variety.md, known limits (2026-12-21)
- [x] Settle the 5 leads of docs/audit-2026-12-21.md: 4 real and fixed, the lay sheet as planned (2026-12-21)
- [x] Fix the UX8 F2 card-check flake (visitor facing, shard 4/5) — cause in docs/ci-flakes.md (2026-12-21)
- [x] Keep both floor pieces clear of the shell. The card bench checks their bounds in the decor preset.

- [x] Give Lay an egg a visible retirement warning and a separate shell option so both companions can stay
- [x] Re-enable Virtual Pet in HA after the 2026-11-05 slow-app scare — cause was Tailscale (2026-11-05)
