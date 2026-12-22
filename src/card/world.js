// Trait flair (Sol's ui/flair_*): every so often each trait the pet has shows as
// a little flair around it, never on it: above its head, in the air around it,
// or on the ground at its feet. One trait per place per moment; traits sharing a
// place take turns. "frames": a 2-frame animation (_1, _2); "pair": two
// variants (_1 big, _2 small); otherwise one image.
const FEED_FULL_AT = 95; // fallback for older servers that only publish the rounded hunger
function foodFull(sensor) {
  const value = Number.parseFloat(sensor?.state);
  if (!Number.isFinite(value)) return null;
  const full = sensor.attributes?.full;
  return typeof full === "boolean" ? full : value >= FEED_FULL_AT;
}
const TRAIT_CAP = 4; // rates.py TRAIT_CAP, until the server says (life_stage trait_cap)
const STAGE_DAYS = { teen: 5, adult: 14 }; // rates.py STAGE_STARTS (120 h, 336 h), from the egg
// The excited frames are the celebration, a few flaps beside the greethop's bounce (owner: 10 s was much
// too long): the mood itself lasts rates.py EXCITED_MINUTES, and the card draws its content frames after this.
const EXCITED_POSE_MS = 3000;
const excitedPosed = (since, now) => since > 0 && now - since < EXCITED_POSE_MS;
const LINK_AFTER_MS = [600000, 1500000]; // the infrared link: 10-25 min after the page loads (random)
// The day's first link waits for someone watching (gaps-seams 5a, owner Q7): 1-3 min into
// a look (the first tap or swipe on a shown card, after none for LINK_TOUCHED_MS), and
// only while the last one was under LINK_TOUCHED_MS ago. Never on a hidden tab or an
// untouched wall tablet. Later links keep LINK_AFTER_MS.
// An idle line about a neighbour on the shelf (gaps-seams 5b), 1 in 6 idle lines.
const NEIGHBOUR_ODDS = 1 / 6;
const NEIGHBOUR_LINES = [(n) => `wonder what ${n} is up to ♪`, (n) => `*waves toward ${n}*`, (n) => `i hope ${n} is having a nice day`];
const LINK_FIRST_MS = [60000, 180000];
const LINK_TOUCHED_MS = 300000;
// A link already today on this browser (oncePerDay's `hatch-link-<pair>-<day>` keys).
function linkedToday(day = new Date()) {
  const end = `-${day.toDateString()}`;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("hatch-link-") && key.endsWith(end)) return true;
    }
  } catch (err) {
    // no storage: oncePerDay's own memory
  }
  return [...(oncePerDay.seen || [])].some((key) => key.startsWith("hatch-link-") && key.endsWith(end));
}
const FLAIR_EVERY_MS = [50000, 70000]; // between moments (random in this range)
const FLAIR_MS = 4200; // how long a moment lasts
// A first look's one early move (fresh-moment 7): this long after the look begins (the
// greeting's line done, the first look's first one on), and given up if not free by
// FIRST_MOVE_LATE_MS after.
const FIRST_MOVE_MS = 6000;
const FIRST_MOVE_LATE_MS = 15000;
// A first look's missed day visitor waits at most this long for its turn (fresh-moment 3).
const LATE_VISIT_MS = 60000;
const FLAIR = {
  storm_watcher: { place: "head", art: "frames" },
  thunder_heart: { place: "head", art: "frames" },
  early_bird: { place: "head" },
  moon_child: { place: "head", art: "pair" },
  music_lover: { place: "air", art: "pair" },
  social_butterfly: { place: "air", art: "frames" },
  snow_child: { place: "air", art: "pair" },
  breeze_rider: { place: "air", art: "frames" },
  night_owl: { place: "air", art: "frames" },
  sun_lover: { place: "air" },
  fireside: { place: "ground", art: "pair" },
  fog_wanderer: { place: "ground" },
  helper: { place: "ground" },
  player: { place: "ground" },
  homebody: { place: "ground" },
  couch_potato: { place: "ground" },
};
// Seasonal touches, by the viewer's own date (month, day; inclusive; or a
// function of the year for a holiday that moves). Each world can differ ("*"
// is every other world). Card option `seasonal: false` turns them off;
// `seasonal: <key>` shows one now (a preview, and card-check).
//
// What a season can have (its art is ui/season_<key>_<name>.png):
// - lanterns: a ground piece of the day (part.lantern: "ground" or "float")
// - corner: a piece in the top corners (part.corners: the sides)
// - sweet: by the door (part.sweets) and popped at the pet's feet on the treat day
// - costumes: a hat of the day; sink: how far into the head it sits, in frame
//   pixels; width at the scene's scale; skip: creatures it doesn't suit
// - flyer: crosses the sky at night, and by day where part.dayFlyers (flock: how many)
// - nightFlyer: crosses the night sky where part.nightFlyer (the witch)
// - visitor: comes by now and then; the pet startles, then greets it
// - snack: the snack prop, with snackLines; treat: the treat day, with treatLine
//   (thanks: the pet thanks whoever cared for it most; else treatSay); countdown: its name
// - dated: lines for named days ({on: [[m, d], ...] or (year) => [[m, d], ...]}),
//   about 1 in 3 of the costume lines on the day, only with holiday names on
// - bunting, mist (at night), leaves (falling: true is leaf_1..3, or a list of art), chirp
// - flyer.dayOnly: by day only, never at night (a bee, a butterfly)
// - confetti: the party's confetti at each costume moment and the treat (new year)
// - deco: false keeps the world's own right-hand decoration (no season_<key>_deco art)
// Any art name may be another file in ui/ as "ui/<name>" (seasonArt): new year wears
// the birthday party's hat and bunting, the summer crab is the tide pool's.
const SEASONS = [
  {
    key: "halloween", from: [10, 20], to: [10, 31],
    worlds: {
      "*": { lantern: "ground", corners: ["right"], dayFlyers: false, sweets: false },
      tidepool: { lantern: "float" }, // the lantern bobs in the water
      pond: { lantern: "float" },
      hearth: { sweets: true }, // a sweet by the door
      terrarium: { corners: ["left", "right"] }, // a tarantula's tank
      nightsky: { dayFlyers: true, nightFlyer: true }, // bats by day too; the witch at night
    },
    lines: ["boo!", "happy Halloween!", "spooky~", "trick or treat! hehe", "look how spooky I am!"],
    treat: [10, 31],
    treatLine: "trick or treat!",
    countdown: "Halloween", // "3 sleeps till Halloween!" before the treat day
    costumes: [
      { art: "hat", sink: 7, width: 64 },
      { art: "pumpkin_cap", sink: 10, width: 60 },
      { art: "cat_ears", sink: 10, width: 76,
        skip: ["kitten", "bunny", "deer", "bat", "squirrel", "lunamoth"] },
      { art: "horns", sink: 9, width: 68, skip: ["deer"] },
    ],
    lanterns: ["pumpkin", "pumpkin_2", "pumpkin_3"], // a new face every day
    corner: "web",
    sweet: "sweet",
    snack: "candy",
    snackLines: ["candy!! ♪", "ooh, candy corn!", "a treat! ♪"],
    flyer: { art: ["bat_1", "bat_2"], cls: "sbat", ms: 5200 },
    nightFlyer: { art: "witch", cls: "switch", ms: 7500 },
    visitor: { art: ["ghost_1", "ghost_2"], cls: "sghost", ms: 6500, startle: "eep!!", jump: "sulk",
      greet: ["hehe, hi ghost!", "oh, it's just a friendly ghost~", "boo to you too!"] },
    chirp: "spooky",
    bunting: true,
    mist: true,
  },
  {
    // US Thanksgiving (the fourth Thursday of November): from 12 days before
    // to the Sunday after.
    key: "thanksgiving", from: (y) => thanksgiving(y, -12), to: (y) => thanksgiving(y, 3),
    worlds: {
      "*": { lantern: "ground", corners: ["right"], dayFlyers: true, sweets: false },
      hearth: { sweets: true }, // a plate by the door
      terrarium: { corners: ["left", "right"] },
    },
    lines: ["gobble gobble!", "happy Thanksgiving!", "I'm thankful for you ♥", "smells like pie...",
      "so cozy~", "look at all the leaves!"],
    treat: (y) => thanksgiving(y),
    treatLine: "happy Thanksgiving! ♥",
    thanks: true,
    countdown: "Thanksgiving",
    costumes: [
      { art: "pilgrim_hat", sink: 7, width: 64 },
      { art: "leaf_crown", sink: 9, width: 76 },
      { art: "feather_band", sink: 9, width: 68 },
      { art: "acorn_cap", sink: 10, width: 60 },
    ],
    lanterns: ["cornucopia", "gourds", "basket"],
    corner: "leaves",
    sweet: "plate",
    snack: "pie",
    snackLines: ["pie!! ♪", "pumpkin pie, my favourite!", "mmm, warm from the oven ♪"],
    flyer: { art: ["goose_1", "goose_2"], cls: "sgoose", ms: 8000, flock: 3 },
    visitor: { art: ["turkey_1", "turkey_2"], cls: "sturkey", ms: 7000, walk: true, startle: "gobble?!", jump: "perk",
      greet: ["hi, turkey!", "happy Thanksgiving, turkey ♪", "gobble gobble to you too!"],
      // A party guest on your birthday (plan 7.3): the same visit in a party hat, its own greet.
      party: { art: ["turkey_party_1", "turkey_party_2"], cls: "sturkey party", greet: ["a turkey came to the party! ♪", "nice hat, turkey! ♥"] } },
    chirp: "harvest",
    bunting: true,
    leaves: true,
  },
  {
    // Winter lights: 1-31 December, after Thanksgiving (which wins 1 Dec in the
    // years it reaches it). Card only: no server holiday, no phone greeting. By the
    // viewer's date, so a hot December gets it too (northern bias, accepted).
    key: "winter", from: [12, 1], to: [12, 31],
    worlds: {
      "*": { lantern: "ground", corners: ["right"], dayFlyers: false, sweets: false }, // nightsky too
      tidepool: { lantern: "float" },
      pond: { lantern: "float" },
      hearth: { sweets: true }, // a mug by the door
      terrarium: { corners: ["left", "right"] },
    },
    lines: ["happy holidays! ♥", "merry everything ♪", "so many lights!", "twinkle twinkle ♪",
      "happy winter!", "cozy lights~"],
    dated: [
      { on: [[12, 24]], lines: ["Christmas Eve! ♪", "merry Christmas! ♥"] },
      { on: [[12, 25]], lines: ["merry Christmas! ♥"] },
      { on: (y) => hanukkahDays(y), lines: ["happy Hanukkah! ♥", "the lights are glowing ♪"] },
      { on: [[12, 31]], lines: ["happy new year soon!", "new year's eve! ♪"] },
    ],
    treat: [12, 21],
    treatLine: "so many lights! ♥",
    treatSay: "a little treat ♪",
    costumes: [
      { art: "knit_cap", sink: 8, width: 64 },
      { art: "earmuffs", sink: 9, width: 76 },
      { art: "light_wreath", sink: 9, width: 76 },
      { art: "star_cap", sink: 8, width: 60 },
    ],
    lanterns: ["paper_lantern", "star_lamp", "snow_lantern"],
    corner: "frost",
    sweet: "mug",
    snack: "cookie",
    snackLines: ["cookie!! ♪", "a star cookie, yay!"],
    flyer: { art: ["twinkle_1", "twinkle_2"], cls: "stwinkle", ms: 6500 },
    visitor: { art: ["hare_1", "hare_2"], cls: "snowhare", ms: 7000, walk: true, startle: "oh!", jump: "perk",
      greet: ["hi, little hare!"] },
    chirp: "harvest",
    bunting: true,
  },
  {
    // New year: 1-7 January, right after winter lights. Small on purpose: the birthday
    // party's hat (PARTY's sink and width, copied: ui-copy loads after this), bunting and
    // confetti, winter's twinkles, its own lanterns and a bun. No visitor.
    key: "newyear", from: [1, 1], to: [1, 7],
    worlds: {
      "*": { lantern: "ground", corners: [], dayFlyers: false, sweets: false },
    },
    lines: ["happy new year! ♪", "a whole new year to play ♪", "sparkle sparkle ★", "fresh start! ♪",
      "look how sparkly I am!", "cheers to us! ♥"],
    treat: [1, 1],
    treatLine: "happy new year!! ★",
    treatSay: "a sweet bun to start ♪",
    costumes: [
      { art: "ui/season_party_hat", sink: 7, width: 56 },
    ],
    lanterns: ["red_lantern", "sparklers", "bell"],
    snack: "bun",
    snackLines: ["a sweet bun! ♪", "a lucky bun, yum ♥"],
    flyer: { art: ["ui/season_winter_twinkle_1", "ui/season_winter_twinkle_2"], cls: "stwinkle", ms: 6500 },
    chirp: "harvest",
    bunting: "ui/party_bunting",
    confetti: true,
    deco: false,
  },
  {
    // Spring: 20 March-20 May, blossom and rain. Northern, by the viewer's date (as winter).
    // The server says the first day of spring (SEASON_START_LINES); the treat line is its own.
    key: "spring", from: [3, 20], to: [5, 20],
    worlds: {
      "*": { lantern: "ground", corners: ["right"], dayFlyers: true, sweets: false },
      hearth: { sweets: true }, // berries by the door
      terrarium: { corners: ["left", "right"] },
    },
    lines: ["happy spring! ♪", "everything's blooming ♥", "smell the flowers~", "pitter patter, rain ♪",
      "look, little sprouts!", "petals everywhere ♪", "a spring breeze~ ♥"],
    treat: [3, 20],
    treatLine: "the first blossoms! ♥",
    treatSay: "fresh berries! ♪",
    costumes: [
      { art: "flower_crown", sink: 8, width: 64 },
      { art: "rain_hat", sink: 6, width: 70 }, // a low hat: drawn a little wider
      { art: "sprout_cap", sink: 9, width: 60 },
      { art: "blossom_band", sink: 9, width: 76 },
    ],
    lanterns: ["blossom_lantern", "birdhouse", "watering_can"],
    corner: "blossom",
    sweet: "berries",
    snack: "strawberry",
    snackLines: ["strawberry!! ♪", "so juicy, yum ♪", "the first strawberry ♥"],
    flyer: { art: ["butterfly_1", "butterfly_2"], cls: "sbutterfly", ms: 7500, dayOnly: true },
    visitor: { art: ["duckling_1", "duckling_2"], cls: "sduckling", ms: 7500, walk: true, startle: "oh!", jump: "perk",
      greet: ["hi, little duckling!", "quack quack to you too ♪", "a duckling! so fluffy ♥"] },
    chirp: "harvest",
    bunting: true,
    leaves: ["petal_1"],
    deco: false,
  },
  {
    // Summer: 21 June-31 August, sun and the seaside. The walker is the tide pool's shore crab.
    key: "summer", from: [6, 21], to: [8, 31],
    worlds: {
      "*": { lantern: "ground", corners: ["right"], dayFlyers: true, sweets: false },
      hearth: { sweets: true }, // lemonade by the door
      terrarium: { corners: ["left", "right"] },
    },
    lines: ["happy summer! ☀", "hello, sunshine ☀", "a cool breeze, ahh~", "sand between my toes ♪",
      "long sunny days ♥", "splish splash ♪", "look at my summer hat!"],
    treat: [6, 21],
    treatLine: "sunshine all day! ☀ ♥",
    treatSay: "cold lemonade! ♪",
    costumes: [
      { art: "sun_hat", sink: 6, width: 72 }, // a low brim: drawn wider
      { art: "sailor_cap", sink: 8, width: 60 },
      { art: "lei", sink: 9, width: 76 },
    ],
    lanterns: ["firefly_jar", "pinwheel", "sand_pail"],
    corner: "palm",
    sweet: "lemonade",
    snack: "watermelon",
    snackLines: ["watermelon!! ♪", "so cool and sweet ♪", "drippy watermelon, yum ♥"],
    flyer: { art: ["bee_1", "bee_2"], cls: "sbee", ms: 6000, dayOnly: true },
    visitor: { art: ["ui/visitor_tidepool_shorecrab_1", "ui/visitor_tidepool_shorecrab_2"], cls: "scrab", ms: 8000, walk: true,
      startle: "eep!", jump: "perk", greet: ["hi, little crab!", "click clack, crab ♪", "a crab came to say hi ♥"] },
    chirp: "harvest",
    bunting: true,
    deco: false,
  },
];
// Hanukkah's first day ([month, day]: the civil date of 25 Kislev) in a year,
// from the browser's Hebrew calendar; null without one (then no Hanukkah lines,
// never wrong ones). Its eight days run on into January some years.
const HANUKKAH = new Map();
function hanukkah(year) {
  if (HANUKKAH.has(year)) return HANUKKAH.get(year);
  let at = null;
  try {
    const fmt = new Intl.DateTimeFormat("en-u-ca-hebrew", { month: "long", day: "numeric" });
    if (fmt.resolvedOptions().calendar === "hebrew") {
      for (let d = new Date(year, 10, 20); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
        const parts = fmt.formatToParts(d);
        const month = parts.find((x) => x.type === "month")?.value;
        const day = Number(parts.find((x) => x.type === "day")?.value);
        if (month === "Kislev" && day === 25) {
          at = [d.getMonth() + 1, d.getDate()];
          break;
        }
      }
    }
  } catch (err) {
    at = null; // no Intl calendars
  }
  HANUKKAH.set(year, at);
  return at;
}
// Hanukkah's days in December of a year (and the end of November when it starts early).
function hanukkahDays(year) {
  const first = hanukkah(year);
  if (!first) return [];
  return Array.from({ length: 8 }, (_, i) => {
    const d = new Date(year, first[0] - 1, first[1] + i);
    return [d.getMonth() + 1, d.getDate()];
  });
}
// The costume lines on a date: { lines, dated }, without festival names when off.
function seasonLines(season, date = new Date(), named = namedHolidays()) {
  const lines = unnamed(season.lines || [], named);
  if (!named || !season.dated) return { lines, dated: [] };
  const y = date.getFullYear();
  const today = (on) => (typeof on === "function" ? on(y) : on)
    .some(([m, d]) => m === date.getMonth() + 1 && d === date.getDate());
  return { lines, dated: season.dated.filter((x) => today(x.on)).flatMap((x) => x.lines) };
}
// One costume line: a named day's about 1 in 3, else the season's own. `draw(key, list)`
// (the card's _bag, daily-variety 1) picks with a memory; the key names the list.
function seasonLine(season, date = new Date(), named = namedHolidays(), draw = (key, list) => pick(list)) {
  const { lines, dated } = seasonLines(season, date, named);
  return dated.length && Math.random() < 1 / 3
    ? draw(`dated|${date.getMonth() + 1}-${date.getDate()}|${named ? 1 : 0}`, dated)
    : draw(`lines|${named ? 1 : 0}`, lines);
}
// Thanksgiving's [month, day] in a year (the fourth Thursday of November),
// moved by `days`.
function thanksgiving(year, days = 0) {
  const first = new Date(year, 10, 1).getDay(); // 0 Sunday ... 4 Thursday
  const at = new Date(year, 10, 1 + ((4 - first + 7) % 7) + 21 + days);
  return [at.getMonth() + 1, at.getDate()];
}
// A season piece's file in ui/ (no .png): its own, season_<key>_<name>, or a borrowed "ui/<name>".
const seasonArt = (season, name) => (name.startsWith("ui/") ? name.slice(3) : `season_${season.key}_${name}`);
const seasonDate = (when, year) => (typeof when === "function" ? when(year) : when);
const HEAD_SPRITE = 75; // px the sprite is drawn at inside a head crop (UX7 F2)
const HEAD_TOPS = new Map(); // frame|x -> the top of the head (see _headTop)
const FRAME_IMGS = new Map(); // src -> Image, for measuring frames not on show
const SEASON_COSTUME_MS = [600000, 900000]; // between costume moments (10-15 min)
const SEASON_FLYER_MS = [20000, 45000]; // between bats (or geese) flying by
const SEASON_VISITOR_MS = [240000, 420000]; // between ghosts (or turkeys)
const SEASON_NIGHT_FLYER_MS = [120000, 240000];
// The same pick all day for one pet: a small hash of the device and the date.
// The day lines take turns by (dailyPick, turnPick, the promise, a dream's callback): today,
// moved by whole days only under card-check (window.__hatchDayShift), so a run can stand
// on any day. Nothing else reads it.
const turnNow = () => new Date(Date.now() + (Number(globalThis.__hatchDayShift) || 0) * 864e5);
const dailyPick = (list, salt = "") => {
  const key = `${salt}|${turnNow().toDateString()}`;
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
};
// Fresh-expand E1 (docs/plan-2026-11-01-fresh-expand.md): a line said once a day, in
// turns. The local date as a day number (read as UTC, so a DST day is still one day).
const dayOrdinal = (date = turnNow()) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
const turnHash = (text) => {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
};
// One cycle's order of n: a shuffle seeded by the salt and the cycle.
const turnOrder = (n, salt, cycle) => {
  const order = [...Array(n).keys()];
  let x = turnHash(`${salt}|${cycle}`) || 1;
  for (let i = n - 1; i > 0; i--) {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    const j = x % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
};
// The list in turns, a day each: every line once in each cycle of n days, each cycle in its
// own order, and two salts (pets, keys) not in step. Across the join of two cycles: a list of
// seven or more never says a line within 3 days of its last (the cycle's first three days
// swap with a later one, before its own last three, so the next cycle reads those as they
// are); a shorter one never says it two days running. Pure: the same list, salt and day give
// the same line.
function turnPick(list, salt = "", date = turnNow()) {
  const n = list?.length || 0;
  if (n < 2) return list?.[0];
  const day = dayOrdinal(date);
  if (n === 2) return list[(day + turnHash(salt)) % 2];
  const cycle = Math.floor(day / n);
  const order = turnOrder(n, salt, cycle);
  const tail = turnOrder(n, salt, cycle - 1).slice(-3);
  if (n < 7) {
    if (order[0] === tail[2]) [order[0], order[1]] = [order[1], order[0]];
  } else {
    for (let j = 0; j < 3; j++) {
      const near = tail.slice(j); // said within 3 days of this one
      const k = order.findIndex((x, i) => i >= j && !near.includes(x));
      [order[j], order[k]] = [order[k], order[j]];
    }
  }
  return list[order[day % n]];
}
// A live line with a memory (daily-variety 1): a random pick from the list, never one of
// the last `keep` this key gave on this browser (default 3, at most one fewer than the
// list's distinct lines). An entry equal to a recent one counts as recent too, so a list
// may weight a line by listing it twice. The ring keeps list indices only, never text,
// in localStorage `hatch-bag-<key>` ({t: the day it was last used, r: the ring}; pruned
// with the day keys, pruneDatedKeys); without storage, in memory for the page's life.
// A key names one list (the device first, then what the list is): an index means
// nothing in another list. Indices past a list that got shorter are dropped. `prefer`
// (indices) narrows the pick to them while one of them is free (a coin between two pools
// that share one memory), else any free line.
// The evening's today line (daily-variety 1): which of the day's bits it told, as a hash
// (turnHash of the bit, never its text: a find's bit carries a world's item), per device:
// {t: the day (dayOrdinal), h: that day's hash or null (a wish, a visitor or the type's
// line), a: the hash that day avoided (the day before's)}. Read by _todayLine, written by
// the look that says it (todayBitTold); in memory without storage.
const TODAY_BIT_PREFIX = "hatch-todaybit-";
function todayBitRead(device) {
  const key = `${TODAY_BIT_PREFIX}${device}`;
  if (todayBitRead.mem?.has(key)) return todayBitRead.mem.get(key);
  let rec = null;
  try {
    rec = JSON.parse(localStorage.getItem(key) || "null");
  } catch (err) {
    // no storage: memory
  }
  return rec || null;
}
// The bit hash today's line must not repeat: yesterday's, if one was told.
function todayBitAvoid(device, day = dayOrdinal()) {
  const rec = todayBitRead(device);
  if (rec?.t === day) return rec.a ?? null;
  return rec?.t === day - 1 ? rec.h ?? null : null;
}
function todayBitTold(device, h, day = dayOrdinal()) {
  const key = `${TODAY_BIT_PREFIX}${device}`;
  const rec = { t: day, h: h ?? null, a: todayBitAvoid(device, day) };
  const mem = (todayBitRead.mem ??= new Map()); // only what storage refused
  try {
    localStorage.setItem(key, JSON.stringify(rec));
    mem.delete(key);
  } catch (err) {
    mem.set(key, rec); // no storage (or full): for this page's life
  }
}
const BAG_PREFIX = "hatch-bag-";
const BAG_RING = 8;
function freshPick(key, list, keep, prefer) {
  const n = list?.length || 0;
  if (n < 2) return list?.[0];
  const full = `${BAG_PREFIX}${key}`;
  const mem = (freshPick.mem ??= new Map()); // only what storage refused
  let ring = mem.has(full) ? mem.get(full) : null;
  try {
    if (ring === null) {
      const kept = JSON.parse(localStorage.getItem(full) || "null");
      if (Array.isArray(kept?.r)) ring = kept.r;
    }
  } catch (err) {
    // no storage (or a ring that isn't ours): memory
  }
  ring = (ring || mem.get(full) || []).filter((i) => Number.isInteger(i) && i >= 0 && i < n);
  const distinct = new Set(list).size;
  let k = Math.min(BAG_RING, distinct - 1, Number.isFinite(keep) ? Math.max(0, keep) : 3);
  let free = [];
  for (; k >= 0 && !free.length; k--) {
    const recent = new Set(ring.slice(Math.max(0, ring.length - k)).map((i) => list[i]));
    free = [...Array(n).keys()].filter((i) => !recent.has(list[i]));
  }
  const liked = prefer ? free.filter((i) => prefer.includes(i)) : [];
  if (liked.length) free = liked;
  const at = free[Math.floor(Math.random() * free.length)];
  ring = [...ring, at].slice(-BAG_RING);
  try {
    localStorage.setItem(full, JSON.stringify({ t: Math.floor(Date.now() / 864e5), r: ring }));
    mem.delete(full);
  } catch (err) {
    mem.set(full, ring); // no storage (or full): for this page's life
  }
  return list[at];
}
// The part of the day (daily-variety 2, 3): morning until 12:00, afternoon 12-17, evening from 17:00.
// The browser's hour, as oncePerDay's day. Pure.
function daySlot(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}
// The pet's little project (daily-variety 7a): a thing it builds by itself on the floor, begun in
// the morning, bigger by the afternoon, finished in the evening. Per world, picked by turnPick (one
// each for now, so more can join); its art is ui/<art>_<stage>.png (a 128 canvas, 32 art pixels).
const PROJECTS = {
  woodland: [{ id: "twig_den", art: "project_woodland" }],
  terrarium: [{ id: "pebble_cairn", art: "project_terrarium" }],
  hearth: [{ id: "cushion_fort", art: "project_hearth" }],
  tidepool: [{ id: "sandcastle", art: "project_tidepool" }],
  pond: [{ id: "reed_raft", art: "project_pond" }],
  nightsky: [{ id: "stardust_jar", art: "project_nightsky" }],
};
const PROJECT_STAGE = { morning: 1, afternoon: 2, evening: 3 };
// The days of a 7-day cycle it is out: 3, never two running. Each cycle takes one of the four ways to
// place 3 days in its first 6 with a gap between each, and its 7th day is always off, so two cycles
// never join up either.
const PROJECT_WEEKS = [[0, 2, 4], [0, 2, 5], [0, 3, 5], [1, 3, 5]];
// Is the project out on this day for this device? 3 days in 7, by the day (dayOrdinal, so card-check's
// day shift moves it) and the device: the cycle starts on a weekday of its own and picks its days by a
// hash of the cycle, so the days move week to week and two pets are not in step. Pure.
function projectDay(device, date = turnNow()) {
  // turnHash mixed once more: its low bits barely move between cycle numbers one apart.
  const hash = (text) => {
    let h = turnHash(text);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return (h ^ (h >>> 16)) >>> 0;
  };
  const day = dayOrdinal(date) + (hash(`project|${device || ""}`) % 7);
  const week = PROJECT_WEEKS[hash(`project|${device || ""}|${Math.floor(day / 7)}`) % PROJECT_WEEKS.length];
  return week.includes(((day % 7) + 7) % 7);
}
// Today's project for a world, device and part of the day ({id, stage, art}), or null on a day off or
// in a world with none. Its stage follows the slot. The small hours (a "morning" before 05:00) are
// still the evening before: its project, finished, not a new one begun at midnight. `on` is
// projectDay (the card passes its own, so the bench can pin a day). Pure.
function projectAt(world, device, slot, date = turnNow(), on = projectDay) {
  if (slot === "morning" && date.getHours() < 5) {
    date = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 20);
    slot = "evening";
  }
  const list = PROJECTS[world];
  if (!list?.length || !on(device, date)) return null;
  const { id, art } = turnPick(list, `project|${world}|${device || ""}`, date);
  const stage = PROJECT_STAGE[slot] ?? 3;
  return { id, stage, art: `${art}_${stage}` };
}
// Arrive mid-something (daily-variety 2): the first look of a slot opens with the pet already doing
// one of these, from what applies now. A fixed order, so turnPick takes turns over a steady list:
// the weather on the glass (a held look), a furnishing in use, a walk to the basket, today's costume,
// a trait's flair, a type's idle move, its habit's idle move, its own pose, the morning's yawn and
// stretch, the evening's sit-and-watch. Each reuses a move the card already makes.
const OPENINGS = ["glass", "furnish", "basket", "costume", "flair", "type", "habit", "pose", "stretch", "dusk"];
// Under reduced motion: only those with a still form (a pose holds its first frame, the flair and
// the hat stand, the furnishing has its own reduced path; the stretch is then the yawn alone, the
// sit-and-watch the cosy frames alone).
const OPENINGS_CALM = new Set(["furnish", "costume", "flair", "pose", "stretch", "dusk"]);
// The ids that apply, in OPENINGS' order. `facts`: {slot, calm, and a truthy entry per id that the
// slide can do now (glass, furnish, basket, costume, flair, type, habit, pose, yawn)}; the stretch is
// the morning's (it opens with the yawn, so it needs the frames), the sit-and-watch the evening's. Pure.
function openingOptions(facts) {
  const f = facts || {};
  const can = {
    ...f,
    stretch: f.slot === "morning" && !!f.yawn,
    dusk: f.slot === "evening",
  };
  return OPENINGS.filter((id) => !!can[id] && (!f.calm || OPENINGS_CALM.has(id)));
}
// The opening for today: turnPick over the options (salt: device and slot), never the last one this
// device opened with in that slot while another applies (the options change with the weather, the
// basket and the season, which turnPick alone can't see). Pure.
function openingPick(options, salt, last = null, date = turnNow()) {
  if (!options?.length) return null;
  const first = turnPick(options, salt, date);
  if (first !== last || options.length < 2) return first;
  return turnPick(options.filter((id) => id !== last), salt, date);
}
// The last opening per device and slot ("<device>|<slot>"): {t: its day (dayOrdinal), id}, in
// localStorage `hatch-opening-<key>` (pruned with the day keys), in memory without storage.
const OPENING_PREFIX = "hatch-opening-";
function openingLast(key) {
  const full = `${OPENING_PREFIX}${key}`;
  if (openingLast.mem?.has(full)) return openingLast.mem.get(full);
  try {
    const rec = JSON.parse(localStorage.getItem(full) || "null");
    if (rec && typeof rec.id === "string") return rec.id;
  } catch (err) {
    // no storage: memory
  }
  return null;
}
function openingTold(key, id, day = dayOrdinal()) {
  const full = `${OPENING_PREFIX}${key}`;
  const mem = (openingLast.mem ??= new Map()); // only what storage refused
  try {
    localStorage.setItem(full, JSON.stringify({ t: day, id }));
    mem.delete(full);
  } catch (err) {
    mem.set(full, id);
  }
}
// Slow surfaces inside a short look (daily-variety 4): the day's first look on a device may bring one
// slow surface forward, SLOW_MS into the look, chosen in turn from those that apply at that moment:
// the season's visitor (first wait 60-120 s, then SEASON_VISITOR_MS), the infrared link (1-3 min of a
// touched look) and the rare glass mark (never on the first view). The day key `slow-<device>` is spent
// only when the chosen one starts; the others keep their own timers.
const SLOW_MS = [20000, 40000];
const SLOW_SURFACES = ["visitor", "link", "mark"];
// The ids that apply, in SLOW_SURFACES' order. `facts`: a truthy entry per id that can come now. Pure.
function slowOptions(facts) {
  const f = facts || {};
  return SLOW_SURFACES.filter((id) => !!f[id]);
}
// Today's slow surface: turnPick over the options (salt: the device), or null. Pure.
function slowPick(options, salt, date = turnNow()) {
  return options?.length ? turnPick(options, salt, date) : null;
}
// A beat for each part of the day (daily-variety 3): the one allocation rule for a first look's own
// beats, the slot's (the afternoon's) and then the thought of the day (3b). `used`: the lines the look
// holds; `room`: the lines it may hold (FIRST_LOOK_LINES less the places kept for a gift's and a
// follow-up's async lines); `wants`: the candidates in order, a falsy one skipped. Each takes a free
// line at the end while there is one; the first that finds none is said on its own once the queue has
// drained (`extra`), at most one a look; the rest wait unsaid (their once-keys unspent, for the next
// look). Pure.
function lookAllot(used, room, wants) {
  const inline = [];
  let extra = null;
  let free = Math.max(0, room - used);
  for (const w of wants || []) {
    if (!w) continue;
    if (free > 0) {
      inline.push(w);
      free--;
    } else if (!extra) {
      extra = w;
    }
  }
  return { inline, extra };
}
// A thought of the day (daily-variety 3b): the shared lines (DAY_THOUGHTS) that apply on a date, its
// weekday's and the part of the year's (a month's first day, its 15th, early January, December from
// the 8th). The browser's own date (turnNow), never a hemisphere's season. Pure.
function thoughtShared(table, date = turnNow()) {
  const out = [...(table?.days?.[date.getDay()] || [])];
  const year = table?.year || {};
  const d = date.getDate();
  const m = date.getMonth();
  if (d === 1) out.push(...(year.month_start || []));
  if (d === 15) out.push(...(year.mid_month || []));
  if (m === 0 && d >= 2 && d <= 14) out.push(...(year.new_year || []));
  if (m === 11 && d >= 8) out.push(...(year.year_end || []));
  return out;
}
const THOUGHT_STAND_IN = 3; // a shared line stands in on about 1 day in 3 that has one
// The day's thought for one pet: its type's lines in turns (turnPick, the pet's salt); on a day the
// day's hash picks, a weekday or part-of-the-year line stands in, never the one it gave yesterday
// (December's line would land on two days running), so no line comes two days in a row. Pure.
function thoughtPick(own, table, salt, date = turnNow()) {
  if (!own?.length) return null;
  const raw = (d) => {
    const shared = thoughtShared(table, d);
    return shared.length && turnHash(`${salt}|${dayOrdinal(d)}`) % THOUGHT_STAND_IN === 0
      ? turnPick(shared, `${salt}|shared`, d) : turnPick(own, salt, d);
  };
  const line = raw(date);
  const yesterday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 12);
  return line === raw(yesterday) && !own.includes(line) ? turnPick(own, salt, date) : line;
}
// World visitors (docs/plan-2026-10-31-visitors.md, v2: plan-2026-11-01-visitors-v2.md):
// on about 4 days in 7 a small creature from the pet's world drops by at the scene's
// edge and the pet greets it. The server picks the day's visit and its window
// (house.visit); the card plays it, and keeps only "this screen played it" (the day's
// localStorage flag). With no house.visit (a subscribed older server) the card picks
// as v1 did (visitorDay). The roster (id, name, hours: "day" on a day screen, "night"
// on a night or dim one) is worlds.json's; the play data is here, by id: walk (on the
// ground line, else it flies in), cross (no stop: straight over), in (ms to arrive),
// stay (ms at the edge), lines (its two; VISIT_LINES are everyone's), catchup (its own
// catch-up line instead of "a <name> came by today ♪").
// Art: frontend/ui/visitor_<world>_<id>_<1|2>.png, 72 x 72 (18 x 18 world cells
// at 4 px a cell, as the props), shown 18 cells wide.
const VISIT_LINES = ["oh! a visitor ♪", "hi there, friend!"];
const VISITOR_PLAY = {
  chickadee: { lines: ["chick-a-dee-dee! ♪", "hello, little chickadee!"] },
  stellersjay: { lines: ["ooh, so blue!", "hi, jay! ♪"] },
  snail: { walk: true, in: 2600, stay: 4200, lines: ["take your time, snail~", "hello, slow friend"] },
  pillbug: { walk: true, lines: ["hi, pill bug! don't roll away~", "you look like a tiny armadillo!"] },
  ladybird: { lines: ["a ladybird! lucky ♪", "hi, ladybird! nice spots ♪"] },
  moth: { lines: ["hi, moth! the light's over there~", "hello, fuzzy friend ♪"] },
  robin: { walk: true, lines: ["hello, robin! ♪", "a robin at the window!"] },
  mouse: { walk: true, in: 900, lines: ["shh... hi, mouse ♪", "here, have a crumb ♪"] },
  cricket: { walk: true, lines: ["cri-cri! ♪", "sing me a song, cricket"] },
  gull: { lines: ["hi, gull! no snacks here~", "you smell like the sea ♪"] },
  shorecrab: { walk: true, lines: ["sideways hello! ♪", "hi, little crab!"] },
  seastar: { walk: true, in: 2600, stay: 4800, lines: ["a star in the water!", "hello, sea star~"] },
  dragonfly: { in: 900, lines: ["zoom! hi, dragonfly ♪", "so shiny!"] },
  strider: { walk: true, lines: ["whoa, it walks on water!", "hi, strider ♪"] },
  heron: { walk: true, in: 2000, lines: ["a heron! so tall...", "shh, it's fishing~"] },
  shootingstar: { catchup: "a shooting star went by! ♪", cross: true, lines: ["a shooting star! make a wish ✦", "whoa, look at it go! ✦"] },
  nighthawk: { lines: ["hi, nighthawk ♪", "my night flyer friend! ♪"] },
  raccoon: { walk: true, lines: ["hello, masked friend!", "a raccoon! say hi ♪"] },
};
// The regular roster by default. Include rain-only visitors for the collection
// and the after-rain window.
const visitorList = (world, { rain = false } = {}) => (Array.isArray(world?.visitors) ? world.visitors : [])
  .filter((v) => VISITOR_PLAY[v?.id] && (rain || !v.rain_only)).map((v) => ({ ...VISITOR_PLAY[v.id], ...v }));
