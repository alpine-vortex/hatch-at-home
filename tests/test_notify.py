"""What the phones are told, and how it gets there."""

from __future__ import annotations

import asyncio
from datetime import date, timedelta
import logging

from homeassistant.core import HomeAssistant, ServiceCall
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.virtual_pet import notify


def test_every_call_reads_as_one_sentence():
    for reason in notify.CALLS:
        text = notify.message({"type": "call_started", "reason": reason}, "Pip", {})
        assert text is not None and text.startswith("Pip")  # "Pip is", "Pip's"
        assert not text.endswith("?!") and text[-1] in "!?"
    assert notify.message({"type": "call_started", "reason": "energy"}, "Pip", {}) in {
        "Pip is sleepy. Lights out?",
        "Pip is yawning. Lights out?",
        "Pip is drowsy. Lights out?",
    }


NEEDS = {
    "hunger": ("hungry", "tummy", "meal"),
    "happiness": ("play", "game"),
    "energy": ("Lights out",),
    "dirty": ("clean", "wash", "Bath"),
    "sick": ("medicine", "Medicine", "sick"),
}


def test_call_phrasings_fit_end_and_name_the_need():
    # Fresh-expand E11: 3 per reason, each a sentence that fits with a 12-letter name
    # and says what the pet needs.
    for reason, pool in notify.CALLS.items():
        assert len(pool) == 3
        for template in pool:
            text = template.format(name="W" * 12)
            assert len(text) <= 40, text
            assert text[-1] in ".!?", text
            assert any(word in text for word in NEEDS[reason]), text
            friend = notify.to_friend(text, "sunbeam")
            assert friend.endswith(text[-1]) and ", sunbeam" in friend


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
    assert text == "Happy Halloween! Pip is dressed up and ready to trick or treat 🎃"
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
    assert text == "Happy Thanksgiving! Pip is thankful for you 🦃"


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
    assert lights == "The winter lights are up! Pip is all aglow ✨"
    assert treat == "Winter lights day! Pip saved you a star cookie ✨"
    for text in (lights, treat):
        assert not any(w in text for w in ("Christmas", "Hanukkah", "New Year"))
        assert notify.to_friend(text, "bean") == text


def test_a_friend_is_told_by_nickname():
    assert notify.to_friend("Pip is hungry!", "sunbeam") == "Pip is hungry, sunbeam!"
    assert (
        notify.to_friend("Pip is sleepy. Lights out?", "bean")
        == "Pip is sleepy. Lights out, bean?"
    )
    holiday = notify.HOLIDAY_MORNINGS["thanksgiving"].format(name="Pip")
    assert notify.to_friend(holiday, "bean") == holiday


def test_each_pet_talks_its_own_way_and_a_friend_is_still_named():
    """A pet's speech style (model.SPEECH_STYLES) changes only how a call ends:
    the name and the reason's words stay, it still ends in . ! or ?, and the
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
                assert text.startswith("Pip") and text[-1] in ".!?", text
                assert "!!!" not in text and len(text) <= len(plain) + 2, text
                edge = text.rstrip(".!?").rstrip("aeiouy")
                assert edge == plain.rstrip(".!?").rstrip("aeiouy"), text
                friend = notify.to_friend(text, "sunbeam")
                body = text.rstrip(".!?")
                assert friend == f"{body}, sunbeam{text[len(body) :]}", friend
                seen.setdefault(style, set()).add(text)
    assert seen["plain"] == {
        notify.CALLS[r][n].format(name="Pip") for r in notify.CALLS for n in range(3)
    }
    for style in ("bubbly", "soft", "stretchy"):
        assert seen[style] != seen["plain"], style
    assert notify.styled("Pip is hungry!", "soft") == "Pip is hungry."
    assert notify.styled("Pip is hungry!", "bubbly") == "Pip is hungry!!"
    assert notify.to_friend("Pip is hungry!!", "bean") == "Pip is hungry, bean!!"
    assert notify.styled("Pip is hungry!", "stretchy") == "Pip is hungryyy!"
    assert notify.styled("Pip noticed the first frost.", "bubbly") == (
        "Pip noticed the first frost!"
    )
    assert notify.styled("Pip is hungry!", "plain") == "Pip is hungry!"
    trait = "Pip's love of snow runs deep now: ★★"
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
    assert notify.styled("Pip is hungry!", "stretchy") == "Pip is hungryyy!"
    assert notify.styled("Pip needs some medicine!", "stretchy") == (
        "Pip needs some medicine!"
    )
    assert notify.styled("Pip ok... sorry.", "bubbly") == "Pip ok... sorry."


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
    await notify.send(hass, None, "Pip is hungry!", "t", icon_url=look)
    await notify.send(hass, None, "Pip is hungry!", "t")
    assert len(sent) == 2
    assert sent[0].data["data"]["icon_url"] == look
    assert "icon_url" not in sent[1].data["data"]


def test_send_offs_read_well():
    assert (
        notify.send_off("rain", "Pip", "sunbeam")
        == "Pip says: rain today, take an umbrella, sunbeam ☂"
    )
    assert (
        notify.send_off("hot", "Pip", None) == "Pip says: it's a hot one, stay cool! ☀"
    )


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
    return notify.Asking(pet_id, name, f"{name} is hungry!", users, lambda user: nick)


class _Phone:
    def __init__(self) -> None:
        self.sent: list[tuple[list[str], str]] = []

    def send(self, users: list[str], text: str):
        self.sent.append((users, text))
        return asyncio.sleep(0)


def _run(sends: list) -> None:
    async def all_of() -> None:
        await asyncio.gather(*sends)

    asyncio.run(all_of())


def test_a_recall_bundle_names_every_pet_still_asking():
    recalls, phone = notify.Recalls(), _Phone()
    pip = _asking("pip", "Pip", ["me"], nick="sunbeam")
    _run(recalls.update([pip], "pip", 0.0, phone.send))
    assert phone.sent == [(["me"], "Pip is hungry, sunbeam!")]  # one pet: its call
    mochi, bo = _asking("mochi", "Mochi", ["me"]), _asking("bo", "Bo", ["me", "you"])
    later = notify.R.RECALL_HOURS * 3600
    _run(recalls.update([pip, mochi], "mochi", later, phone.send))
    assert phone.sent[-1] == (["me"], "Mochi and Pip would like a visit")
    _run(recalls.update([pip, mochi, bo], "bo", 2 * later, phone.send))
    assert phone.sent[-2:] == [
        (["me"], "Bo, Mochi and Pip would like a visit"),
        (["you"], "Bo is hungry!"),
    ]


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
