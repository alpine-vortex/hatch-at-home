"""Deeds: what one person did, said back to them later
(docs/plan-2026-12-23-deeds-and-memory.md, slice D1)."""

from __future__ import annotations

from datetime import timedelta
import json
from typing import Any

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import Context, HomeAssistant
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.virtual_pet import model, rates as R
from custom_components.virtual_pet.const import DOMAIN

from .test_hop_settle import tidy_list
from .test_init import STORE_KEY, game, hatched_pet, setup

DAY = "2026-12-23"
NEXT = "2026-12-24"


@pytest.fixture
def now(freezer: FrozenDateTimeFactory) -> float:
    freezer.move_to("2026-12-23 15:00:00+00:00")
    return dt_util.utcnow().timestamp()


def pet_with(*deeds: tuple[str, str, str | None]) -> tuple[model.PetState, dict]:
    """A pet whose bond with "u1" holds these (day, kind, what) deeds, in order."""
    pet = model.PetState.new("Pip", 0.0)
    for at, (day, kind, what) in enumerate(deeds):
        assert model.add_deed(pet, "u1", kind, float(at), day, what)
    return pet, model.bond_of(pet, "u1")


# --- The record ---------------------------------------------------------------


def test_a_deed_is_kept_once_a_day_per_kind_and_thing() -> None:
    pet, bond = pet_with((DAY, "best", "dig"))
    assert not model.add_deed(pet, "u1", "best", 5.0, DAY, "dig")
    assert model.add_deed(pet, "u1", "best", 6.0, DAY, "left_right")
    assert model.add_deed(pet, "u1", "best", 7.0, NEXT, "dig")
    assert [model.deed_key(d) for d in bond["deeds"]] == [
        f"{DAY}|best|dig",
        f"{DAY}|best|left_right",
        f"{NEXT}|best|dig",
    ]


def test_the_cap_drops_the_oldest() -> None:
    pet, bond = pet_with(*[(DAY, "best", f"g{i}") for i in range(R.DEEDS_CAP + 3)])
    assert len(bond["deeds"]) == R.DEEDS_CAP
    assert bond["deeds"][0]["what"] == "g3"


def test_the_same_day_a_deed_waits_three_hours() -> None:
    _, bond = pet_with((DAY, "cured", None))  # at 0.0
    soon = R.DEED_LATER_HOURS * 3600 - 1
    assert model.deed_due(bond, DAY) is None
    assert model.deed_due(bond, DAY, soon) is None
    due = model.deed_due(bond, DAY, soon + 1)
    assert due is not None
    assert model.deed_note(due, DAY) == {
        "kind": "deed",
        "deed": "cured",
        "when": "today",
    }
    due = model.deed_due(bond, NEXT)
    assert due is not None
    assert model.deed_note(due, NEXT) == {
        "kind": "deed",
        "deed": "cured",
        "when": "yesterday",
    }


def test_the_rarest_deed_is_said_first_then_the_newest() -> None:
    _, bond = pet_with(
        (DAY, "best", "dig"),
        (DAY, "wish", "bath"),
        (DAY, "cured", None),
        (DAY, "first", "hop"),
        (DAY, "first", "dig"),
    )
    said = []
    for _ in range(R.DEEDS_PER_DAY + 1):
        due = model.deed_due(bond, NEXT)
        if due is None:
            break
        said.append((due["kind"], due.get("what")))
        model.deed_said(bond, model.deed_key(due), NEXT)
    # Two a day: the newer first, then the other; the rest wait for tomorrow.
    assert said == [("first", "dig"), ("first", "hop")]
    after = (dt_util.parse_date(NEXT) + timedelta(days=1)).isoformat()
    due = model.deed_due(bond, after)
    assert due is not None and due["kind"] == "cured"
    assert model.deed_note(due, after)["when"] == "other"


