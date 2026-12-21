/* AETHERIA ONLINE — DOM HUD, start screen, chat, minimap, touch controls */
import {CLASSES, CLASS_LIST, ZONES, WORLD, QUESTS, randomName, clamp} from './config.js';

const ICONS = {
  sword: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3l7 1-1 7-9 9-4-4 9-9z" fill="currentColor" fill-opacity=".22"/><path d="M4 14l6 6M3 21l4-4M13 11l-4-4"/></svg>',
  dash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l7 6-7 6M11 6l7 6-7 6"/><path d="M20 4v16" stroke-width="2.6"/></svg>',
  whirl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 12a8 8 0 11-3-6.2"/><path d="M20 4v5h-5"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/></svg>',
  orb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity=".4"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-28 12 12)"/><circle cx="19.5" cy="7" r="1.4" fill="currentColor"/></svg>',
  meteor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="15.5" cy="15.5" r="4.2" fill="currentColor" fill-opacity=".4"/><path d="M12.5 12.5L5 5M15 9L11 5M9 15L5 11"/><path d="M13 21l1.5-1.5M21 13l-1.5 1.5"/></svg>',
  frost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10"/><path d="M12 5l-2.5-2M12 5l2.5-2M12 19l-2.5 2M12 19l2.5 2M5 9.5L3 8M5 14.5l-2 1.5M19 9.5l2-1.5M19 14.5l2 1.5"/></svg>',
  cleave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4l18 15M21 4L3 19"/><path d="M4 12h16" stroke-width="1.4" stroke-dasharray="2.5 2.2"/><path d="M8 2.5l1.5 2M15.5 19.5L14 17.5M16 2.5l-1.5 2M8.5 19.5L10 17.5"/><circle cx="12" cy="11.5" r="1.6" fill="currentColor" stroke="none"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20L20 4M20 4h-7M20 4v7"/><path d="M4 14v6h6" opacity=".0"/></svg>',
  backstep: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12h-9M11 8l-5 4 5 4"/><path d="M20 5l-3 3M20 19l-3-3M14 8l3-3M14 16l3 3"/></svg>',
  volley: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v14M12 3v14M18 3v14"/><path d="M3.5 14L6 17l2.5-3M9.5 14L12 17l2.5-3M15.5 14L18 17l2.5-3"/></svg>',
  dodge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l6 6-6 6M12 6l6 6-6 6"/></svg>',
  potion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5 8a2 2 0 002 3h10a2 2 0 002-3l-5-8V3"/><path d="M7.5 15h9" stroke="#7ef2a5" stroke-width="2.6"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2l8 3v6c0 5-3.5 8.5-8 11-4.5-2.5-8-6-8-11V5l8-3z" fill="currentColor" fill-opacity=".2"/><path d="M12 6v11"/></svg>',
  amulet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3c0 4 3 6 6 6s6-2 6-6"/><path d="M12 9l4 5-4 7-4-7 4-5z" fill="currentColor" fill-opacity=".28"/></svg>',
  flask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 2h8M9.5 2v5.5L4 19a2 2 0 001.8 3h12.4A2 2 0 0020 19l-5.5-11.5V2"/><circle cx="12" cy="16" r="2.2" fill="currentColor" fill-opacity=".35"/></svg>',
  blade: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20L20 4M4 4l16 16"/><path d="M6 18l-2 2M18 18l2 2M7 7L5 5M17 7l2-2"/></svg>',
  mage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" fill="currentColor" fill-opacity=".25"/><circle cx="12" cy="11" r="1.8" fill="currentColor"/></svg>',
  ranger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4c7 2 7 14 0 16"/><path d="M5 4l0 16" opacity=".45"/><path d="M3 12h16M15 8l4 4-4 4"/></svg>'
};
export const svgIcon = name => ICONS[name] || ICONS.sword;

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

let H = {}; // handlers
let selectedClass = 'blade';
let chatLines = [];
let joy = {x: 0, y: 0, active: false, id: null};
let minimapCtx = null;
let joystickBound = false;
let interactVisible = false;

