import * as THREE from 'three';

/**
 * Tekstur prosedural dari canvas.
 * Semua tekstur hampir putih (pengali), jadi warna material tetap menentukan warna akhir.
 * Hasil disimpan per (nama, ulang-x, ulang-y).
 */
export type TexName = 'terrain' | 'grain' | 'bark' | 'roof' | 'water';

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blob(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  color: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      ctx.beginPath();
      ctx.ellipse(x + ox * w, y + oy * h, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawTerrain(ctx: CanvasRenderingContext2D, s: number): void {
  const r = rng(11);
  ctx.fillStyle = '#f4f4f0';
  ctx.fillRect(0, 0, s, s);
  // Bercak tanah/rumput.
  for (let i = 0; i < 700; i++) {
    const dark = r() < 0.6;
    blob(ctx, s, s, r() * s, r() * s, 1 + r() * 4, 1 + r() * 4, r() * Math.PI, dark ? '#8a8a84' : '#ffffff', dark ? 0.07 + r() * 0.09 : 0.12 + r() * 0.15);
  }
  // Helai rumput kecil.
  ctx.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const x = r() * s;
    const y = r() * s;
    const len = 2 + r() * 5;
    const dx = (r() - 0.5) * 3;
    ctx.strokeStyle = r() < 0.5 ? 'rgba(70,90,60,0.16)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 0.7 + r() * 0.8;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        ctx.beginPath();
        ctx.moveTo(x + ox * s, y + oy * s);
        ctx.lineTo(x + ox * s + dx, y + oy * s - len);
        ctx.stroke();
      }
    }
  }
}

function drawGrain(ctx: CanvasRenderingContext2D, s: number): void {
  const r = rng(23);
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(0, 0, s, s);
  // Bercak batu besar.
  for (let i = 0; i < 90; i++) {
    const dark = r() < 0.55;
    blob(ctx, s, s, r() * s, r() * s, 6 + r() * 18, 5 + r() * 14, r() * Math.PI, dark ? '#6e6e6e' : '#ffffff', dark ? 0.06 + r() * 0.08 : 0.18 + r() * 0.22);
  }
  // Butiran halus.
  for (let i = 0; i < 900; i++) {
    blob(ctx, s, s, r() * s, r() * s, 0.6 + r() * 1.4, 0.6 + r() * 1.4, 0, r() < 0.55 ? '#555555' : '#ffffff', 0.1 + r() * 0.18);
  }
  // Retakan.
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(60,60,60,0.22)';
  for (let i = 0; i < 5; i++) {
    let x = r() * s;
    let y = r() * s;
    let a = r() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 7; j++) {
      a += (r() - 0.5) * 1.2;
      x += Math.cos(a) * (6 + r() * 10);
      y += Math.sin(a) * (6 + r() * 10);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawBark(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const r = rng(37);
  ctx.fillStyle = '#f0ebe2';
  ctx.fillRect(0, 0, w, h);
  // Serat vertikal kayu/kulit.
  for (let i = 0; i < 26; i++) {
    const x = r() * w;
    const dark = r() < 0.65;
    const off = (r() - 0.5) * 2;
    ctx.strokeStyle = dark ? 'rgba(80,60,40,0.22)' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1 + r() * 3;
    for (let ox = -1; ox <= 1; ox++) {
      const xx = x + ox * w;
      ctx.beginPath();
      ctx.moveTo(xx, -4);
      for (let y = 0; y <= h + 8; y += 16) ctx.lineTo(xx + Math.sin(y * 0.04 + i) * 2.2 + off, y);
      ctx.stroke();
    }
  }
  // Sambungan papan.
  ctx.fillStyle = 'rgba(60,45,30,0.25)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(0, ((i + 0.5) * h) / 4 + (r() - 0.5) * 8, w, 1.5);
  }
}

function drawRoof(ctx: CanvasRenderingContext2D, s: number): void {
  const r = rng(53);
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, s, s);
  const rows = 6;
  const cols = 6;
  const rh = s / rows;
  const cw = s / cols;
  for (let row = 0; row < rows; row++) {
    const y = row * rh;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y + rh - 2, s, 3);
    for (let col = 0; col < cols; col++) {
      const x = col * cw + (row % 2 ? cw / 2 : 0);
      for (const ox of [0, -s]) {
        ctx.fillStyle = `rgba(255,255,255,${0.1 + ((row * 7 + col * 3) % 5) * 0.03})`;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + 2);
        ctx.lineTo(x + ox + cw, y + 2);
        ctx.lineTo(x + ox + cw, y + rh - 3);
        ctx.quadraticCurveTo(x + ox + cw / 2, y + rh + 6, x + ox, y + rh - 3);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }
  for (let i = 0; i < 300; i++) blob(ctx, s, s, r() * s, r() * s, 1 + r() * 2, 1 + r() * 2, 0, '#000000', 0.04 + r() * 0.06);
}

function drawWater(ctx: CanvasRenderingContext2D, s: number): void {
  const r = rng(71);
  ctx.fillStyle = '#eef6ff';
  ctx.fillRect(0, 0, s, s);
  // Ombak: garis sinus.
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const y0 = r() * s;
    const light = r() < 0.6;
    ctx.strokeStyle = light ? 'rgba(255,255,255,0.38)' : 'rgba(140,175,200,0.18)';
    ctx.lineWidth = 1 + r() * 2.5;
    const amp = 3 + r() * 5;
    const freq = 0.02 + r() * 0.03;
    const phase = r() * Math.PI * 2;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        ctx.beginPath();
        for (let x = 0; x <= s; x += 6) {
          const y = y0 + oy * s + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.3 + phase * 1.7) * amp * 0.35;
          if (x === 0) ctx.moveTo(ox * s, y);
          else ctx.lineTo(x + ox * s, y);
        }
        ctx.stroke();
      }
    }
  }
  // Bercak cahaya lembut.
  for (let i = 0; i < 60; i++) {
    blob(ctx, s, s, r() * s, r() * s, 8 + r() * 22, 4 + r() * 8, 0, r() < 0.5 ? '#ffffff' : '#9cc0da', 0.08 + r() * 0.1);
  }
}

const cache = new Map<string, THREE.CanvasTexture>();

export function tex(name: TexName, rx = 1, ry = 1): THREE.CanvasTexture {
  const key = `${name}:${rx}:${ry}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  if (name === 'bark') {
    c.width = 128;
    c.height = 256;
    drawBark(ctx, 128, 256);
  } else {
    c.width = 256;
    c.height = 256;
    if (name === 'terrain') drawTerrain(ctx, 256);
    else if (name === 'grain') drawGrain(ctx, 256);
    else if (name === 'roof') drawRoof(ctx, 256);
    else drawWater(ctx, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}
