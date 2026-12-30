#!/usr/bin/env node
// Mengunduh aset PBR 1K & HDRI 1K berlisensi CC0 dari Poly Haven ke public/assets/.
// Idempotent: melewati berkas yang sudah ada kecuali dijalankan dengan --force.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_HDRI = path.join(ROOT, 'public', 'assets', 'hdri');
const OUT_TEX = path.join(ROOT, 'public', 'assets', 'textures');
const FORCE = process.argv.includes('--force');

const HEADERS = {
  'User-Agent': 'pulau-angin-asset-fetcher/1.0',
  Accept: 'application/json',
};

const HDRI_ASSET = {
  id: 'kloofendal_48d_partly_cloudy_puresky',
  dest: path.join(OUT_HDRI, 'sky_1k.hdr'),
};

const TEXTURE_ASSETS = [
  { name: 'terrain', id: 'leafy_grass' },
  { name: 'stone', id: 'rock_face_03' },
  { name: 'bark', id: 'bark_brown_02' },
  { name: 'roof', id: 'ceramic_roof_01' },
  { name: 'plaster', id: 'white_plaster_02' },
];

const MAP_SPECS = [
  { out: 'diff.jpg', keys: ['Diffuse', 'diffuse', 'col', 'Albedo'] },
  { out: 'nor_gl.jpg', keys: ['nor_gl', 'NormalGL', 'normal_gl'] },
  { out: 'rough.jpg', keys: ['Rough', 'rough', 'Roughness', 'roughness'] },
];

async function isNonEmpty(filePath) {
  if (!existsSync(filePath)) return false;
  try {
    const st = await fs.stat(filePath);
    return st.size > 0;
  } catch {
    return false;
  }
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} saat mengambil ${url}`);
  return res.json();
}

async function downloadFile(url, dest) {
  if (!FORCE && (await isNonEmpty(dest))) {
    const st = await fs.stat(dest);
    console.log(`  [skip] ${path.relative(ROOT, dest)} (${formatBytes(st.size)})`);
    return st.size;
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const res = await fetch(url, { headers: { 'User-Agent': HEADERS['User-Agent'] } });
  if (!res.ok) throw new Error(`HTTP ${res.status} saat mengunduh ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) throw new Error(`Berkas kosong dari ${url}`);
  await fs.writeFile(dest, buf);
  console.log(`  [ok]   ${path.relative(ROOT, dest)} (${formatBytes(buf.length)})`);
  return buf.length;
}

function pickUrl(filesJson, keys, res = '1k', preferredFormats = ['jpg', 'png']) {
  for (const key of keys) {
    const entry = filesJson?.[key];
    if (!entry) continue;
    const byRes = entry[res] || entry['2k'] || Object.values(entry)[0];
    if (!byRes || typeof byRes !== 'object') continue;
    for (const fmt of preferredFormats) {
      if (byRes[fmt]?.url) return byRes[fmt].url;
    }
    const anyFmt = Object.values(byRes).find((v) => v && typeof v === 'object' && v.url);
    if (anyFmt?.url) return anyFmt.url;
  }
  return null;
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function fetchHdri() {
  console.log(`HDRI: ${HDRI_ASSET.id}`);
  if (!FORCE && (await isNonEmpty(HDRI_ASSET.dest))) {
    const st = await fs.stat(HDRI_ASSET.dest);
    console.log(`  [skip] ${path.relative(ROOT, HDRI_ASSET.dest)} (${formatBytes(st.size)})`);
    return st.size;
  }
  const files = await fetchJson(`https://api.polyhaven.com/files/${HDRI_ASSET.id}`);
  const url = pickUrl(files, ['hdri'], '1k', ['hdr']);
  if (!url) throw new Error(`URL 1K HDR tidak ditemukan untuk ${HDRI_ASSET.id}`);
  return downloadFile(url, HDRI_ASSET.dest);
}

async function fetchTextureSet({ name, id }) {
  console.log(`Texture [${name}]: ${id}`);
  const dir = path.join(OUT_TEX, name);
  const allPresent =
    !FORCE &&
    (await Promise.all(MAP_SPECS.map((m) => isNonEmpty(path.join(dir, m.out))))).every(Boolean);

  if (allPresent) {
    let sum = 0;
    for (const m of MAP_SPECS) {
      const dest = path.join(dir, m.out);
      const st = await fs.stat(dest);
      sum += st.size;
      console.log(`  [skip] ${path.relative(ROOT, dest)} (${formatBytes(st.size)})`);
    }
    return sum;
  }

  const files = await fetchJson(`https://api.polyhaven.com/files/${id}`);
  let sum = 0;
  for (const spec of MAP_SPECS) {
    const url = pickUrl(files, spec.keys, '1k', ['jpg', 'png']);
    if (!url) throw new Error(`Map ${spec.out} tidak ditemukan untuk ${id}`);
    sum += await downloadFile(url, path.join(dir, spec.out));
  }
  return sum;
}

async function main() {
  console.log(`Mengunduh aset CC0 1K Poly Haven${FORCE ? ' (--force)' : ''}...`);
  let totalBytes = 0;
  totalBytes += await fetchHdri();
  for (const asset of TEXTURE_ASSETS) {
    totalBytes += await fetchTextureSet(asset);
  }
  console.log(`Selesai. Total ukuran aset: ${formatBytes(totalBytes)}.`);
}

main().catch((err) => {
  console.error('Gagal mengunduh aset:', err.message);
  process.exit(1);
});
