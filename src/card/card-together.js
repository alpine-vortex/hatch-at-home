// Per-slide binding to the shared activity shell. No production calls from
// the comparison page, which injects an in-memory coordinator instead.
class HatchPetCardTogether extends HatchPetCardWorldPuzzles {
  _togetherFor(s) {
    if (s.droppingTogether) return null;
    const game = s.house?.gameplay, data = s.species?.together;
    const eligible = !document.hidden && this.isConnected && game?.pet_ref &&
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
      date,start:s.buttons.play,message:()=>{},
      send:async payload=>{
        try { return await this._hass.callWS({type:"virtual_pet/together",...payload}); }
        catch (error) {
          if (error?.code === "forbidden") return {result:"forbidden"};
          if (error?.code === "unknown_command") return {result:"unsupported"};
          throw error;
        }
      },
    });
    Object.assign(play,{id:s.speciesId,stage:s.drawn,ref:game.pet_ref,idles:0,date});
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

  _togetherIdle(s) {
    const play=this._togetherFor(s);
    if(!play?.ready() || s.statusOpen || play.extraAction)return false;
    // Let sleep, hunger and dirt keep their own idle cues.
    if (!["content", "cozy", "bored", "excited"].includes(s.moodState)) return false;
    if(play.idles++ < 2)return false;
    const day=play.date();
    if(day===play.offered)return false;
    play.offered=day;
    return !!play.visit(true);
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
    return "anim";
  }

  _togetherLinks(s,escape) {
    const play=this._togetherFor(s);
    if(!play)return "";
    const disabled=play.ready() ? "" : " disabled";
    // A round needs the body free (join's own test); a pat or the extra does not.
    const round=play.ready() && this._freeBody(s,{status:false}) ? "" : " disabled";
    return `<div class="together-links">
      <button class="together-entry" data-focus="species-play"${round}>${escape(WoodlandRules.titles[play.id])}</button>
      <button class="together-entry" data-focus="body-pat"${disabled}>Body pat</button>
      ${play.extraAction ? `<button class="together-entry" data-focus="extra-play"${disabled}>${escape(play.extraAction.label)}</button>` : ""}
    </div>`;
  }

  _togetherStatus(s) {
    for(const b of s.status.querySelectorAll(".together-entry")){
      b.onclick=e=>{
        e.stopPropagation();
        const play=this._togetherFor(s);
        if(!play?.ready())return;
        if(b.dataset.focus==="species-play")play.join();
        else {
          const extra=play.extraAction;
          this._toggleStatus(s);
          if(b.dataset.focus==="extra-play")extra?.act();
          else this._togetherBody(s);
        }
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
