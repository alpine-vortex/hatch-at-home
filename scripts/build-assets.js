#!/usr/bin/env node
// Lists the art in custom_components/virtual_pet/frontend/ for hatch-app, which downloads only
// what changed: frontend/asset_manifest.json (gitignored, like the card). build-card.js runs
// this, so every place that builds the card has the list too.
//
//   node scripts/build-assets.js    build if the list differs
//
//   {"version": 1,
//    "files": {"sprites/kitten/snack.png": {"sha256": "...", "bytes": 512}, ...},
//    "species_deps": {"kitten": ["sprites/bird/medicine.png", ...], ...}}
//
// species_deps names what a species needs besides its own folder: the art its species.json
// borrows, and its world's egg, which is drawn as the roster's first species.
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");

const FRONTEND = path.join(__dirname, "..", "custom_components", "virtual_pet", "frontend");
const NAME = "asset_manifest.json";
// The rest of the folder is code, notes, or the list itself.
const ART = /^(worlds\.json|(fonts|ui|sitter|sprites)\/.*\.(png|json|woff2))$/;
// "bird/medicine" or "../ui/prop_broom_1": art outside the species' own folder (its README).
const BORROWED = /^(\.\.\/)?[a-z0-9_]+(\/[a-z0-9_]+)+$/;
const STAGE_ART = /\/(baby|child|teen|adult)_[^/]*$/; // an egg needs none of these
const FALLBACK = ["bird/medicine"]; // card-care.js draws it when a species names none

function listed(root) {
  return fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.relative(root, path.join(f.parentPath, f.name)).split(path.sep).join("/"))
    .filter((f) => ART.test(f))
    .sort();
}

const strings = (value) =>
  typeof value === "string" ? [value]
    : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

function build(root = FRONTEND) {
  const files = {};
  for (const file of listed(root)) {
    const data = fs.readFileSync(path.join(root, file));
    files[file] = { sha256: crypto.createHash("sha256").update(data).digest("hex"), bytes: data.length };
  }
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  const borrows = (id) => {
    const art = [...strings(read(`sprites/${id}/species.json`)), ...FALLBACK]
      .filter((name) => BORROWED.test(name))
      .map((name) => `${path.posix.join("sprites", name)}.png`);
    const missing = art.filter((file) => !files[file]);
    if (missing.length) throw new Error(`build-assets: ${id} borrows art that isn't there: ${missing.join(", ")}`);
    return art;
  };
  const egg = (id) => Object.keys(files)
    .filter((file) => file.startsWith(`sprites/${id}/`) && !STAGE_ART.test(file));
  const species_deps = {};
  for (const { roster } of Object.values(read("worlds.json"))) {
    for (const id of roster) {
      species_deps[id] = [...new Set([...borrows(id), ...borrows(roster[0]), ...egg(roster[0])])]
        .filter((file) => !file.startsWith(`sprites/${id}/`)).sort();
    }
  }
  return { version: 1, files, species_deps };
}

// Temp file and rename: Home Assistant never serves half a list. It serves the .gz to those
// who take one (hatch-app does), a third of the size. That goes first, so a build that stops
// between the two is done again.
function ensureAssets(root = FRONTEND) {
  const out = path.join(root, NAME);
  const text = JSON.stringify(build(root));
  if (fs.existsSync(`${out}.gz`) && fs.existsSync(out) && fs.readFileSync(out, "utf8") === text) return out;
  for (const [file, data] of [[`${out}.gz`, zlib.gzipSync(text, { level: 9 })], [out, text]]) {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  }
  return out;
}

module.exports = { FRONTEND, build, ensureAssets };

if (require.main === module) {
  try {
    ensureAssets();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
