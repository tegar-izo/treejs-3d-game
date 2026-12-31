import * as THREE from 'three';
import { terrainHeight } from '../terrain/terrain';
import { pbrTex, type PbrName } from '../textures/textures';

export interface LandmarkController {
  update(dt: number, time: number): void;
}

interface ColliderCircle {
  x: number;
  z: number;
  r: number;
}

function pbr(
  color: number,
  name: PbrName,
  rx = 1,
  ry = 1,
  opts: { roughness?: number; metalness?: number; normalScale?: number } = {},
): THREE.MeshStandardMaterial {
  const set = pbrTex(name, rx, ry);
  return new THREE.MeshStandardMaterial({
    color,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(opts.normalScale ?? 0.85, opts.normalScale ?? 0.85),
    roughnessMap: set.roughnessMap,
    roughness: opts.roughness ?? 0.88,
    metalness: opts.metalness ?? 0.0,
    envMapIntensity: 0.72,
  });
}

function buildCandiBentar(
  parent: THREE.Group,
  colliders: ColliderCircle[],
  x: number,
  z: number,
  rotY: number,
  runeColor: number,
): void {
  const y = terrainHeight(x, z);
  const gate = new THREE.Group();
  gate.name = 'candi-bentar';

  const stoneMat = pbr(0xa8a196, 'stone', 2, 2, { roughness: 0.9, normalScale: 0.95 });
  const darkMat = pbr(0x746d63, 'stone', 1, 1, { roughness: 0.94, normalScale: 1.0 });
  const runeMat = new THREE.MeshStandardMaterial({
    color: runeColor,
    emissive: runeColor,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.2,
    envMapIntensity: 0.72,
  });

  // Undakan batu di tengah gerbang (aman dilalui pemain).
  const stepMat = pbr(0x9a9387, 'stone', 3, 1, { roughness: 0.92 });
  const walkway = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 2.2), stepMat);
  walkway.position.y = 0.05;
  walkway.receiveShadow = true;
  gate.add(walkway);

  // Dua menara batu berundak simetris dengan celah tengah 3.8m.
  const tiers = [
    { w: 1.65, h: 1.15, d: 1.85 },
    { w: 1.48, h: 1.05, d: 1.62 },
    { w: 1.3, h: 0.95, d: 1.4 },
    { w: 1.08, h: 0.85, d: 1.18 },
    { w: 0.82, h: 0.78, d: 0.92 },
    { w: 0.52, h: 0.72, d: 0.62 },
  ];

  const offsetX = 2.72; // celah dalam ~3.8m (2.72 - 1.65/2 = 1.895 -> *2 = 3.79m)
  for (const side of [-1, 1]) {
    const tower = new THREE.Group();
    let curY = 0;

    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      // Sisi dalam dibuat lurus tegak khas Candi Bentar, sisi luar berundak.
      const shiftX = side * ((tiers[0].w - t.w) * 0.5 * -0.5);
      const block = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), stoneMat);
      block.position.set(shiftX, curY + t.h * 0.5, 0);
      block.castShadow = true;
      block.receiveShadow = true;
      tower.add(block);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(t.w + 0.18, 0.14, t.d + 0.18),
        darkMat,
      );
      trim.position.set(shiftX, curY + t.h, 0);
      trim.castShadow = true;
      tower.add(trim);

      curY += t.h + 0.08;
    }

    // Garis ukiran rune bercahaya lembut di sisi dalam & depan.
    const runeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.6, 0.14), runeMat);
    runeStrip.position.set(-side * (tiers[0].w * 0.42), 2.4, 0.68);
    tower.add(runeStrip);
    const runeBack = runeStrip.clone();
    runeBack.position.z = -0.68;
    tower.add(runeBack);

    tower.position.set(side * offsetX, -0.05, 0);
    gate.add(tower);

    // Collider hanya pada kaki masing-masing menara.
    const wx = x + Math.cos(rotY) * (side * offsetX);
    const wz = z - Math.sin(rotY) * (side * offsetX);
    colliders.push({ x: wx, z: wz, r: 1.25 });
  }

  gate.position.set(x, y, z);
  gate.rotation.y = rotY;
  parent.add(gate);
}

