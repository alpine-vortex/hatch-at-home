"""Shared authorization and identity for gameplay commands."""

from __future__ import annotations

import asyncio
import hashlib
from typing import TYPE_CHECKING

from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv, entity_registry as er
import voluptuous as vol

from . import model
from .const import DOMAIN

if TYPE_CHECKING:
    from .coordinator import PetCoordinator
    from .model import PetState


def pet_for(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    entity_id: str,
    *,
    control: str | None = None,
) -> PetCoordinator | None:
    """Resolve a readable pet and, when requested, a controllable action."""
    registry = er.async_get(hass)
    entity = registry.async_get(entity_id)
    permissions = connection.user.permissions
    if (
        entity is None
        or entity.platform != DOMAIN
        or not permissions.check_entity(entity_id, POLICY_READ)
    ):
        return None
    pet = hass.data[DOMAIN]["pets"].get(entity.config_entry_id)
    if pet is None or pet.state is None:
        return None
    if control:
        domain, key = control.split(".", 1)
        action = registry.async_get_entity_id(domain, DOMAIN, f"{pet.pet_id}_{key}")
        if not action or not permissions.check_entity(action, POLICY_CONTROL):
            return None
    return pet


async def may_press(
    hass: HomeAssistant, pet: PetCoordinator, user_id: str | None, control: str
) -> bool:
    """Whether this login may use one of the pet's controls ("button.feed"), as
    Home Assistant asks for a press of it. No user is an automation: not asked."""
    if user_id is None:
        return True
    user = await hass.auth.async_get_user(user_id)
    domain, key = control.split(".", 1)
    entity = er.async_get(hass).async_get_entity_id(
        domain, DOMAIN, f"{pet.pet_id}_{key}"
    )
    return bool(
        user and entity and user.permissions.check_entity(entity, POLICY_CONTROL)
    )


def incarnation(pet: PetCoordinator) -> str:
    """An opaque reference that survives reloads and changes for a fresh pet."""
    state = pet.state
    assert state is not None
    return hashlib.sha256(
        f"{pet.pet_id}|{state.generation}|{float(state.born)!r}".encode()
    ).hexdigest()[:32]


def gameplay_lock(pet: PetCoordinator) -> asyncio.Lock:
    """Serialise durable gameplay writes with relevant ordinary care."""
    return pet.gameplay_lock


def view(pet: PetCoordinator) -> dict:
    """Public capability flags, keyed to the current companion."""
    state = pet.state
    assert state is not None
    call = model.happiness_call(state)
    return {
        "pet_ref": incarnation(pet),
        "pond_channel": pet.world == "pond",
        "outing": pet.world == "tidepool",
        "activity_marks": activity_marks(state),
        "activity_day": pet._today(pet._now())[0],
        "comfort_call": call.started
        if call is not None
        and not (state.asleep or state.resting or state.lights_out or state.sick)
        and not (state.away and pet.privacy)
        else None,
        "seed_toss": pet.world == "woodland"
        and "mapleseed" in state.collection.get("woodland", {}).get("finds", {}),
    }


def credit_play(
    pet: PetCoordinator, connection: websocket_api.ActiveConnection, day: str
) -> bool:
    """Use the signed-in person, never a player ID supplied by the card."""
    user = connection.user
    return pet.activity_wish(None if user.system_generated else user.id, day)


# These rounds live entirely on the card. A finish can answer a play wish,
# like pressing Play, but cannot claim game stats, energy or a find.
LOCAL_PLAY = {
    "fetch": "hearth",
    "channel": "pond",
    "stars": "nightsky",
    "shelter": "terrarium",
    "hearth": "hearth",
}

MARKS_KEY = "activity_marks"
STAR_ROUTES = ((6, 2, 8), (2, 4, 0), (8, 0, 6), (0, 4, 2))
HEARTH_NEST_PETS = frozenset(("kitten", "bunny", "hamster", "ferret"))


