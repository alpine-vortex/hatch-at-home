"""Each pet's picture on its phone notifications: its frame on a round badge in
its own shell's colour, so two pets of one kind are told apart at a glance;
and on its big days a postcard, the moment as the card would show it.

Both are drawn here (Pillow, which Home Assistant ships) and served by
authenticated views (LookView, PostcardView); a notification carries a signed
path (the coordinator signs it, as Home Assistant does for media), so the phone
can fetch it from this house's Home Assistant with or without its own login.
The art is the integration's own; nothing is drawn from anything a person typed.
"""

from __future__ import annotations

from collections import OrderedDict
from collections.abc import Callable
import io
import json
from pathlib import Path
import random
import re
from typing import Any

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .species import FRONTEND_DIR

URL = "/api/virtual_pet/look"
SPRITES = FRONTEND_DIR / "sprites"
STAGES = ("baby", "child", "teen", "adult")
MOODS = ("content", "hungry", "bored", "sleepy", "dirty", "sick")
SPECIES = re.compile(r"[a-z0-9_]{1,40}")
FRAME = re.compile(rf"({'|'.join(STAGES)})_({'|'.join(MOODS)})")
COLOUR = re.compile(r"[0-9a-f]{6}")
SIZE = 320  # the badge; the 256 px sprite sits on it unscaled (crisp pixels)
RING = 0.72  # the rim: the face this much as bright
RING_WIDTH = 14

# Postcards: a life event's notification carries the moment as a picture.
POSTCARD_URL = "/api/virtual_pet/postcard"
WORLD = re.compile(r"[a-z]{1,20}")
# The events that send one, and their moment.
MOMENT_OF = {
    "hatched": "hatched",
    "stage_changed": "grown",  # only grown up reaches the phones
    "trait_learned": "trait",
    "trait_deepened": "trait",
    "first_snow": "snow",
    "first_frost": "frost",
    "egg_laid": "egg",
}
# A moment's poses, the first its kind has at that stage (a child has no cheer),
# and what else is in the picture.
POSTCARDS: dict[str, tuple[tuple[str, ...], str | None]] = {
    "hatched": (("cheer", "excited", "content"), None),
    "grown": (("cheer", "excited", "content"), None),
    "trait": (("excited", "cheer", "content"), None),
    "snow": (("excited", "content"), "snow"),
    "frost": (("cozy", "content"), "frost"),
    "egg": (("aww", "cozy", "content"), "egg"),  # the parent, by the world's egg
}
LIGHTS = ("day", "night")
SCENE = (512, 256)  # its backdrop (512 x 384) at 1:1, cut 2:1 (Android's big picture)
SCENE_SCALE = 2  # then doubled, in whole pixels: crisp on a phone
EDGE = 6  # the shell's colour round it, before doubling
# The card's snow is frost on the glass (style.js, .hw.glass b:nth-child(1)):
# hard rings at each corner, larger at top left and bottom right.
FROST = (238, 247, 255)
FROST_ALPHAS = (0.85, 0.5, 0.22)
FROST_RADII = ((36, 60, 88), (32, 52, 76))

# A finish's main colour (the card's FINISHES face, or its CSS mould's middle
# band): a colour, or (mix, weight) with the world's colour as the card's mixHex
# does (weight on the world's colour). None: the world's colour itself.
FACES: dict[str, str | tuple[str, float] | None] = {
    "woodland": None,
    "aqua": "#52cbcf",
    "grove": "#74bd62",
    "celestial": "#6255bb",
    "dune": None,
    "clear": None,
    "glitter": None,
    "glow": None,
    "speckle": ("#fff4e2", 0.62),
    "stripes": None,
    "hearts": ("#ffd5e4", 0.7),
    "stars": ("#3b3d99", 0.35),
    "gingham": ("#fff5e0", 0.6),
    "dots": None,
    "camo": "#8fbe62",
    "waves": ("#5fb6d8", 0.55),
    "scales": ("#4fa7c8", 0.6),
    "leaves": "#f6efd6",
    "paws": ("#ffe3c2", 0.75),
    "constellation": "#3a3990",
    "rainbow": "#9ed4f2",
    "twotone": ("#fff4e6", 0.16),
    "sunset": "#ff9f62",
    "smoke": "#4a4352",
}


def _rgb(hex_colour: str) -> tuple[int, int, int]:
    return (
        int(hex_colour[1:3], 16),
        int(hex_colour[3:5], 16),
        int(hex_colour[5:7], 16),
    )


