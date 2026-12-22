const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { createHash } = require("node:crypto");
const { checkReleaseCard, checkReleaseLoader } = require("../../scripts/check-release-card");
const { stripCssComments } = require("../../scripts/build-card");

const CARD = Buffer.from(`/* ${"a".repeat(101_000)} */\ncustomElements.define("hatch-pet-card", class extends HTMLElement {});\n`);
const ENCODINGS = [
  { suffix: ".br", compress: zlib.brotliCompressSync, oversizedBytes: 260_001 },
  { suffix: ".gz", compress: zlib.gzipSync, oversizedBytes: 315_001 },
];

function fixture(t, card = CARD) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hatch-release-card-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "hatch-pet-card.js");
  fs.writeFileSync(file, card);
  for (const { suffix, compress } of ENCODINGS) fs.writeFileSync(file + suffix, compress(card));
  return file;
}

test("accepts a complete card and matching encodings", (t) => {
  const file = fixture(t);
  assert.match(checkReleaseCard(file), /^JS 101\d+ B, br \d+ B, gz \d+ B$/);
});

test("requires a small loader versioned against the exact shipped card", (t) => {
  const file = fixture(t);
  const loader = path.join(path.dirname(file), "hatch-card-loader.js");
  assert.throws(() => checkReleaseLoader(file), /ENOENT/);
  fs.writeFileSync(loader, 'const payload = "hatch-pet-card.js?v=outdated";');
  assert.throws(() => checkReleaseLoader(file), /does not reference the packaged card's hash/);
  const digest = createHash("sha256").update(CARD).digest("hex").slice(0, 8);
  fs.writeFileSync(loader, `const payload = "hatch-pet-card.js?v=${digest}";`);
  assert.match(checkReleaseLoader(file), /^loader \d+ B$/);
  fs.appendFileSync(loader, " ".repeat(6001));
  assert.throws(() => checkReleaseLoader(file), /over its 6000-byte limit/);
});

test("rejects a missing, truncated, invalid, or oversized JavaScript payload", (t) => {
  const file = fixture(t);
  fs.unlinkSync(file);
  assert.throws(() => checkReleaseCard(file), /ENOENT/);
  fs.writeFileSync(file, " ");
  assert.throws(() => checkReleaseCard(file), /must contain the full card/);
  fs.writeFileSync(file, Buffer.concat([CARD, Buffer.from("const =")]));
  assert.throws(() => checkReleaseCard(file), SyntaxError);
  fs.writeFileSync(file, Buffer.alloc(1_025_001));
  assert.throws(() => checkReleaseCard(file), /over its 1025000-byte limit/);
});

for (const { suffix, compress, oversizedBytes } of ENCODINGS) {
  test(`rejects a missing, corrupt, stale, or oversized ${suffix} file`, (t) => {
    const file = fixture(t);
    const sibling = file + suffix;
    fs.unlinkSync(sibling);
    assert.throws(() => checkReleaseCard(file), /ENOENT/);
    fs.writeFileSync(sibling, "invalid compressed bytes");
    assert.throws(() => checkReleaseCard(file), /could not be decompressed/);
    fs.writeFileSync(sibling, compress(Buffer.from("// a previous build")));
    assert.throws(() => checkReleaseCard(file), /does not decompress to/);
    fs.writeFileSync(sibling, Buffer.alloc(oversizedBytes));
    assert.throws(() => checkReleaseCard(file), /over its \d+-byte limit/);
  });
}

test("the release build drops CSS comments and never leaves the template literal they are in", () => {
  const strip = (s) => stripCssComments(s);
  assert.equal(strip("const S=`a{b:c}\\n/* one * two / $5 */d{e:f}/**/`;"), "const S=`a{b:c}\\nd{e:f}`;");
  assert.equal(strip("`/* \\`rotate\\` is one property */.x{}`"), "`.x{}`"); // escaped backticks are text
  for (const kept of [
    'accept="image/*";const a=`b*/`', // an opening in one string, a close in another
    "`/* ${x} */`", // code inside the comment
    "a/b*c;d*/e/.source",
  ]) assert.equal(strip(kept), kept);
});
