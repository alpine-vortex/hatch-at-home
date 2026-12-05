// The fresh probe (docs/plan-2026-12-05-daily-variety.md, slice 0): how fresh the daily
// check-in is for an unmapped steady adult, measured on the real card through the bench.
// A dev tool, not a gate or a test: it prints a table and writes dev/bench/out/fresh-probe.json.
//
//   NODE_PATH=/home/poe/nook-e2e/node_modules node scripts/fresh-probe.js [--days 14]
//     [--run reload|resumed|tablet|nostorage|all] [--start 2027-01-11] [--season auto] [--out DIR]
//
// Runs (each one browser storage carried from look to look, as one device; run in parallel):
//   reload     a 07:30, a 13:00 and an 18:30 look of 45 s a day, the page loaded fresh each time
//   resumed    the same looks on one page kept open, the tab hidden between them and shown again
//   tablet     one page left on all day (ticked unwatched between looks, asleep 23:00-07:00),
//              looked at 07:30, 13:00 and 18:30
//   nostorage  as reload, with the browser's storage cleared before every look
// Every look moves the bench's pinned clock (`time`), never __hatchDayShift (it moves only
// turnNow's picks; oncePerDay and the slot clocks read the real Date). The page's timers run
// on that clock too (page.js `virtual`). The server's daily choices come from its own code
// (a small Python helper over model.py): each day's plain dream (model.plain_dream) and a wish
// from model.pick_wish over what an unmapped house can grant (coordinator.wish_options), so
// never yesterday's kind. Nobody taps anything: the wish is never granted.

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { DEFAULTS, normalize } = require("./bench.js"); // builds the card if its parts changed
const { startServer } = require("../dev/bench/server");

const ROOT = path.join(__dirname, "..");
const PET_ID = "bench_entry_0"; // the bench's config entry: the server's pet_id (plain_dream's seed)
const SPECIES = "bird"; // woodland's first: the bench's default pet
const LOOK_S = 45;
const TICK_MS = 700; // the card's own _tick interval
const GAP_TICK_MS = 60000; // a tablet's unwatched day, ticked a minute at a time
const NIGHT_TICK_MS = 15 * 60000; // and its night (asleep)
const SUNSET = "16:45"; // a January sunset, for the scene and the sunset moment
const SUNRISE = "07:45";
const WINDOW_NEW_DAYS = 3; // "a line or move this device hadn't shown in 3 days"
const WINDOW_REPEAT_DAYS = 7; // "every line or opening repeated within 7 days"
const RUNS = ["reload", "resumed", "tablet", "nostorage"];
// Every run looks at 13:00 too (daily-variety 3: the afternoon's beat is measured); the slices 0-2
// tables in the plan's build log had only 07:30 and 18:30 for reload, resumed and nostorage.
const SLOTS = { reload: ["07:30", "13:00", "18:30"], resumed: ["07:30", "13:00", "18:30"], nostorage: ["07:30", "13:00", "18:30"], tablet: ["07:30", "13:00", "18:30"] };

function parseArgs(argv) {
  const opts = { days: 14, run: "all", start: "2027-01-11", season: false, out: path.join(ROOT, "dev", "bench", "out") };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, "");
    const val = argv[++i];
    if (key === "days") opts.days = Number(val);
    else if (key === "run") opts.run = val;
    else if (key === "start") opts.start = val;
    else if (key === "season") opts.season = val === "off" ? false : val;
    else if (key === "out") opts.out = path.resolve(val);
    else throw new Error(`unknown flag --${key}`);
  }
  if (!(opts.days >= 1)) throw new Error("--days wants a number");
  if (opts.run !== "all" && !RUNS.includes(opts.run)) throw new Error(`--run wants ${RUNS.join("|")}|all`);
  if (!/^\d{4}-\d\d-\d\d$/.test(opts.start)) throw new Error("--start wants YYYY-MM-DD");
  return opts;
}

