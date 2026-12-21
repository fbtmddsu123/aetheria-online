/* =========================================================
   AETHERIA ONLINE — high-detail procedural 3D character, monster,
   NPC and boss models (organic curved geometry + PBR textures)
   ========================================================= */
import * as THREE from 'three';
import {clamp, lerp} from './config.js';
import {T, tiled, getEnvMap} from './textures.js';

const FONT = "'Noto Sans KR','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

/* ---------------- material helpers ---------------- */
function mat(color, {rough = 0.72, metal = 0.05, emissive = 0x000000, ei = 1, env = false, envI = 1, side = THREE.FrontSide, transparent = false, opacity = 1, map = null, flat = false, depthWrite = true} = {}) {
  const m = new THREE.MeshStandardMaterial({color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei, side, transparent, opacity, flatShading: flat, depthWrite});
  if (map) m.map = map;
  if (env) { m.envMap = getEnvMap(); m.envMapIntensity = envI; }
  return m;
}
function tmat(setName, {color = 0xffffff, repeat = [1, 1], rough = 1, metal = 0, emissive = 0x000000, ei = 0, emissiveMap = false, env = false, envI = 1, side = THREE.FrontSide, transparent = false, opacity = 1, normalScale = 1, flat = false} = {}) {
  const tx = tiled(setName, repeat[0], repeat[1]) || {};
  const m = mat(color, {rough, metal, emissive, ei, env, envI, side, transparent, opacity, flat});
  if (tx.map) m.map = tx.map;
  if (tx.normalMap) { m.normalMap = tx.normalMap; if (normalScale !== 1) m.normalScale.set(normalScale, normalScale); }
  if (tx.roughnessMap) m.roughnessMap = tx.roughnessMap;
  if (emissiveMap && tx.emissiveMap) m.emissiveMap = tx.emissiveMap;
  return m;
}
function emat(color, ei = 2.2, o = {}) { return mat(color, {rough: 0.18, metal: 0.1, emissive: color, ei, ...o}); }

/* ---------------- geometry helpers ---------------- */
const cap = (r, len, rs = 6, cs = 14) => new THREE.CapsuleGeometry(r, len, rs, cs);
const sph = (r, ws = 16, hs = 12) => new THREE.SphereGeometry(r, ws, hs);
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), seg);
function tube(pts, r, seg = 20, radial = 8, closed = false) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.TubeGeometry(c, seg, r, radial, closed);
}
function taperedTube(pts, r0, r1, seg = 16, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(seg, false); const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = curve.getPointAt(t), r = lerp(r0, r1, t), N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, cx = Math.cos(a), sx = Math.sin(a);
      pos.push(p.x + (N.x * cx + B.x * sx) * r, p.y + (N.y * cx + B.y * sx) * r, p.z + (N.z * cx + B.z * sx) * r);
      uv.push(j / radial, t * 2);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + 1, c = a + radial + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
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
function extrudeShape(shape, depth, bevel = 0.03) {
  const g = new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8});
  g.translate(0, 0, -depth / 2); return g;
}
function ptShape(pts) { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath(); return s; }
function blobGeo(r, amp = 0.18, seed = 1, ws = 14, hs = 10) {
  const g = new THREE.SphereGeometry(r, ws, hs); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + Math.sin(x * 2.3 + seed) * Math.cos(z * 2.1 + seed * 1.7) * amp + Math.sin(y * 3.1 + seed * 2.3) * amp * 0.6;
    p.setXYZ(i, x * n, y * n, z * n);
  }
  g.computeVertexNormals(); return g;
}

function add(parent, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(sx, sy, sz);
  o.castShadow = true; o.receiveShadow = false; parent.add(o); return o;
}
function grp(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

function shadowBlob(root, r) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({map: T.fxShadow, transparent: true, opacity: 0.62, depthWrite: false, color: 0x000000}));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.07; m.renderOrder = 1; root.add(m); return m;
}

/* ---------------- Nameplate (canvas sprite) ---------------- */
export class Nameplate {
  constructor({name = '', lvl = 1, color = '#ffffff', kind = 'monster', width = 3.6, height = 0.9, big = false} = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = big ? 768 : 512; this.canvas.height = big ? 192 : 128;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.minFilter = THREE.LinearFilter;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: this.texture, transparent: true, depthTest: false, depthWrite: false}));
    this.sprite.scale.set(width, height, 1);
    this.sprite.renderOrder = 20;
    this.opts = {name, lvl, color, kind, big};
    this.lastKey = '';
    this.draw({hp: 1, maxHp: 1});
  }
  draw({hp = 1, maxHp = 1, name, lvl, ratio} = {}) {
    const o = this.opts;
    if (name !== undefined) o.name = name;
    if (lvl !== undefined) o.lvl = lvl;
    const r = ratio !== undefined ? ratio : clamp(hp / Math.max(1, maxHp), 0, 1);
    const key = `${o.name}|${o.lvl}|${r.toFixed(3)}|${o.color}|${o.kind}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const c = this.canvas, ctx = this.ctx, W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const pad = 8;
    const rr = (x, y, w, h, rad) => { ctx.beginPath(); ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad); ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath(); };
    rr(pad, pad, W - pad * 2, H - pad * 2, 18);
    ctx.fillStyle = o.kind === 'boss' ? 'rgba(30,8,4,0.82)' : 'rgba(8,12,24,0.72)';
    ctx.fill();
    ctx.lineWidth = o.kind === 'boss' ? 5 : 3;
    ctx.strokeStyle = o.kind === 'boss' ? '#ff7a33' : (o.kind === 'npc' ? '#ffd166' : 'rgba(255,255,255,0.28)');
    ctx.stroke();
    const fs = o.big ? 46 : 40;
    ctx.font = `800 ${fs}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = o.kind === 'npc' ? o.name : `Lv.${o.lvl}  ${o.name}`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(label, W / 2 + 2, H * 0.34 + 3);
    ctx.fillStyle = o.color; ctx.fillText(label, W / 2, H * 0.34);
    const bx = pad + 22, bw = W - (pad + 22) * 2, by = H * 0.63, bh = o.big ? 40 : 30;
    rr(bx, by, bw, bh, bh / 2); ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
    const inner = bw - 8, fillW = Math.max(r > 0 ? bh - 6 : 0, inner * r);
    if (fillW > 0) {
      const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      if (o.kind === 'boss') { g.addColorStop(0, '#ff9d2e'); g.addColorStop(1, '#ff3b1e'); }
      else if (r > 0.55) { g.addColorStop(0, '#4ade80'); g.addColorStop(1, '#22c55e'); }
      else if (r > 0.25) { g.addColorStop(0, '#fbbf24'); g.addColorStop(1, '#f59e0b'); }
      else { g.addColorStop(0, '#fb7185'); g.addColorStop(1, '#ef4444'); }
      rr(bx + 4, by + 4, fillW, bh - 8, (bh - 8) / 2); ctx.fillStyle = g; ctx.fill();
    }
    this.texture.needsUpdate = true;
  }
}

/* =========================================================
   HUMANOID RIG (players / NPCs)
   ========================================================= */
function buildHumanoid(cfg = {}) {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const parts = {tilt, root};
  const skinM = mat(cfg.skin ?? 0xe8b58c, {rough: 0.62});
  const armM = tmat('metal', {repeat: [2, 2], rough: 0.36, metal: 0.92, env: true, envI: 1.05, color: cfg.armor ?? 0x9aa3b8, normalScale: 1.15});
  const accent = cfg.accent ?? 0xffc35a;
  const trimM = mat(accent, {rough: 0.3, metal: 0.9, env: true, envI: 1.15, emissive: accent, ei: 0.1});
  const topM = tmat('cloth', {repeat: [3, 3], rough: 0.9, color: cfg.top ?? 0x4d5566, normalScale: 1.1});
  const pantsM = tmat('cloth', {repeat: [3, 3], rough: 0.9, color: cfg.pants ?? 0x333845, normalScale: 1.1});
  const leatherM = tmat('fur', {repeat: [2, 2], rough: 0.72, color: cfg.leather ?? 0x6a4a30});
  const bootM = mat(cfg.boot ?? 0x3a2a1e, {rough: 0.5, metal: 0.2, env: true, envI: 0.5});
  const hairM = mat(cfg.hair ?? 0x2b2118, {rough: 0.8});
  const emblemM = emat(accent, 1.0, {metal: 0.5});

  /* ---- legs or robe ---- */
  if (cfg.robe) {
    const robeM = tmat('cloth', {repeat: [4, 4], rough: 0.92, color: cfg.top ?? 0x453b93, side: THREE.DoubleSide, normalScale: 1.1});
    const robe = add(tilt, lathe([[0.44, 0.05], [0.46, 0.14], [0.39, 0.46], [0.31, 0.78], [0.25, 1.0], [0.235, 1.08]], 28), robeM, 0, 0, 0);
    add(tilt, new THREE.TorusGeometry(0.44, 0.032, 8, 30), trimM, 0, 0.075, 0, Math.PI / 2, 0, 0);
    // front split trim
    add(tilt, new THREE.PlaneGeometry(0.14, 0.86), tmat('cloth', {repeat: [1, 4], rough: 0.9, color: accent, side: THREE.DoubleSide}), 0, 0.52, 0.345, -0.14, 0, 0);
    parts.robe = robe;
    parts.legL = null; parts.legR = null;
  } else {
    const mkLeg = side => {
      const g = grp(tilt, side * 0.165, 0.98, 0);
      add(g, cap(0.106, 0.26), pantsM, 0, -0.2, 0);
      add(g, sph(0.102, 12, 10), armM, 0, -0.42, 0.03, 0, 0, 0, 1, 1, 1.08);
      add(g, cap(0.088, 0.27), armM, 0, -0.63, 0);
      add(g, new THREE.TorusGeometry(0.092, 0.02, 6, 16), trimM, 0, -0.5, 0, Math.PI / 2, 0, 0);
      add(g, sph(0.112, 14, 10), bootM, 0, -0.86, 0.05, 0, 0, 0, 1, 0.76, 1.68);
      add(g, cap(0.085, 0.07, 4, 10), bootM, 0, -0.89, 0.13, Math.PI / 2, 0, 0);
      return g;
    };
    parts.legL = mkLeg(-1); parts.legR = mkLeg(1);
  }

  /* ---- torso ---- */
  const torso = grp(tilt, 0, 1.0, 0); parts.torso = torso; parts.body = torso;
  add(torso, lathe([[0.185, 0.0], [0.215, 0.1], [0.248, 0.24], [0.262, 0.34], [0.235, 0.44]], 20), topM, 0, 0.02, 0);
  add(torso, sph(0.285, 20, 14), armM, 0, 0.34, 0.012, 0, 0, 0, 1.05, 0.92, 0.8);
  add(torso, new THREE.TorusGeometry(0.185, 0.044, 10, 26), trimM, 0, 0.52, 0, Math.PI / 2, 0, 0);
  add(torso, new THREE.TorusGeometry(0.235, 0.044, 10, 28), leatherM, 0, 0.06, 0, Math.PI / 2, 0, 0);
  add(torso, new THREE.OctahedronGeometry(0.075, 0), emblemM, 0, 0.4, 0.232, 0, 0, 0, 1, 1.3, 0.55);
  add(torso, new THREE.OctahedronGeometry(0.058, 0), trimM, 0, 0.06, 0.24, 0, 0, 0, 1, 1.2, 0.5);
  // back shoulder mantle for robed figures
  if (cfg.robe) add(torso, lathe([[0.39, 0.42], [0.36, 0.35], [0.28, 0.3], [0.2, 0.28]], 22), tmat('cloth', {repeat: [4, 2], rough: 0.92, color: cfg.top, side: THREE.DoubleSide}), 0, 0, 0);

  /* ---- shoulders & arms ---- */
  const mkArm = side => {
    const sh = grp(torso, side * 0.315, 0.49, 0);
    add(sh, sph(0.155, 16, 12), armM, side * 0.04, 0.02, 0, 0, 0, side * -0.14, 1.12, 0.86, 1.02);
    add(sh, new THREE.TorusGeometry(0.15, 0.028, 8, 22), trimM, side * 0.045, -0.055, 0, Math.PI / 2, 0, side * 0.1);
    add(sh, lathe([[0.058, 0], [0.045, 0.06], [0.022, 0.15], [0.002, 0.22]], 8), trimM, side * 0.16, 0.09, 0, 0, 0, side * -0.6);
    const arm = grp(sh, side * 0.012, -0.05, 0);
    add(arm, cap(0.082, 0.2), topM, 0, -0.15, 0);
    add(arm, sph(0.086, 12, 10), armM, 0, -0.3, 0);
    add(arm, cap(0.073, 0.2), armM, 0, -0.45, 0);
    add(arm, new THREE.TorusGeometry(0.08, 0.02, 6, 16), trimM, 0, -0.55, 0, Math.PI / 2, 0, 0);
    add(arm, sph(0.083, 12, 10), cfg.gloves ? leatherM : skinM, 0, -0.62, 0.01);
    return {sh, arm};
  };
  const R = mkArm(1), L = mkArm(-1);
  parts.armR = R.arm; parts.armL = L.arm; parts.shR = R.sh; parts.shL = L.sh;
  parts.handR = R.arm.children[R.arm.children.length - 1];

  /* ---- head ---- */
  const headG = grp(torso, 0, 0.56, 0); parts.head = headG;
  add(headG, new THREE.CylinderGeometry(0.07, 0.086, 0.14, 12), skinM, 0, 0.04, 0);
  add(headG, sph(0.2, 20, 16), skinM, 0, 0.2, 0, 0, 0, 0, 0.9, 1.04, 0.94);
  add(headG, sph(0.115, 14, 10), skinM, 0, 0.09, 0.075, 0, 0, 0, 1.0, 0.78, 0.86);
  for (const s of [-1, 1]) {
    add(headG, sph(0.03, 10, 8), mat(0x1b2230, {rough: 0.15}), s * 0.072, 0.215, 0.17);
    add(headG, sph(0.011, 8, 6), mat(0xffffff, {emissive: 0xffffff, ei: 1.6, rough: 0.1}), s * 0.066, 0.228, 0.194);
    add(headG, cap(0.011, 0.05, 3, 6), hairM, s * 0.075, 0.262, 0.176, 0, 0, Math.PI / 2 + s * 0.15);
  }
  if (cfg.helmet) {
    add(headG, lathe([[0.232, 0.22], [0.244, 0.3], [0.215, 0.41], [0.15, 0.485], [0.04, 0.52]], 22), armM, 0, 0, 0);
    add(headG, new THREE.TorusGeometry(0.222, 0.026, 8, 28), trimM, 0, 0.275, 0.008, Math.PI / 2 + 0.12, 0, 0);
    for (const s of [-1, 1]) add(headG, sph(0.082, 12, 10), armM, s * 0.185, 0.12, 0.035, 0, 0, 0, 0.52, 1.12, 1.02);
    add(headG, cap(0.024, 0.14, 4, 8), trimM, 0, 0.16, 0.205, 0.1, 0, 0);
    // sweeping crimson plume crest
    const crestM = tmat('cloth', {repeat: [1, 4], rough: 0.85, color: cfg.crest ?? 0xb23232, side: THREE.DoubleSide});
    const crest = add(headG, tube([[0, 0.47, -0.2], [0, 0.61, -0.06], [0, 0.59, 0.09], [0, 0.43, 0.21]], 0.075, 16, 8), crestM, 0, 0, 0);
    crest.scale.x = 0.3;
    add(headG, new THREE.OctahedronGeometry(0.045, 0), emblemM, 0, 0.43, 0.19, 0, 0, 0, 0.7, 1.2, 0.5);
  } else if (cfg.hood) {
    const hoodM = tmat('cloth', {repeat: [3, 3], rough: 0.93, color: cfg.hoodColor ?? cfg.top, side: THREE.DoubleSide, normalScale: 1.1});
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.29, 24, 18, Math.PI / 2 + 0.62, Math.PI * 2 - 1.24, 0, Math.PI * 0.72), hoodM);
    hood.position.set(0, 0.215, -0.012); hood.scale.set(1, 1.07, 1.06); hood.castShadow = true; headG.add(hood);
    add(headG, tube([[0, 0.42, -0.06], [0, 0.47, -0.2], [0, 0.36, -0.33], [0, 0.19, -0.4]], 0.11, 14, 8), hoodM, 0, 0, 0);
    add(headG, new THREE.TorusGeometry(0.275, 0.02, 6, 26), trimM, 0, 0.215, 0.0, Math.PI / 2 + 0.25, 0, 0);
  } else {
    const hair = add(headG, sph(0.215, 18, 14), hairM, 0, 0.235, -0.045, 0, 0, 0, 0.94, 0.92, 0.95);
    for (const s of [-1, 1]) add(headG, cap(0.06, 0.2, 4, 8), hairM, s * 0.185, 0.15, -0.03, 0.1, 0, s * 0.12);
    add(headG, cap(0.09, 0.22, 4, 8), hairM, 0, 0.14, -0.2, 0.25, 0, 0);
  }

  /* ---- cape with 3 chained segments ---- */
  if (cfg.cape) {
    const capeM = tmat('cloth', {repeat: [2, 4], rough: 0.93, color: cfg.cape, side: THREE.DoubleSide, normalScale: 1.1});
    const capeRoot = grp(torso, 0, 0.5, -0.165); capeRoot.rotation.x = 0.2;
    const segs = []; let parent = capeRoot; const SL = 0.36;
    for (let i = 0; i < 3; i++) {
      const seg = grp(parent, 0, i === 0 ? 0 : -SL * 1.0, 0);
      const ww = 0.72 - i * 0.11;
      const geo = new THREE.PlaneGeometry(ww, SL * 1.1, 3, 4);
      const pa = geo.attributes.position;
      for (let k = 0; k < pa.count; k++) { const x = pa.getX(k), y = pa.getY(k); pa.setZ(k, -Math.abs(x) * 0.4 - (y + SL / 2) * 0.02); }
      geo.computeVertexNormals();
      add(seg, geo, capeM, 0, -SL / 2, 0);
      if (i === 2) add(seg, new THREE.TorusGeometry(ww * 0.42, 0.018, 6, 18), trimM, 0, -SL * 0.95, -0.02, Math.PI / 2, 0, 0, 1, 0.38, 1).scale.x = 1;
      segs.push(seg); parent = seg;
    }
    parts.cape = capeRoot; parts.capeSegs = segs;
  }
  return {root, tilt, torso, headG, parts};
}

