"""A new shell from the card, in a world an admin picks
(docs/plan-2026-12-19-world-pick.md). Home Assistant's own setup does the same
from Settings; the card's way goes through the `card_shell` config-flow step,
so the entry is made exactly as there. Admins only, as in Home Assistant."""

from __future__ import annotations

from typing import Any

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.data_entry_flow import FlowResultType
import voluptuous as vol

from .const import CONF_NEXT_WORLD, CONF_WORLD, DEFAULT_WORLD, DOMAIN
from .species import Catalog, load_catalog

REQUEST_ID = r"^[0-9a-f]{32}$"


async def catalog(hass: HomeAssistant) -> Catalog:
    """The ready worlds and species (read from disk: in the executor)."""
    return await hass.async_add_executor_job(load_catalog)


def used_worlds(hass: HomeAssistant) -> set[str]:
    """The worlds a pet here lives in or moves to (a disabled pet's too)."""
    used: set[str] = set()
    for entry in hass.config_entries.async_entries(DOMAIN):
        pet = getattr(entry, "runtime_data", None)
        world = getattr(pet, "world", None) or entry.data.get(CONF_WORLD)
        used.add(world or DEFAULT_WORLD)
        if entry.data.get(CONF_NEXT_WORLD):
            used.add(entry.data[CONF_NEXT_WORLD])
    return used


def world_list(cat: Catalog, used: set[str]) -> list[dict[str, Any]]:
    """Every ready world, in catalog order: its name, whether a pet here has it,
    and its ready creatures' names."""
    return [
        {
            "id": key,
            "name": world.get("name", key),
            "used": key in used,
            "creatures": [cat.species[s].get("name", s) for s in cat.roster(key)],
        }
        for key, world in cat.worlds.items()
    ]


async def async_new_entry(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg_id: int,
    unique_id: str,
    source: str,
    data: dict[str, Any],
) -> ConfigEntry | None:
    """Start the config flow for a new shell, or find the one a retry of the
    same request made. Sends the error itself and returns None on failure."""
    entry = hass.config_entries.async_entry_for_domain_unique_id(DOMAIN, unique_id)
    if entry is None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": source}, data={**data, "unique_id": unique_id}
        )
        if result["type"] is FlowResultType.CREATE_ENTRY:
            entry = result["result"]
        elif result.get("reason") in ("already_configured", "already_in_progress"):
            entry = hass.config_entries.async_entry_for_domain_unique_id(
                DOMAIN, unique_id
            )
    if entry is None or entry.state is not ConfigEntryState.LOADED:
        if entry is None or entry.state is ConfigEntryState.SETUP_IN_PROGRESS:
            connection.send_error(
                msg_id, "egg_pending", "The new shell is still being added"
            )
        else:
            connection.send_error(
                msg_id, "egg_setup", "Check the new shell in Home Assistant"
            )
        return None
    return entry


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/shell_worlds"})
@websocket_api.async_response
async def websocket_shell_worlds(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The worlds a new shell can come from (admins: they may add one)."""
    if not connection.user.is_admin:
        connection.send_error(
            msg["id"], "admin_required", "Only an admin can add a shell"
        )
        return
    worlds = world_list(await catalog(hass), used_worlds(hass))
    connection.send_result(msg["id"], {"worlds": worlds})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/add_shell",
        vol.Required("world"): str,
        # Retrying the same request finds the same entry.
        vol.Required("request_id"): vol.Match(REQUEST_ID),
    }
)
@websocket_api.async_response
async def websocket_add_shell(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """A fresh egg in a new shell, in the picked world, as Home Assistant's own
    setup makes one (a free name, the household's dashboard). Admins only."""
    if not connection.user.is_admin:
        connection.send_error(
            msg["id"], "admin_required", "Only an admin can add a shell"
        )
        return
    if msg["world"] not in (await catalog(hass)).worlds:
        connection.send_error(msg["id"], "bad_world", "That world isn't ready")
        return
    entry = await async_new_entry(
        hass,
        connection,
        msg["id"],
        f"shell-{msg['request_id']}",
        "card_shell",
        {"world": msg["world"]},
    )
    if entry is not None:
        connection.send_result(msg["id"], {"name": entry.title, "pet": entry.entry_id})


@callback
def register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, websocket_shell_worlds)
    websocket_api.async_register_command(hass, websocket_add_shell)
