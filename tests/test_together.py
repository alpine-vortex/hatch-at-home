"""Exercise the registered species play command and both subscription modes."""

from __future__ import annotations

import asyncio
from copy import deepcopy
from datetime import timedelta

from homeassistant.const import CONF_NAME
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from homeassistant.util.file import WriteError
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, flush_store

from custom_components.virtual_pet import activity_support, model, together
from custom_components.virtual_pet.const import DOMAIN
from custom_components.virtual_pet.coordinator import PetStore

from .test_channel import EARLY, command, pushed, subscribe
from .test_init import STORE_KEY, hatched_pet, setup

# Capture HA's real disk methods before hass_storage substitutes its JSON double.
DISK_WRITE = PetStore._async_write_data
DISK_LOAD = PetStore._async_load
EMPTY = {"version": 1, "revision": 0, "tier": 0, "outcome": None, "preference": None}
FIRST = EMPTY | {"revision": 1, "tier": 1, "outcome": "A"}


def open_play_wish(pet):
    day, _ = pet._today(pet._now())
    pet.state.wish = {"day": day, "kind": "play", "granted": False}


@pytest.fixture
async def companion(hass, hass_storage, freezer):
    EARLY.clear()
    freezer.move_to("2026-10-26 14:00:00+00:00")
    now = dt_util.utcnow().timestamp()
    age = dict(model.R.STAGE_STARTS)["adult"] + model.R.LAY_EGG_AFTER_ADULT_HOURS + 1
    hass_storage[STORE_KEY] = hatched_pet(
        now, species="bird", age_hours=age, born=now - age * 3600
    )
    return (await setup(hass)).runtime_data


@pytest.fixture
def enabled(companion):
    return companion


def request(pet, **changes):
    return {
        "entity_id": "sensor.pip_life_stage",
        "pet_ref": activity_support.incarnation(pet),
        "version": 1,
        "revision": 0,
        "request_id": "a" * 32,
        "stage": "adult",
        "activity_id": "nest",
        "approach": "A",
    } | changes


def summary(event):
    return event["house"]["gameplay"].get("together")


@pytest.mark.parametrize("species", sorted(together.ACTIVITIES))
async def test_normal_setup_registers_play(hass, companion, hass_ws_client, species):
    client = await hass_ws_client(hass)
    companion.state.species = species
    companion.world = together.WORLDS[species]
    assert summary(await subscribe(client)) == EMPTY
    data = request(companion, activity_id=together.ACTIVITIES[species])
    assert (await command(client, "together", **data))["result"] == {
        "result": "ok",
        **FIRST,
    }


async def test_permissions_schema_and_shared_channel(
    hass, enabled, hass_ws_client, hass_read_only_access_token
):
    writer = await hass_ws_client(hass)
    reader = await hass_ws_client(hass, hass_read_only_access_token)
    assert summary(await subscribe(writer)) == EMPTY
    assert summary(await subscribe(reader, shared=True)) == EMPTY
    data = request(enabled)
    denied = await command(reader, "together", **data)
    assert denied["error"]["code"] == "forbidden"
    for extra in ({"answer": "discard"}, {"reward": 1}, {"preference": "A"}):
        response = await command(writer, "together", **(data | extra))
        assert response["error"]["code"] == "invalid_format"
    for changes in (
        {"activity_id": "pantry"},
        {"version": 2},
        {"approach": "C"},
        {"revision": -1},
    ):
        response = await command(writer, "together", **(data | changes))
        assert response["result"] == {"result": "illegal"}
    before = deepcopy(enabled.state.to_dict())
    response = await command(writer, "together", **data)
    assert response["result"] == {"result": "ok", **FIRST}
    after = enabled.state.to_dict()
    after.pop("together")
    assert after == before
    for client in (writer, reader):
        assert [summary(e) for e in await pushed(client) if "house" in e] == [FIRST]
    assert all("together" not in state.attributes for state in hass.states.async_all())


