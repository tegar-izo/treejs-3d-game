import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { PLACES, RUINS_Y, VILLAGE_Y, WORLD_HALF, slopeAt, terrainHeight, WATER_LEVEL } from '../terrain/terrain';
import { CONFIG } from '../core/config';
import type { SaveData } from '../save/save';
import { pbrTex, tex, waterNormalTex } from '../textures/textures';

export interface Waypoint {
  id: string;
  name: string;
  pos: THREE.Vector3;
  active: boolean;
  group: THREE.Group;
  crystal: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
}

export interface Chest {
  id: string;
  pos: THREE.Vector3;
  opened: boolean;
  locked: boolean;
  big: boolean;
  group: THREE.Group;
  lid: THREE.Group;
  openT: number;
  glow: THREE.Mesh;
}

export interface Torch {
  id: string;
  puzzle: number;
  pos: THREE.Vector3;
  lit: boolean;
  group: THREE.Group;
  flames: THREE.Mesh[];
  light: THREE.PointLight;
}

const CHEST_DEFS: { id: string; x: number; z: number }[] = [
  { id: 'c1', x: -30, z: -66 },
  { id: 'c2', x: 150, z: -60 },
  { id: 'c3', x: 60, z: 150 },
  { id: 'c4', x: -62, z: 32 },
  { id: 'c5', x: -100, z: 58 },
  { id: 'c6', x: 40, z: -30 },
  { id: 'c7', x: 67, z: -39 },
  { id: 'c8', x: 38, z: 136 },
  { id: 'c9', x: -110, z: -60 },
  { id: 'c10', x: 10, z: -20 },
  { id: 'c11', x: 155, z: -40 },
  { id: 'c12', x: -20, z: 60 },
  { id: 'c13', x: -40, z: -158 },
  { id: 'c14', x: 120, z: 120 },
];

const WAYPOINT_DEFS: { id: string; name: string; x: number; z: number }[] = [
  { id: 'village', name: 'Desa Angin', x: -38, z: -70 },
  { id: 'lake', name: 'Tepi Danau', x: -56, z: 40 },
  { id: 'peak', name: 'Puncak Gunung', x: 66, z: -42 },
  { id: 'ruins', name: 'Reruntuhan', x: 24, z: 102 },
  { id: 'beach', name: 'Pantai Selatan', x: 120, z: 120 },
];

const PUZZLE_DEFS: { x: number; z: number }[] = [
  { x: -14, z: -44 },
  { x: 98, z: 92 },
];

const HOUSE_DEFS: { x: number; z: number; roof: number }[] = [
  { x: -46, z: -78, roof: 0xb5563f },
  { x: -30, z: -80, roof: 0x4a7a9e },
  { x: -34, z: -64, roof: 0xb5563f },
  { x: -48, z: -66, roof: 0x6a8f4f },
];

const NPC_POS = { x: -42, z: -69 };
const BOSS_POS = { x: PLACES.ruins.x, z: PLACES.ruins.z };
const STATUE_POS = { x: PLACES.mountain.x, z: PLACES.mountain.z };

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type PbrName = 'terrain' | 'stone' | 'bark' | 'roof' | 'plaster';

interface PbrOpts {
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
}

