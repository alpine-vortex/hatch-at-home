"""Guards the 2026-12-22 audit could remove with no test failing (its finding T5)."""

from __future__ import annotations

from dataclasses import replace
import json
from typing import Any

from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util
import pytest

from custom_components.virtual_pet import model, rates as R
from custom_components.virtual_pet.activity_support import incarnation
from custom_components.virtual_pet.const import CONF_CHORES, DOMAIN
from custom_components.virtual_pet.diagnostics import async_get_config_entry_diagnostics
from custom_components.virtual_pet.home import HomeEffect, Presence

from .test_channel import command
from .test_init import STORE_KEY, hatched_pet, setup, setup_with_house
from .test_model import HOUR, MIN, SETTINGS, NoLuck, at, hatched

PET = "sensor.pip_life_stage"
ID = "0" * 32


async def test_activity_commands_need_read_permission(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_ws_client: Any,
    hass_read_only_user: Any,
    hass_read_only_access_token: str,
) -> None:
    """Being allowed to press a pet's buttons doesn't let someone who can't read it
    see its boards, follow it or play."""
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp())
    pet = (await setup(hass)).runtime_data
    client = await hass_ws_client(hass, hass_read_only_access_token)
    user = hass_read_only_user
    ref = incarnation(pet)
    view = {"entity_id": PET, "pet_ref": ref, "action": "view"}
    furnish = {
        "entity_id": PET,
        "pet_ref": ref,
        "action": "confirm",
        "version": 1,
        "revision": 0,
        "slots": [None, None],
    }
    tuck = {"entity_id": PET, "pet_ref": ref, "request_id": ID, "action": "tuck"}

    user.mock_policy({"entities": {"all": {"control": True}}})
    for kind, data, code in (
        ("subscribe", {"entity_id": PET, "shared": False}, "no_pet"),
        ("household_hop", view, "forbidden"),
        ("outing", view, "unavailable"),
        ("habitat", furnish, "forbidden"),
        ("family_bedtime", tuck, "forbidden"),
    ):
        reply = await command(client, kind, **data)
        assert not reply["success"], (kind, reply)
        assert reply["error"]["code"] == code, kind

    # The same person, once they may read it: the refusals were about reading.
    user.mock_policy({"entities": {"all": {"read": True, "control": True}}})
    reply = await command(client, "household_hop", **view)
    assert reply["success"], reply
    assert reply["result"]["result"] == "ok"


async def test_only_an_admin_can_fast_forward(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_admin_user: Any,
    hass_read_only_user: Any,
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp())
    pet = (await setup(hass)).runtime_data
    age = pet.state.age_hours

    async def fast_forward(user: Any) -> None:
        await hass.services.async_call(
            DOMAIN,
            "fast_forward",
            {"hours": 2},
            blocking=True,
            context=Context(user_id=user.id),
        )

    # May control every pet, but is no admin.
    hass_read_only_user.mock_policy({"entities": True})
    with pytest.raises(Unauthorized):
        await fast_forward(hass_read_only_user)
    assert pet.state.age_hours == pytest.approx(age, abs=0.1)
    await fast_forward(hass_admin_user)
    assert pet.state.age_hours == pytest.approx(age + 2, abs=0.1)


def test_the_house_bonus_cap_counts_comfort_too() -> None:
    """home.py caps the house's own part; being cozy is added after it, and the sum
    still stops at the cap."""
    start = at(12)

    def happiness(bonus: float, cozy: bool) -> float:
        pet = hatched(start, happiness=50.0)
        if cozy:
            pet.cozy_until = start + 2 * HOUR
        home = HomeEffect(bonus={"happiness": bonus})
        settings = replace(SETTINGS, home=home)
        model.advance(pet, start + HOUR, settings, NoLuck(), max_gap=None)
        return pet.happiness

    plain = happiness(0.0, cozy=False)
    # Under the cap, being cozy adds its own part.
    assert happiness(0.0, cozy=True) - plain == pytest.approx(R.COMFORT_HAPPINESS)
    at_cap = happiness(R.HOME_BONUS_CAP, cozy=False)
    assert at_cap - plain == pytest.approx(R.HOME_BONUS_CAP)
    assert happiness(R.HOME_BONUS_CAP, cozy=True) == pytest.approx(at_cap)


async def test_diagnostics_hide_the_chore_lists(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp())
    config = await setup_with_house(hass, **{CONF_CHORES: ["todo.adas_secret_list"]})
    diag = await async_get_config_entry_diagnostics(hass, config)
    assert CONF_CHORES in diag["options"]  # that it's set is fine to say
    assert "adas_secret_list" not in json.dumps(diag, default=str)


def test_no_second_greeting_until_the_cooldown_is_over() -> None:
    """Someone flickering out and in (GPS) once the first greeting has worn off."""
    people = Presence()
    home = at(9)
    people.update(0, home - MIN, False)
    people.update(1, home, False)
    assert people.greeting(home)

    def back(minutes: float) -> bool:
        people.update(0, home + (minutes - 1) * MIN, False)
        people.update(1, home + minutes * MIN, False)
        return people.greeting(home + minutes * MIN)

    assert not back(R.HOME_GREETING_MINUTES + 2)
    assert not back(R.HOME_GREETING_COOLDOWN_MINUTES - 1)
    assert back(R.HOME_GREETING_COOLDOWN_MINUTES + 1)
