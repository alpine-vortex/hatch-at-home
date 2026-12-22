// A round is local to this slide. Only a completed round can answer a wish.
const WORLD_PUZZLE_STYLE = `
  .activity-panel.stars { background: radial-gradient(at bottom, #51427d, #141e42); }
  .activity-panel.shelter { background: linear-gradient(#253e34, #45614a); }
  .activity-body .constellation { position: relative; height: 100%; display: grid; grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr); gap: 3px; max-width: 210px; margin: auto; }
  .constellation > span { position: relative; display: grid; place-items: center; border-radius: 5px;
    font: bold 14px/1 system-ui; background: #24274a; color: #ffdf8c; }
  .constellation .trail { background: #575587; color: white; }
  .constellation .cursor { background: #ffd880; color: #2b2546; box-shadow: inset 0 0 0 2px #fff0c0; }
  .constellation .cursor b { position: absolute; top: 1px; left: 3px; z-index: 2; font-size: 10px; }
  .constellation svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .constellation polyline { fill: none; stroke: #fff4c2a6; stroke-width: 2px; vector-effect: non-scaling-stroke; }
  .activity-body .puzzle-pet { position: absolute; z-index: 2; width: auto; height: min(160%, 60px);
    left: 50%; bottom: -12%; transform: translateX(-50%); object-fit: contain; }
  .activity-body .shades { position: absolute; inset: 0; display: flex; gap: 4px; }
  .shades > span { position: relative; flex: 1; display: grid; align-content: start; padding-top: 3px; text-align: center;
    border-radius: 8px 8px 2px 2px; background: repeating-linear-gradient(#21332d 0 9px, #3e5946 9px 11px);
    border: 2px solid #1b3027; font: bold 14px/1.1 system-ui; }
  .shades .sunlit { color: #492b18; background: linear-gradient(#fff2ab, #ffb854 44%, #b67840); }
  .shades .puzzle-pet { height: 76%; bottom: -5%; max-width: 115%; }
  .shades .rest-here { box-shadow: inset 0 -3px #ffe991; }
  .activity-panel.hearth-nest { background: linear-gradient(#4c322a, #795340); }
  .hearth-nest .activity-body { overflow: hidden; border-radius: 7px; }
  .hearth-nest .nest-room { inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .hearth-nest .nest-rug { position: absolute; left: 18%; right: 18%; bottom: 4%;
    height: 32%; border-radius: 50%; background: #edac74a6; border: 2px solid #f9ca87; }
  .hearth-nest .nest-pet { width: auto; height: 92%; left: 50%; bottom: 1%; translate: -50% 0; }
  .hearth-nest .nest-piece { width: 26%; top: var(--piece-y); left: var(--piece-x); translate: -50% -50%; }
  .hearth-nest .nest-piece.base { width: 41%; }
`;

