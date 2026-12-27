/*
 * DISTRIBUTOR CONFIGURATION - the only file a distributor normally edits.
 * A portal can also set window.ASTRION_DISTRIBUTOR before this file loads to override any key.
 */
(function (root) {
  "use strict";
  const config = {
    ads: {
      // "mock"   = built-in TEST ad (grants rewards for free - never publish with this)
      // "none"   = no advertising; all ad buttons are hidden, game stays fully playable
      // "custom" = use window.ASTRION_AD_PROVIDER (see README)
      provider: "mock",
      timeoutMs: 90000,
      placements: {
        coins:         { enabled: true, unitId: "", reward: 150, cooldownSec: 60 },
        shipUnlock:    { enabled: true, unitId: "" },
        shipUpgrade:   { enabled: true, unitId: "" }, // one upgrade level per completed ad
        revive:        { enabled: true, unitId: "", maxPerRun: 3 }, // endless survival
        continueLevel: { enabled: true, unitId: "", maxPerRun: 2 }, // level mode
      },
      // true = also offer "watch an ad to keep this life" each time a life is lost in a level
      offerOnEveryLifeLost: false,
    },
    economy: {
      scorePerCoin: 40,
      secondsPerCoin: 3,
      levelBonus: 40,          // multiplied by level number on first clear
      replayBonus: 10,
      reviveCost: 200,         // doubles with each coin revive in the same run
      upgradeCosts: [200, 400, 750, 1200, 2000],
    },
  };

  function merge(a, b) {
    for (const k in b) {
      if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) && a[k]) merge(a[k], b[k]);
      else a[k] = b[k];
    }
    return a;
  }
  root.ASTRION_CONFIG = merge(config, root.ASTRION_DISTRIBUTOR || {});
  if (typeof module !== "undefined") module.exports = root.ASTRION_CONFIG;
})(typeof window !== "undefined" ? window : globalThis);
