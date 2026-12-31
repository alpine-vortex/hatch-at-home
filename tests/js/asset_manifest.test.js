// The art list hatch-app downloads from (scripts/build-assets.js). node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { FRONTEND, build, ensureAssets } = require("../../scripts/build-assets.js");

const list = build();

test("it lists the art and nothing else", () => {
  const files = Object.keys(list.files);
  for (const file of ["worlds.json", "fonts/Tiny5.woff2", "ui/prop_broom_1.png", "sitter/sitters.json"]) {
    assert.ok(files.includes(file), file);
  }
  assert.deepStrictEqual(files.filter((f) => /\.(js|br|gz|md|txt)$|asset_manifest/.test(f)), []);
  const data = fs.readFileSync(path.join(FRONTEND, "worlds.json"));
  assert.deepStrictEqual(list.files["worlds.json"], {
    sha256: crypto.createHash("sha256").update(data).digest("hex"), bytes: data.length,
  });
});

test("every species in a world has the art it borrows, and its egg", () => {
  const worlds = JSON.parse(fs.readFileSync(path.join(FRONTEND, "worlds.json"), "utf8"));
  const ids = Object.values(worlds).flatMap((w) => w.roster);
  assert.deepStrictEqual(Object.keys(list.species_deps).sort(), [...ids].sort());
  for (const { roster } of Object.values(worlds)) {
    for (const id of roster) {
      const deps = list.species_deps[id];
      for (const file of deps) assert.ok(list.files[file], `${id}: ${file}`);
      const has = (file) => deps.includes(file) || (file.startsWith(`sprites/${id}/`) && list.files[file]);
      for (const file of ["egg_idle_1.png", "bg_night.png", "species.json"]) {
        assert.ok(has(`sprites/${roster[0]}/${file}`), `${id}'s egg: ${file}`);
      }
    }
  }
  assert.ok(list.species_deps.seal.includes("sprites/otter/murk.png"));
  assert.ok(list.species_deps.kitten.includes("sprites/bird/medicine.png"));
  assert.ok(!list.species_deps.seal.some((f) => f.startsWith("sprites/otter/adult_")));
});

test("a change is listed, with its compressed copy, and a species that borrows nothing real stops the build", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hatch-assets-"));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  };
  put("worlds.json", JSON.stringify({ w: { roster: ["owl"] } }));
  put("sprites/bird/medicine.png", "one");
  put("sprites/owl/species.json", "{}");
  const read = () => fs.readFileSync(ensureAssets(root), "utf8");
  const first = read();
  put("sprites/bird/medicine.png", "two");
  const second = read();
  assert.notStrictEqual(first, second);
  assert.strictEqual(zlib.gunzipSync(fs.readFileSync(path.join(root, "asset_manifest.json.gz"))).toString(), second);
  put("sprites/owl/species.json", JSON.stringify({ props: { snack: "bird/none" } }));
  assert.throws(() => build(root), /owl borrows art that isn't there: sprites\/bird\/none\.png/);
});
