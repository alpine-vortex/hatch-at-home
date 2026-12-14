"""Each pet's own rhythm: two pets cared for together fall out of step.

Without it, two pets with the same wake time, the same rates and the same care
(fed together, topped up to the same clamp) called, woke and dozed in the same tick
for ever. Each pet's needs now run a little faster or slower, and its day a few
minutes behind the house's, the same for its whole life (model.rhythm).
"""

from __future__ import annotations

from datetime import UTC, datetime
import random
import statistics

import pytest

from custom_components.virtual_pet import model, rates as R

pytestmark = pytest.mark.own_rhythm

HOUR = 3600.0
MIN = 60.0
TICK = R.TICK_MINUTES * MIN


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
    pace, lag = model.rhythm(pet_id)
    return model.Settings(tz=UTC, pace=pace, lag_minutes=lag)


def live(pets: list[tuple[model.PetState, model.Settings]], start: float, days: int):
    """Tick the pets together as the coordinators do, feeding and playing with
    each to the same level at 07:30 (after any lag). Returns each pet's
    (type, reason, tick)."""
    seen: list[list[tuple[str, str | None, float]]] = [[] for _ in pets]
    t = start
    while t < start + days * 24 * HOUR:
        t += TICK
        for (pet, settings), log in zip(pets, seen, strict=True):
            for e in model.advance(pet, t, settings, NoLuck(), max_gap=None):
                log.append((e["type"], e.get("reason"), t))
            clock = datetime.fromtimestamp(t, UTC)
            if (clock.hour, clock.minute) == (7, 30):
                pet.hunger = pet.happiness = 60.0
    return seen


def first(log, kind: str, reason: str | None = None) -> list[float]:
    return [t for k, r, t in log if k == kind and (reason is None or r == reason)]


def test_rhythm_is_the_pets_own_for_life():
    pace, lag = model.rhythm("pet_a")
    assert model.rhythm("pet_a") == (pace, lag)  # stable across restarts
    assert set(pace) == set(model.PACED)
    for factor in pace.values():
        assert 1 - R.PACE_SPREAD <= factor <= 1.0  # never faster than the rates
    assert 0 <= lag <= R.LAG_MAX_MINUTES
    assert model.rhythm("pet_b") != (pace, lag)


def test_rhythm_spreads_over_its_whole_range():
    """Pets fill the range evenly: from the rates down to PACE_SPREAD slower,
    and from no lag to LAG_MAX_MINUTES."""
    rhythms = [model.rhythm(f"pet_{i}") for i in range(4000)]
    for stat in model.PACED:
        paces = [p[stat] for p, _ in rhythms]
        assert statistics.mean(paces) == pytest.approx(1 - R.PACE_SPREAD / 2, abs=0.005)
        assert min(paces) < 1 - 0.9 * R.PACE_SPREAD and max(paces) > 0.99
    lags = [lag for _, lag in rhythms]
    assert statistics.mean(lags) == pytest.approx(R.LAG_MAX_MINUTES / 2, abs=0.5)


def test_settings_without_a_rhythm_are_the_plain_rates():
    """Settings built with no rhythm (tests, the balance sim) keep the old pace."""
    settings = model.Settings(tz=UTC)
    assert settings.pace == {}
    assert settings.lag_minutes == 0.0
    assert model.next_wake(at(23), settings) == at(7, day=2)


def test_pace_scales_each_needs_decay():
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


def test_a_lagging_pet_wakes_after_wake_time():
    settings = model.Settings(tz=UTC, lag_minutes=12.5)
    assert model.next_wake(at(23), settings) == at(7, 12, day=2) + 30
    # In the lag itself the morning's wake is still ahead, not tomorrow's.
    assert model.next_wake(at(7, 5), settings) == at(7, 12) + 30
    assert model.next_wake(at(7, 13), settings) == at(7, 12, day=2) + 30


def test_a_lagging_pet_sleeps_through_its_lag_and_wakes_once():
    settings = model.Settings(tz=UTC, lag_minutes=15)
    start = at(22)
    pet = hatched(start)
    model.advance(pet, start, settings, NoLuck(), max_gap=None)
    pet.asleep, pet.wake_at = True, model.next_wake(start, settings)
    woke = []
    t = start
    while t < at(9, day=2):
        t += TICK
        for e in model.advance(pet, t, settings, NoLuck(), max_gap=None):
            if e["type"] == "woke_up":
                woke.append((e["how"], t))
    assert woke == [("morning", at(7, 15, day=2))]


def test_a_lagging_pet_dozes_off_later():
    """Nobody turns the lights out: it dozes off its lag after the plain pet."""
    plain, lagging = model.Settings(tz=UTC), model.Settings(tz=UTC, lag_minutes=15)
    dozed = {}
    for name, settings in (("plain", plain), ("lagging", lagging)):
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
    two logs are the same tick for tick; with each pet's rhythm they part."""
    start = at(5)

    def asleep(settings):
        pet = hatched(start)
        pet.asleep, pet.wake_at = True, model.next_wake(start, settings)
        return pet, settings

    def twins(settings_a, settings_b):
        return live([asleep(settings_a), asleep(settings_b)], start, 3)

    plain_a, plain_b = twins(model.Settings(tz=UTC), model.Settings(tz=UTC))
    assert plain_a == plain_b  # lockstep, the way it was

    a, b = twins(
        paced("01JPETAAAAAAAAAAAAAAAAAAAA"), paced("01JPETBBBBBBBBBBBBBBBBBBBB")
    )
    for kind, reason in (
        ("call_started", "hunger"),
        ("call_started", "happiness"),
        ("woke_up", None),
        ("fell_asleep", None),
    ):
        times_a, times_b = first(a, kind, reason), first(b, kind, reason)
        assert times_a and times_b, (kind, reason)
        assert not set(times_a) & set(times_b), (kind, reason, times_a, times_b)


def test_most_pairs_of_pets_call_apart():
    """Across many households, two pets fed together at the same moment ask for
    their next meal apart: half an hour on average, a tick or less for few pairs."""
    hours_to_call = (100 - R.CALL_THRESHOLDS["hunger"][0]) / R.HUNGER_DECAY
    gaps = []
    for i in range(1000):
        pa, _ = model.rhythm(f"house{i}_a")
        pb, _ = model.rhythm(f"house{i}_b")
        gap = abs(hours_to_call / pa["hunger"] - hours_to_call / pb["hunger"]) * 60
        gaps.append(gap)
    assert statistics.mean(gaps) > 25
    assert sum(g < R.TICK_MINUTES for g in gaps) / len(gaps) < 0.15


async def test_two_pets_in_one_house_get_their_own_rhythm(hass) -> None:
    """The coordinator gives each pet the rhythm of its own id, and every model
    call it makes reads it through its settings."""
    from homeassistant.const import CONF_NAME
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
    assert (pip.pace, pip.lag_minutes) == model.rhythm("pet_pip")
    assert (mew.pace, mew.lag_minutes) == model.rhythm("pet_mew")
    assert (pip.pace, pip.lag_minutes) != (mew.pace, mew.lag_minutes)
    diag = await async_get_config_entry_diagnostics(hass, entries[0])
    assert diag["now"]["rhythm"] == {"pace": pip.pace, "lag_minutes": pip.lag_minutes}
