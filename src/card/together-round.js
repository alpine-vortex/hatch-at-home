const WorldRounds = ((catalog, turns, sets, own) => {
  const describe = Object.freeze(Object.assign({},...sets));
  const choices = ["a","b","x"];
  // A mastered pet may lead (`lead` 0 offers it, 1 is taken). The approach is
  // still picked first; the pet's own variant then shapes the turns.
  function view(r) {
    const base = describe[r.id], led = r.lead === 1 ? own[r.id] : null;
    if (!base || ["done","toss"].includes(r.phase)) return null;
    let turn;
    if (r.phase === "choose") {
      const plain = turns.pick(r, catalog.games, base);
      turn = r.lead === 0 ? {...plain, labels:[...plain.labels,"Lead"],
          act:i => i === 2 ? {lead:1} : plain.act(i)} :
        led ? {prompt:led.said, labels:plain.labels, act:i => ({...plain.act(i), ...led.open?.(i,r)})} : plain;
    } else turn = led?.play ? led.play(r, base.play) : base.play(r);
    return {prompt:r.miss ? r.why : turn.prompt, labels:turn.labels, act:turn.act};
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
   [TerrariumPlay,HearthPlay,TidepoolPlay,PondPlay,SkyPlay],
   PlayLead);