// --- The server's day: dream and wish, from model.py --------------------------

const PY = `
import json, random, sys, types
from datetime import date, timedelta
from custom_components.virtual_pet import model
pet_id, start, days = sys.argv[1], sys.argv[2], int(sys.argv[3])
# An unmapped house (coordinator.wish_options): no music, TV or chores, no rain forecast.
options = set(model.ALWAYS_WISHES)
state = types.SimpleNamespace(wish=None)  # pick_wish reads and writes only state.wish
rng = random.Random(f"probe|{pet_id}")
out = []
for i in range(days):
    day = (date.fromisoformat(start) + timedelta(days=i)).isoformat()
    model.pick_wish(state, day, rng, options)
    out.append({"day": day, "dream": model.plain_dream(pet_id, day), "wish": state.wish["kind"]})
print(json.dumps(out))
`;

function serverDays(start, days) {
  const common = spawnSync("git", ["rev-parse", "--git-common-dir"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
  const tries = [process.env.HATCH_PYTHON, path.join(ROOT, ".venv", "bin", "python"),
    common && path.join(path.resolve(ROOT, common), "..", ".venv", "bin", "python")].filter(Boolean);
  for (const py of tries) {
    if (!fs.existsSync(py)) continue;
    const r = spawnSync(py, ["-c", PY, PET_ID, start, String(days)], { cwd: ROOT, encoding: "utf8" });
    if (r.status === 0) return JSON.parse(r.stdout);
  }
  throw new Error(`no Python that imports custom_components.virtual_pet.model (tried ${tries.join(", ")}; set HATCH_PYTHON)`);
}

// --- Days, looks and the hass each one sees -----------------------------------

const dayOf = (start, i) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10);
const at = (day, hhmm) => Date.parse(`${day}T${hhmm}:00Z`); // the bench's browser runs in UTC
const hash = (text) => [...text].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);

// The bench shot for this moment of day i: today's wish and dream, the day's public moments so
// far (newest first, at fixed times so a rehass doesn't make them new), day or night by the sun.
function shotAt(opts, server, i, t, { asleep = false, seed } = {}) {
  const day = dayOf(opts.start, i);
  const yday = dayOf(opts.start, i - 1);
  const hhmm = new Date(t).toISOString().slice(11, 16);
  const moments = [
    { type: "sunset", at: at(day, SUNSET) },
    { type: "woke_up", how: "morning", at: at(day, "07:00") },
    { type: "fell_asleep", how: "bedtime", napping: false, at: at(yday, "23:00") },
    { type: "sunset", at: at(yday, SUNSET) },
    { type: "fell_asleep", how: "bedtime", napping: false, at: at(day, "23:00") },
  ].filter((m) => m.at <= t).sort((a, b) => b.at - a.at).map((m) => ({ ...m, at: new Date(m.at).toISOString() }));
  const { dream, wish } = server[i];
  return normalize({
    ...DEFAULTS, world: "woodland", species: SPECIES, width: 330, season: opts.season, time: new Date(t).toISOString(), seed,
    scene: hhmm < SUNRISE || hhmm >= SUNSET ? "night" : "day",
    mood: asleep ? "asleep" : "content",
    pet: {
      personality: "mellow", traits: ["early_bird"], trait_levels: { early_bird: 1 },
      age_days: 150 + i, hatched_on: dayOf(opts.start, -150), // past the once-ever lines and the tricks' news
      reason: asleep ? "zzz" : "all good", reason_key: asleep ? "asleep" : "content", // model.py's sentence
      wish: { kind: wish, granted: false, open: true }, dream: { kind: dream }, moments,
    },
  });
}

// --- Driving the page --------------------------------------------------------

async function newPage(browser, base) {
  const context = await browser.newContext({ viewport: { width: 400, height: 900 }, timezoneId: "UTC", locale: "en-US" });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error(`  page error: ${e.message.split("\n")[0]}`));
  return { context, page };
}