def test_an_unsaid_deed_waits_three_days_then_goes() -> None:
    pet, bond = pet_with((DAY, "wish", "play"))
    last = (dt_util.parse_date(DAY) + timedelta(days=R.DEED_WAIT_DAYS)).isoformat()
    gone = (dt_util.parse_date(DAY) + timedelta(days=R.DEED_WAIT_DAYS + 1)).isoformat()
    assert model.deed_note(model.deed_due(bond, last), last) == {
        "kind": "deed",
        "deed": "wish",
        "when": "other",
        "what": "play",
    }
    assert model.deed_due(bond, gone) is None
    # The next write drops it from the save.
    model.add_deed(pet, "u1", "cured", 9.0, gone)
    assert [d["kind"] for d in bond["deeds"]] == ["cured"]


def test_a_said_deed_is_kept_a_month() -> None:
    pet, bond = pet_with((DAY, "cured", None))
    model.deed_said(bond, f"{DAY}|cured|", NEXT)
    kept = (dt_util.parse_date(NEXT) + timedelta(days=R.DEED_KEEP_DAYS)).isoformat()
    model.add_deed(pet, "u1", "best", 1.0, kept, "dig")
    assert [d["kind"] for d in bond["deeds"]] == ["cured", "best"]
    later = (dt_util.parse_date(kept) + timedelta(days=1)).isoformat()
    model.add_deed(pet, "u1", "best", 2.0, later, "dig")
    assert [d["kind"] for d in bond["deeds"]] == ["best", "best"]


def test_a_damaged_deed_is_dropped_alone_and_a_later_kind_is_kept_unsaid() -> None:
    good = {"day": DAY, "at": 1.0, "kind": "cured", "said": NEXT}
    later = {"day": DAY, "at": 2.0, "kind": "ritual", "what": "crate-push"}
    loaded = model._bond(
        {
            "points": 3,
            "deeds": [
                good,
                later,
                {"day": "yesterday", "at": 1.0, "kind": "cured"},
                {"day": DAY, "at": "soon", "kind": "cured"},
                {"day": DAY, "at": 1.0, "kind": "Typed words!"},
                {"day": DAY, "at": 1.0, "kind": "best", "what": "a name, typed"},
                "not a deed",
            ],
        }
    )
    assert loaded["deeds"] == [good, later, {"day": DAY, "at": 1.0, "kind": "best"}]
    # A kind this version has no line for is never due.
    assert model.deed_due({"deeds": [later]}, NEXT) is None
    assert model._bond({"points": 0, "deeds": "broken"})["deeds"] == []


# --- Through Home Assistant ---------------------------------------------------


async def look(hass: HomeAssistant, user_id: str, **data: Any) -> list[dict[str, Any]]:
    hass.config_entries.async_entries(DOMAIN)[0].runtime_data._visits.clear()
    reply = await hass.services.async_call(
        DOMAIN,
        "visit",
        {"entity_id": "sensor.pip_mood", **data},
        blocking=True,
        return_response=True,
        context=Context(user_id=user_id),
    )
    return [n for n in reply["notes"] if n["kind"] == "deed"]


async def next_morning(hass: HomeAssistant, freezer: FrozenDateTimeFactory) -> None:
    freezer.move_to("2026-12-24 09:00:00+00:00")
    async_fire_time_changed(hass)
    await hass.async_block_till_done()


async def test_medicine_from_a_person_is_thanked_the_next_day(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 15:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    other = await hass.auth.async_create_user("Other", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), sick=True)
    await setup(hass)
    await hass.services.async_call(
        "button",
        "press",
        {"entity_id": "button.pip_medicine"},
        blocking=True,
        context=Context(user_id=me.id),
    )
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    assert [d["kind"] for d in coordinator.state.bonds[me.id]["deeds"]] == ["cured"]
    # Not on the day itself, and never on a sensor, the bus's moments or diagnostics.
    assert await look(hass, me.id, knows=["deed"]) == []
    states = json.dumps([s.attributes for s in hass.states.async_all()], default=str)
    assert "deed" not in states
    await next_morning(hass, freezer)
    # An older card names no kinds: nothing is made, so nothing is spent.
    assert await look(hass, me.id) == []
    assert "said" not in coordinator.state.bonds[me.id]["deeds"][0]
    # Someone else did not do it.
    assert await look(hass, other.id, knows=["deed"]) == []
    assert await look(hass, me.id, knows=["deed"]) == [
        {"kind": "deed", "deed": "cured", "when": "yesterday"}
    ]
    assert coordinator.state.bonds[me.id]["deeds"][0]["said"] == "2026-12-24"
    assert await look(hass, me.id, knows=["deed"]) == []


