// Pet-led rounds. After six finishes the pet may lead an activity: the round
// asks for the same approach and ends in the same two finishes, but the animal
// does one thing of its own that changes what the right move is. `said` is the
// pet's line on the first turn. `play(r, plain)` replaces the turn of a led
// round (`plain` is the ordinary one for the same board); `open(i, r)` may
// patch the board when the approach is picked. No timers, DOM or clock.
// dev/bench/together/lead.test.js proves, for every species, that the led
// round can be won both ways and that the ordinary shortest line does not.
const PlayLead = (({turn,done,miss}) => {
  // Apply `fix` to every legal move of `t`; a miss stays a miss.
  const after = (t, fix) => ({...t, act:i => { const n = t.act(i); return n.miss ? n : fix(n, i); }});
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  return {
    // ---- Terrarium
    gecko: {
      said:"I lunge at the nearest speck.",
      play:(r, plain) => r.phase === "focus" ? plain(r) :
        turn("Roll. I lunge at the nearest speck.", "Left|Right", i => {
          let drop = r.drop + (i ? 1 : -1);
          if (drop < 0 || drop > 4) return miss("Glass edge. Roll back.");
          let specks = r.specks.filter(x => x !== drop);
          const gap = specks.map(x => Math.abs(x - drop)), near = Math.min(...gap);
          if (specks.length && gap.filter(g => g === near).length === 1) {
            drop += Math.sign(specks[gap.indexOf(near)] - drop);
            specks = specks.filter(x => x !== drop);
          }
          return {drop, specks, phase:specks.length ? "roll" : "focus"};
        }),
    },
    tarantula: {
      said:"I tug loose the line you pluck.",
      play:(r, plain) => r.phase !== "pluck" ? plain(r) :
        after(plain(r), n => ({...n, feet:r.feet.map((f, j) => j === n.test ? 1 - f : f)})),
    },
    tortoise: {
      said:"I plod in after each brace.",
      play:(r, plain) => after(plain(r), n =>
        (r.phase === "pile" || r.blocked) && n.phase === "dig" ? {...n, depth:Math.min(2, r.depth + 1)} : n),
    },
    beardeddragon: {
      said:"I bob my shadow back to centre.",
      play:(r, plain) => {
        if (r.phase === "back") return turn("Bob the shadow back to the middle.", "Left|Right", i => {
          const tilt = clamp(r.tilt + (i ? 1 : -1), 0, 2);
          return tilt === 1 ? (r.fin ? done({tilt}) : {tilt, phase:"swap"}) : miss("Back toward the middle.", {tilt});
        });
        return after(plain(r), n => {
          if (r.phase === "tilt" && r.pose === 1 && n.phase === "swap") return {...n, phase:"back"};
          if (r.phase === "swap" && n.phase === "done" && n.pose === 1) return {...n, phase:"back", fin:1};
          return n;
        });
      },
    },
    ballpython: {
      said:"I curl over what you find.",
      play:(r, plain) => r.phase === "coax" ?
        turn("It’s curled on it. Coax it out.", "Flick|Bask", i => i === r.route ? done() : miss("Use the sense you skipped.")) :
        after(plain(r), n => r.phase === "hollows" && n.phase === "done" ? {phase:"coax"} : n),
    },
    // ---- Hearth
    kitten: {
      said:"I sit on my own fold.",
      play:(r, plain) => {
        const t = plain(r);
        return r.phase !== "lure" ? t :
          {...t, act:i => i === r.paw ? miss("I’m sitting there! Try the other fold.") : t.act(i)};
      },
    },
    bunny: {
      said:"I lead with the other foot back.",
      play:(r, plain) => after(plain(r), n => n.phase === "flip" ? {...n, foot:1 - r.foot} : n),
    },
    corgi: {
      said:"The gate swings as I run.",
      // The gate is on the other side by the time the dog gets there.
      play:(r, plain) => {
        const swung = {...r, gate:1 - r.gate}, t = plain(swung), gate = plain(r);
        return {...t, act:i => {
          if (i === 2) return gate.act(i);
          const n = t.act(i);
          return n.miss ? n : {...n, gate:swung.gate};
        }};
      },
    },
    hamster: {
      said:"My cheeks are stuffed with three.",
      open:() => ({load:3}),
      play:(r, plain) => r.phase === "pipe" && r.load === 3 ?
        turn("Three seeds won’t fit. Drop one.", "Short|Bend|Drop",
          i => i === 2 ? {load:2} : miss("Cheeks full! Drop one.")) : plain(r),
    },
    ferret: {
      said:"I stash a sock in each cuff.",
      play:(r, plain) => after(plain(r), n =>
        n.phase === "done" && !r.twice ? {phase:"seek", cuff:1 - r.cuff, hint:false, twice:1} : n),
    },
    // ---- Tidepool
    otter: {
      said:"I swap paws after each tap.",
      play:(r, plain) => after(plain(r), (n, i) => i && n.opened === 1 ? {...n, stone:1 - r.stone} : n),
    },
    octopus: {
      said:"I never let go of my job.",
      play:(r, plain) => after(plain(r), n => n.phase === "stopper" ? {...n, role:r.role} : n),
    },
    seal: {
      said:"I keep to my own wake.",
      play:(r, plain) => after(plain(r), n => "flow" in n ? {...n, flow:r.flow} : n),
    },
    hermitcrab: {
      said:"The big crab moves in first.",
      play:(r, plain) => r.phase === "tip" ? plain(r) :
        turn(["Big crab first.", "Middle crab next.", "Small crab last."][r.placed], "Left|Middle|Right", i => {
          if (r.sizes[i] !== 3 - r.placed) return miss("Wrong fit. Try another opening.");
          return r.placed === 2 ? done({placed:3}) : {placed:r.placed + 1};
        }),
    },
    puffin: {
      said:"I flip my bill after each fish.",
      play:(r, plain) => after(plain(r), (n, i) => i < 2 ? {...n, hinge:1 - r.hinge} : n),
    },
    // ---- Pond
    treefrog: {
      said:"The singer hops as the bud slides.",
      // The singer is on the other pad by the time the bud lands.
      play:(r, plain) => {
        if (r.phase === "seat") return plain(r);
        const hop = {...r, seat:1 - r.seat}, t = plain(hop);
        return after({...t, prompt:"Slide the bud to where it will hop."}, n => ({...n, seat:n.seat ?? hop.seat}));
      },
    },
    axolotl: {
      said:"I keep turning around.",
      play:(r, plain) => after(plain(r), (n, i) => !i && n.phase !== "done" && n.striped != null ? {...n, flow:-r.flow} : n),
    },
    pondturtle: {
      said:"I roll to the far end after each step.",
      play:(r, plain) => after(plain(r), (n, i) => i < 2 ? {...n, weight:1 - i} : n),
    },
    duckling: {
      said:"The stem drifts when I dip.",
      play:(r, plain) => after(plain(r), (n, i) => i === 0 ? {...n, stem:(r.stem + 1) % 3} : n),
    },
    beaver: {
      said:"I brace the edges first.",
      open:() => ({phase:"pack"}),
      play:(r, plain) => {
        if (r.phase === "pack") return turn("I’ll hold it. Brace the edge first.", "Stick|Mud|Pack",
          i => i === 2 ? {phase:"seal"} : miss("Brace the edge first."));
        return after(plain(r), n => n.phase === "pack" ?
          (r.fixed ? done() : {phase:"pack", fixed:1, leak:1 - r.leak, bank:1 - r.bank}) : n);
      },
    },
    // ---- Night Sky
    bat: {
      said:"The moth flits to a new pocket.",
      play:(r, plain) => after(plain(r), n =>
        n.phase === "done" && !r.again ? {phase:"pocket", ruled:0, direction:1 - r.direction, again:1} : n),
    },
    lunamoth: {
      said:"The star lands on the same flower.",
      play:(r, plain) => after(plain(r), n => n.hits === 1 && !r.hits ? {...n, flower:r.flower} : n),
    },
    owl: {
      said:"A second rustle, other branch.",
      play:(r, plain) => after(plain(r), n =>
        n.phase === "done" && !r.again ? {phase:"look", angle:r.layout ? 0 : 2, height:1 - r.height, again:1} : n),
    },
    firefly: {
      said:"I change both ends of the row.",
      // Both end lights differ from your copy; each fix lights its mark.
      play:(r, plain) => {
        if (r.phase !== "edit") return after(plain(r), n => n.phase === "edit" ?
          {...n, pattern:n.lit.map((v, j) => j === 1 ? v : 1 - v)} : n);
        return turn("Both ends changed. Flip each.", "First|Middle|Last", i => {
          if (i === 1) return miss("Only the end marks changed.");
          if (r.lit[i] === r.pattern[i]) return miss("That end already matches.");
          const lit = r.lit.map((v, j) => j === i ? r.pattern[i] : v);
          return lit[0] === r.pattern[0] && lit[2] === r.pattern[2] ? done({lit}) :
            {lit, fixed:(r.fixed || 0) | 1 << i};
        });
      },
    },
    opossum: {
      said:"I want the other size of bed.",
      play:(r, plain) => {
        if (r.phase !== "leaves") return plain(r);
        const need = 3 - r.route;
        return turn("Alternate the stems. Curl to test.", "Left|Right|Curl", i => {
          if (i === 2) {
            if (r.stems.length < need) return miss("One more leaf first.");
            const bad = r.stems.findIndex((s, j) => s !== (r.first ^ (j % 2)));
            return bad < 0 ? {phase:"carry"} : miss("Loose stem! Turn it " + (r.first ^ (bad % 2) ? "right" : "left") + ".",
              {stems:r.stems.slice(0, bad)});
          }
          if (r.stems.length === need) return miss("Bundle full. Give it a curl.");
          return {stems:[...r.stems, i]};
        });
      },
    },
  };
})(PlayTurns);
