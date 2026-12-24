"""The config flow: what setup offers."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from homeassistant import config_entries
from homeassistant.components.frontend import async_register_built_in_panel
from homeassistant.components.lovelace.dashboard import LovelaceStorage
from homeassistant.config_entries import ConfigEntryDisabler
from homeassistant.const import CONF_NAME
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component
from homeassistant.util.unit_system import US_CUSTOMARY_SYSTEM
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
import voluptuous as vol

from custom_components.virtual_pet import config_flow, rates as R
from custom_components.virtual_pet.const import DOMAIN
from custom_components.virtual_pet.topics import TOPIC_LABELS, TOPICS, topics_text

# The worlds setup offers, in catalog order.
WORLDS = ["woodland", "terrarium", "hearth", "tidepool", "pond", "nightsky"]


def add_pet(
    hass: HomeAssistant, name: str, disabled: bool = False, **data: Any
) -> MockConfigEntry:
    config = MockConfigEntry(
        domain=DOMAIN,
        title=name,
        data={CONF_NAME: name, **data},
        entry_id=f"test_{name.lower()}",
        disabled_by=ConfigEntryDisabler.USER if disabled else None,
    )
    config.add_to_hass(hass)
    return config


async def default_world(hass: HomeAssistant) -> str:
    """The World the user step pre-selects."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    schema = result["data_schema"].schema
    assert [o["value"] for o in schema["world"].config["options"]] == WORLDS
    marker = next(k for k in schema if k == "world")
    return marker.default()


async def test_no_pets_pre_selects_woodland(hass: HomeAssistant) -> None:
    assert await default_world(hass) == "woodland"


async def test_woodland_pet_pre_selects_the_next_world(hass: HomeAssistant) -> None:
    add_pet(hass, "Pip", world="woodland")
    assert await default_world(hass) == "terrarium"


async def test_a_world_a_pet_is_moving_to_counts_as_used(hass: HomeAssistant) -> None:
    add_pet(hass, "Pip", world="woodland", next_world="terrarium")
    assert await default_world(hass) == "hearth"


async def test_every_world_taken_falls_back_to_woodland(hass: HomeAssistant) -> None:
    for world in WORLDS:
        add_pet(hass, world.title(), world=world)
    assert await default_world(hass) == "woodland"


async def test_a_gap_in_the_catalog_is_found(hass: HomeAssistant) -> None:
    add_pet(hass, "Pip", world="woodland")
    add_pet(hass, "Fern", world="hearth")
    assert await default_world(hass) == "terrarium"


async def test_an_unloaded_entry_without_a_world_counts_as_woodland(
    hass: HomeAssistant,
) -> None:
    add_pet(hass, "Pip")  # from before worlds existed, not loaded
    assert await default_world(hass) == "terrarium"


async def test_a_loaded_entry_counts_by_its_pets_world(hass: HomeAssistant) -> None:
    await hass.config.async_set_time_zone("UTC")
    config = add_pet(hass, "Pip", world="terrarium")
    assert await hass.config_entries.async_setup(config.entry_id)
    await hass.async_block_till_done()
    assert config.runtime_data.world == "terrarium"
    assert await default_world(hass) == "woodland"


async def test_a_disabled_entry_still_counts_as_used(hass: HomeAssistant) -> None:
    add_pet(hass, "Pip", disabled=True, world="woodland")
    assert await default_world(hass) == "terrarium"


async def test_any_world_can_still_be_picked(hass: HomeAssistant) -> None:
    add_pet(hass, "Pip", world="woodland")
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_NAME: "Fern", "world": "woodland"}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"]["world"] == "woodland"


async def make_dashboards(hass: HomeAssistant, *url_paths: str) -> None:
    """Give the house these dashboards, as Settings, Dashboards does. "lovelace" is
    the saved Overview that Home Assistant makes of an older install's."""
    assert await async_setup_component(hass, "frontend", {})
    for url_path in url_paths:
        item = {"id": url_path, "url_path": url_path, "title": url_path.title()}
        hass.data["lovelace"].dashboards[url_path] = LovelaceStorage(hass, item)
        async_register_built_in_panel(
            hass,
            "lovelace",
            frontend_url_path=url_path,
            config={"mode": "storage"},
            update=url_path in hass.data["frontend_panels"],
        )


