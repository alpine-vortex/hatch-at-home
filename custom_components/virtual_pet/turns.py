"""Take turns resting (docs/plan-2026-12-19-take-turns.md): two pets up at a
time, the others resting, and the line-up moves on each night or when someone
wakes a pet. The household's, kept in the people store's house record as
`turns`: {"mode": "night" | "choose", "day": the last nightly turn's date,
"up": {pet id: when turns last woke it}}.

The rules are pure (`settle`, `turn`). The async part applies them through
each pet's own resting switch (`PetCoordinator.async_set_resting`), which
knows nothing of turns, so a swap never sets off another. The rule is "up
to AWAKE hatched pets awake": with two pets, both are up.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING, Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.start import async_at_started
from homeassistant.util import dt as dt_util
import voluptuous as vol

from . import model
from .const import DOMAIN, LOGGER

if TYPE_CHECKING:
    from .coordinator import PetCoordinator

KEY = "turns"
CHOSEN = (
    "turns_chosen"  # the house record: a mode was set (by someone, or the third hatch)
)
MODES = ("night", "choose")
AWAKE = 2  # hatched pets up at a time
TURN_HOUR = 4  # local: inside the default night (23:00 to 07:00)


@dataclass(frozen=True)
class Pet:
    """What the rules need of one pet. `since`: when it began resting, or
    when turns last woke it (None: not known, counted as the latest)."""

    id: str
    resting: bool
    egg: bool
    since: float | None


def _longest(pets: Iterable[Pet], order: list[str]) -> list[Pet]:
    """Longest in its state first; ties (and the unknown, counted as the
    latest) go by the household's order of pets."""
    return sorted(
        pets,
        key=lambda p: (p.since is None, p.since or 0.0, order.index(p.id)),
    )


def settle(pets: list[Pet], keep: str | None = None) -> tuple[list[str], list[str]]:
    """Who rests and who wakes so that AWAKE hatched pets are up, moving as
    few as it can: the extra pets awake longest rest, or the pets resting
    longest wake. `keep` (a pet just flipped by hand) is never moved back.
    Returns (to rest, to wake). With AWAKE hatched pets or fewer, all wake
    (a pet removed leaves none resting for good)."""
    order = [p.id for p in pets]
    hatched = [p for p in pets if not p.egg]
    awake = [p for p in hatched if not p.resting]
    resting = [p for p in hatched if p.resting]
    if len(awake) > AWAKE:
        movable = [p for p in awake if p.id != keep]
        return [p.id for p in _longest(movable, order)[: len(awake) - AWAKE]], []
    if len(awake) < AWAKE:
        movable = [p for p in resting if p.id != keep]
        return [], [p.id for p in _longest(movable, order)[: AWAKE - len(awake)]]
    return [], []


def turn(pets: list[Pet]) -> tuple[list[str], list[str]]:
    """The nightly turn: the pets resting longest wake and the pets awake
    longest rest, AWAKE up after it. A pet that hasn't rested yet (just
    hatched, or new) stays up before one that has been up a while."""
    order = [p.id for p in pets]
    hatched = [p for p in pets if not p.egg]
    resting = _longest((p for p in hatched if p.resting), order)
    # Awake: the latest up first, so the ones up longest are left over.
    awake = _longest((p for p in hatched if not p.resting), order)[::-1]
    up = {p.id for p in (resting + awake)[:AWAKE]}
    return (
        [p.id for p in awake if p.id not in up],
        [p.id for p in resting if p.id in up],
    )


def turn_day(local: datetime) -> str:
    """The date of the last TURN_HOUR passed: the nightly turn's own day."""
    return (local - timedelta(hours=TURN_HOUR)).date().isoformat()


# --- The house record ---------------------------------------------------------


def clean(value: Any) -> dict[str, Any] | None:
    """The stored record, or None when it is the wrong shape (turns off)."""
    if not isinstance(value, dict) or value.get("mode") not in MODES:
        return None
    record: dict[str, Any] = {"mode": value["mode"]}
    day = value.get("day")
    try:
        if isinstance(day, str) and date.fromisoformat(day).isoformat() == day:
            record["day"] = day
    except ValueError:
        pass
    up = value.get("up")
    if isinstance(up, dict):
        record["up"] = {
            k: float(v)
            for k, v in up.items()
            if isinstance(k, str)
            and isinstance(v, (int, float))
            and not isinstance(v, bool)
            and v == v  # not NaN
            and abs(v) < 1e11
        }
    return record


def _record(hass: HomeAssistant) -> dict[str, Any] | None:
    return clean(hass.data[DOMAIN]["people"].data.get("house", {}).get(KEY))


def mode(hass: HomeAssistant) -> str:
    """ "off", "night" or "choose"."""
    record = _record(hass)
    return record["mode"] if record else "off"


