import * as THREE from 'three';

/**
 * Tekstur prosedural dari canvas (512px) + loader PBR 1K Poly Haven dengan fallback otomatis.
 * Semua tekstur prosedural dasar hampir putih (pengali), jadi warna material tetap menentukan warna akhir.
 */
export type TexName = 'terrain' | 'grain' | 'bark' | 'roof' | 'water';
export type PbrName = 'terrain' | 'stone' | 'bark' | 'roof' | 'plaster';

export interface PbrTexSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

const PROC_SIZE = 512;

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
  const k = s / 256;
  const r = rng(11);
  ctx.fillStyle = '#f4f4f0';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 1100; i++) {
    const dark = r() < 0.6;
    blob(
      ctx,
      s,
      s,
      r() * s,
      r() * s,
      (1 + r() * 4) * k,
      (1 + r() * 4) * k,
      r() * Math.PI,
      dark ? '#8a8a84' : '#ffffff',
      dark ? 0.07 + r() * 0.09 : 0.12 + r() * 0.15,
    );
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 720; i++) {
    const x = r() * s;
    const y = r() * s;
    const len = (2 + r() * 5) * k;
    const dx = (r() - 0.5) * 3 * k;
    ctx.strokeStyle = r() < 0.5 ? 'rgba(70,90,60,0.16)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = (0.7 + r() * 0.8) * k;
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
  const k = s / 256;
  const r = rng(23);
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 140; i++) {
    const dark = r() < 0.55;
    blob(
      ctx,
      s,
      s,
      r() * s,
      r() * s,
      (6 + r() * 18) * k,
      (5 + r() * 14) * k,
      r() * Math.PI,
      dark ? '#6e6e6e' : '#ffffff',
      dark ? 0.06 + r() * 0.08 : 0.18 + r() * 0.22,
    );
  }
  for (let i = 0; i < 1400; i++) {
    blob(
      ctx,
      s,
      s,
      r() * s,
      r() * s,
      (0.6 + r() * 1.4) * k,
      (0.6 + r() * 1.4) * k,
      0,
      r() < 0.55 ? '#555555' : '#ffffff',
      0.1 + r() * 0.18,
    );
  }
  ctx.lineWidth = 1.2 * k;
  ctx.strokeStyle = 'rgba(60,60,60,0.22)';
  for (let i = 0; i < 8; i++) {
    let x = r() * s;
    let y = r() * s;
    let a = r() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 8; j++) {
      a += (r() - 0.5) * 1.2;
      x += Math.cos(a) * (6 + r() * 10) * k;
      y += Math.sin(a) * (6 + r() * 10) * k;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawPlaster(ctx: CanvasRenderingContext2D, s: number): void {
  const k = s / 256;
  const r = rng(41);
  ctx.fillStyle = '#f6f4ef';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 160; i++) {
    const dark = r() < 0.5;
    blob(
      ctx,
      s,
      s,
      r() * s,
      r() * s,
      (8 + r() * 20) * k,
      (5 + r() * 12) * k,
      r() * Math.PI,
      dark ? '#c7c1b6' : '#ffffff',
      0.06 + r() * 0.08,
    );
  }
  for (let i = 0; i < 1000; i++) {
    blob(
      ctx,
      s,
      s,
      r() * s,
      r() * s,
      (0.5 + r() * 1.2) * k,
      (0.5 + r() * 1.2) * k,
      0,
      r() < 0.5 ? '#a8a095' : '#ffffff',
      0.06 + r() * 0.08,
    );
  }
}

function drawBark(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const kx = w / 128;
  const ky = h / 256;
  const r = rng(37);
  ctx.fillStyle = '#f0ebe2';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 42; i++) {
    const x = r() * w;
    const dark = r() < 0.65;
    const off = (r() - 0.5) * 2 * kx;
    ctx.strokeStyle = dark ? 'rgba(80,60,40,0.24)' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = (1 + r() * 3) * kx;
    for (let ox = -1; ox <= 1; ox++) {
      const xx = x + ox * w;
      ctx.beginPath();
      ctx.moveTo(xx, -4 * ky);
      for (let y = 0; y <= h + 8 * ky; y += 16 * ky) {
        ctx.lineTo(xx + Math.sin((y / h) * Math.PI * 4 + i) * 2.4 * kx + off, y);
      }
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(60,45,30,0.25)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(0, ((i + 0.5) * h) / 6 + (r() - 0.5) * 8 * ky, w, 1.5 * ky);
  }
}

function drawRoof(ctx: CanvasRenderingContext2D, s: number): void {
  const k = s / 256;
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
    ctx.fillRect(0, y + rh - 2 * k, s, 3 * k);
    for (let col = 0; col < cols; col++) {
      const x = col * cw + (row % 2 ? cw / 2 : 0);
      for (const ox of [0, -s]) {
        ctx.fillStyle = `rgba(255,255,255,${0.1 + ((row * 7 + col * 3) % 5) * 0.03})`;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + 2 * k);
        ctx.lineTo(x + ox + cw, y + 2 * k);
        ctx.lineTo(x + ox + cw, y + rh - 3 * k);
        ctx.quadraticCurveTo(x + ox + cw / 2, y + rh + 6 * k, x + ox, y + rh - 3 * k);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 1.2 * k;
        ctx.stroke();
      }
    }
  }
  for (let i = 0; i < 480; i++) {
    blob(ctx, s, s, r() * s, r() * s, (1 + r() * 2) * k, (1 + r() * 2) * k, 0, '#000000', 0.04 + r() * 0.06);
  }
}

