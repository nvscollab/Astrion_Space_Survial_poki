/* Graphics building blocks: generated textures, materials, sky, particles and post-processing. */
(function (root) {
  "use strict";
  const T = root.THREE;
  T.ColorManagement.legacyMode = false;

  function seeded(seed) {
    let n = (seed * 9973 + 7) % 2147483647;
    return () => ((n = (n * 16807) % 2147483647) / 2147483647);
  }

  /* ---------- tileable surface textures ---------- */
  function valueNoise(rand, cells) {
    const g = Array.from({ length: cells * cells }, rand);
    const at = (x, y) => g[(y % cells) * cells + (x % cells)];
    return (u, v) => {
      const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
      let fx = x - xi, fy = y - yi;
      fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy);
      const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
      const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
      return a + (b - a) * fy;
    };
  }
  function texture(size, data) {
    const t = new T.DataTexture(data, size, size, T.RGBAFormat);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }
  /** R = height, G = brightness variation. */
  function rockTexture() {
    const S = 1024, rand = seeded(11), data = new Uint8Array(S * S * 4);
    const oct = [8, 16, 32, 64, 128, 256].map((c) => valueNoise(rand, c));
    const tone = valueNoise(rand, 6), H = new Float32Array(S * S), C = new Float32Array(S * S);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const u = x / S, v = y / S;
      let h = 0, amp = 0.5;
      for (const f of oct) { h += f(u, v) * amp; amp *= 0.56; }
      const grain = rand() - 0.5;
      H[i] = h + grain * 0.003;
      C[i] = 0.3 + h * 0.55 + (tone(u, v) - 0.5) * 0.4 + grain * 0.04;
    }
    // Stamp many small and a few large impact craters, wrapping at the tile edges.
    for (let k = 0; k < 650; k++) {
      const cx = rand() * S, cy = rand() * S, r = 3 + Math.pow(rand(), 5) * 70, R = Math.ceil(r * 1.4);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy) / r;
        if (d >= 1.4) continue;
        const i = ((Math.floor(cy) + dy + S) % S) * S + ((Math.floor(cx) + dx + S) % S);
        const rim = Math.max(0, 1 - Math.abs(d - 1.1) / 0.25);
        if (d < 1) { H[i] -= (1 - d * d) * 0.16; C[i] -= (1 - d) * 0.12; }
        H[i] += rim * 0.07; C[i] += rim * 0.08;
      }
    }
    for (let i = 0; i < S * S; i++) {
      data[i * 4] = Math.max(0, Math.min(255, H[i] * 255));
      data[i * 4 + 1] = Math.max(0, Math.min(255, C[i] * 255));
      data[i * 4 + 3] = 255;
    }
    return texture(S, data);
  }
  /** Spacecraft plating: recessed seams, per-panel tint, rivets and vents. */
  function panelTexture() {
    const S = 512, rand = seeded(23), data = new Uint8Array(S * S * 4);
    const put = (x, y, h, g) => {
      const i = (((y + S) % S) * S + ((x + S) % S)) * 4;
      if (h !== null) data[i] = h;
      if (g !== null) data[i + 1] = g;
      data[i + 3] = 255;
    };
    const fill = (x, y, w, hgt, h, g) => { for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) put(x + i, y + j, h, g); };
    const panels = [];
    (function split(x, y, w, h, depth) {
      if (depth > 5 || (depth > 2 && rand() < 0.25) || Math.min(w, h) < 40) return panels.push([x, y, w, h]);
      const k = 0.3 + rand() * 0.4;
      if (w > h) { const a = Math.round(w * k); split(x, y, a, h, depth + 1); split(x + a, y, w - a, h, depth + 1); }
      else { const a = Math.round(h * k); split(x, y, w, a, depth + 1); split(x, y + a, w, h - a, depth + 1); }
    })(0, 0, S, S, 0);
    for (const [x, y, w, h] of panels) {
      const tint = 185 + Math.floor(rand() * 70);
      fill(x, y, w, h, 175, tint);
      fill(x, y, w, 2, 40, 80);
      fill(x, y, 2, h, 40, 80);
      for (let i = 8; i < w - 4; i += 14) { fill(x + i, y + 6, 2, 2, 200, null); fill(x + i, y + h - 7, 2, 2, 200, null); }
      if (rand() < 0.22 && w > 50 && h > 40) for (let k = 0; k < 5; k++) fill(x + 14, y + 14 + k * 5, Math.min(34, w - 28), 2, 70, 110);
    }
    for (let i = 0; i < S * S * 4; i += 4) data[i + 1] = Math.max(0, data[i + 1] - Math.floor(rand() * 18));
    return texture(S, data);
  }

  /** Adds object-space triplanar detail (tint, roughness, bumps) to a standard material, so no UVs or seams. */
  function detail(material, tex, scale, bump, tint) {
    material.onBeforeCompile = (sh) => {
      sh.uniforms.dMap = { value: tex };
      sh.uniforms.dScale = { value: scale };
      sh.uniforms.dBump = { value: bump };
      sh.uniforms.dTint = { value: tint };
      sh.vertexShader = "varying vec3 vObjP; varying vec3 vObjN;\n" + sh.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\nvObjP = position; vObjN = normal;");
      sh.fragmentShader = "uniform sampler2D dMap; uniform float dScale, dBump, dTint; varying vec3 vObjP; varying vec3 vObjN;\n" +
        sh.fragmentShader
          .replace("#include <map_fragment>", `#include <map_fragment>
            vec3 bw = pow(abs(normalize(vObjN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
            vec3 dp = vObjP * dScale;
            vec4 ds = texture2D(dMap, dp.yz) * bw.x + texture2D(dMap, dp.zx) * bw.y + texture2D(dMap, dp.xy) * bw.z;
            diffuseColor.rgb *= mix(1.0, ds.g * 1.35, dTint);`)
          .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor + (0.7 - ds.g) * 0.35, 0.05, 1.0);`)
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1);
            vec3 grad = sign(det) * (dFdx(ds.r) * r1 + dFdy(ds.r) * r2) * dBump;
            normal = normalize(abs(det) * normal - grad);`);
    };
    return material;
  }

  /* ---------- sprites ---------- */
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  })();
  function glowSprite(color, size, boost) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    s.material.color.multiplyScalar(boost || 1);
    s.material.visible = false; // glow effects switched off
    s.scale.set(size, size, 1);
    return s;
  }

  /* ---------- deep-space backdrop, baked once into a cube map ---------- */
  const NOISE = `
    float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float a = 0.5, s = 0.0; for(int i=0;i<6;i++){ s += a*noise(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }`;

  function skyMaterial() {
    return new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: NOISE + `
        varying vec3 vDir;
        vec3 galaxy(vec3 d, vec3 c, float size, float tilt, vec3 tint){
          c = normalize(c);
          if (dot(d, c) < 0.85) return vec3(0.0);
          vec3 a = normalize(cross(c, vec3(0.3,1.0,0.2))), b = cross(c, a);
          vec2 q = vec2(dot(d,a), dot(d,b)) / size;
          q = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * q; q.y *= 2.4;
          float r = length(q), arm = 0.5 + 0.5*cos(atan(q.y,q.x)*2.0 - log(r+0.05)*7.0);
          return tint * 0.6 * (exp(-r*3.2)*(0.25 + arm*arm) + exp(-r*14.0)*1.6) * (0.6 + 0.8*noise(d*260.0));
        }
        void main(){
          vec3 d = normalize(vDir);
          float n1 = fbm(d*2.1), n2 = fbm(d*3.7 + 11.0), dust = fbm(d*6.0 + n1*3.0);
          vec3 col = vec3(0.012, 0.018, 0.048);
          float band = exp(-pow(dot(d, normalize(vec3(0.35,0.8,0.45))) * 2.6, 2.0));
          col += vec3(0.02, 0.30, 0.38) * pow(smoothstep(0.42, 0.85, n1), 1.5) * (0.35 + band);
          col += vec3(0.42, 0.08, 0.50) * pow(smoothstep(0.48, 0.86, n2), 2.0) * (0.25 + band);
          col += vec3(0.05, 0.025, 0.12) * smoothstep(0.45, 0.85, fbm(d*4.0 + n2*2.0));
          col += vec3(0.50, 0.24, 0.05) * band * smoothstep(0.5, 0.85, fbm(d*9.0 + n1*2.0));
          col *= 1.0 - 0.7 * smoothstep(0.48, 0.74, dust) * (0.3 + band*0.6);
          col += vec3(1.0, 0.9, 0.92) * step(0.988 - band*0.008, hash(floor(d*520.0))) * hash(floor(d*520.0)+3.0) * 0.8;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
  }

  function createSky(renderer, size) {
    const bake = new T.Scene();
    const ball = new T.Mesh(new T.SphereGeometry(100, 48, 32), skyMaterial());
    bake.add(ball);
    const target = new T.WebGLCubeRenderTarget(size, { type: T.HalfFloatType });
    new T.CubeCamera(1, 500, target).update(renderer, bake);

    // Reflection environment: the nebula plus soft light panels that give metal its highlights.
    const panel = (color, boost, x, y, z, w, h) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
      m.material.color.multiplyScalar(boost);
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      bake.add(m);
    };
    panel(0xfff0dd, 3.2, 40, 60, 20, 45, 25);
    panel(0x4aa8ff, 2.5, -60, 10, -30, 20, 60);
    panel(0xd97a9a, 1.6, 20, -20, 70, 60, 15);
    const pmrem = new T.PMREMGenerator(renderer);
    const env = pmrem.fromScene(bake, 0.02).texture;
    pmrem.dispose();
    return { background: target.texture, env };
  }

  /* ---------- planet ---------- */
  function createPlanet() {
    const sunDir = new T.Vector3(0.5, 0.75, 0.45).normalize();
    const vert = "varying vec3 vN; varying vec3 vP; varying vec3 vView; void main(){ vP = normalize(position); vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vView = cameraPosition - w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }";
    const make = (frag, extra) => new T.ShaderMaterial(Object.assign({ vertexShader: vert, fragmentShader: NOISE + "uniform vec3 sun; varying vec3 vN; varying vec3 vP; varying vec3 vView;" + frag, uniforms: { sun: { value: sunDir } }, fog: false }, extra));
    const planet = new T.Mesh(new T.SphereGeometry(260, 96, 64), make(`void main(){
      float warp = fbm(vP*3.0);
      float bands = fbm(vec3(vP.y*9.0 + warp*2.2, warp, 1.0));
      vec3 col = mix(vec3(0.10,0.02,0.05), vec3(0.62,0.20,0.09), smoothstep(0.3,0.7,bands));
      col = mix(col, vec3(0.95,0.68,0.38), smoothstep(0.55,0.8,fbm(vP*7.0 + warp*3.0))*0.6);
      float light = smoothstep(-0.15, 0.6, dot(vN, sun));
      float rim = pow(1.0 - max(dot(vN, normalize(vView)), 0.0), 3.0);
      gl_FragColor = vec4(col*(0.04 + light*1.1) + vec3(0.9,0.35,0.15)*rim*(0.15+light), 1.0); }`));
    planet.add(new T.Mesh(new T.SphereGeometry(282, 64, 48), make(`void main(){
      float d = max(dot(-vN, normalize(vView)), 0.0);
      float a = pow(smoothstep(0.0, 0.42, d), 2.0) * smoothstep(-0.3, 0.5, dot(vN, sun));
      gl_FragColor = vec4(vec3(1.0,0.45,0.2)*a*0.8, 1.0); }`, { side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false })));
    const ring = new T.Mesh(new T.RingGeometry(330, 490, 128, 1), make(`void main(){
      float k = noise(vec3(vP.x*vP.x + vP.y*vP.y)*140.0) * noise(vec3(vP.x*vP.x + vP.y*vP.y)*37.0);
      gl_FragColor = vec4(vec3(0.75,0.55,0.40) , k*0.75); }`, { side: T.DoubleSide, transparent: true, depthWrite: false }));
    ring.rotation.x = 1.25;
    planet.add(ring);
    return planet;
  }

  /* ---------- soft particles ---------- */
  function particles(max, additive) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
    const geo = new T.BufferGeometry();
    const attr = (name, arr, n) => geo.setAttribute(name, new T.BufferAttribute(arr, n).setUsage(T.DynamicDrawUsage));
    attr("position", pos, 3); attr("tint", col, 4); attr("size", size, 1);
    const mat = new T.ShaderMaterial({
      uniforms: { scale: { value: 500 } }, transparent: true, depthWrite: false,
      blending: additive ? T.AdditiveBlending : T.NormalBlending,
      vertexShader: "attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vT; void main(){ vT = tint; vec4 m = modelViewMatrix*vec4(position,1.0); gl_PointSize = size*scale/-m.z; gl_Position = projectionMatrix*m; }",
      fragmentShader: "varying vec4 vT; void main(){ float d = length(gl_PointCoord - 0.5)*2.0; float a = smoothstep(1.0, 0.1, d); gl_FragColor = vec4(vT.rgb, vT.a*a); }",
    });
    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    const list = [];
    const color = new T.Color();
    return {
      points,
      /** x/y are field coordinates, h is height. */
      emit(o) {
        if (list.length >= max) return;
        color.set(o.color);
        list.push(Object.assign({ vx: 0, vy: 0, vh: 0, h: 0, age: 0, grow: 0, drag: 1.5, alpha: 1, boost: 1 }, o, { r: color.r, g: color.g, b: color.b }));
      },
      update(dt, ox, oy, visible, core, pointScale) {
        let n = 0;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.age += dt;
          if (p.age >= p.life) { list[i] = list[list.length - 1]; list.pop(); continue; }
          const drag = Math.exp(-p.drag * dt);
          p.vx *= drag; p.vy *= drag; p.vh *= drag;
          p.x = core.wrap(p.x + p.vx * dt);
          p.y = core.wrap(p.y + p.vy * dt);
          p.h += p.vh * dt;
          const k = 1 - p.age / p.life;
          pos.set([core.delta(ox, p.x), p.h, core.delta(oy, p.y)], n * 3);
          col.set([p.r * p.boost, p.g * p.boost, p.b * p.boost, p.alpha * k], n * 4);
          size[n] = p.size + p.grow * p.age;
          n++;
        }
        geo.setDrawRange(0, n);
        for (const a of ["position", "tint", "size"]) geo.attributes[a].needsUpdate = true;
        mat.uniforms.scale.value = pointScale;
        points.visible = visible;
      },
      clear() { list.length = 0; },
    };
  }

  /* ---------- post-processing: bloom, filmic tone mapping, vignette ---------- */
  function createComposer(renderer, scene, camera) {
    const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType }));
    composer.addPass(new T.RenderPass(scene, camera));
    const bloom = new T.UnrealBloomPass(new T.Vector2(2, 2), 0.65, 0.4, 0.82);
    composer.addPass(bloom);
    composer.addPass(new T.ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          c *= 1.0 - 0.35*smoothstep(0.35, 0.85, length(vUv - 0.5));
          c = pow(aces(c*1.05), vec3(1.0/2.2));
          c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453) - 0.5)/255.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    return { composer, bloom };
  }

  root.ASTRION_GFX = { seeded, rockTexture, panelTexture, detail, glowSprite, createSky, createPlanet, particles, createComposer };
})(window);
