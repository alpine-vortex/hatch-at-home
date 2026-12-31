"""The pet itself: state, the passage of time, and care actions.

Pure Python with no Home Assistant imports, so the time math can be tested
directly. Times are UTC epoch seconds (floats). The coordinator owns one
PetState, calls advance() on every tick and apply_action() for care, and fires
whatever events these return.
"""

from __future__ import annotations

import calendar
from collections.abc import Collection
import copy
from dataclasses import asdict, dataclass, field, fields
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from functools import lru_cache
import math
import random
import re
import sys
from typing import Any, NamedTuple
from uuid import uuid4
import zlib

from . import rates as R
from .home import COZY_FLAGS, EXCITED_FLAGS, REASONS, HomeEffect

STATS = ("hunger", "happiness", "energy", "health", "discipline", "weight")

ACTIONS = ("feed", "snack", "play", "clean", "medicine", "scold", "praise")
# Answers to what the house makes the pet ask for (see home.py).
REQUEST_ACTIONS = ("blanket", "fan")

# Highest priority first. The mood sensor is the first of these that applies.
MOODS = (
    "away",
    "egg",
    "sick",
    "asleep",
    "calling",
    "hungry",
    "dirty",
    "sleepy",
    "bored",
    "excited",
    "cozy",
    "content",
)

LIFE_STAGES = tuple(name for name, _ in R.STAGE_STARTS)

CALL_PRIORITY = ("sick", "hunger", "dirty", "energy", "happiness")

UPBRINGINGS = tuple(name for name, _ in R.UPBRINGING_GRADES)

# Results an action can come back with. "ok" means it did something.
OK = "ok"
NOT_SLEEPY = "not_sleepy"
EGG = "egg"
LIGHTS_OUT = "lights_out"


class DamagedSave(ValueError):
    """A save whose root isn't a pet at all (a string, a number, a list)."""


def is_pet_root(data: Any) -> bool:
    """A save root a pet can be read from: an object, or one in a list."""
    return isinstance(data, dict) or (
        isinstance(data, list) and len(data) == 1 and isinstance(data[0], dict)
    )


# --- Reading a save that may be damaged --------------------------------------
# Each known key is type-checked or defaulted; a wrong type never stops a load.

# PR 0e's timestamps: each moves with shift_times, none later than the save.
UPBRINGING_TIMES = (
    "last_sample_at",
    "miss_day_at",
    "last_care_at",
    "praised_care",
    "praise_window_at",
    "praise_day_at",
)
_FLOATS = {
    "age_hours": 0.0,
    "hunger": 80.0,
    "happiness": 80.0,
    "energy": 80.0,
    "health": 100.0,
    "discipline": 0.0,
    "weight": R.WEIGHT_START,
    "kept_up_until": 0.0,
    "cozy_until": 0.0,
    "cool_until": 0.0,
    "last_excite": 0.0,
    "last_recall_at": 0.0,
    "sitter_served": 0.0,
    "rest_carry": 0.0,
    "discipline_sum": 0.0,
    "wellbeing_sum": 0.0,
    **{key: 0.0 for key in UPBRINGING_TIMES},
}
_RANGES = {
    "age_hours": (0.0, math.inf),
    "sitter_served": (0.0, math.inf),  # a stamp ahead of now is clamped at use
    "rest_carry": (0.0, 86400.0),
    **{s: (0.0, 100.0) for s in STATS},
    "discipline_sum": (0.0, math.inf),
    "wellbeing_sum": (0.0, math.inf),
    # Fast-forward moves them below 0; far below, a date can't be read.
    **{key: (-1e10, math.inf) for key in UPBRINGING_TIMES},
}
_INTS = {  # key: (default, lowest)
    "care_misses": (0, 0),
    "discipline_misses": (0, 0),
    "generation": (1, 1),
    "treats_waiting": (0, 0),
    "discipline_samples": (0, 0),
    "wellbeing_samples": (0, 0),
    "counted_misses": (0, 0),
    "miss_day_count": (0, 0),
    "praise_count": (0, 0),
    "praise_day_count": (0, 0),
}


def _num(v: Any) -> bool:
    """A finite number (not a bool)."""
    return (
        isinstance(v, int | float)
        and not isinstance(v, bool)
        and abs(v) <= sys.float_info.max
    )


def _str(v: Any) -> bool:
    return isinstance(v, str)


def _float(v: Any, default: Any, low: float = -math.inf, high: float = math.inf) -> Any:
    return float(min(max(v, low), high)) if _num(v) else default


def _int(v: Any, default: int, low: int | None = None) -> int:
    if not _num(v):
        return default
    return int(v) if low is None else max(low, int(v))


def _opt_str(v: Any) -> str | None:
    return v if isinstance(v, str) else None


def _mapping(v: Any) -> dict[Any, Any]:
    return v if isinstance(v, dict) else {}


def _numbers(v: Any) -> list[float]:
    return [float(x) for x in v if _num(x)] if isinstance(v, list) else []


def _strings(v: Any) -> list[str]:
    return [x for x in v if isinstance(x, str)] if isinstance(v, list) else []


def _str_map(v: Any) -> dict[str, str]:
    return {k: x for k, x in _mapping(v).items() if _str(k) and _str(x)}


def _int_map(v: Any) -> dict[str, int]:
    return {k: int(x) for k, x in _mapping(v).items() if _str(k) and _num(x)}


def _float_map(v: Any) -> dict[str, float]:
    return {k: float(x) for k, x in _mapping(v).items() if _str(k) and _num(x)}


def _records(v: Any, **need: Any) -> list[dict[str, Any]]:
    """The dicts in a list that carry what their readers index."""
    if not isinstance(v, list):
        return []
    return [
        r
        for r in v
        if isinstance(r, dict) and all(check(r.get(k)) for k, check in need.items())
    ]


def _retired(record: dict[str, Any]) -> dict[str, Any]:
    """A journal record (a retired parent) with the shapes the card reads."""
    out = dict(record)
    out["traits"] = _strings(record.get("traits"))
    out["levels"] = _int_map(record.get("levels"))
    if out.get("upbringing", UPBRINGINGS[0]) not in UPBRINGINGS:
        del out["upbringing"]  # damaged: not shown
    out["games"] = {
        k: c for k, c in _mapping(record.get("games")).items() if isinstance(c, dict)
    }
    out.pop("keepsake", None)
    if keepsake := _keepsake(record.get("keepsake")):
        out["keepsake"] = keepsake  # absent from a record older than this
    return out


def _keepsake(v: Any) -> dict[str, Any] | None:
    """A retired parent's signature creation as stored: the route it ended on
    ("A" or "B"), how far its keepsake had grown (1-3) and whether the route was
    its favourite. Anything else is dropped; the record keeps all it had."""
    if not isinstance(v, dict):
        return None
    route, tier = v.get("route"), v.get("tier")
    if route not in ("A", "B") or type(tier) is not int or not 1 <= tier <= 3:
        return None
    return {"route": route, "tier": tier, "preferred": v.get("preferred") is True}


def signature_keepsake(
    state: PetState, ref: str | None = None
) -> dict[str, Any] | None:
    """The creation the retiring pet is remembered by, from its species-play
    progress (together.py's record, read here without its engine, which needs
    Home Assistant): its favourite route if three of its last five finishes
    matched, else the last one, at the tier its keepsake had reached (1, 3 and
    6 finishes). None for a pet that never finished one, or a record that is
    damaged or from another format; no id, digest or request id is copied. With
    `ref` (the live pet's incarnation, which only the coordinator can compute)
    the record must belong to it, as together.Progress.read requires."""
    raw = getattr(state, "unknown", {}).get("together")
    if (
        not isinstance(raw, dict)
        or type(raw.get("version")) is not int
        or raw["version"] != 1
    ):
        return None
    if ref is not None and raw.get("ref") != ref:
        return None  # another incarnation's progress: not this pet's
    revision, history = raw.get("revision"), raw.get("history")
    if not (
        type(revision) is int
        and 1 <= revision <= 2**53 - 1
        and isinstance(history, list)
        and len(history) == min(5, revision)
        and all(h in ("A", "B") for h in history)
    ):
        return None
    favourite = next((a for a in ("A", "B") if history.count(a) >= 3), None)
    return _keepsake(
        {
            "route": favourite or history[-1],
            "tier": sum(min(6, revision) >= step for step in (1, 3, 6)),
            "preferred": favourite is not None,
        }
    )


def _game(v: Any) -> Game | None:
    """A game in progress, or None if it's damaged or a kind this version
    doesn't know."""
    if (
        not isinstance(v, dict)
        or not _str(v.get("kind", "left_right"))
        or v.get("kind", "left_right") not in GAMES
    ):
        return None
    if not (_num(v.get("started")) and _num(v.get("last_at"))):
        return None
    number = v.get("number")
    if v.get("kind") == "higher_lower" and not (
        _num(number) and int(number) in NUMBERS
    ):
        return None  # nothing to guess against
    basket = v.get("basket", 0)
    if v.get("kind") == "dig" and not (
        _num(basket)
        and 0 <= int(basket) < DIG_BERRIES  # the sixth berry banks itself
        and _int(v.get("wins"), 0, 0) < R.DIG_WIN_AT
        and _int(v.get("rounds"), 0, 0) < R.GAME_ROUNDS
    ):
        return None  # a dig that can't be: one already over, or a pile too full
    return Game(
        started=float(v["started"]),
        last_at=float(v["last_at"]),
        rounds=_int(v.get("rounds"), 0, 0),
        wins=_int(v.get("wins"), 0, 0),
        kind=v.get("kind", "left_right"),
        number=int(number) if _num(number) else None,
        basket=int(basket) if v.get("kind") == "dig" else 0,
        player=v["player"] if isinstance(v.get("player"), str) else None,
        session=v["session"]
        if _str(v.get("session")) and re.fullmatch("[0-9a-f]{32}", v["session"])
        else uuid4().hex,
        revision=_int(v.get("revision"), 0, 0),
    )


def _parked(v: Any, born: float) -> dict[str, Game]:
    """The parked digs as loaded. A save from before they were per person
    holds one dig: it goes to the household. A damaged one, one that isn't a
    dig, or one older than the pet (an older version's egg kept a later
    version's key) is dropped."""
    if isinstance(v, dict) and "kind" in v:
        v = {PARK_HOUSEHOLD: v}
    out: dict[str, Game] = {}
    for slot, raw in _mapping(v).items():
        game = _game(raw)
        if isinstance(slot, str) and game and game.kind == "dig":
            if game.started >= born:
                game.player = None if slot == PARK_HOUSEHOLD else slot
                out[slot] = game
    return out


def _iso_day(v: Any) -> bool:
    """A canonical ISO date, "2026-12-23"."""
    try:
        return isinstance(v, str) and date.fromisoformat(v).isoformat() == v
    except ValueError:
        return False


# Deeds (docs/plan-2026-12-23-deeds-and-memory.md): the things one person did that
# the pet says back to them later, rarest first (the order they are said in). A
# kind this version doesn't know is kept and never said (a later version's).
DEED_KINDS = (
    "first",
    "milestone",
    "cured",
    "answered",
    "wish",
    "best",
    "ritual",
    "chose",
    "tidy",
    "outing",
    "flop",
)
# What the card tells the server a person did on their own screen (the `deed`
# websocket beat), and the things each may name: the server cannot tell a shared
# screen from a person's own, and a pat is never sent. `together` is only ever a
# first; `name` and `home` (a saved furnishing layout) are each a `chose`.
DEED_BEATS: dict[str, tuple[str, ...]] = {
    "flop": (),
    "outing": ("pool", "ridge"),
    "together": (),
    "name": (),
    "home": (),
}
# Rituals (the plan's D5): the things a run is counted for, and the parts of the day a
# look falls in, each from its first hour (the night runs past midnight to 05:00).
RUN_KINDS = ("tuck", "meal", "board")
DAY_PARTS = ("morning", "afternoon", "evening", "night")
_PART_FROM = ((5, "morning"), (12, "afternoon"), (17, "evening"), (22, "night"))
_DEED_WORD = re.compile(r"[a-z0-9_-]{1,32}")


def _deeds(v: Any) -> list[dict[str, Any]]:
    """A bond's deeds as loaded: each has a day, a time and a kind; `what` (a
    game, a wish's kind) and `said` (the day its line was said) where kept.
    Fixed-list words and dates only; a damaged entry is dropped alone."""
    out: list[dict[str, Any]] = []
    for raw in v if isinstance(v, list) else []:
        if not (
            isinstance(raw, dict)
            and _iso_day(raw.get("day"))
            and _num(raw.get("at"))
            and isinstance(raw.get("kind"), str)
            and _DEED_WORD.fullmatch(raw["kind"])
        ):
            continue
        deed = {"day": raw["day"], "at": raw["at"], "kind": raw["kind"]}
        what = raw.get("what")
        if isinstance(what, str) and _DEED_WORD.fullmatch(what):
            deed["what"] = what
        if _iso_day(raw.get("said")):
            deed["said"] = raw["said"]
        out.append(deed)
    return out[-R.DEEDS_CAP :]


def _bond(bond: dict[str, Any]) -> dict[str, Any]:
    """One bond as loaded: every key in use type-checked, a damaged one
    dropped; keys this version doesn't know kept as they are."""
    out = dict(bond)
    points = bond.get("points")
    if isinstance(points, str) and points.strip().lstrip("-").isdecimal():
        points = int(points)  # an old hand edit: "12"
    out["points"] = _int(points, 0)
    checks: dict[str, Any] = {
        "nickname": _str,
        "favourite": _str,
        "praise_credit": _str,
        "since": _str,
        "day": _str,
        "tucked_at": _num,
        "next_gift_at": _num,
        "present_year": _str,  # birthday plan 8.3: the server's year of the last present
        "present_revealed": _str,  # the year whose reveal was acknowledged
        "trick_asked": _str,  # F7: "<generation>-<trick month>" of its trick ask
    }
    for key, check in checks.items():
        if key in out and not check(out[key]):
            del out[key]
    # Gifts (plan visitors v2 §6, V-E review #3/#14): nothing here may raise,
    # or bonds_from drops the whole bond. A bad value is dropped alone; an
    # id no worlds.json knows is not bad (a later version's): kept.
    gift = out.get("gift")
    if "gift" in out and not (
        isinstance(gift, dict) and _str(gift.get("id")) and _str(gift.get("world"))
    ):
        del out["gift"]
    reveal = out.get("present_reveal")
    if "present_reveal" in out and not (
        isinstance(reveal, dict)
        and _str(reveal.get("id"))
        and _str(reveal.get("world"))
        and isinstance(reveal.get("token"), str)
        and len(reveal["token"]) == 32
    ):
        del out["present_reveal"]
    if "gifts" in out:
        if isinstance(out["gifts"], list):
            out["gifts"] = list(dict.fromkeys(g for g in out["gifts"] if _str(g)))
        else:
            del out["gifts"]
    for key in ("games", "best", "exits"):
        if key in out:
            out[key] = _int_map(out[key])
    if "deeds" in out:
        out["deeds"] = _deeds(out["deeds"])
    # Firsts (first_time): "<generation>|<thing>" to the day. Not a dict: dropped,
    # which reads as a bond older than the record (nothing is a first for now).
    if "firsts" in out:
        if isinstance(out["firsts"], dict):
            out["firsts"] = {
                k: day
                for k, day in out["firsts"].items()
                if isinstance(k, str)
                and re.fullmatch(r"\d{1,6}\|(\*|[a-z0-9_-]{1,32})", k)
                and _iso_day(day)
            }
        else:
            del out["firsts"]
    # Rituals (the plan's D5): runs, the last days' looks, and when the two lines
    # about a usual part of the day were last said. A damaged one is dropped alone.
    if "runs" in out:
        out["runs"] = {
            k: {"n": r["n"], "day": r["day"]}
            for k, r in _mapping(out["runs"]).items()
            if k in RUN_KINDS
            and isinstance(r, dict)
            and isinstance(r.get("n"), int)
            and not isinstance(r["n"], bool)
            and 0 < r["n"] < 100000
            and _iso_day(r.get("day"))
        }
    if "looks" in out:
        looks = out["looks"] if isinstance(out["looks"], list) else []
        out["looks"] = [
            [x[0], x[1]]
            for x in looks
            if isinstance(x, list)
            and len(x) == 2
            and _iso_day(x[0])
            and x[1] in DAY_PARTS
        ][-R.RITUAL_LOOK_DAYS :]
    for key in ("part_said", "early_said"):
        if key in out and not _iso_day(out[key]):
            del out[key]
    if "noted" in out:  # read only by != comparisons; "tucked" is a float
        out["noted"] = {
            k: x
            for k, x in _mapping(out["noted"]).items()
            if _str(k) and (_str(x) or _num(x))
        }
    if "today" in out:
        out["today"] = _int(out["today"], 0, 0)
    if "visited" in out:  # add_bond reads it without a default on the same day
        out["visited"] = out["visited"] is True
    if "photos" in out:
        out["photos"] = _photos(out["photos"])
    ask = out.get("catchphrase")
    if "catchphrase" in out and not (
        isinstance(ask, dict) and isinstance(ask.get("asked"), list)
    ):
        del out["catchphrase"]  # a broken question is asked afresh
    return out


# The journal's week strip (fresh-expand E14) rides on the social days: each day may
# also keep its dream's kind, the credited visitor's id and the first notable weather.
WEEK_WEATHER = ("storm", "snow", "rain", "fog", "sun")  # the first seen, this order
_WEEK_KIND = re.compile(r"[a-z_]{1,32}")


def social_from(v: Any) -> dict[str, dict[str, Any]]:
    """The social meter's days as loaded: a day key that is a date, with a bool
    `visitor` and a list of str `links` (each once), the week strip's `dream`
    (a kind), `visit` (a visitor id) and `weather` (WEEK_WEATHER), and the
    evening note's `find` (the day's first find) and `evening` (sent) where
    kept; anything else dropped."""
    out: dict[str, dict[str, Any]] = {}
    for day, entry in _mapping(v).items():
        try:
            date.fromisoformat(day)
        except (TypeError, ValueError):
            continue
        if not isinstance(entry, dict):
            continue
        links = entry.get("links")
        out[day] = {
            "visitor": entry.get("visitor") is True,
            "links": list(dict.fromkeys(x for x in links if isinstance(x, str)))
            if isinstance(links, list)
            else [],
        }
        for key in ("dream", "visit", "find", "evening"):
            value = entry.get(key)
            if isinstance(value, str) and _WEEK_KIND.fullmatch(value):
                out[day][key] = value
        if entry.get("weather") in WEEK_WEATHER:
            out[day]["weather"] = entry["weather"]
    return out


def week_mark(state: PetState, day: str, key: str, value: str) -> bool:
    """The week strip's first `key` of a day (E14): kept once, never replaced.
    True if the save changed. The days are pruned by _social_day."""
    try:
        date.fromisoformat(day)
    except (TypeError, ValueError):
        return False
    entry = state.social.setdefault(day, {"visitor": False, "links": []})
    if key in entry:
        return False
    entry[key] = value
    return True


def evening_spread(pet_id: str, day: str) -> int:
    """How many minutes into the hour before bedtime this pet's evening note
    waits: its own each day, so two pets don't write at once, nor the same one
    first every evening."""
    return zlib.crc32(f"evening|{pet_id}|{day}".encode()) % R.EVENING_NOTE_SPREAD


def evening_of(local: datetime, bedtime: time, pet_id: str = "") -> str | None:
    """The day whose evening note is due at `local`: from its own minute of the
    hour before bedtime (R.EVENING_NOTE_MINUTES, evening_spread) to bedtime; a
    bedtime after midnight keeps the day it started on. None outside it."""
    for ahead in (0, 1):
        bed = datetime.combine(local.date() + timedelta(days=ahead), bedtime)
        bed = bed.replace(tzinfo=local.tzinfo)
        start = bed - timedelta(minutes=R.EVENING_NOTE_MINUTES)
        if start <= local < bed:
            day = start.date().isoformat()
            due = start + timedelta(minutes=evening_spread(pet_id, day))
            return day if local >= due else None
    return None


def evening_mark(state: PetState, day: str) -> bool:
    """Its evening note for `day` is sent, once. True if it wasn't yet."""
    return week_mark(state, day, "evening", "sent")


def week_weather(state: PetState, today: str, kinds: set[str]) -> bool:
    """Today's first notable house weather for the strip (the most notable of
    those seen at once). True if the save changed."""
    seen = [k for k in WEEK_WEATHER if k in kinds]
    if not seen:
        return False
    _social_day(state, today)
    return week_mark(state, today, "weather", seen[0])


def week_strip(state: PetState, today: str) -> list[dict[str, Any]]:
    """The last R.SOCIAL_DAYS days that hold something, oldest first: {day,
    dream?: True, visit?: id, weather?: kind}. A dream is only that there was
    one (a show's or song's kind is the house's); never who, never a wish."""
    first = (date.fromisoformat(today) - timedelta(days=R.SOCIAL_DAYS - 1)).isoformat()
    out = []
    for day in sorted(d for d in state.social if first <= d <= today):
        entry = state.social[day]
        cell: dict[str, Any] = {"day": day}
        if "dream" in entry:
            cell["dream"] = True
        for key in ("visit", "weather"):
            if key in entry:
                cell[key] = entry[key]
        if len(cell) > 1:
            out.append(cell)
    return out


def _social_day(state: PetState, today: str) -> dict[str, Any]:
    """Today's entry, the week's older days kept and the rest (and any day
    ahead of today: a clock that ran ahead) dropped."""
    first = (date.fromisoformat(today) - timedelta(days=R.SOCIAL_DAYS - 1)).isoformat()
    state.social = {d: e for d, e in state.social.items() if first <= d <= today}
    return state.social.setdefault(today, {"visitor": False, "links": []})


def social_greet(state: PetState, now: float, today: str, world: str) -> bool:
    """Someone looked in while the day's visitor was here: the day counts a
    greeted visitor (once). The window also remembers its credit across a
    zone change while the visitor is still here. True if the save changed."""
    visit = live_visit(state, world)
    if (
        not visit
        or not visit.get("id")
        or visit.get("greeted") is True
        or not visit["from"] <= now < visit["until"]
    ):
        return False
    # Saves that predate the window flag may already have scored its day.
    if state.social.get(visit["day"], {}).get("visitor"):
        return False
    day = _social_day(state, today)
    if day["visitor"]:
        return False
    visit["greeted"] = True
    day["visitor"] = True
    return True


def social_link(state: PetState, today: str, other: str) -> bool:
    """The infrared link brought this neighbour today (once a day each). True if
    the save changed."""
    day = _social_day(state, today)
    if other in day["links"]:
        return False
    day["links"].append(other)
    return True


def social_level(state: PetState, today: str) -> int:
    """The week's level, 0 to R.SOCIAL_MAX (halves of five hearts). A pet with
    no link all week (alone in the house, or on a card of its own) gets more for
    each visitor, so it can still fill; a linked one keeps the link credit."""
    first = (date.fromisoformat(today) - timedelta(days=R.SOCIAL_DAYS - 1)).isoformat()
    week = [e for d, e in state.social.items() if first <= d <= today]
    solo = not any(e.get("links") for e in week)
    visitor = R.SOCIAL_VISITOR_SOLO if solo else R.SOCIAL_VISITOR
    halves = sum(
        (visitor if e.get("visitor") else 0) + R.SOCIAL_LINK * len(e.get("links", []))
        for e in week
    )
    return min(R.SOCIAL_MAX, halves)


def _visit(v: Any) -> dict[str, Any] | None:
    """The day's visit as loaded (plan visitors v2 §6): a str day (an ISO
    date) and world, and for a visit (id set) its hours and window; else None,
    and the next tick picks again. A later version's keys are kept."""
    if not (isinstance(v, dict) and _str(v.get("day")) and _str(v.get("world"))):
        return None
    try:
        date.fromisoformat(v["day"])
    except ValueError:
        return None
    out = dict(v)
    if v.get("id") is None:
        out["id"] = None
        return out
    if not (
        _str(v.get("id"))
        and v.get("hours") in ("day", "night")
        and _num(v.get("from"))
        and _num(v.get("until"))
    ):
        return None
    out["from"], out["until"] = float(v["from"]), float(v["until"])
    out["credited"] = v.get("credited") is True
    return out


def _after_rain(v: Any) -> dict[str, Any] | None:
    """The snail-after-rain window as loaded (daily-variety 7b): an ISO day, a
    world and a numeric window no longer than one, else None (no snail; the next rain stopping in
    the day sets one). A later version's keys are kept."""
    if not (
        isinstance(v, dict)
        and _str(v.get("day"))
        and _str(v.get("world"))
        and _num(v.get("from"))
        and _num(v.get("until"))
    ):
        return None
    try:
        date.fromisoformat(v["day"])
    except ValueError:
        return None
    # A window that ends before it starts, or runs longer than one, is damage, not a
    # snail: it would credit on the next tick (Luna, 7b).
    if not 0 < float(v["until"]) - float(v["from"]) <= R.AFTER_RAIN_HOURS * 3600 + 1:
        return None
    out = dict(v)
    out["from"], out["until"] = float(v["from"]), float(v["until"])
    out["credited"] = v.get("credited") is True
    return out


def collection_from(v: Any) -> dict[str, dict[str, Any]]:
    """The device's collection, {world: {visitors: {id: day}, finds: {id: day}}}:
    a world that isn't a str key with a dict page is dropped, the rest kept.
    Ids no worlds.json knows are kept (a later version's, back after an
    upgrade): whatever counts or shows the collection skips them."""
    out: dict[str, dict[str, Any]] = {}
    for world, page in _mapping(v).items():
        if not (_str(world) and isinstance(page, dict)):
            continue
        out[world] = {
            **page,
            "visitors": _str_map(page.get("visitors")),
            "finds": _str_map(page.get("finds")),
        }
    return out


