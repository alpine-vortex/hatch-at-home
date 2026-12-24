"""Welcoming a new pet into the house, and the dashboard its notifications open."""

from __future__ import annotations

from typing import Any

from homeassistant import config_entries
from homeassistant.components import persistent_notification
from homeassistant.const import CONF_NAME
from homeassistant.core import Context, HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_capture_events,
    async_mock_service,
)

from custom_components.virtual_pet.const import DOMAIN

from .test_config_flow import make_dashboards, save_topic
from .test_init import (  # noqa: F401
    STORE_KEY,
    call_texts,
    hatched_pet,
    now,
    settle,
    setup,
)

WELCOME = "Pip, a new virtual pet, just moved in! Its egg hatches in about half an hour. Say hi ♥"


@pytest.fixture
async def phones(hass: HomeAssistant) -> dict[str, list]:
    """Two people, each with the Home Assistant app on a phone; nobody opted in."""
    calls = {}
    for name, phone in (("Me", "My Phone"), ("Other", "Their Phone")):
        user = await hass.auth.async_create_user(name)
        MockConfigEntry(
            domain="mobile_app", data={"user_id": user.id, "device_name": phone}
        ).add_to_hass(hass)
        service = f"mobile_app_{phone.lower().replace(' ', '_')}"
        calls[name] = async_mock_service(hass, "notify", service)
    return calls


async def add_pet(hass: HomeAssistant, **extra: Any) -> config_entries.ConfigEntry:
    """Add a pet the way a person does: through the integration's setup form."""
    await hass.config.async_set_time_zone("UTC")
    if "dashboard" in extra:
        await make_dashboards(hass, extra["dashboard"].partition("/")[0])
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_NAME: "Pip", "world": "woodland", **extra}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    return result["result"]


def sidebar(hass: HomeAssistant) -> dict[str, Any]:
    return persistent_notification._async_get_or_create_notifications(hass)


def welcome(name: str) -> str:
    return WELCOME.replace("Pip", name)


async def notify_me(hass: HomeAssistant, name: str, entity_id: str) -> None:
    """A person turns "notify me" on for a pet."""
    user = next(u for u in await hass.auth.async_get_users() if u.name == name)
    await hass.services.async_call(
        DOMAIN,
        "notify_me",
        {"entity_id": entity_id, "enabled": True},
        blocking=True,
        context=Context(user_id=user.id),
    )
    await hass.async_block_till_done()


