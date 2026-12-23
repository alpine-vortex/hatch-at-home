# The pet recognises what you did, 2026-12-23 (plan)

Status (2026-12-23): the owner answered the three questions the same day, yes to each
("Owner answers"). Built on this branch: D0 to D5 and M1 to M5, with card-check's deed checks ("Build log"). Nothing is left in TODO.md. Lines not yet built are
drafts.

## Why

Owner, 2026-12-23: "The best moments in this app are when the pets recognize something
unique or specific you did and acknowledge it, especially later that day or the next
day." And: "we may have been overly privacy conscious in minimizing memory which impacts
this."

Checked against `main` at `b958328e` (0.57.8):

- Almost every personal callback comes from an **answer to one of the pet's questions**
  (the dream pick, the weather guess, a big day, the memory doors). The only care act
  credited to a person the next day is the bedtime tuck (`tucked_in`,
  `coordinator.py` `_notes`).
- The pet's save already holds the last 20 care actions with who did each and when
  (`care_log`, `model.py` `_log`, `CARE_LOG_SIZE` 20). The away note speaks the action
  and never the person or the day. The cure's next-day line ("feeling much better today")
  credits nobody.
- The memory system was planned on 2026-11-02 (`plan-2026-11-02-memory.md`), one day
  before the owner set the two-concern privacy bar (AGENTS.md, "Privacy bar",
  2026-11-03). It is off until a person says yes to one ask at bond level 4, it keeps
  only what a person **told** the pet, five picks a list, and a line due on a day with no
  look is spent for good.

Two parts, built in this order: **deeds** (what you did), then **memory rules** (what
you told it).

## The bar this plan is held to

AGENTS.md, "Privacy bar": nothing leaves the household, and free-text answers are never
shared. Care, games and who did them are already on the life-stage and last-care sensors,
so a deed is something Home Assistant already shows the household. Deeds need no switch
and no ask. The "remember me" switch, "forget my data", the per-item forget and the
per-pet option all stay.

## What makes a recognition line good

These are the rules every line below follows. A reviewer checks a new line against them.

1. **It names the thing.** "you beat your dig best yesterday", not "we had fun
   yesterday". A line that would be true of any day is not a recognition line.
2. **It comes later.** At least 3 hours after the deed for a same-day line; otherwise the
   next day. The live reaction at the time stays as it is.
3. **Rare first.** One deed line a look, two a day at most. When several are due the
   rarest wins: a first, then a cure, a granted wish, a best, a choice, a board, an
   outing, a ritual.
4. **It waits, it is not lost.** A deed not said the next day is said within 3 days with
   "the other day" in place of "yesterday", then dropped.
5. **Never about what you didn't do.** No line for a broken run, a missed morning or a
   lapsed pick. The copy scan's nag list (`scripts/copy-scan.js` `NAG`) holds for every
   new table.
6. **Said once, to the person who did it,** on their own screen. Another person, or a
   shared screen, gets the household form with the name (slice D4), never "you".
7. **Feeding, cleaning and playing by themselves are not deeds.** They happen every day.
   They count only as part of something specific: a first, a run, the wish they granted,
   the call they answered.

## Part 1: deeds

### The record

A small list on the bond, `state.bonds[user]["deeds"]`, so it is per pet and per person,
is saved with the pet and moves to the next generation with the bond.

```
deeds  = [{"day": "2026-12-23", "at": 1766500000.0, "kind": "cured",
           "what": "dig", "said": "2026-12-24"}, ...]
firsts = {"3|tidy_hop": "2026-12-23", ...}     # generation|kind: the day it happened
```

- `kind` and `what` come from fixed lists (a game, a wish kind, a finish, a furnishing, a
  world find). No typed words, so nothing here is a free-text answer.
- **Caps:** 12 deeds a bond, oldest out. A said deed goes after 30 days, an unsaid one
  after 3. `firsts` is bounded by the kind list times the generations kept.
- **Erase:** "forget my data" clears both keys for that person on every pet (it joins
  `async_forget_games`). Decided here, not asked: a person who erases their data expects
  the pet to stop quoting it.
