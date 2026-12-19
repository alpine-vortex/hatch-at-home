# Species play bench

Development only. Nothing in this directory joins the production manifest. The normal bench and Home Assistant do not import it. A saved export requires a named ignored art run in the main checkout and the finished frontend assets. The normal card and export share all 30 sets of age-specific illustrations. Use a fresh output folder to exclude files from older proofs. The shared rules and scenes live in `src/card/together-*.js`. Keep all saved exports private.

`scripts/test` includes the species rules and standalone finish tests. Validate runs the normal card and Home Assistant bridge checks separately in Firefox and Chromium. To repeat its Woodland layout, touch and motion checks, run `node dev/bench/together/export.js --check firefox` or substitute `chromium`. This mode builds a temporary copy from the checkout alone and removes it on exit.

```sh
node dev/bench/together/export.js --private "$RUN_NAME"
node --test dev/bench/together/*.test.js
python3 dev/bench/together/test_finish.py
.venv/bin/python -m pytest -q tests/test_together.py
# Point INDEX at the printed index.html and NODE_PATH at an installation of Playwright.
for engine in firefox chromium; do
  node dev/bench/together/check.js "$engine" "$INDEX"
  node dev/bench/together/check.js "$engine" "$INDEX" --motion-only
  node dev/bench/together/check.js "$engine" "$INDEX" --storage
  node dev/bench/together/woodland-check.js "$engine" "$INDEX"
  node dev/bench/together/woodland-check.js "$engine" "$INDEX" --touch
  node dev/bench/together/woodland-check.js "$engine" "$INDEX" --motion
  for age in baby child teen adult; do
    node dev/bench/together/all-check.js "$engine" "$INDEX" "$age"
  done
  node dev/bench/together/normal-check.js "$engine"
  HATCH_TEST_BROWSER="$engine" \
    .venv/bin/python -m pytest -q tests/bench_together.py
done
```

Switch worlds with the six buttons above the cards. Each world shows five pets. [The field guide](../../../docs/plan-2026-12-14-species-play-roster.md) describes the activities. The original `check.js` pins the first two pets with `?pair=1`. The five-card `woodland-check.js` checks the remaining routes and the shared actions. For the original pair, use `--motion-only` for the animated checks or `--everyday` for touch and return visits. To capture comparisons, add a private output directory immediately before `--motion`. To play offline, open the exported `index.html` beside its assets. Set `?width=330` to pin each card to 330 px. Age buttons and Reset visit remount the cards with their last saved choices. Next visit advances the simulated household day for all five pets. The bench skips ahead through two ordinary idles. Each pet offers once that day. Status and the button below the device remain available. Reloading clears the saved choices and the invitation clock.

- Join from the object, Status or the button below the device. The normal Play picker stays available.
- Tap the objects in the screen or use the corresponding shell buttons. A and B or the left and right arrows choose the displayed pair. X selects a third action, such as tucking the feather. Z undoes one placement, R resets or replays, T tosses the world toy after finishing and Escape closes. If a save is unconfirmed, use Retry or Y before leaving. It resends the same finish. A conflict keeps the other screen’s arrangement.
- Bird can hook a rigid twig to either peg and brace the end that lifts when Bird tests it. Grass has to wrap both pegs and return through the first loop. Tap the jay feather to finish.
- Take the cone job and lift the loose scale while Squirrel hangs a cap. Choose where the seeds belong. Or take the mushroom cap and find it a dry spot while Squirrel opens the cone. Either way, pick a nook for Squirrel to cover. The rack and basket swap sides on replay.
- **Quiet crossing** lets you follow hoofprints through the meadow or grove. Watch the orange marker. Wait and give the chickadee space, or walk on and follow the tracks it leaves. The rustle swaps sides next round.
- **Leaf feint** starts with a hiding place. Dart through that tuft or choose Turn to double back. Watch the tail and flick past it. On replay the fox guards your last exit.
- In **Silver garden**, lay leaves in a loop or stones in a zigzag to the mushroom. Use the up and down arrows or tap the bends. If you leave a gap, tap Rotate or press X. Either first bend works for the loop.
- In **Under the quilt**, hide, reveal or slide the mouse. The kitten follows the last fold you moved. Choose a fold, then slide the toy back if it is out of reach. Wiggle a visible mouse for a catch or hold a hidden one still for a nap.
- In **Jar partners**, watch which part the octopus takes. Hold the base when it reaches for the lid. Turn when it grips the base. Lift when the dots line up. Swap jobs for the stopper.
- In **Bill balance**, H marks the hinge and T the tip. Each end holds two short fish or one long fish. The fish above the slots comes next. Silver fish need two slots and blue fish need one. Split the short fish between the two ends, then use Shift to make room for the long fish.
- Mistakes leave the pieces available for repair. Only the finished approach survives the round. The home scene grows after one, three and six finishes, with a smaller version beside the sleeping pet. Three matching finishes in the last five show a heart on the corresponding choice. The pet then suggests its favorite twice and the other option once. Toss and undo never add a finish.
- Tap high or low on a pet. Repeat a high tap on the same side for a head pat or tap high on the other side to accept the offered touch. Bird lifts its chin with both feet planted. Squirrel offers a paw. With the pet focused, Enter or Space gives a head pat and B gives a body pat. Status also offers a body pat. These count toward the usual pat reactions. Try Feed, Clean or the lamp, or tap the hideout. The comparison buttons run the same action on all five cards. Their direct pat previews bypass the usual pat counter.
- Compare with ordinary pet poses switches all five cards to the fallback frames for their age. The play pieces stay in place. Bird always keeps its feet on the ground for body pats.