// A fresh page load at the look's time, the card mounted for a look (the channel counts as
// heard, this browser's keys kept), then the page's timers moved onto the pinned clock.
async function load(page, base, shot) {
  await page.clock.setFixedTime(new Date(shot.time));
  await page.goto(`${base}/`);
  await page.evaluate(() => { localStorage.setItem("hatch-booted", "1"); });
  await page.evaluate((s) => window.bench.mount(s), shot);
  await page.evaluate(() => window.bench.virtual(true));
}

// The clock moved on from t0 in steps, a tick each. Watched: the log is read back after.
async function play(page, t0, ms, every = TICK_MS) {
  for (let d = every; d <= ms; d += every) {
    await page.clock.setFixedTime(new Date(t0 + d));
    await page.evaluate(() => window.bench.step());
  }
}

async function watch(page, t0) {
  await play(page, t0, LOOK_S * 1000);
  const info = await page.evaluate(() => window.bench.info);
  return {
    said: info.said || [], rest: info.rest || [], acts: (info.acts || []).map(([a, t]) => [a, Math.round((t - t0) / 100) / 10]),
    surfaces: info.surfaces || [], opening: info.opening || null, // the slot's opening, by id (daily-variety 2)
  };
}

const looksOf = (opts, run) => {
  const out = [];
  for (let i = 0; i < opts.days; i++) for (const slot of SLOTS[run]) out.push({ i, day: dayOf(opts.start, i), slot, t: at(dayOf(opts.start, i), slot) });
  return out;
};

// reload / nostorage: a page load per look, the context's storage carried (or cleared first).
async function runReload(browser, base, opts, server, run) {
  const { context, page } = await newPage(browser, base);
  const looks = looksOf(opts, run);
  try {
    for (const [n, L] of looks.entries()) {
      const shot = shotAt(opts, server, L.i, L.t, { seed: hash(`${run}|${L.day}|${L.slot}`) });
      // The first look of the run: this device last looked 12 h ago (the away note's clock). With
      // no storage it never knows.
      shot.look = { carry: true, ...(n === 0 && run !== "nostorage" ? { seenAgo: 12 } : {}) };
      if (run === "nostorage") {
        await page.goto(`${base}/`);
        await page.evaluate(() => localStorage.clear());
      }
      await load(page, base, shot);
      Object.assign(L, await watch(page, L.t));
    }
  } finally {
    await context.close();
  }
  return looks;
}

// resumed: one page; between looks the tab is hidden (document.hidden and its visibilitychange),
// then shown at the next look's time and HA pushes the day's states.
async function runResumed(browser, base, opts, server) {
  const { context, page } = await newPage(browser, base);
  const looks = looksOf(opts, "resumed");
  try {
    for (const [n, L] of looks.entries()) {
      const shot = shotAt(opts, server, L.i, L.t, { seed: hash(`resumed|${opts.start}`) });
      if (n === 0) {
        shot.look = { carry: true, seenAgo: 12 };
        await load(page, base, shot);
      } else {
        await page.clock.setFixedTime(new Date(L.t));
        await page.evaluate(() => window.bench.mark());
        await page.evaluate(() => window.bench.hide(false));
        await page.evaluate((s) => window.bench.rehass(s), shot);
      }
      Object.assign(L, await watch(page, L.t));
      await page.evaluate(() => window.bench.hide(true));
    }
  } finally {
    await context.close();
  }
  return looks;
}