function buildBaleBengong(
  parent: THREE.Group,
  colliders: ColliderCircle[],
  x: number,
  z: number,
  rotY: number,
): void {
  const y = terrainHeight(x, z);
  const g = new THREE.Group();
  g.name = 'bale-bengong';

  const stoneMat = pbr(0xa69f93, 'stone', 2, 1, { roughness: 0.9 });
  const woodMat = pbr(0x8a5d36, 'bark', 1, 2, { roughness: 0.86, normalScale: 0.85 });
  const woodDarkMat = pbr(0x5f3e22, 'bark', 1, 1, { roughness: 0.9, normalScale: 0.9 });
  const roofMat = pbr(0x9a4936, 'roof', 3, 2, { roughness: 0.82, normalScale: 0.88 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a84e,
    roughness: 0.35,
    metalness: 0.72,
    envMapIntensity: 0.72,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe29a,
    emissive: 0xffa63d,
    emissiveIntensity: 1.2,
    roughness: 0.25,
    envMapIntensity: 0.65,
  });

  // Pondasi batu & lantai kayu panggung.
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.45, 3.6), stoneMat);
  plinth.position.y = 0.22;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 3.4), woodMat);
  deck.position.y = 0.5;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Anak tangga di sisi depan (+Z).
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 0.5), stoneMat);
  step.position.set(0, 0.12, 2.02);
  step.receiveShadow = true;
  g.add(step);

  // Empat tiang kayu sudut.
  const pOff = 1.42;
  for (const sx of [-pOff, pOff]) {
    for (const sz of [-pOff, pOff]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.6, 8), woodDarkMat);
      pillar.position.set(sx, 1.85, sz);
      pillar.castShadow = true;
      g.add(pillar);
    }
  }

  // Pagar kayu rendah di 3 sisi (depan +Z dibiarkan terbuka).
  const railBack = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.12, 0.12), woodDarkMat);
  railBack.position.set(0, 1.15, -pOff);
  g.add(railBack);
  for (const sx of [-pOff, pOff]) {
    const railSide = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.85), woodDarkMat);
    railSide.position.set(sx, 1.15, 0);
    g.add(railSide);
  }

  // Atap limasan bertingkat khas Nusantara.
  const roofLower = new THREE.Mesh(new THREE.ConeGeometry(3.15, 1.55, 4), roofMat);
  roofLower.position.y = 3.85;
  roofLower.rotation.y = Math.PI / 4;
  roofLower.castShadow = true;
  roofLower.receiveShadow = true;
  g.add(roofLower);

  const roofUpper = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.15, 4), roofMat);
  roofUpper.position.y = 4.78;
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.castShadow = true;
  g.add(roofUpper);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.48, 8), brassMat);
  finial.position.y = 5.45;
  g.add(finial);

  // Lentera gantung kuningan di tengah gazebo.
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 6), brassMat);
  chain.position.y = 2.82;
  g.add(chain);
  const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), lanternGlowMat);
  lamp.position.y = 2.38;
  g.add(lamp);

  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);
  colliders.push({ x, z, r: 2.1 });
}

interface FireflyState {
  points: THREE.Points;
  baseY: Float32Array;
  phases: Float32Array;
}