/* ---------------- weapons ---------------- */
function addGreatsword(armR, parts, accent = 0xff5a4a) {
  const g = grp(armR, 0, -0.62, 0.02); g.rotation.x = -0.26; parts.weapon = g; parts.weaponKind = 'sword';
  const gripM = tmat('fur', {repeat: [1, 4], rough: 0.85, color: 0x3a2a20});
  const steel = tmat('metal', {repeat: [1, 4], rough: 0.22, metal: 1.0, env: true, envI: 1.4, color: 0xe8eef8, normalScale: 1.2});
  const gold = mat(0xd9ac4e, {rough: 0.28, metal: 1.0, env: true, envI: 1.3});
  add(g, cap(0.036, 0.34, 4, 10), gripM, 0, 0.02, 0);
  add(g, sph(0.064, 12, 10), gold, 0, 0.24, 0);
  add(g, tube([[-0.3, -0.25, 0.02], [-0.17, -0.2, 0.02], [0, -0.18, 0.02], [0.17, -0.2, 0.02], [0.3, -0.25, 0.02]], 0.04, 16, 8), gold);
  for (const s of [-1, 1]) add(g, sph(0.055, 10, 8), gold, s * 0.31, -0.255, 0.02);
  const shape = new THREE.Shape();
  shape.moveTo(-0.085, 0); shape.lineTo(-0.118, -0.18); shape.lineTo(-0.108, -1.36); shape.lineTo(0, -1.74); shape.lineTo(0.108, -1.36); shape.lineTo(0.118, -0.18); shape.lineTo(0.085, 0); shape.closePath();
  const bladeGeo = extrudeShape(shape, 0.045, 0.024);
  add(g, bladeGeo, steel, 0, -0.2, 0);
  // glowing fuller + rune gem
  add(g, cap(0.02, 1.05, 4, 8), emat(0xff7a4a, 1.4), 0, -0.86, 0.035, 0, 0, 0, 1, 1, 0.45);
  add(g, new THREE.OctahedronGeometry(0.05, 0), emat(accent, 1.5), 0, -0.2, 0.06, 0, 0, 0, 1, 1.2, 0.65);
  // crossguard winglets
  for (const s of [-1, 1]) { const w = add(g, lathe([[0.045, 0], [0.03, 0.1], [0.002, 0.2]], 8), gold, s * 0.27, -0.23, 0.02, 0, 0, s * -0.9); }
}

function addMageStaff(armR, parts) {
  const g = grp(armR, 0.02, -0.62, 0.06); parts.weapon = g; parts.weaponKind = 'staff';
  const wood = tmat('bark', {repeat: [1, 4], rough: 0.65, color: 0x5a3a7a});
  const gold = mat(0xd8b25a, {rough: 0.28, metal: 1.0, env: true, envI: 1.25});
  add(g, tube([[0, -0.96, 0], [0.02, -0.5, 0.02], [0, -0.05, 0], [-0.02, 0.4, 0], [0.02, 0.82, 0]], 0.036, 22, 8), wood);
  const helix = []; for (let i = 0; i <= 44; i++) { const t = i / 44, a = t * Math.PI * 9; helix.push([Math.cos(a) * 0.048, -0.55 + t * 1.08, Math.sin(a) * 0.048]); }
  add(g, tube(helix, 0.013, 70, 6), gold);
  add(g, tube([[-0.02, 0.82, 0], [-0.27, 0.95, 0], [-0.35, 1.2, 0], [-0.22, 1.43, 0], [-0.02, 1.52, 0]], 0.037, 20, 8), wood);
  add(g, tube([[0.02, 0.82, 0], [0.27, 0.95, 0], [0.35, 1.2, 0], [0.22, 1.43, 0], [0.02, 1.52, 0]], 0.037, 20, 8), wood);
  const orbMat = emat(0x9be8ff, 1.9, {rough: 0.06, metal: 0.05});
  const orb = add(g, new THREE.IcosahedronGeometry(0.145, 2), orbMat, 0, 1.24, 0);
  const halo = add(g, sph(0.24, 14, 10), new THREE.MeshBasicMaterial({color: 0x6fd4ff, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, map: T.fxGlow}), 0, 1.24, 0);
  halo.castShadow = false;
  const ring = add(g, new THREE.TorusGeometry(0.25, 0.022, 8, 28), gold, 0, 1.24, 0, Math.PI / 2, 0, 0);
  const ring2 = add(g, new THREE.TorusGeometry(0.31, 0.016, 8, 28), emat(0xb992ff, 1.4, {metal: 0.5, rough: 0.2}), 0, 1.24, 0, 0.55, 0.4, 0);
  ring2.castShadow = false;
  const shards = [];
  for (let i = 0; i < 3; i++) { const s = add(g, new THREE.OctahedronGeometry(0.048, 0), emat(0xc9f2ff, 1.5), 0, 1.24, 0); s.castShadow = false; shards.push(s); }
  parts.orb = orb; parts.orbHalo = halo; parts.orbMat = orbMat; parts.staffRing = ring; parts.staffRing2 = ring2; parts.shards = shards;
}

function addRangerBow(armL, parts) {
  const g = grp(armL, 0.02, -0.6, 0.1); g.rotation.x = 0.12; parts.weapon = g; parts.weaponKind = 'bow';
  const wood = tmat('bark', {repeat: [1, 3], rough: 0.5, color: 0x9a7a44});
  const gold = mat(0xd8b25a, {rough: 0.3, metal: 1.0, env: true, envI: 1.15});
  const pts = [[0, 0.8, 0], [0.27, 0.53, 0], [0.38, 0.12, 0], [0.35, -0.25, 0], [0.19, -0.58, 0], [0, -0.8, 0]];
  add(g, taperedTube(pts, 0.042, 0.026, 26, 8), wood);
  add(g, sph(0.048, 10, 8), gold, 0, 0.81, 0); add(g, sph(0.048, 10, 8), gold, 0, -0.81, 0);
  add(g, cap(0.042, 0.26, 4, 10), mat(0x2f4a35, {rough: 0.65}), 0.35, -0.06, 0, 0, 0, 0.08);
  add(g, new THREE.CylinderGeometry(0.008, 0.008, 1.6, 5), mat(0xdfffe8, {emissive: 0x6bff9a, ei: 1.2, rough: 0.2, transparent: true, opacity: 0.9}), 0, 0, 0);
  add(g, new THREE.OctahedronGeometry(0.052, 0), emat(0x7dffb0, 1.5), 0.37, -0.06, 0.03, 0, 0, 0, 1, 1.2, 0.6);
  // limb accent wraps
  for (const y of [0.36, -0.36]) add(g, new THREE.TorusGeometry(0.04, 0.012, 6, 12), gold, 0.33, y, 0, 0, 0, 0.4);
  // quiver
  const qg = grp(parts.torso, -0.16, 0.18, -0.24); qg.rotation.z = 0.32; qg.rotation.x = 0.16;
  add(qg, lathe([[0.075, 0], [0.092, 0.1], [0.105, 0.6], [0.12, 0.64], [0.092, 0.66]], 14), mat(0x5a3a24, {rough: 0.68}));
  add(qg, new THREE.TorusGeometry(0.11, 0.02, 6, 16), gold, 0, 0.62, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57;
    add(qg, new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5), mat(0x8a6a4a), Math.cos(a) * 0.045, 0.86, Math.sin(a) * 0.045);
    add(qg, new THREE.PlaneGeometry(0.09, 0.17), mat(i % 2 ? 0xd8f5e0 : 0x7dffb0, {side: THREE.DoubleSide, rough: 0.7}), Math.cos(a) * 0.045, 1.05, Math.sin(a) * 0.045, 0, a, 0);
  }
}

/* ---------------- weapon trail ribbon ---------------- */
function makeTrail(color, r0, r1, arc) {
  const seg = 30, pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = -arc / 2 + (i / seg) * arc, c = Math.cos(a), s = Math.sin(a);
    pos.push(c * r0, 0, s * r0, c * r1, 0, s * r1); uv.push(i / seg, 0, i / seg, 1);
    if (i < seg) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({map: T.fxSlash, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide});
  const mesh = new THREE.Mesh(g, m); mesh.visible = false; mesh.renderOrder = 6; mesh.castShadow = false;
  return mesh;
}

