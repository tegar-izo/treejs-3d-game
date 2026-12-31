import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXTERNAL_PROP_SPECS } from '../externalProps';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

describe('EXTERNAL_PROP_SPECS', () => {
  it('includes at least 9 specs spanning both SimReady and Poly Haven', () => {
    expect(EXTERNAL_PROP_SPECS.length).toBeGreaterThanOrEqual(9);
    const hasSimReady = EXTERNAL_PROP_SPECS.some((s) => s.url.includes('/simready/'));
    const hasPolyHaven = EXTERNAL_PROP_SPECS.some((s) => s.url.includes('/polyhaven/'));
    expect(hasSimReady).toBe(true);
    expect(hasPolyHaven).toBe(true);
  });

  it('has valid targetHeight and finite placements for every spec', () => {
    const ids = new Set<string>();
    for (const spec of EXTERNAL_PROP_SPECS) {
      expect(ids.has(spec.id)).toBe(false);
      ids.add(spec.id);
      expect(spec.targetHeight).toBeGreaterThan(0);
      expect(spec.placements.length).toBeGreaterThanOrEqual(1);
      for (const p of spec.placements) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
      }
    }
  });

  it('references valid GLB/GLTF files and sub-assets present under public/', () => {
    for (const spec of EXTERNAL_PROP_SPECS) {
      const rel = spec.url.replace(/^\/+/, '');
      const fullPath = path.join(PUBLIC_DIR, rel);
      expect(fs.existsSync(fullPath), `Missing model file: ${fullPath}`).toBe(true);

      if (fullPath.endsWith('.glb')) {
        const magic = fs.readFileSync(fullPath).subarray(0, 4).toString('ascii');
        expect(magic, `Invalid GLB magic header for ${spec.id}`).toBe('glTF');
      } else if (fullPath.endsWith('.gltf')) {
        const dir = path.dirname(fullPath);
        const json = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        for (const buf of json.buffers ?? []) {
          if (buf.uri && !buf.uri.startsWith('data:')) {
            expect(
              fs.existsSync(path.join(dir, buf.uri)),
              `Missing buffer URI ${buf.uri} for ${spec.id}`,
            ).toBe(true);
          }
        }
        for (const img of json.images ?? []) {
          if (img.uri && !img.uri.startsWith('data:')) {
            expect(
              fs.existsSync(path.join(dir, img.uri)),
              `Missing image URI ${img.uri} for ${spec.id}`,
            ).toBe(true);
          }
        }
      }
    }
  });
});
