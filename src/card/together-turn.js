// The text, legal choices and result of each move come from the same turn.
// An unsuccessful attempt can leave a visible clue. A fresh move clears it.
const PlayTurns = (() => {
  const side = n => n ? "right" : "left";
  const done = (data = {}) => ({...data, phase:"done"});
  const miss = (why, data = {}) => ({...data, miss:true, why});
  function turn(prompt, labels, act) {
    return {prompt, labels:labels.split("|"), act};
  }
  function pick(r, games, describe) {
    const game = games[r.id];
    if (r.phase === "choose") return {
      prompt:describe.start, labels:game.routes,
      act:i => ({...describe.open(i,r.layout), route:i}),
    };
    return describe.play(r);
  }
  return Object.freeze({side,done,miss,turn,pick});
})();
