// Crate push (plan docs/plan-2026-11-08-crate-push.md, slice 3): the crate-pushing board. The pet pushes
// crates onto spots. A fork of card-board.js's shape, not a generalization of it: Hop's board is cell
// targets and twists, this one is four letters. It reuses Hop's overlay (the `.hopb` wrap, `.hgrid`
// and `.hc` cells, the pet piece) so _gameView, _hopEnd and the teardown already cover it. The card
// parks move letters locally until the server confirms a win.
const CRATE_KEY = "hatch-crate"; // + |device|day|id: the parked letters
const CRATE_WARNED = new Set();
const CRATE_LEVELS = [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"]];
const CRATE_COPY = {
  row: "Today's boards",
  rowAria: "Today's boards: Hop of the Day or Crate Push",
  boards: "Crate Push",
  boardsAria: "Crate Push, three levels",
  pickBoard: "which board?",
  pick: "joy per win · costs 10 energy",
  pickShort: "costs 10 energy", // where the long one doesn't fit (300 px): the price stays (UX audit 2, V8)
  tiredShort: "needs 15 energy",
  level: { easy: "Easy +14", normal: "Normal +20", hard: "Hard +26" },
  levelAria: { easy: "Easy crates", normal: "Normal crates", hard: "Hard crates" },
  step: { left: "Push left", up: "Push up", down: "Push down", right: "Push right" },
  undo: "Take back the last move",
  restart: "Start the board again",
  next: "Next board",
  solved: "all crates home!",
  paid: "win saved!",
  found: "all crates home, and a neat find!",
  changed: "that board is over. here's the next one",
  enough: "that's plenty of crates for today",
  failed: "hmm, that didn't work. try again soon", // the stock line (AGENTS.md, one wording per message)
  hint: "Show a hint",
  stuck: (n) => `this one's stuck. take back ${n === 1 ? "1 move" : `${n} moves`}.`,
  notNeat: "a hint costs everyone this round's neat find. hint anyway?",
  hintUnknown: "hmm, I can't see a way from here. try taking back a few moves.",
  hintNo: "no hint right now",
  back: "Back",
  practice: "Free practice",
  practiceAria: "Free practice board, no reward",
  practiceDone: "nice! one more?",
};
const CRATE_CELLS = { ".": "floor", "#": "wall", "~": "water", P: "floor", p: "floor spot", b: "floor", n: "floor spot", B: "floor spot" };
const CRATE_DELTA = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
const CRATE_DIRS = [["left", "l"], ["up", "u"], ["down", "d"], ["right", "r"]];
// For a screen reader (UX audit 2026-12-23, U15), in Hop's way: the grid is one labelled group, a key
// that can't be pressed says "blocked", and a move is said in the mode's live node. Pure.
const crateAt = (board, i) => `row ${Math.floor(i / board.w) + 1}, column ${(i % board.w) + 1}`;
const crateSpots = (board) => [...board.grid.join("")].flatMap((ch, i) => ("pnB".includes(ch) ? [i] : []));
const crateStateLine = (board, st) => {
  const spots = crateSpots(board);
  const home = st.crates.filter((c) => spots.includes(c)).length;
  return `Your pet is at ${crateAt(board, st.pet)}. ${home} of ${spots.length} crates on a spot.`;
};
const crateMoveLine = (board, was, next) => {
  const placed = next.crates.find((c) => !was.crates.includes(c));
  if (placed === undefined) return crateStateLine(board, next);
  const where = crateSpots(board).includes(placed) ? "onto a spot" : `to ${crateAt(board, placed)}`;
  return `Pushed a crate ${where}. ${crateStateLine(board, next)}`;
};
const crateBoardLabel = (board, st) => {
  const list = (cells) => cells.map((i) => crateAt(board, i)).join("; ");
  return `Crate Push board, ${board.w} wide and ${board.h} tall. Crates at ${list(st.crates)}. ` +
    `Spots at ${list(crateSpots(board))}. ${crateStateLine(board, st)}`;
};
const crateStore = (key, val) => {
  if (!key) return; // a practice board parks nothing
  try {
    if (val) localStorage.setItem(key, val);
    else localStorage.removeItem(key);
  } catch (err) {
    // no storage: the board just won't be there on return
  }
};
const crateRead = (key) => {
  if (!key) return "";
  try {
    return localStorage.getItem(key) || "";
  } catch (err) {
    return "";
  }
};

// Only a server day can retire progress. A late reply must not erase a newer day.
const crateSweep = (device, day) => {
  if (!device || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  const prefix = `${CRATE_KEY}|${device}|`;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const old = key.slice(prefix.length).match(/^(\d{4}-\d{2}-\d{2})\|/);
      if (old && old[1] < day) localStorage.removeItem(key);
    }
  } catch (err) { /* storage unavailable */ }
};