/* ---------------- Player models ---------------- */
export function makePlayerModel(cls) {
  let rig;
  if (cls === 'blade') {
    rig = buildHumanoid({top: 0x4a5568, pants: 0x2e3440, accent: 0xffc35a, armor: 0xa8b2c8, helmet: true, cape: 0xa82f34, crest: 0xc2353a, hair: 0x3a2a1a, leather: 0x5a3a24, gloves: true});
    addGreatsword(rig.parts.armR, rig.parts, 0xff5a4a);
  } else if (cls === 'mage') {
    rig = buildHumanoid({top: 0x3f3590, pants: 0x282050, accent: 0xffd166, armor: 0x6a5ad4, robe: true, hood: true, hoodColor: 0x3a2f86, cape: 0x5638a8, skin: 0xf2cdae, leather: 0x4a3570});
    addMageStaff(rig.parts.armR, rig.parts);
  } else {
    rig = buildHumanoid({top: 0x2f6e4a, pants: 0x3d3223, accent: 0xffd166, armor: 0x8a6a3e, hood: true, hoodColor: 0x2a5c3f, cape: 0x1f4a33, skin: 0xe8b58c, leather: 0x6a4a2a, gloves: true});
    addRangerBow(rig.parts.armL, rig.parts);
  }
  const root = rig.root, parts = rig.parts;
  // soft blob contact shadow (in addition to real sun shadow)
  shadowBlob(root, 0.62);
  // weapon trail ribbon
  const trailG = new THREE.Group(); trailG.position.y = 1.12; root.add(trailG);
  const trailCfg = cls === 'blade' ? {color: 0xff7048, r0: 1.1, r1: 2.85, arc: 2.3} : cls === 'mage' ? {color: 0x8fd8ff, r0: 0.9, r1: 1.9, arc: 1.9} : {color: 0x6bffa0, r0: 0.7, r1: 2.2, arc: 1.5};
  const trail = makeTrail(trailCfg.color, trailCfg.r0, trailCfg.r1, trailCfg.arc);
  trailG.add(trail);
  parts.trailG = trailG; parts.trail = trail; parts.trailCfg = trailCfg;
  return {root, rig, parts, height: 2.0, plateY: 2.45, kind: 'player', cls, flash: false, animT: 0, trailT: 0};
}

/* =========================================================
   MONSTERS
   ========================================================= */
function makeSlime() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x3ae68c, roughness: 0.06, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04,
    transparent: true, opacity: 0.76, emissive: 0x0b6a36, emissiveIntensity: 0.35, sheen: 1.0, sheenColor: new THREE.Color(0x9dffc9), sheenRoughness: 0.35
  });
  const body = add(tilt, sph(0.82, 26, 18), bodyMat, 0, 0.64, 0, 0, 0, 0, 1, 0.78, 1);
  const coreMat = emat(0x2bff8a, 1.5, {rough: 0.3, transparent: true, opacity: 0.9});
  const core = add(tilt, new THREE.IcosahedronGeometry(0.3, 2), coreMat, 0, 0.56, 0);
  core.castShadow = false;
  const bubbles = [];
  for (const [bx, by, bz, br] of [[0.32, 0.76, 0.2, 0.1], [-0.3, 0.6, 0.3, 0.08], [0.15, 0.42, -0.3, 0.11], [-0.36, 0.85, -0.1, 0.07], [0.06, 0.98, 0.08, 0.06]]) {
    bubbles.push(add(tilt, sph(br, 10, 8), mat(0xc9ffe0, {rough: 0.08, transparent: true, opacity: 0.45, emissive: 0x7dffb0, ei: 0.55}), bx, by, bz));
  }
  for (const s of [-1, 1]) {
    add(tilt, sph(0.15, 14, 12), mat(0x0b1a12, {rough: 0.06, metal: 0.1}), s * 0.27, 0.74, 0.62, 0, 0, 0, 1, 1.15, 0.72);
    add(tilt, sph(0.05, 10, 8), mat(0xffffff, {emissive: 0xffffff, ei: 1.5, rough: 0.08}), s * 0.24 + 0.045, 0.81, 0.715);
  }
  add(tilt, tube([[-0.16, 0.42, 0.7], [-0.08, 0.35, 0.755], [0, 0.37, 0.77], [0.08, 0.35, 0.755], [0.16, 0.42, 0.7]], 0.028, 10, 6), mat(0x063018, {rough: 0.4}));
  shadowBlob(root, 1.0);
  return {root, tilt, body, core, coreMat, bubbles, height: 1.4, plateY: 1.95, kind: 'slime'};
}

function makeGoblin() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt);
  const skinM = mat(0x5fae48, {rough: 0.68});
  const clothM = tmat('cloth', {repeat: [2, 2], rough: 0.9, color: 0x5c4226});
  const leatherM = tmat('fur', {repeat: [2, 2], rough: 0.75, color: 0x4a3320});
  const metalM = tmat('metal', {repeat: [1, 2], rough: 0.42, metal: 0.9, env: true, envI: 0.9, color: 0x9aa4b0});
  const eyeM = emat(0xff3b2e, 1.6);
  const mkLeg = side => {
    const g = grp(tilt, side * 0.14, 0.64, 0);
    add(g, cap(0.085, 0.2, 4, 12), clothM, 0, -0.17, 0);
    add(g, cap(0.07, 0.18, 4, 10), skinM, 0, -0.4, 0.01);
    add(g, sph(0.09, 10, 8), leatherM, 0, -0.55, 0.07, 0, 0, 0, 1, 0.72, 1.6);
    return g;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  const torso = grp(tilt, 0, 0.72, 0);
  add(torso, sph(0.27, 16, 12), skinM, 0, 0.2, 0.01, 0, 0, 0, 0.95, 1.08, 0.86);
  add(torso, sph(0.24, 14, 10), skinM, 0, 0.38, -0.13, 0, 0, 0, 1.05, 0.85, 0.8); // hunch
  // leather vest + shoulder pad
  add(torso, lathe([[0.27, 0.08], [0.3, 0.24], [0.28, 0.4], [0.2, 0.48]], 18), leatherM, 0, 0, 0, 0, 0, 0, 1, 1, 0.86);
  add(torso, new THREE.TorusGeometry(0.285, 0.04, 8, 22), mat(0x2c2118, {rough: 0.55}), 0, 0.08, 0, Math.PI / 2, 0, 0);
  add(torso, sph(0.15, 12, 10), leatherM, -0.3, 0.44, 0, 0, 0, 0, 1.1, 0.8, 1);
  for (let i = 0; i < 3; i++) add(torso, lathe([[0.05, 0], [0.03, 0.08], [0.002, 0.17]], 6), mat(0xd9d2c0, {rough: 0.6}), -0.3 - i * 0.06, 0.48 - i * 0.015, 0, 0, 0, -0.6);
  // loincloth flaps
  add(torso, new THREE.CylinderGeometry(0.25, 0.3, 0.28, 18, 1, true), clothM, 0, -0.14, 0);
  const headG = grp(torso, 0, 0.72, 0.06);
  add(headG, sph(0.245, 18, 14), skinM, 0, 0, 0, 0, 0, 0, 1.0, 0.92, 1.02);
  add(headG, lathe([[0.03, 0], [0.07, 0.04], [0.06, 0.12], [0.025, 0.2], [0.002, 0.24]], 8), skinM, 0, -0.07, 0.26, Math.PI / 2 - 0.25, 0, 0, 1, 1, 0.9); // nose
  for (const s of [-1, 1]) {
    const ear = add(headG, lathe([[0.001, 0], [0.085, 0.05], [0.075, 0.14], [0.035, 0.26], [0.001, 0.34]], 8), skinM, s * 0.23, 0.04, -0.02, 0, 0, s * -1.25, 0.42, 1, 1);
    add(headG, sph(0.05, 12, 10), eyeM, s * 0.1, 0.04, 0.215);
    add(headG, sph(0.017, 8, 6), mat(0x1a0806, {rough: 0.2}), s * 0.1, 0.04, 0.26, 0, 0, 0, 0.6, 1, 0.5);
    add(headG, lathe([[0.02, 0], [0.006, 0.07]], 6), mat(0xe8e2c8, {rough: 0.5}), s * 0.07, -0.12, 0.22);
  }
  add(headG, tube([[-0.1, -0.13, 0.19], [0, -0.16, 0.225], [0.1, -0.13, 0.19]], 0.02, 8, 6), mat(0x2a140c, {rough: 0.5}));
  const mkArm = side => {
    const g = grp(torso, side * 0.28, 0.42, 0);
    add(g, sph(0.1, 12, 10), skinM, 0, 0, 0);
    add(g, cap(0.07, 0.18, 4, 10), skinM, 0, -0.16, 0);
    add(g, sph(0.072, 10, 8), skinM, 0, -0.3, 0.01);
    add(g, cap(0.062, 0.18, 4, 10), skinM, 0, -0.43, 0.03);
    add(g, sph(0.075, 10, 8), leatherM, 0, -0.56, 0.04);
    return g;
  };
  const armR = mkArm(1), armL = mkArm(-1);
  // crude curved cleaver in right hand
  const dagger = grp(armR, 0, -0.58, 0.05); dagger.rotation.x = -0.2;
  add(dagger, cap(0.028, 0.2, 4, 8), mat(0x3a2a1c, {rough: 0.7}), 0, 0.05, 0);
  const cleaverShape = ptShape([[-0.07, 0], [0.08, -0.04], [0.16, -0.28], [0.12, -0.62], [-0.02, -0.72], [-0.09, -0.36]]);
  add(dagger, extrudeShape(cleaverShape, 0.035, 0.015), metalM, 0, -0.08, 0);
  add(dagger, new THREE.TorusGeometry(0.08, 0.02, 6, 12), mat(0x3a2a1c, {rough: 0.6}), 0, 0.0, 0, 0, 0, 0.2);
  shadowBlob(root, 0.66);
  return {root, tilt, legL, legR, armL, armR, dagger, torso, headG, height: 1.6, plateY: 2.05, kind: 'goblin'};
}

function makeWolf() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt);
  const furM = tmat('fur', {repeat: [3, 2], rough: 0.92, color: 0x8a92a0, normalScale: 1.5});
  const darkM = tmat('fur', {repeat: [3, 2], rough: 0.94, color: 0x4a505c, normalScale: 1.5});
  const bellyM = tmat('fur', {repeat: [2, 2], rough: 0.92, color: 0xc2c8d2, normalScale: 1.4});
  const eyeM = emat(0xffb02e, 1.7);
  const bodyG = grp(tilt, 0, 0.92, 0);
  add(bodyG, sph(0.42, 18, 14), furM, 0, 0.16, 0.38, 0, 0, 0, 0.98, 1.0, 1.16); // chest
  add(bodyG, cap(0.34, 0.52, 8, 18), furM, 0, 0.06, -0.08, Math.PI / 2, 0, 0, 0.96, 1, 0.94); // barrel
  add(bodyG, sph(0.36, 18, 14), furM, 0, 0.06, -0.58, 0, 0, 0, 1.0, 0.95, 1.05); // hips
  add(bodyG, sph(0.3, 14, 10), bellyM, 0, -0.12, 0.16, 0, 0, 0, 0.78, 0.55, 1.5); // belly
  // neck mane tufts
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(bodyG, lathe([[0.001, 0], [0.1, 0.09], [0.085, 0.24], [0.03, 0.38], [0.001, 0.46]], 8), darkM, Math.cos(a) * 0.2, 0.16, 0.56 + Math.sin(a) * 0.14, 0.5, 0, 0, 1, 1, 0.55);
  }
  add(bodyG, sph(0.3, 16, 12), furM, 0, 0.36, 0.62);
  const headG = grp(tilt, 0, 1.28, 0.84);
  add(headG, sph(0.27, 18, 14), furM, 0, 0, 0, 0, 0, 0, 1.0, 0.9, 1.04);
  add(headG, cap(0.135, 0.28, 6, 14), bellyM, 0, -0.07, 0.3, Math.PI / 2, 0, 0, 1.05, 1, 0.92); // snout
  add(headG, sph(0.065, 10, 8), mat(0x14161a, {rough: 0.25}), 0, -0.04, 0.52);
  add(headG, sph(0.14, 12, 10), darkM, 0, 0.24, -0.08, 0, 0, 0, 1.25, 0.6, 1.2); // forehead ruff
  for (const s of [-1, 1]) {
    add(headG, lathe([[0.001, 0], [0.1, 0.06], [0.085, 0.18], [0.04, 0.3], [0.001, 0.38]], 8), darkM, s * 0.17, 0.2, -0.04, 0, 0, s * -0.28, 0.62, 1, 0.85); // ear
    add(headG, lathe([[0.001, 0], [0.055, 0.04], [0.04, 0.12], [0.001, 0.2]], 6), bellyM, s * 0.165, 0.24, -0.01, 0, 0, s * -0.28, 0.4, 1, 0.55);
    add(headG, sph(0.052, 12, 10), eyeM, s * 0.13, 0.07, 0.2);
    add(headG, sph(0.02, 8, 6), mat(0x0a0806, {rough: 0.15}), s * 0.13, 0.07, 0.24, 0, 0, 0, 0.5, 1, 0.5);
    add(headG, lathe([[0.02, 0], [0.008, 0.07]], 6), mat(0xf2eedd, {rough: 0.4}), s * 0.075, -0.15, 0.42);
    add(headG, lathe([[0.016, 0], [0.005, 0.055]], 6), mat(0xf2eedd, {rough: 0.4}), s * 0.115, -0.12, 0.36);
  }
  const legs = [];
  for (const [lx, lz, front] of [[-0.27, 0.46, 1], [0.27, 0.46, 1], [-0.27, -0.5, 0], [0.27, -0.5, 0]]) {
    const g = grp(tilt, lx, 0.72, lz);
    add(g, sph(0.15, 12, 10), furM, 0, 0, 0);
    add(g, cap(0.105, 0.22, 4, 12), front ? furM : darkM, 0, -0.16, -0.02);
    add(g, sph(0.09, 10, 8), front ? furM : darkM, 0, -0.32, 0.02);
    add(g, cap(0.072, 0.22, 4, 10), front ? furM : darkM, 0, -0.48, 0.02);
    add(g, sph(0.095, 12, 10), darkM, 0, -0.62, 0.07, 0, 0, 0, 1, 0.62, 1.5);
    legs.push(g);
  }
  const tail = grp(tilt, 0, 1.02, -0.82); tail.rotation.x = 0.55;
  add(tail, taperedTube([[0, 0, 0], [0, 0.08, -0.3], [0, 0.02, -0.62], [0, -0.12, -0.86]], 0.13, 0.045, 14, 8), darkM);
  add(tail, lathe([[0.001, 0], [0.075, 0.06], [0.06, 0.2], [0.002, 0.34]], 8), bellyM, 0, -0.12, -0.86, -1.9, 0, 0, 1, 1, 0.85);
  shadowBlob(root, 1.0);
  return {root, tilt, bodyG, headG, legs, tail, height: 1.6, plateY: 2.1, kind: 'wolf'};
}

