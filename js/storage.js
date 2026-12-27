/* Player progress and settings, saved in the browser. */
(function (root) {
  "use strict";
  const KEY = "astrion.save.v1";
  const defaults = () => ({
    stats: {}, claimed: [],
    coins: 0, owned: ["pioneer"], selected: "pioneer", adProgress: {},
    upgrades: {},                    // per ship: { weapon, durability }
    unlockedLevel: 1, cleared: [], bestScore: 0, bestTime: 0, coinAdAt: 0,
    settings: {
      reduced: false, contrast: false, bigText: false, sound: true, music: 0.5, sfx: 0.7, quality: matchMedia("(pointer: coarse)").matches ? "medium" : "high", shake: true, fps: false,
      camera: 0, zoom: 1, mouse: true, swap: false,
      touchSize: 1, touchOpacity: 0.8, autoFire: false,
    },
  });
  /* Keep only fields of the expected type, so a damaged save cannot crash the game. */
  const kind = (v) => Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
  function fit(base, saved) {
    if (kind(saved) !== "object") return base;
    for (const k in base) if (kind(saved[k]) === kind(base[k])) base[k] = k === "settings" ? fit(base[k], saved[k]) : saved[k];
    return base;
  }
  function clean(saved) {
    const d = fit(defaults(), saved);
    if (saved.settings && saved.settings.threeViews) d.settings.threeViews = true;
    if (!d.owned.includes("pioneer")) d.owned.push("pioneer");
    if (!d.owned.includes(d.selected)) d.selected = "pioneer";
    return d;
  }
  let data = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) data = clean(saved);
  } catch (e) { /* storage blocked: play without saving */ }

  // Left and Right views were removed: move old saved view numbers to the new list (once).
  if (!data.settings.threeViews) {
    data.settings.camera = [0, 1, 0, 0, 2][data.settings.camera] || 0;
    data.settings.threeViews = true;
  }

  root.ASTRION_SAVE = {
    data,
    save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} },
    exportText() { return JSON.stringify(data); },
    importText(text) {
      try {
        const s = JSON.parse(text);
        if (kind(s) !== "object" || !Array.isArray(s.owned)) return false;
        localStorage.setItem(KEY, JSON.stringify(clean(s)));
        return true;
      } catch (e) { return false; }
    },
    upgradesFor(id) { const u = data.upgrades[id] || (data.upgrades[id] = {});
      for (const k of ["weapon", "durability", "engine", "handling", "reload"]) if (!(u[k] >= 0)) u[k] = 0;
      return u;
    },
  };
})(window);
