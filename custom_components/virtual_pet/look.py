"""Each pet's picture on its phone notifications: its frame on a round badge in
its own shell's colour, so two pets of one kind are told apart at a glance.

The badge is drawn here (Pillow, which Home Assistant ships) and served by
LookView, an authenticated view; a notification carries a signed path to it
(the coordinator signs it, as Home Assistant does for media), so the phone can
fetch it from this house's Home Assistant with or without its own login. The
art is the integration's own; nothing is drawn from anything a person typed.
"""

from __future__ import annotations

from collections import OrderedDict
import io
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


class LookView(HomeAssistantView):
    """GET a pet's badge: /api/virtual_pet/look/<kind>/<stage>_<mood>/<rrggbb>.png.

    Authenticated (a notification carries a signed path). Only the kinds and
    frames on disk, in any colour; each answer is kept a while in memory."""

    url = URL + "/{species}/{frame}/{colour}.png"
    name = "api:virtual_pet:look"
    requires_auth = True
    _kept: OrderedDict[tuple[str, str, str], bytes]

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._kept = OrderedDict()

    async def get(
        self, request: web.Request, species: str, frame: str, colour: str
    ) -> web.Response:
        if not (
            SPECIES.fullmatch(species)
            and FRAME.fullmatch(frame)
            and COLOUR.fullmatch(colour)
        ):
            return web.Response(status=404)
        key = (species, frame, colour)
        body = self._kept.get(key)
        if body is None:
            body = await self.hass.async_add_executor_job(badge, species, frame, colour)
            if body is None:
                return web.Response(status=404)
            self._kept[key] = body
            while len(self._kept) > 64:
                self._kept.popitem(last=False)
        else:
            self._kept.move_to_end(key)
        headers: dict[str, Any] = {"Cache-Control": "private, max-age=86400"}
        return web.Response(body=body, content_type="image/png", headers=headers)