class HatchPetCardCrate extends HatchPetCardBoard {
  // One row for the day's boards (the Hop row's place): it offers Hop of the Day and Crate Push in the picker's
  // own area, so the picker's layout never has a second row to fit.
  _hopRowTap(s) {
    this._boardsChoose(s);
  }

  _boardsChoosing(s) {
    return !!s.game?.picking && s.game.boards === true;
  }

  _hopRowSet(s, row) {
    const changed = super._hopRowSet(s, row);
    // The original row stays hidden while the picker shows the individual
    // boards. Update the visible choice in place so focus stays on it.
    const hop = changed && this._boardsChoosing(s) && s.gameBox.querySelector('[data-board="hop"]');
    if (hop) {
      hop.textContent = row.textContent;
      hop.setAttribute("aria-label", row.getAttribute("aria-label"));
    }
    row.textContent = CRATE_COPY.row;
    row.setAttribute("aria-label", CRATE_COPY.rowAria);
    return changed;
  }

  _boardsChoose(s) {
    const picking = s.game;
    if (!picking?.picking || picking.crateLoading) return;
    picking.boards = true;
    picking.levels = false;
    const state = s.gameBox.querySelector(".ghop")?.dataset.state || "open";
    const pick = s.gameBox.querySelector(".gpick");
    s.gameBox.querySelector(".ghop").hidden = true;
    pick.innerHTML = `<button data-board="hop" aria-label="${HOP_COPY.rowStateAria[state]}">${HOP_COPY.rowState[state]}</button>` +
      `<button data-board="crate" aria-label="${CRATE_COPY.boardsAria}">${CRATE_COPY.boards}</button>` +
      (s.house?.gameplay?.household_hop_enabled ? '<button data-board="household">Household Hop</button>' : "") +
      `<button data-picker-back="home">${CRATE_COPY.back}</button>`;
    pick.querySelector("[data-picker-back]").addEventListener("click", () => {
      this._tapped(pick.querySelector("[data-picker-back]"), s);
      this._pickerHome(s);
    });
    for (const b of pick.querySelectorAll("[data-board]")) {
      if (b.dataset.board === "household") this._householdHopEntry?.(s, b);
      b.addEventListener("click", () => {
        this._tapped(b, s);
        if (b.dataset.board === "hop") this._hopOpen(s);
        else if (b.dataset.board === "household") this._householdHopOpen(s, s.buttons.play);
        else this._crateLevels(s);
      });
    }
    picking.prompt = this._boardsPrompt(s);
    this._pickerSay?.(s, picking, picking.prompt, this._boardsShort(s));
    pick.querySelector("[data-board]:not(:disabled)")?.focus({ preventScroll: true });
  }

  // The line over Today's boards or the levels, which follows energy (called again when it crosses 15).
  _boardsPrompt(s) {
    // A 300 px card (a 244 px slide) has no room for the long line beside the levels: the short one at
    // once, where it used to show for 2 s with its last word under a button (UX audit 2, V8).
    if (this._slideW < 260) return this._boardsShort(s);
    const tired = this._pickerAvailability(s);
    return s.game?.levels ? (tired ? "needs 15 energy. practice is free" : CRATE_COPY.pick)
      : tired ? "try free crate practice" : CRATE_COPY.pickBoard;
  }

  // Its short form, for a picker the line doesn't fit beside (300 px): the price or the reason stays in
  // place of the games picker's "pick a game!" (UX audit 2, V8). "which board?" is as short as it gets.
  _boardsShort(s) {
    const tired = this._pickerAvailability(s);
    return s.game?.levels ? (tired ? CRATE_COPY.tiredShort : CRATE_COPY.pickShort) : CRATE_COPY.pickBoard;
  }

