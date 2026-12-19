const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { world } = require("./timer_trace");
const src = require("./card-source");

const frontend = path.join(__dirname, "../../custom_components/virtual_pet/frontend");
const worlds = require(path.join(frontend, "worlds.json"));
const extract = (re) => src.match(re)[0];
const utc = (iso) => Date.parse(iso) / 1000;
const methods = [
  "_sceneKey", "_houseHour", "_screenDark", "_visitPlan", "_visitDay", "_visitorDue", "_visitorMissed",
  "_visitorLate", "_visitorTick", "_lateVisitTick", "_playScheduledVisit", "_visitHandled", "_visitorStart", "_visitorEnd",
  "_visitorReport", "_visitorGreet", "_visitorPair", "_partyGuestOf", "_partyGuestPick", "_evening", "_visitSeen",
  "_rainSnailDue", "_rainDay", "_rainSnail",
];
const consts = [
  "VISIT_CHECK_MS", "LATE_VISIT_MS", "PAIR_ODDS", "PAIR_BEHIND_MS", "VISIT_IN_MS", "VISIT_STAY_MS",
  "VISIT_CALM_MS", "VISIT_AFTER_MS", "PARTY_GUEST_ART", "PARTY_GUEST_TURNS",
  "PARTY_GUEST_LINES", "PARTY_GUEST_LTR", "RAIN_SNAIL_LINES", "VISIT_LINES", "TODAY_FROM_HOUR",
  "NIGHT_VISIT_SLOTS", "NIGHT_VISIT_MEMORY",
];

function fixture({ worldKey = "nightsky", time = "2026-12-06T04:30:00Z", shared = false, saved = new Map(), blockWrites = false } = {}) {
  const localStorage = {
    getItem: (k) => saved.get(k),
    setItem(k, v) {
      if (blockWrites) throw new Error("storage blocked");
      saved.set(k, v);
    },
  };
  const ctx = vm.runInNewContext([
    extract(/\nconst VISITOR_PLAY = \{[\s\S]*?\n\};/),
    extract(/\nconst visitorList = [\s\S]*?;\n/),
    extract(/\nconst collectionTiles = [\s\S]*?\n\};/),
    extract(/\nconst hopToday = [\s\S]*?\n\};/),
    extract(/\nfunction oncePerDay\([\s\S]*?\n\}/),
    extract(/\nfunction usedToday\([\s\S]*?\n\}/),
    "({ visitorList, collectionTiles, hopToday, oncePerDay, usedToday })",
  ].join("\n"), { localStorage });
  const sent = [];
  const spoken = [];
  let now = Date.parse(time);
  const w = world({
    methods, consts,
    returns: {
      _visitorFree: true, _visitorLive: true, _freeBody: true, _rareDay: true, _birthdayPrefs: { year: 2026 },
      _questionOn: false, _mayInterrupt: true,
    },
    globals: {
      ...ctx, localStorage, serverNow: () => now, sharedScreen: () => shared,
      turnHash: (key) => Math.floor(Number(key.split("|").at(-1)) / 4), pick: (lines) => lines[0],
      turnPick: (lines) => lines[0], PAIR_LINES: ["two friends ♪"], FLAVOUR: 1,
    },
    fields: {
      _hass: { config: { time_zone: "America/Los_Angeles" }, callWS: async (msg) => sent.push(msg) },
      _worlds: worlds, _line: (_s, _priority, line) => spoken.push(line),
      _lines: (_s, _kind, line) => ({ text: line }), _bag: (_s, _kind, lines) => lines[0],
    },
    slide: (el) => ({
      worldKey, world: worlds[worldKey], house: { visit: null, visit_replay: null },
      screen: el("screen"), seasonBox: el("season"), ids: { device: "dev", "sensor.life_stage": "sensor.pip_life_stage" },
    }),
  });
  w.calm = true;
  w.sandbox.document.createElement = (tag) => {
    const node = w.el(tag, { dataset: {} });
    node.style.setProperty = () => {};
    node.cloneNode = () => w.sandbox.document.createElement(tag);
    return node;
  };
  const paint = (sun, { sleeping = false, rainy = false } = {}) => {
    const states = sun === undefined ? {} : { "sun.sun": { state: sun } };
    const browserDate = new Date(now);
    browserDate.getHours = browserDate.getUTCHours; // the browser is in UTC
    const scene = w.card._sceneKey(states, rainy ? ["rainy"] : [], sleeping, browserDate);
    w.slide.screen.classList.toggle("night", scene === "night");
    w.slide.screen.classList.toggle("dim", scene === "dim");
    return scene;
  };
  const tick = () => {
    w.slide.nextVisitCheck = 0;
    w.card._visitorTick(w.slide, false);
  };
  return Object.assign(w, ctx, { paint, tick, sent, spoken, saved, setTime: (iso) => { now = Date.parse(iso); } });
}

const night = (id = "shootingstar") => ({
  id, day: "2026-12-05", hours: "night",
  from: utc("2026-12-06T04:00:00Z"), until: utc("2026-12-06T07:00:00Z"),
});

