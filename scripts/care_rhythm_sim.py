"""Seven days after hatching, against the real model, for ten care rhythms.

Run from the repo root with the dev venv:
    .venv/bin/python scripts/care_rhythm_sim.py              # the table
    .venv/bin/python scripts/care_rhythm_sim.py --json OUT   # plus the raw runs

Rhythms (balance_sim.py's own policies, so a visit is the same visit; ten in all):
  frequent        looks every five minutes (balance_sim `careful`)
  twice_8_18      visits at 08:00 and 18:00
  twice_8_20      visits at 08:00 and 20:00
  twice_7_20      visits at 07:00 and 20:00
  twice_9_21      visits at 09:00 and 21:00
  missed_evening  08:00 and 18:00, but the Wednesday evening visit is skipped
  absent_3d       frequent for two days, then nobody for five (no sitter)
  absent_sitter   as absent_3d with the sitter in
  neglect         nobody at all
  feeds_only      meals at 08:00 and 18:00, no cleaning, play or medicine

Assumptions: seven days from the hatch; every visit policy is balance_sim's, so a
visit feeds under 60 hunger, cleans, doses and plays under 60 happiness, and the
last visit of the day puts the pet to bed with lights out (08:00 and 20:00 puts
it to bed at 20:00; `frequent` follows the bedtime rule). `absent_3d` and
`absent_sitter` are two attentive days and then five days with nobody home (the
sitter in the second). The return table starts a careful visitor from the day-7
snapshot and stops at five days.

Per run: every missed call by cause, illness episodes by cause, hours sick and
hours out of the healthy weight band, the weight and health at day 7, the
longest wait for medicine after getting sick, and how long the pet had poop
waiting while a visit would have cleaned it (poop_wait_h).
"""

from __future__ import annotations

import argparse
from collections import Counter
import copy
from datetime import datetime
import json
from pathlib import Path
import random
import statistics
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import balance_sim as B  # noqa: E402

M = B.M
T0, TICK, SETTINGS = B.T0, B.TICK, B.SETTINGS
DAYS = 7
SEEDS = range(1, 31)


def visits(hours: tuple[int, ...], skip: tuple[int, int] | None = None):
    """A visit policy. skip: (weekday, hour) of one visit that does not happen."""

    def policy(s, t, rng):
        local = datetime.fromtimestamp(t, SETTINGS.tz)
        if skip and (local.weekday(), local.hour) == skip:
            return
        B.casual(s, t, rng, visits=hours)

    return policy


def absent(sitter: bool):
    def policy(s, t, rng):
        if (t - T0) / 86400 < ABSENT_FROM[0]:
            B.careful(s, t, rng)
        elif sitter:
            s.away = True

    return policy


def feeds_only(s, t, rng):
    """Feeds at 08:00 and 18:00, never cleans, plays or doses: poop piles up."""
    local = datetime.fromtimestamp(t, SETTINGS.tz)
    if local.hour in (8, 18) and local.minute < TICK // 60 and not s.asleep:
        if s.hunger < 60:
            B.act(s, "feed", t, rng)
        if local.hour == 18:
            M.set_lights_out(s, True, t, SETTINGS)


ABSENT_FROM = [0.0]  # set per run: days after hatching when care stops

RHYTHMS = {
    "frequent": B.careful,
    "twice_8_18": visits((8, 18)),
    "twice_8_20": visits((8, 20)),
    "twice_7_20": visits((7, 20)),
    "twice_9_21": visits((9, 21)),
    "missed_evening": visits((8, 18), skip=(2, 18)),
    "absent_3d": absent(False),
    "absent_sitter": absent(True),
    "neglect": B.neglect,
    "feeds_only": feeds_only,
}


def hatch(seed: int):
    rng = random.Random(seed)
    s = M.PetState.new("p", T0)
    t = T0
    while M.life_stage(s) == "egg":
        t += TICK
        M.advance(s, t, SETTINGS, rng)
    return s, t, rng


def run(name: str, seed: int) -> dict:
    s, t, rng = hatch(seed)
    start = t
    ABSENT_FROM[0] = (t - T0) / 86400 + 2
    policy = RHYTHMS[name]
    misses: Counter = Counter()
    sick_causes: Counter = Counter()
    sick_h = off_h = poop_wait_h = 0.0
    sick_since = None
    recoveries: list[float] = []
    min_health = 100.0
    while t < start + DAYS * 86400:
        t += TICK
        for e in M.advance(s, t, SETTINGS, rng):
            if e["type"] == "care_miss":
                misses[e["reason"]] += 1
            elif e["type"] == "became_sick":
                sick_causes[e["cause"]] += 1
        if s.sick and sick_since is None:
            sick_since = t
        if not s.sick and sick_since is not None:
            recoveries.append((t - sick_since) / 3600)
            sick_since = None
        sick_h += TICK / 3600 * s.sick
        off_h += TICK / 3600 * (M.weight_band(s) != "healthy")
        poop_wait_h += TICK / 3600 * bool(s.poops)
        min_health = min(min_health, s.health)
        policy(s, t, rng)
    back = recover(s, t, rng)
    return {
        "return": back,
        "rhythm": name,
        "seed": seed,
        "misses": dict(misses),
        "dirty_misses": misses["dirty"],
        "all_misses": sum(misses.values()),
        "sick_episodes": dict(sick_causes),
        "sick_h": round(sick_h, 1),
        "unrecovered_h": round((t - sick_since) / 3600, 1) if sick_since else 0,
        "sick_at_end": bool(s.sick),
        "recovery_h": [round(r, 1) for r in recoveries],
        "off_band_h": round(off_h, 1),
        "poop_wait_h": round(poop_wait_h, 1),
        "min_health": round(min_health),
        "health": round(s.health),
        "weight": round(s.weight),
        "band": M.weight_band(s),
    }


