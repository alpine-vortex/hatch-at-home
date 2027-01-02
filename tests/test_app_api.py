"""What hatch-app asks for: its pets, a care press that answers, and the art list."""

from __future__ import annotations

import asyncio
import hashlib
from typing import Any
from unittest.mock import patch

from homeassistant.components.auth import indieauth
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_mock_service,
)

from custom_components.virtual_pet import app_api, model, notify
from custom_components.virtual_pet.activity_support import gameplay_lock, incarnation
from custom_components.virtual_pet.const import DOMAIN, FRONTEND_URL

from .test_channel import command
from .test_init import STORE_KEY, hatched_pet, now, setup  # noqa: F401 (now: a fixture)

PET = "sensor.pip_life_stage"
ID = "0123456789abcdef" * 2


@pytest.fixture
async def pet(hass: HomeAssistant, now: float, hass_storage) -> Any:  # noqa: F811
    hass_storage[STORE_KEY] = hatched_pet(now, hunger=50.0)
    return (await setup(hass)).runtime_data


@pytest.fixture
async def looker(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token):
    """The read-only login's connection (hass_read_only_user's policy)."""
    return await hass_ws_client(hass, hass_read_only_access_token)


async def bootstrap(client: Any, shared: bool = False) -> dict[str, Any]:
    reply = await command(client, "app/bootstrap", client_api_version=1, shared=shared)
    assert reply["success"], reply
    return reply["result"]


async def care(client: Any, pet: Any, action: str, **data: Any) -> dict[str, Any]:
    asked = {
        "entity_id": PET,
        "pet_ref": incarnation(pet),
        "action": action,
        "request_id": ID,
    }
    # A press that deadlocks fails here, not at the suite's own limit.
    async with asyncio.timeout(5):
        return await command(client, "app/care", **{**asked, **data})


async def test_bootstrap_names_the_pet_and_its_entities(hass, pet, hass_ws_client):
    # A renamed entity is found by its unique id, a disabled one is left out.
    registry = er.async_get(hass)
    registry.async_update_entity("sensor.pip_mood", new_entity_id="sensor.how_is_pip")
    registry.async_update_entity(
        "button.pip_scold", disabled_by=er.RegistryEntryDisabler.USER
    )
    reply = await bootstrap(await hass_ws_client(hass))
    assert (reply["api_version"], reply["complete"]) == (1, True)
    (view,) = reply["pets"]
    assert view["pet_ref"] == incarnation(pet)
    assert (view["name"], view["life_stage"]) == ("Pip", "child")
    assert view["entities"].keys() == app_api.ENTITIES.keys()
    assert view["entities"]["mood"] == "sensor.how_is_pip"
    assert [key for key, may in view["can"].items() if not may] == ["scold"]


async def test_bootstrap_shows_each_login_what_it_may_see(
    pet, looker, hass_read_only_user
):
    user = hass_read_only_user
    (view,) = (await bootstrap(looker))["pets"]
    assert view["entities"].keys() == app_api.ENTITIES.keys()
    assert not any(view["can"].values())

    some = {PET: {"read": True}, "button.pip_feed": {"control": True}}
    user.mock_policy({"entities": {"entity_ids": some}})
    (view,) = (await bootstrap(looker))["pets"]
    assert view["entities"] == {"life_stage": PET}
    assert [key for key, may in view["can"].items() if may] == ["feed"]

    # The kind and the stage are life_stage's to tell.
    user.mock_policy({"entities": {"entity_ids": {"sensor.pip_mood": True}}})
    assert (await bootstrap(looker))["pets"] == []


async def test_bootstrap_says_nothing_of_an_empty_house(hass, pet, hass_ws_client):
    """Privacy is on unless turned off: the reply is the same with nobody home, and
    the entities it names are the masked ones."""
    client = await hass_ws_client(hass)
    home = await bootstrap(client)
    pet.state.away = True
    pet._publish()
    assert pet.presence_hidden
    assert await bootstrap(client) == home
    ids = home["pets"][0]["entities"]
    assert hass.states.get(ids["asleep"]).state == "on"
    assert hass.states.get(ids["mood"]).state != "away"
    # The owner's rule for the buttons holds here too: they still care for it.
    assert (await care(client, pet, "feed"))["result"]["result"] == "ok"