function pbr(color: number, opts: PbrOpts = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0.04,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

/** Material PBR bertekstur dengan diffuse, normal map, dan roughness map. */
function pbrT(color: number, name: PbrName, rx = 1, ry = 1, opts: PbrOpts = {}): THREE.MeshStandardMaterial {
  const t = pbrTex(name, rx, ry);
  const ns = opts.normalScale ?? 0.85;
  return new THREE.MeshStandardMaterial({
    color,
    map: t.map,
    normalMap: t.normalMap,
    normalScale: new THREE.Vector2(ns, ns),
    roughnessMap: t.roughnessMap,
    roughness: opts.roughness ?? 0.9,
    metalness: opts.metalness ?? 0.02,
  });
}

function mixColor(a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color): THREE.Color {
  return out.copy(a).lerp(b, Math.min(1, Math.max(0, t)));
}

const COL = {
  skyDay: new THREE.Color(0x7fc0f0),
  skySunset: new THREE.Color(0xf2926a),
  skyNight: new THREE.Color(0x0d1730),
  fogDay: new THREE.Color(0xcde8fb),
  fogSunset: new THREE.Color(0xffc08a),
  fogNight: new THREE.Color(0x1b2848),
  sunDay: new THREE.Color(0xfff4dc),
  sunSunset: new THREE.Color(0xffa25a),
  moon: new THREE.Color(0x9fb6ff),
  waterDay: new THREE.Color(0x1f8ac7),
  waterNight: new THREE.Color(0x0c2c4a),
  white: new THREE.Color(0xffffff),
};

export class World {
  colliders: { x: number; z: number; r: number }[] = [];
  waypoints: Waypoint[] = [];
  chests: Chest[] = [];
  torches: Torch[] = [];
  puzzlesSolved = [false, false];
  npcPos = new THREE.Vector3(NPC_POS.x, terrainHeight(NPC_POS.x, NPC_POS.z), NPC_POS.z);
  bossSpawn = new THREE.Vector3(BOSS_POS.x, RUINS_Y, BOSS_POS.z);
  dayTime = 0.3;

  onToast: (text: string) => void = () => {};
  onChestOpened: (chest: Chest) => void = () => {};

  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: Sky;
  private stars: THREE.Points;
  private starsMat: THREE.PointsMaterial;
  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private water: THREE.Mesh;
  private waterMat: THREE.MeshStandardMaterial;
  private waterNormal: THREE.CanvasTexture;
  private waterDiffuse: THREE.CanvasTexture;
  private clouds!: THREE.Group;
  private treeFoliages: { group: THREE.Group; phase: number; amp: number }[] = [];
  private flowerWindUniforms: { value: number }[] = [];
  private keyPoints: { x: number; z: number }[] = [];
  private _c1 = new THREE.Color();
  private _c2 = new THREE.Color();
  private _v = new THREE.Vector3();
  private _skySun = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    this.sun = new THREE.DirectionalLight(0xffffff, 1.45);
    this.sun.castShadow = true;
    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    const shadowSize = isCoarsePointer ? 1024 : 2048;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 320;
    this.sun.shadow.camera.left = -55;
    this.sun.shadow.camera.right = 55;
    this.sun.shadow.camera.top = 55;
    this.sun.shadow.camera.bottom = -55;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.08;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbfe0ff, 0x3b4f34, 0.42);
    scene.add(this.hemi);

    scene.fog = new THREE.Fog(0xcde8fb, 140, 520);

    // Langit atmosferik fisik (Preetham Sky shader) untuk siang & sore.
    this.sky = new Sky();
    this.sky.scale.setScalar(1200);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms['turbidity'].value = 2.6;
    skyUniforms['rayleigh'].value = 1.35;
    skyUniforms['mieCoefficient'].value = 0.0022;
    skyUniforms['mieDirectionalG'].value = 0.76;
    scene.add(this.sky);

    // Bintang langit malam.
    const starRng = mulberry32(991);
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = starRng() * Math.PI * 2;
      const phi = Math.acos(0.12 + starRng() * 0.88);
      const r = 640;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starsMat = new THREE.PointsMaterial({
      color: 0xe6f0ff,
      size: 2.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, this.starsMat);
    scene.add(this.stars);

    // Cincin matahari dan bulan.
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(18, 28),
      new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false, depthWrite: false }),
    );
    this.sunDisc.visible = false;
    scene.add(this.sunDisc);
    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(11, 24),
      new THREE.MeshBasicMaterial({ color: 0xdde6ff, fog: false, depthWrite: false }),
    );
    scene.add(this.moonDisc);

    // Air laut dan danau PBR reflektif dengan gelombang normal map bergeser.
    const waterGeo = new THREE.PlaneGeometry(1500, 1500, 1, 1).rotateX(-Math.PI / 2);
    this.waterNormal = waterNormalTex(76, 76);
    this.waterDiffuse = tex('water', 64, 64);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x1d82bd,
      transparent: true,
      opacity: 0.84,
      map: this.waterDiffuse,
      normalMap: this.waterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.22,
      metalness: 0.12,
      envMapIntensity: 0.73,
    });
    this.water = new THREE.Mesh(waterGeo, this.waterMat);
    this.water.position.y = WATER_LEVEL;
    this.water.receiveShadow = true;
    scene.add(this.water);

    // Kumpulkan titik penting supaya pohon dan batu tidak menutupinya.
    for (const w of WAYPOINT_DEFS) this.keyPoints.push({ x: w.x, z: w.z });
    for (const c of CHEST_DEFS) this.keyPoints.push({ x: c.x, z: c.z });
    for (const p of PUZZLE_DEFS) this.keyPoints.push({ x: p.x, z: p.z });
    this.keyPoints.push({ x: NPC_POS.x, z: NPC_POS.z }, { x: STATUE_POS.x, z: STATUE_POS.z }, { x: BOSS_POS.x, z: BOSS_POS.z });
    this.keyPoints.push({ x: -38, z: -62 }); // titik awal pemain

    this.buildTerrain();
    this.buildClouds();
    this.buildTreesAndRocks();
    this.buildFlowers();
    this.buildVillage();
    this.buildRuins();
    this.buildStatue();
    this.buildWaypoints();
    this.buildChests();
    this.buildTorches();
  }

  private isClearOfKeyPoints(x: number, z: number, dist: number): boolean {
    for (const k of this.keyPoints) if (Math.hypot(x - k.x, z - k.z) < dist) return false;
    return true;
  }

  // ---------- Terrain ----------

  private buildTerrain(): void {
    const seg = 200;
    const geo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, seg, seg).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const sand = new THREE.Color(0xd8c694);
    const sandWet = new THREE.Color(0xbfae82);
    const grassLow = new THREE.Color(0x8bd06e);
    const grassHigh = new THREE.Color(0x4c8f56);
    const rock = new THREE.Color(0x8c8a90);
    const rockDark = new THREE.Color(0x6f6d76);
    const snow = new THREE.Color(0xe3e8f0);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const s = slopeAt(x, z).mag;
      const noise = Math.sin(x * 0.37 + z * 0.21) * 0.5 + Math.sin(x * 0.13 - z * 0.31) * 0.5;

      if (h < -0.3) {
        c.copy(sandWet).lerp(rockDark, Math.min(1, -h / 8));
      } else if (h < 1.35) {
        c.copy(sand);
      } else if (h > 56) {
        c.copy(snow);
      } else if (s > 1.05 || h > 42) {
        c.copy(rock).lerp(rockDark, Math.min(1, Math.max(0, (s - 1.0) / 1.2)));
        if (h < 46) c.lerp(grassHigh, Math.max(0, 0.5 - (h - 38) / 16));
      } else {
        c.copy(grassLow).lerp(grassHigh, Math.min(1, (h - 1.35) / 34 + noise * 0.12));
      }
      c.offsetHSL(0, 0, noise * 0.03);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const terrainPbr = pbrTex('terrain', 70, 70);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: false,
      map: terrainPbr.map,
      normalMap: terrainPbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: terrainPbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.42,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildClouds(): void {
    this.clouds = new THREE.Group();
    const rng = mulberry32(77);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xeef3fa,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.32,
      transparent: true,
      opacity: 0.9,
    });
    const geo = new THREE.IcosahedronGeometry(1, 2);
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      const n = 3 + Math.floor(rng() * 3);
      for (let j = 0; j < n; j++) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set((j - n / 2) * 7 + rng() * 3, rng() * 2, rng() * 5 - 2.5);
        m.scale.set(6 + rng() * 5, 2.2 + rng() * 1.6, 4 + rng() * 3);
        g.add(m);
      }
      g.position.set((rng() - 0.5) * 620, 92 + rng() * 46, (rng() - 0.5) * 620);
      this.clouds.add(g);
    }
    this.scene.add(this.clouds);
  }

  private makeTree(
    rng: () => number,
    trunkMat: THREE.MeshStandardMaterial,
    foliageMats: THREE.MeshStandardMaterial[],
  ): THREE.Group {
    const g = new THREE.Group();
    const trunkH = 2.6 + rng() * 1.2;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, trunkH, 10), trunkMat);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    const foliage = new THREE.Group();
    foliage.position.y = trunkH;
    const layers = 3;
    for (let i = 0; i < layers; i++) {
      const r = 1.9 - i * 0.42;
      const hgt = 1.9 - i * 0.25;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, hgt, 10), foliageMats[i % foliageMats.length]);
      cone.position.y = i * 0.95 + hgt * 0.2;
      cone.rotation.y = rng() * Math.PI;
      cone.castShadow = true;
      cone.receiveShadow = true;
      foliage.add(cone);
    }
    g.add(foliage);
    this.treeFoliages.push({
      group: foliage,
      phase: rng() * Math.PI * 2,
      amp: 0.028 + rng() * 0.022,
    });
    return g;
  }

  private buildTreesAndRocks(): void {
    const rng = mulberry32(2024);
    const trunkMat = pbrT(0x8c6d4e, 'bark', 1, 2, { roughness: 0.92, normalScale: 0.9 });
    const foliageMats = [
      pbr(0x3f8f52, { roughness: 0.86, metalness: 0.0 }),
      pbr(0x4aa35c, { roughness: 0.84, metalness: 0.0 }),
      pbr(0x59b368, { roughness: 0.84, metalness: 0.0 }),
    ];

    let trees = 0;
    let tries = 0;
    while (trees < 62 && tries < 1500) {
      tries++;
      const x = (rng() - 0.5) * 340;
      const z = (rng() - 0.5) * 340;
      const h = terrainHeight(x, z);
      if (h < 2.0 || h > 22) continue;
      if (slopeAt(x, z).mag > 0.7) continue;
      if (Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z) < 30) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 31) continue;
      if (Math.hypot(x - PLACES.ruins.x, z - PLACES.ruins.z) < 33) continue;
      if (Math.hypot(x - PLACES.mountain.x, z - PLACES.mountain.z) < 24) continue;
      if (!this.isClearOfKeyPoints(x, z, 9)) continue;
      const tree = this.makeTree(rng, trunkMat, foliageMats);
      const sc = 0.85 + rng() * 0.6;
      tree.scale.setScalar(sc);
      tree.position.set(x, h, z);
      tree.rotation.y = rng() * Math.PI * 2;
      this.scene.add(tree);
      this.colliders.push({ x, z, r: 0.45 * sc });
      trees++;
    }

    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rockMats = [
      pbrT(0x9a989f, 'stone', 1, 1, { roughness: 0.9, normalScale: 0.95 }),
      pbrT(0xa9a6a8, 'stone', 1, 1, { roughness: 0.88, normalScale: 0.95 }),
      pbrT(0x86848e, 'stone', 1, 1, { roughness: 0.92, normalScale: 1.0 }),
    ];
    let rocks = 0;
    tries = 0;
    while (rocks < 26 && tries < 800) {
      tries++;
      const x = (rng() - 0.5) * 320;
      const z = (rng() - 0.5) * 320;
      const h = terrainHeight(x, z);
      if (h < 1.0 || h > 34) continue;
      if (slopeAt(x, z).mag > 0.9) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 30) continue;
      if (Math.hypot(x - PLACES.ruins.x, z - PLACES.ruins.z) < 30) continue;
      if (!this.isClearOfKeyPoints(x, z, 8)) continue;
      const sc = 0.7 + rng() * 1.3;
      const rock = new THREE.Mesh(rockGeo, rockMats[rocks % 3]);
      rock.scale.set(sc * (0.9 + rng() * 0.5), sc * (0.7 + rng() * 0.5), sc * (0.9 + rng() * 0.5));
      rock.position.set(x, h + sc * 0.35, z);
      rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.scene.add(rock);
      this.colliders.push({ x, z, r: sc * 0.85 });
      rocks++;
    }
  }

  private buildFlowers(): void {
    const rng = mulberry32(555);
    const geo = new THREE.OctahedronGeometry(0.11, 1);
    const colors = [0xfff3a8, 0xff9fc4, 0xa8d8ff, 0xffffff];
    const list: THREE.Matrix4[][] = [[], [], [], []];
    let placed = 0;
    let tries = 0;
    while (placed < 420 && tries < 3000) {
      tries++;
      const x = (rng() - 0.5) * 320;
      const z = (rng() - 0.5) * 320;
      const h = terrainHeight(x, z);
      if (h < 1.6 || h > 26) continue;
      if (slopeAt(x, z).mag > 0.5) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 24) continue;
      const m = new THREE.Matrix4().makeTranslation(x, h + 0.16, z);
      list[placed % 4].push(m);
      placed++;
    }
    for (let i = 0; i < 4; i++) {
      if (!list[i].length) continue;
      const windTime = { value: 0 };
      this.flowerWindUniforms.push(windTime);
      const mat = new THREE.MeshStandardMaterial({
        color: colors[i],
        emissive: colors[i],
        emissiveIntensity: 0.12,
        roughness: 0.72,
        metalness: 0.0,
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = windTime;
        shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wPhase = instanceMatrix[3].x * 0.25 + instanceMatrix[3].z * 0.21;
          float wSway = sin(uWindTime * 2.4 + wPhase) * 0.045;
          transformed.x += wSway;
          transformed.z += cos(uWindTime * 1.9 + wPhase) * 0.03;`,
        );
      };
      const inst = new THREE.InstancedMesh(geo, mat, list[i].length);
      list[i].forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    }
  }

  // ---------- Desa ----------

  private buildVillage(): void {
    const wallMat = pbrT(0xf2e8d4, 'plaster', 2, 1, { roughness: 0.9, normalScale: 0.7 });
    const doorMat = pbrT(0x7c593a, 'bark', 1, 1, { roughness: 0.88, normalScale: 0.85 });
    const chimMat = pbrT(0xa69c8e, 'stone', 1, 2, { roughness: 0.92, normalScale: 0.9 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x9fd7f0,
      emissive: 0xffc46b,
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.25,
    });

    for (const hd of HOUSE_DEFS) {
      const y = terrainHeight(hd.x, hd.z);
      const g = new THREE.Group();
      const walls = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3, 4), wallMat);
      walls.position.y = 1.5;
      walls.castShadow = true;
      walls.receiveShadow = true;
      g.add(walls);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(3.7, 2.5, 4),
        pbrT(hd.roof, 'roof', 3, 2, { roughness: 0.82, normalScale: 0.9 }),
      );
      roof.position.y = 4.2;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      roof.receiveShadow = true;
      g.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.8, 0.12), doorMat);
      door.position.set(0, 0.9, 2.01);
      g.add(door);
      for (const wx of [-1.35, 1.35]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.1), winMat);
        win.position.set(wx, 1.95, 2.01);
        g.add(win);
      }
      // Cerobong asap.
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), chimMat);
      chim.position.set(1.2, 4.4, -0.8);
      chim.castShadow = true;
      g.add(chim);
      const cx = PLACES.village.x;
      const cz = PLACES.village.z;
      g.position.set(hd.x, y, hd.z);
      g.rotation.y = Math.atan2(cx - hd.x, cz - hd.z);
      this.scene.add(g);
      this.colliders.push({ x: hd.x, z: hd.z, r: 3.1 });
    }

    // Api unggun di tengah desa.
    const fx = -33;
    const fz = -72;
    const fy = terrainHeight(fx, fz);
    const fire = new THREE.Group();
    const fireStoneMat = pbrT(0x78767d, 'stone', 1, 1, { roughness: 0.92 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 1), fireStoneMat);
      stone.position.set(Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6);
      fire.add(stone);
    }
    const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10), pbrT(0x7a5636, 'bark', 1, 1));
    log1.rotation.set(0.5, 0, 0.4);
    log1.position.y = 0.2;
    fire.add(log1);
    const fireLen = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 8), new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.9 }));
    fireLen.position.y = 0.7;
    fireLen.name = 'flame';
    fire.add(fireLen);
    fire.position.set(fx, fy, fz);
    this.scene.add(fire);
    this.villageFire = fire;
    this.colliders.push({ x: fx, z: fz, r: 0.8 });

    // NPC penduduk desa.
    const ny = terrainHeight(NPC_POS.x, NPC_POS.z);
    const npc = new THREE.Group();
    const robeMat = pbr(0x3f6f9e, { roughness: 0.86, metalness: 0.02 });
    const skinMat = pbr(0xf3c9a2, { roughness: 0.68, metalness: 0.0 });
    // Jubah meruncing ke bawah.
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.5, 1.25, 12), robeMat);
    robe.position.y = 0.625;
    robe.castShadow = true;
    npc.add(robe);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.33, 0.08, 12), pbr(0xc9a24e, { roughness: 0.42, metalness: 0.5 }));
    belt.position.y = 0.8;
    npc.add(belt);
    // Selendang merah di bahu.
    const shawl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.37, 0.3, 12), pbr(0xd85c4a, { roughness: 0.85 }));
    shawl.position.y = 1.16;
    shawl.castShadow = true;
    npc.add(shawl);
    // Lengan dan tangan.
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.56, 10), robeMat);
      arm.position.set(sx * 0.38, 0.95, 0.06);
      arm.rotation.z = sx * 0.28;
      arm.castShadow = true;
      npc.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
      hand.position.set(sx * 0.47, 0.68, 0.1);
      npc.add(hand);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), skinMat);
    head.position.y = 1.5;
    head.castShadow = true;
    npc.add(head);
    // Jenggot dan rambut.
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 8), pbr(0xe8e2d6, { roughness: 0.9 }));
    beard.position.set(0, 1.36, 0.13);
    beard.rotation.x = 0.25;
    npc.add(beard);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 12, 10), pbr(0x8a6a4a, { roughness: 0.82 }));
    hair.position.set(0, 1.56, -0.05);
    hair.scale.set(1, 0.75, 0.9);
    npc.add(hair);
    // Topi jerami dengan tepi lebar.
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.4, 12), pbr(0xe2c56b, { roughness: 0.88 }));
    hat.position.y = 1.85;
    hat.castShadow = true;
    npc.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.05, 14), pbr(0xd4b65c, { roughness: 0.88 }));
    brim.position.y = 1.68;
    npc.add(brim);
    npc.position.set(NPC_POS.x, ny, NPC_POS.z);
    npc.rotation.y = Math.atan2(-38 - NPC_POS.x, -72 - NPC_POS.z);
    this.scene.add(npc);
    this.npcMesh = npc;
    this.colliders.push({ x: NPC_POS.x, z: NPC_POS.z, r: 0.6 });
  }

  villageFire!: THREE.Group;
  npcMesh!: THREE.Group;

  // ---------- Reruntuhan ----------

  private buildRuins(): void {
    const cx = PLACES.ruins.x;
    const cz = PLACES.ruins.z;
    const cy = RUINS_Y;

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(12, 32).rotateX(-Math.PI / 2),
      pbrT(0xa8a196, 'stone', 4, 4, { roughness: 0.92, normalScale: 0.9 }),
    );
    floor.position.set(cx, cy + 0.07, cz);
    floor.receiveShadow = true;
    this.scene.add(floor);
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(5.2, 5.9, 32).rotateX(-Math.PI / 2),
      pbrT(0x888176, 'stone', 3, 1, { roughness: 0.9, normalScale: 0.85 }),
    );
    inner.position.set(cx, cy + 0.09, cz);
    inner.receiveShadow = true;
    this.scene.add(inner);

    const heights = [5.6, 2.8, 6.2, 2.0, 5.2, 3.3, 6.0, 2.4];
    const mat = pbrT(0xc2bcb0, 'stone', 2, 2, { roughness: 0.9, normalScale: 0.95 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = cx + Math.cos(a) * 14.5;
      const pz = cz + Math.sin(a) * 14.5;
      const h = heights[i];
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.86, h, 12), mat);
      pillar.position.set(px, cy + h / 2, pz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      pillar.rotation.y = i;
      this.scene.add(pillar);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 1.9), mat);
      cap.position.set(px, cy + h + 0.15, pz);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.scene.add(cap);
      this.colliders.push({ x: px, z: pz, r: 1.05 });
    }

    // Dua tiang gerbang di sisi selatan (menghadap pulau).
    for (const sx of [-3.2, 3.2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.5, 7, 1.5), mat);
      p.position.set(cx + sx, cy + 3.5, cz - 17.5);
      p.castShadow = true;
      p.receiveShadow = true;
      this.scene.add(p);
      this.colliders.push({ x: cx + sx, z: cz - 17.5, r: 1.2 });
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.1, 1.7), mat);
    lintel.position.set(cx, cy + 7.4, cz - 17.5);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    this.scene.add(lintel);

    // Balok batu tumbang.
    const blockMat = pbrT(0xb0aaa0, 'stone', 1, 1, { roughness: 0.92, normalScale: 0.95 });
    for (const [bx, bz, rot] of [
      [cx - 10, cz + 9, 0.6],
      [cx + 11, cz - 8, 1.9],
      [cx + 7, cz + 12, 2.7],
    ] as [number, number, number][]) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.2), blockMat);
      blk.position.set(bx, cy + 0.5, bz);
      blk.rotation.y = rot;
      blk.castShadow = true;
      blk.receiveShadow = true;
      this.scene.add(blk);
      this.colliders.push({ x: bx, z: bz, r: 1.5 });
    }
  }

  // ---------- Patung puncak ----------

  private buildStatue(): void {
    const y = terrainHeight(STATUE_POS.x, STATUE_POS.z);
    const g = new THREE.Group();
    const stone = pbrT(0xdcd9d2, 'stone', 2, 2, { roughness: 0.85, normalScale: 0.75 });
    const stoneDark = pbrT(0xbab6ad, 'stone', 2, 2, { roughness: 0.88, normalScale: 0.8 });
    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.6, 12), stoneDark);
    base1.position.y = 0.3;
    base1.receiveShadow = true;
    g.add(base1);
    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 0.7, 12), stone);
    base2.position.y = 0.95;
    base2.receiveShadow = true;
    g.add(base2);
    // Badan patung.
    const robe = new THREE.Mesh(new THREE.ConeGeometry(1.25, 4.2, 12), stone);
    robe.position.y = 3.3;
    robe.castShadow = true;
    g.add(robe);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 0.8), stone);
    chest.position.y = 5.0;
    chest.castShadow = true;
    g.add(chest);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 12), stone);
    head.position.y = 6.1;
    head.castShadow = true;
    g.add(head);
    // Sayap.
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 1.5), stoneDark);
      wing.position.set(sx * 0.95, 5.0, -0.5);
      wing.rotation.z = sx * 0.42;
      wing.rotation.x = 0.25;
      wing.castShadow = true;
      g.add(wing);
    }
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0x9fefff,
        emissive: 0x35b6e0,
        emissiveIntensity: 1.4,
        roughness: 0.15,
        metalness: 0.2,
      }),
    );
    core.position.set(0, 4.6, 0.55);
    g.add(core);
    this.statueCore = core;
    g.position.set(STATUE_POS.x, y, STATUE_POS.z);
    this.scene.add(g);
    this.colliders.push({ x: STATUE_POS.x, z: STATUE_POS.z, r: 2.9 });
  }

  statueCore!: THREE.Mesh;

  // ---------- Titik teleport ----------

  private buildWaypoints(): void {
    const baseMat = pbrT(0x9a968f, 'stone', 1, 1, { roughness: 0.88, normalScale: 0.85 });
    const colMat = pbrT(0xb5b0a6, 'stone', 1, 1, { roughness: 0.86, normalScale: 0.85 });
    for (const wd of WAYPOINT_DEFS) {
      const y = terrainHeight(wd.x, wd.z);
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 0.45, 12), baseMat);
      base.position.y = 0.22;
      base.receiveShadow = true;
      g.add(base);
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.55), colMat);
      col.position.y = 0.95;
      col.castShadow = true;
      g.add(col);
      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x8fa3b8,
        emissive: 0x000000,
        emissiveIntensity: 1.1,
        roughness: 0.15,
        metalness: 0.2,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
      crystal.scale.set(1, 1.9, 1);
      crystal.position.y = 2.6;
      crystal.castShadow = true;
      g.add(crystal);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x6fe4ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.3, 32).rotateX(-Math.PI / 2), ringMat);
      ring.position.y = 0.5;
      ring.visible = false;
      g.add(ring);
      g.position.set(wd.x, y, wd.z);
      this.scene.add(g);
      this.colliders.push({ x: wd.x, z: wd.z, r: 1.3 });
      this.waypoints.push({
        id: wd.id,
        name: wd.name,
        pos: new THREE.Vector3(wd.x, y, wd.z),
        active: false,
        group: g,
        crystal,
        crystalMat,
        ringMat,
        ring,
      });
    }
  }

  // ---------- Peti ----------

  private makeChest(id: string, x: number, z: number, big: boolean, locked: boolean): Chest {
    const y = terrainHeight(x, z);
    const g = new THREE.Group();
    const scale = big ? 1.5 : 1;
    const wood = pbrT(0x966638, 'bark', 1, 1, { roughness: 0.82, normalScale: 0.8 });
    const woodDark = pbrT(0x784e26, 'bark', 1, 1, { roughness: 0.84, normalScale: 0.8 });
    const gold = pbr(0xeec052, { metalness: 0.85, roughness: 0.28 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.65), wood);
    base.position.y = 0.275;
    base.castShadow = true;
    g.add(base);
    for (const bx of [-0.36, 0.36]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.57, 0.68), gold);
      band.position.set(bx, 0.28, 0);
      g.add(band);
    }
    const lid = new THREE.Group();
    lid.position.set(0, 0.55, -0.32);
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.24, 0.67), woodDark);
    lidMesh.position.set(0, 0.12, 0.33);
    lidMesh.castShadow = true;
    lid.add(lidMesh);
    for (const bx of [-0.36, 0.36]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.7), gold);
      band.position.set(bx, 0.12, 0.33);
      lid.add(band);
    }
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.08), gold);
    latch.position.set(0, 0.02, 0.68);
    lid.add(latch);
    g.add(lid);
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd86b, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.position.y = 0.04;
    g.add(glow);
    g.scale.setScalar(scale);
    g.position.set(x, y, z);
    g.rotation.y = (Math.sin(x * 3.1 + z * 1.7) * 0.5) + 0.3;
    this.scene.add(g);
    return { id, pos: new THREE.Vector3(x, y, z), opened: false, locked, big, group: g, lid, openT: 0, glow };
  }

  private buildChests(): void {
    for (const cd of CHEST_DEFS) this.chests.push(this.makeChest(cd.id, cd.x, cd.z, false, false));
    for (let i = 0; i < PUZZLE_DEFS.length; i++) {
      const p = PUZZLE_DEFS[i];
      this.chests.push(this.makeChest('p' + (i + 1), p.x, p.z, true, true));
    }
  }

  // ---------- Obor teka-teki ----------

  private buildTorches(): void {
    const postMat = pbrT(0x96938c, 'stone', 1, 2, { roughness: 0.9, normalScale: 0.9 });
    const bowlMat = pbr(0x4d4a47, { metalness: 0.65, roughness: 0.42 });
    for (let pi = 0; pi < PUZZLE_DEFS.length; pi++) {
      const p = PUZZLE_DEFS[pi];
      // Peti besar ada di tengah, obor mengelilingi dengan jari-jari 6.
      const r = 6;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + pi * 0.7;
        const x = p.x + Math.cos(a) * r;
        const z = p.z + Math.sin(a) * r;
        const y = terrainHeight(x, z);
        const g = new THREE.Group();
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 1.7, 10), postMat);
        post.position.y = 0.85;
        post.castShadow = true;
        g.add(post);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.32, 0.4, 12), bowlMat);
        bowl.position.y = 1.85;
        g.add(bowl);
        const flames: THREE.Mesh[] = [];
        const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 6), new THREE.MeshBasicMaterial({ color: 0xff7a2f, transparent: true, opacity: 0.92 }));
        f1.position.y = 2.4;
        const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 6), new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.95 }));
        f2.position.y = 2.3;
        for (const f of [f1, f2]) {
          f.visible = false;
          g.add(f);
          flames.push(f);
        }
        const light = new THREE.PointLight(0xff9a4a, 22, 14, 2);
        light.position.set(0, 2.6, 0);
        light.visible = false;
        g.add(light);
        g.position.set(x, y, z);
        this.scene.add(g);
        this.colliders.push({ x, z, r: 0.55 });
        this.torches.push({ id: `p${pi + 1}t${i}`, puzzle: pi, pos: new THREE.Vector3(x, y, z), lit: false, group: g, flames, light });
      }
    }
  }

  // ---------- Interaksi ----------

  nearWaypoint(pos: THREE.Vector3, range = 3.6): Waypoint | null {
    let best: Waypoint | null = null;
    let bd = range;
    for (const w of this.waypoints) {
      const d = Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    return best;
  }

  nearNpc(pos: THREE.Vector3, range = 3.2): boolean {
    return Math.hypot(this.npcPos.x - pos.x, this.npcPos.z - pos.z) < range;
  }

  /** Mengaktifkan titik teleport yang disentuh. */
  activateWaypoints(pos: THREE.Vector3): Waypoint | null {
    for (const w of this.waypoints) {
      if (w.active) continue;
      if (Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z) < 2.6) {
        w.active = true;
        w.crystalMat.color.setHex(0x9fefff);
        w.crystalMat.emissive.setHex(0x2fa9d6);
        w.ring.visible = true;
        return w;
      }
    }
    return null;
  }

  /** Membuka peti yang didekati. Mengembalikan peti yang baru terbuka. */
  openChestsNear(pos: THREE.Vector3): Chest | null {
    for (const c of this.chests) {
      if (c.opened || c.locked) continue;
      if (Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < (c.big ? 2.3 : 1.8)) {
        c.opened = true;
        return c;
      }
    }
    return null;
  }

  /** Menyalakan obor dalam jari-jari dengan serangan api. */
  lightTorches(pos: THREE.Vector3, radius: number): void {
    for (const t of this.torches) {
      if (t.lit) continue;
      if (Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) <= radius) {
        t.lit = true;
        for (const f of t.flames) f.visible = true;
        t.light.visible = true;
      }
    }
    for (let pi = 0; pi < this.puzzlesSolved.length; pi++) {
      if (this.puzzlesSolved[pi]) continue;
      const list = this.torches.filter((t) => t.puzzle === pi);
      if (list.length && list.every((t) => t.lit)) {
        this.puzzlesSolved[pi] = true;
        const big = this.chests.find((c) => c.id === 'p' + (pi + 1));
        if (big) big.locked = false;
        this.onToast('Semua obor menyala! Peti besar terbuka.');
      }
    }
  }

  /** Menahan pemain keluar dari bangunan, pohon, batu, dan tiang. */
  collide(pos: THREE.Vector3, radius: number): void {
    for (const c of this.colliders) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const min = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (min - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
      }
    }
  }

  // ---------- Hari-malam ----------

  get dayFactor(): number {
    return Math.max(0, Math.min(1, (-Math.cos(this.dayTime * Math.PI * 2) + 0.1) / 0.35));
  }

  applySave(save: SaveData): void {
    this.dayTime = save.dayTime;
    for (const w of this.waypoints) {
      w.active = save.activeWaypoints.includes(w.id);
      if (w.active) {
        w.crystalMat.color.setHex(0x9fefff);
        w.crystalMat.emissive.setHex(0x2fa9d6);
        w.ring.visible = true;
      }
    }
    for (const c of this.chests) {
      c.opened = save.openedChests.includes(c.id);
      c.openT = c.opened ? 1 : 0;
      c.locked = c.big && !save.openedChests.includes(c.id);
    }
    for (const t of this.torches) {
      t.lit = save.litTorches.includes(t.id);
      for (const f of t.flames) f.visible = t.lit;
      t.light.visible = t.lit;
    }
    for (let pi = 0; pi < this.puzzlesSolved.length; pi++) {
      const list = this.torches.filter((t) => t.puzzle === pi);
      this.puzzlesSolved[pi] = list.length > 0 && list.every((t) => t.lit);
    }
  }

  update(dt: number, time: number, focus: THREE.Vector3): void {
    // Waktu berjalan.
    this.dayTime = (this.dayTime + dt / CONFIG.dayLength) % 1;
    const a = this.dayTime * Math.PI * 2;
    const elev = -Math.cos(a);
    const dir = this._v.set(-Math.sin(a), -Math.cos(a), 0.38).normalize();

    // Warna langit, kabut, matahari.
    const sky = this._c1;
    const fog = this._c2;
    let sunI: number;
    let hemiI: number;
    if (elev >= 0.22) {
      sky.copy(COL.skyDay);
      fog.copy(COL.fogDay);
      sunI = 1.45;
      hemiI = 0.42;
      this.sun.color.copy(COL.sunDay);
    } else if (elev >= 0) {
      mixColor(COL.skySunset, COL.skyDay, elev / 0.22, sky);
      mixColor(COL.fogSunset, COL.fogDay, elev / 0.22, fog);
      this.sun.color.copy(COL.sunSunset).lerp(COL.sunDay, elev / 0.22);
      sunI = 0.75 + (elev / 0.22) * 0.70;
      hemiI = 0.30 + (elev / 0.22) * 0.12;
    } else if (elev > -0.2) {
      mixColor(COL.skyNight, COL.skySunset, (elev + 0.2) / 0.2, sky);
      mixColor(COL.fogNight, COL.fogSunset, (elev + 0.2) / 0.2, fog);
      this.sun.color.copy(COL.sunSunset);
      sunI = 0.12 + ((elev + 0.2) / 0.2) * 0.63;
      hemiI = 0.24 + ((elev + 0.2) / 0.2) * 0.06;
    } else {
      sky.copy(COL.skyNight);
      fog.copy(COL.fogNight);
      sunI = 0.12;
      hemiI = 0.24;
      this.sun.color.copy(COL.moon);
    }
    this.scene.background = sky;
    const fogObj = this.scene.fog as THREE.Fog;
    fogObj.color.copy(fog);
    fogObj.far = 520 - (1 - Math.max(0, elev)) * 120;

    // Modulasi intensitas IBL (environment) berdasarkan siang-malam.
    const df = this.dayFactor;
    this.scene.environmentIntensity = 0.18 + df * 0.32;

    // Langit atmosferik Three.js Sky untuk siang & sore, memudar ke langit malam berbintang.
    const skyUniforms = this.sky.material.uniforms;
    this._skySun.copy(dir).multiplyScalar(400);
    skyUniforms['sunPosition'].value.copy(this._skySun);
    const sunsetAmt = Math.max(0, 1 - Math.abs(elev - 0.04) / 0.24);
    skyUniforms['turbidity'].value = 2.6 + sunsetAmt * 3.8;
    skyUniforms['rayleigh'].value = 1.35 + sunsetAmt * 1.1;
    skyUniforms['mieCoefficient'].value = 0.0022 + sunsetAmt * 0.0038;
    skyUniforms['mieDirectionalG'].value = 0.76;
    this.sky.visible = elev > -0.14;
    this.starsMat.opacity = Math.max(0, Math.min(0.95, (-elev + 0.04) / 0.22));
    this.stars.visible = this.starsMat.opacity > 0.01;
    this.stars.rotation.y = time * 0.002;

    this.sun.intensity = sunI;
    this.hemi.intensity = hemiI;
    this.hemi.color.copy(sky).lerp(COL.white, 0.12);
    const lightSign = elev <= -0.2 ? -1 : 1;
    this.sun.position.set(
      focus.x + dir.x * 140 * lightSign,
      focus.y + dir.y * 140 * lightSign,
      focus.z + dir.z * 140 * lightSign,
    );
    this.sun.target.position.set(focus.x, focus.y, focus.z);
    this.sun.target.updateMatrixWorld();

    // Piringan matahari (ditangani shader Sky saat aktif) & bulan.
    this.sunDisc.position.set(dir.x * 620, dir.y * 620, dir.z * 620);
    this.sunDisc.lookAt(0, 0, 0);
    this.sunDisc.visible = !this.sky.visible && elev > -0.12;
    (this.sunDisc.material as THREE.MeshBasicMaterial).color.copy(COL.sunDay).lerp(new THREE.Color(0xff8a4a), Math.max(0, 1 - elev * 4));
    this.moonDisc.position.set(-dir.x * 620, -dir.y * 620, -dir.z * 620);
    this.moonDisc.lookAt(0, 0, 0);
    this.moonDisc.visible = elev < 0.05;

    // Air PBR: gelombang normal map dan diffuse bergeser berlawanan arah + tint siang-malam.
    this.water.position.y = WATER_LEVEL + Math.sin(time * 0.7) * 0.04;
    this.waterNormal.offset.set(time * 0.024, time * 0.016);
    this.waterDiffuse.offset.set(-time * 0.012, time * 0.018);
    this.waterMat.normalScale.set(
      0.5 + Math.sin(time * 0.6) * 0.08,
      0.5 + Math.cos(time * 0.5) * 0.08,
    );
    this.waterMat.color.copy(COL.waterNight).lerp(COL.waterDay, 0.25 + df * 0.75);
    this.waterMat.envMapIntensity = 0.35 + df * 0.38;

    // Goyangan angin halus pada dedaunan pohon dan bunga.
    for (let i = 0; i < this.treeFoliages.length; i++) {
      const tf = this.treeFoliages[i];
      tf.group.rotation.z = Math.sin(time * 1.45 + tf.phase) * tf.amp;
      tf.group.rotation.x = Math.cos(time * 1.1 + tf.phase * 1.3) * tf.amp * 0.65;
    }
    for (let i = 0; i < this.flowerWindUniforms.length; i++) {
      this.flowerWindUniforms[i].value = time;
    }

    // Awan bergerak.
    for (const c of this.clouds.children) {
      c.position.x += dt * 1.6;
      if (c.position.x > 330) c.position.x = -330;
    }

    // Kristal titik teleport dan api unggun.
    for (const w of this.waypoints) {
      w.crystal.rotation.y += dt * (w.active ? 1.2 : 0.3);
      w.crystal.position.y = 2.6 + Math.sin(time * 2 + w.pos.x) * 0.12;
      if (w.active) w.ringMat.opacity = 0.4 + Math.sin(time * 3) * 0.2;
    }
    const flame = this.villageFire.getObjectByName('flame');
    if (flame) {
      flame.scale.set(1 + Math.sin(time * 14) * 0.12, 1 + Math.sin(time * 9) * 0.2, 1 + Math.cos(time * 11) * 0.12);
    }
    for (const t of this.torches) {
      if (!t.lit) continue;
      for (let i = 0; i < t.flames.length; i++) {
        const f = t.flames[i];
        f.scale.set(1 + Math.sin(time * 12 + i) * 0.14, 1 + Math.sin(time * 8 + i * 2) * 0.22, 1 + Math.cos(time * 10 + i) * 0.14);
      }
    }
    if (this.statueCore) {
      this.statueCore.rotation.y += dt * 0.8;
      this.statueCore.position.y = 4.6 + Math.sin(time * 1.6) * 0.15;
    }

    // Peti: tutup terbuka dan cahaya redup.
    for (const c of this.chests) {
      c.openT += ((c.opened ? 1 : 0) - c.openT) * Math.min(1, dt * 6);
      c.lid.rotation.x = -1.85 * c.openT;
      const glowMat = c.glow.material as THREE.MeshBasicMaterial;
      glowMat.opacity = c.opened ? 0.0 : 0.28 + Math.sin(time * 3 + c.pos.x) * 0.12;
      c.group.position.y = c.pos.y + (c.locked ? 0 : Math.sin(time * 2 + c.pos.z) * 0.02);
    }
  }
}