async def test_finish_bound_to_the_right_pet(
    hass, companion, hass_storage, hass_ws_client
):
    """Identical birds and a writer who can play with both isolate the ref check."""
    key = f"{DOMAIN}.second_test"
    hass_storage[key] = deepcopy(hass_storage[STORE_KEY])
    hass_storage[key]["key"] = key
    hass_storage[key]["data"]["name"] = "Birch"
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Birch",
        data={CONF_NAME: "Birch", "new_pet": True},
        entry_id="second_test",
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    other = entry.runtime_data
    client = await hass_ws_client(hass)
    a = request(companion)
    b = request(other, entity_id="sensor.birch_life_stage")
    assert a["pet_ref"] != b["pet_ref"]
    for source, target in ((a, b), (b, a)):
        swapped = source | {"entity_id": target["entity_id"]}
        response = await command(client, "together", **swapped)
        assert response["result"] == {"result": "pet_changed"}
        assert together.view(companion) == together.view(other) == EMPTY
        for store_key in (STORE_KEY, key):
            assert "together" not in hass_storage[store_key]["data"]
    for data in (a, b):
        response = await command(client, "together", **data)
        assert response["result"] == {"result": "ok", **FIRST}
    assert together.view(companion) == together.view(other) == FIRST


async def test_queue_rechecks_play_control(hass, enabled, hass_ws_client, monkeypatch):
    registry = er.async_get(hass)
    client = await hass_ws_client(hass)
    entered = asyncio.Event()
    resolve = activity_support.pet_for

    def observed(*args, **kwargs):
        pet = resolve(*args, **kwargs)
        entered.set()
        return pet

    monkeypatch.setattr(activity_support, "pet_for", observed)
    async with enabled.gameplay_lock:
        pending = asyncio.create_task(command(client, "together", **request(enabled)))
        await asyncio.wait_for(entered.wait(), 2)
        registry.async_remove("button.pip_play")
    assert (await pending)["error"]["code"] == "forbidden"
    assert together.view(enabled) == EMPTY


async def test_writer_lock_keeps_proposal_private_and_serializes_screens(
    hass,
    enabled,
    hass_ws_client,
    monkeypatch,
    hass_storage,
    hass_admin_user,
    hass_owner_user,
):
    owner_token = await hass.auth.async_create_refresh_token(
        hass_owner_user, "http://localhost/"
    )
    other = await hass_ws_client(hass, hass.auth.async_create_access_token(owner_token))
    first = await hass_ws_client(hass)
    viewer = await hass_ws_client(hass)
    assert summary(await subscribe(viewer, shared=True)) == EMPTY
    open_play_wish(enabled)
    started, resume = asyncio.Event(), asyncio.Event()
    write = enabled.store._async_write_data
    writes = 0

    async def delay(data):
        nonlocal writes
        writes += 1
        started.set()
        await resume.wait()
        await write(data)

    monkeypatch.setattr(enabled.store, "_async_write_data", delay)
    data = request(enabled)
    attempt = asyncio.create_task(command(first, "together", **data))
    try:
        await asyncio.wait_for(started.wait(), 2)
        assert enabled.store._write_lock.locked()
        assert enabled.gameplay_lock.locked()
        assert together.view(enabled) == EMPTY
        assert not enabled.state.wish["granted"]
        assert not enabled.state.bonds
        assert "together" not in hass_storage[STORE_KEY]["data"]
        rival = asyncio.create_task(
            command(
                other, "together", **(data | {"request_id": "b" * 32, "approach": "B"})
            )
        )
        assert await pushed(viewer) == []
        assert not rival.done()
    finally:
        resume.set()
    assert (await attempt)["result"] == {"result": "ok", **FIRST}
    assert (await rival)["result"] == {"result": "changed", **FIRST}
    assert (await command(other, "together", **data))["result"] == {
        "result": "ok",
        **FIRST,
    }
    assert writes == 1
    assert enabled.state.bonds[hass_admin_user.id]["points"] == model.R.BOND_WISH_POINTS
    assert hass_owner_user.id not in enabled.state.bonds
    assert [summary(e) for e in await pushed(viewer)] == [FIRST]


