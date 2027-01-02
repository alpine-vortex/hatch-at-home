"""What the phones are told, and how it gets there."""

from __future__ import annotations

import asyncio
from datetime import date, timedelta
import logging
import re

from homeassistant.config_entries import ConfigEntryDisabler
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_mock_service,
)

from custom_components.virtual_pet import notify
from custom_components.virtual_pet.const import DOMAIN

from .test_init import STORE_KEY, hatched_pet, setup


def test_a_call_is_the_pet_talking():
    """Its name is the title (send), so the words are its own: first person, no
    name, one sentence that asks for what it needs."""
    for reason in notify.CALLS:
        text = notify.message({"type": "call_started", "reason": reason}, "Pip", {})
        assert text is not None and "Pip" not in text
        assert not text.endswith("?!") and text[-1] in "!?"
    assert notify.message({"type": "call_started", "reason": "energy"}, "Pip", {}) in {
        "so sleepy. lights out?",
        "*yawns* lights out?",
        "I'm drowsy. lights out?",
    }


NEEDS = {
    "hunger": (
        "hungry",
        "tummy",
        "{food}",
        "snack",
        "fuel",
        "bite",
        "something",
        "starving",
    ),
    "happiness": ("play", "game"),
    "energy": ("lights out", "sleep", "tuck me in", "night"),
    "dirty": ("clean", "wash", "bath", "freshen", "sparkle", "muddy", "messy"),
    "sick": ("medicine", "sick", "yucky", "not well"),
}
# The card's copy rules (scripts/copy-scan.js): no nagging, no shouting.
NAG = re.compile(r"\b(still|again|why|never|pleas\w*|sad|cry|alone|forgot\w*)\b", re.I)


def _every_call_line() -> list[tuple[str, str]]:
    pools = [notify.CALLS, notify.YOUNG_CALLS]
    lines = [(r, line) for pool in pools for r, ps in pool.items() for line in ps]
    lines += [
        (r, line) for own in notify.PERSONA_CALLS.values() for r, line in own.items()
    ]
    return lines


def test_call_phrasings_fit_end_and_name_the_need():
    # Fresh-expand E11: 3 per reason (a baby's or child's too), one per personality,
    # each short with the longest food word and sound, saying what the pet needs.
    for pool in (notify.CALLS, notify.YOUNG_CALLS):
        assert set(pool) == set(NEEDS) and all(len(p) == 3 for p in pool.values())
    from custom_components.virtual_pet import model

    assert set(notify.PERSONA_CALLS) == set(model.PERSONALITIES)
    for own in notify.PERSONA_CALLS.values():
        assert set(own) == set(NEEDS)
    for reason, template in _every_call_line():
        assert any(w in template.lower() for w in NEEDS[reason]) or (
            "{sound}" in template and reason in ("dirty", "sick", "energy")
        ), template
        text = template.format(food="bloodworms", sound="squeak")
        assert len(text) <= 40, text
        assert "!!!" not in text and not NAG.search(text), text
        assert "Pip" not in text and not any(c.isdigit() for c in text), text
        friend = notify.to_friend(text, "sunbeam")
        assert ", sunbeam" in friend, friend


def test_a_baby_talks_simply_and_a_teen_in_its_personality():
    day = date(2026, 11, 2)
    otter = notify.Voice(sound="squeak", food="clams", young=True, persona="bouncy")
    said = {
        notify.call_line("hunger", "Pip", day + timedelta(days=i), otter)
        for i in range(9)
    }
    assert said == {"squeak! hungry!", "squeak! tummy rumbly!", "clams? clams!"}
    teen = notify.Voice(sound="squeak", food="clams", persona="fancy")
    days = [
        notify.call_line("hunger", "Pip", day + timedelta(days=i), teen)
        for i in range(60)
    ]
    own = days.count("some clams, if you would ♪")
    assert 15 <= own <= 45, own  # about half the days its personality's line
    assert set(days) - {"some clams, if you would ♪"} <= {
        line.format(food="clams", sound="squeak") for line in notify.CALLS["hunger"]
    }
    assert notify.call_line("hunger", "Pip", day, teen) == notify.call_line(
        "hunger", "Pip", day, teen
    )
    plain = notify.call_line("hunger", "Pip", day, notify.Voice())
    assert plain in {
        line.format(food="food", sound="eep") for line in notify.CALLS["hunger"]
    }


