const assert = require("node:assert/strict");
const test = require("node:test");
const { world } = require("./timer_trace");

test("a busy species tap leaves the energy hint intact when More games opens", () => {
  const w = world({
    methods: ["_togetherPicker", "_showPickerPage", "_clearSpeciesPickerNote", "_pickerEnergyNote"],
    globals: { WoodlandRules: { titles: { bird: "Build a nest" } } },
    returns: { _togetherFor: { id: "bird" }, _togetherWait: "Give me a moment.", _tooTired: true },
    slide(el) {
      const notes = [];
      const picker = el("picker", { prepend(button) { this.species = button; }, removeAttribute() {} });
      const gameBox = el("game", {
        dataset: { pickerPage: "home" },
        setAttribute() {},
        append(note) {
          notes.push(note);
          note.remove = () => notes.splice(notes.indexOf(note), 1);
        },
        querySelector(selector) {
          if (selector === ".gpick") return picker;
          return notes.find(note => selector === `.${note.className.replace(" ", ".")}`) || null;
        },
      });
      return { gameBox, game: { picking: true }, notes, picker };
    },
  });
  w.sandbox.document.createElement = tag => w.el(tag, { dataset: {} });
  const s = w.slide;
  w.card._pickerEnergyNote(s, true);
  w.card._togetherPicker(s);
  s.picker.species.onclick({ stopPropagation() {} });
  assert.deepEqual(s.notes.map(note => note.textContent), ["Games need 15 energy.", "Give me a moment."]);
  w.card._showPickerPage(s, true);
  assert.deepEqual(s.notes.map(note => note.textContent), ["Games need 15 energy."]);
  assert.equal(s.gameBox.dataset.pickerPage, "games");
  assert.equal(w.pendingTimers(), 0);
});
