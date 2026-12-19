const POND_CHANNEL_WAIT_MS = 2000;
const POND_CHANNEL_WAIT_KEY = "pond-channel.start";
const POND_CHANNEL_PENDING = "Checking the water level…";
const CHANNEL_CLUE = { id: "hint", cap: "Hint", label: "Read the water", icon: "icon_mode_keep", keys: ["h"] };
const CHANNEL_BANK = { id: "bank", cap: "Bank", label: "Swap banks", icon: "icon_mode_restart", keys: ["b"] };
const CHANNEL_AGAIN = { id: "again", cap: "Again", label: "Play Channel again", icon: "icon_mode_restart" };

const POND_CHANNEL_CONTROLS = {
  gates: [
    { id: "left", cap: "Left", label: "Turn left gate", icon: "icon_mode_left", keys: ["ArrowLeft"] },
    { id: "right", cap: "Right", label: "Turn right gate", icon: "icon_mode_right", keys: ["ArrowRight"] },
    { id: "release", cap: "Send", label: "Release pod", icon: "icon_mode_down", keys: ["ArrowDown"] },
    CHANNEL_CLUE, CHANNEL_BANK,
  ],
  eddy: [{ id: "reset", cap: "Reset", label: "Reset pod", icon: "icon_mode_up", keys: ["ArrowUp"] }],
  stones: [
    { id: "near", cap: "Near", label: "Step onto near stone", icon: "icon_mode_left", keys: ["ArrowLeft"] },
    { id: "far", cap: "Far", label: "Step onto far stone", icon: "icon_mode_right", keys: ["ArrowRight"] },
    { id: "middle", cap: "Mid", label: "Step onto middle stone", icon: "icon_mode_up", keys: ["ArrowUp"] },
    CHANNEL_CLUE, CHANNEL_BANK,
  ],
  catch: [{ id: "bring", cap: "Bring", label: "Bring pod", icon: "icon_mode_down", keys: ["ArrowDown"] }],
};

const POND_CHANNEL_STYLE = `
  .pond-channel-board { position: absolute; inset: 0; isolation: isolate; overflow: hidden;
    border: 1px solid #203323; border-radius: 5px; background: #344e3c; }
  .pond-channel-board img { position: absolute; display: block; image-rendering: pixelated; }
  .pond-channel-board .pond-channel-habitat,
  .pond-channel-board .pond-channel-waterway { inset: 0; width: 100%; height: 100%; }
  .pond-channel-board.reverse .pond-channel-waterway { scale: -1 1; }
  .pond-channel-board .pond-channel-habitat { object-fit: cover; object-position: 50% 58%; }
  .pond-channel-board .pond-channel-actor { width: min(36%, 74px); height: auto;
    transform: translate(-50%, -87.5%); }
  .pond-channel-board .pond-channel-pod { width: clamp(17px, 9%, 25px); height: auto;
    transform: translate(-50%, -50%); }
  .pond-channel-board .pond-channel-marker { position: absolute; transform: translate(-50%, -50%);
    z-index: 2; padding: 1px 4px; border: 1px solid #233334; border-radius: 3px; background: #ffffdf; color: #233334;
    font: 600 11px/1.05 system-ui, sans-serif; white-space: nowrap; box-shadow: 0 1px 0 #233334; }
  ha-card.bigtext .pond-channel-board .pond-channel-marker { font-size: 12px; }
  .pond-channel-board .pond-channel-gate { position: absolute; inset: 0; background: #fff7c4;
    filter: drop-shadow(0 1px 0 #172e31); }
  .pond-channel-board .pond-channel-gate.left {
    clip-path: polygon(51% 28%, 47% 28%, 37% 45%, 35% 40%, 33% 52%, 43% 50%, 39% 47%); }
  .pond-channel-board .pond-channel-gate.right {
    clip-path: polygon(49% 28%, 53% 28%, 63% 45%, 65% 40%, 67% 52%, 57% 50%, 61% 47%); }
  .pond-channel-board .pond-channel-ripple { position: absolute; width: 12%; height: 5%;
    transform: translate(-50%, -50%); border: 2px solid #eefbd9b0; border-bottom-color: transparent;
    border-radius: 50%; }
  .pond-channel-board .pond-channel-ripple:nth-of-type(2n) { width: 7%; opacity: .7; }
  .pond-channel-board .pond-channel-middle { position: absolute; left: 51%; top: 64%;
    width: 14%; height: 12%; translate: -50% -50%; background: #9ea887;
    clip-path: polygon(14% 0, 79% 0, 79% 15%, 100% 15%, 100% 72%, 87% 72%, 87% 100%, 10% 100%, 10% 86%, 0 86%, 0 19%, 14% 19%);
    box-shadow: inset 0 -3px #62776a, inset 0 2px #d0d2ab; }
`;

const channelPrompt = (wet) => wet ? "Guide the pod to your pet." : "Follow your pet across the stones.";
const channelStoneName = (id) => ({ near: "near stone, the lower one", far: "far stone, the high one on the right", middle: "middle stone, between them" }[id]);
const channelGateSide = (round) => round.reverse !== !!round.bend ? "right" : "left";
const channelStoneOrder = (round) => {
  const first = round.reverse ? "far" : "near", last = round.reverse ? "near" : "far";
  return round.extended ? [first, "middle", last] : [first, last];
};