export const UI = {
  init(handlers) {
    H = handlers;
    // name
    $('nameInput').value = randomName();
    $('btnRandomName').onclick = () => { $('nameInput').value = randomName(); H.click && H.click(); };
    // class cards
    const cards = $('classCards');
    cards.innerHTML = CLASS_LIST.map(id => {
      const c = CLASSES[id];
      const maxStats = {hp: 2800, atk: 420, def: 110, speed: 9.3};
      const base = [['체력', 220 + (c.base.hpPer * 3), maxStats.hp * 1.0], ['공격', 60 + c.base.atk + c.base.atkPer * 4, 160], ['방어', 16 + c.base.def + c.base.defPer * 4, 60], ['기동', c.base.speed, 9.3]];
      const bars = base.map(([label, val, max]) => {
        const pct = Math.round(clamp(val / max, 0.08, 1) * 100);
        const col = id === 'blade' ? '#ff8a6b' : id === 'mage' ? '#a99bff' : '#6be5a0';
        return `<div class="cc-stat"><span>${label}</span><i><b style="width:${pct}%;background:${col}"></b></i></div>`;
      }).join('');
      return `<div class="class-card" data-cls="${id}">
        <div class="cc-emblem" style="background:${c.color}22;border:1px solid ${c.color}55;color:${c.color}">${svgIcon(id)}</div>
        <div class="cc-main">
          <div class="cc-head"><div><span class="cc-name">${c.name}</span><span class="cc-en">${c.en.toUpperCase()}</span></div></div>
          <div class="cc-role">${c.role}</div>
          <div class="cc-desc">${c.desc}</div>
          <div class="cc-skills">${c.skills.map(s => `<span>${s.name}</span>`).join('')}</div>
          <div class="cc-stats">${bars}</div>
        </div>
      </div>`;
    }).join('');
    cards.querySelectorAll('.class-card').forEach(el => {
      el.onclick = () => { H.click && H.click(); UI.selectClass(el.dataset.cls); if (H.onSelectClass) H.onSelectClass(el.dataset.cls); };
    });
    UI.selectClass('blade');
    // avoid buttons keeping focus (Space/Enter should stay as game keys)
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && !b.closest('#dlgOptions') && b.id !== 'modalClose') setTimeout(() => { try { b.blur(); } catch {} }, 0); });
    $('btnStart').onclick = () => {
      const name = $('nameInput').value.trim() || randomName();
      H.click && H.click();
      H.onStart && H.onStart(name, selectedClass);
    };
    $('nameInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnStart').click(); });

    // chat
    $('chatInput').addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = e.target.value.trim(); if (v && H.onChat) H.onChat(v); e.target.value = ''; e.target.blur(); if (document.body.classList.contains('touch')) $('chatInputRow').classList.remove('open'); }
      if (e.key === 'Escape') e.target.blur();
    });
    $('btnChatSend').onclick = () => { const inp = $('chatInput'); const v = inp.value.trim(); if (v && H.onChat) H.onChat(v); inp.value = ''; inp.blur(); $('chatInputRow').classList.remove('open'); };
    $('btnChatToggle').onclick = () => { $('chatInputRow').classList.toggle('open'); if ($('chatInputRow').classList.contains('open')) $('chatInput').focus(); };

    // action buttons
    $('btnPotion').onclick = () => H.onPotion && H.onPotion();
    $('btnDodge').onclick = () => H.onDodge && H.onDodge();
    $('btnBag').onclick = () => H.onInventory && H.onInventory();
    $('btnHelp').onclick = () => H.onHelp && H.onHelp();
    $('interactBtn').onclick = () => H.onInteract && H.onInteract();
    $('modalClose').onclick = () => UI.closeModal();
    $('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') UI.closeModal(); });
    $('btnRespawn').onclick = () => H.onRespawn && H.onRespawn();

    // modal delegation
    $('modalBody').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.enhance) { H.onEnhance && H.onEnhance(b.dataset.enhance); }
      else if (b.dataset.buy) { H.onBuy && H.onBuy(b.dataset.buy); }
      else if (b.dataset.use) { H.onUsePotion && H.onUsePotion(b.dataset.use); }
      H.click && H.click();
    });
    $('dlgOptions').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      H.click && H.click();
      if (b.dataset.act === 'close') UI.hideDialogue(); else H.onDialogue && H.onDialogue(b.dataset.act);
    });

    // joystick
    const jbase = $('joystick');
    const knob = $('stickKnob');
    const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
    const joyMove = e => {
      if (!joy.active || (joy.id !== null && e.pointerId !== joy.id)) return;
      const r = jbase.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const max = r.width * 0.36; const d = Math.hypot(dx, dy);
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      setKnob(dx, dy);
      joy.x = dx / max; joy.y = dy / max;
    };
    jbase.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      joy.active = true; joy.id = e.pointerId;
      try { jbase.setPointerCapture(e.pointerId); } catch {}
      joyMove(e);
    });
    jbase.addEventListener('pointermove', joyMove);
    const joyEnd = e => { if (joy.id !== null && e.pointerId !== joy.id) return; joy.active = false; joy.id = null; joy.x = 0; joy.y = 0; setKnob(0, 0); };
    jbase.addEventListener('pointerup', joyEnd);
    jbase.addEventListener('pointercancel', joyEnd);
    jbase.addEventListener('lostpointercapture', joyEnd);

    minimapCtx = $('minimap').getContext('2d');
    if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) document.body.classList.add('touch');
  },

  selectClass(cls) {
    selectedClass = cls;
    document.querySelectorAll('.class-card').forEach(el => el.classList.toggle('selected', el.dataset.cls === cls));
  },
  getSelectedClass() { return selectedClass; },
  getPlayerName() { return $('nameInput').value.trim() || randomName(); },
  setNetStatus(text, state) {
    const el = $('netStatus'); el.querySelector('span').textContent = text;
    el.classList.remove('ok', 'off'); if (state) el.classList.add(state);
  },
  showStart(show) { $('startScreen').classList.toggle('fade', !show); if (show) $('startScreen').classList.remove('hidden'); setTimeout(() => { if (!show) $('startScreen').classList.add('hidden'); }, 520); },
  showHUD() { $('hud').classList.remove('hidden'); },

  setupClass(cls) {
    const c = CLASSES[cls];
    $('pfEmblem').innerHTML = svgIcon(cls); $('pfEmblem').style.color = c.color; $('pfEmblem').style.background = c.color + '1c';
    $('pfClass').textContent = `${c.name} · ${c.en}`;
    const sg = $('skillGroup'); sg.innerHTML = '';
    c.skills.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = 'skill-btn' + (i === 0 ? ' primary' : ''); b.type = 'button'; b.dataset.idx = String(i);
      b.innerHTML = `<span class="sk-icon" style="color:${c.color}">${svgIcon(s.icon)}</span><span class="sk-key">${i + 1}</span><span class="sk-name">${s.name}</span><span class="sk-cd"></span>`;
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('pressed'); H.onSkill && H.onSkill(i); });
      const unpress = () => b.classList.remove('pressed');
      b.addEventListener('pointerup', unpress); b.addEventListener('pointercancel', unpress); b.addEventListener('pointerleave', unpress);
      sg.appendChild(b);
    });
    $('btnDodge').querySelector('.act-icon').innerHTML = `<span style="color:#bfdbfe">${svgIcon('dodge')}</span>`;
    $('btnPotion').querySelector('.act-icon').innerHTML = svgIcon('potion');
    // extra cooldown overlays
    if (!$('btnDodge').querySelector('.sk-cd')) $('btnDodge').insertAdjacentHTML('beforeend', '<span class="sk-cd"></span>');
    if (!$('btnPotion').querySelector('.sk-cd')) $('btnPotion').insertAdjacentHTML('beforeend', '<span class="sk-cd"></span>');
  },

  updatePlayer(p) {
    $('pfName').textContent = p.name; $('pfLvl').textContent = 'Lv.' + p.lvl;
    $('pfHpFill').style.width = clamp(p.hp / p.maxHp, 0, 1) * 100 + '%';
    $('pfHpText').textContent = `${Math.max(0, Math.ceil(p.hp))} / ${Math.round(p.maxHp)}`;
    $('pfMpFill').style.width = clamp(p.mp / p.maxMp, 0, 1) * 100 + '%';
    $('pfMpText').textContent = `${Math.max(0, Math.floor(p.mp))} / ${Math.round(p.maxMp)}`;
    $('pfXpFill').style.width = clamp(p.xp / p.xpNext, 0, 1) * 100 + '%';
    $('pfGold').textContent = p.gold.toLocaleString() + ' G';
    $('potionCount').textContent = String(p.potions.small + p.potions.large);
  },

  updateQuest(quest, progress, ready) {
    if (!quest) { $('qtTitle').textContent = '모든 퀘스트 완료'; $('qtDesc').textContent = '성소의 성채가 평화를 되찾았습니다.'; $('qtCount').textContent = ''; $('qtFill').style.width = '100%'; $('qtReward').textContent = ''; $('qtStatus').textContent = ''; return; }
    $('qtTitle').textContent = quest.title; $('qtDesc').textContent = quest.desc;
    $('qtCount').textContent = `${Math.min(progress, quest.need)} / ${quest.need}`;
    $('qtFill').style.width = clamp(progress / quest.need, 0, 1) * 100 + '%';
    $('qtReward').textContent = `보상 ${quest.gold}G · ${quest.xp}XP`;
    $('qtStatus').textContent = ready ? '완료 가능' : (progress >= quest.need ? '완료' : '진행 중');
  },

  updateSkills(info) {
    const btns = document.querySelectorAll('#skillGroup .skill-btn');
    info.skills.forEach((s, i) => {
      const b = btns[i]; if (!b) return;
      b.classList.toggle('cooling', s.cooling);
      b.classList.toggle('nomana', !!s.nomana && !s.cooling);
      if (s.cooling) b.querySelector('.sk-cd').textContent = s.remain >= 1 ? Math.ceil(s.remain) : s.remain.toFixed(1);
    });
    const db = $('btnDodge');
    db.classList.toggle('cooling', info.dodge.cooling);
    if (info.dodge.cooling) db.querySelector('.sk-cd').textContent = info.dodge.remain.toFixed(1);
    const pb = $('btnPotion');
    pb.classList.toggle('cooling', info.potion.cooling);
    if (info.potion.cooling) pb.querySelector('.sk-cd').textContent = info.potion.remain.toFixed(1);
    pb.querySelector('.act-count').textContent = String(info.potion.count);
  },

  setBoss(boss) {
    const el = $('bossBar');
    if (!boss) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    $('bbName').textContent = boss.name; $('bbLvl').textContent = 'Lv.' + boss.lvl;
    $('bbFill').style.width = clamp(boss.hp / boss.maxHp, 0, 1) * 100 + '%';
    $('bbText').textContent = `${Math.max(0, Math.ceil(boss.hp)).toLocaleString()} / ${Math.round(boss.maxHp).toLocaleString()}`;
    $('bbPhase').textContent = boss.phase || '';
  },
  setOnline(n) { $('onlineText').textContent = `${n}명 접속`; },

  banner(name, sub) {
    const el = $('zoneBanner');
    el.querySelector('.zb-name').textContent = name; el.querySelector('.zb-sub').textContent = sub || '';
    el.classList.add('show'); clearTimeout(UI._bannerT); UI._bannerT = setTimeout(() => el.classList.remove('show'), 2600);
  },
  toast(text, kind = '') {
    const box = $('toasts'); const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = text; box.appendChild(d);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 420); }, 2600);
  },
  chat(msg) {
    const log = $('chatLog');
    const d = document.createElement('div');
    if (msg.sys) { d.className = 'chat-line sys'; d.textContent = msg.text; }
    else {
      d.className = 'chat-line';
      const c = CLASSES[msg.cls] || CLASSES.blade;
      d.innerHTML = `<b style="color:${c.color}">${esc(msg.name)}</b><span>${esc(msg.text)}</span>`;
    }
    log.appendChild(d);
    while (log.children.length > 7) log.removeChild(log.firstChild);
    if (!msg.sys) setTimeout(() => { d.classList.add('fade'); setTimeout(() => d.remove(), 1300); }, 26000);
  },
  clearChat() { $('chatLog').innerHTML = ''; },

  showInteract(label) {
    const b = $('interactBtn');
    if (!label) { b.classList.add('hidden'); interactVisible = false; return; }
    b.textContent = label; b.classList.remove('hidden'); interactVisible = true;
  },
  isInteractVisible() { return interactVisible; },

  showDialogue({tag, title, text, options}) {
    $('dlgTag').textContent = tag || 'NPC'; $('dlgTitle').textContent = title || '';
    $('dlgText').textContent = text || '';
    $('dlgOptions').innerHTML = (options || []).map(o => `<button type="button" data-act="${o.act}" class="${o.ghost ? 'ghost' : ''}">${esc(o.label)}</button>`).join('');
    $('dialogue').classList.remove('hidden');
  },
  hideDialogue() { $('dialogue').classList.add('hidden'); },
  isDialogueOpen() { return !$('dialogue').classList.contains('hidden'); },

  openModal(title, html) { $('modalTitle').textContent = title; $('modalBody').innerHTML = html; $('modal').classList.remove('hidden'); },
  updateModalBody(html) { $('modalBody').innerHTML = html; },
  closeModal() { $('modal').classList.add('hidden'); },
  isModalOpen() { return !$('modal').classList.contains('hidden'); },

  showDeath(show, msg) { $('deathScreen').classList.toggle('hidden', !show); if (msg) $('deathMsg').textContent = msg; },

  isChatFocused() { return document.activeElement === $('chatInput'); },
  focusChat() { $('chatInputRow').classList.add('open'); $('chatInput').focus(); },
  blurAll() { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
  getJoy() { return joy; },
  getMoveKeys() { return H.moveKeys ? H.moveKeys() : {x: 0, y: 0}; },

  drawMinimap(state) {
    const ctx = minimapCtx; if (!ctx) return;
    const W = 220, Hh = 220, R = 110; // world radius map: 125
    const scale = (W / 2 - 6) / 126;
    const cx = W / 2, cy = Hh / 2;
    ctx.clearRect(0, 0, W, Hh);
    // background
    ctx.fillStyle = '#0a1324'; ctx.fillRect(0, 0, W, Hh);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 2, 0, Math.PI * 2); ctx.clip();
    // zones
    for (const z of ZONES) {
      ctx.beginPath(); ctx.arc(cx + z.cx * scale, cy + z.cz * scale, z.r * scale, 0, Math.PI * 2);
      ctx.fillStyle = z.mapColor + 'cc'; ctx.fill();
    }
    // lava pools
    ctx.fillStyle = '#ff6a1e';
    for (const p of WORLD.lavaPools) { ctx.beginPath(); ctx.arc(cx + p.x * scale, cy + p.z * scale, Math.max(2, p.r * scale), 0, Math.PI * 2); ctx.fill(); }
    // boundary ring
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 116 * scale, 0, Math.PI * 2); ctx.stroke();
    // NPC markers
    if (state.npcs) for (const n of state.npcs) { ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(cx + n.x * scale, cy + n.z * scale, 2.6, 0, 6.3); ctx.fill(); }
    // monsters
    if (state.monsters) for (const m of state.monsters) {
      if (m.dead) continue;
      const x = cx + m.x * scale, y = cy + m.z * scale;
      if (m.boss) { ctx.fillStyle = '#ff4d1e'; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 6.3); ctx.fill(); ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 1.4; ctx.stroke(); }
      else { ctx.fillStyle = m.aggro ? '#ff6b6b' : (m.type === 'dummy' ? '#e5c07b' : '#ff8f6b'); ctx.beginPath(); ctx.arc(x, y, m.type === 'dummy' ? 2.2 : 2, 0, 6.3); ctx.fill(); }
    }
    // other players
    if (state.peers) for (const p of state.peers) {
      const x = cx + p.x * scale, y = cy + p.z * scale;
      ctx.fillStyle = '#5ec8ff'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 6.3); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // me
    const px = cx + state.x * scale, py = cy + state.z * scale;
    ctx.save(); ctx.translate(px, py); ctx.rotate(-state.yaw + Math.PI);
    ctx.fillStyle = '#ffe08a'; ctx.strokeStyle = '#1a1206'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, -7.5); ctx.lineTo(5, 5.5); ctx.lineTo(0, 2.6); ctx.lineTo(-5, 5.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();
    // compass N
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '900 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', cx, 14);
    // frame ring
    ctx.strokeStyle = 'rgba(255,210,140,.4)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 2, 0, Math.PI * 2); ctx.stroke();
  }
};

