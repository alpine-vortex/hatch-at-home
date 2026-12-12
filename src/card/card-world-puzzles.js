// A round is local to this slide. Only a completed round can answer a wish.
const WORLD_PUZZLE_STYLE = `
  .activity-panel.stars { background: radial-gradient(at bottom, #51427d, #141e42); }
  .activity-panel.shelter { background: linear-gradient(#253e34, #45614a); }
  .activity-body .constellation { height: 100%; display: grid; grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr); gap: 2px; max-width: 180px; margin: auto; }
  .constellation span { display: grid; place-items: center; border-radius: 5px;
    font: bold 14px/1 system-ui; background: #24274a; color: #ffdf8c; }
  .constellation .trail { background: #535388; color: white; }
  .constellation .cursor { background: #ffe293; color: #23213b; box-shadow: inset 0 0 0 2px white; }
  .activity-body .shades { position: absolute; inset: 0; display: flex; gap: 4px; }
  .shades span { flex: 1; display: grid; place-items: center; text-align: center;
    border-radius: 8px 8px 2px 2px; background: repeating-linear-gradient(#21332d 0 9px, #3e5946 9px 11px);
    border: 2px solid #1b3027; font: bold 15px/1.1 system-ui; }
  .shades .sunlit { color: #492b18; background: linear-gradient(#fff2ab, #ffb854); }
`;

const STAR_ROUTES = [[6, 2, 8], [2, 4, 0], [8, 0, 6], [0, 4, 2]];
const SHELTER_HEAT = [2, 3, 4];

function worldPuzzleRound(stars, turn, day) {
  const route = STAR_ROUTES[turn % STAR_ROUTES.length];
  return { stars, day, route, path: [route[0]], next: 1, done: false, note: "",
    open: [true, false, false], target: [5, 4, 6, 7][turn % 4] };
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
  _worldPuzzle(s) {
    const stars = s.worldKey === "nightsky";
    if (!stars && s.worldKey !== "terrarium") return false;
    const id = stars ? "stars" : "shelter";
    const fresh = () => worldPuzzleRound(stars, s.puzzleTurn || 0, s.house?.gameplay?.play_day);
    let round = fresh();
    const play = (action) => {
      if (s.activity?.id !== id) return;
      if (round.done) {
        if (action !== "again") return;
        s.puzzleTurn = ((s.puzzleTurn || 0) + 1) % 4;
        round = fresh();
      } else {
        worldPuzzleStep(round, action);
        if (round.done) this._activityWon(s, id, round.day);
      }
      this._activityUpdate(s);
    };
    const key = (cap, icon, shortcut, action, label = cap) => ({
      label, cap, icon: "icon_mode_" + icon, keys: [shortcut], act: () => play(action),
    });
    const opened = this._activityOpen(s, {
      id, title: stars ? "Star trail" : "Sun shelter", from: s.buttons.play,
      text: () => {
        if (round.done) return stars ? "All three stars linked!" : round.note;
        if (stars) return (round.note || "No crossing.") + " Reach ★" + (round.next + 1);
        return `Heat ${shelterHeat(round)}/${round.target}. ${round.note || "Each shade flips its right neighbour too."}`;
      },
      buttons: () => round.done ? [key("Again", "restart", "r", "again")] : stars ? [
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
        for (let i = 0; i < (stars ? 9 : 3); i++) {
          const tile = document.createElement("span");
          if (stars) {
            const star = round.route.indexOf(i) + 1;
            const here = round.path.at(-1) === i;
            const visited = round.path.includes(i);
            tile.className = here ? "cursor" : visited ? "trail" : "";
            tile.textContent = (here ? "● " : "") + (star ? "★" + star : here ? "" : visited ? "×" : "·");
            tile.setAttribute("aria-label", `Row ${Math.floor(i / 3) + 1}, column ${i % 3 + 1}, ` +
              (here ? "here, " : visited ? "used, " : "") + (star ? "star " + star : "sky"));
          } else {
            tile.className = round.open[i] ? "sunlit" : "";
            tile.textContent = (round.open[i] ? "☀ +" : "▤ ") + SHELTER_HEAT[i];
            tile.setAttribute("aria-label", `Shade ${i + 1}, ${round.open[i] ? "open" : "closed"}, heat ${SHELTER_HEAT[i]}`);
          }
          tile.setAttribute("role", "img");
          grid.append(tile);
        }
        box.append(grid);
      },
    });
    if (opened) s.activity.panel.classList.add(id);
    return opened;
  }
}
