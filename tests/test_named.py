"""Deeds D4: the household hears who did it, by account and not by display name
(docs/plan-2026-12-23-deeds-and-memory.md)."""

from __future__ import annotations

import json
from typing import Any

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import Context, HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.virtual_pet import diagnostics, rates as R
from custom_components.virtual_pet.const import DOMAIN

from .test_init import STORE_KEY, game, hatched_pet, setup


async def press(hass: HomeAssistant, button: str, user: Any = None) -> None:
    await hass.services.async_call(
        "button",
        "press",
        {"entity_id": f"button.pip_{button}"},
        blocking=True,
        context=Context(user_id=user.id) if user else None,
    )


async def named(hass: HomeAssistant, user: Any, **data: Any) -> list[dict[str, Any]]:
    """The `named` notes of this person's look, from a card that knows them."""
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    coordinator._visits.clear()
    reply = await hass.services.async_call(
        DOMAIN,
        "visit",
        {"entity_id": "sensor.pip_mood", "knows": ["named"], **data},
        blocking=True,
        return_response=True,
        context=Context(user_id=user.id),
    )
    return [n for n in reply["notes"] if n["kind"] == "named"]


async def test_a_care_row_keeps_its_account_off_the_sensor_and_the_dump(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 15:00:00+00:00")
    me = await hass.auth.async_create_user("Sam", group_ids=["system-admin"])
    # Two accounts, one display name: only the account tells them apart.
    twin = await hass.auth.async_create_user("Sam", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), sick=True)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    await press(hass, "medicine", me)
    freezer.tick(60)
    await press(hass, "feed", twin)
    freezer.tick(60)
    await press(hass, "clean")  # an automation: nobody's
    rows = coordinator.state.care_log
    assert [(r["action"], r.get("who")) for r in rows] == [
        ("clean", None),
        ("feed", twin.id),
        ("medicine", me.id),
    ]
    log = hass.states.get("sensor.pip_last_care").attributes["log"]
    assert [e["action"] for e in log] == ["clean", "feed", "medicine"]
    assert all("who" not in e for e in log)
    states = json.dumps([s.attributes for s in hass.states.async_all()], default=str)
    assert me.id not in states and twin.id not in states
    # Each person's private view lists the rows another account wrote, as the
    # sensor writes their time: never their own, never an automation's.
    assert coordinator._mine(me.id)["others_care"] == [log[1]["at"]]
    assert coordinator._mine(twin.id)["others_care"] == [log[2]["at"]]
    dump = await diagnostics.async_get_config_entry_diagnostics(
        hass, hass.config_entries.async_entries(DOMAIN)[0]
    )
    assert me.id not in json.dumps(dump, default=str)
    # Forget my data: the account goes, the row and its shown name stay.
    await coordinator.async_forget_games(me.id)
    assert [(r["action"], r.get("who")) for r in rows][2] == ("medicine", None)
    assert rows[2]["by"] == "Sam"
    assert coordinator._mine(twin.id)["others_care"] == []


async def test_a_game_row_is_its_players_and_a_shared_screens_is_nobodys(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 15:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), happiness=50.0)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    await game(hass, user=me)
    for _ in range(5):
        await game(hass, user=me, guess="left")
    assert [r.get("who") for r in coordinator.state.care_log] == [me.id]
    freezer.tick(3600)
    await game(hass, user=me, shared=True)
    for _ in range(5):
        await game(hass, user=me, shared=True, guess="left")
    rows = coordinator.state.care_log
    assert len(rows) == 2 and "who" not in rows[0]


async def test_last_nights_tuck_by_someone_else_is_said_with_their_name(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 21:00:00+00:00")
    me = await hass.auth.async_create_user("Ada", group_ids=["system-admin"])
    sam = await hass.auth.async_create_user("Sam Carter", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp())
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    assert "named" in coordinator._mine(me.id)["visit_knows"]
    await hass.services.async_call(
        "switch",
        "turn_on",
        {"entity_id": "switch.pip_lights_out"},
        blocking=True,
        context=Context(user_id=sam.id),
    )
    freezer.move_to("2026-12-24 08:00:00+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    await coordinator.async_set_lights_out(False)
    assert coordinator._awake()
    # An older card names no such kind: nothing is made, nothing is spent.
    reply = await coordinator.async_visit(me.id)
    assert all(n["kind"] != "named" for n in reply["notes"])
    # The one who tucked it hears their own thanks, never their own name.
    assert await named(hass, sam) == []
    note = {"kind": "named", "what": "tuck", "name": "Sam Carter"}
    assert await named(hass, me) == [note]
    assert await named(hass, me) == []  # once
    # Never on a sensor: the visit's reply only.
    states = json.dumps([s.attributes for s in hass.states.async_all()], default=str)
    assert "Sam Carter" not in states


async def test_a_tuck_is_named_only_in_the_morning_after_and_not_for_a_gone_account(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-24 13:00:00+00:00")
    me = await hass.auth.async_create_user("Ada", group_ids=["system-admin"])
    sam = await hass.auth.async_create_user("Sam", group_ids=["system-admin"])
    now = dt_util.utcnow().timestamp()
    bonds = {
        sam.id: {"points": 5, "tucked_at": now - 16 * 3600},
        "gone-account": {"points": 5, "tucked_at": now - 15 * 3600},
    }
    hass_storage[STORE_KEY] = hatched_pet(now, bonds=bonds)
    await setup(hass)
    assert await named(hass, me) == []  # past noon: "last night" is over
    freezer.move_to("2026-12-24 11:00:00+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    # The newest tuck is an account that no longer exists: nobody is named.
    assert await named(hass, me) == []
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    del coordinator.state.bonds["gone-account"]
    assert await named(hass, me) == [{"kind": "named", "what": "tuck", "name": "Sam"}]


async def test_a_wish_someone_else_granted_is_said_with_their_name_hours_later(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 13:00:00+00:00")
    me = await hass.auth.async_create_user("Ada", group_ids=["system-admin"])
    sam = await hass.auth.async_create_user("Sam", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), happiness=50.0)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    coordinator.state.wish = {"day": "2026-12-23", "kind": "praise"}
    await press(hass, "praise", sam)
    wish = coordinator.state.wish
    assert wish["granted"] and wish["who"] == sam.id
    # The account is on no sensor, and neither is the name with the wish.
    attrs = hass.states.get("sensor.pip_life_stage").attributes["wish"]
    assert set(attrs) == {"kind", "granted", "open"}
    assert await named(hass, me) == []  # not yet: it comes later
    freezer.tick(R.DEED_LATER_HOURS * 3600 + 60)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert await named(hass, sam) == []  # their own deed line says it
    assert await named(hass, me) == [{"kind": "named", "what": "wish", "name": "Sam"}]
    assert await named(hass, me) == []
    # Forget my data takes the account off the wish.
    await coordinator.async_forget_games(sam.id)
    assert "who" not in coordinator.state.wish


async def test_a_wish_nobody_granted_names_nobody(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 13:00:00+00:00")
    me = await hass.auth.async_create_user("Ada", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), happiness=50.0)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    coordinator.state.wish = {"day": "2026-12-23", "kind": "praise"}
    await press(hass, "praise")  # an automation
    assert coordinator.state.wish["granted"]
    assert "who" not in coordinator.state.wish
    freezer.tick(R.DEED_LATER_HOURS * 3600 + 60)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert await named(hass, me) == []