const STAR_ROUTES = [[6, 2, 8], [2, 4, 0], [8, 0, 6], [0, 4, 2]];
const SHELTER_HEAT = [2, 3, 4];
const SHELTER_TARGETS = [5, 4, 6, 7];
const PUZZLE_RETRY = { label: "Again", cap: "Again", icon: "icon_mode_restart", keys: ["r"] };
const HEARTH_NESTS = {
  kitten: { title: "Fold a nap nook", prompts: ["Where should the kitten knead?", "Leave a corner open or tuck it in?"],
    choices: [[["Quilt", "kitten_quilt_fold"], ["Cushion", "kitten_padded_cushion"]],
      [["Open corner", "kitten_washcloth", "Open"], ["Tucked edge", "kitten_paw_dimple", "Tuck"]]],
    points: [[36, 73], [49, 79], [69, 72], [54, 72]], motion: "knead",
    lines: ["The kitten tests the open corner.", "The kitten sinks into the folded edge."] },
  bunny: { title: "Make a hay den", prompts: ["What goes under the bunny's feet?", "Put the hay inside or by the door?"],
    choices: [[["Roll", "bunny_cardboard_roll"], ["Mat", "bunny_landing_mat"]],
      [["Inside", "bunny_hay_sprig"], ["Doorstep", "bunny_hay_sprig", "Door"]]],
    points: [[69, 65], [46, 82], [65, 70], [83, 83]], motion: "nose",
    lines: ["The bunny noses into the hay.", "The bunny pulls a sprig through the doorway."] },
  hamster: { title: "Hide a seed stash", prompts: ["Which hideout should hold the seed?", "Hide it deep or at the lip?"],
    choices: [[["Tray", "hamster_divided_tray"], ["Pipe", "hamster_pipe_bend"]],
      [["Deep", "hamster_pouch_crumb"], ["At the lip", "hamster_seed_pellet", "Lip"]]],
    points: [[66, 79], [68, 67], [66, 74], [82, 84]], motion: "dig",
    lines: ["The hamster digs out the seed.", "The hamster scoops up the seed."] },
  ferret: { title: "Rig a crawl tube", prompts: ["Which tunnel should the ferret try?", "Make a bend or leave a straight run?"],
    choices: [[["Sleeve", "ferret_sleeve_cuff"], ["Towel", "ferret_towel_tunnel"]],
      [["Bend", "ferret_fabric_bulge"], ["Straight", "ferret_cloth_tube"]]],
    points: [[32, 74], [45, 73], [25, 65], [71, 74]], motion: "slide",
    lines: ["The ferret pops out around the bend.", "The ferret slides through in one go."] },
};
const NEST_MOTION = {
  knead: [{ scale: "1" }, { scale: ".96 1.07" }, { scale: "1.04 .96" }, { scale: "1" }],
  nose: [{ rotate: "0deg" }, { rotate: "7deg" }, { rotate: "0deg" }],
  dig: [{ translate: "-50% 0" }, { translate: "-43% -5%" }, { translate: "-50% 0" }],
  slide: [{ translate: "-63% 0" }, { translate: "-42% 1%" }, { translate: "-50% 0" }],
};

function worldPuzzleRound(stars, turn, day) {
  const route = STAR_ROUTES[turn % STAR_ROUTES.length];
  return { stars, day, route, path: [route[0]], next: 1, done: false, note: "",
    open: [true, false, false], target: SHELTER_TARGETS[turn % 4] };
}

function shelterHeat(round) {
  return SHELTER_HEAT.reduce((sum, n, i) => sum + (round.open[i] ? n : 0), 0);
}

function worldPuzzleStep(round, action) {
  if (round.done) return;
  round.note = "";
  if (!round.stars) {
    if (action === "rest") {
      const heat = shelterHeat(round);
      round.done = heat === round.target;
      round.note = round.done ? "Just right. Snuggled in!" : heat < round.target ? "Too cool." : "Too hot.";
    } else {
      // Each cord also pulls the shade immediately to its right.
      round.open = round.open.map((open, i) => i === action || i === action + 1 ? !open : open);
    }
    return;
  }
  const { path, route } = round;
  if (action === "undo") {
    if (path.length > 1 && path.pop() === route[round.next - 1]) round.next--;
    return;
  }
  const here = path.at(-1);
  const to = here + action;
  if (to < 0 || to > 8 || Math.abs(here % 3 - to % 3) > 1 || path.includes(to)) {
    round.note = "Blocked. Try undo.";
  } else if (route.indexOf(to) > round.next) {
    round.note = "Out of order.";
  } else {
    path.push(to);
    if (to === route[round.next]) round.next++;
    round.done = round.next === route.length;
  }
}

class HatchPetCardWorldPuzzles extends HatchPetCardTasting {
  _puzzleActor(s, box, mood, className, working = false) {
    const img = document.createElement("img");
    const frame = working && s.species.together?.art?.work;
    const sprite = frame ? s.drawn + "_" + frame : s.framesOf(mood)[0];
    img.src = spriteSrc(s.speciesId, sprite);
    img.alt = "";
    img.className = className;
    box.append(img);
    return img;
  }

