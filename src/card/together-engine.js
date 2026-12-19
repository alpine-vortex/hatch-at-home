// Shared client. No DOM, household data or timers. The adapter owns the lifetime
// of one round, including its exact finish payload until Retry or Leave.
const TogetherEngine = ((rules) => {
  const activities = Object.freeze({ bird: "nest", squirrel: "pantry", deer: "crossing", fox: "feint", bananaslug: "garden",
    ...Object.fromEntries(Object.entries(rules.worlds.catalog.games).map(([id,g])=>[id,g.activity])) });
  const approach = ["A", "B"];
  const route = value => value == null ? undefined : approach.indexOf(value);
  const requestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    n => n.toString(16).padStart(2, "0")).join("");

  function read(raw) {
    if (raw?.version !== 1 || !Number.isSafeInteger(raw.revision) || raw.revision < 0 ||
        raw.tier !== rules.growth(raw.revision) ||
        !(raw.revision ? approach.includes(raw.outcome) : raw.outcome === null) ||
        !(raw.preference === null || (raw.revision >= 3 && approach.includes(raw.preference)))) return null;
    const {version, revision, outcome, tier, preference} = raw;
    return Object.freeze({version, revision, outcome, tier, preference});
  }

  // The caller supplies the local household date. A storage outage must not
  // prevent a visit or repeatedly offer play on every idle of that visit.
  // With `hold`, nothing is spent: the answer carries `spend()`, which the
  // caller runs once the offer is on the screen where the player can use it.
  function invitations(storage, ref) {
    const key = "together-offer-" + ref;
    let shown = false;
    return (day, idles, favorite, hold = false) => {
      if (shown || !Number.isInteger(idles) || idles < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
      let index = 0, written = false;
      try {
        let last;
        try { last = JSON.parse(storage.getItem(key) ?? "null"); }
        catch { /* overwrite an unreadable entry if storage is writable */ }
        if (last?.day === day) return null;
        if ([0,1,2].includes(last?.index)) index = last.index;
        written = true;
      } catch { /* mounted visit only */ }
      const spend = () => {
        if (shown) return;
        shown = true;
        if (written) try {
          storage.setItem(key, JSON.stringify({day, index: favorite == null ? 0 : (index + 1) % 3}));
        } catch { /* mounted visit only */ }
      };
      if (hold) return {suggestion: rules.suggest(favorite, index), spend};
      spend();
      return {suggestion: rules.suggest(favorite, index)};
    };
  }

  function open({ species, entity_id, pet_ref, stage, view, layout, lead, active, send, update, nonce = requestId }) {
    if (!Object.hasOwn(activities, species)) throw new Error("Unknown activity");
    const initial = read(view);
    // After six finishes the pet may lead. The saved finish is the same.
    let board = rules.starts(species, layout, initial?.tier === 3 ? lead ?? 0 : undefined);
    let past = [], pending, attempt, closed = false;
    let status = "playing";
    const live = () => !closed && active();
    const close = () => { closed = true; attempt = pending = null; past = []; };
    function settled(token, answer) {
      if (!live() || token !== attempt) return;
      attempt = null;
      const saved = read(answer);
      if (answer?.result === "ok" && saved?.revision === pending.revision + 1 && saved.outcome === pending.approach) {
        status = "saved";
      } else if (answer?.result === "changed" && saved && saved.revision >= pending.revision) {
        status = "conflict";
      } else if (["illegal", "forbidden", "not_now", "unsupported", "pet_changed"].includes(answer?.result)) {
        status = "unsaved";
      } else {
        status = "retry";
      }
      if (status !== "saved") board = {...board, settled: true};
      update(status, status === "saved" || status === "conflict" ? saved : null);
    }
    async function submit() {
      const token = attempt = {};
      status = "saving";
      let answer;
      try { answer = await send(pending); } catch { /* offline or lost reply */ }
      settled(token, answer);
    }
    function play(action) {
      if (!live() || status === "saving" || action === "restart") return false;
      if (action === "retry") {
        if (status !== "retry" || board.phase !== "done") return false;
        submit();
        return true;
      }
      if (action === "undo" && !past.length) return false;
      const old = board;
      const next = action === "undo" ? past.pop() : rules.step(old, action);
      if (next === old) return false;
      board = next;
      if (next.phase === "done") {
        past = [];
        if (!initial || initial.revision === Number.MAX_SAFE_INTEGER) status = "local";
        else {
          pending = Object.freeze({entity_id, pet_ref, stage, version: 1,
            revision: initial.revision, activity_id: activities[species],
            approach: approach[next.route], request_id: nonce()});
          submit();
        }
      } else if (action !== "undo" && !next.miss && next.phase !== "toss") {
        // A few misses displace a piece. Undo must restore the playable
        // repair state, including its instructions.
        past.push(rules.worlds.catalog.games[species] ? old : {...old, miss:false});
        if (past.length > 24) past.shift();
      }
      return true;
    }
    return {
      play, close, get board() { return board; }, get status() { return status; },
      get undo() { return past.length > 0; },
      timeout() { if (attempt) settled(attempt, null); },
      endToss() {
        if (live() && board.phase === "toss") board = { ...board, phase: "done", settled: true };
      },
    };
  }
  return Object.freeze({activities, read, route, invitations, open});
})(WoodlandRules);