def test_a_call_reads_the_same_all_day_and_differently_over_three():
    day = date(2026, 11, 2)
    for reason in notify.CALLS:
        days = [
            notify.message(
                {"type": "call_started", "reason": reason},
                "Pip",
                {},
                day + timedelta(days=i),
            )
            for i in range(3)
        ]
        assert len(set(days)) == 3, days
        again = notify.message(
            {"type": "call_started", "reason": reason}, "Pip", {}, day
        )
        assert again == days[0]


def test_became_sick_says_that_days_sick_call():
    for i in range(3):
        day = date(2026, 11, 2) + timedelta(days=i)
        assert notify.message({"type": "became_sick"}, "Pip", {}, day) == (
            notify.message({"type": "call_started", "reason": "sick"}, "Pip", {}, day)
        )


def test_quiet_events_send_nothing():
    for kind in ("pooped", "care", "woke_up", "news", "call_settled"):
        assert notify.message({"type": kind}, "Pip", {}) is None


def test_every_way_a_call_ends_clears_it():
    # Each of these leaves no call standing, so its notification must go.
    for kind in ("call_answered", "care_miss", "discipline_miss", "recovered"):
        assert kind in notify.CALL_OVER_EVENTS
    assert {"call_settled", "egg_laid", "fell_asleep"} <= notify.CALL_OVER_EVENTS


async def test_phones_are_told_at_once_and_a_broken_one_stays_quiet(
    hass: HomeAssistant, caplog: pytest.LogCaptureFixture
) -> None:
    started: list[str] = []
    release = asyncio.Event()

    async def slow(call: ServiceCall) -> None:
        started.append(call.service)
        await release.wait()

    async def broken(call: ServiceCall) -> None:
        raise RuntimeError("phone gone")

    for name, handler in (("Alex Phone", slow), ("Sam Phone", slow), ("Old", broken)):
        MockConfigEntry(domain="mobile_app", data={"device_name": name}).add_to_hass(
            hass
        )
        hass.services.async_register(
            "notify", f"mobile_app_{name.lower().replace(' ', '_')}", handler
        )
    task = hass.async_create_task(notify.send(hass, None, "Pip is hungry!", "tag"))
    await asyncio.sleep(0.01)
    # Both slow phones were asked before either answered.
    assert sorted(started) == ["mobile_app_alex_phone", "mobile_app_sam_phone"]
    release.set()
    with caplog.at_level(logging.WARNING):
        await task
    # The failure is logged without the phone's (often its owner's) name.
    warnings = [r.getMessage() for r in caplog.records if r.levelno >= logging.WARNING]
    assert warnings and not any("old" in w.lower() for w in warnings)


def test_halloween_morning_reads_well_and_only_on_the_day():
    assert notify.holiday(date(2026, 10, 31)) == "halloween"
    assert (
        notify.holiday(date(2026, 10, 30)) is None
        and notify.holiday(date(2026, 11, 1)) is None
    )
    text = notify.message({"type": "holiday", "holiday": "halloween"}, "Pip", {})
    assert text == "happy Halloween! I'm dressed up and ready to trick or treat 🎃"
    assert notify.message({"type": "holiday", "holiday": "nope"}, "Pip", {}) is None


def test_thanksgiving_is_the_fourth_thursday_of_november():
    # 1 November on a Sunday, a Thursday and a Friday: the earliest and latest dates.
    assert notify.thanksgiving(2026) == date(2026, 11, 26)
    assert notify.thanksgiving(2029) == date(2029, 11, 22)
    assert notify.thanksgiving(2024) == date(2024, 11, 28)
    assert notify.holiday(date(2026, 11, 26)) == "thanksgiving"
    assert (
        notify.holiday(date(2026, 11, 19)) is None
        and notify.holiday(date(2026, 11, 27)) is None
    )
    text = notify.message({"type": "holiday", "holiday": "thanksgiving"}, "Pip", {})
    assert text == "happy Thanksgiving! I'm thankful for you 🦃"


