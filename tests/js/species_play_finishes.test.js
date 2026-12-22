const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {webcrypto} = require("node:crypto");

const root = path.resolve(__dirname, "../..");
const frontend = path.join(root, "custom_components/virtual_pet/frontend");
const parts = require("./card-source").split("\nconst TOGETHER_STYLE = ")[0];
const sources = parts.slice(parts.indexOf("const PlayCatalog"));
const page = {hidden:false, createElement: tag => new SceneNode(tag), createElementNS: (_, tag) => new SceneNode(tag)};
const {TogetherScenes, TogetherEngine, WoodlandRules} = new Function(
  "BASE", "VERSION", "Image", "document", "spriteSrc", "calm", "crypto",
  sources + "\nreturn {TogetherScenes, TogetherEngine, WoodlandRules};",
)("", "test", class extends SceneNode { constructor() { super("img"); } },
  page,
  (id, frame) => "/sprites/" + id + "/" + frame + ".png", () => true, webcrypto);

function SceneNode(tag) {
  this.tag = tag;
  this.className = "";
  this.style = {};
  this.dataset = {};
  this.children = [];
  this.attrs = {};
  this.classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className += " " + name; },
    remove: name => { this.className = this.className.split(" ").filter(c => c !== name).join(" "); },
    toggle: (name, force) => this.classList[force ? "add" : "remove"](name),
  };
}
SceneNode.prototype.append = function (...nodes) {
  nodes.forEach(node => { node.parentElement = this; this.children.push(node); });
};
SceneNode.prototype.replaceChildren = function (...nodes) {
  this.children = [];
  this.append(...nodes);
};
SceneNode.prototype.prepend = function (node) { this.children.unshift(node); };
SceneNode.prototype.remove = function () {
  if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this);
};
SceneNode.prototype.isConnected = true;
SceneNode.prototype.setAttribute = function (key, value) { this.attrs[key] = value; };
SceneNode.prototype.querySelector = function (selector) {
  const match = selector[0] === "."
    ? el => el.classList.contains(selector.slice(1))
    : el => el.attrs.role === "status";
  return descendants(this).find(match);
};

function descendants(el) {
  return el.children.flatMap(node => [node, ...descendants(node)]);
}

// Compare artwork without any pose, status text or Toss button.
function artwork(el) {
  return descendants(el).filter(node =>
    !node.classList.contains("together-actor") && !node.classList.contains("dock") &&
    (node.src || node.tag === "polyline" || node.classList.contains("play-mark") ||
     node.classList.contains("strand") || node.classList.contains("glint"))
  ).map(node => [node.src, node.className, node.attrs, node.style]);
}

function checkImages(el, label) {
  for (const node of descendants(el)) {
    if (node.src) assert.ok(fs.existsSync(path.join(frontend, node.src.split("?")[0])), label + " " + node.src);
  }
}

function checkSolvedPieces(board, play) {
  const round = play.round;
  const pieces = descendants(board);
  if (round.id === "puffin") {
    const fish = pieces.filter(el => el.classList.contains("fish"));
    assert.deepEqual(fish.map(el => el.style.left), round.fish.map((x, i) =>
      17 + x * 22 + 11 * (round.sizes[i] - 1) + "%"));
    assert.equal(fish[0].classList.contains("lead-fish"), true);
  } else if (round.id === "corgi") {
    const flock = pieces.filter(el => el.src === play.prop(play.kit.gift));
    assert.equal(flock.length, round.sheep.length);
    const [first, second] = flock.map(el => el.style);
    if (round.route) {
      assert.ok(parseFloat(first.left) > parseFloat(second.left));
      assert.ok(parseFloat(second.top) - parseFloat(first.top) >= 30);
    } else {
      assert.equal(first.top, second.top);
      assert.ok(parseFloat(second.left) - parseFloat(first.left) >= 35);
    }
    assert.ok(board.querySelector(".flock-path"));
  } else if (round.id === "hamster") {
    const seeds = pieces.filter(el => el.src === play.prop(play.kit.gift));
    assert.equal(seeds.length, round.tray);
    const [first, second] = seeds.map(el => el.style);
    if (round.route) {
      assert.equal(first.left, second.left);
      assert.ok(parseFloat(first.top) - parseFloat(second.top) >= 25);
    } else {
      assert.equal(first.top, second.top);
      assert.ok(parseFloat(first.left) < 50 && parseFloat(second.left) > 65);
    }
  } else if (round.id === "firefly") {
    const marks = pieces.filter(el => el.classList.contains("signal"));
    assert.deepEqual(marks.map(el => el.style.width), round.pattern.map(mark => mark ? "24%" : "9%"));
  }
}