function pondChannelStep(round, id) {
  if (!POND_CHANNEL_CONTROLS[round.phase]?.some((control) => control.id === id)) return;
  switch (id) {
    case "bank":
      if (!round.stone) {
        round.reverse = !round.reverse;
        round.gate = null;
        round.bend = false;
        round.text = channelPrompt(round.layout === "wet");
      }
      break;
    case "hint":
      round.text = round.phase === "gates" ? `Follow the ${channelGateSide(round)} current.` :
        round.phase === "stones" ? `Next: the ${channelStoneName(channelStoneOrder(round)[round.stone])}.` :
          "The pod is close. Bring it up to the bank.";
      break;
    case "left":
    case "right":
      round.gate = id;
      round.text = "Watch the ripples, then release.";
      break;
    case "release":
      if (!round.gate) break;
      if (round.gate !== channelGateSide(round)) {
        round.phase = "eddy";
        round.text = "The pod is in the eddy. Reset it to try again.";
      } else if (round.extended && !round.bend) {
        round.bend = true;
        round.gate = null;
        round.text = "Read the second bend.";
      } else {
        round.phase = "catch";
        round.text = "Caught! Bring the seed pod up to the bank.";
      }
      break;
    case "reset":
      round.phase = "gates";
      round.gate = null;
      round.text = "The pod is back. Read the current.";
      break;
    case "near":
    case "far":
    case "middle": {
      const order = channelStoneOrder(round);
      if (id !== order[round.stone]) {
        round.text = "Not that stone. Use Hint to read the water.";
      } else if (++round.stone === order.length) {
        round.phase = "catch";
        round.text = "At the pod! Bring it to the bank.";
      } else {
        round.text = "One stone closer to the pod.";
      }
      break;
    }
    case "bring":
      round.phase = "done";
      round.mark = Number(round.reverse);
      round.text = "Your pet brings you the seed pod!";
      break;
  }
}

class HatchPetCardPondChannel extends HatchPetCardFetch {
  _pondChannel(s, from) {
    const gameplay = s.house?.gameplay;
    if (s.worldKey !== "pond" || !gameplay?.pond_channel || !gameplay.pet_ref || s.pondChannel) return false;
    const session = { petRef: gameplay.pet_ref, round: { text: POND_CHANNEL_PENDING } };
    s.pondChannel = session;
    const opened = this._activityOpen(s, {
      id: "pond-channel", from,
      title: () => ({ wet: "Rain-filled Channel", dry: "Dry Channel" }[session.round.layout] || "Channel"),
      text: () => this._activityMarkLine(session.round, session.round.text),
      buttons: () => session.round.phase === "done" ?
        this._activityMarkControls(s, "channel", session.round, {
          ...CHANNEL_AGAIN, act: previous => this._pondChannelStart(s, session, true, previous),
        }) : (POND_CHANNEL_CONTROLS[session.round.phase] || [])
        .filter(({ id }) => id !== "middle" || session.round.extended).map((control) => ({
        ...control,
        disabled: (control.id === "release" && !session.round.gate) ||
          (control.id === "bank" && !!session.round.stone),
        selected: ["left", "right"].includes(control.id) ? session.round.gate === control.id : undefined,
        act: () => {
          if (s.pondChannel !== session) return;
          pondChannelStep(session.round, control.id);
          if (session.round.phase === "done") this._finishActivityMark(s, "channel", session.round);
          this._activityUpdate(s);
        },
      })),
      render: (box) => this._pondChannelDraw(box, s, session.round),
      close: () => {
        this._stop(s, { key: POND_CHANNEL_WAIT_KEY });
        s.pondChannel = null;
      },
    });
    if (!opened) {
      s.pondChannel = null;
      return false;
    }
    void this._pondChannelStart(s, session);
    return true;
  }

  async _pondChannelStart(s, session, again = false, previous = s.house?.gameplay?.activity_marks?.channel ?? null) {
    if (s.pondChannel !== session) return;
    const gameplay = s.house?.gameplay;
    const reverse = again ? !session.round.reverse : previous === 1;
    const round = { text: POND_CHANNEL_PENDING, day: gameplay?.activity_day, previous, reverse,
      extended: again ? !session.round.extended : previous !== null };
    session.round = round;
    this._activityUpdate(s);
    const deadline = performance.now() + POND_CHANNEL_WAIT_MS;
    const pending = () => s.pondChannel === session && session.round === round && !round.layout;
    const stillHere = () => s.house?.gameplay?.pet_ref === session.petRef && s.worldKey === "pond";
    const pin = (layout) => {
      if (!pending()) return;
      this._stop(s, { key: POND_CHANNEL_WAIT_KEY });
      if (!stillHere()) {
        this._activityClose(s, "changed");
        return;
      }
      Object.assign(round, layout === "wet"
        ? { layout, phase: "gates", gate: null, text: channelPrompt(true) }
        : { layout, phase: "stones", stone: 0, text: channelPrompt(false) });
      const active = this.shadowRoot?.activeElement;
      const hadFocus = active && active === this._modeButtons(s)[7];
      this._activityUpdate(s);
      if (hadFocus) this._activityFocus(s);
    };
    this._later(s, POND_CHANNEL_WAIT_MS, () => pin("dry"), { key: POND_CHANNEL_WAIT_KEY });
    let reply;
    try {
      reply = await this._hass.callWS({
        type: "virtual_pet/pond_channel",
        entity_id: s.ids?.["sensor.life_stage"],
        pet_ref: session.petRef,
      });
    } catch (err) {
      if (!pending()) return;
      if (performance.now() < deadline && ["forbidden", "activity_changed", "activity_unavailable"].includes(err?.code)) {
        this._activityClose(s, "changed");
      } else pin("dry");
      return;
    }
    pin(reply?.layout === "wet" && performance.now() < deadline ? "wet" : "dry");
  }

