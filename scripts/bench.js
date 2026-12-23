// The card bench: PNGs of the real hatch-pet-card.js without Home Assistant.
//
//   NODE_PATH=/home/poe/nook-e2e/node_modules node scripts/bench.js --preset shells
//
// See dev/bench/README.md. Needs Playwright with Chromium (this repo has no
// node_modules: point NODE_PATH at a checkout that does).

const fs = require("fs");
const path = require("path");
const { startServer } = require("../dev/bench/server");
// The card is built from src/card/ (gitignored); rebuild if the parts changed.
require("./build-card.js").ensureBuilt();

const ROOT = path.join(__dirname, "..");
const FRONTEND = path.join(ROOT, "custom_components", "virtual_pet", "frontend");
// The card's DRAPE table (shell-data.js), for the tuck sheet's pass rule.
const DRAPE_TABLE = (() => {
  const src = fs.readFileSync(path.join(ROOT, "src", "card", "shell-data.js"), "utf8");
  const body = src.match(/const DRAPE = (\{[\s\S]*?\n\});/)[1];
  return new Function(`return ${body}`)();
})();
const WORLDS = JSON.parse(fs.readFileSync(path.join(FRONTEND, "worlds.json"), "utf8"));
const SHAPES = ["egg", "tank", "house", "porthole", "pad", "moon"];
const FINISHES = ["woodland", "aqua", "grove", "celestial", "dune", "clear", "glitter", "glow", "speckle", "stripes",
  "hearts", "stars", "gingham", "dots", "camo", "waves", "scales", "leaves", "paws", "constellation", "rainbow",
  "twotone", "sunset", "smoke"];
// The server's SHELL_UNLOCKS (rates.py): what a pet below teen has locked.
const SHOW_OFFS = { glitter: "teen", glow: "teen", smoke: "teen", sunset: "teen", constellation: "teen", stars: "teen" };
const PINNED_TIME = "2026-06-15T12:00:00Z"; // a plain June noon: no season, no countdown

const DEFAULTS = {
  species: null, stage: "adult", mood: "content", world: "woodland", scene: "day",
  season: false, pets: 1, width: 420, dpr: 1, time: PINNED_TIME, booted: true,
  clip: "card", view: "card",
};

function speciesData(id) {
  return JSON.parse(fs.readFileSync(path.join(FRONTEND, "sprites", id, "species.json"), "utf8"));
}
const allSpecies = () => fs.readdirSync(path.join(FRONTEND, "sprites"))
  .filter((d) => fs.existsSync(path.join(FRONTEND, "sprites", d, "species.json")));
const worldOf = (species) => Object.keys(WORLDS).find((w) => WORLDS[w].roster.includes(species)) || "woodland";

// Hop of the Day's canned boards (scripts/hop_bench_boards.py) and the twist worlds the built ships cover (ship 4a).
const HOP_BENCH = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "dev", "bench", "hop-boards.json"), "utf8"));
// Each twist world's bench board and its shots past the start: [suffix, label, board pins] (ship 4a: the landing;
// 4b: a crackle half-sunk, a pool in both phases, a ripple's chain, the lantern unlit and lit).
const HOP_TWIST_WORLDS = [
  ["woodland", "hop-adult", [["landed", "after the landing", { moves: "landing" }]]],
  ["hearth", "hearth-hop-adult", [["landed", "after the landing", { moves: "landing" }]]],
  ["terrarium", "terrarium-hop-adult", [["half", "a crackle half-sunk", { moves: "acted" }]]],
  ["tidepool", "tidepool-swim-adult", [["stone", "the pools a stone on the next move", { parity: 0 }],
    ["water", "the pools water on the next move", { parity: 1 }]]],
  ["pond", "pond-hop-adult", [["chain", "after a ripple's chain", { moves: "acted" }]]],
  ["nightsky", "nightsky-glide-adult", [["unlit", "the lantern unlit", { lantern: "unlit" }],
    ["lit", "the lantern lit", { lantern: "lit" }]]],
];
// The world visitors: worlds.json's roster (the play data is the card's).
const VISITORS = Object.fromEntries(Object.entries(WORLDS).map(([w, world]) => [w, world.visitors || []]));
const CROSSERS = new Set(["shootingstar"]); // the card's VISITOR_PLAY with cross: true

// --- Presets ---------------------------------------------------------------