def _pets(hass: HomeAssistant) -> list[PetCoordinator]:
    """The loaded pets, in the household's order (the config entries')."""
    loaded: dict[str, PetCoordinator] = hass.data[DOMAIN]["pets"]
    return [
        loaded[entry.entry_id]
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.entry_id in loaded and loaded[entry.entry_id].state is not None
    ]


def _line_up(pets: list[PetCoordinator], up: dict[str, float]) -> list[Pet]:
    line: list[Pet] = []
    for pet in pets:
        state = pet.state
        assert state is not None
        line.append(
            Pet(
                id=pet.pet_id,
                resting=state.resting,
                egg=model.life_stage(state) == "egg",
                since=state.rest_since if state.resting else up.get(pet.pet_id),
            )
        )
    return line


def view(hass: HomeAssistant) -> dict[str, Any]:
    """What every screen sees: the mode and how many pets have hatched (the
    card offers the row from three)."""
    pets = _pets(hass)
    hatched = sum(1 for p in pets if p.state and model.life_stage(p.state) != "egg")
    return {"mode": mode(hass), "pets": hatched}


def _lock(hass: HomeAssistant) -> asyncio.Lock:
    lock: asyncio.Lock = hass.data[DOMAIN].setdefault("turns_lock", asyncio.Lock())
    return lock


async def _apply(
    hass: HomeAssistant,
    record: dict[str, Any],
    rest: list[str],
    wake: list[str],
) -> None:
    """Flip the pets through their own switches and note who woke. A pet
    up that turns knows nothing of (turned on just now, newly hatched) is
    noted as up from now: unknown counts as the latest only once, or it
    would never get a turn to rest."""
    loaded: dict[str, PetCoordinator] = hass.data[DOMAIN]["pets"]
    now = dt_util.utcnow().timestamp()
    up = record.setdefault("up", {})
    for pet_id in rest:
        await loaded[pet_id].async_set_resting(True)
    for pet_id in wake:
        await loaded[pet_id].async_set_resting(False)
        up[pet_id] = now
    for pet in _pets(hass):
        state = pet.state
        if state and not state.resting and model.life_stage(state) != "egg":
            up.setdefault(pet.pet_id, now)


def _store(hass: HomeAssistant, record: dict[str, Any] | None) -> None:
    people = hass.data[DOMAIN]["people"]
    house = people.data.setdefault("house", {})
    if record is None:
        house.pop(KEY, None)
    else:
        known = {p.pet_id for p in _pets(hass)}
        if "up" in record:
            record["up"] = {k: v for k, v in record["up"].items() if k in known}
        house[KEY] = record
    if not house:
        del people.data["house"]  # an empty house isn't kept


def _push(hass: HomeAssistant) -> None:
    for pet in hass.data[DOMAIN]["pets"].values():
        pet._push_watchers()


async def async_set_mode(hass: HomeAssistant, new: str) -> None:
    """Turn take turns on ("night" or "choose") or "off". Turning it on
    settles the line-up at once; off leaves every pet as it is. Someone chose:
    the third pet's hatch no longer turns it on by itself (`async_hatched`)."""
    async with _lock(hass):
        await _set_mode(hass, new)
    _push(hass)


async def _set_mode(hass: HomeAssistant, new: str) -> None:
    """async_set_mode's work, under the lock."""
    people = hass.data[DOMAIN]["people"]
    people.data.setdefault("house", {})[CHOSEN] = True
    record = _record(hass)
    if new == "off":
        _store(hass, None)
    else:
        record = record or {}
        record["mode"] = new
        record["day"] = turn_day(dt_util.now())
        rest, wake = settle(_line_up(_pets(hass), record.get("up", {})))
        await _apply(hass, record, rest, wake)
        _store(hass, record)
    await people.async_save_now()


def _hatched(hass: HomeAssistant) -> int:
    return sum(1 for p in _pets(hass) if p.state and model.life_stage(p.state) != "egg")


async def _settled_home(hass: HomeAssistant) -> None:
    """Every pet loaded: a home that already has three hatched pets or more is
    decided as it is (owner, 2026-12-19), so an update, or a retire-and-replace
    in it, never rests a pet by surprise. Under the lock."""
    people = hass.data[DOMAIN]["people"]
    house = people.data.get("house", {})
    if house.get(CHOSEN) or _record(hass) is not None or _hatched(hass) <= AWAKE:
        return
    people.data.setdefault("house", {})[CHOSEN] = True
    await people.async_save_now()


