/* Statistics, daily mission and achievements. */
(function (root) {
  "use strict";
  const SAVE = root.ASTRION_SAVE, save = SAVE.data;
  const st = save.stats;
  ["runs", "rocks", "jumps", "deaths", "time", "best", "dayRocks"].forEach((k) => { if (!(st[k] >= 0)) st[k] = 0; });
  const GOALS = [
    ["rock1", "First Blast", "Break 10 asteroids", () => st.rocks, 10, 50],
    ["rock2", "Belt Sweeper", "Break 500 asteroids", () => st.rocks, 500, 400],
    ["score", "Sharpshooter", "Score 5,000 in one run", () => st.best, 5000, 250],
    ["time", "Long Haul", "Fly for 30 minutes in total", () => Math.floor(st.time / 60), 30, 300],
    ["lv5", "Cadet", "Clear 5 levels", () => save.cleared.length, 5, 300],
    ["lv15", "Commander", "Clear all 15 levels", () => save.cleared.length, 15, 1500],
    ["fleet", "Fleet Owner", "Own all 10 ships", () => save.owned.length, 10, 2000],
  ];
  function today() {
    const d = new Date().toDateString();
    if (st.day !== d) { st.day = d; st.dayRocks = 0; st.dayClaimed = false; }
  }
  function card(title, desc, value, target, reward, id, claimed) {
    const v = Math.min(value, target);
    return `<h2>${title}</h2><p class="muted">${desc} · ${v}/${target}</p><div class="bar"><i style="width:${(100 * v) / target}%"></i></div>
      <button class="btn" data-act="claim:${id}" ${claimed || v < target ? "disabled" : ""}>${claimed ? "Claimed" : "Claim ◈ " + reward}</button>`;
  }
  root.ASTRION_PROGRESS = {
    start() { st.runs++; },
    tick(dt, game) {
      today();
      st.time += dt;
      st.best = Math.max(st.best, game.score);
      for (const e of game.events) {
        if (e.type === "break") { st.rocks++; st.dayRocks++; }
        if (e.type === "hyperspace") st.jumps++;
        if (e.type === "destroyed") st.deaths++;
      }
    },
    claim(id) {
      today();
      if (id === "daily") {
        if (st.dayClaimed || st.dayRocks < 60) return;
        st.dayClaimed = true; save.coins += 150;
      } else {
        const g = GOALS.find((x) => x[0] === id);
        if (!g || save.claimed.includes(id) || g[3]() < g[4]) return;
        save.claimed.push(id); save.coins += g[5];
      }
    },
    missions() {
      today();
      return card("Daily mission", "Break 60 asteroids today", st.dayRocks, 60, 150, "daily", st.dayClaimed) +
        GOALS.map((g) => card(g[1], g[2], g[3](), g[4], g[5], g[0], save.claimed.includes(g[0]))).join("");
    },
    statistics() {
      return [["Runs started", st.runs], ["Asteroids and UFOs destroyed", st.rocks], ["Hyperspace jumps", st.jumps],
        ["Lives lost", st.deaths], ["Minutes flown", Math.floor(st.time / 60)], ["Best score", st.best],
        ["Levels cleared", save.cleared.length + "/15"], ["Ships owned", save.owned.length + "/10"]]
        .map(([k, v]) => `<div class="setting">${k}<b>${v}</b></div>`).join("");
    },
  };
})(window);
