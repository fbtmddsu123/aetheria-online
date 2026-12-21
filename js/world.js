/* AETHERIA ONLINE — pro-grade procedural open world:
   shader sky dome, PBR textured terrain, castle town, emerald plains, ancient ruins, volcanic caldera */
import * as THREE from 'three';
import {WORLD, ZONES, terrainHeight, zoneWeights, zoneIndexAt, seeded, clamp, lerp, smoothstep} from './config.js';
import {T, tiled, getEnvMap} from './textures.js';

/* ---------------- tiny noise (world generation only) ---------------- */
function h2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vn(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(x, y, s, oct = 4) { let sum = 0, a = 0.5, n = 0, f = 1; for (let i = 0; i < oct; i++) { sum += vn(x * f, y * f, s + i * 31) * a; n += a; a *= 0.5; f *= 2; } return sum / n; }

/* ---------------- material helpers ---------------- */
function texMat(setName, {color = 0xffffff, repeat = [1, 1], rough = 1, metal = 0, emissive = 0x000000, ei = 0, env = false, envI = 1, side = THREE.FrontSide, transparent = false, opacity = 1, normalScale = 1, emissiveMap = false, polygonOffset = false} = {}) {
  const tx = tiled(setName, repeat[0], repeat[1]) || {};
  const o = {color, roughness: rough, metalness: metal, map: tx.map || null, normalMap: tx.normalMap || null, roughnessMap: tx.roughnessMap || null};
  if (emissiveMap && tx.emissiveMap) { o.emissiveMap = tx.emissiveMap; o.emissive = new THREE.Color(emissive); o.emissiveIntensity = ei; }
  else if (emissive) { o.emissive = new THREE.Color(emissive); o.emissiveIntensity = ei; }
  if (env) { o.envMap = getEnvMap(); o.envMapIntensity = envI; }
  if (normalScale !== 1) o.normalScale = new THREE.Vector2(normalScale, normalScale);
  o.side = side; o.transparent = transparent; o.opacity = opacity;
  if (polygonOffset) { o.polygonOffset = true; o.polygonOffsetFactor = -2; o.polygonOffsetUnits = -2; }
  return new THREE.MeshStandardMaterial(o);
}
function plainMat(color, {rough = 0.8, metal = 0, emissive = 0x000000, ei = 0, env = false, envI = 1, side = THREE.FrontSide, transparent = false, opacity = 1, map = null} = {}) {
  const o = {color, roughness: rough, metalness: metal, emissive: new THREE.Color(emissive), emissiveIntensity: ei, side, transparent, opacity};
  if (map) o.map = map;
  if (env) { o.envMap = getEnvMap(); o.envMapIntensity = envI; }
  return new THREE.MeshStandardMaterial(o);
}
function emissiveMat(color, intensity = 2.2, {rough = 0.35, metal = 0, transparent = false, opacity = 1, map = null, side = THREE.FrontSide} = {}) {
  const o = {color, roughness: rough, metalness: metal, emissive: new THREE.Color(color), emissiveIntensity: intensity, transparent, opacity, side};
  if (map) o.map = map;
  return new THREE.MeshStandardMaterial(o);
}

function mesh(parent, geo, mat, {x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, cast = true, recv = false, name = ''} = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
  m.castShadow = cast; m.receiveShadow = recv; if (name) m.name = name;
  parent.add(m); return m;
}
function latheGeo(pts, seg = 24) { return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), seg); }
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function roundedBoxGeo(w, h, d, r = 0.08) {
  const bevel = Math.min(r, d * 0.45);
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w - bevel * 2, h - bevel * 2, r), {depth: Math.max(0.01, d - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4});
  g.translate(0, 0, -(d - bevel * 2) / 2);
  return g;
}
function archShape(w, h) {
  const s = new THREE.Shape(); const hw = w / 2, sh = h - hw;
  s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, sh);
  s.absarc(0, sh, hw, 0, Math.PI, false);
  s.lineTo(-hw, 0);
  return s;
}

/* ---------------- sky dome shader ---------------- */
function makeSky(sunDir) {
  const geo = new THREE.SphereGeometry(520, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uZen: {value: new THREE.Color(0x0b1740)}, uMid: {value: new THREE.Color(0x3e6cb8)}, uHor: {value: new THREE.Color(0xf3b27a)},
      uSunDir: {value: sunDir.clone().normalize()}, uTime: {value: 0}, uCaldera: {value: 0}
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uZen; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uSunDir; uniform float uTime; uniform float uCaldera;
      float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        float a = hash21(i), b = hash21(i+vec2(1,0)), c = hash21(i+vec2(0,1)), d = hash21(i+vec2(1,1));
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
      float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=vnoise(p)*a; p*=2.03; a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 col = mix(uHor, uMid, smoothstep(-0.02, 0.30, h));
        col = mix(col, uZen, smoothstep(0.16, 0.86, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        float disc = smoothstep(0.9992, 0.99965, sd);
        float halo = pow(sd, 260.0) * 0.9 + pow(sd, 16.0) * 0.20 + pow(sd, 3.0) * 0.08;
        col += vec3(1.0, 0.82, 0.55) * halo * 1.05;
        col = mix(col, vec3(1.28, 1.14, 0.92), disc);
        // stars
        float az = atan(d.z, d.x), el = asin(clamp(d.y, -1.0, 1.0));
        vec2 sg = floor(vec2(az * 90.0, el * 90.0));
        float star = step(0.9965, hash21(sg)) * smoothstep(0.22, 0.7, h);
        float tw = 0.6 + 0.4 * sin(uTime * 1.7 + hash21(sg + 3.0) * 40.0);
        col += vec3(0.8, 0.88, 1.0) * star * tw * 1.5;
        // clouds
        vec2 cuv = vec2(az * 1.15 + uTime * 0.003, h * 2.9);
        float cl = fbm(cuv * 1.35 + fbm(cuv * 0.6) * 0.55);
        float cloud = smoothstep(0.46, 0.72, cl) * smoothstep(0.02, 0.16, h) * smoothstep(0.98, 0.5, h);
        vec3 ccol = mix(vec3(1.15, 1.0, 0.9), vec3(1.75, 1.5, 1.22), pow(sd, 2.2));
        col = mix(col, ccol, cloud * 0.72);
        // distant mountain silhouettes (two hazy ranges)
        float r1 = 0.035 + 0.055 * fbm(vec2(az * 2.1, 1.7)) + 0.026 * fbm(vec2(az * 7.0, 5.1));
        float r2 = 0.012 + 0.032 * fbm(vec2(az * 3.6, 9.3));
        float hh = h + 0.003 * fbm(vec2(az * 18.0, 2.0));
        vec3 farCol = mix(uHor, vec3(0.32, 0.33, 0.52), 0.62);
        vec3 nearCol = mix(uHor, vec3(0.18, 0.20, 0.36), 0.80);
        if (hh < r2) col = mix(col, farCol, 0.78);
        if (hh < r1) col = mix(col, nearCol, 0.86);
        // horizon haze
        col = mix(col, uHor * 1.03, smoothstep(0.07, -0.02, h) * 0.55);
        // caldera ash sky tint
        float ash = uCaldera * smoothstep(0.45, -0.05, h);
        col = mix(col, col * vec3(1.28, 0.68, 0.46) + vec3(0.20, 0.035, 0.0) * (1.0 - clamp(h, 0.0, 1.0)), ash * 0.72);
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = -1000; m.frustumCulled = false;
  return m;
}

/* ---------------- lava pool shader ---------------- */
function makeLavaMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {uTime: {value: 0}},
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime;
      float hash21(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 39.4); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        float a = hash21(i), b = hash21(i+vec2(1,0)), c = hash21(i+vec2(0,1)), d = hash21(i+vec2(1,1));
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
      float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=vnoise(p)*a; p*=2.07; a*=0.5; } return s; }
      void main(){
        vec2 p = vUv * 5.0;
        float t = uTime;
        float n = fbm(p + vec2(t * 0.06, t * 0.035));
        float n2 = fbm(p * 2.1 - vec2(t * 0.09, t * 0.05) + n * 1.6);
        float heat = smoothstep(0.22, 0.86, n * 0.58 + n2 * 0.52);
        vec3 c1 = vec3(0.22, 0.02, 0.0), c2 = vec3(1.25, 0.28, 0.02), c3 = vec3(1.95, 0.98, 0.24);
        vec3 col = mix(c1, c2, smoothstep(0.18, 0.62, heat));
        col = mix(col, c3, smoothstep(0.62, 0.95, heat));
        col = mix(vec3(0.05, 0.025, 0.025), col, smoothstep(0.06, 0.3, heat));
        float edge = smoothstep(0.0, 0.08, 1.0 - length(vUv - 0.5) * 2.0);
        col *= 0.55 + 0.45 * edge;
        gl_FragColor = vec4(col, 1.0);
      }`
  });
}

/* ---------------- fountain water shader ---------------- */
function makeWaterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {uTime: {value: 0}},
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime;
      float hash21(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 39.4); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        float a = hash21(i), b = hash21(i+vec2(1,0)), c = hash21(i+vec2(0,1)), d = hash21(i+vec2(1,1));
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
      void main(){
        vec2 p = vUv - 0.5; float r = length(p);
        float ang = atan(p.y, p.x);
        float ripple = vnoise(vec2(ang * 6.0 + r * 14.0 - uTime * 1.6, r * 26.0 - uTime * 2.4));
        float ripple2 = vnoise(vec2(ang * 11.0 - r * 9.0 + uTime * 1.1, r * 40.0 + uTime * 3.0));
        float ring = sin(r * 42.0 - uTime * 4.2) * 0.5 + 0.5;
        float w = smoothstep(0.2, 0.95, ripple * 0.55 + ripple2 * 0.45 + ring * 0.3);
        vec3 deep = vec3(0.02, 0.14, 0.38), bright = vec3(0.18, 0.5, 0.88), foam = vec3(0.9, 1.25, 1.5);
        vec3 col = mix(deep, bright, w);
        col = mix(col, foam, smoothstep(0.72, 1.0, w * (0.8 + 0.4 * ripple2)));
        // glowing mana core reflection near center
        col += vec3(0.1, 0.36, 0.62) * smoothstep(0.42, 0.0, r) * 0.85;
        float alpha = mix(0.86, 0.98, w);
        gl_FragColor = vec4(col, alpha);
      }`
  });
}

