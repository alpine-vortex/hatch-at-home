# Art sources

Sprites were drawn by Sol (an image-generation agent) on 2026-10-26, in chunky
pixel style. The finished PNGs the card uses are in
`custom_components/virtual_pet/frontend/sprites/{bird,gecko,beetle}/`, and the UI kit
(button and status icons, world emblems, ground decorations) is in
`custom_components/virtual_pet/frontend/ui/`.

- `gecko/`: the anatomy fix-ups that led to the approved
  `gecko_ref_v5.png`, and the cutting script.
- `ui/`: `cut_ui.py`. Icons are drawn on a 24-pixel grid at 4×,
  so they're crisp at 24 or 48 CSS pixels.

This folder keeps what's needed to make more in the same style: the
reference images and Sol's scripts (`cut.py` slices generated sheets into 256×256 sprites with the
feet on y=224). The full generated sheets are not committed; they're in the
original share zips.

Every sprite: transparent PNG, 256×256 (props 128×128, backgrounds 512×384),
named `{stage}_{mood}_{frame}.png`.

New frontend PNGs go through `scripts/art/palette.py` (exact palette, same pixels); `tests/test_frontend_png_palette.py` enforces it, and `scripts/sync-sitter.py` palettises the sitter copy.

## Notes from Sol for the card (phase 2)

- `sitter_sign.png`: the text is unreadable at prop size, so the card adds its own label.
- `*_sick_*`: the green tint is faint; the thermometer is what says "sick".
- `bg_day`, `bg_night`, `bg_rain`, `bg_dim` are four different rooms, not one room
  in four lights, so cross-fading between them won't look like a light change.
  Fixed on 2026-10-30: see "One room in every light" below.
- Hop poses (`excited`) keep the feet on the baseline. If the card wants a
  visible hop, it can add a small CSS bounce.
- Beetle stages (the owner's choice): egg → baby (pale larva) → child (small blue
  adult) → teen (bigger blue adult). No pupa.

## Beetle child/teen: redraw requested (2026-10-26)

The first child and teen beetles had the antennae standing straight up out of
the head, so they looked like raised arms. Those sprites are in
`art/beetle/rejected-v1/` for reference. Sol has been asked to redraw them with
short, beaded antennae pointing forward and down. The egg, larva, props and
terrarium are approved and stay in `sprites/beetle/`.

## Tabby kitten (Hearth): ready 2026-10-26

`art/kitten/` has the probe and Sol's generic scripts
(`creatures.py` holds every creature's config; `cut_creature.py` cuts any of them).
The first import (75 sprites) was held back for three things, all fixed in Sol's
"Hearth v2" pack (sha256 checked):

- `teen_content_1` is now `teen_content_2` raised one art pixel, so the idle bobs
  instead of pulsing; `teen_sick_1/2` match the other teens' height.
- Hearth's egg (a knitted egg in a wicker basket) comes from the kitten, first on
  Hearth's roster.
- `bg_day`, `bg_night`, `bg_rain` and `bg_dim` show one room: brick fireplace, braided
  rug, lace-curtained window seat. They replace an earlier kit that copied the
  Woodland cabin and was never imported.

Hearth's `emblem_hearth`, `deco_yarn` and `deco_cushion` came in the same pack.

## Lop bunny (Hearth): ready 2026-10-26

74 sprites (sha256 checked), all 256×256 RGBA with the feet on y=224; the hay pile
(`bowl_food`) and carrot (`snack`) are 128×128. Signature poses: binky, flop, thump.
Its `content_1` frames are `content_2` raised one art pixel, a fix Sol's cutter
(`art/bunny/cut_creature.py`) now applies to every creature. The bunny is second on
Hearth's roster, so it hatches from the kitten's egg and borrows the kitten's rooms;
`play` borrows the bird's ball.

**2026-10-26, v0.7.1:** the cut that raised `content_1` one art pixel left a 4 px
transparent band across the legs (`baby`, `child` and `teen_content_1` of both
the kitten and the bunny). Sol's Hearth v3 and bunny v2 packs (sha256 checked) close it. The
review now also runs a connected-pieces check, which catches a band like that; the
floating "z", bowls and TVs are the expected extra pieces.

## Sea otter and the Tidepool kit: ready 2026-10-26

75 otter sprites (sha256 checked). It floats on its back on a water ripple that sits on
y=224. Signature poses: rock, hold_paws, kelp_wrap. Props: clams and urchin (`feed`),
crab (`snack`), stone (`play`). The Tidepool kit (sha256 checked) brings the egg (a
speckled egg in a clam), `bg_day`, `bg_night`, the `murk` overlay, the emblem and the
starfish and anemone decorations. Its bubbles became the otter's `clean` prop
(`sprites/otter/bubbles.png`). The night scene is not the day scene's layout; Sol was
asked for an aligned redraw.

## Giant Pacific octopus (Tidepool): ready 2026-10-26

74 sprites (sha256 checked). Signature poses: ink, colour_shift, jar. Props: shrimp
(`feed`) and a puzzle jar (`play`); it borrows the otter's crab as `snack`, and the
otter's scenes, murk and bubbles. Six frames (`child_excited_1/2`, `teen_excited_1/2`,
`teen_hungry_1/2`) came with dark slivers floating above the head: the tentacle tips
of the sheet row above, caught by the crop. They were erased here with
`art/octopus/erase_slivers.py` (dark, flat pieces wholly above the body); the
sparkles and bubbles were kept. Sol was told so the cutter can trim them.

