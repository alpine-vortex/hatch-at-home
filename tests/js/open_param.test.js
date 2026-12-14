// A tap on one pet's own notification opens the card on that pet: node --test tests/js
// notify.open_on puts ?hatch_pet=<its device> on the dashboard's address; openParamTake reads it
// once, for a card that shows that pet, and takes it off the address (a reload opens as usual).
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};

function page(href) {
  const written = [];
  const window = {
    location: new URL(href),
    history: {
      state: { at: 1 },
      replaceState(state, _title, url) {
        written.push({ state, url });
        window.location = new URL(url, window.location.href);
      },
    },
  };
  const ctx = { window, URL };
  vm.runInNewContext([
    grab(/\nconst OPEN_PARAM = [^\n]*\n/),
    grab(/\nfunction openParamTake\([\s\S]*?\n\}\n/),
    "this.take = openParamTake;",
  ].join("\n"), ctx);
  return { take: ctx.take, window, written };
}

test("the pet a tap asked for, once, and the word comes off the address", () => {
  const p = page("http://ha.local/pets/home?kiosk&hatch_pet=dev2#top");
  assert.strictEqual(p.take(["dev1", "dev2"]), "dev2");
  assert.strictEqual(p.written.length, 1);
  assert.strictEqual(p.written[0].url, "/pets/home?kiosk#top"); // the rest of the address stays as it was
  assert.deepStrictEqual({ ...p.written[0].state }, { at: 1 }); // HA's own history state is kept
  assert.strictEqual(p.take(["dev1", "dev2"]), null); // a second look: nothing asked
});

test("a pet this card doesn't show leaves the word for the card that does", () => {
  const p = page("http://ha.local/pets/home?hatch_pet=dev9");
  assert.strictEqual(p.take(["dev1", "dev2"]), null);
  assert.strictEqual(p.written.length, 0);
  assert.strictEqual(p.take(["dev9"]), "dev9");
});

test("no word, or an empty one: the card opens as it always does", () => {
  for (const href of ["http://ha.local/pets/home", "http://ha.local/pets/home?hatch_pet="]) {
    const p = page(href);
    assert.strictEqual(p.take(["dev1"]), null);
    assert.strictEqual(p.written.length, 0);
  }
});

test("the server and the card name the word the same", () => {
  const py = require("fs").readFileSync(
    require("path").join(__dirname, "../../custom_components/virtual_pet/notify.py"), "utf8");
  const server = py.match(/^OPEN_PARAM = "([^"]+)"/m)?.[1];
  const card = grab(/\nconst OPEN_PARAM = "([^"]+)"/).match(/"([^"]+)"/)[1];
  assert.strictEqual(server, card);
});