  // The level choice: the picker's own area shows the levels instead of the games; any way out of the
  // picker (the close button, Escape) ends it as before.
  _crateLevels(s) {
    const picking = s.game;
    if (!picking?.picking || picking.crateLoading) return;
    picking.boards = false;
    const pick = s.gameBox.querySelector(".gpick");
    pick.innerHTML = CRATE_LEVELS.map(([key]) =>
      `<button data-crate="${key}" aria-label="${CRATE_COPY.levelAria[key]}">${CRATE_COPY.level[key]}</button>`).join("") +
      `<button data-crate="practice" aria-label="${CRATE_COPY.practiceAria}">${CRATE_COPY.practice}</button>` +
      `<button data-picker-back="boards">${CRATE_COPY.back}</button>`;
    pick.querySelector("[data-picker-back]").addEventListener("click", () => {
      this._tapped(pick.querySelector("[data-picker-back]"), s);
      this._boardsChoose(s);
      pick.querySelector('[data-board="crate"]')?.focus({ preventScroll: true });
    });
    for (const b of pick.querySelectorAll("[data-crate]")) {
      b.addEventListener("click", () => {
        this._tapped(b, s);
        this._crateOpen(s, b.dataset.crate);
      });
    }
    picking.levels = true;
    picking.prompt = this._boardsPrompt(s);
    this._pickerSay?.(s, picking, picking.prompt, this._boardsShort(s));
    pick.querySelector("[data-crate]:not(:disabled)")?.focus({ preventScroll: true });
  }

  _crateToday() {
    return typeof hopToday === "function" ? hopToday(this._hass?.config?.time_zone) : new Date().toISOString().slice(0, 10);
  }

  async _crateOpen(s, level) {
    const picking = s.game;
    if (!picking?.picking || picking.crateLoading || !(level === "practice" || CRATE_LEVELS.some(([k]) => k === level))) return;
    const id = s.ids?.["sensor.mood"];
    if (!id) return;
    picking.crateLoading = true;
    this._pickerSay?.(s, picking, HOP_COPY.opening, HOP_COPY.opening); // up to the 10 s deadline, more presses ignored: say so (UX audit 2026-12-23, U21)
    if (s.scene) this._sceneEnd(s, { quiet: true });
    let reply;
    try {
      // no round: the server gives the next one to pay; a practice board has only the card's counter
      reply = await this._boardRequest(s, this._crateFetch(id, level, level === "practice" ? this._cratePracticeRound() : null));
    } catch (err) {
      if (s.game === picking) this._endGame(s, CRATE_COPY.failed);
      return;
    }
    if (s.game !== picking) return; // stopped while waiting
    if (reply?.result && reply.result !== "ok") {
      this._endGame(s, reply.result === "enough" ? CRATE_COPY.enough : REFUSALS[reply.result] ?? CRATE_COPY.failed);
      return;
    }
    if (!HATCH_CRATE_PUSH.valid(reply) || typeof reply.id !== "string" || typeof reply.day !== "string") {
      if (!CRATE_WARNED.has("board")) {
        CRATE_WARNED.add("board");
        console.warn("hatch-pet-card: the crate push board reply is not a board the rules can play");
      }
      this._endGame(s, CRATE_COPY.failed);
      return;
    }
    this._crateStart(s, reply, level, reply.round);
  }

  // Practice has no server round: the card counts its own (1..99, a page restart starts again).
  _cratePracticeRound() {
    this._cratePractice = (this._cratePractice % 99) + 1 || 1;
    return this._cratePractice;
  }

  // The `hop` service's `board` answer for crate push (the seam a check stubs).
  async _crateFetch(id, level, round) {
    const data = { entity_id: id, action: "board", game: "crate-push", level };
    if (level === "practice") {
      data.practice = true;
      delete data.level;
    }
    if (round) data.round = round;
    const res = await this._hass.callService("virtual_pet", "hop", data, undefined, false, true);
    return res?.response;
  }

  // The `hop` service's `settle` answer: the server replays the letters and pays (the seam a check stubs).
  async _crateSend(id, g) {
    const res = await this._hass.callService("virtual_pet", "hop",
      { entity_id: id, action: "settle", game: "crate-push", level: g.level, round: g.round, id: g.id,
        moves: g.moves.join("") }, undefined, false, true);
    return res?.response;
  }

