// Rows 6, 12 and 23 of docs/audit-2026-12-21.md. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const src = require("./card-source");

const part = (name) => fs.readFileSync(path.join(__dirname, `../../src/card/${name}.js`), "utf8");
const lum = (rgb) => rgb.reduce((n, v, i) => n + [0.2126, 0.7152, 0.0722][i] * (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test("a world finish's caption ink reads on every fixed band under the captions, whatever world wears it", () => {
  const fn = (name) => src.match(new RegExp(`function ${name}\\([^]*?\\n}\\n`))[0];
  const block = part("shell-data");
  const at = block.indexOf("const FINISHES = {");
  const { FINISHES, deviceInk } = vm.runInNewContext(
    `const PRINT_W = ""; ${fn("mixHex")} ${fn("deviceInk")} ${block.slice(at, block.indexOf("\n};\n", at) + 4)} ({ FINISHES, deviceInk })`);
  // The bands captions were measured on (style.js, .finish-<key>), 284 to 420 px.
  const bands = { woodland: ["#e07a40", "#d76a35"], aqua: ["#1fa0ae", "#168d9c"], grove: ["#74bd62", "#4e965c"],
    celestial: ["#6255bb", "#413c91"], dune: ["#cc9d62", "#c39257"] };
  const css = part("style");
  for (const [key, under] of Object.entries(bands)) {
    for (const world of ["#e8834a", "#d8b07a", "#c75b5b", "#3f7f8c", "#6f9e4f", "#3d4a8a"]) {
      const ink = deviceInk(FINISHES[key].face(world)).match(/\d+/g).map(Number);
      for (const band of under) {
        assert.ok(css.includes(band), `${band} is still in the CSS`);
        assert.ok(ratio(ink, rgb(band)) >= 4.5, `${key} on ${world}, ${band}: ${ratio(ink, rgb(band)).toFixed(2)}`);
      }
    }
  }
});

test("chips that would cover the question are placed again, packed, once", () => {
  const visit = part("card-visit");
  const body = visit.slice(visit.indexOf("  _askPlace(s, box"), visit.indexOf("  // A question with its answers as buttons"));
  assert.match(body, /if \(!tight && bubble\.offsetTop \+ bubble\.offsetHeight > box\.offsetTop\) \{\s*this\._askPlace\(s, box, true\);\s*return;/);
  assert.match(body, /classList\.toggle\("tight", tight\)/); // a later plain call unpacks it
});

test("the game picker ends a care scene before it opens", () => {
  const games = part("card-games");
  const start = games.slice(games.indexOf("  _startGame(s, button)"), games.indexOf("  _canComfortPlay(s)"));
  const end = start.indexOf("this._sceneEnd(s)");
  assert.ok(end > 0 && end < start.indexOf("s.game = { picking: true"));
});
