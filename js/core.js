/*
 * Game simulation: no DOM, no rendering, no ads. Built on the original 2D Asteroids logic
 * (same constants, splitting, scores, UFO, hyperspace, wrapping). The renderer shows it in 3D.
 */
(function (root) {
  "use strict";
  const DATA = root.ASTRION_DATA || require("./data.js");

  const WORLD = 1300;
  const ROCK_RADII = { large: 40, medium: 24, small: 12 };
  const ROCK_SCORES = { large: 20, medium: 50, small: 100 };
  const ROCK_MASS = { large: 1, medium: 0.6, small: 0.3 };
  const BULLET_LIFE = 1.15, BULLET_SPEED = 420, SHIP_RADIUS = 18, INVULN = 2.0;
  const ROT_SPEED = 3.6, THRUST = 260, DRAG = 0.985, MAX_SPEED = 320;
  const MAX_ROCKS = 110;
  const HP = 3;
  const SECTOR_SECONDS = 180;
  // Endless mode cycles through these so long sessions keep changing.
  const EVENTS = ["drift", "shower", "belt", "iron", "patrol"];
  const EVENT_NAMES = { drift: "Open Drift", shower: "Meteor Shower", belt: "Dense Belt", iron: "Iron Field", patrol: "Saucer Patrol" };

  const wrap = (v) => ((v % WORLD) + WORLD) % WORLD;
  /** Shortest signed offset from a to b on the wrapping field. */
  const delta = (a, b) => wrap(b - a + WORLD / 2) - WORLD / 2;
  const hit = (ax, ay, ar, bx, by, br) => Math.hypot(delta(ax, bx), delta(ay, by)) < ar + br;

  function createGame(opts) {
    const rand = opts.random || Math.random;
    const mode = opts.mode;                       // "level" | "endless"
    const level = mode === "level" ? DATA.LEVELS[opts.level - 1] : null;
    const ship = opts.ship || DATA.SHIPS[0];
    const weapon = opts.weapon || 0, durability = opts.durability || 0;
    const tierKey = level ? level.tier : "medium";
    const tier = DATA.TIERS[tierKey];
    const maxHull = 1 + durability + ship.hull;

    const s = {
      mode, level, tier, weapon, durability, shipDef: ship,
      score: 0, lives: HP, wave: 1, time: 0,
      hyperspaceLeft: tier.hyperspace, maxHull,
      status: "playing",                          // "playing" | "dead" | "won"
      ship: null, rocks: [], bullets: [], ufo: null, ufoBullets: [],
      fireCooldown: 0, spawnTimer: 0, sector: 0, event: "drift",
      events: [],                                 // consumed by audio/visuals
      nextId: 1,
    };
    const emit = (type, data) => { if (s.events.length < 100) s.events.push(Object.assign({ type }, data)); };

    function makeShip(x, y) {
      return { x, y, vx: 0, vy: 0, angle: -Math.PI / 2, invuln: INVULN, hull: maxHull, thrusting: false };
    }

    /** 0..1, rises quickly at first and then levels off, so hour 6 is hard but still playable. */
    s.intensity = () => (level ? (level.n - 1) / 14 : 1 - Math.exp(-s.time / 900));

    function speedMul() {
      if (level) return tier.speed * level.speedMul;
      return 0.85 + 0.65 * s.intensity();
    }
    function targetMass() {
      let m = level ? level.density : 11 + 13 * s.intensity();
      if (!level && s.event === "belt") m *= 1.4;
      // breathing rhythm: a short lull every 75 s
      if (s.time % 75 > 62) m *= 0.65;
      return m;
    }

    function makeRock(size, x, y, mul, heading) {
      const angle = heading === undefined ? rand() * Math.PI * 2 : heading;
      const speed = (20 + rand() * 50) * mul;
      let armorChance = level ? level.armored : 0.04 + 0.14 * s.intensity();
      if (!level && s.event === "iron") armorChance = 0.6;
      const armored = size !== "small" && rand() < armorChance;
      return {
        id: s.nextId++, size, x: wrap(x), y: wrap(y),
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        radius: ROCK_RADII[size], armored, hp: armored ? (size === "large" ? 4 : 3) : 1,
        rot: rand() * 6.28, rotSpeed: (rand() - 0.5) * 1.5, shape: Math.floor(rand() * 6),
      };
    }

    /** Spawn around the ship, never closer than minDist; some drift towards the player. */
    function spawnRock(minDist, maxDist) {
      if (s.rocks.length >= MAX_ROCKS) return;
      const a = rand() * Math.PI * 2, d = minDist + rand() * (maxDist - minDist);
      const x = s.ship.x + Math.cos(a) * d, y = s.ship.y + Math.sin(a) * d;
      const inbound = rand() < 0.45 ? a + Math.PI + (rand() - 0.5) * 0.7 : undefined;
      let size = "large", mul = speedMul();
      if (!level && s.event === "shower") { size = rand() < 0.5 ? "small" : "medium"; mul *= 1.8; }
      s.rocks.push(makeRock(size, x, y, mul, inbound));
    }

    function splitRock(rock) {
      let next = rock.size === "large" ? "medium" : rock.size === "medium" ? "small" : null;
      // Weapon power 4+: a chance to vaporize medium rocks outright.
      if (next === "small" && weapon >= 4 && rand() < (weapon - 3) * 0.3) next = null;
      if (!next) return [];
      const mul = speedMul() * 1.15;
      return [makeRock(next, rock.x, rock.y, mul), makeRock(next, rock.x, rock.y, mul)];
    }

    function fire() {
      if (s.status !== "playing" || s.fireCooldown > 0) return;
      const p = s.ship;
      s.bullets.push({
        x: wrap(p.x + Math.cos(p.angle) * 24), y: wrap(p.y + Math.sin(p.angle) * 24),
        vx: Math.cos(p.angle) * BULLET_SPEED + p.vx * 0.2,
        vy: Math.sin(p.angle) * BULLET_SPEED + p.vy * 0.2,
        life: BULLET_LIFE * (1 + weapon * 0.05), radius: 2 + weapon * 0.8,
        damage: 1 + weapon * 0.6, pierce: weapon >= 2 ? 1 : 0, last: 0,
      });
      s.fireCooldown = (tier.fireCd / 1000) * (1 - weapon * 0.07) * (opts.fireRate || 1);
      emit("fire");
    }

    function hyperspace() {
      if (s.status !== "playing" || s.hyperspaceLeft <= 0) return false;
      const p = s.ship;
      let placed = false;
      for (let i = 0; i < 12 && !placed; i++) {
        const x = rand() * WORLD, y = rand() * WORLD;
        if (s.rocks.every((r) => !hit(x, y, SHIP_RADIUS + 8, r.x, r.y, r.radius))) {
          Object.assign(p, { x, y, vx: 0, vy: 0, invuln: INVULN * 0.5 });
          placed = true;
        }
      }
      s.hyperspaceLeft--;                          // as before: a failed jump still costs a charge
      emit("hyperspace");
      return placed;
    }

    function damageShip() {
      const p = s.ship;
      if (p.invuln > 0 || s.status !== "playing") return;
      p.hull--;
      if (p.hull > 0) {
        p.invuln = 1.2;
        emit("hull", { x: p.x, y: p.y });
        return;
      }
      s.lives--;
      s.bullets = [];
      s.ufoBullets = [];
      emit("destroyed", { x: p.x, y: p.y });
      if (s.lives <= 0) { s.status = "dead"; return; }
      s.ship = makeShip(p.x, p.y);
    }

    function revive() {
      if (s.status !== "dead") return;
      s.status = "playing";
      s.lives = 1;
      s.ship = makeShip(s.ship.x, s.ship.y);
      s.ship.invuln = 3;
      clearAround(260);
      s.ufo = null;
      s.ufoBullets = [];
    }
    function clearAround(radius) {
      s.rocks = s.rocks.filter((r) => !hit(s.ship.x, s.ship.y, radius, r.x, r.y, r.radius));
    }

    function updateUfo(dt) {
      const wanted = level ? level.ufo : s.time > 120;
      const rate = !level && s.event === "patrol" ? 0.35 : 0.08; // spawns per second
      const p = s.ship;
      if (!s.ufo && wanted && rand() < rate * dt) {
        const side = rand() < 0.5 ? -1 : 1;
        s.ufo = {
          x: wrap(p.x + side * 450), y: wrap(p.y + (rand() - 0.5) * 400),
          vx: -side * (70 + rand() * 40) * tier.speed, vy: (rand() - 0.5) * 30,
          r: 14, fireTimer: 1.2, life: 14,
        };
        emit("ufo");
      }
      const u = s.ufo;
      if (!u) return;
      u.x = wrap(u.x + u.vx * dt);
      u.y = wrap(u.y + u.vy * dt);
      u.life -= dt;
      u.fireTimer -= dt;
      const dx = delta(u.x, p.x), dy = delta(u.y, p.y);
      if (u.fireTimer <= 0 && Math.hypot(dx, dy) < 600) {
        const a = Math.atan2(dy, dx) + (rand() - 0.5) * 0.12, v = 180 * tier.speed;
        s.ufoBullets.push({ x: u.x, y: u.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 3 });
        u.fireTimer = tier.ufoFireMs / 1000;
      }
      if (u.life <= 0) s.ufo = null;
    }

    function director(dt) {
      if (!level) {
        const sector = Math.floor(s.time / SECTOR_SECONDS);
        if (sector !== s.sector) {
          s.sector = sector;
          // Sectors 1-4 show each event once; afterwards pick any except the current one.
          const options = EVENTS.filter((e) => e !== s.event);
          s.event = sector < EVENTS.length ? EVENTS[sector] : options[Math.floor(rand() * options.length)];
          s.hyperspaceLeft = Math.min(3, s.hyperspaceLeft + 1);
          s.ship.hull = maxHull;
          if (sector % 5 === 0) s.lives = Math.min(HP, s.lives + 1);
          emit("sector", { name: EVENT_NAMES[s.event], n: sector + 1 });
        }
      }
      // Recycle rocks that drifted to the far side so pressure stays around the player.
      const p = s.ship;
      let mass = 0;
      for (const r of s.rocks) mass += ROCK_MASS[r.size];
      s.spawnTimer -= dt;
      if (s.rocks.length === 0) {
        // Original rule: clearing the field starts the next wave.
        s.wave++;
        s.score += 100 * s.wave;
        p.invuln = Math.max(p.invuln, INVULN);
        for (let i = 0; i < tier.startRocks + Math.min(8, s.wave - 1); i++) spawnRock(260, 560);
        emit("wave", { n: s.wave });
      } else if (mass < targetMass() && s.spawnTimer <= 0) {
        spawnRock(440, 620);
        s.spawnTimer = !level && s.event === "shower" ? 0.3 : 0.9;
      }
    }

    function update(dt, input) {
      if (s.status !== "playing") return;
      const p = s.ship;
      s.time += dt;
      p.invuln = Math.max(0, p.invuln - dt);
      if (s.fireCooldown > 0) s.fireCooldown -= dt;

      // Steering: -1..1 from keys/stick, or a target heading from mouse/touch stick.
      const rate = ROT_SPEED * ship.turn * dt;
      if (input.heading !== null && input.heading !== undefined) {
        const diff = Math.atan2(Math.sin(input.heading - p.angle), Math.cos(input.heading - p.angle));
        p.angle += Math.max(-rate, Math.min(rate, diff));
      } else {
        p.angle += Math.max(-1, Math.min(1, input.turn || 0)) * rate;
      }
      const boost = Math.min(1.2, tier.speed) * ship.speed;
      p.thrusting = !!input.thrust;
      if (p.thrusting) {
        p.vx += Math.cos(p.angle) * THRUST * boost * dt;
        p.vy += Math.sin(p.angle) * THRUST * boost * dt;
      }
      const sp = Math.hypot(p.vx, p.vy), max = MAX_SPEED * boost;
      if (sp > max) { p.vx *= max / sp; p.vy *= max / sp; }
      const drag = Math.pow(DRAG, dt * 60);
      p.vx *= drag;
      p.vy *= drag;
      p.x = wrap(p.x + p.vx * dt);
      p.y = wrap(p.y + p.vy * dt);
      if (input.fire) fire();

      for (const list of [s.bullets, s.ufoBullets]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const b = list[i];
          b.life -= dt;
          b.x = wrap(b.x + b.vx * dt);
          b.y = wrap(b.y + b.vy * dt);
          if (b.life <= 0) list.splice(i, 1);
        }
      }
      for (const r of s.rocks) {
        r.x = wrap(r.x + r.vx * dt);
        r.y = wrap(r.y + r.vy * dt);
        r.rot += r.rotSpeed * dt;
      }
      updateUfo(dt);

      // Shots vs rocks and UFO
      for (let bi = s.bullets.length - 1; bi >= 0; bi--) {
        const b = s.bullets[bi];
        let used = false;
        for (let ri = s.rocks.length - 1; ri >= 0; ri--) {
          const r = s.rocks[ri];
          if (r.id === b.last || !hit(b.x, b.y, b.radius, r.x, r.y, r.radius)) continue;
          r.hp -= b.damage;
          b.last = r.id;
          if (r.hp <= 0) {
            s.score += ROCK_SCORES[r.size] * (r.armored ? 2 : 1);
            s.rocks.splice(ri, 1, ...splitRock(r));
            emit("break", { x: r.x, y: r.y, size: r.size });
            if (r.size === "small" && b.pierce > 0) { b.pierce--; continue; }
          } else {
            emit("clang", { x: r.x, y: r.y });
          }
          used = true;
          break;
        }
        if (!used && s.ufo && hit(b.x, b.y, b.radius, s.ufo.x, s.ufo.y, s.ufo.r)) {
          s.score += 200;
          emit("break", { x: s.ufo.x, y: s.ufo.y, size: "large" });
          s.ufo = null;
          used = true;
        }
        if (used) s.bullets.splice(bi, 1);
      }

      // Ship vs rocks, UFO, UFO shots
      for (const r of s.rocks) {
        if (hit(s.ship.x, s.ship.y, SHIP_RADIUS, r.x, r.y, r.radius)) { damageShip(); break; }
      }
      if (s.ufo && hit(s.ship.x, s.ship.y, SHIP_RADIUS, s.ufo.x, s.ufo.y, s.ufo.r)) damageShip();
      for (let i = s.ufoBullets.length - 1; i >= 0; i--) {
        const b = s.ufoBullets[i];
        if (hit(s.ship.x, s.ship.y, SHIP_RADIUS, b.x, b.y, 3)) {
          s.ufoBullets.splice(i, 1);
          damageShip();
          break;
        }
      }

      if (s.status !== "playing") return;
      if (level && s.time >= level.duration) { s.status = "won"; emit("won"); return; }
      director(dt);
    }

    s.ship = makeShip(WORLD / 2, WORLD / 2);
    const initial = level ? Math.round(level.density) : 8;
    for (let i = 0; i < initial; i++) spawnRock(200, 580);

    s.health = () => Math.max(0, Math.round(100 * ((s.lives - 1) * maxHull + s.ship.hull) / (HP * maxHull)));
    s.update = update;
    s.hyperspace = hyperspace;
    s.revive = revive;
    s.restoreLife = () => { s.lives++; s.ship.invuln = 3; clearAround(200); };
    s.damageShip = damageShip;
    return s;
  }

  root.ASTRION_CORE = { createGame, WORLD, delta, wrap, EVENT_NAMES };
  if (typeof module !== "undefined") module.exports = root.ASTRION_CORE;
})(typeof window !== "undefined" ? window : globalThis);
