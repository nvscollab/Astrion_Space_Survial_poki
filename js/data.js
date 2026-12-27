/* Static game data: ships, difficulty tiers, levels. */
(function (root) {
  "use strict";
  // Carried over from the original easy / medium / hard presets.
  const TIERS = {
    easy:   { name: "Easy",   lives: 5, startRocks: 3, speed: 0.8,  fireCd: 220, ufo: false, hyperspace: 3, ufoFireMs: 1400 },
    medium: { name: "Medium", lives: 3, startRocks: 4, speed: 1.0,  fireCd: 180, ufo: true,  hyperspace: 1, ufoFireMs: 1100 },
    hard:   { name: "Hard",   lives: 2, startRocks: 5, speed: 1.35, fireCd: 140, ufo: true,  hyperspace: 0, ufoFireMs: 700 },
  };

  const DURATIONS = [45, 60, 75, 90, 105, 120, 140, 160, 180, 200, 225, 250, 280, 320, 360];
  const LEVELS = DURATIONS.map((duration, i) => {
    const n = i + 1;
    const tier = n <= 5 ? "easy" : n <= 10 ? "medium" : "hard";
    const step = i % 5;
    return {
      n, tier, duration,
      density: 10 + i * 0.9,               // asteroid "mass" kept in the field
      speedMul: 1 + step * 0.06,
      armored: n < 4 ? 0 : Math.min(0.3, (n - 3) * 0.025),
      ufo: TIERS[tier].ufo && n >= 7,
    };
  });

  // speed / turn / hull are modifiers on top of the base flight model.
  const SHIPS = [
    { id: "pioneer",  name: "Pioneer",  style: "Arrowhead scout",        price: 0,    ads: 0,  speed: 1.00, turn: 1.00, hull: 0, color: 0x1e90ff },
    { id: "manta",    name: "Manta",    style: "Flowing flying wing",    price: 600,  ads: 3,  speed: 1.03, turn: 1.08, hull: 0, color: 0x14e0c8 },
    { id: "trident",  name: "Trident",  style: "Three-prong cruiser",    price: 1000, ads: 4,  speed: 1.05, turn: 1.00, hull: 0, color: 0xff8a14 },
    { id: "halo",     name: "Halo",     style: "Ring-drive explorer",    price: 1600, ads: 5,  speed: 1.02, turn: 1.15, hull: 0, color: 0xa855f7 },
    { id: "bastion",  name: "Bastion",  style: "Armored hauler",         price: 2200, ads: 6,  speed: 0.92, turn: 0.90, hull: 2, color: 0x8fce12 },
    { id: "needle",   name: "Needle",   style: "Long-nose racer",        price: 2800, ads: 7,  speed: 1.18, turn: 1.00, hull: 0, color: 0xef2233 },
    { id: "twinhull", name: "Gemini",   style: "Twin-hull catamaran",    price: 3500, ads: 8,  speed: 1.06, turn: 1.04, hull: 1, color: 0xe6ecf5 },
    { id: "saucer",   name: "Orbit",    style: "Domed disc",             price: 4200, ads: 9,  speed: 1.00, turn: 1.25, hull: 1, color: 0x12a54a },
    { id: "scythe",   name: "Scythe",   style: "Forward-swept crescent", price: 5200, ads: 10, speed: 1.12, turn: 1.18, hull: 0, color: 0xff4fb4 },
    { id: "monolith", name: "Monolith", style: "Crystal core vessel",    price: 6500, ads: 12, speed: 1.08, turn: 1.10, hull: 2, color: 0xffd21f },
  ];

  // Visual only: damage, fire rate and hit radius are the same for every ship.
  // [hull paint, shot name, shot colour, shape, length, width, streaks]
  [[0x8a5a44,"Pulse bolt",0x1e90ff,"orb",9,1.2,1],[0x2f6f73,"Twin wave",0x14e0c8,"orb",7,.8,2],
   [0x8c3b2e,"Triple lance",0xff8a14,"orb",8,.6,3],[0x57468a,"Ring pulse",0xa855f7,"ring",3.5,3.5,1],
   [0x55663a,"Heavy slug",0x8fce12,"orb",5,3,1],[0x8f2338,"Needle beam",0xef2233,"orb",18,.5,1],
   [0x2e4f8f,"Paired darts",0xe6ecf5,"gem",7,1.4,2],[0x2b7a55,"Spinning disc",0x12a54a,"disc",4,4,1],
   [0x6d2b4f,"Crescent arc",0xff4fb4,"arc",4,4,1],[0x8a6a1f,"Crystal shard",0xffd21f,"gem",8,3,1]]
    .forEach(([paint,name,color,shape,len,width,n],i)=>Object.assign(SHIPS[i],{paint,shot:{name,color,shape,len,width,n}}));

  root.ASTRION_DATA = { TIERS, LEVELS, SHIPS };
  if (typeof module !== "undefined") module.exports = root.ASTRION_DATA;
})(typeof window !== "undefined" ? window : globalThis);
