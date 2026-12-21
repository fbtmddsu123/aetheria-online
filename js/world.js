/* AETHERIA ONLINE — procedural open world: terrain, sky, town, plains, ruins, caldera */
import * as THREE from 'three';
import {WORLD, ZONES, terrainHeight, zoneWeights, seeded, clamp} from './config.js';

function makeSky() {
  const geo = new THREE.SphereGeometry(420, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: {value: new THREE.Color(0x141c3a)},
      mid: {value: new THREE.Color(0x3c4f80)},
      bot: {value: new THREE.Color(0xf0a46a)}
    },
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vPos; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
      void main(){ float h = normalize(vPos).y;
        vec3 c = h > 0.05 ? mix(mid, top, clamp(h*1.6,0.0,1.0)) : mix(bot, mid, clamp((h+0.3)/0.35,0.0,1.0));
        gl_FragColor = vec4(c, 1.0); }`
  });
  return new THREE.Mesh(geo, mat);
}

function stdMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({color, roughness: opts.roughness ?? 0.85, metalness: opts.metalness ?? 0.05, flatShading: opts.flat ?? true, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1, transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1});
}

export function createWorld(scene) {
  const colliders = [];
  const dynamic = []; // {update(dt, t)}
  const collAdd = (x, z, r) => colliders.push({x, z, r});

  // Sky, fog, lights
  scene.background = new THREE.Color(0x1a2340);
  scene.fog = new THREE.Fog(0x8a93b0, 70, 260);
  scene.add(makeSky());

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x3d3324, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4bd, 1.55);
  sun.position.set(60, 90, 30);
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x5c6b8a, 0.35));

  /* ---------------- Terrain ---------------- */
  const SIZE = 260, SEG = 130;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const rnd = seeded(777);
  const tmpCol = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const w = zoneWeights(x, z);
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < 4; k++) {
      const c = ZONES[k].ground;
      r += c[0] * w[k]; g += c[1] * w[k]; b += c[2] * w[k];
    }
    const n = 0.86 + rnd() * 0.26 + Math.sin(x * 0.35) * 0.03 + Math.cos(z * 0.33) * 0.03;
    tmpCol.setRGB(clamp(r * n, 0, 1), clamp(g * n, 0, 1), clamp(b * n, 0, 1));
    colors[i * 3] = tmpCol.r; colors[i * 3 + 1] = tmpCol.g; colors[i * 3 + 2] = tmpCol.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: false}));
  terrain.receiveShadow = false;
  scene.add(terrain);

  // subtle second-pass snow/ash caps near boundary mountains handled by terrain colors (skip)

  /* ---------------- Sanctuary Town ---------------- */
  const town = new THREE.Group(); scene.add(town);
  // plaza floor
  const plazaMat = stdMat(0x837b6b, {roughness: 0.95, flat: false});
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(20.5, 64), plazaMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.06; town.add(plaza);
  const ringMat = stdMat(0xcfb377, {roughness: 0.5, metalness: 0.5, emissive: 0x6a5322, ei: 0.5, flat: false});
  for (const [rIn, rOut] of [[6.6, 7.15], [13.2, 13.55], [19.3, 19.9]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 64), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09; town.add(ring);
  }
  // radial paving strips
  for (let i = 0; i < 4; i++) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 19), stdMat(0x958b76, {roughness: 0.95, flat: false}));
    strip.rotation.x = -Math.PI / 2; strip.rotation.z = i * Math.PI / 4 + Math.PI / 4;
    strip.position.y = 0.07; town.add(strip);
  }

  // Fountain
  const fountain = new THREE.Group(); fountain.position.set(WORLD.fountain.x, 0, WORLD.fountain.z); town.add(fountain);
  const stoneMat = stdMat(0x9b968a, {roughness: 0.9});
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 3.05, 0.95, 20), stoneMat);
  basin.position.y = 0.48; fountain.add(basin);
  const basinRim = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.22, 8, 24), stdMat(0xb7b0a0, {roughness: 0.8}));
  basinRim.rotation.x = Math.PI / 2; basinRim.position.y = 0.95; fountain.add(basinRim);
  const waterMat = new THREE.MeshStandardMaterial({color: 0x58c8ff, emissive: 0x1f7dc4, emissiveIntensity: 0.9, transparent: true, opacity: 0.86, roughness: 0.15, metalness: 0.2});
  const water = new THREE.Mesh(new THREE.CircleGeometry(2.45, 32), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = 0.82; fountain.add(water);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 2.3, 10), stoneMat);
  pillar.position.y = 1.9; fountain.add(pillar);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), new THREE.MeshStandardMaterial({color: 0x9be8ff, emissive: 0x38bdf8, emissiveIntensity: 1.8, roughness: 0.2, flatShading: true}));
  crystal.position.y = 3.75; fountain.add(crystal);
  const fLight = new THREE.PointLight(0x4fc3ff, 30, 20, 1.6); fLight.position.y = 3.4; fountain.add(fLight);
  collAdd(WORLD.fountain.x, WORLD.fountain.z, 3.15);
  dynamic.push((dt, t) => {
    crystal.rotation.y += dt * 0.9; crystal.position.y = 3.75 + Math.sin(t * 1.8) * 0.18;
    water.material.emissiveIntensity = 0.75 + Math.sin(t * 2.4) * 0.2;
    fLight.intensity = 26 + Math.sin(t * 2.4) * 8;
  });

  // Houses around the plaza
  const houseDefs = [
    {a: 12,  w: 6.0, d: 5.0, h: 4.2, wall: 0xcbb99b, roof: 0x8c3b3b},
    {a: 52,  w: 5.2, d: 4.4, h: 3.7, wall: 0xbfae92, roof: 0x3f5d8a},
    {a: 130, w: 6.4, d: 5.2, h: 4.5, wall: 0xd2c2a6, roof: 0x5c3a7a},
    {a: 168, w: 5.0, d: 4.6, h: 3.6, wall: 0xc4b294, roof: 0x7a4526},
    {a: 212, w: 6.2, d: 5.0, h: 4.3, wall: 0xcbb99b, roof: 0x365c46},
    {a: 250, w: 5.4, d: 4.4, h: 3.9, wall: 0xc7b69a, roof: 0x8c3b3b},
    {a: 292, w: 6.0, d: 4.8, h: 4.1, wall: 0xbfae92, roof: 0x3f5d8a},
    {a: 330, w: 5.0, d: 4.2, h: 3.5, wall: 0xd2c2a6, roof: 0x5c3a7a}
  ];
  const winMat = stdMat(0xffd27a, {roughness: 0.4, emissive: 0xffb347, ei: 1.5, flat: false});
  for (const hd of houseDefs) {
    const rad = hd.a * Math.PI / 180;
    const hx = Math.cos(rad) * 17.6, hz = Math.sin(rad) * 17.6;
    const g = new THREE.Group(); g.position.set(hx, 0, hz); g.rotation.y = Math.atan2(-hx, -hz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(hd.w, hd.h, hd.d), stdMat(hd.wall, {roughness: 0.9}));
    base.position.y = hd.h / 2; g.add(base);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(hd.w, hd.d) * 0.82, 2.6, 4), stdMat(hd.roof, {roughness: 0.8}));
    roof.rotation.y = Math.PI / 4; roof.position.y = hd.h + 1.3; g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.18), stdMat(0x3a2a1c, {roughness: 0.8}));
    door.position.set(0, 1.0, hd.d / 2 + 0.02); g.add(door);
    for (const wx of [-hd.w * 0.28, hd.w * 0.28]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.12), winMat);
      win.position.set(wx, hd.h * 0.62, hd.d / 2 + 0.03); g.add(win);
    }
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.8, 0.7), stdMat(0x6e665c, {roughness: 0.9}));
    chimney.position.set(hd.w * 0.26, hd.h + 1.4, -hd.d * 0.18); g.add(chimney);
    town.add(g);
    collAdd(hx, hz, Math.max(hd.w, hd.d) * 0.56);
  }

  // lamp posts
  const lampPostMat = stdMat(0x3d3a36, {roughness: 0.6, metalness: 0.6});
  const lampOrbMat = new THREE.MeshStandardMaterial({color: 0xffe6a8, emissive: 0xffc35c, emissiveIntensity: 2.2, roughness: 0.3});
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    const x = Math.cos(a) * 15.4, z = Math.sin(a) * 15.4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 3.4, 6), lampPostMat);
    post.position.set(x, 1.7, z); town.add(post);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), lampOrbMat);
    orb.position.set(x, 3.6, z); town.add(orb);
  }

  // gate banners (+z entrance)
  for (const bx of [-3.4, 3.4]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.6, 6), lampPostMat);
    pole.position.set(bx, 2.3, 19.6); town.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), new THREE.MeshStandardMaterial({color: 0xb23a4a, emissive: 0x5a121c, emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.8}));
    flag.position.set(bx + (bx < 0 ? 0.8 : -0.8), 3.4, 19.6); town.add(flag);
  }

  /* ---------------- Emerald Plains ---------------- */
  const plainsC = {x: 64, z: -22};
  const trunkMat = stdMat(0x5b4030, {roughness: 0.95});
  const leafMats = [stdMat(0x2f8f4f, {roughness: 0.9}), stdMat(0x3fa85a, {roughness: 0.9}), stdMat(0x277a44, {roughness: 0.9})];
  const rockMat = stdMat(0x7d8088, {roughness: 0.95});
  const prnd = seeded(4242);
  function plantTree(x, z, scale = 1) {
    const y = terrainHeight(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(scale);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 3.0, 6), trunkMat);
    trunk.position.y = 1.5; g.add(trunk);
    const n = 3;
    for (let i = 0; i < n; i++) {
      const fol = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45 - i * 0.22, 0), leafMats[i % 3]);
      fol.position.set((prnd() - 0.5) * 0.7, 3.3 + i * 0.95, (prnd() - 0.5) * 0.7);
      fol.rotation.set(prnd() * 3, prnd() * 3, prnd() * 3);
      g.add(fol);
    }
    scene.add(g);
    collAdd(x, z, 0.85 * scale);
  }
  let placed = 0, guard = 0;
  while (placed < 34 && guard++ < 400) {
    const a = prnd() * Math.PI * 2, r = 5 + prnd() * 30;
    const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 36) continue;
    if (Math.hypot(x - WORLD.bossPos.x, z - WORLD.bossPos.z) < 38) continue;
    if (Math.hypot(x + 62, z + 24) < 34) continue;
    plantTree(x, z, 0.85 + prnd() * 0.65);
    placed++;
  }
  for (let i = 0; i < 14; i++) {
    const a = prnd() * Math.PI * 2, r = 6 + prnd() * 26;
    const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 34) continue;
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 + prnd() * 0.5, 0), leafMats[i % 3]);
    bush.position.set(x, terrainHeight(x, z) + 0.45, z); bush.rotation.y = prnd() * 3; scene.add(bush);
  }
  for (let i = 0; i < 10; i++) {
    const a = prnd() * Math.PI * 2, r = 7 + prnd() * 27;
    const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
    const s = 0.7 + prnd() * 1.1;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    rock.position.set(x, terrainHeight(x, z) + s * 0.4, z); rock.rotation.set(prnd() * 3, prnd() * 3, prnd() * 3); scene.add(rock);
  }
  // flower field (instanced)
  {
    const fGeo = new THREE.SphereGeometry(0.13, 6, 5);
    const fMat = new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0x553355, emissiveIntensity: 0.35, roughness: 0.6});
    const inst = new THREE.InstancedMesh(fGeo, fMat, 120);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    const palette = [0xffd166, 0xff8fa3, 0xffffff, 0xc49bff, 0x9be7ff];
    for (let i = 0; i < 120; i++) {
      const a = prnd() * Math.PI * 2, r = 4 + prnd() * 30;
      const x = plainsC.x + Math.cos(a) * r, z = plainsC.z + Math.sin(a) * r;
      m.makeTranslation(x, terrainHeight(x, z) + 0.22, z);
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, c.setHex(palette[i % palette.length]));
    }
    inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    scene.add(inst);
  }

  /* ---------------- Ancient Ruins ---------------- */
  const ruinsC = {x: -62, z: -24};
  const ruinStone = stdMat(0x8d8a86, {roughness: 0.95});
  const ruinDark = stdMat(0x6b6966, {roughness: 0.95});
  const runeMat = new THREE.MeshStandardMaterial({color: 0xc9b6ff, emissive: 0x7c4dff, emissiveIntensity: 1.9, roughness: 0.25, flatShading: true});
  const rrnd = seeded(9911);
  // central rune dais
  {
    const y = terrainHeight(ruinsC.x, ruinsC.z);
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.4, 0.5, 12), ruinDark);
    dais.position.set(ruinsC.x, y + 0.2, ruinsC.z); scene.add(dais);
    const circle = new THREE.Mesh(new THREE.RingGeometry(5.2, 5.7, 40), new THREE.MeshStandardMaterial({color: 0xb69cff, emissive: 0x7c4dff, emissiveIntensity: 1.8, side: THREE.DoubleSide, transparent: true, opacity: 0.9}));
    circle.rotation.x = -Math.PI / 2; circle.position.set(ruinsC.x, y + 0.56, ruinsC.z); scene.add(circle);
    dynamic.push((dt, t) => { circle.material.emissiveIntensity = 1.3 + Math.sin(t * 2.1) * 0.6; circle.rotation.z += dt * 0.25; });
  }
  // pillars
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rrnd() * 0.3;
    const r = 11 + rrnd() * 14;
    const x = ruinsC.x + Math.cos(a) * r, z = ruinsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 32) continue;
    const h = 2.2 + rrnd() * 4.2;
    const y = terrainHeight(x, z);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, h, 8), rrnd() > 0.5 ? ruinStone : ruinDark);
    p.position.set(x, y + h / 2, z); p.rotation.z = (rrnd() - 0.5) * 0.12; scene.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.4, 1.7), ruinStone);
    cap.position.set(x, y + h + 0.15, z); cap.rotation.y = rrnd(); scene.add(cap);
    collAdd(x, z, 0.95);
  }
  // arches
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.5;
    const r = 15 + rrnd() * 7;
    const cx = ruinsC.x + Math.cos(a) * r, cz = ruinsC.z + Math.sin(a) * r;
    const yaw = a + Math.PI / 2;
    const g = new THREE.Group(); g.position.set(cx, terrainHeight(cx, cz), cz); g.rotation.y = yaw;
    const h = 5.2;
    for (const sx of [-2.3, 2.3]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, h, 8), ruinStone);
      col.position.set(sx, h / 2, 0); g.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.8, 1.1), ruinDark);
    lintel.position.set(0, h + 0.3, 0); lintel.rotation.z = 0.03; g.add(lintel);
    scene.add(g);
    collAdd(cx + Math.cos(yaw + Math.PI / 2) * 2.3, cz - Math.sin(yaw + Math.PI / 2) * -2.3, 0.9);
    collAdd(cx - Math.cos(yaw + Math.PI / 2) * 2.3, cz + Math.sin(yaw + Math.PI / 2) * 2.3, 0.9);
  }
  // crumbled walls
  for (let i = 0; i < 6; i++) {
    const a = rrnd() * Math.PI * 2, r = 14 + rrnd() * 14;
    const x = ruinsC.x + Math.cos(a) * r, z = ruinsC.z + Math.sin(a) * r;
    if (Math.hypot(x, z) < 30) continue;
    const w = 4 + rrnd() * 3.5, h = 1.4 + rrnd() * 1.8;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.9), i % 2 ? ruinStone : ruinDark);
    wall.position.set(x, terrainHeight(x, z) + h / 2, z); wall.rotation.y = rrnd() * Math.PI; wall.rotation.z = (rrnd() - 0.5) * 0.12; scene.add(wall);
  }
  // rune crystals
  const crystalObjs = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.8;
    const r = 8 + rrnd() * 14;
    const x = ruinsC.x + Math.cos(a) * r, z = ruinsC.z + Math.sin(a) * r;
    const y = terrainHeight(x, z);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.85, 1.2, 6), ruinDark);
    ped.position.set(x, y + 0.6, z); scene.add(ped);
    const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), runeMat);
    cr.position.set(x, y + 2.3, z); scene.add(cr);
    crystalObjs.push({m: cr, y: y + 2.3, ph: i});
  }
  dynamic.push((dt, t) => { for (const c of crystalObjs) { c.m.rotation.y += dt * 0.8; c.m.position.y = c.y + Math.sin(t * 1.6 + c.ph) * 0.2; } });

  /* ---------------- Abyssal Caldera ---------------- */
  const calC = {x: WORLD.bossPos.x, z: WORLD.bossPos.z};
  const lavaMat = new THREE.MeshStandardMaterial({color: 0xff5a14, emissive: 0xff2a00, emissiveIntensity: 1.7, roughness: 0.4, metalness: 0.1});
  const poolRimMat = stdMat(0x22161a, {roughness: 0.9});
  for (const p of WORLD.lavaPools) {
    const y = terrainHeight(p.x, p.z);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(p.r + 0.5, p.r + 0.7, 0.25, 20), poolRimMat);
    rim.position.set(p.x, y + 0.05, p.z); scene.add(rim);
    const lava = new THREE.Mesh(new THREE.CircleGeometry(p.r, 24), lavaMat.clone());
    lava.rotation.x = -Math.PI / 2; lava.position.set(p.x, y + 0.2, p.z); scene.add(lava);
    // floating cooled crust rocks
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + p.x, rr = p.r * (0.25 + k * 0.18);
      const crust = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + k * 0.08, 0), poolRimMat);
      crust.position.set(p.x + Math.cos(a) * rr, y + 0.34, p.z + Math.sin(a) * rr); crust.scale.y = 0.45; crust.rotation.y = a; scene.add(crust);
    }
  }
  dynamic.push((dt, t) => { lavaMat.emissiveIntensity = 1.5 + Math.sin(t * 3.1) * 0.4; });
  // boss arena rune
  {
    const y = terrainHeight(calC.x, calC.z);
    const runeM = new THREE.MeshStandardMaterial({color: 0xff7a2e, emissive: 0xff3c00, emissiveIntensity: 1.3, side: THREE.DoubleSide, transparent: true, opacity: 0.7});
    const circle = new THREE.Mesh(new THREE.RingGeometry(6.5, 6.85, 48), runeM);
    circle.rotation.x = -Math.PI / 2; circle.position.set(calC.x, y + 0.14, calC.z); scene.add(circle);
    const circle2 = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.38, 40), runeM);
    circle2.rotation.x = -Math.PI / 2; circle2.position.set(calC.x, y + 0.14, calC.z); scene.add(circle2);
    // eight short radial marks between the two rings
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 2.6), runeM);
      mark.rotation.x = -Math.PI / 2; mark.rotation.z = a;
      mark.position.set(calC.x + Math.sin(a) * 4.9, y + 0.14, calC.z + Math.cos(a) * 4.9);
      scene.add(mark);
    }
    dynamic.push((dt, t) => { runeM.emissiveIntensity = 1.0 + Math.sin(t * 2.6) * 0.45; circle.rotation.z -= dt * 0.12; circle2.rotation.z += dt * 0.2; });
  }
  // obsidian spikes around caldera
  const obsMat = stdMat(0x1c1418, {roughness: 0.55, metalness: 0.25});
  const crnd = seeded(5150);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + crnd() * 0.25;
    const r = 25 + crnd() * 8;
    const x = calC.x + Math.cos(a) * r, z = calC.z + Math.sin(a) * r;
    const h = 4 + crnd() * 6;
    const y = terrainHeight(x, z);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(1.1 + crnd() * 0.9, h, 5), obsMat);
    spike.position.set(x, y + h / 2 - 0.4, z); spike.rotation.y = crnd() * 3; spike.rotation.z = (crnd() - 0.5) * 0.25; scene.add(spike);
    collAdd(x, z, 1.25);
  }
  // embers
  {
    const N = 260;
    const posArr = new Float32Array(N * 3);
    const seeds = [];
    for (let i = 0; i < N; i++) {
      const a = crnd() * Math.PI * 2, r = crnd() * 34;
      const x = calC.x + Math.cos(a) * r, z = calC.z + Math.sin(a) * r;
      seeds.push({x, z, y: crnd() * 16, sp: 0.6 + crnd() * 1.8, ph: crnd() * 6});
      posArr[i * 3] = x; posArr[i * 3 + 1] = seeds[i].y; posArr[i * 3 + 2] = z;
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const em = new THREE.PointsMaterial({color: 0xff8a3a, size: 0.19, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false});
    const pts = new THREE.Points(eg, em); scene.add(pts);
    dynamic.push((dt, t) => {
      const arr = eg.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const s = seeds[i];
        s.y += dt * s.sp; if (s.y > 18) s.y = 0;
        arr[i * 3] = s.x + Math.sin(t * 0.9 + s.ph) * 0.8;
        arr[i * 3 + 1] = terrainHeight(s.x, s.z) + 0.4 + s.y;
        arr[i * 3 + 2] = s.z + Math.cos(t * 0.7 + s.ph) * 0.8;
      }
      eg.attributes.position.needsUpdate = true;
    });
  }

  /* ---------------- boundary mountains ---------------- */
  const mountMat = stdMat(0x3a4258, {roughness: 0.95});
  const brnd = seeded(808);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + brnd() * 0.12;
    const r = 117 + brnd() * 12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 16 + brnd() * 22, rad = 9 + brnd() * 8;
    const m = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 6), mountMat);
    m.position.set(x, terrainHeight(x, z) + h * 0.32, z); m.rotation.y = brnd() * 3; scene.add(m);
  }

  /* ---------------- clouds ---------------- */
  const cloudMat = new THREE.MeshStandardMaterial({color: 0xffffff, transparent: true, opacity: 0.62, roughness: 1, flatShading: true, fog: false});
  const clouds = [];
  const cRnd = seeded(303);
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(5 + cRnd() * 4, 8, 6), cloudMat);
      puff.scale.set(1.8, 0.55, 1.1); puff.position.set((j - 1) * 6 + cRnd() * 2, cRnd() * 1.5, cRnd() * 3);
      g.add(puff);
    }
    g.position.set(-140 + cRnd() * 280, 52 + cRnd() * 22, -140 + cRnd() * 280);
    scene.add(g); clouds.push(g);
  }
  dynamic.push((dt) => { for (const c of clouds) { c.position.x += dt * 0.6; if (c.position.x > 150) c.position.x = -150; } });

  return {
    colliders,
    update(dt, t) { for (const f of dynamic) f(dt, t); }
  };
}
