// Explicit, offline card bench export. Never registered in the card manifest or bench server.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { join, check } = require("../../../scripts/build-card");

const root = path.resolve(__dirname, "../../..");
const [mode, name] = process.argv.slice(2);
function destination() {
  if (mode === "--check" && ["chromium", "firefox"].includes(name)) {
    const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "hatch-bench-"));
    process.on("exit", () => fs.rmSync(temp, {recursive: true, force: true}));
    return temp;
  }
  if (mode !== "--private" || !/^[a-z0-9-]+$/.test(name || "")) {
    throw new Error("Usage: export.js --private RUN_NAME | --check chromium|firefox");
  }
  const main = path.dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: root, encoding: "utf8" }).trim());
  const run = path.join(main, "private-content/art/runs", name);
  execFileSync("git", ["check-ignore", "-q", "bench/index.html"], { cwd: run });
  return path.join(run, "bench");
}
const out = destination();
const front = path.join(root, "custom_components/virtual_pet/frontend");
const species = Object.keys(require("./engine").activities);
const files = {};
for (const file of ["worlds.json", ...species.map(id => `sprites/${id}/species.json`)]) {
  files[file] = JSON.parse(fs.readFileSync(path.join(front, file), "utf8"));
}
function copyAssets(dir, dest, pattern) {
  const names = fs.readdirSync(dir).filter(name => pattern.test(name));
  fs.mkdirSync(path.join(out, dest), { recursive: true });
  for (const name of names) fs.copyFileSync(path.join(dir, name), path.join(out, dest, name));
}
for (const id of species) {
  copyAssets(path.join(front, "sprites", id), "frontend/sprites/" + id, /\.png$/);
}
copyAssets(path.join(front, "ui"), "frontend/ui", /\.png$/);
copyAssets(path.join(front, "fonts"), "frontend/fonts", /\.woff2$/);
const read = file => fs.readFileSync(path.join(__dirname, file), "utf8");
const save = (file, content) => fs.writeFileSync(path.join(out, file), content);
// file:// treats local mask images and fonts as cross-origin in Chromium.
// Embed those bytes in the development copy. Leave the generated card alone.
const inline = (file, type) => "data:" + type + ";base64," + fs.readFileSync(path.join(front, file)).toString("base64");
const masks = Object.fromEntries(fs.readdirSync(path.join(front, "ui"))
  .filter(n => /^(shell_.*|backlight_bulb)\.png$/.test(n))
  .map(n => [n.slice(0, -4), 'url("' + inline("ui/" + n, "image/png") + '")']));
const card = join()
  .replace('const BASE = "/virtual_pet/frontend"', 'const BASE = "./frontend"')
  .replace('${BASE}/fonts/Tiny5.woff2?v=${VERSION}', inline("fonts/Tiny5.woff2", "font/woff2"))
  .replace('const uiSrc = (name) =>', 'const uiSrc = (name) => name === "trim_woodland_plate" ? "' +
    inline("ui/trim_woodland_plate.png", "image/png") + '" :')
  .replace('const ui = (name) => `url(', 'const ui = (name) => offlineMasks[name] || `url(');
check(card);
save("card.js", "const offlineMasks = " + JSON.stringify(masks) + ";\n" + card);
save("page.js", read("../page.js"));
save("offline.js", `(() => {
  // Isolate the card's preference and greeting keys from any other page.
  const memory = { "hatch-booted": "1" };
  Object.defineProperty(window, "localStorage", { value: {
    getItem: key => memory[key] ?? null, setItem: (key, value) => { memory[key] = String(value); },
    removeItem: key => { delete memory[key]; }, clear: () => { for (const key in memory) delete memory[key]; },
  } });
  const files = ${JSON.stringify(files)};
  window.petLabels = Object.fromEntries(Object.values(files).filter(s=>s.together).map(s=>[s.together.activity, [s.short, s.name]]));
  window.fetch = async url => {
    const file = String(url).split("?")[0].replace(/^(?:\\.|\\/virtual_pet)\\/frontend\\//, "");
    return Object.hasOwn(files, file) ? new Response(JSON.stringify(files[file])) : new Response("", {status:404});
  };
})();`);
save("rules.js", read("practice.js"));
save("pair.js", read("pair.js"));
for (const file of ["pair.css", "scene.css"]) save(file, read(file));
const html = read("../index.html")
  .replace("Hatch card bench", "Species play · Private card bench")
  .replace('<div id="stage"></div>', read("controls.html"))
  .replace('<script src="/dev/bench/page.js"></script>', '<script src="offline.js"></script><script src="page.js"></script>')
  .replace('/virtual_pet/frontend/hatch-pet-card.js', 'card.js');
save("index.html", html + '<script src="rules.js"></script><script src="pair.js"></script>\n');
const index = path.join(out, "index.html");
if (mode === "--check") {
  for (const flags of [[], ["--touch"], ["--motion"]]) {
    execFileSync(process.execPath, [path.join(__dirname, "woodland-check.js"), name, index, ...flags],
      {stdio: "inherit"});
  }
} else {
  console.log(index);
}
