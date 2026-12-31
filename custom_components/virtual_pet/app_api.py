"""What hatch-app (the phone app) asks for beyond Home Assistant's own commands: which
pets there are, a care press that answers, and where its art is.

States, their permissions and the privacy mask stay with the entities: the app
subscribes to those (subscribe_entities) and to virtual_pet/subscribe, as the
card does. API_VERSION goes up only when an older app would break; CAPABILITIES
name what was added since."""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

from homeassistant.auth.models import User
from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import (
    config_validation as cv,
    device_registry as dr,
    entity_registry as er,
)
import voluptuous as vol

from . import activity_support, app_games, model
from .const import DOMAIN, FRONTEND_URL, VERSION
from .coordinator import PetCoordinator
from .names import pet_name
from .people import valid_package

API_VERSION = 1
MIN_CLIENT_API_VERSION = 1
CAPABILITIES = ("app_care_v1", "app_taps_v1", app_games.CAPABILITY)
MANIFEST_CAPABILITY = "asset_manifest_v1"
MANIFEST_PATH = Path(__file__).parent / "frontend" / "asset_manifest.json"

# The app's key for an entity, and the entity (its unique id is entry_key).
ENTITIES = {
    **{key: f"sensor.{key}" for key in model.STATS},
    "poop": "sensor.poop",
    "care_misses": "sensor.care_misses",
    "mood": "sensor.mood",
    "life_stage": "sensor.life_stage",
    "last_care": "sensor.last_care",
    "asleep": "binary_sensor.asleep",
    "calling": "binary_sensor.calling",
    "sick": "binary_sensor.sick",
    "resting": "switch.resting",
    # Its state is the real sleep, without the privacy mask: a control only.
    "lights_out_control": "switch.lights_out",
    "next_egg": "select.next_egg",
}
CARE_ACTIONS = (*model.ACTIONS, *model.REQUEST_ACTIONS)
CONTROLS = {
    **{action: f"button.{action}" for action in CARE_ACTIONS},
    "lights_out": "switch.lights_out",
    "resting": "switch.resting",
}


def valid_package_name(value: Any) -> str:
    if not valid_package(value):
        raise vol.Invalid("not an Android package name")
    return str(value)


def manifest_hash(path: Path | None = None) -> str | None:
    """The art list's sha256, or None without one (a copy nobody built: the card
    is missing there too, and says so in the log)."""
    try:
        return hashlib.sha256((path or MANIFEST_PATH).read_bytes()).hexdigest()
    except OSError:
        return None


def _entity_id(hass: HomeAssistant, pet: PetCoordinator, entity: str) -> str | None:
    """The pet's entity by its unique id, whatever it was renamed to. None when
    it is disabled: it has no state and can't be pressed."""
    registry = er.async_get(hass)
    domain, key = entity.split(".", 1)
    entity_id = registry.async_get_entity_id(domain, DOMAIN, f"{pet.pet_id}_{key}")
    if entity_id is None:
        return None
    entry = registry.async_get(entity_id)
    return entity_id if entry is not None and entry.disabled_by is None else None


