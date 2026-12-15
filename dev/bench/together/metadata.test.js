const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const test = require("node:test");
const {activities} = require("./engine");
const {routes,worlds} = require("./rules");
const front = path.resolve(__dirname, "../../../custom_components/virtual_pet/frontend");
const roster = require(path.join(front, "worlds.json"));
const ages = ["baby","child","teen","adult"];
const roles = ["body","head","invite","work","feed","clean","lights"];

test("Every activity has two routes, seven pose roles, fallback frames and five details", () => {
  assert.equal(new Set(Object.values(activities)).size, 30);
  assert.equal(Object.keys(activities).length, 30);
  for (const [id, activity] of Object.entries(activities)) {
    const dir = path.join(front, "sprites", id);
    const {together} = require(path.join(dir, "species.json"));
    assert.ok(roster[worlds.catalog.worldOf[id]].roster.includes(id), id);
    assert.equal(together.version, 1);
    assert.equal(together.activity, activity);
    assert.deepEqual(together.routes, routes[id]);
    assert.deepEqual(Object.keys(together.art).sort(), [...roles].sort());
    assert.equal(new Set(Object.values(together.art)).size, roles.length);
    assert.deepEqual(Object.keys(together.pieces).sort(), ["alternate","detail","gift","meal","wash"]);
    assert.equal(new Set(Object.values(together.pieces)).size, 5);
    for (const name of Object.values(together.pieces)) {
      assert.ok(fs.existsSync(path.join(front, "ui", id + "_" + name + ".png")), id + " " + name);
    }
    for (const age of ages) {
      const poses = together.poses[age];
      assert.equal(poses.anchor.length, 2);
      assert.ok(poses.anchor.every(n => Number.isFinite(n) && n >= 0 && n <= 1));
      for (const role of roles) {
        const custom = together.art[role];
        if (id === "bird" && role === "body") assert.equal(custom,"pat_1");
        else assert.match(custom,/^together_[a-z_]+$/);
        assert.ok(fs.existsSync(path.join(dir,age + "_" + custom + ".png")), [id,age,role].join(" "));
        const file = age + "_" + poses[role] + ".png";
        assert.ok(fs.existsSync(path.join(dir, file)), [id,role,file].join(" "));
      }
    }
  }
});
