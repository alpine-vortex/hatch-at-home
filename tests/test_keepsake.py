"""A retired parent's signature creation, kept in its journal record."""

from __future__ import annotations

import copy
import random
from typing import Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
import pytest

from custom_components.virtual_pet import activity_support, model, rates as R, together
from custom_components.virtual_pet.const import DOMAIN

from .test_init import STORE_KEY, hatched_pet, setup
from .test_lay_egg import REQUEST, STAGE, lay
from .test_model import ADULT, at, hatched

DIGEST = "d" * 64
REF = "a" * 32


def progress(history: list[str], revision: int | None = None, **changes: Any) -> dict:
    """What together.Progress stores for a pet."""
    return {
        "version": 1,
        "ref": REF,
        "revision": len(history) if revision is None else revision,
        "history": history,
        "request_id": "b" * 32,
        "digest": DIGEST,
    } | changes


def adult(species: str = "bird", **together_record: Any) -> model.PetState:
    pet = hatched(at(12), age_hours=ADULT + R.LAY_EGG_AFTER_ADULT_HOURS + 5)
    pet.species = species
    if together_record:
        pet.unknown = {"together": together_record}
    return pet


def retire(pet: model.PetState) -> model.PetState:
    egg, _ = model.lay_egg(pet, at(12), random.Random(1))
    return egg


def test_the_favourite_route_is_kept_at_the_tier_it_reached():
    egg = retire(adult(**progress(["A", "B", "B", "A", "B"], revision=9)))
    assert egg.journal[-1]["keepsake"] == {"route": "B", "tier": 3, "preferred": True}


def test_without_a_favourite_the_last_finish_is_kept():
    egg = retire(adult(**progress(["A", "B"])))
    assert egg.journal[-1]["keepsake"] == {"route": "B", "tier": 1, "preferred": False}
    egg = retire(adult(**progress(["B", "A", "B", "A"])))
    assert egg.journal[-1]["keepsake"] == {"route": "A", "tier": 2, "preferred": False}


@pytest.mark.parametrize(
    ("revision", "tier"), [(1, 1), (2, 1), (3, 2), (5, 2), (6, 3), (500, 3)]
)
def test_the_tier_follows_the_finish_thresholds(revision: int, tier: int):
    history = ["A", "B", "A", "B", "A"][: min(5, revision)]
    egg = retire(adult(**progress(history, revision=revision)))
    assert egg.journal[-1]["keepsake"]["tier"] == tier


def test_a_pet_that_never_finished_one_leaves_no_keepsake():
    assert "keepsake" not in retire(adult()).journal[-1]
    egg = retire(adult())
    assert egg.generation == 2 and egg.journal[-1]["species"] == "bird"


@pytest.mark.parametrize(
    "record",
    [
        "not a dict",
        [],
        progress(["A"], version=2),
        progress(["A"], version=True),
        progress(["A", "B"], revision=1),  # history longer than its revision allows
        progress(["A"], revision=3),  # and shorter
        progress(["A", "C"]),
        progress(["A"], revision=True),
        progress(["A"], revision=0),
        progress(["A"], revision=2**53),
        progress("A"),
    ],
)
def test_a_damaged_record_is_not_kept_and_the_egg_is_still_laid(record: Any):
    pet = adult()
    pet.unknown = {"together": record}
    egg = retire(pet)
    assert egg.generation == 2 and "keepsake" not in egg.journal[-1]


def test_no_ids_or_digests_are_copied():
    egg = retire(adult(**progress(["A"])))
    assert set(egg.journal[-1]["keepsake"]) == {"route", "tier", "preferred"}
    assert REF not in str(egg.journal) and DIGEST not in str(egg.journal)


def test_the_hatchling_starts_without_the_parents_progress():
    parent = adult(**progress(["A", "A", "A"]))
    egg = retire(parent)
    assert "together" not in egg.unknown
    assert together.Progress.read(egg, REF) == together.Progress()
    # The journal holds its own copy; the egg's later life can't change the parent's.
    assert egg.journal[-1]["keepsake"] is not parent.unknown.get("keepsake")
    egg.journal[-1]["keepsake"]["tier"] = 1
    assert parent.unknown["together"]["history"] == ["A", "A", "A"]


def test_each_generation_keeps_its_own_creation():
    first = retire(adult("bird", **progress(["A"])))
    second = first
    second.born = at(0)
    second.species = "squirrel"
    second.age_hours = ADULT + R.LAY_EGG_AFTER_ADULT_HOURS + 5
    second.unknown = {**second.unknown, "together": progress(["B", "B", "B"])}
    third, _ = model.lay_egg(second, at(12, day=3), random.Random(2))
    assert [(r["species"], r["keepsake"]["route"]) for r in third.journal] == [
        ("bird", "A"),
        ("squirrel", "B"),
    ]


def test_the_keepsake_survives_a_save_and_a_reload():
    egg = retire(adult("otter", **progress(["B", "B", "B", "A", "B"], revision=6)))
    again = model.PetState.from_dict(copy.deepcopy(egg.to_dict()))
    assert again.journal == egg.journal
    assert again.journal[-1]["keepsake"] == {
        "route": "B",
        "tier": 3,
        "preferred": True,
    }


@pytest.mark.parametrize(
    "stored",
    [
        None,
        "x",
        [1],
        {},
        {"route": "C", "tier": 1},
        {"route": "A"},
        {"route": "A", "tier": 0},
        {"route": "A", "tier": 4},
        {"route": "A", "tier": True},
        {"route": "A", "tier": 2.0},
        {"route": ["A"], "tier": 1},
    ],
)
def test_a_damaged_keepsake_is_dropped_but_the_record_is_kept(stored: Any):
    record = {"name": "Old", "species": "bird", "keepsake": stored}
    again = model.PetState.from_dict(
        hatched_pet(at(12), journal=[record])["data"], "Pip", at(12)
    )
    assert again.journal[0]["name"] == "Old" and "keepsake" not in again.journal[0]