  _worldPuzzle(s) {
    const stars = s.worldKey === "nightsky";
    if (!stars && s.worldKey !== "terrarium") return false;
    const id = stars ? "stars" : "shelter";
    const gameplay = s.house?.gameplay;
    const saved = gameplay?.activity_marks?.[id];
    const solved = stars ? STAR_ROUTES.findIndex(route => saved?.[0] === route[0] && saved?.at(-1) === route.at(-1)) :
      SHELTER_TARGETS.indexOf(SHELTER_HEAT.reduce((heat, n, i) => heat + (saved & (1 << i) ? n : 0), 0));
    if (!s.puzzleTurns || s.puzzleTurns.ref !== gameplay?.pet_ref) s.puzzleTurns = { ref: gameplay?.pet_ref };
    const turns = s.puzzleTurns;
    let turn = turns[id] ?? (solved + 1) % 4;
    const fresh = (previous = s.house?.gameplay?.activity_marks?.[id] ?? null) => Object.assign(
      worldPuzzleRound(stars, turn, s.house?.gameplay?.activity_day), { previous },
    );
    let round = fresh();
    const play = (action, previous) => {
      if (s.activity?.id !== id) return;
      if (round.done) {
        if (action !== "again" || round.save === "saving") return;
        round = fresh(previous);
      } else {
        worldPuzzleStep(round, action);
        if (round.done) {
          turn = (turn + 1) % 4;
          turns[id] = turn;
          round.mark = stars ? [...round.path] : round.open.reduce((mask, open, i) => mask | (open ? 1 << i : 0), 0);
          this._finishActivityMark(s, id, round);
        }
      }
      this._activityUpdate(s);
    };
    const key = (cap, icon, shortcut, action, label = cap) => ({
      label, cap, icon: "icon_mode_" + icon, keys: [shortcut], act: () => play(action),
    });
    const opened = this._activityOpen(s, {
      id, title: stars ? "Star trail" : "Sun shelter", from: s.buttons.play,
      text: () => {
        if (round.done) return this._activityMarkLine(round, stars ? "All three stars linked!" : round.note);
        if (stars) return round.note ? `${round.note} Aim for ★${round.next + 1}.` : `Trace a trail to ★${round.next + 1}.`;
        return `Heat ${shelterHeat(round)}/${round.target}. ${round.note || "Shades flip in pairs."}`;
      },
      buttons: () => round.done ? this._activityMarkControls(s, id, round,
        { ...PUZZLE_RETRY, act: previous => play("again", previous) }) : stars ? [
        key("Left", "left", "ArrowLeft", -1), key("Up", "up", "ArrowUp", -3),
        key("Down", "down", "ArrowDown", 3), key("Right", "right", "ArrowRight", 1),
        { ...key("Undo", "undo", "z", "undo"), disabled: round.path.length === 1 },
      ] : [
        ...["left", "up", "right"].map((name, i) => key(["Left", "Middle", "Right"][i], name,
          ["ArrowLeft", "ArrowUp", "ArrowRight"][i], i, "Flip shade " + (i + 1))),
        key("Rest", "down", "ArrowDown", "rest", "Try resting in the shelter"),
      ],
      render: (box) => {
        const grid = document.createElement("div");
        grid.className = stars ? "constellation" : "shades";
        const basking = Math.max(0, round.open.lastIndexOf(true));
        let actorTile = null;
        for (let i = 0; i < (stars ? 9 : 3); i++) {
          const tile = document.createElement("span");
          if (stars) {
            const star = round.route.indexOf(i) + 1;
            const here = round.path.at(-1) === i;
            const visited = round.path.includes(i);
            tile.className = here ? "cursor" : visited ? "trail" : "";
            const caption = document.createElement("b");
            caption.textContent = star ? "★" + star : here ? "" : visited ? "·" : "✦";
            tile.append(caption);
            if (here) actorTile = tile;
            tile.setAttribute("aria-label", `Row ${Math.floor(i / 3) + 1}, column ${i % 3 + 1}, ` +
              (here ? "here, " : visited ? "used, " : "") + (star ? "star " + star : "sky"));
          } else {
            tile.className = (round.open[i] ? "sunlit " : "") + (i === basking ? "rest-here" : "");
            tile.textContent = (round.open[i] ? "☀ +" : "▤ ") + SHELTER_HEAT[i];
            if (i === basking) actorTile = tile;
            tile.setAttribute("aria-label", `Shade ${i + 1}, ${round.open[i] ? "open" : "closed"}, heat ${SHELTER_HEAT[i]}`);
          }
          tile.setAttribute("role", "img");
          grid.append(tile);
        }
        box.append(grid);
        if (stars && round.path.length > 1) {
          const ns = "http://www.w3.org/2000/svg";
          const trail = document.createElementNS(ns, "svg");
          trail.setAttribute("viewBox", "0 0 3 3");
          trail.setAttribute("preserveAspectRatio", "none");
          trail.setAttribute("aria-hidden", "true");
          const path = document.createElementNS(ns, "polyline");
          path.setAttribute("points", round.path.map(i => `${i % 3 + 0.5},${Math.floor(i / 3) + 0.5}`).join(" "));
          trail.append(path);
          grid.append(trail);
        }
        if (actorTile) this._puzzleActor(s, actorTile, round.done ? "cozy" : round.note ? "sleepy" : "content",
          "puzzle-pet", !round.done && !round.note);
      },
    });
    if (opened) s.activity.panel.classList.add(id);
    return opened;
  }