/* ---------- Modal / dialogue HTML builders ---------- */
export function inventoryHTML({gold, slots, potions}) {
  const rows = slots.map(s => `
    <div class="equip-row">
      <div class="eq-icon">${s.icon}</div>
      <div class="eq-info">
        <div class="eq-name">${esc(s.base)} <span class="plus">+${s.plus}</span></div>
        <div class="eq-stat">${esc(s.statText)}</div>
      </div>
      <button class="eq-act" data-enhance="${s.key}" ${s.canEnhance ? '' : 'disabled'}>강화 +${s.plus + 1}<small>${s.cost} G · ${s.chance >= 1 ? '100%' : Math.round(s.chance * 100) + '%'}</small></button>
    </div>`).join('');
  return `
    <div class="inv-gold"><span>보유 골드</span><b>${gold.toLocaleString()} G</b></div>
    <div class="inv-section">장비 강화</div>${rows}
    <div class="inv-section">소지품</div>
    <div class="inv-potions">
      <div class="potion-cell"><div class="pc-info"><b>회복 포션 ×${potions.small}</b><small>최대 체력 35% 회복</small></div><button class="mini-btn" data-use="small" ${potions.small > 0 ? '' : 'disabled'}>사용</button></div>
      <div class="potion-cell"><div class="pc-info"><b>고급 회복 포션 ×${potions.large}</b><small>최대 체력 65% 회복</small></div><button class="mini-btn" data-use="large" ${potions.large > 0 ? '' : 'disabled'}>사용</button></div>
    </div>
    <div class="inv-hint">강화 성공 확률은 +5부터 낮아지며, 실패해도 장비가 파괴되지는 않습니다. 골드는 몬스터 처치와 퀘스트 보상으로 얻습니다.</div>`;
}
export function shopHTML({gold, items}) {
  return `<div class="inv-gold"><span>보유 골드</span><b>${gold.toLocaleString()} G</b></div>` + items.map(it => `
    <div class="shop-row">
      <div class="eq-icon">${it.icon}</div>
      <div class="sr-info"><div class="sr-name">${esc(it.name)} <small style="color:#9ea9c4">(보유 ${it.count})</small></div><div class="sr-desc">${esc(it.desc)}</div></div>
      <span class="sr-price">${it.price} G</span>
      <button class="mini-btn" data-buy="${it.key}" ${gold >= it.price ? '' : 'disabled'}>구매</button>
    </div>`).join('') + `<div class="inv-hint">포션은 체력이 부족할 때 <b>4</b>번 키(또는 포션 버튼)로 바로 마실 수 있습니다.</div>`;
}
export function helpHTML() {
  return `<div class="help-list">
    <b>이동</b> — <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 또는 방향키 / 모바일 왼쪽 조이스틱<br>
    <b>공격 · 스킬</b> — 마우스 좌클릭 또는 <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> / 모바일 오른쪽 버튼<br>
    <b>회피(대시)</b> — <kbd>Shift</kbd> 또는 <kbd>Space</kbd> · 짧은 무적 판정으로 보스의 붉은 장판을 피하세요<br>
    <b>포션</b> — <kbd>4</kbd><br>
    <b>카메라</b> — 마우스 드래그(좌/우) · 휠 줌 · <kbd>Q</kbd><kbd>E</kbd> 회전 / 모바일 화면 드래그<br>
    <b>대화</b> — NPC 가까이서 <kbd>F</kbd> 또는 대화 버튼<br>
    <b>채팅</b> — <kbd>Enter</kbd> · 다른 모험가와 실시간으로 같은 세계를 공유합니다<br>
    <b>인벤토리 · 강화</b> — <kbd>I</kbd> 또는 가방 버튼<br>
    <br>
    <b>목표</b> — 성소의 성채에서 시작해 에메랄드 평원 → 고대 유적지 → 심연의 화산 지대 순으로 나아가며, 마지막엔 필드 보스 <b>심연의 화염 군주 이그니스</b>에 도전하세요. 붉은 예고 장판이 터지기 전에 반드시 빠져나오세요!
  </div>`;
}