function progress(revision, route) {
  return {version: 1, revision, tier: WoodlandRules.growth(revision),
    outcome: revision ? (route ? "B" : "A") : null, preference: null};
}

function solution(id, route, layout) {
  const queue = [[WoodlandRules.starts(id, layout), []]];
  const seen = new Set();
  for (const [round, moves] of queue) {
    if (round.phase === "done") return moves;
    const key = JSON.stringify(round);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const action of ["a", "b", "x", "tuck"]) {
      const next = WoodlandRules.step(round, action);
      if (next !== round && !next.miss && (next.route == null || next.route === route)) {
        queue.push([next, [...moves, action]]);
      }
    }
  }
  throw Error("No solution for " + id + " route " + route);
}

function mount(id, saved, send, options = {}) {
  const species = require(path.join(frontend, "sprites", id, "species.json"));
  const screen = new SceneNode("div");
  const panel = new SceneNode("section");
  const status = new SceneNode("p");
  status.setAttribute("role", "status");
  const board = new SceneNode("div");
  panel.append(status, board);
  const slide = {
    speciesId:id, species, screen, drawn:"adult", ids:{"sensor.life_stage":"sensor.synthetic"},
    house:{gameplay:{pet_ref:"fixture", together:saved}},
    habitatHome:{spots:[{}, {id:"fixture-furnishing"}]},
  };
  const card = {
    isConnected:true, timers:[],
    _activityReady:() => true, _owned:() => false, _patOn:() => true, _freeBody:() => true, _questionOn:() => false,
    _drain:() => {}, _stop:() => {}, _later:(_s, ms, fn, options) => {
      card.timers.push({ms, ...options});
      if (options.key) return;
      card.onTossEnd = fn;
    },
    _waapi:() => assert.fail("Reduced motion attempted an animation"),
    _frames:() => ["adult_content_2"],
    _habitatSync:() => {},
    _activityOpen:(_s, options) => {
      slide.activity = {...options, panel};
      card._activityUpdate();
      return true;
    },
    _activityUpdate:(_s, {keepBoard = false} = {}) => {
      status.textContent = slide.activity.text();
      if (!keepBoard) {
        board.replaceChildren();
        slide.activity.render(board);
      }
    },
  };
  const play = TogetherScenes.create(card, slide, id, {send, start:() => {}, message:() => {}, ...options});
  const slots = () => slide.activity.buttons();
  const move = key => slots().find(slot => slot?.keys.includes(key)).act();
  const leave = () => {
    const activity = slide.activity;
    slide.activity = null;
    activity.close("leave");
  };
  return {play, board, status, slots, card, move, leave};
}