const PRESETS = {
  // Every world's shell in every shape, day and night, at both card widths.
  shells() {
    const out = [];
    for (const width of [420, 330]) {
      for (const world of Object.keys(WORLDS)) {
        for (const shape of SHAPES) {
          for (const scene of ["day", "night"]) {
            out.push({ name: `shells/${width}/${world}-${shape}-${scene}`, group: `shells-${width}`, label: `${world} ${shape} ${scene}`,
              world, shell: { shape }, scene, width });
          }
        }
      }
    }
    return out;
  },
  // Every species, every stage it has, every mood: the creature's screen, frame 1.
  species() {
    const out = [];
    for (const id of allSpecies()) {
      const sp = speciesData(id);
      if (sp.ready === false) continue;
      const world = worldOf(id);
      out.push({ name: `species/${id}/egg`, group: `species-${id}`, label: "egg", species: id, world, stage: "egg", clip: "screen", say: "" });
      for (const stage of sp.stages) {
        for (const mood of sp.moods) {
          out.push({ name: `species/${id}/${stage}-${mood}`, group: `species-${id}`, label: `${stage} ${mood}`,
            species: id, world, stage, mood, clip: "screen", say: "" });
        }
      }
    }
    return out;
  },
  // Species nature N4: every adult with a species.json "signature", its content frame beside the pose's
  // frames 1 and 2 (the card's own _idle, idle.pose), day and night. One sheet per scene.
  signature() {
    const out = [];
    for (const id of allSpecies()) {
      const sp = speciesData(id);
      if (sp.ready === false || !sp.signature?.adult) continue;
      for (const scene of ["day", "night"]) {
        const base = { species: id, world: worldOf(id), scene, width: 330, clip: "screen", say: "", tile: 150, group: `signature-${scene}` };
        out.push({ ...base, name: `signature/${id}-${scene}-content`, label: `${id} content` });
        for (const pose of [1, 2]) {
          out.push({ ...base, idle: { mood: "content", pose }, name: `signature/${id}-${scene}-${pose}`, label: `${id} pose ${pose}` });
        }
      }
    }
    return out;
  },
  // Every shell finish on every world's own shape, day and night, at both card widths:
  // a sheet per world. Keep FINISHES in step with the card's.
  finishes() {
    const out = [];
    for (const world of Object.keys(WORLDS)) {
      for (const finish of FINISHES) {
        for (const width of [420, 330]) {
          for (const scene of ["day", "night"]) {
            out.push({ name: `finishes/${world}/${finish}-${width}-${scene}`, group: `finishes-${world}`,
              label: `${finish} ${width} ${scene}`, world, shell: { finish }, scene, width, clip: "device" });
          }
        }
      }
    }
    return out;
  },
  // Device-alive slice 2: the caps' press states pinned by class (the bench cannot hold `:active`):
  // at rest, every cap down (`pressed`), in flight (`pending`), and a rejected call (`failed`), at 420
  // and 300, day and under reduced motion (the still tones). The five caps are the care four and
  // the lights toy; the rebound itself is a move, so a device row looks at it.
  alive() {
    const out = [];
    const keys = ["feed", "play", "clean", "medicine", "lights"];
    const all = (cls) => Object.fromEntries(keys.map((k) => [k, [cls]]));
    const states = [["rest", {}], ["pressed", all("pressed")], ["pending", all("pending")], ["failed", all("failed")],
      ["mixed", { feed: ["pressed"], play: ["pending"], clean: ["failed"] }]];
    for (const width of [420, 300]) {
      for (const motion of ["", "reduce"]) {
        for (const [state, capClasses] of states) {
          if (motion && state === "rest") continue;
          out.push({ name: `alive/${width}-${state}${motion ? "-reduce" : ""}`, group: `alive-${width}`,
            label: `${state}${motion ? " (reduced motion)" : ""}`, world: "woodland", width, clip: "device",
            capClasses, ...(motion ? { motion } : {}) });
        }
      }
    }
    // Device-alive slice 3B: rain on the inner glass. Rest (the wet sheen), the onset mid-run, the
    // echo, the last bead clearing, and the protected states: a dialogue open, the status sheet, the
    // game picker (the glass is under all three), reduced motion (a still sheen, and an onset that
    // never starts), the switch off (nothing), a dry house and a house that does not say (nothing).
    // `at` is ms into the animation; the shot is the screen, whole, so the layering shows.
    const rain = (name, label, extra) => {
      for (const width of [420, 300]) {
        out.push({ name: `alive/rain-${width}-${name}`, group: `alive-rain-${width}`, label, world: "woodland", width,
          clip: "screen", ...extra });
      }
    };
    rain("dry", "dry (current false)", { deviceFx: { rain: false } });
    rain("unknown", "no device_fx (nothing to paint)", {});
    rain("rest", "rain, the wet sheen", { deviceFx: { rain: true } });
    rain("onset", "rain onset, 600 ms in", { deviceFx: { rain: true, onset: "start", at: 600 } });
    rain("onset-late", "rain onset, 1300 ms in", { deviceFx: { rain: true, onset: "start", at: 1300 } });
    rain("echo", "rain echo (first view 20 s on), 300 ms in", { deviceFx: { rain: true, echo: "start", at: 300 } });
    rain("clear", "rain stopped, the sheen drying, 500 ms in", { deviceFx: { rain: false, onset: "end", at: 500 } });
    rain("dialogue", "rain with a line open", { deviceFx: { rain: true, onset: "start", at: 600 }, say: "oh! it's raining ~" });
    rain("status", "rain, the status sheet open", { deviceFx: { rain: true }, view: "status" });
    rain("games", "rain, the game picker open", { deviceFx: { rain: true }, view: "games" });
    rain("night", "rain at night", { deviceFx: { rain: true }, scene: "night" });
    rain("lit", "rain, the backlight on", { deviceFx: { rain: true }, scene: "night", classes: ["lit"] });
    rain("reduce", "rain, reduced motion (still sheen; no onset)", { deviceFx: { rain: true, onset: "start", at: 600 }, motion: "reduce" });
    rain("off", "rain, screen effects off (nothing)", { deviceFx: { rain: true, onset: "start", at: 600 }, lcd: "off" });
    // Device-alive slice 4B: the other weather keys on the same glass (rain's shots are above), one table
    // row per key, as the card's WEATHER table is: the look at rest, the onset mid-run and late, the echo, the
    // end, a line open over it, a dark shell, reduced motion (the still look, no onset), the switch off.
    // A row is the house's `current` and the length of its onset, so the storm's frames can be looked at in
    // turn (it is the one that must not flash). `at` is ms into the animation. A new key is a row here.
    const WEATHER_LOOKS = {
      snow: { current: { snow: true }, line: "brr, it's snowing ~", frames: [500, 1300, 2200] },
      fog: { current: { fog: true }, line: "I can't see far ~", frames: [600, 1400, 2200] },
      storm: { current: { storm: true }, line: "that sounds loud!", frames: [300, 700, 1200, 1800, 2600] },
      wind: { current: { wind: true }, line: "whoosh ~", frames: [300, 900, 1500] },
    };
    const weather = (key, name, label, extra) => {
      for (const width of [420, 300]) {
        out.push({ name: `alive/${key}-${width}-${name}`, group: `alive-${key}-${width}`, label, world: "woodland", width,
          clip: "screen", ...extra });
      }
    };
    for (const [key, look] of Object.entries(WEATHER_LOOKS)) {
      const fx = (more) => ({ deviceFx: { key, current: look.current, ...more } });
      weather(key, "dry", `${key} false (nothing)`, { deviceFx: { key, current: { [key]: false } } });
      weather(key, "rest", `${key} at rest`, fx({}));
      look.frames.forEach((at, i) => weather(key, `onset-${i + 1}`, `${key} onset, ${at} ms in`, fx({ onset: "start", at })));
      weather(key, "echo", `${key} echo (first view 20 s on), 300 ms in`, fx({ echo: "start", at: 300 }));
      weather(key, "end", `${key} ended, 700 ms in`, { deviceFx: { key, current: { [key]: false }, onset: "end", at: 700 } });
      weather(key, "dialogue", `${key} with a line open`, { ...fx({ onset: "start", at: look.frames[1] }), say: look.line });
      weather(key, "dark", `${key} on a dark shell`, { ...fx({ onset: "start", at: look.frames[1] }), shell: { finish: "smoke" }, scene: "night" });
      weather(key, "reduce", `${key}, reduced motion (the still look; no onset)`, { ...fx({ onset: "start", at: 600 }), motion: "reduce" });
      weather(key, "off", `${key}, screen effects off (nothing)`, { ...fx({ onset: "start", at: 600 }), lcd: "off" });
    }
    weather("storm", "rain", "lightning-rainy: rain and storm together", { deviceFx: { current: { rain: true, storm: true } } });
    weather("snow", "wind", "snow and wind together", { deviceFx: { current: { snow: true, wind: true } } });
    // Device-alive slice 6: the rare glass marks (paw, smudge, edge shadow), generic in every world. Each mark at the gate's
    // own spot and at each fixed spot, at 420 and 330, on a clear, a dark (smoke, night) and a glitter shell, in two worlds
    // (woodland and tidepool), then the protected states: reduced motion (nothing), the switch off (nothing), a mark late in its
    // fade, a mark over the rain's sheen. The shot is the device, whole (the shell shows). `at` is ms into dir-mark-life.
    const mark = (name, label, extra, widths = [420, 330]) => {
      for (const width of widths) {
        out.push({ name: `alive/mark-${width}-${name}`, group: `alive-mark-${width}`, label, world: "woodland", width, clip: "device", ...extra });
      }
    };
    const SHELLS = [["clear", { finish: "clear" }, "day"], ["dark", { finish: "smoke" }, "night"], ["glitter", { finish: "glitter" }, "day"]];
    for (const kind of ["paw", "smudge", "edge"]) {
      for (const [shellName, shell, scene] of SHELLS) {
        mark(`${kind}-${shellName}`, `${kind} on a ${shellName} shell (the gate's spot)`, { glassMark: { kind }, shell, scene });
      }
      for (const world of ["tidepool"]) {
        mark(`${kind}-${world}`, `${kind} in the ${world} world`, { glassMark: { kind }, world });
      }
      for (const spot of ["bl", "br", "ml", "mr"]) {
        mark(`${kind}-at-${spot}`, `${kind} at the ${spot} spot`, { glassMark: { kind, spot } });
      }
    }
    mark("paw-fade", "paw, 21 s in (the fade)", { glassMark: { kind: "paw", at: 21000 } });
    mark("paw-rain", "paw on the wet sheen", { glassMark: { kind: "paw" }, deviceFx: { rain: true } });
    mark("paw-reduce", "reduced motion (nothing)", { glassMark: { kind: "paw" }, motion: "reduce" });
    mark("paw-off", "screen effects off (nothing)", { glassMark: { kind: "paw" }, lcd: "off" });
    // Device-alive slice 4D: the room's keys (the 4C rows) and the moments' rim cues. Lights and the fireplace paint
    // and cue on the rim (the bezel's plastic: clip the device), music and the tv on the glass (clip the screen),
    // heating and cooling are the rim's tint only (no onset, no echo). A row is the house's `current`, the wire kinds
    // if they are not `<key>_started`/`_stopped`, the layer's clip and the length of its onset. A new key is a row here.
    const ROOM_LOOKS = {
      lights: { current: { lights: "on" }, off: { lights: "off" }, kinds: ["lights_on", "lights_off"], clip: "device", frames: [300, 800, 1300] },
      fireplace: { current: { fireplace: true }, kinds: null, clip: "device", frames: [300, 800, 1300] },
      tv: { current: { tv: true }, kinds: null, clip: "screen", frames: [500, 1100, 1700] },
      music: { current: { music: true }, kinds: null, clip: "screen", frames: [500, 1100, 1700] },
    };
    const room = (key, name, label, extra) => {
      for (const width of [420, 300]) {
        out.push({ name: `alive/${key}-${width}-${name}`, group: `alive-${key}-${width}`, label, world: "woodland", width,
          clip: ROOM_LOOKS[key]?.clip || "device", ...extra });
      }
    };
    for (const [key, look] of Object.entries(ROOM_LOOKS)) {
      const fx = (more, current = look.current) => ({ deviceFx: { key, current, ...(look.kinds ? { kinds: look.kinds } : {}), ...more } });
      const off = look.off || { [key]: false };
      room(key, "off-state", `${key} ${look.off ? "off (the dimmed rim)" : "false (nothing)"}`, fx({}, off));
      room(key, "rest", `${key} at rest`, fx({}));
      look.frames.forEach((at, i) => room(key, `onset-${i + 1}`, `${key} onset, ${at} ms in`, fx({ onset: "start", at })));
      room(key, "echo", `${key} echo (first view 20 s on), 300 ms in`, fx({ echo: "start", at: 300 }));
      room(key, "end", `${key} ended, 700 ms in`, fx({ onset: "end", at: 700 }, off));
      room(key, "dark", `${key} on a dark shell`, { ...fx({ onset: "start", at: look.frames[1] }), shell: { finish: "smoke" }, scene: "night" });
      room(key, "reduce", `${key}, reduced motion (the still look; no onset)`, { ...fx({ onset: "start", at: 600 }), motion: "reduce" });
      room(key, "off", `${key}, screen effects off (nothing)`, { ...fx({ onset: "start", at: 600 }), lcd: "off" });
    }
    room("lights", "lit", "lights on, the backlight on (the rim steps aside)", { deviceFx: { key: "lights", current: { lights: "on" } }, scene: "night", classes: ["lit"] });
    room("lights", "dim-lit", "lights off, the backlight on (the rim steps aside)", { deviceFx: { key: "lights", current: { lights: "off" } }, scene: "night", classes: ["lit"] });
    room("heating", "rest", "heating: the warm tint", { deviceFx: { key: "heating", current: { heating: true } } });
    room("heating", "dark", "heating on a dark shell", { deviceFx: { key: "heating", current: { heating: true } }, shell: { finish: "smoke" }, scene: "night" });
    room("heating", "reduce", "heating, reduced motion (the tint stays)", { deviceFx: { key: "heating", current: { heating: true } }, motion: "reduce" });
    room("heating", "off", "heating, screen effects off (nothing)", { deviceFx: { key: "heating", current: { heating: true } }, lcd: "off" });
    room("cooling", "rest", "cooling: the cool tint", { deviceFx: { key: "cooling", current: { cooling: true } } });
    room("cooling", "dark", "cooling on a dark shell", { deviceFx: { key: "cooling", current: { cooling: true } }, shell: { finish: "smoke" }, scene: "night" });
    room("fireplace", "heating", "fireplace and heating together (the warm rim and the tint)", { deviceFx: { key: "fireplace", current: { fireplace: true, heating: true } } });
    // The moments' rim cues, one shot per cue mid-flight (clip: the device), against a light and a dark shell, then
    // the protected states: reduced motion (nothing), the switch off (nothing). `at` is ms into the cue.
    const MOMENT_LOOKS = [
      ["doorbell", "doorbell_live", undefined, "the chime: two notes", [300, 800]],
      ["washer", "appliance_done", "washer", "the washer's tick (left)", [300]],
      ["dryer", "appliance_done", "dryer", "the dryer's tick (middle)", [300]],
      ["dishwasher", "appliance_done", "dishwasher", "the dishwasher's tick (right)", [300]],
      ["machine", "appliance_done", "machine", "an unknown machine: the middle tick", [300]],
      ["heat", "house_answered", "heating", "the heating's wash (warm)", [400, 800]],
      ["cool", "house_answered", "cooling", "the cooling's wash (cool)", [400, 800]],
      ["rotor-out", "robot_out", undefined, "the vacuum out: the rotor turns", [150, 350, 650]],
      ["rotor-home", "robot_home", undefined, "the vacuum home: the rotor slows", [300, 900, 1500]],
    ];
    const momentShot = (name, label, extra) => {
      for (const width of [420, 300]) {
        out.push({ name: `alive/moment-${width}-${name}`, group: `alive-moment-${width}`, label, world: "woodland", width, clip: "device", ...extra });
      }
    };
    for (const [name, moment, variant, label, frames] of MOMENT_LOOKS) {
      frames.forEach((at, i) => momentShot(frames.length > 1 ? `${name}-${i + 1}` : name, `${label}, ${at} ms in`, { momentCue: { moment, variant, at } }));
      momentShot(`${name}-dark`, `${label}, on a dark shell`, { momentCue: { moment, variant, at: frames[0] }, shell: { finish: "smoke" } });
    }
    momentShot("reduce", "the chime, reduced motion (nothing)", { momentCue: { moment: "doorbell_live", at: 300 }, motion: "reduce" });
    momentShot("off", "the chime, screen effects off (nothing)", { momentCue: { moment: "doorbell_live", at: 300 }, lcd: "off" });
    // The moon (FM11), off the wire: a full and a new day, with a house that has no device_fx at all.
    for (const [name, moon, extra] of [["full", "full", {}], ["new", "new", {}], ["full-dark", "full", { shell: { finish: "smoke" }, scene: "night" }],
      ["full-reduce", "full", { motion: "reduce" }], ["full-off", "full", { lcd: "off" }]]) {
      for (const width of [420, 300]) {
        out.push({ name: `alive/moon-${width}-${name}`, group: `alive-moon-${width}`, label: `${moon} moon${name === "full" || name === "new" ? "" : ` (${name})`}`,
          world: "woodland", width, clip: "screen", moon, ...extra });
      }
    }
    // Device-alive slice 3C: the rim cues, one shot per cue mid-flight (clip: the device, so the bezel shows),
    // against a light and a dark shell, then the protected states: the switch off (nothing), reduced motion
    // (nothing), a care scene running (the scene wins: no cue), medicine (no cue). `at` is ms into the cue.
    const rimShot = (name, label, extra) => {
      for (const width of [420, 300]) {
        out.push({ name: `alive/rim-${width}-${name}`, group: `alive-rim-${width}`, label, world: "woodland", width,
          clip: "device", ...extra });
      }
    };
    rimShot("feed", "feed: the delivery path, 450 ms in", { rimCue: { action: "feed", at: 450 } });
    rimShot("play", "play: two points, 150 ms in", { rimCue: { action: "play", at: 150 } });
    rimShot("clean", "clean: the sweep, 500 ms in", { rimCue: { action: "clean", at: 500 } });
    rimShot("tuck", "tuck: the lamps dimming, 700 ms in", { rimCue: { action: "lights", at: 700 } });
    rimShot("feed-dark", "feed on a dark shell", { rimCue: { action: "feed", at: 450 }, shell: { finish: "smoke" } });
    rimShot("tuck-dark", "tuck on a dark shell", { rimCue: { action: "lights", at: 700 }, shell: { finish: "smoke" } });
    rimShot("off", "feed with screen effects off (nothing)", { rimCue: { action: "feed", at: 450 }, lcd: "off" });
    rimShot("reduce", "feed, reduced motion (nothing)", { rimCue: { action: "feed", at: 450 }, motion: "reduce" });
    rimShot("scene", "clean pressed with a care scene running (the scene wins: nothing)",
      { care: "clean", careAt: 600, pet: { poop: 1 }, rimCue: { action: "clean", at: 500 } });
    rimShot("medicine", "medicine (no cue)", { rimCue: { action: "medicine", at: 450 } });
    return out;
  },
  // Sitter visits S2 (docs/plan-2026-11-04-sitter-visits.md 6.2, S2 acceptance): Pip drawn as at home with a
  // placeholder sitter beside it and the "sitter's here" label, never the old sign. `--sitter day|night`,
  // `--privacy on` (the sensors' mask), `--no-channel` (the degraded card).
  // Sitter S3a (plan 6.3, 6.4, S3a verification): every pose of the base sitter beside three species, the
  // beats at fixed times (a fixed clock, not petAt: the sitter is not a pet), night, reduced motion.
  "sitter-life"() {
    const out = [];
    const POSES = ["stand", "walk", "wave", "read", "doze", "feed", "play", "clean", "medicine", "tuck", "pat", "cheer", "shoo",
      "stretch", "tea", "laugh", "water", "window", "tidy"];
    const base = { group: "sitter-life", world: "woodland", width: 330, clip: "screen", sitter: "day" };
    for (const [species, world] of [["fox", "woodland"], ["otter", "tidepool"], ["hamster", "woodland"]]) {
      for (const pose of POSES) {
        for (const frame of [1, 2]) {
          out.push({ ...base, name: `sitter-life/pose-${pose}-${frame}-${species}`, label: `${pose} ${frame}, ${species}`, species, world,
            sitterPose: `${pose}:${frame}`, ...(pose === "doze" ? { scene: "night" } : {}) });
        }
      }
    }
    for (const ms of [0, 700, 1400, 2100]) {
      out.push({ ...base, name: `sitter-life/arrive-${ms}`, label: `arrive ${ms} ms`, sitterBeat: `arrive:${ms}` });
    }
    for (const ms of [0, 1400, 2100]) out.push({ ...base, name: `sitter-life/leave-${ms}`, label: `leave ${ms} ms`, sitterBeat: `leave:${ms}` });
    for (const cue of ["feed", "play", "clean", "medicine"]) {
      out.push({ ...base, name: `sitter-life/round-${cue}`, label: `round: ${cue}`, sitterBeat: `round-${cue}:700` });
    }
    out.push({ ...base, name: "sitter-life/night", label: "night: in the chair", sitter: "night" });
    out.push({ ...base, name: "sitter-life/night-asleep", label: "night: Pip asleep", sitter: "night", scene: "dim", mood: "asleep" });
    for (const kind of ["arrive", "leave"]) {
      out.push({ ...base, name: `sitter-life/${kind}-reduce`, label: `${kind}, reduced motion`, sitterBeat: `${kind}:700`, motion: "reduce" });
    }
    return out;
  },
  // Sitter S3b (plan 6.2, 6.6, S3b): every finish's sitter in stand and wave beside Pip, then at night
  // (the chair), then two beats (the slide in, a round). Finishes come from the served manifest, so a
  // new look or full sitter joins by itself. Since S3c every finish has a full sitter, so the stand and
  // wave here are that sitter's own frames; `sitter-full` is the one that walks its other poses.
  "sitter-looks"() {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "custom_components", "virtual_pet", "frontend", "sitter", "sitters.json"), "utf8"));
    const finishes = Object.keys(manifest.by_finish).sort();
    const base = { group: "sitter-looks", world: "woodland", species: "fox", width: 330, clip: "screen", sitter: "day" };
    const out = [];
    for (const finish of finishes) {
      out.push({ ...base, name: `sitter-looks/${finish}-stand`, label: `${finish}: stand`, sitterLook: finish, sitterPose: "stand:1" });
      out.push({ ...base, name: `sitter-looks/${finish}-wave`, label: `${finish}: wave`, sitterLook: finish, sitterPose: "wave:1" });
    }
    for (const finish of finishes) {
      out.push({ ...base, name: `sitter-looks/${finish}-night`, label: `${finish}: night, doze in the chair`, sitterLook: finish, sitter: "night" });
    }
    out.push({ ...base, name: "sitter-looks/night-asleep", label: "night: Pip asleep (aqua)", sitterLook: "aqua", sitter: "night", scene: "dim", mood: "asleep" });
    for (const ms of [0, 700, 1400]) {
      out.push({ ...base, name: `sitter-looks/arrive-${ms}`, label: `gingham arrives ${ms} ms`, sitterLook: "gingham", sitterBeat: `arrive:${ms}` });
    }
    for (const cue of ["feed", "play", "clean", "medicine"]) {
      out.push({ ...base, name: `sitter-looks/round-${cue}`, label: `grove, round: ${cue}: its own pose`, sitterLook: "grove", sitterBeat: `round-${cue}:700` });
    }
    out.push({ ...base, name: "sitter-looks/base-control", label: "the base sitter (control)", sitterLook: "base", sitterPose: "stand:1" });
    return out;
  },
  // Sitter S3c (plan 7 "S3c", 6.2-6.4): each full sitter in the poses its own folder holds. Per finish: the
  // arrive beat (1400 ms: in, waving), one round pose (feed, play, clean, medicine rotate across the finishes), the night
  // doze with the chair, and one idle (read and the card's idles rotate, frames 1 and 2 alternate); then the
  // gingham granny in every pose her manifest row lists. Finishes and poses come from the served manifest.
  "sitter-full"() {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "custom_components", "virtual_pet", "frontend", "sitter", "sitters.json"), "utf8"));
    const finishes = Object.keys(manifest.by_finish).sort().filter((f) => manifest.sitters[manifest.by_finish[f]]?.kind === "full");
    const base = { group: "sitter-full", world: "woodland", species: "fox", width: 330, clip: "screen", sitter: "day" };
    const CUES = ["feed", "play", "clean", "medicine"];
    const IDLES = ["read", "tea", "stretch", "laugh", "tidy", "water", "window", "pat"];
    const out = [];
    finishes.forEach((finish, i) => {
      const row = manifest.sitters[manifest.by_finish[finish]];
      const look = { sitterLook: finish };
      const cue = CUES[i % CUES.length];
      const idles = row.idles || IDLES;
      const idle = idles[i % idles.length];
      out.push({ ...base, ...look, name: `sitter-full/${finish}-arrive`, label: `${finish}: arrived, wave (1400 ms)`, sitterBeat: "arrive:1400" });
      out.push({ ...base, ...look, name: `sitter-full/${finish}-round-${cue}`, label: `${finish}: round, ${cue}`, sitterBeat: `round-${cue}:700` });
      out.push({ ...base, ...look, name: `sitter-full/${finish}-night`, label: `${finish}: night, doze in the chair`, sitter: "night" });
      out.push({ ...base, ...look, name: `sitter-full/${finish}-idle-${idle}`, label: `${finish}: idle, ${idle}`, sitterPose: `${idle}:${1 + (i % 2)}` });
      // The mirrored walk-out (leave, 1750 ms: the slide, flipped) for every sixth finish.
      if (i % 6 === 0) out.push({ ...base, ...look, name: `sitter-full/${finish}-leave`, label: `${finish}: leaves (1750 ms, mirrored, sliding out)`, sitterBeat: "leave:1750" });
    });
    // The granny (gingham) in every pose her row lists: frame 1, and both frames of the walk.
    const granny = manifest.sitters[manifest.by_finish.gingham];
    for (const [pose, frames] of Object.entries(granny?.poses || {})) {
      frames.forEach((_, f) => {
        if (f > 0 && pose !== "walk") return;
        out.push({ ...base, sitterLook: "gingham", name: `sitter-full/granny-${pose}-${f + 1}`, label: `granny: ${pose} ${f + 1}`,
          sitterPose: `${pose}:${f + 1}`, ...(pose === "doze" ? { scene: "night" } : {}) });
      });
    }
    return out;
  },
  sitter() {
    const out = [];
    const shot = (name, label, extra) => out.push({ name: `sitter/${name}`, group: "sitter", label, world: "woodland", width: 330,
      sitter: "day", ...extra });
    shot("day", "day", {});
    shot("night", "night: the sitter in a chair, Pip awake", { sitter: "night" });
    shot("night-asleep", "night: Pip asleep, the dim", { sitter: "night", scene: "dim", mood: "asleep" });
    shot("hungry", "hungry, no call (a visit settles calls)", { mood: "hungry" });
    shot("resting", "resting: the resting label wins", { pet: { resting: true } });
    shot("game", "a game running through the visit", { game: "dig" });
    shot("shared", "a shared screen", { storage: { "hatch-shared-screen": "on" } });
    shot("privacy-off", "privacy off, hungry", { mood: "hungry", privacy: "off" });
    shot("privacy-on", "privacy on, hungry (the same as off)", { mood: "hungry", privacy: "on" });
    shot("nochannel-off", "no channel, privacy off: the sitter, generic mood", { mood: "hungry", noChannel: true });
    shot("nochannel-on", "no channel, privacy on: a napping pet, no sitter", { mood: "hungry", privacy: "on", noChannel: true });
    shot("egg", "an egg", { stage: "egg" });
    for (const [species, world] of [["fox", "woodland"], ["otter", "tidepool"], ["owl", "nightsky"]]) {
      shot(`species-${species}`, species, { species, world });
    }
    shot("no-visit", "no visit (control)", { sitter: undefined });
    for (const width of [420, 300]) shot(`day-${width}`, `day ${width}`, { width });
    return out;
  },
  // The card around the toy: status screen, game picker, a speech bubble.
  ui() {
    const out = [];
    for (const world of ["woodland", "tidepool", "nightsky"]) {
      for (const [view, extra] of [["status", {}], ["games", {}], ["bubble", { say: "hi, Sam! I missed you~" }],
        ["phone", { ask: "phone", say: "can I call your phone when I need you?" }]]) { // top10 1a
        out.push({ name: `ui/${world}-${view}`, group: "ui", label: `${world} ${view}`, world,
          view: ["bubble", "phone"].includes(view) ? "card" : view, ...extra });
      }
    }
    // Fresh-expand E2: a starry teen's own pat line and praise line (P-a, P-c).
    const starry = { world: "woodland", view: "card", stage: "teen", pet: { personality: "starry" } };
    out.push({ name: "ui/woodland-pat-starry", group: "ui", label: "pat, starry", ...starry, say: "my favourite kind of applause ★" });
    out.push({ name: "ui/woodland-praise-starry", group: "ui", label: "praise, starry", ...starry, say: "I'll take a bow for that ★" });
    // Fresh-expand E4: a dream morning's wake line, and a clean's extra bubble mid-pop.
    out.push({ name: "ui/woodland-wake-dream", group: "ui", label: "wake, a dream day", world: "woodland", view: "card",
      say: "*yawn* I had the best dream" });
    out.push({ name: "ui/woodland-bubble-pop", group: "ui", label: "clean, a bubble pops", world: "woodland", view: "card",
      bubblePop: true });
    // Sitter S2: a visit, by day and at night (the full set is the `sitter` preset).
    out.push({ name: "ui/woodland-sitter-day", group: "ui", label: "sitter, day", world: "woodland", view: "card", sitter: "day" });
    out.push({ name: "ui/woodland-sitter-night", group: "ui", label: "sitter, night", world: "woodland", view: "card", sitter: "night" });
    return out;
  },
  // The Berry dig (playtime 2a) with scripted replies, at 420 and 330 (compact): a
  // game under way, a berry just dug, a bee, and the three-game picker.
  dig() {
    const out = [];
    const r = (round, wins, basket, more = {}) => ({ result: "ok", game: "dig", round, rounds: 5, wins, basket,
      leaves: 8 - basket, win_at: 5, done: false, ...more });
    for (const width of [420, 330]) {
      const base = { width, world: "woodland", group: `dig-${width}` };
      out.push({ ...base, name: `dig/${width}-picker`, label: "picker (three games)", view: "games" });
      out.push({ ...base, name: `dig/${width}-start`, label: "fresh pile, keep disabled", game: "dig",
        digReplies: [r(0, 0, 0)] });
      out.push({ ...base, name: `dig/${width}-under-way`, label: "round 2, 2 banked, basket 2", game: "dig" });
      out.push({ ...base, name: `dig/${width}-berry`, label: "a berry", game: "dig",
        digReplies: [r(1, 2, 2), r(1, 2, 3, { found: "berry", round_over: false })], digTaps: ["dig"] });
      out.push({ ...base, name: `dig/${width}-bee`, label: "a bee", game: "dig",
        digReplies: [r(1, 2, 2), r(2, 2, 0, { found: "bee", round_over: true })], digTaps: ["dig"] });
    }
    // The picker fits at every card width (audit s2616 #1/#4): three games.
    for (const width of [300, 320, 336, 350, 360, 375, 385, 400, 420]) {
      out.push({ width, world: "woodland", group: "dig-picker", name: `dig/picker-${width}`, label: `${width}`, view: "games" });
    }
    out.push({ width: 300, world: "woodland", group: "dig-300", name: "dig/300-under-way", label: "300: round 2, basket 2", game: "dig" });
    out.push({ width: 300, world: "woodland", group: "dig-300", name: "dig/300-start", label: "300: fresh pile",
      game: "dig", digReplies: [r(0, 0, 0)] });
    out.push({ width: 330, world: "woodland", group: "dig-calm", name: "dig/330-bee-calm", label: "a bee, reduced motion",
      motion: "reduce", game: "dig", digReplies: [r(1, 2, 2), r(2, 2, 0, { found: "bee", round_over: true })], digTaps: ["dig"] });
    return out;
  },
  // Slice 4A, the pixel icons: each of the four table modes (SHELL_MODES, real entries over a stub game) at
  // widths 284, 300, 330 and 420 and dpr 1, 2 and 3, written with the mode-pass.json checks (the .toy and .cap
  // rects, the caption inside its column, the width floor, the icon box); plus Hop's armed special and blocked
  // keys at 420 (the cap's three states: live, .armed, 0.6 opacity), which the contact sheet shows.
  "mode-icons"() {
    const out = [];
    const modes = [["left_right", "left/right"], ["higher_lower", "lo/hi"], ["dig", "dig"], ["hop", "Hop"]];
    for (const width of [284, 300, 330, 420]) {
      for (const dpr of [1, 2, 3]) {
        for (const [id, label] of modes) {
          out.push({ width, dpr, world: "woodland", mode: "table", modeId: id, group: `mode-icons-${width}-${dpr}x`,
            name: `mode-icons/${width}-${dpr}x-${id}`, label: `${label}, ${width} px, ${dpr}x` });
        }
      }
    }
    out.push({ width: 420, dpr: 2, world: "woodland", mode: "table", modeId: "hop", modeSpecial: true, group: "mode-icons-states",
      name: "mode-icons/420-2x-hop-armed", label: "Hop, the special armed (.armed)" });
    out.push({ width: 420, dpr: 2, world: "woodland", mode: "table", modeId: "hop", modeKeys: ["up", "down", "undo"], group: "mode-icons-states",
      name: "mode-icons/420-2x-hop-blocked", label: "Hop, up/down/undo blocked (0.6)" });
    out.push({ width: 420, dpr: 2, world: "woodland", mode: "table", modeId: "dig", modeKeys: ["keep"], group: "mode-icons-states",
      name: "mode-icons/420-2x-dig-blocked", label: "dig, keep blocked (0.6)" });
    return out;
  },
  // Hop of the Day (ship 2b): the picker with the Hop row, then per width and
  // family (a canned `board` reply built by hop.py, dev/bench/hop-boards.json) a board at the start, a lit
  // cell (the first tap of a two-tap commit), a spent special, the solved view (a plain win) and the tidy view
  // (both pinned by the bench's `board.moves`, not by a reply's done/tidy), and a blocked key (a corner:
  // the keys' on/off and aria are in each shot's .json, with the measured cell and key size).
  // Crate push (slice 3c/5): each world's skin at 300/330/420 (the board at the start, and solved), and the
  // three levels at each width in woodland. Boards are dev/bench/crate-boards.json (scripts/crate_bench_boards.py).
  crate() {
    const out = [];
    for (const width of [300, 330, 420]) {
      for (const world of ["woodland", "terrarium", "hearth", "tidepool", "pond", "nightsky"]) {
        const at = { width, world, group: `crate-${width}-worlds`, view: "crate" };
        out.push({ ...at, name: `crate/${width}-${world}`, label: `${world}: the board`, crate: { level: "normal" } });
        out.push({ ...at, name: `crate/${width}-${world}-solved`, label: `${world}: solved`, crate: { level: "normal", moves: "win" } });
      }
      for (const level of ["easy", "normal", "hard"]) {
        out.push({ width, world: "woodland", group: `crate-${width}-levels`, view: "crate", name: `crate/${width}-${level}`,
          label: `${level}: the board`, crate: { level } });
      }
    }
    return out;
  },

  // Crate push hints (slice 6a): the pulse on the matching direction button and the target cell, 320 and 420.
  cratehint() {
    const out = [];
    for (const width of [320, 420]) {
      for (const level of ["easy", "normal", "hard"]) {
        out.push({ width, world: "woodland", group: `cratehint-${width}`, view: "crate", name: `cratehint/${width}-${level}`,
          label: `${level}: a hint step`, crate: { level, hint: { kind: "step", letter: "r", push: true } } });
      }
    }
    return out;
  },

  // Crate push practice (slice 6b): the level picker with its fourth button, Practice, at narrow widths.
  cratepractice() {
    return [284, 300, 320, 420].map((width) => ({ width, world: "woodland", group: "cratepractice", view: "crate",
      name: `cratepractice/${width}-picker`, label: "levels and Practice", crate: { level: "normal", picker: true } }));
  },

  hop() {
    const out = [];
    const families = ["hop", "glide", "swim", "dig", "climb", "squeeze"];
    for (const width of [300, 330, 420]) {
      const base = { width, world: "woodland", group: `hop-${width}` };
      out.push({ ...base, name: `hop/${width}-picker`, label: "picker with the Hop row", view: "games", hop: true });
      // Ship 3b: the row in its other two states (hop_day on the life-stage sensor), and a reload on a solved / tidy day.
      for (const state of ["solved", "tidy"]) {
        out.push({ ...base, name: `hop/${width}-picker-${state}`, label: `picker, the row ${state}`, view: "games", hop: true, hopDay: state });
      }
      for (const state of [true, "tidy"]) {
        out.push({ ...base, group: `hop-${width}-reload`, name: `hop/${width}-reload-${state === true ? "solved" : "tidy"}`,
          label: `a reload on a ${state === true ? "solved" : "tidy"} day (the nest, no path)`, view: "board",
          board: { fixture: "hop-adult", done: state } });
      }
      for (const f of families) {
        const board = { fixture: `${f}-adult` };
        const shot = (state, label, extra) => out.push({ ...base, group: `hop-${width}-${f}`, name: `hop/${width}-${f}-${state}`,
          label: `${f}: ${label}`, view: "board", board: { ...board, ...extra } });
        shot("board", "the board", {});
        shot("lit", "a lit cell", { lit: "first" });
        shot("spent", "a spent special", { moves: "win", spent: true });
        shot("solved", "solved (a plain win)", { moves: "win" });
        shot("tidy", "tidy", { moves: "tidy" });
      }
      out.push({ ...base, group: `hop-${width}-blocked`, name: `hop/${width}-blocked`, label: "a blocked key (a move in)",
        view: "board", board: { fixture: "hop-adult", moves: "win", take: 1 } });
      out.push({ ...base, group: `hop-${width}-baby`, name: `hop/${width}-baby`, label: "a baby's 4 x 3",
        view: "board", board: { fixture: "hop-baby" } });
      out.push({ ...base, group: `hop-${width}-calm`, name: `hop/${width}-calm`, label: "reduced motion",
        view: "board", motion: "reduce", board: { fixture: "swim-adult", moves: "win", take: 3 } });
      // Ship 4's twist worlds: each one's board at the start and in its twist's states (the fixture's `landing`:
      // the shortest list whose last move lands off its named cell; `acted`: the shortest that shows the twist
      // acting; `parity` and `lantern` pin a pool's phase and the lantern).
      for (const [world, fixture, states] of HOP_TWIST_WORLDS) {
        const fx = HOP_BENCH.boards[fixture];
        const at = { width, world, group: `hop-${width}-worlds` };
        out.push({ ...at, name: `hop/${width}-${world}`, label: `${world} (${fx.reply.twist}): the board`, view: "board",
          board: { fixture } });
        for (const [suffix, label, pins] of states) {
          const moves = pins.moves && fx[pins.moves];
          out.push({ ...at, name: `hop/${width}-${world}-${suffix}`, label: `${world}: ${label}${moves ? ` (${moves})` : ""}`,
            view: "board", board: { fixture, ...pins, ...(pins.moves ? { moves } : {}) } });
        }
      }
    }
    return out;
  },
  // World visitors at 330: every one at its greet (its own hours: night ones on a night
  // screen), then the beats of one walker and one flyer, a calm visit, a baby and a child.
  visitors() {
    const out = [];
    const base = { width: 330, group: "visitors" };
    for (const [world, list] of Object.entries(VISITORS)) {
      for (const v of list) {
        out.push({ ...base, name: `visitors/${world}-${v.id}`, label: `${world} ${v.id}`, world,
          scene: v.hours === "night" ? "night" : "day", visitor: { id: v.id, beat: "greet" } });
      }
    }
    const extra = (name, label, shot) => out.push({ ...base, group: "visitors-beats", name: `visitors/${name}`, label, ...shot });
    for (const beat of ["arrive", "greet", "leave"]) {
      extra(`beat-woodland-snail-${beat}`, `snail ${beat}`, { world: "woodland", visitor: { id: "snail", beat, frame: 2 } });
      extra(`beat-tidepool-gull-${beat}`, `gull ${beat} (right)`, { world: "tidepool", visitor: { id: "gull", beat, side: "right" } });
    }
    extra("night-hearth-mouse", "hearth mouse, night", { world: "hearth", scene: "night", visitor: { id: "mouse" } });
    // The snail after rain (daily-variety 7b): woodland's snail on the floor of every world.
    for (const world of Object.keys(VISITORS)) {
      extra(`rain-${world}`, `${world}: snail after rain`, { world, visitor: { rain: true, frame: 2 } });
    }
    extra("calm-pond-heron", "pond heron, calm", { world: "pond", motion: "reduce", visitor: { id: "heron" } });
    extra("baby-terrarium-ladybird", "baby, ladybird", { world: "terrarium", stage: "baby", visitor: { id: "ladybird" },
      storage: { "hatch-baby-talk-bench-user": "on" } }); // baby talk is the viewer's own switch
    extra("child-nightsky-raccoon", "child, raccoon (line only)", { world: "nightsky", stage: "child", scene: "night", visitor: { id: "raccoon" } });
    // The greet's wave frames: three species at baby, teen and adult, and a child (no wave).
    for (const species of ["otter", "fox", "beardeddragon"]) {
      for (const stage of ["baby", "teen", "adult"]) {
        extra(`wave-${species}-${stage}`, `${species} ${stage} waves`, { world: "woodland", species, stage, visitor: { id: "snail" } });
      }
    }
    extra("wave-otter-child", "otter child (no wave)", { world: "woodland", species: "otter", stage: "child", visitor: { id: "snail" } });
    return out;
  },
  // Visitors as friends (fresh-expand E3): every world's visitors greeting with a friend
  // line (the line is the shot's point), one sheet row per world.
  "visitors-friends"() {
    const out = [];
    for (const [world, list] of Object.entries(VISITORS)) {
      for (const v of list) {
        out.push({ width: 330, group: `friends-${world}`, name: `visitors-friends/${world}-${v.id}`, label: `${v.id}, a friend`, world,
          scene: v.hours === "night" ? "night" : "day", visitor: { id: v.id, beat: "greet", friend: true } });
      }
    }
    return out;
  },
  // Fresh-expand E10, card only: a pair day in each world (a planned visitor and a friend of
  // its world with the same hours, from the other side) and a guest from the next world
  // (its home world's line), at the greet.
  "visitors-rare"() {
    const out = [];
    const worlds = Object.keys(VISITORS);
    worlds.forEach((world, i) => {
      const list = VISITORS[world].filter((v) => !CROSSERS.has(v.id)); // a crosser never pairs
      const v = list.find((x) => list.some((y) => y.id !== x.id && y.hours === x.hours));
      if (v) {
        out.push({ width: 330, group: "rare-pair", name: `visitors-rare/pair-${world}-${v.id}`, label: `${world}: ${v.id} and a friend`,
          world, scene: v.hours === "night" ? "night" : "day", visitor: { id: v.id, beat: "greet", pair: true } });
      }
      const from = worlds[(i + 1) % worlds.length];
      const g = VISITORS[from].find((x) => !CROSSERS.has(x.id) && x.hours !== "night");
      if (g) {
        out.push({ width: 330, group: "rare-guest", name: `visitors-rare/guest-${world}-from-${from}`, label: `${world}: ${g.id} from ${from}`,
          world, scene: "day", visitor: { id: g.id, beat: "greet", guest: from } });
      }
    });
    return out;
  },
  // The basket and the reveal (visitors v2 §3, V-C): every find at reveal size (16 cells)
  // over its own world's backdrop, one sheet a world; then the three baskets, a first-ever
  // find (its sparkle), a visitor's, an old world's, a baby, calm, a night basket and the
  // compact layout (no basket). The collection page is V-D's.
  finds() {
    const out = [];
    for (const [world, w] of Object.entries(WORLDS)) {
      for (const f of w.finds || []) {
        out.push({ name: `finds/${world}-${f.id}`, group: `finds-${world}`, label: `${world} ${f.id}`, world,
          reveal: { id: f.id } });
      }
    }
    const extra = (name, label, shot) => out.push({ group: "finds-basket", name: `finds/${name}`, label, ...shot });
    for (const n of [1, 2, 3]) extra(`basket-${n}`, `basket ${n}`, { world: "woodland", basket: n });
    extra("basket-porthole", "basket 3, porthole", { world: "tidepool", basket: 3 });
    extra("basket-night", "basket 2, night", { world: "nightsky", scene: "night", basket: 2 });
    extra("basket-patbox", "basket over the pat box (wander-r)", { world: "woodland", basket: 3, patBox: true, petClasses: ["wander-r"] });
    extra("new-woodland-pinecone", "a first-ever find: sparkle", { world: "woodland", reveal: { id: "pinecone", new: true } });
    extra("left-nightsky-nighthawk", "a visitor's (V3)", { world: "nightsky", scene: "night",
      reveal: { id: "nighthawkfeather", from: "nighthawk", new: true } });
    extra("left-woodland-jay", "Steller's jay's", { world: "woodland", reveal: { id: "jayfeather", from: "stellersjay" } });
    extra("oldworld-pond-in-woodland", "an old world's find", { world: "woodland", reveal: { id: "lilyflower", world: "pond" } });
    extra("second-of-three", "the second of three", { world: "hearth",
      reveal: { finds: [{ id: "button" }, { id: "spool", new: true }, { id: "cookie" }], at: 1 } });
    extra("baby-terrarium", "baby (V4)", { world: "terrarium", stage: "baby", reveal: { id: "seedpod" },
      storage: { "hatch-baby-talk-bench-user": "on" } });
    extra("calm-pond", "calm: still", { world: "pond", motion: "reduce", reveal: { id: "frogbit", new: true } });
    extra("compact-330", "compact: the basket shows", { world: "woodland", width: 330, basket: 3 });
    for (const width of [284, 300, 330, 420]) for (const shape of SHAPES) {
      extra(`request-${shape}-${width}`, `${shape} ${width} with lay request`, {
        width, shell: { shape }, basket: 2, pet: { lay: true }, motion: "reduce", checkBasketRequest: true,
      });
    }
    return out;
  },
  // A 30 s look (fresh-moment), played by the card's own tick: a fresh page's morning and
  // a tab resumed after 3 h hidden, each at 5, 10, 20 and 30 s in, and an evening look. An adult with a type, a
  // trait, today's wish and dream, and a night's sleep since this device last looked.
  look() {
    const out = [];
    const pet = { personality: "mellow", traits: ["early_bird"], trait_levels: { early_bird: 1 },
      wish: { kind: "bath", granted: false, open: true }, dream: { kind: "flying" },
      moments: [{ type: "fell_asleep", ago: 540 }, { type: "woke_up", ago: 30 }] };
    for (const [kind, resumed] of [["fresh", false], ["resumed", true]]) {
      for (const at of [5, 10, 20, 30]) {
        out.push({ group: `look-${kind}`, name: `look/${kind}-${String(at).padStart(2, "0")}s`, label: `${kind}, ${at} s`,
          world: "woodland", width: 330, time: "2026-11-02T07:30:00Z", pet, look: { at, resumed, seenAgo: 12 } });
      }
    }
    // The evening's today line (fresh-moment 4): a 19:30 look after the sunset; the wish
    // used up in the morning (its key spent), the dream too.
    const evening = { ...pet, moments: [{ type: "woke_up", ago: 750 }, { type: "sunset", ago: 60 }] };
    const spent = { "hatch-dream-bench_dev_0-Mon Nov 02 2026": "1", "hatch-wish-bench_dev_0-Mon Nov 02 2026": "1" };
    // A question on show as a visitor walks in and greets (fresh-moment 5a): the question
    // keeps its bubble and buttons, the greet says no line.
    for (const beat of ["arrive", "greet"]) {
      out.push({ group: "look-question", name: `look/question-visitor-${beat}`, label: `question, visitor ${beat}`,
        world: "woodland", width: 330, ask: "how_day", say: "how was your day?", visitor: { beat } });
    }
    for (const at of [5, 10]) {
      out.push({ group: "look-evening", name: `look/evening-${String(at).padStart(2, "0")}s`, label: `evening, ${at} s`,
        world: "woodland", width: 330, scene: "night", time: "2026-11-02T19:30:00Z", pet: evening, storage: spent,
        look: { at, seenAgo: 12 } });
    }
    // The openings (daily-variety 2): a slot's first look with the pet already doing one thing, each
    // pinned (look.opening), at its start (0.75 s, the hello's perk done), 2 and 6 s, the page's timers on the pinned clock
    // (look.virtual, as the fresh probe's: a class comes off inside the look). The morning's bird (a mellow early bird,
    // a performer that sings) unless the row says otherwise; `<shot>.json` has `opening` (what played).
    const habitat = { gameplay: { pet_ref: "bench", habitat: { version: 1, revision: 1, slots: ["hideout", "cup"], cup: true } } };
    const openings = [
      ["glass", "the rain on the glass", { deviceFx: { current: { rain: true } } }],
      ["furnish", "a furnishing in use", { house: habitat }],
      ["basket", "over to the basket", { basket: 2 }],
      ["costume", "today's hat", { season: "winter", time: "2026-12-07T07:30:00Z" }],
      ["flair", "its flair", {}],
      ["type", "a plucky type's move", { pet: { ...pet, personality: "plucky" } }],
      ["habit", "its habit's move (performer)", {}],
      ["pose", "its own pose (sing)", {}],
      ["stretch", "a morning yawn and stretch", {}],
      ["dusk", "sit and watch at dusk", { time: "2026-11-02T17:45:00Z", pet: evening, storage: spent }],
    ];
    for (const [id, what, more] of openings) {
      for (const [at, tag] of [[0.75, "00"], [2, "02"], [6, "06"]]) { // 0.75 s: the first tick after the hello's perk
        out.push({ group: "look-opening", name: `look/opening-${id}-${tag}s`, label: `${what}, ${at} s`,
          world: "woodland", width: 330, time: "2026-11-02T07:30:00Z", pet, ...more,
          look: { at, seenAgo: 12, opening: id, virtual: true } });
      }
    }
    return out;
  },
  // Gifts (visitors v2 §5, V-E2): said at the first look, the find popped above the pet.
  // V5 with the longest name (porthole too), V6 made and found, an old world's gift, V7
  // (baby), calm (still), compact, and an asleep pet's look that takes nothing.
  gifts() {
    const out = [];
    const g = (name, label, shot) => out.push({ group: "gifts", name: `gifts/${name}`, label, ...shot });
    g("v5-tidepool-bottle", "V5, longest name (porthole)", { world: "tidepool", gift: { id: "bottle", world: "tidepool" } });
    g("v5-woodland-pinecone", "V5", { world: "woodland", gift: { id: "pinecone", world: "woodland" } });
    g("v5-nightsky-night", "V5, night", { world: "nightsky", scene: "night", gift: { id: "moonstone", world: "nightsky" } });
    g("v6-made-hearth", "V6 made (knitted heart)", { world: "hearth", gift: { id: "knittedheart", world: "hearth" } });
    g("v6-found-pond", "V6 found (pearl, from tidepool)", { world: "pond", gift: { id: "pearl", world: "tidepool" } });
    g("v6-made-pond", "V6 made (paper boat)", { world: "pond", gift: { id: "paperboat", world: "pond" } });
    g("v7-baby", "V7 baby", { world: "terrarium", stage: "baby", gift: { id: "seedpod", world: "terrarium" },
      storage: { "hatch-baby-talk-bench-user": "on" } });
    g("calm", "calm: still", { world: "woodland", motion: "reduce", gift: { id: "acorncup", world: "woodland" } });
    g("compact-330", "compact", { world: "woodland", width: 330, gift: { id: "fourleafclover", world: "woodland" } });
    g("compact-330-porthole", "compact, porthole, longest", { world: "tidepool", width: 330, gift: { id: "bottle", world: "tidepool" } });
    g("asleep", "asleep: nothing", { world: "woodland", mood: "asleep", gift: { id: "pinecone", world: "woodland" } });
    return out;
  },
  // The finds page (visitors v2 §4, V-D): each world part met at both card widths (two
  // visitors; plain finds drawn, the rest silhouettes; a `when` find met, the others
  // hidden; ♥ on a met gift, a gift the house never found and the gift-only one), then the
  // same page on a shared screen (no ♥, no gift-only tile), an empty page, everything met
  // at 330 (the longest names), mono at both widths, and an older server (the journal).
  collection() {
    const out = [];
    for (const width of [420, 330]) {
      for (const world of Object.keys(WORLDS)) {
        out.push({ name: `collection/${width}/${world}`, group: `collection-${width}`, label: `${world}`, world, width,
          scene: world === "nightsky" ? "night" : "day", view: "collection", collection: true });
      }
    }
    const extra = (name, label, shot) => out.push({ group: "collection-cases", name: `collection/${name}`, label,
      view: "collection", collection: true, ...shot });
    extra("shared-woodland", "shared screen: no ♥", { world: "woodland", storage: { "hatch-shared-screen": "on" } });
    extra("empty-woodland", "empty page", { world: "woodland", collection: "empty" });
    const all = (w) => ({ visitors: w.visitors.map((v) => v.id), finds: w.finds.filter((f) => !f.gift_only).map((f) => f.id),
      gifts: w.finds.filter((f) => f.gift_only).map((f) => f.id) });
    extra("all-tidepool-330", "all met, 330", { world: "tidepool", width: 330, collection: all(WORLDS.tidepool) });
    extra("all-nightsky-420", "all met, 420", { world: "nightsky", scene: "night", collection: all(WORLDS.nightsky) });
    extra("mono-420", "mono 420", { world: "woodland", mono: true });
    extra("mono-330", "mono 330", { world: "woodland", width: 330, mono: true });
    extra("mono-hearth-330", "mono hearth 330", { world: "hearth", width: 330, mono: true });
    extra("error-woodland", "older server: the journal (its foot)", { world: "woodland", collection: "error", scrollEnd: true });
    extra("foot-woodland-330", "the page's foot, 330", { world: "woodland", width: 330, scrollEnd: true });
    return out;
  },
  // Every world (top10 8a): none raised, a few from two worlds, and all 30, at 420 and
  // 330, the 330 ones also scrolled to the foot; big text at 330.
  everyworld() {
    const out = [];
    const all = Object.values(WORLDS).flatMap((w) => w.roster);
    const cases = { none: [], some: [...WORLDS.woodland.roster.slice(0, 3), ...WORLDS.pond.roster.slice(0, 2)], all };
    for (const width of [420, 330]) {
      for (const [k, raised] of Object.entries(cases)) {
        out.push({ name: `everyworld/${width}/${k}`, group: `everyworld-${width}`, label: k, world: "woodland", width,
          view: "everyworld", journal: { raised } });
        if (width === 330) out.push({ name: `everyworld/${width}/${k}-end`, group: `everyworld-${width}`, label: `${k}, end`,
          world: "woodland", width, view: "everyworld", journal: { raised }, scrollEnd: true });
      }
    }
    out.push({ name: "everyworld/330/big", group: "everyworld-330", label: "big text", world: "woodland", width: 330,
      view: "everyworld", journal: { raised: cases.some }, bigText: true });
    return out;
  },
  // Big text (top10 4b): every status-box page at 420, 330 and compact (260), the
  // status page also scrolled to its end. Nothing may clip or run off the box.
  bigtext() {
    const out = [];
    for (const width of [420, 330, 260]) {
      for (const view of ["status", "settings", "picker", "journal", "collection"]) {
        out.push({ name: `bigtext/${width}/${view}`, group: `bigtext-${width}`, label: view, world: "woodland", width, view,
          bigText: true, mine: true, ...(view === "picker" ? { shellOptions: FINISHES, shellFinish: "stripes", stage: "teen" } : {}), ...(view === "collection" ? { collection: true } : {}) });
      }
      out.push({ name: `bigtext/${width}/status-end`, group: `bigtext-${width}`, label: "status, end", world: "woodland", width,
        view: "status", bigText: true, scrollEnd: true });
    }
    return out;
  },
  // Memory's tag chips (memory plan M2), the big day's typed step in two screens (UX audit
  // 2026-12-23, U12): the tags, then the field with "show" picked, at 420, 330 and 300; the
  // weekend's, the porthole's rim, big text and mono, each as tags and as its field; and memory
  // off (the field alone, as it was).
  memorytags() {
    const on = { memory_on: true, memory_allowed: true };
    const out = [];
    const shot = (name, label, extra) => out.push({ name: `memorytags/${name}`, group: "memorytags", label,
      world: "woodland", mine: on, textStep: { kind: "big_day", day: "2026-06-18" }, ...extra });
    for (const width of [420, 330, 300]) {
      shot(`${width}-none`, `${width}: the tags`, { width });
      shot(`${width}-show`, `${width}: the field, show`, { width, textStep: { kind: "big_day", day: "2026-06-18", tag: "show" } });
    }
    const both = (name, label, extra, kind, tag) => {
      shot(`${name}-tags`, `${label}: the tags`, { ...extra, textStep: { kind } });
      shot(name, `${label}: the field`, { ...extra, textStep: { kind, tag } });
    };
    both("330-weekend", "330, weekend", { width: 330 }, "weekend", "something_else");
    both("330-porthole", "330, porthole", { width: 330, shell: { shape: "porthole" } }, "big_day", "lesson");
    both("330-bigtext", "330, big text", { width: 330, bigText: true }, "big_day", "work_thing");
    both("300-bigtext", "300, big text", { width: 300, bigText: true }, "big_day", "");
    both("330-mono", "330, mono", { width: 330, mono: true }, "big_day", "exam");
    shot("330-off", "330: memory off", { width: 330, mine: { memory_on: false, memory_allowed: true } });
    return out;
  },
  // Deeds D1 (docs/plan-2026-12-23-deeds-and-memory.md): each deed's line in the bubble, the
  // day after and "the other day", through the card's own _note; the longest lines at 300 and
  // in big text, a porthole and mono.
  deeds() {
    const out = [];
    const shot = (name, label, note, extra) => out.push({ name: `deeds/${name}`, group: "deeds", label,
      species: "fox", stage: "adult", world: "woodland", width: 330,
      visitNote: { kind: "deed", when: "yesterday", ...note }, ...extra });
    shot("cured", "a cure, the day after", { deed: "cured" });
    shot("cured-other", "a cure, the other day", { deed: "cured", when: "other" });
    shot("cured-today", "a cure, later the same day", { deed: "cured", when: "today" });
    shot("first-hop-today", "a first, later the same day", { deed: "first", what: "hop", when: "today" });
    for (const wish of ["play", "snack", "bath", "praise"]) shot(`wish-${wish}`, `a wish: ${wish}`, { deed: "wish", what: wish });
    for (const game of ["left_right", "higher_lower", "dig"]) shot(`best-${game}`, `a best: ${game}`, { deed: "best", what: game });
    for (const game of ["left_right", "higher_lower", "dig", "hop", "crate-push"]) {
      shot(`first-${game}`, `a first: ${game}`, { deed: "first", what: game });
    }
    shot("first-dig-other", "a first, the other day", { deed: "first", what: "dig", when: "other" });
    for (const n of ["g10", "g25", "g50", "g100"]) shot(`milestone-${n}`, `games together: ${n}`, { deed: "milestone", what: n });
    shot("chose-shell", "the shell you picked", { deed: "chose", what: "shell" });
    shot("tidy-hop", "a tidy hop", { deed: "tidy", what: "hop" });
    shot("tidy-crate-other", "neat crates, the other day", { deed: "tidy", what: "crate-push", when: "other" });
    const long = { deed: "first", what: "crate-push" };
    shot("300-long", "300: the longest line", long, { width: 300 });
    shot("420-long", "420: the longest line", long, { width: 420 });
    shot("330-bigtext", "330: big text", long, { bigText: true });
    shot("330-porthole", "330: porthole", long, { shell: { shape: "porthole" } });
    shot("330-mono", "330: mono", long, { mono: true });
    shot("330-child", "330: a child", { deed: "wish", what: "praise" }, { species: "axolotl", stage: "child", world: "pond" });
    // Memory on by default (the plan's M1): the pet's one line about it, also a visit note.
    for (const [name, label, extra] of [["memory-default", "memory came on", {}], ["memory-default-300-bigtext", "memory came on: 300, big text", { width: 300, bigText: true }]]) {
      out.push({ name: `deeds/${name}`, group: "deeds", label, species: "fox", stage: "adult", world: "woodland", width: 330,
        visitNote: { kind: "memory_default" }, ...extra });
    }
    // Rituals (the plan's D5): a run's line and the two about a usual part of the day.
    shot("ritual-tuck3", "three nights tucked in", { deed: "ritual", what: "tuck3" });
    shot("ritual-meal7-300-bigtext", "a week of meals: 300, big text", { deed: "ritual", what: "meal7", when: "today" }, { width: 300, bigText: true });
    for (const [name, note] of [["ritual-part", { kind: "ritual", ritual: "part", part: "afternoon" }], ["ritual-early", { kind: "ritual", ritual: "early" }]]) {
      out.push({ name: `deeds/${name}`, group: "deeds", label: name, species: "fox", stage: "adult", world: "woodland", width: 300,
        bigText: true, visitNote: note });
    }
    // A tagged day's own words, a week and a year later (the plan's M4), at the typed cap.
    for (const [door, text, extra] of [["door1", "your piano recital", {}], ["door3", "your piano recital", {}],
      ["door1", "Wwwwwwwwwwwwwwwwwwww", { width: 300, bigText: true }]]) {
      out.push({ name: `deeds/words-${door}${extra.width ? "-300-bigtext" : ""}`, group: "deeds", label: `own words: ${door}`,
        species: "fox", stage: "adult", world: "woodland", width: 330, visitNote: { kind: door, tag: "show", text }, ...extra });
    }
    // Someone else's care, by name (the plan's D4): the bubble at its longest, a twelve-letter name.
    for (const [name, say, extra] of [["named-medicine", "Sam gave me my medicine ♥", {}],
      ["named-long-300-bigtext", "I had a lovely time with Bartholomew… ♪", { width: 300, bigText: true }]]) {
      out.push({ name: `deeds/${name}`, group: "deeds", label: `by name: ${say}`, species: "fox", stage: "adult", world: "woodland",
        width: 330, say, ...extra });
    }
    // A tuck and a granted wish by someone else: the server's `named` visit note, through _note.
    for (const [name, note, extra] of [["named-wish", { what: "wish", name: "Sam Carter" }, {}],
      ["named-tuck-long-300-bigtext", { what: "tuck", name: "Bartholomewington Smith" }, { width: 300, bigText: true }]]) {
      out.push({ name: `deeds/${name}`, group: "deeds", label: `by name: ${note.what}${extra.width ? "" : " (a shared first name)"}`, species: "fox", stage: "adult", world: "woodland",
        width: 330, visitNote: { kind: "named", ...note }, ...extra });
    }
    // The later deeds (D3): an answered call, an outing by its ending, the flop, the name, more firsts.
    shot("answered", "you came when I called", { deed: "answered" });
    shot("outing-pool", "the outing's sea star", { deed: "outing", what: "pool" }, { species: "otter", world: "tidepool" });
    shot("outing-ridge", "the outing's sea glass", { deed: "outing", what: "ridge" }, { species: "otter", world: "tidepool" });
    shot("flop-today", "the tenth pat, later the same day", { deed: "flop", when: "today" });
    shot("flop-300-bigtext", "the flop, the day after: 300, big text", { deed: "flop" }, { width: 300, bigText: true });
    shot("chose-name-300-bigtext", "the name you chose: 300, big text", { deed: "chose", what: "name" }, { width: 300, bigText: true });
    shot("chose-home", "the furnishings you chose", { deed: "chose", what: "home" });
    for (const thing of ["tuck", "together", "outing"]) shot(`first-${thing}`, `a first: ${thing}`, { deed: "first", what: thing });
    // The evening after "did you sleep well?" (the plan's M3).
    for (const slept of ["not_really", "great"]) {
      out.push({ name: `deeds/sleep-${slept}`, group: "deeds", label: `sleep wish: ${slept}`, species: "fox", stage: "adult",
        world: "woodland", width: 300, bigText: true, visitNote: { kind: "sleep_wish", slept } });
    }
    return out;
  },
  // The "things you told me" page (memory plan M3a, section 9) on the status sheet: the link,
  // the gate, the shared fixture (tests/fixtures/memory_get.json, the server's own shape), an
  // empty record, one pattern alone, a long list at the cap, the error line, big text and mono.
  memory() {
    const on = { memory_on: true, memory_allowed: true };
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "memory_get.json"), "utf8"));
    const empty = { today: fixture.today, tags: [], picks: { dream: [], game: [], guess: [], great: [] },
      since_told: {}, patterns: [] };
    const long = { ...fixture, tags: [], picks: { dream: [], game: [], guess: [], great: [] } };
    const ISO = (n) => new Date(Date.UTC(2026, 9, 31 - n)).toISOString().slice(0, 10);
    const TAGS = ["match", "show", "lesson", "exam", "interview", "work_thing", "something_else"];
    for (let n = 0; n < 5; n++) {
      for (const tag of TAGS) long.tags.push({ day: ISO(n * 7 + TAGS.indexOf(tag)), kind: "big_day", tag });
      for (const [kind, field, pick] of [["dream", "pick", "sea"], ["game", "pick", "dig"], ["guess", "pick", "rain"],
        ["great", "ask", "how_day"]]) long.picks[kind].push({ day: ISO(n + 1), [field]: pick });
    }
    long.patterns = [{ tag: "match", weekday: 5 }, { tag: "show", weekday: 2 }, { tag: "lesson", weekday: 0 }];
    const out = [];
    const shot = (name, label, extra) => out.push({ name: `memory/${name}`, group: "memory", label,
      world: "woodland", width: 330, mine: on, view: "memory", memory: fixture, ...extra });
    shot("link", "status: the link", { view: "status", scroll: ".mlink" });
    shot("gate", "the gate", { memoryGate: true });
    for (const width of [420, 330, 300]) shot(`${width}-items`, `${width}: the fixture`, { width });
    shot("empty", "empty", { memory: empty });
    shot("pattern", "one pattern", { memory: { ...empty, patterns: [{ tag: "show", weekday: 2 }] } });
    shot("long", "long, at the cap", { memory: long });
    shot("long-end", "long, the end", { memory: long, scrollEnd: true });
    shot("failed", "failed", { memory: "error" });
    shot("bigtext", "big text", { bigText: true });
    shot("mono", "mono", { mono: true });
    // M3b: all six stickers; a weekend tag, work_thing and a day after today get none.
    const six = { ...empty, tags: [
      ...["exam", "match", "show", "trip", "party", "lesson"].map((tag, i) => ({ day: `2026-10-0${i + 1}`, kind: "big_day", tag })),
      { day: "2026-10-11", kind: "weekend", tag: "trip" }, { day: "2026-10-12", kind: "big_day", tag: "work_thing" },
    ] };
    shot("stickers", "six stickers", { memory: six });
    shot("stickers-bigtext", "six stickers, big text", { memory: six, bigText: true });
    shot("stickers-mono", "six stickers, mono", { memory: six, mono: true });
    shot("stickers-one", "one sticker (a later day gets none)", { memory: { ...empty, tags: [
      { day: "2026-11-06", kind: "big_day", tag: "party" }, { day: "2026-11-07", kind: "big_day", tag: "show" }] } });
    // Deeds plan M4: tagged days with their own words, at the 20-character cap, at 300 and in big text.
    const words = { ...empty, tags: [
      { day: "2026-10-29", kind: "big_day", tag: "show", text: "your piano recital" },
      { day: "2026-10-24", kind: "weekend", tag: "trip", text: "Wwwwwwwwwwwwwwwwwwww" },
      { day: "2026-10-17", kind: "big_day", tag: "match" },
    ] };
    shot("words-300", "300: a tagged day's own words", { memory: words, width: 300 });
    shot("words-bigtext", "own words, big text", { memory: words, bigText: true });
    shot("off", "status: memory off, no link", { view: "status", mine: { memory_on: false, memory_allowed: true } });
    return out;
  },
  // The lay sheet (settings S2): the offer in two worlds at both card widths, big text at
  // 330, a pick made in HA outside the offer, and a waiting world change (the offer is the
  // new world's, raised by a second pet there).
  lay() {
    const out = [];
    const lead = (world, pet = {}) => ({ world, stage: "adult", view: "lay", pet: { lay: true, raised: "world", ...pet } });
    for (const world of ["woodland", "tidepool"]) {
      for (const width of [420, 330]) {
        out.push({ name: `lay/${width}/${world}`, group: `lay-${width}`, label: world, width, ...lead(world) });
      }
      out.push({ name: `lay/330/${world}-big`, group: "lay-330", label: `${world}, big text`, width: 330, bigText: true,
        ...lead(world) });
    }
    out.push({ name: "lay/330/picked", group: "lay-330", label: "one picked", width: 330, scroll: ".laypick", ...lead("woodland", { next_egg: "Black-tailed deer" }) });
    out.push({ name: "lay/330/outside", group: "lay-330", label: "set in HA, not offered", width: 330, scroll: ".laypick",
      ...lead("woodland", { next_egg: "Banana slug", raised: ["bird", "squirrel", "deer"] }) });
    out.push({ name: "lay/330/next-world", group: "lay-330", label: "next world: tidepool", width: 330,
      ...lead("woodland", { lay: { egg_world: "tidepool" }, next_world: "Tidepool" }),
      pets: [{}, { world: "tidepool", stage: "adult", raised: "world" }] });
    return out;
  },
  // The name sheet (settings S3), opened as a lay that hatched a new egg opens it: an empty
  // field and a 20-character name at 300/330/420, every error line, a baby, night, dim, big text,
  // and the status page's "name" row (egg and baby).
  name() {
    const out = [];
    const long = "Wwwwwwwwwwwwwwwwwwww"; // 20
    const base = { world: "woodland", view: "name", pet: { stage: "egg", generation: 2, hatch_minutes: 1400 } };
    for (const width of [420, 330, 300]) {
      out.push({ name: `name/${width}/name`, group: `name-${width}`, label: "Pip", width, ...base, pet: { ...base.pet, name: "Pip" } });
      out.push({ name: `name/${width}/empty`, group: `name-${width}`, label: "empty", width, ...base, nameText: "", rename: "bad_name" });
      out.push({ name: `name/${width}/long`, group: `name-${width}`, label: "20 characters", width, ...base,
        pet: { ...base.pet, name: long } });
    }
    for (const [code, label] of [["taken", "taken"], ["not_now", "not now"], ["read_only", "read only"], ["unknown", "anything else"]]) {
      out.push({ name: `name/330/error-${code}`, group: "name-330", label, width: 330, ...base, nameText: "Moss", rename: code });
    }
    out.push({ name: "name/330/baby", group: "name-330", label: "baby", width: 330, ...base, pet: { stage: "baby", generation: 2, name: "Moss" } });
    out.push({ name: "name/330/night", group: "name-330", label: "night", width: 330, ...base, scene: "night", pet: { ...base.pet, name: "Pip" } });
    out.push({ name: "name/330/dim", group: "name-330", label: "dim (lights out)", width: 330, ...base, scene: "dim", pet: { ...base.pet, name: "Pip" } });
    out.push({ name: "name/330/big", group: "name-330", label: "big text", width: 330, ...base, bigText: true, pet: { ...base.pet, name: long } });
    out.push({ name: "name/330/big-error", group: "name-330", label: "big text, error", width: 330, ...base, bigText: true, nameText: "", rename: "bad_name" });
    out.push({ name: "name/330/mono", group: "name-330", label: "mono", width: 330, ...base, mono: true });
    for (const width of [420, 330, 300]) {
      out.push({ name: `name/${width}/row-egg`, group: `namerow-${width}`, label: "egg: name row", width, world: "woodland", view: "status",
        pet: { stage: "egg", generation: 2, name: long, hatch_minutes: 1400 } });
      out.push({ name: `name/${width}/row-baby`, group: `namerow-${width}`, label: "baby: name row", width, world: "woodland", view: "status",
        pet: { stage: "baby", generation: 2, name: "Moss" } });
    }
    return out;
  },
  // The settings sheet (the status screen's gear) with the viewer's own rows, at
  // both card widths, day and night.
  settings() {
    const out = [];
    for (const width of [420, 330]) {
      for (const world of ["woodland", "tidepool", "nightsky"]) {
        for (const scene of ["day", "night"]) {
          out.push({ name: `settings/${width}/${world}-${scene}`, group: `settings-${width}`, label: `${world} ${scene}`,
            world, scene, width, view: "settings", mine: true });
        }
      }
    }
    // The sheet folds (UX audit 2026-12-23, U8): as it opens, four headings, then one section open
    // with its heading under the back row. The shots above keep every section open (`fold` unset).
    const fold = (name, label, extra) => out.push({ name: `settings/fold/${name}`, group: "settings-fold", label,
      world: "woodland", view: "settings", mine: true, ...extra });
    for (const width of [420, 330, 300]) {
      fold(`${width}-closed`, `${width}: as it opens`, { width, fold: "none" });
      for (const key of ["screen", "you", "pet", "shared"]) {
        fold(`${width}-${key}`, `${width}: ${key} open`, { width, fold: key, scroll: `.secfold[data-sec="${key}"]` });
      }
    }
    fold("330-closed-mono", "330 mono: as it opens", { width: 330, fold: "none", mono: true });
    fold("330-closed-night", "330 night: as it opens", { width: 330, fold: "none", scene: "night" });
    fold("300-you-big", "300 big text: you open", { width: 300, fold: "you", bigText: true, scroll: '.secfold[data-sec="you"]' });
    return out;
  },
  // The shell picker at both card widths: an egg (the show-offs locked, on its
  // world's own) and a teen (every finish open, wearing stripes, glitter previewed).
  picker() {
    const out = [];
    for (const width of [420, 330]) {
      const egg = { width, stage: "egg", view: "picker", shellOptions: FINISHES.filter((k) => !SHOW_OFFS[k]), shellLocked: SHOW_OFFS };
      const teen = { width, stage: "teen", view: "picker", shellFinish: "stripes", shellOptions: FINISHES, preview: "glitter" };
      for (const clip of ["card", "screen"]) {
        out.push({ ...egg, clip, name: `picker/${width}-egg-${clip}`, group: `picker-${clip}`, label: `${width} egg (top)` });
        out.push({ ...egg, clip, name: `picker/${width}-egg-locked-${clip}`, group: `picker-${clip}`, label: `${width} egg, locked`, scroll: '.sec[data-group="specials"]' });
        out.push({ ...teen, clip, name: `picker/${width}-teen-${clip}`, group: `picker-${clip}`, label: `${width} teen, glitter previewed`, scroll: '.sec[data-group="specials"]' });
        out.push({ ...teen, clip, name: `picker/${width}-teen-now-${clip}`, group: `picker-${clip}`, label: `${width} teen, stripes now`, scroll: ".tile.now" });
      }
    }
    return out;
  },
  // The mono screen (4 tones): the species sheet (frame 1, as `species`), then one
  // adult in woodland through every screen state, sheet, mark and the IR beam, at
  // both card widths. Each shot is measured for the pass rule (see monoPass).
  mono() {
    const out = [];
    for (const width of [420, 330]) {
      for (const s of PRESETS.species()) {
        out.push({ ...s, name: `mono/${width}/${s.name.slice(8)}`, group: `mono-${s.group}-${width}`, width, mono: true });
      }
      const strip = [
        ["day", {}], ["night", { scene: "night" }], ["dim", { scene: "dim" }], ["faded", { classes: ["faded"] }],
        ["raining", { classes: ["raining"] }], ["rain-scene", { scene: "rain" }], ["lit", { classes: ["lit"] }], ["lit-night", { scene: "night", classes: ["lit"] }],
        ["lit-rain-scene", { scene: "rain", classes: ["lit"] }],
        ["status", { view: "status" }], ["journal", { journal: true, view: "journal" }],
        ["picker", { view: "picker", shellOptions: FINISHES, shellFinish: "stripes", stage: "teen" }],
        ["games", { view: "games" }], ["bubble", { say: "hi, Sam! I missed you~" }], ["boot", { booted: false }],
        ["sick", { mood: "sick" }], ["dirty", { mood: "dirty" }], ["attention", { pet: { calling: true } }],
        ["effects-off", { lcd: "off" }], ["beam", { beam: true, pets: 2, clip: "card" }],
      ];
      for (const [label, extra] of strip) {
        out.push({ name: `mono/${width}/strip-${label}`, group: `mono-strip-${width}`, label, world: "woodland",
          clip: "device", width, mono: true, say: "", ...extra });
      }
    }
    return out;
  },
  // Winter lights at 330: every world day and night, each hat, mono at night per world,
  // the snow hare, December by the clock (season "auto"), the holiday names row on/off.
  winter() {
    const out = [];
    const base = { width: 330, season: "winter", group: "winter" };
    for (const world of Object.keys(WORLDS)) {
      for (const scene of ["day", "night"]) {
        out.push({ ...base, name: `winter/${world}-${scene}`, label: `${world} ${scene}`, world, scene, say: "" });
      }
      out.push({ ...base, group: "winter-mono", name: `winter/mono-${world}-night`, label: `${world} mono night`, world,
        scene: "night", mono: true, say: "" });
    }
    for (const art of ["knit_cap", "earmuffs", "light_wreath", "star_cap"]) {
      out.push({ ...base, group: "winter-more", name: `winter/hat-${art}`, label: art, costume: { season: "winter", art } });
    }
    out.push({ ...base, group: "winter-more", name: "winter/hare-woodland", label: "snow hare", world: "woodland",
      seasonVisitor: { season: "winter", at: 0.25 } });
    out.push({ ...base, group: "winter-more", name: "winter/hare-hearth-night", label: "snow hare, night (frame 2)",
      world: "hearth", scene: "night", seasonVisitor: { season: "winter", frame: 2, side: "right" } });
    out.push({ ...base, group: "winter-more", name: "winter/auto-december", label: "auto, 12 Dec", season: "auto",
      time: "2026-12-12T12:00:00Z", say: "" });
    for (const [label, storage] of [["on", {}], ["off", { "hatch-named-holidays": "off" }]]) {
      out.push({ ...base, group: "winter-more", name: `winter/names-${label}`, label: `holiday names ${label}`,
        view: "settings", scroll: ".bell.named", storage });
    }
    // The row at both widths, personal and on a shared screen (it shows there too).
    for (const width of [420, 330]) {
      for (const shared of [false, true]) {
        out.push({ ...base, width, group: "winter-names", name: `winter/names-${width}${shared ? "-shared" : ""}`,
          label: `${width}${shared ? " shared" : ""}`, view: "settings", scroll: ".bell.named", mine: true,
          storage: shared ? { "hatch-shared-screen": "on" } : {} });
      }
    }
    return out;
  },
  // ha-signals H7: a season's first day, its eight lines (set C) and the journal's
  // four labels, at both widths.
  seasons() {
    const out = [];
    const time = "2027-03-21T12:00:00Z";
    const day = (iso) => Math.floor(new Date(iso).getTime() / 1000);
    const memories = [
      { kind: "season_summer", at: day("2026-06-21T09:00:00Z") }, { kind: "season_autumn", at: day("2026-09-22T09:00:00Z") },
      { kind: "first_snow", at: day("2026-12-02T09:00:00Z") }, { kind: "season_winter", at: day("2026-12-21T09:00:00Z") },
      { kind: "season_spring", at: day("2027-03-20T09:00:00Z") },
    ];
    for (const width of [420, 330]) {
      out.push({ name: `seasons/journal-${width}`, group: "seasons-journal", label: `journal ${width}`, world: "woodland",
        width, time, journal: { memories }, view: "journal", scrollEnd: true });
    }
    const lines = ["first day of spring! ♪", "spring's here! hop hop ♪", "summer's here! ☀ ♪", "first day of summer! ☀",
      "autumn's here! crunchy leaves ♪", "first day of autumn ♪", "winter's here! ❄", "first day of winter! ❄"];
    lines.forEach((say, i) => {
      out.push({ name: `seasons/line-${i + 1}`, group: "seasons-lines", label: say, world: "woodland", width: 330, time, say });
    });
    return out;
  },
  // The S7 rows of the sheet at 330 (and big text at 300): the sub-headings (sound, look), the
  // bedtime row in 12 h and 24 h, and N24 at the foot (an admin), day, night, mono and big text.
  "settings-s7"() {
    const out = [];
    const base = { world: "woodland", width: 330, view: "settings", mine: true };
    const parts = [["top", {}], ["bedtime", { scroll: ".sleeprow" }], ["end", { scrollEnd: true }]];
    for (const [label, extra] of [["day", {}], ["night", { scene: "night" }], ["mono", { mono: true }], ["big", { bigText: true }]]) {
      for (const [part, scroll] of parts) {
        out.push({ ...base, ...extra, ...scroll, name: `settings-s7/330-${label}-${part}`, group: `settings-s7-${label}`, label: `${label} ${part}` });
      }
    }
    out.push({ ...base, timeFormat: "12", scroll: ".sleeprow", name: "settings-s7/330-12h", group: "settings-s7-time", label: "12 h" });
    out.push({ ...base, timeFormat: "24", scroll: ".sleeprow", name: "settings-s7/330-24h", group: "settings-s7-time", label: "24 h" });
    for (const [part, scroll] of parts) {
      out.push({ ...base, width: 300, bigText: true, timeFormat: "12", ...scroll, name: `settings-s7/300-big-${part}`, group: "settings-s7-300", label: `300 big ${part}` });
    }
    out.push({ ...base, admin: false, scroll: ".sleeprow", name: "settings-s7/330-nonadmin", group: "settings-s7-time", label: "not an admin" });
    return out;
  },
  // Species nature N1 (plan-2026-11-02-species-nature.md section 10): the sky reaction per sky (both
  // lines, 330 and 300, and calm), the sunset and morning lines per clock, and a baby and a child with none.
  nature() {
    const out = [];
    const skies = [["sun", "tortoise", "terrarium", "sunny"], ["rain", "otter", "tidepool", "rainy"],
      ["snow", "corgi", "hearth", "snowy"], ["fog", "deer", "woodland", "foggy"], ["wind", "squirrel", "woodland", "windy"],
      ["fire", "kitten", "hearth", "fireside"], ["moon", "bat", "nightsky", "full_moon"]];
    for (const [sky, species, world, flag] of skies) {
      const base = { species, world, width: 330, pet: { flags: [flag] }, group: "nature-sky", scene: sky === "moon" ? "night" : "day" };
      for (const [i, draw] of [0, 0.99].entries()) {
        out.push({ ...base, idle: { mood: "content", draw }, name: `nature/sky-${sky}-${i + 1}`, label: `${sky} ${species} line ${i + 1}` });
        out.push({ ...base, width: 300, idle: { mood: "content", draw }, name: `nature/sky-${sky}-${i + 1}-300`, group: "nature-sky-300", label: `${sky} 300 line ${i + 1}` });
      }
      out.push({ ...base, motion: "reduce", idle: { mood: "content", draw: 0 }, name: `nature/sky-${sky}-calm`, group: "nature-sky-calm", label: `${sky} calm` });
    }
    const clocks = [["day", "otter", "tidepool"], ["dusk", "kitten", "hearth"], ["night", "owl", "nightsky"]];
    for (const [clock, species, world] of clocks) {
      for (const [type, scene] of [["sunset", "day"], ["good_morning", "day"]]) {
        out.push({ species, world, width: 330, scene, moment: { type }, name: `nature/${type}-${clock}`, group: "nature-clock", label: `${type} ${clock} ${species}` });
        out.push({ species, world, width: 300, scene, moment: { type }, name: `nature/${type}-${clock}-300`, group: "nature-clock-300", label: `${type} ${clock} 300` });
      }
    }
    for (const stage of ["baby", "child"]) {
      out.push({ species: "otter", world: "tidepool", stage, width: 330, pet: { flags: ["rainy"] }, idle: { mood: "content" },
        name: `nature/${stage}-none`, group: "nature-none", label: `${stage}: no nature line` });
    }
    // Species nature N2 (section 10): the action lines. An idle species line per habit (the first cell; the pet is
    // calm so the line is the shot, the moves are the JS tests' and card-check's), the two light performers' glow
    // cells, at 330 and 300; a solo, a social watcher's and a social explorer's visitor greeting; a builder host's
    // link line; mono and big text for the longest lines; a baby and a child with none.
    const habits = [["hoarder", "squirrel"], ["builder", "tarantula"], ["basker", "tortoise"], ["groomer", "kitten"],
      ["explorer", "fox"], ["watcher", "owl"], ["performer", "bird"], ["glow-firefly", "firefly"], ["glow-lunamoth", "lunamoth"]];
    const idle = (species, draw = 0) => ({ species, world: worldOf(species), motion: "reduce", idle: { mood: "content", species: true, draw } });
    for (const [habit, species] of habits) {
      out.push({ ...idle(species), width: 330, name: `nature/species-idle-${habit}`, group: "nature-species-idle", label: `${habit} idle (${species})` });
      out.push({ ...idle(species), width: 300, name: `nature/species-idle-${habit}-300`, group: "nature-species-idle-300", label: `${habit} idle 300` });
    }
    out.push({ ...idle("firefly", 0.99), width: 330, name: "nature/species-idle-glow-firefly-2", group: "nature-species-idle", label: "firefly idle, second cell" });
    out.push({ ...idle("lunamoth", 0.99), width: 330, name: "nature/species-idle-glow-lunamoth-2", group: "nature-species-idle", label: "lunamoth idle, second cell" });
    for (const [species, what] of [["fox", "solo"], ["deer", "social watcher"], ["corgi", "social explorer"]]) {
      out.push({ species, world: worldOf(species), width: 330, visitor: { species: true },
        name: `nature/species-visit-${species}`, group: "nature-species-visit", label: `${what} greeting (${species})` });
    }
    for (const species of ["tarantula", "puffin"]) {
      out.push({ species, world: worldOf(species), width: 330, pets: 2, clip: "card", link: { rolls: [0.1, 0.1, 0], say: "host" },
        name: `nature/species-link-${species}`, group: "nature-species-link", label: `${species} hosts (builder)` });
    }
    // The longest lines, in mono and big text: the find line (26) is said straight, as a find would, since the bench pins no V1 find.
    const long = [["find-came-back", "fox", "*came back with something*"], ["idle-nudges", "tarantula", null, 0.99], ["idle-glows", "firefly", null],
      ["idle-flickers", "lunamoth", null, 0.99], ["idle-fixes", "tarantula", null], ["idle-fixes-opossum", "opossum", null]];
    for (const [name, species, say, draw] of long) {
      for (const [mode, opts] of [["mono", { mono: true }], ["big", { bigText: true }]]) {
        out.push(say ? { species, world: worldOf(species), width: 300, say, ...opts, name: `nature/species-long-${name}-${mode}`, group: `nature-species-long-${mode}`, label: `${name} ${mode}` }
          : { ...idle(species, draw ?? 0), width: 300, ...opts, name: `nature/species-long-${name}-${mode}`, group: `nature-species-long-${mode}`, label: `${name} ${mode}` });
      }
    }
    for (const stage of ["baby", "child"]) {
      out.push({ ...idle("kitten"), stage, width: 330, name: `nature/species-idle-${stage}-none`, group: "nature-species-none", label: `${stage}: no species line` });
    }
    // N3 (section 10): the status page's "nature" row. The longest note of each world (hamster is 60), scrolled to
    // the row at 420, 330, 300, in big text and in the porthole; a teen, a child and a baby show it; an egg does not.
    const longest = [["deer", "woodland"], ["gecko", "terrarium"], ["hamster", "hearth"], ["octopus", "tidepool"],
      ["axolotl", "pond"], ["opossum", "nightsky"]];
    const note = (species, world, extra) => ({ species, world, view: "status", scroll: ".naturerow", ...extra });
    for (const [species, world] of longest) {
      for (const width of [420, 330, 300]) {
        out.push(note(species, world, { width, name: `nature/note-${species}-${width}`, group: `nature-note-${width}`, label: `${species} ${width}` }));
      }
      out.push(note(species, world, { width: 300, bigText: true, name: `nature/note-${species}-big`, group: "nature-note-big", label: `${species} big text` }));
      out.push(note(species, world, { width: 330, shell: { shape: "porthole" }, name: `nature/note-${species}-porthole`, group: "nature-note-porthole", label: `${species} porthole` }));
    }
    for (const stage of ["teen", "child", "baby"]) {
      out.push(note("hamster", "hearth", { stage, width: 330, name: `nature/note-${stage}`, group: "nature-note-stage", label: `${stage}: nature row` }));
    }
    out.push(note("hamster", "hearth", { stage: "egg", width: 330, scroll: undefined, name: "nature/note-egg", group: "nature-note-stage", label: "egg: no nature row" }));
    return out;
  },
  // Resting (R1, plan favourite-resting §9): the label and breathing pose, its idle line and a
  // baby's, a sick resting pet (sick wins), the status page's line, and the settings row at
  // 420/330/300, day and night, mono, big text and on a shared screen (read-only).
  resting() {
    const out = [];
    const shot = (name, label, extra) => out.push({ name: `resting/${name}`, group: `resting-${extra.view || "card"}`,
      label, world: "woodland", width: 330, ...extra, pet: { resting: true, ...(extra.pet || {}) } });
    for (const width of [420, 330, 300]) shot(`card-${width}`, `card ${width}`, { width });
    shot("card-night", "night", { scene: "night" });
    shot("card-mono", "mono", { mono: true });
    shot("card-idle", "idle line", { idle: { mood: "content" } });
    shot("card-baby", "baby idle", { stage: "baby", idle: { mood: "content" }, storage: { "hatch-baby-talk-bench-user": "on" } });
    shot("card-sick", "sick: no label", { pet: { mood: "sick" } });
    shot("card-asleep", "asleep: no label", { scene: "dim", pet: { mood: "asleep" } });
    shot("status", "status page", { view: "status" });
    for (const width of [420, 330, 300]) {
      shot(`settings-${width}`, `settings ${width}`, { width, view: "settings", mine: true, scroll: ".restrow" });
    }
    shot("settings-night", "settings night", { scene: "night", view: "settings", mine: true, scroll: ".restrow" });
    shot("settings-mono", "settings mono", { mono: true, view: "settings", mine: true, scroll: ".restrow" });
    shot("settings-big", "settings big text", { bigText: true, view: "settings", mine: true, scroll: ".restrow" });
    shot("settings-big-300", "settings big 300", { width: 300, bigText: true, view: "settings", mine: true, scroll: ".restrow" });
    shot("settings-off", "settings, off", { view: "settings", mine: true, scroll: ".restrow", pet: { resting: false } });
    shot("settings-shared", "shared: read-only", { view: "settings", mine: true, scroll: ".restrow",
      storage: { "hatch-shared-screen": "on" } });
    shot("settings-shared-300", "shared 300", { width: 300, view: "settings", mine: true, scroll: ".restrow",
      storage: { "hatch-shared-screen": "on" } });
    return out;
  },
  // Care reactions ship A, the floor (docs/plan-2026-11-02-care-reactions.md 13): each reaction
  // through the card's own _react at a few moments, at 330 and 300, an adult (fox, the species'
  // own acts), a child with its own pose (fox, rung 1) and a child on its mood frame (bird,
  // rung 3), then reduced motion (the final frame, the prop still).
  care() {
    const out = [];
    const cases = [
      ["praise", { action: "praise", result: "ok" }, [300, 900]],
      ["praise-spin", { action: "praise", result: "ok" }, [300, 600], { praise: "spin" }],
      ["praise-spoiled", { action: "praise", result: "spoiled" }, [300, 1500]],
      ["scold", { action: "scold", result: "ok" }, [200, 700]],
      ["scold-unfair", { action: "scold", result: "unfair" }, [200, 700]],
      ["fan", { action: "fan", result: "ok" }, [300, 1200]],
      ["feed", { action: "feed", result: "ok" }, [300, 1200]],
      ["snack", { action: "snack", result: "ok" }, [300, 1200]],
      ["blanket", { action: "blanket", result: "ok" }, [300, 1200]],
      ["full-look", { action: "feed", result: "full" }, [200, 500], { "refused.full": "look" }],
      ["full-shake", { action: "feed", result: "full" }, [200, 500], { "refused.full": "shake" }],
      ["not-sleepy-yawn", { action: "play", result: "not_sleepy" }, [300, 1000], { "refused.not_sleepy": "yawn" }],
      ["too-tired-flop", { action: "play", result: "too_tired" }, [300, 1200], { "refused.too_tired": "flop" }],
    ];
    const who = [["adult", "fox", "adult"], ["child1", "fox", "child"], ["child3", "bird", "child"]];
    for (const [id, species, stage] of who) {
      for (const width of [330, 300]) {
        for (const [name, entry, ats, variant] of cases) {
          if (width === 300 && !["praise", "scold", "fan", "feed", "full-shake"].includes(name)) continue;
          for (const reactAt of ats) {
            out.push({ name: `care/${id}-${width}/${name}-${reactAt}`, group: `care-${id}-${width}`, label: `${name} ${reactAt}`,
              species, stage, world: worldOf(species), width, reactEntry: entry, reactAt, variant, clip: "screen", say: "" });
          }
        }
      }
    }
    // Cold requests use different silhouettes from the lights-out sheet.
    for (const species of ["bird", "squirrel"]) {
      for (const stage of ["baby", "child", "teen", "adult"]) {
        out.push({ name: `care/wrap/${species}-${stage}`, group: "care-wrap", label: `${species} ${stage}`,
          species, stage, world: worldOf(species), width: 300, reactEntry: { action: "blanket", result: "ok" },
          reactAt: 600, clip: "screen", say: "" });
      }
    }
    // Reduced motion: the final frame, the prop still, no move.
    for (const [id, species, stage] of who) {
      for (const [name, entry, , variant] of cases.filter(([n]) => ["praise", "scold", "fan", "feed", "full-shake", "blanket"].includes(n))) {
        out.push({ name: `care/${id}-calm/${name}`, group: `care-${id}-calm`, label: `calm ${name}`,
          species, stage, world: worldOf(species), width: 330, reactEntry: entry, variant, motion: "reduce", clip: "screen", say: "" });
      }
    }
    // The scenes with the floor's tweaks: the clean hop over the broom, the meds sniff.
    for (const [id, species, stage] of who.slice(0, 2)) {
      for (const careAt of [800, 1000, 1200]) {
        out.push({ name: `care/${id}-scene/clean-${careAt}`, group: `care-${id}-scene`, label: `clean ${careAt}`,
          species, stage, world: worldOf(species), width: 330, care: "clean", careAt, pet: { poop: 1 }, clip: "screen", say: "" });
      }
      for (const careAt of [650, 800]) {
        out.push({ name: `care/${id}-scene/meds-sniff-${careAt}`, group: `care-${id}-scene`, label: `meds sniff ${careAt}`,
          species, stage, world: worldOf(species), width: 330, care: "medicine", careAt, variant: { medicine: "sniff" },
          mood: "sick", clip: "screen", say: "" });
      }
    }
    return out;
  },
  // Care reactions ship C, touch (docs/plan-2026-11-02-care-reactions.md 5.4 and 13): the ladder
  // n = 1, 3, 5, 8, 10, 12 on the head (left) and the body, for an adult (fox, the species' own acts)
  // and a child (fox with its own praise pose, rung 1; bird on its mood frame, rung 3), at 330 and
  // 300; then sick, asleep (the third pat), the egg (the third), a resting row and reduced motion.
  touch() {
    const out = [];
    const who = [["adult", "fox", "adult"], ["child1", "fox", "child"], ["child3", "bird", "child"]];
    const at = { 1: 150, 3: 150, 5: 400, 8: 400, 10: 400, 12: 400 };
    for (const [id, species, stage] of who) {
      for (const width of [330, 300]) {
        for (const [zone, side] of [["head", "left"], ["body", "right"]]) {
          for (const n of [1, 3, 5, 8, 10, 12]) {
            if (width === 300 && !(zone === "head" || n === 3)) continue;
            out.push({ name: `touch/${id}-${width}/${zone}-${n}`, group: `touch-${id}-${width}`, label: `${zone} n=${n}`,
              species, stage, world: worldOf(species), width, patTap: { n, zone, side, at: at[n] }, patBox: n === 1, clip: "screen", say: "" });
          }
        }
      }
    }
    const one = (name, label, extra) => out.push({ name: `touch/${name}`, group: "touch-states", label, species: "fox",
      stage: "adult", world: worldOf("fox"), width: 330, clip: "screen", say: "", ...extra });
    one("head-right", "head, right side", { patTap: { n: 2, zone: "head", side: "right", at: 150 } });
    one("sick-lean", "sick: a slower lean", { mood: "sick", patTap: { n: 1, zone: "head", side: "left" } });
    one("asleep-3", "asleep, the third pat: the stir", { scene: "dim", mood: "asleep", patTap: { n: 3, zone: "head", side: "left", at: 200 } });
    one("egg-3", "egg, the third pat: a double rock", { stage: "egg", patTap: { n: 3, zone: "head", gap: 500, at: 300 } });
    one("resting-lean", "resting: the lean over the label", { pet: { resting: true }, patTap: { n: 2, zone: "head", side: "left" } });
    one("resting-flop", "resting: the flop", { pet: { resting: true }, patTap: { n: 10, zone: "body", side: "right", at: 400 } });
    for (const [zone, side, n] of [["head", "left", 3], ["body", "right", 3], ["head", "left", 5], ["body", "right", 10]]) {
      one(`calm-${zone}-${n}`, `reduced motion ${zone} n=${n}`, { motion: "reduce", patTap: { n, zone, side } });
    }
    return out;
  },
  // Care B1, the bowl clip (plan care-reactions 5.1): every species' feed bowl on the floor at
  // full, 2/3, 1/3 and gone (step 3: the food above the rim), at 330 and 420, day and night,
  // one sheet per world and scene, a close-up of the bowl. A species with no "bowl_rim" is shown at its BOWL_CANDIDATES rim (so
  // the sheet shows why it has none), labelled "cand". The pass rule is bowlPass's.
  bowls() {
    const out = [];
    for (const species of allSpecies().sort()) {
      const own = speciesData(species).bowl_rim;
      const rim = own ?? BOWL_CANDIDATES[species];
      const world = worldOf(species);
      for (const scene of ["day", "night"]) {
        for (const width of [330, 420]) {
          ["full", "2/3", "1/3", "gone"].forEach((step, i) => {
            out.push({ name: `bowls/${world}/${species}-${scene}-${width}-${i}`, group: `bowls-${world}-${scene}`,
              label: `${species}${own ? "" : " cand"} ${rim} ${scene} ${width} ${step}`, species, stage: "adult", world, scene,
              width, bowlStep: i, bowlRim: rim, mood: "content", clip: "screen", crop: [0.6, 0.62, 0.92, 0.97], dpr: 3, tile: 150, say: "" });
          });
        }
      }
    }
    // Care B2: a species with no bowl_rim has each bite dip the whole bowl instead. The feed
    // scene (variant A, bite 1 chomps at 770 ms) just before it, at the dip's lowest, and after.
    for (const species of allSpecies().sort()) {
      if (speciesData(species).bowl_rim !== undefined) continue;
      const world = worldOf(species);
      [[700, "before"], [870, "dip"], [1050, "after"]].forEach(([careAt, step]) => {
        out.push({ name: `bowls/${world}/${species}-dip-${careAt}`, group: `bowls-${world}-dip`, label: `${species} ${step} ${careAt}`,
          species, stage: "adult", world, width: 330, care: "feed", careAt, answer: { at: 200, result: "ok" },
          variant: { feed: "A", "feed.extra": "none" }, pet: { hunger: 60 }, mood: "content", clip: "screen",
          crop: [0.55, 0.45, 0.95, 0.97], dpr: 3, tile: 150, say: "" });
      });
    }
    return out;
  },
  // Care B1, the feed scene (plan care-reactions 5.1, 13): an adult fox's four variants every
  // 200 ms (the reply in at 200 ms), the push-away before and after the gate, the hold and
  // the exit with no reply, a 300 px card with its poops (one under the bowl), the child ladder (rung 1: hamster,
  // deer; rung 3: fox, bird), a water world (otter) and the night sky (owl), the end's extras,
  // breakfast and supper, a resting pet, big text and mono for the line, and reduced motion.
  // Art S5: the floor decor. Every world's three items on the left, at 420 and 300, day and night
  // (36 shots), then one in-season shot per season, and the feed and snack scenes with a piece on the left.
  decor() {
    const out = [];
    const ITEMS = { woodland: ["sprout", "basket", "bookshelf"], terrarium: ["sprout", "lamp", "aquarium"],
      hearth: ["bookshelf", "basket", "lamp"], tidepool: ["aquarium", "sprout", "basket"],
      pond: ["flower_box", "basket", "sprout"], nightsky: ["lamp", "flower_box", "bookshelf"] };
    for (const [world, items] of Object.entries(ITEMS)) {
      for (const item of items) {
        for (const width of [420, 300]) {
          for (const scene of ["day", "night"]) {
            out.push({ name: `decor/${world}-${item}-${width}-${scene}`, group: `decor-${width}-${scene}`, label: `${world} ${item} ${width} ${scene}`,
              world, scene, width, deco: { left: `deco_item_${item}` } });
          }
        }
      }
    }
    for (const season of ["halloween", "thanksgiving", "winter"]) {
      out.push({ name: `decor/season-${season}`, group: "decor-season", label: `${season} (right is the season's)`,
        world: "woodland", width: 330, season, deco: { left: "deco_item_basket" } });
    }
    for (const care of ["feed", "snack"]) {
      out.push({ name: `decor/${care}`, group: "decor-care", label: `${care} with a piece on the left`,
        world: "woodland", species: "fox", stage: "adult", width: 330, care, careAt: 1200, answer: { at: 200, result: "ok" },
        clip: "screen", say: "", pet: { hunger: 60 }, deco: { left: "deco_item_bookshelf" } });
    }
    return out;
  },
  // Daily-variety 7a, the pet's little project: every world at its three stages at 330, woodland and
  // tidepool (the porthole) at 300 and 420, then beside what else stands on the floor (a season's
  // lantern, the basket, a visitor on the left: the project yields, one on the right: it stays, the sitter,
  // a furnishing on the right, your party, three messes), at night, asleep (dim), the small hours (the
  // evening's, finished) and a day off; then a furnishing on the left at 300, 330 and 420: the project on
  // the right, none with both furnished or with a lantern or the basket on the right, faded for a visitor.
  // Each writes `<shot>.json` (bench.info.project: its boxes and every box it overlaps).
  project() {
    const out = [];
    const worlds = ["woodland", "terrarium", "hearth", "tidepool", "pond", "nightsky"];
    const at = (name, group, label, shot) => out.push({ name: `project/${name}`, group, label, say: "", ...shot });
    for (const world of worlds) {
      for (const n of [1, 2, 3]) at(`${world}-${n}-330`, "project-330", `${world} ${n}`, { world, width: 330, project: n });
    }
    for (const world of ["woodland", "tidepool"]) {
      for (const width of [300, 420]) {
        for (const n of [1, 2, 3]) at(`${world}-${n}-${width}`, `project-${width}`, `${world} ${n} ${width}`, { world, width, project: n });
      }
    }
    const near = (name, label, shot) => at(name, "project-near", label, { width: 330, project: 3, ...shot });
    near("spring", "spring's lantern", { world: "woodland", season: "spring" });
    near("winter", "winter's lantern", { world: "woodland", season: "winter" });
    near("winter-tidepool-300", "winter, porthole 300", { world: "tidepool", width: 300, season: "winter" });
    near("basket", "basket 3", { world: "woodland", basket: 3 });
    near("basket-porthole", "basket 3, porthole", { world: "tidepool", basket: 3 });
    near("visitor-left", "a visitor on the left (yields)", { world: "woodland", visitor: { id: "snail", side: "left", frame: 2 } });
    near("visitor-right", "a visitor on the right", { world: "pond", visitor: { rain: true, side: "right", frame: 2 } });
    near("sitter", "the sitter (yields)", { world: "woodland", sitter: "day" });
    near("furnished-right", "a furnishing on the right only", { world: "woodland",
      house: { gameplay: { pet_ref: "bench", habitat: { version: 1, revision: 1, slots: [null, "cup"], cup: true } } } });
    // A furnishing on the left: the project on the right, unless the right is taken (the other
    // furnishing, the season's lantern, the basket): then none.
    const furnished = (left, right) => ({ gameplay: { pet_ref: "bench", habitat: { version: 1, revision: 1, slots: [left, right], cup: true } } });
    for (const width of [300, 330, 420]) {
      const fl = (name, label, shot) => at(`furnished-${name}-${width}`, `project-furnished-${width}`, `${label} ${width}`,
        { world: "woodland", width, project: 3, ...shot });
      fl("left", "furnishing left: the right", { house: furnished("hideout", null) });
      fl("both", "both furnished: none", { house: furnished("hideout", "cup") });
      fl("left-spring", "left + spring's lantern: none", { house: furnished("hideout", null), season: "spring" });
      fl("left-winter", "left + winter's lantern: none", { house: furnished("hideout", null), season: "winter" });
      fl("left-basket", "left + the basket: none", { house: furnished("hideout", null), basket: 2 });
      fl("left-visitor", "left + a visitor on the right (fades)", { house: furnished("hideout", null), visitor: { id: "snail", side: "right", frame: 2 } });
    }
    for (const n of [1, 2]) {
      at(`furnished-left-${n}-330`, "project-furnished-330", `furnishing left: the right, stage ${n}`,
        { world: "woodland", width: 330, project: n, house: furnished("hideout", null) });
    }
    near("party", "your party (yields to the cake)", { world: "woodland", yourBirthdayIn: 0, partyDay: {} });
    near("poop", "three messes on the floor", { world: "hearth", pet: { poop: 3 } });
    near("night", "night", { world: "hearth", scene: "night" });
    near("night-nightsky", "night, the night sky", { world: "nightsky", scene: "night" });
    near("dim", "asleep (dim)", { world: "woodland", scene: "dim", pet: { mood: "asleep" } });
    near("small-hours", "02:00: the evening's", { world: "pond", scene: "dim", pet: { mood: "asleep" }, time: "2026-06-15T02:00:00Z", projectSmall: true });
    near("off", "a day off", { world: "woodland", project: false });
    return out;
  },
  // Your birthday (docs/plan-2026-11-20-your-birthday.md 2 and 3.6): the countdown at 5 and 1 days, the
  // party day by day and by night, and the party day with Thanksgiving pinned and its treat forced to
  // today (no turkey costume: bench.info.party.costumes is empty of season_thanksgiving).
  birthday() {
    const base = { species: "fox", stage: "adult", world: "woodland", width: 420, callMe: "Bee", say: "" };
    const out = [];
    for (const n of [5, 1]) out.push({ ...base, name: `birthday/in-${n}`, group: "birthday", label: `${n} days to go`, yourBirthdayIn: n });
    for (const scene of ["day", "night"]) {
      out.push({ ...base, name: `birthday/party-${scene}`, group: "birthday", label: `party day, ${scene}`, yourBirthdayIn: 0, scene,
        partyDay: {} });
    }
    out.push({ ...base, name: "birthday/party-wish", group: "birthday", label: "make a wish: the ask (8.1)", yourBirthdayIn: 0,
      partyDay: { blow: "ask" } });
    out.push({ ...base, name: "birthday/party-candles", group: "birthday", label: "candles blown out (4.1, 8.1)", yourBirthdayIn: 0,
      partyDay: { blow: true } });
    for (const giftOpen of [false, true]) { // a present (8.3, the crown 8.4): wrapped with its line, then opened to the find
      out.push({ ...base, name: `birthday/present-${giftOpen ? "open" : "wrapped"}`, group: "birthday",
        label: `a present, ${giftOpen ? "opened" : "wrapped"} (8.3)`, yourBirthdayIn: 0, partyDay: {},
        gift: { id: "flowercrown", world: "woodland" }, giftOpen });
    }
    out.push({ ...base, width: 330, name: "birthday/present-wrapped-330", group: "birthday", label: "a present, wrapped, at 330 (8.3)",
      yourBirthdayIn: 0, partyDay: {}, gift: { id: "flowercrown", world: "woodland" } });
    out.push({ ...base, name: "birthday/after-dream", group: "birthday", label: "the day after: the party dream (8.2)",
      yourBirthdayAfter: true, lookLine: 1 });
    for (const pop of [1, 3]) { // the balloons (plan 7.1): one popped, its puff on show; all three, the bunch gone
      out.push({ ...base, name: `birthday/party-pop-${pop}`, group: "birthday", label: `${pop} balloon${pop > 1 ? "s" : ""} popped (7.1)`,
        yourBirthdayIn: 0, partyDay: { pop } });
    }
    for (const at of [900, 1800]) {
      out.push({ ...base, name: `birthday/party-feed-${at}`, group: "birthday", label: `cake slice at the meal ${at} (4.2)`, yourBirthdayIn: 0,
        care: "feed", careAt: at, answer: { at: 200, result: "ok" }, clip: "screen", pet: { hunger: 60 }, variant: { feed: "A", "feed.extra": "none" } });
    }
    out.push({ ...base, name: "birthday/after-feed-1800", group: "birthday", label: "the day after: leftover cake (7.4)", yourBirthdayAfter: true,
      care: "feed", careAt: 1800, answer: { at: 200, result: "ok" }, clip: "screen", pet: { hunger: 60 }, variant: { feed: "A", "feed.extra": "none" } });
    out.push({ ...base, name: "birthday/party-thanksgiving", group: "birthday", label: "party day, Thanksgiving's treat day",
      yourBirthdayIn: 0, season: "thanksgiving", partyDay: { treatToday: true } });
    // Party guests (7.3): each woodland visitor in its party hat, frame 1 at 420 and frame 2 at 330, on the left
    // (as the card sends them); the turkey in its hat. With the props up (partyDay).
    for (const id of ["chickadee", "stellersjay", "snail"]) {
      const side = id === "snail" ? "right" : "left"; // as the card sends them: a walker from the right
      for (const [frame, width] of [[1, 420], [2, 330]]) {
        out.push({ ...base, width, name: `birthday/guest-${id}-${frame}-${width}`, group: "birthday-guests",
          label: `party guest ${id}, frame ${frame}, ${side} at ${width} (7.3)`, yourBirthdayIn: 0, partyDay: {},
          visitor: { id, frame, side, party: true } });
      }
    }
    for (const [pet, stage, width] of [["otter", "adult", 420], ["tarantula", "adult", 330], ["owl", "child", 420], ["corgi", "baby", 330]]) {
      out.push({ ...base, stage, width, name: `birthday/guest-pet-${pet}-${stage}-${width}`, group: "birthday-guests",
        label: `stranger pet ${pet}, ${stage} at ${width} (7.5)`, yourBirthdayIn: 0, partyDay: {}, visitor: { pet, party: true, frame: 1, side: "right" } });
    }
    out.push({ ...base, name: "birthday/guest-turkey", group: "birthday-guests", label: "party guest turkey (7.3)",
      yourBirthdayIn: 0, season: "thanksgiving", partyDay: {}, seasonVisitor: { season: "thanksgiving", at: 0.3, party: true } });
    // The journal's party print (7.2): the pet as it is now, in the party hat, the lit cake beside it.
    for (const [species, stage, width] of [["fox", "adult", 420], ["fox", "adult", 330], ["axolotl", "child", 420]]) {
      out.push({ ...base, species, stage, width, name: `birthday/journal-${species}-${stage}-${width}`, group: "birthday-journal",
        label: `party print, ${species} ${stage} at ${width} (7.2)`, journal: true, view: "journal", parties: ["2026"], journalScroll: ".pparty" });
    }
    return out;
  },
  feed() {
    const out = [];
    const ok = { at: 200, result: "ok" };
    const shot = (group, name, label, extra) => out.push({ name: `feed/${group}/${name}`, group: `feed-${group}`, label,
      species: "fox", stage: "adult", world: "woodland", width: 330, care: "feed", answer: ok, clip: "screen", say: "",
      ...extra, pet: { hunger: 60, ...extra.pet }, variant: { "feed.extra": "none", ...extra.variant } });
    for (const v of ["A", "B", "C", "D"]) {
      for (let at = 0; at <= 3200; at += 200) {
        shot(`variant-${v}`, `${v}-${at}`, `${v} ${at}`, { careAt: at, variant: { feed: v }, pet: v === "C" ? { hunger: 20 } : {} });
      }
    }
    for (let at = 300; at <= 1500; at += 200) {
      shot("refuse", `pre-${at}`, `full at 300: ${at}`, { careAt: at, answer: { at: 300, result: "full" }, variant: { feed: "A" } });
    }
    for (let at = 900; at <= 2100; at += 200) {
      shot("refuse", `post-${at}`, `ok, full at 900: ${at}`, { careAt: at, answer: [ok, { at: 900, result: "full" }], variant: { feed: "A" } });
    }
    for (const at of [650, 950, 1250, 2650, 2850, 3100]) {
      shot("refuse", `hold-${at}`, `no reply: ${at}`, { careAt: at, answer: undefined, variant: { feed: "A" } });
    }
    for (const at of [450, 1000, 1500, 2300]) {
      shot("300", `poops-${at}`, `300, three poops ${at}`, { width: 300, careAt: at, variant: { feed: "A" }, pet: { poop: 3 } }); // the third sits at right: 7%, under the bowl
    }
    for (const [species, stage, rung] of [["hamster", "child", 1], ["deer", "child", 1], ["fox", "child", 3], ["bird", "child", 3]]) {
      for (const at of [500, 1000, 1500, 2200]) {
        shot("child", `${species}-${at}`, `${species} child (rung ${rung}) ${at}`,
          { species, stage, world: worldOf(species), careAt: at, variant: { feed: "A" } });
      }
    }
    for (const at of [300, 450, 600, 1000, 1150, 2300, 2600]) {
      shot("worlds", `otter-${at}`, `water ${at}`, { species: "otter", world: "tidepool", careAt: at, variant: { feed: "A" } });
    }
    for (const at of [400, 500, 600, 1000]) {
      shot("worlds", `owl-${at}`, `night sky ${at}`, { species: "owl", world: "nightsky", careAt: at, variant: { feed: "A" } });
    }
    // The fox is quick (bites of 320 ms): full at 1610, the bowl leaves at 2110.
    shot("extras", "lick", "lick 1860", { careAt: 1860, variant: { feed: "A", "feed.extra": "lick" } });
    shot("extras", "heart", "heart 1900", { careAt: 1900, variant: { feed: "A", "feed.extra": "heart" } });
    shot("extras", "heart-line", "heart, its line 2300", { careAt: 2300, variant: { feed: "A", "feed.extra": "heart" } });
    shot("extras", "burp", "heavy: burp 2300", { careAt: 2300, variant: { feed: "A", "feed.extra": "burp" }, pet: { weight: 90 } });
    shot("extras", "breakfast", "breakfast 150", { careAt: 150, time: "2026-11-02T08:00:00Z", variant: { feed: "A" } });
    shot("extras", "supper", "supper 2000", { careAt: 2000, time: "2026-11-02T19:00:00Z", variant: { feed: "A" } });
    shot("extras", "performer", "performer hop (bird) 1260", { species: "bird", careAt: 1260, variant: { feed: "A" } });
    for (const at of [100, 1000, 2300]) {
      shot("resting", `resting-${at}`, `resting ${at}`, { careAt: at, variant: { feed: "A" }, pet: { resting: true } });
    }
    shot("text", "big", "big text 2300", { careAt: 2300, bigText: true, variant: { feed: "A" } });
    shot("text", "mono", "mono 2300", { careAt: 2300, mono: true, variant: { feed: "A" } });
    shot("text", "mono-1000", "mono 1000", { careAt: 1000, mono: true, variant: { feed: "A" } });
    // Reduced motion: no scene (the tap), then the reply on the floor path, the prop still.
    shot("calm", "tap", "calm: the tap, no scene", { careAt: 1000, motion: "reduce" });
    shot("calm", "reply", "calm: the reply", { care: undefined, reactEntry: { action: "feed", result: "ok" }, motion: "reduce" });
    shot("calm", "child-reply", "calm: a child's reply", { care: undefined, stage: "child", reactEntry: { action: "feed", result: "ok" }, motion: "reduce" });
    return out;
  },
  // Care B2, the snack scene (plan care-reactions 5.2, 13): an adult fox's four variants every
  // 150 ms (the reply in at 200 ms), a spoiled reply, the push-away before and after the gate, the hold
  // and the exit, heavy, a season's candy, the child ladder, water, the night sky, resting, a 300 px
  // card, big text, mono, reduced motion; and the 30-species catch sheet (the snack at the catch
  // beat: its centre must lie inside the pet's opaque box, snackCatchPass).
  snack() {
    const out = [];
    const ok = { at: 200, result: "ok" };
    const shot = (group, name, label, extra) => out.push({ name: `snack/${group}/${name}`, group: `snack-${group}`, label,
      species: "fox", stage: "adult", world: "woodland", width: 330, care: "snack", answer: ok, clip: "screen", say: "",
      ...extra, pet: { hunger: 60, ...extra.pet }, variant: { snack: "A", ...extra.variant } });
    for (const v of ["A", "B", "C", "D"]) {
      for (let at = 0; at <= 2400; at += 150) shot(`variant-${v}`, `${v}-${at}`, `${v} ${at}`, { careAt: at, variant: { snack: v } });
    }
    for (const at of [1500, 1800]) shot("spoiled", `spoiled-${at}`, `spoiled ${at}`, { careAt: at, answer: { at: 200, result: "spoiled" } });
    for (let at = 300; at <= 1100; at += 200) {
      shot("refuse", `pre-${at}`, `full at 300: ${at}`, { careAt: at, answer: { at: 300, result: "full" } });
    }
    for (const v of ["A", "B", "C"]) {
      for (let at = 750; at <= 1650; at += 300) {
        shot("refuse", `post-${v}-${at}`, `${v}: ok, full at 750: ${at}`, { careAt: at, variant: { snack: v }, answer: [ok, { at: 750, result: "full" }] });
      }
    }
    shot("refuse", "late-full", "no reply, then full at 1200: 1700", { careAt: 1700, answer: { at: 1200, result: "full" } });
    for (const at of [650, 1000, 2000, 2650, 3100]) shot("refuse", `hold-${at}`, `no reply: ${at}`, { careAt: at, answer: undefined });
    for (const at of [550, 900, 1400]) shot("heavy", `heavy-${at}`, `heavy ${at}`, { careAt: at, pet: { weight: 90 } });
    for (const at of [400, 1400]) shot("candy", `candy-${at}`, `season candy ${at}`, { careAt: at, time: "2026-10-30T12:00:00Z" });
    for (const [species, stage, rung] of [["hamster", "child", 1], ["deer", "child", 1], ["fox", "child", 3], ["bird", "child", 3]]) {
      for (const at of [500, 900, 1500]) {
        shot("child", `${species}-${at}`, `${species} child (rung ${rung}) ${at}`, { species, stage, world: worldOf(species), careAt: at });
      }
    }
    for (const at of [400, 800, 1400]) shot("worlds", `otter-${at}`, `water ${at}`, { species: "otter", world: "tidepool", careAt: at });
    for (const at of [400, 800, 1400]) shot("worlds", `owl-${at}`, `night sky ${at}`, { species: "owl", world: "nightsky", careAt: at });
    for (const at of [100, 600, 1500]) shot("resting", `resting-${at}`, `resting ${at}`, { careAt: at, pet: { resting: true } });
    for (const at of [500, 1500]) shot("300", `w300-${at}`, `300 px, poops ${at}`, { width: 300, careAt: at, pet: { poop: 3 } });
    shot("text", "big", "big text 1500", { careAt: 1500, bigText: true });
    shot("text", "mono", "mono 1500", { careAt: 1500, mono: true });
    shot("calm", "tap", "calm: the tap, no scene", { careAt: 1000, motion: "reduce" });
    shot("calm", "reply", "calm: the reply", { care: undefined, reactEntry: { action: "snack", result: "ok" }, motion: "reduce" });
    shot("calm", "pat", "calm: a pat inside the cooldown", { care: undefined, motion: "reduce", patTap: true });
    for (const species of allSpecies().sort()) {
      shot("catch", species, `${species} catch`, { species, world: worldOf(species), careAt: 600, snackCatch: true, crop: [0.1, 0.1, 0.9, 0.9], tile: 150 });
    }
    return out;
  },
  // Art S3, the snack scene's food pool: each of the 12 foods thrown (~400), held (700) and nibbled (variant C,
  // one chew in), on a fox, a tall deer and a tiny firefly at 330, plus pancakes and yogurt at 300; and the
  // reduced-motion prop of a snack reply with a food pinned.
  foods() {
    const out = [];
    const foods = ["tart", "toast", "rice_ball", "fish_biscuit", "cocoa", "fruit_bowl", "dumpling", "pancakes", "muffin", "star_cookie", "yogurt", "onigiri"];
    const shot = (food, name, label, extra) => out.push({ name: `foods/${name}`, group: `foods-${food}`, label, pinFood: food,
      species: "fox", stage: "adult", world: "woodland", width: 330, care: "snack", answer: { at: 200, result: "ok" }, clip: "screen", say: "",
      ...extra, pet: { hunger: 60 }, variant: { snack: "A", ...extra.variant } });
    for (const food of foods) {
      for (const species of ["fox", "deer", "firefly"]) {
        const w = { species, world: worldOf(species) };
        shot(food, `${food}-${species}-thrown`, `${food} ${species} thrown`, { ...w, careAt: 400 });
        shot(food, `${food}-${species}-held`, `${food} ${species} held`, { ...w, careAt: 700 });
        shot(food, `${food}-${species}-nibbled`, `${food} ${species} nibbled`, { ...w, careAt: 1000, variant: { snack: "C" } });
      }
    }
    for (const food of ["pancakes", "yogurt"]) {
      shot(food, `${food}-300-held`, `${food} 300 held`, { width: 300, careAt: 700 });
      shot(food, `${food}-300-nibbled`, `${food} 300 nibbled`, { width: 300, careAt: 1000, variant: { snack: "C" } });
    }
    shot("tart", "tart-calm", "calm: the reply prop", { care: undefined, reactEntry: { action: "snack", result: "ok" }, motion: "reduce" });
    return out;
  },
  // Care D, the tuck and the wake (plan care-reactions 5.3, 13). An adult fox in woodland: the tuck and the
  // wake every beat, day and night, the refusal, the quiet exit, the hold, resting, a baby and a child, the
  // reduced-motion tap, the drape's alignment through a settle and a pat; and a drape sheet: every
  // species at every stage with the drape on frame 3, in the day and in the dim (the face stays clear).
  // Pass rules (lightsPass): the calm frames, the 2% compares, the alignment within 1 px.
  // Motion ship 2 (the flip as a tool): the edge-on sprite swap (a hatch, a stage-up), the status sheet
  // closing, a game counter flipping, a find landing: each paused mid-motion, and once under reduced motion.
  motion2() {
    const out = [];
    const base = { species: "fox", world: "woodland", width: 330, clip: "screen", say: "" };
    const add = (name, label, extra) => out.push({ ...base, name: `motion2/${name}`, group: "motion2", label, ...extra });
    for (const [what, stage] of [["hatch", "egg"], ["hatch-baby", "baby"], ["stage-teen", "teen"], ["stage-adult", "adult"]]) {
      for (const at of [0, 50, 100, 150]) add(`turn-${what}-${at}`, `${what}: ${at} ms`, { stage, petClasses: ["turn"], petAt: at });
    }
    add("turn-adult-reduce", "stage-up under reduced motion: no turn", { stage: "adult", petClasses: ["turn"], motion: "reduce" });
    for (const at of [0, 40, 80, 120]) add(`close-${at}`, `sheet closing: ${at} ms`, { view: "status", statusClose: at, clip: "card" });
    add("close-reduce", "sheet closing under reduced motion: closed at once", { view: "status", statusClose: 0, motion: "reduce", clip: "card" });
    for (const at of [0, 40, 80, 120]) add(`gnum-${at}`, `counter flip: ${at} ms`, { game: "higher_lower", gnumFlip: { at }, clip: "screen" });
    add("gnum-win-300", "counter, a win: the perk after the flip", { game: "higher_lower", gnumFlip: { at: 300, win: true } });
    add("gnum-reduce", "counter under reduced motion: the number", { game: "higher_lower", gnumFlip: { at: 0 }, motion: "reduce" });
    for (const at of [0, 150, 300, 450, 600]) add(`land-${at}`, `a find lands: ${at} ms`, { basket: 1, basketLands: { at }, findsShown: true });
    add("land-more-450", "a fuller basket rocks", { basket: 3, basketLands: { at: 450, more: true }, findsShown: true });
    add("land-reduce", "a find lands under reduced motion: the basket", { basket: 1, motion: "reduce", findsShown: true });
    return out;
  },
  tuck() {
    const out = [];
    const live = { at: 150, asleep: true };
    const shot = (group, name, label, extra) => out.push({ name: `tuck/${group}/${name}`, group: `tuck-${group}`, label,
      species: "fox", stage: "adult", world: "woodland", width: 330, care: "lights", clip: "screen", say: "",
      ...extra, pet: { energy: 60, ...extra.pet }, variant: { lights: "A", "lights.night": "on", ...extra.variant } });
    const wake = { scene: "dim", pet: { mood: "asleep" }, live: { at: 150, asleep: false } };
    for (const at of [0, 400, 700, 1000, 1200, 1400, 1600, 1800, 2400]) {
      shot("day", `day-${at}`, `tuck ${at}`, { careAt: at, live });
      shot("night", `night-${at}`, `night ${at}`, { careAt: at, live, scene: "night" });
    }
    for (const v of ["B", "C"]) for (const at of [1100, 2000, 2600]) shot(`variant-${v}`, `${v}-${at}`, `${v} ${at}`, { careAt: at, live, variant: { lights: v } });
    for (const at of [0, 300, 500, 700, 850, 1000, 1150, 1300, 1600]) shot("wake", `wake-${at}`, `wake ${at}`, { careAt: at, ...wake });
    for (const at of [300, 500, 800, 1100, 1400]) shot("refuse", `refuse-${at}`, `not_sleepy at 300: ${at}`, { careAt: at, answer: { at: 300, result: "not_sleepy" } });
    for (const at of [500, 800, 1300]) shot("quiet", `quiet-${at}`, `no change: ${at}`, { careAt: at });
    for (const at of [500, 800, 1300]) shot("quiet", `wake-quiet-${at}`, `a wake of an awake pet: ${at}`, { careAt: at, scene: "dim", pet: { mood: "asleep" }, live: { at: 40, asleep: false } });
    for (const at of [400, 1400, 2400, 2800]) shot("hold", `hold-${at}`, `no reply: ${at}`, { careAt: at, calledAt: false });
    for (const at of [0, 700, 1000, 1600, 2400]) shot("resting", `resting-${at}`, `resting ${at}`, { careAt: at, live, pet: { resting: true } });
    for (const [species, stage] of [["fox", "baby"], ["fox", "child"], ["beardeddragon", "baby"], ["corgi", "baby"], ["ferret", "adult"], ["bunny", "teen"], ["bat", "adult"], ["otter", "adult"]]) {
      for (const at of [1000, 2400]) shot("stages", `${species}-${stage}-${at}`, `${species} ${stage} ${at}`, { species, stage, world: worldOf(species), careAt: at, live });
    }
    // Reduced motion: the tap (sleepy, then asleep with the drape on frame 3 and the dim at once), the wake
    // (the content frame, no drape), the blanket chip's floor reply.
    shot("calm", "tuck", "calm: tuck", { careAt: 2400, live, motion: "reduce", lightsCalm: "tuck" });
    shot("calm", "tap", "calm: the tap", { careAt: 0, motion: "reduce", lightsCalm: "tap" });
    shot("calm", "wake", "calm: wake", { careAt: 2400, ...wake, motion: "reduce", lightsCalm: "wake" });
    shot("calm", "wake-tap", "calm: the wake's tap", { careAt: 0, scene: "dim", pet: { mood: "asleep" }, motion: "reduce", lightsCalm: "wake-tap" });
    // The drape through a settle and a pat on a tucked pet (asleep, the lights out): its box is the pet's.
    for (const at of [300, 400, 625, 1500]) {
      out.push({ name: `tuck/align/settle-${at}`, group: "tuck-align", label: `settle ${at}`, species: "fox", stage: "adult", world: "woodland",
        width: 330, clip: "screen", say: "", scene: "dim", pet: { mood: "asleep" }, petClasses: ["settle"], petAt: at, lightsAlign: true });
    }
    out.push({ name: "tuck/align/pat", group: "tuck-align", label: "a pat on a tucked pet", species: "fox", stage: "adult", world: "woodland",
      width: 330, clip: "screen", say: "", scene: "dim", pet: { mood: "asleep" }, patTap: { n: 1, at: 150 }, lightsAlign: true });
    // The hand-over: the scene paused at its end, and just after its dim swap, against the plain state
    // (asleep, the lights out, the drape on frame 3): no more than 2% of the pixels differ.
    // (Cropped below the bubble: the scene says its thanks at 1800, the plain state says nothing.)
    const plain = { species: "fox", stage: "adult", world: "woodland", width: 330, clip: "screen", say: "", scene: "dim", pet: { mood: "asleep" }, crop: [0, 0.3, 1, 1] };
    out.push({ name: "tuck/compare/state", group: "tuck-compare", label: "the plain state", ...plain });
    shot("compare", "scene-1800", "the scene at 1800", { careAt: 1800, live, crop: plain.crop, animsEnd: true });
    shot("compare", "scene-2400", "the scene at 2400", { careAt: 2400, live, crop: plain.crop, animsEnd: true });
    out.push({ name: "tuck/compare/wake-state", group: "tuck-compare", label: "a wake's end, plain", ...plain, scene: "day", pet: { mood: "content" } });
    shot("compare", "wake-1450", "the wake at 1450", { careAt: 1450, ...wake, crop: plain.crop, animsEnd: true });
    // The drape sheet: every species and stage on frame 3, in the day (the scene at 1500) and in the dim.
    for (const species of allSpecies().sort()) {
      for (const stage of speciesData(species).stages.filter((x) => x !== "egg")) {
        shot("sheet-day", `${species}-${stage}`, `${species} ${stage} day`, { species, stage, world: worldOf(species), careAt: 1500, live, tile: 150, lightsAlign: true });
        out.push({ name: `tuck/sheet-dim/${species}-${stage}`, group: "tuck-sheet-dim", label: `${species} ${stage} dim`, ...plain, species, stage,
          world: worldOf(species), tile: 150, lightsAlign: true });
      }
    }
    return out;
  },
  // The same sheet on a shared screen: nothing personal, only this screen's rows.
  "settings-shared"() {
    const out = [];
    for (const width of [420, 330]) {
      for (const scene of ["day", "night"]) {
        out.push({ name: `settings-shared/${width}-${scene}`, group: "settings-shared", label: `${width} ${scene}`,
          scene, width, view: "settings", mine: true, storage: { "hatch-shared-screen": "on" } });
      }
    }
    return out;
  },
};

