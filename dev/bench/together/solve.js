// Test-only search. Enumerate the moves the player can actually see.
function solve(id, route, layout=0, lead=undefined) {
  const R = require("./rules");
  const queue = [[R.starts(id,layout,lead),[]]], seen = new Set();
  const actions = R.worlds.catalog.games[id] ? R.worlds.choices : ["a", "b", "tuck"];
  while (queue.length) {
    const [r,moves] = queue.shift();
    if (r.phase === "done") return moves;
    const key = JSON.stringify(r);
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 800) throw Error(id+" has an unbounded board");
    for (const action of actions) {
      const next = R.step(r, action);
      if (next !== r && !next.miss && (next.route == null || next.route === route)) {
        queue.push([next, [...moves, action === "tuck" ? "x" : action]]);
      }
    }
  }
  throw Error(id+" has no solution");
}
module.exports = solve;