// Finds (plan visitors v2 §3, §7): the reveal's lines, over a find's `a` from worlds.json
// ("a pine cone"). find (V1): one per find, by dailyPick salted with world|id; fresh (V2):
// a first-ever find; left (V3): a find a visitor left, by its roster name as is (a new one
// it left gets this line and the sparkle). A baby says BABY.find (V4).
const FIND_LINES = {
  find: [(a) => `${a}! ♪`, (a) => `look, ${a} ♪`, (a) => `ooh, ${a}~`],
  fresh: [(a) => `${a}! a new one ✦`],
  left: [(a, who) => `the ${who} left ${a} ♪`],
};
const FIND_STEP_MS = 2500; // the reveal: one find each
const FIND_LINE_MS = 2200; // its line, gone before the next find's
const FOUND_BITS = 3; // the away note's "found <a find>" bits, newest first
// Release switch (owner, 2026-11-01): on with V-F's final art. While on, the card shows
// the basket, reveal and find line (V1-V4), the "found" bit in the away note (V8), the
// gift take, line and pop (V5-V7), and the finds on the finds page. Turned off, it shows
// none of them (it never sends collect {gift}, so a gift waits on the server) and the
// finds page draws its visitors only. The server is the same either way: finds and gifts
// keep accruing. Read through findsShown(), so card-check and the bench can set it
// (HatchPetCard.findsShown).
const FINDS_SHOWN = true;
const findsShown = () => !!HatchPetCard.findsShown;
// Gifts (plan visitors v2 §5, §7 V5-V7): said once, on the receiver's own screen, at a
// first look. V5 names the find (its `name`, so "message in a bottle" is 40 characters);
// a gift-only find has no name in the line: "made" for those in GIFT_MADE (three, and each
// world's birthday crown, birthday plan 8.4), "found" for the other three (V6). A baby says
// BABY.gift (V7). No personality words, no nickname.
const GIFT_MADE = ["acorncup", "knittedheart", "paperboat", "flowercrown", "mosscrown", "papercrown", "shellcrown", "lilycrown", "starcrown"];
const GIFT_LINES = {
  find: (name) => `saved this ${name} for you ♥`,
  made: "made this for you ♥",
  found: "found this for you ♥",
};
const GIFT_LINE_MS = 5000; // the line, and the pop above the pet with it
// A find in worlds.json ({id, name, a, ...}), or null for one this card doesn't know.
const findOf = (worlds, world, id) => (Array.isArray(worlds?.[world]?.finds) &&
  worlds[world].finds.find((f) => f?.id === id)) || null;
