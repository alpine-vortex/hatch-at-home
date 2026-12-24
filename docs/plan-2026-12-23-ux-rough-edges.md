# UX rough edges, 2026-12-23 (plan)

Status (2026-12-23): written from [audit-2026-12-23-ux.md](audit-2026-12-23-ux.md). The U
numbers are that audit's. All six slices and U12's tag chips are built ("Build log"); the two
owner's picks are in "Open questions". U22 is left as it is.

## The bar

A fix is done when the audit's test for that row passes (the eight tests under "What counts
as a rough edge"), and:

- It has a regression test that fails on the old code: a JS test on the `timer_trace.js`
  sandbox or a pytest. A look gets a bench shot or a measured number as well.
- New words follow AGENTS.md, "Voice and wording". A failure uses a stock line.
- A card change is checked in Chromium and Firefox on the bench.
- Each slice is one commit or a few, with its TODO.md line ticked in the same commit.

## Order

Six slices, by risk and by what gates them. Slices 1 to 4 and 6 are card only
(`scripts/gate --auto` while building). Slice 5 is server code, so it needs every section.
`scripts/ci-gate` runs once on the branch after the last slice, and again after any fix.

| Slice | Rows | What |
| --- | --- | --- |
| 1 | U1, U6, U16, U17, U18, U23 | Card: what can't be read, and lines that go missing |
| 2 | U4, U5, U10 | Card: a care press that fails, hangs or isn't allowed |
| 3 | U7, U12 | Card: questions and the typed box |
| 4 | U11, U21, U15 | Card: today's boards |
| 5 | U2, U3, U13, U14, U19, U20, U24 | Server and Home Assistant screens |
| 6 | U8, U9 | Card: the settings sheet |

Left as it is: **U22** (the shell buttons at 300 px). The 43 px width is the mode bench's own
floor for that width (`mode-pass.json`: 39.5, 43, 44), set in shell modes slice 4A. Widening
them means a narrower gap or a smaller screen, and both were measured and turned down there.

## Slice 1: what can't be read, and lines that go missing

**U1. Today's line, "resting" and the dream line.** `style.js:1842` gives `.jdream, .stoday`
the sheet's own ink at part strength: `color-mix(in srgb, #2f3a24 78%, var(--sheet-bg))`.
The sheet's ink is `#2f3a24` in every world and `--sheet-bg` follows day, night, dim and
backlight, so one rule covers them.
- Test: `tests/js/sheet_ink.test.js` reads the rule from the card's text and fails if either
  class uses `--hp-subink`; it computes the mixed ink against each of the four sheet
  backgrounds and wants 4.5 to 1 or more.
- Look: the contrast script again, six worlds, day and night, mono on; `--preset resting`.

**U6. A refusal behind the status page.** `_startGame` (`card-games.js:24`) closes the status
page before it writes "shh... sleeping" or "let me hatch first". `_toggleLights`
(`card-flair.js:222`) closes it before its scene starts, as `_press` does
(`card-actions.js:94`). The lay sheet stays open, as in `_press`.
- Test: `tests/js/status_refusal.test.js`: with `show-status` on, Play on a sleeping pet and
  Sleep each call `_toggleStatus` before `_write` or `_sceneStart`.

**U16. "birthday on my phone" says nothing.** `card-status.js:635`: redraw first, then the
line, the order the forget handlers use (`card-status.js:668`).
- Test: in `tests/js/settings_copy.test.js` (new or beside the nearest): the call order.
- Look: the switch script again: the line shows at 50, 300 and 1200 ms in both engines.

**U17. "Pet not found" for someone who can't edit.** `card-build.js:712`: an admin keeps
"Edit the card to pick them again."; anyone else reads "The pets this card shows aren't here
any more. Ask whoever runs Home Assistant to pick them again."
- Test: `tests/js/pet_not_found.test.js`, both logins.

