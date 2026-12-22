"""What a reload, a restart or a removal must keep, and must not bring back: an
open call's phone notification, and a removed pet's save."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import timedelta
from typing import Any
from unittest.mock import patch

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import Context, HomeAssistant
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
    async_mock_service,
)

from custom_components.virtual_pet import crate_push, model, wellbeing
from custom_components.virtual_pet.coordinator import PHONE_CALL_KEY, PetCoordinator
from custom_components.virtual_pet.diagnostics import (
    async_get_config_entry_diagnostics,
)

from .test_init import (  # noqa: F401
    STORE_KEY,
    hatched_pet,
    now,
    press,
    settle,
    setup,
)

CALL_TAG = "virtual_pet_test_pet_call"


class Phone:
    """A person's phone, and the pet that rings it."""

    def __init__(self, hass: HomeAssistant, me: Any, config: Any, sent: list) -> None:
        self.hass, self.me, self.config, self.sent = hass, me, config, sent

    @property
    def pet(self) -> PetCoordinator:
        return self.config.runtime_data

    def button(self, n: int = -1) -> str:
        """The first button of the nth call notification."""
        calls = [c.data["data"] for c in self.sent if c.data["data"].get("actions")]
        return calls[n]["actions"][0]["action"]

    def clears(self) -> int:
        return sum(
            c.data["message"] == "clear_notification"
            and c.data["data"]["tag"] == CALL_TAG
            for c in self.sent
        )

    async def ring(self, reason: str) -> None:
        at = self.pet._now()
        if reason == "sick":
            self.pet.state.sick = True
            self.pet._fire([{"type": "became_sick", "cause": "poop"}])
        else:
            self.pet.state.call = model.Call(reason, at, at + 900)
            self.pet._fire([{"type": "call_started", "reason": reason}])
        self.pet._save()
        await self.hass.async_block_till_done(wait_background_tasks=True)

    async def reload(self) -> None:
        assert await self.hass.config_entries.async_reload(self.config.entry_id)
        await self.hass.async_block_till_done()

    async def tap(self, action: str) -> None:
        self.hass.bus.async_fire(
            "mobile_app_notification_action",
            {"action": action},
            context=Context(user_id=self.me.id),
        )
        await self.hass.async_block_till_done(wait_background_tasks=True)


@pytest.fixture
async def phone(
    hass: HomeAssistant,
    now: float,  # noqa: F811
    hass_storage: dict[str, Any],
) -> Phone:
    me = await hass.auth.async_create_user("Me", group_ids=["system-admin"])
    MockConfigEntry(
        domain="mobile_app", data={"user_id": me.id, "device_name": "My Phone"}
    ).add_to_hass(hass)
    sent = async_mock_service(hass, "notify", "mobile_app_my_phone")
    hass_storage[STORE_KEY] = hatched_pet(
        now, hunger=40.0, species="otter", notify_users=[me.id]
    )
    return Phone(hass, me, await setup(hass), sent)


async def test_an_open_calls_button_answers_it_after_a_reload(
    hass: HomeAssistant, phone: Phone
) -> None:
    await phone.ring("hunger")
    await phone.reload()
    assert phone.pet.state.call is not None and phone.clears() == 0
    before = phone.pet.state.hunger
    await phone.tap(phone.button())
    assert phone.pet.state.hunger > before and phone.pet.state.call is None
    assert phone.clears() == 1
    fed = phone.pet.state.hunger
    await phone.tap(phone.button())  # used up
    await phone.reload()
    await phone.tap(phone.button())
    assert phone.pet.state.hunger == fed and phone.clears() == 1


async def test_a_call_survives_downtime_and_a_second_restart(
    hass: HomeAssistant, phone: Phone, freezer: FrozenDateTimeFactory
) -> None:
    """The time away is frozen: the call's own clock moves, and it is still it."""
    await phone.ring("hunger")
    for _ in range(2):
        assert await hass.config_entries.async_unload(phone.config.entry_id)
        freezer.tick(3 * 3600)
        assert await hass.config_entries.async_setup(phone.config.entry_id)
        await hass.async_block_till_done()
    before = phone.pet.state.hunger
    await phone.tap(phone.button())
    assert phone.pet.state.hunger > before and phone.clears() == 1


async def test_a_sick_calls_medicine_works_after_a_reload(
    hass: HomeAssistant, phone: Phone
) -> None:
    await phone.ring("sick")
    await phone.reload()
    await phone.tap(phone.button())
    assert phone.pet.state.care_log[-1]["action"] == "medicine"


@pytest.mark.parametrize("how", ["answered", "missed"])
async def test_the_notification_clears_when_its_call_ends_after_a_reload(
    hass: HomeAssistant, phone: Phone, freezer: FrozenDateTimeFactory, how: str
) -> None:
    await phone.ring("hunger")
    await phone.reload()
    if how == "answered":
        await press(hass, "button.pip_feed")
    else:
        phone.pet.state.hunger = 10.0  # still hungry: nobody came
        for _ in range(5):
            await settle(hass, freezer, 5 * 60)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert phone.clears() == 1


