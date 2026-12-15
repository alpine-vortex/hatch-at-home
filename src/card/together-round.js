const WorldRounds = ((catalog, turns, sets) => {
  const describe = Object.freeze(Object.assign({},...sets));
  const choices = ["a","b","x"];
  function view(r) {
    if (!describe[r.id] || ["done","toss"].includes(r.phase)) return null;
    const {prompt,labels,act} = turns.pick(r,catalog.games,describe[r.id]);
    return {prompt:r.miss ? r.why : prompt,labels,act};
  }
  function step(r, action) {
    const turn = view(r), i = choices.indexOf(action);
    if (!turn || i < 0 || i >= turn.labels.length) return r;
    const {why, ...before} = r;
    return {...before,miss:false,...turn.act(i)};
  }
  return Object.freeze({catalog,choices:Object.freeze(choices),ids:Object.freeze(Object.keys(describe)),view,step});
})(PlayCatalog,
   PlayTurns,
   [TerrariumPlay,HearthPlay,TidepoolPlay,PondPlay,SkyPlay]);