function makeSkeleton() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt);
  const boneM = tmat('bone', {repeat: [2, 2], rough: 0.72, color: 0xe6dfc6, normalScale: 1.2});
  const armorM = tmat('metal', {repeat: [2, 2], rough: 0.42, metal: 0.9, env: true, envI: 0.95, color: 0x4c5064});
  const rustM = tmat('metal', {repeat: [1, 2], rough: 0.55, metal: 0.75, env: true, envI: 0.8, color: 0xb07a4a});
  const clothM = tmat('cloth', {repeat: [2, 4], rough: 0.94, color: 0x2a2438, side: THREE.DoubleSide});
  const glowM = emat(0xa78bfa, 1.7);
  const mkLeg = side => {
    const g = grp(tilt, side * 0.17, 0.98, 0);
    add(g, cap(0.062, 0.28, 4, 10), boneM, 0, -0.2, 0);
    add(g, sph(0.085, 10, 8), armorM, 0, -0.43, 0.02);
    add(g, cap(0.055, 0.28, 4, 10), boneM, 0, -0.64, 0);
    add(g, lathe([[0.13, 0], [0.12, 0.14], [0.09, 0.3], [0.08, 0.36]], 12), armorM, 0, -0.88, 0.01, 0, 0, 0, 1, 1, 1.5);
    return g;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  // pelvis + spine
  add(tilt, sph(0.2, 14, 10), armorM, 0, 0.96, 0, 0, 0, 0, 1.1, 0.62, 0.8);
  const torso = grp(tilt, 0, 1.04, 0);
  add(torso, new THREE.CylinderGeometry(0.055, 0.065, 0.5, 10), boneM, 0, 0.22, -0.04);
  for (let i = 0; i < 4; i++) add(torso, sph(0.07, 8, 6), boneM, 0, 0.06 + i * 0.1, -0.04, 0, 0, 0, 1, 0.72, 1);
  // ribcage arcs
  for (let i = 0; i < 4; i++) {
    const r = 0.2 - i * 0.015;
    add(torso, new THREE.TorusGeometry(r, 0.026, 6, 18, Math.PI * 1.15), boneM, 0, 0.14 + i * 0.115, 0.03, Math.PI / 2, 0, Math.PI * 0.42 - Math.PI / 2 + 0.3, 1.0, 1.0, 0.8);
  }
  add(torso, sph(0.26, 16, 12), armorM, 0, 0.46, 0.03, 0, 0, 0, 1.12, 0.62, 0.78); // breastplate
  add(torso, new THREE.TorusGeometry(0.19, 0.04, 8, 22), mat(0x9a8f6a, {rough: 0.4, metal: 0.8, env: true, envI: 0.8}), 0, 0.58, 0, Math.PI / 2, 0, 0);
  // tattered waist cloth
  for (let i = 0; i < 4; i++) { const a = -0.6 + i * 0.4; add(torso, new THREE.PlaneGeometry(0.26, 0.56, 1, 2), clothM, Math.sin(a) * 0.24, -0.2, Math.cos(a) * 0.24, 0.12, a, 0); }
  // pauldrons
  for (const s of [-1, 1]) {
    add(torso, sph(0.18, 14, 10), armorM, s * 0.36, 0.52, 0, 0, 0, s * -0.2, 1.15, 0.82, 1.05);
    add(torso, lathe([[0.09, 0], [0.07, 0.08], [0.035, 0.2], [0.002, 0.3]], 8), armorM, s * 0.44, 0.58, 0, 0, 0, s * -0.7);
    add(torso, new THREE.TorusGeometry(0.17, 0.026, 6, 18), mat(0x9a8f6a, {rough: 0.4, metal: 0.8}), s * 0.36, 0.43, 0, Math.PI / 2, 0, s * 0.15);
  }
  // head
  const headG = grp(torso, 0, 0.72, 0);
  add(headG, sph(0.205, 20, 16), boneM, 0, 0.1, 0, 0, 0, 0, 0.9, 1.02, 0.96);
  add(headG, lathe([[0.001, 0], [0.06, 0.03], [0.095, 0.1], [0.1, 0.18], [0.07, 0.2]], 14), boneM, 0, -0.1, 0.06, Math.PI, 0, 0, 1, 0.9, 0.9); // jaw
  for (const s of [-1, 1]) {
    add(headG, sph(0.055, 10, 8), mat(0x120c1e, {rough: 0.4}), s * 0.08, 0.1, 0.15, 0, 0, 0, 1, 1.1, 0.5);
    add(headG, sph(0.034, 10, 8), glowM, s * 0.08, 0.1, 0.185);
    for (let k = 0; k < 3; k++) add(headG, lathe([[0.016, 0], [0.006, 0.055]], 5), boneM, s * (0.035 + k * 0.03), -0.1, 0.16, Math.PI, 0, 0);
  }
  add(headG, new THREE.OctahedronGeometry(0.026, 0), mat(0x120c1e, {rough: 0.4}), 0, 0.03, 0.19, 0, 0, 0, 0.8, 1.2, 0.5);
  // crown-helm
  add(headG, lathe([[0.21, 0.18], [0.225, 0.27], [0.19, 0.36], [0.12, 0.42], [0.03, 0.45]], 20), armorM, 0, 0, -0.01);
  add(headG, new THREE.TorusGeometry(0.205, 0.025, 6, 22), mat(0x9a8f6a, {rough: 0.4, metal: 0.8}), 0, 0.22, -0.01, Math.PI / 2);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; add(headG, lathe([[0.04, 0], [0.028, 0.08], [0.002, 0.2]], 6), armorM, Math.cos(a) * 0.15, 0.38, Math.sin(a) * 0.15, 0, 0, 0, 1, 1, 1); }
  // arms
  const armL = grp(torso, -0.37, 0.46, 0);
  add(armL, cap(0.05, 0.26, 4, 10), boneM, 0, -0.18, 0);
  add(armL, sph(0.06, 8, 6), armorM, 0, -0.34, 0);
  add(armL, cap(0.048, 0.24, 4, 10), boneM, 0, -0.48, 0);
  add(armL, sph(0.07, 10, 8), armorM, 0, -0.63, 0);
  // round shield
  const shieldG = grp(armL, 0, -0.64, 0.06); shieldG.rotation.x = Math.PI / 2 - 0.2;
  add(shieldG, lathe([[0.001, 0.11], [0.2, 0.1], [0.38, 0.06], [0.44, 0]], 24), armorM, 0, 0, 0);
  add(shieldG, new THREE.TorusGeometry(0.44, 0.035, 8, 30), mat(0x9a8f6a, {rough: 0.4, metal: 0.85, env: true, envI: 0.9}), 0, 0, 0);
  add(shieldG, new THREE.TorusGeometry(0.3, 0.02, 6, 26), rustM, 0, 0.075, 0);
  add(shieldG, new THREE.OctahedronGeometry(0.11, 0), glowM, 0, 0.12, 0, 0, 0, 0, 1, 0.6, 1);
  const armR = grp(torso, 0.37, 0.46, 0);
  add(armR, cap(0.05, 0.26, 4, 10), boneM, 0, -0.18, 0);
  add(armR, sph(0.06, 8, 6), armorM, 0, -0.34, 0);
  add(armR, cap(0.048, 0.24, 4, 10), boneM, 0, -0.48, 0);
  add(armR, sph(0.07, 10, 8), armorM, 0, -0.63, 0);
  const sword = grp(armR, 0, -0.66, 0.05); sword.rotation.x = -0.2;
  add(sword, cap(0.03, 0.28, 4, 8), mat(0x3a2a1c, {rough: 0.7}), 0, 0.06, 0);
  add(sword, tube([[-0.16, -0.1, 0], [0, -0.07, 0], [0.16, -0.1, 0]], 0.032, 10, 6), rustM);
  const falchion = ptShape([[-0.06, 0], [0.07, -0.03], [0.14, -0.34], [0.16, -0.94], [0.02, -1.3], [-0.07, -0.86], [-0.075, -0.3]]);
  add(sword, extrudeShape(falchion, 0.032, 0.015), rustM, 0, -0.1, 0);
  add(sword, cap(0.014, 0.7, 4, 6), emat(0xa78bfa, 1.2), 0, -0.72, 0.03, 0, 0, 0, 1, 1, 0.45);
  // tattered cape
  const capeG = grp(torso, 0, 0.55, -0.18); capeG.rotation.x = 0.16;
  for (let i = 0; i < 3; i++) add(capeG, new THREE.PlaneGeometry(0.5 - i * 0.08, 0.5, 2, 2), clothM, (i - 1) * 0.1, -0.25 - i * 0.02, -i * 0.01, 0, i * 0.12, 0);
  shadowBlob(root, 0.75);
  return {root, tilt, legL, legR, armL, armR, sword, shieldG, headG, capeG, torso, height: 2.3, plateY: 2.9, kind: 'skeleton'};
}

function makeGolem() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt);
  const stoneM = tmat('ancientStone', {repeat: [1, 1], rough: 0.9, color: 0x8a90a8, normalScale: 1.4});
  const darkM = tmat('ancientStone', {repeat: [1, 1], rough: 0.9, color: 0x5e647c, normalScale: 1.4});
  const mossM = tmat('leaves', {repeat: [1, 1], rough: 0.9, color: 0x7ac09a});
  const glowM = emat(0x7be8ff, 1.8, {rough: 0.2, metal: 0.15});
  const runePlane = new THREE.MeshBasicMaterial({map: T.fxRuneStrip, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(0x6fe0ff), side: THREE.DoubleSide});
  const torso = grp(tilt, 0, 2.15, 0);
  // floating core body slab
  add(torso, roundedBoxGeo(1.2, 1.2, 0.62, 0.3), stoneM, 0, 0, 0);
  add(torso, roundedBoxGeo(0.86, 0.86, 0.66, 0.24), darkM, 0, 0, 0); // slight protrude
  // rune strips on front & back
  for (const z of [0.36, -0.36]) add(torso, new THREE.PlaneGeometry(0.95, 1.0), runePlane, 0, 0.02, z, 0, z > 0 ? 0 : Math.PI, 0).castShadow = false;
  // energy core
  const core = add(torso, new THREE.IcosahedronGeometry(0.34, 2), glowM, 0, 0.05, 0.42); core.castShadow = false;
  const coreShell = add(torso, sph(0.5, 18, 12), new THREE.MeshBasicMaterial({color: 0x6fe0ff, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, map: T.fxGlow}), 0, 0.05, 0.42); coreShell.castShadow = false;
  const ring = add(torso, new THREE.TorusGeometry(0.62, 0.075, 10, 32), darkM, 0, 0.05, 0.42);
  const ring2 = add(torso, new THREE.TorusGeometry(0.8, 0.045, 8, 32), mat(0x6fe0ff, {emissive: 0x35c8ff, ei: 1.3, rough: 0.2, metal: 0.4}), 0, 0.05, 0.42, 0.9, 0.3, 0);
  // floating head slab with eye slit
  const headG = grp(torso, 0, 0.86, 0.05);
  add(headG, roundedBoxGeo(0.72, 0.52, 0.5, 0.2), darkM, 0, 0, 0);
  add(headG, cap(0.06, 0.3, 4, 8), glowM, 0, 0.02, 0.26, 0, 0, Math.PI / 2).castShadow = false;
  add(headG, lathe([[0.12, 0], [0.09, 0.14], [0.03, 0.3], [0.002, 0.42]], 8), stoneM, -0.26, 0.16, 0, 0, 0, -0.3);
  add(headG, lathe([[0.12, 0], [0.09, 0.14], [0.03, 0.3], [0.002, 0.42]], 8), stoneM, 0.26, 0.16, 0, 0, 0, 0.3);
  // shoulders
  for (const s of [-1, 1]) {
    const sh = add(torso, roundedBoxGeo(0.62, 0.5, 0.66, 0.22), stoneM, s * 0.9, 0.52, 0, 0, 0, s * -0.12);
    add(torso, new THREE.OctahedronGeometry(0.16, 0), glowM, s * 0.92, 0.78, 0.06).castShadow = false;
    meshMoss(torso, mossM, s * 0.85, 0.72, -0.1);
  }
  function meshMoss(parent, m, x, y, z) { const b = add(parent, blobGeo(0.24, 0.24, x * 3 + y, 10, 8), m, x, y, z, 0, 0, 0, 1.25, 0.5, 1.1); b.castShadow = false; return b; }
  // floating arms (upper slab, forearm slab, fist) grouped at shoulders
  const mkArm = s => {
    const g = grp(torso, s * 0.98, 0.42, 0);
    add(g, roundedBoxGeo(0.42, 0.7, 0.46, 0.18), darkM, s * 0.1, -0.46, 0);
    const fore = grp(g, s * 0.12, -0.86, 0);
    add(fore, roundedBoxGeo(0.58, 0.62, 0.58, 0.22), stoneM, 0, -0.28, 0.04);
    add(fore, roundedBoxGeo(0.36, 0.4, 0.4, 0.16), darkM, 0, -0.66, 0.08);
    for (let k = 0; k < 2; k++) add(fore, cap(0.045, 0.2, 4, 8), glowM, -0.1 + k * 0.2, -0.4, 0.34).castShadow = false;
    return {g, fore};
  };
  const AR = mkArm(1), AL = mkArm(-1);
  // hovering lower basalt chunks (no legs — arcane levitation)
  const lower = grp(tilt, 0, 0.75, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    add(lower, blobGeo(0.34, 0.22, i * 7, 10, 8), darkM, Math.cos(a) * 0.42, -i * 0.1, Math.sin(a) * 0.42, 0, i, 0, 1, 1.25, 1);
  }
  add(lower, lathe([[0.28, 0], [0.42, 0.2], [0.3, 0.42], [0.08, 0.6]], 8), stoneM, 0, -0.28, 0, Math.PI, 0, 0);
  shadowBlob(root, 1.7);
  return {root, tilt, torso, headG, armL: AL.g, armR: AR.g, foreL: AL.fore, foreR: AR.fore, core, coreShell, ring, ring2, glowM, height: 3.5, plateY: 4.25, kind: 'golem'};
}