async def offered(hass: HomeAssistant) -> list[tuple[str, str]]:
    """The dashboards the add form lists."""
    form = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    options = form["data_schema"].schema["dashboard"].config["options"]
    return [(o["value"], o["label"]) for o in options]


async def test_a_new_home_assistant_offers_no_dashboard(hass: HomeAssistant) -> None:
    """V2: with no saved Overview, /lovelace opens the built-in one, which takes no
    cards. It was the one dashboard on the list."""
    assert await async_setup_component(hass, "frontend", {})
    assert hass.data["frontend_panels"]["lovelace"].config is None
    assert await offered(hass) == []
    await make_dashboards(hass, "dashboard-pets", "map")
    assert await offered(hass) == [("/dashboard-pets", "Dashboard-Pets")]


async def test_a_migrated_overview_is_offered_once(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    """V19: Home Assistant makes a dashboard of an older install's Overview."""
    hass_storage["lovelace"] = {
        "version": 1,
        "key": "lovelace",
        "data": {"config": {"views": []}},
    }
    assert await async_setup_component(hass, "frontend", {})
    assert "lovelace" in hass.data["lovelace"].dashboards
    assert await offered(hass) == [("/lovelace", "Overview")]


@pytest.mark.parametrize(
    "typed",
    [
        "/lovelace",
        "/lovelace/pets",
        "Pets",
        "/Dashboard-Pets/0",
        "/config/integrations",
        "/?kiosk=1",
    ],
)
async def test_a_dashboard_the_house_does_not_have_is_refused(
    hass: HomeAssistant, typed: str
) -> None:
    """V2 and V14, in both forms; every typed value stays to be fixed."""
    await make_dashboards(hass, "dashboard-pets")
    form = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        form["flow_id"], {CONF_NAME: "Moss", "world": "terrarium", "dashboard": typed}
    )
    assert result["errors"] == {"dashboard": "dashboard_path"}
    assert shown(result)["dashboard"] == typed
    config = add_pet_with(hass)
    result = await save_topic(
        hass, config.entry_id, "notifications", {"dashboard": typed}
    )
    assert result["errors"] == {"dashboard": "dashboard_path"}
    assert "dashboard" not in config.options


