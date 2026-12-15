// Test-only search. Enumerate the moves the player can actually see.
function solve(id, route, layout=0) {
  const R = require("./rules");
  const queue = [[R.starts(id,layout),[]]], seen = new Set();
  while (queue.length) {
    const [r,moves] = queue.shift();
    if (r.phase === "done") return moves;
    const key = JSON.stringify(r);
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 800) throw Error(id+" has an unbounded board");
    R.worlds.view(r).labels.forEach((_,i)=>{
      if (!moves.length && i!==route) return;
      const a=R.worlds.choices[i], next=R.step(r,a);
      if (!next.miss) queue.push([next,[...moves,a]]);
    });
  }
  throw Error(id+" has no solution");
}
module.exports = solve;