function makeImp() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt);
  const skinM = mat(0xb9382c, {rough: 0.62});
  const darkM = tmat('scale', {repeat: [2, 2], rough: 0.4, metal: 0.3, color: 0x7a2a22, emissive: 0xffffff, ei: 0.7, emissiveMap: true, env: true, envI: 0.6});
  const hornM = mat(0x2a1c1a, {rough: 0.45, env: true, envI: 0.4});
  const fireM = emat(0xffb03a, 1.8, {rough: 0.2});
  const eyeM = emat(0xffe066, 1.7);
  const wingM = mat(0x5a1a14, {rough: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.92, emissive: 0xff4a1a, ei: 0.32});
  const mkLeg = side => {
    const g = grp(tilt, side * 0.15, 0.62, 0);
    add(g, cap(0.085, 0.2, 4, 12), skinM, 0, -0.15, 0);
    add(g, sph(0.075, 10, 8), darkM, 0, -0.28, 0.02);
    add(g, cap(0.06, 0.18, 4, 10), skinM, 0, -0.4, 0);
    add(g, sph(0.085, 10, 8), hornM, 0, -0.52, 0.07, 0, 0, 0, 1, 0.65, 1.5);
    return g;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  const torso = grp(tilt, 0, 0.72, 0);
  add(torso, sph(0.24, 16, 12), skinM, 0, 0.2, 0, 0, 0, 0, 0.95, 1.05, 0.85);
  add(torso, lathe([[0.24, 0.02], [0.27, 0.16], [0.24, 0.36], [0.16, 0.46]], 18), darkM, 0, 0, 0, 0, 0, 0, 1, 1, 0.86);
  add(torso, new THREE.TorusGeometry(0.245, 0.03, 6, 20), hornM, 0, 0.04, 0, Math.PI / 2, 0, 0);
  // chest ember gem
  add(torso, new THREE.OctahedronGeometry(0.07, 0), fireM, 0, 0.28, 0.21, 0, 0, 0, 1, 1.3, 0.6).castShadow = false;
  const headG = grp(torso, 0, 0.66, 0.04);
  add(headG, sph(0.24, 18, 14), skinM, 0, 0, 0, 0, 0, 0, 1, 0.94, 1.0);
  add(headG, sph(0.1, 12, 10), skinM, 0, -0.1, 0.16, 0, 0, 0, 1.1, 0.7, 0.9); // jaw
  for (const s of [-1, 1]) {
    add(headG, taperedTube([[s * 0.15, 0.14, 0], [s * 0.26, 0.26, 0.02], [s * 0.32, 0.42, 0.06], [s * 0.28, 0.58, 0.1]], 0.06, 0.006, 12, 8), hornM, 0, 0, 0);
    add(headG, lathe([[0.001, 0], [0.08, 0.05], [0.07, 0.16], [0.03, 0.28], [0.001, 0.36]], 8), skinM, s * 0.23, 0.02, -0.02, 0, 0, s * -1.3, 0.45, 1, 1);
    add(headG, sph(0.047, 12, 10), eyeM, s * 0.095, 0.05, 0.2).castShadow = false;
    add(headG, sph(0.018, 8, 6), mat(0x1a0604, {rough: 0.2}), s * 0.095, 0.05, 0.245, 0, 0, 0, 0.5, 1.2, 0.5);
    add(headG, lathe([[0.018, 0], [0.006, 0.06]], 5), mat(0xf2e6c8, {rough: 0.4}), s * 0.06, -0.09, 0.235, Math.PI, 0, 0);
  }
  add(headG, tube([[-0.1, -0.1, 0.18], [0, -0.14, 0.22], [0.1, -0.1, 0.18]], 0.018, 8, 6), mat(0x1a0604, {rough: 0.5}));
  // bat wings (extruded membrane + finger bones)
  const wingShape = ptShape([[0, 0], [0.22, 0.32], [0.62, 0.62], [1.02, 0.78], [0.92, 0.4], [1.3, 0.28], [0.9, 0.02], [1.22, -0.28], [0.78, -0.2], [0.82, -0.52], [0.48, -0.24], [0.36, -0.5], [0.1, -0.2], [0, 0]]);
  const wingGeo = extrudeShape(wingShape, 0.035, 0.012);
  const wings = [];
  for (const s of [-1, 1]) {
    const w = grp(torso, s * 0.2, 0.42, -0.16);
    const m = add(w, wingGeo, wingM, 0, 0, 0, 0, 0, 0, s, 1, 1);
    add(w, taperedTube([[0, 0, 0.03], [s * 0.3, 0.36, 0.03], [s * 0.66, 0.64, 0.03], [s * 1.02, 0.78, 0.03]], 0.035, 0.008, 10, 6), hornM);
    add(w, taperedTube([[0, 0, 0.03], [s * 0.5, 0.16, 0.03], [s * 0.9, 0.02, 0.03], [s * 1.22, -0.28, 0.03]], 0.03, 0.006, 10, 6), hornM);
    wings.push(w);
  }
  const armL = grp(torso, -0.28, 0.4, 0);
  add(armL, cap(0.065, 0.2, 4, 10), skinM, 0, -0.15, 0);
  add(armL, sph(0.065, 8, 6), darkM, 0, -0.28, 0);
  add(armL, cap(0.055, 0.2, 4, 10), skinM, 0, -0.4, 0.02);
  for (let i = 0; i < 3; i++) add(armL, lathe([[0.02, 0], [0.006, 0.07]], 5), hornM, -0.04 + i * 0.04, -0.52, 0.04, Math.PI, 0, 0);
  const armR = grp(torso, 0.28, 0.4, 0);
  add(armR, cap(0.065, 0.2, 4, 10), skinM, 0, -0.15, 0);
  add(armR, sph(0.065, 8, 6), darkM, 0, -0.28, 0);
  add(armR, cap(0.055, 0.2, 4, 10), skinM, 0, -0.4, 0.02);
  const orb = add(armR, sph(0.17, 16, 12), fireM, 0, -0.6, 0.06); orb.castShadow = false;
  const orbHalo = add(armR, sph(0.3, 12, 10), new THREE.MeshBasicMaterial({color: 0xff8a2e, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, map: T.fxGlow}), 0, -0.6, 0.06); orbHalo.castShadow = false;
  // tail
  const tail = grp(torso, 0, 0.02, -0.2);
  add(tail, taperedTube([[0, 0, 0], [0, -0.16, -0.32], [0, -0.06, -0.66], [0, 0.12, -0.86]], 0.055, 0.02, 12, 6), skinM);
  add(tail, new THREE.OctahedronGeometry(0.11, 0), darkM, 0, 0.18, -0.9, 0, 0, 0, 0.8, 1.4, 0.4);
  shadowBlob(root, 0.66);
  return {root, tilt, legL, legR, armL, armR, wings, headG, orb, orbHalo, tail, torso, height: 1.7, plateY: 2.15, kind: 'imp'};
}

