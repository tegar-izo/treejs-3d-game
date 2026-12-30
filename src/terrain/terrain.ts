// Bentuk pulau dibuat dari rumus tetap supaya hasilnya selalu sama.

export interface Place {
  x: number;
  z: number;
}

export const WORLD_HALF = 200;
export const WATER_LEVEL = 0;

export const PLACES = {
  mountain: { x: 72, z: -46 },
  lake: { x: -82, z: 44 },
  village: { x: -38, z: -74 },
  ruins: { x: 24, z: 122 },
  hill: { x: -120, z: -10 },
};

export const MOUNTAIN_HEIGHT = 64;
export const LAKE_DEPTH = 8;
export const VILLAGE_Y = 4;
export const RUINS_Y = 8;

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Tinggi tanah dalam meter. Nilai negatif berarti di bawah air. */
export function terrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const edge = 1 - smooth(140, 198, r);

  // Bukit landai.
  let land =
    3.4 +
    1.5 * Math.sin(x * 0.035 + 0.5) * Math.cos(z * 0.03 - 0.4) +
    1.1 * Math.sin((x + z) * 0.055) +
    0.8 * Math.sin(x * 0.08 - z * 0.06);

  // Bukit kedua di barat.
  {
    const d = Math.hypot(x - PLACES.hill.x, z - PLACES.hill.z);
    land += 18 * Math.exp(-(d * d) / 1750);
  }

  // Gunung utama dengan lereng curam yang bisa dipanjat.
  {
    const d = Math.hypot(x - PLACES.mountain.x, z - PLACES.mountain.z);
    land += MOUNTAIN_HEIGHT * Math.exp(-(d * d) / 1370);
  }

  let h = -5 + edge * (land + 5);

  // Danau.
  {
    const d = Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z);
    h -= LAKE_DEPTH * (1 - smooth(13, 25, d));
  }

  // Desa yang rata.
  {
    const d = Math.hypot(x - PLACES.village.x, z - PLACES.village.z);
    const m = 1 - smooth(16, 28, d);
    h = h * (1 - m) + VILLAGE_Y * m;
  }

  // Arena reruntuhan yang rata.
  {
    const d = Math.hypot(x - PLACES.ruins.x, z - PLACES.ruins.z);
    const m = 1 - smooth(17, 27, d);
    h = h * (1 - m) + RUINS_Y * m;
  }

  return h;
}

export interface Slope {
  gx: number;
  gz: number;
  mag: number;
}

/** Kemiringan tanah. mag = naik/jarak. 1.25 kira-kira 51 derajat. */
export function slopeAt(x: number, z: number): Slope {
  const e = 0.7;
  const gx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
  const gz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
  return { gx, gz, mag: Math.hypot(gx, gz) };
}

export function isWater(x: number, z: number): boolean {
  return terrainHeight(x, z) < WATER_LEVEL - 0.05;
}
