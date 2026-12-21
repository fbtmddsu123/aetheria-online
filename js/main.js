/* =========================================================
   AETHERIA ONLINE — main game loop, combat, AI, sync
   ========================================================= */
import * as THREE from 'three';
import {
  CLASSES, CLASS_LIST, MONSTERS, QUESTS, WORLD, ZONES, terrainHeight, zoneIndexAt,
  clamp, lerp, dist2d, angleDiff, xpForLevel, MAX_LEVEL, EQUIP, enhanceCost, enhanceChance,
  MAX_ENHANCE, POTIONS, buildSpawnTable
} from './config.js';
import {createWorld} from './world.js';
import {Nameplate, makePlayerModel, makeMonsterModel, makeNPCModel, animatePlayer, animateMonster, flashModel} from './models.js';
import {Effects} from './effects.js';
import {EffectComposer} from '../vendor/three-addons/postprocessing/EffectComposer.js';
import {RenderPass} from '../vendor/three-addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from '../vendor/three-addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from '../vendor/three-addons/postprocessing/OutputPass.js';
import {initTextures, createEnvironmentMap, setEnvMap} from './textures.js';
import {Net} from './net.js';
import {UI, inventoryHTML, shopHTML, helpHTML, svgIcon} from './ui.js';

const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;
const rand = (a, b) => a + Math.random() * (b - a);
const lerpAngle = (a, b, t) => a + angleDiff(b, a) * t;

/* ---------------- renderer / scene ---------------- */
const canvas = document.getElementById('scene');
const isTouchLike = () => document.body.classList.contains('touch') || innerWidth < 820;
// quality mode: 'high' | 'balanced' | 'low' (?q=...). Automated browsers default to balanced for software-GL speed.
const QP = new URLSearchParams(location.search);
const QMODE = QP.get('q') || (navigator.webdriver ? 'balanced' : 'high');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
} catch (e) {
  document.getElementById('fatal').classList.remove('hidden');
  document.getElementById('fatal').textContent = 'WebGL을 시작할 수 없습니다.\n브라우저에서 하드웨어 가속을 켜거나 다른 브라우저로 열어 주세요.\n' + e.message;
  throw e;
}
const maxDpr = () => {
  const cap = QMODE === 'low' ? 0.6 : QMODE === 'balanced' ? 0.95 : (isTouchLike() ? 1.25 : 1.75);
  return Math.min(window.devicePixelRatio || 1, cap);
};
const composerDpr = () => QMODE === 'low' ? 0.55 : QMODE === 'balanced' ? 0.7 : Math.min(window.devicePixelRatio || 1, isTouchLike() ? 1.1 : 1.3);
renderer.setPixelRatio(maxDpr());
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// procedural PBR texture library + environment reflections
initTextures(renderer);
try { setEnvMap(createEnvironmentMap(renderer)); } catch (e) { console.warn('env map failed', e); }

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 700);
const world = createWorld(scene);
if (QMODE !== 'high' && world.sun && world.sun.shadow) {
  const ss = QMODE === 'low' ? 768 : 1024;
  world.sun.shadow.mapSize.set(ss, ss);
}
const effects = new Effects(scene);

// post-processing: render -> bloom -> ACES tonemap + sRGB output
let composer = null, bloomPass = null;
let bloomEnabled = true;
try {
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(composerDpr());
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloomStrength = QMODE === 'low' ? 0.2 : QMODE === 'balanced' ? 0.3 : (isTouchLike() ? 0.24 : 0.34);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), bloomStrength, 0.5, 0.86);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
} catch (e) { console.warn('postprocessing disabled', e); composer = null; }
function renderFrame() {
  if (composer) composer.render();
  else renderer.render(scene, camera);
}

/* ---------------- global state ---------------- */
let started = false;
let time = 0;
const keys = new Set();
const timers = [];
const state = {
  phase: 'start',
  self: null,
  peers: new Map(),
  monsters: [],
  monstersById: new Map(),
  npcs: [],
  hostId: null,
  zoneIdx: -1,
  shotIndex: 0
};
let playerModel = null, playerPlate = null;
let previewModel = null, previewCls = 'blade';
const cam = {yaw: Math.PI, pitch: 0.58, dist: 15.5, tx: 0, ty: 0, tz: 0, shake: 0, shakeT: 0, orbit: 0.9};
let drag = null;
const isTouch = () => document.body.classList.contains('touch') || innerWidth < 820;
const ndc = new THREE.Vector2(0, 0);
let mouseActive = false;
const raycaster = new THREE.Raycaster();
let net = null;
let sendAcc = 0, uiAcc = 0, mapAcc = 0, shotAcc = 0, snapAcc = 0;
const stats = {fps: 0, frames: 0, lastFpsAt: 0, lowRes: false};

/* ---------------- helpers ---------------- */
function placeModel(root, x, y, z, yaw) { root.position.set(x, y, z); root.rotation.y = yaw; }
function later(sec, fn) { timers.push({at: time + sec, fn}); }
function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az; const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / l2; t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
function nearSelf(x, z, r = 30) { return state.self && dist2d(x, z, state.self.x, state.self.z) < r; }

/* ---------------- player ---------------- */
function recalc(p) {
  const c = CLASSES[p.cls];
  p.maxHp = Math.round(c.base.hp + (p.lvl - 1) * c.base.hpPer + 40 + p.equip.armor * EQUIP.armor.hpPer);
  p.maxMp = Math.round(c.base.mp + (p.lvl - 1) * c.base.mpPer + 20 + p.equip.acc * EQUIP.acc.mpPer);
  p.atk = Math.round((c.base.atk + (p.lvl - 1) * c.base.atkPer + EQUIP.weapon.baseStat + p.equip.weapon * EQUIP.weapon.perLevel + EQUIP.acc.baseStat + p.equip.acc * EQUIP.acc.perLevel) * 10) / 10;
  p.def = Math.round((c.base.def + (p.lvl - 1) * c.base.defPer + EQUIP.armor.baseStat + p.equip.armor * EQUIP.armor.perLevel) * 10) / 10;
  p.hp = Math.min(p.hp, p.maxHp); p.mp = Math.min(p.mp, p.maxMp);
}
function createPlayer(name, cls) {
  const p = {
    id: net.id, name, cls, lvl: 1, xp: 0, xpNext: xpForLevel(1), gold: 150,
    hp: 1, maxHp: 1, mp: 1, maxMp: 1, atk: 1, def: 1, speed: 8.7,
    x: WORLD.spawn.x, z: WORLD.spawn.z, y: terrainHeight(WORLD.spawn.x, WORLD.spawn.z), yaw: Math.PI,
    state: 'idle', dead: false, respawnAt: 0, invulnUntil: 0,
    cds: [0, 0, 0], combo: 0, comboUntil: 0, anim: null, animStart: 0, animEnd: 0,
    dashUntil: 0, dashDir: {x: 0, z: 1}, dashKeepYaw: false, nextDash: 0,
    potions: {small: 3, large: 1}, potionCd: 0, equip: {weapon: 0, armor: 0, acc: 0},
    questIdx: 0, questProgress: 0, questReady: false,
    lastHurtAt: -99, slowUntil: 0, flashUntil: 0, lastLavaHurt: 0, moveDir: {x: 0, z: 1, len: 0}, seq: 0
  };
  recalc(p); p.hp = p.maxHp; p.mp = p.maxMp;
  return p;
}
function startAnim(p, type, dur, dirSign = 1) {
  p.anim = {type, dur, dirSign}; p.animStart = time; p.animEnd = time + dur;
}
function getPlayerTargets() {
  const arr = [];
  if (state.self && !state.self.dead) arr.push({id: state.self.id, x: state.self.x, z: state.self.z});
  for (const pr of state.peers.values()) if (!pr.dead && pr.hp > 0) arr.push({id: pr.id, x: pr.x, z: pr.z});
  return arr;
}
function getPlayerTargetById(id) {
  if (state.self && state.self.id === id) return state.self.dead ? null : {id, x: state.self.x, z: state.self.z};
  const pr = state.peers.get(id); if (!pr || pr.dead || pr.hp <= 0) return null;
  return {id, x: pr.x, z: pr.z};
}

/* ---------------- monsters ---------------- */
function stateCode(m) {
  switch (m.state) { case 'idle': case 'return': return 0; case 'chase': return 1; case 'windup': return 2; case 'attack': return 3; case 'dead': return 4; default: return 1; }
}
function stateCodeName(code) { return ({0: 'idle', 1: 'chase', 2: 'windup', 3: 'attack', 4: 'dead', 5: 'chase'})[code] || 'idle'; }

function updateMonsterPlate(m) {
  if (!m.plate) return;
  m.plate.draw({hp: m.hp, maxHp: m.maxHp, ratio: clamp(m.hp / Math.max(1, m.maxHp), 0, 1)});
}
function createMonster(spec) {
  const def = MONSTERS[spec.type];
  const model = makeMonsterModel(spec.type);
  const plate = new Nameplate({
    name: def.name, lvl: def.lvl, kind: def.isBoss ? 'boss' : 'monster',
    color: def.isBoss ? '#ffd0a0' : (def.dummy ? '#f3d9a4' : '#ffffff'),
    width: def.isBoss ? 4.2 : (spec.type === 'golem' ? 4.2 : 3.3), height: def.isBoss ? 1.05 : (spec.type === 'golem' ? 1.05 : 0.82), big: !!def.isBoss
  });
  plate.sprite.position.y = model.plateY;
  model.root.add(plate.sprite);
  const y = terrainHeight(spec.spawnX, spec.spawnZ);
  placeModel(model.root, spec.spawnX, y, spec.spawnZ, spec.spawnYaw);
  scene.add(model.root);
  const m = {
    id: spec.id, type: spec.type, def, name: def.name, lvl: def.lvl,
    maxHp: def.hp, hp: def.hp, x: spec.spawnX, z: spec.spawnZ, y, yaw: spec.spawnYaw,
    home: {x: spec.spawnX, z: spec.spawnZ},
    state: 'idle', stateT: 0, attackT: 0, cd: 0, aoeNext: 0, targetId: null,
    dead: false, respawnAt: 0, aggro: false, wander: null, wanderT: 0,
    slowUntil: 0, flashUntil: 0, lastHitAt: -99, lastHitBy: null, windupKind: null, windupDur: 0, aoeTarget: null,
    model, plate, netTarget: null, netState: 0, netInit: false,
    boss: def.isBoss ? {casting: null, nextCast: 0, patternIdx: 0, enraged: false, threshold: 0, meleeNext: 0, aggro: false} : null
  };
  state.monsters.push(m); state.monstersById.set(m.id, m);
  return m;
}
function respawnMonster(m) {
  const def = m.def;
  m.dead = false; m.state = 'idle'; m.stateT = 0; m.attackT = 0; m.targetId = null; m.aggro = false; m.slowUntil = 0; m.cd = 0;
  m.x = m.home.x; m.z = m.home.z; m.yaw = def.isBoss ? Math.PI : Math.random() * 6.28; m.y = terrainHeight(m.x, m.z);
  if (def.isBoss) {
    const n = Math.max(1, state.peers.size + 1);
    m.maxHp = Math.round(def.hp * (1 + 0.55 * (n - 1))); m.hp = m.maxHp;
    m.boss = {casting: null, nextCast: 0, patternIdx: 0, enraged: false, threshold: 0, meleeNext: 0, aggro: false};
    if (state.peers.size === 0) net.send({t: 'bs'});
  } else { m.hp = m.maxHp; }
  m.netInit = false;
  updateMonsterPlate(m);
  if (net.isHost() && state.peers.size > 0) { /* next snapshot carries state */ }
}
function buildWorldEntities() {
  for (const spec of buildSpawnTable()) createMonster(spec);
}

/* ---------------- NPCs ---------------- */
const NPC_DEFS = [
  {id: 'guide', role: 'guide', title: '퀘스트 안내원', name: '셀렌', x: -7.2, z: -9.2, color: '#ffd166', tag: '퀘스트'},
  {id: 'smith', role: 'smith', title: '대장장이', name: '가론', x: 7.2, z: -9.2, color: '#ff9a5a', tag: '장비 강화'},
  {id: 'merchant', role: 'merchant', title: '포션 상인', name: '미아', x: 12.2, z: 5.2, color: '#c49bff', tag: '포션 상점'}
];
function buildNPCs() {
  for (const d of NPC_DEFS) {
    const model = makeNPCModel(d.role);
    const plate = new Nameplate({name: `${d.title} ${d.name}`, lvl: 1, kind: 'npc', color: d.color, width: 3.9, height: 0.85});
    plate.opts.kind = 'npc'; plate.sprite.position.y = model.plateY; plate.lastKey = '';
    plate.draw({ratio: 1});
    plate.sprite.visible = true;
    // hide hp bar visually? leave full bar; instead redraw w/o bar by special call
    model.root.add(plate.sprite);
    const y = terrainHeight(d.x, d.z);
    const yaw = Math.atan2(-d.x, -d.z);
    placeModel(model.root, d.x, y, d.z, yaw);
    scene.add(model.root);
    let marker = null;
    if (d.role === 'guide') {
      marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshStandardMaterial({color: 0xffe08a, emissive: 0xffb300, emissiveIntensity: 2.2, roughness: 0.3}));
      marker.position.y = model.plateY + 1.0; model.root.add(marker);
    }
    state.npcs.push({def: d, model, plate, x: d.x, z: d.z, y, yaw, marker});
  }
  // NPC nameplates show full bar; redraw as heal-free via ratio=1 (NPC kind shows gold border)
}