function drawWater(ctx: CanvasRenderingContext2D, s: number): void {
  const k = s / 256;
  const r = rng(71);
  ctx.fillStyle = '#eef6ff';
  ctx.fillRect(0, 0, s, s);
  ctx.lineCap = 'round';
  for (let i = 0; i < 56; i++) {
    const y0 = r() * s;
    const light = r() < 0.6;
    ctx.strokeStyle = light ? 'rgba(255,255,255,0.38)' : 'rgba(140,175,200,0.18)';
    ctx.lineWidth = (1 + r() * 2.5) * k;
    const amp = (3 + r() * 5) * k;
    const cycles = 1 + Math.floor(r() * 3);
    const phase = r() * Math.PI * 2;
    for (let oy = -1; oy <= 1; oy++) {
      ctx.beginPath();
      for (let x = 0; x <= s; x += 4 * k) {
        const u = (x / s) * Math.PI * 2;
        const y = y0 + oy * s + Math.sin(u * cycles + phase) * amp + Math.sin(u * cycles * 2 + phase * 1.7) * amp * 0.35;
        if (x === 0) ctx.moveTo(0, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  for (let i = 0; i < 90; i++) {
    blob(
      ctx,
      s,
      s,
      r() * s,
      r() * s,
      (8 + r() * 22) * k,
      (4 + r() * 8) * k,
      0,
      r() < 0.5 ? '#ffffff' : '#9cc0da',
      0.08 + r() * 0.1,
    );
  }
}

/**
 * Menghasilkan normal map (OpenGL +Y) dari height/albedo canvas menggunakan filter Sobel 3x3
 * dengan wrapping penuh agar mulus saat di-tile.
 */
function buildSobelNormalCanvas(src: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const srcData = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    lum[i] = (srcData[j] * 0.299 + srcData[j + 1] * 0.587 + srcData[j + 2] * 0.114) / 255;
  }

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      const tl = lum[ym * w + xm];
      const t = lum[ym * w + x];
      const tr = lum[ym * w + xp];
      const l = lum[y * w + xm];
      const r = lum[y * w + xp];
      const bl = lum[yp * w + xm];
      const b = lum[yp * w + x];
      const br = lum[yp * w + xp];

      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -gx * strength;
      let ny = gy * strength;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const idx = (y * w + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/**
 * Menghasilkan roughness map prosedural dari canvas albedo (bagian gelap/celah lebih kasar).
 */
function buildRoughnessCanvas(src: HTMLCanvasElement, minRough = 0.55, maxRough = 0.94): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const srcData = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const d = img.data;
  const span = maxRough - minRough;

  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    const lum = (srcData[j] * 0.299 + srcData[j + 1] * 0.587 + srcData[j + 2] * 0.114) / 255;
    const v = Math.round((maxRough - lum * span) * 255);
    d[j] = v;
    d[j + 1] = v;
    d[j + 2] = v;
    d[j + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return out;
}

const cache = new Map<string, THREE.CanvasTexture>();

export function tex(name: TexName, rx = 1, ry = 1): THREE.CanvasTexture {
  const key = `${name}:${rx}:${ry}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  if (name === 'bark') {
    c.width = 256;
    c.height = PROC_SIZE;
    drawBark(ctx, 256, PROC_SIZE);
  } else {
    c.width = PROC_SIZE;
    c.height = PROC_SIZE;
    if (name === 'terrain') drawTerrain(ctx, PROC_SIZE);
    else if (name === 'grain') drawGrain(ctx, PROC_SIZE);
    else if (name === 'roof') drawRoof(ctx, PROC_SIZE);
    else drawWater(ctx, PROC_SIZE);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

interface FallbackCanvases {
  diff: HTMLCanvasElement;
  nor: HTMLCanvasElement;
  rough: HTMLCanvasElement;
}

const fallbackCache = new Map<PbrName, FallbackCanvases>();

function getPbrFallback(name: PbrName): FallbackCanvases {
  const hit = fallbackCache.get(name);
  if (hit) return hit;

  const diff = document.createElement('canvas');
  diff.width = PROC_SIZE;
  diff.height = PROC_SIZE;
  const ctx = diff.getContext('2d')!;
  let normalStrength = 2.4;
  let minR = 0.55;
  let maxR = 0.94;

  if (name === 'terrain') {
    drawTerrain(ctx, PROC_SIZE);
    normalStrength = 2.2;
    minR = 0.72;
    maxR = 0.96;
  } else if (name === 'stone') {
    drawGrain(ctx, PROC_SIZE);
    normalStrength = 3.2;
    minR = 0.62;
    maxR = 0.95;
  } else if (name === 'bark') {
    drawBark(ctx, PROC_SIZE, PROC_SIZE);
    normalStrength = 3.0;
    minR = 0.68;
    maxR = 0.96;
  } else if (name === 'roof') {
    drawRoof(ctx, PROC_SIZE);
    normalStrength = 3.4;
    minR = 0.5;
    maxR = 0.88;
  } else {
    drawPlaster(ctx, PROC_SIZE);
    normalStrength = 1.6;
    minR = 0.7;
    maxR = 0.94;
  }

  const set: FallbackCanvases = {
    diff,
    nor: buildSobelNormalCanvas(diff, normalStrength),
    rough: buildRoughnessCanvas(diff, minR, maxR),
  };
  fallbackCache.set(name, set);
  return set;
}

type Channel = 'diff' | 'nor_gl' | 'rough';
const imageLoader = new THREE.ImageLoader();
const loadedImages = new Map<string, HTMLImageElement | null>();
const pendingTargets = new Map<string, THREE.Texture[]>();

function attachRemoteImage(url: string, target: THREE.Texture): void {
  if (loadedImages.has(url)) {
    const img = loadedImages.get(url);
    if (img) {
      target.image = img;
      target.needsUpdate = true;
    }
    return;
  }
  let list = pendingTargets.get(url);
  if (list) {
    list.push(target);
    return;
  }
  list = [target];
  pendingTargets.set(url, list);

  imageLoader.load(
    url,
    (img) => {
      loadedImages.set(url, img);
      const waiting = pendingTargets.get(url);
      pendingTargets.delete(url);
      if (!waiting) return;
      for (const texObj of waiting) {
        texObj.image = img;
        texObj.needsUpdate = true;
      }
    },
    undefined,
    () => {
      // Fallback prosedural sudah terpasang sejak awal; diamkan error jaringan/404.
      loadedImages.set(url, null);
      pendingTargets.delete(url);
    },
  );
}

function makePbrChannel(
  name: PbrName,
  channel: Channel,
  fallbackCanvas: HTMLCanvasElement,
  rx: number,
  ry: number,
  colorSpace: THREE.ColorSpace,
): THREE.Texture {
  const t = new THREE.Texture(fallbackCanvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  attachRemoteImage(`/assets/textures/${name}/${channel}.jpg`, t);
  return t;
}

const pbrCache = new Map<string, PbrTexSet>();

export function pbrTex(name: PbrName, rx = 1, ry = 1): PbrTexSet {
  const key = `${name}:${rx}:${ry}`;
  const hit = pbrCache.get(key);
  if (hit) return hit;

  const fb = getPbrFallback(name);
  const set: PbrTexSet = {
    map: makePbrChannel(name, 'diff', fb.diff, rx, ry, THREE.SRGBColorSpace),
    normalMap: makePbrChannel(name, 'nor_gl', fb.nor, rx, ry, THREE.NoColorSpace),
    roughnessMap: makePbrChannel(name, 'rough', fb.rough, rx, ry, THREE.NoColorSpace),
  };
  pbrCache.set(key, set);
  return set;
}

const waterNormalCache = new Map<string, THREE.CanvasTexture>();
let waterNormalBaseCanvas: HTMLCanvasElement | null = null;

/**
 * Normal map air prosedural yang mulus saat di-tile (frekuensi periodik bilangan bulat).
 */
function getWaterNormalCanvas(): HTMLCanvasElement {
  if (waterNormalBaseCanvas) return waterNormalBaseCanvas;

  const s = PROC_SIZE;
  const waves: Array<[number, number, number, number]> = [
    [2, 1, 0.32, 0.4],
    [-1, 3, 0.26, 1.7],
    [3, -2, 0.2, 2.9],
    [4, 3, 0.14, 0.8],
    [-5, 2, 0.11, 4.1],
    [2, -6, 0.09, 5.2],
    [7, 5, 0.06, 1.3],
    [-6, -7, 0.05, 3.6],
    [9, -4, 0.04, 2.1],
    [-8, 9, 0.035, 0.5],
  ];

  const out = document.createElement('canvas');
  out.width = s;
  out.height = s;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(s, s);
  const d = img.data;
  const twoPi = Math.PI * 2;
  const slopeScale = 0.22;

  for (let y = 0; y < s; y++) {
    const v = (y / s) * twoPi;
    for (let x = 0; x < s; x++) {
      const u = (x / s) * twoPi;
      let dhdu = 0;
      let dhdv = 0;
      for (let i = 0; i < waves.length; i++) {
        const [fx, fy, amp, ph] = waves[i];
        const c = Math.cos(fx * u + fy * v + ph) * amp;
        dhdu += c * fx;
        dhdv += c * fy;
      }
      let nx = -dhdu * slopeScale;
      let ny = dhdv * slopeScale;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const idx = (y * s + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  waterNormalBaseCanvas = out;
  return out;
}

export function waterNormalTex(rx = 1, ry = 1): THREE.CanvasTexture {
  const key = `${rx}:${ry}`;
  const hit = waterNormalCache.get(key);
  if (hit) return hit;

  const t = new THREE.CanvasTexture(getWaterNormalCanvas());
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  waterNormalCache.set(key, t);
  return t;
}
