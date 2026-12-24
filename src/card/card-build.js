// One parsed stylesheet for every card on the page (perf s2933): a constructed sheet adopted by each
// shadow root, instead of a 164 KB <style> copy per card. null where unsupported (or if it throws):
// the card then writes its own <style>, as before.
let cardSheet;
function sharedSheet() {
  if (cardSheet === undefined) {
    cardSheet = null;
    try {
      if (typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in Document.prototype) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(STYLE + SCENE_STYLE + activityStyle());
        cardSheet = sheet;
      }
    } catch (e) { cardSheet = null; }
  }
  return cardSheet;
}

class HatchPetCardBuild extends HatchPetCardBase {
  // --- Building --------------------------------------------------------------

  _build() {
    this._sharedSeen = sharedScreen(); // what the card last saw (connectedCallback)
    const root = this.attachShadow({ mode: "open" });
    const sheet = sharedSheet();
    if (sheet) root.adoptedStyleSheets = [sheet];
    root.innerHTML = `
      ${sheet ? "" : `<style>${STYLE}${SCENE_STYLE}${activityStyle()}</style>`}${MONO_FILTER}
      <ha-card>
        <div class="head">
          <div><div class="title-row"><img class="emblem" alt=""><div class="title"></div></div>
            <div class="sub"></div>
            <button class="wlink addpet" hidden>${SETUP_COPY.addPet}</button></div>
          <div class="chips">
            <button class="statusbtn" aria-pressed="false">${pixelIcon("icon_status", 24)}<span>Status</span></button>
          </div>
        </div>
        <div class="viewport"><div class="ground"></div>
          <img class="deco left" alt=""><img class="deco right" alt="">
          <div class="track"></div></div>
        <div class="foot">
          <button class="nav prev" aria-label="Previous device">${icon("prev", 20)}</button>
          <div class="dots"></div>
          <button class="nav next" aria-label="Next device">${icon("next", 20)}</button>
        </div>
      </ha-card>`;
    this._card = root.querySelector("ha-card");
    this._syncTheme();
    this._card.classList.toggle("lcd-on", lcdOn());
    // The device-alive director (slice 3B): the server clock for the cues, the device clock for the
    // slides' own timers, and one timer through setTimeout (the card's _tick also calls tick()). Its
    // ledger (director migration plan 1.3) takes the interval and the frame wrappers too, and owns the
    // card-level timers under `this._dirCard`, the card's own scope (never drained by a forget).
    this._dirCard = Object.freeze({ card: true });
    this._director = HATCH_DIRECTOR.create({
      now: serverNow, deviceNow: Date.now, trusted: serverClockKnown,
      canRender: (s) => lcdOn() && this._dirShown(s),
      scopeOf: (s) => s.ids?.["sensor.life_stage"] || "", // the pet: a seen echo is remembered past this element (s2848 B4)
      schedule: (ms, fn) => {
        const timer = setTimeout(fn, ms);
        return () => clearTimeout(timer);
      },
      repeat: (ms, fn) => {
        const timer = setInterval(fn, ms);
        return () => clearInterval(timer);
      },
      frame: (fn) => {
        const id = requestAnimationFrame(fn);
        return () => cancelAnimationFrame(id);
      },
      recipes: HATCH_DEVICE_FX.RECIPES,
    });
    this._card.classList.toggle("mono", monoOn());
    this._card.classList.toggle("bigtext", bigOn());
    // The shell hardware's art: ui/shell_<part>.png, drawn by art/shell-parts/make_parts.py (see REQUEST.md there).
    const ui = (name) => `url("${BASE}/ui/${name}.png?v=${VERSION}")`;
    for (const k of ["screw", "slot", "stripes", "fleck", "glare", "logo", "plate", "battery", "light_on", "light_off"])
      this._card.style.setProperty(`--hw-${k.replace("_", "-")}`, ui(`shell_${k}`));
    this._card.style.setProperty("--hw-bulb", ui("backlight_bulb"));
    this._card.style.setProperty("--glitter", glitterTile());
    for (const [k, v] of printTiles()) this._card.style.setProperty(k, v);
    this._viewport = root.querySelector(".viewport");
    this._track = root.querySelector(".track");
    this._touchSounds = new WeakSet();
    root.addEventListener("click", (e) => this._touchControl(e), true);
    // Once a slide comes to rest, its shell's parts are put back on whole device pixels.
    this._track.addEventListener("transitionend", (e) => {
      const s = this._slides[this._index];
      if (s?.px && (e.target === this._track || e.target === s.el)) this._mould(s);
    });
    this._dots = root.querySelector(".dots");
    root.querySelector(".addpet").addEventListener("click", (e) => {
      this._tapped(e.currentTarget);
      goHA(ADD_PET_PATH);
    });
    root.querySelector(".statusbtn").addEventListener("click", () => {
      const s = this._slides[this._index];
      if (s && !s.deferred && !s.pendingArt) {
        this._tapped(root.querySelector(".statusbtn"));
        this._toggleStatus(s);
      }
    });
    root.querySelector(".prev").addEventListener("click", (e) => {
      this._tapped(e.currentTarget);
      this._go(this._index - 1);
    });
    root.querySelector(".next").addEventListener("click", (e) => {
      this._tapped(e.currentTarget);
      this._go(this._index + 1);
    });
    // Escape also leaves a status opened by its chip or a tap, with the focus still outside it.
    this._card.addEventListener("keydown", (e) => this._statusEscape(this._slides?.[this._index], e));
    let startX = null;
    let startY = 0;
    this._viewport.addEventListener("pointerdown", (e) => {
      startX = e.clientX;
      startY = e.clientY;
    });
    this._viewport.addEventListener("pointerup", (e) => {
      if (startX === null) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      startX = null;
      // A swipe is mostly sideways: a mostly vertical drag is someone reading or selecting (UX fix 2, F6).
      if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
        if (this._slides.length > 1) this._touchChirp(e);
        this._swiped = true;
        this._go(this._index + (dx < 0 ? 1 : -1));
      }
    });
    document.addEventListener("visibilitychange", this._onHidden);
    // iOS locks audio again after a reload until a tap: any tap unlocks it
    // (the end of a touch counts as a gesture there, its start doesn't).
    const unlock = () => {
      if (!soundsOn()) return; // babble needs sounds here too
      try {
        unlockAudio();
      } catch (err) {
        // no WebAudio
      }
    };
    for (const type of ["touchend", "pointerup", "click"]) this._card.addEventListener(type, unlock, true);
    // Someone is watching (gaps-seams 5a): a tap or swipe; the first after a gap starts a look.
    this._card.addEventListener("pointerdown", () => {
      this._swiped = false;
      const now = Date.now();
      if (!this._touchedAt || now - this._touchedAt >= LINK_TOUCHED_MS) this._lookAt = now;
      this._touchedAt = now;
    }, true);
    this._resize = new ResizeObserver(() => this._layout());
    this._resize.observe(this._viewport);
    this._visible = false; // wait for the initial intersection before building the shelf
    this._io = new IntersectionObserver((entries) => {
      this._visible = entries.some((e) => e.isIntersecting);
      this._card.classList.toggle("offscreen", !this._visible); // pauses the loops
      if (!this._visible) this._slides.forEach((x) => this._stopTyping(x));
      if (!this._visible) this._dirPause("offscreen");
      else this._dirView(this._slides[this._index]); // in view: the first view's echo, or just the ambience
      if (this._visible && this._dirty) this._update(); // catch up on what was skipped
    });
    this._io.observe(this._card);
    this._slides = [];
  }

  _touchChirp(e, s = this._slides[this._index]) {
    if (!s || s !== this._slides[this._index] || !e.isTrusted || (e.detail !== 0 && this._swiped) || this._touchSounds.has(e)) return;
    this._touchSounds.add(e);
    this._chirp(s, "touch");
  }

  // Standard controls can stop propagation, replace themselves, or leave the card.
  // The controls with their own feedback and the touch targets without buttons own their cues.
  _touchControl(e) {
    if (!e.isTrusted) return;
    const control = e.target.closest?.("button, a[href], input, select, textarea, [role=button]");
    if (!control || control.matches(':disabled, [aria-disabled="true"], .toy, .pat, .boot, .backlight, .bell.sound, .bell.babble, .yp-balloons')) return;
    const s = this._slides[this._index];
    const slide = control.closest(".slide");
    if (!s || (slide && slide !== s.el)) return; // the adjacent slide tap only brings it forward
    if (s.scene?.stop && s.screen.contains(control) && !s.status.contains(control)) return;
    this._touchChirp(e, s);
  }

  _reserveSlide() {
    const el = document.createElement("div");
    el.className = "slide loading-slide";
    this._track.append(el);
    return { el, deferred: true, pendingArt: true };
  }

  _needsSlide(i, width = this._viewport.clientWidth) {
    // With three pets the infrared visit also reaches across the shelf wrap.
    if (this._slides.length <= 3) return true;
    const slideWidth = Math.min(330, Math.max(1, width - 56));
    return Math.abs(i - this._index) * (slideWidth + 16) < (width + slideWidth) / 2;
  }

  _waitForSlide(s) {
    s.pendingArt = true;
    s.el.classList.add("loading-slide");
    if (s.wait) return;
    const wait = document.createElement("div");
    wait.className = "slide-wait";
    wait.setAttribute("role", "status");
    wait.textContent = "Loading pet…";
    s.el.append(wait);
    s.wait = wait;
  }

  // Escape steps back one page, like the back link (UX fix 2, F4): a sheet or picker to
  // where it came from, every world and finds to the journal, the journal to the status,
  // and the status closes with focus on its chip. The status hears it first, then the card
  // (the focus may still be on the chip or the screen that opened it).
  _statusEscape(s, e) {
    if (e.key !== "Escape" || e.defaultPrevented || !s?.screen?.classList.contains("show-status")) return;
    e.preventDefault();
    if (s.laySheet) {
      s.status.querySelector(".layback")?.click();
      return;
    }
    if (s.nameSheet) { // "keep", whichever control has the focus
      this._nameKeep(s);
      return;
    }
    const back = s.status.querySelector(".sback");
    if (back && (s.settings || s.journal || s.finds || s.everyWorld || s.memoryPage)) {
      back.click(); // back from the picker, the sheet (F8) or a journal page
      return;
    }
    this._toggleStatus(s);
    this._card.querySelector(".statusbtn")?.focus({ preventScroll: true });
  }

  _buildSlide(s = { el: document.createElement("div") }) {
    const slide = s.el;
    slide.classList.add("slide");
    slide.innerHTML = `
      <div class="device" tabindex="-1">
        <div class="roof"><i class="mould"></i></div><div class="crescent"><i class="mould"></i></div><div class="loop"><i class="mould"></i></div><div class="lid"><i class="mould"></i><span></span><span></span><span></span></div>
        <div class="body"><i class="mould"></i>
          <i class="hw screws"></i><i class="hw glare"></i>
          <i class="hw grille left"></i><i class="hw grille right"></i><i class="hw logo"></i><i class="hw emblem"></i><i class="hw battery"></i>
          <i class="hw flecks a"></i><i class="hw flecks b"></i><i class="hw flecks c"></i>
          <img class="trim-top" alt=""><img class="trim-top2" alt="">
          <span class="label"></span>
          <div class="bezel"><i class="hw guts"></i><i class="mould"></i><i class="hw stripes"></i><i class="hw light"></i><i class="hw rim" aria-hidden="true"><b></b><b></b><b></b></i><div class="screen">
            <img class="bg" alt="">
            <img class="project" alt="" style="display: none">
            <div class="awaylabel"></div>
            <button class="wakepill" hidden></button>
            <div class="sitter" hidden aria-hidden="true"><img class="sit-seat" alt=""><img class="sit-img" alt=""><i class="sit-head"></i><i class="sit-body"></i><i class="sit-chair"></i></div>
            <div class="season"></div>
            <img class="poop p0" alt="mess"><img class="poop p1" alt="mess"><img class="poop p2" alt="mess">
            <img class="perch" alt="">
            <img class="ghost" alt="">
            <img class="pet" alt="">
            <div class="drape" hidden><img alt=""></div>
            <img class="prop" alt="">
            <img class="murk" alt="">
            <div class="rain"></div>
            <div class="flash"></div>
            <div class="breeze"><span></span><span></span><span></span></div>
            <div class="lcd"></div>
            <div class="glow"></div>
            <i class="hw glass" aria-hidden="true"><b></b><b></b><b></b><b></b><b></b><b></b><b></b><u class="mark"></u></i>
            <img class="attention" alt="wants attention">
            <div class="bubble"></div>
            <div class="sr" role="status"></div>
            <div class="sr modelive" role="status"></div>
            <button class="pat" type="button" hidden></button>
            <button class="basket" type="button" aria-label="the basket" hidden><img alt=""></button>
            <div class="game" hidden>
              <div class="gpick" role="group" aria-label="Pick a game">${GAMES.map((g) =>
                `<button data-game="${g.key}">${g.label}</button>`).join("")}</div>
              <img class="gprop" alt="" hidden>
              <span class="gnum" aria-live="polite" hidden></span>
              <span class="gscore" aria-live="polite"></span>
            </div>
            <div class="status" tabindex="-1"></div>
            <i class="batt" data-level="1" aria-hidden="true" hidden><b></b><b></b><b></b></i>
            <button class="boot" hidden><span class="logo"><span class="ink">HATCH</span><span class="fill" aria-hidden="true">HATCH</span></span><span class="go">▶ tap to start</span></button>
          </div><div class="mono-grid"></div><button class="request"></button><button class="reqx" hidden></button></div>
          <div class="buttons"></div>
          <img class="trim-corner left" alt=""><img class="trim-corner right" alt="">
        </div>
        <div class="feet"><span><i class="mould"></i></span><span><i class="mould"></i></span></div>
      </div>`;
    const q = (sel) => slide.querySelector(sel);
    Object.assign(s, {
      el: slide, device: q(".device"), label: q(".label"), screen: q(".screen"), bg: q(".bg"), project: q(".project"),
      awaylabel: q(".awaylabel"), wakepill: q(".wakepill"), sitterEl: q(".sitter"), pet: q(".pet"), prop: q(".prop"),
      perch: q(".perch"), drape: q(".drape"), drapeImg: q(".drape img"), ghost: q(".ghost"), monoGrid: q(".mono-grid"), pat: q(".pat"),
      attention: q(".attention"), bubble: q(".bubble"), status: q(".status"),
      poops: [...slide.querySelectorAll(".poop")], murk: q(".murk"), buttons: {}, frame: 0,
      request: q(".request"), reqx: q(".reqx"), gameBox: q(".game"), gameScore: q(".gscore"), gameNum: q(".gnum"),
      propEl: q(".gprop"), live: q(".sr[role=status]"), modeLive: q(".modelive"), seasonBox: q(".season"),
      basket: q(".basket"), glass: q(".glass"), mark: q(".glass .mark"), rim: q(".rim"),
    });
    if (s.deferred) {
      s.deferred = false;
      this._waitForSlide(s);
    }
    // The wake pill (plan take-turns): one tap wakes a resting pet, not the screen's own tap.
    s.wakepill.addEventListener("click", (e) => {
      e.stopPropagation();
      if (s.wakepill.classList.contains("pending")) return; // a call is in flight
      this._tapped(s.wakepill);
      this._wake(s);
    });
    // The glass effect ends with its own clock, the glass's `dir-glass-life` (the director's watchdog is
    // the backstop). The listener filters (F11): `animationend` bubbles, and the layers inside the glass
    // (frost, fog, a drop) and any ambience animation end on their own, so only the glass's own life
    // releases. The token is the one the recipe's start left on the slide, so a stale end does nothing.
    s.glass.addEventListener("animationend", (e) => {
      if (e.target === s.glass && e.animationName === "dir-glass-life" && s.dirEffect) this._director?.release(s, s.dirEffect);
    });
    // The rare glass mark (slice 6) ends on its own clock, `dir-mark-life` on the mark element. It is no lease,
    // so a mark ending releases nothing, and the glass listener above (e.target === s.glass) never hears it.
    s.mark.addEventListener("animationend", (e) => {
      if (e.target === s.mark && e.animationName === "dir-mark-life") this._markEnd(s);
    });
    // The rim cue (3C) ends the same way, on its own layer's clock: the rim's `dir-rim-life` runs as long
    // as the lease, and the lamps inside it are shorter, so their ends (which bubble) do not release it.
    s.rim.addEventListener("animationend", (e) => {
      if (e.target === s.rim && e.animationName === "dir-rim-life" && s.dirEffect) this._director?.release(s, s.dirEffect);
    });
    // The LCD grid: one cell per world art pixel, measured on the screen itself
    // (its width depends on the shell's padding as well as the slide's).
    s.lcdSize = new ResizeObserver(() => this._lcdPitch(s));
    s.lcdSize.observe(s.screen);
    s.lcdSize.observe(q(".body")); // and the shell is cut again when it changes size
    // The backlight: a real button on the shell (each shape has its spot, see
    // _renderSlide). Card only: it lights the screen and nothing else.
    s.backlight = document.createElement("button");
    s.backlight.className = "backlight";
    s.backlight.setAttribute("aria-label", "Backlight");
    s.backlight.title = "Light up the screen";
    s.backlight.addEventListener("click", (e) => {
      if (s !== this._slides[this._index]) return; // a neighbour's: the tap brings it forward
      e.stopPropagation();
      this._backlight(s);
    });
    // Somebody is here: what an activity lost was on the bubble to read (_activityUnsaved).
    for (const type of ["pointerdown", "keydown"]) slide.addEventListener(type, () => { s.unsaved = null; }, true);
    slide.querySelectorAll("img").forEach((img) => {
      const tries = new Map(); // src -> retries so far, so art that is truly missing is let go
      img.addEventListener("load", () => tries.delete(img.getAttribute("src")));
      img.addEventListener("error", () => {
        const src = img.getAttribute("src");
        if (!src) return;
        if (!WARNED.has(src)) {
          WARNED.add(src);
          console.warn("hatch-pet-card: missing sprite", src);
        }
        const n = tries.get(src) || 0;
        if (n >= ART_RETRY_MS.length) return;
        this._later(s, ART_RETRY_MS[n], () => {
          if (img.getAttribute("src") !== src) return; // it shows something else now
          tries.set(src, n + 1);
          img.setAttribute("src", src); // the same address: the browser asks again
        }, { key: "art.retry", target: img });
      });
    });
    // The perch moves where the pet moves (wandering, the game) and grows with it;
    // so does the ghost, a beat behind (see _ghostTrail).
    const PERCH_MOVES = ["wander-l", "wander-r", "go-left", "go-right"];
    new MutationObserver(() => {
      const moved = PERCH_MOVES.some((c) => s.ghost.classList.contains(c) !== s.pet.classList.contains(c));
      for (const c of PERCH_MOVES) {
        s.perch.classList.toggle(c, s.pet.classList.contains(c));
        s.ghost.classList.toggle(c, s.pet.classList.contains(c));
        s.pat.classList.toggle(c, s.pet.classList.contains(c));
      }
      s.ghost.classList.toggle("look", s.pet.classList.contains("look")); // a turned wander's trace is turned
      s.perch.style.scale = s.ghost.style.scale = s.pat.style.scale = s.pet.style.scale;
      s.screen.style.setProperty("--k", s.pet.style.scale || 1); // go-left / go-right stop at the edge
      if (moved) this._ghostTrail(s);
      this._drapeMirror(s);
      if (s.wrap) this._drapeMirror(s, s.wrap.el);
    }).observe(s.pet, { attributes: true, attributeFilter: ["class", "style"] });
    // What the pet says to someone (a refusal, a game's result, a moment) is read
    // out by screen readers; its idle chatter isn't. Only the pet on show.
    new MutationObserver(() => {
      if (s.plain !== undefined && s.bubble.textContent === s.plain) return; // _speak announced it
      const text = spoken(s.bubble.textContent);
      if (s.sayUntil && s === this._slides[this._index] && text && s.live.textContent !== text) {
        s.live.textContent = text;
      }
    }).observe(s.bubble, { childList: true, characterData: true, subtree: true });
    // A pat (PR 3b): a tap on the pet itself, card only. A tap beside it still opens the status.
    s.pat.addEventListener("click", (e) => {
      if (!this._patOn(s)) return;
      const before = lastChirp;
      this._pat(s, e);
      if (before === lastChirp) this._touchChirp(e, s);
    });
    // The basket (visitors v2 §3): its own button, never a pat, never the status.
    s.basket.addEventListener("click", (e) => this._basketTap(s, e));
    // The CSS hides it at once for a game, a question or the status; if it had focus,
    // that goes to the Status button rather than to the page.
    s.pat.addEventListener("focusout", (e) => {
      if (!e.relatedTarget && !this._patOn(s)) this._card?.querySelector(".statusbtn")?.focus();
    });
    // Taps on the game mustn't reach the screen behind (which opens the status).
    s.gameBox.addEventListener("click", (e) => e.stopPropagation());
    // Escape is the device's (shell modes 3.5): the focus may be on a swapped cap, outside the game box.
    // A shell mode that takes Escape runs its exit slot; else a game (the picker too) quits as ever. The
    // status sheet keeps its own Escape (its handler runs first and marks the key as used).
    s.device.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || s.screen.classList.contains("show-status")) return;
      if (this._modeEscape(s)) e.preventDefault();
      else if (s.game) this._quitGame(s, this._quitLine(s));
    });
    // The mode's keys (slice 4B). The device is focusable (tabindex -1, no outline) so a tap on the screen
    // or the board's background keeps the focus inside the card, where this listener is; a key is only
    // handled while the focus is in the card (a sibling input in the dashboard never reaches it).
    s.device.addEventListener("keydown", (e) => {
      if (this._modeKey(s, e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    // The settings sheet and its picker keep the player's place (UX fix 1, F1/F2): a tap
    // that misses a button (a label, a gap, a note) must not fall through to the screen's
    // "tap = Status". The Status chip, "‹ settings" and Escape are the ways out.
    // The journal, finds and every-world pages are deeper pages and keep it the same way
    // (UX fix 2, F1): a tap on a tile or a heading is not a tap on the screen.
    s.status.addEventListener("click", (e) => {
      if (s.settings || s.journal || s.finds || s.everyWorld || s.memoryPage || s.nameSheet || s.laySheet) e.stopPropagation();
    });
    s.status.addEventListener("keydown", (e) => this._statusEscape(s, e));
    q(".gpick").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-game]");
      if (b) {
        this._tapped(b, s);
        this._pickGame(s, b.dataset.game);
      }
    });
    s.request.addEventListener("click", () => {
      const key = s.request.dataset.key;
      if (!key) return;
      if (key === "lay_egg") {
        this._tapped(s.request, s);
        this._openLay(s);
        return;
      }
      this._press(s, key);
    });
    // The lay chip's ✕ (owner, 2026-12-04): "not now" without opening the sheet, so nobody has to
    // tap "lay an egg?" to find the way out. The chip goes for good; Status keeps the way in.
    s.reqx.setAttribute("aria-label", SETUP_COPY.layLaterAria);
    s.reqx.addEventListener("click", () => {
      if (s.reqx.hidden || s.request.dataset.key !== "lay_egg") return;
      this._tapped(s.reqx, s);
      this._layLaterSet(s);
      this._speak(s, SETUP_COPY.layLaterSaid);
      this._card.querySelector(".statusbtn")?.focus({ preventScroll: true });
    });
    // The boot screen takes the tap (a button, so a key works too) and nothing under it.
    s.batt = q(".batt");
    s.boot = q(".boot");
    s.boot.hidden = !this._booting;
    s.boot.addEventListener("click", (e) => {
      e.stopPropagation();
      this._bootEnd(true);
    });
    // A tap on the screen is a shortcut for the Status button; it holds buttons of its
    // own (the game, the bell, the journal), so it isn't a button itself.
    s.screen.addEventListener("click", (e) => {
      // A game on show keeps its screen: a stray tap must not end it unseen (the
      // Status button still does, on purpose).
      // The picker has no close button (shell modes slice 3): a tap on the screen outside its list closes it.
      // A swipe is not a tap. A game that has started keeps its screen.
      if (s.game?.picking) {
        if (!this._swiped) {
          this._touchChirp(e, s);
          this._endGame(s, null);
        }
        return;
      }
      if (this._owned(s)) return;
      // A tap on a visit in progress is a pat on the host, not the Status button: it
      // would end the hello (UX8 F1).
      if (s.linking) {
        if (!this._swiped) {
          this._touchChirp(e, s);
          this._perk(s);
        }
        return;
      }
      // A question's chips take no stray tap (F3); a tap right after an answer is its
      // double tap, not the Status button (F2), so the pet's reply is seen.
      if (this._questionOn(s) || Date.now() - (s.answeredAt || 0) < CONFIRM_GAP_MS) return;
      if (!this._swiped) {
        this._touchChirp(e, s);
        this._tapped(this._card.querySelector(".statusbtn"));
        this._toggleStatus(s);
      }
    });
    // The device beside the current one is inert; tapping it brings it forward.
    slide.addEventListener("click", (e) => {
      const i = this._slides.indexOf(s);
      if (i !== this._index && !this._swiped) {
        this._touchChirp(e);
        this._go(i);
      }
    });
    // The eight round buttons. Each has one click handler, the shell mode router (_modeClick): at rest
    // it runs the care tap below, in a mode the slot's act. What a button shows (icon, caption, label,
    // disabled, wanted) is written by _paintCaps only (card-mode.js), first here with the rest state.
    const box = q(".buttons");
    s.careTaps = [];
    for (const action of ACTIONS) {
      const b = document.createElement("button");
      b.className = "toy";
      b.dataset.action = action.key; // the cap's rebound curve (style.js)
      b.innerHTML = `<span class="cap"></span><span class="caption"><span></span></span>`;
      s.careTaps.push(() => (action.key === "play" ? this._startGame(s, b) : this._press(s, action.key)));
      box.append(b);
      s.buttons[action.key] = b;
    }
    const lights = document.createElement("button");
    lights.className = "toy";
    lights.dataset.action = "lights";
    lights.innerHTML = `<span class="cap"></span><span class="caption lbl"><span></span></span>`;
    s.careTaps.push(() => this._toggleLights(s));
    box.append(lights);
    s.buttons.lights = lights;
    this._modeButtons(s).forEach((b, i) => b.addEventListener("click", (e) => {
      const enabled = !b.matches(':disabled, [aria-disabled="true"]');
      const before = lastChirp;
      this._modeClick(s, i);
      if (enabled && before === lastChirp) this._touchChirp(e, s);
    }));
    this._paintCaps(s, this._careRest());
    if (!slide.parentNode) this._track.append(slide);
    if (this._booting) s.boot.hidden = false;
    return s;
  }

  // --- Low battery after an HA restart ---------------------------------------

  // The channel's house view carries the server's last power-on (`at`), or
  // nothing (no news: the stored marker is never cleared). Compared with this
  // browser's marker for the pet in one synchronous step, so of two slides or
  // tabs only one finds it new. A browser with no marker only stores it.
  _powerNews(s) {
    const at = s.house?.powered_on?.at;
    const t = Date.parse(at);
    const device = s.ids?.device;
    if (!at || Number.isNaN(t) || !device) return;
    let seen = null;
    try {
      seen = localStorage.getItem(POWER_KEY + device);
      if (seen !== null && t <= Date.parse(seen)) return;
      localStorage.setItem(POWER_KEY + device, at);
    } catch (err) {
      return; // no storage: no gag
    }
    if (seen === null || serverNow() - t >= POWER_FRESH_MS) return;
    s.powerPending = at;
  }

  // Once the pet on show is awake and free, the gag plays; an asleep pet waits
  // (at most POWER_DEFER_MS from the boot). A call or a game cuts it short.
  _powerTick(s, holdBirthday = false) {
    if (s.power && (s.asleep || s.calling || this._owned(s))) this._powerEnd(s, true);
    if (!s.powerPending || s.power) return;
    if (serverNow() - Date.parse(s.powerPending) >= POWER_DEFER_MS) {
      s.powerPending = null;
      return;
    }
    const birthdayOnScreen = s.sayUntil > Date.now() &&
      (s.sayEntry?.type === "birthday" || (s.sayEntry?.opts?.birthday && this._yourPartyOn(s)));
    if (holdBirthday || birthdayOnScreen || this._booting || s.asleep || s.calling ||
        this._owned(s) || s.scene || s.linking || !s.species ||
        this._eggMinutes(this._state(s, "sensor.life_stage")) !== null ||
        s.screen.classList.contains("show-status") || !this._visible || document.hidden) return;
    s.powerPending = null;
    this._powerGag(s);
  }

  _powerGag(s) {
    const isCalm = calm();
    const at = (ms, fn) => this._later(s, ms, fn, { group: "power" });
    s.power = {};
    this._patSync(s, true); // no pat over the gag
    const level = (n, blink) => {
      s.batt.dataset.level = String(n);
      s.batt.classList.toggle("blink", blink && !isCalm);
    };
    const sp = s.species;
    if (sp?.moods?.includes("sleepy") && s.drawn) {
      s.poseFrames = [];
      for (let i = 1; i <= (sp.frames || 1); i++) s.poseFrames.push(`${s.drawn}_sleepy_${i}`);
      s.poseUntil = Date.now() + 2200;
      this._show(s, s.pet, s.poseFrames[0]);
    }
    level(1, true);
    s.batt.hidden = false;
    if (!isCalm) {
      for (const t of [0, 160]) {
        at(t, () => s.screen.classList.add("blank"));
        at(t + 80, () => s.screen.classList.remove("blank"));
      }
    }
    at(0, () => this._speak(s, pick(POWER_LINES.low), 2000));
    at(2200, () => {
      if (s.calling || this._owned(s) || s.asleep) return this._powerEnd(s, true);
      s.poseUntil = 0;
      if (!isCalm) level(3, false);
      this._speak(s, pick(POWER_LINES.back), 1800);
      this._animate(s, s.pet, "perk", 320);
    });
    at(4200, () => this._powerEnd(s, false));
  }

  // The gag over, or cut short: the battery goes, and so do lines not yet said.
  _powerEnd(s, abort = true) {
    if (!s.power) return;
    s.power = null;
    this._patSync(s);
    this._stop(s, { group: "power" });
    s.screen.classList.remove("blank");
    s.batt.hidden = true;
    s.poseUntil = 0;
    if (abort) { // cut short: the line in the bubble goes; a finished gag leaves its last line to run out
      this._stopTyping(s);
      s.sayUntil = 0;
    }
  }

  // --- Power-on --------------------------------------------------------------

  _bootStart() {
    this._booting = true;
    this._card.classList.add("booting");
    this._slides.forEach((x) => { if (x.boot) x.boot.hidden = false; });
    this._later(this._dirCard, BOOT_WAIT_MS, () => this._bootEnd(false), { key: "boot.wait" }); // card scope: no detach drains it
  }

  // A tap ends it with the beep (if this browser has sounds on and the pet may
  // make one); no tap for BOOT_WAIT_MS ends it silently. The logo fills in, then
  // the screen cuts to the pet.
  _bootEnd(tapped) {
    if (!this._booting || this._bootEnding) return;
    this._bootEnding = true;
    this._stop(this._dirCard, { key: "boot.wait" });
    if (tapped) {
      try {
        if (soundsOn()) unlockAudio(); // sounds off here: no AudioContext at all
      } catch (err) {
        // no WebAudio
      }
      this._chirp(this._slides[this._index], "boot");
    }
    const finish = () => {
      this._booting = false;
      this._bootEnding = false;
      this._card.classList.remove("booting");
      this._dirView(this._slides[this._index]); // the power-on screen was the only thing in the way
      this._slides.forEach((x) => {
        if (!x.boot) return;
        x.boot.hidden = true;
        x.boot.classList.remove("filling");
      });
      // The channel's moments that came in meanwhile, said now.
      this._slides.forEach((x) => {
        const held = x.bootMoments || [];
        x.bootMoments = [];
        if (!x.deferred && !x.pendingArt) held.forEach((m) => this._liveMoment(x, m));
      });
    };
    if (calm()) {
      finish();
      return;
    }
    this._slides.forEach((x) => x.boot?.classList.add("filling"));
    this._later(this._dirCard, BOOT_FILL_MS, finish); // unkeyed, card scope: it fires through a disconnect
  }

  // --- Updating --------------------------------------------------------------

  async _update() {
    if (!this._hass || !this._config) return;
    if (!this.shadowRoot) this._build();
    const devices = this._devices();
    const sig = JSON.stringify(devices.map((ids) => Object.keys(ids).map((k) =>
      k === "device"
        ? [ids[k], this._hass.devices?.[ids[k]]?.name_by_user, this._hass.devices?.[ids[k]]?.name]
        : this._hass.states[ids[k]]?.last_updated))) +
      (this._hass.states["sun.sun"]?.state || "");
    if (sig === this._sig) return;
    if (this._visible === false) {
      this._dirty = true; // scrolled away: draw when it's back (the observer calls)
      return;
    }
    this._dirty = false;
    this._sig = sig;
    for (const s of this._slides) if (s.game?.picking) this._hopRowRefresh(s); // another screen settled Hop

    if (!devices.length) {
      const configured = this._hasPetFilter();
      // No pets yet: the first world's toy, empty, with an egg's silhouette on its screen (F5).
      const keep = !configured && this._slides.length === 1 && this._slides[0].empty;
      if (!keep) while (this._slides.length) this._dropSlide(this._slides.pop());
      this._card.classList.add("single");
      this._card.querySelector(".chips").style.display = "none";
      this._card.querySelector(".title").textContent = configured ? "Pet not found" : "No pets yet";
      // Plain card text, not the pet's voice (F6): who can add a pet, and no "entities".
      this._card.querySelector(".head .sub").textContent = configured
        ? this._goneText()
        : this._hass.user?.is_admin === false
          ? "Ask whoever runs Home Assistant to add a pet."
          : "Add the Hatch at Home integration to hatch one.";
      // An admin with nothing configured gets a way to the add-integration dialog (S4, N19).
      this._card.querySelector(".addpet").hidden = configured || this._hass.user?.is_admin !== true;
      if (configured) {
        this._emptyToken = null;
      } else if (keep) {
        this._renderSlide(this._slides[0]);
        this._renderShelf();
      } else {
        this._emptyDevice();
      }
      return;
    }
    this._emptyToken = null;
    this._card.querySelector(".addpet").hidden = true;
    if (this._slides[0]?.empty) this._dropSlide(this._slides.pop()); // a pet moved in
    let worlds;
    if (!this._slides.length) this._waiting("Hatch at Home"); // worlds.json pending: not a blank card (F11)
    try {
      worlds = await loadJson("worlds.json");
    } catch (err) {
      this._sig = null; // try again on the next update
      this._waiting("Hatch at Home");
      return;
    }
    if (this._sig !== sig) return; // a newer update has different pets or states
    if (this._visible === false) {
      this._sig = null;
      this._dirty = true;
      return;
    }
    this._worlds = worlds; // every world's (a find, its art and lines, is its own world's)
    // Every pet is still reloading and none has shown yet: its world is unknown, so no slide
    // is drawn (not the first world's) until the stage has one. The card keeps its title.
    if (devices.every((d, i) => !this._slides[i]?.world &&
        stageGone(this._hass.states, d["sensor.life_stage"]))) {
      this._waiting("Hatch at Home");
      return;
    }
    this._card.querySelector(".chips").style.display = "";
    while (this._slides.length < devices.length) this._slides.push(this._reserveSlide());
    // A pet that left takes its own slide with it, so the pet on show stays, and the page open on it.
    const here = new Set(devices.map((d) => d.device));
    const shown = this._slides[this._index];
    for (let i = this._slides.length - 1; i >= 0 && this._slides.length > devices.length; i--) {
      if (here.has(this._slides[i].ids?.device)) continue;
      this._dropSlide(this._slides.splice(i, 1)[0]);
      if (i < this._index) this._index--;
    }
    while (this._slides.length > devices.length) this._dropSlide(this._slides.pop());
    if (!this._bootChecked) {
      this._bootChecked = true;
      if (claimBoot()) this._bootStart();
    }
    if (!this._shelfRestored) { // the pet that was on show before a reload (UX fix 2, F8)
      this._shelfRestored = true;
      this._openFrom = Date.now();
      // The pet this person opens on (favourite §5.3) beats the shelf, unless they swiped in this
      // browser session (a view switch brings the card back where they were; FM, audit s2748).
      // A tap on a pet's own notification beats both (openParamTake): that pet, this once.
      const asked = openParamTake(devices.map((d) => d.device));
      const open = asked || (shelfSwiped(devices) ? null : openOnRead(this._openKey()));
      let at = open ? devices.findIndex((d) => d.device === open) : -1;
      this._openedOn = at >= 0;
      if (asked) this._userMoved = true; // the favourite's late move (_openOnSync) doesn't take it away
      if (at < 0) at = devices.findIndex((d) => d.device === shelfRead(devices));
      if (at > 0) this._index = at;
    }
    this._index = Math.min(this._index, devices.length - 1);
    if (this._slides[this._index] !== shown) this._dirView(this._slides[this._index]); // its neighbour comes forward
    this._shelfDevices = devices.map((d) => d.device);
    this._openParam(); // a pet that came onto the shelf late (the first build took it above)
    const width = this._viewport.clientWidth;

    for (let i = 0; i < devices.length; i++) {
      const s = this._slides[i];
      if (s.ids && s.ids.device !== devices[i].device) {
        this._forget(s); // another pet now
        s.worldKey = null;
        s.species = s.speciesId = s.speciesRequest = null;
        if (!s.deferred) this._waitForSlide(s);
      }
      s.ids = devices[i];
      this._subscribe(s); // its private channel (once: a no-op after that)
      const stage = this._state(s, "sensor.life_stage");
      s.reloading = GONE_STATES.has(stage?.state) || !!s.ids["sensor.life_stage"] && !stage; // reloading or restarting: no attributes (UX fix 4, F1)
      // A state with no world keeps the slide's last one (a reload must not move the pet home).
      s.worldKey = worlds[stage?.attributes.world] ? stage.attributes.world : (s.worldKey || Object.keys(worlds)[0]);
      s.world = worlds[s.worldKey];
      if (s.deferred && this._needsSlide(i, width)) this._buildSlide(s);
      if (s.deferred) continue;
      const roster = stage?.attributes.roster || [];
      // An egg is always drawn as its world's egg (the first species on the roster).
      const speciesId = (stage?.state === "egg" && roster[0]) || stage?.attributes.species || roster[0];
      if (speciesId && speciesId !== s.speciesId) {
        s.speciesId = speciesId;
        s.species = null;
        const request = s.speciesRequest = {};
        loadJson(`sprites/${speciesId}/species.json`).then((data) => {
          if (s.speciesRequest !== request) return; // the slide moved on while this loaded
          s.species = data;
          this._sig = null;
          this._update();
        }).catch(() => {
          console.warn(`hatch-pet-card: missing sprites for ${speciesId}`); // the console, not the bubble (F11)
          if (s.speciesRequest === request) s.speciesId = null; // try again on the next update
        });
      }
      // Only a slide whose own pet (or the sun) changed is drawn again.
      const own = Object.values(devices[i]).map((id) => this._hass.states[id]?.last_updated).join() +
        `|${this._hass.states["sun.sun"]?.state}|${s.species ? s.speciesId : ""}|${this._epoch || 0}` +
        `|${this._hass.devices?.[devices[i].device]?.name_by_user}|${this._hass.devices?.[devices[i].device]?.name}`;
      if (s.species && own !== s.drawnSig) {
        s.drawnSig = own;
        try {
          this._renderSlide(s);
          if (s.pendingArt && !s.reloading) {
            s.pendingArt = false;
            s.el.classList.remove("loading-slide");
            s.wait?.remove();
            s.wait = null;
            this._dirView(s);
          }
        } catch (err) {
          console.error("hatch-pet-card: could not draw", s.speciesId, err);
        }
      }
    }
    this._card.classList.toggle("single", devices.length < 2);
    this._renderShelf();
    this._newNeighbour(devices);
  }

  // A pet that moved in while this browser wasn't looking, or while the card was open (UX fix 4, F4):
  // the pet on show says so once. The devices this browser has seen on a shelf are kept
  // (the first time ever is only noted, so a new browser doesn't announce every pet). Only a
  // newcomer still in its egg counts, and never to itself.
  _newNeighbour(devices) {
    let known = null;
    try {
      known = JSON.parse(localStorage.getItem(KNOWN_KEY) || "null");
    } catch (err) {
      return; // no storage: nothing to compare with
    }
    const ids = devices.map((d) => d.device);
    const fresh = Array.isArray(known) ? ids.filter((id) => !known.includes(id)) : [];
    if (fresh.length || !Array.isArray(known)) {
      try {
        localStorage.setItem(KNOWN_KEY, JSON.stringify([...new Set([...(known || []), ...ids])].slice(-60)));
      } catch (err) {
        return;
      }
    }
    const on = this._slides[this._index];
    const eggs = fresh.some((id) => id !== on?.ids?.device &&
      this._hass.states[devices[ids.indexOf(id)]["sensor.life_stage"]]?.state === "egg");
    if (eggs && on && !on.reloading) this._queue(on, NEIGHBOUR_LINE, 4500, { type: "neighbour" }); // kept: said when the pet is free
  }

  // The empty card's toy: the first world's own shell and room with its first creature's egg
  // drawn as a flat silhouette (the journal's "???" look), no buttons, nothing moving. It takes no
  // taps. It is drawn when its art has loaded, unless a pet has moved in or the card has changed.
  async _emptyDevice() {
    const token = (this._emptyToken = {});
    let world;
    let worldKey;
    let species;
    let id;
    try {
      const worlds = await loadJson("worlds.json");
      worldKey = Object.keys(worlds)[0];
      world = worlds[worldKey];
      id = world.roster[0];
      species = await loadJson(`sprites/${id}/species.json`);
    } catch (err) {
      return; // the title and text stand alone
    }
    if (this._emptyToken !== token || this._slides.length) return;
    const s = this._buildSlide();
    s.empty = true;
    s.world = world;
    s.worldKey = worldKey;
    s.species = species;
    s.speciesId = id;
    s.el.classList.add("empty");
    this._slides.push(s);
    this._index = 0;
    this._renderSlide(s);
    this._renderShelf();
  }

  // Nothing to draw yet (worlds.json pending or failed, every pet reloading): the card's
  // title and no pet. With a pet on show it is left alone.
  // The card before any pet is drawn (worlds.json on its way or failing while Home Assistant starts, every
  // pet reloading): its title and a line saying what it waits for, not a bare title (UX audit 2026-12-23, U23).
  // Plain card text, not the pet's voice.
  _waiting(title) {
    if (this._slides.length) return;
    this._card.classList.add("single");
    this._card.querySelector(".chips").style.display = "none";
    this._card.querySelector(".title").textContent = title;
    const state = this._hass?.config?.state;
    this._card.querySelector(".head .sub").textContent = state && state !== "RUNNING"
      ? "Home Assistant is starting. One moment." : "Loading your pets. One moment.";
    this._card.querySelector(".addpet").hidden = true;
  }

  // "Pet not found": the pets this card was set to show are gone. Who can put that right depends on the
  // login: most household members cannot edit a dashboard (UX audit 2026-12-23, U17).
  _goneText() {
    return `The pets this card shows aren't here any more. ${this._hass.user?.is_admin === false
      ? "Ask whoever runs Home Assistant to pick them again." : "Edit the card to pick them again."}`;
  }

  // Draw again now, though nothing in HA changed: one slide, or all of them.
  _redraw(s = null) {
    if (s) s.drawnSig = null;
    else this._epoch = (this._epoch || 0) + 1;
    this._sig = null;
    this._update();
  }

  _dropSlide(s) {
    s.speciesRequest = null;
    this._forget(s); // its game, timers, photos and dialog go with it
    s.unsub?.();
    s.unsub = null;
    s.lcdSize?.disconnect();
    s.cueMade?.disconnect();
    s.cueSize?.disconnect(); // the status box's scroll mark (card-status)
    s.el.remove();
  }

  // A slide that now shows another pet starts fresh: nothing of the last
  // pet's (a game, an armed "sure?", the moments already seen) carries over.
  _forget(s) {
    if (s.together) this._togetherDrop(s);
    // The last pet's own state, as a fresh slide has it (review 2026-12-19): its Hop row and board
    // (hopSeen), its evening beat and trick, its memory option. stageSeen, wasAsleep and moodState go
    // back to undefined, "not seen yet" to their readers: no grow-up flip, no settle, an excited pet
    // settled at once (tests/js/forget_pet_state.test.js).
    s.hopSeen = s.followEve = s.followRetry = s.trickSaid = s.followTrick = s.missed = undefined;
    s.stageSeen = s.wasAsleep = s.moodState = s.memoryAllowed = undefined;
    if (s.deferred) {
      this._director?.detach(s);
      this._unsubscribe(s);
      this._resetChannel(s);
      s.dirRecent = null;
      return;
    }
    if (s.game) this._endGame(s, null);
    this._modeExit(s, "forget"); // a shell mode too (a no-op once the game's end has left it)
    this._sceneEnd(s, { quiet: true });
    s.sceneOwes = s.sceneFade = null;
    // The last pet's blanket: a landing timer must not draw it on this one, and a stale want must not
    // make a pet already tucked fall in on first sight.
    this._drapeStop(s);
    this._drapeHide(s);
    s.wasDrape = undefined;
    s.wrapMood = null;
    if (s.wrap) this._wrapClear(s);
    this._powerEnd(s);
    s.powerPending = null;
    this._stopTyping(s);
    this._sitterReset(s); // another pet's sitter: no beat carries over
    s.sit = null;
    s.voicedAt = 0;
    s.confirm = null; // the "confirm" lapse goes with the slide's ledger (detach, below)
    s.lastMoment = s.lastLogAt = undefined;
    s.greeted = false;
    s.excitedSince = 0;
    s.wasCalling = undefined; // a call already on doesn't chirp
    s.journal = false;
    s.finds = false;
    s.everyWorld = false;
    this._memoryPageClose(s, false); // memory plan M3a, path 3: another pet on the slide
    s.settings = false;
    s.settingsChanged = null;
    if (s.laySheet || s.nameSheet) { // another pet's slide: its lay sheet and name sheet go (S2, S3)
      s.laySheet = false;
      s.nameSheet = false;
      s.screen.classList.remove("show-status");
      s.statusOpen = false;
    }
    // Device-alive: another pet's glass, ring and first view are not this one's (the house view that
    // follows sets the ambient state again).
    this._seasonVisitEnd(s); // closer (3.14, R50): clears s.seasonVisit, takes the flyer away; before detach
    this._visitorEnd(s); // closer (3.14, R85, R14): the only code that clears s.visitor, flairUntil and visitUntil; before detach
    if (this._link && (this._link.host === s || this._link.guest === s)) this._linkEnd(); // closer (R29-R33; owner 2026-11-07): a link on this pet ends before detach, not up to 7 s later on the new one
    this._director?.detach(s);
    s.dirViewed = false;
    s.dirRecent = null;
    s.dirEffect = 0;
    s.glass?.classList.remove(...HATCH_DEVICE_FX.CLASSES_BY_LAYER.ambient, ...HATCH_DEVICE_FX.CLASSES);
    this._markEnd(s, true); // the rare glass mark, its counter and its first view are not this pet's
    s.rim?.classList.remove(...HATCH_DEVICE_FX.RIM_CLASSES, ...HATCH_DEVICE_FX.CLASSES_BY_LAYER.rimAmbient);
    this._layDrop(s); // a lay waited for belongs to the last pet
    this._clearNameTimers(s);
    s.nameFrom = null;
    s.nameBusy = false;
    this._closePicker(s);
    this._shellSettled(s);
    s.statusHtml = null;
    s.drawnSig = null;
    // The last pet's private lines and question aren't this one's.
    this._clearAsk(s);
    s.queue = [];
    this._revealEnd(s);
    s.collecting = false; // a reply on its way is the last pet's: dropped
    s.visitedAt = 0;
    s.lookedFirst = false;
    s.openingDue = null;
    s.slowAt = 0; // daily-variety 4: the last pet's slow surface and weather compare are not this one's
    s.slowDue = null;
    s.glassDue = false;
    s.giftAgain = false;
    s.wishDay = null;
    this._dropPhotos(s);
    this._dropGift(s);
    this._dropFinds(s);
    // breezy, lit, flair and status.note (keyed holds on the ledger) went with detach above; tests/js/forget_drain.test.js
    // The last pet's channel: nothing of it may open this one's first look
    // (its bond, its nickname, a wish aimed at the viewer). The server clock's
    // offset is the page's, not the pet's, so it stays.
    this._unsubscribe(s);
    this._resetChannel(s);
  }

  // What a slide knows from its channel, forgotten (a new pet, or a shared
  // screen asking again).
  _resetChannel(s) {
    s.mine = null;
    s.bdayReply = null;
    s.bdayReplyRequest = null;
    s.birthdayRequest = null;
    s.birthdayRetry = null;
    s.birthdayHold = null;
    s.birthdayShown = null;
    s.birthdayAck = null;
    s.birthdayLegacy = false;
    s.house = null;
    s.subscribed = false;
    s.subscribeFailed = false;
    s.channelMomentKeys = null;
    s.channelSkippedThrough = 0;
    s.privateMoments = [];
    s.bootMoments = [];
    s.retries = 0;
    s.gone = false;
  }

  // Turning on "shared screen", here or in another card or tab: everything
  // personal on every slide goes, including a line still being typed out.
  _goShared() {
    this._sharedSeen = true;
    for (const slide of this._slides || []) {
      slide.mine = null;
      slide.bootMoments = []; // a held moment may be personal
      if (slide.deferred) {
        this._subscribe(slide, true);
        continue;
      }
      this._clearAsk(slide);
      slide.queue = [];
      this._dropPhotos(slide);
      this._dropGift(slide); // a take on its way is dropped unsaid; the pop goes
      this._dropFinds(slide); // the ♥ is the viewer's own: gone with the page
      this._stopTyping(slide); // writes the whole line in, so it's cleared after
      slide.bubble.textContent = "";
      slide.plain = undefined;
      slide.sayUntil = 0; // the next tick says the mood's line, which names nobody
      slide.live.textContent = "";
      slide.screen.querySelector(".bondhearts")?.remove();
      slide.screen.querySelector(".linkhearts")?.remove(); // a visit's, mid-way
      slide.screen.querySelector(".carehearts")?.remove();
      if (slide.laySheet) this._closeLay(slide); // the shared-screen switch closes the lay sheet (S2)
      if (slide.nameSheet) this._closeName(slide); // and the name sheet (S3)
      slide.journal = false;
      slide.finds = false; // the settings sheet stays, without its personal rows
      slide.everyWorld = false;
      this._memoryPageClose(slide, false); // the memory page is personal (M3a, path 2)
      this._closePicker(slide); // and without the picker (read-only here)
      this._cancelErase(slide);
      slide.confirm = null; // an armed "forget" is a personal row
      slide.status.innerHTML = ""; // drawn again, without its personal rows
      slide.statusHtml = null;
      slide.drawnSig = null;
      this._subscribe(slide, true);
    }
    this._redraw();
  }

  // Personal again: the status screens, and the channel asked again for the
  // viewer's own view (nothing else waits to come back).
  _goPersonal() {
    this._sharedSeen = false;
    for (const slide of this._slides || []) {
      if (slide.deferred) {
        this._subscribe(slide, true);
        continue;
      }
      if (slide.laySheet) this._closeLay(slide);
      if (slide.nameSheet) this._closeName(slide);
      this._dropFinds(slide); // the shared screen's page, read again with the viewer's own ♥
      if (slide.finds) this._loadFinds(slide);
      slide.statusHtml = null;
      slide.drawnSig = null;
      this._subscribe(slide, true);
    }
    this._redraw();
  }

  _onSharedEvent = (e) => {
    if (e.detail?.from === this) return; // the card that was tapped already did
    if (e.detail?.on) this._goShared();
    else this._goPersonal();
  };

  _onSharedStorage = (e) => {
    if (e.key !== SHARED_KEY) return;
    if (sharedScreen()) this._goShared();
    else this._goPersonal();
  };

  // The app opened a pet's notification while this card was up (HA's location-changed):
  // show that pet. Or a late pet on the shelf was the one asked for (_build).
  _onLocation = () => this._openParam();

  _openParam() {
    const asked = this._shelfDevices?.length && openParamTake(this._shelfDevices);
    if (!asked) return;
    const i = this._shelfDevices.indexOf(asked);
    if (i >= 0 && i !== this._index && this._slides?.[i]) this._go(i);
    else this._userMoved = true;
  }

  _onMono = () => {
    this._card?.classList.toggle("mono", monoOn());
    this._card?.classList.toggle("bigtext", bigOn());
    this._slides?.forEach((x) => { // an open sheet's row text and aria-pressed stay true
      if (x.screen?.classList.contains("show-status") && !x.picker) this._renderStatus(x, this._state(x, "sensor.last_care")?.attributes.log || []);
    });
  };

  _onMonoStorage = (e) => {
    if (e.key === MONO_KEY || e.key === BIG_KEY || e.key === null) this._onMono(); // null: storage cleared
  };

  // Take an open question off the screen (a game, another pet on this slide).
  _clearAsk(s) {
    // The typed step ends with its box (UX second pass 2026-12-23, V6): Play took the field away and
    // left the step waiting, so its "yes" went up to a minute later and "what is it?" stayed up.
    if (s.textStep) this._askTextEnd(s);
    s.screen?.querySelector(".askday")?.remove();
    this._stop(s, { key: "ask" });
    s.asking = false;
    if (s.queue) s.queue = s.queue.filter((q) => !q.ask); // a question only (a birthday line stays)
  }

  _state(s, key) {
    const held = s.scene?.held; // a care scene shows the pet as it was at the tap
    return held && key in held ? held[key] : this._live(s, key);
  }

  // This pet's own character (the life_stage sensor's `character`, model.character_for): its
  // voice and pace against its kind's, how often its idle moves come, how late it notices the
  // house and how often it lets a quiet moment pass, its quirk and how it talks. Missing or out
  // of range (an older server, the bench): the plain pet of its kind, so nothing changes.
  // card-check pins the plain one (window.__hatchPlainCharacter): a fresh dev pet's is new each run.
  _character(s) {
    const c = globalThis.__hatchPlainCharacter ? null : this._state(s, "sensor.life_stage")?.attributes?.character;
    const num = (v, lo, hi, plain) => (typeof v === "number" && v >= lo && v <= hi ? v : plain);
    const word = (v) => (typeof v === "string" && /^[a-z_]{1,24}$/.test(v) ? v : null);
    return {
      voiceSemitones: num(c?.voice_semitones, -3, 3, 0),
      talkPace: num(c?.talk_pace, 0.8, 1.25, 1),
      idlePace: num(c?.idle_pace, 0.8, 1.25, 1),
      noticeSeconds: num(c?.notice_seconds, 0, 120, 0),
      quirk: word(c?.quirk),
      style: word(c?.style) || "plain",
      shrug: num(c?.shrug, 0, 0.5, 0),
      spot: num(c?.spot, -1, 1, 0), // caught in the act (_caught): its favourite place
      pastime: word(c?.pastime), // one _caught knows (CAUGHT_PASTIMES), or nothing happens
      greeting: word(c?.greeting),
    };
  }

  // The sitter's visit, or null (sitter plan 6.1): the channel's `house.sitter` (the real mood and
  // sleep, unmasked, for every card). A card with no channel (not subscribed, or an older server that
  // sends no `sitter` key) reads the mood sensor: "away" there is the sitter without its mood, so a
  // marker with no view. A channel that answered `sitter: null` is trusted.
  _sitter(s) {
    const view = s.house?.sitter;
    if (view && typeof view === "object") return view;
    if (s.house && "sitter" in s.house) return null;
    const mood = this._hass?.states[s.ids?.["sensor.mood"]];
    return mood?.state === "away" ? SITTER_BLIND : null;
  }

  // The unheld read: the hass state, except the two the privacy mask bends. With privacy on the mood
  // sensor says asleep and binary_sensor.asleep says on for an empty house; with it off the mood says
  // "away". The card shows the sitter and the real pet either way (owner decision D1), so while the
  // sitter is in, `sensor.mood` (state, flags, reason, reason_key) and `binary_sensor.asleep` answer
  // from the view; the sitter's mood is "content" where there is no view (SITTER_BLIND). One place, so
  // every reader (and a care scene's held copy, and the lights' live read) follows.
  _live(s, key) {
    const id = s.ids?.[key];
    if (!id) return undefined;
    const raw = this._hass.states[id];
    if ((key !== "sensor.mood" && key !== "binary_sensor.asleep") || !raw || GONE_STATES.has(raw.state)) return raw;
    const sitter = this._sitter(s);
    if (!sitter) return raw.state === "away" ? { ...raw, state: "content" } : raw; // a stale sensor, a moment
    if (key === "binary_sensor.asleep") return sitter === SITTER_BLIND ? raw : { ...raw, state: sitter.asleep ? "on" : "off" };
    if (sitter === SITTER_BLIND) return { ...raw, state: "content" };
    return {
      ...raw, state: sitter.mood || "content",
      attributes: { ...raw.attributes, flags: sitter.flags || [], reason: sitter.reason ?? "", reason_key: sitter.reason_key },
    };
  }

  // auto: the opening pet's late move, not the player's swipe.
  _go(index, auto = false) {
    const n = this._slides.length;
    if (!n) return;
    this._userMoved = true; // a swipe, an arrow or a dot: the opening pet no longer moves the card
    const to = (index + n) % n;
    // Staying on the pet on show (a swipe on a one-pet card, a tap on its own dot) is not leaving it:
    // its care scene, shell picker, game and link visit stay (tests/js/go_same_slide.test.js).
    if (to === this._index) return;
    if (this._restOffer && this._restOffer.device !== this._slides[to]?.ids?.device) this._restOffer = null; // offered on the pet left
    this._slides.forEach((x, i) => {
      if (x.deferred) return;
      // A game stops on the slide being left: nobody plays it unseen.
      if (x.game && i !== to) this._quitGame(x, null);
      if (i !== to) {
        this._modeExit(x, "slide");
        this._cancelErase(x);
      }
      if (i !== to) this._stop(x, { group: "opening" }); // an opening's later beat never plays on a pet left (daily-variety 2)
      this._stopTyping(x);
      if (x.laySheet && i !== to) this._closeLay(x); // the lay sheet stays with its pet
      if (x.nameSheet && i !== to) this._closeName(x); // and so does the name sheet (S3)
      if (i !== to && x.memoryPage) this._memoryPageClose(x); // the memory page stays with no pet left (M3a, path 3)
      if (i !== to) this._layDrop(x); // a lay waited for belongs to the slide it was made on: no sheet opens off-screen
      if (i !== to && x.sceneFade) x.sceneFade.sound = null;
      this._sceneEnd(x, { swipe: i !== to }); // a swipe ends a care scene, showing how things are now (the slide stayed on keeps its shake-off)
      if (x.visitor && i !== to) { // a world visitor goes too, after a grace: a slip of the finger keeps it (UX8 F11)
        const V = x.visitor;
        this._later(x, VISIT_SWIPE_GRACE_MS, () => { // unkeyed: two swipes away end it at the first + 600 (F4)
          if (x.visitor === V && this._slides[this._index] !== x) this._visitorEnd(x);
        });
      }
      if (x.picker) { // and leaves the shell picker unsaved: the sheet again
        this._closePicker(x);
        if (x.screen.classList.contains("show-status")) this._renderStatus(x, this._state(x, "sensor.last_care")?.attributes.log || []);
      }
    });
    this._linkEnd(); // a swipe ends the visit at once
    this._index = to;
    if (this._slides.some((x, i) => x.deferred && this._needsSlide(i))) this._redraw();
    this._slides.forEach((x, i) => {
      if (i !== to) {
        if (x.together) this._togetherDrop(x);
        this._director?.cancel(x, "left", ["shellImpulse"]);
        this._markEnd(x); // a rare glass mark is not shown on a slide that is not on show; its counter stops (off-slide)
      }
    });
    this._dirView(this._slides[to]); // the glass on the slide that comes forward, and its first view's echo
    if (this._shelfRestored && this._shelfDevices) {
      shelfWrite(this._shelfDevices, to);
      if (!auto) shelfMark(this._shelfDevices);
    }
    this._renderShelf();
  }
}