function buildBeringinKeramat(
  parent: THREE.Group,
  colliders: ColliderCircle[],
  x: number,
  z: number,
): FireflyState {
  const y = terrainHeight(x, z);
  const g = new THREE.Group();
  g.name = 'beringin-keramat';

  const barkMat = pbr(0x6b4e35, 'bark', 2, 3, { roughness: 0.94, normalScale: 1.0 });
  const stoneMat = pbr(0x9a948a, 'stone', 2, 1, { roughness: 0.92 });
  const clothMat = new THREE.MeshStandardMaterial({
    color: 0xb52b27,
    roughness: 0.85,
    metalness: 0.05,
    envMapIntensity: 0.7,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe3b64b,
    roughness: 0.42,
    metalness: 0.6,
    envMapIntensity: 0.72,
  });
  const leafDark = new THREE.MeshStandardMaterial({
    color: 0x2e6430,
    roughness: 0.86,
    envMapIntensity: 0.68,
  });
  const leafMid = new THREE.MeshStandardMaterial({
    color: 0x3f7d3a,
    roughness: 0.84,
    envMapIntensity: 0.68,
  });

  // Altar batu melingkar di dasar pohon.
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.7, 0.55, 12), stoneMat);
  altar.position.y = 0.27;
  altar.castShadow = true;
  altar.receiveShadow = true;
  g.add(altar);

  // Batang utama besar dan berurat.
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.55, 4.9, 10), barkMat);
  trunk.position.y = 2.65;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // Kain merah-emas adat yang melingkari batang keramat.
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.24, 0.72, 10), clothMat);
  sash.position.y = 1.65;
  g.add(sash);
  const trimTop = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.045, 6, 16), goldTrimMat);
  trimTop.rotation.x = Math.PI / 2;
  trimTop.position.y = 2.01;
  g.add(trimTop);
  const trimBot = trimTop.clone();
  trimBot.position.y = 1.29;
  g.add(trimBot);

  // 6 akar gantung mencapai tanah.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const dist = 1.95 + (i % 2) * 0.45;
    const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 4.6, 6), barkMat);
    root.position.set(Math.cos(a) * dist, 2.3, Math.sin(a) * dist);
    root.rotation.z = Math.cos(a) * -0.14;
    root.rotation.x = Math.sin(a) * 0.14;
    root.castShadow = true;
    g.add(root);
  }

  // 5 gugus tajuk daun rindang.
  const canopies: [number, number, number, number, THREE.MeshStandardMaterial][] = [
    [0, 6.2, 0, 3.1, leafDark],
    [1.8, 5.5, 0.9, 2.15, leafMid],
    [-1.9, 5.6, 0.7, 2.25, leafMid],
    [0.5, 5.4, -1.9, 2.1, leafDark],
    [-0.9, 6.8, -0.5, 1.95, leafMid],
  ];
  for (const [cx, cy, cz, r, mat] of canopies) {
    const c = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
    c.position.set(cx, cy, cz);
    c.scale.set(1.15, 0.72, 1.1);
    c.castShadow = true;
    c.receiveShadow = true;
    g.add(c);
  }

  // 16 kunang-kunang / kelopak bercahaya melayang di sekitar beringin.
  const count = 16;
  const positions = new Float32Array(count * 3);
  const baseY = new Float32Array(count);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rad = 2.4 + (i % 3) * 0.95;
    const py = 1.6 + (i % 4) * 0.85;
    positions[i * 3] = Math.cos(a) * rad;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = Math.sin(a) * rad;
    baseY[i] = py;
    phases[i] = i * 0.85;
  }
  const ptGeo = new THREE.BufferGeometry();
  ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const ptMat = new THREE.PointsMaterial({
    color: 0xffdf7e,
    size: 0.22,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const points = new THREE.Points(ptGeo, ptMat);
  g.add(points);

  g.position.set(x, y, z);
  parent.add(g);
  colliders.push({ x, z, r: 1.8 });

  return { points, baseY, phases };
}

interface PennantState {
  cloth: THREE.Mesh;
  baseRotZ: number;
  phase: number;
}

function buildUmbulUmbul(
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  color: number,
  phase: number,
): PennantState {
  const y = terrainHeight(x, z);
  const g = new THREE.Group();
  g.name = 'umbul-umbul';

  const poleMat = pbr(0x9a8248, 'bark', 1, 2, { roughness: 0.85 });
  const clothMat = new THREE.MeshStandardMaterial({
    color,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.68,
  });

  // Tiang bambu melengkung halus.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.06, 1.5, 0),
    new THREE.Vector3(0.24, 3.0, 0),
    new THREE.Vector3(0.58, 4.15, 0),
    new THREE.Vector3(1.02, 4.55, 0),
  ]);
  const pole = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.045, 6, false), poleMat);
  pole.castShadow = true;
  g.add(pole);

  // Bendera panjang meruncing.
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.46, 0);
  shape.lineTo(0.32, 1.8);
  shape.lineTo(0.04, 3.35);
  shape.lineTo(0, 0);
  const clothGeo = new THREE.ShapeGeometry(shape);
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0.08, 0.9, 0);
  cloth.rotation.z = -0.14;
  cloth.castShadow = true;
  g.add(cloth);

  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  return { cloth, baseRotZ: -0.14, phase };
}

export function buildNusantaraLandmarks(
  scene: THREE.Scene,
  colliders: ColliderCircle[],
): LandmarkController {
  const root = new THREE.Group();
  root.name = 'nusantara-landmarks';
  scene.add(root);

  // 1. Gapura Candi Bentar (Desa Angin & Reruntuhan)
  buildCandiBentar(root, colliders, -36, -55, 0.12, 0x72e6ff);
  buildCandiBentar(root, colliders, 24, 82, 0, 0xffaa44);

  // 2. Bale Bengong / Gazebo Desa
  buildBaleBengong(root, colliders, -24, -80, -0.45);

  // 3. Pohon Beringin Keramat + Kunang-Kunang
  const fireflies = buildBeringinKeramat(root, colliders, -56, -76);

  // 4. Umbul-Umbul Nusantara (6 lokasi)
  const pennantSpecs: [number, number, number, number][] = [
    [-39.2, -56.5, 0.25, 0xc93830],
    [-32.8, -56.5, -0.2, 0xe8a838],
    [-24.5, -71.5, 1.3, 0x2c8c84],
    [-43.5, -72.0, -1.2, 0xc93830],
    [-57.5, 39.5, 0.6, 0x2c8c84],
    [112.5, 122.2, 2.1, 0xe8a838],
  ];
  const pennants = pennantSpecs.map(([px, pz, rotY, col], idx) =>
    buildUmbulUmbul(root, px, pz, rotY, col, idx * 1.15),
  );

  return {
    update(_dt: number, time: number): void {
      // Gerakan melayang halus untuk kunang-kunang pohon beringin.
      const attr = fireflies.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < fireflies.baseY.length; i++) {
        attr.setY(i, fireflies.baseY[i] + Math.sin(time * 1.6 + fireflies.phases[i]) * 0.28);
      }
      attr.needsUpdate = true;

      // Kibaran pelan umbul-umbul tertiup angin pulau.
      for (const p of pennants) {
        p.cloth.rotation.y = Math.sin(time * 2.1 + p.phase) * 0.16;
        p.cloth.rotation.z = p.baseRotZ + Math.sin(time * 1.5 + p.phase) * 0.04;
      }
    },
  };
}
