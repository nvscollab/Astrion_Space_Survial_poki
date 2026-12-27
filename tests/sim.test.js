// Run with: node tests/sim.test.js
const assert = require("assert");
const DATA = require("../js/data.js");
const CORE = require("../js/core.js");

let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const idle = { turn: 0, thrust: false, fire: false };
const make = (o) => CORE.createGame(Object.assign({ mode: "level", level: 1, random }, o));
const test = (name, fn) => { fn(); console.log("ok -", name); };

test("15 levels, each longer than the last; 10 unique ships", () => {
  assert.strictEqual(DATA.LEVELS.length, 15);
  DATA.LEVELS.forEach((l, i) => i && assert(l.duration > DATA.LEVELS[i - 1].duration));
  assert.strictEqual(new Set(DATA.SHIPS.map((s) => s.id)).size, 10);
});

test("every level can be completed by surviving its timer", () => {
  for (const l of DATA.LEVELS) {
    const g = make({ level: l.n });
    for (let i = 0; g.status === "playing" && i < 30000; i++) { g.ship.invuln = 9; g.update(0.05, idle); }
    assert.strictEqual(g.status, "won", "level " + l.n);
    assert(Math.abs(g.time - l.duration) < 0.1);
  }
});

test("large rock splits into two medium", () => {
  const g = make();
  const p = g.ship;
  g.rocks = [{ id: 999, size: "large", x: p.x, y: p.y - 80, vx: 0, vy: 0, radius: 40, hp: 1, rot: 0, rotSpeed: 0 }];
  for (let i = 0; i < 10; i++) g.update(0.02, { fire: true });
  assert(g.score >= 20);
  assert(g.rocks.filter((r) => r.size === "medium").length >= 1);
});

test("durability absorbs hits, then a life is lost, then revive continues the level", () => {
  const g = make({ durability: 2 });
  const hitIt = () => { g.ship.invuln = 0; g.damageShip(); };
  hitIt(); hitIt();
  assert.strictEqual(g.lives, 3);
  hitIt();
  assert.strictEqual(g.lives, 2);
  while (g.status === "playing") hitIt();
  g.time = 30;
  g.revive();
  assert.deepStrictEqual([g.status, g.lives, g.time], ["playing", 1, 30]);
});

test("hyperspace spends a charge; none on hard", () => {
  const g = make();
  g.hyperspace();
  assert.strictEqual(g.hyperspaceLeft, 2);
  assert.strictEqual(make({ level: 11 }).hyperspaceLeft, 0);
});

test("6-hour endless session stays bounded", () => {
  const g = make({ mode: "endless" });
  const events = new Set();
  let maxRocks = 0, maxShots = 0;
  for (let i = 0; i < 6 * 3600 * 20; i++) {
    g.ship.invuln = 9;
    g.update(0.05, { turn: 0.3, thrust: i % 100 < 30, fire: true });
    events.add(g.event);
    maxRocks = Math.max(maxRocks, g.rocks.length);
    maxShots = Math.max(maxShots, g.bullets.length + g.ufoBullets.length);
    g.events.length = 0;
  }
  assert(g.time > 21599);
  assert(maxRocks <= 120, "rocks " + maxRocks);
  assert(maxShots < 60);
  assert.strictEqual(events.size, 5);
  assert([g.ship.x, g.ship.y, g.score].every(Number.isFinite));
  console.log("    peak rocks", maxRocks, "score", g.score);
});

test("3 HP on every tier, health percentage, distinct shots", () => {
  for (const level of [1, 6, 11]) assert.deepStrictEqual([make({ level }).lives, make({ level }).health()], [3, 100]);
  const g = make(), seen = [g.health()];
  while (g.status === "playing") { g.ship.invuln = 0; g.damageShip(); seen.push(g.health()); }
  assert.deepStrictEqual(seen, [100, 67, 33, 0]);
  assert.strictEqual(new Set(DATA.SHIPS.map((s) => s.shot.name)).size, 10);
});