test("20:30 in HA's timezone admits all scheduled night visitors without a usable sun", () => {
  for (const worldKey of ["nightsky", "hearth", "terrarium"]) {
    const w = fixture({ worldKey });
    for (const v of w.visitorList(w.slide.world).filter((x) => x.hours === "night")) {
      w.slide.house.visit = night(v.id);
      for (const sun of [undefined, "unknown", "unavailable"]) {
        assert.equal(w.paint(sun, { rainy: true }), "night");
        assert.equal(w.card._visitorDue(w.slide).id, v.id);
      }
      assert.equal(w.paint("above_horizon", { rainy: true }), "rain", "a usable sun state wins");
      assert.equal(w.card._visitorDue(w.slide), null);
    }
  }
  const w = fixture({ time: "2026-12-06T14:00:00Z" }); // 06:00 in HA
  assert.equal(w.paint(undefined, { rainy: true }), "rain");
  assert.equal(w.paint("below_horizon"), "night");
  assert.equal(w.paint(undefined, { sleeping: true }), "dim");
});

test("a late sunset or early bedtime leaves one replay on a matching look, without a report", () => {
  for (const nextNight of [false, true]) {
    const w = fixture();
    w.slide.house.visit = night();
    w.paint(nextNight ? "below_horizon" : "above_horizon");
    if (nextNight) w.card._visitorFree = () => false; // asleep while the window is open
    w.tick();
    assert.equal(w.slide.visitor, undefined);
    w.card._visitorFree = () => true;
    w.setTime(nextNight ? "2026-12-07T04:30:00Z" : "2026-12-06T07:20:00Z");
    w.slide.house.visit_replay = night();
    if (nextNight) w.slide.house.visit = null; // the HA date has rolled over
    w.paint("below_horizon");
    w.tick();
    assert.equal(w.slide.visitor.v.id, "shootingstar");
    assert.equal(w.sent.length, 0);
    assert.equal(w.saved.size, 1, "only the original visit day's flag was written");
    assert.equal([...w.saved.values()][0], String(utc("2026-12-05T00:00:00Z") / 86400));
    w.run(6000);
    w.tick();
    assert.equal(w.slide.visitor, null, "the next look cannot repeat the replay");
  }
});

test("yesterday's replay and today's live visit each play once while both plans are available", () => {
  const beforeLive = fixture({ time: "2026-12-07T03:30:00Z" }); // 19:30 in HA
  const yesterday = night();
  const today = {
    id: "raccoon", day: "2026-12-06", hours: "night",
    from: utc("2026-12-07T04:00:00Z"), until: utc("2026-12-07T07:00:00Z"),
  };
  beforeLive.slide.house = { visit: today, visit_replay: yesterday };
  beforeLive.paint("below_horizon");
  beforeLive.tick();
  assert.equal(beforeLive.slide.visitor?.v.id, yesterday.id);
  assert.equal(beforeLive.sent.length, 0);

  // A fresh card on the same pet sees the same receipts after reload.
  const live = fixture({ time: "2026-12-07T04:30:00Z", saved: beforeLive.saved });
  live.slide.house = { ...beforeLive.slide.house };
  live.paint("below_horizon");
  live.tick();
  assert.equal(live.slide.visitor?.v.id, today.id);
  assert.equal(live.sent.length, 1);
  live.run(6000);
  live.tick();
  assert.equal(live.slide.visitor, null);
  assert.equal(live.sent.length, 1);

  // The older replay can still be returned after the current window ends.
  live.setTime("2026-12-07T07:05:00Z");
  live.tick();
  assert.equal(live.slide.visitor, null);
  live.slide.house.visit_replay = today;
  live.tick();
  assert.equal(live.slide.visitor, null);
  assert.equal(live.sent.length, 1);
});

test("night receipts stay bounded on a card that stays open", () => {
  const w = fixture();
  for (let i = 0; i < 8; i++) {
    const day = `2026-12-${String(5 + i).padStart(2, "0")}`;
    const at = `2026-12-${String(6 + i).padStart(2, "0")}T04:30:00Z`;
    const now = utc(at);
    w.setTime(at);
    w.slide.house.visit = { ...night(), day, from: now - 1800, until: now + 9000 };
    w.paint("below_horizon");
    w.tick();
    assert.equal(w.slide.visitor?.v.id, "shootingstar");
    w.run(6000);
  }
  assert.equal(w.sent.length, 8);
  assert.equal([...w.saved.keys()].filter((key) => key.startsWith("hatch-visit-dev-")).length, 3);
});

test("a legacy date receipt guards a night window through its replay", () => {
  const legacy = new Map([["hatch-visit-dev-Sat Dec 05 2026", "1"]]);
  const w = fixture({ saved: legacy });
  w.slide.house.visit = night();
  w.paint("below_horizon");
  w.tick();
  assert.equal(w.slide.visitor, undefined);
  w.setTime("2026-12-06T07:10:00Z");
  w.slide.house.visit_replay = night();
  w.tick();
  assert.equal(w.slide.visitor, undefined);
  assert.equal(w.sent.length, 0);
  assert.equal(legacy.size, 1);
});