def test_winter_lights_mornings_name_no_festival_and_stay_off_the_fav_season_note():
    assert notify.holiday_morning(date(2026, 12, 1)) == "winter_lights"
    assert notify.holiday_morning(date(2026, 12, 21)) == "winter_treat"
    assert notify.holiday_morning(date(2026, 10, 31)) == "halloween"
    assert notify.holiday_morning(date(2026, 11, 26)) == "thanksgiving"
    assert notify.holiday_morning(date(2026, 12, 25)) is None
    # holiday() feeds "<holiday> in your favourite season!": winter stays out of it.
    assert notify.holiday(date(2026, 12, 1)) is None
    assert notify.holiday(date(2026, 12, 21)) is None
    lights = notify.message({"type": "holiday", "holiday": "winter_lights"}, "Pip", {})
    treat = notify.message({"type": "holiday", "holiday": "winter_treat"}, "Pip", {})
    assert lights == "the winter lights are up! I'm all aglow ✨"
    assert treat == "winter lights day! I saved you a star cookie ✨"
    for text in (lights, treat):
        assert not any(w in text for w in ("Christmas", "Hanukkah", "New Year"))
        assert notify.to_friend(text, "bean").endswith(", bean ✨")


def test_a_friend_is_told_by_nickname():
    assert notify.to_friend("I'm hungry!", "sunbeam") == "I'm hungry, sunbeam!"
    assert (
        notify.to_friend("so sleepy. lights out?", "bean")
        == "so sleepy. lights out, bean?"
    )
    assert notify.to_friend("play with me? ♥", "bean") == "play with me, bean? ♥"
    assert notify.to_friend("nap time...", "bean") == "nap time, bean..."
    assert notify.to_friend("the star needs a snack ★", "bean") == (
        "the star needs a snack, bean ★"
    )
    holiday = notify.HOLIDAY_MORNINGS["thanksgiving"]
    assert notify.to_friend(holiday, "bean") == (
        "happy Thanksgiving! I'm thankful for you, bean 🦃"
    )
    deep = "my love of snow runs deep now: ★★"
    assert notify.to_friend(deep, "bean") == deep


def test_each_pet_talks_its_own_way_and_a_friend_is_still_named():
    """A pet's speech style (model.SPEECH_STYLES) changes only how a call ends:
    the reason's words stay, it still ends in . ! or ?, and the
    nickname still goes in before the mark. The same all day (one phrasing a day)."""
    from custom_components.virtual_pet import model

    day = date(2026, 12, 14)
    seen: dict[str, set[str]] = {}
    for style in model.SPEECH_STYLES:
        for reason, pool in notify.CALLS.items():
            for n in range(len(pool)):
                event = {"type": "call_started", "reason": reason}
                plain = notify.message(event, "Pip", {}, day + timedelta(days=n))
                text = notify.message(event, "Pip", {}, day + timedelta(days=n), style)
                assert text is not None and plain is not None
                assert text == notify.message(
                    event, "Pip", {}, day + timedelta(days=n), style
                )
                assert "Pip" not in text and text[-1] in ".!?", text
                assert "!!!" not in text and len(text) <= len(plain) + 2, text
                edge = text.rstrip(".!?").rstrip("aeiouy")
                assert edge == plain.rstrip(".!?").rstrip("aeiouy"), text
                friend = notify.to_friend(text, "sunbeam")
                body = text.rstrip(".!?")
                assert friend == f"{body}, sunbeam{text[len(body) :]}", friend
                seen.setdefault(style, set()).add(text)
    assert seen["plain"] == {
        notify.CALLS[r][n].format(food="food", sound="eep")
        for r in notify.CALLS
        for n in range(3)
    }
    for style in ("bubbly", "soft", "stretchy"):
        assert seen[style] != seen["plain"], style
    assert notify.styled("I'm hungry!", "soft") == "I'm hungry."
    assert notify.styled("I'm hungry!", "bubbly") == "I'm hungry!!"
    assert notify.to_friend("I'm hungry!!", "bean") == "I'm hungry, bean!!"
    assert notify.styled("I'm hungry!", "stretchy") == "I'm hungryyy!"
    assert notify.styled("I noticed the first frost.", "bubbly") == (
        "I noticed the first frost!"
    )
    assert notify.styled("I'm hungry!", "plain") == "I'm hungry!"
    trait = "my love of snow runs deep now: ★★"
    assert notify.styled(trait, "bubbly") == trait  # no mark to change