## Pacific tree frog and the Pond kit: ready 2026-10-26

74 frog sprites (sha256 checked), cut with Sol's sliver fix; the sliver and gap checks
came back clean. Signature poses: croak, lily_sit, tongue. Props: a dish of flies
(`feed`) and a bug (`snack`; hard to read at sprite size, a nit); `play` borrows the
bird's ball. The Pond kit (sha256 checked) brings the frog-spawn egg, `bg_day`,
`bg_night`, the `murk` overlay, the emblem and the cattail and lily-pad decorations;
its bubbles became the frog's `clean` prop. The day scene puts the pet on open water.
The night scene is not the day's layout; Sol is sending matching nights for Pond and
Tidepool.

## Axolotl (Pond): ready 2026-10-26

74 sprites (sha256 checked); the size, gap and sliver checks came back clean. Signature
poses: float, gill_flutter, smile. Props: a bowl of bloodworms (`feed`) and a shrimp
(`snack`); `play` borrows the bird's ball. Second on Pond's roster, it hatches from
the frog-spawn egg and borrows the frog's scenes, murk and bubbles.

## Little brown bat and the Night Sky kit: ready 2026-10-26

74 bat sprites (sha256 checked); the size, gap and sliver checks came back clean.
Signature poses: echo, hang (hanging from a twig, so its head is on y=224, not its
feet), wing_wrap. Props: a dish of bugs (`feed`) and a fig (`snack`); `play` borrows
the bird's ball. The Night Sky kit (sha256 checked) brings the starry egg, `bg_day` (a
twilight meadow), `bg_night` on the same layout, the emblem and the lantern. Its
mushroom came as `ui/deco_mushroom.png`, which is Woodland's red toadstool, so it's
saved as `deco_glowshroom`, the name `worlds.json` already used for Night Sky. Ask Sol
to name world decorations uniquely. Night Sky isn't a water world, so poop stays poop.

## Luna moth (Night Sky): ready 2026-10-26

72 sprites (sha256 checked); the size, gap and sliver checks came back clean. It has
two signature poses, not three (glow, with a little lantern flower, and wing_spread),
hence 72. Baby and child are the green caterpillar; the teen is the winged moth.
Props: leaves (`feed`) and a flower (`snack`); `play` borrows the bird's ball. It
hatches from the bat's starry egg and borrows the bat's meadow scenes.

## Matching nights for Tidepool and Pond: 2026-10-26

`otter/bg_night.png` and `treefrog/bg_night.png` replaced (sha256 checked): each is now
its day scene by moonlight, so the scene no longer changes place at sunset.

## Adult pass: 2026-10-26