// The bowl clip's rim for each species with no "bowl_rim" of its own: where its rim (or, with
// no bowl, the widest row) sits, so the bowls sheet shows what a clip there would do.
const BOWL_CANDIDATES = {
  axolotl: 0.375, ballpython: 0.531, bananaslug: 0.5, bat: 0.406, beardeddragon: 0.375, beaver: 0.406, bird: 0.375,
  bunny: 0.562, duckling: 0.344, hamster: 0.406, ferret: 0.375, firefly: 0.375, gecko: 0.344, hermitcrab: 0.344, lunamoth: 0.5,
  opossum: 0.375, otter: 0.375, owl: 0.406, pondturtle: 0.344, puffin: 0.406, seal: 0.375, squirrel: 0.531,
  tarantula: 0.469, tortoise: 0.469, treefrog: 0.375,
};

// The bowl clip's pass rule (plan care-reactions 5.1), from each sprite through the card's own
// bowlRows and bowlCuts: each of the 3 steps removes at least BOWL_STEP_MIN of the sprite's
// opaque pixels, and no cut reaches below the rim (every row under it is the full bowl's).
// A species with "bowl_rim" that fails it fails the run.
const BOWL_STEP_MIN = 0.08;
async function bowlPass(browser, base) {
  const page = await browser.newPage();
  await page.goto(`${base}/`);
  const list = allSpecies().sort().map((id) => {
    const sp = speciesData(id);
    return { id, sprite: sp.props?.feed || "bird/bowl_food", own: sp.bowl_rim ?? null, rim: sp.bowl_rim ?? BOWL_CANDIDATES[id] ?? null };
  });
  const out = await page.evaluate(async ({ list, min }) => {
    await customElements.whenDefined("hatch-pet-card");
    const res = [];
    for (const b of list) {
      const img = new Image();
      img.src = spriteSrc(b.id, b.sprite);
      await img.decode();
      const rows = bowlRows(img);
      const cuts = bowlCuts(rows, b.rim);
      const total = rows.reduce((x, y) => x + y, 0);
      const gone = (c) => rows.slice(0, c).reduce((x, y) => x + y, 0);
      const steps = cuts ? cuts.map((c, i) => (gone(c) - (i ? gone(cuts[i - 1]) : 0)) / total) : [];
      const rimRow = Math.round((b.rim * rows.length) / 4) * 4;
      const pass = !!cuts && steps.every((x) => x >= min) && cuts.every((c) => c <= rimRow);
      res.push({ ...b, cuts, steps: steps.map((x) => Math.round(x * 1000) / 1000), pass });
    }
    return res;
  }, { list, min: BOWL_STEP_MIN });
  await page.close();
  return out;
}

