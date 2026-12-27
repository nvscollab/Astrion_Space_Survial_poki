/* Screens, game flow, economy and the frame loop. */
(function (root) {
  "use strict";
  const CFG = root.ASTRION_CONFIG, DATA = root.ASTRION_DATA, CORE = root.ASTRION_CORE;
  const SAVE = root.ASTRION_SAVE, ADS = root.ASTRION_ADS, AUDIO = root.ASTRION_AUDIO;
  const PROGRESS = root.ASTRION_PROGRESS;
  const save = SAVE.data, settings = save.settings, eco = CFG.economy;
  const $ = (s) => document.querySelector(s);
  const ui = $("#ui");

  let renderer;
  try {
    renderer = root.ASTRION_RENDER.create($("#scene"));
  } catch (e) {
    ui.innerHTML = '<div class="panel center" style="pointer-events:auto"><h2>3D graphics unavailable</h2><p>ASTRION needs WebGL. Please update your browser or enable hardware acceleration.</p></div>';
    return;
  }

  let game = null, run = null, screen = "menu", previewShip = null, previewView = "Spin";
  let jumpT = 0, wakeLock = null, adPlaying = false;

  const shipById = (id) => DATA.SHIPS.find((s) => s.id === id) || DATA.SHIPS[0];
  const clock = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = String(sec % 60).padStart(2, "0");
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + s : m + ":" + s;
  };
  const canGet = (s) => { const i = DATA.SHIPS.indexOf(s); return i === 0 || save.owned.includes(DATA.SHIPS[i - 1].id); };
  const btn = (label, act, cls, off) => `<button class="btn ${cls || ""}" data-act="${act}" ${off ? "disabled" : ""}>${label}</button>`;
  const head = (title) => `<div class="head">${btn("‹ Back", "back", "ghost")}<h2>${title}</h2><span class="coins">◈ ${save.coins}</span></div>`;

  function toast(text) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), 2500);
  }
  function banner(text) {
    const b = $("#banner");
    b.textContent = text;
    b.classList.add("show");
    clearTimeout(banner.timer);
    banner.timer = setTimeout(() => b.classList.remove("show"), 2200);
  }

  /* ---------- screens ---------- */
  const screens = {
    menu: () => `<div class="panel"><h1>ASTRION</h1><p class="muted">Space survival · <span class="coins">◈ ${save.coins}</span></p>
      <div class="stack menu">
        ${btn("Play · Level " + save.unlockedLevel, "play", "primary")}
        ${btn("Survival Mode", "survival")}
        ${btn("Levels", "go:levels")}
        ${btn("Garage", "go:garage")}
        ${btn("Ship Upgrades", "go:upgrades")}
        ${btn("Missions", "go:missions")}
        ${btn("Statistics", "go:statistics")}
        ${btn("Coins", "go:coins")}
        ${btn("Settings", "go:settings")}
        ${btn("How to Play", "go:help", "ghost")}
        ${btn("About", "go:about", "ghost")}
      </div></div>`,

    levels: () => `<div class="panel">${head("Levels")}
      <div class="levels">${DATA.LEVELS.map((l) => btn(
        `${l.n}<small>${l.n > save.unlockedLevel ? "Locked" : clock(l.duration)}</small>`,
        "level:" + l.n, save.cleared.includes(l.n) ? "done" : "", l.n > save.unlockedLevel)).join("")}</div>
      <p class="muted">Survive the timer to clear a level. 1–5 Easy, 6–10 Medium, 11–15 Hard.</p></div>`,

    garage() {
      const s = shipById(previewShip), owned = save.owned.includes(s.id), seen = save.adProgress[s.id] || 0;
      let actions;
      if (owned) actions = btn(save.selected === s.id ? "Selected" : "Select ship", "select", "primary grow", save.selected === s.id);
      else if (!canGet(s)) actions = `<p class="muted">Locked. Unlock ${DATA.SHIPS[DATA.SHIPS.indexOf(s) - 1].name} first.</p>`;
      else {
        actions = btn(`Buy ◈ ${s.price}`, "buy", "primary grow", save.coins < s.price);
        if (ADS.available("shipUnlock")) actions += btn(`Watch ad (${seen}/${s.ads})`, "shipAd", "grow");
      }
      return `<div class="panel">${head("Garage")}
        <div class="row">${btn("◀ Left", "step:-1")}<h2 class="grow" style="text-align:center">${s.name} ${owned ? "" : "🔒"}</h2>${btn("Right ▶", "step:1")}</div>
        <p class="muted">Ship ${DATA.SHIPS.indexOf(s) + 1} of 10 · ${save.owned.length} unlocked · ${owned ? "Unlocked" : "Locked"}</p>
        <p class="muted">${s.style} · Speed ${Math.round(s.speed * 100)} · Turn ${Math.round(s.turn * 100)} · Hull +${s.hull}</p>
        <p><b>Controls:</b> A/D or ←/→ turn (${Math.round(s.turn * 100)}%) · W or ↑ thrust (${Math.round(s.speed * 100)}%) · Space fires ${s.shot.name} · Shift hyper jump. Touch: ↺ ↻ ▲ Fire HS.</p>
        <div class="row">${btn("Cancel", "back", "ghost grow")}${btn("Drive", "drive", "primary grow", !owned)}</div>
        <div class="row">${actions}</div>
        <div class="ships">${DATA.SHIPS.map((x) => btn(x.name + (save.owned.includes(x.id) ? "" : " 🔒"), "ship:" + x.id,
          (x.id === s.id ? "sel " : "") + (save.owned.includes(x.id) ? "" : "locked"))).join("")}</div>
        <div class="row">${["Spin", "Side", "Back"].map((v) => btn(v, "preview:" + v, "grow " + (previewView === v ? "primary" : "ghost"))).join("")}</div></div>`;
    },

    upgrades() {
      const s = shipById(save.selected), u = SAVE.upgradesFor(s.id);
      const card = (key, title, desc) => {
        const lv = u[key], cost = eco.upgradeCosts[lv], max = lv >= eco.upgradeCosts.length;
        return `<h2>${title}</h2><div class="pips">${eco.upgradeCosts.map((_, i) => `<i class="${i < lv ? "" : "off"}"></i>`).join("")}</div>
          <p class="muted">${desc}</p>${btn(max ? "Maxed" : `Upgrade ◈ ${cost}`, "up:" + key, "primary", max || save.coins < cost)}${!max && ADS.available("shipUpgrade") ? " " + btn("Watch ad to upgrade", "upAd:" + key) : ""}`;
      };
      return `<div class="panel">${head("Ship Upgrades")}<p>${s.name}</p>
        ${card("weapon", "Weapon Power", "Faster, larger, stronger shots. Level 2 pierces small rocks; 4+ can vaporize medium ones.")}
        <br><br>${card("durability", "Durability", "Each level absorbs one more collision before a life is lost.")}
        <br><br>${card("engine", "Engine", "+4% speed per level.")}
        <br><br>${card("handling", "Handling", "+5% turning per level.")}
        <br><br>${card("reload", "Fire Rate", "4% faster firing per level.")}</div>`;
    },

    missions: () => `<div class="panel center">${head("Missions")}${PROGRESS.missions()}</div>`,
    statistics: () => `<div class="panel center">${head("Statistics")}${PROGRESS.statistics()}</div>`,

    about: () => `<div class="panel center">${head("About")}<p>ASTRION is a 3D space survival game built on classic asteroid combat.</p><p class="muted">Uses Three.js (MIT) and the Outfit font (SIL OFL).</p></div>`,

    coins() {
      const wait = Math.ceil((save.coinAdAt - Date.now()) / 1000);
      const p = CFG.ads.placements.coins;
      return `<div class="panel">${head("Coins")}
        <p>Earn coins by playing: score, survival time and level clears.</p>
        ${ADS.available("coins") ? btn(wait > 0 ? `Next video in ${wait}s` : `Watch video: +${p.reward} ◈`, "coinAd", "primary", wait > 0) : '<p class="muted">Rewarded videos are not available in this version.</p>'}
        </div>`;
    },

    settings() {
      const range = (k, label, min, max, step) => `<label class="setting">${label}<input type="range" data-set="${k}" min="${min}" max="${max}" step="${step}" value="${settings[k]}"></label>`;
      const check = (k, label) => `<label class="setting">${label}<input type="checkbox" data-set="${k}" ${settings[k] ? "checked" : ""}></label>`;
      const select = (k, label, opts) => `<label class="setting">${label}<select data-set="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(settings[k]) === String(v) ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;
      return `<div class="panel center">${head("Settings")}
        ${check("sound", "Sound")}${range("music", "Music volume", 0, 1, 0.05)}${range("sfx", "Effects volume", 0, 1, 0.05)}
        <div class="setting">Fullscreen ${btn(document.fullscreenElement ? "Exit" : "Enter", "fullscreen")}</div>
        ${select("quality", "Graphics quality", [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra · Experimental"]])}
        ${check("shake", "Screen shake")}${check("reduced", "Reduced motion")}${check("contrast", "High contrast")}${check("bigText", "Larger text")}${check("fps", "Show FPS")}
        ${range("zoom", "Camera distance", 0.6, 1.5, 0.05)}
        ${check("mouse", "Left click to shoot")}
        ${check("swap", "Left-handed touch layout")}${range("touchSize", "Touch button size", 0.75, 1.3, 0.05)}
        ${range("touchOpacity", "Touch button opacity", 0.3, 1, 0.05)}${check("autoFire", "Auto-fire on touch")}
        <div class="row">${btn("Export save", "export")}${btn("Import save", "import")}</div>
        <textarea id="saveText" rows="3" style="width:100%" aria-label="Save data"></textarea></div>`;
    },

    help: () => `<div class="panel center">${head("How to Play")}
      <p>Stay alive. Shooting splits asteroids: large → medium → small. Orange iron rocks need several hits. The field wraps around; use the radar to watch every side.</p>
      <p><b>Keyboard:</b> A/D or ←/→ turn · W or ↑ thrust · Space fire · Shift hyperspace · P pause · F fullscreen</p>
      <p><b>Mouse:</b> left click to shoot (it never steers or moves the camera)</p>
      <p><b>Touch:</b> on-screen buttons. AUTO keeps thrust on until you tap it again</p></div>`,

    pause: () => `<div class="panel center"><h2>Paused</h2><p>${clock(game.time)} · Score ${game.score}</p>
      <div class="stack">${btn("Resume", "resume", "primary")}${btn("Settings", "go:settings")}${btn("End run", "quit", "ghost")}</div></div>`,

    dead() {
      const cost = eco.reviveCost * Math.pow(2, run.coinRevives);
      const place = game.level ? "continueLevel" : "revive";
      const adOk = ADS.available(place) && run.adRevives < CFG.ads.placements[place].maxPerRun;
      return `<div class="panel center"><h2 style="color:var(--danger)">Ship destroyed</h2>
        <p>${clock(game.time)} survived · Score ${game.score}<br><span class="coins">◈ ${save.coins}</span></p>
        <div class="stack">${btn(`Revive for ◈ ${cost}`, "reviveCoins", "primary", save.coins < cost)}
        ${adOk ? btn(game.level ? "Watch ad and continue level" : "Watch ad to revive", "reviveAd") : ""}
        ${btn("Give up", "quit", "ghost")}</div></div>`;
    },

    lifeLost: () => `<div class="panel center"><h2>Life lost</h2><p>${game.lives} left</p><div class="stack">
      ${btn("Watch ad to get it back", "lifeAd", "primary")}${btn("Continue", "resume", "ghost")}</div></div>`,

    result() {
      const won = run.won, next = game.level && won && game.level.n < DATA.LEVELS.length;
      const title = won ? (game.level.n === DATA.LEVELS.length ? "All levels complete!" : "Level complete") : "Run over";
      return `<div class="panel center"><h2 style="color:var(${won ? "--ok" : "--danger"})">${title}</h2>
        <p>Time ${clock(game.time)} · Score ${game.score}<br><span class="coins">+${run.earned} ◈</span></p>
        ${game.level ? "" : `<p class="muted">Best ${clock(save.bestTime)} · ${save.bestScore}</p>`}
        <div class="stack">${next ? btn("Next level", "level:" + (game.level.n + 1), "primary") : ""}
        ${btn("Play again", "again", next ? "" : "primary")}${btn("Main menu", "menu", "ghost")}</div></div>`;
    },
  };

  function a11y() {
    for (const [c, k] of [["reduced", "reduced"], ["contrast", "contrast"], ["big", "bigText"]]) document.body.classList.toggle(c, !!settings[k]);
  }
  function show(name) {
    screen = name;
    a11y();
    ui.innerHTML = name === "play" ? "" : screens[name]();
    const playing = name === "play";
    const inMatch = !!game && !run.done;
    document.body.classList.toggle("in-game", inMatch);
    $("#hud").classList.toggle("hidden", !(playing || name === "dead"));
    updateTouch();
    if (!playing) {
      input.reset();
      const first = ui.querySelector(".btn.primary:not(:disabled), .btn:not(:disabled)");
      if (first) first.focus({ preventScroll: true });
    } else if (document.activeElement) document.activeElement.blur();
    keepAwake(playing);
  }
  const rerender = () => {
    const panel = ui.querySelector(".panel"), top = panel ? panel.scrollTop : 0, act = document.activeElement && document.activeElement.dataset.act;
    ui.innerHTML = screens[screen]();
    ui.querySelector(".panel").scrollTop = top;
    const el = act && ui.querySelector(`[data-act="${act}"]`);
    if (el) el.focus({ preventScroll: true });
  };

  function updateTouch() {
    const t = $("#touch");
    const hasTouch = navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches || document.body.classList.contains("touching");
    t.classList.toggle("hidden", !(screen === "play" && hasTouch));
    t.classList.toggle("swap", settings.swap);
    t.style.setProperty("--size", settings.touchSize);
    t.style.setProperty("--alpha", settings.touchOpacity);
    const hs = t.querySelector('[data-hold="hyper"]');
    hs.classList.toggle("hidden", !game || game.hyperspaceLeft <= 0);
  }

  async function keepAwake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => (wakeLock = null));
      } else if (!on && wakeLock) await wakeLock.release();
    } catch (e) { /* optional */ }
  }

  /* ---------- game flow ---------- */
  function start(mode, level) {
    const def = shipById(save.selected), u = SAVE.upgradesFor(def.id);
    game = CORE.createGame({ mode, level, weapon: u.weapon, durability: u.durability, ship: { ...def, speed: def.speed * (1 + 0.04 * u.engine), turn: def.turn * (1 + 0.05 * u.handling) }, fireRate: 1 - 0.04 * u.reload });
    run = { paidScore: 0, paidTime: 0, earned: 0, coinRevives: 0, adRevives: 0, won: false, done: false };
    renderer.setShip(def);
    PROGRESS.start();
    jumpT = 0;
    lockLandscape();
    show("play");
    banner(game.level ? `Level ${level} · Survive ${clock(game.level.duration)}` : "Endless Survival");
  }

  /** Converts new score and time into coins; called often so long sessions are never lost. */
  function bank() {
    if (!game) return;
    const fromScore = Math.floor((game.score - run.paidScore) / eco.scorePerCoin);
    const fromTime = Math.floor((game.time - run.paidTime) / eco.secondsPerCoin);
    run.paidScore += fromScore * eco.scorePerCoin;
    run.paidTime += fromTime * eco.secondsPerCoin;
    save.coins += fromScore + fromTime;
    run.earned += fromScore + fromTime;
    if (!game.level) {
      save.bestScore = Math.max(save.bestScore, game.score);
      save.bestTime = Math.max(save.bestTime, Math.floor(game.time));
    }
    SAVE.save();
  }

  function finish(won) {
    if (run.done) return;
    run.done = true;
    run.won = won;
    bank();
    if (won) {
      const n = game.level.n;
      const bonus = save.cleared.includes(n) ? eco.replayBonus : eco.levelBonus * n;
      if (!save.cleared.includes(n)) save.cleared.push(n);
      save.unlockedLevel = Math.max(save.unlockedLevel, Math.min(DATA.LEVELS.length, n + 1));
      save.coins += bonus;
      run.earned += bonus;
      SAVE.save();
    }
    show("result");
  }

  function toMenu() {
    bank();
    jumpT = 0;
    game = null;
    renderer.setShip(shipById(save.selected));
    show("menu");
  }

  function fullscreen() {
    const el = document.documentElement;
    const enter = el.requestFullscreen || el.webkitRequestFullscreen;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (enter) Promise.resolve(enter.call(el)).catch(() => toast("Fullscreen was blocked"));
    else toast("Fullscreen is not supported here. On iPhone, use Add to Home Screen.");
  }

  const phonePortrait = matchMedia("(orientation: portrait) and (pointer: coarse)");
  /* Menus and matches are both landscape. Browsers only allow an orientation lock in fullscreen and after
     a tap, and iOS has none: #rotate covers that case. */
  async function lockLandscape() {
    if (!matchMedia("(pointer: coarse)").matches) return;
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement) await (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      await window.screen.orientation.lock("landscape");
    } catch (e) { /* unsupported or refused */ }
  }
  /* Lock on any tap, so the menu is covered too. The Fullscreen button keeps its own behaviour. */
  document.addEventListener("click", (e) => {
    if (!e.target.closest('[data-act="fullscreen"]')) lockLandscape();
  }, true);

  let returnTo = "menu";
  function back() {
    if (adPlaying) return;
    if (screen === "play") { bank(); show("pause"); }
    else if (screen === "pause" || screen === "lifeLost") show("play");
    else if (screen === "settings" && game) show("pause");
    else if (["levels", "garage", "upgrades", "coins", "settings", "help", "missions", "statistics", "about"].includes(screen)) {
      renderer.setShip(shipById(save.selected));
      previewView = "Spin";
      show(returnTo);
    }
  }

  async function action(name, arg) {
    switch (name) {
      case "play": return start("level", save.unlockedLevel);
      case "survival": return start("endless");
      case "level": return start("level", Number(arg));
      case "again": return start(game.mode, game.level && game.level.n);
      case "go":
        if (arg === "garage") previewShip = save.selected;
        return show(arg);
      case "back": return back();
      case "resume": return show("play");
      case "menu": return toMenu();
      case "quit": return finish(false);
      case "fullscreen": fullscreen(); return;
      case "claim": PROGRESS.claim(arg); break;
      case "export": $("#saveText").value = SAVE.exportText(); $("#saveText").select(); return;
      case "import":
        if (game) return toast("Finish your run before importing");
        if (!SAVE.importText($("#saveText").value)) return toast("That save text is not valid");
        removeEventListener("pagehide", bank);
        return location.reload();
      case "ship": previewShip = arg; renderer.setShip(shipById(arg)); return rerender();
      case "step": {
        const n = DATA.SHIPS.length, next = DATA.SHIPS[(DATA.SHIPS.indexOf(shipById(previewShip)) + Number(arg) + n) % n];
        previewShip = next.id; renderer.setShip(next); return rerender();
      }
      case "drive":
        if (!save.owned.includes(previewShip)) return;
        save.selected = previewShip; SAVE.save();
        return start("level", save.unlockedLevel);
      case "preview": previewView = arg; return rerender();
      case "select": save.selected = previewShip; break;
      case "buy": {
        const s = shipById(previewShip);
        if (save.owned.includes(s.id) || !canGet(s) || save.coins < s.price) return;
        save.coins -= s.price;
        unlock(s);
        break;
      }
      case "shipAd": {
        const s = shipById(previewShip);
        if (save.owned.includes(s.id) || !canGet(s)) return;
        if (!(await ADS.showRewarded("shipUnlock"))) return toast("No reward: video not completed");
        save.adProgress[s.id] = (save.adProgress[s.id] || 0) + 1;
        if (save.adProgress[s.id] >= s.ads) unlock(s);
        break;
      }
      case "up": {
        const u = SAVE.upgradesFor(save.selected), cost = eco.upgradeCosts[u[arg]];
        if (cost === undefined || save.coins < cost) return;
        save.coins -= cost;
        u[arg]++;
        break;
      }
      case "upAd": {
        const u = SAVE.upgradesFor(save.selected);
        if (u[arg] >= eco.upgradeCosts.length) return;
        if (!(await ADS.showRewarded("shipUpgrade"))) return toast("No upgrade: video not completed");
        u[arg]++;
        break;
      }
      case "coinAd": {
        if (!(await ADS.showRewarded("coins"))) return toast("No reward: video not completed");
        const p = CFG.ads.placements.coins;
        save.coins += p.reward;
        save.coinAdAt = Date.now() + p.cooldownSec * 1000;
        break;
      }
      case "reviveCoins": {
        const cost = eco.reviveCost * Math.pow(2, run.coinRevives);
        if (game.status !== "dead" || save.coins < cost) return;
        save.coins -= cost;
        run.coinRevives++;
        SAVE.save();
        game.revive();
        return show("play");
      }
      case "reviveAd": {
        const place = game.level ? "continueLevel" : "revive";
        if (!(await ADS.showRewarded(place))) return toast("No reward: video not completed");
        run.adRevives++;
        game.revive();
        return show("play");
      }
      case "lifeAd":
        if (!(await ADS.showRewarded("continueLevel"))) return toast("No reward: video not completed");
        game.restoreLife();
        return show("play");
    }
    SAVE.save();
    rerender();
  }
  function unlock(s) {
    save.owned.push(s.id);
    save.selected = s.id;
    toast(s.name + " unlocked");
  }

  /* ---------- events ---------- */
  const input = root.ASTRION_INPUT.create({
    playing: () => screen === "play",
    hyperspace: () => {
      if (screen !== "play" || jumpT > 0 || game.hyperspaceLeft <= 0) return;
      if (!game.hyperspace()) banner("Jump failed");
      jumpT = 2; AUDIO.play("hyperspace");
    },
    back, fullscreen,
  });

  ui.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || el.disabled) return;
    AUDIO.unlock();
    AUDIO.play("click");
    const [name, arg] = el.dataset.act.split(":");
    if (name === "go" && ["menu", "pause"].includes(screen)) returnTo = screen;
    action(name, arg);
  });
  ui.addEventListener("input", (e) => {
    const el = e.target, key = el.dataset.set;
    if (!key) return;
    if (el.type === "checkbox") settings[key] = el.checked;
    else if (el.type === "range" || key === "camera") settings[key] = Number(el.value);
    else settings[key] = el.value;
    if (key === "reduced" && el.checked) settings.shake = false;
    a11y();
    SAVE.save();
    AUDIO.unlock();
    AUDIO.apply();
    renderer.resize();
  });
  $("#pauseBtn").onclick = back;
  window.addEventListener("pointerdown", (e) => {
    AUDIO.unlock();
    if (e.pointerType === "touch" && !document.body.classList.contains("touching")) {
      document.body.classList.add("touching");
      updateTouch();
    }
  });
  window.addEventListener("keydown", () => AUDIO.unlock(), { once: true });
  window.addEventListener("astrion:adstart", () => { adPlaying = true; AUDIO.suspend(true); input.reset(); });
  window.addEventListener("astrion:adend", () => { adPlaying = false; AUDIO.suspend(false); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (screen === "play") back(); bank(); AUDIO.suspend(true); }
    else if (!adPlaying) AUDIO.suspend(false);
  });
  window.addEventListener("pagehide", bank);
  document.addEventListener("fullscreenchange", () => { if (screen === "settings") rerender(); });

  /* ---------- loop ---------- */
  let last = performance.now(), hudAt = 0, bankAt = 0, coinAt = 0, frames = 0, fpsAt = 0;

  function hud() {
    $("#hudMode").textContent = game.level
      ? `Level ${game.level.n} · ${game.tier.name}`
      : `Sector ${game.sector + 1} · ${CORE.EVENT_NAMES[game.event]}`;
    $("#hudStats").textContent = `Score ${game.score} · HP ${Math.max(0, game.lives)}/3 · Health ${game.health()}% · Wave ${game.wave} · HS ${game.hyperspaceLeft}`;
    $("#hudHull").innerHTML = Array.from({ length: game.maxHull }, (_, i) => `<i class="${i < game.ship.hull ? "" : "off"}"></i>`).join("");
    $("#hudTime").textContent = game.level ? clock(game.level.duration - game.time + 0.99) : clock(game.time);
    $("#hudBar").style.width = (game.level ? (game.time / game.level.duration) * 100 : ((game.time % 180) / 180) * 100) + "%";
    $('#touch [data-hold="hyper"]').classList.toggle("hidden", game.hyperspaceLeft <= 0);
    renderer.radar($("#radar"), game);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (screen === "play" && phonePortrait.matches) back();
    const controls = input.read();
    if (screen === "play" && jumpT > 0) {
      if ((jumpT -= dt) <= 0) $("#scene").animate([{ filter: "brightness(3)" }, { filter: "brightness(1)" }], 400);
    }
    else if (screen === "play" && !adPlaying) {
      const livesBefore = game.lives;
      game.update(dt, controls);
      PROGRESS.tick(dt, game);
      for (const e of game.events) {
        if (e.type !== "hyperspace") AUDIO.play(e.type);
        renderer.effect(e, game);
        if (e.type === "wave") banner("Wave " + e.n);
        if (e.type === "sector") banner(`Sector ${e.n} · ${e.name}`);
      }
      game.events.length = 0;
      if (game.status === "dead") { bank(); hud(); show("dead"); }
      else if (game.status === "won") finish(true);
      else if (game.level && game.lives < livesBefore && CFG.ads.offerOnEveryLifeLost && ADS.available("continueLevel")) show("lifeLost");
      if (now > bankAt) { bank(); bankAt = now + 15000; }
    }
    if (screen === "coins" && now > coinAt && save.coinAdAt > Date.now() - 1000) { coinAt = now + 1000; rerender(); }
    const frozen = screen !== "play" && game;
    renderer.draw(game, frozen ? 0 : dt, now / 1000, screen === "garage" ? previewView : "Spin", game && jumpT > 0 ? 1 - jumpT / 2 : null);
    if (game && now > hudAt) { hud(); hudAt = now + 80; }
    frames++;
    if (now - fpsAt > 1000) {
      $("#fps").textContent = settings.fps ? frames + " fps" : "";
      frames = 0;
      fpsAt = now;
    }
  }

  /* Android / browser Back: pause or go up one screen instead of leaving. */
  history.pushState(null, "");
  addEventListener("popstate", () => {
    if (screen === "menu") return history.back();
    history.pushState(null, "");
    back();
  });

  renderer.setShip(shipById(save.selected));
  show("menu");
  requestAnimationFrame(frame);

  // Read-only hook for automated tests.
  root.ASTRION_DEBUG = { game: () => game, screen: () => screen };
})(window);