Sol's batch (sha256 checked): `adult_<mood>_<1|2>.png` for bird, squirrel, gecko,
kitten, bunny, otter, octopus and tree frog, 160 sprites. All 256x256 RGBA with the
feet on y=224, a one-pixel content bob, and no slivers or gaps. Adults look grown up
through detail: smaller heads, longer bodies, calmer eyes, the squirrel's bushier tail,
bolder gecko spots and a deeper octopus red.

Long adults fit 256 px wide by coming out shorter than their teen (content height,
adult vs teen: bird 164/188, kitten 164/188, bunny 148/184, gecko 84/108, octopus
112/144, tree frog 124/148, otter 148/156; the squirrel is taller). Instead of a
redraw, `species.json` gets `"scale": {"adult": ...}` (1.15 to 1.2, capped so wide
adults stay on screen; otter 1.05, squirrel none), which the card applies with the feet
fixed. Sizes still vary a little between moods (asleep and sick come out bigger), as
the teens' do. Sol's adult scripts are in
`art/adults/`; the raw sheets aren't committed.

## Squirrel paws-up poses: six legs fixed (2026-10-28, v0.29.1)

`child_cheeks_1/2` (the snack reaction), `child_hungry_2` and `child_shiver` held both
forepaws at the chest but still stood on three feet, so they read as six legs. The
middle foot was removed by hand on the 64×64 art grid (the foot rows cleared, the row
above closed with the outline colour); the haunch foot and the far foot stay, and the
feet stay on y=224.

## Frame review: 2026-10-28

A review of every live frame found two broken adult sets (axolotl, luna moth: outline
lost in the cut) and frames drawn at the wrong size for their stage. The axolotl and
moth outlines were closed with `art/adults/outline_fix.py` (since retired), and the oversized gecko sick
and squirrel baby cozy/sleepy frames were shrunk with `scripts/art/rescale.py`. What
needs new drawings is listed in `art/redraw-2026-10-28.md`.

## The 2026-10-28 creatures

`new-creatures/` holds the configs for the 17 creatures that bring
every world to five. How they're made, the checklist for each set and what the probes
taught us are in `docs/design-worlds.md` ("The 2026-10-28 creatures"). Probe sheets
are in `art/<id>/<id>_probe.png`.

## Shared action and weather effects

Creature-agnostic four-frame reaction, care-action, flair and weather loops are in
[`effects/`](effects/README.md). They are draft assets kept separate from the live
frontend; the preview and atlas cutter are included there.

## World visitors

Small creature-agnostic visitor sprites for all six worlds are in
[`visitors/`](visitors/README.md): four visitors per world, each with idle, two
movement and interaction frames. They are draft art and are not installed in the
frontend.

## Care-scene props (2026-10-29)

