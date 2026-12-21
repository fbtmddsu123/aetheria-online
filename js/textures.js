/* =========================================================
   AETHERIA ONLINE — procedural high-res PBR texture library
   All textures are generated at runtime on <canvas> (no external images):
   Color map + Sobel normal map + roughness map, plus FX sprites and PMREM env.
   ========================================================= */
import * as THREE from 'three';
import {clamp, lerp, ZONES, zoneWeights} from './config.js';

export const T = {};          // named texture sets + fx textures
let ANISO = 4;
let ENV_MAP = null;

export function setAnisotropy(a) { ANISO = Math.max(1, a | 0); }
export function setEnvMap(t) { ENV_MAP = t; }
export function getEnvMap() { return ENV_MAP; }

/* ---------------- noise ---------------- */
function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function pnoise(x, y, per, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = n => ((n % per) + per) % per;
  const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function pfbm(u, v, freq, seed, oct = 4) {
  let s = 0, a = 0.5, n = 0, f = Math.max(1, freq | 0);
  for (let i = 0; i < oct; i++) { s += pnoise(u * f, v * f, f, seed + i * 37) * a; n += a; a *= 0.5; f *= 2; }
  return s / n;
}

/* ---------------- canvas helpers ---------------- */
function mkCanvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function heightToNormal(h, size, strength = 2.4) {
  const c = mkCanvas(size); const ctx = c.getContext('2d'); const img = ctx.createImageData(size, size); const d = img.data;
  for (let y = 0; y < size; y++) {
    const y0 = ((y - 1 + size) % size) * size, y1 = ((y + 1) % size) * size, yr = y * size;
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size;
      const l = h[yr + xl], r = h[yr + xr], up = h[y0 + x], dn = h[y1 + x];
      let nx = (l - r) * strength, ny = (dn - up) * strength, nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz); nx *= inv; ny *= inv; nz *= inv;
      const i = (yr + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0); return c;
}

function canvasTex(c, {srgb = true, repeat = [1, 1], flipY = true, wrap = true} = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = ANISO; t.flipY = flipY;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  return t;
}

/* Build a Color + Normal + Roughness (+ optional Emissive) texture set from a per-pixel shader fn.
   fn(u, v) -> [r,g,b, height(0..1), rough(0..1), [er,eg,eb]?]  (colors 0..1, sRGB-ish) */
function buildSet(name, size, fn, opts = {}) {
  const colorC = mkCanvas(size), nrmH = new Float32Array(size * size), roughC = mkCanvas(size);
  const ctxC = colorC.getContext('2d'), imgC = ctxC.createImageData(size, size), dC = imgC.data;
  const ctxR = roughC.getContext('2d'), imgR = ctxR.createImageData(size, size), dR = imgR.data;
  const hasEm = !!opts.emissive; let imgE, dE, ctxE;
  if (hasEm) { ctxE = mkCanvas(size).getContext('2d'); imgE = ctxE.createImageData(size, size); dE = imgE.data; }
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const r = fn(u, v, x, y);
      const i4 = (y * size + x) * 4;
      dC[i4] = clamp(r[0], 0, 1) * 255; dC[i4 + 1] = clamp(r[1], 0, 1) * 255; dC[i4 + 2] = clamp(r[2], 0, 1) * 255; dC[i4 + 3] = 255;
      nrmH[y * size + x] = r[3];
      const rv = clamp(r[4], 0, 1) * 255;
      dR[i4] = dR[i4 + 1] = dR[i4 + 2] = rv; dR[i4 + 3] = 255;
      if (hasEm) { const e = r[5] || [0, 0, 0]; dE[i4] = clamp(e[0], 0, 1) * 255; dE[i4 + 1] = clamp(e[1], 0, 1) * 255; dE[i4 + 2] = clamp(e[2], 0, 1) * 255; dE[i4 + 3] = 255; }
    }
  }
  ctxC.putImageData(imgC, 0, 0); ctxR.putImageData(imgR, 0, 0);
  const set = {
    map: canvasTex(colorC, {srgb: true}),
    normalMap: canvasTex(heightToNormal(nrmH, size, opts.normalStrength ?? 2.6), {srgb: false}),
    roughnessMap: canvasTex(roughC, {srgb: false})
  };
  if (hasEm) { ctxE.putImageData(imgE, 0, 0); set.emissiveMap = canvasTex(ctxE.canvas, {srgb: true}); }
  T[name] = set;
  return set;
}