**U18. One wording for "it didn't work".** The stock line is "hmm, that didn't work. try
again soon" (`SETTINGS_AGAIN.failed`, which the copy scan leaves alone: "again" is one of its
nag words). It replaces the bare "hmm, that didn't work" where trying again is the next step.
Built in slice 1: a care press (`card-actions.js:65`), a server game that drops
(`card-games.js:656`) and the memory page's "couldn't look just now. try later". The two
board tables (`card-board.js:38`, `card-crate.js:27`) follow in slice 4 with U11 and U21.
Kept as they are, because each names a different next step: "hmm, that didn't work. tap Play
again", Crate's "tap Next to retry", "Another screen saved first.". "Couldn't save." on an
activity result is also kept: it is the state with no retry left, and "Not saved yet. Tap
Save." covers the one with a retry. "hm, that one slipped away ♪" stays for a lost answer
that the card sends again by itself, and goes where it does not (see U7).
- Test: `tests/js/copy_voice.test.js` has the rule: the bare line is not in the card's text,
  with the two board tables listed until slice 4.

**U23. The card while Home Assistant starts.** `_waiting` (`card-build.js:908`) writes
"Home Assistant is starting. One moment." under the title when `hass.config.state` is not
`RUNNING`, and "Loading your pets." otherwise.
- Test: `tests/js/ha_starting.test.js` gains both cases.

## Slice 2: a care press that fails, hangs or isn't allowed

**U4. Medicine and clean on a failed call.** `_sceneFail` (`card-actions.js:335`): a scene
with no `exit` ends at once, quietly (`_sceneEnd(s, { quiet: true })`), so the pill is not
eaten and the broom does not finish. The mess and the sick look are redrawn from the state.
- Test: `tests/js/scene_fail.test.js`: a rejected call during medicine and during clean ends
  the scene before its cheer; feed keeps its exit beat.
- Look: the meds script again: no cheer frame at 1700 ms.

**U5. A second tap while the first is out, and a call with no end.** `_press`: when the
button is in `_inflight`, only `_tapped` runs (the ring and the haptic), as lights does.
`_call` gets the boards' 10 s deadline (`_boardRequest`'s way: a ledger timer, the call
treated as thrown), so the pulse stops and the stock line shows.
- Test: `tests/js/care_deadline.test.js`: one `_sceneStart` for two taps; at 10 s the button
  leaves `pending` and the line is written; an answer before then leaves no timer.