// tablet: one page, never hidden. Between looks it is ticked unwatched; at 23:00 the pet falls
// asleep and at 07:00 it wakes (live moments), so the morning's first look plays at 07:00 to
// nobody, as on a wall.
async function runTablet(browser, base, opts, server) {
  const { context, page } = await newPage(browser, base);
  const looks = looksOf(opts, "tablet");
  let now = null;
  const push = (i, t, asleep) => page.evaluate((s) => window.bench.rehass(s), shotAt(opts, server, i, t, { asleep }));
  // Unwatched from `now` to t (day i's clock), the states pushed at each change: the sunset, lights
  // out (asleep), the wake (a live woke_up), the sunrise, and again at the look itself.
  const until = async (i, t) => {
    const changes = [[i - 1, SUNSET, false], [i - 1, "23:00", true], [i, "07:00", false], [i, SUNRISE, false], [i, SUNSET, false]]
      .map(([d, hhmm, asleep]) => [d, at(dayOf(opts.start, d), hhmm), asleep]).filter(([, e]) => e > now && e < t);
    for (const [d, e, asleep] of [...changes, [i, t, false]]) {
      const night = now >= at(dayOf(opts.start, i - 1), "23:00") && now < at(dayOf(opts.start, i), "07:00");
      await play(page, now, e - now, night ? NIGHT_TICK_MS : GAP_TICK_MS);
      now = e;
      await page.clock.setFixedTime(new Date(now));
      await push(d, now, asleep);
    }
  };
  try {
    for (const [n, L] of looks.entries()) {
      if (n === 0) {
        const shot = shotAt(opts, server, L.i, L.t, { seed: hash(`tablet|${opts.start}`) });
        shot.look = { carry: true, seenAgo: 12 };
        await load(page, base, shot);
      } else {
        await until(L.i, L.t);
        await page.evaluate(() => window.bench.mark());
      }
      Object.assign(L, await watch(page, L.t));
      now = L.t + LOOK_S * 1000;
    }
  } finally {
    await context.close();
  }
  return looks;
}

// --- The report ----------------------------------------------------------------

// What a look showed: its lines (said and the resting line), its moves (each act's parts) and
// its passive surfaces. The opening is its moves in the first 10 s ("none": the pet only stood there).
// A line is counted without the creature's sound it may open with ("tweet! ", "tweet tweet!! "),
// which the card adds now and then: the words are what repeat.
const SOUND = JSON.parse(fs.readFileSync(path.join(ROOT, "custom_components", "virtual_pet", "frontend", "sprites",
  SPECIES, "species.json"), "utf8")).voice?.sound || "";
const SOUND_RE = SOUND ? new RegExp(`^${SOUND}( ${SOUND})*[!?.]+\\s+`, "i") : null;
const words = (x) => (SOUND_RE ? x.replace(SOUND_RE, "") : x);
const linesOf = (L) => [...L.said, ...L.rest].map(words);
const movesOf = (L) => [...new Set(L.acts.flatMap(([a]) => a.split("+")))];
const OPENING_S = 10; // the opening: the moves of a look's first 10 s (the greeting's perk, _firstMove at 6 s)
const openingOf = (L) => L.acts.filter(([, s]) => s <= OPENING_S).map(([a]) => a).join(">") || "none";
// The slow surfaces (daily-variety 4): the season's visitor, the infrared link and the rare glass mark.
const SLOW = new Set(["season-visitor", "link", "glass-mark"]);
const slowOf = (L) => L.surfaces.filter((x) => SLOW.has(x));
const beatsOf = (L) => [...linesOf(L).map((x) => `line:${x}`), ...movesOf(L).map((x) => `move:${x}`), ...L.surfaces.map((x) => `surface:${x}`)];