def test_stretchy_says_a_word_long_never_a_silent_e_or_a_question():
    """Stretchy stretches a last a, o or y ("hungryyy!", "geckooo!"), never an e
    ("medicineee", "turtleee" read as typos) and never a question."""
    from pathlib import Path

    sprites = Path(notify.__file__).parent / "frontend" / "sprites"
    kinds = {
        d.name: d.name.replace("_", " ")
        for d in sprites.iterdir()
        if (d / "species.json").exists()
    }
    lines = [
        notify.message(
            {"type": "call_started", "reason": r}, "Pip", {}, date(2026, 12, n)
        )
        for r in notify.CALLS
        for n in range(1, 4)
    ] + [notify.message({"type": "hatched", "species": k}, "Pip", kinds) for k in kinds]
    stretched = 0
    for plain in lines:
        assert plain is not None
        text = notify.styled(plain, "stretchy")
        if plain.endswith("?"):
            assert text == plain, text
        if text != plain:
            stretched += 1
            word = text.rstrip(".!?").rsplit(" ", 1)[-1]
            assert word[-3:] in ("aaa", "ooo", "yyy"), text
    assert stretched >= 3
    assert notify.styled("I'm hungry!", "stretchy") == "I'm hungryyy!"
    assert notify.styled("I need some medicine!", "stretchy") == (
        "I need some medicine!"
    )
    assert notify.styled("ok... sorry.", "bubbly") == "ok... sorry."


def test_a_notification_wears_the_pets_own_look():
    """icon(): a frame of its kind at its stage on the integration's static path,
    the need's face for a call; none for an egg or an odd kind. Every shipped
    kind has every frame it can name, so the phone never asks for a missing one."""
    from pathlib import Path

    assert notify.icon("otter", "child", "hunger") == (
        "/virtual_pet/frontend/sprites/otter/child_hungry_1.png"
    )
    assert notify.icon("otter", "adult", "happiness").endswith("adult_bored_1.png")
    assert notify.icon("otter", "teen", None).endswith("teen_content_1.png")
    assert notify.icon("otter", "baby", "lonely").endswith("baby_content_1.png")
    assert notify.icon("otter", "egg", "hunger") is None
    assert notify.icon(None, "baby", "hunger") is None
    assert notify.icon("../secrets", "baby", "hunger") is None
    sprites = Path(notify.__file__).parent / "frontend" / "sprites"
    kinds = [d.name for d in sprites.iterdir() if (d / "species.json").exists()]
    assert len(kinds) > 20
    for kind in kinds:
        for stage in notify.ICON_STAGES:
            for reason in [None, *notify.ICON_MOODS]:
                url = notify.icon(kind, stage, reason)
                assert url is not None
                name = url.rsplit("/", 1)[1]
                assert (sprites / kind / name).is_file(), url


async def test_the_look_goes_on_the_push(hass: HomeAssistant) -> None:
    sent: list[ServiceCall] = []

    async def phone(call: ServiceCall) -> None:
        sent.append(call)

    MockConfigEntry(domain="mobile_app", data={"device_name": "My Phone"}).add_to_hass(
        hass
    )
    hass.services.async_register("notify", "mobile_app_my_phone", phone)
    look = notify.icon("otter", "baby", "hunger")
    await notify.send(hass, None, "I'm hungry!", "t", icon_url=look, title="Pip")
    await notify.send(hass, None, "I'm hungry!", "t")
    await notify.send(hass, None, "clear_notification", "t", title="Pip")
    await notify.send(hass, None, "I hatched!", "t", icon_url=look, image="/a.png")
    assert len(sent) == 4
    assert sent[0].data["data"]["icon_url"] == look
    assert "image" not in sent[0].data["data"]
    assert sent[3].data["data"]["image"] == "/a.png"  # a big day's postcard
    assert sent[0].data["title"] == "Pip"  # iOS shows the look only with a title
    assert "icon_url" not in sent[1].data["data"] and "title" not in sent[1].data
    assert "title" not in sent[2].data  # a clear is no message


def test_send_offs_read_well():
    assert (
        notify.send_off("rain", "sunbeam") == "rain today, take an umbrella, sunbeam ☂"
    )
    assert notify.send_off("hot", None) == "it's a hot one, stay cool! ☀"
    assert notify.birthday("bean") == "happy birthday, bean! ♥"


def test_a_tap_opens_that_pet():
    assert notify.open_on("/pets/home", "dev1") == "/pets/home?hatch_pet=dev1"
    assert (
        notify.open_on("/pets/home?kiosk", "dev1") == "/pets/home?kiosk&hatch_pet=dev1"
    )
    assert notify.open_on("/pets/home", None) == "/pets/home"
    assert notify.open_on(None, "dev1") is None


