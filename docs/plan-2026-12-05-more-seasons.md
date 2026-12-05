# Plan: new year, spring and summer seasons (daily-variety 7c)

**Status: approved in scope, 2026-12-05** (the owner chose "spring, summer and new year" as
art for [daily variety](plan-2026-12-05-daily-variety.md) slice 7c). This file holds the
detail. Baseline: the card's three seasons (`SEASONS` in `src/card/world.js`: Halloween,
Thanksgiving, winter lights).

**Why.** The card has a season for about 8.5 weeks a year. A season is the cheapest
lasting variety the game has: a costume of the day, a lantern of the day, a flyer, a
visitor, a snack and lines, all with no tap and no setting. Three more seasons bring it
to about 22 weeks.

**Earlier owner answers this keeps** (2026-11-08, the spring/summer scope): neutral
nature themes, not holidays; the windows as written below; the northern bias (by the
viewer's date, as winter is); a treat day each; the duckling and the crab as walkers;
Luna for the big pieces; a pilot first. The pilot (a flower crown and a blossom lantern,
`art/seasonal/pilot-spring/`, commit `a59a0527` on a crew branch) is the style reference
and becomes two of spring's pieces.

## The seasons

| Season | Window | Treat day | Theme | Visitor (walker) | Flyer |
|---|---|---|---|---|---|
| New year | 1-7 Jan | 1 Jan | a fresh start, sparkle | none (confetti) | sparkles (winter's twinkles) |
| Spring | 20 Mar-20 May | 20 Mar | blossom and rain | a duckling | petals |
| Summer | 21 Jun-31 Aug | 21 Jun | sun and the seaside | a shore crab | a bee |

- Winter lights stays 1-31 Dec, so new year follows it with no gap. Its 31 Dec dated line
  ("happy new year soon!") stays.
- New year reuses the birthday party's hat, bunting and confetti (`party_*`), so it needs
  almost no new art: one lantern set (3) and a snack. It's a week, so it stays small.
- Spring and summer each need the full kit, as winter has (`art/seasonal/make_winter.py`):
  4 costumes (64×48), 3 lanterns (120×104), a corner (72×64), a sweet (48×24), a snack
  (128×128), a flyer (2 frames, 68×40), a visitor (2 frames, 68×68) and a bunting
  (96×32). About 16 pieces each; the pilot covers 2 of spring's.

## Slices

| # | Slice | Art | Copy |
|---|---|---|---|
| S1 | New year: the season entry, reused party art, 3 lanterns, a snack | 4 | ~10 lines |
| S2 | Spring: the art kit (Luna, one call at a time, the pilot as reference) | ~14 | |
| S3 | Spring: the season entry, the duckling walker, lines | | ~15 lines |
| S4 | Summer: the art kit | ~16 | |
| S5 | Summer: the season entry, the crab walker, lines | | ~15 lines |

- New year ships first: it is the next date to come (1 Jan).
- Each season is a `SEASONS` entry. The card's season machinery (`card-season.js`) runs
  it; the server's `SEASON_START_LINES` and find tokens already know spring and summer
  by latitude, so no server change is needed except where a slice says so.
- Copy follows the rules in the daily-variety plan (≤ 40 characters, no question, no
  no-nag words) and ships within them (owner, 2026-12-05).

## Tests

- Node: `tests/js/season_trace.test.js` and the season window tests cover each new
  window, including the boundary days (31 Dec → 1 Jan, 20 May → 21 May) and a leap year.
- Bench: `--preset shells` with `season: "<key>"` shots per world at 330 and 420, day and
  night, plus every costume on the species sheet (`scripts/art/costume_sheet.py`).
- card-check: the `winter` section's pattern for each new season (costume, lantern,
  visitor, snack).
- The frontend palette test for every new PNG.
- Art: prompts, logs and run scripts stay in the main checkout's gitignored
  `private-content/art/runs/<run>/`; only finished PNGs are committed.
