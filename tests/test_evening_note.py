# ruff: noqa: F811
"""The evening note (the pet's evening_note option, off by default): one quiet
note in the hour before bedtime about its day, from its world only."""

from __future__ import annotations

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import CoreState, HomeAssistant
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_mock_service,
)

from custom_components.virtual_pet import model, notify
from custom_components.virtual_pet.const import CONF_EVENING_NOTE

from .test_init import now, setup  # noqa: F401 - now is a fixture

UTC = ZoneInfo("UTC")


def at(stamp: str) -> datetime:
    return datetime.fromisoformat(stamp).replace(tzinfo=UTC)


def test_its_evening_is_the_hour_before_bedtime():
    eleven = time(23, 0)
    # From its own minute of the hour (at most 40 in) to bedtime.
    assert model.evening_of(at("2026-12-14 22:40"), eleven, "a") == "2026-12-14"
    assert model.evening_of(at("2026-12-14 22:59"), eleven, "a") == "2026-12-14"
    assert model.evening_of(at("2026-12-14 21:59"), eleven, "a") is None
    assert model.evening_of(at("2026-12-14 23:00"), eleven, "a") is None
    spread = model.evening_spread("a", "2026-12-14")
    first = at("2026-12-14 22:00") + timedelta(minutes=spread)
    assert model.evening_of(first, eleven, "a") == "2026-12-14"
    if spread:
        assert model.evening_of(first - timedelta(minutes=1), eleven, "a") is None
    # A bedtime after midnight: the evening keeps the day it started on.
    late = time(0, 30)
    assert model.evening_of(at("2026-12-15 00:10"), late, "a") == "2026-12-14"
    assert model.evening_of(at("2026-12-15 00:30"), late, "a") is None


def test_two_pets_write_at_their_own_minutes():
    """Each pet at its own minute, a new one each day: two pets don't write
    at once every evening, nor the same one first."""
    days = [f"2026-12-{d:02d}" for d in range(1, 15)]
    a = [model.evening_spread("pet_a", d) for d in days]
    b = [model.evening_spread("pet_b", d) for d in days]
    assert all(0 <= m < 40 for m in a + b)  # always 20 min or more before bed
    assert a != b and len(set(a)) > 1
    assert {x < y for x, y in zip(a, b, strict=True)} == {True, False}


def test_the_day_keeps_its_first_find_and_its_note_once():
    state = model.PetState.new("Pip", 0.0)
    first = at("2026-12-14 09:00").timestamp()
    assert model.add_find(state, first, "2026-12-14", "woodland", "acorn", {})
    assert model.add_find(state, first + 60, "2026-12-14", "woodland", "pinecone", {})
    assert [s["id"] for s in state.dream_seeds if s["kind"] == "find"] == ["pinecone"]
    assert state.social["2026-12-14"]["find"] == "acorn"  # the first stays
    assert model.evening_mark(state, "2026-12-14")
    assert not model.evening_mark(state, "2026-12-14")
    kept = model.social_from(state.social)["2026-12-14"]  # through a restart
    assert kept["find"] == "acorn" and kept["evening"] == "sent"
    # The week strip shows neither.
    assert model.week_strip(state, "2026-12-14") == []


def test_the_note_tells_its_day_in_its_own_words():
    assert (
        notify.evening("Pip", "2026-12-14", "chickadee", "a pine cone")
        == "the chickadee came by today, and I found a pine cone! ♥"
    )
    assert (
        notify.evening("Pip", "d", "chickadee", None)
        == "the chickadee came by today! ♥"
    )
    assert notify.evening("Pip", "d", None, "an acorn", "soft") == (
        "I found an acorn today. ♥"
    )
    quiet = notify.evening("Pip", "2026-12-14", None, None)
    assert quiet.endswith(" ☾") and quiet[:-2] in {
        f"{q}." for q in notify.EVENING_QUIET
    }
    # A nickname goes before the mark, as on every note.
    assert notify.to_friend("I found an acorn today! ♥", "bean") == (
        "I found an acorn today, bean! ♥"
    )


async def test_an_evening_note_comes_once_and_only_if_asked_for(
    hass: HomeAssistant, now: float, freezer: FrozenDateTimeFactory
) -> None:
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
    freezer.move_to("2026-10-26 22:45:00+00:00")  # bedtime 23:00
    pet._evening_note()
    await hass.async_block_till_done()
    assert mine == []  # off by default
    freezer.move_to("2026-10-26 21:00:00+00:00")  # the reload's tick: too early
    hass.config_entries.async_update_entry(
        config, options={**config.options, CONF_EVENING_NOTE: True}
    )
    await hass.async_block_till_done()
    assert mine == []
    pet = config.runtime_data
    pet.state.notify_users = [me.id]
    pet.state.species = "otter"
    pet.state.age_hours = 30.0
    pet.state.asleep = True
    freezer.move_to("2026-10-26 22:45:00+00:00")  # past its own minute
    pet._evening_note()
    await hass.async_block_till_done()
    assert mine == []  # not from a pet already asleep
    pet.state.asleep = False
    model.week_mark(pet.state, "2026-10-26", "visit", pet.visitors[0]["id"])
    model.add_find(
        pet.state,
        freezer().timestamp(),
        "2026-10-26",
        pet.world,
        pet.finds[0]["id"],
        {},
    )
    day = pet.state.social["2026-10-26"]  # the day's own visitor and first find
    visitor = next(v["name"] for v in pet.visitors if v["id"] == day["visit"])
    find = next(f["a"] for f in pet.finds if f["id"] == day["find"])
    hass.set_state(CoreState.starting)
    pet._evening_note()
    await hass.async_block_till_done()
    assert mine == []
    assert "evening" not in day
    hass.set_state(CoreState.running)
    pet._evening_note()
    pet._evening_note()  # the next tick: once an evening
    await hass.async_block_till_done()
    [note] = mine
    assert note.data["message"] == notify.evening(
        "Pip", "2026-10-26", visitor, find, pet.character.style
    )
    assert note.data["title"] == "Pip"
    assert note.data["data"]["tag"] == "virtual_pet_test_pet_evening"
    assert note.data["data"]["push"] == {"interruption-level": "passive"}
    assert note.data["data"]["icon_url"]
    assert "image" not in note.data["data"]
    freezer.move_to("2026-10-26 23:10:00+00:00")  # after bedtime: none
    pet.state.social["2026-10-27"] = {"visitor": False, "links": []}
    pet._evening_note()
    await hass.async_block_till_done()
    assert len(mine) == 1