async def test_failed_write_preserves_queued_care(
    hass, enabled, hass_ws_client, monkeypatch, hass_storage
):
    client = await hass_ws_client(hass)
    await command(client, "together", **request(enabled))
    assert summary(await subscribe(client)) == FIRST
    enabled.state.hunger = 33
    open_play_wish(enabled)
    before_happy = enabled.state.happiness
    before_bonds = deepcopy(enabled.state.bonds)
    enabled._save()
    data = request(enabled, revision=1, request_id="b" * 32, approach="B")

    async def fail(_):
        raise WriteError("synthetic write failure")

    with monkeypatch.context() as patch:
        patch.setattr(enabled.store, "_async_write_data", fail)
        response = await command(client, "together", **data)
        assert response["error"]["code"] == "save_failed"
    assert await pushed(client) == []
    assert together.view(enabled) == FIRST
    assert not enabled.state.wish["granted"]
    assert enabled.state.happiness == before_happy
    assert enabled.state.bonds == before_bonds
    await flush_store(enabled.store)
    stored = hass_storage[STORE_KEY]["data"]
    assert stored["hunger"] == 33
    assert stored["together"]["revision"] == 1
    assert not stored["wish"]["granted"]
    second = FIRST | {"outcome": "B", "revision": 2}
    assert (await command(client, "together", **data))["result"] == {
        "result": "ok",
        **second,
    }
    assert [summary(e) for e in await pushed(client)] == [second]
    assert enabled.state.wish["granted"]
    assert hass_storage[STORE_KEY]["data"]["wish"]["granted"]


@pytest.mark.parametrize("species", ["bird", "kitten", "bat"])
@pytest.mark.parametrize("shared", [False, True])
async def test_species_finish_grants_the_play_wish_once(
    hass, enabled, hass_ws_client, hass_storage, species, shared
):
    client = await hass_ws_client(hass)
    await subscribe(client, shared=shared)
    state = enabled.state
    state.species = species
    enabled.world = together.WORLDS[species]
    state.happiness = 70
    open_play_wish(enabled)
    points = sum(b["points"] for b in state.bonds.values())
    energy, weight, games = state.energy, state.weight, deepcopy(state.games)
    data = request(enabled, activity_id=together.ACTIVITIES[species])
    assert (await command(client, "together", **data))["result"]["result"] == "ok"
    stored = hass_storage[STORE_KEY]["data"]
    assert stored["wish"]["granted"]
    assert stored["together"]["revision"] == 1
    assert (
        sum(b["points"] for b in stored["bonds"].values())
        == points + model.R.BOND_WISH_POINTS
    )
    assert (await command(client, "together", **data))["result"]["result"] == "ok"
    conflict = data | {"request_id": "b" * 32}
    assert (await command(client, "together", **conflict))["result"][
        "result"
    ] == "changed"
    replay = conflict | {"revision": 1, "approach": "B"}
    assert (await command(client, "together", **replay))["result"]["result"] == "ok"
    assert state.happiness == 70 + model.R.WISH_HAPPINESS
    assert (
        sum(b["points"] for b in state.bonds.values())
        == points + model.R.BOND_WISH_POINTS
    )
    assert (state.energy, state.weight, state.games) == (energy, weight, games)


@pytest.mark.parametrize("happiness", [10, 20, 30])
@pytest.mark.parametrize("energy", [14, 15])
async def test_play_can_answer_a_real_call_without_granting_the_wish(
    hass, enabled, hass_ws_client, happiness, energy
):
    client = await hass_ws_client(hass)
    state = enabled.state
    now = enabled._now()
    state.happiness = happiness
    state.energy = energy
    state.call = model.Call("happiness", now - 1, now + 60)
    open_play_wish(enabled)
    play = request(enabled)
    care = {key: play[key] for key in ("entity_id", "pet_ref")} | {"started": now - 1}
    assert (await command(client, "together", **play))["result"] == {
        "result": "not_now"
    }
    assert (await command(client, "comfort_call", **care))["result"] == {"result": "ok"}
    assert state.call is None and state.happiness >= 40
    assert state.energy == energy and not state.wish["granted"]
    assert (await command(client, "comfort_call", **care))["result"] == {
        "result": "not_now"
    }


async def test_a_stale_comfort_press_cannot_answer_a_whine_or_another_pet(
    hass, enabled, hass_ws_client
):
    client = await hass_ws_client(hass)
    state = enabled.state
    now = enabled._now()
    state.happiness = 70
    state.call = model.Call("fake", now, now + 60)
    before = state.to_dict()
    play = request(enabled)
    care = {key: play[key] for key in ("entity_id", "pet_ref")} | {"started": now}
    assert (await command(client, "comfort_call", **care))["result"] == {
        "result": "not_now"
    }
    stale = care | {"pet_ref": "stale"}
    assert (await command(client, "comfort_call", **stale))["result"] == {
        "result": "pet_changed"
    }
    assert state.to_dict() == before


