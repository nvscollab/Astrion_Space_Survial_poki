/* Advertisement layer. The game only calls ASTRION_ADS; it never talks to an ad SDK directly. */
(function (root) {
  "use strict";
  const cfg = root.ASTRION_CONFIG.ads;

  function mockAd(placement) {
    return new Promise((resolve) => {
      const el = document.createElement("div");
      el.className = "mock-ad";
      el.innerHTML = '<div><b>TEST AD</b><p>Placement: ' + placement +
        '</p><p class="count"></p><button class="btn ghost">Close (no reward)</button></div>';
      document.body.appendChild(el);
      let left = 3;
      const count = el.querySelector(".count");
      const done = (ok) => { clearInterval(timer); el.remove(); resolve(ok); };
      count.textContent = "Reward in " + left + " s";
      const timer = setInterval(() => {
        if (--left <= 0) done(true);
        else count.textContent = "Reward in " + left + " s";
      }, 1000);
      el.querySelector("button").onclick = () => done(false);
    });
  }

  let busy = false;
  root.ASTRION_ADS = {
    available(placement) {
      const p = cfg.placements[placement];
      if (!p || !p.enabled) return false;
      if (cfg.provider === "mock") return true;
      return cfg.provider === "custom" && !!root.ASTRION_AD_PROVIDER;
    },
    /** Resolves true only if the reward was earned. Never rejects. */
    async showRewarded(placement) {
      if (busy || !this.available(placement)) return false;
      busy = true;
      root.dispatchEvent(new Event("astrion:adstart"));
      let timer;
      try {
        const show = cfg.provider === "mock"
          ? mockAd(placement)
          : root.ASTRION_AD_PROVIDER.showRewarded(placement, cfg.placements[placement].unitId);
        const timeout = new Promise((r) => { timer = setTimeout(() => r(false), cfg.timeoutMs); });
        return (await Promise.race([show, timeout])) === true;
      } catch (e) {
        console.warn("Ad failed", e);
        return false;
      } finally {
        clearTimeout(timer);
        busy = false;
        root.dispatchEvent(new Event("astrion:adend"));
      }
    },
  };
})(window);