The offline copy uses the joined card, bench page and fake household. Only asset paths, local file loading, preference storage and browser mask/font handling differ at startup. The pair adapter runs on the five independent bench instances. The rehearsal has no rewards, real care accounting, live requests or disk writes. The preview targets the named controls. Unrelated card features that need live services or other species are outside this export.

## Finish checks

[engine.js](engine.js) pins the opening revision, stage and incarnation. One finish can change the arrangement. Toss, undo, reset and Leave never submit a finish. The card keeps a failed request only while the finished board is open. A reply after eight seconds can no longer update that attempt. Leave remains available during a save. The server may still accept an already submitted finish.

[practice.js](practice.js) models the committed snapshot in page memory. The card sees only revision, version, outcome, growth tier and preference. The storage check injects failures for Bird and Squirrel, including a lost reply after a successful write. It also exercises a competing finish, remounts, care interruption, a changed pet, a late reply and missing or newer support.

[test_finish.py](test_finish.py) loads the real [finish handler](../../../custom_components/virtual_pet/together.py) and pet model with synthetic authority, storage, identity and publication. It replays all 30 activities’ request sequences through Python and compares every response.

[Home Assistant tests](../../../tests/test_together.py) exercise the [WebSocket adapter](../../../custom_components/virtual_pet/together_ws.py) and gameplay summary registered by normal setup, using only synthetic pets. The storage test uses Home Assistant’s file writer in a temporary directory. Another test forces a write error after ordinary care was queued and verifies the queued change survives.

[Browser integration](../../../tests/bench_together.py) needs Playwright and the Home Assistant test environment. Run it explicitly. [ha-check.js](ha-check.js) uses [normal.js](normal.js) to serve the normal card and finished assets from this checkout via browser request interception. It starts each game through Status. No private export is needed. The test process forwards only the finish fields to a Home Assistant test client. It drops the first reply after another screen receives the update and reconnects for Retry. The browser receives no credentials. No bridge is included in the export.

## Pet-led rounds

After six finishes, the approach turn offers **Lead**. The pet's move changes a decision in the same activity. Either approach can still finish. Reset keeps the pet in the lead for the current round. Replay offers the choice again. The finished arrangement uses the usual A/B save and can fulfil the day's play wish.

Run the joined-card check in one engine at a time. Set `HATCH_LEAD_INPUT` to `touch` or `keyboard` to use the controls directly. A capture directory is optional.

```sh
HATCH_LEAD_WIDTH=284 HATCH_LEAD_BIG_TEXT=1 HATCH_LEAD_INPUT=touch \
  flock /tmp/hatch-parity-browser.lock node dev/bench/together/lead-check.js chromium "$OUT"
HATCH_LEAD_WIDTH=284 HATCH_LEAD_BIG_TEXT=1 HATCH_LEAD_INPUT=keyboard \
  flock /tmp/hatch-parity-browser.lock node dev/bench/together/lead-check.js firefox "$OUT"
```

To check the Firefly, Hamster, Beaver and Treefrog led finishes through test Home Assistant, run the bridge with `HATCH_TEST_PET_LEAD=1` and `-k 'firefly or hamster or beaver or treefrog'`.
