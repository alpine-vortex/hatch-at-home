"""Deeds: what one person did, said back to them later
(docs/plan-2026-12-23-deeds-and-memory.md, slice D1)."""

from __future__ import annotations

from datetime import timedelta
import json
import random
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


def test_an_egg_leaves_behind_what_the_parent_lived_through() -> None:
    pet, bond = pet_with(
        (DAY, "cured", None),
        (DAY, "answered", None),
        (DAY, "wish", "play"),
        (DAY, "first", "hop"),
        (DAY, "chose", "shell"),
        (DAY, "chose", "name"),
        (DAY, "milestone", "g10"),
        (DAY, "best", "dig"),
        (DAY, "tidy", "hop"),
    )
    bond["deeds"][-1]["said"] = DAY  # kept: the gap before the next one
    bond |= {"runs": {"meal": {"n": 2, "day": DAY}}, "tucked_at": 5.0}
    pet.age_hours = 5000.0
    egg, events = model.lay_egg(pet, 10.0, random.Random(1))
    assert events and egg.generation == pet.generation + 1
    heir = egg.bonds["u1"]
    assert [(d["kind"], d.get("what")) for d in heir["deeds"]] == [
        ("chose", "name"),
        ("milestone", "g10"),
        ("best", "dig"),
        ("tidy", "hop"),
    ]
    assert "runs" not in heir and "tucked_at" not in heir
    assert len(bond["deeds"]) == 9  # the parent's own are untouched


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
    later = {"day": DAY, "at": 2.0, "kind": "someday", "what": "crate-push"}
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
        "ritual",
        "named",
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


# --- D5: rituals ----------------------------------------------------------------
# Runs (days in a row) and the part of the day a person usually looks in.


def days(start: str, n: int) -> list[str]:
    first = dt_util.parse_date(start)
    assert first is not None
    return [(first + timedelta(days=i)).isoformat() for i in range(n)]


def test_a_run_counts_days_in_a_row_and_starts_over_after_a_gap() -> None:
    pet = model.PetState.new("Pip", 0.0)
    d = days("2026-12-01", 9)
    assert model.run_step(pet, "u1", "tuck", d[0]) == 1
    assert model.run_step(pet, "u1", "tuck", d[0]) is None  # the same day: once
    assert model.run_step(pet, "u1", "tuck", d[1]) == 2
    assert model.run_step(pet, "u1", "tuck", d[2]) == 3
    assert model.run_step(pet, "u1", "meal", d[2]) == 1  # each thing its own run
    assert model.run_step(pet, "u2", "tuck", d[2]) == 1  # each person their own
    assert model.run_step(pet, "u1", "tuck", d[4]) == 1  # a day missed: over, quietly
    assert model.bond_of(pet, "u1")["runs"]["tuck"] == {"n": 1, "day": d[4]}


def test_the_parts_of_the_day() -> None:
    parts = {h: model.day_part(h) for h in range(24)}
    assert [h for h, p in parts.items() if p == "morning"] == list(range(5, 12))
    assert [h for h, p in parts.items() if p == "afternoon"] == list(range(12, 17))
    assert [h for h, p in parts.items() if p == "evening"] == list(range(17, 22))
    assert [h for h, p in parts.items() if p == "night"] == [0, 1, 2, 3, 4, 22, 23]


def looked(pet: model.PetState, user: str, start: str, hours: list[int]) -> list[Any]:
    """One first look a day from `start`, at these hours: what each could say."""
    return [
        model.look_ritual(pet, user, day, hour)
        for day, hour in zip(days(start, len(hours)), hours, strict=True)
    ]


def test_a_usual_part_needs_two_weeks_of_looks_mostly_in_one_part() -> None:
    assert model.usual_part([["2026-12-01", "morning"]] * 13) is None
    mostly = [["2026-12-01", "morning"]] * 10 + [["2026-12-01", "evening"]] * 4
    assert model.usual_part(mostly) == "morning"
    mixed = [["2026-12-01", "morning"]] * 9 + [["2026-12-01", "evening"]] * 5
    assert model.usual_part(mixed) is None