def test_a_stored_keepsake_is_cut_to_its_known_fields():
    record = {
        "name": "Old",
        "species": "bird",
        "keepsake": {"route": "A", "tier": 2, "preferred": "yes", "note": "x" * 5000},
    }
    again = model.PetState.from_dict(
        hatched_pet(at(12), journal=[record])["data"], "Pip", at(12)
    )
    assert again.journal[0]["keepsake"] == {"route": "A", "tier": 2, "preferred": False}


def test_a_record_from_before_the_keepsake_loads_as_it_was():
    record = {"generation": 1, "name": "Old", "species": "bird", "traits": ["x"]}
    again = model.PetState.from_dict(
        hatched_pet(at(12), journal=[record])["data"], "Pip", at(12)
    )
    assert "keepsake" not in again.journal[0] and again.journal[0]["name"] == "Old"


def test_a_damaged_save_that_is_salvaged_keeps_the_keepsake():
    record = {"name": "Old", "species": "bird", "keepsake": {"route": "B", "tier": 2}}
    data = hatched_pet(at(12), journal=[record], hunger="broken")["data"]
    pet = model.PetState.salvage(data, "Pip", at(12))
    assert pet.journal[0]["keepsake"] == {"route": "B", "tier": 2, "preferred": False}


def test_every_species_with_an_activity_can_be_remembered():
    for species in together.ACTIVITIES:
        egg = retire(adult(species, **progress(["A"])))
        assert egg.journal[-1]["species"] == species
        assert egg.journal[-1]["keepsake"]["tier"] == 1


async def parent_with(
    hass: HomeAssistant, hass_storage: dict, freezer: Any, history: list[str], **at_ref
):
    freezer.move_to("2026-11-02 09:00:00+00:00")
    now = dt_util.utcnow().timestamp()
    age = 21 * 24 + 1
    hass_storage[STORE_KEY] = hatched_pet(
        now,
        age_hours=age,
        born=now - age * 3600,
        species="bird",
        raised=["bird"],
        egg_choice="bird",
    )
    entry = await setup(hass)
    pet = entry.runtime_data
    # The live pet's own reference, as the card's finish call would have saved it.
    record = progress(history, ref=activity_support.incarnation(pet), **at_ref)
    pet.state.unknown["together"] = record
    return entry


@pytest.fixture
async def developed(hass: HomeAssistant, hass_storage: dict, freezer: Any):
    return await parent_with(
        hass, hass_storage, freezer, ["A", "A", "B", "A", "B"], revision=7
    )


@pytest.fixture
async def favourite_b(hass: HomeAssistant, hass_storage: dict, freezer: Any):
    return await parent_with(hass, hass_storage, freezer, ["B", "B", "B"])


@pytest.fixture
async def another_pets(hass: HomeAssistant, hass_storage: dict, freezer: Any):
    entry = await parent_with(hass, hass_storage, freezer, ["B", "B", "B"])
    entry.runtime_data.state.unknown["together"]["ref"] = "f" * 32
    return entry


async def test_retiring_in_the_shell_keeps_the_creation_through_a_reload(
    hass: HomeAssistant, developed: Any, hass_ws_client: Any
) -> None:
    entry = developed
    client = await hass_ws_client(hass)
    assert (await lay(client))["success"]
    await hass.async_block_till_done()

    def check() -> None:
        state = entry.runtime_data.state
        assert state.generation == 2 and "together" not in state.unknown
        assert state.journal[-1]["keepsake"] == {
            "route": "A",
            "tier": 3,
            "preferred": True,
        }
        assert together.view(entry.runtime_data) in (
            None,
            {
                "version": 1,
                "revision": 0,
                "tier": 0,
                "outcome": None,
                "preference": None,
            },
        )

    check()
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    check()


async def test_a_separate_shell_leaves_the_parent_and_its_creation_alone(
    hass: HomeAssistant, favourite_b: Any, hass_ws_client: Any
) -> None:
    parent = favourite_b
    saved = dict(parent.runtime_data.state.unknown["together"])
    client = await hass_ws_client(hass)
    assert (await lay(client, request_id=REQUEST, species="squirrel"))["success"]
    await hass.async_block_till_done()
    child = next(
        e for e in hass.config_entries.async_entries(DOMAIN) if e is not parent
    )
    assert child.state is ConfigEntryState.LOADED
    assert not parent.runtime_data.state.journal  # it did not retire
    assert parent.runtime_data.state.unknown["together"] == saved
    egg = child.runtime_data.state
    assert not egg.journal and "together" not in egg.unknown
    assert hass.states.get(STAGE).state == "adult"


def test_progress_of_another_incarnation_is_not_kept():
    pet = adult(**progress(["A", "A", "A"]))
    assert retire(pet).journal[-1].get("keepsake") is not None  # no reference to check
    assert model.signature_keepsake(pet, REF)["route"] == "A"
    assert model.signature_keepsake(pet, "c" * 32) is None
    egg, _ = model.lay_egg(pet, at(12), random.Random(1), "c" * 32)
    assert "keepsake" not in egg.journal[-1]


async def test_a_pet_laying_with_another_pets_progress_keeps_nothing(
    hass: HomeAssistant, another_pets: Any, hass_ws_client: Any
) -> None:
    client = await hass_ws_client(hass)
    assert (await lay(client))["success"]
    egg = another_pets.runtime_data.state
    assert egg.generation == 2 and "keepsake" not in egg.journal[-1]
