"""Rounds of a game only the phone app has: paid once, whatever the network does."""

from __future__ import annotations

import asyncio
from typing import Any

from homeassistant.core import HomeAssistant
import pytest

from custom_components.virtual_pet import app_games, model, rates as R
from custom_components.virtual_pet.activity_support import incarnation

from .test_app_api import PET, looker, pet  # noqa: F401 (fixtures)
from .test_channel import command
from .test_init import STORE_KEY, now  # noqa: F401 (now: a fixture)

GAME = "app_fetch_catch"


def rid(n: int) -> str:
    return f"{n:032x}"


async def ask(client: Any, pet: Any, kind: str, **data: Any) -> dict[str, Any]:  # noqa: F811
    asked = {"entity_id": PET, "pet_ref": incarnation(pet), "game_id": GAME}
    async with asyncio.timeout(5):
        return await command(client, f"app/game_{kind}", **{**asked, **data})


async def start(client: Any, pet: Any) -> dict[str, Any]:  # noqa: F811
    return (await ask(client, pet, "start"))["result"]


async def finish(
    client: Any,
    pet: Any,  # noqa: F811
    ticket: str,
    request: int = 1,
    score: int = 4,
    **data: Any,
) -> dict[str, Any]:
    sent = {"ticket_id": ticket, "request_id": rid(request), "score": score}
    reply = await ask(client, pet, "finish", **{**sent, **data})
    assert reply["success"], reply
    return reply["result"]


def facts(pet: Any) -> tuple:  # noqa: F811
    """What a round may change."""
    s = pet.state
    return s.happiness, s.energy, s.hunger, len(s.care_log), model.games_played(s)


async def test_a_round_pays_like_a_game(hass, pet, hass_ws_client, hass_admin_user):  # noqa: F811
    client, me = await hass_ws_client(hass), hass_admin_user.id
    pet.state.happiness = 40.0
    before = facts(pet)
    round_ = await start(client, pet)
    assert (round_["result"], round_["throws"], round_["win_at"]) == ("ok", 5, 3)
    assert round_["best"] == 0
    assert facts(pet) == before  # a start costs nothing

    reply = await finish(client, pet, round_["ticket_id"], score=4)
    assert (reply["result"], reply["request_id"]) == ("ok", rid(1))
    assert (reply["won"], reply["score"], reply["best"]) == (True, 4, 4)
    assert reply["new_best"]
    assert reply["reward"]["happiness"] >= R.SKILL_GAME_WIN_HAPPINESS - 1
    assert reply["reward"]["energy"] == round(R.PLAY_ENERGY)
    row = pet.state.care_log[0]
    assert (row["action"], row["game"], row["score"]) == ("game", GAME, "4/5")
    assert (row["result"], row["who"]) == ("won", me)
    assert pet.state.games[GAME] == {"played": 1, "won": 1}
    bond = model.bond_of(pet.state, me)
    assert (bond["games"][GAME], bond["best"][GAME]) == (1, 4)

    round_ = await start(client, pet)
    assert round_["best"] == 4
    reply = await finish(client, pet, round_["ticket_id"], 2, score=2)
    assert (reply["won"], reply["best"], reply["new_best"]) == (False, 4, False)
    assert pet.state.games[GAME] == {"played": 2, "won": 1}


async def test_a_round_grants_a_play_wish(hass, pet, hass_ws_client, hass_admin_user):  # noqa: F811
    client, me = await hass_ws_client(hass), hass_admin_user.id
    round_ = await start(client, pet)
    today = pet._today(pet._now())[0]
    pet.state.wish = {"kind": "play", "day": today, "granted": False}
    hunger, points = pet.state.hunger, model.bond_of(pet.state, me)["points"]

    await finish(client, pet, round_["ticket_id"], score=0)  # a lost round, too
    assert pet.state.wish["granted"]
    assert pet.state.wish["who"] == me
    assert pet.state.hunger < hunger
    assert model.bond_of(pet.state, me)["points"] > points


async def test_a_round_is_paid_once(
    hass,
    pet,  # noqa: F811
    hass_ws_client,
    looker,  # noqa: F811
    hass_read_only_user,
):
    hass_read_only_user.mock_policy(
        {
            "entities": {
                "entity_ids": {
                    PET: {"read": True},
                    "button.pip_play": {"control": True},
                }
            }
        }
    )
    client = await hass_ws_client(hass)
    mine, theirs = await start(client, pet), await start(looker, pet)
    assert mine["ticket_id"] != theirs["ticket_id"]
    # A start whose answer was lost gives the same ticket.
    assert (await start(client, pet))["ticket_id"] == mine["ticket_id"]

    first = await finish(client, pet, mine["ticket_id"])
    assert (await finish(looker, pet, theirs["ticket_id"], 2))["result"] == "ok"
    paid = facts(pet)
    # Asked again, after someone else's round and even while it sleeps.
    pet.state.asleep = True
    assert await finish(client, pet, mine["ticket_id"]) == first
    pet.state.asleep = False
    assert (await finish(client, pet, mine["ticket_id"], 3))["result"] == "expired"
    assert facts(pet) == paid
    assert pet.state.games[GAME]["played"] == 2