for (const id of Object.keys(TogetherEngine.activities)) {
  test(id + " keeps both solved boards and shows each confirmed home tier", async () => {
    const home = [];
    for (const route of [0, 1]) {
      const tiers = [];
      for (const revision of [1, 3, 6]) {
        const {play} = mount(id, progress(revision, route));
        play.rest();
        const shelf = play.layer.querySelector(".resting-keepsake");
        assert.equal(shelf.dataset.route, route);
        assert.equal(shelf.dataset.stage, WoodlandRules.growth(revision));
        checkImages(shelf, id);
        tiers.push(artwork(shelf));
      }
      assert.equal(new Set(tiers.map(tier => JSON.stringify(tier))).size, 3, "tiers add visual detail");
      home.push(tiers);
    }
    for (const [i, first] of home[0].entries()) assert.notDeepEqual(first, home[1][i]);

    const finishes = [];
    for (const route of [0, 1]) {
      const prior = progress(2, 1-route);
      const sent = [];
      const {play, board, status, slots, card, move, leave} = mount(id, prior, async payload => {
        sent.push(payload);
        return sent.length === 1 ? null : {result:"ok", ...progress(3, route)};
      });
      play.join();
      solution(id, route, 0).forEach(action => move(action === "tuck" ? "x" : action));
      assert.equal(play.round.phase, "done");
      assert.equal(play.round.route, route);
      assert.equal(play.status, "saving");
      assert.ok(slots().find(slot => slot?.cap === "Replay").disabled);
      const solved = artwork(board);
      const artNode = board.children[1];
      checkImages(board, id);
      checkSolvedPieces(board, play);
      assert.ok(solved.length >= 4);
      finishes.push(solved);
      await new Promise(setImmediate);
      assert.equal(play.status, "retry");
      assert.equal(status.textContent, "Not saved yet. Tap Save.");
      const save = slots().find(slot => slot?.label === "Retry saving");
      const replay = slots().find(slot => slot?.label === "Play again");
      assert.deepEqual([save.cap, save.icon, save.disabled], ["Save", "icon_mode_keep", false]);
      assert.deepEqual([replay.cap, replay.icon, replay.disabled], ["Replay", "icon_mode_restart", true]);
      assert.equal(slots().find(slot => slot?.cap === "Toss").icon, "icon_play");
      move("r");
      assert.equal(play.round.phase, "done", "replay leaves the unconfirmed receipt available");
      assert.equal(board.querySelector(".dock").attrs["aria-disabled"], "false");
      assert.strictEqual(board.children[1], artNode);
      assert.deepEqual(artwork(board), solved);
      assert.deepEqual(play.view, prior);
      move("y");
      assert.equal(play.status, "saving");
      assert.equal(board.querySelector(".dock").attrs["aria-disabled"], "true");
      assert.strictEqual(board.children[1], artNode);
      assert.deepEqual(artwork(board), solved);
      await new Promise(setImmediate);
      assert.strictEqual(sent[0], sent[1], "retry sends the original receipt request");
      assert.equal(play.status, "saved");
      assert.equal(board.querySelector(".dock").attrs["aria-disabled"], "false");
      assert.equal(slots().find(slot => slot?.cap === "Replay").disabled, false);
      assert.strictEqual(board.children[1], artNode);
      assert.deepEqual(play.view, progress(3, route));
      move("t");
      assert.equal(play.round.phase, "toss");
      card.onTossEnd();
      assert.deepEqual(artwork(board), solved);
      assert.equal(sent.length, 2, "Toss does not save the finish again");
      leave();
      assert.deepEqual(artwork(play.layer), home[route][1]);
    }
    assert.notDeepEqual(finishes[0], finishes[1], "both endings differ without their captions or poses");
  });
}

test("leaving an unconfirmed finish recalls only the previously saved route", async () => {
  const {play, move, leave} = mount("gecko", progress(1, 1), async () => null);
  play.join();
  solution("gecko", 0, 0).forEach(move);
  await new Promise(setImmediate);
  assert.equal(play.status, "retry");
  leave();
  const shelf = play.layer.querySelector(".resting-keepsake");
  assert.equal(shelf.dataset.route, 1);
  assert.equal(shelf.dataset.stage, 1);
});