test("a night receipt still blocks a replay when localStorage rejects writes", () => {
  const w = fixture({ blockWrites: true });
  w.slide.house.visit = night();
  w.paint("below_horizon");
  w.tick();
  assert.equal(w.slide.visitor?.v.id, "shootingstar");
  w.run(6000);
  w.setTime("2026-12-06T07:10:00Z");
  w.slide.house.visit_replay = night();
  w.tick();
  assert.equal(w.slide.visitor, null);
  assert.equal(w.sent.length, 1);
});

test("daytime visits still use the existing date key", () => {
  const w = fixture({ worldKey: "woodland", time: "2026-12-05T20:00:00Z" });
  w.slide.house.visit = {
    id: "chickadee", day: "2026-12-05", hours: "day",
    from: utc("2026-12-05T19:00:00Z"), until: utc("2026-12-05T22:00:00Z"),
  };
  w.paint("above_horizon");
  w.tick();
  assert.equal(w.slide.visitor?.v.id, "chickadee");
  assert.equal(w.saved.get("hatch-visit-dev-Sat Dec 05 2026"), "1");
  assert.ok(![...w.saved.keys()].some((key) => key.startsWith("hatch-visit-dev-night-")));
  w.run(6000);
  w.tick();
  assert.equal(w.slide.visitor, null);
  assert.equal(w.sent.length, 1);
});

for (const shared of [true, false]) {
  test(`a live shooting star reports once and is remembered on a ${shared ? "shared" : "personal"} screen`, () => {
    const w = fixture({ shared });
    w.slide.house.visit = night();
    w.paint(undefined);
    w.tick();
    assert.equal(w.slide.visitor.v.id, "shootingstar");
    assert.deepEqual(w.sent.map(({ type }) => type), ["virtual_pet/greeted"]);
    assert.equal(w.card._evening(), true);
    assert.equal(w.card._visitSeen(w.slide), "shooting star");
    w.run(6000);
    w.setTime("2026-12-06T07:10:00Z");
    w.slide.house.visit_replay = night();
    w.tick();
    assert.equal(w.slide.visitor, null, "a live sighting already used the replay flag");
    assert.equal(w.sent.length, 1);
  });
}

for (const [worldKey, data] of Object.entries(worlds)) {
  test(`${worldKey}: local birthday choices greet for the occasion with calm art and no credit`, () => {
    const w = fixture({ worldKey });
    const eligible = new Set();
    for (let i = 0; i < 3; i++) {
      w.card._partyGuestPick(w.slide, i * 4)();
      const v = w.slide.visitor;
      assert.equal(v.party, true);
      assert.equal(v.v.cross, undefined);
      assert.doesNotMatch(v.el.className, /\b(?:in|flap|cross)\b/);
      eligible.add(v.v.id);
      const assets = [...v.el.innerHTML.matchAll(/\/ui\/(\w+\.png)/g)].map((m) => m[1]);
      assert.equal(assets.length, worldKey === "woodland" ? 1 : 2);
      assert.ok(assets.every((asset) => fs.existsSync(path.join(frontend, "ui", asset))));
      w.run(6000);
      assert.equal(w.spoken.at(-1), `party time, ${v.v.name}! ♪`);
    }
    assert.ok(eligible.size >= 2);
    assert.equal(w.sent.length + w.saved.size, 0);
  });

  test(`${worldKey}: same-hours companions and the rain snail preserve the regular roster`, () => {
    const w = fixture({ worldKey, time: "2026-12-05T20:00:00Z" });
    const roster = w.visitorList(data);
    assert.equal(roster.length, 3);
    assert.ok(roster.some((v) => v.leaves && data.finds.some((f) => f.id === v.leaves && !f.gift_only)));
    for (const v of roster) {
      const pal = w.card._visitorPair(w.slide, v);
      if (v.cross) assert.equal(pal, null);
      else {
        assert.equal(pal.hours, v.hours);
        assert.notEqual(pal.id, v.id);
        assert.equal(pal.rain_only, undefined);
      }
    }
    const snail = w.collectionTiles(data, { visitors: ["snail"] }, true).find((t) => t.id === "snail");
    assert.equal(snail.met, true);
    assert.ok(fs.existsSync(path.join(frontend, "ui", `visitor_${snail.artWorld || worldKey}_snail_1.png`)));
    w.slide.house.after_rain = {
      day: "2026-12-05", from: utc("2026-12-05T19:00:00Z"), until: utc("2026-12-05T21:00:00Z"),
    };
    w.paint("above_horizon");
    w.tick();
    assert.equal(w.slide.visitor?.v.id, "snail");
    assert.equal(w.slide.visitor?.rain, true);
    assert.equal(w.sent.length, 0);
    assert.deepEqual([...w.saved.keys()], ["hatch-visit-rain-dev-Sat Dec 05 2026"]);
  });
}
