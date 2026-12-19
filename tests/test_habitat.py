"""Furnishings belong to the current pet and the selected world."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
import random
from typing import Any
from unittest.mock import AsyncMock

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
import pytest

from custom_components.virtual_pet import habitat, model, outing
from custom_components.virtual_pet.activity_support import incarnation

from .test_channel import command, pushed, subscribe
from .test_init import STORE_KEY, hatched_pet, setup


def woodland(revision: int, slots: list[str | None], *, cup: bool = False) -> dict:
    return {
        "version": 1,
        "world": "woodland",
        "revision": revision,
        "cup": cup,
        "slots": slots,
        "unlocked": ["hideout", "cup"] if cup else ["hideout"],
    }


@pytest.fixture
async def companion(
    hass: HomeAssistant, hass_storage: dict[str, Any], freezer: FrozenDateTimeFactory
) -> Any:
    freezer.move_to("2026-10-26 14:00:00+00:00")
    age_hours = dict(model.R.STAGE_STARTS)["adult"] + model.R.LAY_EGG_AFTER_ADULT_HOURS
    stored = hatched_pet(
        dt_util.utcnow().timestamp(), species="bird", age_hours=age_hours
    )
    stored["data"]["bonds"] = {"viewer": {"gifts": ["acorncup"]}}
    hass_storage[STORE_KEY] = stored
    return (await setup(hass)).runtime_data


def roll_acorn(pet: Any) -> None:
    path = Path(habitat.__file__).parent / "frontend" / "worlds.json"
    finds = json.loads(path.read_text())["woodland"]["finds"]
    acorn = next(find for find in finds if find["id"] == "acorn")
    state = pet.state
    now = pet._now()
    state.next_find_at = now

    class Lucky(random.Random):
        def random(self) -> float:
            return 0.0

    assert model.roll_find(
        state,
        now,
        "2026-10-26",
        "woodland",
        [acorn],
        {},
        {"woodland": {"acorn"}},
        Lucky(),
    ) == [{"type": "found", "id": "acorn", "world": "woodland"}]


async def test_furnish_permissions_shared_updates_retry_and_reload(
    companion: Any,
    hass: HomeAssistant,
    hass_ws_client: Any,
    hass_admin_user: Any,
    hass_read_only_access_token: str,
    hass_storage: dict[str, Any],
) -> None:
    admin = await hass_ws_client(hass)
    shared = await hass_ws_client(hass, hass_read_only_access_token)
    ref = incarnation(companion)

    def layout(message: dict[str, Any]) -> dict[str, Any]:
        return message["house"]["gameplay"]["habitat"]

    async def furnish(client: Any, revision: int, *slots: str | None, **changes: Any):
        data = {
            "entity_id": "sensor.pip_life_stage",
            "pet_ref": ref,
            "action": "confirm",
            "version": 1,
            "revision": revision,
            "slots": list(slots),
        }
        return await command(client, "habitat", **(data | changes))

    empty = woodland(0, [None, None])
    assert layout(await subscribe(admin)) == empty
    assert layout(await subscribe(shared, shared=True)) == empty
    assert companion.state.bonds["viewer"]["gifts"] == ["acorncup"]
    assert (await furnish(shared, 0, "hideout", None))["error"]["code"] == "forbidden"
    assert (await furnish(admin, 0, "cup", None))["result"]["result"] == "illegal"

    saved = await furnish(admin, 0, "hideout", None)
    starter = woodland(1, ["hideout", None])
    assert saved["result"] == {"result": "ok", **starter}
    assert any(layout(event) == starter for event in await pushed(shared))
    assert (await furnish(admin, 0, "hideout", None))["result"] == saved["result"]
    assert (await furnish(admin, 0, None, "hideout"))["result"] == {
        "result": "changed",
        **starter,
    }

    roll_acorn(companion)
    assert (await furnish(admin, 1, "hideout", "hideout"))["result"][
        "result"
    ] == "illegal"
    for revision, slots in enumerate(
        [("hideout", "cup"), ("cup", "hideout"), ("cup", None), (None, None)], 1
    ):
        assert (await furnish(admin, revision, *slots))["result"] == {
            "result": "ok",
            **woodland(revision + 1, list(slots), cup=True),
        }
    placed = (await furnish(admin, 5, None, "cup"))["result"]
    assert placed["result"] == "ok"
    stored = hass_storage[STORE_KEY]["data"]
    assert stored["collection"]["woodland"]["finds"] == {"acorn": "2026-10-26"}
    assert stored["habitat"]["worlds"]["woodland"]["slots"] == [None, "cup"]

    entry = companion.config_entry
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert habitat.view(entry.runtime_data) == woodland(6, [None, "cup"], cup=True)
    assert incarnation(entry.runtime_data) == ref


async def test_retirement_resets_slots_and_rejects_an_old_editor(
    companion: Any,
) -> None:
    roll_acorn(companion)
    ref = incarnation(companion)
    await habitat.confirm(companion, ref, 1, 0, ["cup", "hideout"])
    assert await companion.async_lay_egg()
    assert "habitat" not in companion.state.unknown
    assert await habitat.confirm(companion, ref, 1, 1, [None, None]) == {
        "result": "pet_changed"
    }
    assert habitat.view(companion) == woodland(0, [None, None], cup=True)


async def test_uncommitted_slots_are_hidden_and_failure_restores_state(
    companion: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    reached_disk = asyncio.Event()
    finish = asyncio.Event()

    async def write(*, snapshot) -> None:
        assert snapshot()["habitat"]["worlds"]["woodland"]["slots"] == ["hideout", None]
        reached_disk.set()
        await finish.wait()
        raise OSError("disk")

    save = AsyncMock(side_effect=write)
    monkeypatch.setattr(companion, "async_save_now", save)
    ref = incarnation(companion)
    original = habitat.view(companion)
    pending = asyncio.create_task(
        habitat.confirm(companion, ref, 1, 0, ["hideout", None])
    )
    await reached_disk.wait()
    assert habitat.view(companion) == original
    finish.set()
    with pytest.raises(OSError, match="disk"):
        await pending
    assert habitat.view(companion) == original
    assert "habitat" not in companion.state.unknown


async def test_first_layout_save_initializes_missing_unknown(companion: Any) -> None:
    del companion.state.unknown
    assert habitat.view(companion) == woodland(0, [None, None])

    ref = incarnation(companion)
    saved = await habitat.confirm(companion, ref, 1, 0, [None, "hideout"])

    assert saved == {"result": "ok", **woodland(1, [None, "hideout"])}
    assert habitat.view(companion) == woodland(1, [None, "hideout"])


def test_malformed_slots_hide_unknown_props_and_drop_duplicates() -> None:
    base = {"version": 1, "revision": 6, "ref": "life", "slots": [["cup"], "hideout"]}
    assert habitat.Layout.read(base, "life", "woodland").slots == (None, "hideout")
    duplicate = base | {"slots": ["cup", "cup"]}
    layout = habitat.Layout.read(duplicate, "life", "woodland")
    assert layout.view("woodland", ("hideout", "cup"))["slots"] == ["cup", None]
    assert layout.view("woodland", ("hideout",))["slots"] == [None, None]
    assert habitat.Layout.read(base, "new", "woodland").revision == 0
    assert habitat.Layout.read(base, "life", "pond").revision == 0


async def test_legacy_woodland_layout_survives_edits_in_another_world(companion: Any):
    ref = incarnation(companion)
    legacy = {"version": 1, "revision": 3, "ref": ref, "slots": [None, "hideout"]}
    companion.state.unknown["habitat"] = legacy
    original = woodland(3, [None, "hideout"])
    assert habitat.view(companion) == original

    companion.world = "tidepool"
    assert habitat.view(companion)["slots"] == [None, None]
    assert await habitat.confirm(companion, ref, 1, 3, ["hideout", None]) == {
        "result": "world_changed",
    }
    assert (
        await habitat.confirm(companion, ref, 1, 0, ["hideout", None], world="tidepool")
    )["result"] == "illegal"
    assert (
        await habitat.confirm(
            companion, ref, 1, 0, [None, "shellrest"], world="tidepool"
        )
    )["result"] == "ok"
    assert companion.state.unknown["habitat"]["worlds"]["woodland"] == legacy

    companion.world = "woodland"
    assert habitat.view(companion) == original
    assert (await habitat.confirm(companion, ref, 1, 3, ["hideout", None]))[
        "revision"
    ] == 4
    companion.world = "tidepool"
    assert habitat.view(companion)["slots"] == [None, "shellrest"]


@pytest.mark.parametrize(
    ("world", "find", "mark", "value"),
    [
        ("woodland", "acorn", None, None),
        ("tidepool", "greenseaglass", None, None),
        ("pond", None, "channel", 0),
        ("nightsky", None, "stars", [6, 3, 0, 1, 2, 5, 8]),
        ("terrarium", None, "shelter", 3),
        ("hearth", None, "hearth", 0),
    ],
)
async def test_world_choices_unlock_persist_and_conflict(
    companion: Any,
    hass_storage: dict[str, Any],
    world: str,
    find: str | None,
    mark: str | None,
    value: Any,
) -> None:
    companion.world = world
    ref = incarnation(companion)
    starter, earned = habitat.PROPS[world]

    async def confirm(revision: int, left: str | None, right: str | None) -> dict:
        return await habitat.confirm(
            companion, ref, 1, revision, [left, right], world=world
        )

    assert habitat.view(companion)["unlocked"] == [starter]
    assert (await confirm(0, None, earned))["result"] == "illegal"
    assert (await confirm(0, starter, None))["result"] == "ok"

    if world == "tidepool":
        for revision, action in enumerate(("walk", "ridge", "high", "return")):
            ending = await outing.act(companion, ref, action, revision, outing.VERSION)
            assert ending["result"] == "ok"
        assert ending["completed"] == "ridge"
    elif find:
        companion.state.collection.setdefault(world, {"finds": {}, "visitors": {}})[
            "finds"
        ][find] = "2026-10-26"
    else:
        companion.state.unknown["activity_marks"] = {mark: value}
    assert habitat.view(companion)["unlocked"] == [starter, earned]

    left = await confirm(1, earned, starter)
    assert left["result"] == "ok"
    conflict = await confirm(1, starter, earned)
    assert conflict["result"] == "changed"
    assert conflict["slots"] == [earned, starter]
    assert (await confirm(2, None, earned))["result"] == "ok"
    saved = hass_storage[STORE_KEY]["data"]
    companion.state = model.PetState.from_dict(saved)
    assert habitat.view(companion)["slots"] == [None, earned]
    assert (await confirm(3, None, None))["slots"] == [None, None]


async def test_corgi_earns_snack_mat_through_existing_tasting_progress(companion: Any):
    companion.world = "hearth"
    companion.state.species = "corgi"
    ref = incarnation(companion)
    companion.state.unknown["tasting"] = {
        "version": 1,
        "ref": "old",
        "tasted": ["apple"],
    }
    assert habitat.view(companion)["unlocked"] == ["braidedrug"]
    companion.state.unknown["tasting"]["ref"] = ref
    assert habitat.view(companion)["unlocked"] == ["braidedrug", "snackmat"]
    saved = await habitat.confirm(
        companion, ref, 1, 0, ["snackmat", None], world="hearth"
    )
    assert saved["slots"] == ["snackmat", None]


async def test_common_maple_seed_unlocks_hideout_toss_on_return(
    companion: Any, hass: HomeAssistant
) -> None:
    assert not companion._house_view()["gameplay"]["seed_toss"]
    roll_acorn(companion)
    companion.state.collection["woodland"]["finds"]["mapleseed"] = "2026-10-26"
    await companion.async_save_now()
    entry = hass.config_entries.async_entries("virtual_pet")[0]
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.runtime_data._house_view()["gameplay"]["seed_toss"]