- **Validation on load**, entry by entry, as `_records` does for `care_log`.
- **Diagnostics:** `bonds` is already in `REDACT_STATE` (`diagnostics.py`), so deeds are
  never in a dump.
- A deed is written only where the server already knows the person (`_person(context)`,
  the `_actor` set by `_fire_care`). An automation or the sitter writes none.

### How a line reaches the card

The existing route: `_notes` adds one `("deed", kind, id, note)` row, the visit reply
carries the note, `NOTES` in `ui-copy.js` holds the copy. The visit loop marks the deed's
own `said` (a new `deed` scope beside `pet`, `person` and `memory`).

- The note carries `when`: `today`, `yesterday` or `other`, worked out by the server from
  the deed's day. The copy has a variant for each.
- Deed rows sit where `tucked_in` sits now: after the celebration and the photo, before
  the guess, zone and my-day notes.
- **An old card must not burn a deed.** The visit call gains an optional `knows` list (as
  `queued` was added, `__init__.py:165`); the server makes deed notes only for a card
  that sends `"deed"`. Memory doors accepted this loss; deeds don't have to.
- The budget is unchanged: `NOTES_PER_VISIT` 2 and `LOOK_LINES` 3.

### The deeds

| Kind | Written when | Line (draft) | Data today |
|---|---|---|---|
| `cured` | this person's medicine cured the pet | "you made me better yesterday ♥" | the `recovered` event; the card's next-day line credits nobody |
| `wish` | this person's action granted today's wish (`_actor` at `wish_granted`) | "my wish came true, thanks to you ♥" | `wish.by` is saved and never read |
| `best` | this person beat their own best at a game (`bond_record`) | "you beat your dig best yesterday ♪" | `bond.best` exists; said live only |
| `first` | the first time this person did a thing with this pet's generation: a game of each kind, a solved Hop, a tidy Hop, a Crate level, a species-play finish, a tuck, an outing | "I keep thinking of our first hop ♪" | counters exist for games; the rest need the `firsts` key |
| `milestone` | this person's games with this pet reach ten, twenty-five, fifty, a hundred | "our tenth game together ♪" | `bond.games` already counts |
| `tidy` | this person solved the day's Hop tidy, or a Crate level with a neat find | "yesterday's hop, so tidy ♪" | `hop_day` is overwritten each day |
| `chose` | this person changed the shell finish, the name or a habitat furnishing | "I love the shell you picked ♥" / "I napped by the lamp you put in ♪" | none records who chose |
| `outing` | this person finished an outing or a world activity that left a journal memory | "I dreamed of the sea star we saw ♪" | `memories` holds the text for the journal only |
| `answered` | this person's care closed a call the pet had been making | "you came when I called ♥" | to check when building: whether the call's open time is on the event |
| `flop` | the tenth pat in a run (the card sends one beat; pats are not sent today) | "you patted me till I flopped ♪" | nothing is sent or stored (`card-tick.js` pat comment) |

Lines that need care in the wording:

- `wish`: `plan-2026-10-28-personality-types.md` says a wish line must not credit a
  person, because weather or the TV can grant one. That stays true for the public evening
  line. The deed is written only when `_actor` is a person, and its line is private.
- `first`: an existing household is not told "our first hop" for something it did long
  ago. A first is written only when the data proves it (the game counter goes from 0 to
  1); for kinds with no counter, a bond older than the upgrade starts with that first
  marked as had for the current generation.

### Slices

**D0. Species play says what it remembers (card only, small).** The controller already
writes "... from last visit." when an invitation follows a finished one
(`together-controller.js:332`), and the card passes it a handler that does nothing
(`card-together.js:22`, `message:()=>{}`). Find out why it was silenced (no room on the
board, or a clash with the bubble), then show it in the place that fits.

**D1. The record and four deeds (server and card, medium).** The `deeds` and `firsts`
keys with caps, validation and the erase; the `knows` field; the `deed` scope in the
visit loop; `cured`, `wish`, `best` and `first` (games only). The card's uncredited
cure line stays for everyone else and steps aside for the healer.