def _pet_view(
    hass: HomeAssistant, pet: PetCoordinator, user: User, open_on: str | None
) -> dict[str, Any] | None:
    """One pet as this person may see it, or None when they may not read it. Its
    kind and stage are on life_stage, so that is the entity that decides."""
    check = user.permissions.check_entity
    entities = {
        key: entity_id
        for key, entity in ENTITIES.items()
        if (entity_id := _entity_id(hass, pet, entity))
        and check(entity_id, POLICY_READ)
    }
    if pet.state is None or "life_stage" not in entities:
        return None
    device = dr.async_get(hass).async_get_device_by_identifier(
        (DOMAIN, pet.pet_id), pet.pet_id
    )
    return {
        "entry_id": pet.pet_id,
        "device_id": device.id if device else None,
        "pet_ref": activity_support.incarnation(pet),
        "name": pet_name(hass, pet.config_entry),
        "world": pet.world,
        "species": pet.state.species,
        "life_stage": model.life_stage(pet.state),
        "open_on": open_on == pet.pet_id,
        "entities": entities,
        # Whether they may, not whether it would help now: that changes by the
        # minute, and app/care answers it.
        "can": {
            key: (entity_id := _entity_id(hass, pet, entity)) is not None
            and check(entity_id, POLICY_CONTROL)
            for key, entity in CONTROLS.items()
        },
    }


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/app/bootstrap",
        vol.Required("client_api_version"): vol.All(int, vol.Range(min=1)),
        # No default, as open_on's: a shared screen that forgets the flag would
        # open on its login's own favourite.
        vol.Required("shared"): bool,
    }
)
@callback
def websocket_bootstrap(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The pets this person may see, and what they may do for each. An app that is
    too old is answered too: it reads min_client_api_version and says so."""
    data = hass.data[DOMAIN]
    user, people = connection.user, data["people"]
    pets: dict[str, PetCoordinator] = data["pets"]
    open_on = people.house_open_on() if msg["shared"] else people.open_on(user.id)
    views = [_pet_view(hass, pet, user, open_on) for pet in pets.values()]
    manifest = data["asset_manifest"]
    connection.send_result(
        msg["id"],
        {
            "api_version": API_VERSION,
            "min_client_api_version": MIN_CLIENT_API_VERSION,
            "integration_version": VERSION,
            "asset_base_url": FRONTEND_URL,
            "asset_manifest_url": f"{FRONTEND_URL}/{MANIFEST_PATH.name}?v={manifest}"
            if manifest
            else None,
            "capabilities": [
                *CAPABILITIES,
                *([MANIFEST_CAPABILITY] if manifest else []),
            ],
            "user": {
                "id": user.id,
                "is_admin": user.is_admin,
                # Whose notifications open the app is a person's own business.
                "taps": None if msg["shared"] else people.phone_app(user.id),
            },
            # False while a pet is still loading (a restart, a reload): one that
            # is missing now may not be gone.
            "complete": all(
                entry.entry_id in pets
                for entry in hass.config_entries.async_entries(DOMAIN)
                if entry.disabled_by is None
            ),
            "pets": [view for view in views if view is not None],
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/app/taps",
        # The asking app's own package name, or null for the dashboard again.
        vol.Required("package"): vol.Any(None, valid_package_name),
        # Refused unless False, as open_on: a shared screen answers for no one.
        vol.Required("shared"): bool,
    }
)
@websocket_api.async_response
async def websocket_taps(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """What a tap on the signed-in person's pet notifications opens on their
    Android phones: hatch-app on that pet, or the dashboard."""
    if msg["shared"]:
        connection.send_error(
            msg["id"], "shared", "That is chosen on its person's own screen"
        )
        return
    people = hass.data[DOMAIN]["people"]
    people.set_phone_app(connection.user.id, msg["package"])
    await people.async_save_now()
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/app/care",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("pet_ref"): vol.Match(r"^[0-9a-f]{32}$"),
        vol.Required("action"): vol.In(CARE_ACTIONS),
        vol.Required("request_id"): vol.Match(r"^[0-9a-f]{32}$"),
    }
)
@websocket_api.async_response
async def websocket_care(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """A care button's press, with its answer: the button drops it, and last_care
    doesn't say whose press a row answers. The same care by the same person
    otherwise, privacy on and nobody home included (the buttons' rule, plan
    sitter D1). request_id is only sent back: a press sent twice counts twice."""
    action = msg["action"]
    pet = activity_support.pet_for(hass, connection, msg["entity_id"])
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    button = _entity_id(hass, pet, CONTROLS[action])
    if button is None or not connection.user.permissions.check_entity(
        button, POLICY_CONTROL
    ):
        connection.send_error(msg["id"], "forbidden", "That care is unavailable")
        return
    refused = "not_now"

    def still_theirs(_now: float) -> bool:
        """The pet they pressed for, still here: a reload or a new egg may come
        while this waits for the lock, or for who is asking."""
        nonlocal refused
        if not pet._current() or pet.state is None:
            return False
        if activity_support.incarnation(pet) != msg["pet_ref"]:
            refused = "pet_changed"
            return False
        return True

    # Not async_action: it takes this lock itself for play and snack.
    async with activity_support.gameplay_lock(pet):
        if still_theirs(0):
            result = await pet._async_care_action(
                action, connection.context(msg), allowed=still_theirs
            )
            if result == "not_now":
                result = refused
        else:
            result = refused
    connection.send_result(
        msg["id"], {"result": result, "request_id": msg["request_id"]}
    )


def register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, websocket_bootstrap)
    websocket_api.async_register_command(hass, websocket_taps)
    websocket_api.async_register_command(hass, websocket_care)
