// Load the DOM-free parts in shipping order, in this realm for strict equality.
const fs = require("node:fs"), path = require("node:path");
const read = name=>fs.readFileSync(path.resolve(__dirname,"../../../src/card",name),"utf8");
const parts = read("manifest.txt").trim().split("\n").filter(f=>f.startsWith("together-"));
const rules = parts.slice(0,parts.indexOf("together-engine.js")+1);
module.exports = new Function(rules.map(read).join("\n")+"\nreturn {WoodlandRules,TogetherEngine};")();