def basket_from(v: Any) -> list[dict[str, Any]]:
    """The basket as loaded (plan visitors v2 §6): each entry a dict with a str
    id and world, `new` a bool (set when it was rolled), `from` a str visitor
    id or absent, and `day` the local date it came (daily-variety 3) or absent
    (an older save's: never today); a later version's keys are kept. Bad
    entries are dropped. Ids no worlds.json knows are kept: the coordinator trims to the
    first BASKET_SIZE known entries plus every unknown one (review V-B #9)."""
    out = []
    for entry in v if isinstance(v, list) else []:
        if not (
            isinstance(entry, dict)
            and _str(entry.get("id"))
            and _str(entry.get("world"))
        ):
            continue
        entry = dict(entry)
        entry["new"] = entry.get("new") is True
        if not _str(entry.get("from")):
            entry.pop("from", None)
        if not _str(entry.get("day")):
            entry.pop("day", None)
        out.append(entry)
    return out


def bonds_from(v: Any) -> dict[str, dict[str, Any]]:
    """Every bond that can be read; a damaged one is dropped alone."""
    out = {}
    for user, bond in _mapping(v).items():
        if not isinstance(bond, dict):
            continue
        try:
            out[str(user)] = _bond(bond)
        except Exception:  # noqa: BLE001 - one bad bond never costs the others
            continue
    return out


@dataclass
class Call:
    """An attention call the player has CALL_WINDOW_MINUTES to answer (a first
    cleaning call POOP_REPLY_MINUTES)."""

    reason: str  # one of CALL_PRIORITY, or "fake"
    started: float
    deadline: float
    recall: bool = False  # a latched need asking again (RECALL_HOURS)


@dataclass
class Game:
    """A game in progress (the card's play button)."""

    started: float
    last_at: float  # the last guess; an idle game is dropped
    rounds: int = 0
    wins: int = 0
    kind: str = "left_right"  # one of GAMES
    number: int | None = None  # Higher or Lower: the number on show
    # Berry dig: this round's berries, not yet banked (the bank is wins). The
    # pile left is always DIG_BEES bees and DIG_BERRIES - basket berries.
    basket: int = 0
    # Never expose the owner ID in a service response.
    player: str | None = None
    session: str = field(default_factory=lambda: uuid4().hex)
    revision: int = 0

    def accepts(
        self, kind: str, player: str | None, expected: tuple[str, int] | None
    ) -> bool:
        """Service calls always supply a receipt. Local simulation may omit it."""
        return (
            self.kind == kind
            and self.player == player
            and (expected is None or expected == (self.session, self.revision))
        )


@dataclass
class PetState:
    """Everything that is saved to the Store."""

    name: str
    born: float
    last_updated: float
    age_hours: float = 0.0
    hunger: float = 80.0
    happiness: float = 80.0
    energy: float = 80.0
    health: float = 100.0
    discipline: float = 0.0
    weight: float = R.WEIGHT_START
    poops: list[float] = field(default_factory=list)  # when each one appeared
    digesting: list[float] = field(default_factory=list)  # when each is due
    sick: bool = False
    asleep: bool = False
    napping: bool = False  # asleep outside sleep hours
    lights_out: bool = False
    # Lights flipped while away before the sitter came to the house: an old
    # save's, applied once at load (settle_legacy_lights). Always None now.
    lights_before_away: bool | None = None
    stayed_up_since: float | None = None  # awake inside sleep hours since
    wake_at: float | None = None  # when the night's sleep ends (fixed at bedtime)
    kept_up_until: float = 0.0  # woken by hand: the house can't put it back to bed yet
    cozy_until: float = 0.0  # tucked in with a blanket
    cool_until: float = 0.0  # enjoying the fan
    call: Call | None = None
    latched: list[str] = field(default_factory=list)  # called, not re-armed
    latched_at: dict[str, float] = field(default_factory=dict)  # last missed
    last_recall_at: float = 0.0  # one re-call clock per pet
    care_misses: int = 0
    discipline_misses: int = 0
    recent_misses: list[float] = field(default_factory=list)
    # Upbringing, sampled each waking hour from hatching to adulthood.
    discipline_sum: float = 0.0
    discipline_samples: int = 0
    wellbeing_sum: float = 0.0  # samples it was well (0 or 1 each)
    wellbeing_samples: int = 0
    last_sample_at: float = 0.0
    counted_misses: int = 0  # at most MISSES_COUNTED_PER_DAY a local day
    miss_day_at: float = 0.0  # the first miss of the day it's counting
    miss_day_count: int = 0
    # Grown before the score was reworked: the grade it had then, capped at
    # steady, until its first counted miss after (no pet drops a grade
    # because the rules changed).
    upbringing_floor: str | None = None
    # Migrated while growing up: its sums at the update and its old grade,
    # capped at steady. It grows up no better than the better of that grade
    # and the one its samples since give (the update lifts no pet either).
    upbringing_base: dict[str, Any] | None = None
    last_care_at: float = 0.0  # care that met a need: praise after it teaches
    praised_care: float = 0.0  # the care praise last paid discipline for
    praise_window_at: float = 0.0  # the praise window began
    praise_count: int = 0  # presses in it
    praise_day_at: float = 0.0  # the first praise of the day it's counting
    praise_day_count: int = 0  # presses that gave happiness that day
    last_excite: float = 0.0
    # Nobody home for away_after: the sitter is here (plan 2026-11-04-sitter-
    # visits §3). The pet lives on; the sitter's rounds top it up.
    away: bool = False
    # The round slot (a wall-clock timestamp) the sitter last served. Not moved
    # by shift_times; sitter_due clamps one in the future to now.
    sitter_served: float = 0.0
    # The household's resting switch (plan favourite-resting §3): needs, aging,
    # new calls, misses and new sickness hold; care, games, visitors and finds
    # go on. Never an egg. rest_since: when it began (the birthday's shift).
    resting: bool = False
    rest_since: float | None = None
    # Rested seconds short of a whole day, carried to the next rest so short
    # rests move the birthday too (plan take-turns, T1). 0 to a day.
    rest_carry: float = 0.0
    # The last rest that refilled and settled (owner 2026-11-02, R1-1): once per
    # R.REST_REFILL_HOURS. None (an old save, or never): the next one may.
    last_rest_refill_at: float | None = None
    care_log: list[dict[str, Any]] = field(default_factory=list)
    species: str | None = None  # decided when the egg hatches
    egg_choice: str | None = None  # the species the next hatch takes; None: a surprise
    raised: list[str] = field(default_factory=list)  # species this device has hatched
    traits: list[str] = field(default_factory=list)  # learned, in order (TRAITS)
    trait_levels: dict[str, int] = field(default_factory=dict)  # 1-3 per trait
    inherited: dict[str, int] = field(default_factory=dict)  # not yet relearned
    inherited_from: str | None = None  # the trait handed down at hatching
    generation: int = 1  # the device's first pet is generation 1
    journal: list[dict[str, Any]] = field(default_factory=list)  # retired parents
    notify_users: list[str] = field(default_factory=list)  # HA user IDs, opted in
    trait_hours: dict[str, float] = field(default_factory=dict)  # exposure, awake
    early_morning_on: str | None = None  # local date of the last early-bird morning
    temperament: dict[str, float] = field(default_factory=dict)  # trait -> factor
    upbringing: str | None = None  # decided on reaching adulthood (UPBRINGINGS)
    personality: str | None = None  # settled on becoming a teen (PERSONALITIES)
    game: Game | None = None
    # Higher or Lower's number on show when its game was dropped unguessed, and
    # when: the next start shows it again for OPENING_KEEP_MINUTES (no reroll).
    opening: int | None = None
    opening_at: float | None = None
    # Berry digs closed with ✕ after they had shown something, one per person
    # (HA user id, or PARK_HOUSEHOLD for calls with no person): that person's
    # next dig carries on from theirs. Never in `game`, so no drop (idle,
    # asleep) sees them, and they have no time limit.
    parked: dict[str, Game] = field(default_factory=dict)
    games: dict[str, dict[str, int]] = field(default_factory=dict)  # kind -> counts
    # Hop of the Day's day (plan 2026-11-02-hop-of-the-day §8): {"day": local
    # date, "stage": the stage when the day's board was first asked for (it
    # pins the board for the day), "done": a win has paid, "tidy": a tidy has
    # paid}. {} until the first board. Only `board` (the day's pin) and the
    # settle's pay block write it. Nothing personal: no move list, no person.
    hop_day: dict[str, Any] = field(default_factory=dict)
    # Crate push's day (plan 2026-11-08-crate-push §5): {"day": local date,
    # "rounds": {level: rounds paid today}, "neat": the day's neat find paid}.
    # {} until the first settle; only the settle's pay block writes it.
    crate_day: dict[str, Any] = field(default_factory=dict)
    sick_unannounced: str | None = (
        None  # cause, if it fell sick asleep (told on waking)
    )
    treats_waiting: int = 0  # chore treats it gets when it's next awake and home
    chore_treats: list[float] = field(default_factory=list)  # when each was earned
    firsts: dict[str, str] = field(default_factory=dict)  # kind -> season it was seen
    memories: list[dict[str, Any]] = field(default_factory=list)  # for the journal
    # Daily check-ins: today's wish {kind, day, granted, by, at}; the day's
    # moments a dream can be about; this morning's dream {kind, title?, day}.
    wish: dict[str, Any] | None = None
    dream_seeds: list[dict[str, Any]] = field(default_factory=list)
    dream: dict[str, Any] | None = None
    # "What should I dream about tonight?": {user, pick, at}, used at the wake.
    dream_picks: list[dict[str, Any]] = field(default_factory=list)
    # HA user ID -> {points, day, today, visited, games, nickname?, favourite?}.
    # The household's, not the pet's: carried into the next generation.
    bonds: dict[str, dict[str, Any]] = field(default_factory=dict)
    # Its own favourites, picked once from its creature's likes: {"snack": ...}.
    favourites: dict[str, str] = field(default_factory=dict)
    favourite_said: str | None = None  # local date it last said so
    # What it says at the end of things, from a close friend (None: its own).
    catchphrase: str | None = None
    hatched_on: str | None = None  # local date it hatched: its birthday
    # Its shell finish (R.SHELL_FINISHES), picked on the card; None: its
    # world's own. Kept as it grows up; a new egg starts on the default. A key
    # this version doesn't know is kept (a later version's) and not shown.
    shell_finish: str | None = None
    # World visitors (plan visitors v2): the day's visit {day, world, id, hours,
    # from, until, credited} (id None: no visit that day), and the device's
    # collection {world: {visitors: {id: day}, finds: {id: day}}}. Both are the
    # device's, kept across generations; no person is in either.
    visit: dict[str, Any] | None = None
    visit_replay: dict[str, Any] | None = None  # last completed night window
    collection: dict[str, dict[str, Any]] = field(default_factory=dict)
    # The snail after rain (daily-variety 7b): the day's window once the house's
    # rain stopped, {day, world, from, until, credited}; the device's, like visit.
    after_rain: dict[str, Any] | None = None
    # Finds (plan visitors v2 §2-§3): up to BASKET_SIZE known finds waiting for
    # a tap, [{id, world, new, from?}] (credited to the collection when rolled;
    # `new`: first of its kind then), and when the next roll is due (None:
    # scheduled on the first tick the pet can roll). The device's too.
    basket: list[dict[str, Any]] = field(default_factory=list)
    next_find_at: float | None = None
    # The social meter (top10 §6): the last R.SOCIAL_DAYS local days, {day:
    # {"visitor": True if someone greeted the day's visitor, "links": [pet ids
    # met over the infrared link]}}. The pet's own: no person in it, and a new
    # egg starts with none.
    social: dict[str, dict[str, Any]] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        """Serialize for the Store, with any keys this version doesn't know."""
        return {**getattr(self, "unknown", {}), **asdict(self)}

    @classmethod
    def from_dict(
        cls, data: Any, default_name: str = "Pet", now: float | None = None
    ) -> PetState:
        """Load from the Store: defaults for new keys, and every known key
        type-checked, so a damaged but readable save still loads. Keys this
        version doesn't know are kept for the next save (a downgrade keeps a
        later version's). A root that isn't a pet at all raises DamagedSave."""
        if not is_pet_root(data):
            raise DamagedSave(f"the save is a {type(data).__name__}, not a pet")
        if isinstance(data, list):
            data = data[0]  # one pet, wrapped in a list by a hand edit
        known = {f.name for f in fields(cls)}
        kwargs = {k: v for k, v in data.items() if k in known}
        unknown = {k: v for k, v in data.items() if k not in known}
        now = _float(now, 0.0) if now is not None else 0.0
        if not isinstance(kwargs.get("name"), str):
            kwargs["name"] = default_name
        for key, default in _FLOATS.items():
            kwargs[key] = _float(kwargs.get(key), default, *_RANGES.get(key, ()))
        kwargs["last_updated"] = _float(kwargs.get("last_updated"), now)
        # Keep years of headroom for time zones and fast-forwarding. A finite
        # float can still overflow datetime, or the calculation of birth time.
        repaired = False
        if abs(kwargs["last_updated"]) > 1e10:
            kwargs["last_updated"] = now
            repaired = True
        if kwargs["age_hours"] > 1e6:
            birth = _float(kwargs.get("born"), kwargs["last_updated"])
            elapsed = (kwargs["last_updated"] - birth) / 3600
            kwargs["age_hours"] = max(
                dict(R.STAGE_STARTS)["adult"], elapsed if elapsed <= 1e6 else 0
            )
            repaired = True
        fallback = kwargs["last_updated"] - kwargs["age_hours"] * 3600
        kwargs["born"] = _float(kwargs.get("born"), fallback)
        if abs(kwargs["born"]) > 2e10:
            kwargs["born"] = fallback
            repaired = True
        for key, (default, low) in _INTS.items():
            kwargs[key] = _int(kwargs.get(key), default, low)
        kwargs["treats_waiting"] = min(kwargs["treats_waiting"], R.CHORE_TREATS_WAITING)
        for key in ("sick", "asleep", "napping", "lights_out", "away", "resting"):
            kwargs[key] = kwargs.get(key) is True
        if not isinstance(kwargs.get("lights_before_away"), bool):
            kwargs["lights_before_away"] = None
        for key in (
            "stayed_up_since",
            "wake_at",
            "next_find_at",
            "rest_since",
            "last_rest_refill_at",
        ):
            kwargs[key] = _float(kwargs.get(key), None)
        for key in ("species", "inherited_from", "shell_finish"):
            kwargs[key] = _opt_str(kwargs.get(key))
        for key in ("poops", "digesting", "recent_misses", "chore_treats"):
            kwargs[key] = _numbers(kwargs.get(key))
        for key in ("raised", "notify_users"):
            kwargs[key] = _strings(kwargs.get(key))
        kwargs["traits"] = [t for t in _strings(kwargs.get("traits")) if t in TRAITS]
        kwargs["care_log"] = _records(kwargs.get("care_log"), at=_num, action=_str)
        kwargs["journal"] = [_retired(r) for r in _records(kwargs.get("journal"))]
        kwargs["memories"] = _records(kwargs.get("memories"), at=_num, kind=_str)
        kwargs["dream_seeds"] = _records(kwargs.get("dream_seeds"), at=_num, kind=_str)
        kwargs["dream_picks"] = _records(
            kwargs.get("dream_picks"), user=_str, pick=_str, at=_num
        )
        kwargs["inherited"] = {
            t: n
            for t, n in _mapping(kwargs.get("inherited")).items()
            if isinstance(n, int) and not isinstance(n, bool)
        }
        kwargs["firsts"] = _str_map(kwargs.get("firsts"))
        for key in ("wish", "dream"):
            day = kwargs.get(key)
            ok = isinstance(day, dict) and all(
                isinstance(day.get(k), str) for k in ("kind", "day")
            )
            kwargs[key] = day if ok else None
        # Drop anything a newer or older version knew about and this one doesn't.
        reasons = set(CALL_PRIORITY) | {"fake"}
        # A whine never latches (only real needs do).
        kwargs["latched"] = [
            r for r in _strings(kwargs.get("latched")) if r in CALL_PRIORITY
        ]
        # A latch from before re-calls counts from the save's own clock, which
        # catch_up moves to the load: it may call again RECALL_HOURS after the
        # update (the release notes say so).
        # None later than the save itself: a damaged one can't hush re-calls.
        saved = kwargs["last_updated"]
        since = _float_map(kwargs.get("latched_at"))
        kwargs["latched_at"] = {
            r: min(since.get(r, saved), saved) for r in kwargs["latched"]
        }
        kwargs["last_recall_at"] = min(kwargs["last_recall_at"], saved)
        for key in UPBRINGING_TIMES:
            kwargs[key] = min(kwargs[key], saved)
        # A sum its samples couldn't reach is damaged: the average starts over.
        for key, most in (("discipline", 100.0), ("wellbeing", 1.0)):
            if kwargs[f"{key}_sum"] > most * kwargs[f"{key}_samples"]:
                kwargs[f"{key}_sum"], kwargs[f"{key}_samples"] = 0.0, 0
        floor = kwargs.get("upbringing_floor")
        kwargs["upbringing_floor"] = _capped(floor) if floor in UPBRINGINGS else None
        kwargs["upbringing_base"] = _base(kwargs.get("upbringing_base"), kwargs)
        seen = {
            k: float(v)
            for k, v in _mapping(kwargs.get("trait_hours")).items()
            if _num(v)
        }
        if "music" in seen:  # 0.9-0.11 counted music hours under this name
            seen["dancing"] = seen.get("dancing", 0.0) + seen.pop("music")
        kwargs["trait_hours"] = seen
        call = kwargs.get("call")
        kwargs["call"] = None  # damaged or incomplete: the next tick calls again
        if (
            isinstance(call, dict)
            and _str(call.get("reason"))
            and call["reason"] in reasons
        ):
            if _num(call.get("started")) and _num(call.get("deadline")):
                kwargs["call"] = Call(
                    call["reason"],
                    float(call["started"]),
                    float(call["deadline"]),
                    call.get("recall") is True,
                )
        kwargs["game"] = _game(kwargs.get("game"))
        kwargs["parked"] = _parked(kwargs.get("parked"), kwargs["born"])
        opening, opening_at = (
            kwargs.get("opening"),
            _float(kwargs.get("opening_at"), None),
        )
        kwargs["opening"], kwargs["opening_at"] = (None, None)
        if _num(opening) and int(opening) in NUMBERS and opening_at is not None:
            kwargs["opening"], kwargs["opening_at"] = int(opening), opening_at
        kwargs["games"] = {
            kind: {
                k: int(n) if isinstance(n, int | float) else 0
                for k, n in {"played": 0, "won": 0, **counts}.items()
                if k in ("played", "won", "dropped", "quit", "tidy", "neat")
            }
            for kind, counts in _mapping(kwargs.get("games")).items()
            if isinstance(counts, dict)
        }
        kwargs["hop_day"] = _hop_day(kwargs.get("hop_day"))
        kwargs["crate_day"] = _crate_day(kwargs.get("crate_day"))
        low, high = R.TEMPERAMENT_RANGE  # trait_progress divides by it
        kwargs["temperament"] = {
            t: _clamp(float(f), low, high)
            for t, f in _mapping(kwargs.get("temperament")).items()
            if t in TRAITS and _num(f)
        }
        kwargs["trait_levels"] = {
            t: n
            for t, n in _mapping(kwargs.get("trait_levels")).items()
            if isinstance(n, int) and not isinstance(n, bool) and 1 <= n <= 3
        }
        if not isinstance(kwargs.get("egg_choice"), str):
            kwargs["egg_choice"] = None
        if not isinstance(kwargs.get("early_morning_on"), str):
            kwargs["early_morning_on"] = None
        if kwargs.get("upbringing") not in UPBRINGINGS:
            kwargs["upbringing"] = None
        if kwargs.get("personality") not in PERSONALITIES:
            kwargs["personality"] = None
        kwargs["bonds"] = bonds_from(kwargs.get("bonds"))
        kwargs["favourites"] = _str_map(kwargs.get("favourites"))
        kwargs["visit"] = _visit(kwargs.get("visit"))
        kwargs["visit_replay"] = _visit(kwargs.get("visit_replay"))
        kwargs["after_rain"] = _after_rain(kwargs.get("after_rain"))
        kwargs["collection"] = collection_from(kwargs.get("collection"))
        kwargs["basket"] = basket_from(kwargs.get("basket"))
        kwargs["social"] = social_from(kwargs.get("social"))
        for key in (
            "favourite_said",
            "catchphrase",
            "hatched_on",
            "sick_unannounced",
        ):
            if not isinstance(kwargs.get(key), str):
                kwargs[key] = None
        try:
            if kwargs["hatched_on"]:
                date.fromisoformat(kwargs["hatched_on"])
        except ValueError:
            kwargs["hatched_on"] = None  # damaged: worked out again at load
        state = cls(**kwargs)
        unknown.pop("last_praise", None)  # replaced by the praise window (PR 0e)
        state.unknown = unknown
        state.clock_repaired = repaired  # load-only flag, never serialized
        if "discipline_samples" not in data and life_stage(state) != "egg":
            _migrate_upbringing(state)
        if state.upbringing is None and life_stage(state) == "adult":
            # Grew up with no upbringing saved: judge it on its record so far.
            state.upbringing = upbringing(state, final=True)
            state.upbringing_floor = state.upbringing_base = None
        if state.personality is None and life_stage(state) in ("teen", "adult"):
            # Became a teen before personalities existed: settled now, quietly.
            state.personality = personality_for(state)
        if not state.resting or life_stage(state) == "egg":
            # An egg never rests (it would never hatch): one laid by a resting
            # pet in an older build carries the key over (plan §7, B3).
            state.resting, state.rest_since = False, None
        elif state.rest_since is None:
            state.rest_since = state.last_updated
        return state

    @classmethod
    def salvage(cls, data: Any, default_name: str, now: float) -> PetState:
        """What can still be read from a save from_dict couldn't load: its name,
        family, journal, memories, bonds, collection, the day's visit and the basket, each on its own. The rest starts
        fresh, as a new egg's would. Never raises."""
        if not is_pet_root(data):
            data = {}
        elif isinstance(data, list):
            data = data[0]
        state = cls.new(default_name, now)
        if isinstance(data.get("name"), str):
            state.name = data["name"]
        readers: dict[str, Any] = {
            "generation": lambda v: _int(v, 1, 1),
            "species": _opt_str,
            "raised": _strings,
            "journal": lambda v: [_retired(r) for r in _records(v)],
            "memories": lambda v: _records(v, at=_num, kind=_str),
            "bonds": bonds_from,
            "collection": collection_from,  # the device's, lifelong
            "visit": _visit,  # an uncredited visit still gets its credit
            "visit_replay": _visit,
            "after_rain": _after_rain,  # and the snail's (7b)
            "basket": basket_from,  # finds waiting for a tap
        }
        for key, read in readers.items():
            try:
                setattr(state, key, read(data.get(key)))
            except Exception:  # noqa: BLE001 - salvage what can be, field by field
                continue
        return state

    @classmethod
    def new(cls, name: str, now: float) -> PetState:
        """A freshly laid egg."""
        return cls(name=name, born=now, last_updated=now)


@dataclass
class Settings:
    """Per-pet settings from the config entry options."""

    tz: tzinfo
    roster: tuple[str, ...] = ("bird",)  # what this device's eggs can hatch into
    bedtime: time = field(default_factory=lambda: parse_hhmm(R.DEFAULT_BEDTIME))
    wake_time: time = field(default_factory=lambda: parse_hhmm(R.DEFAULT_WAKE_TIME))
    home: HomeEffect = field(default_factory=HomeEffect)  # what the house is doing
    # Whose rhythm the pet lives by (day_rhythm). None ("": tests, the balance
    # sim) is the plain rates and times.
    rhythm_id: str = ""
    # Its lean on hunger and happiness (Character), which tilts each day's pace.
    rhythm_lean: tuple[float, float] = (0.0, 0.0)

    def rhythm(self, day: date) -> Rhythm:
        """This pet's rhythm on a (local) day."""
        return day_rhythm(self.rhythm_id, day, self.rhythm_lean)


class Rhythm(NamedTuple):
    """A pet's rhythm for one day (day_rhythm)."""

    hunger: float = 1.0  # a factor on its hunger decay
    happiness: float = 1.0  # a factor on its happiness decay
    lag_minutes: float = 0.0  # how long after the wake time it wakes; dozes later


@lru_cache(maxsize=256)
def day_rhythm(
    pet_id: str, day: date, lean: tuple[float, float] = (0.0, 0.0)
) -> Rhythm:
    """A pet's rhythm on a day, a new one each day: its hunger and happiness
    drain up to R.PACE_SPREAD slower than the rates (never faster: the rates
    are the hardest a pet gets), and its day runs up to R.LAG_MAX_MINUTES behind
    the house's (it wakes that long after the wake time that morning, and dozes
    off that much later that night).

    Without it two pets cared for together, with the same wake time, called,
    woke and dozed in the same tick for ever: a meal or a night tops both up to
    the same clamp. New each day, so neither the times nor which pet goes first
    settle into a pattern. Drawn from the pet's id and the date on its own
    generator, never the shared rng: the same at every load, nothing saved.

    Its lean (R.PACE_LEAN) tilts each pace toward the rates or the slow end, so
    over a week one pet tends to get hungry (or bored) first, while any one day
    can still go either way."""
    if not pet_id:
        return Rhythm()
    rng = random.Random(f"rhythm-{pet_id}-{day.isoformat()}")

    def pace(lean: float) -> float:
        slow = (1.0 - rng.random()) ** (2.0 ** (lean * R.PACE_LEAN))  # 0: the rates
        return round(1.0 - R.PACE_SPREAD * slow, 3)

    return Rhythm(
        hunger=pace(lean[0]),
        happiness=pace(lean[1]),
        lag_minutes=round(rng.uniform(0, R.LAG_MAX_MINUTES), 1),
    )


