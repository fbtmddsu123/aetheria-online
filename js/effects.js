/* AETHERIA ONLINE — combat VFX, floating numbers, particles, telegraphs, projectiles, audio */
import * as THREE from 'three';
import {clamp, lerp, terrainHeight} from './config.js';

const FONT = "'Noto Sans KR','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

/* ---------------- Tiny WebAudio synth ---------------- */
export class SFX {
  constructor() { this.ctx = null; this.master = null; this.enabled = true; }
  ensure() {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.32; this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch { return null; }
  }
  tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
    const ctx = this.ensure(); if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  noise(dur, gain = 0.2, filterFreq = 800, delay = 0) {
    const ctx = this.ensure(); if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t0);
  }
  hit() { this.noise(0.08, 0.25, 1200); this.tone(180, 0.08, 'square', 0.08, 90); }
  slash() { this.noise(0.14, 0.22, 2600); this.tone(520, 0.1, 'sawtooth', 0.05, 180); }
  crit() { this.hit(); this.tone(880, 0.16, 'triangle', 0.12, 1320); }
  arrow() { this.tone(740, 0.08, 'triangle', 0.07, 420); }
  magic() { this.tone(520, 0.2, 'sine', 0.1, 980); }
  frost() { this.tone(1200, 0.35, 'sine', 0.1, 320); this.noise(0.3, 0.12, 3200); }
  explode() { this.noise(0.5, 0.4, 420); this.tone(110, 0.4, 'sawtooth', 0.14, 40); }
  dash() { this.noise(0.18, 0.2, 1400); this.tone(300, 0.15, 'sine', 0.06, 700); }
  hurt() { this.tone(220, 0.16, 'square', 0.09, 110); this.noise(0.1, 0.14, 700); }
  heal() { this.tone(520, 0.18, 'sine', 0.09, 780); this.tone(780, 0.25, 'sine', 0.07, 1040, 0.1); }
  coin() { this.tone(1040, 0.08, 'triangle', 0.07); this.tone(1560, 0.12, 'triangle', 0.06, null, 0.06); }
  levelup() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.11, null, i * 0.09)); }
  roar() { this.tone(70, 0.9, 'sawtooth', 0.22, 38); this.noise(0.9, 0.3, 240); }
  tele() { this.tone(880, 0.12, 'square', 0.04, 660); }
  click() { this.tone(660, 0.05, 'triangle', 0.05); }
  death() { this.tone(330, 0.6, 'sawtooth', 0.12, 60); }
}

