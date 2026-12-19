// Disposable rounds. Only a completed build contributes to this tab's visit history.
const WoodlandRules = (worlds => {
  const games = worlds.catalog.games;
  const field = key => Object.fromEntries(Object.entries(games).map(([id,g]) => [id,g[key]]));
  const titles = Object.freeze({ ...field("title"), bird: "Weave a nest", squirrel: "Winter pantry",
    deer: "Quiet crossing", fox: "Leaf feint", bananaslug: "Silver garden" });
  const routes = Object.freeze({ ...field("routes"), bird: ["Twig", "Grass"], squirrel: ["Cone", "Cap"],
    deer: ["Meadow", "Grove"], fox: ["Dart", "Turn"], bananaslug: ["Loop", "Zigzag"] });
  const outcomes = {
    ...field("outcomes"),
    bird: ["A sturdy perch", "A woven cup"], squirrel: ["A full pantry", "A drying rack"],
    deer: ["Meadow prints", "Grove prints"], fox: ["A straight furrow", "A hooked furrow"],
    bananaslug: ["A silver loop", "A glinting zigzag"],
  };
  // The porthole fits one line above the finished board in Big Text.
  const tidepoolFinish = {
    otter: ["Stone bed.", "Pebble pair."],
    octopus: ["Lid propped.", "Stopper set."],
    seal: ["Wake traced.", "Splash found."],
    hermitcrab: ["Spiral spare.", "Ridged spare."],
    puffin: ["Long catch.", "Short catch."],
  };
  // `lead` is absent until a mastered pet may lead: 0 offers it on the first
  // turn, 1 is a round the pet leads. A restart keeps a led round led.
  const starts = (id, layout = 0, lead) => {
    const r = { id, layout, phase: id === "fox" ? "hide" : "choose", route: null, miss: false };
    return lead === undefined ? r : { ...r, lead };
  };
  const replay = r => starts(r.id, r.exit ?? 1 - r.layout,
    r.lead === undefined ? undefined : r.phase === "done" ? 0 : r.lead);
  const side = index => index ? "right" : "left";
  const said = { bird: "I shove the first piece over.", squirrel: "I stash in two nooks.",
    deer: "I slip away if you wait.", fox: "I pounce twice. Hide a leaf.",
    bananaslug: "I turn on my own midway." };
  const opening = r => r.lead === 1 && r.phase === (r.id === "fox" ? "hide" : "choose");
  function prompt(r) {
    if (opening(r) && !games[r.id]) return said[r.id];
    if (games[r.id] && r.phase !== "done") {
      return r.phase === "toss" ? games[r.id].toss : worlds.view(r).prompt;
    }
    switch (r.phase) {
      case "choose": return {
        bird: "Pick a twig or grass.", squirrel: "Pick your job. I’ll take the other!",
        deer: "Where shall we look for tracks?", bananaslug: "Loop home or zigzag to the cap?",
      }[r.id];
      case "prints": return r.miss ? "Bare ground! Follow the prints." : "Follow the hoofprints on the " + side(r.prints) + ".";
      case "listen": return "Rustling on the " + side(r.rustle) + ". Wait or walk on?";
      case "crossing":
        if (r.miss) return r.wait ? "Too close! Give it space." : "No tracks here. Try again.";
        return r.wait ? "Leave the " + side(r.rustle) + " side clear." : "Follow the tracks to the " + side(r.rustle) + ".";
      case "hide": return "Fox guards the " + side(r.layout) + ". Hide a leaf.";
      case "feint": return "Leaf on " + side(r.tuft) + ". Dart or turn back?";
      case "escape": return r.miss ? "Tail block! Flick the other way." :
        (r.caught ? "Pinned! " : "Past the paws! ") + "Dodge the tail on the " + side(r.guard) + ".";
      case "trail":
        if (r.miss) return "A gap! Rotate the last piece.";
        if (!r.steps.length && !r.route) return "Start the loop high or low.";
        return "Bend " + (bend(r) ? "down" : "up") + " to the next glint.";
      case "anchor": return r.route ? "Loop grass around either peg." : "Hook the twig on either peg.";
      case "brace": return r.miss ? "Still tipping! Brace the raised end." : "Press the raised end down.";
      case "cross": return r.miss ? "Too short! Cross to the other peg." : "Wrap the bare peg.";
      case "thread": return r.miss ? "It slipped! Try the first loop." : "Thread back through the first loop.";
      case "feather": return "It holds! Tuck in the feather.";
      case "scale": return r.miss ? "Stuck! Lift the " + side(r.layout) + " scale." : "Lift the loose scale. I’ll hang the cap.";
      case "sort":
        if (r.route) return r.miss ? "Too damp! Hang it on the rack." : "Where can the cap dry?";
        return r.miss ? "Seeds slip through! Try the basket." : "Where will the seeds keep?";
      case "nook": if (r.first != null) return r.miss ? "Same nook! Pick the other." : "One more nook. Pick the other.";
        return r.route ? "I opened the cone! Pick a nook." : "Pick a nook. I’ll cover the seeds.";
      case "toss": return {bird: "Caught it! Down it falls.", squirrel: "Back to you!",
        deer: "One ear follows the seed.", fox: "A feint, then a pounce!", bananaslug: "A silver ring around it!"}[r.id];
      case "done":
        if(r.id==="kitten")return r.ending==="curl" ? "Curled up on the quilt." : "Caught the mouse!";
        return tidepoolFinish[r.id]?.[r.route] ?? outcomes[r.id][r.route];
    }
  }
  function weave(r, i) {
    // A led bird shoves the first piece onto the other peg.
    if (r.phase === "anchor") return { ...r, anchor: r.lead ? 1 - i : i, phase: r.route ? "cross" : "brace" };
    // The rigid bridge spans both pegs at once. Grass has to go out AND back.
    const threading = r.phase === "thread";
    if ((r.anchor === i) !== threading) return { ...r, miss: true };
    return { ...r, miss: false, phase: r.phase === "cross" ? "thread" : "feather" };
  }
  function store(r, i) {
    if (r.phase === "nook") {
      if (r.lead && r.first == null) return { ...r, first: i };
      return r.first === i ? { ...r, miss: true } : { ...r, nook: i, phase: "done" };
    }
    // The squirrel does the complementary job. The rack and basket swap on replay.
    const target = r.phase === "sort" && r.route ? 1 - r.layout : r.layout;
    if (i !== target) return { ...r, miss: true };
    return { ...r, miss: false, phase: r.phase === "scale" ? "sort" : "nook" };
  }
  function crossing(r, i) {
    switch (r.phase) {
      case "choose": return { ...r, route: i, phase: "prints", prints: r.layout ^ i };
      case "prints": return i !== r.prints ? { ...r, miss: true } :
        { ...r, phase: "listen", miss: false, rustle: r.layout };
      // A led deer slips to the far side while you wait.
      case "listen": return { ...r, phase: "crossing", wait: i === 0, ...(r.lead && !i && { rustle: 1 - r.rustle }) };
      case "crossing":
        // Waiting reveals the animal. Walking leaves just its trail to follow.
        return (i === r.rustle) === r.wait ? { ...r, miss: true } :
          { ...r, phase: "done", miss: false, crossing: i };
      default: return r;
    }
  }
  function feint(r, i) {
    switch (r.phase) {
      case "hide": return { ...r, phase: "feint", tuft: i };
      case "feint": {
        const leaf = r.tuft ^ i;
        // Pinning or chasing a double back takes the fox to the leaf.
        // On a straight escape the fox is still at its original post.
        const caught = leaf === r.layout;
        return { ...r, phase: "escape", route: i, leaf, caught, guard: caught || i ? leaf : r.layout };
      }
      case "escape":
        if (i === r.guard) return { ...r, miss: true };
        // A led fox pounces again from the other side.
        if (r.lead && !r.second) return { ...r, miss: false, guard: 1 - r.guard, second: 1, exit: i };
        return { ...r, phase: "done", miss: false, exit: i };
      default: return r;
    }
  }
  // Y coordinates are rows 0..2. A loop can go around either way, but
  // must return on the unvisited edge. The mushroom path mirrors on replay.
  function bend(r) {
    const first = r.route ? r.layout : r.steps[0];
    return (r.route ? [first, 1-first, first, 1-first] : [first, 1-first, 1-first, first])[r.steps.length];
  }
  function garden(r, i) {
    if (r.phase === "choose") return { ...r, route: i, phase: "trail", steps: [] };
    if (r.phase !== "trail" || r.miss !== (i === "rotate")) return r;
    const target = bend(r);
    if (i !== "rotate" && target != null && i !== target) return { ...r, miss: true };
    const steps = [...r.steps, i === "rotate" ? target : i];
    // A led slug takes the third bend itself; Rotate sends it on.
    if (r.lead && steps.length === 2) return { ...r, steps, miss: true, why: "I turn on my own. Rotate me." };
    return { ...r, steps, miss: false, phase: steps.length === 4 ? "done" : "trail" };
  }
  function step(r, action) {
    if (action === "restart") return replay(r);
    if (action === "x" && r.lead === 0 && !games[r.id] && r.phase === (r.id === "fox" ? "hide" : "choose")) return { ...r, lead: 1 };
    if (r.phase === "done" && action === "toss") return { ...r, phase: "toss" };
    if (games[r.id]) return worlds.step(r,action);
    if (r.phase === "feather" && action === "tuck") return { ...r, phase: "done" };
    if (action === "rotate" && r.id === "bananaslug" && r.miss) return garden(r, action);
    if (action !== "a" && action !== "b") return r;
    const i = Number(action === "b");
    if (r.id === "deer") return crossing(r, i);
    if (r.id === "fox") return feint(r, i);
    if (r.id === "bananaslug") return garden(r, i);
    if (r.phase === "choose") {
      return { ...r, route: i, phase: r.id === "bird" ? "anchor" : i ? "sort" : "scale" };
    }
    if (["anchor", "brace", "cross", "thread"].includes(r.phase)) return weave(r, i);
    if (["scale", "sort", "nook"].includes(r.phase)) return store(r, i);
    return r;
  }
  const remember = (history, route) => [...history, route].slice(-5);
  const preference = history => history.find(value => history.filter(x => x === value).length >= 3);
  const growth = count => count >= 6 ? 3 : count >= 3 ? 2 : count >= 1 ? 1 : 0;
  function suggest(favorite, offers) {
    if (favorite == null) return undefined;
    return offers % 3 === 2 ? 1 - favorite : favorite;
  }
  return Object.freeze({ worlds, starts, replay, bend, routes, titles, step, prompt, remember, preference, growth, suggest });
})(WorldRounds);