**U10. A login that may not press.** `_call`'s catch reads Home Assistant's error: code
`unauthorized` writes "this login can't do that, sorry" (the wording of "this login can't
name, sorry") and marks the slide, so the next presses say the line at once and start no
scene. The mark goes when the user changes.
- Test: in `care_deadline.test.js`: an `unauthorized` rejection gives the line; the second
  press sends nothing and starts no scene; any other error gives the stock line.
- Not built: greying the buttons before a first press. The card cannot ask Home Assistant
  what a login may do without a call.

## Slice 3: questions and the typed box

**U7. The typed box.** Each letter typed and each tag picked restarts the 60 s timer
(`card-looks.js`, `step.keep`: the same ledger key, `ask.text`, and `step.until`). Words that
fail to send go once more after 3 s, as an answer does (`ANSWER_RETRY_MS`); if they are lost
again the pet says the lost answer's own line, "hm, that one slipped away ♪". A box left
alone still closes at 60 s and sends the "yes" without words, as planned in memory M2: words
nobody confirmed are not sent.
- Test: `tests/js/ask_text_timer.test.js`: typing at 50 s keeps the box to 110 s; left alone it
  closes at 60 s; one failed send is retried; two say the line; a "yes" with no words stays quiet.
- Not built: keeping unsent words on the device for a later ask.

**U12. Tag chips, steppers and big text.** Measured on the bench at 300, 330 and 420 px.
- **Tag chips: two steps** (the owner's pick, "Open questions", 2). Before: at 300 px the
  screen is 148 px high and held the bubble (22 px), three rows of chips (26 px each, 11 px
  words) and the field's row (44 px), with nothing over.
  - The typed step opens on the tags alone: "no tag" and the eight, three to a row. A tap
    picks one and goes on to the field with ok and skip.
  - Over the field the pick is a chip, "‹ show". A tap on it goes back to the tags with what
    was typed kept. It replaces "the same chip again clears it": "no tag" is a chip.
  - The step still ends once however it ends, with the tag picked so far. The tags screen
    has no ok or skip: left alone for a minute it sends the "yes" with no tag and no words.
  - With memory off, not allowed, or a shared screen, the step is the field alone, as before.
  - **Measured** (Chromium and Firefox, 300 to 420 px, big text, the porthole): 44 px chips
    with 13 px words at 360 px and wider (15 px in big text); 43 px at 330 px; **36 px with
    12 px words at 300 px**, and in the porthole at 330 px. Three rows of 44 do not fit under
    the pet's question in a 148 px screen, and the question stays. The first plan said 44 px
    everywhere. The field's four controls are 44 px at every width.
  - The chips' own prompt hides below 390 px, where it would squeeze them; the group's label
    still says it to a screen reader.
  - "something" is wider than a third of a narrow screen in big text. Its column takes the
    word's width and the other two share the rest, so no label breaks inside a word.
- **Birthday steppers: left as they are.** The arrows are 34 x 44 px with the month or day
  between them. At 420 px the four arrows, ok and skip share one row by design
  (`style.js:2020`, "slimmer keys (still 44 px tall)"); at 300 px two 44 px pairs come to
  224 px in a 198 px screen. The question is asked once per person.

## Slice 4: today's boards

**U11. A Hop win that did not save.** `_hopSettled` (`card-board.js`): the line becomes
"couldn't save the win. open the board again to retry", and a settle that threw is sent once
more by itself after 4 s (`HOP_RESEND_MS`, the kept moves through `_hopSend`). A refusal is
not sent again, and a list the server answered and turned down (illegal, not won, too
long) gets the stock line, since opening the board would not help. The moves stay parked on the device, and opening the board the same day
sends them (`_hopStart`), which is what the line says.
- Not built: Restart as the retry key. Restart stays off until the win has settled (the Hop
  plan's Q2, "Decided 23"), and card-check reads that key's state.
- Test: `tests/js/hop_deadline.test.js` gains: the unsaved line with the moves kept, one
  resend at 4 s and no second one, no resend for a refusal or a board that was left.

**U21. Opening a board.** The picker's line reads "opening…" while `hopLoading` or
`crateLoading` is set (`_pickerSay` in `_hopOpen` and `_crateOpen`). A Hop reply the card
can't use ends with the stock line, as Crate does.
- Test: `tests/js/hop_deadline.test.js`: the line while loading; the line on a bad reply.

**U15. Boards for a screen reader.** Hop already had a way, and both boards now follow it:
the grid is one labelled group, a key that can't be pressed says why, and a move is said in
the mode's live node (`s.modeLive`, hidden text with `role="status"`).
- Crate Push: the grid's label gives the size, the crates, the spots and the pet's place
  (`crateBoardLabel`), rewritten on each draw. A direction key that can't move reads
  "Push left, blocked". A move says "Pushed a crate onto a spot. Your pet is at row 2,
  column 5. 1 of 1 crates on a spot." (`crateMoveLine`); undo and restart say the state; a
  hint says "Hint: push left."
- Hop: the grid's label, while no special is armed, gives the size, the pet's place and the
  nest's (`hopBoardLabel`). A move, undo and restart say "Your pet is at row 2, column 2.
  2 pads left." (`hopStateLine`).
- Not built: a name on every cell. Hop's plain cells carry no label by an earlier decision
  (plan 2c, checked by card-check's "no other cell has a label"), and the cells are a flat
  list with no rows for a reader to walk.
- Test: `tests/js/board_labels.test.js`: the labels and lines of a fixture board each, and
  that the card writes them on a draw, a move and a replay.
- Not covered by a test: a real screen reader. It stays in the audit's "Not covered".

## Slice 5: server and Home Assistant screens

**U2. "notify me" with no phone.** `websocket_notify_me` (`__init__.py`) answers
`{phone: true | false}`: whether the signed-in person has a phone the pet can reach
(`notify.phones`, the lookup the birthday check and the phone question already use). The
switch still turns on. With `phone: false` the pet says "I can't find your phone yet" in
place of "I'll ping your phone! ♪" (a bubble line holds 40 letters), and the row keeps a
note under it, "no phone found yet. sign in to the Home Assistant app on it", until a later
answer says otherwise. An older server
sends no `phone`: the card behaves as before.
- Limit: the note lives on the open card (`s.noPhone`). A reload of the page drops it until
  the switch is pressed again; the private channel does not carry it.
- Tests: `tests/test_channel.py` (with and without a mobile_app entry for the user);
  `tests/js/notify_phone.test.js` (the two lines, the note, the older server).

**U3. Memory off.** In the options flow (`config_flow.py`, `_topic_step`), a save that turns
memory off and would erase (`people.memory_at_stake`: no other pet allows it, and someone
has memory kept) goes to a second step, `memory_erase`: what goes, that it can't be undone,
and one switch, "Erase it and turn memory off", off by default. Left off, the People page
comes back as it was typed, with memory on and nothing saved. A save that erases nothing
(another pet still allows it, or nobody told a pet anything) needs no step. Removing a pet
still erases without asking: Home Assistant's own delete dialog is the only step there.
- Tests: `tests/test_memory.py`: the step shows and nothing is erased until confirmed;
  declined (the page is back, the other typed values kept, nothing saved); confirmed (erased,
  saved); two pets (no step); nobody remembered (no step).
- `strings.json` and `translations/en.json` change together.

**U13. The dashboard field.** `dashboard_path` (`notify.py`) takes a pasted address's path
(`http://host:8123/lovelace/pets` becomes `/lovelace/pets`), also for a value an older
version stored as `/http://...`. Both forms refuse a typed value with a space in it, with no
letter or digit, or that is an address with no path (`dashboard_typo`): "Pick a dashboard,
or type its path, such as /lovelace/pets."
- Tests: `tests/test_config_flow.py` (both forms: four typos, an address, a path, an empty
  field) and `tests/test_notify.py` (the two functions).

**U14. A renamed or removed entity.** The pet's own state listener marks a mapped entity
that went or came back, and a listener on the entity registry does the same for a rename or
a removal of a mapped entity (a to-do list has no state listener). The next debounced look
at the house (10 s) runs `_check_mapped_entities`, so the repair shows, and clears, with no
restart. The guide says so.
- Test: `tests/test_repairs.py`: a state removed, the same one back, a rename and a registry
  removal, each within one debounce.

**U19, U20, U24. Words.**
- `options/step/notifications/description`: "...whoever turns on \"notify me\": the gear on
  the pet's status screen."
- The options menu's description gains "Each page saves and closes: open the gear again for
  the next one." Returning to the menu after a save was looked at: Home Assistant ends an
  options flow on its save.
- The welcome note's two lines (`notify.ADD_CARD`) gain the By card tab and the reload. The
  README's step 3 already named By card; it gains the reload.
- Tests: `tests/test_welcome.py` for the note, `tests/test_config_flow.py` for the strings;
  `hassfest` checks the files in CI.

## Slice 6: the settings sheet

**U8. The sheet folds** (the owner's pick, "Open questions" 1, A). Each of the four headings
("this screen", "for you", "for Pip", "shared screen"; three on a shared screen) is a button,
44 px high, with a mark that turns when it is open. The gear opens the sheet with every
section shut. A tap opens a section with its heading under the back row and shuts the one
that was open; a tap on the open one shuts it. The rows of a shut section stay in the page
and take no room (`_settingsFold`, the `fold` class), so a redraw, a pending save and the
Scroll button work as before. "sound" and "look" sit under the heading, not on its line.
- `s.fold` holds the open section's key, or null. "all", and a sheet drawn without the gear,
  shows every section: the bench (`fold` unset) and card-check (`openGear`) use that for the
  checks written for the long sheet.
- Measured, Chromium and Firefox, at 300, 330 and 420 px: the sheet opens 250 px long (it
  was 883), which is 1.7, 1.5 and 1.2 windows. The longest section open, "for you", makes it
  598 px; its own rows are 392 px. Every control is 44 px or more.
- Not reached: "about two screens at most", as the question put it. A section's rows are
  44 px each and "for you" has seven or more, so it is 2.6 windows at 300 px and 1.9 at 420.

**U9. What a switch does.** "big text", "my day", "birthday on my phone" and "baby talk" get
a line under the row (`SWITCH_NOTES`, the `swnote` class). Each is one line at 300 px, as a
second line makes the sheet longer: "larger words on these pages", "steps, sleep, alarm and
trips", "a message on the day", "simpler words for young pets". The spoken labels stay.
- Tests: `tests/js/settings_fold.test.js` (the fold rule, the four headings, the gear, the
  notes and their place); card-check's "settings fold" rows; bench `--preset settings` gains
  18 folded shots at 420, 330 and 300 px, mono, night and big text.

## Open questions

Both were the owner's picks, and both are answered (owner, 2026-12-23): **1 is A, folding
sections; 2 is A, two steps.** The options are kept here as they were asked.

**1. How the settings sheet gets shorter** (U8). Slice 6 waits for it.

- **A. Folding sections (my pick).** The sheet opens as its four headings, each a row:
  "this screen ›", "for you ›", "for Pip ›", "shared screen ›". A tap opens that section in
  place and closes the one that was open. The longest, "for you", is about two screens at
  330 px in place of five. The "Scroll" button stays for an open section. The bench presets
  that scroll to a row open its section first.
- **B. A page per section.** The same four rows, each opening its own page with "‹ settings"
  at the top, as the journal opens finds. One more level to go back through.
- **C. Keep one list, add the explanations only.** The sheet grows by about 60 px.

**2. The big day's tag chips** (U12): nine chips at 26 px beside the field.

- **A. Two steps (my pick).** The tags get the screen to themselves first, at 44 px with
  "no tag" among them, and big text applies; a tap goes on to the field with ok and skip.
  One more tap for everyone who is asked.
- **B. One row that scrolls sideways,** 40 px chips above the field. About four show at a
  time; the rest need a swipe nobody is told about.
- **C. Leave them.**

## Build log

- **Slice 1** (2026-12-23). U1: the line measures 5.14 to 1 by day in all six worlds, Chromium
  and Firefox, and shows in mono. U6: Play's refusal and Sleep close the status page first.
  U16: the line stays (seen at 50, 300 and 1200 ms in both engines). U17 and U23: the two
  texts, as planned. U18: as narrowed above. Tests: `sheet_ink`, `status_refusal`,
  `status_line_order`, `card_waiting` and the new rule in `copy_voice`.

- **Slice 2** (2026-12-23). U4: a failed call ends a scene with no exit beat at once
  (`_sceneFail`). U5: a second tap while the call is out is the ring only (`_press`), and
  `_call` gives up after 10 s (`CALL_DEADLINE_MS`). U10: Home Assistant's `unauthorized`
  writes "this login can't do that, sorry" and is kept per entity and user on the slide
  (`_denied`), for care, Sleep and a game's call. Seen on the bench in both engines: no cheer
  under the failure line, one scene for two taps. Tests: `care_call`, and `care_reactions`
  now pins medicine ending at once.

- **Slice 3** (2026-12-23). U7 as above. U12: measured; the steppers are left and the tag
  chips wait for a pick. Test: `ask_text_timer`.

- **Slice 4** (2026-12-23). U11: the unsaved line and one resend, in place of the Restart
  key (see above). U21 and U15 as above. The two boards' failure lines are the stock line
  now, so `copy_voice` bans the bare one everywhere. Tests: `hop_deadline` (5 new),
  `hop_settle`, `board_labels`; card-check's Hop row expects the new line.

- **Slice 5** (2026-12-23). U2, U3, U13, U14, U19, U20 and U24 as above. Two changes from
  the first plan: U3 asks only when there is something to erase, and a declined erase keeps
  what was typed on the page; U14 uses the pet's own debounce and no new timer.

- **Slice 6** (2026-12-23). U8 and U9 as above, with U2's card half (the line and the note
  under "notify me"). Seen on the bench in both engines.

- **U12, the tag chips** (2026-12-23). Two steps, as above; chips 26 px before, 44, 43 or 36
  after by width. Seen on the bench in both engines (`--preset memorytags`, 17 shots). Tests:
  `memory_tags` (the two steps, the way back, the fit, the grid rule); card-check's
  `memorytags` rows.

## Second pass (2026-12-23)

A fresh review of the changed screens found 20 more rough edges
(docs/audit-2026-12-23-ux-2.md, V1 to V20). The owner chose to fix all of them. Each has a
test; the audit's "Fixed" table has the commit and what a fix stops short of.

- **The boards** (V1, V7, V8, V17). A finished Hop board shows its end line in the note
  over the board, not in the bubble under it. A login that may not play is told so, once,
  and not to reopen the board. At 300 px the picker's line is the short one from the start
  ("costs 10 energy"), so "opening…" is not swapped for "pick a game!", and Crate push's
  three levels and Back fit with big text. Test: `board_end_line`.
- **The typed step and a hung care press** (V4, V5, V6). Medicine and clean wait at a gate
  for the server's yes (1000 and 200 ms), as feed does: an answer in time leaves the scene
  as it was, and without one the pill is not taken and the mess is not swept. "what is it?"
  stays up as long as its tags or field do and goes with them. A send with no answer in 10 s
  is said to be lost, and is not sent again. Play ends the step at once (`_clearAsk`).
  Words typed and not confirmed are still dropped, as the first plan chose. Tests:
  `ask_text_timer`, `care_reactions`.
- **The settings sheet** (V3, V9, V16, V18). The sheet takes no scroll anchoring and a
  redraw keeps its scroll, which ends the 315 px jump. Back from the shell picker lands on
  the shell row (`_settingsBackTo`, shared with "add a shell"). A heading's mark has empty
  alt text. The no-phone note follows the server's reason: no phone signed in, a phone that
  shares its name, or one Home Assistant can't send to yet. Tests: `settings_fold`,
  `notify_phone`.
- **The server and Home Assistant's screens** (V2, V9 to V15, V19, V20). The dashboard list
  comes from the house's own dashboards: Overview only when the house has a saved one, and
  once. A path that is not one of them is refused in both forms, and the forms, the welcome
  note, README and the guide say to add a dashboard first on a new Home Assistant. An address
  typed without its scheme keeps only its path, and a "#fragment" is dropped. The memory
  texts say that the erase turns memory off per person until they turn it on again, that
  birthdays are kept and that a disabled pet's option counts. V12 still asks with nothing
  told, because the erase also turns each person's memory off. A mapped entity made again
  with its old ID clears its repair, and Fix with nothing missing closes it. A second pet is
  not offered a stored dashboard the house no longer has. Tests: `test_config_flow`,
  `test_notify`, `test_memory`, `test_repairs`, `test_welcome`.

Card-check's care rows give a scene its answer before they seek it, since medicine and clean
now wait for one.

## After the last slice

1. `scripts/ci-gate` on the branch; its link goes in the report.
2. The audit gains a "Fixed" table: row, commit.
3. Release notes and the version are the first mate's, at the batch.