  _hearthNest(s) {
    const nest = HEARTH_NESTS[s.speciesId];
    if (s.worldKey !== "hearth" || !nest) return false;
    const id = "hearth";
    const fresh = (previous = s.house?.gameplay?.activity_marks?.[id] ?? null) => ({
      choices: [], day: s.house?.gameplay?.activity_day, previous,
    });
    let round = fresh();
    const play = index => {
      if (s.activity?.id !== id || round.choices.length === 2) return;
      round.choices.push(index);
      if (round.choices.length === 2) {
        round.mark = 2 * round.choices[0] + round.choices[1];
        this._finishActivityMark(s, id, round);
      }
      this._activityUpdate(s);
    };
    const opened = this._activityOpen(s, {
      id, title: nest.title, from: s.buttons.play,
      text: () => round.choices.length < 2 ? nest.prompts[round.choices.length] :
        this._activityMarkLine(round, nest.lines[round.choices[1]]),
      buttons: () => round.choices.length < 2 ? nest.choices[round.choices.length].map(([label, , cap = label], index) => ({
        cap, label, icon: index ? "icon_mode_right" : "icon_mode_left",
        keys: [index ? "ArrowRight" : "ArrowLeft"], act: () => play(index),
      })) : this._activityMarkControls(s, id, round, {
        ...PUZZLE_RETRY, act: previous => { round = fresh(previous); this._activityUpdate(s); },
      }),
      render: box => {
        const img = (className, src) => {
          const el = document.createElement("img");
          el.className = className;
          el.src = src;
          el.alt = "";
          box.append(el);
          return el;
        };
        img("nest-room", spriteSrc(s.speciesId, s.species.backgrounds.day));
        const rug = document.createElement("div");
        rug.className = "nest-rug";
        box.append(rug);
        round.choices.forEach((pick, step) => {
          const piece = img(step ? "nest-piece" : "nest-piece base",
            `${BASE}/ui/${nest.choices[step][pick][1]}.png?v=${VERSION}`);
          const [x,y] = nest.points[2 * step + pick];
          piece.style.setProperty("--piece-x", x + "%");
          piece.style.setProperty("--piece-y", y + "%");
        });
        const actor = this._puzzleActor(s, box, round.choices.length === 2 ? "cozy" : "content",
          "nest-pet", round.choices.length === 1);
        if (!calm() && round.choices.length) {
          this._waapi(s, actor, NEST_MOTION[nest.motion], { duration: 500, easing: "ease-in-out" }, { hidden: "tab" });
        }
      },
    });
    if (opened) s.activity.panel.classList.add("hearth-nest");
    return opened;
  }
}
