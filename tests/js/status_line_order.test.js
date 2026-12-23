// UX audit 2026-12-23, U16: "birthday on my phone" flipped with no line from the pet. Its line was written and
// the redraw on the next statement wrote the page again, without it. A redraw replaces the message's line, so
// in a handler that does both the redraw comes first (the forget handlers already say so).
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const src = require("./card-source");

// Every `.then(() => { ... })` body in the settings handlers that both redraws the page and says a line.
const bodies = [...src.matchAll(/\.then\(\(\) => \{\n([\s\S]*?)\n {8}\}\)/g)].map((m) => m[1])
  .filter((b) => /this\._statusMessage\(s, /.test(b) && /(this\._renderStatus\(s, |redrawStatus\(\))/.test(b));

test("the handlers are found", () => {
  assert.ok(bodies.some((b) => b.includes("SETTINGS_COPY.phoneOn")), "birthday on my phone");
  assert.ok(bodies.some((b) => b.includes("SETTINGS_AGAIN.forgotBirthday")), "forget my birthday");
});

test("a handler that redraws and says a line redraws first", () => {
  for (const body of bodies) {
    const draw = Math.max(body.lastIndexOf("this._renderStatus(s, "), body.lastIndexOf("redrawStatus()"));
    assert.ok(draw < body.indexOf("this._statusMessage(s, "), `the line would be wiped:\n${body}`);
  }
});
