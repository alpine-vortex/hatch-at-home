"""Species play. Only a bounded progress summary enters the shared view."""

from __future__ import annotations

from copy import copy, deepcopy
from dataclasses import dataclass
import hashlib
import json
import random
import re
from typing import TYPE_CHECKING, Any

from . import activity_support, model

if TYPE_CHECKING:
    from .coordinator import PetCoordinator

VERSION = 1
MAX_REVISION = 2**53 - 1
ACTIVITIES = {
    "bird": "nest",
    "squirrel": "pantry",
    "deer": "crossing",
    "fox": "feint",
    "bananaslug": "garden",
    "gecko": "lenses",
    "tarantula": "silk",
    "tortoise": "den",
    "beardeddragon": "shadows",
    "ballpython": "warmth",
    "kitten": "quilt",
    "bunny": "binky",
    "corgi": "herd",
    "hamster": "express",
    "ferret": "socks",
    "otter": "pocket",
    "octopus": "jar",
    "seal": "wake",
    "hermitcrab": "exchange",
    "puffin": "bill",
    "treefrog": "chorus",
    "axolotl": "scoop",
    "pondturtle": "ferry",
    "duckling": "dabble",
    "beaver": "dam",
    "bat": "echo",
    "lunamoth": "decoy",
    "owl": "lookout",
    "firefly": "letters",
    "opossum": "parcel",
}
WORLDS = {
    "bird": "woodland",
    "squirrel": "woodland",
    "deer": "woodland",
    "fox": "woodland",
    "bananaslug": "woodland",
    "gecko": "terrarium",
    "tarantula": "terrarium",
    "tortoise": "terrarium",
    "beardeddragon": "terrarium",
    "ballpython": "terrarium",
    "kitten": "hearth",
    "bunny": "hearth",
    "corgi": "hearth",
    "hamster": "hearth",
    "ferret": "hearth",
    "otter": "tidepool",
    "octopus": "tidepool",
    "seal": "tidepool",
    "hermitcrab": "tidepool",
    "puffin": "tidepool",
    "treefrog": "pond",
    "axolotl": "pond",
    "pondturtle": "pond",
    "duckling": "pond",
    "beaver": "pond",
    "bat": "nightsky",
    "lunamoth": "nightsky",
    "owl": "nightsky",
    "firefly": "nightsky",
    "opossum": "nightsky",
}
FIELDS = {
    "entity_id",
    "pet_ref",
    "version",
    "revision",
    "request_id",
    "activity_id",
    "stage",
    "approach",
}


def _hex(value: Any, length: int = 32) -> bool:
    return (
        isinstance(value, str)
        and len(value) == length
        and bool(re.fullmatch("[0-9a-f]+", value))
    )


def _valid(data: dict) -> bool:
    return (
        isinstance(data, dict)
        and data.keys() == FIELDS
        and all(isinstance(data[k], str) for k in FIELDS - {"revision", "version"})
        and len(data["entity_id"]) <= 255
        and re.fullmatch(r"sensor\.[a-z0-9_]+", data["entity_id"]) is not None
        and _hex(data["pet_ref"])
        and _hex(data["request_id"])
        and type(data["version"]) is int
        and data["version"] == VERSION
        and type(data["revision"]) is int
        and 0 <= data["revision"] <= MAX_REVISION
        and data["activity_id"] in ACTIVITIES.values()
        and data["stage"] in model.LIFE_STAGES[1:]
        and data["approach"] in ("A", "B")
    )


@dataclass(frozen=True, slots=True)
class Progress:
    """Each revision represents exactly one finish, even after growth stops."""

    revision: int = 0
    history: tuple[str, ...] = ()
    request_id: str = ""
    digest: str = ""

    @classmethod
    def read(cls, state: model.PetState, ref: str) -> Progress | None:
        unknown = getattr(state, "unknown", {})
        if "together" not in unknown:
            return cls()
        raw = unknown["together"]
        # Never replace a future format or a damaged current record.
        if (
            not isinstance(raw, dict)
            or type(raw.get("version")) is not int
            or raw["version"] != VERSION
            or not _hex(raw.get("ref"))
        ):
            return None
        if raw["ref"] != ref:
            return cls()
        revision = raw.get("revision")
        history = raw.get("history")
        if not (
            type(revision) is int
            and 1 <= revision <= MAX_REVISION
            and isinstance(history, list)
            and len(history) == min(5, revision)
            and all(item in ("A", "B") for item in history)
            and _hex(raw.get("request_id"))
            and _hex(raw.get("digest"), 64)
        ):
            return None
        return cls(revision, tuple(history), raw["request_id"], raw["digest"])

    def store(self, ref: str) -> dict:
        return {
            "version": VERSION,
            "ref": ref,
            "revision": self.revision,
            "history": list(self.history),
            "request_id": self.request_id,
            "digest": self.digest,
        }

    def view(self) -> dict:
        count = min(6, self.revision)
        return {
            "version": VERSION,
            "revision": self.revision,
            "tier": sum(count >= step for step in (1, 3, 6)),
            "outcome": self.history[-1] if self.history else None,
            "preference": next(
                (a for a in ("A", "B") if self.history.count(a) >= 3), None
            ),
        }