/* ---------------- FX canvas textures ---------------- */
function buildFxTextures() {
  // soft glow dot
  {
    const c = mkCanvas(128), x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.85)'); g.addColorStop(0.55, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    T.fxGlow = canvasTex(c, {srgb: true, wrap: false});
  }
  // soft blob shadow
  {
    const c = mkCanvas(128), x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.72)'); g.addColorStop(0.55, 'rgba(0,0,0,0.38)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    T.fxShadow = new THREE.CanvasTexture(c); T.fxShadow.colorSpace = THREE.SRGBColorSpace;
  }
  // slash ribbon gradient (u along arc, v across thickness)
  {
    const c = mkCanvas(256, 64), x = c.getContext('2d');
    const img = x.createImageData(256, 64), d = img.data;
    for (let yy = 0; yy < 64; yy++) for (let xx = 0; xx < 256; xx++) {
      const u = xx / 255, v = yy / 63;
      const edge = Math.sin(v * Math.PI);
      let a = Math.pow(edge, 1.8) * Math.pow(Math.sin(clamp(u, 0, 1) * Math.PI), 0.7);
      const core = Math.pow(edge, 6) * Math.sin(u * Math.PI);
      const w = clamp(0.72 + core * 0.28 + a * 0.2, 0, 1);
      const i = (yy * 256 + xx) * 4; d[i] = d[i + 1] = d[i + 2] = 255 * w; d[i + 3] = clamp(a * 1.25, 0, 1) * 255;
    }
    x.putImageData(img, 0, 0); T.fxSlash = canvasTex(c, {srgb: true, wrap: false});
  }
  // spatial cleave streak: white-hot core + jagged crimson edge, elongated
  {
    const c = mkCanvas(512, 96), x = c.getContext('2d');
    const img = x.createImageData(512, 96), d = img.data;
    for (let yy = 0; yy < 96; yy++) for (let xx = 0; xx < 512; xx++) {
      const u = xx / 511, v = (yy / 95) * 2 - 1;
      const taper = Math.pow(Math.sin(u * Math.PI), 0.55);
      const jag = (hash(xx >> 2, 17, 5) - 0.5) * 0.22 * (1 - Math.abs(taper - 0.5) * 1.2);
      const dv = Math.abs(v + jag) / Math.max(0.001, taper);
      const core = Math.exp(-dv * dv * 260);
      const glow = Math.exp(-dv * dv * 16);
      const outer = Math.exp(-dv * dv * 4.2);
      let r = clamp(core * 1.0 + glow * 1.0 + outer * 0.55, 0, 1);
      let g = clamp(core * 1.0 + glow * 0.28 + outer * 0.04, 0, 1);
      let b = clamp(core * 1.0 + glow * 0.42 + outer * 0.28, 0, 1);
      let a = clamp(core * 1.0 + glow * 0.85 + outer * 0.4, 0, 1);
      const i = (yy * 512 + xx) * 4; d[i] = r * 255; d[i + 1] = g * 255; d[i + 2] = b * 255; d[i + 3] = a * 255;
    }
    x.putImageData(img, 0, 0); T.fxCleave = canvasTex(c, {srgb: true, wrap: false});
  }
  // magic rune circle (alpha, white glyphs — tinted via material color)
  {
    const S = 512, c = mkCanvas(S), x = c.getContext('2d');
    x.clearRect(0, 0, S, S); x.translate(S / 2, S / 2);
    x.strokeStyle = '#ffffff'; x.fillStyle = '#ffffff'; x.lineCap = 'round';
    const ring = (r, w, dash) => { x.lineWidth = w; x.setLineDash(dash || []); x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); };
    ring(238, 5); ring(226, 2); ring(172, 4); ring(162, 1.6); ring(104, 3); ring(60, 2.2);
    // rune ticks between outer rings
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2; x.save(); x.rotate(a); x.translate(0, -200); x.lineWidth = 3.4; x.beginPath();
      if (i % 4 === 0) { x.moveTo(-8, 0); x.lineTo(0, -16); x.lineTo(8, 0); x.moveTo(0, -16); x.lineTo(0, 14); }
      else if (i % 2 === 0) { x.moveTo(-5, -10); x.lineTo(5, 10); x.moveTo(5, -10); x.lineTo(-5, 10); }
      else { x.moveTo(0, -10); x.lineTo(0, 10); } x.stroke(); x.restore();
    }
    // inner star/polygon
    x.lineWidth = 2.6; x.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 - Math.PI / 2, a2 = ((i + 2) / 6) * Math.PI * 2 - Math.PI / 2; if (i === 0) x.moveTo(Math.cos(a) * 162, Math.sin(a) * 162); x.lineTo(Math.cos(a2) * 162, Math.sin(a2) * 162); }
    x.stroke();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; x.save(); x.rotate(a); x.translate(0, -133); x.lineWidth = 4; x.beginPath(); x.moveTo(-10, -8); x.lineTo(0, 8); x.lineTo(10, -8); x.moveTo(-10, 4); x.lineTo(10, 4); x.stroke(); x.restore(); }
    x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 34, 0, Math.PI * 2); x.stroke();
    for (let i = 0; i < 4; i++) { x.save(); x.rotate(i * Math.PI / 2); x.beginPath(); x.arc(0, -46, 9, 0, Math.PI * 2); x.stroke(); x.restore(); }
    T.fxRuneCircle = canvasTex(c, {srgb: true, wrap: false});
  }
  // rune strip/slab glyph alpha
  {
    const S = 256, c = mkCanvas(S), x = c.getContext('2d');
    x.clearRect(0, 0, S, S);
    x.strokeStyle = '#ffffff'; x.lineWidth = 9; x.lineCap = 'round'; x.lineJoin = 'round';
    const rnd = (() => { let s = 991; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    for (let i = 0; i < 4; i++) {
      x.save(); x.translate(128, 40 + i * 58);
      x.beginPath(); x.moveTo(-70, 0); x.lineTo(-70, 14); x.moveTo(-70, 4); x.lineTo(70, -8); x.moveTo(70, -8); x.lineTo(70, 10);
      x.moveTo(-24, -14); x.lineTo(-8, 12); x.moveTo(14, -16); x.lineTo(30, 10); x.moveTo(-40, 16); x.lineTo(40, 20);
      x.stroke(); x.restore();
    }
    // corner dots
    for (const [px, py] of [[20, 20], [236, 20], [20, 236], [236, 236]]) { x.beginPath(); x.arc(px, py, 7, 0, 6.3); x.fill(); }
    T.fxRuneStrip = canvasTex(c, {srgb: true, wrap: false});
  }
  // cloud sprite
  {
    const S = 256, c = mkCanvas(S), x = c.getContext('2d');
    const rnd = (() => { let s = 4421; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    for (let i = 0; i < 22; i++) {
      const px = 40 + rnd() * 176, py = 90 + rnd() * 80, r = 28 + rnd() * 44;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 6.3); x.fill();
    }
    T.fxCloud = canvasTex(c, {srgb: true, wrap: false});
  }
  // grass tuft alpha texture (blade cluster)
  {
    const S = 128, c = mkCanvas(S), x = c.getContext('2d');
    x.clearRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const bx = 12 + ((i * 37) % 104), h = 48 + ((i * 53) % 64), lean = ((i * 29) % 34) - 17;
      const g = x.createLinearGradient(0, S, 0, S - h);
      g.addColorStop(0, 'rgb(52,132,62)'); g.addColorStop(0.55, 'rgb(96,186,92)'); g.addColorStop(1, 'rgb(168,226,122)');
      x.fillStyle = g; x.beginPath(); x.moveTo(bx - 3.2, S); x.quadraticCurveTo(bx + lean * 0.4, S - h * 0.6, bx + lean, S - h); x.quadraticCurveTo(bx + lean * 0.5 + 2.6, S - h * 0.5, bx + 3.2, S); x.closePath(); x.fill();
    }
    T.fxTuft = canvasTex(c, {srgb: true, wrap: false});
  }
  // bat/fire smoke puff? not needed
}

/* ---------------- texture set definitions ---------------- */
function buildTileSets() {
  buildSet('grass', 512, (u, v) => {
    const n1 = pfbm(u, v, 4, 11, 5), n2 = pfbm(u, v, 16, 23, 4), fine = pnoise(u * 192, v * 192, 192, 7);
    const patch = pfbm(u, v, 8, 31, 3);
    let r = 0.085 + patch * 0.075 + fine * 0.05, g = 0.27 + n1 * 0.24 + n2 * 0.13 + fine * 0.08, b = 0.085 + patch * 0.055;
    const dry = pnoise(u * 96, v * 96, 96, 91) > 0.88 ? 0.13 : 0;
    r += dry; g += dry * 0.55; b += dry * 0.1;
    return [r, g, b, 0.3 + n1 * 0.35 + fine * 0.3, 0.82 + fine * 0.12];
  }, {normalStrength: 3.2});

  buildSet('dirt', 256, (u, v) => {
    const n1 = pfbm(u, v, 4, 71, 5), n2 = pfbm(u, v, 16, 83, 3), peb = pnoise(u * 64, v * 64, 64, 5);
    const stone = peb > 0.86 ? 0.16 : 0;
    const c = 0.3 + n1 * 0.17 + n2 * 0.1;
    return [c + stone, c * 0.78 + stone * 0.9, c * 0.56 + stone * 0.8, 0.4 + n1 * 0.3 + (peb > 0.86 ? 0.25 : 0), 0.92 - stone * 0.3];
  }, {normalStrength: 3.4});

  buildSet('stonePaving', 512, (u, v) => {
    const N = 6; const cy = Math.floor(v * N); const ux = u * N + (cy % 2) * 0.5; const cx = Math.floor(ux) % N; const fu = ux - Math.floor(ux), fv = v * N - cy;
    const e = Math.min(fu, 1 - fu, fv, 1 - fv);
    const bevel = clamp((e - 0.018) / 0.075, 0, 1);
    const cell = hash(cx, cy % 2, 17);
    const n1 = pfbm(u, v, 8, 37, 4), crack = Math.abs(pfbm(u, v, 16, 51, 3) - 0.5);
    const wear = 0.72 + n1 * 0.34 + (cell - 0.5) * 0.16;
    let r = 0.52 * wear, g = 0.49 * wear, b = 0.43 * wear;
    let h = bevel * (0.78 + n1 * 0.22);
    // moss in mortar and scattered
    const moss = clamp((0.28 - e) * 6, 0, 1) * (pfbm(u, v, 6, 77, 3) > 0.44 ? 1 : 0.35) + (crack < 0.03 ? 0.4 : 0);
    r = lerp(r, 0.16, clamp(moss, 0, 1) * 0.75); g = lerp(g, 0.32, clamp(moss, 0, 1) * 0.8); b = lerp(b, 0.12, clamp(moss, 0, 1) * 0.7);
    h *= lerp(1, 0.72, clamp(moss, 0, 1) * 0.5);
    if (e < 0.018) { r *= 0.42; g *= 0.44; b *= 0.42; h *= 0.25; }
    return [r, g, b, h, 0.78 + cell * 0.14 - moss * 0.1];
  }, {normalStrength: 3.6});

  buildSet('stoneWall', 512, (u, v) => {
    const rows = 8, cols = 4; const cy = Math.floor(v * rows); const ux = u * cols + (cy % 2) * 0.5; const cx = Math.floor(ux) % cols; const fu = ux - Math.floor(ux), fv = v * rows - cy;
    const e = Math.min(fu, 1 - fu, fv, 1 - fv);
    const bevel = clamp((e - 0.02) / 0.09, 0, 1);
    const cell = hash(cx, cy, 29), n1 = pfbm(u, v, 8, 61, 4), ln = pfbm(u, v, 4, 91, 3);
    const w = 0.62 + (cell - 0.5) * 0.22 + n1 * 0.22;
    let r = 0.55 * w, g = 0.52 * w, b = 0.47 * w;
    const lichen = clamp((ln - 0.52) * 4, 0, 1) * bevel;
    r = lerp(r, 0.36, lichen * 0.4); g = lerp(g, 0.44, lichen * 0.45); b = lerp(b, 0.32, lichen * 0.4);
    const crack = Math.abs(pfbm(u, v, 16, 43, 3) - 0.5);
    const ck = crack < 0.022 ? 0.45 : 1;
    let h = bevel * (0.72 + n1 * 0.28) * ck;
    if (e < 0.02) { r *= 0.4; g *= 0.4; b *= 0.4; h *= 0.2; }
    return [r * ck, g * ck, b * ck, h, 0.82 + cell * 0.12];
  }, {normalStrength: 4.0});

  buildSet('roofTile', 256, (u, v) => {
    const cols = 8, rows = 8; const cy = Math.floor(v * rows); const ux = u * cols + (cy % 2) * 0.5; const cx = Math.floor(ux) % cols; const fu = ux - Math.floor(ux), fv = v * rows - cy;
    // scalloped tile: rounded lower edge
    const round = Math.sqrt(Math.max(0, 1 - Math.pow((fu - 0.5) * 2, 2) * 0.35));
    const tileEdge = fv;
    const shade = 0.52 + 0.34 * tileEdge + 0.1 * round + (hash(cx, cy, 59) - 0.5) * 0.14;
    const ridge = Math.min(1, Math.abs(fu - 0.5) * 7);
    const h = (0.35 + 0.5 * tileEdge) * round * (0.75 + 0.25 * ridge) + (fv < 0.07 ? -0.3 : 0);
    let c = clamp(shade, 0.22, 0.95);
    if (fv < 0.055) { c *= 0.5; } // overlap shadow
    return [c, c * 0.97, c * 0.93, clamp(h, 0, 1), 0.6 + (1 - tileEdge) * 0.25];
  }, {normalStrength: 4.4});

  buildSet('ancientStone', 256, (u, v) => {
    const n1 = pfbm(u, v, 4, 101, 5), n2 = pfbm(u, v, 16, 113, 3);
    const crack = Math.abs(pfbm(u, v, 8, 127, 4) - 0.5);
    const ck = crack < 0.018 ? 0.35 : 1;
    const blk = pnoise(u * 24, v * 24, 24, 137) > 0.82 ? 0.1 : 0;
    let r = (0.46 + n1 * 0.2 + blk) * ck, g = (0.45 + n1 * 0.19 + blk) * ck, b = (0.49 + n1 * 0.2 + blk) * ck;
    const moss = clamp((n2 - 0.5) * 4, 0, 1) * clamp((0.55 - n1) * 3, 0, 1);
    r = lerp(r, 0.22, moss * 0.6); g = lerp(g, 0.36, moss * 0.65); b = lerp(b, 0.2, moss * 0.6);
    return [r, g, b, clamp((0.55 + n1 * 0.3 + n2 * 0.15) * ck, 0, 1), 0.9];
  }, {normalStrength: 3.6});

  buildSet('basalt', 512, (u, v) => {
    const n1 = pfbm(u, v, 4, 151, 5), n2 = pfbm(u, v, 16, 163, 3);
    // cellular cracks via jittered worley grid (periodic over 6 cells)
    const G = 6; const gx = u * G, gy = v * G; const ix = Math.floor(gx), iy = Math.floor(gy);
    let f1 = 9, f2 = 9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx, cy = iy + dy; const wx = ((cx % G) + G) % G, wy = ((cy % G) + G) % G;
      const px = cx + 0.15 + hash(wx, wy, 7) * 0.7, py = cy + 0.15 + hash(wx, wy, 13) * 0.7;
      const d = Math.hypot(gx - px, gy - py);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    const crackW = f2 - f1;
    const crack = 1 - clamp(crackW / 0.042, 0, 1); // 1 at crack center
    const lava = Math.pow(crack, 2.0) * clamp(0.45 + n1 * 0.8, 0, 1);
    const w = 0.7 + n1 * 0.4 + n2 * 0.15;
    let r = 0.155 * w, g = 0.135 * w, b = 0.16 * w;
    const glowCol = [0.95, 0.32 + n1 * 0.26, 0.05];
    r = lerp(r, glowCol[0], lava * 0.9); g = lerp(g, glowCol[1], lava * 0.9); b = lerp(b, glowCol[2], lava * 0.9);
    const h = clamp(0.62 + n1 * 0.36 - crack * 0.5, 0, 1);
    return [r, g, b, h, 0.78 + n2 * 0.2, [lava, lava * (0.32 + n1 * 0.3), lava * 0.05]];
  }, {normalStrength: 3.8, emissive: true});

  buildSet('rock', 256, (u, v) => {
    const n1 = pfbm(u, v, 4, 201, 5), n2 = pfbm(u, v, 16, 213, 3);
    const c = 0.4 + n1 * 0.24 + n2 * 0.1;
    return [c, c * 0.98, c * 1.03, clamp(0.4 + n1 * 0.45 + n2 * 0.2, 0, 1), 0.9];
  }, {normalStrength: 4.2});

  buildSet('bark', 256, (u, v) => {
    const ridge = pfbm(u, v * 0.35, 8, 301, 4); // stretched vertical
    const fine = pnoise(u * 64, v * 16, 64, 311);
    const r = 0.24 + ridge * 0.14 + fine * 0.04;
    return [r, r * 0.74, r * 0.5, clamp(ridge * 0.8 + fine * 0.25, 0, 1), 0.95];
  }, {normalStrength: 4.6});

  buildSet('leaves', 256, (u, v) => {
    const n1 = pfbm(u, v, 8, 401, 4), n2 = pnoise(u * 64, v * 64, 64, 411);
    const c = 0.55 + n1 * 0.4;
    return [0.14 * c + n2 * 0.05, 0.42 * c + n2 * 0.1, 0.13 * c, clamp(n1 * 0.8 + n2 * 0.35, 0, 1), 0.85];
  }, {normalStrength: 3.2});

  buildSet('fur', 256, (u, v) => {
    const s1 = pnoise(u * 32, v * 8, 32, 501), s2 = pfbm(u, v, 8, 511, 3);
    const c = 0.62 + s1 * 0.26 + s2 * 0.12;
    return [c, c * 0.98, c * 0.95, clamp(s1 * 0.6 + s2 * 0.5, 0, 1), 0.92];
  }, {normalStrength: 4.0});

  buildSet('cloth', 128, (u, v) => {
    const wv = (Math.sin(u * Math.PI * 32) * 0.5 + 0.5) * (Math.sin(v * Math.PI * 32) * 0.5 + 0.5);
    const n = pfbm(u, v, 4, 601, 3);
    const c = 0.76 + wv * 0.14 + n * 0.12;
    return [c, c, c, 0.4 + wv * 0.45 + n * 0.15, 0.9];
  }, {normalStrength: 2.4});

  buildSet('metal', 128, (u, v) => {
    const brush = pnoise(u * 8, v * 96, 8, 701) * 0.5 + pnoise(u * 16, v * 128, 16, 711) * 0.5;
    const n = pfbm(u, v, 4, 721, 3);
    const c = 0.66 + brush * 0.22 + n * 0.08;
    return [c, c, c, 0.5 + brush * 0.4, 0.34 + brush * 0.2];
  }, {normalStrength: 1.6});

  buildSet('bone', 128, (u, v) => {
    const n = pfbm(u, v, 8, 801, 4), p = pnoise(u * 64, v * 64, 64, 811);
    const c = 0.72 + n * 0.2 - (p > 0.86 ? 0.22 : 0);
    return [c, c * 0.96, c * 0.84, 0.5 + n * 0.3 - (p > 0.86 ? 0.2 : 0), 0.72 + n * 0.2];
  }, {normalStrength: 2.8});

  buildSet('obsidian', 256, (u, v) => {
    const n = pfbm(u, v, 4, 901, 5), n2 = pfbm(u, v, 16, 913, 3);
    const crack = Math.abs(pfbm(u, v, 8, 927, 3) - 0.5) < 0.02 ? 1 : 0;
    const c = 0.16 + n * 0.16 + n2 * 0.08;
    const r = lerp(c * 0.95, 1.0, crack * 0.7), g = lerp(c * 0.85, 0.3, crack * 0.7), b = lerp(c * 1.1, 0.06, crack * 0.7);
    return [r, g, b, clamp(0.55 + n * 0.4, 0, 1), 0.22 + n2 * 0.2, [crack * 0.85, crack * 0.2, crack * 0.03]];
  }, {normalStrength: 2.6, emissive: true});

  buildSet('scale', 256, (u, v) => {
    // dragon / demon scale pattern with ember seams
    const cols = 8, rows = 10; const cy = Math.floor(v * rows); const ux = u * cols + (cy % 2) * 0.5; const cx = Math.floor(ux) % cols; const fu = ux - Math.floor(ux), fv = v * rows - cy;
    const dx = (fu - 0.5) * 2, dy = fv * 1.4;
    const r2 = dx * dx + dy * dy;
    const seam = clamp(1 - (1.0 - r2) * 4.2, 0, 1);
    const cell = hash(cx, cy, 951);
    const base = 0.17 + cell * 0.1 + (1 - r2 * 0.5) * 0.08;
    const em = Math.pow(clamp(seam, 0, 1), 2.2) * (0.35 + pfbm(u, v, 8, 961, 3) * 0.8);
    return [lerp(base * 1.05, 1.0, em * 0.85), lerp(base * 0.78, 0.36, em * 0.85), lerp(base * 0.95, 0.08, em * 0.85), clamp(1 - r2 * 0.45, 0, 1), 0.3 + cell * 0.25, [em * 0.95, em * 0.28, em * 0.04]];
  }, {normalStrength: 4.2, emissive: true});
}

/* ---------------- world ground splat texture (1024) ---------------- */
export function buildWorldGroundTexture(SIZE = 1024, extent = 130) {
  const c = mkCanvas(SIZE), ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE), d = img.data;
  for (let py = 0; py < SIZE; py++) {
    const v = py / SIZE, z = (v * 2 - 1) * extent;
    for (let px = 0; px < SIZE; px++) {
      const u = px / SIZE, x = (u * 2 - 1) * extent;
      const w = zoneWeights(x, z);
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < 4; k++) { const col = ZONES[k].ground; r += col[0] * w[k]; g += col[1] * w[k]; b += col[2] * w[k]; }
      // world-space multiscale noise (non-tiling, sampled over world coords)
      const n1 = pfbm(u, v, 16, 33, 5), n2 = pfbm(u, v, 64, 47, 4), n3 = pnoise(u * 512, v * 512, 512, 59);
      const variation = 0.62 + n1 * 0.38 + n2 * 0.18 + n3 * 0.09;
      r *= variation; g *= variation; b *= variation;
      // zone accents
      // plains: soft emerald patches (keep saturation natural)
      r = lerp(r, r + 0.045, w[1] * n1); g = lerp(g, g + 0.06, w[1] * n1); b = lerp(b, b + 0.028, w[1] * n1);
      // ruins: dusty violet-grey
      const ash = (1 - n1) * w[2]; r += ash * 0.05; g += ash * 0.045; b += ash * 0.06;
      // caldera: glowing ash cracks (baked faintly; real glow comes from drape mesh)
      const crack = Math.pow(clamp(1 - Math.abs(pfbm(u, v, 32, 77, 3) - 0.5) * 14, 0, 1), 2) * w[3];
      r += crack * 0.55; g += crack * 0.15; b += crack * 0.03;
      const i = (py * SIZE + px) * 4;
      d[i] = clamp(r, 0, 1) * 255; d[i + 1] = clamp(g, 0, 1) * 255; d[i + 2] = clamp(b, 0, 1) * 255; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // ---- paint dirt roads connecting the four zones ----
  const toPx = (x, z) => [((x + extent) / (extent * 2)) * SIZE, ((z + extent) / (extent * 2)) * SIZE];
  const road = (pts, w1, w2) => {
    for (const [lw, col, blur] of [[w1, 'rgba(88,68,44,0.55)', 18], [w2, 'rgba(132,104,68,0.75)', 5], [w2 * 0.42, 'rgba(176,146,100,0.5)', 2]]) {
      ctx.save(); ctx.filter = `blur(${blur}px)`; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [x, z] = pts[i];
        // slight wobble
        const wx = x + Math.sin(i * 2.3 + z * 0.1) * 1.2, wz = z + Math.cos(i * 1.7 + x * 0.1) * 1.2;
        const [px, py] = toPx(wx, wz);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke(); ctx.restore();
    }
  };
  road([[0, 21], [4, 28], [14, 31], [30, 22], [46, 6], [56, -8], [62, -22]], 34, 15);
  road([[0, 21], [-5, 28], [-16, 30], [-32, 20], [-48, 4], [-58, -10], [-62, -24]], 34, 15);
  road([[0, 21], [1, 34], [-2, 50], [1, 64], [0, 76]], 38, 17);
  // town plaza circle glow-free subtle paving ring
  {
    const [cx, cy] = toPx(0, 0); const rad = (21 / (extent * 2)) * SIZE;
    const g = ctx.createRadialGradient(cx, cy, rad * 0.2, cx, cy, rad);
    g.addColorStop(0, 'rgba(120,108,86,0.55)'); g.addColorStop(0.75, 'rgba(110,98,78,0.45)'); g.addColorStop(1, 'rgba(110,98,78,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
  }
  const t = canvasTex(c, {srgb: true, flipY: false, wrap: false});
  t.anisotropy = ANISO;
  T.ground = {map: t};
  return T.ground;
}

/* ---------------- PMREM environment (reflections for metal) ---------------- */
export function createEnvironmentMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 zen = vec3(0.10,0.20,0.52), hor = vec3(1.05,0.72,0.42), gnd = vec3(0.10,0.09,0.07);
        vec3 c = h > 0.0 ? mix(hor, zen, pow(clamp(h*1.4,0.0,1.0),0.7)) : mix(hor*0.5, gnd, clamp(-h*3.0,0.0,1.0));
        float sun = pow(max(dot(d, normalize(vec3(0.55,0.62,0.32))), 0.0), 64.0);
        c += vec3(1.8,1.5,1.0) * sun * 2.2;
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMat));
  const rt = pmrem.fromScene(envScene, 0.03);
  skyMat.dispose(); pmrem.dispose();
  return rt.texture;
}

/* ---------------- init ---------------- */
export function initTextures(renderer) {
  if (T._ready) return T;
  try { setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy())); } catch { setAnisotropy(4); }
  buildFxTextures();
  buildTileSets();
  buildWorldGroundTexture(1024, 130);
  T._ready = true;
  return T;
}

/* return cloned textures of a set with a given repeat (shares the GPU image source) */
export function tiled(setName, rx = 1, ry = 1) {
  const set = T[setName];
  if (!set) return null;
  const out = {};
  for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) {
    if (!set[k]) continue;
    const t = set[k].clone();
    t.repeat.set(rx, ry); t.needsUpdate = true;
    out[k] = t;
  }
  return out;
}
