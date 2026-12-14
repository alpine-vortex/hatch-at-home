# ruff: noqa: F811
"""Each pet's picture on its notifications: its frame on a badge in its shell's
colour, and its big days' postcards (look.py), served signed to the phone."""

from __future__ import annotations

from datetime import timedelta
import io

from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import HomeAssistant
from PIL import Image, ImageChops
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_mock_service,
)

from custom_components.virtual_pet import look, model, rates as R
from custom_components.virtual_pet.species import load_catalog

from .test_init import now, setup  # noqa: F401 - now is a fixture


def test_every_finish_has_a_badge_colour():
    """Every finish the card draws has its face here (the card's FINISHES and
    its CSS moulds), so a badge never falls back to a wrong plastic."""
    assert set(look.FACES) == set(R.SHELL_FINISHES)
    for finish in (None, *R.SHELL_FINISHES):
        colour = look.shell_colour("#e8834a", finish)
        assert colour is not None and len(colour) == 7 and colour.startswith("#")
    assert look.shell_colour("#E8834A", None) == "#e8834a"  # the world's own
    assert look.shell_colour("#e8834a", "camo") == "#8fbe62"  # a fixed face
    # A print over the world's plastic: mixed as the card's mixHex.
    assert look.shell_colour("#000000", "speckle") == "#615d56"
    assert look.shell_colour(None, "camo") is None
    assert look.shell_colour("orange", None) is None


def test_a_badge_path_names_only_what_it_draws():
    assert look.path("otter", "child", "hungry", "#E8834A") == (
        "/api/virtual_pet/look/otter/child_hungry/e8834a.png"
    )
    assert look.path("otter", "egg", "hungry", "#e8834a") is None
    assert look.path("otter", "child", "angry", "#e8834a") is None
    assert look.path("../x", "child", "hungry", "#e8834a") is None
    assert look.path("otter", "child", "hungry", "#e8834") is None