function report(run, looks) {
  const byDay = (L) => L.i;
  for (const L of looks) {
    const before = looks.filter((P) => P.t < L.t && P.t >= L.t - WINDOW_NEW_DAYS * 864e5);
    const seen = new Set(before.flatMap((P) => [...linesOf(P).map((x) => `line:${x}`), ...movesOf(P).map((x) => `move:${x}`)]));
    L.newIn3d = [...linesOf(L).map((x) => `line:${x}`), ...movesOf(L).map((x) => `move:${x}`)].filter((x) => !seen.has(x));
    const today = looks.filter((P) => P.i === L.i && P.t < L.t);
    L.later = today.length > 0;
    if (L.later) {
      const had = new Set(today.flatMap(beatsOf));
      L.newToday = beatsOf(L).filter((x) => !had.has(x));
      // A line of its own (daily-variety 3): new today and not the look's hello (a page's or a
      // resumed tab's first line; a tablet's later looks have none).
      const hello = run !== "tablet" && L.said[0] ? `line:${words(L.said[0])}` : null;
      L.lineToday = L.newToday.filter((x) => x.startsWith("line:") && x !== hello);
    }
  }
  // Repeats within 7 days: a line (or a slot's opening) on two different days at most 7 apart.
  const repeats = (key, items) => {
    const days = new Map();
    for (const L of looks) for (const x of items(L)) {
      const k = key(L, x);
      if (!days.has(k)) days.set(k, new Set());
      days.get(k).add(byDay(L));
    }
    const out = [];
    for (const [k, set] of days) {
      const d = [...set].sort((a, b) => a - b);
      const gaps = d.slice(1).map((x, j) => x - d[j]);
      const near = gaps.filter((g) => g <= WINDOW_REPEAT_DAYS).length;
      if (near) out.push({ item: k, days: d.length, minGap: Math.min(...gaps), within7: near });
    }
    return out.sort((a, b) => b.days - a.days || a.minGap - b.minGap);
  };
  const lineRepeats = repeats((L, x) => x, (L) => [...new Set(linesOf(L))]);
  const openingRepeats = repeats((L, x) => `${L.slot} ${x}`, (L) => [openingOf(L)]);
  // The plan's targets: no first-look line, hello or resting line again within 3 days; no
  // opening on two days running.
  const within = (k, items, n) => repeats(k, items).filter((r) => r.minGap <= n);
  const firstLooks = (L) => !L.later;
  const hello = within((L, x) => x, (L) => (firstLooks(L) && L.said[0] ? [words(L.said[0])] : []), 3);
  const firstLine = within((L, x) => x, (L) => (firstLooks(L) ? [...new Set(L.said.map(words))] : []), 3);
  const rest = within((L, x) => x, (L) => [...new Set(L.rest.map(words))], 3);
  const openRun = within((L, x) => `${L.slot} ${x}`, (L) => [openingOf(L)], 1);
  const later = looks.filter((L) => L.later);
  return {
    run,
    looks: looks.length,
    fresh3d: looks.filter((L) => L.newIn3d.length).length,
    laterLooks: later.length,
    laterNew: later.filter((L) => L.newToday.length).length,
    laterLine: later.filter((L) => L.lineToday.length).length,
    linesRepeated7d: lineRepeats.length,
    firstLookLineRepeats3d: firstLine.length,
    helloRepeats3d: hello.length,
    restRepeats3d: rest.length,
    openingRepeatsNextDay: openRun.length,
    silentLooks: looks.filter((L) => !L.said.length).length,
    firstLooks: looks.filter(firstLooks).length,
    slowFirst: looks.filter((L) => firstLooks(L) && slowOf(L).length).length, // a day's first look with a slow surface in its 45 s
    noMoveLooks: looks.filter((L) => !L.acts.length).length,
    surfaces: [...new Set(looks.flatMap((L) => L.surfaces))],
    lineRepeats, openingRepeats,
  };
}

