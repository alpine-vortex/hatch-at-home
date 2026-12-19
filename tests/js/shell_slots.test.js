// Shell polish (owner review 2026-12-19): the shared look of the eight slots (live, blocked, absent), the
// hearth note clear of the Fetch ball, and the dry Channel's labels on their stones. Source-level, like
// shell_modes.test.js: the pixels are the browser pass's (the bench and the parity runner).
const test = require("node:test");
const assert = require("node:assert");
const src = require("./card-source");

const style = src.slice(src.indexOf("const STYLE = `"), src.indexOf("`;", src.indexOf("const STYLE = `")));
const specificity = (sel) => {
  const s = sel.replace(/::?[\w-]+\(([^()]*)\)/g, (m, arg) => (m.startsWith(":nth") ? ".x" : arg)).replace(/"[^"]*"/g, "");
  const cls = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  const els = (s.replace(/\[[^\]]+\]/g, "").match(/(^|[\s>+~])[a-z][\w-]*/g) || []).length;
  return cls * 100 + els;
};
const rules = () => [...style.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  sels: m[1].replace(/\/\*[\s\S]*?\*\//g, "").split(",").map((x) => x.trim()), body: m[2],
}));
const ABSENT = '[disabled][aria-hidden="true"]';
const absent = () => rules().filter((r) => r.sels.some((x) => x.includes(ABSENT)));

test("an absent slot is a recess: out of the shell's relief, above the tint, no label space lost", () => {
  const cap = absent().find((r) => r.sels.some((x) => /\.cap$/.test(x)) && /background-image/.test(r.body));
  assert.ok(cap, "a rule recesses the absent cap");
  // It must beat the mode tint (600) and every finish colour, without being a colour rule itself.
  assert.ok(Math.min(...cap.sels.filter((x) => /\.cap$/.test(x)).map(specificity)) > 600);
  assert.doesNotMatch(cap.body, /(^|[\s;])background(-color)?:/);
  assert.match(cap.body, /translate: 0 0/);
  // The whole silhouette, not the raised cap's clip (cut flat at the box's foot), in the shell's colour.
  assert.match(cap.body, /clip-path: none/);
  assert.match(cap.body, /var\(--d-shell/);
  assert.ok(rules().some((r) => r.sels.some((x) => x.startsWith(".tank ") && x.includes(ABSENT)) && /border-radius/.test(r.body)));
  assert.ok(rules().some((r) => r.sels.some((x) => x.startsWith(".house ") && x.includes(ABSENT)) && /border-radius/.test(r.body)));
  const flat = absent().filter((r) => r.sels.some((x) => /\.cap::(before|after)$/.test(x)));
  assert.ok(flat.some((r) => /display: none/.test(r.body)), "the dome's side and light are gone");
  assert.ok(absent().some((r) => /pointer-events: none/.test(r.body)), "nothing to tap");
  assert.ok(absent().some((r) => r.sels.some((x) => /:empty::before/.test(x)) && /00a0/.test(r.body)),
    "an empty caption keeps its line, so the row keeps its height");
});

test("blocked and absent never share a rule: blocked stays a raised, focusable cap", () => {
  for (const r of rules()) for (const x of r.sels) {
    assert.ok(!(x.includes("aria-disabled") && x.includes("[disabled]")), x);
    if (x.includes("aria-disabled") && /\.toy/.test(x)) assert.doesNotMatch(r.body, /pointer-events: none|display: none/, x);
  }
  const blocked = rules().find((r) => r.sels.includes('.toy[aria-disabled="true"]'));
  assert.ok(blocked && /opacity: \.6/.test(blocked.body));
  assert.ok(rules().some((r) => r.sels.includes('.toy[aria-disabled="true"]:active .cap') && /translate: none/.test(r.body)),
    "a press on a blocked cap does not sink it");
});

test("the hearth note starts to the right of the Fetch ball, so it never covers its first letters", () => {
  const fetch = src.slice(src.indexOf("const FETCH_STYLE = `"), src.indexOf("`;", src.indexOf("const FETCH_STYLE = `")));
  const rule = fetch.match(/\.screen:has\(> \.fetch-home:not\(\[hidden\]\)\) \.cozy-note \{([^}]*)\}/);
  assert.ok(rule, "a rule moves the note beside the ball");
  assert.match(rule[1], /left: calc\(max\(2px, 17% - 22px\) \+ 48px\)/); // the ball's left edge plus its 44px
  assert.match(fetch, /\.screen \.fetch-home \{[^}]*left: max\(2px, calc\(17% - 22px\)\)[^}]*width: 44px/);
});

test("dry Channel labels sit on their stones and the hint names the next one", () => {
  const draw = src.slice(src.indexOf("_pondChannelDraw("));
  const stones = draw.match(/const stones = round\.reverse \? \[\[82, 55\], \[63, 60\], \[40, 73\]\] : \[\[17, 80\], \[40, 73\], \[63, 60\]\];/);
  assert.ok(stones, "the stones the labels belong to");
  const near = draw.match(/marker\("Near", (\d+), (\d+)\)/), far = draw.match(/marker\("Far", (\d+), (\d+)\)/);
  const mid = draw.match(/marker\("Mid", (\d+), (\d+)\)/);
  // Near below the (40, 73) stone, Far beside the (63, 60) one, Mid above the (51, 65) one: three
  // labels that cannot touch, none in a row at the foot.
  assert.deepStrictEqual([+near[1], +near[2]], [40, 84]);
  assert.deepStrictEqual([+far[1], +far[2]], [69, 73]);
  assert.deepStrictEqual([+mid[1], +mid[2]], [51, 53]);
  assert.match(src, /Next: the \$\{channelStoneName\(/);
  assert.match(style + src, /\.pond-channel-marker \{[^}]*z-index: 2/);
});

test("a Woodland visitor wears a rim that needs no animation, so it stands out under reduced motion too", () => {
  const rule = style.match(/\.season \.vis\[data-visitor\^="woodland\/"\] img \{([^}]*)\}/);
  assert.ok(rule, "the rim rule");
  assert.strictEqual((rule[1].match(/drop-shadow\(/g) || []).length, 5); // four cream edges and the halo
  assert.doesNotMatch(rule[1], /animation|transition/);
  assert.match(src, /el\.dataset\.visitor = `\$\{world\}\/\$\{v\.id\}`/); // the attribute the rule keys on
});

test("compact comfort and birthday lines keep the pet's face and a party guest clear, and leave questions and games alone", () => {
  const party = rules().find((x) => x.sels.includes(".compact .screen:has(> .season > .vis.party) > .bubble"));
  assert.ok(party && /padding-block: 3px/.test(party.body));
  assert.ok(rules().some((x) => x.sels.includes(".compact .season .vis.party.fly") && /top: 44%/.test(x.body)), "a flying guest hangs lower");
  const big = rules().find((x) => x.sels.some((s) => s.startsWith("ha-card.bigtext.compact .screen:not(:has(> .askday")));
  assert.ok(big && /max-width: 86%/.test(big.body) && /left: 7%/.test(big.body));
  assert.doesNotMatch(party.body + big.body, /top:/); // a 2% start runs under the bunting and cuts the first row
  assert.doesNotMatch(style, /\n {2}ha-card\.bigtext \.bubble \{ padding-block/); // not a global Big Text change
});