async def test_comfort_leaves_a_new_rest_call_open(
    hass, enabled, hass_ws_client, freezer
):
    client = await hass_ws_client(hass)
    state = enabled.state
    now = enabled._now()
    state.energy, state.happiness = 14, 10
    state.call = model.Call("happiness", now, now + 60)
    play = request(enabled)
    care = {key: play[key] for key in ("entity_id", "pet_ref")} | {"started": now}
    freezer.tick(timedelta(seconds=1))
    assert (await command(client, "comfort_call", **care))["result"] == {"result": "ok"}
    assert state.happiness == 40
    assert state.call is not None and state.call.reason == "energy"


async def test_disk_receipt_survives_reconnect_and_reload(
    hass, enabled, hass_ws_client, monkeypatch, tmp_path
):
    # Restore HA's real file IO for the synthetic pet only. All files stay in
    # pytest's own directory. All other HA stores keep their normal test double.
    path = tmp_path / "pet.json"
    monkeypatch.setattr(PetStore, "path", property(lambda self: str(path)))
    monkeypatch.setattr(PetStore, "_async_load", DISK_LOAD)
    monkeypatch.setattr(PetStore, "_async_write_data", DISK_WRITE)
    client = await hass_ws_client(hass)
    viewer = await hass_ws_client(hass)
    await subscribe(viewer, shared=True)
    data = request(enabled)
    # Never consume the first acknowledgement. The other screen sees the commit.
    await client.send_json_auto_id({"type": "virtual_pet/together", **data})
    event = await asyncio.wait_for(viewer.receive_json(), 2)
    assert summary(event["event"]) == FIRST
    await client.close()
    assert await hass.async_add_executor_job(path.is_file)
    entry = enabled.config_entry
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert entry.runtime_data is not enabled
    assert together.view(entry.runtime_data) == FIRST
    assert any(
        summary(event) == FIRST for event in await pushed(viewer) if "house" in event
    )
    new = await hass_ws_client(hass)
    assert summary(await subscribe(new)) == FIRST
    assert (await command(new, "together", **data))["result"] == {
        "result": "ok",
        **FIRST,
    }
    assert await pushed(new) == []
    changed = await command(new, "together", **(data | {"approach": "B"}))
    assert changed["result"] == {"result": "illegal"}
    assert together.view(entry.runtime_data) == FIRST


async def test_stage_change_retirement_and_future_save(
    hass, enabled, hass_ws_client, hass_storage
):
    client = await hass_ws_client(hass)
    age = enabled.state.age_hours
    enabled.state.age_hours = dict(model.R.STAGE_STARTS)["teen"]
    enabled.state.species = "squirrel"
    data = request(enabled, activity_id="pantry", stage="teen")
    assert (await command(client, "together", **data))["result"] == {
        "result": "ok",
        **FIRST,
    }
    enabled.state.age_hours = age
    assert together.view(enabled) == FIRST
    stale = data | {"revision": 1, "request_id": "b" * 32}
    assert (await command(client, "together", **stale))["result"] == {
        "result": "not_now"
    }
    seed = enabled.prepare_separate_egg(
        enabled.state.generation, "bird", use_choice=True
    )
    assert seed is not None and "together" not in seed
    assert await enabled.async_lay_egg()
    assert "together" not in enabled.state.to_dict()
    assert (await command(client, "together", **data))["result"] == {
        "result": "pet_changed"
    }
    enabled.state.species = "bird"
    enabled.state.age_hours = age
    assert together.view(enabled) == EMPTY
    future = {"version": 2, "ref": activity_support.incarnation(enabled), "other": True}
    enabled.state.unknown["together"] = deepcopy(future)
    assert together.view(enabled) is None
    assert (await command(client, "together", **request(enabled)))["result"] == {
        "result": "unsupported"
    }
    await enabled.async_save_now()
    assert hass_storage[STORE_KEY]["data"]["together"] == future