  _pondChannelDraw(box, s, round) {
    if (!round.layout) return;
    const board = document.createElement("div");
    board.className = "pond-channel-board";
    board.dataset.phase = round.phase;
    if (round.layout === "wet" && round.reverse) board.className += " reverse";
    board.setAttribute("aria-hidden", "true"); // every step and outcome is in the activity's live text
    box.append(board);
    const image = (part, src, pos) => {
      const img = document.createElement("img");
      img.className = `pond-channel-${part}`;
      img.alt = "";
      img.src = src;
      if (pos) [img.style.left, img.style.top] = pos.map((v) => `${v}%`);
      board.append(img);
    };
    const marker = (label, x, y) => {
      const name = document.createElement("span");
      name.className = "pond-channel-marker";
      name.textContent = label;
      name.style.left = `${x}%`;
      name.style.top = `${y}%`;
      board.append(name);
    };
    const art = (part) => `${BASE}/ui/pond_channel_${part}.png?v=${VERSION}`;
    const wet = round.layout === "wet";
    const done = round.phase === "done";
    const caught = round.phase === "catch";
    const habitat = s.species.backgrounds || {};
    const backdrop = (wet ? habitat.rain : habitat.day) || habitat.day;
    if (backdrop) image("habitat", spriteSrc(s.speciesId, backdrop));
    image("waterway", art(round.layout));
    if (!wet && round.extended) {
      const stone = document.createElement("i");
      stone.className = "pond-channel-middle";
      board.append(stone);
    }
    if (wet && round.gate && round.phase !== "done") {
      const gate = document.createElement("div");
      gate.className = `pond-channel-gate ${round.gate}`;
      board.append(gate);
    }
    if (round.phase === "gates" || round.phase === "stones") {
      const direction = (round.gate || channelGateSide(round)) === "right" ? 1 : -1;
      const ripples = wet ? round.bend
        ? [[50 + 10 * direction, 52], [50 + 15 * direction, 65], [round.reverse ? 74 : 26, 75]]
        : [[50 + 10 * direction, 42], [50 + 19 * direction, 54], [50 + 29 * direction, 67]] :
        [[round.reverse ? 63 : 40, 72], [round.reverse ? 40 : 63, 59]];
      for (const [x, y] of ripples) {
        const ripple = document.createElement("i");
        ripple.className = "pond-channel-ripple";
        ripple.style.left = `${x}%`;
        ripple.style.top = `${y}%`;
        board.append(ripple);
      }
    }
    if (!done && wet) {
      marker("Catch", round.reverse ? 78 : 22, 88);
      marker("Eddy", round.reverse ? 22 : 78, 88);
    } else if (!done) {
      // Each label sits on its own stone (the stones are the `stones` list below), never in a row at
      // the foot where "Near" and "Far" read as one phrase: Near on the foot of its stone, Far under the far one,
      // Mid above the middle one. The Near/Far/Mid buttons and the hint use the same words.
      marker("Near", 40, 84);
      marker("Far", 69, 73);
      if (round.extended) marker("Mid", 51, 53);
    }
    const stage = this._state(s, "sensor.life_stage")?.state;
    const frames = this._petFrames(s.species, stage, done ? "excited" : "content", false, null);
    const stones = round.reverse ? [[82, 55], [63, 60], [40, 73]] : [[17, 80], [40, 73], [63, 60]];
    if (round.extended) stones.splice(2, 0, [51, 65]);
    const actor = done ? [round.reverse ? 68 : 32, 83] : wet ? [round.reverse ? 78 : 22, 73] : stones[round.stone];
    if (frames.length) image("actor", spriteSrc(s.speciesId, frames[0]), actor);
    const pod = done ? [49, 76] : wet
      ? (caught ? [round.reverse ? 66 : 34, 70] : round.phase === "eddy" ? [round.reverse ? 22 : 78, 69] : [50, round.bend ? 36 : 16])
      : round.reverse ? [actor[0] - 9, actor[1] - 5] : [80, 48];
    image("pod", art("seed_pod"), pod);
  }
}