async def test_medicine_from_nobody_is_no_deed(
    hass: HomeAssistant, now: float, hass_storage: dict[str, Any]
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(now, sick=True)
    await setup(hass)
    await hass.services.async_call(
        "button", "press", {"entity_id": "button.pip_medicine"}, blocking=True
    )
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    assert not coordinator.state.sick
    assert all("deeds" not in bond for bond in coordinator.state.bonds.values())


async def test_a_wish_your_care_granted_and_your_first_game(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 15:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), happiness=50.0)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    coordinator.state.wish = {"day": "2026-12-23", "kind": "play"}
    await game(hass, user=me)
    for _ in range(5):
        await game(hass, user=me, guess="left")
    deeds = coordinator.state.bonds[me.id]["deeds"]
    assert {(d["kind"], d.get("what")) for d in deeds} == {
        ("first", "left_right"),
        ("wish", "play"),
    }
    await next_morning(hass, freezer)
    assert await look(hass, me.id, knows=["deed"]) == [
        {"kind": "deed", "deed": "first", "when": "yesterday", "what": "left_right"}
    ]
    freezer.tick(timedelta(hours=2))
    assert await look(hass, me.id, knows=["deed"]) == [
        {"kind": "deed", "deed": "wish", "when": "yesterday", "what": "play"}
    ]


async def test_a_new_best_is_a_deed_and_forget_my_data_clears_them(
    hass: HomeAssistant, now: float, hass_storage: dict[str, Any]
) -> None:
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(
        now,
        bonds={
            me.id: {
                "points": 0,
                "games": {"left_right": 4},
                "best": {"left_right": -1},
            }
        },
    )
    await setup(hass)
    await game(hass, user=me)
    for _ in range(5):
        await game(hass, user=me, guess="left")
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    bond = coordinator.state.bonds[me.id]
    assert [(d["kind"], d["what"]) for d in bond["deeds"]] == [("best", "left_right")]
    assert coordinator._mine(me.id)["visit_knows"] == [
        "deed",
        "memory_default",
        "sleep_wish",
    ]
    await coordinator.async_forget_games(me.id)
    assert "deeds" not in bond and bond["games"] == {"left_right": 5}


async def test_later_the_same_day_the_one_who_did_it_hears_so(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 10:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), sick=True)
    await setup(hass)
    await hass.services.async_call(
        "button",
        "press",
        {"entity_id": "button.pip_medicine"},
        blocking=True,
        context=Context(user_id=me.id),
    )
    freezer.tick(timedelta(hours=2, minutes=59))
    assert await look(hass, me.id, knows=["deed"]) == []
    freezer.tick(timedelta(minutes=2))
    assert await look(hass, me.id, knows=["deed"]) == [
        {"kind": "deed", "deed": "cured", "when": "today"}
    ]
    # Said: not again that evening, nor the next morning.
    freezer.tick(timedelta(hours=5))
    assert await look(hass, me.id, knows=["deed"]) == []
    await next_morning(hass, freezer)
    assert await look(hass, me.id, knows=["deed"]) == []


# --- D3: milestones, tidy boards, the shell you picked -------------------------


