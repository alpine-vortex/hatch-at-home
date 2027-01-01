"""Every sprite a ready species.json points at exists, at the size the card expects."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import re

import numpy as np
from PIL import Image
import pytest

ROOT = Path(__file__).parent.parent
SPRITES = ROOT / "custom_components/virtual_pet/frontend/sprites"
_spec = importlib.util.spec_from_file_location("grid", ROOT / "scripts/art/grid.py")
grid = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(grid)
CHARACTER = ("baby_", "child_", "teen_", "adult_", "egg_")
WORLDS = json.loads((SPRITES.parent / "worlds.json").read_text())
READY = sorted(
    p.parent.name
    for p in SPRITES.glob("*/species.json")
    if json.loads(p.read_text()).get("ready", True)
)


def png(species: str, name: str) -> Path:
    # "bird/medicine" borrows another species' sprite.
    path = name if "/" in name else f"{species}/{name}"
    return SPRITES / f"{path}.png"


@pytest.mark.parametrize(
    "species", sorted(p.parent.name for p in SPRITES.glob("*/species.json"))
)
def test_the_old_sitter_sign_is_retired(species: str) -> None:
    # Sitter S4 (owner decision D5): the drawn sitter replaced the sign; no species
    # names a sign prop, and the art is gone.
    sp = json.loads((SPRITES / species / "species.json").read_text())
    assert "away" not in (sp.get("props") or {})
    assert not (SPRITES / species / "sitter_sign.png").exists()


@pytest.mark.parametrize("species", READY)
def test_every_referenced_sprite_exists(species: str) -> None:
    sp = json.loads((SPRITES / species / "species.json").read_text())
    names = [
        f"{stage}_{mood}_{i}"
        for stage in sp["stages"]
        for mood in sp["moods"]
        for i in range(1, sp.get("frames", 1) + 1)
    ]
    for frames in (sp.get("egg") or {}).values():
        names += frames
    for pose in (sp.get("extras") or {}).values():
        names += pose if isinstance(pose, list) else [pose]
    for stage, frames in (sp.get("waves") or {}).items():
        assert stage in sp["stages"] and stage != "child", f"{species} waves.{stage}"
        names += frames
    # The adult signature pose (species nature N4): an idle pose past the child stage.
    for stage, frames in (sp.get("signature") or {}).items():
        assert stage in sp["stages"] and stage not in ("baby", "child"), (
            f"{species} signature.{stage}"
        )
        names += frames
    for stage, move in (sp.get("moves") or {}).items():
        assert stage in sp["stages"], f"{species} moves.{stage}"
        names += move["frames"]
    for stage, motions in (sp.get("motions") or {}).items():
        assert stage in sp["stages"], f"{species} motions.{stage}"
        for motion in motions.values():
            names += motion["frames"]
    for prop in (sp.get("props") or {}).values():
        names += prop if isinstance(prop, list) else [prop]
    names += list((sp.get("backgrounds") or {}).values())
    # Care-scene frames (the card's _sceneFrames): {"eat": [stages] or true}.
    for act, stages in (sp.get("acts") or {}).items():
        drawn = sp["stages"] if stages is True else stages
        names += [f"{stage}_{act}_{i}" for stage in drawn for i in (1, 2)]
    if sp.get("murk"):
        names.append(sp["murk"])
    missing = [n for n in names if not png(species, n).exists()]
    assert missing == []
    for stage in sp["stages"]:
        for mood in sp["moods"]:
            assert Image.open(png(species, f"{stage}_{mood}_1")).size == (256, 256)
    for stage in sp.get("scale", {}):
        assert stage in sp["stages"]


@pytest.mark.parametrize("world", sorted(WORLDS))
def test_the_first_ready_creature_of_each_world_brings_the_egg_and_scenes(
    world: str,
) -> None:
    ready = [s for s in WORLDS[world]["roster"] if s in READY]
    if not ready:
        pytest.skip("no ready creature yet")
    sp = json.loads((SPRITES / ready[0] / "species.json").read_text())
    assert sp.get("egg") and sp.get("backgrounds", {}).get("day")
    for name in [WORLDS[world].get("emblem"), *WORLDS[world].get("deco", [])]:
        if name:
            assert (SPRITES.parent / "ui" / f"{name}.png").exists(), name


@pytest.mark.parametrize("world", sorted(WORLDS))
def test_each_worlds_deco_pools_are_three_distinct_floor_pieces(world: str) -> None:
    from PIL import Image

    w = WORLDS[world]
    pool = w["deco_pool"]
    assert set(pool) == {"left", "right"}
    for i, side in enumerate(("left", "right")):
        assert len(pool[side]) == 3, (world, side)
        assert pool[side][0] == w["deco"][i], "the first is the world's own"
    names = pool["left"] + pool["right"]
    assert len(set(names)) == 6, f"{world}: a name sits in both pools"
    for name in names:
        assert not name.startswith("season_"), name
        path = SPRITES.parent / "ui" / f"{name}.png"
        assert path.exists(), name
        im = Image.open(path)
        assert im.width == im.height and im.width in (128, 160, 48, 64, 96), (
            name,
            im.size,
        )
        if name.startswith("deco_item_"):
            assert im.size in ((160, 160), (128, 128)) and im.mode == "P", (
                name,
                im.size,
                im.mode,
            )


@pytest.mark.parametrize("species", READY)
def test_reactions_point_at_poses_the_species_has(species: str) -> None:
    sp = json.loads((SPRITES / species / "species.json").read_text())
    for action, pose in (sp.get("reactions") or {}).items():
        assert pose in (sp.get("extras") or {}), f"{species} {action} -> {pose}"


@pytest.mark.parametrize("species", READY)
def test_every_stage_has_a_head_point_on_the_creature(species: str) -> None:
    """Trait flair over the head needs it; a point must sit on the drawn pet."""
    sp = json.loads((SPRITES / species / "species.json").read_text())
    for stage in sp["stages"]:
        x, y = sp["head"][stage]
        assert 0 <= x < 256 and 0 <= y < 224, f"{species} {stage}"
        alpha = (
            Image.open(SPRITES / species / f"{stage}_content_1.png")
            .convert("RGBA")
            .getchannel("A")
        )
        # Something of the pet within a few art pixels below the point.
        assert any(
            alpha.getpixel((min(255, max(0, x + dx)), y + dy)) > 40
            for dx in range(-24, 25, 2)
            for dy in range(0, 33, 2)
        ), f"{species} {stage} {x},{y} isn't on the creature"


def grid_problems(frames: dict[str, Image.Image]) -> list[str]:
    """What breaks one species' grid rule; [] when its frames pass.

    Every creature frame is 256 x 256 and coarsest on 2 px (the 128 art-pixel
    grid). Coarsest, because a 4 px frame also fits 2 px: a frame that is not
    coarsest on 2 px is a leftover 64 grid cut, or finer than the grid allows.
    """
    out = [f"{n} is {im.size}" for n, im in frames.items() if im.size != (256, 256)]
    out += [
        f"{n} on {g} px, species on 2 px"
        for n, im in frames.items()
        if (g := grid.coarsest(im)) != 2
    ]
    return out


def hat_problems(hat: dict, stages: list[str]) -> list[str]:
    """What is wrong with a species.json "hat" map; [] when it reads clean.

    A value is null (no hat fits the pose), [x, y] (the lower of y and the
    scanned head top) or [x, y, "exact"] (the brim top at exactly y). x and y are
    ints on the 256 sprite. A key is a stage or `<stage>_<mood>`.
    """
    out = []
    for key, val in hat.items():
        if key.split("_", 1)[0] not in stages:
            out.append(f"{key}: not a stage or <stage>_<mood>")
        if val is None:
            continue
        ok = (
            isinstance(val, list)
            and len(val) in (2, 3)
            and all(type(v) is int and 0 <= v <= 255 for v in val[:2])
            and (len(val) == 2 or val[2] == "exact")
        )
        if not ok:
            out.append(f'{key}: {val!r} is not null, [x, y] or [x, y, "exact"]')
    return out


@pytest.mark.parametrize("species", READY)
def test_hat_entries_are_null_points_or_exact_points(species: str) -> None:
    sp = json.loads((SPRITES / species / "species.json").read_text())
    assert hat_problems(sp.get("hat") or {}, sp["stages"]) == []


def test_the_hat_rule_takes_the_exact_form_and_rejects_the_rest() -> None:
    stages = ["baby", "child"]
    good = {"baby": [1, 2], "child_cozy": [182, 157, "exact"], "child_mask": None}
    assert hat_problems(good, stages) == []
    for bad in ([1], [1, 2, "snug"], [1, 2, 3], [1.5, 2], [256, 2], [1, -1], "exact"):
        assert hat_problems({"child": bad}, stages), bad
    assert hat_problems({"childe": [1, 2]}, stages)


@pytest.mark.parametrize("species", READY)
def test_every_creature_frame_is_on_the_species_art_grid(species: str) -> None:
    """Stage moods, _2 frames, extras, waves, care scenes and eggs alike."""
    frames = {
        p.stem: Image.open(p)
        for p in sorted((SPRITES / species).glob("*.png"))
        if p.name.startswith(CHARACTER)
    }
    assert frames
    assert grid_problems(frames) == []


@pytest.mark.parametrize("species", READY)
def test_together_art_registration(species: str) -> None:
    """All play frames and their small details have the same 2 px grid."""
    folder = SPRITES / species
    data = json.loads((folder / "species.json").read_text())["together"]
    assert set(data["poses"]) == {"baby", "child", "teen", "adult"}
    custom = set()
    for age, poses in data["poses"].items():
        assert len(poses["contact"]) == 2
        assert all(0 <= n <= 1 for n in poses["contact"])
        if species == "bat":
            assert poses["blanket"] is None
        else:
            left, top, right, bottom = poses["blanket"]
            assert 0 <= left < right <= 256 and 0 <= top < 224 <= bottom <= 256
        for role, frame in data["art"].items():
            if species == "bird" and role == "body":
                assert frame == "pat_1"
                continue
            path = folder / f"{age}_{frame}.png"
            custom.add(path)
            with Image.open(path) as image:
                assert image.size == (256, 256)
                bounds = image.convert("RGBA").getchannel("A").getbbox()
                assert bounds and bounds[1] > 0 and bounds[3] == 224
    assert custom == set(folder.glob("*_together_*.png"))
    assert len(custom) == (24 if species == "bird" else 28)
    for name in data["pieces"].values():
        with Image.open(SPRITES.parent / "ui" / f"{species}_{name}.png") as image:
            assert image.size == (64, 64)
            rgba = np.asarray(image.convert("RGBA"))
            # The two proof species have palette-quantized alpha (253–255).
            alpha = rgba[..., 3]
            assert alpha.min() == 0 and alpha.max() >= 253
            if species not in {"bird", "squirrel"}:
                assert set(np.unique(alpha)) == {0, 255}
            assert np.array_equal(rgba, rgba[::2, ::2].repeat(2, 0).repeat(2, 1))


def move_problems(species: str) -> list[str]:
    """The phone app's drawings of getting about (sprites/README.md, "moves")."""
    folder = SPRITES / species
    problems = []
    named = set()
    for stage, move in (
        json.loads((folder / "species.json").read_text()).get("moves") or {}
    ).items():
        if move["frames"] != [f"{stage}_move_{i}" for i in (1, 2, 3, 4)]:
            problems.append(f"{stage}: four frames in order")
        stride = move.get("stride")
        if stride is not None and not 4 <= stride <= 40:
            problems.append(f"{stage}: stride {stride}")
        for name in move["frames"]:
            named.add(f"{name}.png")
            with Image.open(folder / f"{name}.png") as image:
                bounds = image.convert("RGBA").getchannel("A").getbbox()
                if image.size != (256, 256) or not bounds:
                    problems.append(f"{name}: {image.size}")
                elif stride is not None and bounds[3] != 224:
                    problems.append(f"{name}: a walker's feet at {bounds[3]}")
    if named != {p.name for p in folder.glob("*_move_[1-4].png")}:
        problems.append("a drawing species.json does not name")
    return problems