def test_my_morning_person_is_said_in_their_part_and_then_not_for_four_weeks() -> None:
    pet = model.PetState.new("Pip", 0.0)
    bond = model.bond_of(pet, "u1")
    # Fourteen mornings: nothing to say while the pet is still learning it.
    assert looked(pet, "u1", "2026-11-01", [8] * 14) == [None] * 14
    said = {"ritual": "part", "part": "morning"}
    assert model.look_ritual(pet, "u1", "2026-11-15", 9) == said
    assert model.look_ritual(pet, "u1", "2026-11-15", 10) is None  # a day's first look
    # Not said (no room, an older card): it comes again at the next such look.
    assert model.look_ritual(pet, "u1", "2026-11-16", 9) == said
    model.ritual_said(bond, "part", "2026-11-16")
    assert looked(pet, "u1", "2026-11-17", [9] * 27) == [None] * 27
    assert model.look_ritual(pet, "u1", "2026-12-14", 9) == said
    assert len(bond["looks"]) == R.RITUAL_LOOK_DAYS  # only the last two weeks of looks


def test_an_early_look_is_noticed_and_a_late_or_missing_one_never() -> None:
    pet = model.PetState.new("Pip", 0.0)
    bond = model.bond_of(pet, "u1")
    assert looked(pet, "u1", "2026-11-01", [19] * 14) == [None] * 14  # evenings
    early = {"ritual": "early"}
    assert model.look_ritual(pet, "u1", "2026-11-15", 8) == early
    model.ritual_said(bond, "early", "2026-11-15")
    assert model.look_ritual(pet, "u1", "2026-11-16", 13) is None  # within the week
    assert model.look_ritual(pet, "u1", "2026-11-22", 13) == early
    # A look in the night is not "early", and a late one says nothing.
    assert model.look_ritual(pet, "u1", "2026-11-23", 3) is None
    assert model.look_ritual(pet, "u1", "2026-11-24", 23) is None
    late = model.PetState.new("Pip", 0.0)
    assert looked(late, "u1", "2026-11-01", [8] * 14 + [20]) == [None] * 15
    # Days with no look at all are not counted against anyone: the list is of looks.
    model.bond_of(late, "u1")["part_said"] = "2026-11-01"
    assert model.look_ritual(late, "u1", "2026-12-20", 8) == {
        "ritual": "part",
        "part": "morning",
    }


def test_rituals_load_only_in_their_shape() -> None:
    loaded = model._bond(
        {
            "points": 1,
            "runs": {
                "tuck": {"n": 3, "day": DAY, "extra": 1},
                "meal": {"n": 0, "day": DAY},
                "board": {"n": 2, "day": "yesterday"},
                "nap": {"n": 2, "day": DAY},
                "x": "y",
            },
            "looks": [[DAY, "morning"], [DAY, "brunch"], ["soon", "evening"], "x"]
            + [[NEXT, "evening"]] * 20,
            "part_said": "last week",
            "early_said": DAY,
        }
    )
    assert loaded["runs"] == {"tuck": {"n": 3, "day": DAY}}
    assert loaded["looks"] == [[NEXT, "evening"]] * R.RITUAL_LOOK_DAYS
    assert "part_said" not in loaded and loaded["early_said"] == DAY
    assert model._bond({"points": 1, "looks": "often", "runs": 3}) == {
        "points": 1,
        "looks": [],
        "runs": {},
    }