// Presets of what the card's FINDS_SHOWN switch gates: run with it on, whatever the default.
const FINDS_PRESETS = new Set(["finds", "gifts", "collection"]);

// --- Shots -----------------------------------------------------------------

function normalize(raw) {
  const shot = { ...DEFAULTS, ...raw };
  shot.world = WORLDS[shot.world] ? shot.world : "woodland";
  const roster = WORLDS[shot.world].roster;
  const lead = { species: shot.species || roster[0], stage: shot.stage, mood: shot.mood, world: shot.world, ...(shot.pet || {}) };
  const count = typeof shot.pets === "number" ? shot.pets : shot.pets.length;
  const extra = Array.isArray(shot.pets) ? shot.pets : [];
  shot.pets = [lead];
  for (let i = 1; i < count; i++) {
    shot.pets.push({ species: roster[i % roster.length], stage: "child", mood: "content", world: shot.world, ...(extra[i] || {}) });
  }
  if (shot.sitter !== undefined && !["day", "night"].includes(shot.sitter)) throw new Error(`--sitter wants day or night, not ${shot.sitter}`);
  if (shot.sitterPose !== undefined && !/^[a-z]+(:\d+)?$/.test(shot.sitterPose)) throw new Error(`--sitter-pose wants <pose>[:frame], not ${shot.sitterPose}`);
  if (shot.sitterBeat !== undefined && !/^(arrive|leave|round-(feed|play|clean|medicine)):\d+$/.test(shot.sitterBeat)) {
    throw new Error(`--sitter-beat wants arrive|leave|round-feed|round-play|round-clean|round-medicine:<ms>, not ${shot.sitterBeat}`);
  }
  if (shot.sitterLook !== undefined && !/^[a-z0-9_]+$/.test(shot.sitterLook)) throw new Error(`--sitter-look wants a finish or base, not ${shot.sitterLook}`);
  if (shot.sitter === "night" && !raw.scene) shot.scene = "night"; // the sitter dozes in a chair at night (D4)
  shot.name ||= `shot-${shot.species || "x"}-${shot.stage}-${shot.mood}`;
  if (shot.lcd !== undefined || shot.booted || shot.mono || shot.bigText) {
    shot.storage = { ...(shot.booted ? { "hatch-booted": "1" } : {}), ...(shot.lcd !== undefined ? { "hatch-lcd": String(shot.lcd) } : {}),
      ...(shot.mono ? { "hatch-mono": "4" } : {}), ...(shot.bigText ? { "hatch-big-text": "on" } : {}), ...shot.storage };
  }
  return shot;
}