  // The `hop` service's `hint` answer: the next step for the letters played so far (the seam a check stubs).
  async _crateHintSend(id, g, sent) {
    const data = { entity_id: id, action: "hint", game: "crate-push", level: g.level, round: g.round, id: g.id,
      moves: sent };
    if (g.practice) {
      data.practice = true;
      delete data.level;
    }
    const res = await this._hass.callService("virtual_pet", "hop", data, undefined, false, true);
    return res?.response;
  }

  // The board's own line. The bubble is hidden while a board is open (style.js), so the same words sit in
  // a strip on the board, at the end the pet is not on. It takes no taps; a move or its time clears it.
  _crateSay(s, text, ms) {
    this._write(s, text, ms);
    const g = s.game;
    const note = g?.el?.note;
    if (!note) return;
    note.textContent = text;
    note.classList.toggle("top", Math.floor(g.st.pet / g.board.w) >= g.board.h / 2);
    this._stop(s, { key: "crate.note" });
    this._later(s, ms, () => { note.textContent = ""; }, { key: "crate.note" });
  }

  _crateHush(s) {
    s.sayUntil = 0;
    this._stop(s, { key: "crate.note" });
    const note = s.game?.el?.note;
    if (note) note.textContent = "";
  }

  async _crateHint(s) {
    const g = s.game;
    const id = s.ids?.["sensor.mood"];
    if (g?.kind !== "crate" || !id || g.done || g.settling || g.crateLoading || g.busy) return;
    if (g.neatOpen && !g.hinted && !(g.confirmHintUntil > Date.now())) {
      g.confirmHintUntil = Date.now() + 6000;
      this._crateSay(s, CRATE_COPY.notNeat, 6000);
      return;
    }
    g.confirmHintUntil = 0;
    this._crateHush(s);
    const sent = g.moves.join("");
    g.busy = true;
    g.lastAt = Date.now();
    this._crateDraw(s, false);
    let reply;
    try {
      reply = await this._boardRequest(s, this._crateHintSend(id, g, sent));
    } catch (err) {
      reply = null;
    }
    if (s.game !== g) return;
    g.busy = false;
    g.lastAt = Date.now();
    if (g.moves.join("") === sent) this._crateHintShow(s, reply);
    this._crateDraw(s, false);
  }

  _crateHintShow(s, reply) {
    const g = s.game;
    if (reply?.result !== "ok") {
      const line = REFUSALS[reply?.result];
      if (reply?.result === "board_changed") crateStore(g.key, null);
      this._crateSay(s, typeof line === "string" ? line : CRATE_COPY.hintNo, 6000);
      return;
    }
    if (reply.kind === "step") g.hinted = true;
    if (reply.kind === "stuck") {
      g.hinted = true;
      this._crateSay(s, CRATE_COPY.stuck(reply.back), 6000);
      return;
    }
    if (reply.kind === "unknown") {
      this._crateSay(s, CRATE_COPY.hintUnknown, 6000);
      return;
    }
    if (reply.kind !== "step") return;
    const dir = CRATE_DIRS.findIndex(([, letter]) => letter === reply.letter);
    if (dir < 0) return;
    s.sayUntil = 0;
    const [dx, dy] = CRATE_DELTA[reply.letter];
    const { w } = g.board;
    const to = g.st.pet + dy * w + dx;
    const classes = calm() ? ["hint"] : ["hint", "pulse"];
    const button = this._modeButtons(s)[dir];
    if (button) this._hold(s, button, classes, 1600, { key: "crate.hint.btn" });
    // The hint is a pulse on a key and a cell: said too, for someone who can't see it (U15).
    if (s.modeLive) s.modeLive.textContent = `Hint: ${CRATE_COPY.step[CRATE_DIRS[dir][0]].toLowerCase()}.`;
    const cell = g.el?.cells[to];
    if (cell) this._hold(s, cell, classes, 1600, { key: "crate.hint.cell" });
  }

