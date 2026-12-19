# When the pet takes a turn

**Design and production plan · 14 December 2026 · reviewed against `ff304fd3`**

Start with the difference between a bird testing a loose twig and a squirrel handing you a cone. In one case you find where the weave needs support. In the other you divide jobs with the squirrel. Both interactions should make sense with the sound off and the speech bubble covered.

**Release rule.** Every playable species gets both kinds of touch, three care finishes, a world object response, a self-initiated invitation, its own playable activity, two visible outcomes, a return interaction and a learnable preference. Cover baby, child, teen and adult. Eggs keep their world behavior. Prototype privately in pairs to find problems cheaply. Expose the feature only when the entire roster passes together.

[Field guide with all 30 designs, evidence and art lists](plan-2026-12-14-species-play-roster.md) · [Art budget](#art-budget) · [Engineering](#engineering) · [Acceptance](#acceptance)

## What the research changes

| Evidence | Decision for Hatch | What still needs testing |
| --- | --- | --- |
| In [Nintendo’s interview about adding kittens](https://iwataasks.nintendo.com/interviews/3ds/how-nintendo-3ds-made/3/1/), the developers describe a dog immediately chasing the same ball a cat watches before pouncing. | Show differences at the first familiar input. Give each pet its own anticipation, contact and recovery. | Can someone see the difference on a small LCD during an ordinary visit? |
| [Ryan, Rigby and Przybylski’s four game studies](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf) connect perceived autonomy and competence with enjoyment. | Let the player choose a method, see a consequence and recover from a mistake. Give the pet a job the player cannot perform alone. | Does the second attempt prompt a different strategy without a tutorial? |
| [A six-month study of children using a virtual pet](https://pmc.ncbi.nlm.nih.gov/articles/PMC12323752/) reports sustained perceived support and discusses possible reciprocity. The context was a physical activity intervention. | Test a consistent invitation and a recognizable response to a previous choice. The pet sometimes does the other half of a task. | Whether this helps attachment in a household dashboard remains unknown. |
| [National Park Service on Douglas squirrels](https://www.nps.gov/articles/000/douglas-s-squirrel.htm), [St Andrews on nest materials](https://cognitioninthewild.wp.st-andrews.ac.uk/2015/05/21/learning-to-choose-the-right-material/) and [Cornell on bird baths](https://www.allaboutbirds.org/news/attract-birds-with-birdbaths) give concrete behaviors. Each roster entry has its own source. | Use a central pantry and drying fork for Hatch’s Douglas squirrel. Give stiff and flexible materials different effects for Bird. Let Bird bathe after cleaning. | Bird is a generic Hatch species. A finch study inspires a mechanic without defining every bird. |

These are design hypotheses. No study establishes the right number of frames, interaction frequency or retention effect for Hatch. The quantities below are production estimates and proposed defaults.

## What already works

- The [world rosters](../custom_components/virtual_pet/frontend/worlds.json) and [sprite contract](../custom_components/virtual_pet/frontend/sprites/README.md) yield six worlds of five ready species. The Terrarium beetle has no species manifest. Require a complete brief, implementation and art set before it or any new pet can become ready.
- [Species nature](plan-2026-11-02-species-nature.md) already distinguishes habits, sky, voice and idle cadence. [Care](../src/card/card-care.js) already favors stashing for hoarders and pouncing for performers. [Hop](../custom_components/virtual_pet/hop.py) gives Bird glide and Squirrel climb. Preserve all of this.
- [Petting](../src/card/card-tick.js) largely shares its progression. [Woodland furnishings](../src/card/card-habitat.js) share a peek, toss and sip. [Fetch](../src/card/card-fetch.js) already lets the player act, see a response and invite another turn. Use that level of agency as the minimum for every pet. Corgis keep Fetch and biscuits and gain herding on the same terms as everyone else.

## Plan 1 — Touch and everyday care

**First touch.** Keep the large existing pet target. On an eligible first or second pat, the top 40% invokes the head response and the rest the body response in the field guide. A bird tilts its crown, then offers the opposite side. A squirrel cups its cheeks, then holds out a paw. Use the touched side to mirror where appropriate. After a high tap, a second high tap on the opposite side gets the contact pose. A high tap on the same side repeats the head response. Low taps always give the body response. Only pointer taps offer or accept a side. Never require precision, repeated tapping or rubbing to earn affection.

Keep Enter and Space as the existing head pat. Offer a visibly described alternate body pat when the pet has keyboard focus, with a separate accessible action in Status for touch assistive technology. Route both into the same pat handler. Preserve the third-pat milestone, subsequent cheer, purr, flop and quiet interval. Calling, sickness, sleep, egg and an already playing reaction retain priority. The gesture has no server write.

**Feed, Clean and Lights.** One press still sends exactly one normal action. Replace a short part of its successful finish with the listed species pose and detail. During the next free idle, leave that detail available for one optional follow-up tap. Use an explicit, labeled prop, never capture a tap meant for the pet or the screen. The tap reuses the contact pose and changes the prop. For feeding this might scatter the bird’s last seeds or turn over the squirrel’s emptied cone. For cleaning, Bird shakes water from the bath and Squirrel flips the leaf brush. The follow-up is play only and expires on the next competing interaction. Tuck is automatic, with no follow-up target on a sleeping pet. Never present play as another meal or a second successful clean.

**One familiar object, five answers per world.** At the end of a round, offer a labeled “Toss” action alongside Replay and Leave. This is a repeatable extra with no persistence or effect on the completed round. Use an existing [world find](../custom_components/virtual_pet/frontend/worlds.json) as a toy illustration even for a new pet. Give each species a different way to handle the same object. These are the six sets to ship together.

| World and toy | Responses |
| --- | --- |
| Woodland · maple seed | Bird intercepts and drops it. Squirrel carries it back. Deer follows its landing with one ear. Fox feints and pounces. Slug traces a ring around it. |
| Terrarium · seed pod | Gecko tracks its bounce with a tail twitch. Tarantula catches it against a silk line. Tortoise buries it. Dragon waves at its shadow. Python follows the scent curl it leaves. |
| Hearth · spool | Kitten unrolls it. Bunny hurdles it. Corgi circles it onto the rug. Hamster pushes it through the pipe. Ferret smuggles it into a sleeve. |
| Tidepool · sea glass | Otter balances it on its belly. Octopus hides it under a jar. Seal follows its wake. Crab taps it against the shell. Puffin lines it up on the ledge. |
| Pond · willow leaf | Frog lands on it. Axolotl pulls it closer with a bubble. Turtle tips it off a log. Duckling looks underneath. Beaver wedges it into the dam. |
| Night Sky · paper star | Bat finds it with a ping. Moth spins it on a tail. Owl turns to its rustle. Firefly lights its outline. Opossum rolls it into a parcel. |

Use the same Woodland path for an explicit hideout toss, preserving the existing maple-seed unlock on that furnishing. The end-of-round toy neither unlocks the furnishing nor awards a find. No pet’s signature play requires a furnishing, a find, a particular season, an HA entity or another pet.

## Plan 2 — Invitations and play together

**How it starts.** On a settled visit, let two ordinary idle selections happen first. The next eligible idle can show the species’ opening pose and object. A tap on the object joins. No modal, timer to beat, sound requirement, missed call, diary mark or penalty. Let it settle into a still button for the rest of that free visit. Yield immediately to care, visitors, questions, sleep, status or another activity. Start with one unsolicited offer per pet per HA-local day on this browser. Keep a permanent, titled action on Status beside the species field note, available from the first hatched visit even when an offer has already passed. Both routes open the same activity.

**Early invitation (2026-12-19).** A pet nobody has played with (revision 0, the activity never opened in this browser) is invited at its first calm opening instead of its third idle: the first idle, the pause after a pat or a meal, or the end of a slot's opening, so a 20 second visit can reach it. The opening yields to a scene, a queued line, a move in progress, care, a question and sleep. The day's invitation is written only once Join is on the screen: no free corner, a hidden tab or a closed status page leaves it for the next opening, and after three failed tries a mounted visit stops asking. Once the activity has been opened, or has a finish, the ordinary third-idle cadence applies. Reduced motion changes only the invite's pose animation, not the timing.

**Space.** Reserve a single 44 px or larger labeled target in an unoccupied corner of the LCD. Never cover a pet hit box, care control, visitor, Fetch ball, placed furnishing or other prompt. If all corners are occupied, display the offer on Status and let the pet perform its invitation without a floating button. The persistent Status route must remain discoverable at 284 px. Keep the existing Play picker intact.

**What makes it play.** The first choice sets the approach, the pet changes the situation, and the next input acts on what it just did. Aim for 3–7 purposeful inputs and roughly 10–30 seconds, with unlimited thinking time. Every round must have a reversible mistake or a genuinely different second route. Supply an immediate replay with an altered initial arrangement. An automatic animation after selecting one of two captions fails this requirement.

### Worked examples

| Turn | Bird — Weave a nest | Douglas squirrel — Winter pantry |
| --- | --- | --- |
| Invitation | A twig spans the beak. A loose rim is visible. | A cone rolls out. Two paws hold it still. |
| You choose | Twig bridges two pegs. Grass wraps one. | Open a cone first or hang a mushroom first. |
| Pet’s move | It presses down on the rim. The unsupported end lifts. A static notch indicates the same gap. | It takes the other job. It exposes a loose scale or steadies a fork, depending on what remains. |
| You respond | Brace the lifted end or add the second loop. A misplaced loop stays loose and can be moved. | Lift the loose scale, then sort seeds into the basket, or hang the cap on the rack. A misplaced item comes back for another try. |
| Finish | Tuck in the feather. The bird tests the rim and sits. | Pick a nook. The squirrel covers the seeds with a scale. |
| Later | A projecting perch or a woven cup changes where the bird settles. | Either the cone pile or the drying rack is in front. The squirrel tends it. |

Only the two named outcomes persist in this version. Smaller choices such as which nook, exact feather position and temporary misses affect this round. Do not promise that the entire arrangement is saved.

**Production rule.** The [30 briefs](plan-2026-12-14-species-play-roster.md) define 30 different play rules. Share implementation for common tasks such as snapping pieces to sockets, tracing a path, applying a directional clue, stepping a puzzle and rendering a still result. Keep the distinctive operation in each species’ own small state transition function. In review compare close neighbors deliberately, especially Fox versus Kitten, Bat versus Owl, Squirrel versus Hamster and Bird versus Opossum.

## Plan 3 — What the pet remembers

**Two visible histories.** A completed activity leaves a small object or arrangement on the existing home background. Show one piece on the first finish, add a second at three finishes and a detail at six. Saturate at six. Use the same pieces in different positions, crops and repeats. Approach A and B always leave different silhouettes, even on the first finish. Preserve the current world background and Woodland slots. Reserve a noninteractive patch clear of existing art or put the composition in the Status illustration and show it during an idle when space frees up. A returning pet revisits it using its play poses. While free, tapping its invitation plays the next round. No decay, chores, currencies or extra menu of collectibles.

**Preference.** Maintain a short sliding history of the last five completed approaches for the current pet. After at least three completions, favor a side with at least three votes and a strict majority. Otherwise remain neutral. On two of every three eligible offers show the preferred starting object or position. On the third offer show the alternative. Show the selected item alongside the opening pose even when the standard greeting uses the other item. Use a browser-local offer counter for that rotation. Both choices stay enabled, in stable positions, with identical care value. A branch picked by the pet alone never counts. An ignored offer is neutral.

For example, two squirrels can start alike. After one household plays Cone, Cone, Mushroom, Cone, that squirrel rolls out a cone first. A second squirrel with three Mushroom finishes offers the drying fork. Three successive Mushroom finishes on the first pet shift its preference too. The most recent approach controls the visible arrangement, while the recent majority controls the next suggestion. Keep the [existing personality, traits and privacy choices](guide.md) independent. Store household gameplay choices only. No player profile, free text, public sensor or external call is needed.

## Art budget

### Inventory and assumptions

At `ff304fd3` I intersected the six rosters with ready manifests, counted the declared stage frames on disk and checked the PNG headers for the pat, ready and find samples. This verifies file coverage, not visual suitability.

| Existing art | Verified coverage | Reuse |
| --- | --- | --- |
| Pat | 240 PNGs, two per species per hatched stage | Entry and return for both responses |
| Eat | 220 PNGs, including 20 child pairs | Use existing bites where present. Use the existing fallback then the planned food pose for the ten remaining children. |
| Ready, cheer, refuse, splash, aww | 180 PNGs per act, all baby, teen and adult | Reuse the stage’s act or child mood as the transition around a new drawing. |
| Adult signature | 60 PNGs, two per pet, adult only | Leave the automatic idle signature intact. Check for useful silhouettes as references. |
| World finds | 66 small 64 × 64 PNGs | Existing art such as the jay feather, pine cone, chanterelle, toy mouse and paper star can appear as scenery. No inventory transaction. |

The missing child eat pairs are Deer, Squirrel, Banana slug, Gecko, Tortoise, Bearded dragon, Hamster, Sea otter, Puffin and Tree frog. No adult body is scaled into a younger stage.

### Recommended full set

| New work | Per pet | All 30 | How it moves |
| --- | ---: | ---: | --- |
| Head and body contact | 2 poses × 4 stages | 240 body PNGs | Existing pat → selected contact → settle. Mirror or move the detail on the second tap. |
| Feed, clean, tuck | 3 poses × 4 stages | 360 body PNGs | Insert a single species-specific key pose into each successful existing scene. |
| Invitation and play | 2 poses × 4 stages | 240 body PNGs | Anticipation → contact → existing recovery. Reuse both for the return visit. |
| Play pieces | 3 per pet | 90 object PNGs | Swap, crop, repeat, turn or reposition. Use these again in the home arrangement. |
| Care details | 2 per pet | 60 object PNGs | Layer over shared care props. A repeated tap changes their placement. |
| **Total** | **28 body + 5 objects** | **840 body + 150 objects = 990 PNGs** | **No new full backgrounds, videos, sound files or frame-by-frame walks.** |

One world is 165 PNGs. The Bird and Squirrel proof is 66, included in the 990. The proof included four finger-step frames for Bird. After phone review the owner chose the existing grounded pat pair for this role instead. Keep the crown tilt, peck, bathing fluff, tucked head, twig grip and weaving contact. Count the four retired frames in historical production totals only. For Squirrel draw cheek cup, open paw, seated nibble, tail flick, sleeping curl, braced cone and reach. The [field guide](plan-2026-12-14-species-play-roster.md) lists all five small pieces for each animal. Use the existing mood, sweep, blanket and food art around them. If a tiny extra such as a peg, highlight, position indicator or footprint cannot be made with a repeated piece or simple shape, count it as an overrun.

### Animation work, counted separately

A sequence means one authored set of timings, poses and object paths reused across ages. A renderer interpolates position or selects a frame. No new bitmap is implied by each rendered frame. The 60 optional after-care taps reuse the corresponding care sequence with a changed target or direction. They require 60 sets of parameters and their own input tests. If each needs independent timing, the animation estimate rises from 270 to 330 sequences, or from 1,080 to 1,320 stage checks.

| Sequence | Per species | Total | Suggested timing and behavior |
| --- | ---: | ---: | --- |
| Touch | 2 | 60 | 100 ms anticipation, 300 ms contact, 200 ms release. Body and head respond differently. |
| Care | 3 | 90 | Reserve 350–650 ms inside the existing success window. Keep the original scene duration and use a parameterized replay of the same detail for the optional tap. |
| Invitation | 1 | 30 | Offer over 600–900 ms, then hold still. Reuse as a greeting. |
| Play | 1 | 30 | A branching sequence with two starts, a 250–600 ms reaction per turn, a retry and a 700 ms finish. The player controls pauses. |
| Revisit | 1 | 30 | A 900–1,400 ms inspection of the last arrangement. Reposition the same pieces for A and B. |
| World object response | 1 | 30 | Use the two play poses and a 600–1,200 ms object path. Woodland reuses the same path for the hideout toss. |
| **Total** | **9 per species** | **270 sequences** | **1,080 stage checks before testing both branches, layouts or accessibility.** |

These nine sequences per pet share the same animation code. Budget six shared motion routines for lean, reach, object flight, placement, reveal and settle, plus individual paths, contact anchors and timing. Author 60 opening branches and 60 home compositions within the sequences above. If a movement needs a third drawn phase, add four PNGs for that species per added pose. A two-pose leap or wing spread should be reviewed at normal speed before accepting it.

### Cost choices and limits

- **Lower-art alternative, 390 PNGs.** Keep both play poses at every stage (240) and all 150 objects. Reuse existing pat and care frames with species-specific timing and object motion. Retain all activities and interactions. A precise wing tuck, cheek cup, eye lick or ear turn may be impossible with those frames. Storyboard a substitute for each affected response, and reject this option if identity disappears in reduced motion. All 270 sequences still need authoring.
- **Full set, 990 PNGs, recommended.** The new contact silhouettes preserve differences when motion is off. Reserve up to one additional in-between per pet per stage for difficult actions if review demands it. That would bring the estimate to **1,110 PNGs**, excluding any newly discovered props. Review extra pieces separately.
- **Storage estimate.** Median existing pat and ready PNGs are 2,720 and 2,984.5 bytes. Median find is 310.5 bytes. At 2,985 bytes per body and 311 bytes per object, the full pack is about 2.44 MiB of PNG data, with roughly 22 KiB for one current stage and all five pieces. This is a proxy using medians, excluding code, metadata, caches and decoded memory. Larger props could cost more. Load only the current pet and stage on demand. Measure actual bytes on the deferred shelf before release.
- **Scheduling.** The [density trial](#density-trial-results) measures candidate yield. Time the 66-image proof including redraws, export, alignment, motion and review before scheduling production. Keep separate totals for shared engineering and per-species work. Project the remaining 28 using the observed time per accepted drawing and sequence, then recheck with a non-mammal such as the slug or octopus. Do not multiply one-off infrastructure time by 30.

### Quota-aware production plan

**Decision before production.** Run a four-sheet trial for Bird and Douglas squirrel. This tests sheet density ahead of the 66-image proof. It covers body art only, with intentional overlap between formats. It does not authorize the full run. Use a single GPT-6 Luna worker at standard speed, medium reasoning, for coordination and visual review. [Prior Hatch reaction work](../art/README.md#aww-at-128-2026-11-01) used Luna. The coordinating model and the image generator are separate choices.

**Execution.** Use the included Codex image tool, batching poses into one transparent image per request. The built-in tool has no multi-request batch switch. Queue sheets serially and respect actual provider limits. No separate paid API, purchased credits, parallel workers or automatic retries. The [old pacing estimate](plan-2026-11-02-species-nature.md#L1041) is historical. Recheck limits and available allowance before any larger run.

| Format | Per species in the trial | Slots to score | First-pass calls for 840 |
| --- | --- | ---: | ---: |
| 3 × 3 | Adult only, seven roles plus two alternate takes | 7 | 120 |
| 4 × 4 | Adult and child in separate halves, seven roles plus one alternate per age | 14 | 60 |

Use both formats for both pets, alternating the order. Keep the same adult reference and the same seven roles across formats. Include the matching child reference only on the mixed sheet. Score each required role once per age per format, keeping the better alternate where available. Compare the 14 matched adult roles directly. Also report mixed-sheet child quality and total usable roles per call. The trial has 42 scored opportunities and **at most 28 distinct deliverables**. Keep the props for the later proof.

**Quality and recovery.** Save originals before cutting. Use the existing [cutting approach](../art/kitten/cut_creature.py) for transparent isolation, stage scale, palette and registration. Check identity, correct age, readable action at card size, anatomy, outline, clean alpha, alignment and no bleed from neighbors. Count clean passes, repairable poses and rejects separately. A role counts as usable only after checked normalization. Compare the cost of recovering individual cells before discarding a whole sheet. For production, keep all accepted frames and group only missing roles into compatible repair sheets. Check a long-bodied species and the remaining ages before extrapolating to all 30.

**Measure per sheet.** Record UTC start and finish, time awaiting generation, enforced pauses, cutting and human or agent review minutes, dimensions, pass counts by role and age, defect causes and any reported usage or charges. Time the entire run independently, including setup. Record subscription windows before and after, timestamped, and isolated worker token totals where available. Shared usage may lag, round or include other work. Keep direct cash charges, credit usage, subscription change and token counts separate. An unreported cost is unknown. Never convert weekly percentages to money or equate a generation with a fixed quota unit.

**Choosing the format.** Prefer the lowest measured cost per accepted role that preserves recognition and stage identity. Where billing is hidden, use accepted roles per call and elapsed minutes per accepted role, with quota changes shown separately. A denser sheet that confuses ages or requires extensive repair loses even if its raw count is higher. For each format, estimate calls as 840 divided by observed usable roles per call, rounded up, assuming repeatable yield and efficient packing of repairs. Report the two-species sample size. The initial 150–180 call allowance for seven-role sheets assumes roughly 4.7–5.6 usable roles per call after waste. It is a planning scenario, not a measured forecast.

Keep the per-run measurements and artifacts in the ignored main-checkout art run. Summarize findings without private prompts, raw logs, references, account details or source sheets. Stop after the trial for review.

### Density trial results

**Owner approval · 14 December 2026.** Both corrected adult and both corrected child squirrel cheek-cup poses are approved. Use the repaired sheet’s columns 1 and 8 as the anatomy reference for this action. The original 4 × 4 versions remain rejected. The adult and child tail flicks still need work.

**14 December 2026.** Four serial built-in calls completed without an enforced pause. Prefer 4 × 4 for provisional work where ages remain recognizable. Separate ages on 3 × 3 sheets if stage cues drift. Reserve an alternate cell for the hardest pose, especially the squirrel’s tail flick. A repeated weak action needs a changed silhouette or a moving detail before another attempt. This trial did not test repair sheets, baby or teen poses, other species or the five detail objects.

| Format | Bird and squirrel generation time | Adult candidates | Child candidates | Preliminary yield | Generation seconds per candidate |
| --- | --- | ---: | ---: | ---: | ---: |
| 3 × 3 | 43.5 + 44.5 = 88.0 s | 13/14 | Untested | 6.5 per call | 6.77 |
| 4 × 4 | 48.1 + 31.0 = 79.1 s | 12/14 | 12/14 | 12 per call | 3.30 |

**Corrected first-pass yield.** The owner spotted extra feet in the main and alternate squirrel cheek poses. Reject cells 01, 08, 09 and 16 on the original 4 × 4 sheet. Those are two required roles because alternates never count separately. After correction, 37 of 42 required slots passed preliminary review, or **25 of 28 distinct pose and age combinations** after removing duplicates. The adult cheek pose already passed on the 3 × 3 sheet. Both dense sheets needed background or grid cleanup. The initial cutter used the legacy 4 px grid. Re-exporting from originals took about 11 seconds with no new generation. All 50 cells including alternates then passed the 256 × 256, 2 px grid and y=224 baseline checks.

**Separate repair, excluded from the four-call comparison.** Reuse the two clean 3 × 3 adult cheek poses. One additional built-in call (43.1 s, no separate charge reported) supplied four child takes. The two seated versions replace the child pair. That brings the combined provisional set to **26 of 28**, leaving both squirrel tail flicks. Before counting a pose, trace each limb at native size and review the silhouette at card size. For cheek cupping, require two forepaws raised, two grounded hind feet and a continuous belly without a second set of planted forelegs. Check alternates independently. Grid and baseline checks cannot detect extra limbs.

**Quality warning.** On the corrected 4 × 4 sheets the seven paired adult and child squirrel silhouettes overlap by 90–94% (intersection over union of aligned opaque masks). Existing squirrel content and pat pairs overlap by about 83% and 79% respectively. Bird ranges from 57–80% in the trial. Overlap is a warning about age readability, not a pass threshold. Inspect faces, markings, body proportions and props beside the shipped frames before acceptance. Several drawings include objects that the card needs to move independently. Count separation or redraw work in the next estimate.

**Measured time and cost.** The worker ran for 10 min 42 s from turn start through reporting. The timed setup-to-review segment was 6 min 51 s, including 167.1 s for image calls, roughly 45 s for extraction and 70 s for contact sheets and review. These overlap with the overall time. The corrected export and subsequent review were separate. No paid API or credit purchase was initiated. The displayed weekly percentage was unchanged at whole-percent resolution. No per-image charge or credit debit was reported. Monetary cost and exact quota consumption are unknown.

**Projection for 840 body drawings.** If corrected first-pass yield repeats and repairs pack efficiently, 4 × 4 implies about 70 calls and 46 minutes of generation, compared with 130 calls and 95 minutes for 3 × 3. These are optimistic generation-only scenarios, excluding review, rejected age variants, separate targeted redraws, quota waits and animation. The two-sample timing difference is too small to establish that dense sheets generate faster. Their advantage in this trial was more candidate poses per call.

### Delivery format

Use transparent 256 × 256 body PNGs with the species’ established pixel grid, feet at y=224 for grounded poses, consistent scale and dark closed outlines. Store the five 64 × 64 detail PNGs per pet under `frontend/ui/` using a species prefix. For a large object tile or repeat the details before increasing resolution. If a care prop is moved to a sprite folder, follow its 128 × 128 prop convention and remeasure. Keep untrimmed body registration stable. Check anchors for mouth, paw, tail, perch, hats and the bowl and blanket masks. Hide a conflicting decoration for the brief pose and restore on exit.

Run [art checks](../scripts/art/check.py), [species tests](../tests/test_species.py) and full-card [bench](../dev/bench/README.md) shots. Keep art prompts, scripts, logs and reference sheets in the main checkout’s ignored `private-content/art/runs/<run>/`. Only finished art belongs in the public tree.

## Engineering

The normal card and local Home Assistant integration now share the rules with the private bench. The design targets below include future release checks. Keep the joined card generated by [the manifest](../src/card/manifest.txt).

### Card data and ownership

1. Add a `together` section per ready `species.json` with a version, unique activity ID, art basenames, seven pose keys per stage, normalized anchor points and both approach labels. Add a separate single-pose resolver with the failure cache pattern of [`_actPose`](../src/card/card-layout.js). The existing `acts` contract expects numbered pairs. Leave `signature`, nature, existing care pairs and child extras intact. A missing image must not break a pat or make a game unreadable. Render the current age’s ordinary pose and labeled choices, and fail the release coverage check.
2. Put pure functions before the class chain in `src/card/`. Use `together-engine.js` for shared geometry and six `together-<world>.js` parts for the five rules per world. Freeze the registry. Each rule accepts an initial layout, approach and player action and returns the next board, the pet’s move, a still description, allowed moves and completion. No DOM, timers or service calls. Use deterministic layout variants, check solvability from both starts, and allow undo or restart without saving.
3. Insert `card-together.js` after [`card-world-puzzles`](../src/card/card-world-puzzles.js) and before [`card-flair`](../src/card/card-flair.js). Update the latter’s parent and the manifest. Follow [`_activityOpen`, `_activityUpdate` and `_activityClear`](../src/card/card-activity.js). Reuse the eight shell slots with stable positions for the two choices, move or adjust, confirm, undo, restart and Leave in slot eight. Tap targets and keyboard actions dispatch the same rule. A single tap advances only one turn. Restore focus on exit.
4. Wire `_activityAffordances` and [Status](../src/card/card-status.js) to the same entry. Reuse `_activityReady`, the [screen ownership check](../src/card/card-base.js), free-body, lights, visitor and question guards. Recheck on click. The [picker](../src/card/card-activity.js) currently selects the first enabled world activity. Adding another candidate there would hide a choice. Leave that path alone.
5. Route the two early pats through [`_patMove`](../src/card/card-tick.js) after [`patZone` and `patStep`](../src/card/ui-copy.js). In [`SCENES`](../src/card/card-care.js) draw only after the matching [scene answer](../src/card/card-actions.js), with `_lightsWatch` confirming actual sleep. Keep existing errors and refusals. The reduced-motion branch skips the timeline, so explicitly select the still on confirmed success there too. Compose the five toss variations in [`_habitatAct`](../src/card/card-habitat.js) only for explicit use. Preserve the normal passive idle and stop path.
6. The [director](../src/card/interaction-director.js) owns all pending work via `_later`, `_hold`, `_waapi` and `_drain`. Use one scope per slide, an interaction token and one active body move. Keep position, lean and species scale on individual transform properties. Use a single finite keyframe on `transform` for a body move. Check `calm()`, the CSS reduced-motion rule and the motion and timer allowlists. On swipe, call, sickness, sleep, hidden tab, detach, re-hatch or a changed stage, cancel the affected visual work and invalidate late image loads. A care interruption restores the care UI immediately.

### Local Home Assistant state

Use [`habitat.py`](../custom_components/virtual_pet/habitat.py) as the persistence example. Add `custom_components/virtual_pet/together.py`, register it in [`__init__.py`](../custom_components/virtual_pet/__init__.py) and publish a bounded `gameplay.together` view from [`_house_view`](../custom_components/virtual_pet/coordinator.py) alongside habitat. The card derives the activity from the current species. Do not overload the two Woodland slots, the journal, personal memories or the collection.

| Scope | Data and lifetime |
| --- | --- |
| Open round | Card only. Initial layout, legal moves, selected approach, turn state, active pet reference, stage, revision and visual token. Leave discards unfinished play. |
| Invitation | Per-browser, per-incarnation last offer day and rotation index modulo three. Use HA-local day, independent of the optional play wish. Storage failure falls back to once per mounted visit. |
| Saved pet | Version, incarnation reference, monotonic revision, last five A/B choices, progress capped at six and last accepted request receipt. Derive the visible outcome and majority from the history. No list of times, people or raw interactions. |
| Household view | Validated revision, visible outcome, progress tier and preference. Never publish the receipt, history or personal answers. |

- **Write once on finish.** Proposed `virtual_pet/together` request fields are `entity_id`, `pet_ref`, `version`, `revision`, `request_id`, `activity_id`, `stage` and `approach`. Validate typed bounds, known activity for that species and the A/B enum. Use [`activity_support.pet_for`](../custom_components/virtual_pet/activity_support.py) with `button.play`, `incarnation` and `gameplay_lock`. Reject missing authority, stale identities, mismatched stages, unavailable care states and privacy-blocked away play. No client writes a count, inventory, reward, preference or final layout.
- **Trust boundary.** This first version accepts a client-declared completion for cosmetic effects only. As proposed, it pays no happiness, energy, find, wish, trait or upbringing credit. Make that explicit in Play help. Do not call `_activityWon` or the ordinary feeding service. If a future version awards anything, validate the corresponding moves server-side and settle the award exactly once before enabling it.
- **Save safely.** Under the lock, accept a matching retry of the last request and payload as success without changing state. Reject the same ID with a different payload. A stale revision receives the current view without automatically applying the older choice. Persist a snapshot through `async_save_now` before mutating the visible state, then recheck the live incarnation and publish. A lost reply can retry with the same ID and original revision. An older retry after a later completion conflicts harmlessly. A failed write leaves the previous keepsake visible. Never replay a pending finish against a different pet.
- **Mixed versions.** Follow the current habitat pattern for a validated, versioned key in `PetState.unknown`. Clear it on replacement in [`model.py`](../custom_components/virtual_pet/model.py) and initialize a separate-shell hatch empty. A stage change keeps progress and swaps the drawings. Missing keys mean neutral and empty. Preserve unknown newer versions without writing over them. A disconnected round can finish locally with a clear unsaved indication. Hide unsupported persistent features on a legacy server. Keep care available even if no play data arrives.
- **Release switch.** Treat completeness as a build invariant. Assert exact equality between the ready catalog, species metadata, art and rule registrations. Keep private proofs behind the bench until every world passes. A missing file at runtime falls back safely and is a release defect. A new ready species must add its own rule, both outcomes, care and touch variants, and all stages in the same change.

## Acceptance

### Build in this order

**Initial proof scope · 14 December 2026.** Implement Bird and Douglas squirrel privately as soon as their artwork passes review. Test that pair before producing the remaining 784 body drawings. Keep the preview off by default and enable it only in the development card bench. The owner subsequently approved all three reviewed sheets for the private bench only.

**Private proof · 14 December 2026.** The [offline pair](../dev/bench/together/README.md) exercises both routes and all four ages. Both browsers passed simulated care, activity and interruption checks. During phone review the second card failed to initialize below the fold. Mounting both inside the viewport before stacking fixed it. The care finish also needed to hide the outgoing tool so the new pose remained visible. The first proof pinned invitations and kept history in memory. It does not test live service behavior.

**Proof record · 14 December 2026.** Eight image calls took about 5 min 21 s. Independent verification of 66 images finished about 31 minutes after the proof started. That time excludes earlier trials, owner review and the playable prototype. The proof reused 26 body drawings from trials, so 31 minutes is not a per-pair estimate for the remaining roster. Firefox and Chromium passed the revised head and body pats and the keepsake progression through six finishes. On phone the abrupt hand under Bird looked like a disappearing branch. Keep the feet on the ground and lift the chin instead.

**Before scaling.** Preserve the separated tail silhouettes and the approved cheek anatomy. Younger weaving frames have a partial nest, so avoid duplicating a rim. The cone scale needs the split cone and a visible mark for context. Review the teen squirrel's size and changing chest color in motion. The low-art comparison loses the cupped cheeks. Both variants use Bird’s existing chin lift. A geometry check against the shipped adult banana slug puts its head at (226, 144) compared with Bird at (200, 56) and Squirrel at (180, 52) on a common 256 px canvas. Use per-stage anchors before extending the poses or object paths. Art production paused here until the later full-roster approval.

Use the bench’s fake household data to turn on the prototype for these two species. Leave normal Home Assistant cards, player settings and save data unchanged. Check the same pat, care action and maple-seed toss side by side, then play both routes through nest building and pantry stocking. Verify transitions into the existing idle frames, object placement, timing and readability at phone size. Capture any needed art or animation changes before scaling production. There is no two-species public release.

1. **Prove the difference privately.** Make bench fixtures for Bird and Squirrel at all four ages, including the same care press, the same hideout toss, both invitation paths and the next visit. Record production time and test the low-art substitution on these fixtures before ordering the full set. Also check a long-bodied pet for anchors.
2. **Build the common path.** Exercise the activity shell, deterministic rules, care priorities, storage and retry behavior with synthetic pets. Keep it unavailable to players while authoring the six world sets. Require each set to pass its five briefs and same-world comparisons.
3. **Release together.** Run the full cross-world checks below, update [guide](guide.md), [features](features.md), the sprite contract and [agent map](../AGENTS.md). Use the project’s [CI gate](../scripts/ci-gate) on the eventual ship branch and after fixes. The private proof leaves player access disabled.

### Step 2 verification · 14 December 2026

The [private pair](../dev/bench/together/README.md) shares one [round and retry controller](../dev/bench/together/engine.js) on the existing activity shell. Only a finished board sends an approach. A failed or timed-out request offers Retry with the original ID and opening revision. Another screen’s newer result wins a conflict. Closing the board discards the retry and invalidates replies. The synthetic day advances with Next visit. Free play stays available from Status after the daily invitation.

The [finish handler](../custom_components/virtual_pet/together.py) validates the eight fields, checks play authority and care under the existing gameplay boundary, writes a snapshot and rechecks identity before publishing. It stores five choices at most and one receipt with a payload digest. Each accepted finish increments the revision once, so growth derives from that revision and stops at six without a separate counter. Only the version, revision, latest approach, tier and preference enter the view. A different incarnation starts empty. Damaged or newer records remain untouched.

- 19 Node tests passed for the two rules and shared controller. Nine standalone Python tests passed with the real pet serializer and synthetic coordinator. The checks include denied access, delayed and failed writes, two concurrent screens, exact retries after reload, a replacement during saving and matching JavaScript and Python results over eight finishes per pet.
- Firefox and Chromium passed the offline checks for four ages, both routes, animated and reduced motion, keyboard and touch, visible targets at 284, 300, 330 and 420 px, invitation rotation and storage failures. Both passed the sandboxed sidebar at 322 px. At 360 px a simulated failed save showed Retry on the shell. Retrying restored the outcome and removed Retry. The wake-up pose keeps priority until the pet is free.
### Private Home Assistant verification · 14 December 2026

The [integration tests](../tests/test_together.py) use synthetic pets in Home Assistant 2026.10.4. The first proof registered the WebSocket command only in a fixture. Normal setup now registers the [command](../custom_components/virtual_pet/together_ws.py) and adds the summary to the shared view. The preview still runs offline with page memory and two simulated idle selections.

- Both subscriber types received the same bounded result. Read-only access, loss of Play control while waiting for the lock, extra payload fields, stale revisions, mismatched stages, a replacement pet and newer saved versions were exercised. Two overlapping screens produced one write. Progress survived entry reload using the real file writer in a temporary directory. A separate two-process check loaded a synthetic save in a fresh test instance and retried the first request without incrementing its revision.
- The required write cancels a delayed care save before writing the proposed snapshot. If the write fails, the handler now queues the committed state again. The regression test confirms both the previous keepsake and the pending care change survive. The client can retry the same finish.
- The [opt-in browser test](../tests/bench_together.py) forwarded actual shell requests through test WebSockets in Firefox and Chromium. On each pet the first reply was withheld after publication. Retry used the identical request on a new connection. Only one shared update arrived, the correct arrangement returned, and no care action fired.
- The focused run passed 59 Home Assistant cases across species play, the channel, habitat and gameplay storage, 68 JavaScript cases and nine standalone Python cases. All four browser integration cases passed. [Reproduction steps](../dev/bench/together/README.md).

### Five-pet Woodland preview · 14 December 2026

The [private export](../dev/bench/together/README.md) now opens all five games. Bird and Squirrel keep their reviewed poses. Deer, Fox and Banana slug reuse the existing sprite library. The added [scenes](../src/card/together-woodland-scenes.js) use age-specific substitutes when a stage lacks a special pose. Individual ear, paw and feeler movements in the art briefs still depend on the available drawings.

- **Quiet crossing** changes the crossing rule depending on whether the player waits for the chickadee or walks on to follow its tracks. **Leaf feint** lets the player hide a leaf, dart or double back, then escape. The fox guards the previous exit on replay. In **Silver garden**, four bends close a loop or reach a mushroom. A misplaced piece can be rotated without losing the trail.
- Firefox and Chromium passed the [additional checks](../dev/bench/together/woodland-check.js) for both routes at four ages, missed moves, care, returns, touch, keyboard and animation. The original pair passed its regression checks. The five-pet sidebar ran offline at 322 px in both engines. Phone-width review led to moving the prints clear of the hideout, facing the fox’s tail toward the blocked exit, and separating the maple button from the slug’s trail. Both engines passed the sidebar replay after the final layout change.
- The run passed 32 JavaScript cases, nine standalone Python cases and 59 focused Home Assistant cases. All five games recovered from a withheld reply on a fresh test connection in each browser. The tests use synthetic homes. Phone widths and touch input were simulated. Physical-device and uncoached player review remain open.

### Local implementation for all six worlds

The owner approved all 30 activities using existing art, including normal card and Home Assistant wiring locally. The earlier proof limitations above describe those earlier builds. This first version used stock poses for the normal card. The [field guide](plan-2026-12-14-species-play-roster.md) describes the art direction.

- [Status, touch and care](../src/card/card-together.js) share the [controller](../src/card/together-controller.js). Status also offers the extra care action on narrow screens where the pet fills the corners. Only the active slide can start a round.
- [Normal setup](../custom_components/virtual_pet/__init__.py) registers the finish command. The household channel carries the bounded summary and laying a new egg clears the retired pet’s record. [Integration coverage](../tests/test_together.py) includes storage failure and reload.
- [Bench checks](../dev/bench/together/README.md) cover the normal card separately from the offline comparison. The browser bridge uses a synthetic Home Assistant client. The preview uses in-memory saves. No live household, deployment or public release is part of this work.

### Full artwork · local build

The approved set has 836 new body frames and 150 details. Bird uses the existing grounded pat for its four body slots. The four retired steps stay outside the build. The normal card and the offline comparison both draw from the frontend. Each species lists its seven pose roles in `together.art` and five detail names in `together.pieces`. Prefix the frame with its age and the detail with its species ID. The age entries in `together.poses` hold the ordinary fallback frames, head and feeding contacts, and blanket placement. Missing art falls back locally. Only the comparison preloads the details.

Puffin needs a separate ledge as a baby and teen. Bat hangs by its feet with its face clear. Octopus uses the arms in the drawings to reach the lid or steady the base. Duckling tips up in its own drawing. The youngest Tree Frog is a tadpole and the first two Luna Moth stages are caterpillars.

### Evidence required before release

| Check | Pass condition |
| --- | --- |
| Roster and art | Extend [species tests](../tests/test_species.py). Every ready pet has unique activity and response IDs, all seven pose roles per stage including approved reuse, five pieces, valid pixel grids and anchors. The six world rule tables and roster match exactly. A missing fixture entry must fail. |
| Rule tests | Add JS cases for both starts, pet response, alternate route or recoverable mistake, finish, replay and reset for every species. Prove a solution from every initial layout. Interrupting a round must not save. Test three-of-five preference reversal, ties, saturation and two pets of the same species diverging. |
| Visual review | Extend [the bench](../scripts/bench.js) with deterministic `together` states for invite, contact, miss, both finishes and both return arrangements. Cover 120 pet-stage pairs. Review whole screens at 284, 300, 330 and 420 px, with big text, monochrome, porthole, reduced motion and sound off. Decode images before measuring. Include a fully furnished Woodland and a corgi with its ball. |
| Inputs and interruptions | Tap, keyboard, focus return and screen reader descriptions convey the same moves. No mandatory drag, color, audio, rapid flash or exact timing. A wrong tap can recover. A swipe never accepts. Confirm the same care press yields exactly one normal request and equal stats with play enabled or disabled. Refusal, pending reply, egg, sleep, illness, urgent call, detachment and re-hatch leave no stale pose, timer, overlay or extra reward. |
| Home Assistant | Mirror [habitat tests](../tests/test_habitat.py) and add [card-check](../scripts/card-check.js) behavior cases for denied control, two simultaneous screens, delayed save, reply loss, reconnect, restart, version skew, stage-up and generation replacement. Verify private answers never enter the payload. Confirm no new assets for distant shelf pets on initial load. |
| Player review | On phone and shared tablet, give a player two pets in the same world without coaching. Can they find play, predict the pet’s part, recover, and later recognize their choice? With labels and dialogue hidden, ask what they **did differently**. If the answer rests only on art or wording, redesign that pair. Cover all 30, then repeat the close pairs with motion off. Ask whether ordinary care felt slower. Record observed failures separately from preferences. |

**Decision to revisit after the proof.** Keep universal coverage fixed. If production cost is too high, compare fewer bespoke care poses across the whole roster against the reduction in readability. Retain the same opportunity to initiate, play and remember for every pet.