function parseArgs(argv) {
  const opts = { shot: {}, workers: 6, out: path.join(ROOT, "dev", "bench", "out"), sheet: true };
  const num = new Set(["width", "dpr", "pets", "seed", "basket"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Error(`unexpected argument ${a}`);
    const key = a.slice(2);
    const val = () => argv[++i];
    if (key === "preset") opts.preset = val();
    else if (key === "shots") opts.shots = val();
    else if (key === "out") opts.out = path.resolve(val());
    else if (key === "workers") opts.workers = Number(val());
    else if (key === "no-sheet") opts.sheet = false;
    else if (key === "only") opts.only = val();
    else if (key === "shape" || key === "color" || key === "bezel" || key === "finish") (opts.shot.shell ||= {})[key] = val();
    else if (key === "lcd") opts.shot.lcd = val();
    else if (key === "mono") opts.shot.mono = val() !== "off";
    else if (key === "big-text") opts.shot.bigText = true; // the "big text" switch on (top10 4b)
    else if (key === "boot") opts.shot.booted = false;
    else if (key === "mine") opts.shot.mine = true;
    else if (key === "your-birthday-in") opts.shot.yourBirthdayIn = Number(val()); // 0-5: the server's day count in mine (birthday plan 3.6)
    else if (key === "your-birthday-after") opts.shot.yourBirthdayAfter = true; // mine's birthday_after, the day after (plan 7.4)
    else if (key === "scroll-end") opts.shot.scrollEnd = true; // the status box scrolled to its foot
    else if (key === "journal-scroll") opts.shot.journalScroll = val(); // a selector scrolled into view once the journal is open
    else if (key === "parties") opts.shot.parties = val().split(","); // mine's parties, e.g. 2025,2026 (birthday plan 4.3)
    else if (key === "house-birthday-in") opts.shot.houseBirthdayIn = Number(val()); // the visit reply's house_birthday_in, 1-3 (plan 4.4)
    else if (key === "call-me") opts.shot.callMe = val(); // mine's call_me
    else if (key === "sitter-pose") (opts.shot.sitter ||= "day", opts.shot.sitterPose = val()); // <pose>[:frame], the sitter pinned in a pose
    else if (key === "sitter-look") (opts.shot.sitter ||= "day", opts.shot.sitterLook = val()); // <finish|base>; S3b reads it, S3a draws the base sitter
    else if (key === "sitter-beat") (opts.shot.sitter ||= "day", opts.shot.sitterBeat = val()); // arrive|leave|round-<care>:<ms>, a beat pinned at ms
    else if (key === "no-channel") opts.shot.noChannel = true; // with --sitter: the card has no channel (the degraded fallback)
    else if (key === "finds-shown") opts.shot.findsShown = true; // FINDS_SHOWN on
    else if (key === "gift") { const [world, id] = val().split("/"); opts.shot.gift = { id, world }; } // --gift woodland/pinecone
    else if (key === "journal") Object.assign(opts.shot, { journal: true, view: "journal" });
    else if (key === "collection") Object.assign(opts.shot, { collection: true, view: "collection" });
    else if (key === "season") opts.shot.season = val() === "off" ? false : val() === "on" ? "auto" : argv[i];
    else opts.shot[key] = num.has(key) ? Number(val()) : val();
  }
  return opts;
}

function loadShots(opts) {
  let shots;
  if (opts.preset) {
    if (!PRESETS[opts.preset]) throw new Error(`no preset "${opts.preset}" (${Object.keys(PRESETS).join(", ")})`);
    // The finds, gifts and collection presets show what FINDS_SHOWN gates, so turn it on.
    const finds = FINDS_PRESETS.has(opts.preset) ? { findsShown: true } : {};
    shots = PRESETS[opts.preset]().map((s) => ({ ...finds, ...opts.shot, ...s, shell: { ...opts.shot.shell, ...s.shell } }));
    shots.forEach((s) => { s.name = `${opts.preset}/${s.name.split("/").slice(1).join("/")}`; });
  } else if (opts.shots) {
    const list = JSON.parse(fs.readFileSync(opts.shots, "utf8"));
    const base = Array.isArray(list) ? {} : list.defaults || {};
    shots = (Array.isArray(list) ? list : list.shots).map((s) => ({ ...base, ...s }));
  } else {
    shots = [{ name: opts.shot.name || "single", ...opts.shot }];
  }
  if (opts.only) shots = shots.filter((s) => s.name.includes(opts.only));
  return shots.map(normalize);
}

// --- Running ---------------------------------------------------------------

async function runShots(browser, base, shots, outDir, workers) {
  const queue = shots.map((s, i) => [s, i]);
  const failures = [];
  const worker = async () => {
    const contexts = new Map(); // one per dpr; storage is per context, so workers never share
    const pageFor = async (dpr) => {
      if (!contexts.has(dpr)) {
        const context = await browser.newContext({ viewport: { width: 500, height: 900 }, deviceScaleFactor: dpr, timezoneId: "UTC", locale: "en-US" });
        const page = await context.newPage();
        page.on("pageerror", (e) => console.error(`  page error: ${e.message}`));
        await page.goto(`${base}/`);
        contexts.set(dpr, page);
      }
      return contexts.get(dpr);
    };
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [shot] = job;
      try {
        const page = await pageFor(shot.dpr);
        if (page.virtual) { // the last shot put this page's timers on the pinned clock (look.virtual): a fresh load
          await page.goto(`${base}/`);
          page.virtual = false;
        }
        await page.clock.setFixedTime(new Date(shot.time));
        await page.setViewportSize({ width: shot.width + 40, height: 900 });
        await page.evaluate((storage) => { localStorage.clear(); for (const [k, v] of Object.entries(storage || {})) localStorage.setItem(k, v); }, shot.storage);
        // The card claims its boot screen once per page load: a shot that wants it needs a fresh page.
        if (!shot.booted) await page.goto(`${base}/`);
        const motion = shot.motion === "reduce" ? "reduce" : "no-preference";
        if (page.motion !== motion && (page.motion || motion === "reduce")) await page.emulateMedia({ reducedMotion: motion });
        page.motion = motion;
        await page.emulateMedia({ colorScheme: shot.os || null }); // `os`: the OS's colour scheme (dark / light)
        // `missing`: sprite file names (e.g. "adult_eat_1") the server answers 404, for a load-fail shot.
        const miss = (shot.missing || []).map((n) => `${n}.png`);
        // `acts`: the new poses' PNGs are not drawn yet; a shot that fakes them is served the species'
        // own eat frames instead (bench only), so the card's act paths run with a real image.
        const fake = shot.acts ? /_(pat|refuse|aww|ready|splash)_([12])\.png/ : null;
        const gate = miss.length || fake ? async (route) => {
          const url = route.request().url();
          if (miss.some((n) => url.split("?")[0].endsWith(`/${n}`))) return route.fulfill({ status: 404 });
          if (fake && fake.test(url)) { // the real art when it exists, else the eat frame
            const real = await route.fetch();
            return route.fulfill({ response: real.ok() ? real : await route.fetch({ url: url.replace(fake, "_eat_$2.png") }) });
          }
          return route.continue();
        } : null;
        if (gate) await page.route("**/sprites/**", gate);
        try { await page.evaluate((s) => window.bench.mount(s), shot); } finally { if (gate) await page.unroute("**/sprites/**", gate); }
        if (shot.look) { // the look played on: the pinned clock moved on in 250 ms steps, a tick each
          const t0 = new Date(shot.time).getTime();
          if (shot.look.virtual) { // the page's timers on the pinned clock, for this page load
            await page.evaluate(() => window.bench.virtual(true));
            page.virtual = true;
          }
          for (let ms = 250; ms <= (shot.look.at || 0) * 1000; ms += 250) {
            await page.clock.setFixedTime(new Date(t0 + ms));
            await page.evaluate(() => window.bench.step());
          }
          await page.evaluate(() => window.bench.lookEnd());
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        }
        const inCard = { screen: ".slide:not(.away-slide) .screen", device: ".slide:not(.away-slide) .device" }[shot.clip];
        const file = path.join(outDir, `${shot.name}.png`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        // A clip of the page, not locator.screenshot: that waits for the card's
        // looping animations to hold still, about a second a shot.
        const clip = await page.evaluate((sel) => {
          const el = sel ? document.querySelector("hatch-pet-card").shadowRoot.querySelector(sel) : document.getElementById("stage");
          const b = el.getBoundingClientRect();
          return { x: b.x + scrollX, y: b.y + scrollY, width: b.width, height: b.height };
        }, inCard);
        if (shot.crop) { // `crop`: [x0, y0, x1, y1], fractions of the clip (a close-up, such as the bowl)
          const [x0, y0, x1, y1] = shot.crop;
          Object.assign(clip, { x: clip.x + clip.width * x0, y: clip.y + clip.height * y0,
            width: clip.width * (x1 - x0), height: clip.height * (y1 - y0) });
        }
        const png = await page.screenshot({ path: file, clip });
        shot.file = file;
        if (shot.mono) shot.measure = { screen: await page.evaluate(() => window.bench.screenClass), ...await measureMono(page, clip, png) };
        if (shot.lines) { // `lines` (a selector in the card): how many lines its text wraps to, into the shot's .json (N3's cap)
          const n = await page.evaluate((sel) => {
            const el = document.querySelector("hatch-pet-card").shadowRoot.querySelector(sel);
            const r = document.createRange();
            r.selectNodeContents(el);
            return { lines: new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size, value: Math.round(el.getBoundingClientRect().width) };
          }, shot.lines);
          fs.writeFileSync(file.replace(/\.png$/, ".json"), JSON.stringify(n));
        }
        if (shot.costume || shot.partyDay || shot.deviceFx || shot.glassMark || shot.momentCue || shot.gift || shot.look || shot.care || shot.lightsAlign || shot.mode || shot.project !== undefined || shot.view === "crate" || shot.view === "board" || shot.view === "games") {
          const info = await page.evaluate(() => window.bench.info);
          fs.writeFileSync(file.replace(/\.png$/, ".json"), JSON.stringify(info));
        }
      } catch (err) {
        failures.push(`${shot.name}: ${err.message.split("\n")[0]}`);
        contexts.clear(); // a fresh page for the next shot
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, shots.length) }, worker));
  return failures;
}

