// Server multiplayer LAN untuk Pulau Angin.
// Melayani berkas hasil build (dist/) dan menyiarkan posisi pemain lewat WebSocket di /ws.
// Jalankan: npm run host  (atau: PORT=8787 node server.mjs untuk mode dev)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.hdr': 'image/vnd.radiance',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/api/status') {
    let players = 0;
    for (const ws of wss.clients) {
      if (ws.readyState === 1 && ws.player) players++;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ ok: true, players }));
    return;
  }
  if (p === '/') p = '/index.html';
  const file = path.join(DIST, path.normalize(p));
  if (!file.startsWith(DIST)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Berkas tidak ada. Jalankan "npm run build" dulu.');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    res.writeHead(200, headers);
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws' });
let nextId = 1;

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(msg, except) {
  const s = JSON.stringify(msg);
  for (const ws of wss.clients) {
    if (ws !== except && ws.readyState === 1 && ws.player) ws.send(s);
  }
}

function cleanName(v) {
  const s = String(v || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 14);
  return s || 'Petualang';
}

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;

    if (m.t === 'ping') {
      send(ws, { t: 'pong', ts: m.ts });
      return;
    }

    if (m.t === 'hello') {
      if (ws.player) return;
      ws.player = { id: nextId++, name: cleanName(m.name), element: cleanName(m.element).slice(0, 12) || 'anemo', state: null };
      const players = [];
      for (const o of wss.clients) {
        if (o !== ws && o.player) {
          const s = o.player.state || { x: 0, y: 0, z: 0, ry: 0, anim: 'idle' };
          players.push({ id: o.player.id, name: o.player.name, element: o.player.element, ...s });
        }
      }
      send(ws, { t: 'welcome', id: ws.player.id, players });
      broadcast(
        {
          t: 'add',
          id: ws.player.id,
          name: ws.player.name,
          element: ws.player.element,
          x: 0,
          y: 0,
          z: 0,
          ry: 0,
          anim: 'idle',
        },
        ws,
      );
      return;
    }

    if (!ws.player) return;

    if (m.t === 'state') {
      const x = Number(m.x);
      const y = Number(m.y);
      const z = Number(m.z);
      const ry = Number(m.ry);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(ry)) return;
      const anim = ['idle', 'walk', 'run', 'air', 'glide', 'climb'].includes(m.anim) ? m.anim : 'idle';
      if (typeof m.el === 'string' && m.el !== ws.player.element) ws.player.element = cleanName(m.el).slice(0, 12) || 'anemo';
      ws.player.state = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100, ry: Math.round(ry * 100) / 100, anim };
      broadcast({ t: 'state', id: ws.player.id, ...ws.player.state, element: ws.player.element }, ws);
    } else if (m.t === 'act') {
      const kind = m.kind === 'attack' || m.kind === 'cast' ? m.kind : '';
      if (!kind) return;
      const cast = m.cast === 'burst' || m.cast === 'skill' ? m.cast : null;
      broadcast({ t: 'act', id: ws.player.id, kind, idx: Number(m.idx) | 0, cast, element: ws.player.element }, ws);
    } else if (m.t === 'enemyHit') {
      const enemyId = Number(m.enemyId);
      const dmg = Number(m.dmg);
      const hp = Number(m.hp);
      if (!Number.isInteger(enemyId) || enemyId < 0 || !Number.isFinite(dmg) || dmg <= 0 || !Number.isFinite(hp) || hp < 0) return;
      broadcast({ t: 'enemyHit', from: ws.player.id, enemyId, dmg: Math.round(dmg), hp: Math.round(hp) }, ws);
    }
  });

  ws.on('close', () => {
    if (ws.player) broadcast({ t: 'leave', id: ws.player.id });
  });
  ws.on('error', () => {});
});

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

server.listen(PORT, HOST, () => {
  const addrs = lanAddresses();
  console.log('Pulau Angin multiplayer LAN aktif di port ' + PORT + '.');
  if (fs.existsSync(path.join(DIST, 'index.html'))) {
    console.log('  Laptop ini : http://localhost:' + PORT);
  } else {
    console.log('  Folder dist/ belum ada. Jalankan "npm run build" dulu untuk host lengkap.');
  }
  for (const a of addrs) console.log('  WiFi/LAN   : http://' + a + ':' + PORT);
  console.log('Tekan Ctrl+C untuk berhenti.');
});