  // A solved board goes to the server, which replays it and pays. The letters stay parked until it says
  // ok, so a closed card or a lost connection settles on the next open.
  async _crateSettle(s) {
    const g = s.game;
    const id = s.ids?.["sensor.mood"];
    if (g?.kind !== "crate" || g.practice || !g.done || g.settled || g.settling || !id) return;
    g.settling = true;
    this._crateDraw(s, false);
    let reply;
    try {
      reply = await this._boardRequest(s, this._crateSend(id, g));
    } catch (err) {
      reply = null;
    }
    g.settling = false;
    if (s.game !== g) return;
    const result = reply?.result;
    if (result === "ok") {
      g.settled = true;
      g.next = reply.next_round;
      crateStore(g.key, null);
      g.reward = this._rewardLine(BOARD_FIND[reply.disposition] ||
        (reply.found ? "neat find!" : reply.neat ? "neat win!" : CRATE_COPY.paid), reply);
      g.limit = g.next > 99;
      g.prompt = g.limit ? g.reward + ". last round today" : g.reward;
    } else if (result === "board_changed" || result === "enough") {
      crateStore(g.key, null);
      g.settled = true;
      g.limit = result === "enough";
      g.prompt = g.limit ? CRATE_COPY.enough : "that round is over. tap Next";
    } else {
      const line = REFUSALS[result];
      g.prompt = typeof line === "string" ? line + ". tap Next to retry" : "couldn't save the win. tap Next to retry";
    }
    this._crateSay(s, g.prompt, 60000);
    this._crateDraw(s, false);
  }

  _crateStart(s, reply, level, round) {
    const board = { w: reply.w, h: reply.h, grid: reply.grid, par: reply.par };
    const practice = reply.practice === true;
    const key = practice ? null : `${CRATE_KEY}|${s.ids?.device}|${reply.day}|${reply.id}`;
    const g = s.game = { kind: "crate", board, level, round, key, id: reply.id, day: reply.day, moves: [],
      st: HATCH_CRATE_PUSH.start(board), done: false, cell: 0, keys: {},
      hinted: !!reply.hinted, neatOpen: !practice && !!reply.neat_open, practice };
    crateSweep(s.ids?.device, reply.day);
    const parked = crateRead(key);
    if (parked) {
      const run = HATCH_CRATE_PUSH.replay(board, [...parked]);
      if (run.legal) {
        g.moves = [...parked];
        g.st = HATCH_CRATE_PUSH.start(board);
        for (const m of g.moves) g.st = HATCH_CRATE_PUSH.apply(board, g.st, m);
        g.done = run.solved;
      } else crateStore(key, null);
    }
    s.pet.classList.remove("go-left", "go-right");
    this._crateBuild(s);
    this._gameView(s, "hop");
    if (!s.greeted) this._greetSpent(s);
    this._reactFrames(s, g.done ? "praised" : "ready", { inGame: true });
    this._crateLayout(s);
    this._crateDraw(s, false);
    this._modeEnter(s, SHELL_MODES.crate, { from: s.buttons.play });
    if (g.done) {
      g.prompt = CRATE_COPY.solved;
      this._crateSay(s, g.prompt, 60000);
      s.sayUntil = Date.now() + 60000;
      this._crateSettle(s);
    } else if (g.moves.length < HATCH_CRATE_PUSH.MAX_MOVES) {
      s.sayUntil = 0;
    }
    g.lastAt = Date.now();
    g.el.grid.focus?.({ preventScroll: true });
  }

  _crateBuild(s) {
    const g = s.game;
    const box = s.gameBox;
    this._hopTeardown(s);
    const wrap = document.createElement("div");
    wrap.className = "hopb crate";
    wrap.dataset.world = s.worldKey || "";
    wrap.innerHTML = `<div class="hgrid" tabindex="-1"><img class="hpiece" alt=""></div><p class="cnote" role="status"></p>`;
    box.prepend(wrap);
    const grid = wrap.querySelector(".hgrid");
    grid.prepend(...[...g.board.grid.join("")].map((ch, i) => {
      const el = document.createElement("i");
      el.className = `hc ${CRATE_CELLS[ch]}`;
      el.dataset.i = String(i);
      return el;
    }));
    g.el = { wrap, grid, piece: grid.querySelector(".hpiece"), cells: [...grid.querySelectorAll(".hc")],
      note: wrap.querySelector(".cnote") };
    grid.addEventListener("click", (e) => this._crateTap(s, e));
    const mirror = () => { g.el.piece.src = s.pet.getAttribute("src") || ""; };
    mirror();
    g.mo = new MutationObserver(mirror);
    g.mo.observe(s.pet, { attributes: true, attributeFilter: ["src"] });
    g.ro = new ResizeObserver(() => { if (s.game === g) this._crateLayout(s); });
    g.ro.observe(box);
  }