def test_every_trait_reads_in_its_own_words():
    from custom_components.virtual_pet import rates as R

    for trait in notify.TRAITS:
        text = notify.message({"type": "trait_learned", "trait": trait}, "Pip", {})
        assert text is not None and text.startswith(
            ("I'm ", "I love ", "I ride ", "I have ")
        )
        assert text.endswith(" now."), text
    assert notify.own_trait("night_owl") == "I'm a night owl"
    assert notify.own_trait("thunder_heart") == "I have a thunder heart"
    assert hasattr(R, "PACE_SPREAD")


def test_poop_calls_recalls_and_a_sickness_told_already_send_no_call_push():
    def call(reason: str, **extra: object) -> dict:
        return {"type": "call_started", "reason": reason, **extra}

    sick = {"type": "became_sick", "cause": "poop"}
    assert notify.pushes(call("hunger"), [call("hunger")])
    assert not notify.pushes(call("dirty"), [call("dirty")])
    assert not notify.pushes(call("hunger", recall=True), [])
    assert notify.pushes(sick, [sick, call("sick")])
    assert not notify.pushes(call("sick"), [sick, call("sick")])
    assert notify.pushes(call("sick"), [call("sick")])
    assert notify.pushes({"type": "care_miss"}, [])


def _asking(pet_id: str, name: str, users: list[str], nick: str | None = None):
    return notify.Asking(pet_id, name, "I'm hungry!", users, lambda user: nick)


class _Phone:
    def __init__(self) -> None:
        self.sent: list[tuple[list[str], str]] = []
        self.ones: list[notify.Asking | None] = []

    def send(self, users: list[str], text: str, one: notify.Asking | None = None):
        self.sent.append((users, text))
        self.ones.append(one)
        return asyncio.sleep(0)


def _run(sends: list) -> None:
    async def all_of() -> None:
        await asyncio.gather(*sends)

    asyncio.run(all_of())


def test_a_recall_bundle_names_every_pet_still_asking():
    recalls, phone = notify.Recalls(), _Phone()
    pip = _asking("pip", "Pip", ["me"], nick="sunbeam")
    _run(recalls.update([pip], "pip", 0.0, phone.send))
    # One pet: its own call, sent as it (its name the title, its look, its link).
    assert phone.sent == [(["me"], "I'm hungry, sunbeam!")]
    assert phone.ones == [pip]
    mochi, bo = _asking("mochi", "Mochi", ["me"]), _asking("bo", "Bo", ["me", "you"])
    later = notify.R.RECALL_HOURS * 3600
    _run(recalls.update([pip, mochi], "mochi", later, phone.send))
    assert phone.sent[-1] == (["me"], "Mochi and Pip would like a visit")
    assert phone.ones[-1] is None  # several: the house's words, no one pet's title
    # Somebody cared in between, so the third comes as soon as the others.
    fed = lambda _user: later + 60  # noqa: E731
    _run(recalls.update([pip, mochi, bo], "bo", 2 * later, phone.send, fed))
    assert phone.sent[-2:] == [
        (["me"], "Bo, Mochi and Pip would like a visit"),
        (["you"], "I'm hungry!"),
    ]
    assert phone.ones[-2:] == [None, bo]


def test_a_recall_bundle_waits_4_hours_and_clears_once_nobody_asks():
    recalls, phone = notify.Recalls(), _Phone()
    pip, mochi = _asking("pip", "Pip", ["me"]), _asking("mochi", "Mochi", ["me"])
    _run(recalls.update([pip], "pip", 0.0, phone.send))
    # Another pet asks within 4 h: it stays on the card, no new buzz.
    _run(recalls.update([pip, mochi], "mochi", 3600.0, phone.send))
    assert len(phone.sent) == 1
    # Pip was the only pet the bundle named: answered, the bundle clears.
    _run(recalls.update([mochi], None, 3700.0, phone.send))
    assert phone.sent[-1] == (["me"], "clear_notification")
    assert recalls.shown == {}