async def test_two_phones_settle_at_once(hass, pet, hass_ws_client):  # noqa: F811
    one, two = await hass_ws_client(hass), await hass_ws_client(hass)
    ticket = (await start(one, pet))["ticket_id"]
    replies = await asyncio.gather(
        finish(one, pet, ticket, 1), finish(two, pet, ticket, 2)
    )
    assert sorted(r["result"] for r in replies) == ["expired", "ok"]
    assert pet.state.games[GAME]["played"] == 1


async def second_phone(hass, hass_ws_client, user) -> Any:
    """Another phone signed in as this person: a login of its own."""
    token = await hass.auth.async_create_refresh_token(user, "https://phone.example/")
    return await hass_ws_client(hass, hass.auth.async_create_access_token(token))


async def test_two_phones_of_one_person_each_have_a_round(
    hass,
    pet,  # noqa: F811
    hass_ws_client,
    hass_admin_user,
):
    one = await hass_ws_client(hass)
    two = await second_phone(hass, hass_ws_client, hass_admin_user)
    first, second = await start(one, pet), await start(two, pet)
    assert first["ticket_id"] != second["ticket_id"]
    assert (await start(one, pet))["ticket_id"] == first["ticket_id"]

    paid = await finish(one, pet, first["ticket_id"], 1)
    assert "phone" not in paid
    assert (await finish(two, pet, second["ticket_id"], 2))["result"] == "ok"
    # The first phone never heard its answer: the other's round hasn't replaced it.
    assert await finish(one, pet, first["ticket_id"], 1) == paid
    assert pet.state.games[GAME]["played"] == 2


async def test_a_round_begun_before_the_update_is_settled(
    hass,
    pet,  # noqa: F811
    hass_ws_client,
    hass_admin_user,
):
    """Up to 0.61 a person had one ticket and one receipt, not in a list."""
    client, me = await hass_ws_client(hass), hass_admin_user.id
    ticket = (await start(client, pet))["ticket_id"]
    record = pet.state.unknown[model.APP_GAMES_KEY]
    ((old,),) = record["tickets"].values()
    old.pop("phone")
    told = {"result": "ok", "request_id": rid(7), "won": True}
    pet.state.unknown[model.APP_GAMES_KEY] = {
        "tickets": {me: old},
        "receipts": {me: told},
    }
    assert await finish(client, pet, rid(8), 7) == told
    assert (await start(client, pet))["ticket_id"] == ticket
    assert (await finish(client, pet, ticket, 1))["result"] == "ok"


async def test_only_so_many_phones_are_kept(
    hass,
    pet,  # noqa: F811
    hass_ws_client,
    hass_admin_user,
):
    for n in range(app_games.PHONES_KEPT + 1):
        pet.state.energy = 90.0  # rounds are tiring
        phone = await second_phone(hass, hass_ws_client, hass_admin_user)
        await finish(phone, pet, (await start(phone, pet))["ticket_id"], n + 1)
        await start(phone, pet)
    record = pet.state.unknown[model.APP_GAMES_KEY]
    for part in ("tickets", "receipts"):
        assert len(record[part][hass_admin_user.id]) == app_games.PHONES_KEPT


async def test_a_failed_save_is_settled_by_asking_again(
    hass,
    pet,  # noqa: F811
    hass_ws_client,
    hass_storage,
    monkeypatch,
):
    client = await hass_ws_client(hass)
    ticket = (await start(client, pet))["ticket_id"]

    async def full(*_a: Any, **_k: Any) -> None:
        raise OSError("disk full")

    asked = {
        "ticket_id": ticket,
        "request_id": rid(1),
        "score": 5,
    }
    with monkeypatch.context() as broken:
        broken.setattr(pet, "async_save_now", full)
        assert not (await ask(client, pet, "finish", **asked))["success"]
        # Still not on disk, so still no ok.
        assert not (await ask(client, pet, "finish", **asked))["success"]
    assert (await finish(client, pet, ticket, score=5))["won"]
    assert pet.state.games[GAME]["played"] == 1
    saved = hass_storage[STORE_KEY]["data"]
    assert saved["games"][GAME]["played"] == 1
    ((receipt,),) = saved[model.APP_GAMES_KEY]["receipts"].values()
    assert receipt["request_id"] == rid(1)