# A baby's or child's quirk (before its personality at teen) and how it talks
# all its life. Append only: character_for draws from these in order.
QUIRKS = ("sleepyhead", "chatterbox", "fidget", "showoff")
SPEECH_STYLES = ("plain", "bubbly", "soft", "stretchy")
# What it is busy with when you look in after a while (the card's caught moment:
# a doze, watching out of the glass, chasing a speck, or with its keepsake), and
# how it comes to say hi then.
PASTIMES = ("doze", "watch", "chase", "treasure")
GREETINGS = ("eager", "cool", "shy")
KEEPSAKE_FROM = 3  # its keepsake is one of its first finds in its world (keepsake)


class Character(NamedTuple):
    """What makes one pet itself, for life (character_for). The defaults are
    the plain pet of its kind."""

    voice_semitones: float = 0.0  # its babble's pitch against its kind's
    talk_pace: float = 1.0  # a factor on how fast it types and babbles
    idle_pace: float = 1.0  # a factor on how often its idle moves come
    notice_seconds: float = 0.0  # how late a change in the house reaches it
    quirk: str | None = None  # QUIRKS, shown before teen
    style: str = "plain"  # SPEECH_STYLES
    shrug: float = 0.0  # the share of quiet house moments it lets pass
    hunger_lean: float = 0.0  # -1 to 1: tilts its daily hunger pace (day_rhythm)
    happiness_lean: float = 0.0  # ... and its happiness pace
    spot: float = 0.0  # -1 to 1: its favourite place on the floor, left to right
    pastime: str | None = None  # PASTIMES: what it's busy with when you look in
    greeting: str | None = None  # GREETINGS: how it comes over to say hi then

    @property
    def lean(self) -> tuple[float, float]:
        """Its leans as Settings.rhythm_lean takes them."""
        return (self.hunger_lean, self.happiness_lean)


@lru_cache(maxsize=64)
def character_for(pet_id: str, born: float) -> Character:
    """A pet's character, drawn from its id and birth on its own generator
    (never the shared rng): the same at every load with nothing saved, and new
    for each generation in the same shell. Fields are drawn in order; a new one
    goes last, so no pet's character changes."""
    rng = random.Random(f"character-{pet_id}-{float(born)}")
    return Character(
        voice_semitones=round(rng.uniform(-R.VOICE_SEMITONES, R.VOICE_SEMITONES), 2),
        talk_pace=round(rng.uniform(1 - R.TALK_PACE_SPREAD, 1 + R.TALK_PACE_SPREAD), 3),
        idle_pace=round(rng.uniform(1 - R.IDLE_PACE_SPREAD, 1 + R.IDLE_PACE_SPREAD), 3),
        notice_seconds=round(rng.uniform(0, R.NOTICE_MAX_SECONDS)),
        quirk=rng.choice(QUIRKS),
        style=rng.choice(SPEECH_STYLES),
        shrug=round(rng.uniform(*R.SHRUG_CHANCE), 2),
        hunger_lean=round(rng.uniform(-1.0, 1.0), 2),
        happiness_lean=round(rng.uniform(-1.0, 1.0), 2),
        spot=round(rng.uniform(-1.0, 1.0), 2),
        pastime=rng.choice(PASTIMES),
        greeting=rng.choice(GREETINGS),
    )


def keepsake(
    state: PetState, world: str, pet_id: str, shared_ids: set[str]
) -> str | None:
    """The find it keeps by it: one of the first finds (KEEPSAKE_FROM, by the day
    found) in its world's page of the collection, picked by its id, so two pets
    with the same finds may still treasure different ones. It settles once it
    has found that many. None before its first find."""
    page = state.collection.get(world)
    finds = page.get("finds") if isinstance(page, dict) else None
    if not isinstance(finds, dict) or not finds:
        return None
    # A stale save can contain unknown or gift-only entries. Filter before
    # taking the first three so those entries cannot affect the public pick.
    eligible = finds.keys() & shared_ids
    if not eligible:
        return None
    first = sorted(eligible, key=lambda f: (str(finds[f]), f))[:KEEPSAKE_FROM]
    return first[zlib.crc32(f"keepsake-{pet_id}".encode()) % len(first)]


def parse_hhmm(value: str) -> time:
    hours, minutes = value.split(":")[:2]
    return time(int(hours), int(minutes))


Event = dict[str, Any]


# --- Helpers ----------------------------------------------------------------


def life_stage(state: PetState) -> str:
    """Life stage from age; aging pauses while resting."""
    stage = LIFE_STAGES[0]
    for name, start in R.STAGE_STARTS:
        if state.age_hours >= start:
            stage = name
    return stage


def shell_unlocked(state: PetState, finish: str) -> bool:
    """Whether the pet may wear this finish: the show-offs open once it has
    reached their stage (R.SHELL_UNLOCKS), the rest from the egg."""
    need = R.SHELL_UNLOCKS.get(finish)
    return need is None or LIFE_STAGES.index(life_stage(state)) >= LIFE_STAGES.index(
        need
    )


def shell_options(state: PetState) -> list[str]:
    """The finishes it may wear now, in the card's order."""
    return [f for f in R.SHELL_FINISHES if shell_unlocked(state, f)]


def shell_locked(state: PetState) -> dict[str, str]:
    """The finishes it hasn't grown into yet, each with the stage that opens it."""
    return {f: s for f, s in R.SHELL_UNLOCKS.items() if not shell_unlocked(state, f)}


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def _minutes_of_day(ts: float, tz: tzinfo) -> int:
    local = datetime.fromtimestamp(ts, tz)
    return local.hour * 60 + local.minute


def in_sleep_hours(ts: float, settings: Settings) -> bool:
    """Whether ts falls between bedtime and wake time (local)."""
    now = _minutes_of_day(ts, settings.tz)
    bed = settings.bedtime.hour * 60 + settings.bedtime.minute
    wake = settings.wake_time.hour * 60 + settings.wake_time.minute
    if bed == wake:
        return False
    if bed < wake:
        return bed <= now < wake
    return now >= bed or now < wake


def minutes_to_bedtime(ts: float, settings: Settings) -> int:
    """Minutes until the next bedtime (0-1439)."""
    now = _minutes_of_day(ts, settings.tz)
    bed = settings.bedtime.hour * 60 + settings.bedtime.minute
    return (bed - now) % 1440


def shift_times(state: PetState, delta: float) -> None:
    """Move every pending timestamp forward by delta seconds.

    Used to freeze the pet across HA downtime (and a clock jump): the world
    stops for the pet, so deadlines and schedules slide along with the clock.
    wake_at stays: it's the morning's wake time on the wall clock, so a pet
    asleep across the freeze still wakes in the morning (or at once if the
    morning has passed), not hours late.
    """
    state.poops = [t + delta for t in state.poops]
    state.digesting = [t + delta for t in state.digesting]
    state.recent_misses = [t + delta for t in state.recent_misses]
    state.chore_treats = [t + delta for t in state.chore_treats]
    if state.game is not None:
        state.game.started += delta
        state.game.last_at += delta
    if state.opening_at is not None:
        state.opening_at += delta
    for parked in state.parked.values():
        parked.started += delta
        parked.last_at += delta
    if state.call is not None:
        state.call.started += delta
        state.call.deadline += delta
    if state.stayed_up_since is not None:
        state.stayed_up_since += delta
    state.latched_at = {r: at + delta for r, at in state.latched_at.items()}
    state.last_recall_at += delta
    for key in UPBRINGING_TIMES:
        setattr(state, key, getattr(state, key) + delta)
    state.last_excite += delta
    state.kept_up_until += delta
    state.cozy_until += delta
    state.cool_until += delta
    state.last_updated += delta


def catch_up(state: PetState, now: float) -> None:
    """Account for time HA was not running.

    Downtime is frozen: nothing decays, ages or expires, so a restart can never
    make the pet sick or cost a care miss. (A visit by the sitter is lived
    through, in advance; downtime is not.)
    """
    # A clock behind the save (elapsed < 0: a Pi with no RTC, NTP not in yet)
    # moves the timers back with it, as advance does, or every deadline
    # would stay ahead by the gap.
    shift_times(state, now - state.last_updated)
    state.last_updated = now


# --- Time passing -----------------------------------------------------------


def advance(
    state: PetState,
    now: float,
    settings: Settings,
    rng: random.Random,
    max_gap: float | None = R.MAX_LIVE_GAP_MINUTES * 60,
) -> list[Event]:
    """Advance the pet from state.last_updated to now in small steps.

    A gap longer than max_gap means the clock jumped; the excess is frozen.
    Fast-forward passes max_gap=None to live through every hour on purpose.
    """
    events: list[Event] = []
    if now <= state.last_updated:
        # No time passed, or the clock went back: move the timers back with it.
        shift_times(state, now - state.last_updated)
        return events
    if max_gap is not None and now - state.last_updated > max_gap:
        shift_times(state, now - state.last_updated - max_gap)
    t = state.last_updated
    while t < now:
        t_next = min(now, t + R.MAX_STEP_SECONDS)
        # Resting beats the sitter: its needs are held, so there is nothing
        # for a round to top up. A visit is lived through in _step.
        if state.resting:
            _rest_step(state, t, t_next, settings, events)
        else:
            _step(state, t, t_next, settings, rng, events)
        state.last_updated = t_next
        t = t_next
    return events


def _hold_times(state: PetState, delta: float) -> None:
    """Resting's narrow freeze: slide only what must hold (pending poops, the
    re-call and sampling clocks, an open call). Unlike shift_times, everything
    a visit writes (the praise window and day, last_excite, cozy and cool,
    kept_up_until, chore_treats, games) stays on the real clock, so care
    during rest expires as it would (plan §3.2, B1). Not last_updated."""
    state.poops = [t + delta for t in state.poops]
    state.digesting = [t + delta for t in state.digesting]
    state.recent_misses = [t + delta for t in state.recent_misses]
    state.latched_at = {r: at + delta for r, at in state.latched_at.items()}
    state.last_recall_at += delta
    state.last_sample_at += delta
    state.miss_day_at += delta
    # Not stayed_up_since: it is the night's own clock, so a resting pet that
    # nobody puts to bed still dozes off (_sleep), as its night goes on.
    if state.call is not None:
        state.call.started += delta
        state.call.deadline += delta


def _rest_step(
    state: PetState, t0: float, t1: float, settings: Settings, events: list[Event]
) -> None:
    """A resting pet's step: its day and night go on (and sleep restores
    energy), an idle game is dropped; nothing else moves. No aging, decay,
    digestion, sickness, calls, sampling, learning or chore treats."""
    _hold_times(state, t1 - t0)
    if state.game and t1 - state.game.last_at >= R.GAME_IDLE_MINUTES * 60:
        events += drop_game(state, t1)  # nobody finished it
    _sleep(state, t1, settings, events)
    if state.asleep:
        hours = (t1 - t0) / 3600
        state.energy = _clamp(state.energy + R.ENERGY_REGEN_ASLEEP * hours)


