/* Procedural 3D assets. Ships point along +X, about 34 units long, +Y up. */
(function (root) {
  "use strict";
  const T = root.THREE, G = root.ASTRION_GFX;
  let panels = null;
  const PI = Math.PI;

  function materials(accent, paint) {
    panels = panels || G.panelTexture();
    const std = (o, scale, bump, tint) => G.detail(new T.MeshStandardMaterial(o), panels, scale, bump, tint);
    const lamp = (c, boost) => { const m = new T.MeshBasicMaterial({ color: c }); m.color.multiplyScalar(boost); return m; };
    return {
      hull: std({ color: paint || accent, metalness: 0.55, roughness: 0.3, envMapIntensity: 1.6, side: T.DoubleSide }, 0.07, 0.6, 0.3),
      trim: std({ color: 0xc9d4e4, metalness: 0.7, roughness: 0.25, envMapIntensity: 1.6, side: T.DoubleSide }, 0.09, 0.5, 0.25),
      dark: std({ color: 0x0b0c0f, metalness: 0.8, roughness: 0.5, flatShading: true, envMapIntensity: 1.4 }, 0.1, 1, 0.5),
      glass: new T.MeshPhysicalMaterial({ color: 0x0b2a45, metalness: 0.9, roughness: 0.04, clearcoat: 1, envMapIntensity: 2.2 }),
      light: lamp(accent, 1.2),
      white: lamp(0xdff6ff, 1.7),
      red: lamp(0xff2233, 3),
      green: lamp(0x22ff77, 2.5),
    };
  }

  /* ---------- geometry helpers ---------- */
  function add(g, geo, material, x, y, z) {
    const m = new T.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    g.add(m);
    return m;
  }
  /** Extruded and bevelled top-view outline. pts are [x (forward), z (side)]. */
  function plate(g, pts, thick, material, y, bevel) {
    const shape = new T.Shape(pts.map((p) => new T.Vector2(p[0], -p[1])));
    const b = bevel === undefined ? 0.7 : bevel;
    const geo = new T.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3 });
    geo.rotateX(-PI / 2);
    return add(g, geo, material, 0, (y || 0) - thick / 2, 0);
  }
  /** Surface of revolution around X. profile = [[x, radius], ...] from tail to nose. */
  const lathe = (profile, seg) => new T.LatheGeometry(profile.map((p) => new T.Vector2(Math.max(0.01, p[1]), p[0])), seg || 32).rotateZ(-PI / 2);
  const ball = (r, sx, sy, sz) => new T.SphereGeometry(r, 32, 20).scale(sx || 1, sy || 1, sz || 1);
  const torus = (r, t, seg) => new T.TorusGeometry(r, t, 12, seg || 64);
  const box = (x, y, z) => new T.BoxGeometry(x, y, z);
  const mirror = (pts) => pts.concat(pts.slice().reverse().filter((p) => p[1] !== 0).map((p) => [p[0], -p[1]]));
  const strip = (g, material, x, y, z, len, w, angle) => { add(g, box(len, 0.28, w || 0.45), material, x, y, z).rotation.y = angle || 0; };

  /** Small raised hardware scattered over a deck. */
  function greebles(g, m, seed, x0, x1, halfZ, y, count) {
    const rand = G.seeded(seed);
    for (let i = 0; i < count / 2; i++) {
      const x = x0 + rand() * (x1 - x0), z = 0.6 + rand() * halfZ;
      const w = 0.7 + rand() * 2.4, d = 0.5 + rand() * 1.4, h = 0.25 + rand() * 0.7;
      const mat = rand() < 0.6 ? m.dark : m.hull, round = rand() < 0.3;
      for (const s of [-1, 1]) add(g, round ? new T.CylinderGeometry(d * 0.6, d * 0.6, h, 10) : box(w, h, d), mat, x, y + h / 2, z * s);
    }
  }
  /** Angular engine housing with a lit throat; records where the flame starts. */
  function nozzle(g, m, engines, x, y, z, r) {
    add(g, new T.CylinderGeometry(r * 0.95, r * 1.2, r * 2.2, 8, 1, true).rotateZ(-PI / 2), m.dark, x, y, z);
    add(g, new T.CircleGeometry(r * 0.75, 8).rotateY(-PI / 2), m.light, x - r * 0.8, y, z);
    engines.push({ x: x - r * 1.1, y, z, r });
  }
  const nav = (g, m, x, y, z) => {
    add(g, ball(0.55), z < 0 ? m.red : m.green, x, y, z);
  };
  const cockpit = (g, m, x, y, r, sx, sy) => {
    add(g, ball(r, sx, sy, 1), m.glass, x, y, 0);
    add(g, torus(r, 0.22, 48).rotateX(PI / 2).scale(sx, 1, 1), m.dark, x, y, 0);
  };

  /** Faceted stealth hull lofted through sections [x, halfWidth, top, bottom], tail to nose. */
  function loft(g, sec, mat, y, z) {
    const ring = ([x, w, t, b]) => [[0, t], [0.55, t * 0.65], [1, 0], [0.55, -b], [0, -b], [-0.55, -b], [-1, 0], [-0.55, t * 0.65]].map(([k, h]) => [x, h, k * w]);
    const R = sec.map(ring), p = [], tri = (...v) => v.forEach((q) => p.push(...q));
    for (let s = 0; s < R.length - 1; s++) for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      tri(R[s][i], R[s][j], R[s + 1][i]); tri(R[s][j], R[s + 1][j], R[s + 1][i]);
    }
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, n = R.length - 1;
      tri([sec[0][0], 0, 0], R[0][j], R[0][i]); tri([sec[n][0], 0, 0], R[n][i], R[n][j]);
    }
    const geo = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(p, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
    geo.computeVertexNormals();
    return add(g, geo, mat, 0, y || 0, z || 0);
  }
  /** Thin light bar between two top-view points. */
  const edge = (g, m, a, b, y) => strip(g, m.light, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.85, 0.4, -Math.atan2(b[1] - a[1], b[0] - a[0]));
  /** Mirrored angular wing; its first edge carries the ship's light. */
  function wing(g, m, pts, y, thick) {
    for (const s of [-1, 1]) {
      const q = pts.map(([x, z]) => [x, z * s]);
      plate(g, q, thick || 0.7, m.hull, y || 0, 0.2);
      edge(g, m, q[0], q[1], (y || 0) + (thick || 0.7) / 2 + 0.35);
    }
  }
  const fin = (g, m, x, y, z, lean) => {
    const f = add(g, box(6, 5, 0.35), m.hull, x, y + 2, z);
    f.rotation.set(lean, 0, 0.6);
    add(g, box(3.5, 0.3, 0.45), m.light, x - 1.6, y + 4.3, z + Math.sin(lean) * 2.3);
  };
  /** Main fuselage with faceted canopy, spine light and surface hardware. */
  function body(g, m, sec, seed) {
    loft(g, sec, m.hull);
    const nose = sec[sec.length - 1][0], tail = sec[0][0], top = Math.max(...sec.map((s) => s[2]));
    loft(g, [[-1, 1.7, 0.4, 0], [3, 1.6, 1.5, 0], [10, 0.3, 0.2, 0]], m.glass, top * 0.85);
    strip(g, m.light, (tail - 2) / 2, top + 0.15, 0, Math.abs(tail) * 0.6, 0.3);
    greebles(g, m, seed, tail + 2, Math.min(0, nose), 2, top * 0.7, 20);
  }
  const pod = (g, m, e, z, x0, x1, r) => {
    for (const s of [-1, 1]) {
      loft(g, [[x0, r, r, r], [(x0 + x1) / 2, r * 1.15, r, r], [x1, 0.2, 0.2, 0.2]], m.hull, 0, z * s);
      strip(g, m.light, (x0 + x1) / 2 - 1, r + 0.2, z * s, (x1 - x0) * 0.35, 0.35);
      nozzle(g, m, e, x0 - 0.5, 0, z * s, r * 0.75);
    }
  };

  /* Redesigned fleet: painted armour, white ceramic trim and a different silhouette for every ship. */
  const W = (g, m, pts, mat, y, t) => { for (const s of [-1, 1]) { const q = pts.map(([x, z]) => [x, z * s]); plate(g, q, t || 0.9, mat, y || 0, 0.45); edge(g, m, q[0], q[1], (y || 0) + (t || 0.9) / 2 + 0.6); } };
  const hullL = (g, m, prof, sy, sz, mat, y, z) => add(g, lathe(prof).scale(1, sy, sz), mat || m.hull, 0, y || 0, z || 0);
  const jet = (g, m, e, z, x, r, y) => nozzle(g, m, e, x, y || 0, z, r);
  const ring = (g, mat, r, t, x, y, z, seg) => add(g, torus(r, t, seg).rotateY(PI / 2), mat, x, y || 0, z || 0);
  const builders = {
    pioneer(g, m, e) { // swept interceptor with canards
      hullL(g, m, [[-13, 3.5], [-4, 4.2], [10, 2.4], [22, 0]], 0.7, 1); cockpit(g, m, 4, 2.6, 2.4, 2.2, 0.8);
      W(g, m, [[4, 3], [-12, 17], [-16, 17], [-10, 3]], m.hull); W(g, m, [[15, 2], [10, 8], [8, 8], [9, 2]], m.trim);
      for (const z of [-4, 4]) { fin(g, m, -10, 1, z, z / 9); jet(g, m, e, z * 0.7, -13, 1.8); }
    },
    manta(g, m, e) { // one broad curved wing
      plate(g, mirror([[16, 0], [12, 7], [2, 17], [-12, 26], [-8, 13], [-13, 6], [-9, 0]]), 1.6, m.hull, 0, 1.4);
      hullL(g, m, [[-12, 2], [0, 5], [17, 1]], 0.6, 1, m.trim, 0.8); cockpit(g, m, 6, 3, 2.2, 2, 0.8);
      W(g, m, [[8, 9], [-10, 23], [-9, 20], [4, 9]], m.trim, 1.4, 0.4); for (const z of [-4, 4]) jet(g, m, e, z, -13, 1.8);
    },
    trident(g, m, e) { // three long prongs
      for (const z of [-10, 0, 10]) { hullL(g, m, [[-12, 2.6], [2, 2.8], [z ? 18 : 27, 0]], 0.8, 1, m.hull, 0, z); strip(g, m.light, 2, 2.6, z, 12, 0.4); jet(g, m, e, z, -13, 1.9); }
      plate(g, mirror([[4, 0], [-1, 11], [-8, 11], [-6, 0]]), 1.2, m.trim, 0); cockpit(g, m, 3, 2.4, 2, 2, 0.9);
    },
    halo(g, m, e) { // double ring drive
      hullL(g, m, [[-13, 2], [0, 3.8], [22, 0]], 1, 1); cockpit(g, m, 8, 2.6, 1.8, 2.2, 0.8);
      ring(g, m.hull, 14, 1.7, -4); ring(g, m.light, 14, 0.35, -2); ring(g, m.trim, 8, 0.9, -9);
      for (const z of [-8, 8]) plate(g, [[-3, 0], [-3, z * 1.7], [-7, z * 1.7], [-9, 0]], 0.7, m.trim, 0);
      jet(g, m, e, 0, -14, 2.4);
    },
    bastion(g, m, e) { // blocky armoured gunship
      plate(g, mirror([[17, 0], [17, 5], [9, 9], [-14, 9], [-14, 0]]), 6, m.hull, 0, 1.2);
      plate(g, mirror([[9, 0], [5, 5], [-9, 5], [-9, 0]]), 3, m.trim, 4.5); cockpit(g, m, 6, 6, 2.6, 1.5, 0.7);
      for (const z of [-14, 14]) { add(g, box(20, 5, 5), m.hull, -3, 0, z); add(g, box(14, 1.2, 1.2), m.dark, 12, 0, z); strip(g, m.light, -3, 2.8, z, 16, 0.8); jet(g, m, e, z, -14, 2.3); }
      for (const z of [-4, 4]) jet(g, m, e, z, -16, 2.3);
    },
    needle(g, m, e) { // very long racer
      hullL(g, m, [[-18, 2.6], [-8, 3.2], [8, 1.6], [34, 0]], 0.8, 1); cockpit(g, m, -3, 2.4, 1.6, 3, 0.8);
      W(g, m, [[-6, 2], [-22, 13], [-24, 13], [-16, 2]], m.trim); fin(g, m, -13, 1.5, 0, 0);
      ring(g, m.light, 3.4, 0.3, 8); for (const z of [-6, 6]) { hullL(g, m, [[-20, 1.6], [-8, 0]], 1, 1, m.hull, 0, z); jet(g, m, e, z, -20, 1.4); }
      jet(g, m, e, 0, -19, 2.4);
    },
    twinhull(g, m, e) { // two hulls and a bridge
      for (const z of [-10, 10]) { hullL(g, m, [[-15, 3], [-2, 4], [21, 0.4]], 0.85, 1, m.hull, 0, z); strip(g, m.light, 1, 3.6, z, 14, 0.6); jet(g, m, e, z, -16, 2.4); fin(g, m, -10, 2, z, z / 25); }
      plate(g, mirror([[8, 0], [3, 10], [-6, 10], [-2, 0]]), 1.4, m.trim, 0); hullL(g, m, [[-6, 2], [2, 3], [12, 0]], 0.8, 1, m.trim, 1.5); cockpit(g, m, 3, 3.6, 2, 1.8, 0.8);
    },
    saucer(g, m, e) { // domed disc
      add(g, ball(15, 1, 0.2, 1), m.hull, 0, 0, 0); cockpit(g, m, 1, 2.4, 6, 1, 0.8);
      add(g, torus(15, 0.9, 64).rotateX(PI / 2), m.trim, 0, 0, 0); add(g, torus(10, 0.35, 64).rotateX(PI / 2), m.light, 0, 2.5, 0);
      for (let i = 0; i < 8; i++) add(g, ball(0.8), m.white, Math.cos(i * PI / 4) * 15.6, 0, Math.sin(i * PI / 4) * 15.6);
      for (const z of [-6, 6]) jet(g, m, e, z, -14, 2);
    },
    scythe(g, m, e) { // forward-swept crescent
      plate(g, mirror([[0, 0], [6, 10], [24, 19], [3, 20], [-10, 11], [-8, 0]]), 1.3, m.hull, 0, 0.6);
      W(g, m, [[6, 10], [22, 18], [8, 16]], m.trim, 1.2, 0.5); hullL(g, m, [[-14, 2.6], [-2, 3.8], [15, 0]], 0.8, 1, m.trim, 0.8); cockpit(g, m, 1, 3, 2, 2, 0.8);
      for (const z of [-7, 0, 7]) jet(g, m, e, z, -13, 1.7);
    },
    monolith(g, m, e) { // floating crystal core with four blades
      add(g, new T.OctahedronGeometry(7).scale(1.8, 1, 1), m.light, 2, 0, 0); ring(g, m.trim, 10, 0.8, -3, 0, 0, 6);
      for (const [y, z] of [[9, 0], [-9, 0], [0, 12], [0, -12]]) { hullL(g, m, [[-14, 2.2], [-2, 3], [24, 0]], y ? 1 : 0.55, y ? 0.55 : 1, m.hull, y, z); strip(g, m.light, -3, y + 2, z, 11, 0.5); jet(g, m, e, z, -15, 1.5, y); }
      hullL(g, m, [[-12, 3], [-5, 2.5]], 1, 1, m.dark);
    },
  };

  /** Merge static parts per material: one draw call each. */
  function merge(src) {
    src.updateMatrixWorld(true);
    const buckets = new Map();
    src.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      if (!buckets.has(o.material)) buckets.set(o.material, []);
      buckets.get(o.material).push(geo);
      o.geometry.dispose();
    });
    const out = new T.Group();
    for (const [material, list] of buckets) {
      const mesh = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(list), material);
      mesh.castShadow = mesh.receiveShadow = !material.isMeshBasicMaterial;
      list.forEach((g) => g.dispose());
      out.add(mesh);
      if (material.flatShading) // dark panel edges
        out.add(new T.LineSegments(new T.EdgesGeometry(mesh.geometry, 28), new T.LineBasicMaterial({ color: 0x4a515e, transparent: true, opacity: 0.8 })));
    }
    return out;
  }

  function flameMaterial(color, boost) {
    const c = new T.Color(color).multiplyScalar(boost);
    return new T.ShaderMaterial({
      uniforms: { color: { value: c }, time: { value: 0 } },
      transparent: true, depthWrite: false, blending: T.NormalBlending, side: T.DoubleSide,
      vertexShader: "varying float vK; uniform float time; void main(){ vK = -position.x/10.0; vec3 p = position; p.yz *= 1.0 + 0.12*sin(time*45.0 + position.x*2.2)*vK; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }",
      fragmentShader: "uniform vec3 color; uniform float time; varying float vK; void main(){ float a = pow(clamp(1.0-vK,0.0,1.0), 1.6) * (0.82 + 0.18*sin(vK*26.0 - time*38.0)); gl_FragColor = vec4(color, a); }",
    });
  }

  function makeShip(def) {
    const m = materials(def.color, def.paint), raw = new T.Group(), engines = [];
    builders[def.id](raw, m, engines);
    const used = new Set(raw.children.map((c) => c.material));
    const g = merge(raw);
    for (const k in m) if (!used.has(m[k])) m[k].dispose();
    const outer = flameMaterial(def.color, 1), inner = flameMaterial(0xeaf8ff, 1.8);
    const flames = engines.map((e) => {
      const f = new T.Group();
      for (const [r, len, mat] of [[e.r * 0.55, 6, outer]]) {
        const geo = new T.CylinderGeometry(r, 0.05, len, 20, 6, true).rotateZ(-PI / 2).translate(-len / 2, 0, 0);
        f.add(new T.Mesh(geo, mat));
      }
      f.position.set(e.x, e.y, e.z);
      g.add(f);
      const glow = G.glowSprite(def.color, e.r * 3.6, 0.5);
      glow.position.set(e.x - 1, e.y, e.z);
      g.add(glow);
      return f;
    });
    Object.assign(g.userData, { flames, engines, flameMats: [outer, inner], color: def.color });
    return g;
  }

  /* ---------- asteroids ---------- */
  function noise3(seed) {
    const hash = (x, y, z) => {
      let h = (x * 374761393 + y * 668265263 + z * 1274126177 + seed * 1013) | 0;
      h = Math.imul(h ^ (h >>> 13), 1103515245);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const lerp = (a, b, t) => a + (b - a) * t;
    return (x, y, z) => {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
      let fx = x - xi, fy = y - yi, fz = z - zi;
      fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy); fz *= fz * (3 - 2 * fz);
      const c = (dy, dz) => lerp(hash(xi, yi + dy, zi + dz), hash(xi + 1, yi + dy, zi + dz), fx);
      return lerp(lerp(c(0, 0), c(1, 0), fy), lerp(c(0, 1), c(1, 1), fy), fz);
    };
  }

  /** Irregular cratered rock of roughly unit radius. */
  function rockGeometry(seed, detail) {
    const rand = G.seeded(seed + 3), noise = noise3(seed + 1);
    let geo = new T.IcosahedronGeometry(1, detail);
    geo.deleteAttribute("uv");
    geo.deleteAttribute("normal");
    geo = T.BufferGeometryUtils.mergeVertices(geo);
    const craters = Array.from({ length: 22 }, () => ({
      d: new T.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
      r: 0.09 + Math.pow(rand(), 3) * 0.5,
    }));
    const stretch = new T.Vector3(0.88 + rand() * 0.26, 0.82 + rand() * 0.24, 0.88 + rand() * 0.26);
    const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3), v = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      const n = (f) => noise(v.x * f + 9, v.y * f + 9, v.z * f + 9);
      const ridge = 1 - Math.abs(n(3.1) * 2 - 1);
      let h = 1 + (n(1.3) - 0.5) * 0.55 + ridge * 0.12 - 0.07 + (n(6.5) - 0.5) * 0.09 + (n(13) - 0.5) * 0.045 + (n(27) - 0.5) * 0.022;
      let shade = 0.55 + n(2.2) * 0.6 + (n(9) - 0.5) * 0.3;
      for (const c of craters) {
        const d = v.distanceTo(c.d) / c.r;
        if (d < 1) { h -= (1 - d * d) * c.r * 0.22; shade -= (1 - d) * 0.22; }
        else if (d < 1.35) { const rim = Math.max(0, 1 - Math.abs(d - 1.12) / 0.23); h += rim * c.r * 0.07; shade += rim * 0.18; }
      }
      shade = Math.max(0.18, shade * Math.min(1.15, Math.max(0.6, 1 + (h - 1) * 0.9))); // darker hollows
      v.multiplyScalar(h).multiply(stretch);
      pos.setXYZ(i, v.x, v.y, v.z);
      const warm = n(1.7) - 0.5;
      colors.set([shade * (1 + warm * 0.12), shade, shade * (1 - warm * 0.12)], i * 3);
    }
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  function makeUfo() {
    const m = materials(0xd946ef), g = new T.Group();
    add(g, new T.LatheGeometry([[0.1, -5], [8, -4], [15, -1.6], [18.5, 0], [15, 1.4], [9, 3], [0.1, 3.4]].map((p) => new T.Vector2(p[0], p[1])), 48), m.dark);
    add(g, torus(18.3, 0.6).rotateX(PI / 2), m.light);
    add(g, torus(9, 0.8, 48).rotateX(PI / 2), m.hull, 0, 3);
    add(g, ball(7.5, 1, 0.8, 1), m.glass, 0, 3.6);
    for (let i = 0; i < 10; i++) add(g, ball(1), m.red, Math.cos((i / 10) * PI * 2) * 14, 1.6, Math.sin((i / 10) * PI * 2) * 14);
    const out = merge(g);
    out.add(G.glowSprite(0xd946ef, 55, 0.7));
    return out;
  }

  root.ASTRION_MODELS = { makeShip, rockGeometry, makeUfo };
})(window);