async def test_a_typed_dashboard_saves_with_no_list_to_check(
    hass: HomeAssistant,
) -> None:
    """Without Home Assistant's list any path is taken, and the empty list still
    takes a typed value."""
    config = add_pet_with(hass)
    assert await async_setup_component(hass, "frontend", {})
    hass.data.pop("lovelace")
    form = await open_topic(hass, config.entry_id, "notifications")
    assert form["data_schema"].schema["dashboard"].config["options"] == []
    result = await hass.config_entries.options.async_configure(
        form["flow_id"], {"dashboard": "/anywhere/pets", "evening_note": False}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert config.options["dashboard"] == "/anywhere/pets"
    await hass.async_block_till_done()


async def test_a_stored_dashboard_that_went_blocks_only_its_own_page(
    hass: HomeAssistant,
) -> None:
    config = add_pet_with(hass, dashboard="/lovelace")
    assert await async_setup_component(hass, "frontend", {})
    form = await open_topic(hass, config.entry_id, "notifications")
    assert shown(form)["dashboard"] == "/lovelace"
    result = await hass.config_entries.options.async_configure(
        form["flow_id"], shown(form)
    )
    assert result["errors"] == {"dashboard": "dashboard_path"}
    hass.config_entries.options.async_abort(form["flow_id"])
    form = await open_topic(hass, config.entry_id, "bedtime")
    result = await hass.config_entries.options.async_configure(
        form["flow_id"], shown(form)
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert config.options["dashboard"] == "/lovelace"
    # Emptied, its own page saves too.
    result = await save_topic(hass, config.entry_id, "notifications", {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert "dashboard" not in config.options


async def dashboard_suggestion(hass: HomeAssistant) -> Any:
    """The Dashboard field's suggested value on the user step."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    marker = next(k for k in result["data_schema"].schema if k == "dashboard")
    return (marker.description or {}).get("suggested_value")


async def test_the_dashboard_field_starts_empty_for_the_first_pet(
    hass: HomeAssistant,
) -> None:
    assert await dashboard_suggestion(hass) is None
    add_pet(hass, "Pip", world="woodland")  # a pet that named none
    assert await dashboard_suggestion(hass) is None


async def test_a_second_pet_starts_with_the_households_dashboard(
    hass: HomeAssistant,
) -> None:
    add_pet(hass, "Pip", world="woodland")
    MockConfigEntry(
        domain=DOMAIN,
        title="Moss",
        data={CONF_NAME: "Moss", "world": "terrarium"},
        options={"dashboard": "/pets/shelf"},
        entry_id="test_moss",
    ).add_to_hass(hass)
    await make_dashboards(hass, "pets")
    assert await dashboard_suggestion(hass) == "/pets/shelf"


async def test_a_second_pet_is_not_offered_a_dashboard_the_house_lacks(
    hass: HomeAssistant,
) -> None:
    """V2: a first pet set up on a new Home Assistant kept "/lovelace", which no
    longer opens a dashboard. Offered again, it came back as an error on a field
    nobody had typed in. A later pet's dashboard that exists is offered."""
    for name, dashboard in (("Pip", "/lovelace"), ("Moss", "/dashboard-pets/0")):
        MockConfigEntry(
            domain=DOMAIN,
            title=name,
            data={CONF_NAME: name, "world": "woodland"},
            options={"dashboard": dashboard},
            entry_id=f"test_{name.lower()}",
        ).add_to_hass(hass)
    assert await async_setup_component(hass, "frontend", {})
    assert await dashboard_suggestion(hass) is None
    await make_dashboards(hass, "dashboard-pets")
    assert await dashboard_suggestion(hass) == "/dashboard-pets/0"


async def test_a_cleared_dashboard_stays_cleared_when_the_name_is_taken(
    hass: HomeAssistant,
) -> None:
    MockConfigEntry(
        domain=DOMAIN,
        title="Pip",
        data={CONF_NAME: "Pip", "world": "woodland"},
        options={"dashboard": "/pets/shelf"},
        entry_id="test_pip",
    ).add_to_hass(hass)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_NAME: "Pip", "world": "terrarium"}
    )
    assert result["errors"] == {"name": "name_taken"}
    marker = next(k for k in result["data_schema"].schema if k == "dashboard")
    assert (marker.description or {}).get("suggested_value") is None


# UX audit 2026-12-23, U13: the field kept any typed value. A pasted address was
# stored as "/http://..." and a typo stayed, so a tap on a notification went nowhere.
TYPOS = ["my pets", "http://homeassistant.local:8123", "//", "?"]


@pytest.mark.parametrize("typed", TYPOS)
async def test_adding_a_pet_refuses_a_dashboard_that_cant_be_a_path(
    hass: HomeAssistant, typed: str
) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_NAME: "Pip", "world": "terrarium", "dashboard": typed}
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"dashboard": "dashboard_path"}
    marker = next(k for k in result["data_schema"].schema if k == "dashboard")
    assert marker.description["suggested_value"] == typed  # kept, to be fixed


async def test_adding_a_pet_takes_the_path_of_a_pasted_address(
    hass: HomeAssistant,
) -> None:
    await make_dashboards(hass, "lovelace")
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"],
        {
            CONF_NAME: "Pip",
            "world": "terrarium",
            "dashboard": "http://homeassistant.local:8123/lovelace/pets",
        },
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["options"]["dashboard"] == "/lovelace/pets"
    await hass.async_block_till_done()


@pytest.mark.parametrize("typed", TYPOS)
async def test_the_notifications_page_refuses_a_dashboard_that_cant_be_a_path(
    hass: HomeAssistant, typed: str
) -> None:
    config = add_pet_with(hass, dashboard="/pets/shelf")
    result = await save_topic(
        hass, config.entry_id, "notifications", {"dashboard": typed}
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"dashboard": "dashboard_path"}
    assert config.options["dashboard"] == "/pets/shelf"