def _valid_mark(activity: str, value: object) -> bool:
    if activity == "channel":
        return type(value) is int and value in (0, 1)
    if activity == "hearth":
        return type(value) is int and 0 <= value < 4
    if activity == "shelter":
        # Heat targets 5, 4, 6 and 7 from shades that contribute 2, 3 and 4.
        return type(value) is int and value in (3, 4, 5, 6)
    if activity != "stars" or not isinstance(value, list) or not 3 <= len(value) <= 9:
        return False
    if any(type(cell) is not int or not 0 <= cell <= 8 for cell in value):
        return False
    if len(set(value)) != len(value):
        return False
    if any(
        abs(a // 3 - b // 3) + abs(a % 3 - b % 3) != 1
        for a, b in zip(value, value[1:], strict=False)
    ):
        return False
    return any(
        value[0] == route[0] and value[-1] == route[-1] and route[1] in value
        for route in STAR_ROUTES
    )


def activity_marks(state: PetState) -> dict:
    """The bounded home rewards earned by this companion."""
    record = getattr(state, "unknown", {}).get(MARKS_KEY)
    if not isinstance(record, dict):
        return {}
    return {key: mark for key, mark in record.items() if _valid_mark(key, mark)}


async def _save_mark(
    pet: PetCoordinator, state: PetState, msg: dict
) -> tuple[str, dict]:
    marks = activity_marks(state)
    activity, mark = msg["activity"], msg["mark"]
    if not _valid_mark(activity, mark):
        return "invalid", marks
    if marks.get(activity) == mark:
        return "ok", marks
    if marks.get(activity) != msg.get("previous"):
        return "changed", marks
    saved = marks | {activity: mark}
    await pet.async_save_now(snapshot=lambda: state.to_dict() | {MARKS_KEY: saved})
    if not pet._current() or pet.state is not state:
        return "pet_changed", {}
    vars(state).setdefault("unknown", {})[MARKS_KEY] = saved
    pet._publish()
    return "ok", saved


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/activity_wish",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("pet_ref"): vol.Match(r"^[0-9a-f]{32}$"),
        vol.Required("day"): vol.Match(r"^\d{4}-\d{2}-\d{2}$"),
        vol.Required("activity"): vol.In(LOCAL_PLAY),
        vol.Optional("mark"): vol.Any(int, vol.All(list, vol.Length(max=9), [int])),
        vol.Optional("previous"): vol.Any(
            None, int, vol.All(list, vol.Length(max=9), [int])
        ),
    }
)
@websocket_api.async_response
async def websocket_activity_wish(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    pet = pet_for(hass, connection, msg["entity_id"], control="button.play")
    if pet is None:
        connection.send_error(msg["id"], "forbidden", "Play is unavailable")
        return
    async with gameplay_lock(pet):
        state = pet.state
        granted = False
        reply = {}
        if (
            state
            and pet._current()
            and incarnation(pet) == msg["pet_ref"]
            and pet.world == LOCAL_PLAY[msg["activity"]]
            and (msg["activity"] != "fetch" or state.species == "corgi")
            and (msg["activity"] != "hearth" or state.species in HEARTH_NEST_PETS)
            and ("mark" not in msg or model.life_stage(state) != "egg")
            and not (
                state.asleep or state.sick or state.call or (state.away and pet.privacy)
            )
        ):
            if "mark" in msg:
                result, marks = await _save_mark(pet, state, msg)
                reply = {"result": result, "marks": marks}
            # The games remain playable during rest. Save the arrangement
            # without granting a wish while the pet is resting.
            if not state.resting and (not reply or reply["result"] == "ok"):
                granted = credit_play(pet, connection, msg["day"])
        if "mark" in msg and not reply:
            reply["result"] = "not_now"
        connection.send_result(msg["id"], {"granted": granted, **reply})


def register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, websocket_activity_wish)