def test_an_ignored_bundle_comes_once_a_day_until_somebody_cares():
    recalls, phone, cared = notify.Recalls(), _Phone(), {"me": -1.0}
    pip, hour = _asking("pip", "Pip", ["me"]), 3600.0

    def asks(first: int, last: int) -> list[int]:
        """The hours at which a phone buzzes, when Pip re-calls every 4 hours."""
        out = []
        for h in range(first, last, 4):
            # Asleep or not: a night clears the bundle, and is no care.
            _run(recalls.update([], None, h * hour - 60, phone.send, cared.get))
            before = len(phone.sent)
            _run(recalls.update([pip], "pip", h * hour, phone.send, cared.get))
            out += [h] * (len(phone.sent) - before)
        return out

    assert asks(0, 72) == [0, 4, 24, 44, 64]
    cared["me"] = 70 * hour  # somebody fed it, and then it was left alone again
    assert asks(72, 112) == [72, 76, 96]


def test_answering_one_pet_doesnt_rewrite_the_bundle():
    recalls, phone = notify.Recalls(), _Phone()
    pip, mochi = _asking("pip", "Pip", ["me"]), _asking("mochi", "Mochi", ["me"])
    _run(recalls.update([pip, mochi], "pip", 0.0, phone.send))
    assert phone.sent == [(["me"], "Mochi and Pip would like a visit")]
    _run(recalls.update([mochi], None, 60.0, phone.send))
    assert len(phone.sent) == 1  # no rewrite, no buzz
    _run(recalls.update([], None, 120.0, phone.send))
    assert phone.sent[-1] == (["me"], "clear_notification")


@pytest.mark.parametrize("offset_hours", [0, 1, 2, 3])
def test_two_neglected_pets_get_named_together(offset_hours: int):
    # The 0b audit's probe2: two pets left unfed for two days, Mochi's need
    # missed offset_hours after Pip's, ticking a minute apart. Each pet's
    # re-calls run on the person's own 4-hour cycle, so a bundle naming only
    # pets with an open re-call named the first one, every time.
    import random

    from custom_components.virtual_pet import model as M

    def pet(name: str) -> M.PetState:
        return M.PetState.from_dict(
            {"name": name, "age_hours": 100, "last_updated": 0.0, "hunger": 10}
            | {"latched": ["hunger"]},
            now=0.0,
        )

    pets = {"pip": pet("Pip"), "mochi": pet("Mochi")}
    pets["mochi"].latched_at["hunger"] = offset_hours * 3600.0
    rng, recalls, phone = random.Random(0), notify.Recalls(), _Phone()
    t = 0.0
    for _ in range(60 * 48):
        for pet_id, state in pets.items():
            state.hunger = 10  # nobody feeds
            events: list = []
            M._calls(state, t + (pet_id == "mochi"), 1 / 60, rng, events)
            started = any(
                e.get("recall") for e in events if e["type"] == "call_started"
            )
            asking = [
                _asking(p, s.name, ["me"])
                for p, s in pets.items()
                if M.still_asking(s, t)
            ]
            _run(recalls.update(asking, pet_id if started else None, t, phone.send))
        t += 60
    texts = [text for _, text in phone.sent]
    assert texts and set(texts) == {"Mochi and Pip would like a visit"}


def test_the_first_warm_day_and_fog_send_no_push():
    # Fresh-expand E12: the card says them; the phone stays quiet.
    for kind in ("first_warm", "first_fog"):
        assert notify.message({"type": kind}, "Pip", {}) is None
    # ha-signals H7: a season's first day, likewise.
    assert (
        notify.message({"type": "season_start", "season": "spring"}, "Pip", {}) is None
    )


PUSH_URL = "https://push.example/x"


async def _app(hass: HomeAssistant, aioclient_mock, phones) -> dict[str, str]:
    """The real Home Assistant app integration, with these (person, phone name)
    phones; the person's user id by name. A push's token says whose phone it hit."""
    aioclient_mock.post(PUSH_URL, json={}, status=201)
    users: dict[str, str] = {}
    for i, (person, name) in enumerate(phones):
        if person not in users:
            users[person] = (await hass.auth.async_create_user(person)).id
        MockConfigEntry(
            domain="mobile_app",
            title=name,
            entry_id=f"phone{i}",
            unique_id=f"device{i}",
            data={
                "app_data": {"push_token": f"{person} {i}", "push_url": PUSH_URL},
                "app_id": "app",
                "app_name": "App",
                "app_version": "1",
                "device_id": f"device{i}",
                "device_name": name,
                "manufacturer": "Maker",
                "model": "Phone",
                "os_name": "OS",
                "os_version": "1",
                "secret": None,
                "supports_encryption": False,
                "user_id": users[person],
                "webhook_id": f"hook{i}",
            },
        ).add_to_hass(hass)
    assert await async_setup_component(hass, "mobile_app", {})
    await hass.async_block_till_done()
    return users