function print(opts, results) {
  const pad = (x, n) => String(x).padEnd(n);
  console.log(`fresh probe: ${opts.days} days from ${opts.start}, woodland ${SPECIES} adult (mellow, early_bird), unmapped, season ${opts.season || "off"}`);
  console.log(`${pad("run", 10)}${pad("looks", 7)}${pad("fresh3d", 9)}${pad("laterNew", 10)}${pad("lineNew", 9)}${pad("rep7d", 7)}${pad("hello3d", 9)}${pad("first3d", 9)}${pad("rest3d", 8)}${pad("open1d", 8)}${pad("silent", 8)}${pad("slow1st", 9)}moveless`);
  for (const { totals: t } of results) {
    console.log(`${pad(t.run, 10)}${pad(t.looks, 7)}${pad(`${t.fresh3d}/${t.looks}`, 9)}${pad(t.laterLooks ? `${t.laterNew}/${t.laterLooks}` : "-", 10)}` +
      `${pad(t.laterLooks ? `${t.laterLine}/${t.laterLooks}` : "-", 9)}` +
      `${pad(t.linesRepeated7d, 7)}${pad(t.helloRepeats3d, 9)}${pad(t.firstLookLineRepeats3d, 9)}${pad(t.restRepeats3d, 8)}${pad(t.openingRepeatsNextDay, 8)}${pad(t.silentLooks, 8)}${pad(`${t.slowFirst}/${t.firstLooks}`, 9)}${t.noMoveLooks}`);
  }
  console.log("per day, by slot (F: a line or move new in 3 days; N: a later look with a beat new today; .: neither)");
  for (const { totals: t, looks } of results) {
    const strip = SLOTS[t.run].map((slot) => `${slot} ${looks.filter((L) => L.slot === slot)
      .map((L) => (L.later ? (L.newToday.length ? "N" : ".") : L.newIn3d.length ? "F" : ".")).join("")}`).join("  ");
    console.log(`  ${pad(t.run, 10)}${strip}`);
  }
  const top = new Map();
  for (const { totals: t } of results) {
    for (const r of t.lineRepeats) {
      const k = top.get(r.item) || { item: r.item, days: 0, minGap: 99, runs: [] };
      Object.assign(k, { days: Math.max(k.days, r.days), minGap: Math.min(k.minGap, r.minGap) });
      k.runs.push(t.run);
      top.set(r.item, k);
    }
  }
  console.log("top repeated lines (most days in one run; the shortest gap in days):");
  for (const r of [...top.values()].sort((a, b) => b.days - a.days || a.minGap - b.minGap).slice(0, 8)) {
    console.log(`  ${pad(`${r.days}d gap ${r.minGap}`, 11)}${JSON.stringify(r.item)}`);
  }
  console.log(`openings (slot, moves in the first ${OPENING_S} s: days in the run):`);
  for (const { totals: t } of results) {
    console.log(`  ${pad(t.run, 10)}${t.openingRepeats.length ? t.openingRepeats.slice(0, 3).map((r) => `${r.item}: ${r.days}d`).join("; ") : "none repeats"}`);
  }
  const surf = [...new Set(results.flatMap(({ totals: t }) => t.surfaces))];
  console.log(`surfaces seen in a look: ${surf.length ? surf.join(", ") : "none"}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const started = Date.now();
  const server = serverDays(dayOf(opts.start, 0), opts.days);
  const runs = opts.run === "all" ? RUNS : [opts.run];
  const { server: http, url } = await startServer();
  const browser = await require("playwright").chromium.launch();
  try {
    const results = await Promise.all(runs.map(async (run) => {
      const looks = run === "resumed" ? await runResumed(browser, url, opts, server)
        : run === "tablet" ? await runTablet(browser, url, opts, server)
        : await runReload(browser, url, opts, server, run);
      return { looks, totals: report(run, looks) };
    }));
    print(opts, results);
    fs.mkdirSync(opts.out, { recursive: true });
    const file = path.join(opts.out, "fresh-probe.json");
    fs.writeFileSync(file, JSON.stringify({ opts, server, runs: results.map(({ totals, looks }) => ({ totals,
      looks: looks.map(({ i, t, ...L }) => L) })) }, null, 1));
    console.log(`${file} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
  } finally {
    await browser.close();
    http.close();
  }
}

main().catch((err) => { console.error(err.stack || err.message); process.exit(1); });
