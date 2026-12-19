"""A new shell from the card in a world an admin picks
(docs/plan-2026-12-19-world-pick.md): ws shell_worlds, ws add_shell, and the
lay sheet's separate shell in another world."""

from typing import Any

from homeassistant.core import HomeAssistant

from custom_components.virtual_pet.const import CONF_EGG_SEED, CONF_WORLD, DOMAIN

from .test_channel import command
from .test_forget import a_user
from .test_lay_egg import REQUEST, lay, parent  # noqa: F401 - the fixture

OTHER = "b" * 32


def others(hass: HomeAssistant, entry: Any) -> list[Any]:
    return [e for e in hass.config_entries.async_entries(DOMAIN) if e is not entry]


async def test_the_worlds_ready_and_which_a_pet_has(
    hass: HomeAssistant,
    parent: Any,  # noqa: F811
    hass_ws_client: Any,
) -> None:
    client = await hass_ws_client(hass)
    reply = await command(client, "shell_worlds")
    assert reply["success"], reply
    worlds = {w["id"]: w for w in reply["result"]["worlds"]}
    assert worlds["woodland"]["used"] is True  # Pip's
    assert worlds["tidepool"]["used"] is False
    assert worlds["woodland"]["name"] == "Woodland"
    assert "Bird" in worlds["woodland"]["creatures"]


async def test_an_admin_adds_an_egg_in_the_picked_world(
    hass: HomeAssistant,
    parent: Any,  # noqa: F811
    hass_ws_client: Any,
) -> None:
    client = await hass_ws_client(hass)
    reply = await command(client, "add_shell", world="tidepool", request_id=OTHER)
    assert reply["success"], reply
    [child] = others(hass, parent)
    assert reply["result"] == {"name": child.title, "pet": child.entry_id}
    assert child.data[CONF_WORLD] == "tidepool"
    assert CONF_EGG_SEED not in child.data
    assert child.runtime_data.world == "tidepool"
    assert child.runtime_data.state.species is None  # an egg
    assert child.title != parent.title  # a free name
    # A retry of the same tap finds the same shell.
    again = await command(client, "add_shell", world="tidepool", request_id=OTHER)
    assert again["success"] and again["result"]["pet"] == child.entry_id
    assert len(others(hass, parent)) == 1
    # Now Tidepool is used.
    worlds = (await command(client, "shell_worlds"))["result"]["worlds"]
    assert next(w for w in worlds if w["id"] == "tidepool")["used"] is True


async def test_only_an_admin_and_only_a_ready_world(
    hass: HomeAssistant,
    parent: Any,  # noqa: F811
    hass_ws_client: Any,
) -> None:
    _, token = await a_user(hass)
    user = await hass_ws_client(hass, token)
    for kind, data in (
        ("shell_worlds", {}),
        ("add_shell", {"world": "tidepool", "request_id": OTHER}),
    ):
        reply = await command(user, kind, **data)
        assert reply["error"]["code"] == "admin_required"
    admin = await hass_ws_client(hass)
    reply = await command(admin, "add_shell", world="atlantis", request_id=OTHER)
    assert reply["error"]["code"] == "bad_world"
    assert others(hass, parent) == []


async def test_a_separate_shell_in_another_world_drops_a_creature_of_this_one(
    hass: HomeAssistant,
    parent: Any,  # noqa: F811
    hass_ws_client: Any,
) -> None:
    client = await hass_ws_client(hass)
    reply = await lay(client, request_id=REQUEST, species="squirrel", world="pond")
    assert reply["success"], reply
    [child] = others(hass, parent)
    assert child.runtime_data.world == "pond"
    assert child.runtime_data.state.egg_choice is None  # a surprise in the pond
    assert parent.runtime_data.world == "woodland"


async def test_a_separate_shell_in_its_own_world_keeps_the_pick(
    hass: HomeAssistant,
    parent: Any,  # noqa: F811
    hass_ws_client: Any,
) -> None:
    client = await hass_ws_client(hass)
    reply = await lay(client, request_id=REQUEST, species="squirrel", world="woodland")
    assert reply["success"], reply
    [child] = others(hass, parent)
    assert child.runtime_data.world == "woodland"
    assert child.runtime_data.state.egg_choice == "squirrel"


async def test_a_separate_shell_in_a_world_not_ready_is_refused(
    hass: HomeAssistant,
    parent: Any,  # noqa: F811
    hass_ws_client: Any,
) -> None:
    client = await hass_ws_client(hass)
    reply = await lay(client, request_id=REQUEST, world="atlantis")
    assert reply["error"]["code"] == "bad_world"
    assert others(hass, parent) == []
