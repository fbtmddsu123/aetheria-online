/* AETHERIA ONLINE — procedural low-poly 3D models, nameplates and animation */
import * as THREE from 'three';
import {clamp, lerp} from './config.js';

const FONT = "'Noto Sans KR','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

function M(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.72, metalness: opts.metal ?? 0.08, flatShading: opts.flat ?? true,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1,
    transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1, side: opts.side ?? THREE.FrontSide
  });
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m;
}
function sph(r, mat, x = 0, y = 0, z = 0, ws = 10, hs = 8) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), mat); m.position.set(x, y, z); return m;
}
function cone(r, h, mat, x = 0, y = 0, z = 0, seg = 8) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat); m.position.set(x, y, z); return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 8) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); return m;
}

function addShadow(root, radius) {
  const sh = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false}));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.06; sh.renderOrder = 1; root.add(sh);
  return sh;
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
    // frame
    const pad = 8;
    const rr = (x, y, w, h, rad) => { ctx.beginPath(); ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad); ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath(); };
    rr(pad, pad, W - pad * 2, H - pad * 2, 18);
    ctx.fillStyle = o.kind === 'boss' ? 'rgba(30,8,4,0.82)' : 'rgba(8,12,24,0.72)';
    ctx.fill();
    ctx.lineWidth = o.kind === 'boss' ? 5 : 3;
    ctx.strokeStyle = o.kind === 'boss' ? '#ff7a33' : (o.kind === 'npc' ? '#ffd166' : 'rgba(255,255,255,0.28)');
    ctx.stroke();
    // name line
    const fs = o.big ? 46 : 40;
    ctx.font = `800 ${fs}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = o.kind === 'npc' ? o.name : `Lv.${o.lvl}  ${o.name}`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(label, W / 2 + 2, H * 0.34 + 3);
    ctx.fillStyle = o.color; ctx.fillText(label, W / 2, H * 0.34);
    // hp bar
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

/* ---------------- Shared player rig builder ---------------- */
function buildHumanoid({skin = 0xe8b58c, hairColor = 0x2b2118, top = 0x556070, pants = 0x3a3f4a, accent = 0xff5a4a, armor = 0x8f98ad, helmet = false, robe = false, hood = false, cape = 0xb23a4a} = {}) {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const parts = {tilt, armL: null, armR: null, legL: null, legR: null, head: null, body: null, extras: []};
  const skinM = M(skin, {rough: 0.8}), topM = M(top), pantsM = M(pants), accentM = M(accent, {rough: 0.45, metal: 0.35}), armorM = M(armor, {rough: 0.35, metal: 0.7});
  // legs
  const mkLeg = x => {
    const g = new THREE.Group(); g.position.set(x, 0.86, 0); tilt.add(g);
    g.add(box(0.23, 0.62, 0.25, pantsM, 0, -0.31, 0));
    g.add(box(0.26, 0.26, 0.34, armorM, 0, -0.68, 0.04));
    return g;
  };
  if (robe) {
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.25, 10, 1, true), M(top, {side: THREE.DoubleSide}));
    skirt.position.y = 0.66; tilt.add(skirt);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 6, 12), accentM); trim.rotation.x = Math.PI / 2; trim.position.y = 0.35; tilt.add(trim);
  } else {
    parts.legL = mkLeg(-0.17); parts.legR = mkLeg(0.17);
  }
  // torso
  const torso = new THREE.Group(); torso.position.y = 1.2; tilt.add(torso); parts.body = torso; parts.torso = torso;
  torso.add(box(0.6, 0.66, 0.34, topM));
  if (robe) torso.add(box(0.64, 0.2, 0.38, accentM, 0, 0.22, 0));
  else {
    torso.add(box(0.66, 0.3, 0.4, armorM, 0, 0.16, 0));
    torso.add(box(0.64, 0.1, 0.38, accentM, 0, -0.28, 0));
  }
  // shoulders
  if (!robe) {
    for (const sx of [-0.42, 0.42]) { const p = sph(0.21, armorM, sx, 0.28, 0, 8, 6); torso.add(p); torso.add(sph(0.1, accentM, sx * 1.02, 0.42, 0, 6, 5)); }
  }
  // head
  const headG = new THREE.Group(); headG.position.y = 0.62; torso.add(headG); parts.head = headG;
  headG.add(sph(0.24, skinM, 0, 0, 0, 12, 10));
  for (const ex of [-0.09, 0.09]) headG.add(sph(0.032, M(0x151822), ex, 0.03, 0.22, 6, 5));
  if (helmet) {
    const hm = M(armor, {rough: 0.3, metal: 0.8});
    headG.add(sph(0.27, hm, 0, 0.04, -0.02, 10, 6));
    headG.add(box(0.1, 0.3, 0.06, hm, 0, -0.12, 0.23)); // nasal guard
    const crest = box(0.06, 0.22, 0.34, accentM, 0, 0.3, -0.02); headG.add(crest);
  } else if (hood) {
    const hm = M(top, {rough: 0.85});
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.315, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hm);
    hd.position.set(0, 0.04, -0.03); headG.add(hd);
    const hb = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 8), hm); hb.position.set(0, 0.22, -0.2); hb.rotation.x = -0.9; headG.add(hb);
  } else {
    const hair = sph(0.255, M(hairColor, {rough: 0.9}), 0, 0.06, -0.04, 10, 8); hair.scale.set(1, 0.78, 1); headG.add(hair);
  }
  // arms
  const mkArm = x => {
    const g = new THREE.Group(); g.position.set(x, 0.36, 0); torso.add(g);
    g.add(box(0.18, 0.58, 0.2, topM, 0, -0.29, 0));
    g.add(sph(0.115, skinM, 0, -0.62, 0, 8, 6));
    return g;
  };
  parts.armL = mkArm(-0.43); parts.armR = mkArm(0.43);
  if (cape) {
    const cm = M(cape, {side: THREE.DoubleSide, rough: 0.85});
    const cp = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.0), cm); cp.position.set(0, -0.35, -0.22); cp.rotation.x = 0.16; torso.add(cp);
    parts.cape = cp;
  }
  return {root, tilt, torso, parts};
}

function addBladeWeapon(parts) {
  // big two-handed sword in right hand, pointing along -Y of arm
  const g = new THREE.Group(); g.position.set(0, -0.62, 0.02); g.rotation.x = -0.25; parts.armR.add(g);
  const steel = M(0xdfe6f2, {rough: 0.25, metal: 0.9});
  g.add(cyl(0.045, 0.045, 0.42, M(0x3a2a20), 0, -0.06, 0, 6));
  g.add(box(0.38, 0.08, 0.12, M(0xc9a14a, {rough: 0.35, metal: 0.8}), 0, -0.28, 0));
  const blade = box(0.16, 1.55, 0.05, steel, 0, -1.08, 0); g.add(blade);
  const tip = cone(0.11, 0.3, steel, 0, -1.95, 0, 4); tip.rotation.y = Math.PI / 4; g.add(tip);
  const glow = box(0.035, 1.3, 0.065, M(0xff8a5a, {emissive: 0xff4a2a, ei: 1.6}), 0, -1.05, 0); g.add(glow);
  parts.weapon = g; parts.weaponKind = 'sword';
}

function addMageWeapon(parts) {
  const g = new THREE.Group(); g.position.set(0.02, -0.62, 0.08); parts.armR.add(g);
  const wood = M(0x3b2a4a, {rough: 0.7});
  g.add(cyl(0.045, 0.055, 2.25, wood, 0, 0.35, 0, 6));
  const orbMat = M(0x9be8ff, {emissive: 0x4aa8ff, ei: 2.2, rough: 0.15, metal: 0.2});
  const orb = sph(0.19, orbMat, 0, 1.6, 0, 12, 10); g.add(orb);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 16), M(0xd2b6ff, {emissive: 0x8a6bff, ei: 1.5, metal: 0.6, rough: 0.3}));
  ring.position.y = 1.6; ring.rotation.x = Math.PI / 2; g.add(ring);
  for (const [sx, sy] of [[-0.28, 0.2], [0.3, 0.55]]) {
    const claw = cone(0.07, 0.3, wood, sx * 0.4, 1.42 + sy * 0.3, 0, 5); claw.rotation.z = sx > 0 ? -0.7 : 0.7; g.add(claw);
  }
  parts.weapon = g; parts.weaponKind = 'staff'; parts.orb = orb; parts.orbMat = orbMat; parts.staffRing = ring;
}

function addRangerWeapon(parts) {
  // bow attached to left arm
  const g = new THREE.Group(); g.position.set(0, -0.6, 0.12); g.rotation.x = 0.15; parts.armL.add(g);
  const wood = M(0x6a4a2a, {rough: 0.6});
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 6, 20, Math.PI * 1.45), wood);
  bow.rotation.z = Math.PI * 0.775; bow.position.z = 0.05; g.add(bow);
  const string = cyl(0.012, 0.012, 1.2, M(0xeeeeee, {emissive: 0x888888, ei: 0.4}), 0, 0, 0.04, 4);
  g.add(string);
  const quiver = box(0.2, 0.66, 0.16, M(0x4e3823), -0.34, 0.42, -0.22); quiver.rotation.z = 0.3; parts.torso.add(quiver);
  for (let i = 0; i < 3; i++) parts.torso.add(cone(0.045, 0.18, M(0xe6e6e6), -0.4 - i * 0.06, 0.8, -0.22, 5));
  parts.weapon = g; parts.weaponKind = 'bow'; parts.bow = bow; parts.string = string;
}

/* ---------------- Player models ---------------- */
export function makePlayerModel(cls) {
  let rig;
  if (cls === 'blade') {
    rig = buildHumanoid({top: 0x4d5566, pants: 0x333845, accent: 0xff5a4a, armor: 0x9aa3b8, helmet: true, cape: 0xb23232, hairColor: 0x3a2a1a});
    addBladeWeapon(rig.parts);
  } else if (cls === 'mage') {
    rig = buildHumanoid({top: 0x453b93, pants: 0x2a2550, accent: 0xffd166, armor: 0x6a5ad4, robe: true, hood: true, cape: 0x5b3ea8, skin: 0xf0c8a8});
    addMageWeapon(rig.parts);
  } else {
    rig = buildHumanoid({top: 0x2f6e4a, pants: 0x3d3223, accent: 0xffd166, armor: 0x7a5a34, hood: true, cape: 0x24523a, skin: 0xe8b58c});
    addRangerWeapon(rig.parts);
  }
  const root = rig.root;
  addShadow(root, 0.6);
  const model = {root, rig, parts: rig.parts, height: 2.0, plateY: 2.42, kind: 'player', cls, flash: false, animT: 0};
  return model;
}

/* ---------------- Monsters ---------------- */
function makeSlime() {
  const root = new THREE.Group();
  const bodyMat = M(0x4fe08a, {emissive: 0x1a9a54, ei: 0.55, rough: 0.25, transparent: true, opacity: 0.92});
  const body = sph(0.82, bodyMat, 0, 0.58, 0, 16, 12); body.scale.set(1, 0.72, 1); root.add(body);
  const core = sph(0.42, M(0x2bc46e, {emissive: 0x0f7a3c, ei: 0.8, rough: 0.3}), 0, 0.5, 0, 10, 8); root.add(core);
  for (const ex of [-0.26, 0.26]) {
    const eye = sph(0.14, M(0x101820, {rough: 0.2}), ex, 0.68, 0.66, 8, 6); root.add(eye);
    root.add(sph(0.05, M(0xffffff, {emissive: 0xffffff, ei: 1}), ex + 0.05, 0.74, 0.77, 6, 5));
  }
  root.add(box(0.22, 0.05, 0.05, M(0x0c2a18), 0, 0.38, 0.74));
  addShadow(root, 0.8);
  return {root, body, height: 1.4, plateY: 1.75, kind: 'slime'};
}
function makeGoblin() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const skin = M(0x66b04a, {rough: 0.8}), cloth = M(0x6b4a2a), dark = M(0x2c2118), metal = M(0x9aa3ad, {metal: 0.6, rough: 0.4});
  const legL = new THREE.Group(); legL.position.set(-0.13, 0.6, 0); tilt.add(legL); legL.add(box(0.16, 0.5, 0.18, cloth, 0, -0.25, 0));
  const legR = new THREE.Group(); legR.position.set(0.13, 0.6, 0); tilt.add(legR); legR.add(box(0.16, 0.5, 0.18, cloth, 0, -0.25, 0));
  const torso = box(0.46, 0.5, 0.3, skin, 0, 0.86, 0); tilt.add(torso);
  tilt.add(box(0.5, 0.24, 0.34, cloth, 0, 0.64, 0));
  const head = sph(0.27, skin, 0, 1.32, 0, 12, 10); head.scale.set(1, 0.9, 1); tilt.add(head);
  for (const s of [-1, 1]) {
    const ear = cone(0.09, 0.34, skin, s * 0.34, 1.36, 0, 5); ear.rotation.z = s * -1.25; tilt.add(ear);
    tilt.add(sph(0.045, M(0xff3b2e, {emissive: 0xff2a1a, ei: 1.6}), s * 0.1, 1.34, 0.24, 6, 5));
  }
  tilt.add(cone(0.035, 0.12, skin, 0, 1.24, 0.27, 5));
  const armR = new THREE.Group(); armR.position.set(0.3, 1.02, 0); tilt.add(armR);
  armR.add(box(0.14, 0.46, 0.15, skin, 0, -0.22, 0));
  const dagger = new THREE.Group(); dagger.position.set(0, -0.48, 0.04); armR.add(dagger);
  dagger.add(box(0.07, 0.5, 0.05, metal, 0, -0.2, 0)); dagger.add(box(0.2, 0.05, 0.08, dark, 0, 0.04, 0));
  const armL = new THREE.Group(); armL.position.set(-0.3, 1.02, 0); tilt.add(armL);
  armL.add(box(0.14, 0.46, 0.15, skin, 0, -0.22, 0));
  addShadow(root, 0.62);
  return {root, tilt, legL, legR, armL, armR, dagger, height: 1.7, plateY: 2.05, kind: 'goblin'};
}
function makeWolf() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const fur = M(0x6c7480, {rough: 0.95}), dark = M(0x3c424c, {rough: 0.95}), belly = M(0x9aa1ab, {rough: 0.95});
  const body = box(0.74, 0.66, 1.35, fur, 0, 0.95, 0); tilt.add(body);
  tilt.add(box(0.62, 0.3, 1.0, belly, 0, 0.72, 0.05));
  tilt.add(box(0.5, 0.2, 1.0, dark, 0, 1.28, -0.1));
  const headG = new THREE.Group(); headG.position.set(0, 1.12, 0.86); tilt.add(headG);
  headG.add(box(0.5, 0.46, 0.5, fur, 0, 0, 0));
  headG.add(box(0.3, 0.24, 0.36, belly, 0, -0.08, 0.38)); // snout
  headG.add(sph(0.075, M(0x14161a), 0, -0.02, 0.58, 6, 5)); // nose
  for (const s of [-1, 1]) {
    const ear = cone(0.11, 0.3, dark, s * 0.2, 0.34, -0.05, 4); headG.add(ear);
    headG.add(sph(0.055, M(0xffc233, {emissive: 0xffa500, ei: 1.8}), s * 0.17, 0.08, 0.25, 6, 5));
    headG.add(cone(0.03, 0.1, M(0xffffff), s * 0.09, -0.22, 0.52, 4));
  }
  const legs = [];
  for (const [lx, lz] of [[-0.28, 0.45], [0.28, 0.45], [-0.28, -0.45], [0.28, -0.45]]) {
    const g = new THREE.Group(); g.position.set(lx, 0.66, lz); tilt.add(g);
    g.add(box(0.19, 0.62, 0.22, lz > 0 ? fur : dark, 0, -0.31, 0));
    g.add(box(0.21, 0.12, 0.3, dark, 0, -0.62, 0.04));
    legs.push(g);
  }
  const tail = new THREE.Group(); tail.position.set(0, 1.1, -0.68); tilt.add(tail);
  tail.add(box(0.16, 0.16, 0.6, dark, 0, 0.06, -0.28));
  addShadow(root, 0.85);
  return {root, tilt, legs, headG, tail, body, height: 1.6, plateY: 2.0, kind: 'wolf'};
}
function makeSkeleton() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const bone = M(0xd9d2bd, {rough: 0.8}), armor = M(0x484c5a, {rough: 0.4, metal: 0.7}), rust = M(0x8a6a4a, {rough: 0.6, metal: 0.5}), glow = M(0xa78bfa, {emissive: 0x7c4dff, ei: 2.0});
  const mkLeg = x => { const g = new THREE.Group(); g.position.set(x, 0.9, 0); tilt.add(g); g.add(box(0.15, 0.78, 0.16, bone, 0, -0.39, 0)); g.add(box(0.2, 0.18, 0.3, armor, 0, -0.84, 0.04)); return g; };
  const legL = mkLeg(-0.16), legR = mkLeg(0.16);
  tilt.add(box(0.28, 0.26, 0.24, armor, 0, 0.98, 0));
  // ribcage
  const torso = box(0.52, 0.6, 0.28, bone, 0, 1.4, 0); tilt.add(torso);
  for (let i = 0; i < 3; i++) tilt.add(box(0.56, 0.07, 0.32, armor, 0, 1.26 + i * 0.17, 0));
  tilt.add(box(0.66, 0.24, 0.42, armor, 0, 1.72, 0)); // chest plate
  for (const s of [-1, 1]) { const p = sph(0.2, armor, s * 0.44, 1.72, 0, 8, 6); tilt.add(p); tilt.add(cone(0.09, 0.28, armor, s * 0.56, 1.92, 0, 5)); }
  const headG = new THREE.Group(); headG.position.set(0, 2.06, 0); tilt.add(headG);
  headG.add(sph(0.24, bone, 0, 0, 0, 10, 8));
  headG.add(box(0.3, 0.14, 0.2, bone, 0, -0.2, 0.06));
  const helm = sph(0.27, armor, 0, 0.05, 0, 10, 6); helm.scale.set(1, 0.82, 1); headG.add(helm);
  headG.add(cone(0.08, 0.26, rust, 0, 0.34, -0.02, 4));
  for (const s of [-1, 1]) headG.add(sph(0.05, glow, s * 0.1, 0.02, 0.22, 6, 5));
  const armL = new THREE.Group(); armL.position.set(-0.48, 1.66, 0); tilt.add(armL);
  armL.add(box(0.15, 0.62, 0.16, bone, 0, -0.3, 0)); armL.add(sph(0.12, armor, 0, -0.62, 0, 6, 5));
  // round shield
  const shield = cyl(0.42, 0.42, 0.08, armor, 0, -0.72, 0.16, 14); shield.rotation.x = Math.PI / 2; armL.add(shield);
  const emb = cyl(0.15, 0.15, 0.1, glow, 0, -0.72, 0.2, 8); emb.rotation.x = Math.PI / 2; armL.add(emb);
  const armR = new THREE.Group(); armR.position.set(0.48, 1.66, 0); tilt.add(armR);
  armR.add(box(0.15, 0.62, 0.16, bone, 0, -0.3, 0)); armR.add(sph(0.12, armor, 0, -0.62, 0, 6, 5));
  const sword = new THREE.Group(); sword.position.set(0, -0.66, 0.06); armR.add(sword);
  sword.add(box(0.13, 1.35, 0.05, rust, 0, -0.65, 0)); sword.add(cone(0.09, 0.22, rust, 0, -1.42, 0, 4));
  sword.add(box(0.36, 0.07, 0.1, M(0x3a2a20), 0, 0.03, 0));
  addShadow(root, 0.7);
  return {root, tilt, legL, legR, armL, armR, sword, headG, height: 2.3, plateY: 2.85, kind: 'skeleton'};
}
function makeGolem() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const stone = M(0x6b707c, {rough: 0.95}), moss = M(0x4a7a6a, {rough: 0.95}), dark = M(0x424652, {rough: 0.9});
  const glowMat = M(0x8be9ff, {emissive: 0x3bb8ff, ei: 2.2, rough: 0.2, metal: 0.2});
  const mkLeg = x => { const g = new THREE.Group(); g.position.set(x, 1.1, 0); tilt.add(g); g.add(box(0.46, 1.0, 0.52, dark, 0, -0.5, 0)); g.add(box(0.56, 0.26, 0.72, stone, 0, -1.0, 0.08)); return g; };
  const legL = mkLeg(-0.42), legR = mkLeg(0.42);
  tilt.add(box(1.1, 0.36, 0.7, dark, 0, 1.18, 0));
  const torso = new THREE.Group(); torso.position.y = 1.95; tilt.add(torso);
  torso.add(box(1.3, 1.05, 0.86, stone));
  torso.add(box(1.36, 0.25, 0.92, moss, 0.02, 0.42, 0));
  torso.add(box(0.9, 0.3, 0.9, dark, 0, -0.42, 0));
  // rune core
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), glowMat); core.position.set(0, 0.05, 0.55); torso.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 6, 16), glowMat); ring.position.set(0, 0.05, 0.52); torso.add(ring);
  for (let i = 0; i < 3; i++) torso.add(box(0.5 + i * 0.05, 0.07, 0.05, glowMat, (i - 1) * 0.28, 0.5 - i * 0.12, 0.44));
  const headG = new THREE.Group(); headG.position.set(0, 0.78, 0.06); torso.add(headG);
  headG.add(box(0.5, 0.44, 0.5, dark));
  headG.add(box(0.32, 0.09, 0.06, glowMat, 0, 0.03, 0.26));
  const mkArm = x => {
    const g = new THREE.Group(); g.position.set(x, 0.32, 0); torso.add(g);
    g.add(box(0.56, 0.5, 0.62, stone, 0, 0.02, 0));
    g.add(box(0.42, 1.1, 0.48, dark, 0, -0.66, 0));
    g.add(box(0.56, 0.5, 0.58, stone, 0, -1.34, 0.02));
    g.add(box(0.3, 0.12, 0.06, glowMat, 0, -1.22, 0.3));
    return g;
  };
  const armL = mkArm(-0.94), armR = mkArm(0.94);
  // shoulder stones
  for (const s of [-1, 1]) { const sh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 0), moss); sh.position.set(s * 0.9, 0.5, 0); torso.add(sh); }
  addShadow(root, 1.5);
  return {root, tilt, legL, legR, armL, armR, torso, headG, core, ring, glowMat, height: 3.4, plateY: 4.15, kind: 'golem'};
}
function makeImp() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const skin = M(0xb93a2e, {rough: 0.8}), dark = M(0x5a1a14), horn = M(0x2a1a18), fire = M(0xffb03a, {emissive: 0xff5a00, ei: 2.2});
  const legL = new THREE.Group(); legL.position.set(-0.14, 0.56, 0); tilt.add(legL); legL.add(box(0.16, 0.46, 0.18, skin, 0, -0.23, 0));
  const legR = new THREE.Group(); legR.position.set(0.14, 0.56, 0); tilt.add(legR); legR.add(box(0.16, 0.46, 0.18, skin, 0, -0.23, 0));
  tilt.add(box(0.44, 0.48, 0.3, skin, 0, 0.82, 0));
  tilt.add(box(0.46, 0.12, 0.32, dark, 0, 0.6, 0));
  const headG = new THREE.Group(); headG.position.set(0, 1.28, 0); tilt.add(headG);
  headG.add(sph(0.28, skin, 0, 0, 0, 10, 8));
  for (const s of [-1, 1]) {
    const h = cone(0.07, 0.28, horn, s * 0.16, 0.26, 0, 5); h.rotation.z = s * -0.35; headG.add(h);
    headG.add(sph(0.05, M(0xffe066, {emissive: 0xffc400, ei: 2}), s * 0.11, 0.03, 0.24, 6, 5));
  }
  tilt.add(box(0.16, 0.05, 0.05, M(0x1a0a08), 0, 1.16, 0.25));
  // wings
  const wings = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * 0.26, 1.0, -0.16); tilt.add(w);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), M(dark, {side: THREE.DoubleSide, rough: 0.9})); m.position.set(s * 0.3, 0.08, 0); m.rotation.y = s * 0.4; w.add(m);
    wings.push(w);
  }
  const armR = new THREE.Group(); armR.position.set(0.28, 0.98, 0); tilt.add(armR);
  armR.add(box(0.13, 0.4, 0.14, skin, 0, -0.2, 0)); armR.add(sph(0.15, fire, 0, -0.46, 0.05, 8, 6));
  const armL = new THREE.Group(); armL.position.set(-0.28, 0.98, 0); tilt.add(armL);
  armL.add(box(0.13, 0.4, 0.14, skin, 0, -0.2, 0));
  const tail = box(0.09, 0.09, 0.5, dark, 0, 0.62, -0.3); tail.rotation.x = -0.5; tilt.add(tail);
  addShadow(root, 0.6);
  return {root, tilt, legL, legR, armL, armR, wings, headG, height: 1.75, plateY: 2.1, kind: 'imp'};
}
function makeBoss() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt); tilt.scale.setScalar(1.35);
  const obs = M(0x4a323a, {rough: 0.55, metal: 0.25, emissive: 0x2a0c06, ei: 0.6}), armor = M(0x7c5662, {rough: 0.42, metal: 0.5, emissive: 0x240a08, ei: 0.5}), magma = M(0xff9436, {emissive: 0xff4a00, ei: 3.0, rough: 0.3}), hornM = M(0x3a2824, {rough: 0.5, emissive: 0x1c0804, ei: 0.5}), ember = M(0xffe09a, {emissive: 0xffb300, ei: 3.0});
  const mkLeg = x => { const g = new THREE.Group(); g.position.set(x, 1.25, 0); tilt.add(g); g.add(box(0.6, 1.25, 0.68, obs, 0, -0.62, 0)); g.add(box(0.72, 0.36, 0.92, armor, 0, -1.2, 0.1)); g.add(box(0.14, 0.9, 0.08, magma, 0, -0.6, 0.36)); return g; };
  const legL = mkLeg(-0.5), legR = mkLeg(0.5);
  tilt.add(box(1.2, 0.42, 0.8, armor, 0, 1.32, 0));
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.95, 8, 1, true), M(0x2c1e24, {side: THREE.DoubleSide, rough: 0.6, metal: 0.3})); skirt.position.y = 1.28; tilt.add(skirt);
  for (let i = 0; i < 4; i++) tilt.add(box(0.4, 0.5, 0.06, magma, (i - 1.5) * 0.45, 1.1, 0.62 - Math.abs(i - 1.5) * 0.16));
  const torso = new THREE.Group(); torso.position.y = 2.35; tilt.add(torso);
  torso.add(box(1.7, 1.45, 1.1, obs));
  torso.add(box(1.85, 0.4, 1.2, armor, 0, 0.55, 0));
  torso.add(box(1.3, 0.3, 1.16, armor, 0, -0.55, 0));
  // lava seams
  for (let i = 0; i < 5; i++) { const seam = box(0.2, 1.05, 0.09, magma, (i - 2) * 0.32, 0.05, 0.58); seam.rotation.z = (i - 2) * 0.16; torso.add(seam); }
  const core = sph(0.38, magma, 0, 0.1, 0.62, 12, 10); torso.add(core);
  const bLight = new THREE.PointLight(0xff7a2e, 26, 22, 1.7); bLight.position.set(0, 0.2, 1.8); torso.add(bLight);
  // shoulders
  for (const s of [-1, 1]) {
    const p = sph(0.5, armor, s * 1.05, 0.6, 0, 10, 8); torso.add(p);
    const sp = cone(0.24, 0.9, hornM, s * 1.25, 0.95, 0, 5); sp.rotation.z = s * -0.5; torso.add(sp);
    torso.add(sph(0.16, magma, s * 1.08, 0.92, 0.1, 8, 6));
  }
  const headG = new THREE.Group(); headG.position.y = 1.05; torso.add(headG);
  headG.add(box(0.72, 0.66, 0.7, obs, 0, 0.1, 0.06));
  headG.add(box(0.56, 0.16, 0.12, armor, 0, 0.26, 0.38)); // brow
  headG.add(box(0.4, 0.1, 0.1, ember, 0, -0.06, 0.4)); // jaw glow
  for (const s of [-1, 1]) {
    headG.add(sph(0.08, ember, s * 0.18, 0.08, 0.4, 8, 6));
    const h = cone(0.14, 1.0, hornM, s * 0.36, 0.55, -0.05, 6); h.rotation.z = s * -0.65; h.rotation.x = -0.2; headG.add(h);
    for (let k = 0; k < 3; k++) headG.add(cone(0.07, 0.3, ember, s * (0.2 + k * 0.1), 0.5 + (k === 1 ? 0.1 : 0), 0.1, 4));
  }
  headG.add(cone(0.1, 0.42, ember, 0, 0.72, 0.05, 5));
  // arms
  const mkArm = s => {
    const g = new THREE.Group(); g.position.set(s * 1.18, 0.45, 0); torso.add(g);
    g.add(box(0.56, 0.7, 0.66, armor, 0, -0.2, 0));
    g.add(box(0.46, 1.0, 0.5, obs, 0, -0.9, 0));
    g.add(box(0.56, 0.5, 0.6, armor, 0, -1.5, 0.03));
    g.add(box(0.12, 0.7, 0.08, magma, 0, -0.85, 0.26));
    return g;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  // wings
  const wings = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * 0.5, 0.65, -0.6); torso.add(w);
    const m1 = box(0.16, 2.6, 1.3, M(0x2e2026, {rough: 0.6, metal: 0.3, side: THREE.DoubleSide}), s * 0.9, 0.6, -0.3); m1.rotation.z = s * 0.55; w.add(m1);
    const m2 = box(0.1, 2.0, 0.9, M(0x47282c, {rough: 0.6, side: THREE.DoubleSide}), s * 1.5, -0.35, -0.2); m2.rotation.z = s * 0.95; w.add(m2);
    const edge = box(0.1, 2.5, 0.12, magma, s * 1.35, 0.55, -0.25); edge.rotation.z = s * 0.7; w.add(edge);
    wings.push(w);
  }
  // giant flaming sword in right hand
  const sword = new THREE.Group(); sword.position.set(0, -1.72, 0.1); armR.add(sword);
  sword.add(cyl(0.09, 0.09, 0.6, hornM, 0, 0.05, 0, 6));
  sword.add(box(0.84, 0.16, 0.24, armor, 0, -0.3, 0));
  const blade = box(0.36, 2.9, 0.12, magma, 0, -1.85, 0); sword.add(blade);
  const tip = cone(0.26, 0.7, magma, 0, -3.65, 0, 4); tip.rotation.y = Math.PI / 4; sword.add(tip);
  const edge = box(0.1, 2.9, 0.16, ember, 0, -1.85, 0); sword.add(edge);
  // fire orb in left hand
  const orb = sph(0.34, magma, 0, -1.85, 0.1, 12, 10); armL.add(orb);
  addShadow(root, 2.3);
  return {root, tilt, legL, legR, armL, armR, torso, headG, core, orb, sword, wings, blade, glowMat: magma, height: 5.0, plateY: 7.1, kind: 'boss'};
}
function makeDummy() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const wood = M(0x6a4d33, {rough: 0.95}), straw = M(0xd4a94e, {rough: 0.95}), sack = M(0xcbb98f, {rough: 0.95});
  tilt.add(cyl(0.13, 0.16, 2.2, wood, 0, 1.1, 0, 7));
  tilt.add(box(1.5, 0.13, 0.13, wood, 0, 1.55, 0));
  // straw torso
  const torso = cyl(0.42, 0.5, 0.95, straw, 0, 1.25, 0, 8); tilt.add(torso);
  for (const y of [0.95, 1.55]) { const rope = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 5, 12), M(0x7a5a34)); rope.rotation.x = Math.PI / 2; rope.position.y = y; tilt.add(rope); }
  // target board
  const board = cyl(0.42, 0.42, 0.06, M(0xeee6d2), 0, 1.28, 0.44, 18); board.rotation.x = Math.PI / 2; tilt.add(board);
  for (const [r, col] of [[0.32, 0xd94b3a], [0.22, 0xeee6d2], [0.12, 0xd94b3a]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.001, r - 0.05), r, 18), M(col, {side: THREE.DoubleSide, rough: 0.7}));
    ring.position.set(0, 1.28, 0.48); tilt.add(ring);
  }
  const headG = new THREE.Group(); headG.position.y = 2.05; tilt.add(headG);
  headG.add(sph(0.3, sack, 0, 0, 0, 10, 8));
  for (const s of [-1, 1]) headG.add(sph(0.045, M(0x2a2118), s * 0.1, 0.03, 0.26, 6, 5));
  headG.add(box(0.2, 0.035, 0.05, M(0x2a2118), 0, -0.1, 0.27));
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.34, 10), straw); hat.position.y = 0.3; headG.add(hat);
  addShadow(root, 0.6);
  return {root, tilt, torso, headG, board, height: 2.4, plateY: 2.85, kind: 'dummy'};
}

const MONSTER_MAKERS = {slime: makeSlime, goblin: makeGoblin, wolf: makeWolf, skeleton: makeSkeleton, golem: makeGolem, imp: makeImp, boss: makeBoss, dummy: makeDummy};
export function makeMonsterModel(type) {
  const m = MONSTER_MAKERS[type]();
  m.type = type; m.animT = Math.random() * 10; m.flash = false;
  return m;
}

/* ---------------- NPC models ---------------- */
export function makeNPCModel(role) {
  let rig;
  if (role === 'guide') {
    rig = buildHumanoid({top: 0x8a6a2a, pants: 0x4a3a20, accent: 0xffd166, armor: 0xc9a14a, robe: true, hood: true, cape: 0xb2822a, skin: 0xf0c8a8});
    const book = box(0.36, 0.46, 0.1, M(0x3a5a8a, {rough: 0.6}), -0.48, 1.1, 0.2); book.rotation.x = 0.5; rig.tilt.add(book);
    rig.parts.book = book;
  } else if (role === 'smith') {
    rig = buildHumanoid({top: 0x5a4632, pants: 0x3a3228, accent: 0xd9762a, armor: 0x6a6a72, helmet: false, hairColor: 0x8a8a8a, skin: 0xd9a67e});
    rig.parts.torso.add(box(0.68, 0.72, 0.1, M(0x3f2f22, {rough: 0.9}), 0, -0.12, 0.2)); // apron
    const hammer = new THREE.Group(); hammer.position.set(0.02, -0.62, 0.06); rig.parts.armR.add(hammer);
    hammer.add(cyl(0.04, 0.04, 0.8, M(0x5a4030), 0, 0.1, 0, 6)); hammer.add(box(0.3, 0.2, 0.2, M(0x8a8f9a, {metal: 0.7, rough: 0.35}), 0, 0.52, 0));
    rig.parts.hammer = hammer;
    const anvil = new THREE.Group(); anvil.position.set(0, 1.0, 0.26); rig.parts.torso.add(anvil);
  } else {
    rig = buildHumanoid({top: 0x5a3a8a, pants: 0x2f2a4a, accent: 0x8be9a8, armor: 0x7a5ab0, robe: true, hood: false, cape: 0x4a2f7a, skin: 0xe8b58c});
    const hat = cyl(0.24, 0.4, 0.5, M(0x3a2a5a), 0, 0.34, 0, 10); rig.parts.head.add(hat);
    const brim = cyl(0.46, 0.5, 0.06, M(0x3a2a5a), 0, 0.1, 0, 12); rig.parts.head.add(brim);
    const bottle = new THREE.Group(); bottle.position.set(-0.42, 1.15, 0.24); rig.tilt.add(bottle);
    bottle.add(cyl(0.1, 0.13, 0.3, M(0x7be0a8, {emissive: 0x2a9a6a, ei: 0.9, rough: 0.2, transparent: true, opacity: 0.9})));
    bottle.add(cyl(0.05, 0.06, 0.14, M(0xc9a14a, {metal: 0.6, rough: 0.4}), 0, 0.2, 0));
    rig.parts.bottle = bottle;
  }
  rig.root.add((function(){ const s = addShadow(rig.root, 0.6); return s; })());
  return {root: rig.root, rig, parts: rig.parts, height: 2.0, plateY: 2.42, kind: 'npc'};
}

/* ---------------- Flash (hit feedback) ---------------- */
export function flashModel(model, on) {
  if (model.flash === on) return;
  model.flash = on;
  model.root.traverse(o => {
    if (!o.isMesh || !o.material || !o.material.emissive) return;
    const m = o.material;
    if (on) {
      if (m.userData._base === undefined) m.userData._base = {e: m.emissive.getHex(), i: m.emissiveIntensity};
      m.emissive.setHex(0xffffff); m.emissiveIntensity = 2.6;
    } else if (m.userData._base) {
      m.emissive.setHex(m.userData._base.e); m.emissiveIntensity = m.userData._base.i;
    }
  });
}

/* ---------------- Animation drivers ---------------- */
export function animatePlayer(model, dt, time, state, action) {
  const p = model.parts, t = time;
  let {armL, armR, legL, legR, tilt, body, cape} = p;
  model.animT += dt;
  const at = model.animT;
  // default pose
  if (tilt) { tilt.rotation.x = lerp(tilt.rotation.x, 0, 1 - Math.pow(0.001, dt)); tilt.rotation.z = 0; tilt.position.y = 0; }
  if (body) body.position.y = 1.2;
  if (armL) armL.rotation.set(0.06, 0, 0.08);
  if (armR) armR.rotation.set(-0.25, 0, -0.08);
  if (cape) { cape.rotation.x = 0.16 + Math.sin(t * 3) * 0.06; }
  if (state === 'dead') {
    if (tilt) { tilt.rotation.x = -Math.PI / 2; tilt.position.y = 0.25; }
    return;
  }
  if (state === 'run') {
    const s = Math.sin(at * 11), s2 = Math.cos(at * 11);
    if (legL) legL.rotation.x = s * 0.78;
    if (legR) legR.rotation.x = -s * 0.78;
    if (armL) armL.rotation.x = -s * 0.62 + 0.05;
    if (armR) armR.rotation.x = s * 0.55 - 0.2;
    if (tilt) tilt.rotation.x = 0.1;
    if (body) body.position.y = 1.2 + Math.abs(s2) * 0.05;
    if (cape) cape.rotation.x = 0.5 + Math.sin(at * 9) * 0.12;
  } else if (state === 'dash') {
    if (tilt) { tilt.rotation.x = 0.55; tilt.position.y = 0.1; }
    if (legL) legL.rotation.x = -0.6; if (legR) legR.rotation.x = 0.6;
    if (armR) armR.rotation.x = -0.9;
    if (cape) cape.rotation.x = 0.85;
  } else if (state === 'idle') {
    const b = Math.sin(t * 2 + model.animT * 0.2) * 0.03;
    if (body) body.position.y = 1.2 + b;
    if (legL) legL.rotation.x = 0; if (legR) legR.rotation.x = 0;
    if (armR) armR.rotation.x = -0.25 + Math.sin(t * 2) * 0.04;
  }
  // action overrides
  if (action) {
    const k = action.t; // 0..1
    if (action.type === 'attack') {
      if (model.cls === 'blade') {
        const sw = Math.sin(k * Math.PI);
        if (armR) { armR.rotation.x = -0.3 - sw * 1.9; armR.rotation.z = -0.3 - sw * 0.5; }
        if (body) body.rotation.y = Math.sin(k * Math.PI) * 0.5 * action.dirSign;
        if (tilt) tilt.rotation.x = 0.2 * sw;
      } else if (model.cls === 'mage') {
        if (armR) armR.rotation.x = -0.4 - Math.sin(k * Math.PI) * 1.25;
        if (armL) armL.rotation.x = -0.2 - Math.sin(k * Math.PI) * 1.0;
        if (p.orbMat) p.orbMat.emissiveIntensity = 2.2 + Math.sin(k * Math.PI) * 3.0;
      } else {
        if (armL) { armL.rotation.x = -1.35; armL.rotation.z = 0.2; }
        if (armR) armR.rotation.x = -1.2 + Math.sin(k * Math.PI) * 0.35; armR.rotation.z = 0.35 * (1 - Math.sin(k * Math.PI));
      }
    } else if (action.type === 'cast') {
      const sw = Math.sin(k * Math.PI);
      if (armR) armR.rotation.x = -0.3 - sw * 2.1;
      if (armL) armL.rotation.x = -0.2 - sw * 0.9;
      if (tilt) tilt.rotation.x = 0.12 * sw;
      if (p.orbMat) p.orbMat.emissiveIntensity = 2.2 + sw * 3.5;
    }
  }
  // weapon idle glows
  if (p.staffRing) p.staffRing.rotation.z += dt * 1.2;
}

export function animateMonster(model, dt, time, state, attackT) {
  const m = model, kind = m.kind;
  m.animT += dt;
  const t = m.animT;
  // state: 'idle' | 'chase' | 'windup' | 'attack' | 'dead'
  if (kind === 'slime') {
    const sq = state === 'windup' ? 0.55 : 1;
    let y = 0.72 + Math.sin(t * 4) * 0.06;
    if (state === 'chase') y = 0.72 + Math.abs(Math.sin(t * 7)) * 0.32;
    if (state === 'attack') y = 0.72 + Math.sin(attackT * Math.PI) * 0.6;
    m.body.scale.set(1 + (1 - sq) * 0.5, sq + Math.sin(t * 5) * 0.05, 1 + (1 - sq) * 0.5);
    m.body.position.y = y * sq;
    m.root.position.y += 0;
    if (state === 'dead') { m.body.scale.set(1.3, 0.1, 1.3); }
  } else if (kind === 'goblin' || kind === 'skeleton' || kind === 'imp') {
    let s = 0;
    if (state === 'chase') s = Math.sin(t * 11);
    if (m.legL) m.legL.rotation.x = s * 0.7; if (m.legR) m.legR.rotation.x = -s * 0.7;
    if (m.armL) m.armL.rotation.x = (kind === 'skeleton' ? -0.8 : -s * 0.5);
    if (m.armR) m.armR.rotation.x = -0.2 + s * 0.4;
    m.tilt.position.y = state === 'chase' ? Math.abs(Math.cos(t * 11)) * 0.06 : Math.sin(t * 2.2) * 0.03;
    if (state === 'windup') {
      if (m.armR) m.armR.rotation.x = -0.2 - 2.3 * Math.min(1, attackT * 1.4);
      if (m.armL && kind === 'skeleton') m.armL.rotation.x = 0.2;
      m.tilt.rotation.x = -0.12;
      if (kind === 'imp') m.armR.rotation.x = -2.0;
    } else m.tilt.rotation.x = 0;
    if (state === 'attack') {
      if (m.armR) m.armR.rotation.x = 0.9 * Math.sin(attackT * Math.PI);
      if (m.armL && kind === 'skeleton') m.armL.rotation.x = -1.2;
      m.tilt.rotation.x = 0.25 * Math.sin(attackT * Math.PI);
    }
    if (kind === 'imp' && m.wings) {
      const f = Math.sin(t * 14) * 0.45;
      m.wings[0].rotation.z = f; m.wings[1].rotation.z = -f;
    }
    if (state === 'dead') { m.tilt.rotation.x = -Math.PI / 2; m.tilt.position.y = 0.3; }
  } else if (kind === 'wolf') {
    const gal = state === 'chase' ? Math.sin(t * 14) : 0;
    if (m.legs) { m.legs[0].rotation.x = gal * 0.8; m.legs[1].rotation.x = -gal * 0.8; m.legs[2].rotation.x = -gal * 0.8; m.legs[3].rotation.x = gal * 0.8; }
    m.tail.rotation.y = Math.sin(t * 4) * 0.4; m.tail.rotation.x = 0.2 + Math.sin(t * 3) * 0.15;
    m.tilt.position.y = state === 'chase' ? Math.abs(Math.sin(t * 14)) * 0.12 : Math.sin(t * 2.4) * 0.03;
    if (state === 'windup') { m.tilt.rotation.x = -0.18; m.headG.rotation.x = 0.25; }
    else if (state === 'attack') { m.tilt.rotation.x = 0.3 * Math.sin(attackT * Math.PI); m.headG.rotation.x = 0.45 * Math.sin(attackT * Math.PI); }
    else { m.tilt.rotation.x = 0; m.headG.rotation.x = 0; }
    if (state === 'dead') { m.tilt.rotation.z = Math.PI / 2; m.tilt.position.y = 0.3; }
  } else if (kind === 'golem') {
    const s = state === 'chase' ? Math.sin(t * 5) : 0;
    if (m.legL) m.legL.rotation.x = s * 0.45; if (m.legR) m.legR.rotation.x = -s * 0.45;
    m.torso.position.y = 1.95 + Math.abs(s) * 0.08;
    m.core.rotation.y += dt * 2; m.ring.rotation.z += dt * 1.5;
    if (m.armL) m.armL.rotation.x = (state === 'chase' ? s * 0.4 : Math.sin(t * 1.8) * 0.08);
    if (m.armR) m.armR.rotation.x = (state === 'chase' ? -s * 0.4 : -Math.sin(t * 1.8) * 0.08);
    if (state === 'windup') {
      const k = Math.min(1, attackT * 1.3);
      if (m.armL) m.armL.rotation.x = -2.2 * k; if (m.armR) m.armR.rotation.x = -2.2 * k;
      m.glowMat.emissiveIntensity = 2.2 + k * 3.5;
      m.torso.rotation.x = -0.12 * k;
    } else if (state === 'attack') {
      const k = Math.sin(attackT * Math.PI);
      if (m.armL) m.armL.rotation.x = 0.7 * k; if (m.armR) m.armR.rotation.x = 0.7 * k;
      m.torso.rotation.x = 0.25 * k;
    } else { m.torso.rotation.x = 0; m.glowMat.emissiveIntensity = 2.2; }
    if (state === 'dead') { m.tilt.rotation.x = -Math.PI / 2; m.tilt.position.y = 0.6; }
  } else if (kind === 'boss') {
    const br = Math.sin(t * 2.2) * 0.04;
    m.torso.position.y = 2.35 + br;
    if (m.core) { const sc = 1 + Math.sin(t * 5) * 0.12; m.core.scale.setScalar(sc); }
    m.orb.scale.setScalar(1 + Math.sin(t * 6) * 0.15);
    if (m.wings) { const f = Math.sin(t * 1.8) * 0.18; m.wings[0].rotation.y = -f; m.wings[1].rotation.y = f; }
    if (m.armL) m.armL.rotation.x = -0.25 + Math.sin(t * 2.1) * 0.08;
    if (m.armR) m.armR.rotation.set(-0.35 + Math.sin(t * 2.1 + 1) * 0.08, 0, -0.1);
    if (m.legL) m.legL.rotation.x = 0; if (m.legR) m.legR.rotation.x = 0;
    if (state === 'chase') {
      const s = Math.sin(t * 6);
      if (m.legL) m.legL.rotation.x = s * 0.4; if (m.legR) m.legR.rotation.x = -s * 0.4;
      m.tilt.position.y = Math.abs(Math.cos(t * 6)) * 0.08;
      m.tilt.rotation.x = 0.06;
    } else m.tilt.position.y = br * 0.4;
    if (state === 'windup') {
      const k = Math.min(1, attackT * 1.2);
      if (m.armL) m.armL.rotation.x = -1.8 * k; if (m.armR) m.armR.rotation.x = -1.8 * k;
      m.tilt.rotation.x = -0.14 * k;
      m.glowMat.emissiveIntensity = 2.4 + k * 4.5;
    } else if (state === 'attack') {
      const k = Math.sin(attackT * Math.PI);
      if (m.armL) m.armL.rotation.x = 0.6 * k; if (m.armR) m.armR.rotation.x = 0.5 * k;
      m.tilt.rotation.x = 0.2 * k;
      m.glowMat.emissiveIntensity = 2.4 + k * 4;
    } else { m.glowMat.emissiveIntensity = 2.2 + Math.sin(t * 4) * 0.4; m.tilt.rotation.x = 0; }
    if (state === 'dead') { m.tilt.rotation.x = -Math.PI / 2; m.tilt.position.y = 1.2; }
  } else if (kind === 'dummy') {
    // wobble handled externally via model.wobble
    const w = m.wobble || 0;
    m.tilt.rotation.z = Math.sin(t * 30) * w;
    m.tilt.rotation.x = Math.cos(t * 27) * w * 0.6;
    m.wobble = Math.max(0, w - dt * 2.2);
  }
}