/* ---------------- terrain-hugging radial disc (for basalt drape, runes) ---------------- */
function drapeDisc(radius, rings, segs, cx, cz, yOff, tile, yFn = terrainHeight) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const r = Math.pow(i / rings, 0.85) * radius;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      pos.push(x, yFn(x, z) + yOff, z);
      uv.push(x / tile, z / tile);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const a = i * (segs + 1) + j, b = a + 1, c = a + segs + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* ---------------- road ribbon along terrain ---------------- */
function makeRoad(points, width, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], 0, p[1])));
  const N = 70, pos = [], uv = [], idx = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  let dist = 0, prev = null;
  for (let i = 0; i <= N; i++) {
    const k = i / N; curve.getPoint(k, p); curve.getTangent(k, t);
    const nx = -t.z, nz = t.x; const nl = Math.hypot(nx, nz) || 1;
    const w = width * (0.85 + 0.15 * Math.sin(i * 0.7));
    for (const s of [-1, 1]) {
      const x = p.x + nx / nl * w * 0.5 * s, z = p.z + nz / nl * w * 0.5 * s;
      pos.push(x, terrainHeight(x, z) + 0.08, z);
      uv.push((s + 1) * 0.5, dist / 4.5);
    }
    if (prev) dist += p.distanceTo(prev); prev = p.clone();
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  return m;
}

/* =========================================================
   createWorld
   ========================================================= */