async def test_three_days_of_meals_from_one_person_get_a_line(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-21 08:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp(), hunger=30.0)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data

    async def feed(user: str | None) -> None:
        coordinator.state.hunger = 30.0
        await hass.services.async_call(
            "button",
            "press",
            {"entity_id": "button.pip_feed"},
            blocking=True,
            context=Context(user_id=user) if user else None,
        )

    await feed(None)  # an automation's meal is nobody's run
    assert all("runs" not in bond for bond in coordinator.state.bonds.values())
    await feed(me.id)
    await feed(me.id)  # a second meal the same day: still one day
    assert coordinator.state.bonds[me.id]["runs"]["meal"] == {
        "n": 1,
        "day": "2026-12-21",
    }
    freezer.move_to("2026-12-22 08:00:00+00:00")
    await feed(me.id)
    assert "deeds" not in coordinator.state.bonds[me.id]
    freezer.move_to("2026-12-23 08:00:00+00:00")
    await feed(me.id)
    deeds = coordinator.state.bonds[me.id]["deeds"]
    assert [(d["kind"], d["what"]) for d in deeds] == [("ritual", "meal3")]
    # Said later, as any deed: not at once, then that evening.
    assert await look(hass, me.id, knows=["deed"]) == []
    freezer.move_to("2026-12-23 12:00:00+00:00")
    assert await look(hass, me.id, knows=["deed"]) == [
        {"kind": "deed", "deed": "ritual", "when": "today", "what": "meal3"}
    ]
    # Day four and five say nothing; a week does, once the gap between lines allows.
    assert R.RITUAL_RUNS == (3, 7) and R.DEED_GAP_DAYS["ritual"] == 14
    await coordinator.async_forget_games(me.id)
    bond = coordinator.state.bonds[me.id]
    assert not {"deeds", "runs", "looks", "part_said", "early_said"} & set(bond)


async def test_the_usual_part_of_the_day_is_said_at_the_look_to_a_card_that_knows_it(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 09:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp())
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    bond = model.bond_of(coordinator.state, me.id)
    bond["looks"] = [[d, "morning"] for d in days("2026-12-09", 14)]

    async def notes(*knows: str) -> list[dict[str, Any]]:
        coordinator._visits.clear()
        data: dict[str, Any] = {"entity_id": "sensor.pip_mood"}
        if knows:
            data["knows"] = list(knows)
        reply = await hass.services.async_call(
            DOMAIN,
            "visit",
            data,
            blocking=True,
            return_response=True,
            context=Context(user_id=me.id),
        )
        return [n for n in reply["notes"] if n["kind"] == "ritual"]

    # An older card: the look is kept, nothing is said or marked said.
    assert await notes() == []
    assert bond["looks"][-1] == ["2026-12-23", "morning"]
    assert "part_said" not in bond
    freezer.move_to("2026-12-24 09:00:00+00:00")
    assert await notes("ritual") == [
        {"kind": "ritual", "ritual": "part", "part": "morning"}
    ]
    assert bond["part_said"] == "2026-12-24"
    assert await notes("ritual") == []
    # Never on a sensor.
    states = json.dumps([s.as_dict() for s in hass.states.async_all()], default=str)
    assert "ritual" not in states and "part_said" not in states


# --- D3, the second half: firsts, an answered call, and what only the card sees ---


def test_a_first_is_only_what_the_record_proves() -> None:
    pet = model.PetState.new("Pip", 0.0)
    rng = __import__("random").Random(1)
    # A bond that starts now knows its firsts.
    model.add_bond(pet, "new", "visit", DAY, rng)
    assert model.bond_of(pet, "new")["firsts"] == {}
    assert model.first_time(pet, "new", "tuck", DAY)
    assert not model.first_time(pet, "new", "tuck", NEXT)
    assert model.first_time(pet, "new", "outing", NEXT)
    # A bond older than the record has done everything with this generation...
    pet.bonds["old"] = {"points": 40, "since": "2026-01-01"}
    assert not model.first_time(pet, "old", "tuck", DAY)
    assert not model.first_time(pet, "old", "outing", DAY)
    # ... and so has one from before the first day was kept.
    pet.bonds["older"] = {"points": 40}
    model.add_bond(pet, "older", "visit", DAY, rng)
    assert "firsts" not in pet.bonds["older"]
    assert not model.first_time(pet, "older", "tuck", DAY)
    # The next generation's firsts are firsts again, for everyone, once.
    pet.generation += 1
    for user in ("new", "old", "older"):
        assert model.first_time(pet, user, "tuck", NEXT), user
        assert not model.first_time(pet, user, "tuck", NEXT), user
        # Only this generation's marks are kept.
        assert set(pet.bonds[user]["firsts"]) == {"2|tuck"}