**D2. Later the same day, and waiting (small).** A deed 3 hours old may be said at an
evening look ("... today ♥"); on that person's own screen it takes the place of the
public evening line about the same wish. The `other` variant and the 3-day window.

**D3. More deeds (medium).** `milestone`, `tidy`, `chose`, `outing`, `answered`, and the
`first` kinds that need the `firsts` key. `hop_day` and `crate_day` keep nothing new: the
deed is written at the settle. `flop` needs one new websocket beat and can ship last.

**D4. The household hears about it (card, small to medium).** For the notable deeds only
(a cure, a granted wish, a tuck, a first), the away note and the evening line may name
the person to someone else and on a shared screen: "Sam gave me my medicine ♥". The name
comes from `care_log[].by`, which the last-care sensor already shows. One a look, in the
away note's own slot. The existing "keep presence private" option is about presence and
is not touched.

**D5. Rituals (server, medium; owner: yes, answer 3).** HANDOFF.md lists
"learning household routines" under "Not chosen (don't start unasked)". This slice is
that, in its smallest form:

- **Runs.** A counter and a last day per bond for the tuck, the first meal of the day
  and the daily board. A line at three and at seven in a row: "three nights you've
  tucked me in ♥". A run that ends says nothing and resets quietly.
- **Part of the day.** Counts of this person's looks in four parts of the day over the
  last 14 days with a look. Two lines only: "my morning person ♥" once when one part
  holds most of them (then at most every 4 weeks), and "you're early today ♪" on a look
  well before their usual part. No line for a late or missing look.

## Part 2: memory rules

What changes from `plan-2026-11-02-memory.md`, rule by rule. Everything not listed stays:
per person, fixed-list values, the page, every erase path, never on an entity or in
Assist (an LLM agent may be a cloud service, so that one is the privacy bar itself).

**M1. On by default (R2; owner: yes, answer 1).** Today memory is off until
a person answers the one ask at bond level 4. Change: memory is on for a person unless
they turned it off.

- A person who already said "not now", or switched it off, stays off.
- A person never asked gets it on at the upgrade. The pet says so once, on their own
  screen, in place of the ask: "I'll remember what you tell me ♥". The settings row
  "remember me" is where it goes off, as now.
- The hold while baby talk is on (R10) goes: it existed to delay an ask that no longer
  happens. The per-pet option "Pets may remember" still hides memory for everyone.
- A shared screen still never writes or shows memory (R3). It does not know who is
  looking, so "you told me" would be said to the wrong person.

**M2. A door waits (section 12, "tied to a day and lost with no look").** The great-day
echo is valid all of the next day, not only before noon. The week-later echo is valid on
days 7 to 9 and the anniversary for 3 days, with "about a week ago" style wording on the
late days. The 11:00 to 20:00 window becomes any waking look; the door still goes last in
the look. The `knows` field from D1 stops an old card burning a door.

