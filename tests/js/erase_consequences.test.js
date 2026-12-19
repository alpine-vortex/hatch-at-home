// The first tap of "remember me" off and "forget my data" says what it erases (parity item 8):
// the copy follows what the server does, the note stays for the arm window and through a
// redraw, and nothing else about the two-tap confirm moves (button text, aria-label, CONFIRM_MS,
// CONFIRM_GAP_MS). node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  (?:async )?${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`)).trim();

// A card with the real _confirmed, _eraseNote, _statusMessage and _setStatus on a fake page.
function load() {
  const clock = { t: 1000000 };
  const store = new Map();
  const ctx = {
    Date: { now: () => clock.t },
    document: { createElement: () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, getBoundingClientRect: () => ({ bottom: 120 }) }) },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem() {}, removeItem() {} },
  };
  vm.runInNewContext([
    grab(/\nconst CONFIRM_MS = \d+;\n/),
    grab(/\nconst CONFIRM_GAP_MS = \d+;\n/),
    grab(/\nfunction confirmTap\([\s\S]*?\n\}\n/),
    grab(/\nconst confirmArmed = [^\n]*\n/),
    grab(/\nconst CONFIRM_ARIA = \{[\s\S]*?\n\};\n/),
    grab(/\nconst SHARED_KEY = [^\n]*\n/),
    grab(/\nfunction sharedScreen\(\) \{[\s\S]*?\n\}\n/),
    "let ERASE_SEQ = 0;",
    grab(/\nconst ERASE_EXPLAIN = \{[\s\S]*?\n\};\n/),
    `function makeCard() {
      const card = {
        laters: [],
        _later(s, ms, fn, opts) { card.laters.push({ ms, key: opts?.key }); },
        ${method("_confirmed")},
        ${method("_eraseNote")},
        ${method("_eraseLeft")},
        _cancelErase(s) { if (["forget_me", "memory_off"].includes(s.confirm?.key)) s.confirm = null; },
        _statusCueWatch() {},
        ${method("_setStatus")},
        shadowRoot: { activeElement: null },
      };
      return card;
    }
    // A status page: the buttons in it by selector; a line added after a row is kept in page.added.
    function makePage(buttons) {
      const page = { added: [], buttons: {} };
      const status = {
        innerHTML: "", scrollTop: 0,
        contains: () => false,
        getBoundingClientRect: () => ({ top: 0, bottom: 300 }),
        querySelector(sel) {
          if (sel === ".erasenote") return page.added[0] || null;
          if (sel === ".shead") return { getBoundingClientRect: () => ({ bottom: 40 }) };
          const hit = buttons.find((b) => sel.split(",").map((x) => x.trim()).includes(b));
          if (!hit) return null;
          return page.buttons[hit] ||= { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
            getBoundingClientRect: () => ({ top: 100, bottom: 140 }),
            closest: () => ({ after: (n) => page.added.push(n) }) };
        },
      };
      page.status = status;
      return page;
    }
    let this_cls = "";
    function makeButton(cls) {
      this_cls = cls || "";
      const attrs = {};
      return { attrs, textContent: "", setAttribute(k, v) { attrs[k] = v; }, classList: { contains: (c) => c === (this_cls || "") } };
    }`,
    "this.out = { CONFIRM_MS, CONFIRM_GAP_MS, CONFIRM_ARIA, ERASE_EXPLAIN, SHARED_KEY, makeCard, makePage, makeButton };",
  ].join("\n"), ctx);
  return { ...ctx.out, clock, store };
}

const slideFor = (page) => ({ status: page.status, confirm: null, statusHtml: "x" });

test("the copy names what each control erases, as the server does it", () => {
  const { ERASE_EXPLAIN } = load();
  const me = ERASE_EXPLAIN.forget_me.text;
  for (const word of ["erase", "birthday", "answers", "settings", "all pets", "bonds stay"]) assert.ok(me.includes(word), word);
  const off = ERASE_EXPLAIN.memory_off.text;
  for (const word of ["all pets forget", "what you told them", "birthday", "bonds stay"]) assert.ok(off.includes(word), word);
  // The server's side, pinned: forget_me clears the person's whole record and keeps the bonds;
  // memory off drops only the memory block.
  const root = path.join(__dirname, "..", "..", "custom_components", "virtual_pet");
  const init = fs.readFileSync(path.join(root, "__init__.py"), "utf8");
  assert.match(init, /their\s+birthday, answers and settings for every pet\), theirs only\. Bonds stay/);
  const people = fs.readFileSync(path.join(root, "people.py"), "utf8");
  assert.match(people, /person\.pop\("memory", None\) is not None/);
  assert.match(people, /_FORGET_KEEPS = \("birthday_skipped", "memory_asked", "memory_chosen_days"\)/);
});

