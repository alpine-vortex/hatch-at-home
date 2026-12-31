"""Games only hatch-app (the phone app) has: a round is started here, played on the
phone, and settled here once, however often the phone has to ask.

The phone may lose the network at any moment, so each phone a person signed in with has
one ticket (a round it may still settle) and one receipt (the answer to its last settled
round) in the pet's save. The score is the phone's word: anyone who may play could press Play."""

from __future__ import annotations

import hashlib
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
PHONES_KEPT = 8  # a person's phones with a ticket or a receipt, oldest out
_REF = vol.Match(r"^[0-9a-f]{32}$")


def _phone(connection: websocket_api.ActiveConnection) -> str:
    """Which of a person's phones this is: its login, the same after a reconnect."""
    login = connection.refresh_token_id or ""
    return hashlib.sha256(login.encode()).hexdigest()[:16]


def _kept(state: model.PetState, part: str, user: str) -> list[dict[str, Any]]:
    """This person's tickets or receipts, oldest first. A damaged one is as good as
    none. Up to 0.61 there was one a person, not in a list and with no phone."""
    record = getattr(state, "unknown", {}).get(KEY)
    people = record.get(part) if isinstance(record, dict) else None
    mine = people.get(user) if isinstance(people, dict) else None
    rows = mine if isinstance(mine, list) else [mine]
    return [row for row in rows if isinstance(row, dict)]


def _keep(
    state: model.PetState, part: str, user: str, rows: list[dict[str, Any]]
) -> None:
    unknown = vars(state).setdefault("unknown", {})
    record = unknown.get(KEY)
    record = dict(record) if isinstance(record, dict) else {}
    people = record.get(part)
    people = dict(people) if isinstance(people, dict) else {}
    if rows:
        people[user] = rows[-PHONES_KEPT:]
    else:
        people.pop(user, None)
    record[part] = people
    unknown[KEY] = record


def _tickets(
    state: model.PetState, user: str, game: str, ref: str, now: float
) -> list[dict[str, Any]]:
    """Their rounds of this game with this pet that can still be settled."""
    return [
        ticket
        for ticket in _kept(state, "tickets", user)
        if ticket.get("game") == game
        and ticket.get("pet_ref") == ref
        and isinstance(ticket.get("id"), str)
        and type(ticket.get("seed")) is int
        and type(ticket.get("at")) in (int, float)
        and now - ticket["at"] < TICKET_SECONDS
    ]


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


async def _start(
    pet: PetCoordinator, user: Any, phone: str, msg: dict[str, Any]
) -> dict[str, Any]:
    if problem := _pet_problem(pet, msg["pet_ref"]):
        return {"result": problem}
    state, now, game = pet.state, pet._now(), msg["game_id"]
    assert state is not None
    pet._advance(now)
    if refusal := _refusal(pet, state):
        pet._publish()
        return {"result": refusal}
    # Asked again by this phone before the round was settled (a lost answer, the app
    # closed): the same ticket, so nothing already played is lost.
    tickets = _tickets(state, user.id, game, msg["pet_ref"], now)
    ticket = next(
        (one for one in tickets if one.get("phone") in (None, phone)),
        {
            "id": uuid.uuid4().hex,
            "game": game,
            "pet_ref": msg["pet_ref"],
            "seed": pet.rng.randrange(1, 2**31),
        },
    )
    others = [one for one in tickets if one is not ticket]
    _keep(state, "tickets", user.id, [*others, ticket | {"phone": phone, "at": now}])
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
    pet: PetCoordinator, user: Any, phone: str, msg: dict[str, Any]
) -> dict[str, Any]:
    if problem := _pet_problem(pet, msg["pet_ref"]):
        return {"result": problem}
    state, now, game = pet.state, pet._now(), msg["game_id"]
    assert state is not None
    receipts = _kept(state, "receipts", user.id)
    for receipt in receipts:
        if receipt.get("request_id") == msg["request_id"]:
            # The save may be what failed the first time.
            await pet.async_save_now()
            return {key: value for key, value in receipt.items() if key != "phone"}
    tickets = _tickets(state, user.id, game, msg["pet_ref"], now)
    left = [one for one in tickets if one["id"] != msg["ticket_id"]]
    if len(left) == len(tickets):
        return {"result": "expired"}
    pet._advance(now)
    refusal = _refusal(pet, state)
    # A tired pet has still played: only a start asks for the energy.
    if refusal not in (None, "too_tired"):
        pet._publish()
        return {"result": refusal}
    reply = {
        "result": model.OK,
        "request_id": msg["request_id"],
        **_settle(pet, state, user, game, msg["score"]),
    }
    _keep(state, "tickets", user.id, left)
    # A phone starts no round while it is owed an answer: its last one is enough.
    others = [one for one in receipts if one.get("phone") != phone]
    _keep(state, "receipts", user.id, [*others, reply | {"phone": phone}])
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
        reply = await act(pet, connection.user, _phone(connection), msg)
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
        vol.Required("score"): vol.All(
            vol.Coerce(int), vol.Range(min=0, max=R.GAME_ROUNDS)
        ),
    }
)
@websocket_api.async_response
async def websocket_game_finish(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Settle a finished round once. A round given up is not sent: its ticket waits for
    the next start."""
    await _answer(hass, connection, msg, _finish)


def register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, websocket_game_start)
    websocket_api.async_register_command(hass, websocket_game_finish)
