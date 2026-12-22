// Where the settings sheet's Scroll button goes (card-status `_settingsNext`): the first row the
// box cuts off comes up whole under the sticky header, with its heading. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const src = require("./card-source.js");

const body = src.match(/\n  _settingsNext\(box, head\) (\{[\s\S]*?\n  \})\n/)[1];
const next = new Function("box", "head", body);

// A box `height` tall over blocks [class, height], scrolled to `top`; the header covers its first 40.
function sheet(blocks, { height = 160, top = 0 } = {}) {
  const box = { scrollTop: top, clientHeight: height, getBoundingClientRect: () => ({ bottom: height }) };
  const head = { offsetHeight: 40, getBoundingClientRect: () => ({ top: 0, bottom: 40 }), matches: () => false };
  let at = 40;
  const kids = blocks.map(([cls, h]) => {
    const y = at;
    at += h;
    return { y, matches: (q) => q.split(", ").includes(`.${cls}`),
      getBoundingClientRect: () => ({ top: y - box.scrollTop, bottom: y + h - box.scrollTop }) };
  });
  box.children = [head, ...kids];
  box.children.forEach((k, i) => { k.previousElementSibling = box.children[i - 1] || null; });
  return { box, head, kids };
}
const under = (s, kid) => kid.y - 40 - 2; // that block's top, 2 px under the header

test("the first cut row comes up whole under the header", () => {
  const s = sheet([["row", 44], ["row", 44], ["row", 44], ["row", 44]]);
  assert.equal(next(s.box, s.head), under(s, s.kids[2]));
});

test("a cut row brings its heading and sub-heading; a cut note brings its row", () => {
  const a = sheet([["row", 44], ["sec", 20], ["ssub", 24], ["srow", 44]]);
  assert.equal(next(a.box, a.head), under(a, a.kids[1]));
  const b = sheet([["row", 44], ["row", 44], ["shellnote", 40], ["row", 44]]);
  assert.equal(next(b.box, b.head), under(b, b.kids[1]));
});

test("a row cut only in the blank under its pill counts as seen", () => {
  const seen = sheet([["srow", 84], ["srow", 44], ["srow", 44]]); // the second ends 8 px past the foot
  assert.equal(next(seen.box, seen.head), under(seen, seen.kids[2]));
  const cut = sheet([["srow", 85], ["srow", 44], ["srow", 44]]);
  assert.equal(next(cut.box, cut.head), under(cut, cut.kids[1]));
});

test("a block taller than the box still moves the page", () => {
  const s = sheet([["row", 44], ["shellnote", 400]], { top: 0 });
  assert.equal(next(s.box, s.head), 160 - 40 - 16);
});
