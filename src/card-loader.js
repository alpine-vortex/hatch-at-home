// Home Assistant loads this on every dashboard. The card and editor share one
// request for their implementation, only after Home Assistant creates one.
(() => {
  const tag = "hatch-pet-card";
  const runtimeTag = "hatch-pet-card-runtime";
  const editorTag = "hatch-pet-card-runtime-editor";
  const payload = "/virtual_pet/frontend/hatch-pet-card.js?v=__HATCH_PAYLOAD_HASH__";
  let loading;
  let attempts = 0;

  function load() {
    if (customElements.get(runtimeTag)) return Promise.resolve();
    const url = attempts ? `${payload}&retry=${attempts}` : payload;
    loading ||= import(url).then(() => {
      if (!customElements.get(runtimeTag) || !customElements.get(editorTag)) {
        throw new Error("Hatch at Home did not register.");
      }
    }).catch((error) => {
      attempts++;
      loading = null;
      throw error;
    });
    return loading;
  }

  window.customCards ||= [];
  if (!window.customCards.some((card) => card.type === tag)) window.customCards.push({
    type: tag,
    name: "Hatch at Home pet shelf",
    description: "Your virtual pets, each in its world's handheld device.",
    preview: true,
  });

  customElements.whenDefined("home-assistant").then(() => {
    const registry = window.customElements;
    if (registry.get(tag)) return; // a manually registered card already owns the tag

    class HatchPetCardLoader extends HTMLElement {
      static hatchLazy = true;

      static getStubConfig() { return {}; }

      static async getConfigElement() {
        await load();
        return document.createElement(editorTag);
      }

      getCardSize() { return 9; }

      getGridOptions() { return { columns: 12, min_columns: 6, rows: "auto" }; }

      setConfig(config) {
        // The card's own check (card-base.js), made here too: HA shows its error card only for
        // what this call throws, and the card may not have loaded yet.
        const picked = config?.devices;
        if (picked && typeof picked !== "string" && !Array.isArray(picked)) {
          throw new Error("devices must be a device ID or a list of device IDs");
        }
        this._config = config;
        this._runtime?.setConfig(config);
      }

      set hass(hass) {
        this._hass = hass;
        if (this._runtime) this._runtime.hass = hass;
      }

      connectedCallback() {
        this.dataset.hatchLoader = "";
        this.style.display = "block";
        if (!this._runtime) this._mount();
      }

      async _mount() {
        const status = document.createElement("ha-card");
        status.style.padding = "16px";
        status.setAttribute("role", "status");
        status.textContent = "Loading Hatch at Home…";
        this.replaceChildren(status);
        try {
          await load();
        } catch {
          if (status.parentNode !== this) return;
          status.textContent = "Hatch at Home couldn’t load. ";
          const retry = document.createElement("button");
          retry.type = "button";
          retry.textContent = "Retry";
          retry.addEventListener("click", () => this._mount(), { once: true });
          status.append(retry);
          return;
        }
        if (!this.isConnected || status.parentNode !== this) return;
        const card = document.createElement(runtimeTag);
        card.setConfig(this._config);
        this._runtime = card;
        this.replaceChildren(card);
        if (this._hass) card.hass = this._hass;
      }
    }

    registry.define(tag, HatchPetCardLoader);
  });
})();