export function createWorld(scene) {
  const colliders = [];
  const dynamic = [];
  const collAdd = (x, z, r) => colliders.push({x, z, r});

  const sunDir = new THREE.Vector3(0.52, 0.72, 0.36).normalize();
  scene.background = new THREE.Color(0x7c94c4);
  scene.fog = new THREE.Fog(0xb9c4dc, 85, 330);

  /* ---------------- sky ---------------- */
  const sky = makeSky(sunDir); scene.add(sky);

  /* ---------------- lights ---------------- */
  const hemi = new THREE.HemisphereLight(0xbdd4ff, 0x40352a, 0.62);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.35);
  sun.position.set(58, 92, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 240;
  sun.shadow.camera.left = -46; sun.shadow.camera.right = 46; sun.shadow.camera.top = 46; sun.shadow.camera.bottom = -46;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3.5;
  scene.add(sun); scene.add(sun.target);
  const rim = new THREE.DirectionalLight(0x88aaff, 0.55); rim.position.set(-60, 40, -50); scene.add(rim);
  scene.add(new THREE.AmbientLight(0x50608a, 0.28));

  /* ---------------- terrain ---------------- */
  const SIZE = 260, SEG = 160;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position; const uvA = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    uvA.setXY(i, (x + SIZE / 2) / SIZE, (z + SIZE / 2) / SIZE);
  }
  geo.computeVertexNormals(); geo.attributes.uv.needsUpdate = true;
  const groundDetail = tiled('grass', 42, 42); // normal/roughness detail tile (map not used)
  const terrainMat = new THREE.MeshStandardMaterial({
    map: T.ground.map, normalMap: groundDetail.normalMap, roughnessMap: groundDetail.roughnessMap,
    roughness: 1.0, metalness: 0.0, dithering: true
  });
  terrainMat.normalScale.set(1.15, 1.15);
  const terrain = new THREE.Mesh(geo, terrainMat); terrain.receiveShadow = true; scene.add(terrain);

  /* ---------------- roads ---------------- */
  const roadMat = texMat('dirt', {repeat: [1, 1], rough: 1, normalScale: 1.3, polygonOffset: true});
  scene.add(makeRoad([[0, 21], [4, 28], [14, 31], [30, 22], [46, 6], [56, -8], [62, -22]], 4.2, roadMat));
  scene.add(makeRoad([[0, 21], [-5, 28], [-16, 30], [-32, 20], [-48, 4], [-58, -10], [-62, -24]], 4.2, roadMat));
  scene.add(makeRoad([[0, 21], [1, 34], [-2, 50], [1, 64], [0, 76]], 4.8, roadMat));

  /* =========================================================
     SANCTUARY TOWN
     ========================================================= */
  const town = new THREE.Group(); scene.add(town);
  // plaza paving
  const plazaMat = texMat('stonePaving', {repeat: [10, 10], rough: 0.95, normalScale: 1.25});
  const plaza = mesh(town, new THREE.CircleGeometry(21, 72), plazaMat, {y: 0.06, rx: -Math.PI / 2, cast: false, recv: true});
  const goldMat = plainMat(0xd8ab4e, {rough: 0.28, metal: 1.0, env: true, envI: 1.15, emissive: 0x4a3308, ei: 0.35});
  for (const [rIn, rOut] of [[6.7, 7.25], [13.2, 13.62], [19.2, 19.95]]) {
    const ring = mesh(town, new THREE.RingGeometry(rIn, rOut, 96), goldMat, {y: 0.085, rx: -Math.PI / 2, cast: false, recv: true});
  }
  // radial paving accents
  const stripMat = texMat('stonePaving', {repeat: [1, 6], rough: 0.92, color: 0xd9cfb8});
  for (let i = 0; i < 4; i++) {
    mesh(town, new THREE.PlaneGeometry(2.4, 14.5), stripMat, {x: Math.sin(i * Math.PI / 2) * 10.6, z: Math.cos(i * Math.PI / 2) * 10.6, y: 0.075, rx: -Math.PI / 2, rz: i * Math.PI / 2, cast: false, recv: true});
  }

  /* ---- Fountain (Lathe basin + water shader + glowing crystal + jets) ---- */
  const fountain = new THREE.Group(); fountain.position.set(WORLD.fountain.x, 0, WORLD.fountain.z); town.add(fountain);
  const fStone = texMat('stoneWall', {repeat: [3, 1], rough: 0.86, color: 0xd9d4c8, normalScale: 1.2});
  const fTrim = texMat('metal', {repeat: [4, 1], rough: 0.3, metal: 0.95, env: true, envI: 1.2, color: 0xd2a64a});
  const basinProf = [[3.15, 0.0], [3.22, 0.18], [3.22, 0.55], [3.08, 0.85], [2.96, 0.98], [3.06, 1.06], [2.94, 1.14], [2.78, 1.12], [2.74, 0.98], [2.84, 0.8], [2.9, 0.45], [2.86, 0.18], [2.7, 0.12]];
  mesh(fountain, latheGeo(basinProf, 40), fStone, {cast: true, recv: true});
  mesh(fountain, new THREE.TorusGeometry(3.02, 0.10, 10, 48), fTrim, {y: 1.12, rx: Math.PI / 2});
  // pedestal + upper bowl
  const pedProf = [[1.15, 0.22], [0.98, 0.42], [0.72, 0.62], [0.56, 0.95], [0.5, 1.25], [0.62, 1.5], [0.86, 1.68], [0.92, 1.82], [0.72, 1.9], [0.3, 1.94]];
  mesh(fountain, latheGeo(pedProf, 32), fStone, {cast: true});
  mesh(fountain, new THREE.TorusGeometry(0.88, 0.06, 8, 32), fTrim, {y: 1.82, rx: Math.PI / 2});
  // column & crystal holder
  mesh(fountain, latheGeo([[0.3, 1.9], [0.22, 2.2], [0.17, 2.6], [0.24, 2.9], [0.32, 3.02], [0.2, 3.12]], 20), fStone, {cast: true});
  const crystalMat = emissiveMat(0x4fc4ff, 1.05, {rough: 0.12, metal: 0.1, color: 0x7fd8ff});
  const crystal = mesh(fountain, new THREE.OctahedronGeometry(0.62, 1), crystalMat, {y: 3.86, sy: 1.55});
  crystal.castShadow = false;
  const crystalCore = mesh(fountain, new THREE.IcosahedronGeometry(0.34, 2), emissiveMat(0xa8e4ff, 1.4, {rough: 0.1}), {y: 3.86, cast: false});
  const haloMat = new THREE.MeshBasicMaterial({color: 0x6fd4ff, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, map: T.fxGlow});
  const crystalHalo = mesh(fountain, new THREE.SphereGeometry(1.15, 16, 12), haloMat, {y: 3.86, cast: false});
  const crystalRings = [];
  for (const [r, rx, rz] of [[1.0, 1.2, 0.3], [1.25, -0.8, 1.1]]) {
    const rg = mesh(fountain, new THREE.TorusGeometry(r, 0.035, 8, 40), fTrim, {y: 3.86, rx, rz, cast: false}); crystalRings.push(rg);
  }
  // water surface
  const waterMat = makeWaterMaterial();
  const water = mesh(fountain, new THREE.CircleGeometry(2.8, 48), waterMat, {y: 0.94, rx: -Math.PI / 2, cast: false});
  // water jets (tube arcs) + droplets
  const jetMat = new THREE.MeshBasicMaterial({color: 0x9be8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false});
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pts = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; const r = 0.45 + t * 2.2; const y = 1.55 + Math.sin(t * Math.PI) * 1.05 - t * t * 0.55; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
    const jet = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.035, 6, false), jetMat);
    jet.castShadow = false; fountain.add(jet);
  }
  const fLight = new THREE.PointLight(0x4fc3ff, 20, 22, 1.7); fLight.position.y = 3.5; fountain.add(fLight);
  collAdd(WORLD.fountain.x, WORLD.fountain.z, 3.15);
  dynamic.push((dt, t) => {
    waterMat.uniforms.uTime.value = t;
    crystal.rotation.y += dt * 0.8; crystal.position.y = 3.86 + Math.sin(t * 1.8) * 0.16;
    crystalCore.rotation.y -= dt * 1.3; crystalCore.position.y = crystal.position.y;
    crystalHalo.position.y = crystal.position.y; crystalHalo.scale.setScalar(1 + Math.sin(t * 2.6) * 0.12);
    crystalRings[0].rotation.y += dt * 0.7; crystalRings[1].rotation.y -= dt * 0.5;
    crystalRings[0].position.y = crystalRings[1].position.y = crystal.position.y;
    crystalMat.emissiveIntensity = 1.4 + Math.sin(t * 2.4) * 0.35;
    fLight.intensity = 18 + Math.sin(t * 2.4) * 6;
  });

  /* ---- Town houses: round plaster/stone towers with curved tile roofs ---- */
  const houseDefs = [
    {a: 12,  w: 6.0, h: 4.2, roof: 0xb5503a},
    {a: 52,  w: 5.2, h: 3.7, roof: 0x3f5d8a},
    {a: 130, w: 6.4, h: 4.5, roof: 0x6a4a86},
    {a: 168, w: 5.0, h: 3.6, roof: 0x7a4a2a},
    {a: 212, w: 6.2, h: 4.3, roof: 0x3c6b50},
    {a: 250, w: 5.4, h: 3.9, roof: 0xb5503a},
    {a: 292, w: 6.0, h: 4.1, roof: 0x3f5d8a},
    {a: 330, w: 5.0, h: 3.5, roof: 0x6a4a86}
  ];
  const wallMats = [texMat('stoneWall', {repeat: [4, 2], rough: 0.9, color: 0xe6d8bd}), texMat('stoneWall', {repeat: [4, 2], rough: 0.9, color: 0xd9c6a4}), texMat('stoneWall', {repeat: [4, 2], rough: 0.9, color: 0xcbb79b})];
  const windowMat = emissiveMat(0xffb04e, 0.78, {rough: 0.5, color: 0xe8b264});
  const doorMat = texMat('bark', {repeat: [2, 2], rough: 0.8, color: 0x8a5a34});
  const frameMat = plainMat(0x3a2c20, {rough: 0.6, metal: 0.3});
  const roofFrameMat = plainMat(0x4a3a2c, {rough: 0.7});
  houseDefs.forEach((hd, idx) => {
    const rad = hd.a * Math.PI / 180;
    const hx = Math.cos(rad) * 17.6, hz = Math.sin(rad) * 17.6;
    const g = new THREE.Group(); g.position.set(hx, 0, hz); g.rotation.y = Math.atan2(-hx, -hz); town.add(g);
    const R = hd.w * 0.5;
    // base plinth + main round wall
    mesh(g, latheGeo([[R * 1.12, 0], [R * 1.12, 0.5], [R * 1.02, 0.72]], 28), wallMats[idx % 3], {cast: true, recv: true});
    mesh(g, latheGeo([[R * 1.02, 0.72], [R * 1.0, hd.h * 0.45], [R * 0.96, hd.h]], 28), wallMats[(idx + 1) % 3], {cast: true, recv: true});
    // timber ring beams
    for (const by of [0.74, hd.h * 0.5, hd.h - 0.08]) mesh(g, new THREE.TorusGeometry(R * (by < hd.h * 0.6 ? 1.02 : 0.97), 0.09, 8, 36), roofFrameMat, {y: by, rx: Math.PI / 2});
    // curved tile roof (Lathe)
    const roofCol = hd.roof;
    const roofMat = texMat('roofTile', {repeat: [5, 3], rough: 0.72, color: roofCol, normalScale: 1.4});
    const rProf = [[R * 1.28, hd.h - 0.05], [R * 1.32, hd.h + 0.16], [R * 1.12, hd.h + 0.62], [R * 0.8, hd.h + 1.2], [R * 0.46, hd.h + 1.85], [R * 0.2, hd.h + 2.45], [0.02, hd.h + 2.95]];
    const roof = mesh(g, latheGeo(rProf, 32), roofMat, {sy: 1, cast: true, recv: true});
    // eave trim
    mesh(g, new THREE.TorusGeometry(R * 1.3, 0.085, 8, 36), goldMat, {y: hd.h + 0.04, rx: Math.PI / 2});
    // finial
    mesh(g, new THREE.SphereGeometry(0.14, 12, 10), goldMat, {y: hd.h + 3.02});
    // arched windows around the tower (front + 2 sides)
    for (const [ang, wy] of [[0, hd.h * 0.64], [1.2, hd.h * 0.6], [-1.2, hd.h * 0.6], [0, hd.h * 0.3]]) {
      const rr = R * (wy > hd.h * 0.5 ? 0.99 : 1.01) + 0.03;
      const wx = Math.sin(ang) * rr, wz = Math.cos(ang) * rr;
      const wg = new THREE.Group(); wg.position.set(wx, wy, wz); wg.rotation.y = ang; g.add(wg);
      mesh(wg, new THREE.ShapeGeometry(archShape(0.72, 1.18), 6), windowMat, {cast: false});
      mesh(wg, new THREE.TorusGeometry(0.38, 0.055, 6, 14, Math.PI), frameMat, {y: 0.8, z: 0.01, cast: false});
      mesh(wg, new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5), frameMat, {y: 0.55, cast: false});
    }
    // door facing plaza
    {
      const dr = R * 1.02 + 0.03; const dg = new THREE.Group(); dg.position.set(0, 0.12, dr); g.add(dg);
      mesh(dg, new THREE.ShapeGeometry(archShape(1.15, 2.15), 6), doorMat, {cast: false});
      mesh(dg, new THREE.TorusGeometry(0.58, 0.11, 8, 20), wallMats[0], {y: 1.57, z: 0.02, cast: false});
      for (const sx of [-0.58, 0.58]) mesh(dg, new THREE.CylinderGeometry(0.11, 0.13, 1.6, 8), wallMats[0], {x: sx, y: 0.78, cast: false});
      mesh(dg, new THREE.SphereGeometry(0.055, 8, 6), goldMat, {x: 0.32, y: 1.05, z: 0.06, cast: false});
      // step
      mesh(dg, latheGeo([[0.95, 0], [0.9, 0.14], [0.8, 0.16]], 16), wallMats[0], {y: -0.1, cast: false, recv: true});
    }
    // chimney
    const ch = mesh(g, latheGeo([[0.34, hd.h + 1.0], [0.3, hd.h + 2.0], [0.36, hd.h + 2.25], [0.28, hd.h + 2.35]], 14), wallMats[2], {x: R * 0.55, y: 0, z: -R * 0.3, rz: 0.06});
    town.add(g);
    collAdd(hx, hz, Math.max(hd.w, 4.8) * 0.56);
  });

  /* ---- Castle gate & curtain wall (+z entrance) ---- */
  const gateG = new THREE.Group(); town.add(gateG);
  const wallMatBig = texMat('stoneWall', {repeat: [10, 2], rough: 0.9, color: 0xd8ccb4, side: THREE.DoubleSide, normalScale: 1.3});
  const wallMatB = texMat('stoneWall', {repeat: [4, 1], rough: 0.9, color: 0xc8bba2, normalScale: 1.3});
  // curved curtain walls flanking the gate: arc centered origin radius 21 from ±18°..±62° around +z
  for (const [a0, a1] of [[0.34, 1.15], [-1.15, -0.34]]) {
    const thetaStart = Math.PI / 2 - a1 + 0, thetaLength = (a1 - a0);
    const wall = mesh(gateG, new THREE.CylinderGeometry(22.4, 22.8, 4.8, 28, 1, true, thetaStart, thetaLength), wallMatBig, {y: 2.4, cast: true, recv: true});
    // top walkway
    const len = 22.4 * thetaLength;
    for (let i = 0; i <= 12; i++) {
      const a = a0 + (i / 12) * (a1 - a0);
      const x = Math.sin(a) * 22.4, z = Math.cos(a) * 22.4;
      if (i % 2 === 0) mesh(gateG, roundedBoxGeo(0.72, 0.72, 0.6, 0.16), wallMatB, {x, y: 5.15, z, ry: a + Math.PI / 2, cast: true});
    }
    // base plinth arc
    mesh(gateG, new THREE.CylinderGeometry(22.9, 23.1, 0.7, 28, 1, true, thetaStart, thetaLength), wallMatB, {y: 0.35, cast: false, recv: true});
  }
  // gate towers
  for (const sx of [-5.1, 5.1]) {
    const tg = new THREE.Group(); tg.position.set(sx, 0, 20.2); gateG.add(tg);
    mesh(tg, latheGeo([[1.72, 0], [1.78, 0.8], [1.6, 2.4], [1.5, 5.6], [1.66, 5.9], [1.5, 6.05], [1.3, 6.05]], 24), texMat('stoneWall', {repeat: [4, 3], rough: 0.9, color: 0xd4c7ae}), {cast: true, recv: true});
    // battlement ring
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; mesh(tg, roundedBoxGeo(0.62, 0.7, 0.5, 0.16), wallMatB, {x: Math.cos(a) * 1.34, y: 6.35, z: Math.sin(a) * 1.34, ry: -a + Math.PI / 2}); }
    // curved roof spire
    mesh(tg, latheGeo([[1.62, 6.1], [1.7, 6.35], [1.28, 6.95], [0.82, 7.8], [0.4, 8.7], [0.05, 9.6]], 24), texMat('roofTile', {repeat: [5, 2], rough: 0.7, color: 0x3f5d8a}), {cast: true});
    mesh(tg, new THREE.SphereGeometry(0.15, 10, 8), goldMat, {y: 9.7});
    // glowing tower window
    for (const a of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5]) {
      if (a === Math.PI) continue; // skip inner-facing
      const wg = new THREE.Group(); wg.position.set(Math.sin(a) * 1.58, 3.4, Math.cos(a) * 1.58); wg.rotation.y = a; tg.add(wg);
      mesh(wg, new THREE.ShapeGeometry(archShape(0.5, 0.95), 6), windowMat, {cast: false});
    }
    collAdd(sx, 20.2, 1.55);
  }
  // gate arch spanning between towers (wide opening so the camera can see through)
  {
    const arch = mesh(gateG, new THREE.TorusGeometry(4.15, 0.5, 14, 40, Math.PI), texMat('stoneWall', {repeat: [6, 1], rough: 0.85, color: 0xd8cbb2}), {x: 0, y: 4.05, z: 20.2});
    mesh(gateG, new THREE.TorusGeometry(3.62, 0.15, 8, 40, Math.PI), goldMat, {x: 0, y: 4.05, z: 20.2});
    mesh(gateG, new THREE.OctahedronGeometry(0.36, 0), emissiveMat(0xffcf7a, 1.3, {rough: 0.2}), {x: 0, y: 8.55, z: 20.3});
    // banners hanging from the arch
    for (const bx of [-2.2, 2.2]) {
      const bxPos = bx, bz = 20.0;
      mesh(gateG, new THREE.CylinderGeometry(0.06, 0.08, 1.0, 8), frameMat, {x: bxPos, y: 6.7, z: bz, rz: Math.PI / 2});
      const bm = texMat('cloth', {repeat: [1, 2], rough: 0.9, color: bx < 0 ? 0xa83445 : 0x3a5c9a, side: THREE.DoubleSide});
      const banner = mesh(gateG, new THREE.PlaneGeometry(1.0, 2.0, 4, 8), bm, {x: bxPos, y: 5.6, z: bz, cast: true});
      const bpos = banner.geometry.attributes.position; const base = bpos.array.slice();
      dynamic.push((dt, t) => {
        const a = bpos.array;
        for (let i = 0; i < bpos.count; i++) { const y = base[i * 3 + 1]; a[i * 3 + 2] = Math.sin(t * 2.4 + y * 2.2 + bx) * 0.09 * (0.5 + (1.0 - y) * 0.4); }
        bpos.needsUpdate = true; banner.geometry.computeVertexNormals();
      });
      mesh(gateG, new THREE.OctahedronGeometry(0.14, 0), goldMat, {x: bxPos, y: 4.55, z: bz});
    }
    // gate lanterns (braziers; emissive + bloom only to keep light count low)
    for (const sx of [-3.4, 3.4]) {
      mesh(gateG, new THREE.SphereGeometry(0.2, 12, 10), emissiveMat(0xffc46a, 1.4), {x: sx, y: 4.3, z: 21.6, cast: false});
      mesh(gateG, latheGeo([[0.26, 3.95], [0.12, 4.08], [0.17, 4.2], [0.24, 4.26]], 12), frameMat, {x: sx, y: 0, z: 21.6});
    }
  }

  /* ---- lamp posts ---- */
  const lampMetal = texMat('metal', {repeat: [1, 2], rough: 0.35, metal: 0.95, env: true, envI: 1.1, color: 0x3d3a36});
  const lampGlass = emissiveMat(0xffd88a, 1.15, {rough: 0.25, transparent: true, opacity: 0.85});
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    const x = Math.cos(a) * 15.4, z = Math.sin(a) * 15.4;
    const lg = new THREE.Group(); lg.position.set(x, 0, z); town.add(lg);
    mesh(lg, latheGeo([[0.32, 0], [0.3, 0.22], [0.18, 0.4], [0.13, 0.8], [0.1, 2.2], [0.13, 3.1], [0.22, 3.25], [0.1, 3.34]], 14), lampMetal, {cast: true});
    mesh(lg, latheGeo([[0.1, 3.3], [0.26, 3.42], [0.3, 3.72], [0.18, 3.88], [0.06, 3.92]], 14), lampGlass, {cast: false});
    mesh(lg, new THREE.SphereGeometry(0.19, 12, 10), emissiveMat(0xffe2a0, 1.5), {y: 3.62, cast: false});
    for (const [rx, rz] of [[0, 0], [Math.PI / 2, 0]]) mesh(lg, new THREE.TorusGeometry(0.31, 0.025, 6, 14), lampMetal, {y: 3.62, rx, rz});
  }

  /* =========================================================
     EMERALD PLAINS
     ========================================================= */
  const plainsC = {x: 64, z: -22};
  const prnd = seeded(4242);
  const barkMat = texMat('bark', {repeat: [2, 3], rough: 0.95, color: 0x8a6a4a, normalScale: 1.4});
  const leafMats = [
    texMat('leaves', {repeat: [2, 2], rough: 0.85, color: 0x8fe08a, normalScale: 1.2}),
    texMat('leaves', {repeat: [2, 2], rough: 0.85, color: 0x6fcf6e, normalScale: 1.2}),
    texMat('leaves', {repeat: [2, 2], rough: 0.85, color: 0xa8eb7e, normalScale: 1.2})
  ];
  const rockMat = texMat('rock', {repeat: [2, 2], rough: 0.95, color: 0x9a9ea8, normalScale: 1.3});
  // organic blob foliage geometry variants (shared)
  function makeBlobGeo(r, amp, seed) {
    const g = new THREE.SphereGeometry(r, 14, 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + (fbm2(x * 1.3 + seed, z * 1.3 + y * 0.9 + seed * 2.1, seed, 3) - 0.5) * 2 * amp;
      p.setXYZ(i, x * n, y * n * 0.86, z * n);
    }
    g.computeVertexNormals(); return g;
  }
  const blobGeos = [makeBlobGeo(1, 0.2, 3), makeBlobGeo(1, 0.24, 17), makeBlobGeo(1, 0.18, 29)];
  const trunkProf = [[0.62, 0], [0.46, 0.35], [0.34, 0.9], [0.28, 2.1], [0.22, 3.0], [0.26, 3.3]];
  const trunkGeo = latheGeo(trunkProf, 12);
  function plantTree(x, z, scale = 1) {
    const y = terrainHeight(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(scale); g.rotation.y = prnd() * Math.PI * 2;
    mesh(g, trunkGeo, barkMat, {cast: true, recv: true});
    // root flares
    for (let i = 0; i < 2; i++) { const a = i * Math.PI + 0.4; mesh(g, new THREE.CapsuleGeometry(0.12, 0.5, 4, 8), barkMat, {x: Math.cos(a) * 0.42, y: 0.12, z: Math.sin(a) * 0.42, rz: Math.sin(a) * 0.9, rx: -Math.cos(a) * 0.9}); }
    // branches
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI * 2 / 3 + prnd();
      const pts = [new THREE.Vector3(0, 2.5 + i * 0.25, 0), new THREE.Vector3(Math.cos(a) * 0.8, 3.3 + i * 0.2, Math.sin(a) * 0.8), new THREE.Vector3(Math.cos(a) * 1.35, 3.95, Math.sin(a) * 1.35)];
      mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.12, 6), barkMat, {cast: true});
    }
    // multi-layered foliage canopy (clusters of organic blobs)
    const clusters = 6;
    for (let i = 0; i < clusters; i++) {
      const a = (i / clusters) * Math.PI * 2 + prnd() * 0.7;
      const rr = i === 0 ? 0 : 0.75 + prnd() * 0.85;
      const yy = 4.15 + (i === 0 ? 0.85 : prnd() * 1.25 - 0.35);
      const r = i === 0 ? 1.5 : 0.95 + prnd() * 0.5;
      const blob = mesh(g, blobGeos[i % 3], leafMats[i % 3], {x: Math.cos(a) * rr, y: yy, z: Math.sin(a) * rr, ry: prnd() * 6.28, rz: (prnd() - 0.5) * 0.4, sx: r, sy: r * (0.82 + prnd() * 0.25), sz: r, cast: true, recv: true});
    }
    // lower skirt cluster
    mesh(g, blobGeos[1], leafMats[2], {x: 0.3, y: 3.5, z: -0.25, sx: 1.05, sy: 0.7, sz: 1.05, cast: true});
    scene.add(g);
    collAdd(x, z, 0.85 * scale);
  }
  let placed = 0, guard = 0;
  while (placed < 32 && guard++ < 400) {
    const a = prnd() * Math.PI * 2, r = 5 + prnd() * 30;
    const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 36) continue;
    if (Math.hypot(x - WORLD.bossPos.x, z - WORLD.bossPos.z) < 38) continue;
    if (Math.hypot(x + 62, z + 24) < 34) continue;
    plantTree(x, z, 0.85 + prnd() * 0.6);
    placed++;
  }
  // bushes
  for (let i = 0; i < 16; i++) {
    const a = prnd() * Math.PI * 2, r = 6 + prnd() * 27;
    const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 34) continue;
    const y = terrainHeight(x, z);
    const bg = new THREE.Group(); bg.position.set(x, y + 0.42, z); bg.rotation.y = prnd() * 6.28; scene.add(bg);
    for (let k = 0; k < 3; k++) mesh(bg, blobGeos[k % 3], leafMats[(i + k) % 3], {x: (k - 1) * 0.48, y: 0.05 * k, z: (k % 2) * 0.3 - 0.15, sx: 0.55 + prnd() * 0.25, sy: 0.5 + prnd() * 0.15, sz: 0.55 + prnd() * 0.25, cast: true});
  }
  // rocks
  for (let i = 0; i < 12; i++) {
    const a = prnd() * Math.PI * 2, r = 7 + prnd() * 27;
    const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 34) continue;
    const s = 0.7 + prnd() * 1.2;
    mesh(scene, new THREE.DodecahedronGeometry(s, 1), rockMat, {x, y: terrainHeight(x, z) + s * 0.32, z, rx: prnd() * 3, ry: prnd() * 3, rz: prnd() * 3, sx: 1, sy: 0.72, sz: 1, cast: true, recv: true});
  }
  // instanced grass tufts (crossed alpha planes)
  {
    const tuftGeo = new THREE.PlaneGeometry(1, 1); tuftGeo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({map: T.fxTuft, transparent: true, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, color: 0xffffff, emissive: 0x16300f, emissiveIntensity: 0.35});
    const COUNT = 760;
    const inst = new THREE.InstancedMesh(tuftGeo, mat, COUNT * 2);
    inst.castShadow = false; inst.receiveShadow = false;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < COUNT; i++) {
      const a = prnd() * Math.PI * 2, r = 3 + prnd() * 34;
      const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
      const y = terrainHeight(x, z); const s = 0.85 + prnd() * 1.0;
      for (let k = 0; k < 2; k++) {
        dummy.position.set(x, y, z); dummy.rotation.set(0, k * Math.PI / 2 + prnd() * 0.6, 0); dummy.scale.set(s * 1.1, s, 1);
        dummy.updateMatrix(); inst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    inst.count = idx; inst.instanceMatrix.needsUpdate = true; scene.add(inst);
  }
  // glowing flowers
  {
    const fGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const fMat = new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0.75, roughness: 0.5});
    const inst = new THREE.InstancedMesh(fGeo, fMat, 220);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    const palette = [0xffd166, 0xff8fa3, 0xffffff, 0xc49bff, 0x9be7ff];
    for (let i = 0; i < 220; i++) {
      const a = prnd() * Math.PI * 2, r = 4 + prnd() * 30;
      const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
      m4.makeTranslation(x, terrainHeight(x, z) + 0.28, z);
      inst.setMatrixAt(i, m4); inst.setColorAt(i, c.setHex(palette[i % palette.length]));
    }
    inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    scene.add(inst);
  }

  /* =========================================================
     ANCIENT RUINS
     ========================================================= */
  const ruinsC = {x: -62, z: -24};
  const rrnd = seeded(9911);
  const ruinMat = texMat('ancientStone', {repeat: [2, 2], rough: 0.93, color: 0xe2deef, normalScale: 1.3});
  const ruinDark = texMat('ancientStone', {repeat: [2, 2], rough: 0.93, color: 0xb4b0cc, normalScale: 1.3});
  const runeGlowMat = emissiveMat(0xb08cff, 1.5, {rough: 0.2, metal: 0.1});
  const runeBasic = new THREE.MeshBasicMaterial({map: T.fxRuneCircle, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(0x7a55e0), side: THREE.DoubleSide});
  {
    const y = terrainHeight(ruinsC.x, ruinsC.z);
    const dais = new THREE.Group(); dais.position.set(ruinsC.x, y, ruinsC.z); scene.add(dais);
    mesh(dais, latheGeo([[9.6, 0], [9.5, 0.28], [8.7, 0.34], [8.6, 0.5], [7.9, 0.55], [7.7, 0.72], [7.4, 0.72]], 48), ruinDark, {cast: false, recv: true});
    mesh(dais, new THREE.TorusGeometry(8.65, 0.1, 8, 64), runeGlowMat, {y: 0.52, rx: Math.PI / 2, cast: false});
    // rune circle (glowing)
    const runeDisc = mesh(dais, new THREE.PlaneGeometry(13.2, 13.2), runeBasic, {y: 0.78, rx: -Math.PI / 2, cast: false});
    dynamic.push((dt, t) => { runeBasic.opacity = 0.42 + Math.sin(t * 2.1) * 0.16; runeDisc.rotation.z += dt * 0.16; });
    // central altar obelisk
    mesh(dais, latheGeo([[1.1, 0.72], [0.95, 1.0], [0.7, 1.5], [0.52, 2.1], [0.44, 2.7], [0.3, 3.0]], 8), ruinMat, {cast: true});
    mesh(dais, new THREE.OctahedronGeometry(0.42, 0), emissiveMat(0xc9a8ff, 1.6, {rough: 0.15}), {y: 3.75, sy: 1.5, cast: false});
    const daisLight = new THREE.PointLight(0x9a6bff, 15, 24, 1.7); daisLight.position.set(0, 3.6, 0); dais.add(daisLight);
    dynamic.push((dt, t) => { daisLight.intensity = 13 + Math.sin(t * 2.1) * 5; });
  }
  // pillars (Lathe with base, tapered shaft, capital)
  const pillarProf = (h) => [[1.05, 0], [1.08, 0.22], [0.86, 0.36], [0.74, 0.62], [0.62, h * 0.5], [0.58, h - 0.42], [0.76, h - 0.3], [0.9, h - 0.08], [0.92, h]];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rrnd() * 0.3;
    const r = 11 + rrnd() * 14;
    const x = ruinsC.x + Math.cos(a) * r, z = ruinsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 32) continue;
    const h = 2.4 + rrnd() * 4.4;
    const y = terrainHeight(x, z);
    const p = mesh(scene, latheGeo(pillarProf(h), 18), rrnd() > 0.5 ? ruinMat : ruinDark, {x, y, z, rz: (rrnd() - 0.5) * 0.1, cast: true, recv: true});
    mesh(scene, new THREE.TorusGeometry(0.86, 0.11, 8, 22), ruinMat, {x, y: y + h - 0.02, z, rx: Math.PI / 2, cast: true});
    if (rrnd() > 0.45) mesh(scene, new THREE.OctahedronGeometry(0.2, 0), runeGlowMat, {x: x + 0.5, y: y + h * 0.72, z: z + 0.5, cast: false});
    collAdd(x, z, 0.95);
  }
  // arches
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.5;
    const r = 15 + rrnd() * 7;
    const cx = ruinsC.x + Math.cos(a) * r, cz = ruinsC.z + Math.sin(a) * r;
    const yaw = a + Math.PI / 2;
    const g = new THREE.Group(); g.position.set(cx, terrainHeight(cx, cz), cz); g.rotation.y = yaw; scene.add(g);
    const h = 4.6;
    for (const sx of [-2.3, 2.3]) {
      mesh(g, latheGeo([[0.82, 0], [0.86, 0.2], [0.66, 0.34], [0.56, 0.6], [0.5, h * 0.55], [0.64, h - 0.2], [0.7, h]], 16), ruinMat, {x: sx, y: 0, cast: true, recv: true});
    }
    const arc = mesh(g, new THREE.TorusGeometry(2.3, 0.52, 12, 26, Math.PI), ruinDark, {y: h, cast: true, recv: true});
    mesh(g, new THREE.OctahedronGeometry(0.26, 0), runeGlowMat, {y: h + 2.35, cast: false});
    const wx = Math.cos(yaw) * 2.3, wz = -Math.sin(yaw) * 2.3;
    collAdd(cx + wx, cz + wz, 0.9); collAdd(cx - wx, cz - wz, 0.9);
  }
  // crumbling curved walls
  for (let i = 0; i < 6; i++) {
    const a = rrnd() * Math.PI * 2, r = 14 + rrnd() * 14;
    const x = ruinsC.x + Math.cos(a) * r, z = ruinsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 30) continue;
    const h = 1.6 + rrnd() * 2.4; const w = 4 + rrnd() * 3.4;
    const y = terrainHeight(x, z);
    const wall = mesh(scene, new THREE.CylinderGeometry(w * 0.9, w * 0.95, h, 20, 1, true, rrnd() * 2, 0.85), i % 2 ? ruinMat : ruinDark, {x, y: y + h / 2 - 0.1, z, ry: rrnd() * 6, cast: true, recv: true});
  }
  // rune crystals on pedestals
  const crystalObjs = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.8;
    const r = 9 + rrnd() * 13;
    const x = ruinsC.x + Math.cos(a) * r, z = ruinsC.z + Math.sin(a) * r;
    const y = terrainHeight(x, z);
    mesh(scene, latheGeo([[0.78, 0], [0.8, 0.18], [0.58, 0.34], [0.5, 0.8], [0.62, 1.06], [0.5, 1.18]], 14), ruinDark, {x, y, z, cast: true});
    const crMat = emissiveMat(0xb992ff, 1.6, {rough: 0.12, metal: 0.15});
    const cr = mesh(scene, new THREE.OctahedronGeometry(0.62, 0), crMat, {x, y: y + 2.3, z, sy: 1.55, cast: false});
    const ring = mesh(scene, new THREE.TorusGeometry(0.9, 0.035, 6, 24), goldMat, {x, y: y + 2.3, z, rx: 1.1, cast: false});
    crystalObjs.push({m: cr, ring, y: y + 2.3, ph: i});
  }
  dynamic.push((dt, t) => { for (const c of crystalObjs) { c.m.rotation.y += dt * 0.8; c.m.position.y = c.y + Math.sin(t * 1.6 + c.ph) * 0.22; c.ring.rotation.y += dt * 0.9; c.ring.position.y = c.m.position.y; } });
  // floating rune tablets around the dais
  const tabletMat = texMat('ancientStone', {repeat: [1, 1], rough: 0.9, color: 0xa8a2c0});
  const runeOverlayMat = new THREE.MeshBasicMaterial({map: T.fxRuneStrip, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(0x7a55e0)});
  const tablets = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + 0.4;
    const tg = new THREE.Group(); const rr = 6.2; tg.position.set(ruinsC.x + Math.cos(a) * rr, terrainHeight(ruinsC.x, ruinsC.z) + 2.4, ruinsC.z + Math.sin(a) * rr); tg.rotation.y = -a + Math.PI / 2; scene.add(tg);
    mesh(tg, roundedBoxGeo(1.5, 2.1, 0.3, 0.28), tabletMat, {cast: true});
    mesh(tg, new THREE.PlaneGeometry(1.5, 1.7), runeOverlayMat, {z: 0.17, cast: false});
    mesh(tg, new THREE.PlaneGeometry(1.5, 1.7), runeOverlayMat, {z: -0.17, ry: Math.PI, cast: false});
    tablets.push({g: tg, y: tg.position.y, ph: i * 1.3});
  }
  dynamic.push((dt, t) => { for (const tb of tablets) { tb.g.position.y = tb.y + Math.sin(t * 1.1 + tb.ph) * 0.25; tb.g.rotation.y += dt * 0.22; } });

  /* =========================================================
     ABYSSAL CALDERA
     ========================================================= */
  const calC = {x: WORLD.bossPos.x, z: WORLD.bossPos.z};
  const crnd = seeded(5150);
  // cracked basalt drape with glowing lava seams (emissive map pulses)
  {
    const drapeMat = texMat('basalt', {repeat: [1, 1], rough: 0.82, color: 0xffffff, emissive: 0xffffff, ei: 0.72, emissiveMap: true, normalScale: 1.5, polygonOffset: true});
    const drape = new THREE.Mesh(drapeDisc(37, 34, 72, calC.x, calC.z, 0.07, 7.5), drapeMat);
    drape.receiveShadow = true; scene.add(drape);
    dynamic.push((dt, t) => { drapeMat.emissiveIntensity = 0.62 + Math.sin(t * 2.2) * 0.16; });
  }
  // lava pools
  const lavaMat = makeLavaMaterial();
  const poolRimMat = texMat('basalt', {repeat: [2, 1], rough: 0.85, color: 0x5a4a52, emissive: 0xff5a1a, ei: 0.22, emissiveMap: false});
  for (const p of WORLD.lavaPools) {
    const y = terrainHeight(p.x, p.z);
    const rim = mesh(scene, latheGeo([[p.r + 0.15, 0.18], [p.r + 0.42, 0.42], [p.r + 0.85, 0.3], [p.r + 1.05, 0.02]], 32), poolRimMat, {x: p.x, y: y - 0.06, z: p.z, cast: false, recv: true});
    const lava = mesh(scene, new THREE.CircleGeometry(p.r + 0.12, 40), lavaMat, {x: p.x, y: y + 0.21, z: p.z, rx: -Math.PI / 2, cast: false});
    for (let k = 0; k < 4; k++) {
      const a = k * 2.1 + p.x, rr = p.r * (0.2 + k * 0.18);
      mesh(scene, new THREE.DodecahedronGeometry(0.3 + k * 0.09, 1), poolRimMat, {x: p.x + Math.cos(a) * rr, y: y + 0.36, z: p.z + Math.sin(a) * rr, sy: 0.42, ry: a, cast: true});
    }
  }
  const calLight = new THREE.PointLight(0xff6a22, 22, 42, 1.6); calLight.position.set(calC.x, 7, calC.z); scene.add(calLight);
  // boss arena rune circle
  {
    const y = terrainHeight(calC.x, calC.z);
    const runeM = new THREE.MeshBasicMaterial({map: T.fxRuneCircle, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(0xd8541e), side: THREE.DoubleSide});
    const circle = mesh(scene, new THREE.PlaneGeometry(19, 19), runeM, {x: calC.x, y: y + 0.22, z: calC.z, rx: -Math.PI / 2, cast: false});
    const ringM = emissiveMat(0xff7a2e, 1.2, {rough: 0.3, transparent: true, opacity: 0.85, side: THREE.DoubleSide});
    const ring = mesh(scene, new THREE.RingGeometry(6.5, 6.85, 64), ringM, {x: calC.x, y: y + 0.2, z: calC.z, rx: -Math.PI / 2, cast: false});
    dynamic.push((dt, t) => { runeM.opacity = 0.36 + Math.sin(t * 2.6) * 0.14; circle.rotation.z -= dt * 0.12; ring.rotation.z += dt * 0.2; ringM.emissiveIntensity = 1.0 + Math.sin(t * 2.6) * 0.35; });
  }
  // obsidian spike clusters (curved lathe spikes)
  const obsMat = texMat('obsidian', {repeat: [1, 2], rough: 0.25, metal: 0.55, env: true, envI: 1.25, color: 0xffffff, emissive: 0xffffff, ei: 0.6, emissiveMap: true, normalScale: 1.3});
  function spikeGeo(h, r) {
    return latheGeo([[r * 1.15, 0], [r, h * 0.18], [r * 0.72, h * 0.45], [r * 0.42, h * 0.72], [r * 0.16, h * 0.92], [0.02, h]], 10);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + crnd() * 0.25;
    const r = 25 + crnd() * 8;
    const x = calC.x + Math.cos(a) * r, z = calC.z + Math.sin(a) * r;
    const h = 4.4 + crnd() * 6;
    const y = terrainHeight(x, z);
    const sg = new THREE.Group(); sg.position.set(x, y - 0.3, z); sg.rotation.set((crnd() - 0.5) * 0.22, crnd() * 6, (crnd() - 0.5) * 0.22); scene.add(sg);
    mesh(sg, spikeGeo(h, 1.05 + crnd() * 0.7), obsMat, {cast: true, recv: true});
    for (let k = 0; k < 2; k++) {
      const sa = crnd() * 6.28, sr = 0.75 + crnd() * 0.4, sh = h * (0.35 + crnd() * 0.3);
      mesh(sg, spikeGeo(sh, 0.5 + crnd() * 0.35), obsMat, {x: Math.cos(sa) * sr, z: Math.sin(sa) * sr, rz: (crnd() - 0.5) * 0.7, rx: (crnd() - 0.5) * 0.5, cast: true});
    }
    collAdd(x, z, 1.25);
  }
  // embers rising over caldera
  {
    const N = 300; const posArr = new Float32Array(N * 3); const seeds = [];
    for (let i = 0; i < N; i++) {
      const a = crnd() * Math.PI * 2, r = crnd() * 34;
      const x = calC.x + Math.cos(a) * r, z = calC.z + Math.sin(a) * r;
      seeds.push({x, z, y: crnd() * 16, sp: 0.6 + crnd() * 1.9, ph: crnd() * 6});
      posArr[i * 3] = x; posArr[i * 3 + 1] = seeds[i].y; posArr[i * 3 + 2] = z;
    }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const em = new THREE.PointsMaterial({color: 0xff9a4a, size: 0.36, map: T.fxGlow, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true});
    const pts = new THREE.Points(eg, em); scene.add(pts);
    dynamic.push((dt, t) => {
      const arr = eg.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const s = seeds[i]; s.y += dt * s.sp; if (s.y > 18) s.y = 0;
        arr[i * 3] = s.x + Math.sin(t * 0.9 + s.ph) * 0.8;
        arr[i * 3 + 1] = terrainHeight(s.x, s.z) + 0.4 + s.y;
        arr[i * 3 + 2] = s.z + Math.cos(t * 0.7 + s.ph) * 0.8;
      }
      eg.attributes.position.needsUpdate = true;
    });
  }

  /* ---------------- floating mana motes across the world ---------------- */
  {
    const N = 220; const posArr = new Float32Array(N * 3); const seeds = [];
    const mrnd = seeded(7711);
    for (let i = 0; i < N; i++) {
      const a = mrnd() * Math.PI * 2, r = 6 + mrnd() * 100;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      seeds.push({x, z, y: 0.8 + mrnd() * 6, ph: mrnd() * 6.28, sp: 0.25 + mrnd() * 0.5});
      posArr[i * 3] = x; posArr[i * 3 + 1] = terrainHeight(x, z) + seeds[i].y; posArr[i * 3 + 2] = z;
    }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const mm = new THREE.PointsMaterial({color: 0xa8ecff, size: 0.28, map: T.fxGlow, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true});
    const mpts = new THREE.Points(mg, mm); scene.add(mpts);
    dynamic.push((dt, t) => {
      const arr = mg.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const s = seeds[i];
        arr[i * 3] = s.x + Math.sin(t * 0.35 * s.sp + s.ph) * 1.6;
        arr[i * 3 + 1] = terrainHeight(s.x, s.z) + s.y + Math.sin(t * 0.8 * s.sp + s.ph * 2) * 0.9;
        arr[i * 3 + 2] = s.z + Math.cos(t * 0.3 * s.sp + s.ph) * 1.6;
      }
      mg.attributes.position.needsUpdate = true;
      mm.opacity = 0.44 + Math.sin(t * 1.3) * 0.1;
    });
  }

  /* ---------------- boundary mountain range (organic polar heightfield) ---------------- */
  {
    const TH = 160, RAD = 12, R0 = 112, R1 = 240;
    const posA = [], colA = [], uvA2 = [], idxA = [];
    const cLow = new THREE.Color(0x3d4660), cMid = new THREE.Color(0x4c5674), cSnow = new THREE.Color(0xdfe8f5), cDark = new THREE.Color(0x262c46);
    for (let i = 0; i <= RAD; i++) {
      const rt = i / RAD; const r = lerp(R0, R1, Math.pow(rt, 1.15));
      for (let j = 0; j <= TH; j++) {
        const a = (j / TH) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const rise = smoothstep(R0, R0 + 58, r);
        const ridge = Math.pow(1 - Math.abs(fbm2(a * 2.6, r * 0.018, 41, 4) * 2 - 1), 1.6);
        const peaks = 18 + 58 * ridge + 22 * fbm2(a * 6.0, r * 0.03, 77, 3);
        const h = terrainHeight(x, z) + rise * peaks;
        posA.push(x, h, z);
        uvA2.push(x / 26, z / 26);
        const base = terrainHeight(x, z);
        const snow = smoothstep(34, 56, h - base) * (0.65 + 0.35 * fbm2(a * 8, r * 0.04, 91, 2));
        const c = new THREE.Color().copy(cLow).lerp(cMid, fbm2(a * 4, r * 0.03, 55, 3)).lerp(cSnow, clamp(snow, 0, 1)).lerp(cDark, smoothstep(0.4, 0, rise) * 0.4);
        colA.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < RAD; i++) for (let j = 0; j < TH; j++) {
      const a = i * (TH + 1) + j, b = a + 1, c = a + TH + 1, d = c + 1;
      idxA.push(a, b, c, b, d, c);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(posA, 3));
    mg.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
    mg.setAttribute('uv', new THREE.Float32BufferAttribute(uvA2, 2));
    mg.setIndex(idxA); mg.computeVertexNormals();
    const rockTx = tiled('rock', 1, 1);
    const mMat = new THREE.MeshStandardMaterial({vertexColors: true, map: rockTx.map, normalMap: rockTx.normalMap, roughness: 0.96, metalness: 0.0, side: THREE.FrontSide, dithering: true});
    const mount = new THREE.Mesh(mg, mMat); mount.receiveShadow = false; mount.castShadow = false; scene.add(mount);
  }

  /* ---------------- clouds (soft sprites) ---------------- */
  {
    const cloudMat = new THREE.SpriteMaterial({map: T.fxCloud, transparent: true, opacity: 0.85, depthWrite: false, fog: false, color: 0xfff2e6});
    const cRnd = seeded(303); const clouds = [];
    for (let i = 0; i < 16; i++) {
      const sp = new THREE.Sprite(cloudMat);
      const sc = 44 + cRnd() * 46;
      sp.scale.set(sc, sc * 0.46, 1);
      sp.position.set(-160 + cRnd() * 320, 58 + cRnd() * 30, -150 + cRnd() * 300);
      scene.add(sp); clouds.push(sp);
    }
    dynamic.push((dt) => {
      for (const c of clouds) { c.position.x += dt * 0.9; if (c.position.x > 190) c.position.x = -190; }
    });
  }

  /* ---------------- zone lighting targets ---------------- */
  const zoneLight = [
    {hemiSky: 0xbcd4ff, hemiGnd: 0x4a3d2c, sunCol: 0xfff0d2, sunI: 2.35, fog: 0xbbc6dd, caldera: 0},
    {hemiSky: 0xc9ecff, hemiGnd: 0x2f4a2a, sunCol: 0xfff6d8, sunI: 2.55, fog: 0xbfd8d2, caldera: 0},
    {hemiSky: 0xd2ceff, hemiGnd: 0x544c70, sunCol: 0xf2ecff, sunI: 2.45, fog: 0xbdbbe0, caldera: 0},
    {hemiSky: 0xff9a6a, hemiGnd: 0x3a140c, sunCol: 0xffb27a, sunI: 1.65, fog: 0x7a3a2a, caldera: 1}
  ];
  const curL = {hemiSky: new THREE.Color(0xbcd4ff), hemiGnd: new THREE.Color(0x4a3d2c), sunCol: new THREE.Color(0xfff0d2), fog: new THREE.Color(0xbbc6dd), sunI: 2.35, caldera: 0};
  let curZone = 0;
  const tmpC = new THREE.Color();

  return {
    colliders,
    sun, sky,
    update(dt, t, focus) {
      for (const f of dynamic) f(dt, t);
      sky.material.uniforms.uTime.value = t;
      lavaMat.uniforms.uTime.value = t;
      // follow focus with shadow camera
      const fx = focus ? focus.x : 0, fz = focus ? focus.z : 0;
      sun.target.position.set(fx, 0, fz);
      sun.position.set(fx + sunDir.x * 110, sunDir.y * 110, fz + sunDir.z * 110);
      const zi = focus ? zoneIndexAt(fx, fz) : 0;
      if (zi !== curZone) curZone = zi;
      const tgt = zoneLight[curZone];
      const k = Math.min(1, dt * 1.4);
      curL.hemiSky.lerp(tmpC.set(tgt.hemiSky), k); hemi.color.copy(curL.hemiSky);
      curL.hemiGnd.lerp(tmpC.set(tgt.hemiGnd), k); hemi.groundColor.copy(curL.hemiGnd);
      curL.sunCol.lerp(tmpC.set(tgt.sunCol), k); sun.color.copy(curL.sunCol);
      curL.fog.lerp(tmpC.set(tgt.fog), k); scene.fog.color.copy(curL.fog);
      curL.sunI = lerp(curL.sunI, tgt.sunI, k); sun.intensity = curL.sunI;
      curL.caldera = lerp(curL.caldera, tgt.caldera, k); sky.material.uniforms.uCaldera.value = curL.caldera;
      sky.material.uniforms.uHor.value.setRGB(lerp(0.95, 1.05, curL.caldera), lerp(0.68, 0.38, curL.caldera), lerp(0.47, 0.22, curL.caldera));
      sky.material.uniforms.uMid.value.setRGB(lerp(0.24, 0.30, curL.caldera), lerp(0.42, 0.20, curL.caldera), lerp(0.72, 0.22, curL.caldera));
      sky.material.uniforms.uZen.value.setRGB(lerp(0.045, 0.08, curL.caldera), lerp(0.09, 0.03, curL.caldera), lerp(0.25, 0.06, curL.caldera));
    }
  };
}