async def test_open_on_is_the_persons_or_the_shared_screens(
    hass, pet, hass_ws_client, hass_admin_user
):
    client = await hass_ws_client(hass)

    async def opens(shared: bool) -> bool:
        return (await bootstrap(client, shared))["pets"][0]["open_on"]

    assert (await opens(False), await opens(True)) == (False, False)
    await pet.async_set_open_on(hass_admin_user.id, True)
    assert (await opens(False), await opens(True)) == (True, False)
    await pet.async_set_open_on(hass_admin_user.id, False)
    await pet.async_set_open_on(hass_admin_user.id, True, house=True)
    assert (await opens(False), await opens(True)) == (False, True)
    reply = await command(client, "app/bootstrap", client_api_version=1)
    assert reply["error"]["code"] == "invalid_format"  # shared has no default


async def test_a_pet_that_is_loading_is_not_a_pet_that_is_gone(
    hass, pet, hass_ws_client
):
    client = await hass_ws_client(hass)
    await hass.config_entries.async_unload(pet.pet_id)
    reply = await bootstrap(client)
    assert (reply["pets"], reply["complete"]) == ([], False)
    assert (await care(client, pet, "feed"))["error"]["code"] == "no_pet"


async def test_the_art_list_is_offered_only_when_built(
    hass, pet, hass_ws_client, hass_client, tmp_path
):
    client = await hass_ws_client(hass)
    reply = await bootstrap(client)
    assert "asset_manifest_v1" in reply["capabilities"]
    served = await (await hass_client()).get(reply["asset_manifest_url"])
    body = await served.read()
    assert reply["asset_manifest_url"].endswith(hashlib.sha256(body).hexdigest())

    assert app_api.manifest_hash(tmp_path / "none.json") is None
    hass.data[DOMAIN]["asset_manifest"] = None
    reply = await bootstrap(client)
    assert reply["asset_manifest_url"] is None
    assert reply["capabilities"] == ["app_care_v1", "app_taps_v1", "app_games_v1"]


async def test_care_answers_as_the_button_would(
    hass, pet, hass_ws_client, hass_admin_user
):
    client = await hass_ws_client(hass)
    # play and snack take the gameplay lock themselves on the button's way.
    for action in ("play", "snack", "feed", "praise"):
        reply = await care(client, pet, action)
        assert reply["result"] == {"result": "ok", "request_id": ID}, action
        row = pet.state.care_log[0]
        assert (row["action"], row["who"]) == (action, hass_admin_user.id)
    assert model.bond_of(pet.state, hass_admin_user.id)["points"] > 0

    pet.state.hunger, pet.state.energy = 100.0, 1.0
    for action, why in {
        "feed": "full",
        "play": "too_tired",
        "clean": "already_clean",
        "medicine": "not_sick",
        "blanket": "not_needed",
        "scold": "unfair",
    }.items():
        assert (await care(client, pet, action))["result"]["result"] == why


async def test_care_needs_the_button_and_a_view_of_the_pet(
    pet, looker, hass_read_only_user
):
    before = list(pet.state.care_log)
    user = hass_read_only_user
    assert (await care(looker, pet, "feed"))["error"]["code"] == "forbidden"
    some = {PET: {"read": True}, "button.pip_feed": {"control": True}}
    user.mock_policy({"entities": {"entity_ids": some}})
    assert (await care(looker, pet, "play"))["error"]["code"] == "forbidden"
    user.mock_policy({"entities": {"all": {"control": True}}})
    assert (await care(looker, pet, "feed"))["error"]["code"] == "no_pet"
    assert pet.state.care_log == before
    user.mock_policy({"entities": {"entity_ids": some}})
    assert (await care(looker, pet, "feed"))["result"]["result"] == "ok"