const noteOf = (page) => page.added[0];

test("the first tap arms, adds a line under the row for the arm window, and keeps the button's words", () => {
  for (const [key, sel] of [["forget_me", ".bell.forgetme"], ["memory_off", ".bell.memory"]]) {
    const { makeCard, makePage, makeButton, ERASE_EXPLAIN, CONFIRM_ARIA, CONFIRM_MS, clock } = load();
    const card = makeCard();
    const page = makePage([sel]);
    const s = slideFor(page);
    const button = makeButton();
    assert.equal(card._confirmed(s, key, button, () => {}), false);
    assert.equal(button.textContent, ERASE_EXPLAIN[key].armed); // what the next tap does
    assert.equal(button.attrs["aria-label"], CONFIRM_ARIA[key]); // the armed name is unchanged
    assert.equal(page.added.length, 1);
    const note = noteOf(page);
    assert.equal(note.textContent, ERASE_EXPLAIN[key].text);
    assert.equal(note.className, "shellnote erasenote"); // existing styling, no new CSS
    assert.equal(note.attrs.role, "status");
    assert.equal(page.buttons[sel].attrs["aria-describedby"], note.id);
    assert.equal(CONFIRM_MS, 4000);
    clock.t += CONFIRM_MS; // the window closes: a redraw adds no line
    page.added.length = 0;
    card._setStatus(s, "<p>redrawn</p>");
    assert.equal(page.added.length, 0);
  }
});

test("the second tap confirms, after the gap, and adds nothing", () => {
  const { makeCard, makePage, makeButton, CONFIRM_GAP_MS, clock } = load();
  const card = makeCard();
  const page = makePage([".bell.forgetme"]);
  const s = slideFor(page);
  const button = makeButton();
  assert.equal(card._confirmed(s, "forget_me", button, () => {}), false);
  clock.t += CONFIRM_GAP_MS + 10;
  const before = card.laters.length;
  assert.equal(card._confirmed(s, "forget_me", button, () => {}), true);
  assert.equal(card.laters.length, before);
  assert.equal(page.added.length, 1);
});

test("a tap inside the gap is the same tap: still armed, one line only", () => {
  const { makeCard, makePage, makeButton, CONFIRM_GAP_MS, clock } = load();
  const card = makeCard();
  const page = makePage([".bell.forgetme"]);
  const s = slideFor(page);
  const button = makeButton();
  card._confirmed(s, "forget_me", button, () => {});
  clock.t += CONFIRM_GAP_MS - 100;
  assert.equal(card._confirmed(s, "forget_me", button, () => {}), false);
  assert.equal(page.added.length, 1);
});

test("a redraw while armed puts the line back (the page was written again)", () => {
  const { makeCard, makePage, makeButton, ERASE_EXPLAIN, clock } = load();
  const card = makeCard();
  const page = makePage([".bell.forgetme"]);
  const s = slideFor(page);
  card._confirmed(s, "forget_me", makeButton(), () => {});
  clock.t += 1500;
  page.added.length = 0; // the rewrite dropped it
  assert.equal(card._setStatus(s, "<p>new</p>"), true);
  assert.equal(page.added.length, 1);
  assert.equal(page.added[0].textContent, ERASE_EXPLAIN.forget_me.text);
  assert.equal(page.buttons[".bell.forgetme"].textContent, "erase data"); // the redraw's words are replaced
});

test("the memory page's own off button says it too", () => {
  const { makeCard, makePage, makeButton, ERASE_EXPLAIN } = load();
  const card = makeCard();
  const page = makePage([".mstop"]);
  card._confirmed(slideFor(page), "memory_off", makeButton(), () => {});
  assert.equal(noteOf(page).textContent, ERASE_EXPLAIN.memory_off.text);
});