  _crateLayout(s) {
    const g = s.game;
    if (g?.kind !== "crate" || !g.el) return;
    const rect = s.gameBox.getBoundingClientRect();
    const [W, H] = [rect.width, rect.height];
    if (!W || !H) return;
    const { w, h } = g.board;
    const c = hopCell(W, H, w, h);
    g.cell = c;
    g.el.grid.style.cssText = `left:${Math.round((W - c * w) / 2)}px;top:${Math.round((H - c * h) / 2)}px;` +
      `width:${c * w}px;height:${c * h}px;--c:${c}px;grid-template-columns:repeat(${w},${c}px)`;
    g.el.wrap.dataset.cell = String(c);
    this._cratePlace(s);
  }

  _cratePlace(s, move = false) {
    const g = s.game;
    const { piece } = g.el;
    const x = (g.st.pet % g.board.w) * g.cell;
    const y = Math.floor(g.st.pet / g.board.w) * g.cell;
    const size = Math.round(g.cell * 0.86);
    const off = Math.round((g.cell - size) / 2);
    piece.style.width = piece.style.height = `${size}px`;
    piece.style.transition = move && !calm() ? "" : "none";
    piece.style.translate = `${x + off}px ${y + off}px`;
  }

  // The crates on their cells, the piece, and the keys' state on `g.keys` (the `crate` shell mode reads it).
  _crateDraw(s, move = true) {
    const g = s.game;
    if (g?.kind !== "crate" || !g.el) return;
    const crates = new Set(g.st.crates);
    g.el.cells.forEach((el, i) => el.classList.toggle("crate", crates.has(i)));
    g.el.wrap.classList.toggle("won", g.done);
    g.el.grid.setAttribute("role", "group");
    g.el.grid.setAttribute("aria-label", crateBoardLabel(g.board, g.st));
    this._cratePlace(s, move);
    const legal = new Set(HATCH_CRATE_PUSH.legalMoves(g.board, g.st));
    const keys = {};
    const atLimit = !g.done && g.moves.length >= HATCH_CRATE_PUSH.MAX_MOVES;
    if (atLimit) this._crateSay(s, BOARD_LIMIT, 60000);
    const ready = !g.busy && !g.settling && !g.crateLoading;
    for (const [name, letter] of CRATE_DIRS) {
      const enabled = ready && !atLimit && !g.done && legal.has(letter);
      // As Hop's keys: a step that can't be made says so (a wall, water, a crate that won't move).
      keys[name] = { enabled, label: enabled || g.done || legal.has(letter) ? CRATE_COPY.step[name] : `${CRATE_COPY.step[name]}, ${HOP_COPY.blocked}` };
    }
    keys.undo = { enabled: ready && !g.done && g.moves.length > 0, label: CRATE_COPY.undo };
    keys.hint = { enabled: ready && !atLimit && !g.done, label: CRATE_COPY.hint };
    keys.restart = { enabled: ready && !g.limit && g.moves.length > 0,
      label: g.done ? (g.practice || g.settled ? CRATE_COPY.next : "Retry saving win") : CRATE_COPY.restart,
      cap: g.done ? "next" : "restart" };
    g.keys = keys;
    this._modeSync(s);
  }

  _crateKey(s, k) {
    const g = s.game;
    if (g?.kind !== "crate" || !g.keys?.[k]?.enabled) return;
    g.lastAt = Date.now();
    const dir = CRATE_DIRS.find(([name]) => name === k);
    if (dir) this._crateMove(s, dir[1]);
    else if (k === "hint") this._crateHint(s);
    else if (k === "undo") this._crateReplay(s, g.moves.slice(0, -1));
    else if (k === "restart") {
      if (g.done) this._crateNext(s);
      else this._crateReplay(s, []);
    }
  }