function makeBoss() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt); tilt.scale.setScalar(1.35);
  const obsM = tmat('obsidian', {repeat: [2, 2], rough: 0.3, metal: 0.55, env: true, envI: 1.25, color: 0xffffff, emissive: 0xffffff, ei: 0.85, emissiveMap: true, normalScale: 1.4});
  const armorM = tmat('scale', {repeat: [2, 2], rough: 0.36, metal: 0.55, env: true, envI: 1.1, color: 0xffffff, emissive: 0xffffff, ei: 0.8, emissiveMap: true, normalScale: 1.5});
  const darkM = mat(0x241a20, {rough: 0.42, metal: 0.4, env: true, envI: 0.8});
  const magmaM = emat(0xff9436, 1.9, {rough: 0.3});
  const emberM = emat(0xffe09a, 1.8, {rough: 0.2});
  const hornM = mat(0x2e2026, {rough: 0.42, metal: 0.35, env: true, envI: 0.7, emissive: 0x1a0604, ei: 0.5});
  const clothM = tmat('cloth', {repeat: [2, 4], rough: 0.9, color: 0x3a1418, side: THREE.DoubleSide});
  const wingM = new THREE.MeshStandardMaterial({color: 0x2a0b10, emissive: 0xff3a0a, emissiveIntensity: 0.16, transparent: true, opacity: 0.94, roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide});
  const glowMat = magmaM;

  // ---- legs (armored demon greaves with molten seams) ----
  const mkLeg = side => {
    const g = grp(tilt, side * 0.54, 1.34, 0);
    add(g, cap(0.31, 0.56, 8, 16), obsM, 0, -0.28, 0);
    add(g, sph(0.27, 16, 12), darkM, 0, -0.64, 0.1); // knee
    add(g, cap(0.255, 0.5, 8, 16), armorM, 0, -0.98, 0);
    add(g, new THREE.TorusGeometry(0.26, 0.05, 8, 20), darkM, 0, -0.68, 0.02, Math.PI / 2, 0, 0);
    // clawed foot
    add(g, lathe([[0.34, 0], [0.3, 0.14], [0.22, 0.28], [0.2, 0.36]], 16), obsM, 0, -1.42, 0.1, 0, 0, 0, 1, 1, 1.3);
    for (const tx of [-0.16, 0, 0.16]) add(g, lathe([[0.085, 0], [0.06, 0.16], [0.02, 0.3], [0.002, 0.38]], 8), darkM, tx, -1.44, 0.42, 1.35, 0, 0);
    const seam = add(g, cap(0.045, 0.6, 4, 8), magmaM, 0, -0.96, 0.23, 0.12, 0, 0.1); seam.castShadow = false;
    add(g, cap(0.035, 0.34, 4, 8), magmaM, 0, -0.26, 0.28).castShadow = false;
    return g;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  // waist + tassets
  add(tilt, lathe([[0.82, 1.16], [0.94, 1.3], [0.86, 1.5], [0.7, 1.62]], 24), darkM, 0, 0, 0);
  add(tilt, lathe([[0.86, 1.5], [0.78, 1.12], [0.92, 0.72], [1.08, 0.5]], 24), clothM, 0, 0, 0).material.side = THREE.DoubleSide;
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    add(tilt, roundedBoxGeo(0.3, 0.7, 0.1, 0.07), armorM, Math.sin(a) * 0.86, 1.0, Math.cos(a) * 0.86, -0.2, a, 0);
    add(tilt, new THREE.OctahedronGeometry(0.06, 0), emberM, Math.sin(a) * 0.95, 0.76, Math.cos(a) * 0.95).castShadow = false;
  }
  // ---- torso ----
  const torso = grp(tilt, 0, 2.36, 0);
  add(torso, sph(0.86, 24, 18), obsM, 0, 0.12, 0, 0, 0, 0, 1.08, 1.0, 0.8);
  add(torso, sph(0.72, 20, 14), armorM, 0, 0.14, 0.16, 0, 0, 0, 1.05, 0.9, 0.72); // layered breastplate
  add(torso, new THREE.TorusGeometry(0.5, 0.09, 10, 28), darkM, 0, 0.68, 0, Math.PI / 2, 0, 0); // gorget
  // molten core in a rib cage
  const core = add(torso, sph(0.3, 20, 14), magmaM, 0, 0.18, 0.58); core.castShadow = false;
  const coreHalo = add(torso, sph(0.5, 14, 10), new THREE.MeshBasicMaterial({color: 0xff7a2e, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, map: T.fxGlow}), 0, 0.18, 0.58); coreHalo.castShadow = false;
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    add(torso, taperedTube([[side * (0.62 - k * 0.1), 0.56 - k * 0.1, 0.42], [side * (0.46 - k * 0.1), 0.34 - k * 0.16, 0.66], [side * (0.32 - k * 0.06), 0.02 - k * 0.12, 0.72], [side * 0.18, -0.2, 0.6]], 0.075, 0.035, 10, 6), obsM);
  }
  // lava seams across chest
  for (let i = 0; i < 4; i++) { const seam = add(torso, cap(0.04, 0.62, 4, 8), magmaM, (i - 1.5) * 0.26, -0.24, 0.62, 0, 0, (i - 1.5) * -0.14); seam.castShadow = false; }
  const bLight = new THREE.PointLight(0xff7a2e, 22, 26, 1.7); bLight.position.set(0, 0.2, 1.5); torso.add(bLight);
  // pauldrons with curved horns
  for (const s of [-1, 1]) {
    add(torso, sph(0.48, 18, 14), armorM, s * 1.0, 0.62, 0, 0, 0, s * -0.22, 1.12, 0.9, 1.08);
    add(torso, new THREE.TorusGeometry(0.44, 0.07, 8, 24), darkM, s * 1.02, 0.36, 0, Math.PI / 2, 0, s * 0.14);
    add(torso, taperedTube([[s * 1.06, 0.86, 0], [s * 1.34, 1.08, -0.04], [s * 1.56, 1.42, -0.12], [s * 1.5, 1.82, -0.22]], 0.16, 0.014, 12, 8), hornM);
    add(torso, taperedTube([[s * 1.24, 0.72, 0.12], [s * 1.48, 0.86, 0.18], [s * 1.68, 1.16, 0.16]], 0.11, 0.01, 10, 8), hornM);
    add(torso, new THREE.OctahedronGeometry(0.12, 0), emberM, s * 1.08, 0.86, 0.12).castShadow = false;
  }
  // ---- head ----
  const headG = grp(torso, 0, 1.02, 0.06);
  add(headG, sph(0.4, 22, 16), obsM, 0, 0.16, 0, 0, 0, 0, 0.94, 1.05, 0.98);
  add(headG, lathe([[0.02, 0], [0.18, 0.06], [0.28, 0.2], [0.26, 0.34], [0.14, 0.4]], 18), darkM, 0, -0.16, 0.14, Math.PI / 2 - 0.55, 0, 0, 1.15, 1, 0.9); // jaw/snout
  add(headG, sph(0.3, 16, 12), obsM, 0, 0.34, 0.14, 0, 0, 0, 1.15, 0.42, 0.9); // brow ridge
  // eyes
  for (const s of [-1, 1]) {
    add(headG, sph(0.085, 12, 10), emberM, s * 0.17, 0.2, 0.33).castShadow = false;
    add(headG, sph(0.032, 8, 6), mat(0x2a0602, {rough: 0.2}), s * 0.17, 0.2, 0.4, 0, 0, 0, 0.5, 1.4, 0.5);
    // teeth
    for (let k = 0; k < 3; k++) add(headG, lathe([[0.032, 0], [0.012, 0.1]], 6), mat(0xf2e2c4, {rough: 0.4}), s * (0.09 + k * 0.06), -0.16, 0.33, Math.PI, 0, 0);
  }
  add(headG, tube([[-0.14, -0.18, 0.28], [0, -0.22, 0.34], [0.14, -0.18, 0.28]], 0.035, 10, 6), magmaM).castShadow = false;
  // crown of horns
  add(headG, taperedTube([[-0.3, 0.34, -0.02], [-0.58, 0.56, -0.06], [-0.74, 0.96, -0.04], [-0.64, 1.38, 0.08], [-0.42, 1.6, 0.16]], 0.14, 0.012, 16, 8), hornM);
  add(headG, taperedTube([[0.3, 0.34, -0.02], [0.58, 0.56, -0.06], [0.74, 0.96, -0.04], [0.64, 1.38, 0.08], [0.42, 1.6, 0.16]], 0.14, 0.012, 16, 8), hornM);
  for (let i = 0; i < 5; i++) {
    const a = -0.6 + i * 0.3;
    add(headG, taperedTube([[Math.sin(a) * 0.24, 0.44, 0.02 - Math.cos(a) * 0.08], [Math.sin(a) * 0.34, 0.66, 0], [Math.sin(a) * 0.4, 0.9, 0.04], [Math.sin(a) * 0.36, 1.08, 0.12]], 0.085, 0.01, 10, 6), hornM);
  }
  add(headG, new THREE.OctahedronGeometry(0.11, 0), emberM, 0, 0.56, 0.16, 0, 0, 0, 1, 1.5, 0.6).castShadow = false;
  // ---- arms ----
  const mkArm = s => {
    const g = grp(torso, s * 1.12, 0.42, 0);
    add(g, sph(0.38, 18, 14), armorM, 0, 0.02, 0);
    add(g, cap(0.235, 0.5, 8, 14), obsM, 0, -0.48, 0);
    add(g, sph(0.24, 14, 10), darkM, 0, -0.84, 0.02);
    add(g, cap(0.22, 0.5, 8, 14), armorM, 0, -1.2, 0.02);
    add(g, new THREE.TorusGeometry(0.23, 0.055, 8, 20), darkM, 0, -0.94, 0.02, Math.PI / 2, 0, 0);
    add(g, sph(0.3, 16, 12), obsM, 0, -1.62, 0.04, 0, 0, 0, 1.05, 1.0, 1.1);
    for (let k = 0; k < 3; k++) add(g, lathe([[0.085, 0], [0.05, 0.14], [0.002, 0.3]], 6), darkM, (k - 1) * 0.16, -1.86, 0.22, 1.4, 0, 0);
    const seam = add(g, cap(0.04, 0.5, 4, 8), magmaM, 0, -1.2, 0.2); seam.castShadow = false;
    return g;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  // flaming greatsword in right hand
  const sword = grp(armR, 0, -1.78, 0.14); sword.rotation.x = -0.12;
  add(sword, cap(0.075, 0.5, 6, 10), hornM, 0, 0.02, 0);
  add(sword, sph(0.13, 12, 10), darkM, 0, 0.36, 0);
  add(sword, tube([[-0.56, -0.26, 0], [-0.3, -0.16, 0], [0, -0.12, 0], [0.3, -0.16, 0], [0.56, -0.26, 0]], 0.085, 20, 8), darkM);
  for (const s of [-1, 1]) add(sword, taperedTube([[s * 0.54, -0.26, 0], [s * 0.82, -0.32, 0], [s * 1.0, -0.18, 0]], 0.075, 0.02, 8, 6), hornM);
  const bladeShape = ptShape([[-0.24, 0], [-0.32, -0.4], [-0.3, -2.4], [-0.16, -3.2], [0, -3.62], [0.16, -3.2], [0.3, -2.4], [0.32, -0.4], [0.24, 0]]);
  const blade = add(sword, extrudeShape(bladeShape, 0.13, 0.06), magmaM, 0, -0.22, 0); blade.castShadow = false;
  // obsidian spine along blade
  const spine = add(sword, extrudeShape(ptShape([[-0.09, 0], [-0.11, -0.4], [-0.09, -2.3], [0, -3.1], [0.09, -2.3], [0.11, -0.4], [0.09, 0]]), 0.18, 0.03), obsM, 0, -0.24, 0);
  const bladeHalo = add(sword, new THREE.PlaneGeometry(1.0, 4.1), new THREE.MeshBasicMaterial({map: T.fxGlow, color: 0xff6a1e, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}), 0, -2.0, 0); bladeHalo.castShadow = false;
  // fire orb in left hand
  const orb = add(armL, sph(0.36, 20, 14), magmaM, 0, -1.95, 0.1); orb.castShadow = false;
  const orbHalo = add(armL, sph(0.66, 14, 10), new THREE.MeshBasicMaterial({color: 0xff7a2e, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, map: T.fxGlow}), 0, -1.95, 0.1); orbHalo.castShadow = false;
  // ---- wings (extruded infernal membranes + glowing veins) ----
  const wingShape = ptShape([[0, 0], [0.5, 0.86], [1.3, 1.4], [2.3, 1.62], [2.02, 0.86], [2.9, 0.64], [2.14, 0.16], [2.86, -0.42], [1.98, -0.42], [2.18, -1.18], [1.34, -0.68], [1.42, -1.44], [0.72, -0.7], [0.42, -1.14], [0, 0]]);
  const wingGeo = extrudeShape(wingShape, 0.07, 0.025);
  const wings = [];
  for (const s of [-1, 1]) {
    const w = grp(torso, s * 0.52, 0.7, -0.5);
    const mem = add(w, wingGeo, wingM, 0, 0, 0, 0, 0, 0, s, 1, 1);
    const veins = [
      [[0, 0, 0.05], [s * 0.6, 0.95, 0.05], [s * 1.3, 1.4, 0.05], [s * 2.3, 1.62, 0.05]],
      [[0, 0, 0.05], [s * 1.0, 0.5, 0.05], [s * 2.0, 0.6, 0.05], [s * 2.9, 0.64, 0.05]],
      [[0, 0, 0.05], [s * 1.1, 0.0, 0.05], [s * 1.95, -0.1, 0.05], [s * 2.86, -0.42, 0.05]],
      [[0, 0, 0.05], [s * 0.8, -0.35, 0.05], [s * 1.4, -0.55, 0.05], [s * 2.18, -1.18, 0.05]]
    ];
    for (const pts of veins) {
      add(w, taperedTube(pts, 0.085, 0.02, 14, 6), obsM);
      add(w, taperedTube(pts.map((p, i) => [p[0], p[1], p[2] + 0.06]), 0.032, 0.008, 14, 5), magmaM).castShadow = false;
    }
    const edge = add(w, taperedTube([[s * 0.5, 0.86, 0.04], [s * 1.3, 1.4, 0.04], [s * 2.3, 1.62, 0.04]], 0.03, 0.01, 10, 5), emberM); edge.castShadow = false;
    wings.push(w);
  }
  // ---- ember aura particles attached to boss ----
  const AURA_N = 46; const auraPos = new Float32Array(AURA_N * 3); const auraSeeds = [];
  for (let i = 0; i < AURA_N; i++) { auraSeeds.push({a: Math.random() * 6.28, r: 0.8 + Math.random() * 2.6, y: Math.random() * 5.2, sp: 0.6 + Math.random() * 1.4, ph: Math.random() * 6}); }
  const auraGeo = new THREE.BufferGeometry(); auraGeo.setAttribute('position', new THREE.BufferAttribute(auraPos, 3));
  const auraMat = new THREE.PointsMaterial({color: 0xff8a3a, size: 0.36, map: T.fxGlow, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false});
  const aura = new THREE.Points(auraGeo, auraMat); aura.frustumCulled = false; tilt.add(aura);
  shadowBlob(root, 2.4);
  return {root, tilt, legL, legR, armL, armR, torso, headG, core, coreHalo, orb, orbHalo, sword, blade, bladeHalo, wings, bLight, aura, auraSeeds, auraGeo, glowMat, magmaM, height: 5.0, plateY: 7.2, kind: 'boss'};
}

function makeDummy() {
  const root = new THREE.Group(); const tilt = new THREE.Group(); root.add(tilt);
  const woodM = tmat('bark', {repeat: [1, 3], rough: 0.9, color: 0x8a6a44});
  const strawM = tmat('cloth', {repeat: [3, 3], rough: 0.95, color: 0xb8924a});
  const sackM = tmat('cloth', {repeat: [2, 2], rough: 0.95, color: 0xb4a67e});
  const ropeM = mat(0x7a5a34, {rough: 0.8});
  add(tilt, lathe([[0.28, 0], [0.2, 0.2], [0.14, 0.6], [0.12, 1.2], [0.11, 2.05], [0.14, 2.2]], 14), woodM, 0, 0, 0);
  add(tilt, lathe([[0.36, 0.78], [0.44, 0.94], [0.46, 1.35], [0.4, 1.68], [0.26, 1.8]], 20), strawM, 0, 0, 0);
  for (const y of [0.94, 1.55]) add(tilt, new THREE.TorusGeometry(0.45, 0.045, 8, 24), ropeM, 0, y, 0, Math.PI / 2, 0, 0);
  // round target board facing +z
  const boardG = grp(tilt, 0, 1.3, 0.42);
  add(boardG, lathe([[0.001, 0.05], [0.2, 0.045], [0.38, 0.02], [0.42, 0]], 28), mat(0xeee6d2, {rough: 0.75}), 0, 0, 0, Math.PI / 2, 0, 0);
  for (const [r, col] of [[0.34, 0xd94b3a], [0.24, 0xeee6d2], [0.14, 0xd94b3a], [0.06, 0xeee6d2]]) add(boardG, new THREE.RingGeometry(Math.max(0.001, r - 0.055), r, 24), mat(col, {rough: 0.7, side: THREE.DoubleSide}), 0, 0, 0.056, 0, 0, 0).castShadow = false;
  // straw arms
  for (const s of [-1, 1]) add(tilt, cap(0.09, 0.62, 4, 10), woodM, s * 0.62, 1.55, 0, 0, 0, Math.PI / 2 + s * 0.08);
  for (const s of [-1, 1]) add(tilt, lathe([[0.09, 0], [0.12, 0.08], [0.08, 0.22], [0.04, 0.3]], 10), strawM, s * 0.95, 1.55, 0, 0, 0, s * -Math.PI / 2);
  const headG = grp(tilt, 0, 2.06, 0);
  add(headG, sph(0.3, 18, 14), sackM, 0, 0, 0, 0, 0, 0, 0.94, 1.04, 0.94);
  for (const s of [-1, 1]) add(headG, sph(0.042, 8, 6), mat(0x2a2118, {rough: 0.5}), s * 0.1, 0.03, 0.27);
  add(headG, tube([[-0.1, -0.1, 0.26], [0, -0.13, 0.28], [0.1, -0.1, 0.26]], 0.022, 8, 6), mat(0x2a2118, {rough: 0.5}));
  add(headG, lathe([[0.42, 0.16], [0.36, 0.2], [0.24, 0.34], [0.1, 0.46], [0.02, 0.5]], 18), strawM, 0, 0, 0, 0, 0, 0.08);
  shadowBlob(root, 0.66);
  return {root, tilt, torso: null, headG, board: boardG, wobble: 0, height: 2.4, plateY: 2.9, kind: 'dummy'};
}

