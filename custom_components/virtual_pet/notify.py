"""Phone notifications, opt-in per Home Assistant user.

Each user turns them on for a pet from the card (service virtual_pet.notify_me).
They go to that user's phones through the Home Assistant app (mobile_app).
The welcome when a pet is added goes to the sidebar, and to the phones of people
who get another pet's notifications.
Messages never name anyone; a person's own phones may get the nickname the pet
gave them.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Coroutine
from dataclasses import dataclass, field
from datetime import date, timedelta
import math
import re
from typing import Any
import zlib

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util, slugify

from . import rates as R
from .const import DOMAIN, FRONTEND_URL, LOGGER

# A call in the pet's own words (its name is the notification's title, so the
# words are its own, in the first person, as on the card). One phrasing a day per
# pet and reason (call_line), so an alert reads the same all day and differently
# over a week. Each ends in ".", "!" or "?" (to_friend puts the nickname before
# it; a trailing-off "..." keeps its dots after the nickname). {food} is its
# kind's own food word, {sound} its kind's sound (a baby or child says it first).
CALLS = {
    "hunger": (
        "I'm hungry!",
        "{sound}! my tummy's rumbling!",
        "could I have some {food}?",
    ),
    "happiness": (
        "play with me?",
        "I'm up for a game!",
        "{sound}! I'd love some playtime!",
    ),
    "energy": (
        "so sleepy. lights out?",
        "*yawns* lights out?",
        "I'm drowsy. lights out?",
    ),
    "dirty": (
        "I need a clean-up!",
        "{sound}! I could use a wash!",
        "I'm a bit messy. bath time?",
    ),
    "sick": (
        "I feel sick. medicine?",
        "I feel poorly. medicine?",
        "I need some medicine!",
    ),
}
# A baby's or child's calls: simpler, its kind's sound first (the card's baby talk).
YOUNG_CALLS = {
    "hunger": ("{sound}! hungry!", "{sound}! tummy rumbly!", "{food}? {food}!"),
    "happiness": ("{sound}! play play!", "{sound}! play with me?", "play? ♪"),
    "energy": ("{sound}... sleepy...", "*yawn* sleepy...", "night night?"),
    "dirty": ("{sound}! messy!", "messy messy!", "bath time?"),
    "sick": ("{sound}... feel yucky.", "{sound}... not well.", "medicine?"),
}
# A teen's or adult's personality (model.PERSONALITIES, the card's PERSONA): its
# own line for each call, said on about half the days instead of the plain one.
PERSONA_CALLS = {
    "mellow": {
        "hunger": "mm, a snack sounds nice...",
        "happiness": "a slow game, maybe? ♪",
        "energy": "nap time... lights out?",
        "dirty": "a warm bath sounds nice...",
        "sick": "mm, not feeling great. medicine?",
    },
    "sweet": {
        "hunger": "could I have a little something? ♥",
        "happiness": "play with me? ♥",
        "energy": "so sleepy. tuck me in? ♥",
        "dirty": "I'd love a bath ♥",
        "sick": "I don't feel so good. medicine?",
    },
    "bouncy": {
        "hunger": "fuel! I need fuel!",
        "happiness": "game time! hup hup!",
        "energy": "all hopped out. lights out?",
        "dirty": "bath time! splash splash!",
        "sick": "no hops today. medicine?",
    },
    "starry": {
        "hunger": "the star needs a snack ★",
        "happiness": "my audience awaits! play? ★",
        "energy": "the star needs beauty sleep ★",
        "dirty": "a star must sparkle. bath time? ★",
        "sick": "the show can't go on... medicine?",
    },
    "old_soul": {
        "hunger": "a bite to eat would be welcome.",
        "happiness": "a game, for old times' sake?",
        "energy": "a long day. lights out?",
        "dirty": "a wash would be most welcome.",
        "sick": "feeling my age. medicine?",
    },
    "fancy": {
        "hunger": "some {food}, if you would ♪",
        "happiness": "shall we play a game?",
        "energy": "time to retire. lights out?",
        "dirty": "I simply must freshen up!",
        "sick": "I feel rather poorly. medicine?",
    },
    "charming": {
        "hunger": "got a snack for your favourite? ♥",
        "happiness": "play with me? you're the best ♥",
        "energy": "sleepy... tuck me in? ♥",
        "dirty": "a bubble bath, maybe? ♥",
        "sick": "medicine would help, I think ♥",
    },
    "plucky": {
        "hunger": "I'm starving! well, nearly.",
        "happiness": "bet I win this time! play?",
        "energy": "I'm not tired! ok, a bit. lights out?",
        "dirty": "I got all muddy! bath time?",
        "sick": "I'm tough, but... medicine?",
    },
}


@dataclass(frozen=True)
class Voice:
    """How a pet sounds in its own notifications: its kind's sound and food word,
    a baby's or child's simpler talk, a teen's or adult's personality."""

    sound: str = ""
    food: str = ""
    young: bool = False
    persona: str | None = None


def call_line(
    reason: str, name: str, day: date | None = None, voice: Voice | None = None
) -> str:
    """A call's phrasing on a day (the call's start day): the same all day for one pet
    and reason, the next one the next day, in its own voice (a baby's or child's
    simpler words, or on about half the days its personality's line). An unknown
    reason is just calling."""
    voice = voice or Voice()
    pool = (YOUNG_CALLS if voice.young else CALLS).get(reason)
    if not pool:
        return "it's me! come say hi?"
    when = day or dt_util.now().date()
    pick = (when.toordinal() + zlib.crc32(f"{name}|{reason}".encode())) % len(pool)
    own = PERSONA_CALLS.get(voice.persona or "", {}).get(reason)
    coin = zlib.crc32(f"{name}|{reason}|{when.toordinal()}".encode()) % 2
    line = own if own and not voice.young and coin else pool[pick]
    return line.format(food=voice.food or "food", sound=voice.sound or "eep")


# How each trait reads in "Pip ... now" and "Pip's ... runs deep now" (the pet's own
# notification says "I ... now", own_trait, and "my ... runs deep now").
TRAITS = {
    "night_owl": ("is a night owl", "night-owl side"),
    "music_lover": ("is a music lover", "love of music"),
    "homebody": ("is a homebody", "homebody heart"),
    "sun_lover": ("is a sun lover", "love of the sun"),
    "fireside": ("loves the fireside", "love of the fire"),
    "moon_child": ("is a moon child", "moon-child soul"),
    "storm_watcher": ("is a storm watcher", "love of storms"),
    "couch_potato": ("is a couch potato", "couch-potato side"),
    "social_butterfly": ("is a social butterfly", "social side"),
    "early_bird": ("is an early bird", "early-bird side"),
    "helper": ("is a little helper", "helpful side"),
    "player": ("loves a game", "love of games"),
    "snow_child": ("is a snow child", "love of snow"),
    "breeze_rider": ("rides the breeze", "love of the wind"),
    "fog_wanderer": ("is a fog wanderer", "love of the fog"),
    "thunder_heart": ("has a thunder heart", "thunder heart"),
}


# Holidays the pet greets on the phone in the morning (the card does the rest).
HOLIDAYS: dict[tuple[int, int], str] = {(10, 31): "halloween"}
HOLIDAY_MORNINGS = {
    "halloween": "happy Halloween! I'm dressed up and ready to trick or treat 🎃",
    "thanksgiving": "happy Thanksgiving! I'm thankful for you 🦃",
    # Winter lights (the card's December season): no festival names, since the
    # phone can't see a screen's "holiday names" switch.
    "winter_lights": "the winter lights are up! I'm all aglow ✨",
    "winter_treat": "winter lights day! I saved you a star cookie ✨",
}
# Mornings greeted on the phones only: holiday() feeds the fav-season note too,
# which has words for Halloween and Thanksgiving only.
PHONE_MORNINGS: dict[tuple[int, int], str] = {
    (12, 1): "winter_lights",
    (12, 21): "winter_treat",  # the card's winter treat day
}


def thanksgiving(year: int) -> date:
    """US Thanksgiving: the fourth Thursday of November."""
    first = date(year, 11, 1)
    return first + timedelta(days=(3 - first.weekday()) % 7 + 21)


def holiday(day: date) -> str | None:
    """The holiday on this date, if the pet greets it."""
    if day == thanksgiving(day.year):
        return "thanksgiving"
    return HOLIDAYS.get((day.month, day.day))


def holiday_morning(day: date) -> str | None:
    """The day the pet greets on the phones, if any: a holiday or a winter
    lights morning."""
    return holiday(day) or PHONE_MORNINGS.get((day.month, day.day))


# Buttons on a call's notification: what would answer it.
ACTION_PREFIX = "VIRTUAL_PET:"
ANSWERS: dict[str, list[tuple[str, str]]] = {
    "hunger": [("feed", "Feed")],
    "happiness": [("comfort", "Keep company")],
    "fake": [("play", "Play"), ("scold", "Scold")],
    "dirty": [("clean", "Clean")],
    "energy": [("lights_out", "Lights out")],
    "sick": [("medicine", "Medicine")],
}
# The entity whose control permission a button needs, where it isn't its own button.
ANSWER_CONTROLS = {"comfort": "button.play", "lights_out": "switch.lights_out"}
# Notifications about a call share one tag, so a newer one replaces the older
# and answering it clears it from the phone.
CALL_EVENTS = {"call_started", "became_sick"}
CALL_OVER_EVENTS = {
    "call_answered",
    "care_miss",
    "discipline_miss",  # a whine nobody answered
    "recovered",  # medicine (sickness notifies like a call)
    "call_settled",  # the sitter settled a whine
    "egg_laid",
    "fell_asleep",
    "rest_started",  # an open call is settled on entering rest
}


def call_tag(pet_id: str) -> str:
    """The tag shared by a pet's call notifications."""
    return f"virtual_pet_{pet_id}_call"


def pushes(event: dict[str, Any], batch: list[dict[str, Any]]) -> bool:
    """Whether a call event goes to the pet's own call notification. A
    poop call stays on the card and the sensors (owner, Wave 0 Q4); a sick
    call that came with became_sick is already on the phone; a re-call goes
    in the house's bundle (Recalls)."""
    if event["type"] != "call_started":
        return True
    if event.get("recall") or event.get("reason") == "dirty":
        return False
    return not (
        event.get("reason") == "sick" and any(e["type"] == "became_sick" for e in batch)
    )


# Re-calls (a missed need asking again) go to each person in one bundled
# notification for every pet of theirs still asking (owner, Wave 0 Q1).
RECALL_TAG = "virtual_pet_recalls"


def visit(names: list[str]) -> str:
    """The bundle's text for two or more pets (copy W4)."""
    return f"{', '.join(names[:-1])} and {names[-1]} would like a visit"


@dataclass
class Asking:
    """A pet still asking (a need it missed still holds), as the bundle
    names it."""

    pet_id: str
    name: str
    text: str  # its usual call text, for what it asks about now
    users: list[str]  # who get its notifications
    nickname: Callable[[str], str | None]  # its nickname for a person
    url: str | None = None  # a tap opens it (its open_url)
    # Its look (icon_url), signed when sent.
    look: Callable[[], str | None] | None = None
    device: str | None = None  # its device ID, for a tap that opens hatch-app


# (users, text, the one pet a bundle names alone, if so: its title, look and link).
Send = Callable[..., Coroutine[Any, Any, None]]


@dataclass
class Recalls:
    """The house's re-call bundle, keyed by person: at most one push per
    RECALL_HOURS each (after RECALL_PATIENCE of them with no care in between,
    one per RECALL_SLOW_HOURS until somebody cares for a pet of theirs), sent when one of their pets re-calls, a normal one
    with no buttons, naming every pet of theirs still asking. Answering one
    pet doesn't rewrite it (that would buzz again); it is cleared once none
    of its pets is still asking. Memory only: a restart clears it once per
    person (fresh)."""

    last_sent: dict[str, float] = field(default_factory=dict)
    ignored: dict[str, int] = field(default_factory=dict)  # sent since any care
    shown: dict[str, set[str]] = field(default_factory=dict)  # pet IDs named
    fresh: set[str] = field(default_factory=set)  # cleared or sent since start

    def clear_stale(
        self, users: list[str], send: Send
    ) -> list[Coroutine[Any, Any, None]]:
        """Clear a bundle left on these people's phones from before a
        restart, once each (never one sent since)."""
        stale = [user for user in users if user not in self.fresh]
        self.fresh.update(stale)
        return [send(stale, "clear_notification")] if stale else []

    def update(
        self,
        asking: list[Asking],
        started: str | None,
        now: float,
        send: Send,
        cared_at: Callable[[str], float] = lambda _user: -math.inf,
    ) -> list[Coroutine[Any, Any, None]]:
        """The sends for the house as it is now. started: the pet whose
        re-call just began, if any. cared_at: when somebody last cared for a
        pet this person gets notifications from."""
        open_ids = {a.pet_id for a in asking}
        sends = []
        for user, pets in list(self.shown.items()):
            if not pets & open_ids:
                del self.shown[user]
                sends.append(send([user], "clear_notification"))
        new = next((a for a in asking if a.pet_id == started), None)
        if new is None:
            return sends
        for user in new.users:
            last = self.last_sent.get(user, -math.inf)
            if cared_at(user) > last:
                self.ignored.pop(user, None)
            patient = self.ignored.get(user, 0) < R.RECALL_PATIENCE
            hours = R.RECALL_HOURS if patient else R.RECALL_SLOW_HOURS
            if now - last < hours * 3600:
                continue  # it stays on the card until the next bundle
            theirs = sorted(
                (a for a in asking if user in a.users), key=lambda a: a.name
            )
            one = new if len(theirs) == 1 else None
            if one:
                nickname = one.nickname(user)
                text = to_friend(one.text, nickname) if nickname else one.text
            else:
                text = visit([a.name for a in theirs])
            self.last_sent[user] = now
            self.ignored[user] = self.ignored.get(user, 0) + 1
            self.fresh.add(user)
            self.shown[user] = {a.pet_id for a in theirs}
            sends.append(send([user], text, one))
        return sends


def actions(event: dict[str, Any], pet_id: str, token: str) -> list[dict[str, str]]:
    """Notification buttons that answer the event's call, if any."""
    reason = "sick" if event["type"] == "became_sick" else event.get("reason", "")
    if event["type"] not in CALL_EVENTS:
        return []
    return [
        {"action": f"{ACTION_PREFIX}{pet_id}:{token}:{key}", "title": title}
        for key, title in ANSWERS.get(reason, [])
    ]


def answer_control(key: str) -> str:
    """The entity a login must be allowed to control to press this button."""
    return ANSWER_CONTROLS.get(key, f"button.{key}")


def parse_action(action: str) -> tuple[str, str, str] | None:
    """Only a button issued for a specific notification can answer it."""
    if not action.startswith(ACTION_PREFIX):
        return None
    parts = action[len(ACTION_PREFIX) :].split(":")
    if len(parts) != 3 or not all(parts):
        return None
    pet_id, token, key = parts
    return pet_id, token, key


def _a(noun: str) -> str:
    """'a' or 'an', by the first letter."""
    return f"{'an' if noun[:1].lower() in 'aeiou' else 'a'} {noun}"


def _trait(trait: str) -> tuple[str, str]:
    words = trait.replace("_", " ")
    return TRAITS.get(trait, (f"is {_a(words)}", words))


# A trait's verb in the pet's own words: "is a night owl" -> "I'm a night owl".
OWN_VERBS = {"is": "I'm", "loves": "I love", "rides": "I ride", "has": "I have"}


def own_trait(trait: str) -> str:
    """The trait as the pet says it of itself."""
    verb, _, rest = _trait(trait)[0].partition(" ")
    return f"{OWN_VERBS.get(verb, 'I ' + verb)} {rest}"


# The pet's look on its notifications (the companion app's icon_url: Android's
# icon, iOS's sender picture): its kind at its stage, in the mood of the call.
ICON_MOODS = {
    "hunger": "hungry",
    "happiness": "bored",
    "fake": "excited",
    "energy": "sleepy",
    "dirty": "dirty",
    "sick": "sick",
}
ICON_STAGES = ("baby", "child", "teen", "adult")
ICON_SPECIES = re.compile(r"[a-z0-9_]+")


def icon(species: str | None, stage: str, reason: str | None) -> str | None:
    """A frame of the pet's own art for its notification, or None (an egg, or no
    kind yet). A relative path on the integration's static path: the phone
    fetches it from this house's Home Assistant, like the card does. A call shows
    its need's face (ICON_MOODS), anything else the content one."""
    if not species or stage not in ICON_STAGES or not ICON_SPECIES.fullmatch(species):
        return None
    mood = ICON_MOODS.get(reason or "", "content")
    return f"{FRONTEND_URL}/sprites/{species}/{stage}_{mood}_1.png"


def styled(text: str, style: str) -> str:
    """A pet's way of talking (its character's style, model.SPEECH_STYLES) on its
    notification: only the final mark or its last word's last vowel changes, never
    its name, and it still ends in . ! or ? (to_friend puts the nickname before
    it). bubbly: "." becomes "!" and "!" "!!"; soft: "!" becomes "."; stretchy:
    a last word ending in a, o or y says it long ("hungry!" becomes "hungryyy!";
    never a silent e, never a question). Plain, a trailing-off "...", or an
    ending of two marks or none: as it was."""
    if (
        len(text) < 3
        or text[-1] not in ".!?"
        or not text[-2].isalpha()
        or "..." in text
    ):
        return text
    body, mark = text[:-1], text[-1]
    if style == "bubbly" and mark in ".!":
        return f"{body}!" if mark == "." else f"{body}!!"
    if style == "soft" and mark == "!":
        return f"{body}."
    if style == "stretchy" and mark != "?" and body[-1] in "aoy" and body[-2].isalpha():
        return f"{body}{body[-1] * 2}{mark}"
    return text


# The evening note on a day with nothing to tell (one a day, by its name).
EVENING_QUIET = (
    "a quiet day today. sleepy soon",
    "just a cozy day today",
    "a slow, nice day. night night soon",
)


def evening(
    name: str,
    day: str,
    visitor: str | None,
    find: str | None,
    style: str = "plain",
) -> str:
    """Its evening note (the pet's evening_note option): who came by and what it
    found today, from its world only, in its way of talking. `find` is the
    find's "a ..." name."""
    if visitor and find:
        core, mark = f"the {visitor} came by today, and I found {find}!", "♥"
    elif visitor:
        core, mark = f"the {visitor} came by today!", "♥"
    elif find:
        core, mark = f"I found {find} today!", "♥"
    else:
        quiet = EVENING_QUIET[zlib.crc32(f"{name}|{day}".encode()) % len(EVENING_QUIET)]
        core, mark = f"{quiet}.", "☾"
    return f"{styled(core, style)} {mark}"


def message(
    event: dict[str, Any],
    name: str,
    species: dict[str, str],
    day: date | None = None,
    style: str = "plain",
    voice: Voice | None = None,
) -> str | None:
    """The notification for a pet event, or None for events that don't notify: the
    pet's own words (its name is the title, see send). A call's phrasing is its
    start day's (`day`; today if not given), in its own voice (`voice`, call_line)
    and way of talking (`style`, styled). `name` only seeds the day's phrasing."""
    text = _message(event, name, species, day, voice)
    return None if text is None else styled(text, style)


def _message(
    event: dict[str, Any],
    name: str,
    species: dict[str, str],
    day: date | None,
    voice: Voice | None = None,
) -> str | None:
    kind = event["type"]
    if kind == "call_started":
        reason = event.get("reason", "")
        if reason == "fake":
            return "play with me? *grin*"
        return call_line(reason, name, day, voice)
    if kind == "became_sick":
        return call_line("sick", name, day, voice)  # the same as that day's sick call
    if kind == "hatched":
        found = species.get(event.get("species", ""), "new friend")
        return f"I hatched! I'm {_a(found.lower())}!"
    if kind == "stage_changed" and event.get("upbringing"):
        return "I'm all grown up!"  # the upbringing isn't a grade to announce
    if kind == "trait_learned":
        return f"{own_trait(event['trait'])} now."
    if kind == "trait_deepened":
        stars = "★" * event["level"]
        return f"my {_trait(event['trait'])[1]} runs deep now: {stars}"
    if kind == "first_snow":
        return "I saw the first snow of the season!"
    if kind == "first_frost":
        return "I noticed the first frost of the season."
    if kind == "holiday" and event.get("holiday") in HOLIDAY_MORNINGS:
        return HOLIDAY_MORNINGS[event["holiday"]]
    if kind == "egg_laid":
        return f"I laid an egg: generation {event['generation']} is on its way."
    return None


def to_friend(text: str, nickname: str) -> str:
    """The message for someone the pet has a nickname for: "I'm hungry,
    sunbeam!" (or "hungry, sunbeam!!", the marks kept together; "nice,
    sunbeam..."). A closing heart, star, note or emoji stays last: "play with
    me, sunbeam? ♥", "trick or treat, sunbeam 🎃"."""
    tail = TAIL.search(text)
    core = text[: tail.start()] if tail else text
    body = core.rstrip(".!?")
    if (body == core and not tail) or body.endswith(":"):  # "deep now: ★★" stays
        return text
    return f"{body}, {nickname}{core[len(body) :]}{tail.group() if tail else ''}"


# A closing symbol after the words (a space, then no letter, digit or mark).
TAIL = re.compile(r"\s+[^\w\s.!?]+$")


# A morning send-off, by what the day holds ("my day" on; a few times a week), in
# the pet's own words (its name is the title).
SEND_OFFS = {
    "rain": "rain today, take an umbrella{to} ☂",
    "snow": "snow today! bundle up{to} ❄",
    "hot": "it's a hot one, stay cool{to}! ☀",
    "cold": "it's cold out, wrap up warm{to}!",
}


def send_off(kind: str, nickname: str | None) -> str:
    """The send-off for someone heading out."""
    return SEND_OFFS[kind].format(to=f", {nickname}" if nickname else "")


def birthday(nickname: str | None) -> str:
    """A friend's birthday, on their own phone (a nickname, never a name)."""
    return f"happy birthday{f', {nickname}' if nickname else ''}! ♥"


def welcome(name: str) -> str:
    """The message when a pet is added to the house."""
    return f"{name}, a new virtual pet, just moved in! Its egg hatches in about half an hour. Say hi ♥"


# How to add the card, as the guide says it: the tab the dialog may not open on,
# and the reload a new install needs (UX audit 2026-12-23, U24).
ADD_CARD = (
    "On a new Home Assistant the built-in Overview takes no cards: first add a "
    "dashboard under Settings → Dashboards → Add dashboard. "  # V2
    "Edit a dashboard, then Add card, then the By card tab. "
    "If the card isn't listed, reload the browser page."
)
WELCOME_IF_MISSING = (
    f"If it isn't there, add the Hatch at Home pet shelf card. {ADD_CARD}"  # N20b
)


def welcome_no_dashboard(name: str) -> str:
    """The sidebar note's line when no setup named a dashboard (N20)."""
    return f"To meet {name}, add the Hatch at Home pet shelf card. {ADD_CARD}"


# A scheme and its host; "http//" with the colon dropped counts as one.
_ADDRESS = re.compile(r"^/*(?:[A-Za-z][A-Za-z0-9+.-]*://|[Hh][Tt]{2}[Pp][Ss]?//)[^/?]*")
# A first segment with a "." or ":" in it: a host, never a dashboard.
_HOST = re.compile(r"^/*[^/?.:]*[.:][^/?]*")


def dashboard_path(value: str | None) -> str | None:
    """A dashboard path as notifications want it: "/name/view", or None. A pasted
    address gives its path, with its scheme ("http://host:8123/lovelace/pets") or
    without ("host:8123/lovelace/pets"), also one that an older version stored
    with a "/" before it. A "#fragment" is dropped: open_on's parameter would land
    behind it."""
    value = (value or "").partition("#")[0].strip()
    value = _HOST.sub("", _ADDRESS.sub("", value)).strip("/")
    return f"/{value}" if value else None


def dashboard_typo(value: str | None) -> bool:
    """A typed dashboard that can't be a path: a space in it, or no letter or
    digit. The forms refuse it, since a tap on a notification would go nowhere."""
    path = dashboard_path(value)
    if path is None:
        return bool((value or "").strip())  # only slashes, or an address alone
    return any(c.isspace() for c in path) or not any(c.isalnum() for c in path)


OPEN_PARAM = "hatch_pet"  # the card's openParam (world.js): which pet a tap opens


def open_on(dashboard: str | None, device: str | None) -> str | None:
    """The dashboard with the card told which pet to open on (its device ID), so a
    tap on one pet's notification shows that pet. No device: the dashboard."""
    if not dashboard or not device:
        return dashboard
    return f"{dashboard}{'&' if '?' in dashboard else '?'}{OPEN_PARAM}={device}"


def app_link(package: str, device: str | None) -> str:
    """A tap opens hatch-app on this pet (its device ID), as the Home Assistant
    app for Android wants a link to another app. No device: the app."""
    where = f"pet/{device}" if device else "pets"
    return f"intent://{where}#Intent;scheme=hatch;package={package};end"


def _service(entry: ConfigEntry) -> str:
    """The notify service Home Assistant names after this phone."""
    return f"mobile_app_{slugify(entry.data.get('device_name', ''))}"


def _app_entries(hass: HomeAssistant) -> list[ConfigEntry]:
    return hass.config_entries.async_entries("mobile_app", include_disabled=False)


def _reaches(hass: HomeAssistant, service: str) -> str | None:
    """The user whose phone this service reaches, by the app integration's own
    list (service to webhook), or None if it can't be told."""
    try:
        webhook = hass.data["mobile_app"]["notify"].registered_targets[service]
    except (AttributeError, KeyError, TypeError):
        return None
    for entry in _app_entries(hass):
        if webhook is not None and entry.data.get("webhook_id") == webhook:
            return entry.data.get("user_id")
    return None


def _namesakes(hass: HomeAssistant) -> set[str]:
    """Services named after phones of more than one person. Home Assistant keeps
    one service per phone name, and it reaches only one of those phones."""
    users: dict[str, set[str | None]] = {}
    for entry in _app_entries(hass):
        users.setdefault(_service(entry), set()).add(entry.data.get("user_id"))
    return {service for service, people in users.items() if len(people) > 1}


def _withheld(hass: HomeAssistant, user_id: str) -> list[str]:
    """This user's phone names whose service could reach somebody else's phone."""
    namesakes = _namesakes(hass)
    return [
        entry.data.get("device_name", "")
        for entry in _app_entries(hass)
        if entry.data.get("user_id") == user_id
        and (service := _service(entry)) in namesakes
        and _reaches(hass, service) != user_id
    ]


def phones(
    hass: HomeAssistant, user_id: str | None, *, registered_only: bool = True
) -> list[str]:
    """notify services of the mobile app devices this user signed in with, never
    one that could reach somebody else's phone of the same name.

    With no user, every mobile app device in the house.
    """
    namesakes = _namesakes(hass) if user_id is not None else set()
    services = []
    for entry in _app_entries(hass):
        if user_id is not None and entry.data.get("user_id") != user_id:
            continue
        service = _service(entry)
        if service in namesakes and _reaches(hass, service) != user_id:
            continue
        if not registered_only or hass.services.has_service("notify", service):
            services.append(service)
    return services


def why_no_phone(hass: HomeAssistant, user_id: str) -> str | None:
    """Why this user has no phone the pet can reach (phones finds none), for the
    card to say what to do; None when there is one.

    "name": their phone's service could reach somebody else's phone of the same
    name. "push": the app is registered, with no notify service (it may not send
    notifications yet). "none": no phone signed in to the app as them.
    """
    if phones(hass, user_id):
        return None
    mine = [e for e in _app_entries(hass) if e.data.get("user_id") == user_id]
    if not mine:
        return "none"
    # phones held these back for their name alone: a service there is reachable.
    if any(hass.services.has_service("notify", _service(e)) for e in mine):
        return "name"
    return "push"


# The house's repair for a message held back by a shared phone name.
SHARED_NAME_ISSUE = "phones_share_name"


@callback
def shared_name_over(hass: HomeAssistant) -> None:
    """Clear the repair once no two people's phones share a name."""
    if not _namesakes(hass):
        ir.async_delete_issue(hass, DOMAIN, SHARED_NAME_ISSUE)


async def send(
    hass: HomeAssistant,
    user_ids: list[str] | None,
    text: str,
    tag: str,
    buttons: list[dict[str, str]] | None = None,
    url: str | None = None,
    level: str | None = None,
    delivered: set[str] | None = None,
    icon_url: str | None = None,
    title: str | None = None,
    image: str | None = None,
    device: str | None = None,
) -> bool:
    """Send to every phone of every subscribed user (None: every phone in the
    house); a failure only logs. A phone that shares its name with somebody else's
    may be held back (phones), and a repair says so. A url is what tapping the notification opens;
    on the Android phones of someone who asked for hatch-app (virtual_pet/app/taps)
    it is that app, on the pet with this device ID.
    A title is the pet's name over its own words: iOS shows the icon_url as the
    sender's picture only on a notification with a title.
    A level: "time-sensitive" (a call: may break through a focus the person
    allows) or "passive" (a send-off: no sound); none is an ordinary one, which
    the phone holds during focus or do not disturb like any other (on Android in the
    channel "Pet reminders" for what asks for something, else "Pet moments"). An icon_url
    is the pet's look (icon): Android's icon, iOS's sender picture. An image is
    a big day's postcard: Android shows it in place of the icon, iOS beside the
    words and whole when the notification is opened.

    The text "clear_notification" removes the tagged notification instead.
    Return whether all currently linked services accepted the call. A caller
    retrying delivery can pass the services that have already accepted it.
    """
    data: dict[str, Any] = {"tag": tag, "group": "virtual_pet"}
    if level:
        data["push"] = {"interruption-level": level}  # iOS
        urgent = level == "time-sensitive"
        data["channel"] = "Pet calls" if urgent else "Pet news"  # Android
        data["importance"] = "high" if urgent else "low"
    elif text != "clear_notification":
        # Android: channels of their own, so each can be muted by itself.
        asks = tag == RECALL_TAG or tag.endswith("_call")
        data["channel"] = "Pet reminders" if asks else "Pet moments"
    if buttons:
        data["actions"] = buttons
    if url:
        data["url"] = url  # iOS
        data["clickAction"] = url  # Android
    if icon_url:
        data["icon_url"] = icon_url
    if image:
        data["image"] = image
    opens: dict[str, str] = {}  # the phones whose taps open hatch-app
    if user_ids is None:
        services = phones(hass, None)
    else:
        services = []
        people = hass.data.get(DOMAIN, {}).get("people")
        for user_id in user_ids:
            theirs = phones(hass, user_id, registered_only=delivered is None)
            services += theirs
            if people is not None and (package := people.phone_app(user_id)):
                opens |= dict.fromkeys(theirs, app_link(package, device))
        withheld = {name for user_id in user_ids for name in _withheld(hass, user_id)}
        if withheld and text != "clear_notification":
            ir.async_create_issue(
                hass,
                DOMAIN,
                SHARED_NAME_ISSUE,
                is_fixable=False,
                severity=ir.IssueSeverity.WARNING,
                translation_key=SHARED_NAME_ISSUE,
                translation_placeholders={"phones": ", ".join(sorted(withheld))},
            )

    async def one(service: str) -> None:
        try:
            await hass.services.async_call(
                "notify",
                service,
                {
                    "message": text,
                    "data": data | {"clickAction": opens[service]}
                    if service in opens
                    else data,
                }
                | ({"title": title} if title and text != "clear_notification" else {}),
                blocking=True,
            )
            accepted.add(service)
        except Exception:  # noqa: BLE001 - a phone being gone must not break the pet
            # The service is named after the phone (often its owner): debug only.
            LOGGER.warning("Couldn't send a pet notification to a phone")
            LOGGER.debug("Couldn't notify %s", service, exc_info=True)

    accepted = delivered if delivered is not None else set()
    # All phones at once: a slow push doesn't hold up the others.
    await asyncio.gather(
        *(
            one(service)
            for service in dict.fromkeys(services)
            if service not in accepted and hass.services.has_service("notify", service)
        )
    )
    return bool(services) and all(service in accepted for service in services)