async def test_care_is_for_the_pet_it_was_pressed_for(hass, pet, hass_ws_client):
    """Another egg, or a reload, while the press waits its turn."""
    client = await hass_ws_client(hass)
    before = list(pet.state.care_log)
    reply = await care(client, pet, "feed", pet_ref="0" * 32)
    assert reply["result"] == {"result": "pet_changed", "request_id": ID}

    async def waiting(change: Any) -> str:
        """The answer to a press that `change` overtakes at the lock."""
        lock = gameplay_lock(pet)
        async with asyncio.timeout(5):
            await lock.acquire()
            press = asyncio.create_task(care(client, pet, "feed"))
            while not lock._waiters:
                await asyncio.sleep(0)
            change()
            lock.release()
            return (await press)["result"]["result"]

    born = pet.state.born
    assert await waiting(lambda: setattr(pet.state, "born", born + 1)) == "pet_changed"
    pets = hass.data[DOMAIN]["pets"]
    assert await waiting(lambda: pets.pop(pet.pet_id)) == "not_now"
    pets[pet.pet_id] = pet

    # And after the lock, while the server looks up who is asking.
    who = pet._who

    async def slow(context: Any) -> Any:
        pet.state.born += 1
        return await who(context)

    pet._who = slow
    assert (await care(client, pet, "feed"))["result"]["result"] == "pet_changed"
    assert pet.state.care_log == before


async def test_taps_open_the_app_for_whoever_asked(
    hass, pet, hass_ws_client, hass_admin_user, hass_read_only_user, looker
):
    client = await hass_ws_client(hass)
    assert (await bootstrap(client))["user"]["taps"] is None
    app = "org.example.hatch"
    for bad in ("hatch", "a.b;end", "a.b#Intent", "a b.c", "", 7, "a." + "b" * 99):
        reply = await command(client, "app/taps", package=bad, shared=False)
        assert reply["error"]["code"] == "invalid_format", bad
    reply = await command(client, "app/taps", package=app, shared=True)
    assert reply["error"]["code"] == "shared"
    assert (await command(client, "app/taps", package=app, shared=False))["success"]
    assert (await bootstrap(client))["user"]["taps"] == app
    assert (await bootstrap(client, shared=True))["user"]["taps"] is None
    assert (await bootstrap(looker))["user"]["taps"] is None

    for user, name in ((hass_admin_user, "Mine"), (hass_read_only_user, "Theirs")):
        MockConfigEntry(
            domain="mobile_app", data={"user_id": user.id, "device_name": name}
        ).add_to_hass(hass)
    mine = async_mock_service(hass, "notify", "mobile_app_mine")
    theirs = async_mock_service(hass, "notify", "mobile_app_theirs")
    both = [hass_admin_user.id, hass_read_only_user.id]
    device = pet.device_id
    assert device
    await notify.send(hass, both, "hi", "t", url="/pets", device=device)
    data = mine[0].data["data"]
    assert data["clickAction"] == (
        f"intent://pet/{device}#Intent;scheme=hatch;package={app};end"
    )
    assert data["url"] == "/pets"  # an iPhone has no such app
    assert theirs[0].data["data"]["clickAction"] == "/pets"
    await notify.send(hass, both, "hi", "t")
    assert mine[1].data["data"]["clickAction"].startswith("intent://pets#Intent;")
    assert "clickAction" not in theirs[1].data["data"]

    # The pet's own message carries its device, a bundle of one too.
    pet._send([hass_admin_user.id], "hi", "t")
    await hass.async_block_till_done(wait_background_tasks=True)
    assert f"pet/{device}#" in mine[2].data["data"]["clickAction"]

    assert (await command(client, "app/taps", package=None, shared=False))["success"]
    assert (await bootstrap(client))["user"]["taps"] is None


async def test_signing_in_comes_back_through_our_own_page(
    hass, pet, hass_client_no_auth
):
    """The app names this Home Assistant itself as the one who asks, so the page is
    an allowed way back without a look at any other site."""
    home = "https://ha.example:8123"
    page = f"{FRONTEND_URL}/signin.html"
    with patch.object(indieauth, "fetch_redirect_uris") as fetch:
        assert await indieauth.verify_redirect_uri(hass, home + "/", home + page)
    fetch.assert_not_called()
    resp = await (await hass_client_no_auth()).get(page + "?code=a&state=b")
    assert resp.status == 200
    assert resp.content_type == "text/html"
    assert '"hatch://signin" + location.search' in await resp.text()