async def async_hatched(hass: HomeAssistant) -> bool:
    """A pet hatched. The household's third hatched pet turns take turns on,
    "when you choose" (owner, 2026-12-19: rest until woken), once: never
    after anyone has chosen a mode, nor in a home that had three already
    (`_settled_home`).
    True if it turned it on."""
    async with _lock(hass):
        house = hass.data[DOMAIN]["people"].data.get("house", {})
        if house.get(CHOSEN) or _record(hass) is not None:
            return False
        if not _all_loaded(hass) or _hatched(hass) != AWAKE + 1:
            return False
        await _set_mode(hass, "choose")
    LOGGER.debug("Take turns: on with the third pet, when you choose")
    _push(hass)
    return True


async def async_flip(pet: PetCoordinator, on: bool) -> str:
    """A resting switch flipped by someone (the card, the HA switch). With
    take turns on it is a swap: waking a pet rests the one up longest,
    resting one wakes the one resting longest (with a pet to swap with).
    Returns the pet's own result ("ok", or "egg")."""
    hass = pet.hass
    if _record(hass) is None:
        return await pet.async_set_resting(on)
    async with _lock(hass):
        record = _record(hass)
        was_resting = pet.state is not None and pet.state.resting
        result = await pet.async_set_resting(on)
        if record is None or result != "ok":
            return result
        if not on and was_resting:
            # Only a real wake starts its time up: an automation waking every pet
            # mustn't reset the clock of one already up, or it would never rest.
            record.setdefault("up", {})[pet.pet_id] = dt_util.utcnow().timestamp()
        rest, wake = settle(
            _line_up(_pets(hass), record.get("up", {})), keep=pet.pet_id
        )
        await _apply(hass, record, rest, wake)
        _store(hass, record)
        hass.data[DOMAIN]["people"].save()
    return result


def _all_loaded(hass: HomeAssistant) -> bool:
    loaded = hass.data[DOMAIN]["pets"]
    return all(
        entry.entry_id in loaded
        for entry in hass.config_entries.async_entries(DOMAIN)
        if not entry.disabled_by
    )


async def async_settle(hass: HomeAssistant) -> None:
    """A pet was removed: with take turns on, the line-up is settled at once
    (in either mode), so two pets left are both up. Fewer pets only wake."""
    if DOMAIN not in hass.data or _record(hass) is None:
        return
    async with _lock(hass):
        record = _record(hass)
        if record is None:
            return
        rest, wake = settle(_line_up(_pets(hass), record.get("up", {})))
        await _apply(hass, record, rest, wake)
        _store(hass, record)
        await hass.data[DOMAIN]["people"].async_save_now()
    _push(hass)


async def async_turn(hass: HomeAssistant, catch_up: bool = False) -> bool:
    """The nightly turn, if it is due (at most one, after a restart too).
    A catch-up waits for every pet to load: a turn among some of them would
    move the wrong ones. True if it ran."""
    if catch_up and not _all_loaded(hass):
        return False
    async with _lock(hass):
        if catch_up:
            await _settled_home(hass)
        record = _record(hass)
        today = turn_day(dt_util.now())
        if record is None or record["mode"] != "night" or record.get("day") == today:
            return False
        record["day"] = today
        rest, wake = turn(_line_up(_pets(hass), record.get("up", {})))
        await _apply(hass, record, rest, wake)
        _store(hass, record)
        await hass.data[DOMAIN]["people"].async_save_now()
    if rest or wake:
        LOGGER.debug("Take turns: %d resting, %d up", len(rest), len(wake))
    _push(hass)
    return True


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/turns",
        vol.Required("mode"): vol.In(("off", *MODES)),
    }
)
@websocket_api.async_response
async def websocket_turns(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Set take turns: the household's, so anyone signed in may, like the
    resting switch, and who did isn't recorded."""
    await async_set_mode(hass, msg["mode"])
    connection.send_result(msg["id"], {"mode": msg["mode"]})


@callback
def register(hass: HomeAssistant) -> None:
    """The websocket command (once, at the integration's setup)."""
    websocket_api.async_register_command(hass, websocket_turns)


@callback
def start(hass: HomeAssistant) -> None:
    """A pet loaded: the nightly timer runs while any pet does, and a turn
    missed while HA was down is caught up once every pet has loaded."""
    data = hass.data[DOMAIN]

    async def _turn(catch_up: bool) -> None:
        try:
            await async_turn(hass, catch_up)
        except Exception:  # noqa: BLE001 - a turn must never break HA's timer
            LOGGER.exception("Take turns: the nightly turn failed")

    if "turns_timer" not in data:

        async def _nightly(_now: datetime) -> None:
            await _turn(False)

        data["turns_timer"] = async_track_time_change(
            hass, _nightly, hour=TURN_HOUR, minute=0, second=0
        )

    async def _started(_hass: HomeAssistant) -> None:
        await _turn(True)

    async_at_started(hass, _started)


@callback
def stop(hass: HomeAssistant) -> None:
    """The last pet unloaded: no timer left behind."""
    if unsub := hass.data[DOMAIN].pop("turns_timer", None):
        unsub()