async def test_a_round_outlives_a_reload(hass, pet, hass_ws_client):  # noqa: F811
    client = await hass_ws_client(hass)
    ticket = (await start(client, pet))["ticket_id"]
    assert await hass.config_entries.async_reload(pet.config_entry.entry_id)
    await hass.async_block_till_done()
    fresh = pet.config_entry.runtime_data
    assert fresh is not pet
    first = await finish(client, fresh, ticket)
    assert first["result"] == "ok"
    assert await hass.config_entries.async_reload(pet.config_entry.entry_id)
    await hass.async_block_till_done()
    assert await finish(client, pet.config_entry.runtime_data, ticket) == first


@pytest.mark.parametrize("why", ["asleep", "lights_out", "resting", "sick", "away"])
async def test_a_pet_that_cannot_play_keeps_the_ticket(
    hass,
    pet,  # noqa: F811
    hass_ws_client,
    why,
):
    client = await hass_ws_client(hass)
    ticket = (await start(client, pet))["ticket_id"]
    before = facts(pet)
    # _advance would wake it by day: this is about the answer.
    pet._advance = lambda _now: None
    setattr(pet.state, why, True)
    # One answer for all of them: "away" on its own would say nobody is home.
    assert await start(client, pet) == {"result": "not_now"}
    assert await finish(client, pet, ticket) == {
        "result": "not_now",
        "request_id": rid(1),
    }
    assert facts(pet) == before
    setattr(pet.state, why, False)
    assert (await finish(client, pet, ticket))["result"] == "ok"


async def test_a_tired_pet_starts_nothing_but_is_paid(hass, pet, hass_ws_client):  # noqa: F811
    client = await hass_ws_client(hass)
    ticket = (await start(client, pet))["ticket_id"]
    pet.state.energy = R.PLAY_MIN_ENERGY - 1
    assert (await start(client, pet))["result"] == "too_tired"
    assert (await finish(client, pet, ticket))["result"] == "ok"
    pet.state.energy, pet.state.age_hours = 90.0, 0.0
    assert model.life_stage(pet.state) == "egg"
    assert (await start(client, pet))["result"] == "egg"


async def test_old_and_foreign_tickets(hass, pet, hass_ws_client):  # noqa: F811
    client = await hass_ws_client(hass)
    ticket = (await start(client, pet))["ticket_id"]
    assert (await finish(client, pet, rid(9)))["result"] == "expired"
    assert (await finish(client, pet, ticket, pet_ref="0" * 32))[
        "result"
    ] == "pet_changed"
    ((mine,),) = pet.state.unknown[model.APP_GAMES_KEY]["tickets"].values()
    mine["at"] -= app_games.TICKET_SECONDS
    assert (await finish(client, pet, ticket))["result"] == "expired"
    assert (await start(client, pet))["ticket_id"] != ticket
    # A damaged record is as good as none.
    pet.state.unknown[model.APP_GAMES_KEY] = {"tickets": ["?"], "receipts": 3}
    ticket = (await start(client, pet))["ticket_id"]
    assert (await finish(client, pet, ticket))["result"] == "ok"


async def test_a_round_answers_a_happiness_call(hass, pet, hass_ws_client):  # noqa: F811
    client = await hass_ws_client(hass)
    pet.state.happiness = 5.0
    model._start_call(pet.state, "happiness", pet._now(), [])
    assert pet.state.call is not None
    ticket = (await start(client, pet))["ticket_id"]
    assert (await finish(client, pet, ticket, score=5))["result"] == "ok"
    assert pet.state.call is None


async def test_only_who_may_play(pet, looker, hass_read_only_user):  # noqa: F811
    assert (await ask(looker, pet, "start"))["error"]["code"] == "forbidden"
    hass_read_only_user.mock_policy({"entities": {"entity_ids": {}}})
    assert (await ask(looker, pet, "start"))["error"]["code"] == "no_pet"
    assert model.APP_GAMES_KEY not in getattr(pet.state, "unknown", {})


async def test_a_score_has_a_ceiling(hass, pet, hass_ws_client):  # noqa: F811
    client = await hass_ws_client(hass)
    ticket = (await start(client, pet))["ticket_id"]
    sent = {"ticket_id": ticket, "request_id": rid(1)}
    reply = await ask(client, pet, "finish", **sent, score=R.GAME_ROUNDS + 1)
    assert reply["error"]["code"] == "invalid_format"


async def test_forgetting_and_a_new_egg(
    hass: HomeAssistant,
    pet,  # noqa: F811
    hass_ws_client,
    hass_admin_user,
):
    client, me = await hass_ws_client(hass), hass_admin_user.id
    await finish(client, pet, (await start(client, pet))["ticket_id"])
    await start(client, pet)
    record = pet.state.unknown[model.APP_GAMES_KEY]
    assert me in record["tickets"] and me in record["receipts"]
    pet.state.age_hours = 5000.0
    egg, _ = model.lay_egg(pet.state, pet._now(), pet.rng)
    assert model.APP_GAMES_KEY not in egg.unknown
    await pet.async_forget_games(me)
    assert me not in str(pet.state.unknown[model.APP_GAMES_KEY])
