"""Two furnishing spots for each world, saved with the current pet."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
import voluptuous as vol

from . import activity_support, model, tasting
from .const import DOMAIN

if TYPE_CHECKING:
    from .coordinator import PetCoordinator

VERSION = 1
MAX_REVISION = 2**53 - 1
PROPS = {
    "woodland": ("hideout", "cup"),
    "pond": ("reedbed", "podplant"),
    "tidepool": ("shellrest", "glasslight"),
    "nightsky": ("moonperch", "starframe"),
    "terrarium": ("warmstone", "shadescreen"),
    "hearth": ("braidedrug", "snackmat"),
}
FIND_UNLOCKS = {"woodland": "acorn", "tidepool": "greenseaglass"}
ACTIVITY_UNLOCKS = {
    "pond": "channel",
    "nightsky": "stars",
    "terrarium": "shelter",
    "hearth": "hearth",
}
type Slots = tuple[str | None, str | None]
EMPTY: Slots = (None, None)


@dataclass(frozen=True, slots=True)
class Layout:
    """Validated assignments at one incarnation's revision."""

    revision: int = 0
    slots: Slots = EMPTY

    @classmethod
    def read(cls, saved: Any, ref: str, world: str) -> Layout:
        if (
            not isinstance(saved, dict)
            or saved.get("ref") != ref
            or saved.get("world", "woodland") != world
            or not _version(saved.get("version"))
            or not _revision(saved.get("revision"))
        ):
            return cls()
        raw = saved.get("slots")
        if not isinstance(raw, list) or len(raw) != 2:
            return cls(revision=saved["revision"])
        left, right = (prop if prop in PROPS[world] else None for prop in raw)
        return cls(saved["revision"], (left, right if right != left else None))

    def store(self, ref: str, world: str) -> dict[str, Any]:
        return {
            "version": VERSION,
            "ref": ref,
            "world": world,
            "revision": self.revision,
            "slots": list(self.slots),
        }

    def view(self, world: str, unlocked: tuple[str, ...]) -> dict[str, Any]:
        view = {
            "version": VERSION,
            "world": world,
            "revision": self.revision,
            "slots": [prop if prop in unlocked else None for prop in self.slots],
            "unlocked": list(unlocked),
        }
        if world == "woodland":
            view["cup"] = "cup" in unlocked
        return view


def _version(value: Any) -> bool:
    return type(value) is int and value == VERSION


def _revision(value: Any) -> bool:
    return type(value) is int and 0 <= value <= MAX_REVISION


def _unlocked(pet: PetCoordinator, world: str) -> tuple[str, ...]:
    state = pet.state
    assert state is not None
    if find := FIND_UNLOCKS.get(world):
        earned = find in state.collection.get(world, {}).get("finds", {})
    elif world == "hearth" and state.species == "corgi":
        earned = bool((tasting.view(pet) or {}).get("tasted"))
    else:
        earned = ACTIVITY_UNLOCKS[world] in activity_support.activity_marks(state)
    return PROPS[world] if earned else PROPS[world][:1]


def _records(state: model.PetState) -> dict[str, Any]:
    saved = getattr(state, "unknown", {}).get("habitat")
    if not isinstance(saved, dict):
        return {}
    if isinstance(records := saved.get("worlds"), dict):
        return records
    # Version 1 initially stored the Woodland record directly under "habitat".
    return {"woodland": saved}


def view(pet: PetCoordinator) -> dict[str, Any] | None:
    """Publish the current world's layout and its device-wide unlocks."""
    state, world = pet.state, pet.world
    if state is None or world not in PROPS:
        return None
    ref = activity_support.incarnation(pet)
    layout = Layout.read(_records(state).get(world), ref, world)
    return layout.view(world, _unlocked(pet, world))


async def confirm(
    pet: PetCoordinator,
    ref: str,
    version: int,
    revision: int,
    slots: list[Any],
    *,
    world: str = "woodland",
) -> dict[str, Any]:
    """Compare and replace both slots in a single durable edit."""
    async with activity_support.gameplay_lock(pet):
        state = pet.state
        if (
            state is None
            or not pet._current()
            or activity_support.incarnation(pet) != ref
        ):
            return {"result": "pet_changed"}
        if pet.world != world or world not in PROPS:
            return {"result": "world_changed"}
        records = _records(state)
        layout = Layout.read(records.get(world), ref, world)
        unlocked = _unlocked(pet, world)
        current = layout.view(world, unlocked)
        if not _version(version) or not _revision(revision):
            return {"result": "changed", **current}
        if revision == layout.revision - 1 and slots == current["slots"]:
            return {"result": "ok", **current}
        if (
            model.life_stage(state) == "egg"
            or state.asleep
            or state.sick
            or state.call is not None
            or (state.away and pet.privacy)
        ):
            return {"result": "not_now"}
        if revision != layout.revision or revision == MAX_REVISION:
            return {"result": "changed", **current}
        left, right = slots
        allowed = (None, *unlocked)
        if (
            left not in allowed
            or right not in allowed
            or (left is not None and left == right)
        ):
            return {"result": "illegal", **current}
        if slots == current["slots"]:
            return {"result": "ok", **current}
        updated = Layout(revision + 1, (left, right))
        saved = {"worlds": records | {world: updated.store(ref, world)}}
        # Other care and subscriptions continue to see the committed slots
        # while this snapshot is being written.
        await pet.async_save_now(snapshot=lambda: state.to_dict() | {"habitat": saved})
        if not pet._current() or activity_support.incarnation(pet) != ref:
            return {"result": "pet_changed"}
        vars(state).setdefault("unknown", {})["habitat"] = saved
        pet._publish()
        if pet.world != world:
            return {"result": "world_changed"}
        return {"result": "ok", **updated.view(world, _unlocked(pet, world))}


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/habitat",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("pet_ref"): vol.All(str, vol.Length(min=1, max=96)),
        vol.Optional("world", default="woodland"): vol.In(PROPS),
        vol.Required("action"): vol.In(("confirm",)),
        vol.Required("version"): vol.All(int, vol.Range(min=1, max=MAX_REVISION)),
        vol.Required("revision"): vol.All(int, vol.Range(min=0, max=MAX_REVISION)),
        vol.Required("slots"): vol.All(
            [vol.In((None, *(prop for items in PROPS.values() for prop in items)))],
            vol.Length(min=2, max=2),
        ),
    }
)
@websocket_api.async_response
async def websocket_habitat(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    pet = activity_support.pet_for(
        hass, connection, msg["entity_id"], control="button.play"
    )
    if pet is None:
        connection.send_error(msg["id"], "forbidden", "Furnishing is unavailable")
        return
    result = await confirm(
        pet,
        msg["pet_ref"],
        msg["version"],
        msg["revision"],
        msg["slots"],
        world=msg["world"],
    )
    connection.send_result(msg["id"], result)


@callback
def register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, websocket_habitat)