def view(pet: PetCoordinator) -> dict | None:
    state = pet.state
    if (
        state is None
        or state.species not in ACTIVITIES
        or WORLDS[state.species] != pet.world
    ):
        return None
    progress = Progress.read(state, activity_support.incarnation(pet))
    return progress.view() if progress else None


async def finish(hass: Any, connection: Any, data: dict) -> dict:
    """Accept only the finish fields, without a websocket envelope or rewards."""
    if not _valid(data):
        return {"result": "illegal"}

    def resolve() -> PetCoordinator | None:
        return activity_support.pet_for(
            hass, connection, data["entity_id"], control="button.play"
        )

    pet = resolve()
    if pet is None:
        return {"result": "forbidden"}
    ref = data["pet_ref"]
    async with activity_support.gameplay_lock(pet):
        state = pet.state

        def current() -> bool:
            return (
                state is not None
                and pet.state is state
                and pet._current()
                and activity_support.incarnation(pet) == ref
            )

        if not current():
            return {"result": "pet_changed"}
        # Permissions and entity assignments can change while waiting for care.
        if resolve() is not pet:
            return {"result": "forbidden"}
        if (
            WORLDS.get(state.species) != pet.world
            or ACTIVITIES.get(state.species) != data["activity_id"]
        ):
            return {"result": "illegal"}
        progress = Progress.read(state, ref)
        if progress is None:
            return {"result": "unsupported"}
        digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
        if data["request_id"] == progress.request_id:
            if digest != progress.digest:
                return {"result": "illegal"}
            return {"result": "ok", **progress.view()}
        if data["revision"] != progress.revision or progress.revision == MAX_REVISION:
            return {"result": "changed", **progress.view()}

        def available() -> bool:
            return (
                model.life_stage(state) == data["stage"]
                and not (
                    state.resting or state.asleep or state.lights_out or state.sick
                )
                and state.call is None
                and not (state.away and pet.privacy)
            )

        if not available():
            return {"result": "not_now"}
        updated = Progress(
            progress.revision + 1,
            (*progress.history[-4:], data["approach"]),
            data["request_id"],
            digest,
        )
        saved = updated.store(ref)
        user = connection.user
        person = None if user.system_generated else user.id
        finish_wish = None

        def snapshot() -> dict:
            nonlocal finish_wish
            if not current():
                raise _FinishRefused("pet_changed")
            if resolve() is not pet:
                raise _FinishRefused("forbidden")
            if not available():
                raise _FinishRefused("not_now")
            finish_wish = _PlayWish.prepare(pet, state, person)
            return (
                state.to_dict()
                | {"together": saved}
                | (finish_wish.fields() if finish_wish else {})
            )

        # RequiredStore cancels the ordinary delayed write before it tries
        # the snapshot. Restore that write on failure, with committed state
        # only. This also covers cancellation during an unload.
        committed = False
        try:
            await pet.async_save_now(snapshot=snapshot)
            committed = True
        except _FinishRefused as err:
            return {"result": str(err)}
        finally:
            if not committed and current():
                pet._save()
        if not current():
            return {"result": "pet_changed"}
        vars(state).setdefault("unknown", {})["together"] = saved
        if finish_wish:
            pet._fire(finish_wish.commit(state))
            pet._save()
        pet._publish()
        return {"result": "ok", **updated.view()}


class _FinishRefused(Exception):
    """The queued write lost access to an available companion."""


@dataclass
class _PlayWish:
    """The ordinary play wish and bond credit included in a round's save."""

    proposed: model.PetState
    prior_wish: dict
    person: str | None
    day: str
    rng: random.Random
    granted: list[model.Event]

    @classmethod
    def prepare(
        cls, pet: PetCoordinator, state: model.PetState, person: str | None
    ) -> _PlayWish | None:
        wish = pet._open_wish()
        if not wish or wish.get("kind") != "play":
            return None
        now = pet._now()
        today, hour = pet._today(now)
        proposal = copy(state)
        proposal.wish = wish.copy()
        granted = model.grant_wish(proposal, "play", now, today, hour, None)
        if not granted:
            return None
        rng = copy(pet.rng)
        if person is not None:
            proposal.bonds = state.bonds.copy()
            if person in proposal.bonds:
                proposal.bonds[person] = deepcopy(proposal.bonds[person])
            model.add_bond(proposal, person, "wish", today, copy(rng))
        return cls(proposal, wish, person, today, rng, granted)

    def fields(self) -> dict:
        return {
            "wish": self.proposed.wish,
            "happiness": self.proposed.happiness,
            "bonds": deepcopy(self.proposed.bonds),
        }

    def commit(self, state: model.PetState) -> list[model.Event]:
        # Time and household inputs can move while the disk writer yields.
        # Apply the same credit to current meters and keep any newer wish.
        if state.wish is self.prior_wish:
            state.wish = self.proposed.wish
        state.happiness = min(100.0, state.happiness + model.R.WISH_HAPPINESS)
        if self.person is None:
            return self.granted
        now_day = state.bonds.get(self.person, {}).get("day") or self.day
        return self.granted + model.add_bond(
            state, self.person, "wish", max(now_day, self.day), self.rng
        )
