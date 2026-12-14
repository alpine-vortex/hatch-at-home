"""Each pet's own rhythm: two pets cared for together fall out of step.

Without it, two pets with the same wake time, the same rates and the same care
(fed together, topped up to the same clamp) called, woke and dozed in the same tick
for ever. Each pet's hunger and happiness now drain at a pace of its own, for life
(model.rhythm), and its day runs a few minutes behind the house's, a new amount
each day (model.day_lag).
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
import random
import statistics

import pytest

from custom_components.virtual_pet import model, rates as R

pytestmark = pytest.mark.own_rhythm

HOUR = 3600.0
MIN = 60.0
TICK = R.TICK_MINUTES * MIN
DAY = date(2026, 10, 1)


class NoLuck(random.Random):
    """Chance never fires (no fake or lonely call, no sickness): every call is a
    need crossing its line, so the times are the rhythm's alone."""

    def random(self) -> float:
        return 0.999999

    def uniform(self, a: float, b: float) -> float:
        return (a + b) / 2


def at(hour: int, minute: int = 0, day: int = 1) -> float:
    return datetime(2026, 10, day, hour, minute, tzinfo=UTC).timestamp()


def hatched(now: float) -> model.PetState:
    pet = model.PetState.new("Pip", now)
    pet.age_hours = 30.0
    pet.hunger = pet.happiness = pet.energy = 90.0
    return pet


def paced(pet_id: str) -> model.Settings:
    return model.Settings(tz=UTC, pace=model.rhythm(pet_id), rhythm_id=pet_id)


@pytest.fixture
def lag(monkeypatch):
    """Settings whose pet lags by a fixed number of minutes every day."""

    def lagging(minutes: float, **kwargs) -> model.Settings:
        monkeypatch.setattr(
            model, "day_lag", lambda pet_id, day: minutes if pet_id else 0.0
        )
        return model.Settings(tz=UTC, rhythm_id="pet", **kwargs)

    return lagging


def live(pets: list[tuple[model.PetState, model.Settings]], start: float, days: int):
    """Tick the pets together as the coordinators do, feeding and playing with
    each to the same level at 08:00 (after any lag). Returns each pet's
    (type, reason, tick)."""
    seen: list[list[tuple[str, str | None, float]]] = [[] for _ in pets]
    t = start
    while t < start + days * 24 * HOUR:
        t += TICK
        for (pet, settings), log in zip(pets, seen, strict=True):
            for e in model.advance(pet, t, settings, NoLuck(), max_gap=None):
                log.append((e["type"], e.get("reason"), t))
            clock = datetime.fromtimestamp(t, UTC)
            if (clock.hour, clock.minute) == (8, 0):
                pet.hunger = pet.happiness = 60.0
    return seen


def ticks(log, kind: str, reason: str | None = None) -> list[float]:
    return [t for k, r, t in log if k == kind and (reason is None or r == reason)]


def test_the_pace_is_the_pets_own_for_life():
    pace = model.rhythm("pet_a")
    assert model.rhythm("pet_a") == pace  # stable across restarts
    assert set(pace) == set(model.PACED) == {"hunger", "happiness"}
    for factor in pace.values():
        assert 1 - R.PACE_SPREAD <= factor <= 1.0  # never faster than the rates
    assert model.rhythm("pet_b") != pace


def test_the_lag_is_new_each_day():
    lags = [model.day_lag("pet_a", DAY + timedelta(days=n)) for n in range(30)]
    assert lags[0] == model.day_lag("pet_a", DAY)  # stable across restarts
    assert all(0 <= lag <= R.LAG_MAX_MINUTES for lag in lags)
    assert len(set(lags)) > 25
    assert model.day_lag("pet_b", DAY) != lags[0]
    assert model.day_lag("", DAY) == 0.0  # no pet, no lag


def test_the_rhythm_spreads_over_its_whole_range():
    """Pets fill the range evenly: from the rates down to PACE_SPREAD slower,
    and from no lag to LAG_MAX_MINUTES."""
    paces = [model.rhythm(f"pet_{i}") for i in range(4000)]
    for need in model.PACED:
        values = [p[need] for p in paces]
        assert statistics.mean(values) == pytest.approx(
            1 - R.PACE_SPREAD / 2, abs=0.005
        )
        assert min(values) < 1 - 0.9 * R.PACE_SPREAD and max(values) > 0.99
    lags = [
        model.day_lag(f"pet_{i % 200}", DAY + timedelta(days=i)) for i in range(4000)
    ]
    assert statistics.mean(lags) == pytest.approx(R.LAG_MAX_MINUTES / 2, abs=0.5)


