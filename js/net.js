/* AETHERIA ONLINE — real-time multiplayer layer on top of Nostr WebSocket pub/sub */
import {NostrChannel} from './nostr_ws.js';

const TOPIC = 'aetheria-online-v1-world';
const PEER_TIMEOUT = 11500;

export class Net {
  constructor({onMessage, onPeersChange, onStatus}) {
    this.id = Array.from({length: 10}, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
    this.peers = new Map();
    this.channel = null;
    this.onMessage = onMessage || (() => {});
    this.onPeersChange = onPeersChange || (() => {});
    this.onStatus = onStatus || (() => {});
    this.joined = Date.now();
    this.profile = null;
    this.getState = null;
    this.started = false;
    this.lastGreet = 0;
    this.lastPrune = 0;
  }
  start() {
    if (this.started) return;
    this.started = true;
    this.channel = new NostrChannel({
      topic: TOPIC,
      onEvent: d => this._onEvent(d),
      onStatus: (url, st, count) => this.onStatus(count)
    });
    this.channel.start();
    this._hiTimer = setInterval(() => this.hello(), 2500);
    setInterval(() => this.prune(), 1000);
    setTimeout(() => this.hello(), 120);
  }
  setProfile(profile, getState) { this.profile = profile; this.getState = getState; this.hello(); }
  hello() {
    if (!this.profile) return;
    const st = this.getState ? this.getState() : {};
    this.send({t: 'hi', ...this.profile, ...st, joined: this.joined});
  }
  send(obj) {
    if (!this.channel) return;
    return this.channel.publish({...obj, from: this.id});
  }
  _onEvent(d) {
    if (!d || !d.from || d.from === this.id) return;
    if (d.t === 'hi' || d.t === 'p') {
      let p = this.peers.get(d.from);
      let isNew = false;
      if (!p) { p = {id: d.from, joined: Date.now() + 1e9}; this.peers.set(d.from, p); isNew = true; }
      if (d.t === 'hi') {
        if (d.name !== undefined) p.name = d.name;
        if (d.cls !== undefined) p.cls = d.cls;
        if (d.lvl !== undefined) p.lvl = d.lvl;
        if (d.joined !== undefined) p.joined = d.joined;
        if (isNew) { this.onPeersChange(); this._replyGreet(); }
        else if (Date.now() - this._lastNew > 900) {}
      }
      if (d.x !== undefined) { p.x = d.x; p.z = d.z; }
      if (d.yaw !== undefined) p.yaw = d.yaw;
      if (d.hp !== undefined) { p.hp = d.hp; p.maxHp = d.maxHp; }
      if (d.st !== undefined) p.st = d.st;
      p.lastSeen = Date.now();
    } else if (d.t === 'bye') {
      if (this.peers.delete(d.from)) this.onPeersChange();
    }
    this.onMessage(d);
  }
  _replyGreet() {
    const now = Date.now();
    if (now - this.lastGreet < 700) return;
    this.lastGreet = now;
    this.hello();
  }
  prune() {
    const now = Date.now();
    let changed = false;
    for (const [id, p] of this.peers) {
      if (now - (p.lastSeen || 0) > PEER_TIMEOUT) { this.peers.delete(id); changed = true; }
    }
    if (changed) this.onPeersChange();
  }
  hostId() {
    let bestId = this.id, bestJ = this.joined;
    for (const p of this.peers.values()) {
      if (p.joined < bestJ || (p.joined === bestJ && p.id < bestId)) { bestJ = p.joined; bestId = p.id; }
    }
    return bestId;
  }
  isHost() { return this.hostId() === this.id; }
  onlineCount() { return this.peers.size + 1; }
  leave() { try { this.send({t: 'bye'}); } catch {} try { this.channel && this.channel.close(); } catch {} }
}
