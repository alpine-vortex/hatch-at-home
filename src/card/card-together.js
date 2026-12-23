// Per-slide binding to the shared activity shell. No production calls from
// the comparison page, which injects an in-memory coordinator instead.
class HatchPetCardTogether extends HatchPetCardWorldPuzzles {
  _togetherFor(s) {
    if (s.droppingTogether) return null;
    const game = s.house?.gameplay, data = s.species?.together;
    const eligible = (!document.hidden || s.together?.keeps()) && this.isConnected && game?.pet_ref &&
      TogetherEngine.read(game.together) && data?.art && data.pieces && data.poses?.[s.drawn] && data.version === 1 &&
      !s.egg && s.pat && data.activity === TogetherEngine.activities[s.speciesId] &&
      PlayCatalog.worldOf[s.speciesId] === s.worldKey && s === this._slides?.[this._index];
    if (s.together && (s.together.ref !== game?.pet_ref || s.together.stage !== s.drawn ||
        s.together.id !== s.speciesId || !eligible)) this._togetherDrop(s);
    if (s.together) return s.together;
    if (!eligible) return null;
    const date = () => {
      const formatter = new Intl.DateTimeFormat("sv-SE", {
        timeZone:this._hass.config?.time_zone || "UTC",year:"numeric",month:"2-digit",day:"2-digit",
      });
      return formatter.format(serverNow());
    };
    const play = TogetherScenes.create(this,s,s.speciesId,{
      date,start:s.buttons.play,message:()=>{},recall:()=>this._togetherRecall(s),
      send:async payload=>{
        try {
          const reply = await this._hass.callWS({type:"virtual_pet/together",...payload});
          if (reply?.result === "ok") this._deedBeat(s, "together"); // deeds D3: a first is said later
          return reply;
        }
        catch (error) {
          if (error?.code === "forbidden") return {result:"forbidden"};
          if (error?.code === "unknown_command") return {result:"unsupported"};
          throw error;
        }
      },
    });
    Object.assign(play,{id:s.speciesId,stage:s.drawn,ref:game.pet_ref,idles:0,retryAt:0,date});
    s.together=play;
    if (!s.togetherKeys) {
      s.togetherKeys=true;
      s.pat.addEventListener("keydown",e=>{
        if (!s.together || e.key.toLowerCase()!=="b" || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
        e.preventDefault();
        if(!e.repeat)this._togetherBody(s);
      });
      const hint=document.createElement("div");
      hint.className="pat-hint";
      hint.textContent="Enter · Head   B · Body";
      hint.setAttribute("aria-hidden","true");
      s.screen.append(hint);
      s.screen.addEventListener("click",e=>{
        if(this._swiped && e.detail && e.target.closest(".dock,.together-offer")){
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },true);
    }
    s.pat.setAttribute("aria-keyshortcuts","B");
    s.pat.setAttribute("aria-description","Enter or Space for a head pat. B for a body pat.");
    return play;
  }

  _togetherDrop(s) {
    const play=s.together;
    if(!play)return;
    // Exiting a shell mode can synchronously sync the pat target again.
    s.droppingTogether=true;
    s.together=null;
    if(play.round && s.activity?.id==="species-play") this._activityClose(s,"unavailable");
    play.dispose();
    s.pat.removeAttribute("aria-keyshortcuts");
    s.pat.removeAttribute("aria-description");
    s.droppingTogether=false;
  }

  _togetherSync(s) {
    const play=this._togetherFor(s);
    if(!play)return;
    if(s.scene)return;
    const asleep=play.layer.querySelector('[data-pose="lights"]');
    if(!play.available()){
      if(play.round)this._activityClose(s,"unavailable");
      if ((s.visitor || s.seasonVisit) && this._activityReady(s) && !s.lightsOut && !s.resting &&
          !s.statusOpen && !s.linking && !this._owned(s)) {
        if (play.painted !== play.view?.revision || play.layer.querySelector(".together-actor")) {
          play.rest({ visiting: true });
        }
        return;
      }
      if(!s.asleep || !asleep || s.calling || s.sick || s.egg)play.clear();
      if(s.asleep && !asleep && !s.calling && !s.sick && s.lightsOut && !s.statusOpen &&
          !document.hidden && s===this._slides?.[this._index])play.show("lights");
      return;
    }
    if(play.round)return;
    if(!play.ready() || s.statusOpen){
      play.clear(s.statusOpen && play.ready());
      return;
    }
    if(asleep)play.clear();
    if(!play.layer.querySelector(".together-actor") &&
        play.painted!==play.view?.revision && this._patOn(s)) play.rest();
  }

  // The day's invitation to play. `via` names the opening that asks ("pat", "meal",
  // "opening"); an ordinary idle passes nothing. A pet nobody has played with yet is
  // invited at the first calm opening; one that has been met waits for its third
  // idle, as before. True when the offer is on the screen. The day is spent in the
  // engine only once Join is placed, so a hidden or crowded screen tries again.
  _togetherIdle(s, via = "") {
    const play=this._togetherFor(s);
    if(!play?.ready() || s.statusOpen || (play.extraAction && via !== "meal"))return false;
    // Let sleep, hunger and dirt keep their own idle cues.
    if (!["content", "cozy", "bored", "excited"].includes(s.moodState)) return false;
    const early = play.early?.();
    if (via) {
      // An opening yields to anything busier: a scene, a queued line, a move.
      if (!early || !this._freeBody(s) || s.scene || s.queue?.length ||
          s.movingUntil > Date.now() || this._petOneShot(s)) return false;
    } else if (!early && play.idles++ < 2) return false;
    const day=play.date();
    if(day===play.offered || Date.now()<play.retryAt)return false;
    const extra = play.extraAction;
    if (via === "meal") play.extraAction = null;
    const shown=play.visit(true);
    if (extra) play.extraAction = extra;
    if(shown)play.offered=day;
    // No free corner: not spent. The next opening or idle tries again once a minute
    // has passed (a crowded screen clears), never from the tick.
    else play.retryAt=Date.now()+60000;
    return shown===true;
  }

  // Deeds D0 (docs/plan-2026-12-23-deeds-and-memory.md): today's invitation shows the keepsake
  // of the last finished play, and the pet says it kept it. Once a day per pet on this browser,
  // as flavour: a busy bubble drops it, and the keepsake is on the screen either way. The board's
  // own captions stay unshown (`message` above).
  _togetherRecall(s) {
    const ref = s.together?.ref;
    if (!ref || !oncePerDay(`together-recall-${ref}`)) return;
    this._line(s, FLAVOUR, turnPick(TOGETHER_RECALL, `${ref}|together-recall`), 3500);
  }

  // A pat, a meal or a slot's opening has just finished: the pet is calm and the
  // screen is free, so a new pet is invited now (brief visits never reach an idle).
  _togetherOpening(s, via, ms = 1400) {
    if (!s.together && !this._togetherFor(s)) return;
    if (calm() && via === "opening") ms += 600;
    this._later(s, ms, () => { this._togetherIdle(s, via); },
      { key: "together.invite" });
  }

  _togetherBody(s) {
    if(!s.together?.ready() || !this._patOn(s))return;
    s.together.bodyKey=true;
    try {s.pat.click();} finally {if(s.together)s.together.bodyKey=false;}
  }

  _togetherPat(s,step,spot,reacting) {
    const play=this._togetherFor(s);
    if(!play)return false;
    if(step.n>2 || reacting || !play.ready()){
      if(!play.round && !s.scene && !s.asleep) play.clear();
      return false;
    }
    play.pat(step,spot,play.bodyKey);
    // The actor replaces the sprite for this beat. Block a competing idle
    // or flair just as the ordinary pat does, without delaying a second pat.
    if (!calm()) this._moving(s, 1080);
    this._togetherOpening(s, "pat", 1500);
    return "anim";
  }

  _togetherLinks(s,escape) {
    const play=this._togetherFor(s);
    if(!play)return "";
    const disabled=play.ready() ? "" : " disabled";
    const busy = this._togetherWait(s, play);
    return `<div class="together-links">
      <button class="together-entry" data-focus="species-play" aria-disabled="${!!busy}">${escape(WoodlandRules.titles[play.id])}</button>
      <button class="together-entry" data-focus="body-pat"${disabled}>Body pat</button>
      ${play.extraAction ? `<button class="together-entry" data-focus="extra-play"${disabled}>${escape(play.extraAction.label)}</button>` : ""}
      <p class="together-wait" role="status" hidden></p>
    </div>`;
  }

  _togetherWait(s, play, picker = false) {
    if (play?.available() && this._freeBody(s, { status: false, picker })) return "";
    if (s.sick) return "Medicine first, please.";
    if (s.calling) return this._canComfortPlay(s) ? "Tap Play to keep me company." : "Answer my call first.";
    if (s.asleep || s.lightsOut || s.resting || s.moodState === "sleepy") return "Let me rest a little.";
    if (s.moodState === "hungry") return "Can you feed me first?";
    if (s.moodState === "dirty") return "Can you clean up first?";
    if (s.visitor || s.seasonVisit) return "I'm with a visitor.";
    return "Give me a moment.";
  }

  _togetherPicker(s) {
    const play = this._togetherFor(s);
    if (!play) return;
    const button = document.createElement("button");
    button.dataset.speciesGame = "";
    button.textContent = WoodlandRules.titles[play.id];
    button.onclick = event => {
      event.stopPropagation();
      if (this._togetherFor(s) !== play) return;
      const busy = this._togetherWait(s, play, true);
      if (busy) {
        s.gameBox.querySelector(".picker-note.species-busy")?.remove();
        const note = document.createElement("p");
        note.className = "picker-note species-busy";
        note.setAttribute("role", "status");
        note.textContent = busy;
        s.gameBox.append(note);
        this._later(s, 1600, () => note.remove(), { key: "picker.species-note", undo: () => note.remove() });
        return;
      }
      play.join(true);
    };
    s.gameBox.querySelector(".gpick").prepend(button);
    this._togetherAvailability(s);
    return true;
  }

  _togetherAvailability(s) {
    const picker = this._speciesPickerActive(s);
    const button = picker ? s.gameBox.querySelector("[data-species-game]") :
      s.statusOpen ? s.status.querySelector('[data-focus="species-play"]') : null;
    if (!button) return;
    const busy = this._togetherWait(s, s.together, picker);
    const disabled = String(!!busy);
    if (button.getAttribute("aria-disabled") !== disabled) button.setAttribute("aria-disabled", disabled);
    if (button.title !== busy) button.title = busy;
    if (busy && button.getAttribute("aria-description") !== busy) button.setAttribute("aria-description", busy);
    else if (!busy && button.hasAttribute("aria-description")) button.removeAttribute("aria-description");
    if (!picker && !busy) {
      const note = s.status.querySelector(".together-wait");
      if (note) note.hidden = true;
    }
  }

  _togetherStatus(s) {
    const shown = s.together;
    this._togetherAvailability(s);
    for(const b of s.status.querySelectorAll(".together-entry")){
      b.onclick=e=>{
        e.stopPropagation();
        const play=this._togetherFor(s);
        if (play !== shown) return;
        if (b.dataset.focus === "species-play") {
          const busy = this._togetherWait(s, play);
          if (busy) {
            const note = s.status.querySelector(".together-wait");
            note.hidden = false;
            note.textContent = busy;
          } else play.join();
          return;
        }
        if(!play?.ready())return;
        const extra=play.extraAction;
        this._toggleStatus(s);
        if(b.dataset.focus==="extra-play")extra?.act();
        else this._togetherBody(s);
      };
    }
  }

  _togetherCare(s,sc,t) {
    const play=s.together;
    if(!play || sc.wake || sc.playFinish || sc.result!=="ok" ||
        !["feed","clean","lights"].includes(sc.kind) || this._sceneClock(sc,t).te<sc.ms-600)return;
    sc.playFinish=play;
    play.show(sc.kind);
    if(sc.kind!=="lights"){
      sc.els.forEach(el=>{el.style.visibility="hidden";});
      play.care(sc.kind);
    }
  }

  _togetherCalm(s,kind) {
    const play=this._togetherFor(s);
    if(!play?.ready() || !["feed","clean"].includes(kind))return;
    play.calmCare(kind);
  }
}