async def test_a_personal_message_never_reaches_a_namesake_phone(
    hass: HomeAssistant, aioclient_mock
):
    """Two people's phones with one name share one notify service, and it reaches
    the last one only: that person's message goes out, the other's is held back
    (never sent to the wrong phone) and a repair says why, until a rename."""
    users = await _app(
        hass, aioclient_mock, [("Ada", "iPhone"), ("Bob", "iPhone"), ("Ada", "Tablet")]
    )

    async def reached(user_ids: list[str] | None, text: str = "hi") -> list[str]:
        aioclient_mock.mock_calls.clear()
        await notify.send(hass, user_ids, text, "t")
        await hass.async_block_till_done()
        return sorted(call[2]["push_token"] for call in aioclient_mock.mock_calls)

    issues = ir.async_get(hass)
    assert await reached([users["Bob"]]) == ["Bob 1"]
    assert issues.async_get_issue(DOMAIN, notify.SHARED_NAME_ISSUE) is None
    # Taking back an old notification isn't a message: nothing to tell.
    assert await reached([users["Ada"]], "clear_notification") == ["Ada 2"]
    assert issues.async_get_issue(DOMAIN, notify.SHARED_NAME_ISSUE) is None

    assert await reached([users["Ada"]]) == ["Ada 2"]
    issue = issues.async_get_issue(DOMAIN, notify.SHARED_NAME_ISSUE)
    assert issue is not None and issue.translation_placeholders == {"phones": "iPhone"}
    assert await reached(None) == ["Ada 2", "Bob 1"]  # the whole house, as before

    phone = hass.config_entries.async_get_entry("phone0")
    hass.config_entries.async_update_entry(
        phone, data={**phone.data, "device_name": "Ada iPhone"}
    )
    notify.shared_name_over(hass)
    assert issues.async_get_issue(DOMAIN, notify.SHARED_NAME_ISSUE) is None
    await hass.config_entries.async_reload("phone0")
    assert await reached([users["Ada"]]) == ["Ada 0", "Ada 2"]


async def test_one_persons_phones_may_share_a_name(hass: HomeAssistant, aioclient_mock):
    """No one else's phone to reach: sent as before, with no repair."""
    users = await _app(hass, aioclient_mock, [("Ada", "iPhone"), ("Ada", "iphone")])
    assert await notify.send(hass, [users["Ada"]], "hi", "t")
    assert [c[2]["push_token"] for c in aioclient_mock.mock_calls] == ["Ada 1"]
    assert not ir.async_get(hass).issues


async def test_a_shared_phone_name_is_held_back_when_its_owner_is_unknown(
    hass: HomeAssistant,
):
    """Without the app integration's own word for whose phone a service reaches,
    neither person's message is sent; a disabled phone doesn't count."""
    for user in ("ada", "bob"):
        MockConfigEntry(
            domain="mobile_app",
            entry_id=user,
            data={"user_id": user, "device_name": "iPhone"},
        ).add_to_hass(hass)
    sent = async_mock_service(hass, "notify", "mobile_app_iphone")
    assert not await notify.send(hass, ["ada", "bob"], "hi", "t")
    assert not await notify.send(hass, ["ada"], "hi", "t", delivered=set())
    assert not sent
    await hass.config_entries.async_set_disabled_by("bob", ConfigEntryDisabler.USER)
    assert await notify.send(hass, ["ada"], "hi", "t")
    assert len(sent) == 1


async def test_the_repair_goes_when_a_phone_is_renamed(
    hass: HomeAssistant, hass_storage
):
    """No message has to be sent again first."""
    hass_storage[STORE_KEY] = hatched_pet(dt_util.utcnow().timestamp())
    await setup(hass)
    for user in ("ada", "bob"):
        MockConfigEntry(
            domain="mobile_app",
            entry_id=user,
            data={"user_id": user, "device_name": "iPhone"},
        ).add_to_hass(hass)
    await notify.send(hass, ["ada"], "hi", "t")
    issues = ir.async_get(hass)
    assert issues.async_get_issue(DOMAIN, notify.SHARED_NAME_ISSUE)
    bob = hass.config_entries.async_get_entry("bob")
    hass.config_entries.async_update_entry(
        bob, data={**bob.data, "device_name": "Bob phone"}
    )
    assert issues.async_get_issue(DOMAIN, notify.SHARED_NAME_ISSUE) is None