async def test_the_notifications_page_takes_a_path_an_address_or_nothing(
    hass: HomeAssistant,
) -> None:
    await make_dashboards(hass, "lovelace", "dashboard-pets")
    config = add_pet_with(hass)
    for typed, stored in (
        ("https://ha.example/lovelace/pets?kiosk", "/lovelace/pets?kiosk"),
        ("lovelace/pets", "/lovelace/pets"),
        ("homeassistant.local:8123/lovelace/pets", "/lovelace/pets"),
        ("/lovelace?kiosk", "/lovelace?kiosk"),
        ("/dashboard-pets/0", "/dashboard-pets/0"),
    ):
        result = await save_topic(
            hass, config.entry_id, "notifications", {"dashboard": typed}
        )
        assert result["type"] is FlowResultType.CREATE_ENTRY, typed
        assert config.options["dashboard"] == stored
    result = await save_topic(hass, config.entry_id, "notifications", {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert "dashboard" not in config.options


def test_the_dashboard_error_has_its_words_in_both_flows() -> None:
    strings = _strings()
    for flow in ("config", "options"):
        assert strings[flow]["error"]["dashboard_path"] == (
            "Pick a dashboard, or type the path of one this house has, such as /dashboard-pets."
        )


def test_the_erase_step_and_the_menu_say_what_happens() -> None:
    """U3, U19, U20: the confirm step's words, where "notify me" is, and that a
    page closes the dialog."""
    steps = _strings()["options"]["step"]
    erase = steps["memory_erase"]
    assert erase["title"] and "can't be undone" in erase["description"]
    # V11, V12: what stays off, what is kept, and whose dates go.
    for said in (
        "stays off, even if this option is turned back on",
        'until they switch "remember me" on again themselves',
        "Birthdays are kept",
        "the dates of the tagged days",
        "anything people told",  # true when nobody told a pet anything
    ):
        assert said in erase["description"], said
    # V20: a disabled pet still holds the erase back.
    memory = steps["people"]["data_description"]["memory"]
    assert (
        "A disabled pet with this option on counts as one that still allows" in memory
    )
    assert list(erase["data"]) == ["erase"] == list(erase["data_description"])
    assert (
        'the gear on the pet\'s status screen, under "for you"'
        in steps["notifications"]["description"]
    )
    # V2: both dashboard fields say what to do when no dashboard takes a card.
    for field in (
        steps["notifications"]["data_description"]["dashboard"],
        _strings()["config"]["step"]["user"]["data_description"]["dashboard"],
    ):
        assert "the built-in Overview takes no cards" in field
        assert "Settings → Dashboards → Add dashboard" in field
    assert "Each page saves and closes" in steps["init"]["description"]


# --- The options menu (S5) --------------------------------------------------

PACKAGE = Path(config_flow.__file__).parent

# Every option set, in °C. The comfort values are not on the 0.5 grid, so the
# form shows them rounded.
FULL = {
    "bedtime": "22:30:00",
    "wake_time": "06:45:00",
    "bedtime_lights": ["light.bed"],
    "motion": ["binary_sensor.hall_motion"],
    "zone": "zone.home",
    "away_after": 3.0,
    "sitter_settles": False,
    "privacy": True,
    "house_words_private": True,
    "memory": True,
    "rain": "sensor.rain",
    "weather": "weather.home",
    "indoor_temperature": "sensor.living_temp",
    "comfort_low": 18.3,
    "comfort_high": 26.5,
    "aqi": "sensor.aqi",
    "solar": "sensor.solar",
    "room_lights": ["light.lamp"],
    "fireplace": "switch.fire",
    "lux": ["sensor.lux"],
    "tv": ["media_player.tv"],
    "music": ["media_player.speaker"],
    "heating": ["climate.hall"],
    "cooling": ["fan.hall"],
    "notice_robot": False,
    "notice_doorbell": True,
    "appliances": ["switch.washer"],
    "appliance_watts": 7.0,
    "chores": ["todo.chores"],
    "moon_phase": "sensor.moon",
    "moon_illumination": "sensor.moon_lit",
    "moon_altitude": "sensor.moon_alt",
    "dashboard": "/lovelace/pets",
    "evening_note": True,
}


def add_pet_with(hass: HomeAssistant, **options: Any) -> MockConfigEntry:
    config = MockConfigEntry(
        domain=DOMAIN,
        title="Pip",
        data={CONF_NAME: "Pip", "world": "woodland"},
        entry_id="test_pet",
        options=options,
    )
    config.add_to_hass(hass)
    return config


async def open_topic(hass: HomeAssistant, entry_id: str, topic: str) -> dict[str, Any]:
    """The menu, then the topic's form."""
    result = await hass.config_entries.options.async_init(entry_id)
    assert result["type"] is FlowResultType.MENU
    return await hass.config_entries.options.async_configure(
        result["flow_id"], {"next_step_id": topic}
    )


def shown(form: dict[str, Any]) -> dict[str, Any]:
    """What the form shows for each field: its default or suggested value."""
    values = {}
    for marker in form["data_schema"].schema:
        if marker.default is not vol.UNDEFINED:
            values[str(marker)] = marker.default()
        elif (marker.description or {}).get("suggested_value") is not None:
            values[str(marker)] = marker.description["suggested_value"]
    return values


async def save_topic(
    hass: HomeAssistant, entry_id: str, topic: str, user_input: dict[str, Any]
) -> dict[str, Any]:
    """Open a topic and submit these values for it."""
    form = await open_topic(hass, entry_id, topic)
    assert form["type"] is FlowResultType.FORM and form["step_id"] == topic
    result = await hass.config_entries.options.async_configure(
        form["flow_id"], user_input
    )
    await hass.async_block_till_done()  # the save's reload
    return result


async def test_options_open_on_a_menu_of_topics(hass: HomeAssistant) -> None:
    config = add_pet_with(hass)
    result = await hass.config_entries.options.async_init(config.entry_id)
    assert result["type"] is FlowResultType.MENU
    assert result["step_id"] == "init"
    assert result["menu_options"] == list(TOPICS)
    assert result["description_placeholders"] == {"name": "Pip"}


def test_every_option_key_is_in_exactly_one_topic() -> None:
    keys = [k for topic in TOPICS.values() for k in topic]
    assert len(keys) == len(set(keys))
    assert set(keys) == set(FULL)


async def test_each_topic_shows_only_its_fields_with_todays_values(
    hass: HomeAssistant,
) -> None:
    config = add_pet_with(hass, **FULL)
    for topic, keys in TOPICS.items():
        form = await open_topic(hass, config.entry_id, topic)
        assert [str(k) for k in form["data_schema"].schema] == list(keys)
        assert form["description_placeholders"] == {"name": "Pip"}
        values = shown(form)
        for key in keys:
            if key in ("comfort_low", "comfort_high"):
                continue  # shown rounded, below
            assert values[key] == FULL[key], key
        hass.config_entries.options.async_abort(form["flow_id"])
    form = await open_topic(hass, config.entry_id, "weather")
    assert shown(form)["comfort_low"] == 18.5 and shown(form)["comfort_high"] == 26.5


@pytest.mark.parametrize("fahrenheit", [False, True])
async def test_saving_each_topic_unchanged_leaves_the_options_equal(
    hass: HomeAssistant, fahrenheit: bool
) -> None:
    if fahrenheit:
        hass.config.units = US_CUSTOMARY_SYSTEM
    await make_dashboards(hass, "lovelace")
    config = add_pet_with(hass, **FULL)
    for topic in TOPICS:
        form = await open_topic(hass, config.entry_id, topic)
        result = await hass.config_entries.options.async_configure(
            form["flow_id"], shown(form)
        )
        await hass.async_block_till_done()  # the save's reload
        assert result["type"] is FlowResultType.CREATE_ENTRY, topic
        assert dict(config.options) == FULL, topic


async def test_a_fahrenheit_house_round_trips_26_5_celsius(
    hass: HomeAssistant,
) -> None:
    hass.config.units = US_CUSTOMARY_SYSTEM
    config = add_pet_with(hass, **FULL)
    form = await open_topic(hass, config.entry_id, "weather")
    assert shown(form)["comfort_high"] == 79.5  # 26.5 °C, to the half degree
    await hass.config_entries.options.async_configure(form["flow_id"], shown(form))
    await hass.async_block_till_done()  # the save's reload
    assert config.options["comfort_high"] == 26.5  # not 26.39
    # A changed value is converted, and the other one keeps its stored value.
    result = await save_topic(
        hass, config.entry_id, "weather", {**shown(form), "comfort_low": 60}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert config.options["comfort_low"] == pytest.approx(15.56, abs=0.01)
    assert config.options["comfort_high"] == 26.5


async def test_clearing_tv_removes_only_tv(hass: HomeAssistant) -> None:
    config = add_pet_with(hass, **FULL)
    form = await open_topic(hass, config.entry_id, "room")
    result = await hass.config_entries.options.async_configure(
        form["flow_id"], {**shown(form), "tv": []}
    )
    await hass.async_block_till_done()  # the save's reload
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert dict(config.options) == {k: v for k, v in FULL.items() if k != "tv"}


async def test_saving_a_topic_keeps_other_topics_options_exactly(
    hass: HomeAssistant,
) -> None:
    config = add_pet_with(hass, **FULL)
    result = await save_topic(
        hass,
        config.entry_id,
        "bedtime",
        {"bedtime": "21:00:00", "wake_time": "07:00:00"},
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    expected = {k: v for k, v in FULL.items() if k not in TOPICS["bedtime"]}
    expected |= {
        "bedtime": "21:00:00",
        "wake_time": "07:00:00",
    }  # lights, motion cleared
    assert dict(config.options) == expected


async def test_an_entry_with_empty_options_gets_only_the_opened_topics_defaults(
    hass: HomeAssistant,
) -> None:
    config = add_pet_with(hass)
    form = await open_topic(hass, config.entry_id, "people")
    result = await hass.config_entries.options.async_configure(
        form["flow_id"], shown(form)
    )
    await hass.async_block_till_done()  # the save's reload
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert dict(config.options) == {
        "zone": "zone.home",
        "away_after": 2.0,
        "sitter_settles": True,
        "privacy": True,
        "house_words_private": False,
        "memory": True,  # memory plan M1a: the household allows it by default
    }


async def test_comfort_low_not_below_high_errors_on_weather_and_saves_nothing(
    hass: HomeAssistant,
) -> None:
    config = add_pet_with(hass, **FULL)
    result = await save_topic(
        hass, config.entry_id, "weather", {"comfort_low": 27, "comfort_high": 20}
    )
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "weather"
    assert result["errors"] == {"comfort_low": "comfort_range"}
    assert dict(config.options) == FULL
    # The form comes back with what was entered.
    assert shown(result)["comfort_low"] == 27


async def test_same_bedtime_and_wake_time_errors_on_bedtime(
    hass: HomeAssistant,
) -> None:
    config = add_pet_with(hass, **FULL)
    result = await save_topic(
        hass,
        config.entry_id,
        "bedtime",
        {"bedtime": "23:00:00", "wake_time": "23:00:00"},
    )
    assert result["errors"] == {"wake_time": "same_times"}
    assert dict(config.options) == FULL


async def test_a_temperature_sensor_as_fireplace_errors_on_room(
    hass: HomeAssistant,
) -> None:
    hass.states.async_set(
        "sensor.fire_temp",
        "21",
        {"device_class": "temperature", "unit_of_measurement": "°C"},
    )
    config = add_pet_with(hass, **FULL)
    result = await save_topic(
        hass, config.entry_id, "room", {"fireplace": "sensor.fire_temp"}
    )
    assert result["errors"] == {"fireplace": "fireplace_temperature"}
    assert dict(config.options) == FULL


async def test_every_error_is_on_a_field_of_its_own_topic(
    hass: HomeAssistant,
) -> None:
    hass.states.async_set("sensor.fire_temp", "21", {"device_class": "temperature"})
    config = add_pet_with(hass, **FULL)
    bad = {
        "bedtime": {"bedtime": "23:00:00", "wake_time": "23:00:00"},
        "weather": {"comfort_low": 27, "comfort_high": 20},
        "room": {"fireplace": "sensor.fire_temp"},
    }
    for topic in TOPICS:
        result = await save_topic(hass, config.entry_id, topic, bad.get(topic, {}))
        if topic in bad:
            assert result["type"] is FlowResultType.FORM, topic
            fields = {str(k) for k in result["data_schema"].schema}
            assert result["errors"], topic
            assert set(result["errors"]) <= fields | {"base"}, topic
        else:
            assert result["type"] is FlowResultType.CREATE_ENTRY, topic


def _strings() -> dict[str, Any]:
    return json.loads((PACKAGE / "strings.json").read_text())


def test_strings_and_english_translation_are_identical() -> None:
    assert (PACKAGE / "strings.json").read_text() == (
        PACKAGE / "translations" / "en.json"
    ).read_text()


def test_every_menu_option_and_step_has_its_strings() -> None:
    steps = _strings()["options"]["step"]
    menu = steps["init"]
    assert {"title", "description"} <= set(menu)
    assert list(menu["menu_options"]) == list(TOPICS)
    assert list(menu["menu_option_descriptions"]) == list(TOPICS)
    assert menu["menu_options"] == TOPIC_LABELS
    assert "sections" not in menu
    for topic, keys in TOPICS.items():
        step = steps[topic]
        assert step["title"] and step["description"], topic
        assert list(step["data"]) == list(keys), topic
        assert list(step["data_description"]) == list(keys), topic
        assert all(step["data"].values()) and all(step["data_description"].values())
    errors = _strings()["options"]["error"]
    assert {"comfort_range", "same_times", "fireplace_temperature"} <= set(errors)


def test_step_titles_carry_no_placeholder() -> None:
    """HA's frontend fills no placeholder in a step title (formatjs error)."""
    strings = _strings()
    for flow in ("config", "options"):
        for key, step in strings[flow]["step"].items():
            assert "{" not in step["title"], (flow, key)
    steps = strings["options"]["step"]
    assert steps["init"]["title"] == "What the pet notices"
    assert steps["bedtime"]["title"] == "Bedtime"
    assert steps["room"]["title"] == "The pet's room"


async def test_the_missing_entities_repair_names_the_topics(
    hass: HomeAssistant,
) -> None:
    await hass.config.async_set_time_zone("UTC")
    config = add_pet_with(
        hass, tv=["media_player.gone"], weather="weather.gone", chores=["todo.gone"]
    )
    assert await hass.config_entries.async_setup(config.entry_id)
    await hass.async_block_till_done()
    issue = ir.async_get(hass).async_get_issue(DOMAIN, "missing_entities_test_pet")
    assert issue is not None
    assert issue.translation_placeholders["topics"] == (
        '"Weather and air", "The pet\'s room" and "The house helps"'
    )
    # A fixable issue has no description of its own (hassfest): the fix flow's says it.
    text = _strings()["issues"]["missing_entities"]["fix_flow"]["step"]["confirm"][
        "description"
    ]
    assert "then {topics}." in text


def test_topics_text_names_one_topic_alone() -> None:
    assert topics_text({"tv": ["media_player.a"]}, ["media_player.a"]) == (
        '"The pet\'s room"'
    )


async def test_a_fahrenheit_house_stores_the_default_comfort_exactly(
    hass: HomeAssistant,
) -> None:
    hass.config.units = US_CUSTOMARY_SYSTEM
    config = add_pet_with(hass)  # no comfort values stored yet
    form = await open_topic(hass, config.entry_id, "weather")
    assert shown(form)["comfort_low"] == 64.5  # 18.0 °C, to the half degree
    await hass.config_entries.options.async_configure(form["flow_id"], shown(form))
    await hass.async_block_till_done()  # the save's reload
    # Exactly the defaults, not 18.06 / 26.39 from a round trip through °F.
    assert config.options["comfort_low"] == R.HOME_COMFORT_LOW_C
    assert config.options["comfort_high"] == R.HOME_COMFORT_HIGH_C
    # A value the owner changed is still converted.
    await save_topic(
        hass, config.entry_id, "weather", {**shown(form), "comfort_low": 60}
    )
    assert config.options["comfort_low"] == pytest.approx(15.56, abs=0.01)


def test_the_missing_entities_fix_flow_has_its_words() -> None:
    confirm = _strings()["issues"]["missing_entities"]["fix_flow"]["step"]["confirm"]
    assert confirm["title"] == "{pet} is listening for entities that are gone"
    for placeholder in ("{pet}", "{entities}", "{topics}"):
        assert placeholder in confirm["description"]
    assert "Submit to forget them" in confirm["description"]
    abort = _strings()["issues"]["missing_entities"]["fix_flow"]["abort"]
    assert abort["entry_gone"] == (
        "This pet has been removed, so there is nothing to forget."
    )
