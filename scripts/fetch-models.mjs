import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'models');

const SIMREADY_BASE = 'https://huggingface.co/datasets/codepawl/simready-glb/resolve/main';
const SIMREADY_MODELS = [
  {
    dest: 'simready/clay_bottle.glb',
    urls: [`${SIMREADY_BASE}/mobile/container_bottle_clay_a01/container_bottle_clay_a01.glb`],
  },
  {
    dest: 'simready/open_book.glb',
    urls: [`${SIMREADY_BASE}/mobile/book_open_a01/book_open_a01.glb`],
  },
  {
    dest: 'simready/wood_crate.glb',
    urls: [`${SIMREADY_BASE}/mobile/crate_plywood_a04/crate_plywood_a04.glb`],
  },
  {
    dest: 'simready/ceramic_bowl.glb',
    urls: [
      `${SIMREADY_BASE}/mobile/dishware_bowl_a01/dishware_bowl_a01.glb`,
      `${SIMREADY_BASE}/glb/dishware_bowl_a01.glb`,
    ],
  },
];

const POLYHAVEN_MODELS = [
  { id: 'Barrel_01', slug: 'barrel' },
  { id: 'antique_ceramic_vase_01', slug: 'ceramic_vase' },
  { id: 'brass_diya_lantern', slug: 'diya_lantern' },
  { id: 'Lantern_01', slug: 'lantern' },
  { id: 'chinese_stool', slug: 'wooden_stool' },
];

async function downloadFile(url, destPath) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'PulauAnginAssetFetcher/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

async function fetchSimReady() {
  for (const item of SIMREADY_MODELS) {
    const destPath = path.join(OUT_DIR, item.dest);
    let ok = false;
    let lastErr;
    for (const url of item.urls) {
      try {
        const bytes = await downloadFile(url, destPath);
        const magic = fs.readFileSync(destPath).subarray(0, 4).toString('ascii');
        if (magic !== 'glTF') {
          throw new Error(`Invalid GLB magic "${magic}" for ${url}`);
        }
        console.log(`[simready] OK ${item.dest} (${(bytes / 1024).toFixed(1)} KB)`);
        ok = true;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!ok) {
      throw new Error(`Failed to fetch ${item.dest}: ${lastErr?.message}`);
    }
  }
}

async function fetchPolyHaven() {
  for (const item of POLYHAVEN_MODELS) {
    const metaUrl = `https://api.polyhaven.com/files/${item.id}`;
    const res = await fetch(metaUrl, {
      headers: { 'User-Agent': 'PulauAnginAssetFetcher/1.0' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${metaUrl}`);
    }
    const meta = await res.json();
    const gltfEntry = meta?.gltf?.['1k']?.gltf;
    if (!gltfEntry?.url) {
      throw new Error(`Missing 1k gltf entry for ${item.id}`);
    }

    const baseDir = path.join(OUT_DIR, 'polyhaven', item.slug);
    fs.mkdirSync(baseDir, { recursive: true });

    const gltfFileName = path.basename(new URL(gltfEntry.url).pathname);
    let totalBytes = await downloadFile(gltfEntry.url, path.join(baseDir, gltfFileName));

    const includes = gltfEntry.include ?? {};
    for (const [relPath, info] of Object.entries(includes)) {
      totalBytes += await downloadFile(info.url, path.join(baseDir, relPath));
    }
    console.log(`[polyhaven] OK ${item.slug}/${gltfFileName} (${(totalBytes / 1024).toFixed(1)} KB raw)`);
  }
}

function optimizePolyHavenTextures() {
  const phRoot = path.join(OUT_DIR, 'polyhaven');
  if (!fs.existsSync(phRoot)) return;

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (ext === '.jpg' || ext === '.jpeg') {
          const before = fs.statSync(full).size;
          execFileSync('convert', [full, '-resize', '512x512>', '-strip', '-quality', '82', full]);
          const after = fs.statSync(full).size;
          console.log(
            `[opt] ${path.relative(OUT_DIR, full)} ${(before / 1024).toFixed(1)} KB -> ${(after / 1024).toFixed(1)} KB`,
          );
        } else if (ext === '.png') {
          const before = fs.statSync(full).size;
          execFileSync('convert', [full, '-resize', '512x512>', '-strip', full]);
          const after = fs.statSync(full).size;
          console.log(
            `[opt] ${path.relative(OUT_DIR, full)} ${(before / 1024).toFixed(1)} KB -> ${(after / 1024).toFixed(1)} KB`,
          );
        }
      }
    }
  };
  walk(phRoot);
}

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

function verifyAll() {
  for (const item of SIMREADY_MODELS) {
    const p = path.join(OUT_DIR, item.dest);
    const magic = fs.readFileSync(p).subarray(0, 4).toString('ascii');
    if (magic !== 'glTF') throw new Error(`Invalid GLB: ${p}`);
  }
  const phRoot = path.join(OUT_DIR, 'polyhaven');
  for (const item of POLYHAVEN_MODELS) {
    const dir = path.join(phRoot, item.slug);
    const gltfName = fs.readdirSync(dir).find((f) => f.endsWith('.gltf'));
    if (!gltfName) throw new Error(`Missing .gltf in ${dir}`);
    const json = JSON.parse(fs.readFileSync(path.join(dir, gltfName), 'utf8'));
    for (const buf of json.buffers ?? []) {
      if (buf.uri && !buf.uri.startsWith('data:')) {
        const bp = path.join(dir, buf.uri);
        if (!fs.existsSync(bp)) throw new Error(`Missing buffer ${bp}`);
      }
    }
    for (const img of json.images ?? []) {
      if (img.uri && !img.uri.startsWith('data:')) {
        const ip = path.join(dir, img.uri);
        if (!fs.existsSync(ip)) throw new Error(`Missing image ${ip}`);
      }
    }
  }
  const totalBytes = dirSize(OUT_DIR);
  console.log(`[verify] ALL OK — total size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await fetchSimReady();
  await fetchPolyHaven();
  optimizePolyHavenTextures();
  verifyAll();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