def recover(s, t, rng) -> dict:
    """A scripted return from the day-seven snapshot: someone comes home and
    looks after the pet with balance_sim's `careful` policy (every five minutes).
    Reports the hours until it is well (not sick, health 80+, healthy weight,
    hunger 60+) and the actions it took; capped at five days."""
    s = copy.deepcopy(s)
    s.away = False
    rng = copy.deepcopy(rng)
    acts: Counter = Counter()
    real_act = B.act

    def counting(state, action, when, r):
        result = real_act(state, action, when, r)
        if result == M.OK:
            acts[action] += 1
        return result

    B.act = counting
    start = t
    well_at = None
    try:
        while t < start + 5 * 86400:
            t += TICK
            M.advance(s, t, SETTINGS, rng)
            B.careful(s, t, rng)
            if (
                not s.sick
                and s.health >= 80
                and M.weight_band(s) == "healthy"
                and s.hunger >= 60
            ):
                well_at = t
                break
    finally:
        B.act = real_act
    return {
        "hours_to_well": round((well_at - start) / 3600, 1) if well_at else None,
        "actions": dict(acts),
    }


def mean(rows, key):
    return statistics.fmean(r[key] for r in rows)


def table(runs: list[dict]) -> str:
    out = [
        "| rhythm | misses | dirty | hunger | happy | energy | sick | by poop | by neglect | "
        "sick h | off-band h | poop wait h | min health | health | weight | runs with a dirty miss |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for name in RHYTHMS:
        rows = [r for r in runs if r["rhythm"] == name]

        def m(reason, rows=rows):
            return statistics.fmean(r["misses"].get(reason, 0) for r in rows)

        def c(cause, rows=rows):
            return statistics.fmean(r["sick_episodes"].get(cause, 0) for r in rows)

        sick = statistics.fmean(sum(r["sick_episodes"].values()) for r in rows)
        out.append(
            f"| {name} | {mean(rows, 'all_misses'):.2f} | {m('dirty'):.2f} | {m('hunger'):.2f} | "
            f"{m('happiness'):.2f} | {m('energy'):.2f} | {sick:.2f} | {c('poop'):.2f} | "
            f"{c('neglect'):.2f} | {mean(rows, 'sick_h'):.1f} | {mean(rows, 'off_band_h'):.1f} | "
            f"{mean(rows, 'poop_wait_h'):.1f} | {mean(rows, 'min_health'):.0f} | "
            f"{mean(rows, 'health'):.0f} | {mean(rows, 'weight'):.0f} | "
            f"{sum(1 for r in rows if r['dirty_misses'])}/{len(rows)} |"
        )
    return "\n".join(out)


def return_table(runs: list[dict]) -> str:
    out = [
        "| rhythm | sick at the day-7 snapshot (s.sick) | hours to well (mean of those that recover) | not well in 5 days | medicine | clean | feed | play |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for name in RHYTHMS:
        rows = [r for r in runs if r["rhythm"] == name]
        got = [r["return"]["hours_to_well"] for r in rows]
        ok = [h for h in got if h is not None]

        def a(kind, rows=rows):
            return statistics.fmean(r["return"]["actions"].get(kind, 0) for r in rows)

        out.append(
            f"| {name} | {sum(1 for r in rows if r['sick_at_end'])}/{len(rows)} | "
            f"{statistics.fmean(ok) if ok else float('nan'):.1f} | {len(got) - len(ok)}/{len(got)} | "
            f"{a('medicine'):.1f} | {a('clean'):.1f} | {a('feed'):.1f} | {a('play'):.1f} |"
        )
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", help="write every run to this file")
    ap.add_argument("--seeds", type=int, default=len(SEEDS))
    ap.add_argument("--poop-call", type=int, help="POOP_CALL_MINUTES to try")
    ap.add_argument("--poop-old", type=int, help="POOP_OLD_MINUTES to try")
    ap.add_argument("--poop-reply", type=int, help="POOP_REPLY_MINUTES to try")
    args = ap.parse_args()
    if args.poop_call:
        M.R.POOP_CALL_MINUTES = args.poop_call
    if args.poop_old:
        M.R.POOP_OLD_MINUTES = args.poop_old
    if args.poop_reply:
        M.R.POOP_REPLY_MINUTES = args.poop_reply
    runs = [run(n, seed) for n in RHYTHMS for seed in list(SEEDS)[: args.seeds]]
    print(table(runs))
    print("\nReturn from the day-7 snapshot (careful visitor, 5-day cap):\n")
    print(return_table(runs))
    if args.json:
        Path(args.json).write_text(json.dumps(runs, indent=1))


if __name__ == "__main__":
    main()