async def test_another_calls_button_does_nothing_after_a_reload(
    hass: HomeAssistant, phone: Phone
) -> None:
    await phone.ring("hunger")
    await phone.ring("hunger")  # a later one: a new token
    await phone.reload()
    before = phone.pet.state.hunger
    await phone.tap(phone.button(0))
    assert phone.pet.state.hunger == before and phone.pet.state.call is not None
    # A call nobody was told about took over: the kept button isn't its.
    phone.pet.state.call = model.Call("hunger", phone.pet._now(), 9e9)
    phone.pet._save()
    await phone.reload()
    await phone.tap(phone.button())
    assert phone.pet.state.hunger == before and phone.pet.state.call is not None


@pytest.mark.parametrize(
    "damaged",
    [
        None,
        "x",
        7,
        [],
        {},
        {"token": 5, "reason": "hunger", "started": 1},
        {"token": "", "reason": "hunger"},
        {"token": "abc", "reason": ["hunger"], "started": "soon"},
        {"token": "abc", "reason": "hunger", "started": True},
        {"token": "abc", "reason": "hunger"},
        {"token": "abc", "reason": "sick"},  # not sick
    ],
)
async def test_a_damaged_kept_call_loads_and_answers_nothing(
    hass: HomeAssistant,
    now: float,  # noqa: F811
    hass_storage: dict[str, Any],
    damaged: Any,
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(
        now,
        hunger=40.0,
        notify_users=["someone"],
        call={"reason": "hunger", "started": now, "deadline": now + 900},
        **{PHONE_CALL_KEY: damaged},
    )
    pet = (await setup(hass)).runtime_data
    assert pet.state.call is not None and pet._phone_call is None
    for token in ("abc", "", "5"):
        await pet.async_notification_button("feed", Context(), token)
    assert pet.state.call is not None
    await press(hass, "button.pip_feed")
    assert PHONE_CALL_KEY not in pet._state_dict()


async def test_the_button_token_is_only_in_the_save(
    hass: HomeAssistant,
    phone: Phone,
    hass_storage: dict[str, Any],
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level("DEBUG", "custom_components.virtual_pet")
    events: list[str] = []
    hass.bus.async_listen("virtual_pet_event", lambda e: events.append(str(e.data)))
    await phone.ring("hunger")
    token = phone.pet._phone_call[0]
    await phone.reload()
    assert token in str(hass_storage[STORE_KEY]["data"][PHONE_CALL_KEY])
    dump = str(await async_get_config_entry_diagnostics(hass, phone.config))
    states = str([s.as_dict() for s in hass.states.async_all()])
    logged = "".join(r.getMessage() for r in caplog.records if "virtual_pet" in r.name)
    assert not any(token in text for text in (dump, states, logged, *events))


# --- A look or a hint that outlives its pet --------------------------------------


async def outlived(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    pet: PetCoordinator,
    call: Callable[[], Awaitable[Any]],
    started: asyncio.Event,
    gate: asyncio.Event,
) -> Any:
    """Remove the pet while `call` waits; its answer, once no save came back."""
    task = hass.async_create_task(call(), eager_start=True)
    await started.wait()
    await hass.config_entries.async_remove(pet.pet_id)
    assert STORE_KEY not in hass_storage
    gate.set()
    answer = await task
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(hours=1), fire_all=True)
    await hass.async_block_till_done()
    assert STORE_KEY not in hass_storage
    return answer


async def test_a_visit_that_outlives_its_pet_leaves_no_save(
    hass: HomeAssistant,
    now: float,  # noqa: F811
    hass_storage: dict[str, Any],
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(now, species="otter")
    pet = (await setup(hass)).runtime_data
    me = await hass.auth.async_create_user("Me")
    pet.people.person(me.id)["my_day"] = True
    started, gate = asyncio.Event(), asyncio.Event()

    async def held(*_: Any) -> wellbeing.Day:
        started.set()
        await gate.wait()
        return wellbeing.Day()

    with patch.object(wellbeing, "read_day", held):
        answer = await outlived(
            hass, hass_storage, pet, lambda: pet.async_visit(me.id), started, gate
        )
    assert answer["notes"] == [] and answer["ask"] is None
    assert answer["counted"] is False


async def test_a_hint_that_outlives_its_pet_leaves_no_save(
    hass: HomeAssistant,
    now: float,  # noqa: F811
    hass_storage: dict[str, Any],
) -> None:
    hass_storage[STORE_KEY] = hatched_pet(now, species="otter")
    pet = (await setup(hass)).runtime_data
    pet.state.asleep = False
    board = (await pet.async_crate_push_board("easy"))["id"]
    started, gate = asyncio.Event(), asyncio.Event()
    real = hass.async_add_executor_job

    async def held(job: Any, *args: Any) -> Any:
        if job is crate_push.hint:
            started.set()
            await gate.wait()
        return await real(job, *args)

    with patch.object(hass, "async_add_executor_job", held):
        answer = await outlived(
            hass,
            hass_storage,
            pet,
            lambda: pet.async_crate_push_hint("easy", 1, board, ""),
            started,
            gate,
        )
    assert answer == {"result": "pet_changed"}
