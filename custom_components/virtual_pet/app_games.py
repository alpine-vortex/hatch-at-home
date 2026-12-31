"""Games only hatch-app (the phone app) has: a round is started here, played on the
phone, and settled here once, however often the phone has to ask.

The phone may lose the network at any moment, so each person has one ticket (a round
they may still settle) and one receipt (the answer to their last settled round) in the
pet's save. The score is the phone's word: anyone who may play could press Play."""

from __future__ import annotations

from typing import Any
import uuid

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
import voluptuous as vol

from . import activity_support, model, rates as R
from .const import DOMAIN
from .coordinator import PetCoordinator

CAPABILITY = "app_games_v1"
GAMES = ("app_fetch_catch",)
KEY = model.APP_GAMES_KEY
TICKET_SECONDS = 24 * 3600
_REF = vol.Match(r"^[0-9a-f]{32}$")


def _kept(state: model.PetState, part: str, user: str) -> dict[str, Any]:
    """This person's ticket or receipt, or {}: a damaged one is as good as none."""
    record = getattr(state, "unknown", {}).get(KEY)
    people = record.get(part) if isinstance(record, dict) else None
    mine = people.get(user) if isinstance(people, dict) else None
    return mine if isinstance(mine, dict) else {}


def _keep(
    state: model.PetState, part: str, user: str, value: dict[str, Any] | None
) -> None:
    unknown = vars(state).setdefault("unknown", {})
    record = unknown.get(KEY)
    record = dict(record) if isinstance(record, dict) else {}
    people = record.get(part)
    people = dict(people) if isinstance(people, dict) else {}
    if value is None:
        people.pop(user, None)
    else:
        people[user] = value
    record[part] = people
    unknown[KEY] = record


def _ticket(
    state: model.PetState, user: str, game: str, ref: str, now: float
) -> dict[str, Any]:
    """Their round of this game with this pet that can still be settled, or {}."""
    ticket = _kept(state, "tickets", user)
    at = ticket.get("at")
    if (
        ticket.get("game") != game
        or ticket.get("pet_ref") != ref
        or not isinstance(ticket.get("id"), str)
        or type(ticket.get("seed")) is not int
        or type(at) not in (int, float)
        or now - at >= TICKET_SECONDS
    ):
        return {}
    return ticket


def _best(state: model.PetState, person: str | None, game: str) -> int:
    best = state.bonds.get(person or "", {}).get("best", {})
    return best.get(game, 0)


def _refusal(pet: PetCoordinator, state: model.PetState) -> str | None:
    """Why there is no round now. Asleep, resting, sick and "nobody is home" are
    one answer: telling them apart would say when the house is empty."""
    if (
        state.asleep
        or state.lights_out
        or state.resting
        or state.sick
        or (state.away and pet.privacy)
    ):
        return "not_now"
    return model._refuse_play(state)


def _pet_problem(pet: PetCoordinator, ref: str) -> str | None:
    if not pet._current() or pet.state is None:
        return "not_now"  # reloading: the same pet is back in a moment
    return None if activity_support.incarnation(pet) == ref else "pet_changed"


async def _start(pet: PetCoordinator, user: Any, msg: dict[str, Any]) -> dict[str, Any]:
    if problem := _pet_problem(pet, msg["pet_ref"]):
        return {"result": problem}
    state, now, game = pet.state, pet._now(), msg["game_id"]
    assert state is not None
    pet._advance(now)
    if refusal := _refusal(pet, state):
        pet._publish()
        return {"result": refusal}
    # Asked again before the round was settled (a lost answer, the app closed): the
    # same ticket, so nothing already played is lost.
    ticket = _ticket(state, user.id, game, msg["pet_ref"], now) or {
        "id": uuid.uuid4().hex,
        "game": game,
        "pet_ref": msg["pet_ref"],
        "seed": pet.rng.randrange(1, 2**31),
    }
    _keep(state, "tickets", user.id, ticket | {"at": now})
    await pet.async_save_now()
    return {
        "result": model.OK,
        "ticket_id": ticket["id"],
        "seed": ticket["seed"],
        "throws": R.GAME_ROUNDS,
        "win_at": R.GAME_WIN_AT,
        "best": _best(state, user.id, game),
    }