const MONSTER_MAKERS = {slime: makeSlime, goblin: makeGoblin, wolf: makeWolf, skeleton: makeSkeleton, golem: makeGolem, imp: makeImp, boss: makeBoss, dummy: makeDummy};
export function makeMonsterModel(type) {
  const m = MONSTER_MAKERS[type]();
  m.type = type; m.animT = Math.random() * 10; m.flash = false;
  return m;
}

/* =========================================================
   NPC MODELS
   ========================================================= */
export function makeNPCModel(role) {
  let rig;
  if (role === 'guide') {
    rig = buildHumanoid({top: 0xc9a14a, pants: 0x4a3a20, accent: 0xffe08a, armor: 0xd4b060, robe: true, hood: true, hoodColor: 0xa8853a, cape: 0xb2822a, skin: 0xf2cdae, hair: 0xc9a14a});
    const bookM = mat(0x3a5a8a, {rough: 0.6});
    const bookG = grp(rig.parts.armL, 0.02, -0.68, 0.08); bookG.rotation.x = 0.7;
    add(bookG, roundedBoxGeo(0.34, 0.44, 0.1, 0.03), bookM, 0, 0, 0);
    add(bookG, roundedBoxGeo(0.3, 0.4, 0.06, 0.02), mat(0xf2e8d0, {rough: 0.7}), 0.02, 0, 0.05);
    add(bookG, new THREE.OctahedronGeometry(0.06, 0), emat(0xffd166, 1.3), 0, 0, 0.1);
    rig.parts.book = bookG;
  } else if (role === 'smith') {
    rig = buildHumanoid({top: 0x5a4632, pants: 0x3a3228, accent: 0xffb45a, armor: 0x6a6a72, helmet: false, hair: 0x9a9a9a, skin: 0xd9a67e, cape: null, leather: 0x4a3524, gloves: true});
    rig.root.scale.setScalar(1.07);
    // leather apron
    add(rig.parts.torso, new THREE.CylinderGeometry(0.3, 0.34, 0.86, 22, 1, true, -0.6, 1.2), tmat('fur', {repeat: [2, 2], rough: 0.85, color: 0x3f2f22, side: THREE.DoubleSide}), 0, -0.14, 0.06);
    // beard
    const beardM = mat(0xb8b2a8, {rough: 0.9});
    add(rig.parts.head, lathe([[0.002, 0], [0.12, 0.05], [0.15, 0.16], [0.1, 0.3], [0.02, 0.42]], 14), beardM, 0, 0.12, 0.13, -0.25, 0, 0, 1, 1, 0.7);
    add(rig.parts.head, sph(0.21, 16, 12), mat(0x9a9a9a, {rough: 0.85}), 0, 0.3, -0.03, 0, 0, 0, 0.96, 0.72, 0.96);
    // hammer
    const hammer = grp(rig.parts.armR, 0.02, -0.62, 0.06); hammer.rotation.x = -0.2;
    add(hammer, cap(0.038, 0.66, 4, 8), mat(0x5a4030, {rough: 0.7}), 0, 0.12, 0);
    add(hammer, roundedBoxGeo(0.42, 0.22, 0.22, 0.07), tmat('metal', {repeat: [1, 1], rough: 0.34, metal: 0.9, env: true, envI: 1.1, color: 0x8a8f9a}), 0, 0.56, 0, 0, 0, Math.PI / 2);
    rig.parts.hammer = hammer;
  } else {
    rig = buildHumanoid({top: 0x5a3a8a, pants: 0x2f2a4a, accent: 0x8be9a8, armor: 0x7a5ab0, robe: true, hood: false, cape: 0x4a2f7a, skin: 0xeec4a2, hair: 0x3a2a5a});
    // witch hat (lathe brim + soft curved crown)
    const hatM = tmat('cloth', {repeat: [3, 3], rough: 0.88, color: 0x3a2a5a, normalScale: 1.1});
    add(rig.parts.head, lathe([[0.52, 0.13], [0.46, 0.16], [0.24, 0.19], [0.22, 0.3], [0.17, 0.5], [0.1, 0.7], [0.02, 0.86]], 22), hatM, 0, 0.18, -0.02, 0, 0, 0.1);
    add(rig.parts.head, new THREE.TorusGeometry(0.225, 0.032, 8, 22), mat(0x8be9a8, {rough: 0.4, metal: 0.6}), 0, 0.42, -0.02, Math.PI / 2, 0, 0.1);
    add(rig.parts.head, new THREE.OctahedronGeometry(0.07, 0), emat(0x8be9a8, 1.3), 0, 0.42, 0.21);
    // glowing potion flask
    const bottle = grp(rig.parts.armL, 0.02, -0.68, 0.08);
    add(bottle, lathe([[0.001, -0.14], [0.11, -0.08], [0.13, 0.06], [0.07, 0.18], [0.05, 0.28]], 16), emat(0x7be0a8, 1.4, {rough: 0.1, transparent: true, opacity: 0.85}), 0, 0, 0);
    add(bottle, lathe([[0.055, 0.28], [0.065, 0.34], [0.04, 0.4]], 12), mat(0xc9a14a, {rough: 0.35, metal: 0.8, env: true, envI: 1.1}), 0, 0, 0);
    rig.parts.bottle = bottle;
  }
  shadowBlob(rig.root, 0.62);
  return {root: rig.root, rig, parts: rig.parts, height: 2.0, plateY: 2.45, kind: 'npc'};
}

/* =========================================================
   HIT FLASH
   ========================================================= */
export function flashModel(model, on) {
  if (model.flash === on) return;
  model.flash = on;
  model.root.traverse(o => {
    if (!o.isMesh || !o.material || !o.material.emissive) return;
    const m = o.material;
    if (on) {
      if (m.userData._base === undefined) m.userData._base = {e: m.emissive.getHex(), i: m.emissiveIntensity};
      m.emissive.setHex(0xffd8c8); m.emissiveIntensity = 1.15;
    } else if (m.userData._base) {
      m.emissive.setHex(m.userData._base.e); m.emissiveIntensity = m.userData._base.i;
    }
  });
}

/* =========================================================
   PLAYER ANIMATION
   ========================================================= */
export function animatePlayer(model, dt, time, state, action) {
  const p = model.parts, t = time;
  model.animT += dt; const at = model.animT;
  const damp = 1 - Math.pow(0.0008, dt);
  const {tilt, torso, armL, armR, legL, legR, cape, capeSegs, head} = p;
  // reset toward base pose
  if (tilt) {
    tilt.rotation.x = lerp(tilt.rotation.x, 0, damp); tilt.rotation.z = lerp(tilt.rotation.z, 0, damp);
    tilt.rotation.y = lerp(tilt.rotation.y, 0, damp); tilt.position.y = lerp(tilt.position.y, 0, damp);
  }
  if (torso) { torso.position.y = 1.0; torso.rotation.y = lerp(torso.rotation.y, 0, damp); torso.rotation.x = lerp(torso.rotation.x, 0, damp); }
  if (armL) armL.rotation.set(0.06, 0, 0.12);
  if (armR) armR.rotation.set(-0.2, 0, -0.1);
  if (head) head.rotation.x = lerp(head.rotation.x, 0, damp);
  if (cape && capeSegs) {
    for (let i = 0; i < capeSegs.length; i++) capeSegs[i].rotation.x = lerp(capeSegs[i].rotation.x, 0.05 + Math.sin(t * 2.4 + i * 0.7) * 0.05, damp);
    cape.rotation.x = lerp(cape.rotation.x, 0.2, damp);
  }
  if (p.robe) p.robe.rotation.x = lerp(p.robe.rotation.x, 0, damp);

  if (state === 'dead') {
    if (tilt) { tilt.rotation.x = -Math.PI / 2; tilt.position.y = 0.3; }
    if (p.trail) p.trail.visible = false;
    return;
  }
  if (state === 'run') {
    const s = Math.sin(at * 11.5), s2 = Math.cos(at * 11.5);
    if (legL) legL.rotation.x = s * 0.82;
    if (legR) legR.rotation.x = -s * 0.82;
    if (armL) armL.rotation.x = -s * 0.66 + 0.06;
    if (armR) armR.rotation.x = s * 0.5 - 0.24;
    if (tilt) { tilt.rotation.x = 0.11; tilt.rotation.z = s * 0.03; }
    if (torso) torso.position.y = 1.0 + Math.abs(s2) * 0.05;
    if (head) head.rotation.x = -0.06;
    if (cape && capeSegs) {
      cape.rotation.x = lerp(cape.rotation.x, 0.52, 0.25);
      for (let i = 0; i < capeSegs.length; i++) capeSegs[i].rotation.x = 0.12 + Math.sin(at * 9 + i * 0.9) * 0.14;
    }
    if (p.robe) p.robe.rotation.x = 0.08 + Math.sin(at * 11.5) * 0.03;
  } else if (state === 'dash') {
    if (tilt) { tilt.rotation.x = 0.58; tilt.position.y = 0.12; }
    if (legL) legL.rotation.x = -0.65; if (legR) legR.rotation.x = 0.7;
    if (armL) armL.rotation.x = 0.5; if (armR) armR.rotation.x = -0.95;
    if (cape && capeSegs) { cape.rotation.x = lerp(cape.rotation.x, 0.9, 0.4); for (const seg of capeSegs) seg.rotation.x = 0.25; }
    if (p.robe) p.robe.rotation.x = 0.3;
  } else if (state === 'idle') {
    const b = Math.sin(t * 2.1 + model.animT * 0.2) * 0.025;
    if (torso) torso.position.y = 1.0 + b;
    if (legL) legL.rotation.x = lerp(legL.rotation.x, 0, damp);
    if (legR) legR.rotation.x = lerp(legR.rotation.x, 0, damp);
    if (armR) armR.rotation.x = -0.2 + Math.sin(t * 2.1) * 0.04;
    if (p.robe) p.robe.rotation.x = lerp(p.robe.rotation.x, 0, damp) + Math.sin(t * 1.7) * 0.012;
  }

  /* ---- action overrides ---- */
  let trailOn = false, trailT = 0;
  if (action) {
    const k = action.t; const sw = Math.sin(clamp(k, 0, 1) * Math.PI); const dirSign = action.dirSign || 1;
    if (action.type === 'attack') {
      if (model.cls === 'blade') {
        if (armR) { armR.rotation.x = -0.3 - sw * 2.0; armR.rotation.z = -0.3 - sw * 0.55; }
        if (torso) torso.rotation.y = sw * 0.55 * dirSign;
        if (tilt) tilt.rotation.x = 0.2 * sw;
        trailOn = true; trailT = k;
      } else if (model.cls === 'mage') {
        if (armR) armR.rotation.x = -0.45 - sw * 1.3;
        if (armL) armL.rotation.x = -0.2 - sw * 1.0;
        if (p.orbMat) p.orbMat.emissiveIntensity = 1.9 + sw * 1.1;
        if (p.orbHalo) p.orbHalo.scale.setScalar(1 + sw * 0.35);
        trailOn = true; trailT = k;
      } else {
        if (armL) { armL.rotation.x = -1.4; armL.rotation.z = 0.22; }
        if (armR) { armR.rotation.x = -1.2 + sw * 0.4; armR.rotation.z = 0.35 * (1 - sw); }
        if (torso) torso.rotation.y = -0.35 * sw * dirSign;
        trailOn = true; trailT = k;
      }
    } else if (action.type === 'cast') {
      if (armR) armR.rotation.x = -0.3 - sw * 2.15;
      if (armL) armL.rotation.x = -0.2 - sw * 0.95;
      if (tilt) tilt.rotation.x = 0.12 * sw;
      if (p.orbMat) p.orbMat.emissiveIntensity = 1.9 + sw * 1.3;
      if (p.orbHalo) p.orbHalo.scale.setScalar(1 + sw * 0.5);
      trailOn = true; trailT = k;
    }
  }
  /* weapon trail ribbon */
  if (p.trail && p.trailG) {
    if (trailOn) {
      const cfg = p.trailCfg;
      p.trail.visible = true;
      p.trail.material.opacity = Math.pow(Math.sin(clamp(trailT, 0, 1) * Math.PI), 0.8) * 0.95;
      const sweep = (trailT - 0.5) * cfg.arc * (action && action.dirSign ? action.dirSign : 1);
      p.trailG.rotation.y = -Math.PI / 2 + sweep;
      p.trailG.position.y = 1.12 + Math.sin(trailT * Math.PI) * 0.12;
      p.trail.scale.setScalar(0.9 + trailT * 0.22);
    } else {
      p.trail.visible = false; p.trail.material.opacity = 0;
    }
  }
  /* arcane staff ornaments */
  if (p.staffRing) p.staffRing.rotation.z += dt * 1.4;
  if (p.staffRing2) { p.staffRing2.rotation.x += dt * 1.1; p.staffRing2.rotation.y += dt * 0.9; }
  if (p.shards) {
    for (let i = 0; i < p.shards.length; i++) {
      const a = t * 1.6 + i * Math.PI * 2 / 3;
      p.shards[i].position.set(Math.cos(a) * 0.34, 1.24 + Math.sin(t * 2 + i) * 0.08, Math.sin(a) * 0.34);
      p.shards[i].rotation.y += dt * 2;
    }
  }
  if (!action && p.orbMat) {
    p.orbMat.emissiveIntensity = lerp(p.orbMat.emissiveIntensity, 1.9 + Math.sin(t * 3) * 0.3, damp);
    if (p.orbHalo) p.orbHalo.scale.setScalar(lerp(p.orbHalo.scale.x, 1 + Math.sin(t * 3) * 0.08, damp));
  }
}