/* ---------------- Effects ---------------- */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.sfx = new SFX();
    this.onShake = null;
  }
  add(item) { item.t = 0; this.items.push(item); return item; }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      let alive = true;
      try { if (it.update) alive = it.update(it.t, dt) !== false; } catch (e) { alive = false; }
      if (!alive || it.t >= (it.life ?? 999)) {
        try { it.dispose && it.dispose(); } catch {}
        if (it.obj && it.obj.parent) it.obj.parent.remove(it.obj);
        this.items.splice(i, 1);
      }
    }
  }
  shake(amp, dur = 0.25) { if (this.onShake) this.onShake(amp, dur); }

  /* --- floating combat text --- */
  floatText(text, x, y, z, {color = '#ffffff', size = 1, crit = false, life = 0.95, rise = 1.9} = {}) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
    const ctx = cv.getContext('2d');
    ctx.font = `900 ${crit ? 104 : 84}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = crit ? 16 : 12; ctx.strokeStyle = 'rgba(6,8,18,0.9)';
    ctx.strokeText(text, 256, 84); ctx.fillStyle = color; ctx.fillText(text, 256, 84);
    if (crit) { ctx.fillStyle = 'rgba(255,230,120,0.9)'; ctx.font = `900 30px ${FONT}`; ctx.fillText('✦ 치명타 ✦', 256, 26); }
    const tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, transparent: true, depthTest: false, depthWrite: false}));
    const sc = (crit ? 1.5 : 1.05) * size;
    sp.scale.set(3.2 * sc, 1.0 * sc, 1); sp.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.4);
    sp.renderOrder = 30; this.scene.add(sp);
    const self = this;
    return this.add({
      obj: sp, life,
      update(t, dt) {
        const k = t / life;
        sp.position.y += dt * rise * (1 - k * 0.6);
        sp.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        const pop = 1 + Math.max(0, 0.35 - t) * 1.6;
        sp.scale.set(3.2 * sc * pop, 1.0 * sc * pop, 1);
      },
      dispose() { tex.dispose(); sp.material.dispose(); }
    });
  }

  /* --- particle burst --- */
  burst(x, y, z, color = 0xffd27a, count = 16, {speed = 5, size = 0.26, life = 0.55, gravity = 9, spread = 1} = {}) {
    const pos = new Float32Array(count * 3), vel = [];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - 0.2, s = speed * (0.4 + Math.random() * 0.8);
      vel.push([Math.cos(a) * Math.cos(e) * s * spread, Math.sin(e) * s + speed * 0.35, Math.sin(a) * Math.cos(e) * s * spread]);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({color, size, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false});
    const pts = new THREE.Points(geo, mat); this.scene.add(pts);
    return this.add({
      obj: pts, life,
      update(t, dt) {
        const arr = geo.attributes.position.array;
        for (let i = 0; i < count; i++) {
          vel[i][1] -= gravity * dt;
          arr[i * 3] += vel[i][0] * dt; arr[i * 3 + 1] += vel[i][1] * dt; arr[i * 3 + 2] += vel[i][2] * dt;
        }
        geo.attributes.position.needsUpdate = true;
        mat.opacity = Math.max(0, 1 - t / life);
      },
      dispose() { geo.dispose(); mat.dispose(); }
    });
  }

  /* --- melee slash arc --- */
  slash(x, z, yaw, radius = 3.5, arc = 2.1, color = 0xffe1b0, life = 0.22) {
    const geo = new THREE.RingGeometry(radius * 0.42, radius, 22, 1, -Math.PI / 2 - arc / 2, arc);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false});
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, terrainHeight(x, z) + 0.9, z); m.rotation.y = yaw;
    this.scene.add(m);
    return this.add({
      obj: m, life,
      update(t) {
        const k = t / life;
        m.scale.setScalar(0.82 + k * 0.32);
        mat.opacity = (1 - k) * 0.95;
        m.rotation.y = yaw + (k - 0.5) * 0.55;
      },
      dispose() { geo.dispose(); mat.dispose(); }
    });
  }

  /* --- expanding ring shockwave --- */
  shockwave(x, z, r0, r1, color = 0xffc27a, life = 0.45, yOff = 0.14) {
    const geo = new THREE.RingGeometry(0.82, 1, 40);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false});
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, terrainHeight(x, z) + yOff, z);
    this.scene.add(m);
    return this.add({
      obj: m, life,
      update(t) {
        const k = t / life;
        const r = lerp(r0, r1, 1 - Math.pow(1 - k, 2.2));
        m.scale.set(r, 1, r); mat.opacity = (1 - k) * 0.9;
      },
      dispose() { geo.dispose(); mat.dispose(); }
    });
  }

  /* --- filled ground circle explosion flash --- */
  explosion(x, z, radius, color = 0xff8a3a, {life = 0.45, shake = 0.5} = {}) {
    const y = terrainHeight(x, z);
    const geo = new THREE.CircleGeometry(1, 28); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide});
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y + 0.2, z); this.scene.add(m);
    this.add({ obj: m, life, update(t) { const k = t / life; m.scale.setScalar(radius * (0.35 + k * 0.75)); mat.opacity = (1 - k) * 0.85; }, dispose() { geo.dispose(); mat.dispose(); } });
    // rising flash column
    const sg = new THREE.SphereGeometry(1, 12, 8);
    const sm = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false});
    const s = new THREE.Mesh(sg, sm); s.position.set(x, y + 1.2, z); this.scene.add(s);
    this.add({ obj: s, life: life * 0.8, update(t) { const k = t / (life * 0.8); s.scale.setScalar(radius * (0.25 + k * 0.45)); s.position.y = y + 1 + k * 3; sm.opacity = (1 - k) * 0.6; }, dispose() { sg.dispose(); sm.dispose(); } });
    this.shockwave(x, z, radius * 0.3, radius * 1.25, color, life * 1.1, 0.16);
    this.burst(x, y + 1.5, z, color, 26, {speed: radius * 2.6, size: 0.36, life: 0.6});
    this.burst(x, y + 0.6, z, 0x3a2a26, 10, {speed: radius * 1.2, size: 0.5, life: 0.8, gravity: 4});
    this.shake(shake, 0.3);
  }

  /* --- ground telegraph indicators --- */
  _teleGroup(x, z) {
    const g = new THREE.Group();
    const y = terrainHeight(x, z) + 0.15;
    g.position.set(x, y, z);
    this.scene.add(g);
    return g;
  }
  telegraphCircle(x, z, radius, duration, color = 0xff3b30) {
    const g = this._teleGroup(x, z);
    const fillG = new THREE.CircleGeometry(1, 32); fillG.rotateX(-Math.PI / 2);
    const fillM = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide});
    const fill = new THREE.Mesh(fillG, fillM); fill.scale.set(radius, 1, radius); g.add(fill);
    const ringG = new THREE.RingGeometry(0.92, 1, 36); ringG.rotateX(-Math.PI / 2);
    const ringM = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide});
    const ring = new THREE.Mesh(ringG, ringM); ring.scale.set(radius, 1, radius); g.add(ring);
    return this.add({
      obj: g, life: duration,
      update(t, dt) {
        const k = clamp(t / duration, 0, 1);
        fillM.opacity = 0.14 + k * 0.42;
        fill.scale.set(radius * (0.35 + k * 0.65), 1, radius * (0.35 + k * 0.65));
        ringM.opacity = 0.55 + Math.sin(t * 22) * 0.3;
      },
      dispose() { fillG.dispose(); fillM.dispose(); ringG.dispose(); ringM.dispose(); }
    });
  }
  telegraphCone(x, z, yaw, radius, halfAngle, duration, color = 0xff3b30) {
    const g = this._teleGroup(x, z); g.rotation.y = yaw;
    const start = -Math.PI / 2 - halfAngle, len = halfAngle * 2;
    const fillG = new THREE.CircleGeometry(1, 26, start, len); fillG.rotateX(-Math.PI / 2);
    const fillM = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide});
    const fill = new THREE.Mesh(fillG, fillM); fill.scale.set(radius, 1, radius); g.add(fill);
    const ringG = new THREE.RingGeometry(0.94, 1, 26, 1, start, len); ringG.rotateX(-Math.PI / 2);
    const ringM = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide});
    const ring = new THREE.Mesh(ringG, ringM); ring.scale.set(radius, 1, radius); g.add(ring);
    return this.add({
      obj: g, life: duration,
      update(t) {
        const k = clamp(t / duration, 0, 1);
        fillM.opacity = 0.16 + k * 0.44;
        ringM.opacity = 0.55 + Math.sin(t * 22) * 0.3;
      },
      dispose() { fillG.dispose(); fillM.dispose(); ringG.dispose(); ringM.dispose(); }
    });
  }
  telegraphLine(x, z, yaw, length, width, duration, color = 0xffb347) {
    const g = new THREE.Group(); g.position.set(x, terrainHeight(x, z) + 0.15, z); g.rotation.y = yaw; this.scene.add(g);
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(Math.PI / 2); pg.translate(0, 0, 0.5);
    const pm = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide});
    const fill = new THREE.Mesh(pg, pm); fill.scale.set(width, 1, length); g.add(fill);
    const eg = new THREE.RingGeometry(0.985, 1, 4, 1, 0, Math.PI * 2); eg.rotateX(Math.PI / 2); // square outline via plane edges instead
    const edgeM = new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide});
    const e1 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1), edgeM); e1.rotation.x = Math.PI / 2; e1.position.set(-width / 2, 0.02, length / 2); e1.scale.y = length; g.add(e1);
    const e2 = e1.clone(); e2.position.x = width / 2; g.add(e2);
    const e3 = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.16), edgeM); e3.rotation.x = Math.PI / 2; e3.position.set(0, 0.02, length); g.add(e3);
    return this.add({
      obj: g, life: duration,
      update(t) { const k = clamp(t / duration, 0, 1); pm.opacity = 0.15 + k * 0.35; edgeM.opacity = 0.6 + Math.sin(t * 20) * 0.25; },
      dispose() { pg.dispose(); pm.dispose(); eg.dispose(); edgeM.dispose(); e1.geometry.dispose(); e3.geometry.dispose(); }
    });
  }

  /* --- projectile --- */
  projectile({x, y, z, dx, dz, speed = 24, color = 0x9be8ff, size = 0.24, shape = 'orb', life = 2.2, homing = null, onHit = null, onExpire = null, trailColor = null, pierce = false}) {
    const g = new THREE.Group();
    let mesh;
    if (shape === 'arrow') {
      const arrowM = new THREE.MeshStandardMaterial({color: 0xdff5e4, emissive: 0x4ade80, emissiveIntensity: 1.4, roughness: 0.3, metalness: 0.4});
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.15), arrowM); g.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 5), arrowM); tip.rotation.x = Math.PI / 2; tip.position.z = 0.72; g.add(tip);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.28), new THREE.MeshStandardMaterial({color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 1.2})); tail.position.z = -0.5; g.add(tail);
    } else {
      const sm = new THREE.MeshStandardMaterial({color, emissive: color, emissiveIntensity: 2.4, roughness: 0.2});
      mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), sm); g.add(mesh);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(size * 1.7, 10, 8), new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false})); g.add(halo);
    }
    g.position.set(x, y, z);
    let dir = new THREE.Vector3(dx, 0, dz).normalize();
    g.rotation.y = Math.atan2(dir.x, dir.z);
    this.scene.add(g);
    const self = this;
    const state = {x, y, z, dir, hit: new Set(), dead: false, t: 0};
    let trailAcc = 0;
    const item = this.add({
      obj: g, life,
      update(t, dt) {
        state.t = t;
        if (state.dead) return false;
        if (homing) {
          const target = homing();
          if (target) {
            const tx = target.x - state.x, tz = target.z - state.z;
            const tl = Math.hypot(tx, tz) || 1;
            const tx2 = tx / tl, tz2 = tz / tl;
            const turn = Math.min(1, dt * 7.5);
            dir.x = lerp(dir.x, tx2, turn); dir.z = lerp(dir.z, tz2, turn);
            const dl = Math.hypot(dir.x, dir.z) || 1; dir.x /= dl; dir.z /= dl;
            state.y = lerp(state.y, target.y + 1.05, Math.min(1, dt * 6));
          }
        }
        state.x += dir.x * speed * dt; state.z += dir.z * speed * dt;
        g.position.set(state.x, state.y, state.z);
        g.rotation.y = Math.atan2(dir.x, dir.z);
        trailAcc += dt;
        if (trailAcc > 0.045) { trailAcc = 0; self.burst(state.x, state.y, state.z, trailColor ?? color, 3, {speed: 0.8, size: size * 0.9, life: 0.3, gravity: 0.5, spread: 0.5}); }
        // hit callback: returns true if projectile should be consumed
        if (onHit && onHit({x: state.x, y: state.y, z: state.z, dir, hitSet: state.hit, projectile: item})) {
          if (!pierce) { state.dead = true; return false; }
        }
        if (Math.hypot(state.x, state.z) > 125) { state.dead = true; return false; }
        return true;
      },
      dispose() {
        if (onExpire && !state.consumed) { try { onExpire(state); } catch {} }
        g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      }
    });
    return item;
  }

  /* --- meteor falling rock --- */
  meteorFall(x, z, radius, delay, onImpact) {
    const y0 = terrainHeight(x, z);
    const g = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), new THREE.MeshStandardMaterial({color: 0x4a2c1e, emissive: 0xff5a1e, emissiveIntensity: 2.6, roughness: 0.5, flatShading: true}));
    g.add(rock);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), new THREE.MeshBasicMaterial({color: 0xff8a2e, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false}));
    g.add(halo);
    g.position.set(x, y0 + 22, z); this.scene.add(g);
    const self = this;
    return this.add({
      obj: g, life: delay,
      update(t, dt) {
        const k = clamp(t / delay, 0, 1);
        g.position.y = y0 + 22 * (1 - k * k);
        g.rotation.x += dt * 4; g.rotation.y += dt * 3;
        if (Math.random() < 0.8) self.burst(g.position.x, g.position.y, g.position.z, 0xff7a22, 3, {speed: 1.2, size: 0.42, life: 0.35, gravity: -1.5});
      },
      dispose() {
        if (onImpact) { try { onImpact(); } catch {} }
        g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      }
    });
  }

  /* --- falling arrow volley visuals (non-blocking) --- */
  arrowVolley(x, z, yaw, length, width, delay, onImpact) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const self = this;
    for (let i = 0; i < 18; i++) {
      const along = Math.random() * length, off = (Math.random() - 0.5) * width;
      const px = x + fx * along + rx * off, pz = z + fz * along + rz * off;
      const py = terrainHeight(px, pz);
      const start = delay * (0.65 + Math.random() * 0.35);
      const g = new THREE.Group();
      const am = new THREE.MeshStandardMaterial({color: 0xdff5e4, emissive: 0x4ade80, emissiveIntensity: 1.6, roughness: 0.3});
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 4), am); g.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 4), am); tip.position.y = -0.8; tip.rotation.x = Math.PI; g.add(tip);
      g.position.set(px, py + 16, pz); g.rotation.z = 0.1; self.scene.add(g);
      self.add({
        obj: g, life: start,
        update(t, dt) { const k = clamp(t / start, 0, 1); g.position.y = py + 16 * (1 - k * k); },
        dispose() { if (onImpact && i % 3 === 0) { try { onImpact(px, pz); } catch {} } g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
      });
    }
  }
}
