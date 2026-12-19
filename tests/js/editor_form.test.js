// Review 2026-12-19, slice C, lead 2: the editor builds one ha-form, even when setConfig runs again while
// ha-form is still loading (both calls used to pass `if (!this._form)` before the first await).
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const src = require("./card-source");

const text = src.match(/\nclass HatchPetCardEditor extends HTMLElement \{[\s\S]*?\n\}\n/)[0];

function editor() {
  let release;
  const ready = new Promise((done) => { release = done; });
  const made = [];
  const sandbox = {
    HTMLElement: class { append(el) { (this.kids ||= []).push(el); } dispatchEvent() {} },
    customElements: { get: () => undefined }, // ha-form not loaded yet
    window: { loadCardHelpers: () => ready.then(() => ({ createCardElement: async () => null })) },
    document: { createElement: (tag) => { const el = { tag, addEventListener() {} }; made.push(el); return el; } },
    CustomEvent: class {},
  };
  vm.runInNewContext(`${text}\nthis.Editor = HatchPetCardEditor;`, sandbox);
  return { ed: new sandbox.Editor(), release, made };
}

test("two setConfig calls while ha-form loads make one form, with the last config", async () => {
  const { ed, release, made } = editor();
  ed.setConfig({ devices: ["a"] });
  ed.setConfig({ devices: ["b"], seasonal: false });
  release();
  await new Promise((done) => setTimeout(done, 0));
  assert.strictEqual(made.filter((el) => el.tag === "ha-form").length, 1);
  assert.strictEqual(ed.kids.length, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ed._form.data)), { devices: ["b"], seasonal: false });
});

test("a later setConfig reuses the form", async () => {
  const { ed, release, made } = editor();
  ed.setConfig({});
  release();
  await new Promise((done) => setTimeout(done, 0));
  ed.setConfig({ devices: ["c"] });
  await new Promise((done) => setTimeout(done, 0));
  assert.strictEqual(made.length, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ed._form.data.devices)), ["c"]);
});