@pytest.mark.parametrize("species", READY)
def test_the_apps_moves_are_four_drawings_on_the_ground(species: str) -> None:
    assert move_problems(species) == []


MOTIONS = ("idle", "play", "turn", "settle")


def motion_problems(species: str) -> list[str]:
    """The phone app's other drawings (sprites/README.md, "motions")."""
    folder = SPRITES / species
    problems = []
    named = set()
    for stage, motions in (
        json.loads((folder / "species.json").read_text()).get("motions") or {}
    ).items():
        for kind, motion in motions.items():
            if kind not in MOTIONS:
                problems.append(f"{stage}: unknown {kind}")
            if motion["frames"] != [f"{stage}_{kind}_{i}" for i in (1, 2, 3, 4)]:
                problems.append(f"{stage} {kind}: four frames in order")
            for name in motion["frames"]:
                named.add(f"{name}.png")
                with Image.open(folder / f"{name}.png") as image:
                    bounds = image.convert("RGBA").getchannel("A").getbbox()
                    if image.size != (256, 256) or not bounds or bounds[3] != 224:
                        problems.append(f"{name}: {image.size} {bounds}")
    drawn = {
        f"{stage}_{kind}_{i}.png"
        for stage in ("baby", "child", "teen", "adult")
        for kind in MOTIONS
        for i in (1, 2, 3, 4)
        if (folder / f"{stage}_{kind}_{i}.png").exists()
    }
    if named != drawn:
        problems.append("a drawing species.json does not name")
    return problems