test("Squirrel end props clear Toss when either station is on the right", () => {
  for (const route of [0, 1]) for (const nook of [0, 1]) {
    const {play, board, move} = mount("squirrel", progress(0, 0), () => null);
    play.join();
    const key = side => side ? "b" : "a";
    move(key(route));
    if (!route) move("a"); // Lift the scale in the first layout.
    move(key(route)); // The basket is left, drying rack right.
    move(key(nook));
    assert.equal(play.round.phase, "done");
    assert.equal(play.round.nook, nook);
    const toss = board.querySelector(".dock");
    const props = descendants(board).filter(node => node.classList.contains("piece") &&
      parseFloat(node.style.left) >= 70 && node.style.top !== toss.style.top);
    assert.ok(props.length >= 2);
    // Model the compact LCD with the dock's 44 px minimum and conservative
    // rotated-square bounds for each image, including its transparent margin.
    const width = 184, height = 130;
    const dockBottom = parseFloat(toss.style.top) * height / 100 + 22;
    for (const {style} of props) {
      const angle = parseFloat(style.rotate) * Math.PI / 180;
      const half = parseFloat(style.width) * width / 200;
      const top = parseFloat(style.top) * height / 100 -
        half * (Math.abs(Math.sin(angle)) + Math.abs(Math.cos(angle)));
      assert.ok(top > dockBottom, "finish prop overlaps Toss");
    }
  }
});

test("conflict keeps the local result visible and recalls the other screen's saved route", async () => {
  const latest = progress(6, 1);
  const {play, board, status, move, leave} = mount("puffin", progress(5, 0),
    async () => ({result:"changed", ...latest}));
  play.join();
  solution("puffin", 0, 0).forEach(move);
  const art = board.children[1];
  await new Promise(setImmediate);
  assert.equal(play.status, "conflict");
  assert.match(status.textContent, /Another screen saved first/);
  assert.strictEqual(board.children[1], art);
  assert.equal(play.round.route, 0);
  assert.deepEqual(play.view, latest);
  leave();
  const shelf = play.layer.querySelector(".resting-keepsake");
  assert.equal(shelf.dataset.route, 1);
  assert.equal(shelf.dataset.stage, 3);
});

// docs/audit-2026-12-21.md row 14.
test("only a finish that is saving or can be saved outlives a hidden tab, with its timers", async () => {
  const replies = [null, {result:"ok", ...progress(2, 0)}];
  const {play, card, move} = mount("gecko", progress(1, 1), async () => replies.shift());
  try {
    page.hidden = true;
    assert.equal(play.keeps(), false);
    assert.equal(play.available(), false);
    page.hidden = false;
    play.join();
    assert.equal(play.keeps(), false, "an unfinished round");
    solution("gecko", 0, 0).forEach(move);
    page.hidden = true;
    assert.equal(play.status, "saving");
    assert.ok(play.keeps() && play.available());
    assert.equal(card.timers.find(timer => timer.key === "woodland.save").hidden, "keep");
    await new Promise(setImmediate);
    assert.equal(play.status, "retry");
    assert.ok(play.keeps() && play.available());
    move("t");
    assert.equal(play.round.phase, "toss");
    assert.ok(play.keeps(), "a toss is still the finish");
    assert.equal(card.timers.find(timer => timer.ms === 1300).hidden, "keep");
    card.onTossEnd();
    move("y");
    await new Promise(setImmediate);
    assert.equal(play.status, "saved");
    assert.equal(play.keeps(), false);
    assert.equal(play.available(), false);
  } finally { page.hidden = false; }
});

// Row 16: a tap on Join while the pet is busy says why, and the next one starts.
test("Join says to wait during a pet move instead of doing nothing", () => {
  const {play, card} = mount("gecko", progress(0, 0), async () => null, {warm:true, date:() => "2026-12-21"});
  const said = [];
  let busy = "Give me a moment.";
  card._togetherWait = (_s, asked) => { assert.equal(asked, play); return busy; };
  card._write = (_s, line) => said.push(line);
  assert.equal(play.visit(), true);
  const join = play.offerButton;
  assert.equal(join.textContent, "Join");
  join.onclick({stopPropagation() {}});
  assert.deepEqual(said, [busy]);
  assert.equal(play.round, undefined);
  busy = "";
  join.onclick({stopPropagation() {}});
  assert.equal(play.round.phase, "choose");
  assert.equal(said.length, 1);
});
