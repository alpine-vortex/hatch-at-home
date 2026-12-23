// UX audit 2026-12-23, U1: today's line, "resting" and the journal's dream line were drawn in --hp-subink, the
// pale ink for the dark backdrop outside the device, on the cream status sheet: 1.22 to 1.46:1 in five of the
// six worlds. They now take the sheet's own ink at part strength (--sheet-soft). This reads the rules from the
// card's text and works the contrast out against every sheet background the CSS can give.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const src = require("./card-source");

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, p) => a.map((v, i) => v * p + b[i] * (1 - p)); // color-mix(in srgb, a p%, b)
const lum = (c) => {
  const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

// `<selector> { ... <prop>: color-mix(in srgb, #a P%, #b | var(--sheet-bg)) ... }`, the last rule that sets it.
function mixOf(selector, prop) {
  const set = new RegExp(`${prop}:\\s*color-mix\\(in srgb, (#[0-9a-f]{6}) (\\d+)%, (#[0-9a-f]{6}|var\\(--sheet-bg\\))\\)`);
  let m = null;
  for (let at = src.indexOf(`\n  ${selector} {`); at >= 0; at = src.indexOf(`\n  ${selector} {`, at + 1)) {
    m = src.slice(at, src.indexOf("}", at)).match(set) || m;
  }
  assert.ok(m, `${selector} sets ${prop} with color-mix`);
  return { a: hex(m[1]), p: Number(m[2]) / 100, b: m[3].startsWith("#") ? hex(m[3]) : null };
}

const BASE = hex(src.match(/\.status \{ --sheet-bg: (#[0-9a-f]{6});/)[1]);
const bg = (selector) => { const m = mixOf(selector, "--sheet-bg"); return mix(m.a, m.b, m.p); };
const NIGHT = ".screen.night .status, .screen.dim .status";
const sheets = {
  day: { bg: BASE, soft: ".status" },
  night: { bg: bg(NIGHT), soft: NIGHT },
  lit: { bg: bg(".screen.lit .status"), soft: ".status" },
  "lit at night": { bg: bg(".screen.lit.night .status, .screen.lit.dim .status, .screen.lit.faded .status"), soft: NIGHT },
};

test("today's line and the dream line use the sheet's ink, not the backdrop's", () => {
  const rule = src.match(/\n {2}\.jdream, \.stoday \{[^}]*\}/);
  assert.ok(rule, "the rule is in the card");
  assert.ok(!rule[0].includes("--hp-subink"), "not the pale ink for the dark backdrop");
  assert.ok(rule[0].includes("color: var(--sheet-soft)"));
});

for (const [name, sheet] of Object.entries(sheets)) {
  test(`the soft ink reads at 4.5:1 or more on the ${name} sheet`, () => {
    const soft = mixOf(sheet.soft, "--sheet-soft");
    assert.strictEqual(soft.b, null, "mixed with the sheet's own background");
    const got = ratio(mix(soft.a, sheet.bg, soft.p), sheet.bg);
    assert.ok(got >= 4.5, `${got.toFixed(2)}:1`);
  });
}
