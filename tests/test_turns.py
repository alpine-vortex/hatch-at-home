"""Take turns resting (docs/plan-2026-12-19-take-turns.md): two hatched pets
up at a time, the others resting; the line-up moves on each night at 04:00
or when someone flips a resting switch."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.virtual_pet import model, turns
from custom_components.virtual_pet.const import DOMAIN
from custom_components.virtual_pet.turns import Pet, settle, turn

from .test_channel import command, subscribe
from .test_open_on import add_pet, pet_store

IDS = ("pet_a", "pet_b", "pet_c")
NAMES = ("Ada", "Bo", "Cy")


# --- The rules ---------------------------------------------------------------


def line(*pets: tuple[str, bool, float | None], egg: str = "") -> list[Pet]:
    return [Pet(i, r, i == egg, s) for i, r, s in pets]


def test_with_two_hatched_pets_both_are_up():
    two = line(("a", False, 1.0), ("b", True, 2.0))
    assert settle(two) == ([], ["b"]) and turn(two) == ([], ["b"])
    with_egg = line(("a", False, 1.0), ("b", False, 2.0), ("c", False, None), egg="c")
    assert settle(with_egg) == ([], []) and turn(with_egg) == ([], [])
    # Rested by hand with nobody to swap with: it rests.
    assert settle(line(("a", True, 1.0), ("b", False, 2.0)), keep="a") == ([], [])


def test_settle_rests_the_pets_up_longest():
    pets = line(("a", False, 5.0), ("b", False, 1.0), ("c", False, 3.0))
    assert settle(pets) == (["b"], [])
    # Unknown counts as the latest; ties go by the household's order.
    pets = line(("a", False, None), ("b", False, None), ("c", False, 3.0))
    assert settle(pets) == (["c"], [])
    pets = line(("a", False, None), ("b", False, None), ("c", False, None))
    assert settle(pets) == (["a"], [])


def test_settle_wakes_the_pets_resting_longest_and_keeps_the_flipped_one():
    pets = line(("a", True, 5.0), ("b", True, 1.0), ("c", False, 3.0), ("d", True, 2.0))
    assert settle(pets) == ([], ["b"])
    # Just rested by hand: it stays resting, the next longest wakes.
    assert settle(pets, keep="b") == ([], ["d"])
    up = line(("a", False, 5.0), ("b", False, 1.0), ("c", False, 3.0))
    assert settle(up, keep="b") == (["c"], [])


def test_the_nightly_turn_goes_round_all_three():
    up = {"a": 1.0, "b": 2.0}
    resting = {"c": 0.5}
    seen = []
    for night in range(6):
        pets = [Pet(i, i in resting, False, resting.get(i, up.get(i))) for i in "abc"]
        rest, wake = turn(pets)
        assert len(rest) == len(wake) == 1
        seen.append(rest[0])
        t = 10.0 + night
        for i in wake:
            resting.pop(i)
            up[i] = t
        for i in rest:
            up.pop(i)
            resting[i] = t
    assert seen == ["a", "b", "c", "a", "b", "c"]


def test_the_nightly_turn_keeps_a_new_pet_up_and_swaps_pairs():
    # Three up (one just hatched, nothing known of it): the one up longest rests.
    pets = line(("a", False, 1.0), ("b", False, 2.0), ("c", False, None))
    assert turn(pets) == (["a"], [])
    # Four: both resting wake, both up rest.
    pets = line(
        ("a", False, 1.0), ("b", True, 2.0), ("c", False, 3.0), ("d", True, 0.5)
    )
    assert turn(pets) == (["c", "a"], ["d", "b"])


def test_a_pet_hatched_mid_week_gets_its_turn_to_rest():
    """Unknown counts as the latest only once: noted then, it rests in turn
    (the async layer notes it; here by hand)."""
    up = {"a": 1.0, "b": 2.0}
    resting: dict[str, float] = {}
    seen = []
    for night in range(4):
        pets = [Pet(i, i in resting, False, resting.get(i, up.get(i))) for i in "abc"]
        rest, wake = turn(pets)
        t = 10.0 + night
        for i in wake:
            resting.pop(i)
            up[i] = t
        for i in rest:
            up.pop(i, None)
            resting[i] = t
        for i in "abc":
            if i not in resting:
                up.setdefault(i, t)
        seen += rest
    assert seen == ["a", "b", "c", "a"]


def test_the_turn_day_starts_at_four():
    tz = dt_util.get_default_time_zone()
    assert turns.turn_day(datetime(2026, 12, 19, 3, 59, tzinfo=tz)) == "2026-12-18"
    assert turns.turn_day(datetime(2026, 12, 19, 4, 0, tzinfo=tz)) == "2026-12-19"


@pytest.mark.parametrize(
    "stored",
    [None, "night", {"mode": "nap"}, {"mode": True}, []],
)
def test_a_damaged_record_is_off(stored: Any):
    assert turns.clean(stored) is None


def test_a_record_keeps_only_good_parts():
    record = turns.clean(
        {
            "mode": "night",
            "day": "2026-13-40",
            "up": {"a": 1.0, "b": "x", "c": True, "d": float("nan"), 5: 1.0},
            "extra": 1,
        }
    )
    assert record == {"mode": "night", "up": {"a": 1.0}}


# --- Three pets in Home Assistant ---------------------------------------------


@pytest.fixture
def now() -> float:
    """The real clock: a websocket's token is issued now, not on a frozen day.
    Tests that need the night move the clock once connected (`night`)."""
    return dt_util.utcnow().timestamp()


def night(days: int, hour: int = 4) -> str:
    """`days` after today (UTC, as the pets are set up), at `hour`."""
    day = dt_util.utcnow().date() + timedelta(days=days)
    return f"{day.isoformat()} {hour:02d}:00:00+00:00"


async def three_pets(
    hass: HomeAssistant, hass_storage: dict[str, Any], now: float, **saves: Any
) -> list[Any]:
    await hass.config.async_set_time_zone("UTC")
    pets = []
    for pet_id, name in zip(IDS, NAMES, strict=True):
        hass_storage[f"{DOMAIN}.{pet_id}"] = pet_store(
            now, name, pet_id, **saves.get(pet_id, {})
        )
    for pet_id, name in zip(IDS, NAMES, strict=True):
        pets.append(await add_pet(hass, pet_id, name))
    return pets


def resting(pets: list[Any]) -> list[str]:
    return [p.state.name for p in pets if p.state.resting]


async def set_mode(client: Any, mode: str) -> None:
    result = await command(client, "turns", mode=mode)
    assert result["success"], result


async def rest(client: Any, name: str, enabled: bool) -> dict[str, Any]:
    entity = f"sensor.{name.lower()}_life_stage"
    return await command(client, "rest", entity_id=entity, enabled=enabled)


async def test_off_by_default_and_the_switches_are_plain(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    pets = await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    snapshot = await subscribe(client, entity_id="sensor.ada_life_stage")
    assert snapshot["house"]["turns"] == {"mode": "off", "pets": 3}
    assert (await rest(client, "Ada", True))["success"]
    assert (await rest(client, "Bo", True))["success"]
    assert resting(pets) == ["Ada", "Bo"]


async def test_turning_it_on_rests_one_and_a_wake_is_a_swap(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    pets = await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    await set_mode(client, "choose")
    assert resting(pets) == ["Ada"]  # all up for as long: the first pet rests
    house = hass.data[DOMAIN]["people"].data["house"]["turns"]
    assert house["mode"] == "choose"
    # Wake Ada: Bo (up longest, unknown since) rests.
    assert (await rest(client, "Ada", False))["success"]
    assert resting(pets) == ["Bo"]
    # Rest Cy by hand: Bo, the one resting, wakes.
    assert (await rest(client, "Cy", True))["success"]
    assert resting(pets) == ["Cy"]
    # The HA switch swaps the same way.
    await hass.services.async_call(
        "switch", "turn_off", {"entity_id": "switch.cy_resting"}, blocking=True
    )
    assert resting(pets) == ["Ada"]
    # Off leaves everyone as they are; the switches are plain once more.
    await set_mode(client, "off")
    assert resting(pets) == ["Ada"]
    house = hass.data[DOMAIN]["people"].data["house"]
    assert house == {turns.CHOSEN: True}  # off, chosen: no third hatch turns it on
    assert (await rest(client, "Bo", True))["success"]
    assert resting(pets) == ["Ada", "Bo"]


async def test_turning_it_on_wakes_pets_rested_by_hand(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    pets = await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    for name in NAMES:
        assert (await rest(client, name, True))["success"]
    await set_mode(client, "night")
    assert len(resting(pets)) == 1


async def test_the_nightly_turn_at_four_and_its_catch_up(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    freezer: FrozenDateTimeFactory,
    now: float,
):
    pets = await three_pets(hass, hass_storage, now)
    first, fourth = night(1), night(4, hour=9)
    client = await hass_ws_client(hass)
    await set_mode(client, "night")
    assert resting(pets) == ["Ada"]
    # 04:00 the next morning: Ada wakes, Bo (up longest) rests.
    freezer.move_to(first)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert resting(pets) == ["Bo"]
    assert hass.data[DOMAIN]["people"].data["house"]["turns"]["day"] == first[:10]
    # Twice the same night does nothing.
    assert await turns.async_turn(hass) is False
    # HA was down for three nights: one turn on the way back, not three.
    freezer.move_to(fourth)
    assert await turns.async_turn(hass) is True
    assert resting(pets) == ["Cy"]
    assert await turns.async_turn(hass) is False


async def test_choose_has_no_nightly_turn(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    freezer: FrozenDateTimeFactory,
    now: float,
):
    pets = await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    await set_mode(client, "choose")
    freezer.move_to(night(1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert resting(pets) == ["Ada"]


async def test_an_egg_never_rests_and_is_not_counted(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    egg = {"age_hours": 0.0, "born": now}
    pets = await three_pets(hass, hass_storage, now, pet_c=egg)
    client = await hass_ws_client(hass)
    snapshot = await subscribe(client, entity_id="sensor.ada_life_stage")
    assert snapshot["house"]["turns"]["pets"] == 2
    await set_mode(client, "night")
    assert resting(pets) == []
    result = await rest(client, "Cy", True)
    assert not result["success"] and result["error"]["code"] == "egg"
    assert resting(pets) == []


async def test_a_removed_pet_is_dropped_from_the_record(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    freezer: FrozenDateTimeFactory,
    now: float,
):
    pets = await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    await set_mode(client, "night")
    assert (await rest(client, "Ada", False))["success"]  # Ada up, noted
    assert "pet_a" in hass.data[DOMAIN]["people"].data["house"]["turns"]["up"]
    await hass.config_entries.async_remove("pet_a")
    await hass.async_block_till_done()
    freezer.move_to(night(1))
    assert await turns.async_turn(hass) is True
    record = hass.data[DOMAIN]["people"].data["house"]["turns"]
    assert "pet_a" not in record.get("up", {})
    assert resting(pets[1:]) == []  # two left: both up
    # The last pet gone takes the timer with it.
    for pet_id in IDS[1:]:
        await hass.config_entries.async_remove(pet_id)
    await hass.async_block_till_done()
    assert "turns_timer" not in hass.data[DOMAIN]


async def test_choose_settles_when_a_pet_is_removed(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    pets = await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    await set_mode(client, "choose")
    assert resting(pets) == ["Ada"]
    await hass.config_entries.async_remove("pet_b")
    await hass.async_block_till_done()
    assert resting([pets[0], pets[2]]) == []  # two left: both up, no night needed


async def test_waking_a_pet_already_up_keeps_its_place(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    """An automation that turns off every resting switch: the pets already up
    keep their time up, so the one up longest still rests next."""
    pets = await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    await set_mode(client, "choose")
    up = dict(hass.data[DOMAIN]["people"].data["house"]["turns"]["up"])
    assert (await rest(client, "Bo", False))["success"]  # Bo was up already
    assert resting(pets) == ["Ada"]
    record = hass.data[DOMAIN]["people"].data["house"]["turns"]
    assert record["up"]["pet_b"] == up["pet_b"]


async def test_the_mode_survives_a_cleared_favourite(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    await set_mode(client, "choose")
    people = hass.data[DOMAIN]["people"]
    people.set_open_on(None, "pet_a")
    people.set_open_on(None, None)
    assert turns.mode(hass) == "choose"


async def test_a_bad_mode_is_refused(
    hass: HomeAssistant, hass_storage: dict[str, Any], hass_ws_client: Any, now: float
):
    await three_pets(hass, hass_storage, now)
    client = await hass_ws_client(hass)
    result = await command(client, "turns", mode="sometimes")
    assert not result["success"]
    assert turns.mode(hass) == "off"


def test_the_turn_hour_is_inside_the_default_night():
    bed, wake = (int(t.split(":")[0]) for t in ("23:00", "07:00"))
    assert wake > turns.TURN_HOUR or turns.TURN_HOUR >= bed
    assert timedelta(hours=turns.TURN_HOUR) < timedelta(hours=wake)


# --- The third pet's hatch: on by itself, "when you choose" (owner 2026-12-19) ---


async def hatch(hass: HomeAssistant, freezer: FrozenDateTimeFactory) -> None:
    freezer.tick(timedelta(minutes=45))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()


async def test_the_third_pet_hatching_turns_it_on(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    now: float,
):
    egg = {"age_hours": 0.4, "born": now - 0.4 * 3600}
    pets = await three_pets(hass, hass_storage, now, pet_c=egg)
    assert turns.mode(hass) == "off"
    await hatch(hass, freezer)
    assert model.life_stage(pets[2].state) != "egg"
    assert turns.mode(hass) == "choose"
    assert resting(pets) == ["Ada"]  # the new one stays up
    # Once: turned off, a later hatch leaves it off.
    await turns.async_set_mode(hass, "off")
    assert await turns.async_hatched(hass) is False


async def test_a_choice_made_before_the_hatch_stands(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    freezer: FrozenDateTimeFactory,
    now: float,
):
    egg = {"age_hours": 0.4, "born": now - 0.4 * 3600}
    pets = await three_pets(hass, hass_storage, now, pet_c=egg)
    client = await hass_ws_client(hass)
    await set_mode(client, "off")
    await hatch(hass, freezer)
    assert turns.mode(hass) == "off" and resting(pets) == []


async def test_a_fourth_hatch_or_a_home_with_three_already_is_left_alone(
    hass: HomeAssistant, hass_storage: dict[str, Any], now: float
):
    pets = await three_pets(hass, hass_storage, now)
    assert (
        await turns.async_hatched(hass) is False
    )  # three up already: no surprise rest
    assert turns.mode(hass) == "off" and resting(pets) == []
    hass_storage[f"{DOMAIN}.pet_d"] = pet_store(now, "Di", "pet_d")
    await add_pet(hass, "pet_d", "Di")
    assert await turns.async_hatched(hass) is False