def test_settings_without_a_rhythm_are_the_plain_rates():
    """Settings built with no rhythm (tests, the balance sim) keep the old pace."""
    settings = model.Settings(tz=UTC)
    assert settings.pace == {}
    assert settings.lag_minutes(DAY) == 0.0
    assert model.next_wake(at(23), settings) == at(7, day=2)


def test_pace_scales_hunger_and_happiness_decay():
    start = at(9)
    pet = hatched(start)
    settings = model.Settings(
        tz=UTC, pace={"hunger": 1.1, "happiness": 0.9, "energy": 1.05}
    )
    model.advance(pet, start + 2 * HOUR, settings, NoLuck(), max_gap=None)
    assert pet.hunger == pytest.approx(90 - 2 * R.HUNGER_DECAY * 1.1)
    assert pet.happiness == pytest.approx(90 - 2 * R.HAPPINESS_DECAY * 0.9)
    # Energy keeps the rate: the lag parts it (rates.PACE_SPREAD).
    assert pet.energy == pytest.approx(90 - 2 * R.ENERGY_DECAY)


def test_pace_scales_decay_while_asleep():
    start = at(1)
    pet = hatched(start)
    pet.asleep = True
    pet.wake_at = at(7)
    settings = model.Settings(tz=UTC, pace={"hunger": 1.1, "happiness": 0.9})
    model.advance(pet, start + 2 * HOUR, settings, NoLuck(), max_gap=None)
    assert pet.hunger == pytest.approx(
        90 - 2 * R.HUNGER_DECAY * R.ASLEEP_HUNGER_FACTOR * 1.1
    )
    assert pet.happiness == pytest.approx(
        90 - 2 * R.HAPPINESS_DECAY * R.ASLEEP_HAPPINESS_FACTOR * 0.9
    )


def test_a_lagging_pet_wakes_after_wake_time(lag):
    settings = lag(12.5)
    assert model.next_wake(at(23), settings) == at(7, 12, day=2) + 30
    # In the lag itself the morning's wake is still ahead, not tomorrow's.
    assert model.next_wake(at(7, 5), settings) == at(7, 12) + 30
    assert model.next_wake(at(7, 13), settings) == at(7, 12, day=2) + 30


def test_each_morning_has_its_own_lag():
    """The wake follows that morning's lag, not the night's."""
    settings = model.Settings(tz=UTC, rhythm_id="pet_a")
    for n in range(1, 6):
        morning = DAY + timedelta(days=n)
        expected = at(7, day=1 + n) + model.day_lag("pet_a", morning) * MIN
        assert model.next_wake(at(23, day=n), settings) == pytest.approx(expected)


def test_a_lag_past_midnight_wakes_the_same_night(lag):
    """A 23:50 wake with a 15-minute lag is 00:05: put to bed at 00:02, it
    wakes three minutes later, not a day after."""
    settings = lag(
        15, bedtime=model.parse_hhmm("16:00"), wake_time=model.parse_hhmm("23:50")
    )
    assert model.next_wake(at(0, 2, day=2), settings) == at(0, 5, day=2)
    assert model.next_wake(at(0, 6, day=2), settings) == at(0, 5, day=3)
    assert model.next_wake(at(23, 55), settings) == at(0, 5, day=2)


def test_a_lagging_pet_sleeps_through_its_lag_and_wakes_once(lag):
    settings = lag(15)
    start = at(22)
    pet = hatched(start)
    pet.asleep, pet.wake_at = True, model.next_wake(start, settings)
    woke = []
    t = start
    while t < at(9, day=2):
        t += TICK
        for e in model.advance(pet, t, settings, NoLuck(), max_gap=None):
            if e["type"] == "woke_up":
                woke.append((e["how"], t))
    assert woke == [("morning", at(7, 15, day=2))]


def test_a_lagging_pet_dozes_off_later(lag):
    """Nobody turns the lights out: it dozes off its lag after the plain pet."""
    dozed = {}
    for name, settings in (("plain", model.Settings(tz=UTC)), ("lagging", lag(15))):
        start = at(22)
        pet = hatched(start)
        pet.energy = 100.0
        t = start
        while t < at(2, day=2) and name not in dozed:
            t += TICK
            events = model.advance(pet, t, settings, NoLuck(), max_gap=None)
            if any(e["type"] == "fell_asleep" for e in events):
                dozed[name] = t
    assert dozed["lagging"] - dozed["plain"] == 15 * MIN