/* =========================================================
   MONSTER ANIMATION
   ========================================================= */
export function animateMonster(model, dt, time, state, attackT) {
  const m = model, kind = m.kind;
  m.animT += dt; const t = m.animT;
  if (kind === 'slime') {
    const sq = state === 'windup' ? 0.55 : 1;
    let hop = Math.sin(t * 3.6) * 0.05;
    if (state === 'chase') hop = Math.abs(Math.sin(t * 7)) * 0.34;
    if (state === 'attack') hop = Math.sin(clamp(attackT * 2.2, 0, 1) * Math.PI) * 0.62;
    const wob = 1 + Math.sin(t * 5) * 0.04;
    m.body.scale.set((1 + (1 - sq) * 0.45) * wob, sq * (1 - Math.sin(t * 5) * 0.05), (1 + (1 - sq) * 0.45) * wob);
    m.tilt.position.y = 0.62 * sq + hop;
    m.core.scale.setScalar(1 + Math.sin(t * 4.2) * 0.13);
    m.coreMat.emissiveIntensity = 1.4 + Math.sin(t * 4.2) * 0.35 + (state === 'windup' ? 0.8 : 0);
    for (let i = 0; i < m.bubbles.length; i++) { const b = m.bubbles[i]; b.position.y += Math.sin(t * 2.2 + i) * dt * 0.12; }
    if (state === 'dead') { m.body.scale.set(1.3, 0.12, 1.3); m.tilt.position.y = 0.14; }
  } else if (kind === 'goblin' || kind === 'skeleton' || kind === 'imp') {
    let s = 0;
    if (state === 'chase') s = Math.sin(t * 11);
    if (m.legL) m.legL.rotation.x = s * 0.72; if (m.legR) m.legR.rotation.x = -s * 0.72;
    if (m.armL) {
      if (kind === 'skeleton') m.armL.rotation.x = -0.85 + s * 0.1;
      else if (kind === 'imp') m.armL.rotation.x = -s * 0.5;
      else m.armL.rotation.x = -s * 0.5;
    }
    if (m.armR) m.armR.rotation.x = -0.2 + s * 0.42;
    m.tilt.position.y = state === 'chase' ? Math.abs(Math.cos(t * 11)) * 0.06 : Math.sin(t * 2.2) * 0.025;
    if (state === 'windup') {
      const k = Math.min(1, attackT * 1.5);
      if (kind === 'imp') { if (m.armR) m.armR.rotation.x = -2.0; }
      else if (m.armR) m.armR.rotation.x = -0.2 - 2.35 * k;
      if (m.armL && kind === 'skeleton') m.armL.rotation.x = 0.15;
      m.tilt.rotation.x = -0.13 * k;
      if (kind === 'imp' && m.orb) m.orb.scale.setScalar(1 + k * 0.7);
    } else {
      m.tilt.rotation.x = 0;
      if (kind === 'imp' && m.orb) m.orb.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
    }
    if (state === 'attack') {
      const k = Math.sin(clamp(attackT * 2.0, 0, 1) * Math.PI);
      if (m.armR) m.armR.rotation.x = 0.95 * k;
      if (m.armL && kind === 'skeleton') m.armL.rotation.x = -1.25 * k - 0.4;
      m.tilt.rotation.x = 0.26 * k;
    }
    if (kind === 'imp') {
      if (m.wings) { const f = Math.sin(t * 15) * 0.5 + 0.15; m.wings[0].rotation.y = f; m.wings[1].rotation.y = -f; m.wings[0].rotation.z = -f * 0.3; m.wings[1].rotation.z = f * 0.3; }
      if (m.orbHalo) m.orbHalo.scale.setScalar(1 + Math.sin(t * 6) * 0.12);
    }
    if (kind === 'skeleton' && m.shieldG) { m.shieldG.rotation.z = Math.sin(t * 2.2) * 0.06; m.shieldG.rotation.y = Math.sin(t * 1.8) * 0.08; }
    if (kind === 'skeleton' && m.capeG) m.capeG.rotation.x = 0.16 + Math.sin(t * 3) * 0.07 + (state === 'chase' ? 0.3 : 0);
    if (state === 'dead') { m.tilt.rotation.x = -Math.PI / 2; m.tilt.position.y = 0.3; }
  } else if (kind === 'wolf') {
    const gal = state === 'chase' ? Math.sin(t * 15) : 0;
    // diagonal gait: FL, FR, BL, BR
    if (m.legs) { m.legs[0].rotation.x = gal * 0.85; m.legs[1].rotation.x = -gal * 0.85; m.legs[2].rotation.x = -gal * 0.85; m.legs[3].rotation.x = gal * 0.85; }
    m.tail.rotation.y = Math.sin(t * 4.2) * 0.45; m.tail.rotation.x = 0.55 + Math.sin(t * 3) * 0.16;
    m.tilt.position.y = state === 'chase' ? Math.abs(Math.sin(t * 15)) * 0.13 : Math.sin(t * 2.4) * 0.03;
    if (state === 'windup') { m.tilt.rotation.x = -0.2; m.headG.rotation.x = 0.28; }
    else if (state === 'attack') { const k = Math.sin(clamp(attackT * 2.3, 0, 1) * Math.PI); m.tilt.rotation.x = 0.32 * k; m.headG.rotation.x = 0.45 * k; m.tilt.position.z = 0.35 * k; }
    else { m.tilt.rotation.x = 0; m.headG.rotation.x = 0; m.tilt.position.z = 0; }
    if (state === 'dead') { m.tilt.rotation.z = Math.PI / 2; m.tilt.position.y = 0.3; }
  } else if (kind === 'golem') {
    const s = state === 'chase' ? Math.sin(t * 4.5) : 0;
    m.torso.position.y = 2.15 + Math.abs(s) * 0.1 + Math.sin(t * 1.4) * 0.06;
    m.headG.position.y = 0.86 + Math.sin(t * 1.6) * 0.04;
    m.core.rotation.y += dt * 1.7; m.core.rotation.x += dt * 0.6;
    m.ring.rotation.y += dt * 1.1; m.ring.rotation.x += dt * 0.5;
    m.ring2.rotation.y -= dt * 1.5; m.ring2.rotation.z += dt * 0.8;
    if (m.coreShell) m.coreShell.scale.setScalar(1 + Math.sin(t * 3.2) * 0.08);
    if (m.armL) { m.armL.rotation.x = (state === 'chase' ? s * 0.3 : Math.sin(t * 1.8) * 0.07); m.armL.rotation.z = 0.08 + Math.sin(t * 1.5) * 0.05; }
    if (m.armR) { m.armR.rotation.x = (state === 'chase' ? -s * 0.3 : -Math.sin(t * 1.8) * 0.07); m.armR.rotation.z = -0.08 - Math.sin(t * 1.5) * 0.05; }
    if (m.foreL) m.foreL.rotation.x = Math.sin(t * 2.1 + 1) * 0.08;
    if (m.foreR) m.foreR.rotation.x = -Math.sin(t * 2.1 + 1) * 0.08;
    if (state === 'windup') {
      const k = Math.min(1, attackT * 1.4);
      if (m.armL) m.armL.rotation.x = -2.1 * k; if (m.armR) m.armR.rotation.x = -2.1 * k;
      m.glowM.emissiveIntensity = 1.8 + k * 2.2;
      m.torso.rotation.x = -0.14 * k;
    } else if (state === 'attack') {
      const k = Math.sin(clamp(attackT * 2.0, 0, 1) * Math.PI);
      if (m.armL) m.armL.rotation.x = 0.75 * k; if (m.armR) m.armR.rotation.x = 0.75 * k;
      m.torso.rotation.x = 0.24 * k;
      m.glowM.emissiveIntensity = 1.8 + k * 1.2;
    } else { m.torso.rotation.x = 0; m.glowM.emissiveIntensity = 1.7 + Math.sin(t * 3.2) * 0.4; }
    if (state === 'dead') { m.tilt.rotation.x = -Math.PI / 2; m.tilt.position.y = 0.8; }
  } else if (kind === 'boss') {
    const br = Math.sin(t * 2.2) * 0.05;
    m.torso.position.y = 2.36 + br;
    m.torso.rotation.z = Math.sin(t * 1.1) * 0.025;
    if (m.core) { m.core.scale.setScalar(1 + Math.sin(t * 5) * 0.14); m.coreHalo.scale.setScalar(1 + Math.sin(t * 5) * 0.18); }
    if (m.orb) { m.orb.scale.setScalar(1 + Math.sin(t * 6) * 0.16); m.orbHalo.scale.setScalar(1 + Math.sin(t * 6) * 0.2); }
    if (m.wings) {
      const f = Math.sin(t * 1.6) * 0.22 + 0.1;
      for (const w of m.wings) { w.rotation.y = (w.position.x > 0 ? 1 : -1) * -(f); w.rotation.z = (w.position.x > 0 ? 1 : -1) * Math.sin(t * 1.6 + 0.8) * 0.08; }
    }
    if (m.bladeHalo) { m.bladeHalo.material.opacity = 0.4 + Math.sin(t * 8) * 0.15; m.bladeHalo.scale.setScalar(1 + Math.sin(t * 7) * 0.05); }
    if (m.armL) m.armL.rotation.x = -0.25 + Math.sin(t * 2.1) * 0.09;
    if (m.armR) m.armR.rotation.set(-0.32 + Math.sin(t * 2.1 + 1) * 0.08, 0, -0.12);
    if (m.legL) m.legL.rotation.x = 0; if (m.legR) m.legR.rotation.x = 0;
    if (state === 'chase') {
      const s = Math.sin(t * 5.5);
      if (m.legL) m.legL.rotation.x = s * 0.42; if (m.legR) m.legR.rotation.x = -s * 0.42;
      m.tilt.position.y = Math.abs(Math.cos(t * 5.5)) * 0.09; m.tilt.rotation.x = 0.06;
    } else m.tilt.position.y = br * 0.4;
    if (state === 'windup') {
      const k = Math.min(1, attackT * 1.2);
      if (m.armL) m.armL.rotation.x = -1.9 * k; if (m.armR) m.armR.rotation.x = -1.9 * k;
      m.tilt.rotation.x = -0.15 * k;
      m.magmaM.emissiveIntensity = 1.9 + k * 2.2;
    } else if (state === 'attack') {
      const k = Math.sin(clamp(attackT * 2.0, 0, 1) * Math.PI);
      if (m.armL) m.armL.rotation.x = 0.65 * k; if (m.armR) m.armR.rotation.x = 0.55 * k;
      m.tilt.rotation.x = 0.2 * k;
      m.magmaM.emissiveIntensity = 1.9 + k * 2;
    } else { m.magmaM.emissiveIntensity = 1.8 + Math.sin(t * 4) * 0.3; m.tilt.rotation.x = 0; }
    if (m.bLight) m.bLight.intensity = 20 + Math.sin(t * 5) * 5 + (state === 'windup' ? 10 : 0);
    if (m.aura) {
      const arr = m.auraGeo.attributes.position.array;
      for (let i = 0; i < m.auraSeeds.length; i++) {
        const s = m.auraSeeds[i]; s.y += dt * s.sp; if (s.y > 5.4) s.y = 0.1;
        const a = s.a + t * 0.5 * (i % 2 ? 1 : -1);
        arr[i * 3] = Math.cos(a) * s.r * (1 - s.y / 9); arr[i * 3 + 1] = 0.3 + s.y; arr[i * 3 + 2] = Math.sin(a) * s.r * (1 - s.y / 9);
      }
      m.auraGeo.attributes.position.needsUpdate = true;
    }
    if (state === 'dead') { m.tilt.rotation.x = -Math.PI / 2; m.tilt.position.y = 1.4; }
  } else if (kind === 'dummy') {
    const w = m.wobble || 0;
    m.tilt.rotation.z = Math.sin(t * 30) * w;
    m.tilt.rotation.x = Math.cos(t * 27) * w * 0.6;
    m.wobble = Math.max(0, w - dt * 2.2);
  }
}
