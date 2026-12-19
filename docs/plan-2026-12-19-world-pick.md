# Pick a world for a new shell on the card, 2026-12-19 (build plan)

Status (2026-12-19): owner chose "card picker, admins"; W1 to W3 built on the take-turns branch. The release card ceilings rose to 945 kB / 290 kB gz / 240 kB br (the two sheets add 5.5 kB).

Today a world is chosen only in Home Assistant (adding a pet, or Reconfigure), and the
lay sheet's "hatch in a separate shell" copies the parent's world.

## What it does

- **Settings → "add a shell ›"** (admins, not on a shared screen): a sheet lists the
  ready worlds, the ones no pet here lives in first, each with its creatures. A tap
  adds a fresh egg in that world, named like HA's own setup names a new pet, on the
  household's dashboard. The sheet says it's on the shelf. With take turns, the
  third hatch switches it on.
- **The lay sheet's separate shell** gets "hatches in: <world>", the parent's next
  world by default. A creature picked for the egg is kept only when it lives in the
  chosen world; otherwise the egg is a surprise.

Decided without asking: one tap adds (no confirm step: an unwanted egg can be removed
in HA, and the button is admin only); retries of one tap find the same entry
(`request_id`, as the separate shell does).

## Slices

| # | Slice |
| --- | --- |
| W1 | Server: ws `shell_worlds` (admin: ready worlds, used or not, rosters), ws `add_shell` {world, request_id} through a `card_shell` config-flow step, `lay_egg` takes `world` with a `request_id`; tests |
| W2 | Card: the "add a shell ›" link and its sheet; bench in Chromium and Firefox |
| W3 | Card: the lay sheet's world select |
| W4 | Docs (guide, features) and `scripts/ci-gate` |
