"""Home Assistant WebSocket transport for cosmetic species play."""

from __future__ import annotations

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.util.file import WriteError
from homeassistant.util.json import SerializationError
import voluptuous as vol

from . import activity_support, together
from .const import DOMAIN


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/together",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("pet_ref"): str,
        vol.Required("request_id"): str,
        vol.Required("version"): int,
        vol.Required("revision"): int,
        vol.Required("stage"): str,
        vol.Required("activity_id"): str,
        vol.Required("approach"): str,
    }
)
@websocket_api.async_response
async def websocket_together(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Keep the transport sequence number out of the durable retry receipt."""
    data = {key: value for key, value in msg.items() if key not in ("id", "type")}
    try:
        result = await together.finish(hass, connection, data)
    except (OSError, WriteError, SerializationError):
        connection.send_error(msg["id"], "save_failed", "Could not save this turn")
        return
    if result["result"] == "forbidden":
        connection.send_error(msg["id"], "forbidden", "Play is unavailable")
        return
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/comfort_call",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("pet_ref"): str,
        vol.Required("started"): vol.Any(float, int),
    }
)
@websocket_api.async_response
async def websocket_comfort_call(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Answer the specific call that the card showed when Play was pressed."""

    def resolve():
        return activity_support.pet_for(
            hass, connection, msg["entity_id"], control="button.play"
        )

    pet = resolve()
    if pet is None:
        connection.send_error(msg["id"], "forbidden", "Play is unavailable")
        return
    async with activity_support.gameplay_lock(pet):
        if (
            not pet._current()
            or pet.state is None
            or activity_support.incarnation(pet) != msg["pet_ref"]
        ):
            result = "pet_changed"
        elif resolve() is not pet:
            result = "not_now"
        else:
            result = pet.comfort_call(msg["started"])
    connection.send_result(msg["id"], {"result": result})