def _settle(
    pet: PetCoordinator, state: model.PetState, user: Any, game: str, score: int
) -> dict[str, Any]:
    """Pay a finished round, as a dashboard game's last round does. No await in here:
    nothing may come between paying and the receipt."""
    now = pet._now()
    person = None if user.system_generated else user.id
    before = _best(state, person, game)
    info, events = model.settle_app_game(state, game, score, now, user.name)
    pet._sign(person, now)
    pet._answered(person, now, events)
    if person is not None:
        events += pet._bond(person, "game", game)
        events += model.game_record(state, person, game, score)
        pet._game_deeds(person, game, now, events)
    pet._fire_care(events, person)
    best = _best(state, person, game)
    return info | {"best": best, "new_best": best > before}


async def _finish(
    pet: PetCoordinator, user: Any, msg: dict[str, Any]
) -> dict[str, Any]:
    if problem := _pet_problem(pet, msg["pet_ref"]):
        return {"result": problem}
    state, now, game = pet.state, pet._now(), msg["game_id"]
    assert state is not None
    receipt = _kept(state, "receipts", user.id)
    if receipt.get("request_id") == msg["request_id"]:
        # The save may be what failed the first time.
        await pet.async_save_now()
        return dict(receipt)
    ticket = _ticket(state, user.id, game, msg["pet_ref"], now)
    if ticket.get("id") != msg["ticket_id"]:
        return {"result": "expired"}
    reply: dict[str, Any] = {"result": model.OK, "request_id": msg["request_id"]}
    if msg["outcome"] == "complete":
        pet._advance(now)
        refusal = _refusal(pet, state)
        # A tired pet has still played: only a start asks for the energy.
        if refusal not in (None, "too_tired"):
            pet._publish()
            return {"result": refusal}
        reply |= _settle(pet, state, user, game, msg["score"])
    _keep(state, "tickets", user.id, None)
    _keep(state, "receipts", user.id, reply)
    pet._save()
    pet._publish()
    await pet.async_save_now()
    return reply


async def _answer(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    act: Any,
) -> None:
    entity = msg["entity_id"]
    if activity_support.pet_for(hass, connection, entity) is None:
        # Not there now: a reload, too. The phone keeps its round and asks again.
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    pet = activity_support.pet_for(hass, connection, entity, control="button.play")
    if pet is None:
        connection.send_error(msg["id"], "forbidden", "Play is unavailable")
        return
    # A save that fails raises: the phone hears an error and asks again.
    async with activity_support.gameplay_lock(pet):
        reply = await act(pet, connection.user, msg)
    if "request_id" in msg:
        reply = {"request_id": msg["request_id"], **reply}
    connection.send_result(msg["id"], reply)


_ROUND = {
    vol.Required("entity_id"): cv.entity_id,
    vol.Required("pet_ref"): _REF,
    vol.Required("game_id"): vol.In(GAMES),
}


@websocket_api.websocket_command(
    {vol.Required("type"): f"{DOMAIN}/app/game_start", **_ROUND}
)
@websocket_api.async_response
async def websocket_game_start(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """A round that will count, if the pet is up for one."""
    await _answer(hass, connection, msg, _start)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/app/game_finish",
        **_ROUND,
        vol.Required("ticket_id"): _REF,
        vol.Required("request_id"): _REF,
        vol.Required("outcome"): vol.In(["complete", "quit"]),
        vol.Required("score"): vol.All(
            vol.Coerce(int), vol.Range(min=0, max=R.GAME_ROUNDS)
        ),
    }
)
@websocket_api.async_response
async def websocket_game_finish(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Settle a round once. "quit" gives the ticket back: no cost and no pay."""
    await _answer(hass, connection, msg, _finish)


def register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, websocket_game_start)
    websocket_api.async_register_command(hass, websocket_game_finish)