async def test_the_first_pet_is_welcomed_in_the_sidebar_only(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    welcomed = async_capture_events(hass, f"{DOMAIN}_welcomed")
    entry = await add_pet(hass, dashboard="lovelace-pets/shelf/")
    assert entry.options == {"dashboard": "/lovelace-pets/shelf"}
    assert phones["Me"] == phones["Other"] == []  # nobody asked to hear yet
    note = sidebar(hass)[f"{DOMAIN}_{entry.entry_id}_welcome"]
    assert note["message"].startswith(WELCOME)
    assert "(/lovelace-pets/shelf)" in note["message"]
    assert [e.data for e in welcomed] == [{"pet_id": entry.entry_id}]  # no names

    # Removing the pet takes its welcome out of the sidebar.
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert f"{DOMAIN}_{entry.entry_id}_welcome" not in sidebar(hass)


async def test_a_new_pet_is_welcomed_on_the_phones_that_asked(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    """Only people with "notify me" on for another pet here hear of a new one."""
    welcomed = async_capture_events(hass, f"{DOMAIN}_welcomed")
    await add_pet(hass)
    await notify_me(hass, "Me", "sensor.pip_mood")
    for calls in phones.values():
        calls.clear()
    moss = await add_pet(hass, name="Moss", dashboard="lovelace-pets/shelf/")
    assert [c.data["message"] for c in phones["Me"]] == [welcome("Moss")]
    assert phones["Other"] == []
    data = phones["Me"][0].data["data"]
    assert data["url"] == data["clickAction"] == "/lovelace-pets/shelf"
    assert data["tag"] == f"{DOMAIN}_{moss.entry_id}_welcome"
    assert f"{DOMAIN}_{moss.entry_id}_welcome" in sidebar(hass)
    assert [e.data for e in welcomed][-1] == {"pet_id": moss.entry_id}
    assert all(set(e.data) == {"pet_id"} for e in welcomed)


async def test_without_a_dashboard_the_welcome_has_no_link(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    entry = await add_pet(hass)
    assert entry.options == {}
    note = sidebar(hass)[f"{DOMAIN}_{entry.entry_id}_welcome"]
    assert note["message"].startswith(WELCOME)
    await notify_me(hass, "Me", "sensor.pip_mood")
    phones["Me"].clear()
    await add_pet(hass, name="Moss")
    assert "url" not in phones["Me"][0].data["data"]


PLAIN_LINK = "[Open the pet shelf](/lovelace-pets/shelf)"
# U24: both lines say where the card is (the By card tab) and to reload the page.
# V2: and that a new Home Assistant needs a dashboard first.
ADD_CARD = (
    "On a new Home Assistant the built-in Overview takes no cards: first add a "
    "dashboard under Settings → Dashboards → Add dashboard. "
    "Edit a dashboard, then Add card, then the By card tab. "
    "If the card isn't listed, reload the browser page."
)
IF_MISSING = f"If it isn't there, add the Hatch at Home pet shelf card. {ADD_CARD}"
NO_DASHBOARD = f"To meet Pip, add the Hatch at Home pet shelf card. {ADD_CARD}"


async def test_no_dashboard_anywhere_tells_the_admin_to_add_the_card(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    entry = await add_pet(hass)
    message = sidebar(hass)[f"{DOMAIN}_{entry.entry_id}_welcome"]["message"]
    assert message == f"{WELCOME}\n\n{NO_DASHBOARD}"
    assert "Open the pet shelf" not in message and IF_MISSING not in message


async def test_the_first_pet_with_a_dashboard_gets_the_link_and_the_fallback(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    entry = await add_pet(hass, dashboard="lovelace-pets/shelf/")
    message = sidebar(hass)[f"{DOMAIN}_{entry.entry_id}_welcome"]["message"]
    assert message == f"{WELCOME}\n\n{PLAIN_LINK}\n\n{IF_MISSING}"
    assert NO_DASHBOARD not in message


async def test_a_second_pet_on_a_named_dashboard_is_not_told_to_add_the_card(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    await add_pet(hass, dashboard="lovelace-pets/shelf/")
    # Its own field is empty: the household's dashboard still counts.
    moss = await add_pet(hass, name="Moss")
    message = sidebar(hass)[f"{DOMAIN}_{moss.entry_id}_welcome"]["message"]
    assert message == f"{welcome('Moss')}\n\n{PLAIN_LINK}"
    # The same dashboard again: the same plain link.
    fern = await add_pet(hass, name="Fern", dashboard="lovelace-pets/shelf/")
    message = sidebar(hass)[f"{DOMAIN}_{fern.entry_id}_welcome"]["message"]
    assert message == f"{welcome('Fern')}\n\n{PLAIN_LINK}"


async def test_a_pet_with_a_dashboard_of_its_own_beside_another_gets_the_plain_link(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    await add_pet(hass, dashboard="lovelace-pets/shelf/")
    moss = await add_pet(hass, name="Moss", dashboard="den/pets")
    message = sidebar(hass)[f"{DOMAIN}_{moss.entry_id}_welcome"]["message"]
    assert message == f"{welcome('Moss')}\n\n[Open the pet shelf](/den/pets)"


async def test_the_phone_text_never_carries_the_sidebar_lines(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    await add_pet(hass)
    await notify_me(hass, "Me", "sensor.pip_mood")
    phones["Me"].clear()
    await add_pet(hass, name="Moss")
    await add_pet(hass, name="Fern", dashboard="lovelace-pets/shelf/")
    texts = [c.data["message"] for c in phones["Me"]]
    assert texts == [welcome("Moss"), welcome("Fern")]
    assert not any("pet shelf" in t for t in texts)


async def test_restarts_and_reloads_never_welcome_again(
    hass: HomeAssistant, phones: dict[str, list]
) -> None:
    await add_pet(hass)
    await notify_me(hass, "Me", "sensor.pip_mood")
    phones["Me"].clear()
    moss = await add_pet(hass, name="Moss")
    assert await hass.config_entries.async_reload(moss.entry_id)
    await hass.async_block_till_done()
    assert len(phones["Me"]) == 1


async def test_an_existing_pet_is_not_new(
    hass: HomeAssistant,
    now: float,  # noqa: F811
    hass_storage: dict[str, Any],
    phones: dict[str, list],
) -> None:
    """A pet with a save file (after an upgrade, or a new generation) isn't new."""
    hass_storage[STORE_KEY] = hatched_pet(now)
    await setup(hass)
    assert phones["Me"] == phones["Other"] == []
    assert not [k for k in sidebar(hass) if k.endswith("_welcome")]


async def test_the_dashboard_opens_from_every_notification(
    hass: HomeAssistant,
    now: float,  # noqa: F811
    hass_storage: dict[str, Any],
    phones: dict[str, list],
    freezer,
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(now, hunger=26.0)
    entry = await setup(hass)
    await make_dashboards(hass, "pets")
    result = await save_topic(
        hass, entry.entry_id, "notifications", {"dashboard": "/pets"}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options["dashboard"] == "/pets"
    await hass.async_block_till_done()
    me = next(u for u in await hass.auth.async_get_users() if u.name == "Me")
    await hass.services.async_call(
        DOMAIN,
        "notify_me",
        {"entity_id": "sensor.pip_mood", "enabled": True},
        blocking=True,
        context=Context(user_id=me.id),
    )
    for _ in range(6):  # hunger drops below 25 and it calls
        await settle(hass, freezer, 5 * 60)
    await hass.async_block_till_done()
    assert [c.data["message"] for c in phones["Me"]] in call_texts("hunger")
    # The dashboard, told to open on this pet (its device), with the pet's name on top.
    from homeassistant.helpers import device_registry as dr

    device = next(
        iter(dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id))
    )
    assert phones["Me"][0].data["data"]["clickAction"] == f"/pets?hatch_pet={device.id}"
    assert phones["Me"][0].data["data"]["url"] == f"/pets?hatch_pet={device.id}"
    assert phones["Me"][0].data["title"] == "Pip"
    assert phones["Other"] == []