test("the line scrolls the page only as far as it needs, never past the button", () => {
  const { makeCard, makePage, makeButton } = load();
  const card = makeCard();
  const page = makePage([".bell.forgetme"]);
  const s = slideFor(page);
  page.status.getBoundingClientRect = () => ({ top: 0, bottom: 100 }); // the note's bottom is 120: 24 over
  card._confirmed(s, "forget_me", makeButton(), () => {});
  assert.equal(page.status.scrollTop, 24); // band bottom 40, button top 100: 58 of room
  const tight = makePage([".bell.forgetme"]);
  tight.status.getBoundingClientRect = () => ({ top: 0, bottom: 20 }); // 104 over, room is 58
  const card2 = makeCard();
  card2._confirmed(slideFor(tight), "forget_me", makeButton(), () => {});
  assert.equal(tight.status.scrollTop, 58);
});

test("no line when that control is not on the page, on a shared screen, or for another confirm", () => {
  {
    const { makeCard, makePage, makeButton } = load();
    const page = makePage([".bell.forgetbday"]);
    makeCard()._confirmed(slideFor(page), "forget_me", makeButton(), () => {});
    assert.equal(page.added.length, 0);
  }
  {
    const { makeCard, makePage, makeButton, store, SHARED_KEY } = load();
    store.set(SHARED_KEY, "on");
    const page = makePage([".bell.forgetme"]);
    makeCard()._confirmed(slideFor(page), "forget_me", makeButton(), () => {});
    assert.equal(page.added.length, 0);
  }
  {
    const { makeCard, makePage, makeButton } = load();
    const page = makePage([".bell.forgetbday"]);
    makeCard()._confirmed(slideFor(page), "forget_birthday", makeButton(), () => {});
    assert.equal(page.added.length, 0); // the birthday's forget has its own, unchanged
  }
});

test("the card source keeps the confirm constants and the armed names", () => {
  assert.match(src, /\nconst CONFIRM_MS = 4000;\n/);
  assert.match(src, /\nconst CONFIRM_GAP_MS = 600;\n/);
  assert.match(src, /forget_me: "Sure\? Press again to forget my data"/);
  assert.match(src, /memory_off: "Sure\? Press again to forget what the pets remember about you"/);
});

test("leaving the page of an armed erase disarms it: coming back needs a fresh first tap", () => {
  for (const [key, cls, here] of [["forget_me", "forgetme", '<button class="bell forgetme">'], ["memory_off", "memory", '<button class="bell memory">'],
    ["memory_off", "mstop", '<button class="bell mstop">']]) {
    const { makeCard, makePage, makeButton } = load();
    const card = makeCard();
    const page = makePage([cls === "forgetme" ? ".bell.forgetme" : cls === "memory" ? ".bell.memory" : ".mstop"]);
    const s = slideFor(page);
    card._confirmed(s, key, makeButton(cls), () => {});
    assert.equal(s.confirm.key, key);
    card._setStatus(s, `<div>${here}</div>`); // a redraw of the same page: still armed
    assert.equal(s.confirm?.key, key);
    card._setStatus(s, '<div class="row">status page</div>'); // back to the status, a picker, the settings
    assert.equal(s.confirm, null);
  }
  // the memory page's off button is not the settings' one: settings html keeps no claim on mstop
  const { makeCard, makePage, makeButton } = load();
  const card = makeCard();
  const page = makePage([".mstop"]);
  const s = slideFor(page);
  card._confirmed(s, "memory_off", makeButton("mstop"), () => {});
  card._setStatus(s, '<div><button class="bell memory">off</button></div>'); // back to settings
  assert.equal(s.confirm, null);
});

test("a porthole keeps the line clear of the lens's fade", () => {
  const { makeCard, makePage, makeButton } = load();
  const card = makeCard();
  const page = makePage([".bell.forgetme"]);
  page.status.closest = (sel) => (sel === ".porthole" ? {} : null);
  page.status.getBoundingClientRect = () => ({ top: 0, bottom: 130 }); // the note's bottom is 120
  card._confirmed(slideFor(page), "forget_me", makeButton(), () => {});
  assert.equal(page.status.scrollTop, 5); // 120 - (130 - 4 - 11)
});
