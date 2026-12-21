/* Minimal Nostr-over-WebSocket pub/sub transport for real-time multiplayer.
   No accounts, no API keys, works over standard HTTPS/WSS port 443.
   Each message is a signed Nostr event (ephemeral kind 21234) tagged with the room topic. */
import {schnorr, utils} from '../vendor/noble-secp256k1.js';

const enc = new TextEncoder();
const hexOf = buf => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
export const RELAYS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://nostr.mom',
  'wss://relay.mostro.network',
  'wss://nostr.data.haus',
  'wss://yabu.me/v2'
];
const KIND = 21234;

export class NostrChannel {
  constructor({topic, relays = RELAYS, onEvent, onStatus} = {}) {
    this.topic = topic;
    this.relays = relays;
    this.onEvent = onEvent || (() => {});
    this.onStatus = onStatus || (() => {});
    this.priv = utils.randomPrivateKey();
    this.pub = hexOf(schnorr.getPublicKey(this.priv));
    this.seen = new Set();
    this.sockets = new Map();
    this.openCount = 0;
    this.closed = false;
    this.subId = 'a' + Math.random().toString(36).slice(2, 10);
  }
  start() {
    for (const url of this.relays) this._connect(url);
  }
  _connect(url) {
    if (this.closed) return;
    let ws;
    try { ws = new WebSocket(url); } catch { return; }
    this.sockets.set(url, ws);
    let retry = 2500;
    let wasOpen = false;
    ws.onopen = () => {
      wasOpen = true;
      retry = 2500;
      this.openCount++;
      const req = ['REQ', this.subId, {kinds: [KIND], since: Math.floor(Date.now() / 1000) - 1, '#t': [this.topic]}];
      ws.send(JSON.stringify(req));
      this.onStatus(url, 'open', this.openCount);
    };
    ws.onmessage = ev => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!Array.isArray(msg)) return;
      if (msg[0] === 'EVENT' && msg[2]) {
        const id = msg[2].id;
        if (!id || this.seen.has(id)) return;
        this.seen.add(id);
        if (this.seen.size > 5000) this.seen.clear();
        let data;
        try { data = JSON.parse(msg[2].content); } catch { return; }
        if (data && data._p === this.pub) return; // own message echoed back
        this.onEvent(data, url);
      }
    };
    ws.onclose = () => {
      if (wasOpen) { wasOpen = false; this.openCount = Math.max(0, this.openCount - 1); }
      this.onStatus(url, 'closed', this.openCount);
      if (!this.closed) setTimeout(() => this._connect(url), retry = Math.min(Math.round(retry * 1.6), 15000));
    };
    ws.onerror = () => {};
  }
  async _sign(kind, tags, content) {
    const createdAt = Math.floor(Date.now() / 1000);
    const payload = [0, this.pub, createdAt, kind, tags, content];
    const id = hexOf(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(payload))));
    const sig = hexOf(await schnorr.sign(id, this.priv));
    return JSON.stringify(['EVENT', {kind, content, pubkey: this.pub, created_at: createdAt, tags, id, sig}]);
  }
  async publish(obj) {
    if (this.closed) return;
    try {
      const content = JSON.stringify({...obj, _p: this.pub});
      const ev = await this._sign(KIND, [['t', this.topic]], content);
      for (const ws of this.sockets.values()) {
        if (ws.readyState === 1) { try { ws.send(ev); } catch {} }
      }
    } catch (e) { /* signing / send failure is non-fatal */ }
  }
  close() {
    this.closed = true;
    for (const ws of this.sockets.values()) { try { ws.close(); } catch {} }
  }
}
