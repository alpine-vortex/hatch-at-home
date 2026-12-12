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

from .const import DOMAIN

if TYPE_CHECKING:
    from .coordinator import PetCoordinator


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
    return {
        "pet_ref": incarnation(pet),
        "pond_channel": pet.world == "pond",
        "outing": pet.world == "tidepool",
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
}


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/activity_wish",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("pet_ref"): vol.Match(r"^[0-9a-f]{32}$"),
        vol.Required("day"): vol.Match(r"^\d{4}-\d{2}-\d{2}$"),
        vol.Required("activity"): vol.In(LOCAL_PLAY),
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
        if (
            state
            and pet._current()
            and incarnation(pet) == msg["pet_ref"]
            and pet.world == LOCAL_PLAY[msg["activity"]]
            and (msg["activity"] != "fetch" or state.species == "corgi")
            and not (
                state.resting
                or state.asleep
                or state.sick
                or state.call
                or (state.away and pet.privacy)
            )
        ):
            granted = credit_play(pet, connection, msg["day"])
        connection.send_result(msg["id"], {"granted": granted})


def register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, websocket_activity_wish)