def test_firsts_load_only_in_their_shape() -> None:
    loaded = model._bond(
        {
            "points": 1,
            "firsts": {
                "3|tuck": DAY,
                "3|*": DAY,
                "3|Typed words!": DAY,
                "tuck": DAY,
                "3|outing": "soon",
                4: DAY,
            },
        }
    )
    assert loaded["firsts"] == {"3|tuck": DAY, "3|*": DAY}
    # Damaged: gone, which reads as "older than the record" (nothing is a first).
    assert "firsts" not in model._bond({"points": 1, "firsts": ["3|tuck"]})


async def test_care_that_closes_a_call_is_the_carers_deed(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 15:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    now = dt_util.utcnow().timestamp()
    stored = hatched_pet(now, hunger=10.0)
    stored["data"]["call"] = {
        "reason": "hunger",
        "started": now - 300,
        "deadline": now + 600,
    }
    hass_storage[STORE_KEY] = stored
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    assert coordinator.state.call is not None
    await hass.services.async_call(
        "button", "press", {"entity_id": "button.pip_feed"}, blocking=True
    )
    # An automation's feed leaves the call open or closes it: either way no deed.
    assert all("deeds" not in bond for bond in coordinator.state.bonds.values())
    coordinator.state.hunger = 10.0
    coordinator.state.call = model.Call("hunger", now - 300, now + 600)
    for _ in range(4):
        if coordinator.state.call is None:
            break
        await hass.services.async_call(
            "button",
            "press",
            {"entity_id": "button.pip_feed"},
            blocking=True,
            context=Context(user_id=me.id),
        )
    assert coordinator.state.call is None
    deeds = coordinator.state.bonds[me.id]["deeds"]
    assert [d["kind"] for d in deeds if d["kind"] == "answered"] == ["answered"]
    await next_morning(hass, freezer)
    said = await look(hass, me.id, knows=["deed"])
    assert {"kind": "deed", "deed": "answered", "when": "yesterday"} in said
    # The next day's answered call is not kept: its line would come every day.
    coordinator.state.hunger = 10.0
    stamp = dt_util.utcnow().timestamp()
    coordinator.state.call = model.Call("hunger", stamp - 300, stamp + 600)
    for _ in range(4):
        if coordinator.state.call is None:
            break
        await hass.services.async_call(
            "button",
            "press",
            {"entity_id": "button.pip_feed"},
            blocking=True,
            context=Context(user_id=me.id),
        )
    assert coordinator.state.call is None
    deeds = coordinator.state.bonds[me.id]["deeds"]
    assert len([d for d in deeds if d["kind"] == "answered"]) == 1


async def test_a_first_tuck_is_a_deed_once_a_generation(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-12-23 21:00:00+00:00")
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    old = await hass.auth.async_create_user("Old", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(
        dt_util.utcnow().timestamp(),
        bonds={old.id: {"points": 30, "since": "2026-01-01"}},
    )
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data

    async def tuck(user: Any) -> None:
        await coordinator.async_set_lights_out(False)
        await hass.services.async_call(
            "switch",
            "turn_on",
            {"entity_id": "switch.pip_lights_out"},
            blocking=True,
            context=Context(user_id=user.id),
        )

    await tuck(old)  # a long-standing friend: not told "our first"
    assert "deeds" not in coordinator.state.bonds[old.id]
    await tuck(me)
    await tuck(me)
    deeds = coordinator.state.bonds[me.id]["deeds"]
    assert [(d["kind"], d.get("what")) for d in deeds] == [("first", "tuck")]


async def beat(client: Any, kind: str, **data: Any) -> dict[str, Any]:
    await client.send_json_auto_id(
        {
            "type": f"{DOMAIN}/deed",
            "entity_id": "sensor.pip_life_stage",
            "kind": kind,
            **data,
        }
    )
    while (msg := await client.receive_json())["type"] == "event":
        pass
    return msg


async def test_what_only_the_card_sees_is_kept_as_fixed_words(
    hass: HomeAssistant,
    now: float,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    hass_admin_user: Any,
    freezer: FrozenDateTimeFactory,
) -> None:
    me = hass_admin_user.id
    hass_storage[STORE_KEY] = hatched_pet(now)
    await setup(hass)
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    assert coordinator._mine(me)["deed_beats"] == list(model.DEED_BEATS)
    client = await hass_ws_client(hass)
    assert (await beat(client, "flop"))["result"] == {"kept": True}
    assert (await beat(client, "flop"))["success"]  # the same day: the same deed
    # The first outing and species play are firsts; the next outing names its ending.
    assert (await beat(client, "outing", what="pool"))["success"]
    assert (await beat(client, "together"))["success"]
    assert (await beat(client, "together"))["success"]
    assert (await beat(client, "outing", what="ridge"))["success"]
    assert (await beat(client, "outing", what="typed words"))["success"]
    assert (await beat(client, "name"))["success"]
    assert (await beat(client, "home"))["success"]
    deeds = coordinator.state.bonds[me]["deeds"]
    assert [(d["kind"], d.get("what")) for d in deeds] == [
        ("flop", None),
        ("first", "outing"),
        ("first", "together"),
        ("outing", "ridge"),
        ("outing", None),
        ("chose", "name"),
        ("chose", "home"),
    ]
    # A kind the server has no beat for is refused by the schema, and nothing is kept.
    refused = await beat(client, "medicine")
    assert not refused["success"] and refused["error"]["code"] == "invalid_format"
    refused = await beat(client, "flop", what="x" * 33)
    assert not refused["success"]
    assert len(coordinator.state.bonds[me]["deeds"]) == 7
    # On no sensor; forget my data clears the deeds and the firsts.
    states = json.dumps([s.attributes for s in hass.states.async_all()], default=str)
    assert "flop" not in states and "deed" not in states
    await coordinator.async_forget_games(me)
    assert "deeds" not in coordinator.state.bonds[me]
    assert "firsts" not in coordinator.state.bonds[me]
    # The pats come most days: a flop is kept once a week.
    freezer.move_to("2026-12-25 15:00:00+00:00")
    assert (await beat(client, "flop"))["success"]
    freezer.move_to("2026-12-27 15:00:00+00:00")
    assert (await beat(client, "flop"))["success"]
    flops = [d for d in coordinator.state.bonds[me]["deeds"] if d["kind"] == "flop"]
    assert [d["day"] for d in flops] == ["2026-12-25"]


async def test_each_generation_has_its_own_first_game(
    hass: HomeAssistant, now: float, hass_storage: dict[str, Any]
) -> None:
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    hass_storage[STORE_KEY] = hatched_pet(
        now,
        happiness=50.0,
        generation=2,
        bonds={
            me.id: {
                "points": 30,
                "since": "2026-01-01",
                "games": {"left_right": 12},
                "best": {"left_right": 99},
                "firsts": {"1|left_right": "2026-01-02"},
            }
        },
    )
    await setup(hass)
    await game(hass, user=me)
    for _ in range(5):
        await game(hass, user=me, guess="left")
    coordinator = hass.config_entries.async_entries(DOMAIN)[0].runtime_data
    bond = coordinator.state.bonds[me.id]
    assert [(d["kind"], d["what"]) for d in bond["deeds"]] == [("first", "left_right")]
    assert bond["firsts"] == {"2|left_right": "2026-12-23"}