// The collection page's tiles (plan visitors v2 §4, V-D) for one world (worlds.json's
// entry) from the virtual_pet/collection reply ({visitors: [id], finds: {id: day},
// gifts?}); `own` is the viewer's own unshared screen, the only one that reads `gifts`.
// Each tile is {kind: "visitor"|"find", id, name, met, heart}: met is drawn with its
// name, unmet is a silhouette with none. A find with a `when` and a gift-only one get no
// tile until met (owner, 2026-11-02); a find the viewer got as a gift is drawn with a ♥
// on their own screen, found by the house or not. Ids worlds.json lacks are skipped.
const collectionTiles = (world, reply, own) => {
  const seen = new Set(Array.isArray(reply?.visitors) ? reply.visitors : []);
  const found = reply?.finds && typeof reply.finds === "object" ? reply.finds : {};
  const gifts = new Set(own && Array.isArray(reply?.gifts) ? reply.gifts : []);
  const out = visitorList(world, { rain: true }).filter((v) => !v.rain_only || seen.has(v.id)).map((v) => ({
    kind: "visitor", id: v.id, name: v.name, met: seen.has(v.id), heart: false, artWorld: v.art_world,
  }));
  for (const f of Array.isArray(world?.finds) ? world.finds : []) {
    if (!f?.id) continue;
    const heart = gifts.has(f.id);
    const met = (!f.gift_only && Object.hasOwn(found, f.id)) || heart;
    if (!met && (f.gift_only || (Array.isArray(f.when) && f.when.length))) continue; // hidden until met
    out.push({ kind: "find", id: f.id, name: f.name, met, heart });
  }
  return out;
};
// The away note's bit for a `found` moment ({id, world}), or null.
const foundBit = (worlds, m) => {
  const f = findOf(worlds, m?.world, m?.id);
  return f?.a ? `found ${f.a}` : null;
};
const VISIT_FRIEND_AFTER = 3; // sighting days on this screen before a visitor is a friend (E3)
// Rare visits, card only (E10): no credit, nothing kept but the guest's day flag.
// The snack scene's food pool (art S3, owner 2026-11-08): cosmetic, card only. A snack scene adds one
// of these to the species' snack prop 1 time in FOOD_ODDS' denominator (1/3); a season's candy wins;
// it is not matched to likes. ui/food_<name>.png; never a season_ name.
const FOODS = ["tart", "toast", "rice_ball", "fish_biscuit", "cocoa", "fruit_bowl", "dumpling", "pancakes", "muffin", "star_cookie", "yogurt", "onigiri"];
const FOOD_ODDS = 1 / 3;
const PAIR_ODDS = 15; // a planned visit brings a friend 1 day in this many (V-b)
const GUEST_ODDS = 30; // a no-visit day brings a guest 1 day in this many (V-c)
const PAIR_BEHIND_MS = 1500; // the friend comes in this far behind, from the other side
const GUEST_HOURS = { day: 9, night: 19 }; // the guest's window starts: 3 hours each
// The pet's promise (F3): a 21-day cycle per pet (offset by its device), the topic by cycle.
// Day 0 the promise, days 1-3 practice now and then, day 4 the payoff (to day 7 if missed).
const PROMISE_CYCLE = 21;
const PROMISE_TOPICS = ["hop", "spin", "song"];
const PROMISE_PAYOFF = [4, 7]; // the first look from day 4, up to day 7, then it lapses
const PROMISE_PRACTICE_ODDS = 1 / 3; // an idle's chance of practice, days 1-3
function promiseDay(device, date = turnNow()) {
  const n = dayOrdinal(date) + (turnHash(`promise|${device || ""}`) % PROMISE_CYCLE);
  const cycle = Math.floor(n / PROMISE_CYCLE);
  return { day: n % PROMISE_CYCLE, cycle, topic: PROMISE_TOPICS[cycle % PROMISE_TOPICS.length] };
}
const CRUMB_ODDS = 1 / 15; // a feed's chance of the crumb line, once a day (E4 F-b)
const BUBBLE_POP_ODDS = 1 / 8; // a clean's chance of one bubble drifting up and popping (E4 M-b)
// The meal by the hour on this device (E4 F-a): null from 22 to 05.
const mealPart = (hour) => (hour >= 5 && hour < 11 ? "breakfast" : hour >= 11 && hour < 16 ? "lunch" : hour >= 16 && hour < 22 ? "supper" : null);
const VISIT_IN_MS = 1400; // to arrive (or leave), unless the visitor says
const VISIT_STAY_MS = 3000; // at the edge, past the greet's start
const VISIT_SWIPE_GRACE_MS = 600; // a swipe away and back within it keeps the visitor
const VISIT_CALM_MS = 5000; // reduced motion: still, then gone
const VISIT_CHECK_MS = 20000; // between looks for a visit
const VISIT_SHOWN_MS = 10000; // the slide on show this long first
const VISIT_AFTER_MS = 120000; // after an infrared link, before a visitor; a seasonal one after this
// One pet's day: is it a visit day, which of its world's three comes, and the
// start hour of each kind's 3-hour window. A day index (the local calendar date,
// read as UTC, so a DST day is still one day) plus an offset from the device:
// 4 visit days in every 7, and the three take turns, so any 21 days hold every
// visitor (12 visit days). Pure: the same date and device give the same day.
function visitorDay(date, device) {
  const day = Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
  let h = 0;
  for (const ch of `visit|${device || ""}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const n = day + (h % 7);
  const pos = n % 7;
  const visit = pos < 4;
  const who = visit ? (Math.floor(n / 7) * 4 + pos + (h >>> 3)) % 3 : null;
  let w = h ^ day;
  w = Math.imul(w ^ (w >>> 15), 0x2c1b3c6d) >>> 0;
  return { visit, who, day: 9 + (w % 7), night: 19 + ((w >>> 8) % 2) };
}
// Today's visitor once its 3-hour window is over (that day's or night's), else null:
// the catch-up's pick (the screen's kind doesn't matter, only the clock). Pure.
function visitorMissed(list, date, device) {
  const d = visitorDay(date, device);
  const v = d.visit && list?.[d.who];
  if (!v) return null;
  return date.getHours() >= (v.hours === "night" ? d.night : d.day) + 3 ? v : null;
}
// Once per device per day (localStorage; once per page load without it). The day is
// the browser's today, or a given one (a Date: the server's day for a visit).
function oncePerDay(name, day = new Date()) {
  const key = `hatch-${name}-${day.toDateString()}`;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch (err) {
    if (oncePerDay.seen?.has(key)) return false;
    (oncePerDay.seen ??= new Set()).add(key);
  }
  return true;
}
// A count kept per key, up to `max`: true while it is under (and counts this use). For the
// birthday countdown's idle lines: the key carries the server's birthday_year and birthday_in,
// never the browser's date (the browser may be in another time zone; birthday plan 3.1).
function usedUpTo(key, max) {
  const full = `hatch-${key}`;
  try {
    const n = Number(localStorage.getItem(full)) || 0;
    if (n >= max) return false;
    localStorage.setItem(full, String(n + 1));
  } catch (err) {
    const seen = (usedUpTo.seen ??= new Map());
    const n = seen.get(full) || 0;
    if (n >= max) return false;
    seen.set(full, n + 1);
  }
  return true;
}
// Which pet is on show, kept per browser (UX fix 2, F8): a reload, a phone waking a dropped tab
// or a rebuilt dashboard view comes back to it, not to the first. Keyed by the card's first
// device, so two cards don't share a place; a device that is gone is ignored.
function shelfKey(devices) {
  return `hatch-shelf-${devices[0]?.device || devices[0]}`;
}
function shelfRead(devices) {
  try {
    return localStorage.getItem(shelfKey(devices));
  } catch (err) {
    return null;
  }
}
function shelfWrite(ids, index) {
  try {
    localStorage.setItem(shelfKey(ids), ids[index]);
  } catch (err) {
    // no storage: the place is not kept
  }
}
// A swipe in this browser session (sessionStorage: the tab's life, not a reload's). The favourite
// opens the card only while there is none; after one, the shelf's place wins (FM, audit s2748).
function shelfMark(ids) {
  try {
    sessionStorage.setItem(`${shelfKey(ids)}-swiped`, "1");
  } catch (err) {
    // no storage: the favourite keeps opening the card
  }
}
// A tap on one pet's own notification (notify.open_on) opens the dashboard with
// ?hatch_pet=<its device>: the card that shows that pet opens on it, once, and takes
// the word off the address (a reload opens as usual). Never kept as a favourite. A
// pet this card doesn't show: the word stays for the card that does.
const OPEN_PARAM = "hatch_pet";
function openParamTake(devices) {
  if (!window.location.search.includes(OPEN_PARAM)) return null;
  let url;
  try {
    url = new URL(window.location.href);
  } catch (err) {
    return null;
  }
  const device = url.searchParams.get(OPEN_PARAM);
  if (!device || !devices.includes(device)) return null;
  // Only the word goes: the rest of the address stays as it was ("?kiosk", not "?kiosk=").
  const rest = url.search.slice(1).split("&").filter((part) => part.split("=")[0] !== OPEN_PARAM);
  url.search = rest.length ? `?${rest.join("&")}` : "";
  try {
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch (err) {
    // no history to write (a sandbox): the word stays, and a reload opens on it again
  }
  return device;
}
function shelfSwiped(devices) {
  try {
    return sessionStorage.getItem(`${shelfKey(devices)}-swiped`) === "1";
  } catch (err) {
    return false;
  }
}
// The pet this person's card opens on (the favourite, plan favourite-resting §5.3), by its
// device: a copy of the server's, so a page load opens there before the channel speaks. A
// shared screen keeps the household's default instead (no person). Every snapshot refreshes it.
const OPEN_ON_WAIT_MS = 1500; // the first time (no copy yet): the channel may still move the card
function openOnKey(user, shared) {
  return shared ? "hatch-open-house" : user ? `hatch-open-${user}` : null;
}
function openOnRead(key) {
  try {
    return key ? localStorage.getItem(key) : null;
  } catch (err) {
    return null;
  }
}
function openOnWrite(key, device) {
  try {
    if (!key) return;
    if (device) localStorage.setItem(key, device);
    else localStorage.removeItem(key);
  } catch (err) {
    // no storage: the card opens as it would with no choice
  }
}
// Was oncePerDay(name) used today on this browser? (Read only.)
function usedToday(name, day = new Date()) {
  const key = `hatch-${name}-${day.toDateString()}`;
  try {
    return !!localStorage.getItem(key);
  } catch (err) {
    return !!oncePerDay.seen?.has(key);
  }
}
// Once on this browser, ever (a key that isn't per day, so pruning leaves it).
function onceEver(name) {
  const key = `hatch-${name}`;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch (err) {
    if (onceEver.seen?.has(key)) return false;
    (onceEver.seen ??= new Set()).add(key);
  }
  return true;
}
// Whether onceEver(name) has already been spent, without spending it.
function onceSeen(name) {
  const key = `hatch-${name}`;
  try {
    return !!localStorage.getItem(key);
  } catch (err) {
    return !!onceEver.seen?.has(key);
  }
}
const WEEK_OLD = ["one week old today! ♥", "a whole week together! ♥"]; // gaps-seams 1b
// The card's own per-day keys (oncePerDay's `hatch-<name>-<Date.toDateString()>`, and the
// treat's `hatch-treat-...-<toDateString>`) older than PRUNE_DAYS go, once at card start.
// Only keys that start "hatch-" and end in a day like "Fri Oct 31 2026" are touched, and
// freshPick's `hatch-bag-` rings, the today bit (`hatch-todaybit-`) and the last opening
// (`hatch-opening-`) unused that long.
const PRUNE_DAYS = 14;
const DATED_KEY = /^hatch-.+-((?:Sun|Mon|Tue|Wed|Thu|Fri|Sat) (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{2} \d{4})$/;
function pruneDatedKeys(now = Date.now()) {
  try {
    const old = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const day = key && DATED_KEY.exec(key);
      const at = day && new Date(day[1]).getTime();
      if (at && now - at > PRUNE_DAYS * 86400000) old.push(key);
      if (key?.startsWith(BAG_PREFIX) || key?.startsWith(TODAY_BIT_PREFIX) || key?.startsWith(OPENING_PREFIX)) { // freshPick's rings, the today bit, the last opening: by their own day
        let t = null;
        try {
          t = JSON.parse(localStorage.getItem(key))?.t;
        } catch (err) {
          // not ours to read: dropped below
        }
        if (!Number.isFinite(t) || Math.floor(now / 864e5) - t > PRUNE_DAYS) old.push(key);
      }
    }
    old.forEach((key) => localStorage.removeItem(key));
  } catch (err) {
    // no storage: nothing piles up
  }
}
const seasonPart = (season, world) => ({ ...season.worlds["*"], ...season.worlds[world] });
function seasonNow(config, date = new Date()) {
  if (config?.seasonal === false) return null;
  if (typeof config?.seasonal === "string") return SEASONS.find((x) => x.key === config.seasonal) || null;
  const md = [date.getMonth() + 1, date.getDate()];
  const after = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]);
  const year = date.getFullYear();
  return SEASONS.find((x) => after(md, seasonDate(x.from, year)) && after(seasonDate(x.to, year), md)) || null;
}


// Is it the pet's night (the household's bedtime and wake time, as sensor.life_stage's sleep_times
// carries them), or the hour before bedtime? A tuck is then expected (care reactions D, plan 4.2), a
// wake grogginess. `early` is minutes before bedtime that count. No sleep_times (an older server): false.
function inSleepWindow(sleep, now = new Date(), early = 60) {
  if (!sleep || typeof sleep.bedtime !== "string" || typeof sleep.wake !== "string") return false;
  const minutes = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const bed = minutes(sleep.bedtime);
  const wake = minutes(sleep.wake);
  if (bed == null || wake == null) return false;
  const at = now.getHours() * 60 + now.getMinutes();
  const from = (bed - early + 1440) % 1440;
  return from <= wake ? at >= from && at < wake : at >= from || at < wake;
}