def shell_colour(world: str | None, finish: str | None) -> str | None:
    """The pet's shell colour as the badge wears it ("#rrggbb"): its world's
    plastic, or its finish's face over it. None without a world colour."""
    if not isinstance(world, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", world):
        return None
    world = world.lower()
    face = FACES.get(finish or "")
    if face is None:
        return world
    if isinstance(face, str):
        return face
    other, weight = face
    mixed = (
        round(a * weight + b * (1 - weight))
        for a, b in zip(_rgb(world), _rgb(other), strict=True)
    )
    return "#" + "".join(f"{v:02x}" for v in mixed)


def path(species: str, stage: str, mood: str, colour: str) -> str | None:
    """The badge's path (unsigned), or None for a frame it doesn't draw."""
    frame = f"{stage}_{mood}"
    hex_colour = colour.lstrip("#").lower()
    if not (
        SPECIES.fullmatch(species)
        and FRAME.fullmatch(frame)
        and COLOUR.fullmatch(hex_colour)
    ):
        return None
    return f"{URL}/{species}/{frame}/{hex_colour}.png"


def badge(species: str, frame: str, hex_colour: str) -> bytes | None:
    """The badge as PNG bytes, or None if the kind has no such frame.
    Blocking (Pillow and the disk): run it in the executor."""
    from PIL import Image, ImageDraw  # noqa: PLC0415 - only when a phone asks

    sprite = SPRITES / species / f"{frame}_1.png"
    if sprite.parent.parent != SPRITES or not sprite.is_file():
        return None
    face = _rgb(f"#{hex_colour}")
    rim = tuple(round(v * RING) for v in face)
    # The disc drawn four times as large and scaled down: a smooth edge.
    big = SIZE * 4
    disc = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(disc)
    draw.ellipse((0, 0, big - 1, big - 1), fill=(*rim, 255))
    inset = RING_WIDTH * 4
    draw.ellipse((inset, inset, big - 1 - inset, big - 1 - inset), fill=(*face, 255))
    out = disc.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    with Image.open(sprite) as image:
        pet = image.convert("RGBA")
    box = pet.getbbox() or (0, 0, pet.width, pet.height)
    # Centred by what is drawn (a sprite sits low in its frame), never scaled.
    x = SIZE // 2 - (box[0] + box[2]) // 2
    y = SIZE // 2 - (box[1] + box[3]) // 2
    out.alpha_composite(pet, (x, y))
    buffer = io.BytesIO()
    out.save(buffer, "PNG", optimize=True)
    return buffer.getvalue()


def postcard_path(
    world: str, species: str, stage: str, moment: str, light: str, colour: str
) -> str | None:
    """A postcard's path (unsigned), or None for one it doesn't draw."""
    hex_colour = colour.lstrip("#").lower()
    if not (
        WORLD.fullmatch(world)
        and SPECIES.fullmatch(species)
        and stage in STAGES
        and moment in POSTCARDS
        and light in LIGHTS
        and COLOUR.fullmatch(hex_colour)
    ):
        return None
    return f"{POSTCARD_URL}/{world}/{species}/{stage}/{moment}/{light}/{hex_colour}.png"


def _sprite(name: str, species: str) -> Path | None:
    """A sprite name as the card finds it (spriteSrc): "kind/frame" in the
    sprites folder, else the kind's own. None if missing or outside it."""
    path = SPRITES / f"{name if '/' in name else f'{species}/{name}'}.png"
    try:
        path.resolve().relative_to(SPRITES.resolve())
    except ValueError:
        return None
    return path if path.is_file() else None


def _kind(species: str) -> dict[str, Any]:
    path = SPRITES / species / "species.json"
    if path.parent.parent != SPRITES or not path.is_file():
        return {}
    kind = json.loads(path.read_text(encoding="utf-8"))
    return kind if isinstance(kind, dict) else {}


def postcard_pose(species: str, stage: str, moment: str) -> Path | None:
    """The moment's frame: its first pose the kind has at that stage."""
    for mood in POSTCARDS[moment][0]:
        if path := _sprite(f"{stage}_{mood}_1", species):
            return path
    return None


def postcard_ground(species: str, light: str) -> Path | None:
    """Its own backdrop, by day or night (else its day's, else any)."""
    grounds = _kind(species).get("backgrounds") or {}
    for name in (grounds.get(light), grounds.get("day"), *grounds.values()):
        if isinstance(name, str) and (path := _sprite(name, species)):
            return path
    return None


def world_egg(world: str) -> Path | None:
    """The world's egg as the card draws it: the first on its roster with one."""
    worlds = json.loads((FRONTEND_DIR / "worlds.json").read_text(encoding="utf-8"))
    for kind in (worlds.get(world) or {}).get("roster", []):
        idle = (_kind(kind).get("egg") or {}).get("idle")
        if idle and (path := _sprite(idle[0], kind)):
            return path
    return None


def _frost(scene: Any) -> None:
    from PIL import Image, ImageDraw  # noqa: PLC0415

    w, h = scene.size
    layer = Image.new("RGBA", scene.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    big, small = FROST_RADII
    for (cx, cy), radii in (
        ((0, 0), big),
        ((w, 0), small),
        ((0, h), small),
        ((w, h), big),
    ):
        # The outer ring first, each inner one over it: hard steps, no blur.
        for alpha, r in zip(reversed(FROST_ALPHAS), reversed(radii), strict=True):
            fill = (*FROST, round(alpha * 0.9 * 255))  # the layer's .9
            draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill)
    scene.alpha_composite(layer)


def _flakes(scene: Any) -> None:
    from PIL import ImageDraw  # noqa: PLC0415

    draw = ImageDraw.Draw(scene)
    rng = random.Random(2)  # the same flakes on every postcard
    w, h = scene.size
    for _ in range(38):
        x, y = rng.randrange(4, w - 6), rng.randrange(4, h - 6)
        size = rng.choice((2, 2, 3))
        draw.rectangle((x, y, x + size - 1, y + size - 1), fill=(*FROST, 235))


def postcard(
    world: str, species: str, stage: str, moment: str, light: str, hex_colour: str
) -> bytes | None:
    """The moment as the card would show it, framed in the shell's colour, as
    PNG bytes; None if the kind or world lacks the art. Blocking (Pillow and
    the disk): run it in the executor."""
    from PIL import Image  # noqa: PLC0415 - only when a phone asks

    pose = postcard_pose(species, stage, moment)
    ground = postcard_ground(species, light)
    extra = POSTCARDS[moment][1]
    egg_art = world_egg(world) if extra == "egg" else None
    if pose is None or ground is None or (extra == "egg" and egg_art is None):
        return None
    with Image.open(ground) as image:
        scene = image.convert("RGBA")
    with Image.open(pose) as image:
        pet = image.convert("RGBA")
    # Where the card stands it: centred, its frame's foot 4% above the bottom.
    foot = scene.height - round(scene.height * 0.04)
    x = (scene.width - pet.width) // 2 - (pet.width // 4 if egg_art else 0)
    top = foot - pet.height
    if egg_art:
        with Image.open(egg_art) as image:
            egg = image.convert("RGBA")
        scene.alpha_composite(egg, (x + pet.width * 3 // 4, foot - egg.height))
    scene.alpha_composite(pet, (x, top))
    # The 2:1 cut: as low as it goes, with the pet's head always in it.
    head = top + (pet.getbbox() or (0, 0, 0, 0))[1]
    y0 = max(0, min(scene.height - SCENE[1], head - 14))
    scene = scene.crop((0, y0, SCENE[0], y0 + SCENE[1]))
    if extra in ("snow", "frost"):
        _frost(scene)
    if extra == "snow":
        _flakes(scene)
    face = _rgb(f"#{hex_colour}")
    card = Image.new("RGBA", (SCENE[0] + 2 * EDGE, SCENE[1] + 2 * EDGE), (*face, 255))
    card.alpha_composite(scene, (EDGE, EDGE))
    out = card.convert("RGB").resize(
        (card.width * SCENE_SCALE, card.height * SCENE_SCALE), Image.Resampling.NEAREST
    )
    buffer = io.BytesIO()
    out.save(buffer, "PNG", optimize=True)
    return buffer.getvalue()


class _PictureView(HomeAssistantView):
    """A drawn picture, kept a while in memory (the newest few)."""

    requires_auth = True
    keep = 64
    _kept: OrderedDict[tuple[str, ...], bytes]

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._kept = OrderedDict()

    async def _serve(
        self, draw: Callable[..., bytes | None], *key: str
    ) -> web.Response:
        body = self._kept.get(key)
        if body is None:
            body = await self.hass.async_add_executor_job(draw, *key)
            if body is None:
                return web.Response(status=404)
            self._kept[key] = body
            while len(self._kept) > self.keep:
                self._kept.popitem(last=False)
        else:
            self._kept.move_to_end(key)
        headers: dict[str, Any] = {"Cache-Control": "private, max-age=86400"}
        return web.Response(body=body, content_type="image/png", headers=headers)


class LookView(_PictureView):
    """GET a pet's badge: /api/virtual_pet/look/<kind>/<stage>_<mood>/<rrggbb>.png.

    Authenticated (a notification carries a signed path). Only the kinds and
    frames on disk, in any colour."""

    url = URL + "/{species}/{frame}/{colour}.png"
    name = "api:virtual_pet:look"

    async def get(
        self, request: web.Request, species: str, frame: str, colour: str
    ) -> web.Response:
        if not (
            SPECIES.fullmatch(species)
            and FRAME.fullmatch(frame)
            and COLOUR.fullmatch(colour)
        ):
            return web.Response(status=404)
        return await self._serve(badge, species, frame, colour)


class PostcardView(_PictureView):
    """GET a postcard: /api/virtual_pet/postcard/<world>/<kind>/<stage>/<moment>/
    <day|night>/<rrggbb>.png. Authenticated, as LookView; the moment names the
    pose and the props, so no sprite name comes from outside."""

    url = POSTCARD_URL + "/{world}/{species}/{stage}/{moment}/{light}/{colour}.png"
    name = "api:virtual_pet:postcard"
    keep = 16  # about 200 kB each

    async def get(
        self,
        request: web.Request,
        world: str,
        species: str,
        stage: str,
        moment: str,
        light: str,
        colour: str,
    ) -> web.Response:
        if postcard_path(world, species, stage, moment, light, colour) is None:
            return web.Response(status=404)
        return await self._serve(postcard, world, species, stage, moment, light, colour)