`props/source/broom.png` and `props/source/water_clean.png` are the owner's 2×2
sheets for the clean scene: a broom in two tilts and a dust puff in two frames; a
fish net with murk in it in two tilts and rising bubbles in two frames.
`props/cut_clean_props.py` cuts them into `frontend/ui/prop_{broom,dust,net,bubbles}_{1,2}.png`
(the grey keyed out everywhere, as it shows through the net's mesh; snapped to
the sheets' ~12.8 px art-pixel grid; one palette per sheet; 4 px per art pixel: props stay on the 64 world grid).
`storyboards/` holds the medicine and clean storyboards the scenes follow (visual
references only).

## Bearded dragon grain cleanup (2026-10-29, stopgap)

The owner found the bearded dragon set too grainy: stray single pixels and a broken
outline. Its drawings have fine stripes, a spike fringe, a furry beard and thin toes
that are smaller than one art pixel, so the 64×64 cut turned them to grain. As a
stopgap, `scripts/art/grain_cleanup.py` was run over all 92 dragon frames on main
(after art-batch-4). It merges near-duplicate shades, removes 1–2 px specks stuck to
the body, despeckles lone light pixels and closes the outline in one dark colour.
Silhouette, palette and effects are unchanged. No image model and no new drawings were
used. `bowl_food.png` and `play.png` (128 px props) were left alone. A clean redraw is
planned.

## Terrarium on the 128 grid (2026-10-29, slice 2 pilot)

Per `docs/plan-2026-10-29-sprite-grid-128.md`, every character frame of the leopard gecko, bearded dragon,
Russian tortoise and ball python (baby, child, teen, adult and the gecko's egg: 374 frames) is re-cut from the
same raw sheets at 2 px per art pixel. No image calls, no new drawings. Props, backgrounds and species.json are
unchanged (props stay at 64). The tarantula was already on 2 px and is not re-cut.

Overlay order, as the plan sets it: base cut (`cut.py` gecko mode for the gecko, as its set was first made;
`cut_creature`/`cut_adult` for the others; the dragon from its v1 sheets, replacing the grain stopgap), then
the redraws on top (the dragon's baby/child/teen asleep curls, 37ec5c0), then `rescale.py` (gecko baby/child
sick at 0.83/0.79, as 2598fec), then `outline.py` on the fresh cuts, then the marks last (the crisp Z and !
of 072d84a, and the gecko teen "!" of bb5a9ff with its call dashes kept), then `palette.py`. Head points and
hat points are unchanged. The gecko's egg comes out 8 px shorter than the old one (the cutter's egg crop has
changed since it shipped); same width and look.

## Hearth on the 128 grid (2026-10-29)

Every character frame of the lop bunny, tabby kitten, corgi, Syrian hamster and ferret (472 frames, including
the bunny's waves and the kitten's knitted egg) is re-cut at 2 px per art pixel from the same raw sheets, in the
plan's overlay order. No image calls; props, backgrounds and species.json unchanged. Base cut `cut_creature` /
`cut_adult` (the kitten with 48 stage colours: at 32 its teen's blue-grey blanket was cut brown). Redraws on top:
corgi teen sick/calling/dirty and kitten adult calling/dirty (37ec5c0, with the four-legged calls of 1cf81aa and
e570173), kitten baby calling/dirty (3dfc6c4), the bunny's waves from their react sheets (ddeb07e), the kitten egg
from the Hearth egg sheet. Then `outline.py`, then the marks (the crisp Z and ! on every corgi and ferret stage,
072d84a, and on the kitten adult calling; the kitten baby keeps its drawn "!"), then `palette.py`. Head and hat
points unchanged.

## Pond on the 128 grid (2026-10-30)

Every character frame of the tree frog, axolotl, pond turtle, duckling and beaver (480 frames, including the tree
frog's Pond egg) is re-cut at 2 px per art pixel from the same raw sheets, in the plan's overlay order. No image
calls; props, backgrounds and species.json unchanged. Base cut `cut_creature` / `cut_adult` (each reproduces the
shipped set at 64; the pond turtle from its smooth-shell `-batch` sheets, 5e33f86). Redraws on top: the axolotl
adult (0e7fd39, with the Z of 2bc5b7f), the duckling's audit redraws (37ec5c0), the Pond egg from its kit sheet.
The tree frog's hand-painted cream face mask (bdc85f2) is carried over from the shipped frame onto the new cut.
Then `outline.py`, then the marks (the crisp Z on the pond turtle baby/child asleep, 072d84a, and the duckling
adult asleep), then `palette.py`. Head and hat points unchanged.

## Tidepool on the 128 grid (2026-10-30)

Every character frame of the sea otter, giant Pacific octopus, harbor seal, hermit crab and tufted puffin
(464 frames, including the otter's Tidepool egg and the hermit crab's claw wave) is re-cut at 2 px per art pixel
from the same raw sheets, in the plan's overlay order. No image calls; props, backgrounds and species.json
unchanged. Base cut `cut_creature` / `cut_adult` (each reproduces the shipped set at 64). Redraws on top: the hermit
crab baby sick (37ec5c0), the Tidepool egg from its kit sheet. The octopus recolours of bb5a9ff (baby content and
excited in the pale salmon of its other baby moods, `child_colour_shift_2` blue-violet) are carried over from the
shipped frames colour by colour. The octopus's old slivers (erased by hand at 64) don't come back: `slivers.py`
finds none. Then `outline.py`, then the marks (the crisp Z and ! on every seal stage and the puffin baby, 072d84a),
then `palette.py`. Head and hat points unchanged.

## Night Sky on the 128 grid (2026-10-30)

Every character frame of the bat, luna moth, saw-whet owl, firefly and opossum (464 frames, including the bat's
Night Sky egg and its waves) is re-cut at 2 px per art pixel from the same raw sheets, in the plan's overlay order.
No image calls; props, backgrounds and species.json unchanged. Base cut `cut_creature` / `cut_adult` (each
reproduces the shipped set at 64). Redraws on top: the bat adult (R7, f9c6c40, `cut_bat7.py`), the luna moth adult
(03e1e83, redraw5 at the scale that reproduces it), the opossum teen sick and four-legged adult calling/dirty
(37ec5c0, e570173), the bat's waves from their react sheets (ddeb07e), the Night Sky egg from its kit sheet. The luna
moth's cream face mask (bdc85f2) is carried over from the shipped frame. Then `outline.py`, then the marks (the bat
and moth adult Z and ! moved to where main has them, the opossum adult "!"), then `palette.py`. Head and hat points
unchanged.

## Woodland on the 128 grid (2026-10-30)

Every character frame of the robin, squirrel, deer, fox and banana slug (487 frames, including the Woodland egg and
the shipped waves) is re-cut at 2 px per art pixel from the same raw sheets, in the plan's overlay order. No image
calls; props, backgrounds and species.json unchanged. Base cut: the robin and squirrel with the cutter they shipped
with (the package `cut.py`; it reproduces both sets at 64), the rest `cut_creature` / `cut_adult`. Redraws on top: the
deer teen/adult calling and dirty (probes5) and teen sick/dirty (fix7), the fox child sick (fix7), the squirrel teen
excited R6 redraw, its eat and cheer frames and the shipped waves (fox, squirrel, deer baby) from their react sheets.
Hand fixes carried from the shipped frames: the deer child's face mask, the squirrel child cheeks/hungry/shiver
foot removals (the pixels edited on main, moved onto the new cut) and the squirrel baby cozy/sleepy rescale. Then
`outline.py`, then the marks at main's exact positions (the fox asleep Z, the deer teen/adult "!", the banana slug's
marks), then `palette.py`. One speck of the squirrel teen_sick_2 tail tip on row 0 was erased. Head and hat points
unchanged.

## Closed feet at 128 (2026-10-30, tier-2 audit)

The audit found open bottoms in a few 128 frames. Two causes, no image calls:
- Kitten teen content/excited and child sleepy: the paws hang past the sheet's row line, and the cutter's 2 px
  grid-line split dropped them as neighbour slivers, so the cut ended flat mid-leg. Re-cut with the paws rejoined
  (the cutter's opt-in `CELLS_REJOIN`): their tops now match the 64 frames again.
- Kitten adult and corgi teen waves, hamster teen content, gecko egg idle/wiggle: at 128 the light paw or shell fill
  wins the bottom art pixel where the sheet's thin dark line won it at 64, and `outline.py` leaves the feet line alone.
  The bottom art pixel of each light column now takes the frame's outline colour (`close_bottom.py`).
Then `outline.py` and `palette.py`.

## One room in every light (2026-10-30)

The owner wants each world's backgrounds to show the same room in every state: when the pet
sleeps, the lights go off in the room it was just in. Each state is redrawn as an edit of the
world's day room (same layout, furniture and window; only the light changes), by `gpt-5.6-luna`
through the Codex CLI's image tool, then cut like the other rooms (4:3 crop, LANCZOS to
512x384, `palette.py --lossy`).

- Woodland `bg_dim`: the cabin with the lights off, stars in the window, the stove burned down to
  embers. A two-step edit (the day room darkened, then the stove taken down to embers); the
  owner picked it from probe sheets.
- Woodland `bg_night`: the same cabin lit warm in the evening (lamplight from off-frame, the
  stove burning), a crescent moon and stars over the firs in the window.
- Woodland `bg_rain`: the same cabin in cool overcast light with a small stove fire, rain
  falling past the firs and streaking the window. Both one edit each of the day room,
  owner-approved from a probe sheet.
- Hearth `bg_dim`, `bg_night`, `bg_rain` (the kitten's rooms): the day room with the lights off and
  the fireplace down to embers; lit warm with a lively fire and a crescent moon in the window; and
  overcast with a small fire and rain in the window. Night and rain are second takes: the first
  kept the day's sunlit window patch on the floor. Owner-approved from a probe sheet.
- Terrarium `bg_rain` (the gecko's): the same tank as `bg_vivarium` with rain only on the glass
  front, the heat lamp off and the tank dry (the old one rained inside the tank). Dim and night
  were already the same tank and stay.
- Night Sky `bg_night` (the bat's): the day meadow at full night, the moon where it was (the old
  one was another scene). Pond `bg_night` (the tree frog's): the day pond at night with a moon
  streak on the water (the old one moved the log and plants). One take each, owner-approved.
- Left as they were, already the day scene in other light: Tidepool night and rain, Night Sky and
  Pond rain.

## 128 sweep: open feet and grey fringe (2026-10-31)

The feet and fringe checks from the tier-2 audit, run on every species against the 64 frames.
Closed bottoms (`close_bottom.py`) where a frame was closed at 64 and open at 128: ball python
baby excited 1, bearded dragon child/teen asleep, bunny teen content, octopus teen content,
squirrel child sleepy. Grey-blue fringe specks cleaned (as on the kitten) on ten corgi baby
frames. Left alone on purpose: the firefly's glow sparkles and the otter's water at the feet
line, and the otter's cool greys (water edges, the sick tear). Hermit crab, seal and beetle
greys are as at 64 (their own colours).

## Eat and cheer at 128 (2026-10-31)

Every species gets its baby, teen and adult `eat` and `cheer` pairs (`<stage>_eat_1/2`,
`<stage>_cheer_1/2`), cut at 2 px per art pixel with `cut_react` from the reaction sheets drawn on
2026-10-29 (scale from each stage's `content_1`, stage palette, outline closed), limbs counted at
zoom. species.json `"acts"` lists them; the care scenes play them. One world per commit.

- Woodland: robin, deer, fox, banana slug cut; the squirrel's (shipped 2026-10-30) gain their
  `"acts"` entry, so they play now.


## Aww at 128 (2026-11-01)

The `aww` act (a good-sport loss after a game: "aww, oh well"): `<stage>_aww_1/2` for every species'
baby, teen and adult, drawn by `gpt-5.6-luna` on 2026-11-01 from each stage's `content_1` frame (the
only reference), then cut at 2 px per art pixel with `cut_react` (scale from `content_1`, stage
palette, outline closed), limbs counted at zoom. The look, approved on the fourth probe: brows up
and a little worried, eyes open and soft, a small closed mouth (no smile), the head tilted, the
idle pose kept, one paw palm-up beside the chest; species with no paw to raise (snake, slug,
lizards, turtles, insects) droop and tilt instead. species.json `"acts"` lists them. One world per
commit.

- Woodland: banana slug, robin, deer, fox, squirrel.
- Hearth: bunny, corgi, ferret, hamster, kitten (corgi teen and adult and kitten teen redrawn once:
  four feet down plus the raised paw made five legs).
- Terrarium: ball python (adult from the probe), bearded dragon, gecko, tarantula, tortoise (droop and
  tilt, feet down; the tarantula raises a front leg).
- Pond: axolotl, beaver, duckling (on its water ring, as in its idle frames), pond turtle (droop), tree frog.
- Tidepool: hermit crab, octopus, otter (on its water), puffin, seal (puffin and seal teen redrawn once
  to keep the rock they sit on).
- Night Sky: bat, firefly (droop), luna moth (caterpillar baby droops), opossum, owl. Aww complete for
  all 30.

## Ready at 128 (2026-11-01)

The `ready` act (a game about to start): `<stage>_ready_1/2` for every species' baby, teen and
adult, drawn by `gpt-5.6-luna` on 2026-11-01 from each stage's `content_1` frame (the only
reference), cut as aww above. The look, approved on its first probe (owner): an eager play-bow or
forward crouch, eyes wide and bright, a small eager grin, frame 2 a little wiggle. One world per
commit.

- Woodland: banana slug, robin, deer, fox, squirrel.
- Hearth: bunny, corgi, ferret, hamster, kitten.
- Terrarium: ball python (head up, coiled), bearded dragon, gecko, tarantula, tortoise.
- Pond: axolotl, beaver, duckling (baby and teen redrawn once to keep the water ring), pond turtle, tree frog.
- Tidepool: hermit crab, octopus, otter (on its water), puffin and seal (on their rock).
- Night Sky: bat, firefly, luna moth, opossum, owl. Ready complete for all 30.

## Splash at 128 (2026-11-01)

Splash pose (`acts.splash`), Luna (gpt-5.6-luna), probe kitten teen / ball python adult / deer baby approved by the owner 2026-11-01. Frame 2 keeps facing right; no drops, bubbles or towels. One world per commit.

- Woodland (bananaslug, bird, deer, fox, squirrel): splash baby/teen/adult, frame 2 still facing right.
- Hearth (bunny, corgi, ferret, hamster, kitten): splash baby/teen/adult, all facing right.
- Terrarium (ballpython, beardeddragon, gecko, tarantula, tortoise): splash baby/teen/adult, all facing right.
- Pond (axolotl, beaver, duckling, pondturtle, treefrog): splash baby/teen/adult, all facing right; duckling on its water ring.
- Tidepool (hermitcrab, octopus, otter, puffin, seal): splash baby/teen/adult, facing right; puffin adult frame 2
  tosses its head left, body and feet still facing right (accepted at landing). Otter keeps its water,
  puffin and seal their rock.
- Night Sky (bat, firefly, lunamoth, opossum, owl): splash baby/teen/adult, all facing right. Splash complete for all 30.

## Finds (V-F, 2026-11-01)

Final art for the visitors-v2 finds (docs/plan-2026-11-01-visitors-v2.md §9): 64 x 64, 16 world cells at 4 px, centred, the silhouette ring snapped to the 128 outline (34, 20, 10). One Luna (gpt-5.6-luna) sheet per world, 5 x 2, style from the world's finished visitors and one 128 sprite; each find given a distinct outline shape (the collection shows unmet finds as silhouettes). Drawn at ~13 art px on a ~18 px pitch and read back 1:1; drawn finer, the cut had to shrink and the insides went to mush.

- Baskets: hand-placed in `art/finds/make_baskets.py` (12 cells is below where the model holds a shape); one wicker body shared by basket_1/2/3, only the peeking things change.
- Tidepool: green sea glass a chip, blue a round, red a shard (owner 2026-11-01); the pearl in a grey oyster (the cutter fills inside the outline so grey insides are kept).
- Woodland: the acorn and the wild strawberry share a round-with-a-stem outline; their colours and the cap/leaf tops tell them apart.
- Terrarium: the pressed fern and the seed pod are both leaf-shaped; the fern keeps its stem and jagged edge.
- Hearth: the button and the cookie are both round; the cookie's edge is lumpy and bitten.
- Pond: the cattail keeps its loose white fluff specks (the cutter keeps every part in a cell and leaves 1-3 px specks unoutlined); the frogbit's notch closes at 16 cells, so it reads by size and green against the gold koi scale.
- Night Sky: redrawn once (the paper star now hangs on a thread so its silhouette differs from the gold fallen star; the constellation card's stars made bigger).

## Blanket drape (care D, 2026-11-02)

`ui/drape_{s,m,l}_{1,2,3}.png`: one shared cream blanket that lies over any sleeping pet's lower
body (care plan, ship D). Three sizes by measured asleep body width, not stage (S up to 160 px
wide, M 161-210, L 211-252) and three frames each: 1 unfurl (a corner held up, about 55% of the
final height), 2 settling (a wavy edge, about 85%), 3 draped and tucked (the held state frame, a
straight hem and one fold). Drawn by Sol (`gpt-6.1-sol`), one strip of three frames per size, one
call each; `art/drape/source/drape_{s,m,l}.png` are the strips, `art/drape/cut_drape.py` cuts them.

- 256 x 256 transparent PNG, art on the 4 px grid (64 x 64 art pixels), the blanket centred with
  its bottom edge (the ground line) on y=224, the pets' feet line, so the card needs no `y`
  unless a species wants it lower. The three frames of a size share the ground line and the
  left and right edge, so `steps(3)` does not jump. L is 252 px wide, so it sits at x 0-252
  (a 256 frame cannot centre it on the 4 px grid).
- Final frames: S 160 x 100 px, M 208 x 112, L 252 x 120. Frame 1 is about 55% of that.
- Four colours, one shared palette for all nine: outline `#5c3a1e`, fold shade `#d1b078`, cream
  `#efd9ab`, highlight `#f8ecce`. No pattern, no shadow.
- The cutter keys the grey out, splits the strip into three frames, resizes each to the art
  grid (frame 3 to the size's width and height, frames 1 and 2 to the same width and their
  share of the height), takes the median colour per art pixel and maps to the palette.
  `art/drape/review_sheet.py` makes the interim review sheet (sizes over matching asleep
  sprites, day and `brightness(.8)` on the dim room); `art/drape/SHA256SUMS` lists the files.
- Heights are fixed by size, so a squat pet (many asleep boxes are under 120 px tall) gets more
  of the blanket than the plan's "lower half to two thirds"; that is what the per-species
  `drape: {y, w}` data is for.

## Getting about, adults (2026-12-31)

`adult_move_1..4` for nine species, listed under `moves` in their species.json. Only the phone
app draws them; the card keeps its two frames.

- Fox, deer, corgi, kitten, ferret, opossum: a walk cycle. The head, body and tail are
  `adult_content_1`, pixel for pixel; a script redrew only the legs. The far legs are the near
  legs' colour a little darker, not the warm shade of the standing sprite (owner).
- Squirrel (one bound) and bird (one wing beat): a sheet each from the Codex image tool with
  `adult_content_1` as the reference, cut at 2 px per art pixel, the head matched to
  `adult_content_1` for scale, the colours reduced to near its palette (4 or 5 shades in each
  are not in it), the outline closed.
- Hamster: the body from such a sheet, the paws from the script.
- Walkers stand on y=224 in all four. In the air the squirrel and the bird do not.

## Getting about, teens and children (2026-12-31)

`teen_move_1..4` and `child_move_1..4` for the same nine species, 72 drawings, for the phone app
only. Each stage is one sheet from the Codex image tool with that stage's `content` and `excited`
frames and the adult's four drawings as references. A script cut them: 2 px per art pixel, scaled
until the animal covers as much as in `<stage>_content_1`, colours reduced to that sprite's
palette, one closed outline, walkers' feet on y=224. The strides are the adults', scaled by width.

## Getting about, the other 21 species, and what they do standing (2026-12-31)

`<stage>_move_1..4` for the 21 species that had none (adult, teen, child), and `motions`: `idle`
(29 adults, 11 teens, 16 children), `play` (11 adults), `turn` and `settle` (30 adults). 760
drawings, for the phone app only. The otter has no `idle` or `play`: it would stand on its water. Each set is one sheet with that stage's sprites as references,
cut at 2 px per art pixel, scaled to `<stage>_content_1`, colours reduced to near its palette.

- **Strides** are measured: a walker at full step has the two feet of a pair two strides apart, so
  the stride is half that distance, averaged over the front and hind pairs of drawings 1 and 3. The
  tarantula's, the octopus' and the seal's come from how far one leg, arm or flipper goes back while
  it is down, the slug's from how much longer it is stretched than drawn in. The ball python and the
  two larvae have no foot to follow: theirs are set by eye. The teen duckling's measures 44 and is
  kept at 40, the most the test allows.
- **Water and rock:** the otter, duckling, puffin and seal were drawn without. In `motions` they have
  the scenery of their own `<stage>_content_1`: its water or rock pixels, the part behind the
  animal filled row by row, the animal raised (or a standing duck lowered) to where it sits in
  that sprite, and the near water in front of it. Their `move` drawings are without it.