def test_a_deed_that_could_come_daily_keeps_its_gap() -> None:
    pet, bond = pet_with((DAY, "tidy", "hop"), (DAY, "wish", "play"))
    day = dt_util.parse_date(DAY)
    # Said the next day, so they are kept (an unsaid deed goes after 3 days, and
    # one the person never heard is no reason to hold the next back).
    for deed in bond["deeds"]:
        model.deed_said(bond, model.deed_key(deed), NEXT)
    for kind, what in (("tidy", "hop"), ("wish", "play")):
        gap = R.DEED_GAP_DAYS[kind]
        early = (day + timedelta(days=gap - 1)).isoformat()
        assert not model.add_deed(pet, "u1", kind, 1.0, early, what)
        # Another thing of the same kind is its own deed.
        assert model.add_deed(pet, "u1", kind, 1.0, early, "other")
    late = (day + timedelta(days=R.DEED_GAP_DAYS["tidy"])).isoformat()
    assert model.add_deed(pet, "u1", "tidy", 2.0, late, "hop")
    # A deed with no gap is one a day, every day.
    assert model.add_deed(pet, "u1", "best", 3.0, late, "dig")
    after = (day + timedelta(days=R.DEED_GAP_DAYS["tidy"] + 1)).isoformat()
    assert model.add_deed(pet, "u1", "best", 4.0, after, "dig")


async def test_the_tenth_game_together_is_a_milestone(
    hass: HomeAssistant, now: float, hass_storage: dict[str, Any]
) -> None:
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(
        now,
        bonds={
            me.id: {
                "points": 0,
                "games": {"left_right": 4, "dig": 5},
                "best": {"left_right": 99},
            }
        },
    )
    await setup(hass)
    await game(hass, user=me)
    for _ in range(5):
        await game(hass, user=me, guess="left")
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    deeds = coordinator.state.bonds[me.id]["deeds"]
    assert [(d["kind"], d["what"]) for d in deeds] == [("milestone", "g10")]
    assert model.deed_note(deeds[0], NEXT) == {
        "kind": "deed",
        "deed": "milestone",
        "when": "yesterday",
        "what": "g10",
    }


async def test_a_tidy_hop_and_a_first_hop_are_the_solvers_deeds(
    hass: HomeAssistant, now: float, hass_storage: dict[str, Any]
) -> None:
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(now)
    await setup(hass)
    mine = Context(user_id=me.id)
    board = await hass.services.async_call(
        DOMAIN,
        "hop",
        {"entity_id": "sensor.pip_mood", "action": "board"},
        blocking=True,
        return_response=True,
        context=mine,
    )
    reply = await hass.services.async_call(
        DOMAIN,
        "hop",
        {
            "entity_id": "sensor.pip_mood",
            "action": "settle",
            "id": board["id"],
            "moves": tidy_list(board),
        },
        blocking=True,
        return_response=True,
        context=mine,
    )
    assert reply["tidy"] is True and reply["paid"] is True
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    deeds = coordinator.state.bonds[me.id]["deeds"]
    assert {(d["kind"], d["what"]) for d in deeds} == {
        ("first", "hop"),
        ("tidy", "hop"),
    }


async def test_the_shell_you_picked_on_the_card_is_yours_and_a_service_call_is_nobodys(
    hass: HomeAssistant,
    now: float,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    hass_admin_user: Any,
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(now)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    await hass.services.async_call(
        DOMAIN,
        "set_shell",
        {"entity_id": "sensor.pip_mood", "finish": "stripes"},
        blocking=True,
        context=Context(user_id=hass_admin_user.id),
    )
    assert all("deeds" not in bond for bond in coordinator.state.bonds.values())
    client = await hass_ws_client(hass)
    for finish in ("stripes", "hearts", "hearts"):  # the same again is no choice
        await client.send_json_auto_id(
            {
                "type": f"{DOMAIN}/set_shell",
                "entity_id": "sensor.pip_mood",
                "finish": finish,
            }
        )
        assert (await client.receive_json())["success"]
    assert coordinator.state.shell_finish == "hearts"
    deeds = coordinator.state.bonds[hass_admin_user.id]["deeds"]
    assert [(d["kind"], d["what"]) for d in deeds] == [("chose", "shell")]
    # Still on no sensor: who picked it is theirs alone.
    states = json.dumps([s.attributes for s in hass.states.async_all()], default=str)
    assert "chose" not in states and "deeds" not in states