// --- The mono pass rule ----------------------------------------------------
//
// The four tones the card's #hatch-mono4 filter draws, darkest to lightest.
const MONO_TONES = [[0x2f, 0x3a, 0x24], [0x6f, 0x7f, 0x4f], [0x9a, 0xaa, 0x72], [0xc6, 0xd4, 0xa0]];
const MONO_MIN_APART = 0.5; // tone steps, pet pixel to the pixel behind it, on average (woodland day: ~0.9)
const MONO_MAX_SHARE = 0.97; // one tone over this much of the screen = flat

// The screen (inset past its rounded corners) in the shot just taken, measured
// against three more captures: the pet hidden (what is behind it), and the pet as
// a black and as a white silhouette (where they differ is the pet, including the
// pixels that came out the same tone as the background). Returns tone shares, how
// much of the screen is on the palette, and for the pet: `apart`, the mean tone
// steps between each pet pixel and the pixel behind it (0 where it is lost), `lost`,
// the share that is the same tone, and `delta`, the mean luma difference in tone
// steps. The pet ones are null when no pet is on show.
async function measureMono(page, clip, png) {
  const petStyle = (css) => page.evaluate(async (css) => {
    const pet = document.querySelector("hatch-pet-card").shadowRoot.querySelector(".slide:not(.away-slide) .screen .pet");
    Object.assign(pet.style, css);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, css);
  const box = await page.evaluate((c) => {
    const root = document.querySelector("hatch-pet-card").shadowRoot;
    const s = root.querySelector(".slide:not(.away-slide) .screen");
    const pet = s.querySelector(".pet");
    const b = s.getBoundingClientRect();
    const p = pet.getBoundingClientRect();
    const css = getComputedStyle(pet);
    const shown = pet.getAttribute("src") && css.display !== "none" && css.visibility !== "hidden" && Number(css.opacity) > 0 &&
      p.width > 0 && !s.classList.contains("show-status") && !s.querySelector(".game:not([hidden])") && !root.querySelector(".boot:not([hidden])");
    const ix = b.width * 0.06;
    const iy = b.height * 0.06;
    return { x: Math.round(b.x + scrollX - c.x + ix), y: Math.round(b.y + scrollY - c.y + iy),
      w: Math.round(b.width - 2 * ix), h: Math.round(b.height - 2 * iy), shown: !!shown };
  }, clip);
  let more = null;
  if (box.shown) {
    more = {};
    await petStyle({ visibility: "hidden" });
    more.bare = (await page.screenshot({ clip })).toString("base64");
    await petStyle({ visibility: "", filter: "brightness(0)" });
    more.black = (await page.screenshot({ clip })).toString("base64");
    await petStyle({ filter: "brightness(0) invert(1)" });
    more.white = (await page.screenshot({ clip })).toString("base64");
    await petStyle({ filter: "" });
  }
  return page.evaluate(async ({ a, more, box, tones }) => {
    const pixels = async (src) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      return g.getImageData(box.x, box.y, box.w, box.h).data;
    };
    const luma = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const tl = tones.map(([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b);
    const step = (tl[3] - tl[0]) / 3;
    const nearest = (l) => tl.reduce((best, t, i) => (Math.abs(l - t) < Math.abs(l - tl[best]) ? i : best), 0);
    const pa = await pixels(a);
    const [pb, pk, pw] = more ? [await pixels(more.bare), await pixels(more.black), await pixels(more.white)] : [];
    const share = [0, 0, 0, 0];
    let onPalette = 0;
    let petL = 0;
    let backL = 0;
    let petN = 0;
    let apart = 0;
    let lost = 0;
    const n = pa.length / 4;
    for (let i = 0; i < pa.length; i += 4) {
      const l = luma(pa, i);
      const k = nearest(l);
      share[k]++;
      if (tones[k].every((v, c) => Math.abs(pa[i + c] - v) <= 20)) onPalette++;
      if (pk && Math.abs(luma(pk, i) - luma(pw, i)) > 2 * step) {
        const lb = luma(pb, i);
        const d = Math.abs(k - nearest(lb));
        petL += l;
        backL += lb;
        apart += d;
        if (!d) lost++;
        petN++;
      }
    }
    return {
      share: share.map((v) => +(v / n).toFixed(3)), palette: +(onPalette / n).toFixed(3), petPixels: petN,
      apart: petN ? +(apart / petN).toFixed(2) : null, lost: petN ? +(lost / petN).toFixed(2) : null,
      delta: petN ? +(Math.abs(petL - backL) / petN / step).toFixed(2) : null,
    };
  }, { a: png.toString("base64"), more, box, tones: MONO_TONES });
}

// Fail = a flat screen, or a pet under MONO_MIN_APART tone steps from what is
// behind it. Then the worst 10 by that, for the owner's look.
function monoPass(shots) {
  const measured = shots.filter((s) => s.measure);
  if (!measured.length) return;
  const fails = [];
  for (const s of measured) {
    const m = s.measure;
    const why = [];
    if (Math.max(...m.share) > MONO_MAX_SHARE) why.push(`flat (${Math.max(...m.share)})`);
    if (m.apart !== null && m.apart < MONO_MIN_APART) why.push(`apart ${m.apart}`);
    if (why.length) fails.push(`${s.name}: ${why.join(", ")}`);
  }
  const pets = measured.filter((s) => s.measure.apart !== null).sort((a, b) => a.measure.apart - b.measure.apart);
  const fmt = (s) => `${s.name}: apart ${s.measure.apart}, lost ${s.measure.lost}, delta ${s.measure.delta}, tones ${s.measure.share.join("/")}`;
  console.log(`mono pass rule: ${measured.length} measured, ${fails.length} fail (apart >= ${MONO_MIN_APART}, no tone over ${MONO_MAX_SHARE})`);
  for (const f of fails.slice(0, 40)) console.log(`  FAIL ${f}`);
  if (fails.length > 40) console.log(`  ... ${fails.length - 40} more in mono-pass.json`);
  console.log("  worst 10 by apart:");
  for (const s of pets.slice(0, 10)) console.log(`    ${fmt(s)}`);
  const offPalette = measured.filter((s) => s.measure.palette < 0.95);
  if (offPalette.length) console.log(`  ${offPalette.length} under 95% on the palette (the worst: ${offPalette.sort((a, b) => a.measure.palette - b.measure.palette)[0].name})`);
  return { fails, worst: pets.slice(0, 10).map(fmt) };
}

// The mono backlight must move the scene: each lit strip shot against its unlit twin
// differs on more than MONO_LIT_MIN of the pixels (day, night, rain).
const MONO_LIT_MIN = 0.05;
async function monoLitCheck(browser, shots) {
  const by = new Map(shots.filter((s) => s.file && s.mono).map((s) => [s.name, s.file]));
  const pairs = [];
  for (const width of [420, 330]) {
    for (const [unlit, lit] of [["day", "lit"], ["night", "lit-night"], ["rain-scene", "lit-rain-scene"]]) {
      const a = by.get(`mono/${width}/strip-${unlit}`);
      const b = by.get(`mono/${width}/strip-${lit}`);
      if (a && b) pairs.push({ label: `${width} ${unlit} vs ${lit}`, a, b });
    }
  }
  if (!pairs.length) return [];
  const page = await browser.newPage();
  const out = [];
  for (const p of pairs) {
    const share = await page.evaluate(async ({ a, b }) => {
      const px = async (src) => {
        const img = new Image();
        img.src = `data:image/png;base64,${src}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data;
      };
      const [x, y] = [await px(a), await px(b)];
      let diff = 0;
      for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30) diff++;
      return diff / (x.length / 4);
    }, { a: fs.readFileSync(p.a).toString("base64"), b: fs.readFileSync(p.b).toString("base64") });
    out.push({ ...p, share: +share.toFixed(3) });
  }
  await page.close();
  return out;
}

// The share of pixels that differ between two PNGs (any channel pair summing over 30), as monoLitCheck.
async function pixelShares(browser, pairs) {
  const page = await browser.newPage();
  const out = [];
  for (const p of pairs) {
    const share = await page.evaluate(async ({ a, b }) => {
      const px = async (src) => {
        const img = new Image();
        img.src = `data:image/png;base64,${src}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data;
      };
      const [x, y] = [await px(a), await px(b)];
      if (x.length !== y.length) return 1;
      let diff = 0;
      for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30) diff++;
      return diff / (x.length / 4);
    }, { a: fs.readFileSync(p.a).toString("base64"), b: fs.readFileSync(p.b).toString("base64") });
    out.push({ ...p, share: +share.toFixed(4) });
  }
  await page.close();
  return out;
}

// Care D's pass rules (plan 5.3, 13), over the `tuck` preset: the reduced-motion frames by name, the
// scene's end and its dim step each within 2% of the plain state, the drape's box within 1 px of the
// pet's through a settle and a pat, and every species' drape on frame 3 as the card's table says.
const LIGHTS_SHARE_MAX = 0.02;
// The shell mode pass rule (shell modes plan, slice 1 acceptance 10 and 11), over the `mode` info a
// `--mode probe` (or `--mode table`) shot writes: every .toy at least the width's floor (below) wide and every caption inside its column; the
// .toy and .cap rects the same before, during and after the mode (R3); with the mode on, all eight caps'
// computed colour is the tint, on every finish; --cap-tones unchanged.
// The .toy floor per card width (plan Q-A, accepted 2026-11-04: 39.5 px at 284, 43.02 at 300, 44 and up from 330;
// slice 4A acceptance 4). A width between two rows takes the lower row's floor.
const MODE_MIN_TOY_AT = [[284, 39.5], [300, 43], [330, 44]];
const modeMinToy = (width) => MODE_MIN_TOY_AT.reduce((f, [w, v]) => (width >= w ? v : f), MODE_MIN_TOY_AT[0][1]);
function modePass(shots) {
  const rows = [];
  for (const s of shots.filter((x) => x.mode && x.file)) {
    const m = JSON.parse(fs.readFileSync(s.file.replace(/\.png$/, ".json"), "utf8")).mode;
    const why = [];
    if (!m) why.push("no mode info");
    else {
      // within 0.05 px: the first layout and a re-layout can differ by a float's last digit
      const near = (p, q) => p.every((v, i) => Math.abs(v - q[i]) <= 0.05);
      // an armed slot (Hop's special) is held down on purpose, so its .cap sits 2 art px lower: only its .toy is compared
      const same = (a, b) => a.every((x, i) => near(x.toy, b[i].toy) && (a[i].armed || b[i].armed || near(x.cap, b[i].cap)));
      if (!same(m.before, m.during) || !same(m.during, m.after)) why.push("a .toy or .cap rect moved");
      const clipped = m.during.filter((x) => !x.fits);
      if (clipped.length) why.push(`caption past its column: ${clipped.map((x) => `${x.caption} ${x.captionW}/${x.column}`).join(", ")}`);
      const off = m.during.filter((x) => x.color !== m.tintRgb);
      if (off.length) why.push(`cap not the tint (${m.tintRgb}): ${off.map((x) => `${x.caption} ${x.color}`).join(", ")}`);
      if (!m.tonesSet || !m.tonesSame) why.push("--cap-tones changed or unset");
      const floor = modeMinToy(s.width);
      const thin = m.during.filter((x) => x.toy[2] < floor);
      if (thin.length) why.push(`.toy under the ${floor} px floor at ${s.width}: ${thin.map((x) => `${x.caption} ${x.toy[2]}`).join(", ")}`);
      if (m.modeId !== "bench-probe") {
        // Slice 4A acceptance 2: a table mode's live and blocked slots each draw a 96 x 96 frontend/ui pixel icon at 24 px
        // (the key the table names); an off slot draws none.
        const bad = m.during.filter((x) => (x.caption || x.icon) && !(x.icon?.kind === "img" && /^\/virtual_pet\/frontend\/ui\/icon_mode_\w+\.png$/.test(x.icon.src)
          && x.icon.natural[0] === 96 && x.icon.natural[1] === 96 && x.icon.box[2] === 24 && x.icon.box[3] === 24));
        if (bad.length) why.push(`not a 24 px icon_mode_* pixel icon: ${bad.map((x) => `${x.caption} ${x.icon ? `${x.icon.kind} ${x.icon.box?.slice(2)}` : "none"}`).join(", ")}`);
      }
    }
    const toyW = m ? Math.min(...m.during.map((x) => x.toy[2])) : null;
    rows.push({ name: s.name, width: s.width, dpr: s.dpr, finish: m?.finish ?? null, pass: !why.length, why,
      toyW, wide: toyW >= modeMinToy(s.width), modeId: m?.modeId ?? null, icons: m ? m.during.map((x) => x.icon?.box?.slice(2) ?? null) : null, worstFit: m ? Math.max(...m.during.map((x) => x.captionW - x.column)) : null, long: m?.long ?? null });
  }
  const bad = rows.filter((r) => !r.pass);
  console.log(`shell mode pass rule (captions fit, rects unchanged, caps = tint, tones unchanged): ${rows.length - bad.length} of ${rows.length} pass`);
  for (const r of bad.slice(0, 30)) console.log(`  FAIL ${r.name}: ${r.why.join("; ")}`);
  // The plan's touch claim (3.6) is a measure, not a rule: it holds only where the toy is that wide.
  const byWidth = {};
  for (const r of rows) {
    const w = (byWidth[r.width] ||= { toyMin: Infinity, toyMax: 0, longFits: 0, longN: 0, n: 0 });
    w.toyMin = Math.min(w.toyMin, r.toyW);
    w.toyMax = Math.max(w.toyMax, r.toyW);
    w.longFits += r.long?.fits ? 1 : 0;
    w.longN += r.long ? 1 : 0;
    w.n++;
  }
  for (const [w, v] of Object.entries(byWidth)) {
    console.log(`  card ${w}: toy ${v.toyMin}-${v.toyMax} px wide (${v.toyMin >= modeMinToy(+w) ? "all" : "not all"} >= ${modeMinToy(+w)} floor)${v.longN ? `; "special 2" fits ${v.longFits} of ${v.longN}` : ""}`);
  }
  if (bad.length) process.exitCode = 1;
  return rows;
}

async function lightsPass(browser, shots) {
  const rows = [];
  const info = (name) => {
    const s = shots.find((x) => x.name === name && x.file);
    return s ? JSON.parse(fs.readFileSync(s.file.replace(/\.png$/, ".json"), "utf8")).lights : null;
  };
  const check = (label, ok, detail = "") => rows.push({ label, ok: !!ok, detail });
  const calm = (name, pet, drape, dim) => {
    const l = info(`tuck/calm/${name}`);
    check(`calm ${name}`, l && pet.test(l.pet) && (drape ? /ui\/drape_[sml]_3\.png$/.test(l.drape || "") : l.drape === null) && l.dim === dim &&
      !l.scene && l.drapeAnim === 0 && !/animation|transition/.test(l.drapeInline), l ? `${l.pet} ${l.drape} dim ${l.dim} anim ${l.drapeAnim} [${l.drapeInline}]` : "no shot");
  };
  calm("tap", /adult_sleepy_/, false, false);
  calm("tuck", /adult_asleep_/, true, true);
  calm("wake-tap", /adult_content_/, true, true);
  calm("wake", /adult_content_/, false, false);
  for (const s of shots.filter((x) => x.name.startsWith("tuck/align/") && x.file)) {
    const l = info(s.name);
    const off = l?.drapeBox ? l.petBox.map((v, i) => Math.abs(v - l.drapeBox[i])) : null;
    check(`align ${s.name.slice(11)}`, off && Math.max(...off) <= 1, off ? `max ${Math.max(...off).toFixed(2)} px` : "no drape");
  }
  const pairs = [["scene-1800", "state"], ["scene-2400", "state"], ["wake-1450", "wake-state"]]
    .map(([a, b]) => ({ label: `${a} vs ${b}`, a: shots.find((x) => x.name === `tuck/compare/${a}`)?.file, b: shots.find((x) => x.name === `tuck/compare/${b}`)?.file }))
    .filter((p) => p.a && p.b);
  for (const p of await pixelShares(browser, pairs)) check(`compare ${p.label}`, p.share <= LIGHTS_SHARE_MAX, `${(p.share * 100).toFixed(2)}% differ (need <= ${LIGHTS_SHARE_MAX * 100}%)`);
  for (const s of shots.filter((x) => x.name.startsWith("tuck/sheet-day/") && x.file)) {
    const l = info(s.name);
    const want = DRAPE_TABLE[s.species]?.[s.stage];
    check(`sheet ${s.species} ${s.stage}`, want ? l?.drape === `ui/drape_${want[0]}_3.png` : l?.drape === null, `${l?.drape}`);
  }
  // The drape sits on the pet (FM, 2026-11-02): its drawn pixels lie inside the pet's drawn pixels widened
  // by 12% a side, and never below the pet's feet line (a pixel of rounding allowed).
  for (const s of shots.filter((x) => /^tuck\/sheet-(day|dim)\//.test(x.name) && x.file)) {
    const l = info(s.name);
    if (!DRAPE_TABLE[s.species]?.[s.stage]) continue;
    const p = l?.petDrawn, d = l?.drapeDrawn;
    const slack = p ? 0.12 * (p[2] - p[0]) : 0;
    const ok = !!(p && d && d[0] >= p[0] - slack && d[2] <= p[2] + slack && d[3] <= p[3] + 1);
    check(`on the pet ${s.name.slice(5)}`, ok, p && d ? `drape ${d.map((v) => v.toFixed(1))} pet ${p.map((v) => v.toFixed(1))}` : "no box");
  }
  for (const r of rows) {
    if (!r.ok || /^(calm|align|compare|on the pet)/.test(r.label)) console.log(`  ${r.ok ? "pass" : "FAIL"} ${r.label}: ${r.detail}`);
  }
  console.log(`lights pass rules: ${rows.filter((r) => r.ok).length} of ${rows.length} pass`);
  if (rows.some((r) => !r.ok)) process.exitCode = 1;
  return rows;
}

// A contact sheet per group: the shots as captioned tiles, drawn by the browser.
async function buildSheets(browser, shots, outDir) {
  const groups = new Map();
  for (const s of shots.filter((x) => x.file)) {
    const key = s.group || "sheet";
    (groups.get(key) || groups.set(key, []).get(key)).push(s);
  }
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const made = [];
  for (const [key, list] of groups) {
    const tiles = list.map((s) => {
      const data = fs.readFileSync(s.file).toString("base64");
      return `<figure><img src="data:image/png;base64,${data}" style="width:${Math.round(s.tile || (s.clip === "screen" ? 160 : s.width * 0.5))}px"><figcaption>${s.label || s.name}</figcaption></figure>`;
    }).join("");
    await page.setContent(`<style>body{margin:0;padding:12px;background:#222;color:#ddd;font:11px system-ui}
      main{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start}figure{margin:0}img{display:block;image-rendering:pixelated}
      figcaption{margin-top:3px;max-width:200px}</style><main>${tiles}</main>`);
    await page.waitForLoadState("load");
    const file = path.join(outDir, "sheets", `${key}.png`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, fullPage: true });
    made.push(file);
  }
  await page.close();
  return made;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const shots = loadShots(opts);
  // BENCH_BROWSER=firefox runs the shots in Gecko (the owner's browser); default Chromium.
  const engine = process.env.BENCH_BROWSER === "firefox" ? "firefox" : "chromium";
  const { server, url } = await startServer();
  const browser = await require("playwright")[engine].launch();
  const started = Date.now();
  try {
    console.log(`${shots.length} shots -> ${opts.out}`);
    const failures = await runShots(browser, url, shots, opts.out, opts.workers);
    const done = shots.filter((s) => s.file).length;
    console.log(`${done} written in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    const mono = monoPass(shots);
    if (mono) fs.writeFileSync(path.join(opts.out, "mono-pass.json"), JSON.stringify({ ...mono,
      shots: shots.filter((s) => s.measure).map((s) => ({ name: s.name, ...s.measure })) }, null, 1));
    const lit = await monoLitCheck(browser, shots);
    for (const l of lit) {
      const bad = l.share <= MONO_LIT_MIN;
      console.log(`mono backlight ${bad ? "FAIL" : "ok"}: ${l.label} differ on ${(l.share * 100).toFixed(1)}% of pixels (need > ${MONO_LIT_MIN * 100}%)`);
      if (bad) process.exitCode = 1;
    }
    if (shots.some((s) => s.mode)) {
      const rows = modePass(shots);
      fs.writeFileSync(path.join(opts.out, "mode-pass.json"), JSON.stringify(rows, null, 1));
    }
    if (opts.preset === "tuck") {
      const rows = await lightsPass(browser, shots);
      fs.writeFileSync(path.join(opts.out, "tuck-pass.json"), JSON.stringify(rows, null, 1));
    }
    if (opts.preset === "snack") {
      const caught = shots.filter((s) => s.snackCatch && s.file);
      let bad = 0;
      for (const s of caught) {
        const info = JSON.parse(fs.readFileSync(s.file.replace(/\.png$/, ".json"), "utf8")).snack;
        const inside = info && info.cx >= info.box[0] && info.cx <= info.box[2] && info.cy >= info.box[1] && info.cy <= info.box[3];
        s.catchInfo = info;
        if (!inside) bad++;
        console.log(`  ${inside ? "pass" : "FAIL"} ${s.species.padEnd(14)} ${info ? `snack (${info.cx.toFixed(0)}, ${info.cy.toFixed(0)}) in box ${info.box.map((x) => x.toFixed(0)).join(",")}` : "no snack"}`);
      }
      console.log(`snack catch pass rule (the snack's centre inside the pet's opaque box at 600 ms): ${caught.length - bad} of ${caught.length} pass`);
      fs.writeFileSync(path.join(opts.out, "snack-catch.json"), JSON.stringify(caught.map((s) => ({ species: s.species, ...s.catchInfo })), null, 1));
      if (bad) process.exitCode = 1;
    }
    if (opts.preset === "bowls") {
      const bowls = await bowlPass(browser, url);
      fs.writeFileSync(path.join(opts.out, "bowl-pass.json"), JSON.stringify(bowls, null, 1));
      const set = bowls.filter((b) => b.own !== null);
      console.log(`bowl clip pass rule (each step >= ${BOWL_STEP_MIN * 100}% of the opaque pixels, no cut below the rim): ` +
        `${bowls.filter((b) => b.pass).length} of ${bowls.length} pass at their rim; ${set.length} have bowl_rim`);
      for (const b of bowls) {
        const bad = b.own !== null && !b.pass;
        console.log(`  ${bad ? "FAIL" : b.pass ? "pass" : "  - "} ${b.id.padEnd(14)} ${b.own !== null ? "bowl_rim" : "cand    "} ${b.rim} steps ${b.steps.map((x) => (x * 100).toFixed(1)).join(" / ")}`);
        if (bad) process.exitCode = 1;
      }
    }
    if (opts.sheet && opts.preset) {
      for (const f of await buildSheets(browser, shots, opts.out)) console.log(`sheet ${f}`);
    }
    if (failures.length) {
      console.error(`${failures.length} failed:\n  ${failures.slice(0, 20).join("\n  ")}`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
  }
}

// scripts/fresh-probe.js drives the same page with its own loop: it takes the shot's defaults and normalize.
if (require.main === module) main().catch((err) => { console.error(err.message); process.exit(1); });
module.exports = { DEFAULTS, normalize };
