"""Who may play for the pet: a login that may press its play button. Home Assistant
checks no entity permission for our own services, so play_game and hop do."""

from __future__ import annotations

from typing import Any

from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util
import pytest

from custom_components.virtual_pet.const import DOMAIN

from .test_hop_settle import plain_list
from .test_init import STORE_KEY, hatched_pet, setup

PET = "sensor.pip_mood"


@pytest.fixture
async def pet(hass: HomeAssistant, hass_storage, freezer):
    freezer.move_to("2026-10-26 14:00:00+00:00")
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp())
    return (await setup(hass)).runtime_data


@pytest.fixture
def looking(hass_read_only_user) -> Context:
    return Context(user_id=hass_read_only_user.id)


async def call(
    hass: HomeAssistant, service: str, context: Context | None = None, **data: Any
) -> dict[str, Any]:
    return await hass.services.async_call(
        DOMAIN,
        service,
        {"entity_id": PET, **data},
        blocking=True,
        return_response=True,
        context=context,
    )


async def test_a_read_only_login_cannot_play(hass, pet, looking):
    with pytest.raises(Unauthorized):
        await hass.services.async_call(
            "button",
            "press",
            {"entity_id": "button.pip_play"},
            blocking=True,
            context=looking,
        )
    with pytest.raises(Unauthorized):
        await call(hass, "play_game", looking)
    assert pet.state.game is None

    started = await call(hass, "play_game")  # an automation has no user
    receipt = {"session": started["session"], "revision": started["revision"]}
    before = pet.state.to_dict()
    for move in ({"guess": "left"}, {"end": True}):
        with pytest.raises(Unauthorized):
            await call(hass, "play_game", looking, **move, **receipt)
    assert pet.state.to_dict() == before
    assert (await call(hass, "play_game", guess="left", **receipt))["result"] == "ok"


async def test_someone_who_may_control_it_plays(hass, pet, hass_admin_user):
    reply = await call(hass, "play_game", Context(user_id=hass_admin_user.id))
    assert reply["result"] == "ok"


async def test_an_unknown_user_cannot_play(hass, pet):
    with pytest.raises(Unauthorized):
        await call(hass, "play_game", Context(user_id="gone"))


async def test_a_read_only_login_sees_the_hop_board_but_cannot_settle_it(
    hass, pet, looking
):
    board = await call(hass, "hop", looking, action="board")
    assert board["result"] == "ok"
    won = {"action": "settle", "id": board["id"], "moves": plain_list(board)}
    with pytest.raises(Unauthorized):
        await call(hass, "hop", looking, **won)
    assert pet.state.hop_day["done"] is False
    assert (await call(hass, "hop", **won))["paid"] is True


async def test_a_read_only_login_cannot_settle_or_hint_a_crate_round(
    hass, pet, looking
):
    """A hint spends the round's neat find for everyone; practice is free."""
    crate = {"game": "crate-push", "level": "normal"}
    board = await call(hass, "hop", looking, action="board", **crate)
    assert board["result"] == "ok"
    here = {**crate, "round": board["round"], "id": board["id"], "moves": ""}
    for action in ("settle", "hint"):
        with pytest.raises(Unauthorized):
            await call(hass, "hop", looking, action=action, **here)
    assert not pet._crate_hinted
    assert (await call(hass, "hop", action="hint", **here))["result"] == "ok"

    practice = {"game": "crate-push", "practice": True, "round": 1}
    board = await call(hass, "hop", looking, action="board", **practice)
    hint = await call(
        hass, "hop", looking, action="hint", id=board["id"], moves="", **practice
    )
    assert board["result"] == hint["result"] == "ok"