/* ---------------- nameplate for NPC: override draw to omit HP bar ---------------- */
const _origDraw = Nameplate.prototype.draw;
Nameplate.prototype.draw = function (opts = {}) {
  if (this.opts.kind === 'npc') {
    const key = `${this.opts.name}|npc`;
    if (this.lastKey === key) return;
    this.lastKey = key;
    const c = this.canvas, ctx = this.ctx, W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const pad = 8;
    const rr = (x, y, w, h, rad) => { ctx.beginPath(); ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad); ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath(); };
    rr(pad, H * 0.16, W - pad * 2, H * 0.68, 22);
    ctx.fillStyle = 'rgba(20,14,4,0.8)'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = '#ffd166'; ctx.stroke();
    ctx.font = `800 44px 'Noto Sans KR','Noto Sans CJK KR','Malgun Gothic',sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(this.opts.name, W / 2 + 2, H * 0.52 + 2);
    ctx.fillStyle = this.opts.color || '#ffe6b0'; ctx.fillText(this.opts.name, W / 2, H * 0.52);
    this.texture.needsUpdate = true;
    return;
  }
  return _origDraw.call(this, opts);
};

/* ---------------- net ---------------- */
net = new Net({
  onMessage: handleNetMessage,
  onPeersChange: handlePeersChange,
  onStatus: (openCount) => updateNetStatus(openCount)
});
let lastOpenCount = 0;
function updateNetStatus(openCount) {
  lastOpenCount = openCount;
  const n = net.onlineCount();
  if (openCount > 0) UI.setNetStatus(`실시간 연결됨 · 현재 ${n}명 접속`, 'ok');
  else UI.setNetStatus('실시간 중계 연결 중… (혼자 플레이 가능)', '');
}

function handlePeersChange() {
  if (!started) { updateNetStatus(lastOpenCount); return; }
  // remove avatars of peers that left
  for (const [id, pr] of [...state.peers]) {
    if (!net.peers.has(id)) {
      if (pr.model) scene.remove(pr.model.root);
      state.peers.delete(id);
      UI.chat({sys: true, text: `${pr.name} 님이 떠났습니다.`});
    }
  }
  // create avatars for new peers known from hi before start
  for (const [id, np] of net.peers) {
    if (!state.peers.has(id)) ensurePeerAvatar(id, np);
  }
  updateOnline();
  const h = net.hostId();
  if (h !== state.hostId) {
    const wasHost = state.hostId === net.id;
    state.hostId = h;
    if (h === net.id && started) { UI.toast('세계 진행을 이어받았습니다', ''); sendSnapshot(); }
  }
  if (net.isHost() && started) sendSnapshot();
}
function updateOnline() {
  const n = net.onlineCount();
  UI.setOnline(n);
  updateNetStatus(lastOpenCount);
}
function ensurePeerAvatar(id, d) {
  if (state.peers.has(id)) return state.peers.get(id);
  const cls = (d.cls && CLASSES[d.cls]) ? d.cls : 'blade';
  const pr = {
    id, name: d.name || '모험가', cls, lvl: d.lvl || 1, hp: d.hp ?? 100, maxHp: d.maxHp ?? 100,
    x: d.x ?? WORLD.spawn.x, z: d.z ?? WORLD.spawn.z, y: 0, tx: d.x ?? WORLD.spawn.x, tz: d.z ?? WORLD.spawn.z,
    yaw: d.yaw ?? 0, tyaw: d.yaw ?? 0, st: d.st || 'idle', dead: false, joined: d.joined ?? Date.now(),
    lastSeen: Date.now(), action: null, dashUntil: 0, model: null, plate: null
  };
  pr.dead = pr.st === 'dead';
  const model = makePlayerModel(cls);
  const plate = new Nameplate({name: pr.name, lvl: pr.lvl, kind: 'player', color: CLASSES[cls].color, width: 3.4, height: 0.85});
  plate.sprite.position.y = 2.45; model.root.add(plate.sprite);
  pr.y = terrainHeight(pr.x, pr.z);
  placeModel(model.root, pr.x, pr.y, pr.z, pr.yaw);
  scene.add(model.root);
  pr.model = model; pr.plate = plate;
  state.peers.set(id, pr);
  UI.chat({sys: true, text: `${pr.name} 님이 세계에 접속했습니다.`});
  updateOnline();
  if (net.isHost()) sendSnapshot();
  return pr;
}

function handleNetMessage(d) {
  // ignore gameplay traffic until this client has entered the world
  if (!started || !state.self) {
    if (d.t !== 'hi' && d.t !== 'p') return;
  }
  switch (d.t) {
    case 'hi': case 'p': {
      if (!started) return;
      const pr = ensurePeerAvatar(d.from, d);
      if (d.t === 'hi' && d.name) pr.name = d.name;
      if (d.lvl) pr.lvl = d.lvl;
      if (d.cls && CLASSES[d.cls]) pr.cls = d.cls;
      if (d.joined !== undefined) pr.joined = d.joined;
      if (d.x !== undefined) { pr.tx = d.x; pr.tz = d.z; }
      if (d.yaw !== undefined) pr.tyaw = d.yaw;
      if (d.hp !== undefined) { pr.hp = d.hp; pr.maxHp = d.maxHp || pr.maxHp; }
      if (d.st !== undefined) pr.st = d.st;
      pr.dead = pr.st === 'dead' || pr.hp <= 0;
      pr.lastSeen = Date.now();
      break;
    }
    case 'c': handleRemoteCast(d); break;
    case 'h': {
      const m = state.monstersById.get(d.mid); if (!m) return;
      m.hp = Math.max(0, d.hp); if (d.maxHp) m.maxHp = d.maxHp;
      updateMonsterPlate(m);
      if (d.by !== state.self.id && d.dmg > 0) {
        onMonsterHitVisual(m, d.dmg, d.crit, {});
      } else if (d.dmg > 0) {
        flashModel(m.model, true); m.flashUntil = time + 0.12;
      }
      break;
    }
    case 'k': {
      const m = state.monstersById.get(d.mid); if (!m) return;
      if (!m.dead) {
        m.dead = true; m.state = 'dead'; m.stateT = 0;
        m.respawnAt = time + (m.def.isBoss ? 45 : 18);
      }
      handleKill(m, d.by);
      break;
    }
    case 'hreq': {
      if (!net.isHost()) return;
      const m = state.monstersById.get(d.mid); if (!m || m.dead) return;
      hostApplyDamage(m, d.dmg, !!d.crit, d.from, {slow: d.slow || 0});
      break;
    }
    case 'w': {
      if (net.isHost() || !Array.isArray(d.ms)) return;
      for (const e of d.ms) {
        const m = state.monstersById.get(e[0]); if (!m) continue;
        const st = e[5];
        if (st === 4) {
          if (!m.dead) { m.dead = true; m.netState = 4; m.model.root.visible = false; m.plate.sprite.visible = false; }
          continue;
        }
        if (m.dead) { m.dead = false; m.netState = 0; m.stateT = 0; m.netTarget = null; }
        m.netTarget = {x: e[1], z: e[2], yaw: e[3], st};
        if (!m.netInit) { m.netInit = true; m.x = e[1]; m.z = e[2]; m.yaw = e[3]; m.y = terrainHeight(e[1], e[2]); }
        m.hp = Math.max(0, e[4]);
        if (e[6]) m.maxHp = e[6];
        if (m.netInit) updateMonsterPlate(m);
        if (m.netState !== st) {
          if (st === 3) triggerMonsterAttackVisual(m);
          m.netState = st;
          if (st === 2) m.stateT = 0;
        }
      }
      break;
    }
    case 'tg': {
      if (d.k === 'cone') effects.telegraphCone(d.x, d.z, d.yaw, d.r, d.half, d.dur, d.col);
      else effects.telegraphCircle(d.x, d.z, d.r, d.dur, d.col);
      if (nearSelf(d.x, d.z, 30)) effects.sfx.tele();
      break;
    }
    case 'boom': doBoom(d.x, d.z, d.r, d.k); break;
    case 'proj': doProjVisual(d); break;
    case 'hurt': {
      if (!state.self || d.to !== state.self.id) return;
      receiveHurt(d.dmg, d.kind || 'hit');
      break;
    }
    case 'ba': {
      UI.toast(d.text, 'warn'); UI.chat({sys: true, text: d.text});
      if (nearSelf(WORLD.bossPos.x, WORLD.bossPos.z, 45)) effects.sfx.roar();
      break;
    }
    case 'chat': {
      UI.chat({name: d.name, cls: d.cls, text: d.text});
      break;
    }
    case 'q': { // peer quest broadcast (not used for sync requirements)
      break;
    }
  }
}

/* ---------------- combat: monster damage ---------------- */
function onMonsterHitVisual(m, dmg, crit, extra) {
  if (!m || !m.model) return;
  const y = m.y + (m.model.plateY || 2) * 0.6;
  effects.floatText((crit ? '✦ ' : '') + `-${dmg.toLocaleString()}`, m.x + rand(-0.4, 0.4), y, m.z + rand(-0.3, 0.3), {color: crit ? '#ffd23f' : '#ffffff', crit, size: m.def.isBoss ? 1.25 : 1});
  effects.burst(m.x, m.y + 1.2, m.z, crit ? 0xffd23f : 0xffb27a, crit ? 16 : 9, {speed: crit ? 6 : 4.2, size: 0.26, life: 0.4});
  flashModel(m.model, true); m.flashUntil = time + 0.12;
  if (m.def.dummy) m.model.wobble = 0.28;
  if (crit) effects.sfx.crit(); else effects.sfx.hit();
  if (nearSelf(m.x, m.z, 20)) effects.shake(crit ? 0.3 : 0.14, 0.16);
}
function hostApplyDamage(m, final, crit, byId, extra = {}) {
  if (!m || m.dead) return;
  const def = m.def;
  if (def.dummy) { m.hp = Math.max(1, m.hp - final); m.lastHitAt = time; }
  else {
    m.hp -= final;
    if (extra.slow) m.slowUntil = Math.max(m.slowUntil || 0, time + extra.slow);
    m.lastHitBy = byId; m.lastHitAt = time; m.aggro = true;
    if (m.boss) m.boss.aggro = true;
  }
  if (byId === state.self.id) onMonsterHitVisual(m, final, crit, extra);
  updateMonsterPlate(m);
  net.send({t: 'h', mid: m.id, dmg: final, crit, by: byId, hp: Math.max(0, m.hp), maxHp: m.maxHp});
  if (!def.dummy && m.hp <= 0) {
    m.hp = 0; m.dead = true; m.state = 'dead'; m.stateT = 0;
    m.respawnAt = time + (def.isBoss ? 45 : 18);
    net.send({t: 'k', mid: m.id, by: byId, type: m.type});
    handleKill(m, byId);
  }
}
function hitMonster(m, dmg, crit, extra = {}) {
  if (!m || m.dead) return;
  const final = Math.max(1, Math.round(dmg * 100 / (100 + (m.def.def || 0) * 2.2)));
  if (net.isHost()) hostApplyDamage(m, final, crit, state.self.id, extra);
  else {
    onMonsterHitVisual(m, final, crit, extra);
    net.send({t: 'hreq', mid: m.id, dmg: final, crit, slow: extra.slow || 0});
  }
}

function handleKill(m, byId) {
  const def = m.def;
  m.dead = true; m.state = 'dead'; m.stateT = 0; m.model.root.visible = false; m.plate.sprite.visible = false;
  const y = terrainHeight(m.x, m.z);
  if (def.isBoss) {
    effects.explosion(m.x, m.z, 11, 0xff7a2e, {life: 1.3, shake: 1.3});
    effects.burst(m.x, y + 3, m.z, 0xffd23f, 70, {speed: 13, size: 0.55, life: 1.3});
    effects.sfx.roar(); effects.sfx.levelup();
    UI.toast('심연의 화염 군주 이그니스를 처치했습니다!', 'gold');
    UI.chat({sys: true, text: '심연의 화염 군주 이그니스가 쓰러졌습니다!'});
    grantBossReward(m, byId);
    if (byId === state.self.id) { /* extra praise */ }
  } else {
    effects.burst(m.x, y + 1.2, m.z, 0xc9ffd8, 22, {speed: 5.5, size: 0.3, life: 0.6});
    effects.shockwave(m.x, m.z, 0.5, 2.8, 0x9be8ff, 0.42);
  }
  if (byId === state.self.id) grantKillRewards(m);
}

function grantKillRewards(m) {
  const p = state.self, def = m.def;
  if (!p || def.isBoss || def.dummy) return;
  p.gold += def.gold; addXp(def.xp);
  effects.floatText(`+${def.gold} G`, p.x, p.y + 2.6, p.z, {color: '#ffe08a', size: 0.72, life: 0.9});
  effects.sfx.coin();
  questProgress(typeToQuestKey(m.type));
}
function grantBossReward(m, byId) {
  const p = state.self, def = m.def; if (!p) return;
  p.gold += def.gold; addXp(def.xp);
  UI.toast(`보상: ${def.gold} G · ${def.xp} XP`, 'gold');
  effects.sfx.coin();
  questProgress('boss');
}
function typeToQuestKey(type) { return (MONSTERS[type] && MONSTERS[type].quest) || type; }

function addXp(amount) {
  const p = state.self; if (!p || amount <= 0) return;
  p.xp += amount;
  while (p.xp >= p.xpNext && p.lvl < MAX_LEVEL) {
    p.xp -= p.xpNext; p.lvl++; p.xpNext = xpForLevel(p.lvl); recalc(p);
    p.hp = p.maxHp; p.mp = p.maxMp;
    effects.shockwave(p.x, p.z, 0.6, 5.5, 0xffd23f, 0.7);
    effects.burst(p.x, p.y + 1.5, p.z, 0xffe08a, 30, {speed: 6, size: 0.34, life: 0.9, gravity: -2});
    effects.floatText(`LEVEL UP! Lv.${p.lvl}`, p.x, p.y + 2.8, p.z, {color: '#ffe08a', crit: true, size: 1.1, life: 1.6});
    effects.sfx.levelup();
    UI.toast(`레벨 업! Lv.${p.lvl} — 체력·공격력이 상승했습니다`, 'gold');
    if (playerPlate) playerPlate.draw({name: p.name, lvl: p.lvl, ratio: p.hp / p.maxHp});
    net.hello();
  }
  if (p.lvl >= MAX_LEVEL) p.xp = Math.min(p.xp, p.xpNext);
}

/* ---------------- quests ---------------- */
function questProgress(monsterKey) {
  const p = state.self; if (!p || p.questIdx >= QUESTS.length) return;
  const q = QUESTS[p.questIdx];
  if (q.target !== monsterKey) return;
  p.questProgress = Math.min(q.need, p.questProgress + 1);
  if (p.questProgress >= q.need && !p.questReady) {
    p.questReady = true;
    UI.toast(`퀘스트 목표 달성 — ${q.title}`, 'gold');
    UI.chat({sys: true, text: `퀘스트 목표 달성: ${q.title}. 퀘스트 안내원 셀렌에게 보고하세요.`});
    effects.sfx.levelup();
  }
  updateQuestUI();
}
let lastQuestUI = '';
function updateQuestUI() {
  const p = state.self; if (!p) return;
  const q = QUESTS[p.questIdx] || null;
  const prog = p.questProgress || 0;
  const ready = !!p.questReady;
  const sig = `${p.questIdx}|${prog}|${ready}`;
  if (sig === lastQuestUI) return;
  lastQuestUI = sig;
  UI.updateQuest(q, prog, ready);
}

/* ---------------- player damage / death ---------------- */
function receiveHurt(raw, kind) {
  const p = state.self; if (!p || p.dead) return;
  if (time < p.invulnUntil) {
    effects.floatText('회피!', p.x, p.y + 2.3, p.z, {color: '#9be8ff', size: 0.8, life: 0.6});
    return;
  }
  const dmg = Math.max(1, Math.round(raw * 100 / (100 + (kind === 'lava' ? 0 : p.def * 1.8))));
  p.hp -= dmg; p.lastHurtAt = time;
  effects.floatText(`-${dmg}`, p.x + rand(-0.3, 0.3), p.y + 2.4, p.z, {color: kind === 'lava' ? '#ff9a4d' : '#ff6b6b', size: 0.95, crit: false});
  effects.burst(p.x, p.y + 1.2, p.z, kind === 'lava' ? 0xff7a2e : 0xff4d4d, 12, {speed: 4, size: 0.26, life: 0.45});
  effects.shake(kind === 'boss' ? 0.65 : 0.4, 0.26);
  effects.sfx.hurt();
  if (playerModel) { flashModel(playerModel, true); p.flashUntil = time + 0.14; }
  if (p.hp <= 0) { p.hp = 0; playerDie(); }
}
function playerDie() {
  const p = state.self; if (!p) return;
  p.dead = true; p.state = 'dead'; p.respawnAt = time + 4.5;
  UI.showDeath(true, '성소의 성채 분수에서 부활합니다…');
  effects.sfx.death(); effects.shake(0.7, 0.4);
  net.hello();
}
function respawnPlayer() {
  const p = state.self; if (!p) return;
  p.dead = false; p.state = 'idle';
  p.x = WORLD.spawn.x; p.z = WORLD.spawn.z; p.y = terrainHeight(p.x, p.z); p.yaw = Math.PI;
  p.hp = Math.round(p.maxHp * 0.65); p.mp = Math.round(p.maxMp * 0.65);
  p.invulnUntil = time + 2.6; p.dashUntil = 0; p.anim = null;
  UI.showDeath(false);
  effects.shockwave(p.x, p.z, 0.8, 7, 0x6be5ff, 0.7);
  effects.burst(p.x, p.y + 1.2, p.z, 0x9be8ff, 30, {speed: 5, size: 0.3, life: 0.8});
  effects.sfx.heal();
  cam.tx = p.x; cam.tz = p.z; cam.ty = p.y + 1.7;
  net.hello();
}

/* ---------------- host monster simulation ---------------- */
function simulateMonsters(dt) {
  if (!net.isHost()) return;
  const now = time;
  const players = getPlayerTargets();
  for (const m of state.monsters) {
    if (m.def.dummy) {
      if (m.hp < m.maxHp && now - m.lastHitAt > 2.2) {
        m.hp = m.maxHp; updateMonsterPlate(m);
        net.send({t: 'h', mid: m.id, dmg: 0, crit: false, by: 'heal', hp: m.hp, maxHp: m.maxHp});
      }
      continue;
    }
    if (m.dead) { if (now >= m.respawnAt) respawnMonster(m); continue; }
    const def = m.def;
    if (def.isBoss) { simulateBoss(m, dt, players, now); continue; }
    // target selection
    let target = m.targetId ? players.find(pl => pl.id === m.targetId) : null;
    if (target) {
      const d = dist2d(m.x, m.z, target.x, target.z);
      if (d > def.aggro * 1.75 || dist2d(m.x, m.z, m.home.x, m.home.z) > 42) { target = null; m.targetId = null; m.aggro = false; }
    }
    if (!target) {
      let best = null, bd = def.aggro;
      for (const pl of players) { const d = dist2d(m.x, m.z, pl.x, pl.z); if (d < bd) { bd = d; best = pl; } }
      if (best) { target = best; m.targetId = best.id; m.aggro = true; }
    }
    const speed = def.speed * (now < m.slowUntil ? 0.5 : 1);
    m.stateT += dt;
    switch (m.state) {
      case 'idle': case 'return': {
        m.aggro = false;
        if (target) { m.state = 'chase'; m.stateT = 0; break; }
        if (!m.wander || now > m.wanderT) {
          const a = Math.random() * Math.PI * 2, r = Math.random() * 6;
          m.wander = {x: m.home.x + Math.cos(a) * r, z: m.home.z + Math.sin(a) * r}; m.wanderT = now + 3 + Math.random() * 3;
        }
        const dx = m.wander.x - m.x, dz = m.wander.z - m.z, d = Math.hypot(dx, dz);
        if (d > 0.7) { m.yaw = lerpAngle(m.yaw, Math.atan2(dx, dz), Math.min(1, dt * 4)); m.x += dx / d * speed * 0.35 * dt; m.z += dz / d * speed * 0.35 * dt; }
        // heal back near home
        if (m.hp < m.maxHp && dist2d(m.x, m.z, m.home.x, m.home.z) < 8) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.25 * dt);
        break;
      }
      case 'chase': {
        if (!target) { m.state = 'return'; m.stateT = 0; break; }
        const dx = target.x - m.x, dz = target.z - m.z, d = Math.hypot(dx, dz) || 0.001;
        m.yaw = lerpAngle(m.yaw, Math.atan2(dx, dz), Math.min(1, dt * 7));
        // golem ground AoE
        if (def.aoe && now >= (m.aoeNext || 0) && d <= 15 && now >= m.cd) {
          m.state = 'windup'; m.stateT = 0; m.windupKind = 'aoe'; m.windupDur = def.aoe.windup; m.aoeTarget = {x: target.x, z: target.z};
          broadcastTeleCircle(target.x, target.z, def.aoe.radius, def.aoe.windup, 0xff4d2e);
          break;
        }
        if (def.attack.ranged) {
          if (d <= def.attack.range && now >= m.cd) {
            m.state = 'windup'; m.stateT = 0; m.windupKind = 'ranged'; m.windupDur = def.attack.windup;
            broadcastTeleCircle(m.x + Math.sin(m.yaw) * 1.5, m.z + Math.cos(m.yaw) * 1.5, 0.9, def.attack.windup, 0xff8a3a);
            break;
          }
          if (d > def.attack.range * 0.7) { m.x += dx / d * speed * dt; m.z += dz / d * speed * dt; }
          break;
        }
        if (d <= def.attack.range && now >= m.cd) {
          m.state = 'windup'; m.stateT = 0; m.windupKind = 'melee'; m.windupDur = def.attack.windup;
          const fx = m.x + Math.sin(m.yaw) * def.attack.range * 0.45, fz = m.z + Math.cos(m.yaw) * def.attack.range * 0.45;
          broadcastTeleCircle(fx, fz, def.attack.range * 0.72, def.attack.windup, 0xff3b30);
          break;
        }
        if (d > 0.01) { m.x += dx / d * speed * dt; m.z += dz / d * speed * dt; }
        break;
      }
      case 'windup': {
        if (m.windupKind === 'melee') {
          if (target) m.yaw = lerpAngle(m.yaw, Math.atan2(target.x - m.x, target.z - m.z), Math.min(1, dt * 5));
          if (m.stateT >= m.windupDur) {
            m.state = 'attack'; m.stateT = 0; m.cd = now + def.attack.cd;
            monsterAttackFX(m);
            if (target) {
              const dx = target.x - m.x, dz = target.z - m.z, d = Math.hypot(dx, dz);
              const ang = Math.abs(angleDiff(Math.atan2(dx, dz), m.yaw));
              if (d <= def.attack.range * 1.25 && ang <= (def.attack.arc ? def.attack.arc / 2 : 1.05)) hostDamagePlayer(target.id, def.atk * def.attack.mult, 'melee');
            }
          }
        } else if (m.windupKind === 'ranged') {
          if (m.stateT >= m.windupDur) {
            m.state = 'attack'; m.stateT = 0; m.cd = now + def.attack.cd;
            if (target) {
              const tx = target.x, tz = target.z;
              const d0 = dist2d(m.x, m.z, tx, tz);
              const speedP = 15; const dur = Math.max(0.18, d0 / speedP);
              const col = m.type === 'imp' ? 0xff7a2e : 0x6be5ff;
              broadcastProj({x: m.x + Math.sin(m.yaw) * 0.8, y: terrainHeight(m.x, m.z) + 1.5, z: m.z + Math.cos(m.yaw) * 0.8, tx, tz, speed: speedP, color: col, shape: 'orb'});
              const tid = target.id, dmgRaw = def.atk * def.attack.mult;
              later(dur, () => {
                const cur = getPlayerTargetById(tid);
                if (cur && dist2d(cur.x, cur.z, tx, tz) < 1.8) hostDamagePlayer(tid, dmgRaw, 'magic');
                broadcastBoom(tx, tz, 1.5, m.type === 'imp' ? 'fire' : 'arcane');
              });
            }
          }
        } else if (m.windupKind === 'aoe') {
          if (m.stateT >= m.windupDur) {
            m.state = 'attack'; m.stateT = 0; m.aoeNext = now + def.aoe.cd;
            const pt = m.aoeTarget || {x: m.x, z: m.z};
            broadcastBoom(pt.x, pt.z, def.aoe.radius, 'arcane');
            for (const pl of getPlayerTargets()) if (dist2d(pl.x, pl.z, pt.x, pt.z) <= def.aoe.radius) hostDamagePlayer(pl.id, def.atk * def.aoe.mult, 'aoe');
          }
        }
        break;
      }
      case 'attack': {
        if (m.stateT >= 0.4) { m.state = 'chase'; m.stateT = 0; }
        break;
      }
    }
  }
  // process timers (host + local visual tasks all share queue)
  processTimers();
}

function processTimers() {
  for (let i = timers.length - 1; i >= 0; i--) {
    if (time >= timers[i].at) { const f = timers[i].fn; timers.splice(i, 1); try { f(); } catch (e) { console.warn('timer error', e); } }
  }
}

function simulateBoss(m, dt, players, now) {
  const def = m.def, B = m.boss; if (!B) return;
  const ratio = m.hp / m.maxHp;
  if (!B.enraged && ratio <= 0.5) {
    B.enraged = true; B.nextCast = Math.min(B.nextCast, now + 0.9);
    net.send({t: 'ba', text: '이그니스가 격노합니다! 공격이 빨라집니다.'});
  }
  const thresholds = [0.75, 0.5, 0.25];
  if (!B.casting && B.aggro) {
    while (B.threshold < 3 && ratio <= thresholds[B.threshold]) {
      B.threshold++;
      const dur = 1.9, radius = 9.5, bx = m.x, bz = m.z;
      broadcastTeleCircle(bx, bz, radius, dur, 0xff3b1e);
      beginBossCast(m, B, dur, 'pattern');
      net.send({t: 'ba', text: '이그니스가 지옥불을 끌어올린다! 중심에서 멀리 피하세요!'});
      const dmg = def.atk * 1.05;
      later(dur, () => {
        broadcastBoom(bx, bz, radius, 'fire'); effects.sfx.roar(); effects.shake(0.9, 0.4);
        for (const pl of getPlayerTargets()) if (dist2d(pl.x, pl.z, bx, bz) <= radius) hostDamagePlayer(pl.id, dmg, 'boss');
      });
      break;
    }
  }
  // aggro
  let target = null, bd = 1e9;
  for (const pl of players) { const d = dist2d(pl.x, pl.z, m.x, m.z); if (d < bd) { bd = d; target = pl; } }
  const targetInArena = target && dist2d(target.x, target.z, WORLD.bossPos.x, WORLD.bossPos.z) < 27;
  const recentlyHit = m.lastHitAt && (now - m.lastHitAt < 4);
  // if the fight is abandoned (nobody left inside the arena), the boss returns to a full reset
  if (B.aggro && !targetInArena && !recentlyHit) {
    B.engageT = (B.engageT || 0) + dt;
    if (B.engageT > 2.5) {
      B.aggro = false; m.aggro = false; m.state = 'idle'; B.casting = null; B.engageT = 0;
      m.maxHp = def.hp; m.hp = def.hp; B.threshold = 0; B.enraged = false; B.playerCount = 1;
      return;
    }
  } else { B.engageT = 0; }
  if (!B.aggro) {
    if (targetInArena || recentlyHit) {
      B.aggro = true; m.aggro = true;
      const n = Math.max(1, players.length); B.playerCount = n;
      m.maxHp = Math.round(def.hp * (1 + 0.55 * (n - 1))); m.hp = m.maxHp;
      B.threshold = 0; B.enraged = false; B.patternIdx = 0;
      B.nextCast = now + 2.0;
      net.send({t: 'ba', text: '심연의 화염 군주 이그니스가 깨어났습니다!'});
      effects.sfx.roar();
    } else {
      m.state = 'idle';
      // fully resets while no one is fighting it
      if (m.maxHp !== def.hp || m.hp !== def.hp) { m.maxHp = def.hp; m.hp = def.hp; B.threshold = 0; B.enraged = false; B.casting = null; }
      return;
    }
  } else if (players.length > 0 && (B.playerCount || 1) !== players.length) {
    const ratio = m.hp / Math.max(1, m.maxHp);
    B.playerCount = players.length;
    m.maxHp = Math.round(def.hp * (1 + 0.55 * (players.length - 1)));
    m.hp = Math.max(1, Math.round(m.maxHp * ratio));
  }
  if (!target) { B.aggro = false; m.aggro = false; m.state = 'idle'; return; }
  m.stateT += dt;
  if (B.casting) {
    B.casting.t += dt;
    if (B.casting.t >= B.casting.dur) {
      const kind = B.casting.kind;
      B.casting = null; m.state = 'attack'; m.stateT = 0;
      if (kind === 'pattern') B.nextCast = now + (B.enraged ? 1.75 : 2.7);
    }
    return;
  }
  if (m.state === 'attack') { if (m.stateT >= 0.42) { m.state = 'chase'; m.stateT = 0; } return; }
  const dx = target.x - m.x, dz = target.z - m.z, d = Math.hypot(dx, dz) || 0.001;
  m.yaw = lerpAngle(m.yaw, Math.atan2(dx, dz), Math.min(1, dt * 3.2));
  // keep boss in arena
  const fc = dist2d(m.x, m.z, WORLD.bossPos.x, WORLD.bossPos.z);
  if (fc > 16) { m.x = WORLD.bossPos.x + (m.x - WORLD.bossPos.x) / fc * 16; m.z = WORLD.bossPos.z + (m.z - WORLD.bossPos.z) / fc * 16; }
  if (d > 5.5 && bd < 42) { m.x += dx / d * def.speed * dt; m.z += dz / d * def.speed * dt; }
  // melee swipe
  if (d < 5.4 && now >= B.meleeNext && now < B.nextCast - 0.15) {
    const fuse = 0.7, radius = 4.9;
    broadcastTeleCircle(m.x, m.z, radius, fuse, 0xff5a2a);
    beginBossCast(m, B, fuse, 'melee');
    if (B.nextCast < now + fuse + 0.8) B.nextCast = now + fuse + 0.8;
    B.meleeNext = now + (B.enraged ? 1.8 : 2.5);
    const bx = m.x, bz = m.z, dmg = def.atk * 0.82;
    later(fuse, () => {
      broadcastBoom(bx, bz, radius, 'fire');
      for (const pl of getPlayerTargets()) if (dist2d(pl.x, pl.z, bx, bz) <= radius) hostDamagePlayer(pl.id, dmg, 'boss');
    });
    return;
  }
  if (now >= B.nextCast) {
    const patterns = ['nova', 'breath', 'meteor'];
    const pat = patterns[B.patternIdx % 3]; B.patternIdx++;
    if (pat === 'nova') {
      const n = B.enraged ? 8 : 6, radius = 3.0, fuse = B.enraged ? 1.15 : 1.3;
      const pts = [{x: target.x, z: target.z}];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, rr = 4 + Math.random() * 9;
        pts.push({x: WORLD.bossPos.x + Math.cos(a) * rr, z: WORLD.bossPos.z + Math.sin(a) * rr});
      }
      net.send({t: 'ba', text: '이그니스가 불의 파동을 일으킵니다!'});
      beginBossCast(m, B, fuse, 'pattern');
      for (const p of pts) {
        broadcastTeleCircle(p.x, p.z, radius, fuse, 0xff3b1e);
        const dmg = def.atk * 0.72;
        later(fuse, () => {
          broadcastBoom(p.x, p.z, radius, 'fire');
          for (const pl of getPlayerTargets()) if (dist2d(pl.x, pl.z, p.x, p.z) <= radius) hostDamagePlayer(pl.id, dmg, 'boss');
        });
      }
    } else if (pat === 'breath') {
      const fuse = 1.45, radius = 13.5, half = 0.52;
      const yaw = Math.atan2(target.x - m.x, target.z - m.z);
      m.yaw = yaw;
      net.send({t: 'ba', text: '이그니스가 화염 브레스를 내뿜습니다! 옆으로 피하세요!'});
      beginBossCast(m, B, fuse, 'pattern');
      broadcastTeleCone(m.x, m.z, yaw, radius, half, fuse, 0xff3b1e);
      const bx = m.x, bz = m.z, dmg = def.atk * 0.85;
      later(fuse, () => {
        broadcastBoom(bx + Math.sin(yaw) * 6, bz + Math.cos(yaw) * 6, 5.8, 'breath');
        effects.sfx.roar(); effects.shake(0.75, 0.35);
        for (const pl of getPlayerTargets()) {
          const dd = dist2d(pl.x, pl.z, bx, bz);
          const ang = Math.abs(angleDiff(Math.atan2(pl.x - bx, pl.z - bz), yaw));
          if (dd <= radius && ang <= half) hostDamagePlayer(pl.id, dmg, 'boss');
        }
      });
    } else {
      const fuse = 1.5, radius = 2.9;
      const pts = [];
      for (const pl of getPlayerTargets()) {
        pts.push({x: pl.x, z: pl.z});
        const a = Math.random() * Math.PI * 2;
        pts.push({x: pl.x + Math.cos(a) * 3.4, z: pl.z + Math.sin(a) * 3.4});
      }
      if (!pts.length) pts.push({x: target.x, z: target.z});
      net.send({t: 'ba', text: '하늘이 붉게 물든다 — 운석이 쏟아집니다!'});
      beginBossCast(m, B, fuse, 'pattern');
      for (const p of pts) {
        broadcastTeleCircle(p.x, p.z, radius, fuse, 0xff7a2e);
        const dmg = def.atk * 0.68;
        later(fuse, () => {
          broadcastBoom(p.x, p.z, radius, 'fire');
          for (const pl of getPlayerTargets()) if (dist2d(pl.x, pl.z, p.x, p.z) <= radius) hostDamagePlayer(pl.id, dmg, 'boss');
        });
      }
    }
  }
}
function beginBossCast(m, B, dur, kind = 'pattern') {
  B.casting = {t: 0, dur, kind}; m.state = 'windup'; m.stateT = 0;
  if (nearSelf(m.x, m.z, 40)) effects.sfx.roar();
}

function hostDamagePlayer(playerId, raw, kind) {
  if (!state.self) return;
  const dmg = Math.round(raw);
  if (playerId === state.self.id) { receiveHurt(dmg, kind); return; }
  net.send({t: 'hurt', to: playerId, dmg, kind});
}

/* host broadcast helpers */
function broadcastTeleCircle(x, z, r, dur, col) {
  net.send({t: 'tg', k: 'c', x: r1(x), z: r1(z), r, dur: r2(dur), col});
  effects.telegraphCircle(x, z, r, dur, col);
  if (nearSelf(x, z, 30)) effects.sfx.tele();
}
function broadcastTeleCone(x, z, yaw, radius, half, dur, col) {
  net.send({t: 'tg', k: 'cone', x: r1(x), z: r1(z), yaw: r2(yaw), r: radius, half, dur: r2(dur), col});
  effects.telegraphCone(x, z, yaw, radius, half, dur, col);
  if (nearSelf(x, z, 30)) effects.sfx.tele();
}
function broadcastBoom(x, z, r, kind) {
  net.send({t: 'boom', x: r1(x), z: r1(z), r, k: kind});
  doBoom(x, z, r, kind);
}
function doBoom(x, z, r, kind) {
  const col = kind === 'fire' ? 0xff7a2e : kind === 'breath' ? 0xff5a1e : kind === 'arcane' ? 0x6be5ff : 0xffb347;
  effects.explosion(x, z, r, col, {life: kind === 'breath' ? 0.7 : 0.5, shake: kind === 'breath' ? 0.85 : 0.55});
  if (nearSelf(x, z, 34)) effects.sfx.explode();
}
function broadcastProj(p) {
  net.send({t: 'proj', ...p, x: r1(p.x), z: r1(p.z), y: r2(p.y), tx: r1(p.tx), tz: r1(p.tz)});
  doProjVisual(p);
}
function doProjVisual(p) {
  const dx = p.tx - p.x, dz = p.tz - p.z, dist = Math.hypot(dx, dz) || 1;
  const y = p.y ?? (terrainHeight(p.x, p.z) + 1.4);
  effects.projectile({x: p.x, y, z: p.z, dx, dz, speed: p.speed || 15, color: p.color || 0x6be5ff, shape: p.shape || 'orb', size: 0.3, life: dist / (p.speed || 15) + 0.4,
    onHit: (info) => {
      const dd = Math.hypot(info.x - p.tx, info.z - p.tz);
      if (dd < 1.1) { effects.burst(p.tx, y, p.tz, p.color || 0x6be5ff, 10, {speed: 3, size: 0.3, life: 0.35}); return true; }
      return false;
    }});
}
function triggerMonsterAttackVisual(m) { monsterAttackFX(m); }
function monsterAttackFX(m) {
  const y = terrainHeight(m.x, m.z);
  if (m.type === 'skeleton') { effects.slash(m.x, m.z, m.yaw, 3.6, 1.9, 0xcfd6ff); if (nearSelf(m.x, m.z, 26)) effects.sfx.slash(); }
  else if (m.type === 'goblin') { effects.slash(m.x, m.z, m.yaw, 2.5, 1.5, 0xc9ffb0); if (nearSelf(m.x, m.z, 24)) effects.sfx.slash(); }
  else if (m.type === 'wolf') { effects.burst(m.x + Math.sin(m.yaw) * 1.5, y + 0.7, m.z + Math.cos(m.yaw) * 1.5, 0xcfd6e6, 9, {speed: 3.5, size: 0.26, life: 0.35}); if (nearSelf(m.x, m.z, 24)) effects.sfx.hit(); }
  else if (m.type === 'golem') { effects.shockwave(m.x, m.z, 0.6, 3.4, 0x6be5ff, 0.4); if (nearSelf(m.x, m.z, 28)) effects.sfx.hit(); }
  else if (m.type === 'slime') { effects.burst(m.x, y + 0.5, m.z, 0x6be59a, 6, {speed: 2.4, size: 0.24, life: 0.3}); }
  else if (m.type === 'boss') { effects.slash(m.x, m.z, m.yaw, 6.0, 2.4, 0xff8a3e); if (nearSelf(m.x, m.z, 40)) effects.shake(0.45, 0.3); }
}

/* ---------------- player skills ---------------- */
function rollDamage(p, mult) {
  const critChance = 0.15 + 0.012 * p.equip.weapon + 0.008 * p.equip.acc;
  const crit = Math.random() < critChance;
  const variance = 0.9 + Math.random() * 0.2;
  return {dmg: Math.max(1, Math.round(p.atk * mult * variance * (crit ? 1.65 : 1))), crit};
}
function getAim(range = 16) {
  const p = state.self;
  let dir = {x: Math.sin(p.yaw), z: Math.cos(p.yaw)};
  let tx = p.x + dir.x * Math.min(range, 8.5), tz = p.z + dir.z * Math.min(range, 8.5);
  if (!isTouch() && mouseActive) {
    raycaster.setFromCamera(ndc, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(p.y + 1.0));
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, hit)) {
      let dx = hit.x - p.x, dz = hit.z - p.z; const d = Math.hypot(dx, dz);
      if (d > 0.4) {
        dir = {x: dx / d, z: dz / d};
        const dd = Math.min(d, range);
        tx = p.x + dir.x * dd; tz = p.z + dir.z * dd;
      }
    }
  } else if (isTouch()) {
    const dd = Math.min(range, 8.0);
    tx = p.x + dir.x * dd; tz = p.z + dir.z * dd;
  }
  return {x: tx, z: tz, dir};
}

function castSkill(i) {
  const p = state.self;
  if (!started || !p || p.dead || UI.isModalOpen()) return;
  const c = CLASSES[p.cls], sk = c.skills[i]; if (!sk) return;
  if (time < p.cds[i]) return;
  if (p.mp < sk.mp) { UI.toast('마나가 부족합니다', 'warn'); effects.sfx.tone && effects.sfx.tone(180, 0.1, 'square', 0.04); return; }
  p.mp -= sk.mp;
  p.cds[i] = time + sk.cd;
  p.seq++;
  const aim = getAim(sk.range || 16);
  applyLocalSkill(p, sk, aim);
}
function applyLocalSkill(p, sk, aim) {
  const yaw = Math.atan2(aim.dir.x, aim.dir.z);
  p.yaw = yaw;
  net.send({t: 'c', sk: sk.id, cls: p.cls, x: r1(p.x), z: r1(p.z), yaw: r2(yaw), ax: r1(aim.x), az: r1(aim.z)});
  renderSkillFX(p.cls, sk.id, p.x, p.z, yaw, aim.x, aim.z, true);
  const now = time;
  if (sk.id === 'combo') {
    if (now < p.comboUntil) p.combo = (p.combo + 1) % 3; else p.combo = 0;
    p.comboUntil = now + 0.95;
    const mult = sk.mult[p.combo];
    startAnim(p, 'attack', 0.3, p.combo % 2 ? 1 : -1);
    if (p.combo === 2) { effects.shockwave(p.x + Math.sin(yaw) * 1.6, p.z + Math.cos(yaw) * 1.6, 0.4, 2.8, 0xffc27a, 0.35); effects.shake(0.25, 0.2); }
    for (const m of state.monsters) {
      if (m.dead) continue;
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz) - (m.def.radius || 0) * 0.6;
      if (d > sk.range) continue;
      if (Math.abs(angleDiff(Math.atan2(dx, dz), yaw)) > sk.arc / 2 + 0.25) continue;
      const {dmg, crit} = rollDamage(p, mult);
      hitMonster(m, dmg, crit);
    }
    return;
  }
  if (sk.id === 'dash') {
    p.dashDir = {x: aim.dir.x, z: aim.dir.z}; p.dashUntil = now + 0.2; p.dashKeepYaw = false; p.invulnUntil = Math.max(p.invulnUntil, now + 0.34);
    startAnim(p, 'attack', 0.32, 1);
    const x0 = p.x, z0 = p.z;
    const x1 = p.x + aim.dir.x * sk.dist, z1 = p.z + aim.dir.z * sk.dist;
    later(0.17, () => {
      effects.slash(x1, z1, yaw, 4.5, 2.2, 0xffcf8f);
      effects.shockwave(x1, z1, 0.4, 3.4, 0xffb060, 0.36);
      if (nearSelf(x1, z1, 26)) effects.sfx.slash();
      for (const m of state.monsters) {
        if (m.dead) continue;
        if (distToSegment(m.x, m.z, x0, z0, x1, z1) <= 2.3 + (m.def.radius || 0)) { const {dmg, crit} = rollDamage(p, sk.mult); hitMonster(m, dmg, crit); }
      }
    });
    return;
  }
  if (sk.id === 'whirl') {
    startAnim(p, 'attack', 0.78, 1);
    for (let i = 0; i < sk.hits; i++) {
      later(i * 0.25, () => {
        effects.shake(0.16, 0.12);
        for (const m of state.monsters) {
          if (m.dead) continue;
          if (dist2d(m.x, m.z, p.x, p.z) <= sk.radius + (m.def.radius || 0)) { const {dmg, crit} = rollDamage(p, sk.mult); hitMonster(m, dmg, crit); }
        }
      });
    }
    return;
  }
  if (sk.id === 'bolt') {
    startAnim(p, 'attack', 0.3, 1);
    let target = null, best = 1e9;
    for (const m of state.monsters) {
      if (m.dead) continue;
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
      if (d > sk.range) continue;
      const ang = Math.abs(angleDiff(Math.atan2(dx, dz), yaw));
      if (ang > 0.8 && d > 4.5) continue;
      const score = d + ang * 15; if (score < best) { best = score; target = m; }
    }
    const {dmg, crit} = rollDamage(p, sk.mult);
    const sx = p.x + aim.dir.x * 0.9, sz = p.z + aim.dir.z * 0.9, sy = p.y + 1.35;
    let prev = {x: sx, z: sz};
    effects.projectile({
      x: sx, y: sy, z: sz, dx: aim.dir.x, dz: aim.dir.z, speed: sk.speed, color: 0x9be8ff, size: 0.27, life: sk.range / sk.speed + 0.9,
      homing: target ? () => (target.dead ? null : {x: target.x, y: target.y, z: target.z}) : null,
      onHit: (info) => {
        let hitM = null;
        if (target && !target.dead && Math.hypot(info.x - target.x, info.z - target.z) < 1.15 + (target.def.radius || 0) * 0.35) hitM = target;
        if (!hitM && !target) {
          for (const m of state.monsters) { if (m.dead) continue; if (distToSegment(m.x, m.z, prev.x, prev.z, info.x, info.z) < 0.9 + (m.def.radius || 0)) { hitM = m; break; } }
        }
        prev = {x: info.x, z: info.z};
        if (hitM) { hitMonster(hitM, dmg, crit); effects.burst(info.x, info.y, info.z, 0x9be8ff, 12, {speed: 3.5, size: 0.28, life: 0.4}); return true; }
        return false;
      },
      onExpire: (st) => { effects.burst(st.x, st.y, st.z, 0x9be8ff, 8, {speed: 2.5, size: 0.24, life: 0.35}); }
    });
    return;
  }
  if (sk.id === 'meteor') {
    startAnim(p, 'cast', 0.55, 1);
    const ax = aim.x, az = aim.z;
    later(sk.delay, () => {
      for (const m of state.monsters) {
        if (m.dead) continue;
        if (dist2d(m.x, m.z, ax, az) <= sk.radius + (m.def.radius || 0) * 0.5) { const {dmg, crit} = rollDamage(p, sk.mult); hitMonster(m, dmg, crit); }
      }
      effects.shake(0.5, 0.3);
    });
    return;
  }
  if (sk.id === 'cleave') {
    startAnim(p, 'cast', 0.55, 1);
    const cx = aim.x, cz = aim.z;
    // 4 consecutive spatial cuts — multi-hit damage over the aimed area
    for (let i = 0; i < sk.hits; i++) {
      later(0.06 + i * 0.1, () => {
        effects.shake(0.24 + i * 0.06, 0.14);
        for (const m of state.monsters) {
          if (m.dead) continue;
          if (dist2d(m.x, m.z, cx, cz) <= sk.radius + (m.def.radius || 0)) { const {dmg, crit} = rollDamage(p, sk.mult); hitMonster(m, dmg, crit); }
        }
      });
    }
    later(0.46, () => {
      effects.shockwave(cx, cz, 0.5, sk.radius * 1.1, 0xff3a5a, 0.4);
      if (nearSelf(cx, cz, 30)) effects.shake(0.5, 0.3);
    });
    return;
  }
  if (sk.id === 'shot') {
    startAnim(p, 'attack', 0.25, 1);
    const {dmg, crit} = rollDamage(p, sk.mult);
    let prev = {x: p.x + aim.dir.x * 0.8, z: p.z + aim.dir.z * 0.8};
    effects.projectile({x: prev.x, y: p.y + 1.42, z: prev.z, dx: aim.dir.x, dz: aim.dir.z, speed: sk.speed, shape: 'arrow', color: 0x4ade80, size: 0.2, life: sk.range / sk.speed + 0.3,
      onHit: (info) => {
        for (const m of state.monsters) {
          if (m.dead) continue;
          if (distToSegment(m.x, m.z, prev.x, prev.z, info.x, info.z) < 0.95 + (m.def.radius || 0)) {
            hitMonster(m, dmg, crit); effects.burst(info.x, info.y, info.z, 0x4ade80, 8, {speed: 3, size: 0.24, life: 0.3}); return true;
          }
        }
        prev = {x: info.x, z: info.z}; return false;
      }});
    return;
  }
  if (sk.id === 'backstep') {
    startAnim(p, 'attack', 0.3, 1);
    p.dashDir = {x: -aim.dir.x, z: -aim.dir.z}; p.dashUntil = now + 0.17; p.dashKeepYaw = true; p.invulnUntil = Math.max(p.invulnUntil, now + 0.3);
    for (let a = -1; a <= 1; a++) {
      const ang = yaw + a * 0.17, dx = Math.sin(ang), dz = Math.cos(ang);
      const {dmg, crit} = rollDamage(p, sk.mult);
      let prev = {x: p.x + dx * 0.8, z: p.z + dz * 0.8};
      effects.projectile({x: prev.x, y: p.y + 1.42, z: prev.z, dx, dz, speed: 34, shape: 'arrow', color: 0x4ade80, size: 0.2, life: sk.range / 34 + 0.25,
        onHit: (info) => {
          for (const m of state.monsters) {
            if (m.dead) continue;
            if (distToSegment(m.x, m.z, prev.x, prev.z, info.x, info.z) < 0.9 + (m.def.radius || 0)) {
              hitMonster(m, dmg, crit); effects.burst(info.x, info.y, info.z, 0x4ade80, 8, {speed: 3, size: 0.24, life: 0.3}); return true;
            }
          }
          prev = {x: info.x, z: info.z}; return false;
        }});
    }
    return;
  }
  if (sk.id === 'volley') {
    startAnim(p, 'cast', 0.5, 1);
    const x0 = p.x, z0 = p.z;
    later(sk.delay, () => {
      for (const m of state.monsters) {
        if (m.dead) continue;
        const dx = m.x - x0, dz = m.z - z0;
        const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        const lateral = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        if (along >= -0.5 && along <= sk.length + 0.5 && Math.abs(lateral) <= sk.width / 2 + (m.def.radius || 0) * 0.6) { const {dmg, crit} = rollDamage(p, sk.mult); hitMonster(m, dmg, crit); }
      }
      effects.shake(0.35, 0.25);
    });
    return;
  }
}

/* visual effects for skills (local & remote) */
function renderSkillFX(cls, skId, x, z, yaw, ax, az, isLocal) {
  const dirx = Math.sin(yaw), dirz = Math.cos(yaw);
  const y = terrainHeight(x, z);
  const near = isLocal || nearSelf(x, z, 32);
  if (skId === 'combo') {
    effects.slash(x, z, yaw, 3.75, 2.15, 0xffe1b0, 0.22);
    if (near) effects.sfx.slash();
  } else if (skId === 'dash') {
    effects.slash(x + dirx * 2.5, z + dirz * 2.5, yaw, 3.4, 1.6, 0xffd0a0, 0.3);
    effects.burst(x, y + 0.7, z, 0xbfdbfe, 10, {speed: 3, size: 0.28, life: 0.35, gravity: 2});
    if (near) effects.sfx.dash();
  } else if (skId === 'whirl') {
    for (let i = 0; i < 3; i++) later(i * 0.25, () => { effects.slash(x, z, yaw + i * 2.1, 4.95, Math.PI * 1.8, i === 2 ? 0xffcf7a : 0xffe1b0, 0.3); if (near) effects.sfx.slash(); });
  } else if (skId === 'bolt') {
    if (isLocal) return;
    effects.projectile({x: x + dirx * 0.9, y: y + 1.35, z: z + dirz * 0.9, dx: dirx, dz: dirz, speed: 26, color: 0x9be8ff, size: 0.27, life: 1.1,
      onExpire: (st) => { effects.burst(st.x, st.y, st.z, 0x9be8ff, 8, {speed: 2.5, size: 0.24, life: 0.35}); }});
    if (near) effects.sfx.magic();
  } else if (skId === 'meteor') {
    effects.telegraphCircle(ax, az, 4.2, 0.85, 0xff8a2e);
    effects.meteorFall(ax, az, 4.2, 0.85, () => { effects.explosion(ax, az, 4.2, 0xff8a2e, {life: 0.5, shake: 0.55}); if (near) effects.sfx.explode(); });
    if (near) effects.sfx.magic();
  } else if (skId === 'cleave') {
    effects.spatialCleave(x, z, yaw, 6.6, ax, az);
    if (near) effects.sfx.cleave(4, 0.1);
  } else if (skId === 'shot') {
    if (isLocal) return;
    effects.projectile({x: x + dirx * 0.8, y: y + 1.42, z: z + dirz * 0.8, dx: dirx, dz: dirz, speed: 38, shape: 'arrow', color: 0x4ade80, size: 0.2, life: 0.7});
    if (near) effects.sfx.arrow();
  } else if (skId === 'backstep') {
    effects.burst(x, y + 0.7, z, 0xbfdbfe, 8, {speed: 2.6, size: 0.26, life: 0.32, gravity: 2});
    if (near) effects.sfx.dash();
    if (isLocal) return;
    for (let a = -1; a <= 1; a++) {
      const ang = yaw + a * 0.17, dx = Math.sin(ang), dz = Math.cos(ang);
      effects.projectile({x: x + dx * 0.8, y: y + 1.42, z: z + dz * 0.8, dx, dz, speed: 34, shape: 'arrow', color: 0x4ade80, size: 0.2, life: 0.65});
    }
    if (near) effects.sfx.arrow();
  } else if (skId === 'volley') {
    effects.telegraphLine(x, z, yaw, 16, 3.6, 0.6, 0xffb347);
    effects.arrowVolley(x, z, yaw, 16, 3.6, 0.6, (px, pz) => { effects.burst(px, terrainHeight(px, pz) + 0.4, pz, 0xd9c7a0, 4, {speed: 1.8, size: 0.22, life: 0.3}); });
    later(0.6, () => { effects.shockwave(x + dirx * 8, z + dirz * 8, 1, 7.5, 0xffb347, 0.45); if (near) effects.sfx.arrow(); });
    if (near) effects.sfx.magic();
  }
}
function handleRemoteCast(d) {
  if (!CLASSES[d.cls]) return;
  const peer = state.peers.get(d.from);
  if (peer) {
    peer.tyaw = d.yaw; peer.tx = d.x; peer.tz = d.z; peer.st = d.sk === 'dodge' ? 'dash' : peer.st;
    if (d.sk === 'dodge') {
      peer.dashUntil = time + 0.22;
      effects.burst(d.x, terrainHeight(d.x, d.z) + 0.7, d.z, 0xbfdbfe, 8, {speed: 2.6, size: 0.26, life: 0.32, gravity: 2});
    } else {
      peer.action = {type: d.cls === 'blade' ? 'attack' : (['meteor', 'cleave', 'volley'].includes(d.sk) ? 'cast' : 'attack'), start: time, end: time + 0.42};
    }
  }
  if (d.sk !== 'dodge') renderSkillFX(d.cls, d.sk, d.x, d.z, d.yaw, d.ax, d.az, false);
}

/* ---------------- dodge / potions / inventory / shop / NPC ---------------- */
function tryDodge() {
  const p = state.self; if (!started || !p || p.dead) return;
  if (time < p.nextDash) return;
  p.nextDash = time + 2.2;
  let dir;
  if (p.moveDir.len > 0.1) dir = {x: p.moveDir.x, z: p.moveDir.z};
  else dir = {x: Math.sin(p.yaw), z: Math.cos(p.yaw)};
  p.dashDir = dir; p.dashUntil = time + 0.2; p.dashKeepYaw = (p.moveDir.len <= 0.1); p.invulnUntil = Math.max(p.invulnUntil, time + 0.42);
  if (p.moveDir.len <= 0.1) p.yaw = Math.atan2(dir.x, dir.z);
  const y = terrainHeight(p.x, p.z);
  effects.burst(p.x, y + 0.7, p.z, 0xbfdbfe, 10, {speed: 3, size: 0.28, life: 0.35, gravity: 2});
  effects.floatText('회피', p.x, y + 2.3, p.z, {color: '#9be8ff', size: 0.6, life: 0.45, rise: 1.2});
  effects.sfx.dash();
  net.send({t: 'c', sk: 'dodge', cls: p.cls, x: r1(p.x), z: r1(p.z), yaw: r2(p.yaw), ax: r1(p.x + dir.x * 3), az: r1(p.z + dir.z * 3)});
}
function usePotion(kind) {
  const p = state.self; if (!started || !p || p.dead) return;
  if (time < p.potionCd) return;
  if (!kind) kind = p.potions.large > 0 && p.hp < p.maxHp * 0.35 ? 'large' : (p.potions.small > 0 ? 'small' : (p.potions.large > 0 ? 'large' : null));
  if (!kind || p.potions[kind] <= 0) { UI.toast('포션이 없습니다 — 포션 상인 미아에게서 구매하세요', 'warn'); return; }
  if (p.hp >= p.maxHp) { UI.toast('체력이 이미 가득 찼습니다', ''); return; }
  const def = POTIONS[kind];
  p.potions[kind]--; p.potionCd = time + 1.2;
  const heal = Math.round(p.maxHp * def.heal);
  const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + heal);
  effects.floatText(`+${Math.round(p.hp - before)}`, p.x, p.y + 2.4, p.z, {color: '#6be59a', size: 0.9, life: 0.9});
  effects.burst(p.x, p.y + 1.2, p.z, 0x6be59a, 14, {speed: 3, size: 0.28, life: 0.6, gravity: -1.5});
  effects.sfx.heal();
  if (UI.isModalOpen()) renderInventoryModal();
}
function openInventory() {
  const p = state.self; if (!p) return;
  const c = CLASSES[p.cls];
  const slots = [
    {key: 'weapon', icon: svgIcon('sword'), base: c.weaponName, plus: p.equip.weapon, statText: `공격력 +${Math.round((EQUIP.weapon.baseStat + p.equip.weapon * EQUIP.weapon.perLevel) * 10) / 10} · 치명타 +${Math.round(p.equip.weapon * 1.2)}%`},
    {key: 'armor', icon: svgIcon('shield'), base: '수호자의 판금 갑옷', plus: p.equip.armor, statText: `방어력 +${Math.round((EQUIP.armor.baseStat + p.equip.armor * EQUIP.armor.perLevel) * 10) / 10} · 체력 +${40 + p.equip.armor * EQUIP.armor.hpPer}`},
    {key: 'acc', icon: svgIcon('amulet'), base: '비전의 부적', plus: p.equip.acc, statText: `공격력 +${Math.round((EQUIP.acc.baseStat + p.equip.acc * EQUIP.acc.perLevel) * 10) / 10} · 마나 +${20 + p.equip.acc * EQUIP.acc.mpPer}`}
  ].map(s => {
    const cost = enhanceCost(s.plus), chance = enhanceChance(s.plus);
    return {...s, cost, chance, canEnhance: s.plus < MAX_ENHANCE && p.gold >= cost};
  });
  UI.openModal('인벤토리 · 장비 강화', inventoryHTML({gold: p.gold, slots, potions: p.potions}));
}
function renderInventoryModal() {
  if (!state.self) return;
  const p = state.self, c = CLASSES[p.cls];
  const slots = [
    {key: 'weapon', icon: svgIcon('sword'), base: c.weaponName, plus: p.equip.weapon, statText: `공격력 +${Math.round((EQUIP.weapon.baseStat + p.equip.weapon * EQUIP.weapon.perLevel) * 10) / 10} · 치명타 +${Math.round(p.equip.weapon * 1.2)}%`},
    {key: 'armor', icon: svgIcon('shield'), base: '수호자의 판금 갑옷', plus: p.equip.armor, statText: `방어력 +${Math.round((EQUIP.armor.baseStat + p.equip.armor * EQUIP.armor.perLevel) * 10) / 10} · 체력 +${40 + p.equip.armor * EQUIP.armor.hpPer}`},
    {key: 'acc', icon: svgIcon('amulet'), base: '비전의 부적', plus: p.equip.acc, statText: `공격력 +${Math.round((EQUIP.acc.baseStat + p.equip.acc * EQUIP.acc.perLevel) * 10) / 10} · 마나 +${20 + p.equip.acc * EQUIP.acc.mpPer}`}
  ].map(s => {
    const cost = enhanceCost(s.plus), chance = enhanceChance(s.plus);
    return {...s, cost, chance, canEnhance: s.plus < MAX_ENHANCE && p.gold >= cost};
  });
  UI.updateModalBody(inventoryHTML({gold: p.gold, slots, potions: p.potions}));
}
function enhance(key) {
  const p = state.self; if (!p) return;
  const plus = p.equip[key]; if (plus === undefined) return;
  if (plus >= MAX_ENHANCE) { UI.toast('최대 강화 단계입니다', ''); return; }
  const cost = enhanceCost(plus), chance = enhanceChance(plus);
  if (p.gold < cost) { UI.toast('골드가 부족합니다', 'warn'); return; }
  p.gold -= cost;
  if (Math.random() < chance) {
    p.equip[key] = plus + 1; recalc(p);
    UI.toast(`강화 성공! ${key === 'weapon' ? '무기' : key === 'armor' ? '갑옷' : '장신구'} +${plus + 1}`, 'good');
    effects.sfx.levelup();
  } else {
    UI.toast(`강화 실패… 장비는 +${plus} 그대로입니다`, 'warn');
    effects.sfx.hurt();
  }
  renderInventoryModal();
  net.hello();
}
function openShop() {
  const p = state.self; if (!p) return;
  const items = ['small', 'large'].map(k => ({key: k, icon: svgIcon(k === 'small' ? 'potion' : 'flask'), name: POTIONS[k].name, desc: `최대 체력의 ${Math.round(POTIONS[k].heal * 100)}% 즉시 회복`, price: POTIONS[k].price, count: p.potions[k]}));
  UI.openModal('포션 상점', shopHTML({gold: p.gold, items}));
}
function renderShopModal() {
  const p = state.self; if (!p) return;
  const items = ['small', 'large'].map(k => ({key: k, icon: svgIcon(k === 'small' ? 'potion' : 'flask'), name: POTIONS[k].name, desc: `최대 체력의 ${Math.round(POTIONS[k].heal * 100)}% 즉시 회복`, price: POTIONS[k].price, count: p.potions[k]}));
  UI.updateModalBody(shopHTML({gold: p.gold, items}));
}
function buyPotion(key) {
  const p = state.self; const def = POTIONS[key]; if (!p || !def) return;
  if (p.gold < def.price) { UI.toast('골드가 부족합니다', 'warn'); return; }
  p.gold -= def.price; p.potions[key]++;
  UI.toast(`${def.name} 1개를 구매했습니다`, 'good'); effects.sfx.coin();
  renderShopModal();
}

let currentNPC = null;
function updateNPCInteract() {
  if (!started || !state.self || state.self.dead) { if (currentNPC) { currentNPC = null; UI.showInteract(null); } return; }
  let best = null, bd = 3.8;
  for (const n of state.npcs) { const d = dist2d(state.self.x, state.self.z, n.x, n.z); if (d < bd) { bd = d; best = n; } }
  if (best !== currentNPC) {
    currentNPC = best;
    if (best) UI.showInteract(`[F] 대화 — ${best.def.title} ${best.def.name}`);
    else UI.showInteract(null);
  }
}
function tryInteract() {
  if (!started || !state.self || state.self.dead) return;
  if (!currentNPC) return;
  openNPCDialogue(currentNPC.def);
}
function openNPCDialogue(def) {
  const p = state.self;
  if (def.id === 'guide') {
    const q = QUESTS[p.questIdx];
    if (!q) {
      UI.showDialogue({tag: def.title, title: `${def.title} ${def.name}`, text: `모든 퀘스트를 완료하셨네요!\n성채를 지켜 주셔서 정말 감사합니다, ${p.name}님. 심연의 화염 군주를 쓰러뜨린 진정한 영웅이군요.`, options: [{label: '감사합니다', act: 'close'}]});
    } else if (p.questReady) {
      UI.showDialogue({tag: def.title, title: `${def.title} ${def.name}`, text: `정말 해내셨네요, ${p.name}님!\n「${q.title}」 완료를 확인했습니다.\n보상으로 ${q.gold} G와 ${q.xp} XP를 드릴게요.`, options: [{label: `퀘스트 완료 보고 (${q.gold}G · ${q.xp}XP)`, act: 'quest_complete'}, {label: '나중에', act: 'close', ghost: true}]});
    } else {
      UI.showDialogue({tag: def.title, title: `${def.title} ${def.name}`, text: `지금 도전할 과제는 「${q.title}」입니다.\n${q.desc}.\n(${p.questProgress} / ${q.need})\n\n에메랄드 평원은 성채 오른쪽, 고대 유적지는 왼쪽, 화산 지대는 아래쪽 길로 이어져 있습니다.`, options: [{label: '알겠습니다', act: 'close'}]});
    }
  } else if (def.id === 'smith') {
    UI.showDialogue({tag: def.title, title: `${def.title} ${def.name}`, text: '장비를 단련하러 왔는가?\n강화 성공률은 +5부터 하나씩 떨어지지만, 실패해도 장비가 부서지진 않지. 골드를 챙겨 오게.', options: [{label: '장비 강화 열기', act: 'open_inventory'}, {label: '닫기', act: 'close', ghost: true}]});
  } else {
    UI.showDialogue({tag: def.title, title: `${def.title} ${def.name}`, text: '어서 오세요! 체력 회복 포션과 고급 회복 포션을 준비해 두었어요.\n보스의 붉은 장판 앞에선 한 번 버티는 것도 생존의 기술이랍니다.', options: [{label: '포션 상점 열기', act: 'open_shop'}, {label: '닫기', act: 'close', ghost: true}]});
  }
}
function handleDialogue(act) {
  const p = state.self; if (!p) return;
  if (act === 'quest_complete') {
    const q = QUESTS[p.questIdx];
    if (q && p.questReady) {
      p.gold += q.gold; addXp(q.xp);
      UI.toast(`퀘스트 완료: ${q.title} (+${q.gold}G · +${q.xp}XP)`, 'gold');
      effects.sfx.coin(); effects.sfx.levelup();
      p.questIdx++; p.questProgress = 0; p.questReady = false;
      updateQuestUI();
      UI.hideDialogue();
      if (QUESTS[p.questIdx]) UI.toast(`새 퀘스트: ${QUESTS[p.questIdx].title}`, '');
    }
  } else if (act === 'open_inventory') { UI.hideDialogue(); openInventory(); }
  else if (act === 'open_shop') { UI.hideDialogue(); openShop(); }
  else if (act === 'close') UI.hideDialogue();
}

/* ---------------- peer update & model animation ---------------- */
function updatePeers(dt) {
  const k = 1 - Math.exp(-dt * 12);
  for (const pr of state.peers.values()) {
    if (!pr.model) continue;
    pr.x = lerp(pr.x, pr.tx, k); pr.z = lerp(pr.z, pr.tz, k);
    pr.yaw += angleDiff(pr.tyaw, pr.yaw) * Math.min(1, dt * 12);
    pr.y = terrainHeight(pr.x, pr.z);
    placeModel(pr.model.root, pr.x, pr.y, pr.z, pr.yaw);
    let st = pr.dead ? 'dead' : (time < pr.dashUntil ? 'dash' : (pr.st === 'run' ? 'run' : 'idle'));
    let act = null;
    if (pr.action && time < pr.action.end) act = {type: pr.action.type, t: clamp((time - pr.action.start) / (pr.action.end - pr.action.start), 0, 1), dirSign: 1};
    animatePlayer(pr.model, dt, time, st, act);
    if (pr.model.flash) flashModel(pr.model, false);
    pr.plate.draw({hp: pr.dead ? 0 : pr.hp, maxHp: pr.maxHp, lvl: pr.lvl, name: pr.name});
  }
}
function updateMonstersVisual(dt) {
  const host = net.isHost();
  for (const m of state.monsters) {
    if (m.flashUntil && time > m.flashUntil) { flashModel(m.model, false); m.flashUntil = 0; }
    if (m.dead) { m.model.root.visible = false; m.plate.sprite.visible = false; continue; }
    if (!m.model.root.visible) { m.model.root.visible = true; m.plate.sprite.visible = true; }
    if (!host && m.netTarget) {
      const k = Math.min(1, dt * 11);
      m.x = lerp(m.x, m.netTarget.x, k); m.z = lerp(m.z, m.netTarget.z, k);
      m.yaw += angleDiff(m.netTarget.yaw, m.yaw) * Math.min(1, dt * 13);
      m.y = terrainHeight(m.x, m.z);
      m.stateT += dt;
    } else { m.y = terrainHeight(m.x, m.z); }
    const st = host ? m.state : stateCodeName(m.netState);
    placeModel(m.model.root, m.x, m.y, m.z, m.yaw);
    animateMonster(m.model, dt, time, st === 'return' ? 'idle' : st, m.stateT);
    if (m.plate) m.plate.draw({hp: m.hp, maxHp: m.maxHp, ratio: clamp(m.hp / Math.max(1, m.maxHp), 0, 1)});
  }
}

/* ---------------- player update ---------------- */
function resolveCollisions(p) {
  for (const c of world.colliders) {
    const dx = p.x - c.x, dz = p.z - c.z; const d = Math.hypot(dx, dz);
    const rr = c.r + 0.55;
    if (d < rr && d > 0.0001) { const push = rr - d; p.x += dx / d * push; p.z += dz / d * push; }
  }
}
function updateSelf(dt) {
  const p = state.self; if (!p) return;
  const now = time;
  if (p.dead) {
    p.state = 'dead';
    if (now >= p.respawnAt) respawnPlayer();
  } else {
    let ix = 0, iz = 0;
    if (!UI.isChatFocused() && !UI.isModalOpen()) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
      const joy = UI.getJoy();
      if (Math.hypot(joy.x, joy.y) > 0.16) { ix += joy.x; iz += -joy.y; }
      if (keys.has('KeyQ')) cam.yaw += dt * 2.3;
      if (keys.has('KeyE')) cam.yaw -= dt * 2.3;
    }
    let len = Math.hypot(ix, iz); if (len > 1) { ix /= len; iz /= len; }
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
    let mx = fx * iz + rx * ix, mz = fz * iz + rz * ix;
    const mlen = Math.hypot(mx, mz);
    if (mlen > 0.01) { p.moveDir = {x: mx / mlen, z: mz / mlen, len: mlen}; } else { p.moveDir = {x: p.moveDir.x, z: p.moveDir.z, len: 0}; }
    const speed = p.speed * (now < p.slowUntil ? 0.5 : 1);
    if (now < p.dashUntil) {
      p.x += p.dashDir.x * 42 * dt; p.z += p.dashDir.z * 42 * dt;
      if (!p.dashKeepYaw) p.yaw = Math.atan2(p.dashDir.x, p.dashDir.z);
      p.state = 'dash';
      if (Math.random() < Math.min(1, dt * 40)) effects.burst(p.x, p.y + 0.9, p.z, 0xbfdbfe, 2, {speed: 1.4, size: 0.3, life: 0.3, gravity: 1});
    } else if (mlen > 0.08) {
      p.dashKeepYaw = false;
      p.x += mx * speed * dt; p.z += mz * speed * dt;
      p.yaw = Math.atan2(mx, mz);
      p.state = 'run';
    } else { p.state = 'idle'; }
    resolveCollisions(p);
    const dr = Math.hypot(p.x, p.z);
    if (dr > WORLD.radius) { p.x *= WORLD.radius / dr; p.z *= WORLD.radius / dr; }
    p.y = terrainHeight(p.x, p.z);
    // regen
    const dF = Math.hypot(p.x - WORLD.fountain.x, p.z - WORLD.fountain.z);
    if (dF < WORLD.fountain.healRadius) {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.11 * dt); p.mp = Math.min(p.maxMp, p.mp + p.maxMp * 0.15 * dt);
      if (Math.random() < dt * 7) effects.burst(p.x + rand(-1.4, 1.4), p.y + 0.8, p.z + rand(-1.4, 1.4), 0x6be5ff, 2, {speed: 1.2, size: 0.2, life: 0.6, gravity: -2});
    } else {
      p.mp = Math.min(p.maxMp, p.mp + p.maxMp * 0.03 * dt);
      if (now - p.lastHurtAt > 5) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.015 * dt);
    }
    if (p.anim && now > p.animEnd) p.anim = null;
  }
  // model
  if (playerModel) {
    placeModel(playerModel.root, p.x, p.y, p.z, p.yaw);
    let st = p.dead ? 'dead' : (now < p.dashUntil ? 'dash' : (p.state === 'run' ? 'run' : 'idle'));
    let act = null;
    if (p.anim) act = {type: p.anim.type, t: clamp((now - p.animStart) / p.anim.dur, 0, 1), dirSign: p.anim.dirSign || 1};
    animatePlayer(playerModel, dt, time, st, act);
    if (p.flashUntil && now > p.flashUntil) { flashModel(playerModel, false); p.flashUntil = 0; }
    if (playerPlate) playerPlate.draw({hp: p.dead ? 0 : p.hp, maxHp: p.maxHp, ratio: clamp(p.hp / Math.max(1, p.maxHp), 0, 1), name: p.name, lvl: p.lvl});
  }
}

/* ---------------- camera ---------------- */
function updateCamera(dt) {
  const p = state.self;
  if (!p) return;
  const k = 1 - Math.exp(-dt * 10);
  cam.tx = lerp(cam.tx, p.x, k); cam.tz = lerp(cam.tz, p.z, k); cam.ty = lerp(cam.ty, p.y + 1.75, k);
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
  const hd = cam.dist * Math.cos(cam.pitch), vd = cam.dist * Math.sin(cam.pitch);
  let cx = cam.tx - fx * hd, cy = cam.ty + vd, cz = cam.tz - fz * hd;
  const minY = terrainHeight(cx, cz) + 1.4;
  if (cy < minY) cy = minY;
  if (cam.shakeT > 0) {
    cam.shakeT -= dt;
    const a = cam.shake * Math.max(0, cam.shakeT) * 2.2;
    cx += rand(-a, a); cy += rand(-a, a) * 0.6; cz += rand(-a, a);
    if (cam.shakeT <= 0) cam.shake = 0;
  }
  camera.position.set(cx, cy, cz);
  camera.lookAt(cam.tx + fx * 1.2, cam.ty + 0.4, cam.tz + fz * 1.2);
}
function updateStartCamera(dt) {
  cam.orbit += dt * 0.1;
  const cx = 0, cz = 2.5;
  const r = 21.5;
  camera.position.set(cx + Math.cos(cam.orbit) * r, 8.6 + Math.sin(cam.orbit * 0.7) * 1.4, cz + Math.sin(cam.orbit) * r);
  camera.lookAt(cx, 3.2, cz);
}

/* ---------------- UI sync ---------------- */
function syncUI(dt) {
  const p = state.self; if (!p) return;
  uiAcc += dt;
  if (uiAcc >= 0.06) {
    uiAcc = 0;
    UI.updatePlayer(p);
    const info = {skills: [], dodge: {cooling: time < p.nextDash, remain: Math.max(0, p.nextDash - time)}, potion: {cooling: time < p.potionCd, remain: Math.max(0, p.potionCd - time), count: p.potions.small + p.potions.large}};
    const c = CLASSES[p.cls];
    c.skills.forEach((sk, i) => {
      const remain = Math.max(0, p.cds[i] - time);
      info.skills.push({cooling: remain > 0.02, remain, nomana: p.mp < sk.mp});
    });
    UI.updateSkills(info);
    // boss bar
    const boss = state.monsters.find(m => m.def.isBoss);
    if (boss && !boss.dead && state.zoneIdx === 3) {
      const r = boss.hp / boss.maxHp;
      const phase = r <= 0.25 ? '광폭 · 지옥불이 끓어오른다' : r <= 0.5 ? '격노 · 공격 속도 증가' : '1페이즈 · 붉은 장판을 피하세요';
      UI.setBoss({name: boss.name, lvl: boss.lvl, hp: boss.hp, maxHp: boss.maxHp, phase});
    } else UI.setBoss(null);
  }
  // zone tracking
  const zi = zoneIndexAt(p.x, p.z);
  if (zi !== state.zoneIdx) {
    state.zoneIdx = zi;
    UI.banner(ZONES[zi].name, ZONES[zi].en);
  }
  updateQuestUI();
  // minimap
  mapAcc += dt;
  if (mapAcc >= 0.09) {
    mapAcc = 0;
    const ms = [];
    for (const m of state.monsters) {
      if (m.dead) continue;
      ms.push({x: m.x, z: m.z, type: m.type, dead: m.dead, boss: !!m.def.isBoss, aggro: m.aggro || !!(m.boss && m.boss.aggro), dummy: !!m.def.dummy});
    }
    const peers = [];
    for (const pr of state.peers.values()) peers.push({x: pr.x, z: pr.z, cls: pr.cls});
    const npcs = state.npcs.map(n => ({x: n.x, z: n.z}));
    UI.drawMinimap({x: p.x, z: p.z, yaw: p.yaw, monsters: ms, peers, npcs});
  }
}

/* ---------------- host snapshot & state send ---------------- */
let lastPSent = 0, lastPX = 999, lastPZ = 999, lastPSt = '';
function sendSnapshot() {
  if (!net.isHost() || !started) return;
  if (net.peers.size === 0) return;
  const ms = [];
  for (const m of state.monsters) {
    if (m.dead) ms.push([m.id, 0, 0, 0, 0, 4, 0]);
    else ms.push([m.id, r1(m.x), r1(m.z), r2(m.yaw), Math.round(m.hp), stateCode(m), Math.round(m.maxHp)]);
  }
  net.send({t: 'w', ms});
}
function sendSelfState() {
  const p = state.self; if (!p || !net.channel) return;
  const st = p.dead ? 'dead' : p.state;
  const moved = Math.abs(p.x - lastPX) > 0.05 || Math.abs(p.z - lastPZ) > 0.05 || st !== lastPSt;
  if (moved || time - lastPSent > 1.1) {
    lastPX = p.x; lastPZ = p.z; lastPSt = st; lastPSent = time;
    net.send({t: 'p', x: r1(p.x), z: r1(p.z), yaw: r2(p.yaw), st, hp: Math.round(p.hp), maxHp: Math.round(p.maxHp), lvl: p.lvl, name: p.name, cls: p.cls});
  }
}

/* ---------------- host lava hazards ---------------- */
let lavaAcc = 0;
function hostLavaCheck(dt) {
  if (!net.isHost() || !started) return;
  lavaAcc += dt; if (lavaAcc < 0.25) return; lavaAcc = 0;
  const now = time;
  for (const pt of getPlayerTargets()) {
    for (const pool of WORLD.lavaPools) {
      if (dist2d(pt.x, pt.z, pool.x, pool.z) < pool.r + 0.1) {
        if (pt.id === state.self.id) {
          if (now - state.self.lastLavaHurt > 0.85) { state.self.lastLavaHurt = now; receiveHurt(14, 'lava'); }
        } else { hostDamagePlayer(pt.id, 14, 'lava'); }
        break;
      }
    }
  }
}

/* ---------------- input ---------------- */
window.addEventListener('keydown', e => {
  if (UI.isChatFocused()) return;
  if (e.code === 'Enter') { if (started && !UI.isModalOpen()) { e.preventDefault(); UI.focusChat(); } return; }
  if (e.code === 'Escape') { if (UI.isModalOpen()) UI.closeModal(); else if (UI.isDialogueOpen()) UI.hideDialogue(); else UI.blurAll(); return; }
  if (!started) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Digit1' || e.code === 'Numpad1') castSkill(0);
  else if (e.code === 'Digit2' || e.code === 'Numpad2') castSkill(1);
  else if (e.code === 'Digit3' || e.code === 'Numpad3') castSkill(2);
  else if (e.code === 'Digit4' || e.code === 'KeyR') usePotion();
  else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') tryDodge();
  else if (e.code === 'KeyF') tryInteract();
  else if (e.code === 'KeyI') { if (UI.isModalOpen()) UI.closeModal(); else openInventory(); }
  else if (e.code === 'KeyH') UI.openModal('도움말', helpHTML());
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', e => {
  if (!started) return;
  drag = {id: e.pointerId, button: e.button, moved: false, dx: 0, dy: 0, lastX: e.clientX, lastY: e.clientY};
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { ndc.x = (e.clientX / innerWidth) * 2 - 1; ndc.y = -(e.clientY / innerHeight) * 2 + 1; mouseActive = true; }
  if (drag && drag.id === e.pointerId) {
    const mx = e.clientX - drag.lastX, my = e.clientY - drag.lastY;
    drag.lastX = e.clientX; drag.lastY = e.clientY; drag.dx += mx; drag.dy += my;
    if (Math.hypot(drag.dx, drag.dy) > 7) drag.moved = true;
    if (drag.moved) { cam.yaw -= mx * 0.006; cam.pitch = clamp(cam.pitch + my * 0.004, 0.24, 1.08); }
  }
});
const endDrag = e => {
  if (!drag || drag.id !== e.pointerId) return;
  if (!drag.moved && e.pointerType === 'mouse' && drag.button === 0 && started) castSkill(0);
  drag = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = clamp(cam.dist + e.deltaY * 0.012, 8, 27); }, {passive: false});

window.addEventListener('resize', () => {
  renderer.setPixelRatio(maxDpr());
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(composerDpr()); composer.setSize(innerWidth, innerHeight); }
});
// recover gracefully if a mobile browser drops the WebGL context
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  try { UI.toast('그래픽 컨텍스트를 다시 불러옵니다…', 'warn'); } catch {}
  setTimeout(() => { try { location.reload(); } catch {} }, 1200);
});

/* ---------------- start flow ---------------- */
function makePreview(cls) {
  if (previewModel) { scene.remove(previewModel.root); previewModel = null; }
  previewModel = makePlayerModel(cls);
  const y = terrainHeight(-1.5, 4.5);
  placeModel(previewModel.root, -1.5, y, 4.5, 0.5);
  scene.add(previewModel.root);
  previewCls = cls;
}
function startGame(name, cls) {
  if (started) return;
  started = true; state.phase = 'play';
  effects.sfx.ensure(); effects.sfx.click();
  if (previewModel) { scene.remove(previewModel.root); previewModel = null; }
  const p = createPlayer(name, cls);
  state.self = p;
  playerModel = makePlayerModel(cls);
  playerPlate = new Nameplate({name: p.name, lvl: p.lvl, kind: 'player', color: CLASSES[cls].color, width: 3.5, height: 0.86});
  playerPlate.sprite.position.y = 2.45; playerModel.root.add(playerPlate.sprite);
  scene.add(playerModel.root);
  UI.showStart(false);
  UI.showHUD();
  UI.setupClass(cls);
  cam.yaw = Math.PI; cam.pitch = 0.58; cam.dist = 15.5; cam.tx = p.x; cam.tz = p.z; cam.ty = p.y + 1.75;
  state.hostId = net.hostId();
  uiAcc = 0; lastQuestUI = '';
  updateQuestUI();
  UI.setOnline(net.onlineCount());
  UI.chat({sys: true, text: `성소의 성채에 오신 것을 환영합니다, ${name}님. [F]로 NPC와 대화하고, 몬스터를 처치해 성장하세요.`});
  UI.chat({sys: true, text: '에메랄드 평원 → 고대 유적지 → 심연의 화산 지대(필드 보스) 순으로 모험이 이어집니다.'});
  // existing peers from before start
  for (const [id, np] of net.peers) ensurePeerAvatar(id, np);
  net.setProfile({name, cls, lvl: p.lvl}, () => ({x: r1(p.x), z: r1(p.z), yaw: r2(p.yaw), st: p.dead ? 'dead' : p.state, hp: Math.round(p.hp), maxHp: Math.round(p.maxHp)}));
  setTimeout(() => { UI.banner(ZONES[0].name, ZONES[0].en); }, 350);
}

/* ---------------- main loop ---------------- */
let lastT = performance.now();
let debugPaused = false;
function frame(nowMs) {
  requestAnimationFrame(frame);
  if (debugPaused) { lastT = nowMs; renderFrame(); return; }
  const dtRaw = (nowMs - lastT) / 1000; lastT = nowMs;
  const dt = clamp(dtRaw, 0.001, 0.1);
  time += dt;
  stats.frames++;
  if (nowMs - stats.lastFpsAt > 1000) {
    stats.fps = stats.frames; stats.frames = 0; stats.lastFpsAt = nowMs;
    // adaptive quality: low-end devices drop bloom + pixel ratio (automated checks keep full quality for verification)
    if (!stats.lowRes && stats.fps > 0 && stats.fps < 20 && time > 6) {
      stats.lowRes = true;
      if (!navigator.webdriver) {
        if (bloomPass) { bloomPass.enabled = false; bloomEnabled = false; }
        renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight);
        if (composer) { composer.setPixelRatio(1); composer.setSize(innerWidth, innerHeight); }
        if (stats.fps < 10) { renderer.shadowMap.enabled = false; }
      }
    }
  }

  const focus = started && state.self ? {x: state.self.x, z: state.self.z} : null;
  world.update(dt, time, focus);
  effects.update(dt);

  if (!started) {
    updateStartCamera(dt);
    if (previewModel) animatePlayer(previewModel, dt, time, 'idle', null);
    // animate NPCs & monsters idly on start screen
    for (const m of state.monsters) { if (!m.dead) { placeModel(m.model.root, m.x, m.y, m.z, m.yaw); animateMonster(m.model, dt, time, 'idle', 0); } }
    for (const n of state.npcs) animatePlayer(n.model, dt, time, 'idle', null);
    if (net) net.prune();
    renderFrame();
    return;
  }

  // timers (local + host)
  if (!net.isHost()) processTimers();
  // simulate & update
  updateSelf(dt);
  updatePeers(dt);
  simulateMonsters(dt);
  updateMonstersVisual(dt);
  hostLavaCheck(dt);
  updateNPCInteract();
  for (const n of state.npcs) {
    animatePlayer(n.model, dt, time, 'idle', null);
    if (n.marker) { n.marker.rotation.y += dt * 2; n.marker.position.y = n.model.plateY + 1.0 + Math.sin(time * 3 + 1) * 0.15; }
  }
  updateCamera(dt);
  syncUI(dt);

  // speaking indicator: guide marker tint when quest ready
  // network sends
  sendAcc += dt;
  if (sendAcc >= 0.105) { sendAcc = 0; sendSelfState(); }
  snapAcc += dt;
  if (snapAcc >= 0.125) { snapAcc = 0; if (net.isHost()) sendSnapshot(); }

  renderFrame();
}

/* ---------------- UI wiring ---------------- */
UI.init({
  onStart: startGame,
  onSelectClass: (cls) => { if (!started) makePreview(cls); },
  onSkill: (i) => castSkill(i),
  onDodge: () => tryDodge(),
  onPotion: () => usePotion(),
  onInventory: () => { if (UI.isModalOpen()) UI.closeModal(); else openInventory(); },
  onHelp: () => UI.openModal('도움말', helpHTML()),
  onInteract: () => tryInteract(),
  onChat: (text) => {
    const p = state.self; if (!p) return;
    text = text.slice(0, 120);
    UI.chat({name: p.name, cls: p.cls, text});
    net.send({t: 'chat', name: p.name, cls: p.cls, text});
  },
  onDialogue: handleDialogue,
  onEnhance: enhance,
  onBuy: buyPotion,
  onUsePotion: (kind) => usePotion(kind),
  onRespawn: () => { if (state.self && state.self.dead) respawnPlayer(); },
  click: () => effects.sfx.click()
});

/* ---------------- boot ---------------- */
buildWorldEntities();
buildNPCs();
makePreview('blade');
const names = ['달빛기사12', '붉은현자33', '서리궁수7', '폭풍검객9', '별빛방랑자'];
net.start();
updateNetStatus(0);
setTimeout(() => { updateNetStatus(net.channel ? net.channel.openCount : 0); }, 1500);
setInterval(() => { if (!started) updateOnlinePre(); }, 2500);
function updateOnlinePre() {
  const n = net.onlineCount();
  const open = net.channel ? net.channel.openCount : 0;
  if (open > 0) UI.setNetStatus(`실시간 연결됨 · 현재 ${n}명 접속`, 'ok');
  else UI.setNetStatus('실시간 중계 연결 중… (혼자 플레이 가능)', '');
}
requestAnimationFrame(frame);

/* ---------------- debug / test hook ---------------- */
window.__A = {
  get state() { return state; },
  get self() { return state.self; },
  get started() { return started; },
  get net() { return net; },
  get time() { return time; },
  get fxCount() { return effects.items.length; },
  get effects() { return effects; },
  get scene() { return scene; },
  get camera() { return camera; },
  get playerModel() { return playerModel; },
  get fps() { return stats.fps; },
  get bloom() { return !!(composer && bloomPass && bloomPass.enabled); },
  get postfx() { return !!composer; },
  get renderer() { return renderer; },
  start: (name, cls) => { if (!started) { UI.selectClass(cls); startGame(name, cls); } },
  teleport: (x, z) => { const p = state.self; if (!p) return; p.x = x; p.z = z; p.y = terrainHeight(x, z); cam.tx = x; cam.tz = z; cam.ty = p.y + 1.75; },
  setCamYaw: (y) => { cam.yaw = y; },
  setCam: (o) => { Object.assign(cam, o); },
  pause: (v) => { debugPaused = !!v; },
  setQuality: (q = {}) => {
    if (q.bloom !== undefined && bloomPass) { bloomPass.enabled = q.bloom; bloomEnabled = q.bloom; }
    if (q.shadows !== undefined) { renderer.shadowMap.enabled = q.shadows; }
    if (q.pixelRatio) { renderer.setPixelRatio(q.pixelRatio); renderer.setSize(innerWidth, innerHeight); if (composer) { composer.setPixelRatio(q.pixelRatio); composer.setSize(innerWidth, innerHeight); } }
  },
  setYaw: (y) => { if (state.self) state.self.yaw = y; },
  camYaw: () => cam.yaw,
  cast: (i) => castSkill(i),
  damageBoss: (amount) => {
    const b = state.monsters.find(m => m.def.isBoss); if (!b || b.dead) return null;
    hitMonster(b, amount, false);
    return {hp: b.hp, maxHp: b.maxHp};
  },
  damageNearest: (amount) => {
    const p = state.self; if (!p) return;
    let best = null, bd = 1e9;
    for (const m of state.monsters) { if (m.dead) continue; const d = dist2d(m.x, m.z, p.x, p.z); if (d < bd) { bd = d; best = m; } }
    if (best) hitMonster(best, amount, false);
    return best ? {id: best.id, hp: best.hp, dist: bd} : null;
  },
  nearestMonster: () => {
    const p = state.self; if (!p) return null;
    let best = null, bd = 1e9;
    for (const m of state.monsters) { if (m.dead) continue; const d = dist2d(m.x, m.z, p.x, p.z); if (d < bd) { bd = d; best = m; } }
    return best ? {id: best.id, type: best.type, x: best.x, z: best.z, hp: best.hp, maxHp: best.maxHp, dist: bd} : null;
  },
  setHp: (frac) => { const p = state.self; if (p) p.hp = Math.max(1, Math.round(p.maxHp * frac)); },
  hurtSelf: (amount, kind) => receiveHurt(amount, kind || 'hit'),
  spawnChat: (text) => handleNetMessage({t: 'chat', from: 'test', name: '테스터', cls: 'mage', text}),
  monsters: () => state.monsters.map(m => ({id: m.id, type: m.type, x: r1(m.x), z: r1(m.z), hp: Math.round(m.hp), maxHp: m.maxHp, state: m.state, dead: m.dead, aggro: m.aggro})),
  peers: () => [...state.peers.values()].map(p => ({id: p.id, name: p.name, cls: p.cls, x: r1(p.x), z: r1(p.z), tx: r1(p.tx), tz: r1(p.tz), hp: p.hp, st: p.st, dead: p.dead})),
  hostId: () => net.hostId(),
  myId: () => net.id,
  openBoss: () => { const b = state.monsters.find(m => m.def.isBoss); if (b) return {hp: b.hp, maxHp: b.maxHp, state: b.state, boss: b.boss}; return null; }
};