@pytest.mark.parametrize(
    ("typed", "path"),
    [
        (None, None),
        ("", None),
        ("  /  ", None),
        ("lovelace/pets", "/lovelace/pets"),
        ("/lovelace/pets/", "/lovelace/pets"),
        # U13: a pasted address gives its path, also one stored by an older version.
        ("http://homeassistant.local:8123/lovelace/pets", "/lovelace/pets"),
        ("https://ha.example/pets/shelf?kiosk", "/pets/shelf?kiosk"),
        ("/http://homeassistant.local:8123/lovelace/pets", "/lovelace/pets"),
        ("http://homeassistant.local:8123", None),
        # V10: an address without its scheme, also as an older version stored it.
        ("homeassistant.local:8123/lovelace/pets", "/lovelace/pets"),
        ("/homeassistant.local:8123/lovelace/pets", "/lovelace/pets"),
        ("192.168.1.5:8123/lovelace/pets", "/lovelace/pets"),
        ("ha.example.com/lovelace/pets", "/lovelace/pets"),
        ("localhost:8123/lovelace/pets?kiosk", "/lovelace/pets?kiosk"),
        ("homeassistant.local:8123", None),
        # V14: the colon dropped, and a fragment.
        ("http//ha.local/lovelace/pets", "/lovelace/pets"),
        ("https//homeassistant/lovelace/pets", "/lovelace/pets"),
        ("/lovelace/pets#top", "/lovelace/pets"),
        ("/lovelace/pets/?kiosk #top", "/lovelace/pets/?kiosk"),
        ("#top", None),
        # A "." or ":" further on is no host.
        ("/pets?x=a.b", "/pets?x=a.b"),
        ("/pets/v1.2?t=10:30", "/pets/v1.2?t=10:30"),
        ("lovelace//pets", "/lovelace//pets"),
    ],
)
def test_a_dashboard_path_from_what_was_typed(
    typed: str | None, path: str | None
) -> None:
    assert notify.dashboard_path(typed) == path


@pytest.mark.parametrize(
    ("typed", "typo"),
    [
        (None, False),
        ("", False),
        ("/lovelace/pets", False),
        ("http://homeassistant.local:8123/lovelace/pets", False),
        ("my pets", True),
        ("/lovelace/my pets", True),
        ("http://homeassistant.local:8123", True),  # an address and no dashboard
        ("//", True),
        ("?", True),
        ("homeassistant.local:8123/lovelace/pets", False),
        ("homeassistant.local:8123", True),
        ("#top", True),
    ],
)
def test_a_typed_dashboard_that_cant_be_a_path(typed: str | None, typo: bool) -> None:
    assert notify.dashboard_typo(typed) is typo


def test_the_pet_to_open_never_lands_behind_a_fragment() -> None:
    path = notify.dashboard_path("/lovelace/pets#top")
    assert notify.open_on(path, "abc") == "/lovelace/pets?hatch_pet=abc"


async def test_why_a_person_has_no_phone_the_pet_can_reach(
    hass: HomeAssistant, aioclient_mock
) -> None:
    """V9: one reason each, with the real app integration."""
    users = await _app(
        hass,
        aioclient_mock,
        [("Ada", "iPhone"), ("Bob", "iPhone"), ("Cid", "Tablet"), ("Ada", "Watch")],
    )
    assert notify.why_no_phone(hass, users["Bob"]) is None  # the name reaches his
    assert notify.why_no_phone(hass, users["Ada"]) is None  # her watch hears it
    assert notify.why_no_phone(hass, "nobody") == "none"
    # Her watch may not get notifications: the shared name is what holds her back.
    hass.services.async_remove("notify", "mobile_app_watch")
    assert notify.phones(hass, users["Ada"]) == []
    assert notify.why_no_phone(hass, users["Ada"]) == "name"
    hass.services.async_remove("notify", "mobile_app_tablet")
    assert notify.why_no_phone(hass, users["Cid"]) == "push"
    # A shared name with no service at all: the app has to be allowed first.
    hass.services.async_remove("notify", "mobile_app_iphone")
    assert notify.why_no_phone(hass, users["Ada"]) == "push"
