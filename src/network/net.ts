// Klien multiplayer LAN: WebSocket ringan yang mengirim posisi pemain dan aksi tempur.

export type NetAnim = 'idle' | 'walk' | 'run' | 'air' | 'glide' | 'climb';

export interface NetPlayer {
  id: number;
  name: string;
  element: string;
  x: number;
  y: number;
  z: number;
  ry: number;
  anim: NetAnim;
}

export interface NetState {
  x: number;
  y: number;
  z: number;
  ry: number;
  anim: NetAnim;
  el: string;
}

export interface NetHandlers {
  onAdd(p: NetPlayer): void;
  onState(p: NetPlayer): void;
  onAct(id: number, kind: string, idx: number, cast: string | null, element: string): void;
  onEnemyHit?(enemyId: number, dmg: number, hp: number): void;
  onLeave(id: number): void;
  onStatus(connected: boolean): void;
}

/** Alamat WebSocket: ?server=..., mode dev (port 8787), atau server host yang sama dengan halaman. */
export function resolveNetUrl(): string {
  const q = new URLSearchParams(location.search);
  const custom = q.get('server');
  if (custom) {
    const u = custom.replace(/\/+$/, '');
    return u.endsWith('/ws') ? u : u + '/ws';
  }
  const host = location.hostname || 'localhost';
  if (import.meta.env.DEV) return `ws://${host}:8787/ws`;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

export class Net {
  id = 0;
  connected = false;
  latencyMs: number | null = null;
  private ws: WebSocket | null = null;
  private started = false;
  private retryT = 0;
  private retryMs = 1500;
  private sendT = 0;
  private pingT = 0;
  private lastEl = 'anemo';

  constructor(
    private url: string,
    public name: string,
    private handlers: NetHandlers,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.open();
  }

  stop(): void {
    this.started = false;
    this.connected = false;
    this.latencyMs = null;
    try {
      this.ws?.close();
    } catch {
      // abaikan
    }
    this.ws = null;
  }

  private open(): void {
    try {
      this.ws = new WebSocket(this.url);
    } catch {
      this.scheduleRetry();
      return;
    }
    const ws = this.ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true;
      this.retryMs = 1500;
      this.sendT = 0;
      this.pingT = 0;
      this.handlers.onStatus(true);
      this.raw({ t: 'hello', name: this.name, element: this.lastEl });
      this.raw({ t: 'ping', ts: Date.now() });
    };
    ws.onmessage = (ev) => {
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      switch (m.t) {
        case 'welcome': {
          this.id = Number(m.id) || 0;
          const list = Array.isArray(m.players) ? (m.players as NetPlayer[]) : [];
          for (const p of list) this.handlers.onAdd(p);
          break;
        }
        case 'add':
          this.handlers.onAdd(m as unknown as NetPlayer);
          break;
        case 'state':
          this.handlers.onState(m as unknown as NetPlayer);
          break;
        case 'act':
          this.handlers.onAct(Number(m.id) || 0, String(m.kind || ''), Number(m.idx) || 0, m.cast ? String(m.cast) : null, String(m.element || ''));
          break;
        case 'enemyHit':
          this.handlers.onEnemyHit?.(Number(m.enemyId) || 0, Number(m.dmg) || 0, Number(m.hp) || 0);
          break;
        case 'pong': {
          const ts = Number(m.ts);
          if (Number.isFinite(ts) && ts > 0) this.latencyMs = Math.max(0, Math.round(Date.now() - ts));
          break;
        }
        case 'leave':
          this.handlers.onLeave(Number(m.id) || 0);
          break;
      }
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // abaikan
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.id = 0;
      const was = this.connected;
      this.connected = false;
      this.latencyMs = null;
      if (was) this.handlers.onStatus(false);
      if (this.started) this.scheduleRetry();
    };
  }

  private scheduleRetry(): void {
    this.retryT = this.retryMs / 1000;
    this.retryMs = Math.min(8000, this.retryMs * 1.6);
  }

  private raw(msg: unknown): void {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  /** Kirim aksi tempur (serangan atau cast) ke pemain lain. */
  sendAct(kind: 'attack' | 'cast', idx = 0, cast: 'skill' | 'burst' | null = null): void {
    if (!this.connected) return;
    this.raw({ t: 'act', kind, idx, cast });
  }

  /** Kirim hasil damage musuh/boss untuk sinkronisasi co-op. */
  sendEnemyHit(enemyId: number, dmg: number, hp: number): void {
    if (!this.connected || !(dmg > 0)) return;
    this.raw({ t: 'enemyHit', enemyId, dmg: Math.round(dmg), hp: Math.max(0, Math.round(hp)) });
  }

  /** Panggil tiap frame. State dikirim 12,5 kali per detik saat terhubung. */
  update(dt: number, s: NetState | null): void {
    if (!this.started) return;
    if (!this.connected || !this.ws) {
      this.retryT -= dt;
      if (this.retryT <= 0) this.open();
      return;
    }
    this.pingT -= dt;
    if (this.pingT <= 0) {
      this.pingT = 3;
      this.raw({ t: 'ping', ts: Date.now() });
    }
    if (!s) return;
    this.lastEl = s.el;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 0.08;
      this.raw({ t: 'state', x: s.x, y: s.y, z: s.z, ry: s.ry, anim: s.anim, el: s.el });
    }
  }
}

/** Nama pemain: dari ?name=, lalu localStorage, lalu nama acak. */
export function resolvePlayerName(rawInput?: string): string {
  const q = new URLSearchParams(location.search).get('name');
  if (rawInput && rawInput.trim()) {
    const n = cleanName(rawInput);
    try {
      localStorage.setItem('pulau-angin-name', n);
    } catch {
      // abaikan
    }
    return n;
  }
  if (q && q.trim()) return cleanName(q);
  try {
    const saved = localStorage.getItem('pulau-angin-name');
    if (saved && saved.trim()) return cleanName(saved);
  } catch {
    // abaikan
  }
  return 'Petualang' + (100 + Math.floor(Math.random() * 900));
}

function cleanName(v: string): string {
  const s = v
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 14);
  return s || 'Petualang';
}