def set_resting(state: PetState, on: bool, now: float) -> tuple[str, list[Event]]:
    """Flip the resting switch (plan favourite-resting §3.3); the caller
    advances the pet to now first. Returns the result ("ok", or "egg" when an
    egg is asked to rest: it would never hatch) and the events. Off works for
    any pet, an egg included."""
    events: list[Event] = []
    if on == state.resting:
        return OK, events
    if not on:
        state.resting = False
        state.last_updated = now
        if state.rest_since is not None and state.hatched_on:
            # Its years are the time it lived: the birthday moves by the whole
            # days it rested (plan §3.3, S4), counting the part-days of earlier
            # rests (take-turns T1): a nightly turn is often a second under a day.
            rested = state.rest_carry + max(0.0, now - state.rest_since)
            days = int(rested // 86400)
            state.rest_carry = rested - days * 86400
            if days:
                born = date.fromisoformat(state.hatched_on) + timedelta(days=days)
                state.hatched_on = born.isoformat()
        state.rest_since = None
        events.append({"type": "rest_ended"})
        if (
            state.sick
            and state.sick_unannounced
            and not state.asleep
            and not state.away
        ):
            events.append({"type": "became_sick", "cause": state.sick_unannounced})
            state.sick_unannounced = None
        _resume_call(state, events)
        return OK, events
    if life_stage(state) == "egg":
        return EGG, events
    state.resting = True
    state.rest_since = now
    last = state.last_rest_refill_at
    if last is not None and last > now:
        # A stamp in the future (a clock set back, a damaged save) is now (FM, audit s2748
        # nit 1), kept so: the wait is at most REST_REFILL_HOURS, not until the clock catches up.
        last = state.last_rest_refill_at = min(last, now)
    if last is None or now - last >= R.REST_REFILL_HOURS * 3600:
        # The settling, at most once per REST_REFILL_HOURS (owner 2026-11-02,
        # R1-1 from audit s2739): rest and wake can't refill again and again.
        state.last_rest_refill_at = now
        for need in ("hunger", "happiness", "energy"):
            setattr(state, need, max(getattr(state, need), R.REST_FLOOR))
        # An open call is settled, as feeding it would: no answer, no miss.
        state.call = None
        state.recent_misses = []
        state.last_recall_at = now
    # Inside the window rest only pauses: an open call and the misses are held.
    state.stayed_up_since = None
    events += drop_game(state, now)
    events.append({"type": "rest_started"})
    return OK, events


def react(state: PetState, now: float, settings: Settings) -> list[Event]:
    """Respond right away to a change in the house (no time passes).

    The caller advances the pet to now first, under the old house state.
    """
    events: list[Event] = []
    if life_stage(state) != "egg":
        _sleep(state, now, settings, events)
    return events


def _step(
    state: PetState,
    t0: float,
    t1: float,
    settings: Settings,
    rng: random.Random,
    events: list[Event],
) -> None:
    hours = (t1 - t0) / 3600
    was_stage = life_stage(state)
    state.age_hours += hours
    stage = life_stage(state)
    if stage != was_stage:
        if was_stage == "egg":
            if not settings.roster:
                # Nothing it could hatch into (no ready species): stay an egg.
                state.age_hours = R.STAGE_STARTS[1][1] - 1e-6
                return
            _hatch(state, settings, rng, events, t1)
        changed: Event = {"type": "stage_changed", "stage": stage, "from": was_stage}
        if stage in ("teen", "adult") and state.personality is None:
            # Before this step's _learn: the traits it had as it crossed over.
            state.personality = personality_for(state)
            changed["personality"] = state.personality
        if stage == "adult":
            state.upbringing = upbringing(state, final=True)
            state.upbringing_floor = state.upbringing_base = None
            changed["upbringing"] = state.upbringing
        events.append(changed)
    if stage == "egg":
        return

    if state.game and t1 - state.game.last_at >= R.GAME_IDLE_MINUTES * 60:
        events += drop_game(state, t1)  # nobody finished it
    _sleep(state, t1, settings, events)
    _give_treats(state, t1, events)
    _learn(state, hours, t1, settings, events)
    _decay(state, hours, t1, settings)
    _poops_sleep(state, hours)
    _digest(state, t1, events)
    if state.away and sitter_due(state, t1, settings) is not None:
        events += sitter_round(state, t1, settings)
    _sickness(state, hours, t1, rng, events)
    _calls(state, t1, hours, rng, events, settings.tz)
    if stage != "adult":
        _sample(state, t1)


def _hatch(
    state: PetState,
    settings: Settings,
    rng: random.Random,
    events: list[Event],
    t: float,
) -> None:
    """The egg decides: the owner's choice if it's on the roster, otherwise a
    surprise, preferring species not raised here yet."""
    if state.species is None:
        if state.egg_choice in settings.roster:
            state.species = state.egg_choice
        else:
            fresh = [s for s in settings.roster if s not in state.raised]
            state.species = rng.choice(fresh or list(settings.roster))
    state.egg_choice = None  # each choice is for one egg
    if not state.temperament:
        low, high = R.TEMPERAMENT_RANGE
        state.temperament = {t: round(rng.uniform(low, high), 2) for t in TRAITS}
    if state.species not in state.raised:
        state.raised.append(state.species)
    state.hatched_on = datetime.fromtimestamp(t, settings.tz).date().isoformat()
    events.append({"type": "hatched", "species": state.species})
    if state.lights_out:
        # Someone put the egg to bed; the hatchling goes straight to sleep.
        _fall_asleep(state, not in_sleep_hours(t, settings), events, t, settings)


def fast_forward(
    state: PetState, now: float, hours: float, settings: Settings, rng: random.Random
) -> list[Event]:
    """Live through `hours` right now: advance, then pull the simulated future
    back to `now`. A pet asleep at the end wakes at the next morning's wake
    time (shift_times leaves wake_at on the wall clock, which would be a day or
    more away), unless it is only napping."""
    seconds = hours * 3600
    was_egg = life_stage(state) == "egg"
    served = state.sitter_served
    events = advance(state, now + seconds, settings, rng, max_gap=None)
    shift_times(state, -seconds)
    if state.sitter_served != served:
        # A round in the simulated future stamped its slot there; shift_times
        # leaves the stamp (a wall-clock slot), so it is rebased here.
        state.sitter_served = max(0.0, state.sitter_served - seconds)
    if was_egg and state.hatched_on is not None:
        # hatched_on is a date, so shift_times can't move it: redo it from
        # the rebased hatch time, in the configured time zone.
        hatch = state.born + dict(R.STAGE_STARTS)["baby"] * 3600 - seconds
        state.hatched_on = datetime.fromtimestamp(hatch, settings.tz).date().isoformat()
    if state.asleep and not state.napping:
        state.wake_at = next_wake(now, settings)
    return events


def next_wake(ts: float, settings: Settings) -> float:
    """The pet's next wake after ts, as a timestamp (DST-safe): the wake time,
    plus that morning's lag (day_rhythm). Yesterday's wake time first: its lag may
    carry it past midnight (a 23:50 wake with 15 minutes is today's 00:05)."""
    local = datetime.fromtimestamp(ts, settings.tz)
    for days in (-1, 0, 1):
        day = local.date() + timedelta(days=days)
        lag = timedelta(minutes=settings.rhythm(day).lag_minutes)
        wake = datetime.combine(day, settings.wake_time, tzinfo=settings.tz) + lag
        if wake.timestamp() > ts:
            break
    return wake.timestamp()


def _sleep(state: PetState, t: float, settings: Settings, events: list[Event]) -> None:
    night = in_sleep_hours(t, settings)
    if state.asleep:
        if state.napping:
            if night:
                # A late nap turns into the night's sleep.
                state.napping = False
                state.wake_at = next_wake(t, settings)
            elif state.energy >= R.NAP_WAKE_ENERGY and (
                minutes_to_bedtime(t, settings) > R.NAP_INTO_NIGHT_MINUTES
            ):
                _wake(state, events, "rested", t)
            return
        # Fixed at bedtime, so a wake time changed in the night is tomorrow's. A
        # whole morning late, it was set while the clock ran ahead (an RTC before
        # NTP; shift_times leaves it): this night's own instead.
        morning = next_wake(t, settings)
        if state.wake_at is None or state.wake_at - morning > 12 * 3600:
            state.wake_at = morning
        if t >= state.wake_at:
            _wake(state, events, "morning", t)
        return
    if state.energy <= R.COLLAPSE_ENERGY:
        # Worn out: it drops off where it stands. A nap by day, the night's
        # sleep at night. No penalty; the energy call before this was the warning.
        _fall_asleep(state, not night, events, t, settings, "collapsed")
        return
    if (
        settings.home.dark_and_quiet
        and t >= state.kept_up_until
        and (night or minutes_to_bedtime(t, settings) <= R.HOME_BEDTIME_WINDOW_MINUTES)
    ):
        # Bedtime lights off and the house quiet: off to bed. (The house can put
        # the pet to sleep, never wake it.)
        _fall_asleep(state, False, events, t, settings, "house")
        return
    if not night:
        state.stayed_up_since = None
        return
    if state.stayed_up_since is None:
        state.stayed_up_since = t
    elif (
        t - state.stayed_up_since
        >= (
            _stay_up_minutes(state)
            + settings.rhythm(_local_day(state.stayed_up_since, settings)).lag_minutes
        )
        * 60
    ):
        # Nobody turned the lights out; it dozes off anyway. No penalty.
        _fall_asleep(state, False, events, t, settings, "dozed")


def _fall_asleep(
    state: PetState,
    napping: bool,
    events: list[Event],
    t: float,
    settings: Settings,
    how: str = "lights",
) -> None:
    """how: "lights" (put to bed), "house" (dark and quiet), "dozed" (stayed
    up too long) or "collapsed" (out of energy)."""
    state.asleep = True
    state.napping = napping
    events += drop_game(state, t)
    state.stayed_up_since = None
    state.wake_at = None if napping else next_wake(t, settings)
    # An open call pauses with the pet (see _calls and _wake), whatever it is.
    events.append({"type": "fell_asleep", "napping": napping, "how": how})


def _wake(
    state: PetState, events: list[Event], how: str, t: float | None = None
) -> None:
    """how: "morning" (wake time), "rested" (a nap ended), "lights" (woken by
    hand) or "night" (woken by hand during sleep hours, which costs a little).

    A natural wake (t given) ends an energy call and gives any other paused
    call at least RESUME_MIN_MINUTES; the morning one is also sent again."""
    state.asleep = False
    state.napping = False
    state.lights_out = False
    state.wake_at = None
    events.append({"type": "woke_up", "how": how})
    if not state.resting:
        if state.sick and state.sick_unannounced:
            events.append({"type": "became_sick", "cause": state.sick_unannounced})
        state.sick_unannounced = None
    call = state.call
    if call is None or t is None or how not in ("morning", "rested"):
        return
    if call.reason == "energy":
        state.call = None
        events.append({"type": "call_answered", "reason": "energy"})
        return
    call.deadline = max(call.deadline, t + R.RESUME_MIN_MINUTES * 60)
    if how == "morning":
        _resume_call(state, events)


def _resume_call(state: PetState, events: list[Event]) -> None:
    """A held request resurfaces once the pet is awake and available."""
    call = state.call
    if not call or state.resting or state.away or state.asleep:
        return
    event: Event = {
        "type": "call_started",
        "reason": "happiness" if call.reason == "fake" else call.reason,
        "resumed": True,
    }
    if call.recall:
        event["recall"] = True
    events.append(event)


def _decay(state: PetState, hours: float, t: float, settings: Settings) -> None:
    # A devoted adult keeps itself fed and busy better.
    easy = R.DEVOTED_DECAY_FACTOR if state.upbringing == "devoted" else 1.0
    # Its pace today (day_rhythm): only what drains.
    rhythm = settings.rhythm(_local_day(t, settings))
    hunger, happiness = rhythm.hunger, rhythm.happiness
    if state.asleep:
        state.hunger -= R.HUNGER_DECAY * R.ASLEEP_HUNGER_FACTOR * easy * hunger * hours
        state.happiness -= (
            R.HAPPINESS_DECAY * R.ASLEEP_HAPPINESS_FACTOR * happiness * hours
        )
        state.energy += R.ENERGY_REGEN_ASLEEP * hours
    else:
        state.hunger -= R.HUNGER_DECAY * easy * hunger * hours
        state.happiness -= R.HAPPINESS_DECAY * easy * happiness * hours
        state.energy -= R.ENERGY_DECAY * hours
        state.discipline -= R.DISCIPLINE_DECAY * hours
        state.weight -= (
            R.WEIGHT_BURN
            * (1 + R.WEIGHT_RESTORE * max(0.0, state.weight - R.WEIGHT_START))
            * hours
        )

    # The house only ever adds, and never more than the cap per stat.
    if not state.asleep:
        bonus = dict(settings.home.bonus)
        if t < state.cozy_until or t < state.cool_until:
            bonus["happiness"] = bonus.get("happiness", 0.0) + R.COMFORT_HAPPINESS
        for stat, rate in _trait_bonus(state, t, settings).items():
            bonus[stat] = bonus.get(stat, 0.0) + rate
        for stat, rate in bonus.items():
            setattr(
                state, stat, getattr(state, stat) + min(rate, R.HOME_BONUS_CAP) * hours
            )

    health_rate = 0.0
    old_poops = _old_poops(state, t)
    if state.sick:
        health_rate += R.HEALTH_SICK
        state.happiness += R.HAPPINESS_SICK * hours
    if state.hunger <= 0:
        health_rate += R.HEALTH_STARVING
        state.weight += R.WEIGHT_STARVING * hours
    health_rate += R.HEALTH_PER_OLD_POOP * old_poops
    if (
        not state.sick
        and not state.poops
        and state.hunger >= R.HEALTHY_HUNGER_MIN
        and weight_band(state) == "healthy"
    ):
        health_rate += R.HEALTH_REGEN
    state.health += health_rate * hours

    for stat in STATS:
        setattr(state, stat, _clamp(getattr(state, stat)))
    state.health = max(state.health, R.HEALTH_FLOOR)


def weight_band(state: PetState) -> str:
    """'light', 'healthy' or 'heavy'."""
    if state.weight > R.WEIGHT_HEAVY_ABOVE:
        return "heavy"
    if state.weight < R.WEIGHT_LIGHT_BELOW:
        return "light"
    return "healthy"


def _old_poops(state: PetState, t: float) -> int:
    return sum(1 for p in state.poops if t - p >= R.POOP_OLD_MINUTES * 60)


def _poops_sleep(state: PetState, hours: float) -> None:
    """A poop does not age while the pet sleeps: nobody can clean it then, so
    a night's poop would otherwise call (and miss, and start to hurt) before
    the first visit of the morning. Its clock slides, as an open call's does."""
    if state.asleep and state.poops:
        state.poops = [p + hours * 3600 for p in state.poops]


def _digest(state: PetState, t: float, events: list[Event]) -> None:
    due = [d for d in state.digesting if d <= t]
    if not due:
        return
    state.digesting = [d for d in state.digesting if d > t]
    if state.away:
        # The sitter tidies it the moment it appears (plan sitter §3.3, Q-A).
        _log_sitter(
            state, {"at": t, "action": "sitter_clean", "by": None, "result": OK}
        )
        events.append({"type": "sitter_round", "did": ["clean"], "at": t})
        return
    for when in due:
        if len(state.poops) < R.MAX_POOPS:
            state.poops.append(when)
            events.append({"type": "pooped", "count": len(state.poops)})


def _sickness(
    state: PetState,
    hours: float,
    t: float,
    rng: random.Random,
    events: list[Event],
) -> None:
    window = R.SICK_MISS_WINDOW_HOURS * 3600
    state.recent_misses = [m for m in state.recent_misses if t - m < window]
    if state.sick:
        return
    cause = None
    if state.health < R.SICK_BELOW_HEALTH:
        cause = "low_health"
    elif len(state.recent_misses) >= R.SICK_MISSES:
        cause = "neglect"
    else:
        old = _old_poops(state, t)
        if old and rng.random() < 1 - math.exp(-R.POOP_SICK_HAZARD * old * hours):
            cause = "poop"
        elif weight_band(state) == "heavy" and rng.random() < 1 - math.exp(
            -R.WEIGHT_HEAVY_SICK_HAZARD * hours
        ):
            cause = "weight"
    if cause:
        state.sick = True
        if state.asleep:
            # No alert it can't act on: it's told when the pet wakes.
            state.sick_unannounced = cause
        else:
            events.append({"type": "became_sick", "cause": cause})


def _call_condition(state: PetState, reason: str, t: float) -> bool:
    if reason == "sick":
        return state.sick
    if reason == "dirty":
        return bool(state.poops) and t - state.poops[0] >= R.POOP_CALL_MINUTES * 60
    if reason == "fake":
        return True
    low, _ = R.CALL_THRESHOLDS[reason]
    return getattr(state, reason) < low


def _rearmed(state: PetState, reason: str) -> bool:
    if reason == "sick":
        return not state.sick
    if reason == "dirty":
        return not state.poops
    _, high = R.CALL_THRESHOLDS[reason]
    return getattr(state, reason) > high


def _latch(state: PetState, reason: str, t: float) -> None:
    """Missed: no new call about this until it re-arms, but a re-call
    RECALL_HOURS from now if it still holds."""
    if reason not in state.latched:
        state.latched.append(reason)
    state.latched_at[reason] = t


def still_asking(state: PetState, t: float) -> list[str]:
    """Needs missed and still unmet, most urgent first: the pet keeps asking
    about them on the card, and re-calls about them."""
    return [
        r for r in CALL_PRIORITY if r in state.latched and _call_condition(state, r, t)
    ]


def _unlatch(state: PetState, reason: str) -> None:
    if reason in state.latched:
        state.latched.remove(reason)
    state.latched_at.pop(reason, None)


def _calls(
    state: PetState,
    t: float,
    hours: float,
    rng: random.Random,
    events: list[Event],
    tz: tzinfo = UTC,
) -> None:
    for reason in list(state.latched):
        if _rearmed(state, reason):
            _unlatch(state, reason)

    if state.away:
        # The sitter's here (plan sitter §3.4): no new call, miss, whine or
        # lonely call. An open one pauses (its deadline slides, as asleep), and
        # one whose need is met ends, every step.
        if state.call is not None:
            state.call.deadline += hours * 3600
            _sitter_settle_call(state, t, events)
        return

    if state.asleep:
        call = state.call
        if call is not None:
            call.deadline += hours * 3600  # a call pauses while it sleeps
            if (
                call.reason == "energy"
                and state.energy > R.CALL_THRESHOLDS["energy"][1]
            ):
                state.call = None  # real rest answers it
                events.append({"type": "call_answered", "reason": "energy"})
        return

    _recheck_whine(state, t, events)
    call = state.call
    if call is not None:
        if call.reason != "happiness" and not _call_condition(state, call.reason, t):
            # A happiness call is answered only by a care action that raises
            # happiness (_resolve_call), never by a passive gain.
            state.call = None
            events.append({"type": "call_answered", "reason": call.reason})
        elif t >= call.deadline:
            state.call = None
            if call.reason == "fake":
                state.discipline_misses += 1
                events.append({"type": "discipline_miss"})
            elif call.recall:
                # One neglect is one miss: a missed re-call only waits
                # another RECALL_HOURS.
                _latch(state, call.reason, t)
                events.append(
                    {"type": "call_expired", "reason": call.reason, "recall": True}
                )
            else:
                state.care_misses += 1
                _count_miss(state, t, tz)
                state.recent_misses.append(t)
                # One neglect is one miss: no new call about this until it
                # recovers past the re-arm level, bar a re-call.
                _latch(state, call.reason, t)
                events.append(
                    {
                        "type": "care_miss",
                        "reason": call.reason,
                        "care_misses": state.care_misses,
                    }
                )
        elif _urgent_need(state, call.reason, t):
            state.call = None  # replaced by a more urgent need: no miss
        else:
            return

    for reason in CALL_PRIORITY:
        if reason not in state.latched and _call_condition(state, reason, t):
            _start_call(state, reason, t, events)
            return

    # A missed need still unmet asks again, the one waiting longest first (so
    # each gets its turn; first mate, 0b audit), at most once per RECALL_HOURS
    # per pet. It stays latched: answering it or missing it again is not a
    # new miss.
    wait = R.RECALL_HOURS * 3600
    if t - state.last_recall_at >= wait:
        due = [
            r for r in still_asking(state, t) if t - state.latched_at.get(r, t) >= wait
        ]
        if due:
            reason = min(due, key=lambda r: state.latched_at.get(r, t))
            state.last_recall_at = t
            _start_call(state, reason, t, events, recall=True)
            return

    if (
        "happiness" not in state.latched
        and R.CALL_THRESHOLDS["happiness"][0]
        <= state.happiness
        < R.CALL_THRESHOLDS["happiness"][1]
        and rng.random() < 1 - math.exp(-R.LONELY_CALL_RATE * hours)
    ):
        _start_call(state, "happiness", t, events)
        return

    if _wants_to_whine(state, t) and rng.random() < 1 - math.exp(
        -whine_rate(state) * hours
    ):
        _start_call(state, "fake", t, events)


def _urgent_need(state: PetState, reason: str, t: float) -> bool:
    """Whether a real need of higher priority than this open call holds."""
    above = (
        CALL_PRIORITY
        if reason == "fake"
        else CALL_PRIORITY[: CALL_PRIORITY.index(reason)]
    )
    return any(r not in state.latched and _call_condition(state, r, t) for r in above)


def whine_rate(state: PetState) -> float:
    """Fake calls per awake hour: discipline makes them rarer, a scrappy
    upbringing more common."""
    rate = R.FAKE_CALL_RATE * (
        1 - R.FAKE_CALL_DISCIPLINE_DAMPING * state.discipline / 100
    )
    if state.upbringing == "scrappy":
        rate *= R.SCRAPPY_WHINE_FACTOR
    return rate


def _wants_to_whine(state: PetState, t: float) -> bool:
    """A whine needs comfortable happiness and no current care need."""
    return _whine_reason(state) == "fake" and not any(
        _call_condition(state, reason, t) for reason in CALL_PRIORITY
    )


def _whine_reason(state: PetState) -> str | None:
    """Reclassify a whine from an older save or whose happiness has fallen."""
    rearm = R.CALL_THRESHOLDS["happiness"][1]
    if state.happiness >= max(rearm, R.FAKE_CALL_MIN_HAPPINESS):
        return "fake"
    if state.happiness < rearm and "happiness" not in state.latched:
        return "happiness"
    return None


def _recheck_whine(state: PetState, now: float, events: list[Event]) -> None:
    if state.call is None or state.call.reason != "fake":
        return
    reason = _whine_reason(state)
    if reason == "fake":
        return
    if reason == "happiness":
        _start_call(state, reason, now, events)
    else:
        state.call = None
        events.append({"type": "call_settled"})


def happiness_call(state: PetState) -> Call | None:
    """An open request for company, including an older low-happiness whine."""
    call = state.call
    if call and (
        call.reason == "happiness"
        or (call.reason == "fake" and _whine_reason(state) == "happiness")
    ):
        return call
    return None


# --- Traits -----------------------------------------------------------------

TRAITS = (
    "night_owl",
    "music_lover",
    "homebody",
    "early_bird",
    "helper",
    "player",
    *R.TRAIT_FLAG_HOURS,
)
# While its flag is up, each flag trait adds this much happiness per hour (at ★).
_FLAG_TRAIT_HAPPINESS = {
    "music_lover": ("dancing", R.HOME_MUSIC_HAPPINESS),
    "sun_lover": ("sunny", R.HOME_SUN_HAPPINESS),
    "fireside": ("fireside", R.HOME_FIRE_HAPPINESS),
    "moon_child": ("full_moon", R.HOME_MOON_HAPPINESS),
    "storm_watcher": ("rainy", R.TRAIT_HAPPINESS),
    "couch_potato": ("watching_tv", R.TRAIT_HAPPINESS),
    "social_butterfly": ("greeting", 2 * R.TRAIT_HAPPINESS),
    "snow_child": ("snowy", R.TRAIT_HAPPINESS),
    "breeze_rider": ("windy", R.TRAIT_HAPPINESS),
    "fog_wanderer": ("foggy", R.TRAIT_HAPPINESS),
    "thunder_heart": ("storm", R.TRAIT_HAPPINESS),
}


def game_counts(state: PetState) -> dict[str, dict[str, int]]:
    """Games played and won, by kind (a copy, for the journal and sensors)."""
    return {kind: dict(counts) for kind, counts in state.games.items()}


def games_played(state: PetState) -> int:
    """Every game this pet has finished, of any kind. A dropped game stays in
    "played" (for the win rate) but isn't finished, so it doesn't count here."""
    return sum(
        counts["played"] - counts.get("dropped", 0) for counts in state.games.values()
    )


def trait_level(state: PetState, trait: str) -> int:
    """★ to ★★★; 0 if the pet doesn't have the trait."""
    return state.trait_levels.get(trait, 1) if trait in state.traits else 0


def _scale(state: PetState, trait: str) -> float:
    return R.TRAIT_LEVEL_SCALE.get(trait_level(state, trait), 0.0)


def _learn(
    state: PetState, hours: float, t: float, settings: Settings, events: list[Event]
) -> None:
    """Count what the pet lives through while awake; past a threshold it's a trait.

    Learning a trait it inherited (and hasn't relearned yet) deepens it one level.
    """
    if state.asleep:
        return
    seen = state.trait_hours
    seen["awake"] = seen.get("awake", 0.0) + hours
    if in_sleep_hours(t, settings):
        seen["night"] = seen.get("night", 0.0) + hours
    if settings.home.company:
        seen["company"] = seen.get("company", 0.0) + hours
    for flag in {"dancing", *(f for f, _ in R.TRAIT_FLAG_HOURS.values())}:
        if flag in settings.home.flags:
            seen[flag] = seen.get(flag, 0.0) + hours
    for trait, progress in trait_progress(state).items():
        if progress < 1.0:
            continue
        if trait in state.inherited:
            before = state.inherited.pop(trait)
            level = min(before + 1, R.TRAIT_MAX_LEVEL)
            state.trait_levels[trait] = level
            if level > before:
                events.append(
                    {"type": "trait_deepened", "trait": trait, "level": level}
                )
        elif trait not in state.traits and len(state.traits) < R.TRAIT_CAP:
            state.traits.append(trait)
            state.trait_levels[trait] = 1
            events.append({"type": "trait_learned", "trait": trait, "level": 1})


def trait_progress(state: PetState) -> dict[str, float]:
    """How close the pet is to learning each trait in its own life, 0 to 1.

    An inherited trait shows its own progress until the pet relearns it.
    """
    seen = state.trait_hours
    awake = seen.get("awake", 0.0)
    share = seen.get("company", 0.0) / awake if awake else 0.0
    progress = {
        "night_owl": seen.get("night", 0.0) / R.TRAIT_NIGHT_OWL_HOURS,
        "music_lover": seen.get("dancing", 0.0) / R.TRAIT_MUSIC_LOVER_HOURS,
        "homebody": min(
            share / R.TRAIT_HOMEBODY_SHARE, awake / R.TRAIT_HOMEBODY_MIN_AWAKE_HOURS
        ),
    }
    progress["early_bird"] = (
        seen.get("early_mornings", 0.0) / R.TRAIT_EARLY_BIRD_MORNINGS
    )
    progress["helper"] = seen.get("chores", 0.0) / R.TRAIT_HELPER_CHORES
    progress["player"] = games_played(state) / R.TRAIT_PLAYER_GAMES
    for trait, (flag, needed) in R.TRAIT_FLAG_HOURS.items():
        progress[trait] = seen.get(flag, 0.0) / needed
    # Temperament: a factor on each threshold (pets from before it have none).
    progress = {t: p / state.temperament.get(t, 1.0) for t, p in progress.items()}
    return {
        t: 1.0
        if t in state.traits and t not in state.inherited
        else round(min(p, 1.0), 3)
        for t, p in progress.items()
    }


def _trait_bonus(state: PetState, t: float, settings: Settings) -> dict[str, float]:
    """Small extra happiness per hour from what the pet has come to love."""
    happiness = 0.0
    if in_sleep_hours(t, settings):
        happiness += R.TRAIT_HAPPINESS * _scale(state, "night_owl")
    if settings.home.company:
        happiness += R.TRAIT_HAPPINESS * _scale(state, "homebody")
    if 0 <= _minutes_since_wake(t, settings) < R.EARLY_BIRD_MORNING_MINUTES:
        happiness += R.TRAIT_HAPPINESS * _scale(state, "early_bird")
    for trait, (flag, rate) in _FLAG_TRAIT_HAPPINESS.items():
        if flag in settings.home.flags:
            happiness += rate * _scale(state, trait)
    return {"happiness": happiness} if happiness else {}


def _local_day(ts: float, settings: Settings) -> date:
    return datetime.fromtimestamp(ts, settings.tz).date()


def _minutes_since_wake(ts: float, settings: Settings) -> int:
    """Minutes since today's wake time (local), 0-1439."""
    now = _minutes_of_day(ts, settings.tz)
    wake = settings.wake_time.hour * 60 + settings.wake_time.minute
    return (now - wake) % (24 * 60)


def morning_stir(state: PetState, now: float, settings: Settings) -> None:
    """The house's first stir of the morning (the good_morning moment): soon
    after wake time, it counts toward early bird, once a day (the moment can
    come again after a restart)."""
    today = datetime.fromtimestamp(now, settings.tz).date().isoformat()
    if (
        state.early_morning_on != today
        and _minutes_since_wake(now, settings) < R.TRAIT_EARLY_BIRD_WINDOW_MINUTES
    ):
        state.early_morning_on = today
        seen = state.trait_hours
        seen["early_mornings"] = seen.get("early_mornings", 0.0) + 1


def _stay_up_minutes(state: PetState) -> float:
    """A night owl stays up twice as long before dozing off (more at ★★, ★★★)."""
    extra = (R.NIGHT_OWL_STAY_UP_FACTOR - 1) * _scale(state, "night_owl")
    return R.FALL_ASLEEP_ANYWAY_MINUTES * (1 + extra)


def sitter_settles(state: PetState) -> bool:
    """The sitter answers a whine (fake call) the pet left with; real needs stay."""
    if state.call is not None and state.call.reason == "fake":
        state.call = None
        return True
    return False


# --- The sitter (plan 2026-11-04-sitter-visits §3) ----------------------------
# Nobody home: the sitter looks after the pet in the house. Its needs decay as
# normal; at set times (SITTER_ROUNDS_HOURS after wake) a round gives medicine,
# cleans, feeds and plays, each only if needed. Pure: no clock, no random draw.
# The round is not a person's care: no apply_action, no `by`, no bond, streak,
# praise window, wish or discipline.


def _sitter_slots(day: date, settings: Settings) -> list[tuple[float, bool]]:
    """The day's round slots as (timestamp, is the last of the day). Wall-clock
    arithmetic (DST-safe): wake on `day` plus the hours. The last is never later
    than an hour before bedtime (the next day's, for a bedtime at or before the
    wake time)."""
    tz = settings.tz
    wake = datetime.combine(day, settings.wake_time, tzinfo=tz)
    bed = datetime.combine(day, settings.bedtime, tzinfo=tz)
    if settings.bedtime <= settings.wake_time:
        bed += timedelta(days=1)
    latest = (bed - timedelta(hours=R.SITTER_SUPPER_BEFORE_BED_HOURS)).timestamp()
    slots = []
    last = len(R.SITTER_ROUNDS_HOURS) - 1
    for i, hours in enumerate(R.SITTER_ROUNDS_HOURS):
        at = (wake + timedelta(hours=hours)).timestamp()
        slots.append((min(at, latest) if i == last else at, i == last))
    return slots


def _sitter_slot(now: float, settings: Settings) -> tuple[float, bool]:
    """The latest slot at or before now (the day before yesterday's, yesterday's
    and today's are looked at: there is always one, even for a wake time of
    23:30, whose first slot falls after midnight) and whether it is the day's
    last."""
    today = datetime.fromtimestamp(now, settings.tz).date()
    slots = [
        slot
        for day in (today - timedelta(days=2), today - timedelta(days=1), today)
        for slot in _sitter_slots(day, settings)
        if slot[0] <= now
    ]
    return max(slots)


def _sitter_can(state: PetState) -> bool:
    """A round can run: an awake, hatched pet that isn't resting."""
    return not state.asleep and not state.resting and life_stage(state) != "egg"


def sitter_due(state: PetState, now: float, settings: Settings) -> float | None:
    """The slot a round is due for now, or None. Due when the latest slot at
    or before now is later than the one last served and the pet is up: several
    missed slots make one round, and a slot slept through is served at wake. A
    stamp in the future (a damaged save, a clock set back) is clamped to now,
    at use and kept, as set_resting does with last_rest_refill_at: the next
    slot is then due as usual."""
    if not state.away or not _sitter_can(state):
        return None
    served = state.sitter_served = min(state.sitter_served, now)
    slot, _ = _sitter_slot(now, settings)
    return slot if slot > served else None


def sitter_round(state: PetState, now: float, settings: Settings) -> list[Event]:
    """The sitter's round now, with the latest slot's threshold (the day's
    last uses SITTER_SUPPER_BELOW): medicine, clean, feed, play, each only if
    needed. Stamps the slot; logs each thing done (by None) and returns one
    sitter_round event if it did anything. Nothing for an egg, a resting or
    sleeping pet (and no stamp: the slot waits for it to wake)."""
    events: list[Event] = []
    if not _sitter_can(state):
        return events
    slot, supper = _sitter_slot(now, settings)
    state.sitter_served = slot
    sitter_visit_memory(state, now, settings)
    before = state.happiness
    did: list[str] = []
    if state.sick:
        state.sick = False
        state.sick_unannounced = None  # cured first: nothing left to announce
        state.health = _clamp(state.health + R.MEDICINE_HEALTH)
        state.happiness = _clamp(state.happiness + R.MEDICINE_HAPPINESS)
        state.recent_misses = []
        events.append({"type": "recovered"})
        did.append("medicine")
    if state.poops:
        state.poops = []
        did.append("clean")
    if state.hunger < (R.SITTER_SUPPER_BELOW if supper else R.SITTER_FEED_BELOW):
        state.hunger = _clamp(state.hunger + R.FEED_HUNGER)
        state.weight = _clamp(state.weight + R.WEIGHT_FEED)
        state.digesting.append(now + R.DIGEST_MINUTES * 60)  # no jitter
        did.append("feed")
    if state.happiness < R.SITTER_PLAY_BELOW and state.energy >= R.PLAY_MIN_ENERGY:
        # A gentle play: nobody is there to see it, so no excitement.
        state.happiness = _clamp(state.happiness + R.PLAY_HAPPINESS)
        state.energy = _clamp(state.energy + R.SITTER_PLAY_ENERGY)
        state.hunger = _clamp(state.hunger + R.SITTER_PLAY_HUNGER)
        state.weight = _clamp(state.weight + R.SITTER_PLAY_WEIGHT)
        did.append("play")
    for item in did:
        _log_sitter(
            state, {"at": now, "action": f"sitter_{item}", "by": None, "result": OK}
        )
    if did:
        events.append({"type": "sitter_round", "did": did, "at": now})
    _resolve_call(state, now, events, state.happiness > before)
    return events


def sitter_visit_memory(state: PetState, now: float, settings: Settings) -> bool:
    """The journal's line for a day the sitter looked after the pet (plan sitter
    section 9, decided 2026-11-05): one memories row per local day (settings.tz)
    the sitter is in charge, written by the first round that can serve the pet
    (an egg, a sleeping or a resting pet gets none until then). The row is the
    day only, at local noon so a browser in another zone shows the same date,
    with the pet's name now: no time of day, no `by`, no event. Written with
    "keep presence private" on or off. The day dedupe scans every sitter_visit
    row, so a restart mid-visit adds none. At most SITTER_VISITS_KEPT of them
    stay (the oldest sitter_visit goes, never another kind), then the cap."""
    today = datetime.fromtimestamp(now, settings.tz).date()
    for m in state.memories:
        if m.get("kind") != "sitter_visit":
            continue
        try:
            if datetime.fromtimestamp(m["at"], settings.tz).date() == today:
                return False
        except (OverflowError, OSError, ValueError):
            continue  # a damaged save's absurd stamp is not today
    noon = datetime.combine(today, time(12), settings.tz).timestamp()
    state.memories.append({"kind": "sitter_visit", "at": noon, "name": state.name})
    rows = [i for i, m in enumerate(state.memories) if m.get("kind") == "sitter_visit"]
    for i in reversed(rows[:-SITTER_VISITS_KEPT]):
        del state.memories[i]
    del state.memories[:-MEMORIES_KEPT]
    return True


def sitter_arrives(
    state: PetState, now: float, settings: Settings, settles: bool
) -> list[Event]:
    """The sitter comes (away just turned on, or a save loaded with it on).
    settles: the option "the sitter calms a fussy pet" (a whine is settled
    with call_settled; off, it stays open and paused). An awake pet gets a
    round at once, whatever the clock says; a sleeping one is served when it
    wakes. An open call whose need is met ends."""
    events: list[Event] = []
    if settles and sitter_settles(state):
        events.append({"type": "call_settled"})
    events += sitter_round(state, now, settings)
    _sitter_settle_call(state, now, events)
    return events


def _sitter_settle_call(state: PetState, t: float, events: list[Event]) -> None:
    """An open call whose need is met ends (the awake test; an energy call by
    rest, as asleep). A happiness call waits for the sitter's play (its
    _resolve_call), a whine for the option or a person."""
    call = state.call
    if call is None:
        return
    if call.reason == "energy":
        answered = state.energy > R.CALL_THRESHOLDS["energy"][1]
    elif call.reason in ("happiness", "fake"):
        answered = False
    else:
        answered = not _call_condition(state, call.reason, t)
    if answered:
        state.call = None
        events.append({"type": "call_answered", "reason": call.reason})


def _start_call(
    state: PetState, reason: str, t: float, events: list[Event], recall: bool = False
) -> None:
    window = (
        R.POOP_REPLY_MINUTES
        if reason == "dirty" and not recall
        else R.CALL_WINDOW_MINUTES
    )
    state.call = Call(reason, t, t + window * 60, recall)
    # A fake call looks like a plea to play from outside; the status screen
    # (happiness is fine) is how a player catches it.
    event: Event = {
        "type": "call_started",
        "reason": "happiness" if reason == "fake" else reason,
    }
    if recall:
        event["recall"] = True  # notifies bundled, as a normal push
    events.append(event)


# --- Care actions -----------------------------------------------------------


def requests(state: PetState, now: float, settings: Settings) -> list[str]:
    """What the pet is asking for (the house's requests, minus what it got),
    then "lay_egg" once it's ready to start the next generation."""
    satisfied = {"blanket": now < state.cozy_until, "fan": now < state.cool_until}
    if state.asleep or state.resting or life_stage(state) == "egg":
        return []  # a resting pet asks for nothing
    wanted = [r for r in settings.home.requests if not satisfied.get(r)]
    if can_lay_egg(state):
        wanted.append("lay_egg")
    return wanted


# --- Upbringing ---------------------------------------------------------------


def _count_miss(state: PetState, t: float, tz: tzinfo) -> None:
    """A care miss for the upbringing: at most MISSES_COUNTED_PER_DAY a local
    day. The first one counted ends an old pet's floor."""
    if not _same_day(state.miss_day_at, t, tz):
        state.miss_day_at, state.miss_day_count = t, 0
    if state.miss_day_count < R.MISSES_COUNTED_PER_DAY:
        state.miss_day_count += 1
        state.counted_misses += 1
        state.upbringing_floor = None


def _same_day(a: float, b: float, tz: tzinfo) -> bool:
    return datetime.fromtimestamp(a, tz).date() == datetime.fromtimestamp(b, tz).date()


def upbringing_score(state: PetState) -> float:
    """0-100 from how it was raised: mostly how well it was kept (waking hours
    well, and misses, a few a day at most), the rest its discipline averaged
    over growing up. With no samples yet: today's discipline, and wellbeing
    estimated from its misses."""
    n = state.discipline_samples
    discipline = state.discipline_sum / n if n else state.discipline
    n = state.wellbeing_samples
    well = state.wellbeing_sum / n if n else _wellbeing_estimate(state)
    return _score(discipline, well, state.counted_misses)


def _score(discipline: float, well: float, counted_misses: float) -> float:
    misses = max(0.0, 100.0 - R.UPBRINGING_MISS_COST * counted_misses)
    share = R.UPBRINGING_MISS_SHARE
    care = (1 - share) * 100.0 * well + share * misses
    weight = R.UPBRINGING_CARE_WEIGHT
    return weight * care + (1 - weight) * discipline


def _grade(score: float) -> str:
    return next(name for name, low in R.UPBRINGING_GRADES if score >= low)


def _capped(grade: str) -> str:
    """A floor is at most steady: uncapped, it would carry an exploit's
    devoted grade from the old rules forward."""
    return grade if grade != "devoted" else "steady"


def _better(a: str, b: str | None) -> str:
    return a if b is None or UPBRINGINGS.index(a) <= UPBRINGINGS.index(b) else b


def _worse(a: str, b: str | None) -> str:
    return a if b is None or UPBRINGINGS.index(a) >= UPBRINGINGS.index(b) else b


def upbringing(state: PetState, final: bool = False) -> str:
    """The adult's upbringing, or the one it's on track for while growing up:
    the better of the score's grade and a standing floor, no better than a
    migrated pet's cap. final: growing up now."""
    if state.upbringing is not None:
        return state.upbringing
    grade = _better(_grade(upbringing_score(state)), state.upbringing_floor)
    return _worse(grade, _update_cap(state, final))


_BASE_KEYS = (
    "discipline_sum",
    "discipline_samples",
    "wellbeing_sum",
    "wellbeing_samples",
    "counted_misses",
)


def _base(v: Any, now: dict[str, Any]) -> dict[str, Any] | None:
    """A saved upbringing_base, or None if damaged or past the sums it was
    taken from (sums that started over)."""
    if not isinstance(v, dict) or v.get("grade") not in UPBRINGINGS:
        return None
    if not all(_num(v.get(k)) and 0 <= v[k] <= now[k] for k in _BASE_KEYS):
        return None
    return {**{k: float(v[k]) for k in _BASE_KEYS}, "grade": _capped(v["grade"])}


def _update_cap(state: PetState, final: bool) -> str | None:
    """A migrated pet's best grade: the better of its old one and the grade
    its samples since the update give. Growing up with none since: its old
    grade; still growing with none yet: no cap so far (None)."""
    base = state.upbringing_base
    if base is None:
        return None
    n = state.wellbeing_samples - base["wellbeing_samples"]
    if n <= 0 or state.discipline_samples <= base["discipline_samples"]:
        return base["grade"] if final else None
    discipline = (state.discipline_sum - base["discipline_sum"]) / (
        state.discipline_samples - base["discipline_samples"]
    )
    well = (state.wellbeing_sum - base["wellbeing_sum"]) / n
    misses = state.counted_misses - base["counted_misses"]
    return _better(base["grade"], _grade(_score(discipline, well, misses)))


def _days_lived(state: PetState) -> int:
    """Days since hatching, counting today (at least 1)."""
    hours = state.age_hours - dict(R.STAGE_STARTS)["baby"]
    return max(1, math.ceil(hours / 24))


def _wellbeing_estimate(state: PetState) -> float:
    """0-1: the share of waking hours it was well, guessed from its misses."""
    return _clamp(1 - 0.06 * state.care_misses / _days_lived(state), 0.0, 1.0)


def _migrate_upbringing(state: PetState) -> None:
    """A pet hatched before the score was reworked (PR 0e). Growing up, its
    hours so far count at half weight, from today's discipline and a
    wellbeing estimate, and it keeps the grade the old rule gave it, capped
    at steady, until its first counted miss; it grows up no better than the
    better of that grade and its hours since (upbringing_base). An adult
    keeps its upbringing; one with none gets the old rule's, capped."""
    days = _days_lived(state)
    state.counted_misses = min(state.care_misses, R.MISSES_COUNTED_PER_DAY * days)
    if life_stage(state) == "adult":
        if state.upbringing is None:
            state.upbringing = _capped(_old_grade(state))
        return
    hours = max(0.0, state.age_hours - dict(R.STAGE_STARTS)["baby"])
    samples = round(hours * 2 / 3 / 2)  # awake about two thirds, half weight
    state.discipline_samples = state.wellbeing_samples = samples
    state.discipline_sum = state.discipline * samples
    state.wellbeing_sum = samples * _wellbeing_estimate(state)
    state.upbringing_floor = _capped(_old_grade(state))
    state.upbringing_base = {
        **{key: getattr(state, key) for key in _BASE_KEYS},
        "grade": state.upbringing_floor,
    }


def _old_grade(state: PetState) -> str:
    """The grade before PR 0e: 6 care points a miss, 70% care, 30% today's
    discipline."""
    care = max(0.0, 100.0 - 6.0 * state.care_misses)
    return _grade(0.7 * care + 0.3 * state.discipline)


def _sample(state: PetState, t: float) -> None:
    """Once a waking hour while growing up: its discipline, and whether it's
    well (not sick, every meter at UPBRINGING_WELL_MIN or more)."""
    if state.asleep or t - state.last_sample_at < 3600:
        return
    state.last_sample_at = t
    state.discipline_sum += state.discipline
    state.discipline_samples += 1
    meters = (state.hunger, state.happiness, state.energy, state.health)
    well = not state.sick and min(meters) >= R.UPBRINGING_WELL_MIN
    state.wellbeing_sum += well
    state.wellbeing_samples += 1


# --- Personality ----------------------------------------------------------------

# How it talks and idles: flavour only, never a rate, a stat or a care result.
PERSONALITIES = (
    "mellow",
    "sweet",
    "bouncy",
    "starry",
    "old_soul",
    "fancy",
    "charming",
    "plucky",
)
# Each trait nudges two types; every type is leaned toward by four traits.
PERSONALITY_LEANINGS: dict[str, tuple[str, str]] = {
    "night_owl": ("mellow", "old_soul"),
    "music_lover": ("starry", "charming"),
    "homebody": ("sweet", "mellow"),
    "early_bird": ("bouncy", "sweet"),
    "helper": ("sweet", "plucky"),
    "player": ("bouncy", "starry"),
    "sun_lover": ("bouncy", "fancy"),
    "fireside": ("old_soul", "sweet"),
    "moon_child": ("charming", "fancy"),
    "storm_watcher": ("plucky", "old_soul"),
    "couch_potato": ("mellow", "starry"),
    "social_butterfly": ("starry", "charming"),
    "snow_child": ("fancy", "bouncy"),
    "breeze_rider": ("plucky", "fancy"),  # a breeze ruffles feathers
    "fog_wanderer": ("old_soul", "mellow"),
    "thunder_heart": ("plucky", "charming"),
}


def personality_for(state: PetState) -> str:
    """Its type: an even pick, nudged by the traits it holds.

    Reads only its birth time and traits, never how it was cared for (the type
    is not a grade), and draws from its own generator, never the shared rng.
    """
    weights = dict.fromkeys(PERSONALITIES, 1)
    for trait in state.traits:
        for kind in PERSONALITY_LEANINGS.get(trait, ()):
            weights[kind] += trait_level(state, trait)
    rng = random.Random(f"personality-{float(state.born)}")
    return rng.choices(PERSONALITIES, weights=[weights[k] for k in PERSONALITIES])[0]


# --- Generations --------------------------------------------------------------


def can_lay_egg(state: PetState) -> bool:
    """A week into adulthood the owner may start the next generation, unless the
    pet is sick or resting."""
    adult = dict(R.STAGE_STARTS)["adult"]
    return (
        not state.resting  # wake it first (decided 2026-11-02)
        and not state.sick
        and state.age_hours >= adult + R.LAY_EGG_AFTER_ADULT_HOURS
    )


def inherit_egg_trait(egg: PetState, trait: str, level: int) -> None:
    """Start an egg with a trait inherited from its parent."""
    egg.traits = [trait]
    egg.trait_levels = {trait: level}
    egg.inherited = {trait: level}
    egg.inherited_from = trait


def egg_trait(state: PetState, rng: random.Random) -> tuple[str, int] | None:
    """Choose the trait and level the parent's egg inherits."""
    if not state.traits:
        return None
    trait = rng.choice(state.traits)
    level = trait_level(state, trait)
    if upbringing(state) == "devoted":
        level = min(level + 1, R.TRAIT_MAX_LEVEL)
    return trait, level


def _leave_with_parent(bond: dict[str, Any]) -> None:
    """Drop from an egg's copy of a bond what the parent would still have said about
    its own life ("you made me better yesterday"): the hatchling wasn't there. What
    is true of any pet here stays: a round number of games, a best, the name. A deed
    already said stays too, for the gaps between lines."""
    if "deeds" in bond:
        bond["deeds"] = [
            deed
            for deed in bond["deeds"]
            if deed.get("said")
            or deed["kind"] in ("milestone", "best")
            or (deed["kind"], deed.get("what")) == ("chose", "name")
        ]
    bond.pop("runs", None)  # days in a row, with the parent
    bond.pop("tucked_at", None)  # last night's tuck


def lay_egg(
    state: PetState, now: float, rng: random.Random, ref: str | None = None
) -> tuple[PetState, list[Event]]:
    """The adult retires to the journal and leaves an egg with one of its traits."""
    if not can_lay_egg(state):
        return state, []
    record = {
        "generation": state.generation,
        "name": state.name,
        "species": state.species,
        "traits": list(state.traits),
        "levels": {t: trait_level(state, t) for t in state.traits},
        "inherited": state.inherited_from,
        "born": state.born,
        "retired": now,
        "age_days": round(state.age_hours / 24, 1),
        "care_misses": state.care_misses,
        "upbringing": upbringing(state),
        "personality": state.personality,
        "games": game_counts(state),
    }
    if keepsake := signature_keepsake(state, ref):
        record["keepsake"] = keepsake
    egg = PetState.new(state.name, now)
    egg.generation = state.generation + 1
    egg.raised = list(state.raised)
    egg.egg_choice = state.egg_choice  # chosen before laying: for this egg
    egg.journal = [*state.journal, record]
    egg.notify_users = list(state.notify_users)
    egg.bonds = copy.deepcopy(state.bonds)  # the family stays close to the device
    for bond in egg.bonds.values():
        _leave_with_parent(bond)
    egg.firsts = dict(state.firsts)  # the household's season, not the pet's
    egg.unknown = dict(getattr(state, "unknown", {}))  # a later version's keys
    egg.unknown.pop("shell_finish", None)  # the old pet's look, not the egg's
    egg.unknown.pop("outing", None)
    egg.unknown.pop("shore_crab", None)
    egg.unknown.pop("habitat", None)
    egg.unknown.pop("activity_marks", None)
    egg.unknown.pop("together", None)
    egg.unknown.pop("family_bedtime", None)
    egg.unknown.pop("household_hop", None)
    egg.unknown.pop("tasting", None)
    egg.unknown.pop(APP_GAMES_KEY, None)
    egg.memories = list(state.memories)
    # The device's: the day's visit (a new world's egg makes it no visit, as
    # its world no longer matches) and the collection, across generations.
    egg.visit = copy.deepcopy(state.visit)
    egg.visit_replay = copy.deepcopy(state.visit_replay)
    egg.collection = copy.deepcopy(state.collection)
    egg.after_rain = copy.deepcopy(state.after_rain)  # its snail's credit too (7b)
    # Finds wait in the basket, even across a world change; the egg can't roll,
    # so the find clock starts again when the hatchling can (review V-B #8).
    egg.basket = copy.deepcopy(state.basket)
    egg.next_find_at = None
    # Chore treats earned today wait for the hatchling, and count toward today's limit.
    egg.chore_treats = list(state.chore_treats)
    egg.treats_waiting = state.treats_waiting
    if trait := egg_trait(state, rng):
        inherit_egg_trait(egg, *trait)
    return egg, [
        {
            "type": "egg_laid",
            "generation": egg.generation,
            "parent_species": state.species,
            "inherited_trait": trait[0] if trait else None,
            "level": trait[1] if trait else None,
        }
    ]


def action_available(
    state: PetState, action: str, now: float = 0.0, settings: Settings | None = None
) -> bool:
    """Whether the button for an action should be available.

    An egg can't be cared for (a press would do nothing), so the care buttons
    fade on its device page, as the card already greys them.
    """
    if action in ACTIONS and life_stage(state) == "egg":
        return False
    if action == "medicine":
        return state.sick
    if action in REQUEST_ACTIONS:
        return settings is not None and action in requests(state, now, settings)
    if action == "lay_egg":
        return can_lay_egg(state)
    return True


def apply_action(
    state: PetState,
    action: str,
    now: float,
    rng: random.Random,
    by: str | None = None,
    settings: Settings | None = None,
) -> tuple[str, list[Event]]:
    """Apply a care action. The caller advances the pet to now first.

    Returns a result code ("ok", or why nothing happened) and events.
    """
    events: list[Event] = []
    happiness_before = state.happiness
    needed = _meets_need(state, action)
    if action in REQUEST_ACTIONS:
        result = _answer_request(state, action, now, settings, events)
    else:
        tz = settings.tz if settings is not None else UTC
        result = _do_action(state, action, now, rng, events, tz)
    if needed and result == OK:
        state.last_care_at = now
    _log(state, {"at": now, "action": action, "by": by, "result": result})
    events.append({"type": "care", "action": action, "result": result})
    if result == OK:
        _resolve_call(state, now, events, state.happiness > happiness_before)
    return result, events


def _meets_need(state: PetState, action: str) -> bool:
    """Whether this care, done now, meets a need: praise just after it teaches
    (a meal when hungry, a clean with poop there, play when bored, medicine
    when sick)."""
    if action == "feed":
        return state.hunger < 60
    if action == "clean":
        return bool(state.poops)
    if action == "play":
        return state.happiness < 60
    return action == "medicine" and state.sick


def house_answer(state: PetState, request: str, now: float) -> list[Event]:
    """The house answers the pet's request itself (the heating or the fan came
    on): the same comfort and happiness as a player's blanket or fan, but no
    care-log entry, since no person did it. Nothing if the pet is asleep, an
    egg, or already comfortable."""
    events: list[Event] = []
    if (
        state.asleep
        or life_stage(state) == "egg"
        or now < (state.cozy_until if request == "blanket" else state.cool_until)
    ):
        return events
    _answer_request(state, request, now, None, events, by="house")
    return events


def _answer_request(
    state: PetState,
    action: str,
    now: float,
    settings: Settings | None,
    events: list[Event],
    by: str | None = None,
) -> str:
    if by != "house" and (
        settings is None or action not in requests(state, now, settings)
    ):
        return "not_needed"
    until = now + R.COMFORT_MINUTES * 60
    if action == "blanket":
        state.happiness = _clamp(state.happiness + R.BLANKET_HAPPINESS)
        state.cozy_until = until
    else:
        state.happiness = _clamp(state.happiness + R.FAN_HAPPINESS)
        state.cool_until = until
    if by == "house":
        events.append({"type": "house_answered", "request": action})
    else:
        events.append({"type": "request_answered", "request": action})
    return OK


def food_full(state: PetState) -> bool:
    """Whether the pet will refuse food because it is full."""
    return state.hunger >= R.FEED_FULL_AT


def _do_action(
    state: PetState,
    action: str,
    now: float,
    rng: random.Random,
    events: list[Event],
    tz: tzinfo = UTC,
) -> str:
    if life_stage(state) == "egg":
        return "egg"
    if state.asleep:
        return "asleep"

    _recheck_whine(state, now, events)
    if action == "feed":
        if food_full(state):
            return "full"
        portion = max(R.FEED_HUNGER, min(R.FEED_LARGE, R.FEED_FULL_AT - state.hunger))
        eaten = min(portion, 100.0 - state.hunger)
        state.hunger = _clamp(state.hunger + eaten)
        state.weight = _clamp(state.weight + eaten * R.WEIGHT_PER_FOOD)
        jitter = rng.uniform(-R.DIGEST_JITTER_MINUTES, R.DIGEST_JITTER_MINUTES)
        state.digesting.append(now + (R.DIGEST_MINUTES + jitter) * 60)
        return OK

    if action == "snack":
        if food_full(state):
            return "full"
        state.hunger = _clamp(state.hunger + R.SNACK_HUNGER)
        state.happiness = _clamp(state.happiness + R.SNACK_HAPPINESS)
        state.weight = _clamp(state.weight + R.WEIGHT_SNACK)
        state.health = max(_clamp(state.health + R.SNACK_HEALTH), R.HEALTH_FLOOR)
        state.last_excite = now
        if rng.random() < R.SNACK_POOP_CHANCE:
            state.digesting.append(now + R.DIGEST_MINUTES * 60)
        if state.call is not None and state.call.reason == "fake":
            # A snack is not a safe probe: it spoils a whine too.
            state.discipline = _clamp(state.discipline + R.PRAISE_WHINING_DISCIPLINE)
            state.call = None
            events.append(
                {"type": "call_answered", "reason": "fake", "answer": "spoiled"}
            )
            return "spoiled"
        return OK

    if action == "play":
        if state.energy < R.PLAY_MIN_ENERGY:
            return "too_tired"
        state.happiness = _clamp(state.happiness + R.PLAY_HAPPINESS)
        state.energy = _clamp(state.energy + R.PLAY_ENERGY)
        state.hunger = _clamp(state.hunger + R.PLAY_HUNGER)
        state.weight = _clamp(state.weight + R.WEIGHT_PLAY)
        state.last_excite = now
        if state.call is not None and state.call.reason == "fake":
            # Played with, it has what it whined for: same as praising it.
            state.discipline = _clamp(state.discipline + R.PRAISE_WHINING_DISCIPLINE)
            state.call = None
            events.append(
                {"type": "call_answered", "reason": "fake", "answer": "spoiled"}
            )
            return "spoiled"
        return OK

    if action == "clean":
        if not state.poops:
            return "already_clean"
        state.poops = []
        return OK

    if action == "medicine":
        if not state.sick:
            return "not_sick"
        state.sick = False
        state.sick_unannounced = None  # cured first: nothing left to announce
        state.health = _clamp(state.health + R.MEDICINE_HEALTH)
        state.happiness = _clamp(state.happiness + R.MEDICINE_HAPPINESS)
        state.recent_misses = []
        events.append({"type": "recovered"})
        return OK

    if action == "scold":
        if state.call is not None and state.call.reason == "fake":
            state.discipline = _clamp(state.discipline + R.SCOLD_DISCIPLINE)
            state.call = None
            events.append(
                {"type": "call_answered", "reason": "fake", "answer": "scold"}
            )
            return OK
        state.happiness = _clamp(state.happiness + R.SCOLD_UNFAIR_HAPPINESS)
        return "unfair"

    if action == "praise":
        state.happiness = _clamp(state.happiness + _praise_gain(state, now, tz))
        if state.call is not None and state.call.reason == "fake":
            # Rewarding the whining teaches it to whine.
            state.discipline = _clamp(state.discipline + R.PRAISE_WHINING_DISCIPLINE)
            state.call = None
            events.append(
                {"type": "call_answered", "reason": "fake", "answer": "spoiled"}
            )
            return "spoiled"
        care = state.last_care_at
        if (
            care
            and now - care <= R.PRAISE_AFTER_CARE_MINUTES * 60
            and state.praised_care != care
        ):
            # Praise right after good care teaches, once per care.
            state.discipline = _clamp(state.discipline + R.PRAISE_DISCIPLINE)
            state.praised_care = care
        state.last_excite = now
        return OK

    raise ValueError(f"unknown action {action}")


def _praise_gain(state: PetState, now: float, tz: tzinfo) -> float:
    """Happiness from one more praise: less each press within a window, and
    once the day's first few have given some, a little from a window's first
    press only (two presses an hour, at the tired gain, are under the decay)."""
    if now - state.praise_window_at >= R.PRAISE_COOLDOWN_MINUTES * 60:
        state.praise_window_at, state.praise_count = now, 0
    if not _same_day(state.praise_day_at, now, tz):
        state.praise_day_at, state.praise_day_count = now, 0
    gains = R.PRAISE_WINDOW_GAINS
    first = state.praise_count == 0
    gain = gains[state.praise_count] if state.praise_count < len(gains) else 0.0
    state.praise_count += 1
    if state.praise_day_count >= R.PRAISE_FULL_PER_DAY:
        return R.PRAISE_TIRED_HAPPINESS if first else 0.0
    if gain:
        state.praise_day_count += 1
    return gain


def _log(state: PetState, entry: dict[str, Any]) -> None:
    state.care_log.insert(0, entry)
    del state.care_log[R.CARE_LOG_SIZE :]


SITTER_ACTIONS = ("sitter_feed", "sitter_play", "sitter_clean", "sitter_medicine")


def _log_sitter(state: PetState, entry: dict[str, Any]) -> None:
    """A sitter's row: at the head like any, but past SITTER_LOG_ROWS of them
    the oldest sitter row goes (not the oldest row), so a visit can't push the
    people's rows out of the log (plan sitter §3.6)."""
    log = state.care_log
    log.insert(0, entry)
    mine = [i for i, row in enumerate(log) if row.get("action") in SITTER_ACTIONS]
    if len(mine) > R.SITTER_LOG_ROWS:
        del log[mine[-1]]
    del log[R.CARE_LOG_SIZE :]


# --- Games (the card's play button) -------------------------------------------

SIDES = ("left", "right")
# Each game and the guesses it takes, left button first. left_right is luck
# (the first-generation Tamagotchi's game); higher_lower is odds (the second
# generation's); dig is push-your-luck (the slower game).
GAMES: dict[str, tuple[str, ...]] = {
    "left_right": SIDES,
    "higher_lower": ("lower", "higher"),
    "dig": ("keep", "dig"),
}
NUMBERS = range(1, 10)  # Higher or Lower's numbers
# Berry dig: each round a fresh leaf pile hides this many berries and bees. A
# dig turns one leaf: a berry goes in the round's basket, a bee scares the
# basket off and ends the round. Keep banks the basket and ends the round.
DIG_BERRIES = 6
DIG_BEES = 2
# The parked dig of calls with no person (automations, a screen with none).
# HA user ids are hex, so they never clash with it.
PARK_HOUSEHOLD = "household"


def _slot(player: str | None) -> str:
    return player or PARK_HOUSEHOLD


def start_game(
    state: PetState,
    kind: str,
    now: float,
    rng: random.Random,
    by: str | None = None,
    player: str | None = None,
) -> tuple[dict[str, Any], list[Event]]:
    """Start a game of this kind (dropping any game in progress, except one of
    this kind with no guess yet, which carries on), and return its opening:
    Higher or Lower's first number. A Berry dig is the player's own (player:
    their HA user id, None for the household): their parked dig carries on,
    and another person's dig in progress is parked for them, not taken over.
    The caller advances the pet to now first."""
    if kind not in GAMES:
        raise ValueError(f"unknown game {kind}")
    events: list[Event] = []
    game = state.game
    refusal = _refuse_play(state)
    if refusal == "too_tired" and game and game.kind == kind and game.player == player:
        refusal = None  # a valid game can still be finished
    if refusal:
        _log(state, {"at": now, "action": "game", "by": by, "result": refusal})
        events.append({"type": "care", "action": "game", "result": refusal})
        return {"result": refusal}, events
    other_dig = game and game.kind == "dig" and game.player != player
    if (
        game
        and not other_dig
        and game.kind != kind
        and game.rounds
        and state.energy + R.PLAY_ENERGY < R.PLAY_MIN_ENERGY
    ):
        # Check the projected cost before changing either game or the open call.
        return {"result": "too_tired"}, events
    _spoil_whine(state, now, events)
    if game and other_dig:
        # Someone else's dig: put aside for them (free), as their ✕ would.
        end_game(state, game.kind, now, game.player)
        game = None
    if game is not None and game.kind == kind:
        # Carry on with the same game, guessed or not: the same round, score
        # and number, so starting over can't fish for an easy opening.
        game.player = player
        game.revision += 1
        game.last_at = now
        return _round_info(game), events
    events += drop_game(state, now, by, switched=True)
    if kind == "dig" and _slot(player) in state.parked:
        # Their dig closed with ✕ carries on: the same round, bank and basket.
        game = state.game = state.parked.pop(_slot(player))
        game.revision += 1
        game.last_at = now
        return _round_info(game), events
    game = state.game = Game(started=now, last_at=now, kind=kind, player=player)
    if kind == "higher_lower":
        kept = state.opening
        if (
            kept is not None
            and state.opening_at is not None
            and now - state.opening_at < R.OPENING_KEEP_MINUTES * 60
        ):
            game.number = kept
        else:
            game.number = rng.choice(NUMBERS)
        state.opening = state.opening_at = None
    return _round_info(game), events


def end_game(
    state: PetState,
    kind: str,
    now: float,
    player: str | None = None,
    *,
    expected: tuple[str, int] | None = None,
) -> str | None:
    """A person ends the game in progress of this kind (the card's "maybe
    later"). A guessed game counts as an unfinished attempt but costs
    nothing and sends no event. Keep the number on screen across restarts. A Berry dig that has
    shown anything is parked instead, for the person who ends it (player; None
    for the household), so their next dig carries on from it.
    Returns "ended", "parked", or None if there was no such game."""
    game = state.game
    if game is None or not game.accepts(kind, player, expected):
        return None
    state.game = None
    if game.kind == "dig" and (game.rounds or game.wins or game.basket):
        game.player = player
        state.parked[_slot(player)] = game
        return "parked"
    if game.rounds:
        counts = _unfinished(state, game)
        counts["quit"] = counts.get("quit", 0) + 1
    if game.kind == "higher_lower" and game.number is not None:
        state.opening, state.opening_at = game.number, now
    return "ended"


def _unfinished(state: PetState, game: Game) -> dict[str, int]:
    """Guessed starts belong in the denominator, never in the finish count."""
    counts = state.games.setdefault(game.kind, {"played": 0, "won": 0})
    counts["played"] += 1
    counts["dropped"] = counts.get("dropped", 0) + 1
    if game.player:
        exits = bond_of(state, game.player).setdefault("exits", {})
        exits[game.kind] = exits.get(game.kind, 0) + 1
    return counts


def _game_score(game: Game) -> str:
    """A game's score for the care log."""
    if game.kind == "dig":
        return f"{game.wins} berries"
    return f"{game.wins}/{game.rounds}"


def drop_game(
    state: PetState, now: float, by: str | None = None, switched: bool = False
) -> list[Event]:
    """Drop the game in progress (switched away from, idle, asleep). One
    with a guess counts as a loss: played, its energy, the losing happiness, and
    a game_finished marked dropped (no wish, record or bond). A Higher or Lower
    opening with no guess costs nothing, but is kept so a restart can't reroll it.
    Only a person switching games (switched) makes it care: its happiness may
    answer a call and it is logged. A drop nobody caused (idle, asleep)
    answers nothing, so it can't test whether a call is real, and isn't logged."""
    game, state.game = state.game, None
    if game is None:
        return []
    if game.rounds == 0:
        if game.kind == "higher_lower" and game.number is not None:
            state.opening, state.opening_at = game.number, now
        return []
    happiness_before = state.happiness
    state.happiness = _clamp(state.happiness + R.GAME_LOSE_HAPPINESS)
    state.energy = _clamp(state.energy + R.PLAY_ENERGY)
    state.hunger = _clamp(state.hunger + R.PLAY_HUNGER)
    state.weight = _clamp(state.weight + R.WEIGHT_GAME)
    _unfinished(state, game)
    if switched or by is not None:
        _log(
            state,
            {
                "at": now,
                "action": "game",
                "by": by,
                "result": "lost",
                "score": _game_score(game),
                "game": game.kind,
            },
        )
    events: list[Event] = [
        {
            "type": "game_finished",
            "game": game.kind,
            "won": False,
            "wins": game.wins,
            "dropped": True,
        }
    ]
    if switched:
        _resolve_call(state, now, events, state.happiness > happiness_before)
    return events


def _spoil_whine(state: PetState, now: float, events: list[Event]) -> None:
    """A game played for a fake call gives the whining what it wanted."""
    _recheck_whine(state, now, events)
    if state.call is not None and state.call.reason == "fake":
        state.discipline = _clamp(state.discipline + R.PRAISE_WHINING_DISCIPLINE)
        state.call = None
        events.append({"type": "call_answered", "reason": "fake", "answer": "spoiled"})


def play_game(
    state: PetState,
    guess: str,
    now: float,
    rng: random.Random,
    by: str | None = None,
    kind: str = "left_right",
    player: str | None = None,
    *,
    expected: tuple[str, int] | None = None,
) -> tuple[dict[str, Any], list[Event]]:
    """One round of a game; the last one settles it.

    left_right: the pet hides left or right and the player guesses; the first
    guess starts a game. higher_lower: the player guesses whether the next
    number (1-9, never the same) is higher or lower; start_game shows the
    first. dig: one tap of a Berry dig (dig a leaf, or keep the basket); a
    berry doesn't finish a round, so "round" in the reply is rounds finished.
    start_game starts it, and keep on an empty basket is refused
    (empty_basket) with nothing changed. A dig's reply says whether it is
    the caller's own (yours). The caller advances the pet to now
    first. Returns what the card needs to draw the round, and events.
    """
    if guess not in GAMES.get(kind, ()):
        raise ValueError(f"{guess} is not a guess in {kind}")
    events: list[Event] = []
    game = state.game
    if game and not game.accepts(kind, player, expected):
        # Even a berry that keeps the round open consumes a revision.
        yours = game.kind == kind and game.player == player
        return {
            **(_round_info(game) if yours else {}),
            "result": "conflict",
            "yours": yours,
        }, events
    if not game and (expected is not None or kind != "left_right"):
        if kind == "dig" and _slot(player) in state.parked:
            return {"result": "no_game", "parked": True}, events
        return {"result": "no_game"}, events
    if (
        guess == "keep"
        and game is not None
        and game.kind == "dig"
        and kind == "dig"
        and game.basket == 0
    ):
        # Nothing to keep; nothing changes. The reply says where the dig stands and
        # whether it is this caller's own, so a second screen of theirs can adopt it.
        return {
            **_round_info(game),
            "result": "empty_basket",
            "yours": game.player == player,
        }, events
    refusal = _refuse_play(state)
    if refusal is None or (
        refusal == "too_tired" and game is not None and game.kind == kind
    ):
        _spoil_whine(state, now, events)  # any game call that isn't refused
    if game is not None and state.asleep:
        events += drop_game(state, now, by)
        return {"result": "asleep"}, events
    if game is None:
        info, started = start_game(state, kind, now, rng, by, player)
        events += started
        if info["result"] != OK:
            return info, events
        game = state.game
        assert game is not None
    if kind == "higher_lower":
        assert game.number is not None
    game.last_at = now
    game.revision += 1
    if kind == "dig":
        extra = _dig(game, guess, rng)
        # yours: the dig is this caller's own (a bool, never an id), so their other
        # screen, out of step with it, can adopt the round instead of ending.
        info = {**_round_info(game), **extra, "yours": game.player == player}
    else:
        info = _guess_round(game, guess, rng)
    if not info["done"]:
        return info, events
    state.game = None
    if kind == "dig":
        won = game.wins >= R.DIG_WIN_AT
    else:
        won = game.wins >= R.GAME_WIN_AT
    if not won:
        happiness = R.GAME_LOSE_HAPPINESS
    elif kind == "left_right":
        happiness = R.GAME_WIN_HAPPINESS
    elif kind == "dig":
        happiness = R.DIG_WIN_HAPPINESS
    else:
        happiness = R.SKILL_GAME_WIN_HAPPINESS
    return _finish_game(state, game, won, happiness, info, now, by, events)


def _guess_round(game: Game, guess: str, rng: random.Random) -> dict[str, Any]:
    """One round of Left or Right or Higher or Lower: one guess, settled."""
    game.rounds += 1
    kind = game.kind
    if kind == "higher_lower":
        shown = game.number
        game.number = rng.choice([n for n in NUMBERS if n != shown])
        correct = (game.number > shown) == (guess == "higher")
        extra: dict[str, Any] = {"shown": shown, "number": game.number}
    else:
        went = rng.choice(SIDES)
        correct = went == guess
        extra = {"went": went}
    game.wins += correct
    return {**_round_info(game), **extra, "correct": correct}


def _dig(game: Game, guess: str, rng: random.Random) -> dict[str, Any]:
    """One tap of a Berry dig, settled in the same call: a dig is drawn now
    (no order dealt ahead, so a parked pile can't be peeked at)."""
    if guess == "keep":
        found = "kept"
    else:
        berries = DIG_BERRIES - game.basket
        found = "berry" if rng.randrange(berries + DIG_BEES) < berries else "bee"
    if found == "berry":
        game.basket += 1
        if game.basket < DIG_BERRIES:
            return {"found": found, "round_over": False}
        # The sixth berry: only bees are left, so the basket banks itself.
    if found != "bee":
        game.wins += game.basket
    game.basket = 0
    game.rounds += 1
    return {"found": found, "round_over": True}


def _finish_game(
    state: PetState,
    game: Game,
    won: bool,
    happiness: float,
    info: dict[str, Any],
    now: float,
    by: str | None,
    events: list[Event],
) -> tuple[dict[str, Any], list[Event]]:
    """A game's last round settled it: pay, count, log and tell."""
    kind = game.kind
    counts = state.games.setdefault(kind, {"played": 0, "won": 0})
    counts["played"] += 1
    counts["won"] += won
    info["won"] = won
    info["reward"] = _pay_game(
        state,
        happiness,
        won,
        now,
        by,
        _game_score(game),
        {"type": "game_finished", "game": kind, "won": won, "wins": game.wins},
        events,
    )
    return info, events


def _pay_game(
    state: PetState,
    happiness: float,
    won: bool,
    now: float,
    by: str | None,
    score: str,
    finished: Event,
    events: list[Event],
) -> dict[str, int]:
    """What every finished game pays and costs, logs and tells (a Game's
    rounds and Hop of the Day's settle alike): the player's win bonus, the
    play need, happiness, the play costs (each clamped: energy stops at 0),
    the excitement, the care log, the `care` and `finished` events, and the
    happiness call a win may answer."""
    if won:
        happiness += R.PLAYER_WIN_HAPPINESS * _scale(state, "player")
    happiness_before = state.happiness
    energy_before = state.energy
    if _meets_need(state, "play"):
        state.last_care_at = now  # a finished game is play
    state.happiness = _clamp(state.happiness + happiness)
    state.energy = _clamp(state.energy + R.PLAY_ENERGY)
    state.hunger = _clamp(state.hunger + R.PLAY_HUNGER)
    state.weight = _clamp(state.weight + R.WEIGHT_GAME)
    state.last_excite = now
    result = "won" if won else "lost"
    _log(
        state,
        {
            "at": now,
            "action": "game",
            "by": by,
            "result": result,
            "score": score,
            "game": finished["game"],
        },
    )
    events.append({"type": "care", "action": "game", "result": result})
    events.append(finished)
    _resolve_call(state, now, events, state.happiness > happiness_before)
    return {
        "happiness": round(state.happiness) - round(happiness_before),
        "energy": round(state.energy) - round(energy_before),
    }


# The phone app's open rounds and last answers, by HA user id (app_games.py).
APP_GAMES_KEY = "app_games"


def settle_app_game(
    state: PetState, game: str, score: int, now: float, by: str | None
) -> tuple[dict[str, Any], list[Event]]:
    """A round played on the phone: `score` right out of GAME_ROUNDS, won and paid
    as the skill games are."""
    won = score >= R.GAME_WIN_AT
    counts = state.games.setdefault(game, {"played": 0, "won": 0})
    counts["played"] += 1
    counts["won"] += won
    events: list[Event] = []
    reward = _pay_game(
        state,
        R.SKILL_GAME_WIN_HAPPINESS if won else R.GAME_LOSE_HAPPINESS,
        won,
        now,
        by,
        f"{score}/{R.GAME_ROUNDS}",
        {"type": "game_finished", "game": game, "won": won, "wins": score},
        events,
    )
    return {"won": won, "score": score, "reward": reward}, events


# --- Hop of the Day: the day's pin and the settle's pay ----------------------
# (plan 2026-11-02-hop-of-the-day §6-§8; the rules and the replay are hop.py's)


def _hop_day(value: Any) -> dict[str, Any]:
    """A saved hop_day, checked: a canonical ISO date, a stage that has a
    board, done and tidy bools. Anything else drops the whole map (it reads
    as no board asked for today: the next `board` pins the day again)."""
    if not isinstance(value, dict):
        return {}
    day, stage = value.get("day"), value.get("stage")
    done, tidy = value.get("done"), value.get("tidy")
    if not (
        isinstance(day, str)
        and stage in LIFE_STAGES
        and stage != "egg"  # an egg is refused a board, so never pinned
        and isinstance(done, bool)
        and isinstance(tidy, bool)
    ):
        return {}
    try:
        if date.fromisoformat(day).isoformat() != day:
            return {}  # "20261102" parses but would not compare as a date string
    except ValueError:
        return {}
    return {"day": day, "stage": stage, "done": done, "tidy": tidy}


def pin_hop_day(state: PetState, today: str) -> bool:
    """`board`'s pin: on the day's first ask (no map, or its day behind
    today), the map is today's with the stage now, nothing paid. A day that
    went backwards (a timezone west, a clock set back, a restore) is the same
    day: the map stays (Decided 19). True if it was written."""
    day = state.hop_day.get("day")
    if day is not None and today <= day:
        return False
    state.hop_day = {
        "day": today,
        "stage": life_stage(state),
        "done": False,
        "tidy": False,
    }
    return True


def refuse_hop_settle(state: PetState) -> str | None:
    """A settle's refusals: a game's, but never too_tired (Decided 17). A
    board takes minutes and the energy may fall meanwhile; a won board is not
    lost to it (the pay's energy cost stops at 0)."""
    refusal = _refuse_play(state)
    return None if refusal == "too_tired" else refusal


def _board_find(
    state: PetState,
    now: float,
    day: str,
    world: str,
    find: dict[str, Any] | None,
    known: dict[str, set[str]],
    events: list[Event],
) -> str | None:
    """The daily chance is spent even if the full basket hides a duplicate."""
    if find is None:
        return None
    find_id = find["id"]
    seen = find_id in state.collection.get(world, {}).get("finds", {})
    if add_find(state, now, day, world, find_id, known):
        events.append({"type": "found", "id": find_id, "world": world})
        return "basket"
    return "duplicate" if seen else "collection"


def settle_hop(
    state: PetState,
    now: float,
    tidy: bool,
    by: str | None,
    world: str,
    finds: list[dict[str, Any]],
    flags: dict[str, bool | None] | None,
    known: dict[str, set[str]],
    rng: random.Random,
) -> tuple[dict[str, Any], list[Event]]:
    """A won Hop board, replayed by the caller on the board `hop_day` pins,
    after its refusals and its day check. The day's first win pays
    HOP_WIN_HAPPINESS and costs a finished game (counted once a day: played
    and won); the day's first tidy also pays one find of the world, outside
    the find clock (next_find_at is untouched), and is counted. A settle
    after that pays nothing (`already`). `tidy` is set on the first tidy
    whatever the find's outcome (Decided 20). The reply has all four flags."""
    day = state.hop_day["day"]
    events: list[Event] = []
    paid = not state.hop_day["done"]
    find_due = tidy and not state.hop_day["tidy"]
    disposition = None
    if find_due:
        # The house's flags are None until it is read once: {} then (every
        # `when` token missing, the rare fallback weight), never a raise.
        find = pick_find(state, world, finds, flags or {}, rng)
        disposition = _board_find(state, now, day, world, find, known, events)
    counts = state.games.setdefault("hop", {"played": 0, "won": 0})
    reward = None
    if paid:
        counts["played"] += 1
        counts["won"] += 1
        state.hop_day["done"] = True
        reward = _pay_game(
            state,
            R.HOP_WIN_HAPPINESS,
            True,
            now,
            by,
            "tidy" if tidy else "win",
            {"type": "game_finished", "game": "hop", "won": True, "tidy": tidy},
            events,
        )
    if find_due:
        counts["tidy"] = counts.get("tidy", 0) + 1
        state.hop_day["tidy"] = True
    info = {
        "result": OK,
        "won": True,
        "tidy": tidy,
        "paid": paid,
        "reward": reward,
        "found": disposition in ("basket", "collection"),
        "disposition": disposition,
        "already": not (paid or disposition),
    }
    return info, events


# --- Crate push: the day's rounds and the settle's pay ---------------------------
# (plan 2026-11-08-crate-push §5; the rules, the board and the replay are crate_push.py's)

CRATE_LEVELS = ("easy", "normal", "hard")
CRATE_MAX_ROUND = 99  # rounds a day per level (crate_push.MAX_ROUND)


def _crate_day(value: Any) -> dict[str, Any]:
    """A saved crate_day, checked: a canonical ISO date, a rounds map of the
    known levels with whole counts, a neat bool. Anything else drops the whole
    map (no round paid today)."""
    if not isinstance(value, dict):
        return {}
    day, rounds, neat = value.get("day"), value.get("rounds"), value.get("neat")
    if not (
        isinstance(day, str) and isinstance(rounds, dict) and isinstance(neat, bool)
    ):
        return {}
    try:
        if date.fromisoformat(day).isoformat() != day:
            return {}
    except ValueError:
        return {}
    out = {}
    for level in CRATE_LEVELS:
        n = rounds.get(level, 0)
        if (
            isinstance(n, bool)
            or not isinstance(n, int)
            or not 0 <= n <= CRATE_MAX_ROUND
        ):
            return {}
        out[level] = n
    return {"day": day, "rounds": out, "neat": neat}


def crate_today(state: PetState, today: str) -> str:
    """Crate push's day: today, or the last paid one if that is ahead. A day
    that went backwards (a timezone west, a clock set back, a restore) is the
    same day, as Hop's is (pin_hop_day, Decided 19), so nothing pays twice."""
    return max(state.crate_day.get("day", today), today)


def crate_rounds(state: PetState, today: str) -> dict[str, int]:
    """The rounds paid today (crate_today's) per level (zeros on a new day or
    none yet)."""
    if state.crate_day.get("day") == today:
        return dict(state.crate_day["rounds"])
    return dict.fromkeys(CRATE_LEVELS, 0)


def settle_crate_push(
    state: PetState,
    now: float,
    day: str,
    level: str,
    neat: bool,
    by: str | None,
    world: str,
    finds: list[dict[str, Any]],
    flags: dict[str, bool | None] | None,
    known: dict[str, set[str]],
    rng: random.Random,
    hinted: bool = False,
) -> tuple[dict[str, Any], list[Event]]:
    """A solved crate-push round, replayed by the caller on the round's board,
    after its refusals and its round check. It pays the level's happiness and
    costs a finished game (played and won are counted per round). The day's
    first neat solve on normal or hard also pays one find of the world,
    outside the find clock (easy is neat too often to count). The map rolls to
    today first. A round the player asked a hint on is not neat (pay is
    unchanged): `hinted` turns `neat` off."""
    neat = neat and not hinted
    events: list[Event] = []
    if state.crate_day.get("day") != day:
        state.crate_day = {
            "day": day,
            "rounds": dict.fromkeys(CRATE_LEVELS, 0),
            "neat": False,
        }
    state.crate_day["rounds"][level] += 1
    find_due = neat and level != "easy" and not state.crate_day["neat"]
    disposition = None
    if find_due:
        find = pick_find(state, world, finds, flags or {}, rng)
        disposition = _board_find(state, now, day, world, find, known, events)
        state.crate_day["neat"] = True
    counts = state.games.setdefault("crate-push", {"played": 0, "won": 0})
    counts["played"] += 1
    counts["won"] += 1
    if find_due:
        counts["neat"] = counts.get("neat", 0) + 1
    reward = _pay_game(
        state,
        R.CRATE_PUSH_WIN_HAPPINESS[level],
        True,
        now,
        by,
        "neat" if neat else "win",
        {
            "type": "game_finished",
            "game": "crate-push",
            "won": True,
            "neat": neat,
            "level": level,
        },
        events,
    )
    done = state.crate_day["rounds"][level]
    info = {
        "result": OK,
        "won": True,
        "neat": neat,
        "paid": True,
        "reward": reward,
        "found": disposition in ("basket", "collection"),
        "disposition": disposition,
        "level": level,
        "round": done,
        "next_round": done + 1,
    }
    return info, events


def _round_info(game: Game) -> dict[str, Any]:
    """Where a game stands, for the card."""
    info: dict[str, Any] = {
        "result": OK,
        "game": game.kind,
        "session": game.session,
        "revision": game.revision,
        "round": game.rounds,  # rounds finished (a dig that finds a berry isn't one)
        "rounds": R.GAME_ROUNDS,
        "wins": game.wins,
        "done": game.rounds >= R.GAME_ROUNDS,
    }
    if game.kind == "higher_lower":
        info["number"] = game.number
    if game.kind == "dig":
        info["basket"] = game.basket
        info["leaves"] = DIG_BERRIES + DIG_BEES - game.basket
        info["win_at"] = R.DIG_WIN_AT
        info["done"] = info["done"] or game.wins >= R.DIG_WIN_AT
    return info


def _refuse_play(state: PetState) -> str | None:
    if life_stage(state) == "egg":
        return "egg"
    if state.asleep:
        return "asleep"
    if state.energy < R.PLAY_MIN_ENERGY:
        return "too_tired"
    return None


# --- Seasonal firsts -----------------------------------------------------------

MEMORIES_KEPT = 30
SITTER_VISITS_KEPT = 3  # sitter_visit rows among them (the journal line)


def warm_start_month(latitude: float) -> int | None:
    """The month the warm half of the year starts (E12): the spring equinox's,
    March in the north, September in the south; None in the tropics, as
    people.season."""
    if abs(latitude) < R.SEASON_TROPICS_LATITUDE:
        return None
    return 3 if latitude > 0 else 9


def season_first(
    state: PetState, kind: str, now: float, tz: tzinfo, start: int = 7
) -> list[Event]:
    """The first snow, frost or fog of the season, or the first warm day: a
    moment once per season-year, kept as a memory in the journal. A season-year
    runs from the `start` month: July for snow, frost and fog (a winter, July to
    June); the spring month for warm (warm_start_month)."""
    local = datetime.fromtimestamp(now, tz)
    season = str(local.year if local.month >= start else local.year - 1)
    if state.firsts.get(kind) == season:
        return []
    state.firsts[kind] = season
    state.memories.append({"kind": f"first_{kind}", "at": now})
    del state.memories[:-MEMORIES_KEPT]
    return [{"type": f"first_{kind}"}]


def warm_first(
    state: PetState, outdoor_c: float | None, now: float, tz: tzinfo, latitude: float
) -> list[Event]:
    """The year's first warm day (E12): outdoors at R.HOME_WARM_FIRST_C or more, in
    the warm half of the year from the spring month (March to August in the north,
    September to February in the south); never in the tropics."""
    start = warm_start_month(latitude)
    if start is None or outdoor_c is None or outdoor_c < R.HOME_WARM_FIRST_C:
        return []
    if (datetime.fromtimestamp(now, tz).month - start) % 12 >= 6:
        return []
    return season_first(state, "warm", now, tz, start)


def season_start(state: PetState, key: str, name: str, now: float) -> list[Event]:
    """The first day of a season (H7): once per season, by its season_key
    ("spring-2027") under firsts["season"], kept in the journal as season_<name>."""
    if state.firsts.get("season") == key:
        return []
    state.firsts["season"] = key
    state.memories.append({"kind": f"season_{name}", "at": now})
    del state.memories[:-MEMORIES_KEPT]
    return [{"type": "season_start", "season": name}]


# --- Daily check-ins: a wish and a dream ---------------------------------------

# What the pet can wish for, and what grants it. Each needs the house to be able
# to grant it (coordinator.wish_options): no music wish without a music player.
WISHES = (
    "play",
    "snack",
    "bath",
    "praise",
    "tuck_in",
    "sunset",
    "music",
    "tv",
    "chore",
    "rain",
    "say_hi",
)
ALWAYS_WISHES = {"play", "snack", "bath", "praise", "tuck_in", "sunset", "say_hi"}
# Wishes a person grants, so the pet may wish one of them on a close friend
# ("I hope Sam plays with me today"). Anyone can still grant it.
AIMED_WISHES = {"play", "snack", "bath", "praise", "say_hi"}
# Wishes that can't come true once it's bedtime (the card stops mentioning them).
DAYTIME_WISHES = {"say_hi", "snack"}


def pick_wish(
    state: PetState,
    today: str,
    rng: random.Random,
    options: set[str],
    friends: Collection[str] | None = None,
) -> list[Event]:
    """Today's wish, once a day, from what the house can grant (never yesterday's
    again), now and then aimed at one of its close friends (HA user IDs; whom
    it is for stays in the save, off the sensor and the event). Missing a wish
    costs nothing: tomorrow brings a new one."""
    if state.wish and state.wish.get("day") == today:
        return []
    last = state.wish.get("kind") if state.wish else None
    choices = [k for k in WISHES if k in options and k != last] or [
        k for k in WISHES if k in options
    ]
    if not choices:
        return []
    kind = rng.choice(choices)
    state.wish = {"kind": kind, "day": today, "granted": False}
    if friends and kind in AIMED_WISHES and rng.random() < R.WISH_FOR_CHANCE:
        user = rng.choice(sorted(friends))
        state.wish["for"] = user
    return [{"type": "wish_made", "kind": kind}]


# --- World visitors: the day's visit (plan visitors v2 §1) ------------------


def _visit_hash(pet_id: str) -> int:
    """visitorDay's 31-multiplier hash (card), over "visit|<pet_id>": stable
    across restarts, unlike hash()."""
    h = 0
    for ch in f"visit|{pet_id}":
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return h


def visit_turn(day: str, pet_id: str, count: int = 3) -> int | None:
    """Which of the world's visitors comes on this local day (an ISO date), or
    None on a day with no visit. The day index plus a per-pet offset: VISIT_DAYS
    of every VISIT_CYCLE_DAYS, and the visitors take turns over the visit days,
    so any 21 days hold all three. Deterministic: no rng."""
    if count <= 0:
        return None
    index = (date.fromisoformat(day) - date(1970, 1, 1)).days
    h = _visit_hash(pet_id)
    n = index + h % R.VISIT_CYCLE_DAYS
    pos = n % R.VISIT_CYCLE_DAYS
    if pos >= R.VISIT_DAYS:
        return None
    return (n // R.VISIT_CYCLE_DAYS * R.VISIT_DAYS + pos + (h >> 3)) % count


def live_visit(state: PetState, world: str) -> dict[str, Any] | None:
    """The saved visit if it is this world's; one from another world (the
    device moved worlds with its egg) counts as no visit."""
    visit = state.visit
    return visit if visit and visit.get("world") == world else None


def credit_visit(state: PetState, now: float, world: str) -> bool:
    """At its window's end the visitor joins the collection, seen or not, in
    every stage (egg and away too): the server's, not the pet's. Once."""
    visit = live_visit(state, world)
    if (
        not visit
        or not visit.get("id")
        or visit.get("credited")
        or now < visit["until"]
    ):
        return False
    page = state.collection.setdefault(world, {"visitors": {}, "finds": {}})
    page.setdefault("visitors", {}).setdefault(visit["id"], visit["day"])
    visit["credited"] = True
    week_mark(state, visit["day"], "visit", visit["id"])  # its day on the strip (E14)
    return True


def night_visit_replay(
    state: PetState, now: float, world: str
) -> dict[str, Any] | None:
    """The latest completed night window for a card-only replay."""
    for visit in (live_visit(state, world), state.visit_replay):
        if (
            visit
            and visit.get("world") == world
            and visit.get("id")
            and visit.get("hours") == "night"
            and visit["until"] <= now < visit["until"] + R.VISIT_REPLAY_HOURS * 3600
        ):
            return visit
    return None


def daily_visit(
    state: PetState,
    now: float,
    today: str,
    world: str,
    visitors: list[dict[str, Any]],
    pet_id: str,
    rng: random.Random,
    tz: tzinfo,
    finds: list[dict[str, Any]] | None = None,
    known: dict[str, set[str]] | None = None,
) -> bool:
    """Credit the saved visit if its window is over, then, on a new local day,
    pick and save today's (finding #10: credit first, and a pick never
    overwrites a visit still waiting for its credit, unless that window is more
    than a day off: a clock that ran ahead). Only the window's start hour is
    random (finding #11). With the world's finds, a credited visitor now and
    then leaves one (§1, review V-B #6; no `found` moment: it is the
    visitor's gift, not the pet's find). True if the save changed."""
    changed = credit_visit(state, now, world)
    visit = live_visit(state, world)
    if changed and visit:
        # Tonight it may dream of the visitor (top10 6d; other seeds come first).
        dream_seed(state, {"kind": "visitor", "id": visit["id"], "world": world}, now)
    if changed and finds is not None and rng.random() < R.VISIT_LEAVES_FIND:
        leave_find(state, now, visit, visitors, finds, known or {}, rng)
    if visit and visit.get("day") == today:
        return changed
    if visit and visit.get("id") and not visit.get("credited"):
        if visit["until"] - now <= R.VISIT_HOURS * 3600 + 86400:
            return changed  # its window isn't over yet (a clock or zone change)
        # Its window is more than a day ahead: picked while the clock ran ahead
        # (a bad RTC before NTP, a snapshot). Nobody saw it: dropped, not
        # credited (that would date a first meeting in the future), and today's
        # is picked.
    if (
        visit
        and visit.get("id")
        and visit.get("credited")
        and visit.get("hours") == "night"
    ):
        state.visit_replay = visit
    regular = [v for v in visitors if not v.get("rain_only")]
    who = visit_turn(today, pet_id, len(regular))
    if who is None:
        state.visit = {"day": today, "world": world, "id": None}
        return True
    guest = regular[who]
    hours = "night" if guest.get("hours") == "night" else "day"
    if hours == "night":
        start = rng.choice(R.VISIT_NIGHT_STARTS)
    else:
        start = rng.randint(*R.VISIT_DAY_STARTS)
    day = date.fromisoformat(today)
    begin = datetime(day.year, day.month, day.day, start, tzinfo=tz).timestamp()
    state.visit = {
        "day": today,
        "world": world,
        "id": guest["id"],
        "hours": hours,
        "from": begin,
        "until": begin + R.VISIT_HOURS * 3600,
        "credited": False,
    }
    return True


# --- The snail after rain (daily-variety 7b) ----------------------------------

RAIN_SNAIL = "snail"  # the roster id it is credited as, where the world has one


def after_rain_start(
    state: PetState,
    now: float,
    today: str,
    hour: int,
    world: str,
    visitors: list[dict[str, Any]],
) -> bool:
    """The house's rain stopped: in the day visitors' hours, today's window for
    the snail, from now for R.AFTER_RAIN_HOURS. At most one a local day; an
    older window ready for its credit gets it first. True if the save changed."""
    first, last = R.VISIT_DAY_STARTS
    if not first <= hour < last + R.VISIT_HOURS:
        return False
    changed = credit_after_rain(state, now, world, visitors)
    if state.after_rain and state.after_rain.get("day") == today:
        return changed
    state.after_rain = {
        "day": today,
        "world": world,
        "from": now,
        "until": now + R.AFTER_RAIN_HOURS * 3600,
        "credited": False,
    }
    return True


def credit_after_rain(
    state: PetState, now: float, world: str, visitors: list[dict[str, Any]]
) -> bool:
    """At its window's end the snail joins the collection, seen or not, as a
    visit does, on its own world's collection page. A roster without a snail
    skips the credit. Never overwrites a first meeting's day.
    True if the save changed."""
    rain = state.after_rain
    if (
        not rain
        or rain.get("credited")
        or rain.get("world") != world
        or now < rain["until"]
        or not any(v.get("id") == RAIN_SNAIL for v in visitors)
    ):
        return False
    page = state.collection.setdefault(world, {"visitors": {}, "finds": {}})
    page.setdefault("visitors", {}).setdefault(RAIN_SNAIL, rain["day"])
    rain["credited"] = True
    return True


def live_after_rain(state: PetState, now: float) -> dict[str, Any] | None:
    """The snail's window while it is open, else None."""
    rain = state.after_rain
    return rain if rain and rain["from"] <= now < rain["until"] else None


# --- Finds and the basket (plan visitors v2 §2-§3) --------------------------

# Worlds whose pet finds things while it sleeps (R2): the night's finds.
FINDS_ASLEEP = frozenset({"nightsky"})


def find_weight(find: dict[str, Any], flags: dict[str, bool | None]) -> float:
    """A find's weight from its tier and its `when` (review V-B #2). Each
    token is true, false or missing (None: no signal set up); a `!` token is
    the opposite, and missing stays missing. A clause (an AND) fails on a
    false token; with every token present and true it gets the tier weight,
    and one true only because missing tokens dropped out gets weight 1 (the
    rare fallback, R5). The best clause wins; none: 0."""
    when = find.get("when")
    tier = float(find["weight"])
    if when is None:
        return tier
    best = 0.0
    for clause in when:
        missing = False
        for token in clause:
            value = flags.get(token.removeprefix("!"))
            if value is None:
                missing = True
            elif bool(value) == token.startswith("!"):
                break
        else:
            best = max(best, min(tier, R.FIND_MISSING_WEIGHT) if missing else tier)
    return best


def can_find(state: PetState, world: str) -> bool:
    """A roll can happen: awake and home, not an egg; only Night Sky's pet
    also finds things asleep (R2). Otherwise the find clock is paused."""
    if life_stage(state) == "egg":
        return False
    return not state.asleep or world in FINDS_ASLEEP


def basket_known(state: PetState, known: dict[str, set[str]]) -> list[dict[str, Any]]:
    """The basket's entries some world knows (V-A's rule: the rest are a
    later version's, kept in the save, never counted or shown). A known id
    under the wrong world (a hand-edited save) counts as unknown too: ids are
    looked up in their own world only (V-B audit #5)."""
    return [e for e in state.basket if e["id"] in known.get(e["world"], ())]


def basket_today(state: PetState, known: dict[str, set[str]], day: str) -> int:
    """How many of the basket's known entries came on `day` (daily-variety 3):
    a count, never which. An entry with no day (an older save) is not today's."""
    return sum(1 for e in basket_known(state, known) if e.get("day") == day)


def trim_basket(state: PetState, known: dict[str, set[str]]) -> None:
    """After load (review V-B #9): the first BASKET_SIZE known entries and
    every unknown one, in order."""
    kept, out = 0, []
    for entry in state.basket:
        if entry["id"] in known.get(entry["world"], ()):
            if kept >= R.BASKET_SIZE:
                continue
            kept += 1
        out.append(entry)
    state.basket = out


def add_find(
    state: PetState,
    now: float,
    day: str,
    world: str,
    find_id: str,
    known: dict[str, set[str]],
    left_by: str | None = None,
) -> bool:
    """A find joins the collection at once, tapped or not (review V-B #1), and
    waits in the basket if it has room (known entries of every world count).
    Its basket entry keeps whether it was new then, and the day it came
    (daily-variety 3: the card's afternoon beat counts today's). Every find,
    basket or not, is a dream seed (daily-variety 6), the latest only, so a
    day of finds doesn't crowd out the day's other moments. True if it went in
    the basket; else it went straight to the collection, unseen (R1)."""
    page = state.collection.setdefault(world, {"visitors": {}, "finds": {}})
    met = page.setdefault("finds", {})
    new = find_id not in met
    met.setdefault(find_id, day)
    week_mark(state, day, "find", find_id)  # the day's first, for its evening note
    state.dream_seeds = [s for s in state.dream_seeds if s.get("kind") != "find"]
    dream_seed(state, {"kind": "find", "id": find_id, "world": world}, now)
    if len(basket_known(state, known)) >= R.BASKET_SIZE:
        return False
    entry: dict[str, Any] = {"id": find_id, "world": world, "new": new, "day": day}
    if left_by is not None:
        entry["from"] = left_by
    state.basket.append(entry)
    return True


def pick_find(
    state: PetState,
    world: str,
    finds: list[dict[str, Any]],
    flags: dict[str, bool | None],
    rng: random.Random,
) -> dict[str, Any] | None:
    """A find from the world's list, weighted by tier and condition; one
    already in the collection counts half. Never a gift-only find."""
    met = state.collection.get(world, {}).get("finds", {})
    pool = [
        (f, w * (R.FIND_MET_WEIGHT if f["id"] in met else 1.0))
        for f in finds
        if not f.get("gift_only") and (w := find_weight(f, flags)) > 0
    ]
    if not pool:
        return None
    return rng.choices([f for f, _ in pool], [w for _, w in pool])[0]


def roll_find(
    state: PetState,
    now: float,
    day: str,
    world: str,
    finds: list[dict[str, Any]],
    flags: dict[str, bool | None],
    known: dict[str, set[str]],
    rng: random.Random,
) -> list[Event]:
    """The find clock (§2, review V-B #5 and #8). Called on the tick, outside
    advance, so nothing is caught up. While the pet can't roll the clock is
    paused: next_find_at is left as it is. With none set, the next roll is
    scheduled 3-5 h on. Once it is due, one roll (never more, however long
    it was due) and the next is scheduled. A find that goes in the basket
    is a `found` moment; one with no room goes to the collection alone."""
    if not finds or not can_find(state, world):
        return []
    if (
        state.next_find_at is not None
        and state.next_find_at - now > R.FIND_EVERY_HOURS[1] * 3600
    ):
        # Further ahead than any gap: the clock went back (an RTC ahead before
        # NTP, a restored snapshot). Scheduled again from now, no roll (V-B
        # audit #2), rather than no finds until the wall clock catches up.
        state.next_find_at = None
    if state.next_find_at is not None and now < state.next_find_at:
        return []
    due = state.next_find_at is not None
    state.next_find_at = now + rng.uniform(*R.FIND_EVERY_HOURS) * 3600
    if not due or rng.random() >= R.FIND_CHANCE:
        return []
    find = pick_find(state, world, finds, flags, rng)
    if find is None or not add_find(state, now, day, world, find["id"], known):
        return []
    return [{"type": "found", "id": find["id"], "world": world}]


def leave_find(
    state: PetState,
    now: float,
    visit: dict[str, Any] | None,
    visitors: list[dict[str, Any]],
    finds: list[dict[str, Any]],
    known: dict[str, set[str]],
    rng: random.Random,
) -> None:
    """A credited visitor leaves a find (§1): its own `leaves` find, else one
    of the world's plain commons (weight 10, no condition). In the basket
    with `from`, or straight to the collection when it is full."""
    if not visit or not visit.get("id"):
        return
    world = visit["world"]
    guest = next((v for v in visitors if v["id"] == visit["id"]), {})
    usable = {f["id"]: f for f in finds if not f.get("gift_only")}
    leaves = guest.get("leaves")
    if leaves not in usable:
        commons = [
            f["id"]
            for f in usable.values()
            if f["weight"] >= 10 and f.get("when") is None
        ]
        if not commons:
            return
        leaves = rng.choice(commons)
    add_find(state, now, visit["day"], world, leaves, known, left_by=visit["id"])


def collect_basket(state: PetState, known: dict[str, set[str]]) -> list[dict[str, Any]]:
    """The tap (§3): the known finds waiting, in order, as {id, world, new,
    from?}, taken out of the basket; unknown entries stay (review V-B #9).
    Pure, no await: two taps get the finds and then []."""
    taken = basket_known(state, known)
    state.basket = [e for e in state.basket if e["id"] not in known.get(e["world"], ())]
    return [{k: e[k] for k in ("id", "world", "new", "from") if k in e} for e in taken]


def gift_weight(weight: float) -> float:
    """A find's basket weight as a gift: commons as they are, every rarer one
    doubled (so retuned weights such as 3, 5 or 6 are doubled too)."""
    return weight if weight >= R.GIFT_COMMON_WEIGHT else weight * R.GIFT_RARE_FACTOR


def pick_gift(
    bond: dict[str, Any],
    finds: list[dict[str, Any]],
    flags: dict[str, bool | None],
    rng: random.Random,
) -> dict[str, Any] | None:
    """What the pet sets aside for one person (plan visitors v2 §5, V-E
    review #9). First the world's gift-only find (never the birthday
    keepsake: birthday_present gives that), 1 in GIFT_ONLY_CHANCE,
    only while this person hasn't had it. Otherwise the world's other finds
    by tier and condition (`find_weight`, with the R5 fallback), the rarer
    tiers doubled (below GIFT_COMMON_WEIGHT, x GIFT_RARE_FACTOR), and one this person was already given
    at GIFT_HAD_WEIGHT. The house's collection plays no part (no x0.5)."""
    had = set(bond.get("gifts", ()))
    only = [
        f
        for f in finds
        if f.get("gift_only") and not f.get("birthday") and f["id"] not in had
    ]
    if only and rng.random() < R.GIFT_ONLY_CHANCE:
        return only[0]
    pool = []
    for f in finds:
        if f.get("gift_only"):
            continue
        tier = gift_weight(f["weight"])
        w = find_weight({**f, "weight": tier}, flags)
        if w > 0:
            pool.append((f, w * (R.GIFT_HAD_WEIGHT if f["id"] in had else 1.0)))
    if not pool:
        return None
    return rng.choices([f for f, _ in pool], [w for _, w in pool])[0]


def _next_gift(now: float, rng: random.Random) -> float:
    return now + rng.uniform(*R.GIFT_EVERY_DAYS) * 86400


def gift_tick(
    state: PetState,
    now: float,
    world: str,
    finds: list[dict[str, Any]],
    flags: dict[str, bool | None],
    rng: random.Random,
) -> bool:
    """Each friend's gift clock (plan visitors v2 §5, V-E review #8). On the
    tick, outside advance, on the wall clock in every stage but the egg (a
    nap, the night and away don't pause it: a gift just waits). Per bond at
    BOND_FRIEND_LEVEL or more, never ranked: while a gift waits the clock is
    left alone (it starts again on the take); none set, or further ahead
    than any gap (the clock went back), schedules one with no gift, so an
    upgrade or reaching the level brings no burst; once due, one gift, never
    caught up. Fires nothing, ever. True if a bond changed (save it)."""
    if not finds or life_stage(state) == "egg":
        return False
    changed = False
    for _user, bond in sorted(state.bonds.items()):
        if bond_level(bond["points"]) < R.BOND_FRIEND_LEVEL or "gift" in bond:
            continue
        due = bond.get("next_gift_at")
        if due is None or due - now > R.GIFT_EVERY_DAYS[1] * 86400:
            bond["next_gift_at"] = _next_gift(now, rng)
            changed = True
            continue
        if now < due:
            continue
        find = pick_gift(bond, finds, flags, rng)
        if find is None:
            bond["next_gift_at"] = _next_gift(now, rng)
        else:
            bond["gift"] = {"id": find["id"], "world": world}
        changed = True
    return changed


def birthday_present(
    state: PetState,
    user: str,
    birthday: str | None,
    today: str,
    world: str,
    finds: list[dict[str, Any]],
    flags: dict[str, bool | None],
    rng: random.Random,
) -> bool:
    """A present on the person's birthday (birthday plan 8.3), by the
    server's local date (birthday_today, so 29 February's is the 28th in
    common years), once a server year (`present_year`). A gift already
    waiting is the present; else the world's gift-only find they don't have
    yet, else pick_gift. First, though, the world's birthday keepsake
    (`birthday`, plan 8.4) while they don't have it, even over a gift that
    waits: that one is dropped, not queued (it was a random pick, and a
    gift-only find they don't have stays in pick_gift's pool), and the gift
    clock brings the next one as usual once the crown is taken. No bond level or gift
    clock; a bond is read, never created; never an egg. Taken as any gift
    (take_gift). True if the bond changed (save it)."""
    bond = state.bonds.get(user)
    if bond is None or not finds or life_stage(state) == "egg":
        return False
    year = today[:4]
    if bond.get("present_year") == year or not birthday_today(birthday, today):
        return False
    had = set(bond.get("gifts", ()))
    keepsake = next(
        (f for f in finds if f.get("birthday") and f["id"] not in had), None
    )
    if keepsake is not None:
        bond["gift"] = {"id": keepsake["id"], "world": world}
    elif "gift" not in bond:
        only = [
            f
            for f in finds
            if f.get("gift_only") and not f.get("birthday") and f["id"] not in had
        ]
        find = only[0] if only else pick_gift(bond, finds, flags, rng)
        if find is None:
            return False  # nothing to give yet: a later tick that day tries again (Luna, 8.3)
        bond["gift"] = {"id": find["id"], "world": world}
    bond["present_year"] = year
    bond.pop("present_reveal", None)
    return True


def known_gift(bond: dict[str, Any] | None, known: dict[str, set[str]]) -> Any:
    """A bond's waiting gift as {id, world}, if some world knows it; else
    None (an unknown id is a later version's: kept, never shown, review #14)."""
    gift = bond.get("gift") if bond else None
    if gift is None or gift["id"] not in known.get(gift["world"], ()):
        return None
    return {"id": gift["id"], "world": gift["world"]}


def take_gift(
    state: PetState,
    user: str,
    now: float,
    known: dict[str, set[str]],
    rng: random.Random,
) -> dict[str, Any] | None:
    """The person's own look takes their gift (§5): read and clear with no
    await, so a second screen gets None. Its id joins their `gifts` (once,
    ids only, R6) and their clock starts again. Never the house collection
    (R3), no bond points (Q7), no event. A bond is read, never created; an
    unknown gift stays where it is."""
    bond = state.bonds.get(user)
    gift = known_gift(bond, known)
    if gift is None:
        return None
    assert bond is not None
    del bond["gift"]
    gifts = bond.setdefault("gifts", [])
    if gift["id"] not in gifts:
        gifts.append(gift["id"])
    bond["next_gift_at"] = _next_gift(now, rng)
    return gift


def grant_wish(
    state: PetState, trigger: str, now: float, today: str, hour: int, by: str | None
) -> list[Event]:
    """Something happened that may be today's wish: grant it, once."""
    wish = state.wish
    if not wish or wish.get("granted") or wish.get("day") != today:
        return []
    if wish.get("kind") != trigger:
        return []
    if trigger == "snack" and hour < R.WISH_SNACK_AFTER_HOUR:
        return []  # "a snack after lunch"
    if trigger == "say_hi" and hour < R.WISH_SAY_HI_AFTER_HOUR:
        return []  # "come say hi this afternoon"
    wish.update(granted=True, at=now, by=by)
    state.happiness = _clamp(state.happiness + R.WISH_HAPPINESS)
    return [{"type": "wish_granted", "kind": trigger}]


def pick_dream(state: PetState, user: str, pick: str, now: float) -> None:
    """Someone chose what the pet dreams about tonight (their latest choice)."""
    state.dream_picks = [p for p in state.dream_picks if p["user"] != user]
    state.dream_picks.append({"user": user, "pick": pick, "at": now})


def dream_seed(state: PetState, seed: dict[str, Any], now: float) -> None:
    """Remember a moment of the day the pet might dream about tonight."""
    state.dream_seeds.append({**seed, "at": now})
    del state.dream_seeds[: -R.DREAM_SEEDS_KEPT]


# Plain dreams for a morning with nothing to dream about (fresh-moment 6), each a
# line in the card's DREAMS. A plain list: any length turns.
PLAIN_DREAMS = (
    "flying",
    "clouds",
    "feast",
    "swim_fish",
    "acorn",
    "tall",
    "stars_sang",
    "blanket",
    "secret_door",
    "leaf_ride",
    "bubbles",
    "birds_talk",
    "tiny_boat",
    "pillow_hill",
    "moon_dance",
    "pie",
    "rainbow_slide",
    "candy_clouds",
    "tiny_hat",
    "giant_sock",
    "parade",
    "juggling",
    "pink_sky",
    "big_puddle",
    "sing_along",
    "bean",
    "cake_house",
    "jelly",
    "lantern",
    "whistle",
)


def plain_dream(pet_id: str, today: str) -> str:
    """Today's plain dream for this pet: each cycle of len(PLAIN_DREAMS) days walks
    the list in its own shuffled order, so no kind comes twice in a cycle and two
    pets don't keep step. The order is seeded by a fixed hash of the pet (crc32,
    the same after a restart: hash() is salted per process) and the cycle; a
    cycle's first never repeats the last one's last. Nothing is saved."""
    n = len(PLAIN_DREAMS)
    key = zlib.crc32(f"dream|{pet_id}".encode())
    cycle, pos = divmod(date.fromisoformat(today).toordinal() + key % n, n)

    def order(c: int) -> list[str]:
        kinds = list(PLAIN_DREAMS)
        random.Random(key ^ c).shuffle(kinds)
        return kinds

    kinds = order(cycle)
    if n > 1 and kinds[0] == order(cycle - 1)[-1]:
        kinds[0], kinds[1] = (
            kinds[1],
            kinds[0],
        )  # not the same dream two mornings running
    return kinds[pos]


def find_dream_day(pet_id: str, today: str) -> bool:
    """A morning a find seed is dreamed (daily-variety 6): one in
    FIND_DREAM_EVERY_DAYS, never two running, offset per pet by a fixed hash
    (crc32: hash() is salted per process)."""
    key = zlib.crc32(f"finddream|{pet_id}".encode())
    return (date.fromisoformat(today).toordinal() + key) % R.FIND_DREAM_EVERY_DAYS == 0


def dream_on_waking(
    state: PetState, now: float, today: str, rng: random.Random, pet_id: str = ""
) -> list[Event]:
    """In the morning, the pet dreamed of one of yesterday's moments (or, with
    none, of something plain: plain_dream). The seeds are used up either way.
    A find seed is dreamed only on a find_dream_day, over every other seed (a
    picked dream still wins), with that morning's plain dream as the card's
    fallback; on other days it is as if there were none."""
    fresh = [s for s in state.dream_seeds if now - s["at"] < R.DREAM_SEED_HOURS * 3600]
    state.dream_seeds = []
    finds = [s for s in fresh if s.get("kind") == "find"]
    fresh = [s for s in fresh if s.get("kind") != "find"]
    picks = [p for p in state.dream_picks if now - p["at"] < R.DREAM_PICK_HOURS * 3600]
    state.dream_picks = []
    if picks:
        # Someone asked for this dream (one of them, if several did).
        chosen = rng.choice(picks)
        state.dream = {
            "kind": "picked",
            "pick": chosen["pick"],
            "user": chosen["user"],
            "day": today,
        }
        week_mark(state, today, "dream", "picked")  # the strip's ✦ (E14)
        return [{"type": "dreamed", "kind": "picked"}]
    if finds and find_dream_day(pet_id, today):
        seed = rng.choice(finds)
        state.dream = {k: v for k, v in seed.items() if k != "at"} | {
            "plain": plain_dream(pet_id, today),
            "day": today,
        }
    elif fresh:
        # A visitor's dream only when nothing else happened (top10 6d).
        seed = rng.choice([s for s in fresh if s.get("kind") != "visitor"] or fresh)
        state.dream = {k: v for k, v in seed.items() if k != "at"} | {"day": today}
    elif rng.random() < R.DREAM_PLAIN_CHANCE:
        state.dream = {"kind": plain_dream(pet_id, today), "day": today}
    else:
        return []
    week_mark(state, today, "dream", state.dream["kind"])  # the strip's ✦ (E14)
    # The event says only what kind: the title, the pick and who asked stay in
    # state.dream (the channel's house.dream, the card's first look).
    return [{"type": "dreamed", "kind": state.dream["kind"]}]


# --- Bonds: the pet knows each person, separately ------------------------------

# What a person did, and the bond points it earns. Care and games share a daily
# limit per person, so a run of praise doesn't buy a bond.
BOND_POINTS = {
    "visit": R.BOND_VISIT_POINTS,  # once a day
    "care": R.BOND_CARE_POINTS,
    "game": R.BOND_GAME_POINTS,
    "wish": R.BOND_WISH_POINTS,  # granted their wish (once a day anyway)
}
BOND_DAILY_KINDS = ("care", "game")
# What the pet may call someone once they're close (BOND_NICKNAME_LEVEL).
NICKNAMES = (
    "sunbeam",
    "buddy",
    "sprout",
    "bean",
    "pebble",
    "honeybee",
    "button",
    "starlight",
    "pumpkin",
    "pal",
)


def bond_level(points: int) -> int:
    """1-10, slow at the top (rates.BOND_LEVELS)."""
    return sum(1 for need in R.BOND_LEVELS if points >= need)


def bond_of(state: PetState, user: str) -> dict[str, Any]:
    """One person's bond, created on first use."""
    return state.bonds.setdefault(user, {"points": 0})


def pet_birthday(hatched_on: str | None, today: str) -> dict[str, int] | None:
    """Its birthday, if today is one: monthly in its first year ({"months": n}),
    then yearly ({"years": n}); the 31st falls on a short month's last day."""
    months = friends_for(hatched_on, today)
    if not months:
        return None
    if months < 12:
        return {"months": months}
    return {"years": months // 12} if months % 12 == 0 else None


def valid_birthday(value: str) -> bool:
    """A real month and day, "MM-DD" (29 February too)."""
    if len(value) != 5 or value[2] != "-" or not (value[:2] + value[3:]).isdigit():
        return False
    try:
        date(2000, int(value[:2]), int(value[3:]))  # 2000: a leap year
    except ValueError:
        return False
    return True


def birthday_today(birthday: str | None, today: str) -> bool:
    """Whether a "MM-DD" birthday is today; 29 February is the 28th in
    other years."""
    if not birthday or not valid_birthday(birthday):
        return False
    day = date.fromisoformat(today)
    if birthday == "02-29" and not calendar.isleap(day.year):
        return today[5:] == "02-28"
    return today[5:] == birthday


def _birthday_on(birthday: str, year: int) -> date:
    """The day a "MM-DD" birthday falls in a year (29 Feb: the 28th in common years)."""
    if birthday == "02-29" and not calendar.isleap(year):
        return date(year, 2, 28)
    return date(year, int(birthday[:2]), int(birthday[3:]))


def birthday_next(birthday: str | None, today: str) -> date | None:
    """The next occurrence of a "MM-DD" birthday, today included."""
    if not birthday or not valid_birthday(birthday):
        return None
    day = date.fromisoformat(today)
    this = _birthday_on(birthday, day.year)
    return this if this >= day else _birthday_on(birthday, day.year + 1)


def birthday_in(birthday: str | None, today: str) -> int | None:
    """Days to a "MM-DD" birthday, 0-5 (0 = today), else None. Follows
    birthday_today for 29 February; counts over a year end."""
    nxt = birthday_next(birthday, today)
    if nxt is None:
        return None
    days = (nxt - date.fromisoformat(today)).days
    return days if days <= BIRTHDAY_SOON_DAYS else None


BIRTHDAY_SOON_DAYS = 5  # how far ahead the countdown starts


def birthday_after(birthday: str | None, today: str) -> str | None:
    """The year of a "MM-DD" birthday if today is the day after it, else None:
    yesterday by birthday_today (so 29 February's day after is 1 March in every
    year), and a 31 December birthday's (1 January) is the year before's."""
    yesterday = date.fromisoformat(today) - timedelta(days=1)
    if birthday_today(birthday, yesterday.isoformat()):
        return str(yesterday.year)
    return None


def friends_for(since: str | None, today: str) -> int | None:
    """Whole months since they first met, if today is the day ("we've been
    friends for a month!"); the 31st falls on a short month's last day."""
    if not since:
        return None
    first, now = date.fromisoformat(since), date.fromisoformat(today)
    months = (now.year - first.year) * 12 + now.month - first.month
    if months < 1:
        return None
    next_month = date(now.year + now.month // 12, now.month % 12 + 1, 1)
    last_day = (next_month - timedelta(days=1)).day
    return months if now.day == min(first.day, last_day) else None


# A best friend's photo: what the pet was like the day it was taken.
PHOTO_FIELDS = ("name", "species", "stage", "on")
PHOTO_STAGES = ("teen", "adult")  # not a baby that inherited a close bond


def take_photo(state: PetState, user: str, today: str) -> bool:
    """At bond level 10, once per generation, the pet makes its best friend a
    photo of itself (teen or older). Only the snapshot; the card draws it."""
    bond = state.bonds.get(user)
    if (
        not bond
        or bond_level(bond["points"]) < R.BOND_PHOTO_LEVEL
        or life_stage(state) not in PHOTO_STAGES
        or not state.species
    ):
        return False
    photos = bond.setdefault("photos", {})
    if str(state.generation) in photos:
        return False
    photos[str(state.generation)] = {
        "name": state.name,
        "species": state.species,
        "stage": life_stage(state),
        "traits": list(state.traits[: R.TRAIT_CAP]),
        "on": today,
    }
    return True


def _photos(value: Any) -> dict[str, dict[str, Any]]:
    """A bond's photos as loaded: damaged ones are dropped, the bond kept."""
    if not isinstance(value, dict):
        return {}
    out = {}
    for gen, photo in value.items():
        if (
            not isinstance(gen, str)
            or not (gen.isdecimal() and str(int(gen)) == gen)
            or not isinstance(photo, dict)
            or not all(isinstance(photo.get(k), str) for k in PHOTO_FIELDS)
        ):
            continue
        traits = photo.get("traits")
        out[gen] = {
            **{k: photo[k] for k in PHOTO_FIELDS},
            "traits": [t for t in traits if isinstance(t, str)][: R.TRAIT_CAP]
            if isinstance(traits, list)
            else [],
        }
    return out


def deed_key(deed: dict[str, Any]) -> str:
    """A deed's own key: one a day per kind and thing."""
    return f"{deed['day']}|{deed['kind']}|{deed.get('what', '')}"


def _live_deeds(deeds: list[dict[str, Any]], today: str) -> list[dict[str, Any]]:
    """The deeds still worth keeping: a said one for DEED_KEEP_DAYS, an unsaid
    one while it may still be said (DEED_WAIT_DAYS)."""
    now = date.fromisoformat(today)
    out = []
    for deed in deeds:
        said = deed.get("said")
        age = (now - date.fromisoformat(said or deed["day"])).days
        if age <= (R.DEED_KEEP_DAYS if said else R.DEED_WAIT_DAYS):
            out.append(deed)
    return out


def add_deed(
    state: PetState,
    user: str,
    kind: str,
    now: float,
    today: str,
    what: str | None = None,
) -> bool:
    """Something this person did that the pet will say back to them later (plan
    deeds, "The record"). One a day per kind and thing: a second is the same
    deed; a kind in DEED_GAP_DAYS is kept only that long after its last. Never
    for an automation or the sitter: the caller has a person."""
    bond = bond_of(state, user)
    deeds = _live_deeds(bond.get("deeds") or [], today)
    deed: dict[str, Any] = {"day": today, "at": now, "kind": kind}
    if what:
        deed["what"] = what
    added = all(deed_key(d) != deed_key(deed) for d in deeds)
    if added and (gap := R.DEED_GAP_DAYS.get(kind)):
        day = date.fromisoformat(today)
        added = all(
            (day - date.fromisoformat(d["day"])).days >= gap
            for d in deeds
            if d["kind"] == kind and d.get("what") == deed.get("what")
        )
    if added:
        deeds.append(deed)
    bond["deeds"] = deeds[-R.DEEDS_CAP :]
    return added


def _bond_is_new(bond: dict[str, Any]) -> bool:
    """A bond with no past: no first day, no points, no games. One with a past
    and no first day is from before that day was kept."""
    return "since" not in bond and not bond["points"] and not bond.get("games")


def first_time(state: PetState, user: str, thing: str, today: str) -> bool:
    """Whether this is the first time this person did the thing with this
    generation of the pet (plan deeds, `first`), and it is marked either way.
    Only what the record proves: a bond older than the record (no `firsts`) has,
    for the generation it is found in, done everything already ("<gen>|*"), so
    a long-standing household is not told "our first" about an old habit. An
    earlier generation's marks go: only this one's are read."""
    bond = bond_of(state, user)
    gen = str(state.generation)
    firsts = bond.get("firsts")
    if not isinstance(firsts, dict):
        firsts = {} if _bond_is_new(bond) else {f"{gen}|*": today}
    firsts = {k: day for k, day in firsts.items() if k.split("|")[0] == gen}
    bond["firsts"] = firsts
    if f"{gen}|*" in firsts or f"{gen}|{thing}" in firsts:
        return False
    firsts[f"{gen}|{thing}"] = today
    return True


def run_step(state: PetState, user: str, kind: str, today: str) -> int | None:
    """One more day of a run (the plan's D5): this person did the thing today. The
    run's length when today is new to it (1 after a gap: a run that ended starts
    over, quietly), None when today was already counted."""
    runs = bond_of(state, user).setdefault("runs", {})
    run = runs.get(kind) or {}
    if run.get("day") == today:
        return None
    yesterday = (date.fromisoformat(today) - timedelta(days=1)).isoformat()
    n = run.get("n", 0) + 1 if run.get("day") == yesterday else 1
    runs[kind] = {"n": n, "day": today}
    return n


def day_part(hour: int) -> str:
    """The part of the day an hour falls in (DAY_PARTS)."""
    part = "night"
    for start, name in _PART_FROM:
        if hour >= start:
            part = name
    return part


def usual_part(looks: list[list[str]]) -> str | None:
    """The part of the day most of this person's looks fall in, or None: only
    with RITUAL_LOOK_DAYS days of looks, RITUAL_PART_SHARE of them in one part."""
    if len(looks) < R.RITUAL_LOOK_DAYS:
        return None
    parts = [part for _, part in looks[-R.RITUAL_LOOK_DAYS :]]
    for part in DAY_PARTS:
        if parts.count(part) >= R.RITUAL_PART_SHARE:
            return part
    return None


def look_ritual(
    state: PetState, user: str, today: str, hour: int
) -> dict[str, Any] | None:
    """A person's first counted look of the day, kept as its part of the day (the
    last RITUAL_LOOK_DAYS days with one), and what the pet may say about it: a
    look in their usual part ({"ritual": "part", "part": ...}, at most every
    RITUAL_PART_EVERY_DAYS) or one in an earlier part of the day ({"ritual":
    "early"}, at most every RITUAL_EARLY_EVERY_DAYS; never for a look in the
    night). Nothing for a late look or a missing one. `ritual_said` marks it."""
    bond = bond_of(state, user)
    looks = bond.setdefault("looks", [])
    if looks and looks[-1][0] == today:
        return None
    usual = usual_part(looks)
    part = day_part(hour)
    looks.append([today, part])
    del looks[: -R.RITUAL_LOOK_DAYS]
    if usual is None:
        return None

    def due(key: str, every: int) -> bool:
        last = bond.get(key)
        day = date.fromisoformat(today)
        return not last or (day - date.fromisoformat(last)).days >= every

    if part == usual:
        if due("part_said", R.RITUAL_PART_EVERY_DAYS):
            return {"ritual": "part", "part": part}
    elif (
        part != "night"
        and usual != "night"
        and DAY_PARTS.index(part) < DAY_PARTS.index(usual)
        and due("early_said", R.RITUAL_EARLY_EVERY_DAYS)
    ):
        return {"ritual": "early"}
    return None


def ritual_said(bond: dict[str, Any], ritual: str, today: str) -> None:
    """The line about a usual part of the day was said today."""
    bond["early_said" if ritual == "early" else "part_said"] = today


def deed_due(
    bond: dict[str, Any], today: str, now: float | None = None
) -> dict[str, Any] | None:
    """The deed to say at this look, or None: unsaid, done on an earlier day
    (or, with `now`, today and at least DEED_LATER_HOURS ago: the live
    reaction was the moment's own) and not too long ago, the rarest kind first
    (DEED_KINDS), then the newest. At most DEEDS_PER_DAY a day. Reads only: a
    deed too old to say is dropped at the next write."""
    deeds = _live_deeds(bond.get("deeds") or [], today)
    if sum(d.get("said") == today for d in deeds) >= R.DEEDS_PER_DAY:
        return None
    later = None if now is None else now - R.DEED_LATER_HOURS * 3600
    due = [
        d
        for d in deeds
        if not d.get("said")
        and d["kind"] in DEED_KINDS
        and (
            d["day"] < today
            or (d["day"] == today and later is not None and d["at"] <= later)
        )
    ]
    if not due:
        return None
    return min(due, key=lambda d: (DEED_KINDS.index(d["kind"]), -d["at"]))


def deed_note(deed: dict[str, Any], today: str) -> dict[str, Any]:
    """A deed's note for the card: its kind, the thing, and whether it was
    today, yesterday or longer ago ("the other day"). Never a date."""
    ago = (date.fromisoformat(today) - date.fromisoformat(deed["day"])).days
    note = {"kind": "deed", "deed": deed["kind"]}
    note["when"] = ("today", "yesterday")[ago] if ago in (0, 1) else "other"
    if deed.get("what"):
        note["what"] = deed["what"]
    return note


def deed_said(bond: dict[str, Any], key: str, today: str) -> None:
    """Its line went to the card: said once."""
    for deed in bond.get("deeds") or []:
        if deed_key(deed) == key:
            deed["said"] = today


def game_record(state: PetState, user: str, game: str, wins: int) -> list[Event]:
    """Each person's best at each game; beating it is worth a word to them."""
    best = bond_of(state, user).setdefault("best", {})
    before = best.get(game)
    best[game] = max(wins, before or 0)
    if before is None or wins <= before:
        return []  # the first game only sets the mark
    return [{"type": "bond_record", "user": user, "game": game, "wins": wins}]


def add_bond(
    state: PetState,
    user: str,
    kind: str,
    today: str,
    rng: random.Random,
    game: str | None = None,
) -> list[Event]:
    """Bond points for one person; they never go down. A new level may unlock
    something for that person: a nickname, a favourite game of theirs."""
    bond = bond_of(state, user)
    if _bond_is_new(bond):
        bond.setdefault("firsts", {})  # its firsts are known (first_time)
    bond.setdefault("since", today)  # the day they first met
    if bond.get("day") != today:
        bond.update(day=today, today=0, visited=False)
    if kind == "game" and game:
        games = bond.setdefault("games", {})
        games[game] = games.get(game, 0) + 1
    points = BOND_POINTS[kind]
    if kind == "visit":
        if bond["visited"]:
            return []
        bond["visited"] = True
    elif kind in BOND_DAILY_KINDS:
        points = min(points, R.BOND_DAILY_LIMIT - bond["today"])
        if points <= 0:
            return []
        bond["today"] += points
    before = bond_level(bond["points"])
    bond["points"] += points
    level = bond_level(bond["points"])
    if level == before:
        return []
    event: Event = {"type": "bond_up", "user": user, "level": level}
    if level >= R.BOND_NICKNAME_LEVEL and not bond.get("nickname"):
        taken = {b.get("nickname") for b in state.bonds.values()}
        bond["nickname"] = rng.choice(
            [n for n in NICKNAMES if n not in taken] or list(NICKNAMES)
        )
        event["nickname"] = bond["nickname"]
    if level >= R.BOND_FAVOURITE_LEVEL and not bond.get("favourite"):
        # The game they've played most together, or one it just likes.
        played = bond.get("games") or {}
        known = [g for g in (*GAMES, "hop", "crate-push") if played.get(g)]
        bond["favourite"] = (
            max(known, key=lambda g: played[g]) if known else rng.choice(list(GAMES))
        )
        event["favourite"] = bond["favourite"]
    return [event]


def favourite_game(state: PetState, user: str, game: str, today: str) -> list[Event]:
    """They finished the pet's favourite game with them: it says so, once a day
    (flavour only; a bond never changes the stats)."""
    bond = state.bonds.get(user, {})
    if bond.get("favourite") != game or bond.get("favourite_said") == today:
        return []
    bond["favourite_said"] = today
    return [{"type": "bond_favourite", "user": user, "game": game}]


# --- Its favourite snack --------------------------------------------------------


def pick_favourite(state: PetState, likes: list[str], rng: random.Random) -> bool:
    """Once it has hatched, it picks a favourite snack from its creature's likes,
    for good. Whether it picked one now."""
    if "snack" in state.favourites or not likes or life_stage(state) == "egg":
        return False
    state.favourites["snack"] = rng.choice(likes)
    return True


def favourite_snack(
    state: PetState, today: str, rng: random.Random, own_food: bool = False
) -> list[Event]:
    """Now and then a snack is its favourite: it says so, at most once a day.
    Not at a stage with food of its own (a moth)."""
    food = state.favourites.get("snack")
    if not food or own_food or state.favourite_said == today:
        return []
    if rng.random() >= R.FAVOURITE_SNACK_CHANCE:
        return []
    state.favourite_said = today
    return [{"type": "favourite_snack", "food": food}]


# --- Chores -------------------------------------------------------------------


def chores_done(state: PetState, count: int, now: float) -> int:
    """Someone finished to-do items: earn treats, up to the daily limit.

    They wait until the pet is awake and home (see _give_treats). Returns how
    many were earned.
    """
    day = 24 * 3600
    state.chore_treats = [t for t in state.chore_treats if now - t < day]
    earned = max(0, min(count, R.CHORE_TREATS_PER_DAY - len(state.chore_treats)))
    state.chore_treats += [now] * earned
    state.treats_waiting = min(state.treats_waiting + earned, R.CHORE_TREATS_WAITING)
    return earned


def give_treats(state: PetState, now: float) -> list[Event]:
    """Hand over waiting chore treats now, if the pet can take them (awake
    and not resting; with the sitter too, plan sitter §3.4)."""
    events: list[Event] = []
    # Resting banks them: they arrive after it wakes (plan §3.2, S5).
    if not state.resting and life_stage(state) != "egg":
        _give_treats(state, now, events)
    return events


def _give_treats(state: PetState, t: float, events: list[Event]) -> None:
    if state.asleep or not state.treats_waiting:
        return
    for _ in range(state.treats_waiting):
        state.hunger = _clamp(state.hunger + R.CHORE_TREAT_HUNGER)
        state.happiness = _clamp(
            state.happiness
            + R.CHORE_TREAT_HAPPINESS
            + R.HELPER_TREAT_HAPPINESS * _scale(state, "helper")
        )
        state.trait_hours["chores"] = state.trait_hours.get("chores", 0.0) + 1
        state.weight = _clamp(state.weight + R.WEIGHT_CHORE_TREAT)
        _log(state, {"at": t, "action": "chore_treat", "by": None, "result": OK})
        events.append({"type": "chore_treat"})
    state.treats_waiting = 0
    state.last_excite = t
    _resolve_call(state, t, events)  # passive: a happiness call stays open


def _resolve_call(
    state: PetState, now: float, events: list[Event], raised: bool = False
) -> None:
    """Close the open call if a care action answered it. A happiness call
    needs the action to have raised happiness to the call level."""
    call = state.call
    if call is None:
        return
    if call.reason == "happiness":
        answered = raised and state.happiness >= R.CALL_THRESHOLDS["happiness"][0]
    else:
        answered = not _call_condition(state, call.reason, now)
    if answered:
        state.call = None
        events.append({"type": "call_answered", "reason": call.reason})


def comfort_call(state: PetState, now: float, call: Call) -> tuple[bool, list[Event]]:
    """Keep a lonely pet company, even when it needs to rest next."""
    if (
        call.deadline <= now
        or state.asleep
        or state.resting
        or state.lights_out
        or state.sick
        or life_stage(state) == "egg"
        or (
            state.call is not call
            and (
                state.call is None
                or state.call.reason not in ("energy", "happiness")
                or state.call.started != now
            )
        )
    ):
        return False, []
    # Reaching only the call threshold would ask again on the next tick.
    # Give the usual play lift and take even a very lonely pet out of the
    # lonely range, without spending energy or granting a game reward.
    _, rearm = R.CALL_THRESHOLDS["happiness"]
    state.happiness = _clamp(max(rearm, state.happiness + R.PLAY_HAPPINESS))
    events: list[Event] = []
    if state.call is call and call.reason == "fake":
        call.reason = "happiness"
    _resolve_call(state, now, events, raised=True)
    return True, events


def set_lights_out(
    state: PetState, on: bool, now: float, settings: Settings
) -> list[Event]:
    """Flip the lights-out switch. The caller advances the pet to now first.

    The switch is the top authority for sleep: on puts the pet to bed (a nap
    outside sleep hours), off wakes it. Waking it during sleep hours costs a
    little happiness.
    """
    events: list[Event] = []
    if on == state.lights_out and on == state.asleep:
        return events
    state.lights_out = on  # with the sitter too: applied at once
    result = _apply_lights(state, now, settings, events)
    if result != OK:
        _log(state, {"at": now, "action": LIGHTS_OUT, "by": None, "result": result})
        events.append({"type": "care", "action": LIGHTS_OUT, "result": result})
    return events


def come_home(state: PetState, now: float, settings: Settings) -> list[Event]:
    """An old save's lights-out flip made while it was away (before the sitter
    came to the house): apply it now, once."""
    events: list[Event] = []
    before, state.lights_before_away = state.lights_before_away, None
    if before is not None and before != state.lights_out:
        _apply_lights(state, now, settings, events)  # a refusal is dropped
    return events


def settle_legacy_lights(
    state: PetState, now: float, settings: Settings, settles: bool
) -> list[Event]:
    """At load: an old save's lights flip made while away is applied once
    (come_home), and a save that is away counts as the sitter arriving (plan
    sitter §3.10): the whine by the option, calls settled on every load; the
    arrival round only for an old save (no sitter_served) or when a slot is
    due, so a reload or restart during a visit is not a free round."""
    events = come_home(state, now, settings)
    if state.away:
        if state.sitter_served == 0.0 or sitter_due(state, now, settings) is not None:
            events += sitter_arrives(state, now, settings, settles)
        else:
            if settles and sitter_settles(state):
                events.append({"type": "call_settled"})
            _sitter_settle_call(state, now, events)
    return events


def _apply_lights(
    state: PetState, now: float, settings: Settings, events: list[Event]
) -> str:
    """Make the pet match state.lights_out; the result code ("ok", or
    "not_sleepy" when a nap was refused, which also puts lights_out back off)."""
    on = state.lights_out
    if life_stage(state) == "egg":
        return OK  # remembered: the hatchling goes straight to sleep
    if on and not state.asleep:
        night = in_sleep_hours(now, settings)
        if (
            not night
            and state.energy >= R.NAP_WAKE_ENERGY
            and minutes_to_bedtime(now, settings) > R.NAP_INTO_NIGHT_MINUTES
        ):
            state.lights_out = False
            return NOT_SLEEPY
        _fall_asleep(state, not in_sleep_hours(now, settings), events, now, settings)
    elif not on and state.asleep:
        night = in_sleep_hours(now, settings)
        if night:
            state.happiness = _clamp(state.happiness + R.WAKE_IN_NIGHT_HAPPINESS)
            state.stayed_up_since = now
        # Woken by hand, by night or in the hour before bedtime: the dark house
        # can't put it straight back to bed for a while.
        state.kept_up_until = now + R.FALL_ASLEEP_ANYWAY_MINUTES * 60
        _wake(state, events, "night" if night else "lights")
    return OK


# --- Mood -------------------------------------------------------------------


def mood(state: PetState, now: float, settings: Settings) -> tuple[str, list[str], str]:
    """Resolve (mood, active flags, short reason) by fixed priority."""
    current, flags, reason, _ = mood_keyed(state, now, settings)
    return current, flags, reason


def real_mood(
    state: PetState, now: float, settings: Settings
) -> tuple[str, list[str], str, str]:
    """mood_keyed() as the card draws a visit: the away flag, never the away
    mood, so the sitter's pet is happy, hungry or sleepy like any (plan sitter
    §5.3). Unmasked: the caller decides who sees it."""
    return mood_keyed(state, now, settings, away_mood=False)


def mood_keyed(
    state: PetState, now: float, settings: Settings, away_mood: bool = True
) -> tuple[str, list[str], str, str]:
    """mood(), plus a key for the reason: which sentence it is, so the card
    can say it in its own words (baby talk) without matching on English.
    call_<reason>, sleepy_drowsy/sleepy_low, the mood, home_<flag> or
    weight_<band>: whichever branch chose the sentence."""
    flags: list[str] = []
    if state.away:
        flags.append("away")
    if state.resting:
        flags.append("resting")  # a flag, never a mood
    if life_stage(state) == "egg":
        flags.append("egg")
    if state.sick:
        flags.append("sick")
    if state.asleep:
        flags.append("asleep")
    if state.call is not None and not state.asleep:
        flags.append("calling")
    if state.hunger < R.HUNGRY_BELOW:
        flags.append("hungry")
    if state.poops:
        flags.append("dirty")
    drowsy = not state.asleep and (
        in_sleep_hours(now, settings)
        or minutes_to_bedtime(now, settings) <= R.DROWSY_BEFORE_BED_MINUTES
    )
    if state.energy < R.SLEEPY_BELOW or drowsy:
        flags.append("sleepy")
    if state.happiness < R.BORED_BELOW:
        flags.append("bored")
    if (band := weight_band(state)) != "healthy":
        flags.append(band)
    home = [f for f in settings.home.flags if f not in flags]
    if now < state.cozy_until:
        home.append("cozy")
    if now < state.cool_until:
        home.append("cool")
    if state.cozy_until > now:
        home = [f for f in home if f not in ("rainy", "chilly", "storm")]  # tucked in
    if state.cool_until > now:
        home = [f for f in home if f != "warm"]
    if not state.asleep:
        flags += [f for f in home if f not in flags]
        if now < state.cozy_until:
            flags.append("wrapped")  # distinguish a blanket from a cozy fireplace
    if now - state.last_excite < R.EXCITED_MINUTES * 60 or EXCITED_FLAGS & set(flags):
        flags.append("excited")
    if COZY_FLAGS & set(flags):
        flags.append("cozy")

    current = next(
        (m for m in MOODS if m in flags and (away_mood or m != "away")), "content"
    )
    reason, key = _reason(state, current, drowsy)
    if current in ("content", "cozy", "excited", "sleepy", "bored") and not (
        now - state.last_excite < R.EXCITED_MINUTES * 60
    ):
        # Say what the house is doing, so the connection is visible.
        effect = HomeEffect(flags=[f for f in flags if f in home])
        if flag := effect.reason_flag():
            reason, key = REASONS[flag], f"home_{flag}"
        # The pet's own body comes before what the house is doing.
        if (band := weight_band(state)) in _WEIGHT_REASONS:
            reason, key = _WEIGHT_REASONS[band], f"weight_{band}"
    return current, flags, reason, key


_WEIGHT_REASONS = {
    "heavy": "feeling a bit round...",
    "light": "could use a proper meal",
}


_CALL_REASONS = {
    "sick": "feeling sick... medicine?",
    "hunger": "tummy rumbling!",
    "dirty": "it's getting stinky in here",
    "energy": "so tired... sleep time?",
    "happiness": "play with me?",
    "fake": "play with me? *grin*",
}

_MOOD_REASONS = {
    "away": "the sitter's here",
    "egg": "*wiggle wiggle*",
    "sick": "feeling sick",
    "asleep": "zzz",
    "hungry": "a little peckish",
    "dirty": "a bit messy in here...",
    "bored": "nothing to do",
    "excited": "that was fun!",
    "cozy": "nice and cozy",
    "content": "all good",
}


def _reason(state: PetState, current: str, drowsy: bool) -> tuple[str, str]:
    """The sentence for the mood, and its key."""
    if current == "calling" and state.call is not None:
        reason = state.call.reason
        if reason == "fake":
            reason = _whine_reason(state)
        if reason is None:
            return _MOOD_REASONS["content"], "content"
        return _CALL_REASONS[reason], f"call_{reason}"
    if current == "sleepy":
        if drowsy:
            return "getting late, eyes drooping", "sleepy_drowsy"
        return "running low on energy", "sleepy_low"
    return _MOOD_REASONS.get(current, ""), current
