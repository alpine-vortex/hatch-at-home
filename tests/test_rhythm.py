"""Each pet's own rhythm: two pets cared for together fall out of step.

Without it, two pets with the same wake time, the same rates and the same care
(fed together, topped up to the same clamp) called, woke and dozed in the same tick
for ever. Each day each pet's hunger and happiness now drain at a pace of their
own, and its day runs a few minutes behind the house's (model.day_rhythm), new
each day so which pet goes first changes too.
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
    return model.Settings(tz=UTC, rhythm_id=pet_id)


@pytest.fixture
def rhythm(monkeypatch):
    """Settings whose pet lives by one fixed rhythm every day."""

    def fixed(*, pace=(1.0, 1.0), lag=0.0, **kwargs) -> model.Settings:
        every_day = model.Rhythm(*pace, lag)
        monkeypatch.setattr(
            model,
            "day_rhythm",
            lambda pet_id, *_: every_day if pet_id else model.Rhythm(),
        )
        return model.Settings(tz=UTC, rhythm_id="pet", **kwargs)

    return fixed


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


def test_the_rhythm_is_new_each_day():
    days = [model.day_rhythm("pet_a", DAY + timedelta(days=n)) for n in range(30)]
    assert days[0] == model.day_rhythm("pet_a", DAY)  # stable across restarts
    for r in days:
        assert 1 - R.PACE_SPREAD <= r.hunger <= 1.0  # never faster than the rates
        assert 1 - R.PACE_SPREAD <= r.happiness <= 1.0
        assert 0 <= r.lag_minutes <= R.LAG_MAX_MINUTES
    assert len(set(days)) == 30
    assert model.day_rhythm("pet_b", DAY) != days[0]
    assert model.day_rhythm("", DAY) == model.Rhythm(1.0, 1.0, 0.0)  # no pet


def test_the_rhythm_spreads_over_its_whole_range():
    """Days fill the range evenly: from the rates down to PACE_SPREAD slower,
    and from no lag to LAG_MAX_MINUTES."""
    days = [
        model.day_rhythm(f"pet_{i % 200}", DAY + timedelta(days=i)) for i in range(4000)
    ]
    for need in ("hunger", "happiness"):
        values = [getattr(r, need) for r in days]
        assert statistics.mean(values) == pytest.approx(
            1 - R.PACE_SPREAD / 2, abs=0.005
        )
        assert min(values) < 1 - 0.9 * R.PACE_SPREAD and max(values) > 0.99
    lags = [r.lag_minutes for r in days]
    assert statistics.mean(lags) == pytest.approx(R.LAG_MAX_MINUTES / 2, abs=0.5)


def test_settings_without_a_rhythm_are_the_plain_rates():
    """Settings built with no rhythm (tests, the balance sim) keep the old pace."""
    settings = model.Settings(tz=UTC)
    assert settings.rhythm(DAY) == model.Rhythm(1.0, 1.0, 0.0)
    assert model.next_wake(at(23), settings) == at(7, day=2)


def test_pace_scales_hunger_and_happiness_decay(rhythm):
    start = at(9)
    pet = hatched(start)
    settings = rhythm(pace=(0.95, 0.9))
    model.advance(pet, start + 2 * HOUR, settings, NoLuck(), max_gap=None)
    assert pet.hunger == pytest.approx(90 - 2 * R.HUNGER_DECAY * 0.95)
    assert pet.happiness == pytest.approx(90 - 2 * R.HAPPINESS_DECAY * 0.9)
    # Energy keeps the rate: the lag parts it (rates.PACE_SPREAD).
    assert pet.energy == pytest.approx(90 - 2 * R.ENERGY_DECAY)


def test_pace_scales_decay_while_asleep(rhythm):
    start = at(1)
    pet = hatched(start)
    pet.asleep = True
    pet.wake_at = at(7)
    settings = rhythm(pace=(0.95, 0.9))
    model.advance(pet, start + 2 * HOUR, settings, NoLuck(), max_gap=None)
    assert pet.hunger == pytest.approx(
        90 - 2 * R.HUNGER_DECAY * R.ASLEEP_HUNGER_FACTOR * 0.95
    )
    assert pet.happiness == pytest.approx(
        90 - 2 * R.HAPPINESS_DECAY * R.ASLEEP_HAPPINESS_FACTOR * 0.9
    )


def test_a_lagging_pet_wakes_after_wake_time(rhythm):
    settings = rhythm(lag=12.5)
    assert model.next_wake(at(23), settings) == at(7, 12, day=2) + 30
    # In the lag itself the morning's wake is still ahead, not tomorrow's.
    assert model.next_wake(at(7, 5), settings) == at(7, 12) + 30
    assert model.next_wake(at(7, 13), settings) == at(7, 12, day=2) + 30


def test_each_morning_has_its_own_lag():
    """The wake follows that morning's lag, not the night's."""
    settings = model.Settings(tz=UTC, rhythm_id="pet_a")
    for n in range(1, 6):
        morning = DAY + timedelta(days=n)
        expected = (
            at(7, day=1 + n) + model.day_rhythm("pet_a", morning).lag_minutes * MIN
        )
        assert model.next_wake(at(23, day=n), settings) == pytest.approx(expected)


def test_a_lag_past_midnight_wakes_the_same_night(rhythm):
    """A 23:50 wake with a 15-minute lag is 00:05: put to bed at 00:02, it
    wakes three minutes later, not a day after."""
    settings = rhythm(
        lag=15, bedtime=model.parse_hhmm("16:00"), wake_time=model.parse_hhmm("23:50")
    )
    assert model.next_wake(at(0, 2, day=2), settings) == at(0, 5, day=2)
    assert model.next_wake(at(0, 6, day=2), settings) == at(0, 5, day=3)
    assert model.next_wake(at(23, 55), settings) == at(0, 5, day=2)


def test_a_lagging_pet_sleeps_through_its_lag_and_wakes_once(rhythm):
    settings = rhythm(lag=15)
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


def test_a_lagging_pet_dozes_off_later(rhythm):
    """Nobody turns the lights out: it dozes off its lag after the plain pet."""
    dozed = {}
    plain, lagging = model.Settings(tz=UTC), rhythm(lag=15)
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


def pairs(count: int, days: int):
    """Each household's two pets' rhythms, day by day."""
    for i in range(count):
        yield [
            (
                model.day_rhythm(f"house{i}_a", DAY + timedelta(days=n)),
                model.day_rhythm(f"house{i}_b", DAY + timedelta(days=n)),
            )
            for n in range(days)
        ]


def test_most_pairs_of_pets_call_apart():
    """Two pets fed together at the same moment ask for their next meal apart:
    half an hour on average, a tick or less on few days."""
    hours_to_call = (100 - R.CALL_THRESHOLDS["hunger"][0]) / R.HUNGER_DECAY
    gaps = [
        abs(hours_to_call / a.hunger - hours_to_call / b.hunger) * 60
        for days in pairs(200, 14)
        for a, b in days
    ]
    assert statistics.mean(gaps) > 25
    assert sum(g < R.TICK_MINUTES for g in gaps) / len(gaps) < 0.15


def test_which_pet_goes_first_is_new_each_day():
    """Not predictable: for two pets with no lean, the pet that gets hungry
    first, bored first or wakes first changes from day to day, a coin toss,
    never one pet day after day. (A fair coin over 14 days averages about 60%
    for the likelier side.) A lean tilts the pace, not the lag: see
    test_the_leaner_tends_to_ask_first_but_not_always."""
    for need in ("hunger", "happiness", "lag_minutes"):
        shares = []
        for days in pairs(500, 14):
            first = [getattr(a, need) < getattr(b, need) for a, b in days]
            shares.append(max(sum(first), len(first) - sum(first)) / len(first))
        assert statistics.mean(shares) < 0.65, need
        assert sum(s == 1.0 for s in shares) / len(shares) < 0.01, need


def test_a_lean_tilts_the_daily_pace_inside_the_range():
    """A lean of 1 drains nearer the rates (hungry or bored sooner), -1 nearer the
    slow end, a lean of 0 as before; always inside the range, and any day can
    still go either way."""
    days = [DAY + timedelta(days=n) for n in range(600)]
    by_lean = {
        lean: [model.day_rhythm("pet_a", d, (lean, -lean)) for d in days]
        for lean in (1.0, 0.0, -1.0)
    }
    assert by_lean[0.0] == [model.day_rhythm("pet_a", d) for d in days]
    for rhythms in by_lean.values():
        for r in rhythms:
            assert 1 - R.PACE_SPREAD <= r.hunger <= 1.0
            assert 1 - R.PACE_SPREAD <= r.happiness <= 1.0
    hunger = {k: statistics.mean(r.hunger for r in v) for k, v in by_lean.items()}
    happy = {k: statistics.mean(r.happiness for r in v) for k, v in by_lean.items()}
    assert hunger[1.0] > hunger[0.0] + 0.01 > hunger[-1.0] + 0.02
    assert happy[-1.0] > happy[0.0] + 0.01 > happy[1.0] + 0.02
    # The lag is not leaned on: the same draw whatever the lean.
    assert [r.lag_minutes for r in by_lean[1.0]] == [
        r.lag_minutes for r in by_lean[-1.0]
    ]
    # Not a fixed order: beside a pet that leans away, the eager pet is still the
    # slower one on plenty of days.
    eager = by_lean[1.0]
    easy = [model.day_rhythm("pet_b", d, (-1.0, 1.0)) for d in days]
    slower = sum(a.hunger < b.hunger for a, b in zip(eager, easy, strict=True))
    assert 0.1 < slower / len(days) < 0.35


def test_the_leaner_tends_to_ask_first_but_not_always():
    """Two pets fed together each morning, one leaning to hunger and boredom, one
    away from them: after the morning's feed the leaner asks first on most days,
    but the other on plenty, and hardly a house sees the same pet first for two
    weeks. (Before breakfast, who calls first is the wake lag's: unleaned.)"""
    start = at(5)
    leaner_first, one_way, houses = [], 0, 30

    def asleep(pet_id: str, lean: float) -> tuple[model.PetState, model.Settings]:
        settings = model.Settings(tz=UTC, rhythm_id=pet_id, rhythm_lean=(lean, lean))
        pet = hatched(start)
        pet.asleep, pet.wake_at = True, model.next_wake(start, settings)
        return pet, settings

    for i in range(houses):
        logs = live([asleep(f"h{i}_a", 1.0), asleep(f"h{i}_b", -1.0)], start, 14)
        for need in ("hunger", "happiness"):
            firsts = [
                {
                    datetime.fromtimestamp(t, UTC).day: t
                    for t in reversed(ticks(log, "call_started", need))
                    if datetime.fromtimestamp(t, UTC).hour >= 9
                }
                for log in logs
            ]
            days = [d for d in firsts[0] if d in firsts[1]]
            a_first = [
                firsts[0][d] < firsts[1][d]
                for d in days
                if firsts[0][d] != firsts[1][d]
            ]
            leaner_first.append(sum(a_first) / len(a_first))
            one_way += sum(a_first) in (0, len(a_first))
    assert 0.6 < statistics.mean(leaner_first) < 0.9
    assert one_way / (houses * 2) < 0.1


def test_no_two_pets_share_their_mornings_for_long():
    """Two pets wake in the same tick now and then (a fifth of mornings or less),
    but never the same pair morning after morning: over two weeks no pair of 500
    shares even half its mornings."""
    tick = R.TICK_MINUTES
    worst, same = 0, 0
    for days in pairs(500, 14):
        together = sum(a.lag_minutes // tick == b.lag_minutes // tick for a, b in days)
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
    leans = [entry.runtime_data.character.lean for entry in entries]
    assert (pip.rhythm_lean, mew.rhythm_lean) == tuple(leans)  # each its own lean
    assert leans[0] != leans[1]
    today = dt_util.now().date()
    assert pip.rhythm(today) == model.day_rhythm("pet_pip", today, leans[0])
    assert mew.rhythm(today) == model.day_rhythm("pet_mew", today, leans[1])
    assert pip.rhythm(today) != mew.rhythm(today)
    diag = await async_get_config_entry_diagnostics(hass, entries[0])
    assert diag["now"]["rhythm_today"] == pip.rhythm(today)._asdict()