  // A tap on a cell next to the pet pushes that way; any other tap does nothing (plan: no walking).
  _crateTap(s, e) {
    const g = s.game;
    if (g?.kind !== "crate" || g.done) return;
    const cell = e.target.closest?.(".hc");
    if (!cell) return;
    const to = parseInt(cell.dataset.i, 10);
    const { w } = g.board;
    const [dx, dy] = [(to % w) - (g.st.pet % w), Math.floor(to / w) - Math.floor(g.st.pet / w)];
    const name = dx === -1 && dy === 0 ? "left" : dx === 1 && dy === 0 ? "right" : dy === -1 && dx === 0 ? "up"
      : dy === 1 && dx === 0 ? "down" : null;
    if (name) this._crateKey(s, name);
  }

  _crateMove(s, letter) {
    const g = s.game;
    if (g.busy || g.done || g.moves.length >= HATCH_CRATE_PUSH.MAX_MOVES) return;
    g.confirmHintUntil = 0;
    const next = HATCH_CRATE_PUSH.apply(g.board, g.st, letter);
    if (!next) return;
    const was = g.st;
    this._crateHush(s);
    const placed = next.crates.find((cell) => !g.st.crates.includes(cell));
    const { grid, w } = g.board;
    const seated = placed !== undefined && "npB".includes(grid[Math.floor(placed / w)][placed % w]);
    g.lastAt = Date.now();
    g.moves.push(letter);
    g.st = next;
    crateStore(g.key, g.moves.join(""));
    if (HATCH_CRATE_PUSH.isSolved(g.board, next)) {
      g.done = true;
      this._reactFrames(s, "praised", { inGame: true });
      this._chirp(s, seated ? "crateWin" : "win");
      g.prompt = g.practice ? CRATE_COPY.practiceDone : CRATE_COPY.solved;
      this._crateSay(s, g.prompt, 60000);
      s.sayUntil = Date.now() + 60000;
      if (!g.practice) this._crateSettle(s);
    } else this._chirp(s, seated ? "crateSeat" : "tap");
    this._crateDraw(s, true);
    if (s.modeLive) s.modeLive.textContent = crateMoveLine(g.board, was, next);
  }

  // Undo and restart: the state from the start with these letters.
  _crateReplay(s, moves) {
    const g = s.game;
    if (g.busy) return;
    g.confirmHintUntil = 0;
    this._crateHush(s);
    g.moves = moves;
    g.st = HATCH_CRATE_PUSH.start(g.board);
    for (const m of moves) g.st = HATCH_CRATE_PUSH.apply(g.board, g.st, m);
    crateStore(g.key, moves.length ? moves.join("") : null);
    this._crateDraw(s, false);
    if (s.modeLive) s.modeLive.textContent = crateStateLine(g.board, g.st);
  }

  // The next round of the level, on the same overlay: the picker's guard needs a picking game, so the
  // board is asked for with the finished one standing in.
  async _crateNext(s) {
    const g = s.game;
    if (g?.kind !== "crate" || g.crateLoading) return;
    const id = s.ids?.["sensor.mood"];
    if (!id) return;
    if (!g.done || g.limit || g.settling) return;
    if (!g.settled && !g.practice) return this._crateSettle(s);
    g.crateLoading = true;
    this._crateDraw(s, false);
    let reply;
    try {
      reply = await this._boardRequest(s, this._crateFetch(id, g.level, g.practice ? this._cratePracticeRound() : null));
    } catch (err) {
      reply = null;
    }
    if (s.game !== g) return;
    g.crateLoading = false;
    if (reply?.result !== "ok" || !HATCH_CRATE_PUSH.valid(reply) ||
        typeof reply.id !== "string" || typeof reply.day !== "string") {
      g.limit = reply?.result === "enough";
      const line = REFUSALS[reply?.result];
      const reason = g.limit ? "last round today" : typeof line === "string" ? line : "tap Next to retry";
      g.prompt = [g.reward, reason].filter(Boolean).join(". ");
      this._crateSay(s, g.prompt, 60000);
      this._crateDraw(s, false);
      return;
    }
    this._hopTeardown(s);
    this._crateStart(s, reply, g.level, reply.round);
  }
}
