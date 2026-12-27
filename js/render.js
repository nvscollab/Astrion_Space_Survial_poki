/* Three.js presentation of the simulation, camera views and radar. */
(function (root) {
  "use strict";
  const T = root.THREE, M = root.ASTRION_MODELS, C = root.ASTRION_CORE, G = root.ASTRION_GFX;
  const settings = root.ASTRION_SAVE.data.settings;
  const VIEWS = ["Back"];
  //            azimuth offset from "behind", elevation (deg), distance
  const CAMS = [[0, 30, 210]];
  const QUALITY = {
    low:    { ratio: 1,     shadows: 0,    bloom: false, samples: 0, rocks: [9, 6, 4],   fx: 0.35, stars: 1500 },
    medium: { ratio: 1.5,  shadows: 1024, bloom: true,  samples: 2, rocks: [18, 12, 8],  fx: 0.7,  stars: 3000 },
    high:   { ratio: 2   , shadows: 2048, bloom: true,  samples: 4, rocks: [26, 17, 10], fx: 1,    stars: 5000 },
    ultra:  { ratio: 2.25, shadows: 3072, bloom: true,  samples: 4, rocks: [32, 22, 13], fx: 1.25, stars: 7000 },
  };
  const SIZE = { large: 0, medium: 1, small: 2 };

  function create(canvas) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene();
    const sky = G.createSky(renderer, settings.quality === "low" ? 512 : 1024);
    scene.background = sky.background;
    scene.environment = sky.env;
    scene.fog = new T.Fog(0x3a2634, 650, 1150);
    const camera = new T.PerspectiveCamera(58, 1, 2, 6000);
    const post = G.createComposer(renderer, scene, camera);

    scene.add(new T.HemisphereLight(0xf0d0e4, 0x34242e, 0.8));
    const sun = new T.DirectionalLight(0xfff0e0, 2.6);
    sun.position.set(230, 340, 200);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -430; sc.right = sc.top = 430; sc.near = 50; sc.far = 900;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 1.2;
    scene.add(sun);
    const rim = new T.DirectionalLight(0x9fb8ff, 2.4);
    rim.position.set(-260, 60, -220);
    scene.add(rim);
    const flash = new T.PointLight(0xff9a3d, 0, 420, 2);
    scene.add(flash);

    // Stars and planet follow the camera, so they read as infinitely far away.
    const far = new T.Group();
    scene.add(far);
    function starLayer(count, size, brightness, seed) {
      const rand = G.seeded(seed), pos = [], col = [], c = new T.Color();
      for (let i = 0; i < count; i++) {
        const z = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - z * z);
        pos.push(r * Math.cos(a) * 2500, z * 2500, r * Math.sin(a) * 2500);
        c.setHSL(rand() < 0.7 ? 0.6 : 0.09, 0.6, 0.72 + rand() * 0.25).multiplyScalar(brightness * (0.25 + Math.pow(rand(), 3)));
        col.push(c.r, c.g, c.b);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
      const pts = new T.Points(geo, new T.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false }));
      far.add(pts);
      return pts;
    }
    const stars = starLayer(5000, 1.3, 0.75, 5), bright = starLayer(160, 2.6, 1.8, 8);
    const planet = G.glowSprite(0xffd8b0, 700, 0.6); // warm horizon glow
    far.add(planet);

    // Near dust gives a sense of speed; it wraps around the ship.
    const DUST = 500, rand = G.seeded(31), dustBase = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) dustBase.set([rand() * 900, -60 - rand() * 160, rand() * 900], i * 3);
    const dustGeo = new T.BufferGeometry();
    dustGeo.setAttribute("position", new T.BufferAttribute(new Float32Array(DUST * 6), 3));
    const dust = new T.LineSegments(dustGeo, new T.LineBasicMaterial({ color: 0xd8b8d0, transparent: true, opacity: 0.45 }));
    dust.frustumCulled = false;
    scene.add(dust);

    const rockTex = G.rockTexture();
    const rockMat = G.detail(new T.MeshStandardMaterial({ color: 0x8b847c, roughness: 0.95, metalness: 0.02, vertexColors: true, envMapIntensity: 0.18 }), rockTex, 0.8, 3.5, 0.95);
    const ironMat = G.detail(new T.MeshStandardMaterial({ color: 0xa85a32, roughness: 0.45, metalness: 0.8, vertexColors: true, emissive: 0x4a1602, emissiveIntensity: 0.5 }), rockTex, 0.8, 3.5, 0.8);
    const geoCache = {};
    const rockGeo = (shape, detail) => geoCache[shape + ":" + detail] || (geoCache[shape + ":" + detail] = M.rockGeometry(shape, detail));
    let q = QUALITY.high;

    function pool(make) {
      const items = [];
      let used = 0;
      return {
        begin() { used = 0; },
        next() {
          if (used === items.length) { const m = make(); items.push(m); scene.add(m); }
          const m = items[used++];
          m.visible = true;
          return m;
        },
        end() { for (let i = used; i < items.length; i++) items[i].visible = false; },
      };
    }
    const rocks = pool(() => {
      const m = new T.Mesh(rockGeo(0, q.rocks[2]), rockMat);
      m.castShadow = m.receiveShadow = true;
      return m;
    });
    const boltGeo = new T.SphereGeometry(1, 16, 10);
    const shapes = {
      orb: boltGeo, gem: new T.OctahedronGeometry(1),
      ring: new T.TorusGeometry(1, 0.22, 8, 24).rotateX(Math.PI / 2),
      disc: new T.CylinderGeometry(1, 1, 0.3, 6),
      arc: new T.TorusGeometry(1, 0.25, 8, 20, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2),
    };
    const bolts = pool(() => {
      const g = new T.Group();
      const core = new T.Mesh(boltGeo, new T.MeshBasicMaterial());
      const halo = G.glowSprite(0xffffff, 10, 1);
      g.add(core, halo);
      g.userData = { core, halo };
      return g;
    });

    const fire = G.particles(1400, false), smoke = G.particles(300, false);
    scene.add(smoke.points, fire.points);

    // Explosion flashes, shockwaves and tumbling debris
    const flares = Array.from({ length: 10 }, () => {
      const s = G.glowSprite(0xffffff, 10, 1);
      s.visible = false;
      scene.add(s);
      return { s, life: 0 };
    });
    const waves = Array.from({ length: 6 }, () => {
      const m = new T.Mesh(new T.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, blending: T.NormalBlending, depthWrite: false, side: T.DoubleSide }));
      m.visible = false;
      scene.add(m);
      return { m, life: 0 };
    });
    const debris = Array.from({ length: 80 }, (_, i) => {
      const m = new T.Mesh(rockGeo(i % 4, 1), rockMat);
      m.visible = false;
      m.castShadow = true;
      scene.add(m);
      return { m, life: 0, v: new T.Vector3(), spin: new T.Vector3() };
    });

    const ufo = M.makeUfo();
    scene.add(ufo);
    const shield = new T.Mesh(new T.SphereGeometry(36, 48, 32), new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.NormalBlending,
      uniforms: { time: { value: 0 } },
      vertexShader: "varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix*normal); vec4 m = modelViewMatrix*vec4(position,1.0); vV = -m.xyz; gl_Position = projectionMatrix*m; }",
      fragmentShader: "uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); float w = 0.75 + 0.25*sin(vP.y*0.9 + time*9.0) * sin(vP.x*0.7 - time*6.0); gl_FragColor = vec4(vec3(0.2,0.85,1.2)*f*w, f*w*0.5); }",
    }));
    scene.add(shield);

    // Hyper jump: its own small scene, so the game world is untouched.
    const tunnel = new T.Scene(), tcam = new T.PerspectiveCamera(75, 1, 1, 2000);
    tunnel.background = new T.Color(0x02030c);
    tunnel.environment = sky.env;
    tunnel.add(new T.HemisphereLight(0xbfdcff, 0x301850, 1.2));
    const ringGeo = new T.TorusGeometry(70, 0.8, 8, 72);
    const rings = Array.from({ length: 18 }, (_, i) => {
      const m = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: i % 3 ? 0x2f7dff : 0xa46bff, transparent: true, blending: T.NormalBlending, depthWrite: false }));
      tunnel.add(m); return m;
    });
    const pts = [];
    for (let i = 0; i < 420; i++) {
      const a = Math.random() * 7, d = 30 + Math.random() * 60, z = -Math.random() * 900;
      pts.push(Math.cos(a) * d, Math.sin(a) * d, z, Math.cos(a) * d, Math.sin(a) * d, z - 25 - Math.random() * 60);
    }
    const lineGeo = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(pts, 3));
    const lineMat = new T.LineBasicMaterial({ color: 0xbfe8ff, transparent: true, blending: T.NormalBlending });
    const streaks = [new T.LineSegments(lineGeo, lineMat), new T.LineSegments(lineGeo, lineMat)];
    tunnel.add(...streaks);
    const portal = G.glowSprite(0x9fd8ff, 10, 2);
    tunnel.add(portal);
    function drawJump(k, t, dt) {
      const run = k * 2200;
      rings.forEach((m, i) => { m.position.z = ((i * 50 + run) % 900) - 860; m.scale.setScalar(1 + 0.06 * Math.sin(i + t * 8)); });
      streaks.forEach((s, i) => (s.position.z = ((run * 1.4) % 900) + i * -900));
      portal.position.set(0, 0, -600);
      portal.scale.setScalar(80 + Math.pow(k, 4) * 1400);
      tcam.aspect = camera.aspect; tcam.updateProjectionMatrix();
      tcam.position.set(Math.sin(t * 23) * 0.6, 14 + Math.sin(t * 31) * 0.5, 62);
      tcam.lookAt(0, 0, -60);
      if (shipModel) {
        tunnel.add(shipModel);
        shipModel.visible = true;
        shipModel.scale.setScalar(1.2);
        shipModel.position.set(Math.sin(t * 5) * 3, Math.sin(t * 7) * 2, 0);
        shipModel.rotation.set(Math.sin(t * 4) * 0.15, Math.PI / 2, 0);
        flames(shipModel, true, t, 2.6);
      }
      post.composer.passes[0].scene = tunnel;
      post.composer.passes[0].camera = tcam;
      post.composer.render(dt);
      post.composer.passes[0].scene = scene;
      post.composer.passes[0].camera = camera;
      if (shipModel) scene.add(shipModel);
    }

    let shipModel = null, shipId = "", shake = 0, camAz = -Math.PI / 2, width = 1, height = 1;
    let applied = "", muzzle = 0, lastGame = null;
    const muzzleGlow = G.glowSprite(0x9ff4ff, 16, 2.5);
    scene.add(muzzleGlow);

    function setShip(def) {
      if (def.id === shipId) return;
      if (shipModel) {
        scene.remove(shipModel);
        shipModel.traverse((o) => { if (o.geometry && !o.isSprite) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      }
      shipId = def.id;
      shipModel = M.makeShip(def);
      shipModel.scale.setScalar(1.2);
      scene.add(shipModel);
    }

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      q = QUALITY[settings.quality] || QUALITY.high;
      const ratio = Math.min(window.devicePixelRatio || 1, q.ratio);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      if (applied !== settings.quality) {
        applied = settings.quality;
        sun.castShadow = q.shadows > 0;
        if (q.shadows) sun.shadow.mapSize.set(q.shadows, q.shadows);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        post.bloom.enabled = false;
        for (const rt of [post.composer.renderTarget1, post.composer.renderTarget2]) { rt.samples = q.samples; rt.dispose(); }
        stars.geometry.setDrawRange(0, q.stars);
        dust.visible = settings.quality !== "low";
        // Build rock meshes up front to avoid a stutter during play.
        for (let s = 0; s < 6; s++) for (const d of q.rocks) rockGeo(s, d);
      }
      post.composer.setPixelRatio(ratio);
      post.composer.setSize(width, height);
      camera.aspect = width / height;
      camera.fov = width < height ? 72 : 58;      // keep enough side view in portrait
      camera.updateProjectionMatrix();
    }

    function flare(x, y, color, size, life) {
      const f = flares.find((f) => f.life <= 0) || flares[0];
      Object.assign(f, { x, y, life, max: life, size });
      f.s.material.color.set(color).multiplyScalar(3);
    }
    function shockwave(x, y, color, radius) {
      const w = waves.find((w) => w.life <= 0) || waves[0];
      Object.assign(w, { x, y, life: 0.55, radius });
      w.m.material.color.set(color);
    }
    function sparks(x, y, n, color, speed) {
      for (let i = 0; i < n * q.fx; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
        fire.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: (Math.random() - 0.4) * v, color, boost: 3, size: 2 + Math.random() * 3, life: 0.35 + Math.random() * 0.5 });
      }
    }
    function explode(x, y, scale) {
      flare(x, y, 0xffb060, 140 * scale, 0.4);
      flash.userData = { x, y };
      flash.intensity = 5 * scale;
      for (let i = 0; i < 26 * scale * q.fx; i++) {
        const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 80 * scale;
        fire.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: (Math.random() - 0.5) * v, color: i % 3 ? 0xff7a1f : 0xffd27a, boost: 3.2, size: 14 * scale + Math.random() * 16, grow: 22, drag: 2.6, alpha: 0.9, life: 0.45 + Math.random() * 0.6 });
      }
      for (let i = 0; i < 9 * scale * q.fx; i++) {
        const a = Math.random() * Math.PI * 2, v = 10 + Math.random() * 40;
        smoke.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color: 0x4a4038, size: 14 * scale, grow: 26, alpha: 0.4, drag: 1, life: 0.9 + Math.random() * 0.8 });
      }
      sparks(x, y, 22 * scale, 0xffc36b, 170);
      let n = Math.round(9 * scale * q.fx);
      for (const d of debris) {
        if (n <= 0) break;
        if (d.life > 0) continue;
        n--;
        const a = Math.random() * Math.PI * 2, v = 35 + Math.random() * 100;
        Object.assign(d, { x, y, h: 0, life: 0.8 + Math.random() * 0.8, size: (1.5 + Math.random() * 3.5) * scale });
        d.v.set(Math.cos(a) * v, (Math.random() - 0.5) * 60, Math.sin(a) * v);
        d.spin.set(Math.random() * 8, Math.random() * 8, Math.random() * 8);
      }
    }
    function effect(e, game) {
      if (e.type === "fire") muzzle = 0.07;
      if (e.type === "break") {
        explode(e.x, e.y, { large: 1, medium: 0.7, small: 0.45 }[e.size]);
        if (e.size === "large") shockwave(e.x, e.y, 0xff9a4d, 85);
      }
      if (e.type === "clang") { sparks(e.x, e.y, 14, 0xfff0c0, 130); flare(e.x, e.y, 0xffe0a0, 35, 0.12); }
      if (e.type === "hull") { sparks(e.x, e.y, 30, 0x67e8f9, 150); shockwave(e.x, e.y, 0x67e8f9, 60); shake = 7; }
      if (e.type === "destroyed") { explode(e.x, e.y, 1.7); shockwave(e.x, e.y, 0xff5533, 160); shake = 14; }
      if (e.type === "hyperspace" && game) { for (const [col, rad] of [[0xffffff, 45], [0x56b8ff, 90], [0xa78bfa, 150]]) shockwave(game.ship.x, game.ship.y, col, rad); flare(game.ship.x, game.ship.y, 0xa78bfa, 140, 0.35); }
    }

    function flames(model, on, t, boost) {
      model.userData.flames.forEach((f, i) => {
        const k = on ? boost + Math.sin(t * 40 + i * 2) * 0.12 : 0.3;
        f.scale.set(k, on ? 1 : 0.8, on ? 1 : 0.8);
      });
      model.userData.flameMats.forEach((m) => (m.uniforms.time.value = t));
    }
    /** Exhaust particles left behind by each engine. */
    const tmp = new T.Vector3();
    function exhaust(game, dt) {
      shipModel.updateMatrixWorld(true);
      const p = game.ship;
      for (const e of shipModel.userData.engines) {
        if (Math.random() > dt * 45 * q.fx) continue;
        tmp.set(e.x - 3, e.y, e.z).applyMatrix4(shipModel.matrixWorld);
        fire.emit({ x: C.wrap(p.x + tmp.x), y: C.wrap(p.y + tmp.z), h: tmp.y, vx: p.vx - Math.cos(p.angle) * 90, vy: p.vy - Math.sin(p.angle) * 90, color: shipModel.userData.color, boost: 1.6, size: e.r * 6, grow: 18, alpha: 0.45, drag: 2, life: 0.35 });
      }
    }

    const rockAt = (m, shape, lod, armored, radius) => {
      m.geometry = rockGeo(shape, q.rocks[lod]);
      m.material = armored ? ironMat : rockMat;
      m.scale.setScalar(radius * 1.05);
    };
    const fwd = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3();

    /** game = running simulation, or null for the menu showcase. */
    function draw(game, dt, t, showcaseView, jump) {
      if (jump !== null && jump !== undefined) return drawJump(jump, t, dt);
      if (game !== lastGame) { lastGame = game; fire.clear(); smoke.clear(); for (const list of [debris, flares, waves]) list.forEach((d) => (d.life = 0)); flash.intensity = 0; }
      shield.visible = false;
      shield.material.uniforms.time.value = t;
      // Slow parallax drift and subtle star scintillation make the backdrop feel alive.
      far.rotation.y = Math.sin(t * 0.035) * 0.018 + t * 0.0015;
      bright.material.opacity = 0.72 + Math.sin(t * 2.1) * 0.12 + Math.sin(t * 5.3) * 0.06;
      bright.material.size = 2.45 + Math.sin(t * 3.2) * 0.22;
      dust.material.opacity = 0.42 + Math.sin(t * 1.7) * 0.06;
      muzzleGlow.visible = false;
      rocks.begin();
      bolts.begin();
      let ox = 0, oy = 0;
      if (game) {
        const p = game.ship;
        ox = p.x; oy = p.y;
        // Everything is placed relative to the ship, so the wrapping field has no visible seam.
        const place = (obj, e) => obj.position.set(C.delta(ox, e.x), 0, C.delta(oy, e.y));
        for (const r of game.rocks) {
          const m = rocks.next();
          rockAt(m, r.shape, SIZE[r.size], r.armored, r.radius);
          place(m, r);
          m.rotation.set(r.rot * 0.6, r.rot, r.shape);
        }
        const bolt = (b, color, len, thick, shape) => {
          const g = bolts.next(), { core, halo } = g.userData;
          place(g, b);
          g.rotation.y = -Math.atan2(b.vy, b.vx);
          core.geometry = shapes[shape || "orb"];
          core.scale.set(len, thick, thick);
          core.material.color.set(color).multiplyScalar(1.2);
          halo.material.color.set(color).multiplyScalar(1.5);
          halo.scale.set(len * 3, len * 3, 1);
          return g;
        };
        const shot = game.shipDef.shot, grow = 1 + game.weapon * 0.12;
        muzzleGlow.material.color.set(shot.color).multiplyScalar(2);
        for (const b of game.bullets) for (let i = 0; i < shot.n; i++) {
          const g = bolt(b, shot.color, shot.len * grow, shot.width * grow, shot.shape);
          const off = (i - (shot.n - 1) / 2) * 4, a = Math.atan2(b.vy, b.vx);
          g.position.x -= Math.sin(a) * off; g.position.z += Math.cos(a) * off;
          if (shot.shape === "disc") g.rotation.y = t * 14;
        }
        for (const b of game.ufoBullets) bolt(b, 0xff2d55, 6, 3);
        ufo.visible = !!game.ufo;
        if (game.ufo) { place(ufo, game.ufo); ufo.rotation.y = t * 2; }
        if (shipModel) {
          shipModel.scale.setScalar(1.8);
          shipModel.visible = game.status !== "dead";
          shipModel.position.set(0, 0, 0);
          shipModel.rotation.set(0, -p.angle, 0);
          flames(shipModel, p.thrusting, t, 1.6);
          
          shield.visible = shipModel.visible && p.invuln > 0 && (p.invuln > 0.6 || Math.floor(t * 8) % 2 === 0);
          if (muzzle > 0) {
            muzzleGlow.visible = shipModel.visible;
            muzzleGlow.position.set(Math.cos(p.angle) * 39, 3, Math.sin(p.angle) * 39);
          }
        }
        const [az, el, dist] = CAMS[0];
        {
          const want = p.angle + (az * Math.PI) / 180;
          camAz += Math.atan2(Math.sin(want - camAz), Math.cos(want - camAz)) * Math.min(1, dt * 7);
        }
        const elr = (el * Math.PI) / 180;
        const d = dist * settings.zoom * (width < height ? 1.2 : 1);
        const ahead = 45, look = 55; // look further out so the big ship sits low
        const tx = Math.cos(camAz) * ahead, tz = Math.sin(camAz) * ahead;
        camera.position.set(tx - Math.cos(camAz) * Math.cos(elr) * d, Math.sin(elr) * d, tz - Math.sin(camAz) * Math.cos(elr) * d);
        if (shake > 0.2 && settings.shake) camera.position.x += (Math.random() - 0.5) * shake;
        shake *= Math.pow(0.02, dt);
        camera.up.set(0, 1, 0);
        camera.lookAt(Math.cos(camAz) * look, 0, Math.sin(camAz) * look);
        if (camera.view && camera.view.enabled) camera.clearViewOffset();
        planet.position.set(1100, -650, -1500);
      } else {
        ufo.visible = false;
        if (shipModel) {
          shipModel.visible = true;
          shipModel.scale.setScalar(1.2);
          shipModel.position.set(0, Math.sin(t) * 1.5, 0);
          const fixed = showcaseView && showcaseView !== "Spin";
          shipModel.rotation.set(fixed ? 0 : Math.sin(t * 0.6) * 0.06, fixed ? 0 : t * 0.35, 0);
          flames(shipModel, true, t, 0.8);
        }
        for (let i = 0; i < 14; i++) {
          const m = rocks.next(), a = i * 2.4 + t * 0.02, d = 170 + (i % 5) * 60;
          rockAt(m, i % 6, i % 3 ? 1 : 0, false, 8 + (i % 4) * 6);
          m.position.set(Math.cos(a) * d, -70 + (i % 3) * 30, Math.sin(a) * d);
          m.rotation.set(t * 0.12 + i, t * 0.07, 0);
        }
        const d = width < height ? 125 : 92;
        const pos = { Top: [0, d * 1.1, 0.1], Side: [0, 6, d], Back: [-d, 22, 0] }[showcaseView] || [d * 0.55, d * 0.36, d * 0.75];
        camera.position.set(pos[0], pos[1], pos[2]);
        camera.lookAt(0, 0, 0);
        // shift the ship away from the menu panel
        if (width > height) camera.setViewOffset(width, height, -width * 0.2, 0, width, height);
        else camera.setViewOffset(width, height, 0, height * 0.27, width, height);
        // keep the planet framed behind the ship
        camera.getWorldDirection(fwd);
        right.crossVectors(fwd, camera.up).normalize();
        up.crossVectors(right, fwd);
        planet.position.copy(fwd).multiplyScalar(2100).addScaledVector(right, 520).addScaledVector(up, 420);
      }
      rocks.end();
      bolts.end();
      muzzle -= dt;

      const pointScale = (height * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
      smoke.update(dt, ox, oy, !!game, C, pointScale);
      fire.update(dt, ox, oy, !!game, C, pointScale);
      for (const f of flares) {
        f.s.visible = !!game && f.life > 0;
        if (f.life <= 0) continue;
        f.life -= dt;
        const k = Math.max(0, f.life / f.max);
        f.s.position.set(C.delta(ox, f.x), 4, C.delta(oy, f.y));
        f.s.scale.setScalar(f.size * (1.4 - k * 0.6));
        f.s.material.opacity = k;
      }
      for (const w of waves) {
        w.m.visible = false;
        if (w.life <= 0) continue;
        w.life -= dt;
        const k = Math.max(0, w.life / 0.55);
        w.m.position.set(C.delta(ox, w.x), 0, C.delta(oy, w.y));
        w.m.scale.setScalar(1 + (1 - k) * w.radius);
        w.m.material.opacity = k * k * 0.8;
      }
      for (const d of debris) {
        d.m.visible = !!game && d.life > 0;
        if (d.life <= 0) continue;
        d.life -= dt;
        d.x = C.wrap(d.x + d.v.x * dt);
        d.y = C.wrap(d.y + d.v.z * dt);
        d.h += d.v.y * dt;
        d.m.position.set(C.delta(ox, d.x), d.h, C.delta(oy, d.y));
        d.m.rotation.x += d.spin.x * dt;
        d.m.rotation.y += d.spin.y * dt;
        d.m.scale.setScalar(d.size * Math.min(1, Math.max(0, d.life * 2.5)));
      }
      if (flash.userData.x !== undefined) flash.position.set(C.delta(ox, flash.userData.x), 25, C.delta(oy, flash.userData.y));
      flash.intensity *= Math.pow(0.002, dt);

      const attr = dustGeo.attributes.position;
      for (let i = 0; i < DUST; i++) {
        const x = (((dustBase[i * 3] - ox) % 900) + 900) % 900 - 450;
        const z = (((dustBase[i * 3 + 2] - oy) % 900) + 900) % 900 - 450;
        const sx = game ? game.ship.vx * 0.1 + Math.cos(game.ship.angle) * 5 : 1.5, sz = game ? game.ship.vy * 0.1 + Math.sin(game.ship.angle) * 5 : 0;
        attr.setXYZ(i * 2, x, dustBase[i * 3 + 1], z);
        attr.setXYZ(i * 2 + 1, x - sx, dustBase[i * 3 + 1], z - sz);
      }
      attr.needsUpdate = true;
      // The fixed menu camera is close, so fog would only dim the showcase.
      scene.fog.near = game ? 650 : 250;
      scene.fog.far = game ? 1150 : 900;
      far.position.copy(camera.position);
      post.composer.render(dt);
    }

    /** 360-degree radar covering the whole field. Heading-up except in the Top view. */
    function radar(cv, game) {
      const x = cv.getContext("2d"), s = cv.width, c = s / 2;
      x.clearRect(0, 0, s, s);
      x.fillStyle = "rgba(4,12,30,0.72)";
      x.beginPath(); x.arc(c, c, c - 1, 0, 7); x.fill();
      x.strokeStyle = "rgba(103,232,249,0.45)";
      for (const r of [c - 1, c * 0.5]) { x.beginPath(); x.arc(c, c, r, 0, 7); x.stroke(); }
      const p = game.ship;
      const rot = -Math.PI / 2 - camAz;
      const dot = (e, color, size) => {
        const dx = C.delta(p.x, e.x), dy = C.delta(p.y, e.y);
        const d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + rot;
        const rr = Math.min(1, Math.sqrt(d / (C.WORLD / 2))) * (c - 4); // magnifies nearby space
        x.fillStyle = color;
        x.beginPath(); x.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, size, 0, 7); x.fill();
      };
      const k = s / 140;
      for (const r of game.rocks) dot(r, r.armored ? "#fb923c" : "#cbd5e1", (r.radius / 14 + 0.6) * k);
      if (game.ufo) dot(game.ufo, "#f472b6", 4 * k);
      x.save();
      x.translate(c, c);
      x.rotate(p.angle + rot);
      x.fillStyle = "#38bdf8";
      x.beginPath(); x.moveTo(7 * k, 0); x.lineTo(-5 * k, 4 * k); x.lineTo(-5 * k, -4 * k); x.fill();
      x.restore();
    }

    window.addEventListener("resize", resize);
    resize();
    return { draw, radar, resize, setShip, effect, VIEWS };
  }
  root.ASTRION_RENDER = { create, VIEWS };
})(window);