**M3. Answers that got no reply (section 12, "Good news has no callback", "slept: not
really").** Keep the **latest** mood answer for 2 days as one entry, replaced each time,
so no list of bad days ever exists (the reason the 11-02 plan kept none).

- "not really" to "did you sleep well?": an evening line, "hope tonight's sleep is a
  good one ♥".
- A "tough" day: the softer morning now survives a restart.
- "great" to slept, and a weekend "yes" without words: one warm line the next day.
- An "ok" day gets nothing.

**M4. Your own words (R5; owner: yes, answer 2).** A typed big day ("piano
recital") is held in memory only until the event closes, so the week-later and
year-later lines can say only the tag: "thinking of the show you told me about". Change:
with memory on, keep the words with the tagged day (40 characters at most), and use them
in those lines and on the "things you told me" page, where "forget this" removes them.

- Shown only to the person who typed them, on their own non-shared screen. Never on a
  sensor, in a notification, in a log or in diagnostics (`memory` is already in
  `REDACT_PEOPLE`).
- The cost to say plainly in the guide: the words are then in Home Assistant backups, and
  a family that shares one login shares the page.

**M5. Counts may be said as words (section 4, "no count words").** The rule stopped a
score being shown. A warm count is not a score: "three nights", "our tenth game". Digits
stay out of the scanned tables, as the copy scan requires.

**Left as it is, because loosening buys no line:** the five-pick cap (every door reads
"3 of the last 5"), the 120-tag cap, and the `work_thing` and `something_else` tags
reaching no door.

## Owner answers (2026-12-23)

1. **Memory on by default (M1): yes.** People who said "not now" stay off; everyone else
   gets one line from the pet and the same off switch. Accounts with baby talk on are
   included.
2. **Keep typed words with a tagged day (M4): yes.** Own screen only, 40 characters at
   most, removable on the "things you told me" page.
3. **Rituals (D5): yes, positive only.** This reverses the "not chosen: learning household
   routines" in HANDOFF.md.

## Order and size

| Slice | What | Size | Waits on |
|---|---|---|---|
| D0 | species play's "from last visit" line | S | nothing |
| D1 | the record, `cured`, `wish`, `best`, `first` | M | nothing |
| D2 | same-day lines, the 3-day wait | S | D1 |
| D3 | six more deeds | M | D1 |
| D4 | the household form, by name | S-M | D1 |
| M2 | doors wait | S | D1 (`knows`) |
| M3 | answers that got no reply | S-M | nothing |
| M1 | memory on by default | M | D1 |
| M4 | your own words | M | D1 |
| D5 | rituals | M | D1 |
| M5 | counts as words | with D3 and D5 | nothing |

## Tests

- **Server:** a new `tests/test_deeds.py` (each write rule, the caps, the erase, said
  once, the 3-day wait, the order, no deed without a person, no note for a card that does
  not send `knows`); `test_visit` for the budget; `test_memory` and `test_follow` for M1
  to M4, including "a person who said not now stays off" and "the words are gone after
  forget".
- **Card:** a `deed_lines` test in `tests/js` for the new tables (voice, 40 characters,
  the nag list); `looks_ledger` and `looks_trace` for the order; a bench preset that pins
  one look per deed kind.
- **Privacy:** the existing privacy table (memory plan, section 10) runs again for M4:
  the typed words appear on no entity, event, log or diagnostics dump.
- **card-check:** a `deeds` section: do the thing, move the clock to the next morning,
  read the line; the same look from a second person reads the household form.
- `scripts/ci-gate` on the branch before each slice is reported done.

## Docs to change when a slice ships

`docs/features.md` (a "Deeds" row; the Memory row), `docs/guide.md` "Privacy: what the
pets remember" (the default, the words, backups), a status line at the head of
`plan-2026-11-02-memory.md` pointing here for the rules that changed, and HANDOFF.md's
"Not chosen" list (answer 3).

## Not in this plan

- Pets comparing notes, a daily diary, chore streaks, trained tricks: still declined
  (`plan-2026-12-05-daily-variety.md`, "Left out on purpose").
- Memory in Assist or an LLM reply.
- Any line about something a person did not do.

## Build log

### D0 (2026-12-23)

Every species-play caption has been unshown in production since 0.55.0 (`message:()=>{}`),
not only the "from last visit" one, so D0 leaves the captions as they are. The controller
calls a new `recall` hook once an invitation that shows the last play's keepsake is on the
screen, and the pet says one flavour line (`TOGETHER_RECALL`), once a day per pet on this
browser. Tests: `tests/js/together_invite.test.js`. Not seen in a browser yet: the bench
cannot pin an invitation.

### D1 (2026-12-23)

- The record is `bond["deeds"]` as planned. There is no `firsts` key yet: a "first" is this
  person's first game of a kind ever on this bond, which the saved counter proves
  (`bond.games[game] == 1`). Per-generation firsts and the kinds with no counter are D3's.
- No wish deed for `tuck_in`: the tuck-in thanks already says it the next morning.
- `knows` reaches the server only from a card that has read `visit_knows` in its private
  view (`_mine`), so a newer cached card never sends an older server a field its schema
  refuses, and an older card gets no deed note to drop.
- The healer's line removes the plain day-after cure line from the look's queue if it has
  not been said yet; if it has, both are said.
- Tests: `tests/test_deeds.py` (11), `tests/js/deed_lines.test.js` (5). Two tests that stub
  `_notes` now pass options through.
- Still to do for D1: a bench preset and a card-check `deeds` section; `scripts/ci-gate`.

### D2 (2026-12-23)

- A deed 3 hours old (`DEED_LATER_HOURS`) may be said the same day, at any hour, with
  `when: "today"`. The plan said "at an evening look"; the 3-hour gap is the rule that
  matters, and a morning cure can be thanked at lunch.
- An entry of `DEED_LINES` that names a day has all three wordings (`t`, `y`, `o`); a test
  holds that.
- The one who granted today's wish hears the deed's line in place of the public evening
  line ("I got my ... today"), if that line is not said yet.
- The 3-day wait and "the other day" shipped with D1.

### D3, first half (2026-12-23)

- Built: `milestone` (a person's 10th, 25th, 50th and 100th finished game with the pet,
  `DEED_MILESTONES`), `tidy` (a tidy Hop, a neat Crate Push) and `chose` for the shell
  finish picked on the card.
- `DEED_GAP_DAYS`: a granted wish of one kind is kept at most every 4 days and a tidy
  board every 7, so a line that could come daily does not ("What makes a recognition
  line good", rule 7). The gap is measured against deeds still kept: one that was never
  said is gone after 3 days and holds nothing back.
- `async_set_shell` said "nobody is recorded as the one who picked it". The card's
  websocket command now passes its user, kept only as a deed on that person's own bond.
  The `set_shell` service (automations) still records nobody. The picker is not offered
  on a shared screen, so the user is the person.
- Not built: `chose` for the name. The name sheet has no shared-screen guard, so a name
  typed on a family tablet would be credited to whoever is signed in there.
- Still to do in D3: `outing`, `answered`, `flop`, per-generation firsts and the firsts
  with no counter (a tuck, a species-play finish, an outing).

### M2 (2026-12-23)

- The hour windows are gone (`MEMORY_DOOR2_UNTIL`, `MEMORY_DOORS_FROM` / `_UNTIL`): a door is
  said at any waking look. The great-day echo has all of the next day.
- Doors 1 and 3 are said on their day or up to `MEMORY_DOOR_WAIT_DAYS` (2) later. `said`
  holds the day the door last spoke; a day inside a told day's window counts as told.
  Their lines name no exact day ("thinking of the show you told me about", "a year ago
  you told me about a show"), so the wording did not change.
- Door 2 does not wait past the next day: "yesterday was a great one" would be wrong.
  Door 10 (the eve of a weekday pattern) is still its one day.
- A Feb 28 tag with no look on the 28th is said on a Feb 29.
- Not built: the `knows` gate for doors. Every card since the doors shipped knows their
  note kinds, so there is no card left for it to protect.
- Six tests in `tests/test_memory.py` pinned the old hours; they now pin these rules.

### M1 (2026-12-23)

- `People.default_memory`: a person with no `memory` and no `memory_asked` gets an empty
  memory at their first counted look on a pet whose option allows it, under the person's
  lock. It sets `memory_asked` (the choice is made) and `memory_default` (the day, for the
  pet's one line). There is no upgrade pass: the first look is the upgrade, so a person
  who never opens the card is never touched, and only the card's own screens call the
  visit.
- The line is a visit note, `{"kind": "memory_default"}`, last in the look and said once.
  It goes only to a card that names it in `knows` (`visit_knows` now lists `deed` and
  `memory_default`; the card's list is `VISIT_KNOWS`), so an older cached card cannot
  spend it unseen.
- Off stays off. "not now" to the old ask and any use of the settings row already set
  `memory_asked`. "Forget my data" keeps that mark as before, so a person memory came on
  for stays off after it. A person with a record but no mark (no look yet under this
  version) who erases their data is treated as new at their next look, as they were for
  the ask.
- Using the row drops `memory_default`: the line is owed only while the default stands.
- The ask at bond level 4 is not removed, but it can no longer come where memory is
  allowed: every look marks `memory_asked` first. The baby-talk hold went with it.
- The per-pet option off on every pet still erases everyone's memory. Turned back on, it
  stays off for anyone it had come on for (they hold `memory_asked`) until they use the row.
- Tests: `tests/test_memory.py`, "Deeds plan M1". One test in `tests/test_forget.py` now
  expects the mark after a look and an erase. Guide, option text and feature list updated.
- Card-check: the "moments" section's typed-step rows assumed memory off, and failed on
  both tries of run 51414476435 once a look turned it on (the step then has the tag
  chips). That section now pins memory off in its private view; "memorytags" has the chips.
  Reproduced and fixed with `scripts/gate -- --only moments` (4 FAIL without, 0 with).

### M3 (2026-12-23)

- One entry, `memory["mood"] = {day, ask, answer}` (`People.keep_mood`), replaced by the
  next answer and pruned after `MOOD_KEEP_DAYS` (2). It lives inside the memory record, so
  every erase path already takes it, and a pet whose option is off neither writes nor
  reads it. It is not on the "things you told me" page; the guide says so.
- "did you sleep well?": the card now sends "great" and "not really" (as `not_really`)
  when memory is on and allowed and the server lists `sleep_wish` in `visit_knows`. The
  server takes it only for this morning's ask, from the person's own screen. The line is
  a visit note, `{"kind": "sleep_wish", "slept": ...}`, from 18:00 the same day
  (`MOOD_EVENING_FROM`), said once, then the entry is spent.
- Changed from the plan: "great" also gets its line the same evening ("here's to another
  good sleep tonight ♪"), not the next day. A next-morning line would sit beside the same
  question being asked again.
- A "tough" day is also written to the entry while memory is on, so the softer morning
  survives a restart. With memory off it is as before: this run only.
- Not built: a weekend "yes" without words. It already has Monday's "welcome back from
  the weekend ♪"; the 11-02 note that it ended at the reply was out of date.
- Tests: `tests/test_memory.py`, "Deeds plan M3"; `tests/js/sleep_wish.test.js`.

### D4 (2026-12-23)

- Card only: `_namedCare` (card-visit), called where the away note is made. It reads the
  last-care log's `by` since this screen last looked and says one line with that person's
  first name (12 characters at most), in the away note's place, once a day per screen.
- Two lines: someone else's medicine ("Sam gave me my medicine ♥"), else three acts of
  care by one person (`NAMED_CARE_ROWS`: feed, snack, play, a game, clean or medicine),
  "Sam took good care of me ♪". The second is not in the plan's list; without it the
  slice would speak only after an illness.
- Never to the person who did it (their own deed line says it), and never on a shared
  screen. The plan allowed a shared screen; the card names nobody there today (the
  greeting, the status page's log), and this keeps to that.
- Left out: a tuck and a granted wish. Neither carries a name anyone else can read today
  (a tuck writes no log row; `wish.by` is on no sensor). Each needs a server change.
- Tests: `tests/js/named_care.test.js`. Bench: two shots in the `deeds` preset.

### M4 (2026-12-23)

- A tagged day's memory entry may carry `text` (`people.tag_entry`): the words typed in
  the same "yes", cleaned by `clean_text` as the typed step's always were. Kept only with
  a tag, from the person's own screen, with memory on and the pet's option on; otherwise
  the words live as before (this run only, until the event closes).
- The cap stays 20 characters, the typed box's own. The plan said 40 at most; 40 would
  break the 40-character bubble line the words are said in.
- Doors 1 (a week later) and 3 (a year later) carry the words in their note, and the card
  says "thinking of your piano recital ♥" and "your piano recital, a year ago ♥"
  (`MEMORY_TAG_DOORS_TEXT`); with no words, the tag's line as before. Door 10 and the
  12-month line do not take words.
- The page: `memory_get` returns the words with the tagged day and the row shows them in
  the label's place ("your piano recital · 29 Oct"), drawn as text. "forget this" removes
  the entry, words included. The page's footnote now reads "typed words are kept only
  with a tag".
- Loader: an entry whose `text` is not exactly what `clean_text` would leave is dropped.
  A version before this one drops every tagged day that has words the next time it loads
  memory (its loader takes exactly three keys); the guide's downgrade note covers tags.
- Privacy tests: `full_memory()` now has typed words on every tagged day (`WORDS`), and
  the two leak tests (sensors, views, debug, bus, logs, diagnostics, Assist, LLM tools;
  `_mine`, the visit reply, the channel snapshot) look for them. New tests: kept only
  with a tag from their own screen; not with memory off or the option off; the page and
  the forget; the two doors.

### D5 (2026-12-23)

- **Runs.** `bond["runs"][kind] = {n, day}` for `tuck`, `meal` and `board`
  (`model.run_step`, coordinator `_run`): a tuck by a person in the evening, a meal a person
  fed, a settled Hop or Crate board. One step a day; a missed day starts the run over with
  no line. At 3 and 7 (`RITUAL_RUNS`) it writes a deed, kind `ritual`, `what` such as
  `tuck3`, so the line comes through the deeds route: later that day or on a following
  day, one a look, only to that person. The same run line at most every 14 days.
- **Part of the day.** `bond["looks"]`: the part of the day of the first counted look on
  each of the last 14 days with one (`model.look_ritual`, called in the visit). With 10
  of 14 in one part, a look in that part may say "my morning person ♥" (at most every 28
  days) and a look in an earlier part "you're early today ♪" (at most every 7; never for
  a look in the night). These are about the look itself, so they are a visit note
  (`ritual`, gated by `knows`), not a deed; one the card cannot say is not marked said.
- Positive only, as the owner chose: no line, counter or note exists for a late look, a
  missed day or a run that ended. `tests/js/deed_lines.test.js` holds that for the copy.
- Kept in the pet's save with the bond (redacted from diagnostics with `bonds`), never on
  a sensor; "forget my data" erases `runs`, `looks` and the two said-days with the deeds.
- M5 (counts as words) needed no code of its own: the lines here and D3's milestones
  ("our tenth game", "three nights") are the counts, written as words in scanned tables.
  The "never count" rule still binds the memory doors, and no door line wants a count.
- HANDOFF.md's "Not chosen" list now names rituals as chosen. Guide: a new paragraph,
  "What the pets notice you doing", covers deeds and rituals.
- Tests: `tests/test_deeds.py`, "D5: rituals"; `tests/js/deed_lines.test.js`.

### Audit (2026-12-23)

Two read-only reviews by a second model, one of the server and one of the card and its
tests, over the whole branch against main.

- Server: no findings. It ran no tests.
- Card, fixed: a visit note's kind was looked up on `NOTES` without an own-key check, so a
  malformed kind such as `constructor` could queue a non-string line. `noteLine` (ui-copy)
  is now the one lookup: own keys only, strings only.
- Card, fixed: "you've fed me every day this week" could be said for seven days that
  cross a calendar week. Now "a whole week of meals from you ♥".
- Card, rejected: "lines must not start with a capital I". The voice rule is the reverse
  ("I", never "i"), and `tests/js/copy_voice.test.js` holds it.
- Card, kept as a known limit at the time: D4 told the viewer's own care from someone
  else's by display name. Fixed the same day ("D4, the names", below).

### D4, the names (2026-12-23)

The owner asked for every item left after the audit to be fixed. This closes the audit's
known limit and the two names D4 left out.

- **Whose care it was, by account.** A care-log row written by a person keeps `who` (the
  account id) in the save. It is stripped from the last-care sensor and redacted in
  diagnostics, so no id is on a sensor. Each person's private view (`_mine`) lists
  `others_care`: the sensor times of the rows another account wrote. The card names only
  those rows; the display name decides only when the server sends no list (an older one).
  A renamed person no longer hears their old name, two accounts with one display name are
  told apart, and a row from before the upgrade is nobody's. A shared screen's game row is
  not signed. "Forget my data" takes the account off the person's rows; the row and its
  shown name stay as before.
- One person's care now changes the other people's private view (the list grows), so
  their card gets one small push. It carries only the public row's time.
- **A shared first name** is said with more of the name: Sam Jones hears "Sam Carter", cut
  to the same 12 characters.
- **A tuck and a granted wish by name.** A tuck writes no care-log row, and a new row
  would make every card play a care reaction over the goodnight. So these two go through
  the visit: a `named` note (`{what: "tuck" | "wish", name}`), made only for a card that
  names the kind, once each by this pet. The tuck is last night's by someone else, in the
  hours its own thanks is said; the wish is today's, 3 hours after someone else granted it
  (`wish.who`, set where the wish's bond points are given, on no sensor). The name is the
  account's display name, which the care log already shows; an account that is gone is
  not named. Lines: `NAMED_CARE.tuck`, `NAMED_CARE.wish`.
- Tests: `tests/test_named.py` (6), `tests/js/named_care.test.js` (10).

### D3, second half (2026-12-23)

- **`answered`**: a person's care, or their game, closed a call the pet was making
  (`call_answered`, never a "fake" call it was only trying on). No thing is kept with it,
  and it is kept at most every 4 days.
- **Firsts by generation** (`bond["firsts"]`, `model.first_time`): `"<generation>|<thing>"`
  to the day, this generation's only. A bond that starts now knows its firsts. A bond with
  a past and no `firsts` key has, for the generation it is found in, done everything
  (`"<generation>|*"`), so a long-standing household is not told "our first" about an old
  habit; its next generation's firsts are firsts again. Things: each game, Hop, Crate
  Push (the counter still proves a first ever), a tuck, species play, an outing.
- **What only the card sees: the `virtual_pet/deed` beat.** The server cannot tell a
  shared screen from a person's own, and a pat is never sent. So the card says five
  things, from a person's own screen only, to a server that lists the kind
  (`deed_beats` in the private view; `model.DEED_BEATS`): `flop` (the tenth pat in a run,
  kept at most weekly), `outing` (a finished Tidepool outing, with its ending `pool` or
  `ridge`; the first is a `first`, later ones at most every 4 days an ending),
  `together` (a finished species play; only ever a `first`), `name` (the name they
  chose) and `home` (a saved furnishing layout with something in it), each a `chose`.
  Fixed words only: a thing the kind does not name is dropped. This is how the name gets
  its shared-screen guard, which D3's first half lacked.
- The first tuck's line ("the first time you tucked me in ♥") takes the plain tuck-in
  thanks' place when both come in one look.
- A card cached from before this slice knows `deed` and has no line for the new kinds, so
  it would spend one unseen. No such card exists outside this branch.
- Tests: `tests/test_deeds.py` ("D3, the second half", 6), `tests/js/deed_lines.test.js`
  (3 more), `tests/js/touch.test.js` (the flop's beat). Bench: 12 more `deeds` shots,
  Chromium and Firefox.

### Card-check and the season-start race (2026-12-23)

- **Card-check.** The deed checks are in the `restart` section, not a section of their
  own: that section already stops HA and seeds dev's bond in the store, and a second
  restart would cost every shard that needed it. It seeds a cure dated yesterday and
  marks the pet's other once-only lines for dev as said, so the look has room. Three
  checks: the real server's `visit_knows` and `deed_beats` equal the card's and the
  model's lists; the real visit makes the deed's note once and the card queues the
  healer's line (an asleep pet's look is not counted, so at night the check is that the
  deed waits); and no care row on the sensor carries `who`. The notes are watched on the
  card class, since the dashboard can make the card anew when HA comes back.
- **The season-start race** (`docs/ci-flakes.md`, 2026-12-23). Cause, now held by a test:
  a pet made by card-check is an egg, which notices no season; the 1 h fast-forward
  hatches it; its next real tick, within 5 minutes, said "first day of winter!" in
  whatever check was reading the bubble. Only on a season's first three days. Fix: the
  debug fast-forward spends the season's start as it does every event of its hours
  (the journal keeps it, no moment is made). Both places card-check makes a pet
  fast-forward it at once, and a new generation carries the mark.