def test_two_pets_cared_for_together_fall_out_of_step():
    """The bug: same night, same care, same wake time. With the plain rates the
    two logs are the same tick for tick; with each pet's rhythm few events of
    the two share a tick."""
    start = at(5)

    def asleep(settings):
        pet = hatched(start)
        pet.asleep, pet.wake_at = True, model.next_wake(start, settings)
        return pet, settings

    def twins(settings_a, settings_b):
        return live([asleep(settings_a), asleep(settings_b)], start, 7)

    plain_a, plain_b = twins(model.Settings(tz=UTC), model.Settings(tz=UTC))
    assert plain_a == plain_b  # lockstep, the way it was

    a, b = twins(
        paced("01JPETAAAAAAAAAAAAAAAAAAAA"), paced("01JPETBBBBBBBBBBBBBBBBBBBB")
    )
    shared = total = 0
    for kind, reason in (
        ("call_started", "hunger"),
        ("call_started", "happiness"),
        ("woke_up", None),
        ("fell_asleep", None),
    ):
        times_a, times_b = ticks(a, kind, reason), ticks(b, kind, reason)
        assert times_a and times_b, (kind, reason)
        shared += len(set(times_a) & set(times_b))
        total += len(times_a)
    assert shared / total < 0.25, (shared, total)


def test_most_pairs_of_pets_call_apart():
    """Across many households, two pets fed together at the same moment ask for
    their next meal apart: half an hour on average, a tick or less for few pairs."""
    hours_to_call = (100 - R.CALL_THRESHOLDS["hunger"][0]) / R.HUNGER_DECAY
    gaps = []
    for i in range(1000):
        pa, pb = model.rhythm(f"house{i}_a"), model.rhythm(f"house{i}_b")
        gaps.append(abs(hours_to_call / pa["hunger"] - hours_to_call / pb["hunger"]))
    gaps = [g * 60 for g in gaps]
    assert statistics.mean(gaps) > 25
    assert sum(g < R.TICK_MINUTES for g in gaps) / len(gaps) < 0.15


def test_no_two_pets_share_their_mornings_for_long():
    """Two pets wake in the same tick now and then (a fifth of mornings or less),
    but never the same pair morning after morning: over two weeks no pair of 500
    shares even half its mornings."""
    tick = R.TICK_MINUTES
    worst, same = 0, 0
    for i in range(500):
        together = 0
        for n in range(14):
            day = DAY + timedelta(days=n)
            a, b = model.day_lag(f"house{i}_a", day), model.day_lag(f"house{i}_b", day)
            together += a // tick == b // tick
        worst, same = max(worst, together), same + together
    assert same / (500 * 14) < 0.2
    assert worst < 7


async def test_two_pets_in_one_house_get_their_own_rhythm(hass) -> None:
    """The coordinator gives each pet the rhythm of its own id, and every model
    call it makes reads it through its settings."""
    from homeassistant.const import CONF_NAME
    from homeassistant.util import dt as dt_util
    from pytest_homeassistant_custom_component.common import MockConfigEntry

    from custom_components.virtual_pet.const import DOMAIN
    from custom_components.virtual_pet.diagnostics import (
        async_get_config_entry_diagnostics,
    )

    await hass.config.async_set_time_zone("UTC")
    entries = []
    for name, entry_id in (("Pip", "pet_pip"), ("Mew", "pet_mew")):
        entry = MockConfigEntry(
            domain=DOMAIN,
            title=name,
            data={CONF_NAME: name, "new_pet": True},
            entry_id=entry_id,
        )
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        entries.append(entry)
    pip, mew = (entry.runtime_data.settings for entry in entries)
    assert (pip.pace, pip.rhythm_id) == (model.rhythm("pet_pip"), "pet_pip")
    assert (mew.pace, mew.rhythm_id) == (model.rhythm("pet_mew"), "pet_mew")
    assert pip.pace != mew.pace
    today = dt_util.now().date()
    diag = await async_get_config_entry_diagnostics(hass, entries[0])
    assert diag["now"]["rhythm"] == {
        "pace": pip.pace,
        "lag_minutes_today": model.day_lag("pet_pip", today),
    }