@pytest.mark.parametrize("species", READY)
def test_the_apps_motions_are_four_drawings_on_the_ground(species: str) -> None:
    assert motion_problems(species) == []


def test_the_grid_rule_fails_a_64_frame_in_a_128_species() -> None:
    """The gate can fail: one leftover 4 px frame among 2 px ones."""
    rng = np.random.default_rng(0)

    def noise(px: int) -> Image.Image:
        cells = rng.integers(0, 256, (256 // px, 256 // px, 4), np.uint8)
        cells[..., 3] = 255
        return Image.fromarray(cells.repeat(px, 0).repeat(px, 1), "RGBA")

    frames = {f"adult_content_{i}": noise(2) for i in (1, 2)}
    frames["egg_idle_1"] = noise(2)
    assert grid_problems(frames) == []
    frames["adult_content_2"] = noise(4)
    assert grid_problems(frames) == ["adult_content_2 on 4 px, species on 2 px"]
    frames["adult_content_2"] = noise(2).crop((0, 0, 128, 128))
    assert grid_problems(frames) == ["adult_content_2 is (128, 128)"]
    frames["adult_content_2"] = noise(1)
    assert grid_problems(frames) == ["adult_content_2 on 1 px, species on 2 px"]


def test_the_grid_rule_fails_a_species_wholly_on_64() -> None:
    """No 4 px escape: a species with every frame on 4 px fails too."""
    rng = np.random.default_rng(1)
    cells = rng.integers(0, 256, (64, 64, 4), np.uint8)
    cells[..., 3] = 255
    im = Image.fromarray(cells.repeat(4, 0).repeat(4, 1), "RGBA")
    frames = {"adult_content_1": im, "egg_idle_1": im}
    assert grid_problems(frames) == [
        "adult_content_1 on 4 px, species on 2 px",
        "egg_idle_1 on 4 px, species on 2 px",
    ]


def test_every_trait_has_flair_art() -> None:
    from custom_components.virtual_pet.model import TRAITS

    ui = SPRITES.parent / "ui"
    for trait in TRAITS:
        assert (ui / f"flair_{trait}.png").exists() or (
            ui / f"flair_{trait}_1.png"
        ).exists(), trait


@pytest.mark.parametrize("species", READY)
def test_every_creature_has_a_voice(species: str) -> None:
    """Its own sound (one word), a babble's pitch and pace, and 2-3 foods it likes."""
    voice = json.loads((SPRITES / species / "species.json").read_text())["voice"]
    assert re.fullmatch(r"[a-z]+", voice["sound"]), voice["sound"]
    assert 330 <= voice["pitch"] <= 1200
    assert 25 <= voice["pace"] <= 45
    likes = voice["likes"]
    assert 2 <= len(likes) <= 3 and len(set(likes)) == len(likes)
    assert all(isinstance(x, str) and 0 < len(x) <= 16 for x in likes)


def test_creatures_in_one_world_sound_different() -> None:
    for key, world in WORLDS.items():
        sounds = [
            json.loads((SPRITES / s / "species.json").read_text())["voice"]["sound"]
            for s in world.get("roster", [])
            if s in READY
        ]
        assert len(set(sounds)) == len(sounds), key


# Species nature (plan-2026-11-02-species-nature.md section 4): clock, sky, company, habit.
# The table is the test's data, so changing one species is a deliberate diff here too.
NATURE = {
    "bird": ("day", "sun", "social", "performer"),
    "squirrel": ("day", "wind", "solo", "hoarder"),
    "deer": ("dusk", "fog", "social", "watcher"),
    "fox": ("dusk", "snow", "solo", "explorer"),
    "bananaslug": ("night", "rain", "solo", "explorer"),
    "gecko": ("night", "fire", "solo", "groomer"),
    "tarantula": ("night", "fire", "solo", "builder"),
    "tortoise": ("day", "sun", "solo", "basker"),
    "beardeddragon": ("day", "sun", "social", "basker"),
    "ballpython": ("night", "fire", "solo", "watcher"),
    "kitten": ("dusk", "fire", "solo", "groomer"),
    "bunny": ("dusk", "fire", "social", "groomer"),
    "corgi": ("day", "snow", "social", "explorer"),
    "hamster": ("night", "fire", "solo", "hoarder"),
    "ferret": ("dusk", "fire", "social", "hoarder"),
    "otter": ("day", "rain", "social", "groomer"),
    "octopus": ("night", "fog", "solo", "explorer"),
    "seal": ("day", "sun", "social", "basker"),
    "hermitcrab": ("night", "rain", "social", "hoarder"),
    "puffin": ("day", "wind", "social", "builder"),
    "treefrog": ("night", "rain", "social", "performer"),
    "axolotl": ("night", "fog", "solo", "watcher"),
    "pondturtle": ("day", "sun", "solo", "basker"),
    "duckling": ("day", "rain", "social", "explorer"),
    "beaver": ("night", "snow", "social", "builder"),
    "bat": ("night", "moon", "social", "performer"),
    "lunamoth": ("night", "moon", "solo", "performer"),
    "owl": ("night", "fog", "solo", "watcher"),
    "firefly": ("night", "rain", "social", "performer"),
    "opossum": ("night", "fire", "solo", "builder"),
}
NATURE_VALUES = {
    "clock": {"day", "dusk", "night"},
    "sky": {"sun", "rain", "snow", "fog", "wind", "fire", "moon"},
    "company": {"social", "solo"},
    "habit": {
        "hoarder",
        "builder",
        "basker",
        "groomer",
        "explorer",
        "watcher",
        "performer",
    },
}


def pace_of(pace: int) -> str:
    return "quick" if pace >= 40 else "slow" if pace <= 29 else "steady"


@pytest.mark.parametrize("species", READY)
def test_nature_block_is_valid(species: str) -> None:
    sp = json.loads((SPRITES / species / "species.json").read_text())
    nature = sp["nature"]
    assert set(nature) == set(NATURE_VALUES), species
    for key, allowed in NATURE_VALUES.items():
        assert nature[key] in allowed, f"{species} nature.{key}={nature[key]!r}"
    assert "pace" not in nature  # derived from voice.pace
    pace = sp["voice"]["pace"]
    assert isinstance(pace, int) and 20 <= pace <= 50, species
    assert (
        tuple(nature[k] for k in ("clock", "sky", "company", "habit"))
        == NATURE[species]
    )


def test_nature_table_covers_every_ready_species() -> None:
    assert sorted(NATURE) == READY


def test_nature_counts_do_not_drift() -> None:
    from collections import Counter

    def count(i: int) -> dict[str, int]:
        return dict(Counter(row[i] for row in NATURE.values()))

    assert count(0) == {"day": 10, "dusk": 5, "night": 15}
    assert count(1) == {
        "fire": 8,
        "rain": 6,
        "sun": 5,
        "fog": 4,
        "snow": 3,
        "wind": 2,
        "moon": 2,
    }
    assert count(2) == {"social": 15, "solo": 15}
    assert count(3) == {
        "explorer": 5,
        "performer": 5,
        "hoarder": 4,
        "builder": 4,
        "basker": 4,
        "groomer": 4,
        "watcher": 4,
    }
    paces = Counter(
        pace_of(json.loads((SPRITES / s / "species.json").read_text())["voice"]["pace"])
        for s in READY
    )
    assert dict(paces) == {"quick": 10, "steady": 12, "slow": 8}


# The bowl clip (card-care.js bowlCuts; plan care-reactions 5.1): a species with "bowl_rim"
# has a feed bowl whose food reads when clipped from the top in three steps. The same maths
# as the card: the last cut at the rim (on the 4 px art grid), the two before it where the
# three bites are most even. Each bite takes at least 8% of the sprite's opaque pixels.
BOWL_GRID = 4
BOWL_STEP_MIN = 0.08


def bowl_cuts(rows: list[int], rim: float) -> list[int] | None:
    rim_row = round(rim * len(rows) / BOWL_GRID) * BOWL_GRID
    up_to = [0]
    for r in range(rim_row):
        up_to.append(up_to[-1] + rows[r])
    best = None
    for a in range(BOWL_GRID, rim_row, BOWL_GRID):
        for b in range(a + BOWL_GRID, rim_row, BOWL_GRID):
            least = min(up_to[a], up_to[b] - up_to[a], up_to[rim_row] - up_to[b])
            if best is None or least > best[0]:
                best = (least, [a, b, rim_row])
    return best[1] if best else None


@pytest.mark.parametrize("species", READY)
def test_bowl_rim_is_where_the_clip_reads(species: str) -> None:
    sp = json.loads((SPRITES / species / "species.json").read_text())
    rim = sp.get("bowl_rim")
    if rim is None:
        return
    assert isinstance(rim, (int, float)) and 0 < rim < 1, f"{species} bowl_rim {rim}"
    feed = sp["props"]["feed"]
    alpha = np.asarray(Image.open(png(species, feed)).convert("RGBA"))[:, :, 3]
    rows = [int(n) for n in (alpha > 0).sum(axis=1)]
    cuts = bowl_cuts(rows, rim)
    assert cuts, f"{species}: no food above the rim"
    total = sum(rows)
    gone = [sum(rows[:c]) for c in cuts]
    steps = [gone[0] / total, (gone[1] - gone[0]) / total, (gone[2] - gone[1]) / total]
    assert min(steps) >= BOWL_STEP_MIN, (
        f"{species} bites {[round(x, 3) for x in steps]}"
    )


def test_bowl_cuts_balance_the_bites() -> None:
    rows = [0] * 8 + [10] * 24 + [50] * 96  # food rows 8-31, the bowl from 32
    assert bowl_cuts(rows, 0.25) == [16, 24, 32]


# The blanket drape (care reactions D, plan 5.3; card shell-data.js DRAPE). Three shared sizes, each a
# whole 256 px frame (ui/drape_<s|m|l>_<1|2|3>.png, ground line y=224). An entry is [size, left, top,
# right, bottom]: the box in the pet's own frame that the art's last frame is scaled onto, made from the
# pet's asleep_1 alpha box by scripts/drape-table.py (the body's width and 8 px a side, the feet line at
# the bottom, 40% of the body's height up). bat and otter have none (null).
DRAPE_OPT_OUT = {"bat", "otter"}
DRAPE_GROUND = 224
DRAPE_UI = SPRITES.parent / "ui"


def drape_table() -> dict[str, dict[str, tuple[str, int, int, int, int]] | None]:
    src = (ROOT / "src/card/shell-data.js").read_text()
    body = re.search(r"const DRAPE = \{\n(.*?)\n\};", src, re.S).group(1)
    table: dict[str, dict[str, tuple[str, int, int, int, int]] | None] = {}
    for line in body.splitlines():
        m = re.match(r"\s+(\w+): (null|\{(.*)\}),$", line)
        assert m, f"DRAPE line not understood: {line!r}"
        table[m.group(1)] = (
            None
            if m.group(2) == "null"
            else {
                st: (size, int(a), int(b), int(c), int(d))
                for st, size, a, b, c, d in re.findall(
                    r'(\w+): \["(\w)", (\d+), (\d+), (\d+), (\d+)\]', m.group(3)
                )
            }
        )
    return table


def asleep_box(species: str, stage: str) -> tuple[int, int, int, int]:
    alpha = np.asarray(Image.open(png(species, f"{stage}_asleep_1")).convert("RGBA"))[
        :, :, 3
    ]
    ys, xs = np.nonzero(alpha)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def drape_box(size: str, frame: int) -> tuple[int, int, int, int]:
    im = Image.open(DRAPE_UI / f"drape_{size}_{frame}.png").convert("RGBA")
    assert im.size == (256, 256), f"drape_{size}_{frame} is {im.size}"
    box = im.split()[-1].getbbox()
    assert box, f"drape_{size}_{frame} is empty"
    return box


def test_the_drape_table_names_every_species() -> None:
    assert sorted(drape_table()) == READY
    assert {s for s, v in drape_table().items() if v is None} == DRAPE_OPT_OUT


def test_the_drape_art_is_three_frames_of_three_sizes_on_the_ground_line() -> None:
    heights = {"s": 100, "m": 112, "l": 120}
    for size, height in heights.items():
        boxes = [drape_box(size, n) for n in (1, 2, 3)]
        assert all(b[3] == DRAPE_GROUND for b in boxes), (size, boxes)
        assert boxes[2][3] - boxes[2][1] == height, (size, boxes[2])
        # Each step is taller than the one before: the blanket falls over the body.
        assert boxes[0][1] > boxes[1][1] > boxes[2][1], (size, boxes)


def test_the_card_knows_the_art_boxes() -> None:
    src = (ROOT / "src/card/shell-data.js").read_text()
    m = re.search(r"const DRAPE_ART_BOX = \{(.*?)\};", src)
    got = {
        k: tuple(int(v) for v in vals.split(","))
        for k, vals in re.findall(r"(\w): \[([\d, ]+)\]", m.group(1))
    }
    assert got == {s: drape_box(s, 3) for s in "sml"}


@pytest.mark.parametrize("species", READY)
def test_every_drape_entry_sits_on_its_sprite(species: str) -> None:
    entry = drape_table()[species]
    sp = json.loads((SPRITES / species / "species.json").read_text())
    stages = [s for s in sp["stages"] if s != "egg"]
    if species in DRAPE_OPT_OUT:
        assert entry is None
        return
    assert entry is not None and sorted(entry) == sorted(stages), (species, entry)
    for stage in stages:
        size, left, top, right, bottom = entry[stage]
        bl, bt, br, bb = asleep_box(species, stage)
        width, height = br - bl, bb - bt
        # The blanket is the body's width plus a margin: inside the body's box widened by 12% a side
        # (FM, 2026-11-02), and never below the pet's feet line.
        slack = 0.12 * width
        assert bl - slack <= left < right <= br + slack, (
            f"{species} {stage}: drape {left}-{right} against body {bl}-{br}"
        )
        assert bottom <= bb and bottom <= DRAPE_GROUND, (
            f"{species} {stage}: the drape reaches {bottom}, below the feet line {bb}"
        )
        # It covers about 40% of the body's height, so the face stays clear.
        cover = bottom - top
        assert 0.3 * height <= cover <= 0.5 * height or cover == 16, (
            f"{species} {stage}: covers {cover} of {height} px"
        )
        # The size is the art nearest that width, so the scale stays near 1 across.
        art = {s: drape_box(s, 3) for s in "sml"}
        near = min(art, key=lambda s: abs(art[s][2] - art[s][0] - (right - left)))
        assert size == near, f"{species} {stage}: {size}, nearest is {near}"


# Species nature, N3 (plan-2026-11-02-species-nature.md section 8): the field note.
# One hand-written line per species: <clock> · <sky> · <species clause>. The cap is
# the plan's hard ceiling (60); the bench-measured two-line cap, if lower, is set
# in FIELD_NOTE_CAP below once measured (section 8 N3, Q4).
FIELD_NOTE_CAP = 60
FIELD_NOTE_CLOCK = {
    "day": "up with the day",
    "dusk": "livelier at dusk",
    "night": "livelier after dark",
}
FIELD_NOTE_SKY = {
    "sun": "warms up in sun",
    "rain": "perks up in rain",
    "snow": "frisky in snow",
    "fog": "goes quiet in fog",
    "wind": "stirs in the wind",
    "fire": "snug in a warm spot",
    "moon": "stirs at full moon",
}
# The card's NAG list (scripts/copy-scan.js), and the words the notes never use.
NAG = re.compile(r"\b(still|again|why|never|pleas\w*|sad|cry|alone|forgot\w*)\b", re.I)
BANNED = re.compile(r"\b(favou?rite|fond|loves?|best)\b", re.I)


def field_notes() -> dict[str, str]:
    return {
        s: json.loads((SPRITES / s / "species.json").read_text()).get("field_note")
        for s in READY
    }


@pytest.mark.parametrize("species", READY)
def test_field_note_is_valid(species: str) -> None:
    note = field_notes()[species]
    assert isinstance(note, str) and note, species
    assert len(note) <= FIELD_NOTE_CAP, f"{species}: {len(note)} characters"
    assert not re.search(r"[0-9?!]", note), species
    assert not NAG.search(note), species
    assert not BANNED.search(note), species
    assert note == note.strip() and "  " not in note, species
    # Three clauses; the clock and the sky match the species' nature block.
    clock, sky, clause = note.split(" · ")
    nature = json.loads((SPRITES / species / "species.json").read_text())["nature"]
    assert clock == FIELD_NOTE_CLOCK[nature["clock"]], species
    assert sky == FIELD_NOTE_SKY[nature["sky"]], species
    assert clause, species


def test_field_notes_are_distinct_and_cover_every_ready_species() -> None:
    notes = field_notes()
    assert len(notes) == 30 and sorted(notes) == READY
    assert len(set(notes.values())) == len(notes), "two species share a note"
    # Words that would promise a sound the light performers do not make.
    for species in ("firefly", "lunamoth"):
        assert not re.search(r"\b(hum|hums|sing|sings)\b", notes[species]), species


def test_banned_words_match_on_word_boundaries() -> None:
    assert not BANNED.search("a clover glove")
    assert BANNED.search("loves rain") and BANNED.search("fond of sun")


FOODS = "tart toast rice_ball fish_biscuit cocoa fruit_bowl dumpling pancakes muffin star_cookie yogurt onigiri".split()


@pytest.mark.parametrize("food", FOODS)
def test_each_snack_food_is_a_palette_sprite_on_the_grid(food: str) -> None:
    """Art S3: ui/food_<name>.png, 4 frame px per art px, at most 136 x 120."""
    path = SPRITES.parent / "ui" / f"food_{food}.png"
    assert path.exists(), path
    with Image.open(path) as img:
        assert img.mode == "P"
        w, h = img.size
    assert w % 4 == 0 and h % 4 == 0, (w, h)
    assert w <= 136 and h <= 120, (w, h)