def test_the_badge_is_the_pet_on_its_shell_colour():
    body = look.badge("otter", "adult_content", "3f7f8c")
    assert body is not None
    with Image.open(io.BytesIO(body)) as image:
        badge = image.convert("RGBA")
    with Image.open(look.SPRITES / "otter" / "adult_content_1.png") as image:
        sprite = image.convert("RGBA")
    assert badge.size == (look.SIZE, look.SIZE)
    assert badge.getpixel((0, 0))[3] == 0  # round: the corners are clear
    face = badge.getpixel((look.SIZE // 2, look.RING_WIDTH + 6))
    assert face[:3] == (0x3F, 0x7F, 0x8C)  # the face, inside the rim
    rim = badge.getpixel((look.SIZE // 2, look.RING_WIDTH // 2))
    assert rim[:3] == tuple(round(v * look.RING) for v in (0x3F, 0x7F, 0x8C))
    # The sprite unscaled, centred by what it draws: its pixels are the frame's.
    left, top, right, bottom = sprite.getbbox()
    x = look.SIZE // 2 - (left + right) // 2
    y = look.SIZE // 2 - (top + bottom) // 2
    cx, cy = (left + right) // 2, (top + bottom) // 2
    pixel = sprite.getpixel((cx, cy))
    if pixel[3] == 255:
        assert badge.getpixel((cx + x, cy + y)) == pixel
    assert look.badge("otter", "adult_dance", "3f7f8c") is None  # no such frame
    assert look.badge("nobody", "adult_content", "3f7f8c") is None


async def test_the_view_serves_a_signed_badge_and_nothing_else(
    hass: HomeAssistant, now: float, hass_client_no_auth
) -> None:
    await setup(hass)
    client = await hass_client_no_auth()
    path = look.path("otter", "child", "hungry", "#e8834a")
    assert path is not None
    assert (await client.get(path)).status == 401  # never without a login
    signed = async_sign_path(hass, path, timedelta(days=1), use_content_user=True)
    resp = await client.get(signed)
    assert resp.status == 200
    assert resp.content_type == "image/png"
    assert (await resp.read())[:8] == b"\x89PNG\r\n\x1a\n"
    again = await client.get(signed)  # kept in memory: the same bytes
    assert again.status == 200
    for bad in (
        "/api/virtual_pet/look/otter/child_dance/e8834a.png",
        "/api/virtual_pet/look/nobody/child_hungry/e8834a.png",
        "/api/virtual_pet/look/otter/child_hungry/zzzzzz.png",
    ):
        resp = await client.get(
            async_sign_path(hass, bad, timedelta(days=1), use_content_user=True)
        )
        assert resp.status == 404, bad


@pytest.mark.parametrize("finish", [None, "camo", "speckle"])
async def test_a_pets_notification_wears_its_own_shell(
    hass: HomeAssistant, now: float, finish: str | None
) -> None:
    config = await setup(hass)
    pet = config.runtime_data
    pet.state.species = "otter"
    pet.state.age_hours = 30.0
    pet.state.shell_finish = finish
    stage = model.life_stage(pet.state)
    picture = pet._picture("hunger")
    colour = look.shell_colour("#e8834a", finish)
    assert colour is not None
    assert picture is not None
    assert picture.startswith(
        f"/api/virtual_pet/look/otter/{stage}_hungry/{colour[1:]}.png?authSig="
    )
    pet.world_colour = None  # an older worlds.json: the plain frame
    assert pet._picture(None) == (
        f"/virtual_pet/frontend/sprites/otter/{stage}_content_1.png"
    )


def test_every_kind_has_a_postcard_for_every_big_day():
    """Each ready kind has a pose for every moment at every stage and a
    backdrop by day and night, and each world an egg: no big day goes out
    without its picture, and a new kind short of art fails here."""
    catalog = load_catalog()
    for species in catalog.species:
        for stage in look.STAGES:
            for moment in look.POSTCARDS:
                assert look.postcard_pose(species, stage, moment), (species, stage)
        for light in look.LIGHTS:
            assert look.postcard_ground(species, light), (species, light)
    for world in catalog.worlds:
        assert look.world_egg(world), world
    assert look.world_egg("nowhere") is None
    # Only the events the phones hear about, each to a moment it draws.
    assert set(look.MOMENT_OF.values()) == set(look.POSTCARDS)


def test_a_postcard_path_names_only_what_it_draws():
    assert look.postcard_path(
        "woodland", "otter", "baby", "snow", "day", "#E8834A"
    ) == ("/api/virtual_pet/postcard/woodland/otter/baby/snow/day/e8834a.png")
    for bad in (
        ("Wood land", "otter", "baby", "snow", "day", "e8834a"),
        ("woodland", "../x", "baby", "snow", "day", "e8834a"),
        ("woodland", "otter", "egg", "snow", "day", "e8834a"),
        ("woodland", "otter", "baby", "party", "day", "e8834a"),
        ("woodland", "otter", "baby", "snow", "dusk", "e8834a"),
        ("woodland", "otter", "baby", "snow", "day", "e8834"),
    ):
        assert look.postcard_path(*bad) is None, bad


def _picture(body: bytes | None) -> Image.Image:
    assert body is not None
    with Image.open(io.BytesIO(body)) as image:
        return image.convert("RGB")


def test_a_postcard_is_the_moment_framed_in_its_shell():
    card = _picture(
        look.postcard("woodland", "otter", "baby", "hatched", "day", "3f7f8c")
    )
    w, h = (look.SCENE[0] + 2 * look.EDGE), (look.SCENE[1] + 2 * look.EDGE)
    assert card.size == (w * look.SCENE_SCALE, h * look.SCENE_SCALE)  # about 2:1
    assert card.getpixel((0, 0)) == (0x3F, 0x7F, 0x8C)  # its shell's colour round it
    # Whole pixels only: halved and doubled again, nothing changes.
    small = card.resize((w, h), Image.Resampling.NEAREST)
    again = small.resize(card.size, Image.Resampling.NEAREST)
    assert ImageChops.difference(card, again).getbbox() is None
    # Snow and frost are the card's frost on the glass, in the corners; snow
    # adds flakes. Night is its night backdrop.
    corner = (look.EDGE * look.SCENE_SCALE + 4,) * 2
    frost = _picture(
        look.postcard("woodland", "otter", "baby", "frost", "day", "3f7f8c")
    )
    snow = _picture(look.postcard("woodland", "otter", "baby", "snow", "day", "3f7f8c"))
    plain = _picture(
        look.postcard("woodland", "otter", "baby", "trait", "day", "3f7f8c")
    )
    assert sum(frost.getpixel(corner)) > sum(plain.getpixel(corner))
    centre = (card.width // 2, 0, card.width, card.height // 3)
    assert ImageChops.difference(snow.crop(centre), plain.crop(centre)).getbbox()
    night = _picture(
        look.postcard("woodland", "otter", "baby", "trait", "night", "3f7f8c")
    )
    assert ImageChops.difference(night, plain).getbbox()
    # A parent's egg is its world's egg: none without one.
    assert look.postcard("woodland", "otter", "adult", "egg", "day", "3f7f8c")
    assert look.postcard("nowhere", "otter", "adult", "egg", "day", "3f7f8c") is None
    assert (
        look.postcard("woodland", "nobody", "adult", "trait", "day", "3f7f8c") is None
    )


async def test_the_view_serves_a_signed_postcard_and_nothing_else(
    hass: HomeAssistant, now: float, hass_client_no_auth
) -> None:
    await setup(hass)
    client = await hass_client_no_auth()
    path = look.postcard_path("woodland", "otter", "child", "grown", "day", "#e8834a")
    assert path is not None
    assert (await client.get(path)).status == 401  # never without a login
    signed = async_sign_path(hass, path, timedelta(days=1), use_content_user=True)
    resp = await client.get(signed)
    assert resp.status == 200
    assert resp.content_type == "image/png"
    body = await resp.read()
    assert (await (await client.get(signed)).read()) == body  # kept in memory
    for bad in (
        "/api/virtual_pet/postcard/woodland/otter/child/party/day/e8834a.png",
        "/api/virtual_pet/postcard/woodland/nobody/child/grown/day/e8834a.png",
        "/api/virtual_pet/postcard/nowhere/otter/adult/egg/day/e8834a.png",
        "/api/virtual_pet/postcard/woodland/otter/child/grown/dusk/e8834a.png",
    ):
        resp = await client.get(
            async_sign_path(hass, bad, timedelta(days=1), use_content_user=True)
        )
        assert resp.status == 404, bad


async def test_a_big_day_sends_its_postcard(hass: HomeAssistant, now: float) -> None:
    """A life event's push carries the moment's picture, signed; a call or a
    holiday morning carries none."""
    config = await setup(hass)
    pet = config.runtime_data
    me = await hass.auth.async_create_user("Me")
    MockConfigEntry(
        domain="mobile_app", data={"user_id": me.id, "device_name": "My Phone"}
    ).add_to_hass(hass)
    mine = async_mock_service(hass, "notify", "mobile_app_my_phone")
    pet.state.notify_users = [me.id]
    pet.state.species = "otter"
    pet.state.age_hours = 30.0
    stage = model.life_stage(pet.state)
    pet._notify({"type": "first_snow"}, False)
    await hass.async_block_till_done()
    [push] = mine
    assert push.data["data"]["image"].startswith(
        f"/api/virtual_pet/postcard/woodland/otter/{stage}/snow/day/e8834a.png?authSig="
    )
    assert push.data["data"]["icon_url"]  # its look stays beside the words
    hass.states.async_set("sun.sun", "below_horizon")
    assert "/trait/night/" in (pet._postcard({"type": "trait_learned"}) or "")
    egg = pet._postcard({"type": "egg_laid", "parent_species": "otter"})
    assert egg and egg.startswith("/api/virtual_pet/postcard/woodland/otter/adult/egg/")
    assert pet._postcard({"type": "call_started", "reason": "hunger"}) is None
    assert pet._postcard({"type": "holiday", "holiday": "halloween"}) is None
    pet.world_colour = None  # an older worlds.json: no colour, no postcard
    assert pet._postcard({"type": "first_snow"}) is None
