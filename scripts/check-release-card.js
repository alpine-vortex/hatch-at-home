// Used by Validate on the build and by Release on the extracted zip.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const vm = require("node:vm");
const zlib = require("node:zlib");
const { OUT } = require("./build-card");

const MIN_JS_BYTES = 100_000;
const MAX_JS_BYTES = 945_000; // raised 2026-12-19 (was 930_000): take turns, the world picker
const ENCODINGS = [
  { suffix: ".br", maxBytes: 240_000, decompress: zlib.brotliDecompressSync }, // 235_000 until 2026-12-19
  { suffix: ".gz", maxBytes: 290_000, decompress: zlib.gunzipSync }, // 285_000 until 2026-12-19
];

function readWithinBudget(file, maxBytes) {
  const payload = fs.readFileSync(file);
  if (payload.length > maxBytes) {
    throw new Error(`${file} is ${payload.length} bytes, over its ${maxBytes}-byte limit`);
  }
  return payload;
}

function checkReleaseCard(file) {
  const card = readWithinBudget(file, MAX_JS_BYTES);
  if (card.length <= MIN_JS_BYTES) {
    throw new Error(`${file} must contain the full card (${card.length} bytes, expected over ${MIN_JS_BYTES})`);
  }
  new vm.Script(card.toString("utf8"), { filename: file });

  const sizes = [`JS ${card.length} B`];
  for (const { suffix, maxBytes, decompress } of ENCODINGS) {
    const sibling = file + suffix;
    const compressed = readWithinBudget(sibling, maxBytes);
    let decoded;
    try {
      decoded = decompress(compressed, { maxOutputLength: MAX_JS_BYTES });
    } catch (error) {
      throw new Error(`${sibling} could not be decompressed: ${error.message}`, { cause: error });
    }
    if (!decoded.equals(card)) throw new Error(`${sibling} does not decompress to ${file}`);
    sizes.push(`${suffix.slice(1)} ${compressed.length} B`);
  }
  return sizes.join(", ");
}

function checkReleaseLoader(file) {
  const loaderPath = path.join(path.dirname(file), "hatch-card-loader.js");
  const loader = readWithinBudget(loaderPath, 6000);
  new vm.Script(loader.toString("utf8"), { filename: loaderPath });
  const hash = createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 8);
  if (!loader.includes(`hatch-pet-card.js?v=${hash}`)) {
    throw new Error(`${loaderPath} does not reference the packaged card's hash`);
  }
  return `loader ${loader.length} B`;
}

if (require.main === module) {
  try {
    const file = process.argv[2] || OUT;
    console.log(`${checkReleaseCard(file)}, ${checkReleaseLoader(file)}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { checkReleaseCard, checkReleaseLoader };
