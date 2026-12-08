import { Peer } from 'peerjs';

const PREFIX = 'riftline-v1-';
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeCode() {
  let s = '';
  const buf = new Uint32Array(5);
  crypto.getRandomValues(buf);
  for (const n of buf) s += ALPHA[n % ALPHA.length];
  return s;
}

export function cleanCode(s) {
  return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

// One peer-to-peer data channel between two players, brokered by the public PeerJS server.
export class Net {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.onMessage = () => {};
    this.onClose = () => {};
    this.onConnect = () => {};
    this.lastRecv = 0;
    this.closed = false;
    this.watchdog = null;
  }

  host(code) {
    return new Promise((resolve, reject) => {
      const peer = new Peer(PREFIX + code, { debug: 1 });
      this.peer = peer;
      let opened = false;
      peer.on('open', () => { opened = true; resolve(code); });
      peer.on('connection', (conn) => {
        if (this.conn && this.conn.open) {
          conn.on('open', () => { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); });
          return;
        }
        this.attach(conn);
      });
      peer.on('disconnected', () => { if (!this.closed && !this.conn) peer.reconnect(); });
      peer.on('error', (e) => {
        if (!opened) reject(new Error(e.type === 'unavailable-id' ? 'taken' : niceError(e)));
        else console.warn('peer error', e);
      });
    });
  }

  join(code) {
    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 1 });
      this.peer = peer;
      let done = false;
      const fail = (msg) => { if (done) return; done = true; this.destroy(); reject(new Error(msg)); };
      const timer = setTimeout(() => fail('Could not reach that room. Check the code, or the host may be behind a strict firewall.'), 15000);
      peer.on('open', () => {
        const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        conn.on('open', () => { if (done) return; done = true; clearTimeout(timer); this.attach(conn); resolve(); });
        conn.on('error', (e) => { clearTimeout(timer); fail(niceError(e)); });
      });
      peer.on('error', (e) => {
        clearTimeout(timer);
        if (e.type === 'peer-unavailable') fail(`No room called ${code}. Check the code with your friend.`);
        else fail(niceError(e));
      });
    });
  }

  attach(conn) {
    this.conn = conn;
    const ready = () => {
      this.lastRecv = performance.now();
      this.onConnect();
      clearInterval(this.watchdog);
      this.watchdog = setInterval(() => {
        if (this.closed) return;
        this.send({ t: 'ping', ts: performance.now() });
        if (performance.now() - this.lastRecv > 7000) this.lost('Connection timed out.');
      }, 1000);
    };
    if (conn.open) ready(); else conn.on('open', ready);
    conn.on('data', (d) => {
      this.lastRecv = performance.now();
      if (d && d.t === 'ping') { this.send({ t: 'pong', ts: d.ts }); return; }
      this.onMessage(d);
    });
    conn.on('close', () => this.lost('Your partner left.'));
    conn.on('error', () => this.lost('Connection error.'));
  }

  lost(reason) {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.watchdog);
    this.onClose(reason);
  }

  send(msg) {
    if (this.conn && this.conn.open && !this.closed) {
      try { this.conn.send(msg); } catch { /* channel closing */ }
    }
  }

  destroy() {
    this.closed = true;
    clearInterval(this.watchdog);
    try { this.conn?.close(); } catch { /* ignore */ }
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.conn = null;
    this.peer = null;
  }
}

function niceError(e) {
  const t = e?.type || '';
  if (t === 'browser-incompatible') return 'This browser does not support WebRTC.';
  if (t === 'network' || t === 'server-error' || t === 'socket-error') return 'Could not reach the matchmaking server. Check your connection.';
  return e?.message || 'Connection failed.';
}
