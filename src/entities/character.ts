import * as THREE from 'three';

export type AnimMode = 'idle' | 'walk' | 'run' | 'air' | 'glide' | 'climb';

export interface AnimInput {
  mode: AnimMode;
  t: number;
  attackP: number; // -1 jika tidak menyerang, 0..1 progres
  attackIdx: number;
  castP: number; // -1 jika tidak menyerang
  castKind: 'skill' | 'burst' | null;
  climbDir: number; // -1 turun, 0 diam, 1 naik
  speedRatio?: number; // 0..1 untuk blend walk<->run kontinu
  turnVel?: number; // rad/detik untuk banking saat belok
  dashP?: number; // -1 atau 0..1 progres dash
  landP?: number; // -1 atau 0..1 progres benturan mendarat
  hurtP?: number; // -1 atau 0..1 progres tersentak kena pukul
}

interface SpringState {
  pos: number;
  vel: number;
}

const BODY_Y = 0.46;
const SWORD_REST_X = Math.PI * 0.72;
const SWORD_REST_Y = 0;
const SWORD_REST_Z = 0.08;

function std(color: number, roughness = 0.8, metalness = 0.02): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: false });
}

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Balok meruncing: lebar/tebal atas dan bawah berbeda. */
function taperBox(
  wTop: number,
  wBot: number,
  h: number,
  dTop: number,
  dBot: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const g = new THREE.BoxGeometry(1, h, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (top ? wTop : wBot));
    p.setZ(i, p.getZ(i) * (top ? dTop : dBot));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(rt: number, rb: number, h: number, sides: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, sides), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function sphere(r: number, mat: THREE.Material, x = 0, y = 0, z = 0, wSeg = 12, hSeg = 10): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, wSeg, hSeg), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Ease halus 0..1 (smoothstep). */
function ease(a: number, b: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

/** Ease-out kubik untuk snap ayunan cepat. */
function easeOutCubic(a: number, b: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  const inv = 1 - u;
  return 1 - inv * inv * inv;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Integrator pegas-peredam orde-2 (semi-implicit Euler). */
function stepSpring(s: SpringState, target: number, stiffness: number, damping: number, dt: number, impulse = 0): number {
  const h = Math.min(dt, 0.05);
  s.vel += impulse;
  const acc = (target - s.pos) * stiffness - s.vel * damping;
  s.vel += acc * h;
  s.pos += s.vel * h;
  return s.pos;
}

/** Karakter chibi stylized-PBR: kepala besar, badan dan kaki pendek, sendi halus, fisika pegas, dan pelacakan pedang. Menghadap +Z. */
export class Character {
  root = new THREE.Group();
  private body = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private elbowL = new THREE.Group();
  private elbowR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private kneeL = new THREE.Group();
  private kneeR = new THREE.Group();
  private cape = new THREE.Group();
  private tail = new THREE.Group();
  private ahoge = new THREE.Group();
  private sword = new THREE.Group();
  private swordBase = new THREE.Object3D();
  private swordTip = new THREE.Object3D();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();

  private accentMats: { mat: THREE.MeshStandardMaterial; mul: number }[] = [];
  private capeMat: THREE.MeshStandardMaterial | null = null;
  private cloakOverrideHex: number | null = null;
  private wingMats: THREE.MeshBasicMaterial[] = [];
  private eyes: THREE.Mesh[] = [];
  private phase = 0;
  private blinkT = 0;
  private nextBlink = 2.4;
  private prevTorsoY = 0;
  private prevMode: AnimMode = 'idle';
  private prevLandActive = false;
  private prevDashActive = false;
  private prevAttackActive = false;
  private prevSkillRelease = false;

  // Fisika pegas orde-2 untuk jubah, ekor kuda, dan jambul.
  private springCapeX: SpringState = { pos: 0.12, vel: 0 };
  private springCapeZ: SpringState = { pos: 0, vel: 0 };
  private springTailX: SpringState = { pos: 0.1, vel: 0 };
  private springTailZ: SpringState = { pos: 0, vel: 0 };
  private springAhogeX: SpringState = { pos: 0, vel: 0 };
  private springAhogeZ: SpringState = { pos: -0.4, vel: 0 };

  private cur = {
    legL: 0,
    legR: 0,
    kneeL: 0.05,
    kneeR: 0.05,
    armLx: 0.03,
    armRx: 0.03,
    armLz: 0.18,
    armRz: -0.18,
    elbowL: -0.22,
    elbowR: -0.22,
    torsoX: 0.02,
    torsoY: 0,
    torsoZ: 0,
    bodyY: BODY_Y,
    bodyZ: 0,
    bodyRotY: 0,
    scaleY: 1,
    scaleXZ: 1,
    headX: 0,
    headY: 0,
    headZ: 0,
    swordX: SWORD_REST_X,
    swordY: SWORD_REST_Y,
    swordZ: SWORD_REST_Z,
    eye: 1,
  };

  private registerAccent(mat: THREE.MeshStandardMaterial, mul: number): THREE.MeshStandardMaterial {
    mat.color.multiplyScalar(mul);
    this.accentMats.push({ mat, mul });
    return mat;
  }

  constructor(accentHex: number) {
    // Material PBR smooth-shaded dengan sifat fisik per bahan.
    const skin = std(0xf3c9a2, 0.68, 0.0);
    const skinShade = std(0xe0b18a, 0.7, 0.0);
    const mouthMat = std(0xa4685c, 0.65, 0.0);
    const tunic = std(0xf6f1e3, 0.86, 0.02);
    const tunicTrim = std(0xd7cbb2, 0.84, 0.02);
    const pants = std(0x3c4060, 0.86, 0.02);
    const boots = std(0x5b4534, 0.52, 0.08);
    const bootsDark = std(0x453428, 0.52, 0.08);
    const dark = std(0x24242f, 0.22, 0.05);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const brown = std(0x8a5a3a, 0.52, 0.08);
    const brownDark = std(0x6b4628, 0.52, 0.08);
    const steel = std(0xd7e1ea, 0.22, 0.88);
    const steelLight = std(0xf4f8fb, 0.16, 0.92);
    const gold = std(0xe2b94d, 0.26, 0.9);
    const accentCloth = this.registerAccent(std(accentHex, 0.86, 0.02), 1);
    const capeMat = std(accentHex, 0.86, 0.02);
    this.capeMat = capeMat;
    const accentHair = this.registerAccent(std(accentHex, 0.58, 0.05), 1);
    const accentHairDark = this.registerAccent(std(accentHex, 0.62, 0.04), 0.72);
    const accentDark = this.registerAccent(std(accentHex, 0.84, 0.04), 0.72);
    const accentDeep = this.registerAccent(std(accentHex, 0.42, 0.35), 0.5);

    // Badan (pivot pinggul yang memuat torso & kedua kaki agar lompatan, levitasi, dan putaran 360° tetap menyatu).
    this.body.position.set(0, BODY_Y, 0);
    this.body.add(this.torso);
    this.root.add(this.body);

    // Kaki pendek: paha, sendi lutut bulat, betis, manset, sepatu kulit.
    for (const [group, knee, x] of [
      [this.legL, this.kneeL, -0.105],
      [this.legR, this.kneeR, 0.105],
    ] as [THREE.Group, THREE.Group, number][]) {
      group.position.set(x, 0, 0);
      group.add(cyl(0.1, 0.092, 0.2, 12, pants, 0, -0.1, 0));
      knee.position.set(0, -0.2, 0);
      knee.add(sphere(0.088, pants, 0, 0, 0, 10, 8));
      knee.add(cyl(0.088, 0.08, 0.16, 12, pants, 0, -0.08, 0));
      knee.add(cyl(0.102, 0.098, 0.055, 12, bootsDark, 0, -0.155, 0));
      knee.add(taperBox(0.17, 0.2, 0.14, 0.2, 0.3, boots, 0, -0.19, 0.035));
      group.add(knee);
      this.body.add(group);
    }

    // Pinggul, ikat pinggang kulit, dan gesper.
    this.torso.add(taperBox(0.32, 0.3, 0.12, 0.22, 0.21, pants, 0, 0.04, 0));
    this.torso.add(taperBox(0.345, 0.335, 0.065, 0.235, 0.235, brown, 0, 0.115, 0));
    const buckle = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gold);
    buckle.position.set(0, 0.115, 0.125);
    buckle.scale.set(1, 1, 0.5);
    buckle.castShadow = true;
    this.torso.add(buckle);
    // Tas pinggang kulit di sisi kanan.
    const pouch = box(0.11, 0.13, 0.085, brownDark, 0.185, 0.065, 0.045);
    pouch.rotation.y = 0.4;
    this.torso.add(pouch);
    const pouchFlap = box(0.12, 0.045, 0.095, brown, 0.185, 0.12, 0.045);
    pouchFlap.rotation.y = 0.4;
    this.torso.add(pouchFlap);

    // Dada: lebar di bahu, meruncing ke pinggang.
    this.torso.add(taperBox(0.44, 0.3, 0.34, 0.27, 0.21, tunic, 0, 0.29, 0));
    // Kerah.
    this.torso.add(cyl(0.105, 0.175, 0.085, 12, tunicTrim, 0, 0.44, 0));
    // Selempang dada.
    const chest = box(0.1, 0.36, 0.05, accentCloth, 0, 0.3, 0.117);
    chest.rotation.z = 0.55;
    this.torso.add(chest);
    const stud = sphere(0.038, gold, 0.015, 0.36, 0.135, 10, 8);
    this.torso.add(stud);

    // Jubah belakang: dua lapis kain meruncing dengan tepi terang.
    this.cape.position.set(0, 0.39, -0.15);
    this.torso.add(this.cape);
    this.cape.add(taperBox(0.32, 0.46, 0.42, 0.045, 0.05, capeMat, 0, -0.21, -0.02));
    this.cape.add(taperBox(0.46, 0.48, 0.055, 0.05, 0.055, tunicTrim, 0, -0.445, -0.02));
    // Pengait jubah emas di kedua bahu.
    for (const sx of [-1, 1]) {
      const clasp = sphere(0.042, gold, sx * 0.19, 0.42, -0.12, 10, 8);
      this.torso.add(clasp);
    }

    // Kepala besar (chibi).
    this.head.position.set(0, 0.43, 0);
    this.torso.add(this.head);
    this.head.add(cyl(0.07, 0.085, 0.09, 10, skinShade, 0, 0.03, 0));
    // Rahang lebih sempit dari dahi.
    this.head.add(taperBox(0.54, 0.44, 0.5, 0.5, 0.44, skin, 0, 0.29, 0.01));
    // Hidung dan mulut.
    this.head.add(box(0.04, 0.04, 0.03, skinShade, 0, 0.225, 0.248));
    this.head.add(box(0.07, 0.02, 0.015, mouthMat, 0, 0.14, 0.238));
    // Telinga.
    for (const sx of [-1, 1]) {
      this.head.add(box(0.05, 0.11, 0.09, skinShade, sx * 0.268, 0.27, -0.01));
    }
    // Mata besar dengan kilau, dan alis.
    for (const sx of [-1, 1]) {
      const eye = box(0.1, 0.13, 0.03, dark, sx * 0.125, 0.27, 0.248);
      this.eyes.push(eye);
      this.head.add(eye);
      const glint = box(0.035, 0.045, 0.012, white, sx * 0.125 - 0.022, 0.3, 0.266);
      glint.castShadow = false;
      this.eyes.push(glint);
      this.head.add(glint);
      const brow = box(0.1, 0.022, 0.02, accentDeep, sx * 0.125, 0.365, 0.252);
      brow.rotation.z = sx * 0.12;
      this.head.add(brow);
      // Surai samping yang membingkai pipi.
      this.head.add(taperBox(0.11, 0.05, 0.36, 0.13, 0.07, accentHair, sx * 0.28, 0.3, 0.05));
    }
    // Rambut: atap, belakang, dan poni.
    this.head.add(taperBox(0.48, 0.6, 0.2, 0.44, 0.56, accentHair, 0, 0.57, -0.01));
    const capTop = taperBox(0.34, 0.48, 0.1, 0.3, 0.44, accentHair, 0, 0.7, -0.01);
    this.head.add(capTop);
    this.head.add(taperBox(0.56, 0.47, 0.5, 0.2, 0.26, accentHairDark, 0, 0.3, -0.24));
    const bangL = taperBox(0.18, 0.08, 0.22, 0.055, 0.035, accentHair, -0.19, 0.42, 0.23);
    bangL.rotation.z = -0.15;
    this.head.add(bangL);
    const bangR = taperBox(0.18, 0.08, 0.22, 0.055, 0.035, accentHair, 0.19, 0.42, 0.23);
    bangR.rotation.z = 0.15;
    this.head.add(bangR);
    this.head.add(taperBox(0.17, 0.06, 0.25, 0.055, 0.035, accentHair, 0, 0.41, 0.245));
    const bangML = taperBox(0.13, 0.05, 0.2, 0.05, 0.03, accentHair, -0.1, 0.42, 0.24);
    bangML.rotation.z = -0.06;
    this.head.add(bangML);
    const bangMR = taperBox(0.13, 0.05, 0.19, 0.05, 0.03, accentHair, 0.1, 0.42, 0.24);
    bangMR.rotation.z = 0.06;
    this.head.add(bangMR);
    // Jambul kecil di puncak kepala sebagai grup pegas tersendiri.
    this.ahoge.position.set(0.02, 0.71, 0.02);
    this.ahoge.rotation.z = -0.4;
    this.ahoge.add(taperBox(0.075, 0.025, 0.16, 0.075, 0.025, accentHair, 0, 0.06, 0));
    this.head.add(this.ahoge);
    // Ekor kuda sebagai grup pegas tersendiri.
    this.tail.position.set(0, 0.3, -0.4);
    this.head.add(this.tail);
    this.tail.add(sphere(0.06, accentDeep, 0, 0, 0, 10, 8));
    this.tail.add(taperBox(0.15, 0.055, 0.42, 0.14, 0.07, accentHair, 0, -0.2, -0.03));

    // Lengan pendek: bahu bulat, lengan baju, manset, sendi siku bulat, lengan bawah, tangan bulat.
    for (const [group, elbow, x] of [
      [this.armL, this.elbowL, -0.27],
      [this.armR, this.elbowR, 0.27],
    ] as [THREE.Group, THREE.Group, number][]) {
      group.position.set(x, 0.36, 0);
      const shoulder = sphere(0.1, tunic, 0, -0.01, 0, 12, 10);
      shoulder.scale.set(1, 0.95, 1);
      group.add(shoulder);
      group.add(taperBox(0.155, 0.12, 0.2, 0.155, 0.125, tunic, 0, -0.11, 0));
      group.add(cyl(0.08, 0.085, 0.04, 12, tunicTrim, 0, -0.22, 0));
      elbow.position.set(0, -0.2, 0);
      elbow.add(sphere(0.07, accentDark, 0, 0, 0, 10, 8));
      elbow.add(cyl(0.07, 0.062, 0.16, 12, accentDark, 0, -0.09, 0));
      elbow.add(cyl(0.076, 0.076, 0.035, 12, accentDeep, 0, -0.04, 0));
      const hand = sphere(0.068, skin, 0, -0.2, 0, 12, 10);
      hand.scale.set(0.9, 1.05, 0.95);
      elbow.add(hand);
      group.add(elbow);
      this.torso.add(group);
    }

    // Pedang di tangan kanan: gagang kulit, pommel & pelindung emas, bilah baja reflektif + pelacak trail.
    this.sword.position.set(0, -0.2, 0.02);
    this.sword.rotation.set(SWORD_REST_X, SWORD_REST_Y, SWORD_REST_Z);
    this.sword.add(cyl(0.028, 0.032, 0.13, 10, brownDark, 0, 0, 0));
    this.sword.add(sphere(0.038, gold, 0, -0.075, 0, 10, 8));
    this.sword.add(taperBox(0.26, 0.2, 0.045, 0.07, 0.06, gold, 0, 0.078, 0));
    this.sword.add(taperBox(0.1, 0.085, 0.26, 0.03, 0.026, steel, 0, 0.23, 0));
    this.sword.add(taperBox(0.085, 0.008, 0.17, 0.026, 0.006, steel, 0, 0.445, 0));
    this.sword.add(box(0.018, 0.3, 0.036, steelLight, 0, 0.23, 0));
    this.swordBase.position.set(0, 0.1, 0);
    this.swordTip.position.set(0, 0.56, 0);
    this.sword.add(this.swordBase);
    this.sword.add(this.swordTip);
    this.elbowR.add(this.sword);

    // Sayap layang-layang (tampil hanya saat meluncur).
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(1.55, 0.42);
    wingShape.quadraticCurveTo(1.25, 0.72, 0.2, 0.82);
    wingShape.lineTo(0, 0.3);
    wingShape.closePath();
    const wingGeo = new THREE.ShapeGeometry(wingShape, 6);
    for (const [group, sx] of [
      [this.wingL, -1],
      [this.wingR, 1],
    ] as [THREE.Group, number][]) {
      const mat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.82, side: THREE.DoubleSide });
      this.wingMats.push(mat);
      const mesh = new THREE.Mesh(wingGeo, mat);
      mesh.scale.set(sx, 1, 1);
      group.add(mesh);
      group.scale.setScalar(0.8);
      group.position.set(sx * 0.06, 0.4, -0.12);
      group.rotation.set(-0.35, 0, 0);
      group.visible = false;
      this.torso.add(group);
    }
  }

  setAccent(hex: number): void {
    for (const a of this.accentMats) a.mat.color.setHex(hex).multiplyScalar(a.mul);
    if (this.capeMat && this.cloakOverrideHex === null) this.capeMat.color.setHex(hex);
    for (const m of this.wingMats) m.color.setHex(hex);
  }

  setCloakOverride(hex: number | null, fallbackHex: number): void {
    this.cloakOverrideHex = hex;
    if (this.capeMat) this.capeMat.color.setHex(hex ?? fallbackHex);
  }

  /** Ambil posisi dunia pangkal dan ujung bilah pedang untuk SwordTrail. */
  getSwordSegment(baseOut: THREE.Vector3, tipOut: THREE.Vector3): void {
    this.root.updateMatrixWorld(true);
    this.swordBase.getWorldPosition(baseOut);
    this.swordTip.getWorldPosition(tipOut);
  }

  update(dt: number, s: AnimInput): void {
    const mode = s.mode;
    const moving = mode === 'walk' || mode === 'run';
    const speedRatio =
      s.speedRatio !== undefined ? clamp(s.speedRatio, 0, 1) : mode === 'run' ? 1 : mode === 'walk' ? 0.55 : 0;
    const runBlend = moving ? clamp((speedRatio - 0.5) / 0.5, 0, 1) : 0;
    const moveScale = moving ? clamp(speedRatio / 0.5, 0.35, 1) : 0;
    const turnVel = s.turnVel ?? 0;

    const freq = moving ? lerp(7.6, 11.8, runBlend) : 8.0;
    if (moving || (mode === 'climb' && s.climbDir !== 0)) this.phase += dt * freq;
    const p = this.phase;
    const t = s.t;
    const sinP = Math.sin(p);
    const cosP = Math.cos(p);

    // Nilai awal: berdiri santai dengan lutut dan siku sedikit menekuk.
    let legL = 0;
    let legR = 0;
    let kneeL = 0.05;
    let kneeR = 0.05;
    let armLx = 0.03;
    let armRx = 0.03;
    let armLz = 0.18;
    let armRz = -0.18;
    let elbowL = -0.22;
    let elbowR = -0.22;
    let torsoX = 0.02;
    let torsoY = 0;
    let torsoZ = 0;
    let bodyY = BODY_Y;
    let bodyZ = 0;
    let bodyRotY = 0;
    let spinningFull = false;
    let scaleY = 1;
    let scaleXZ = 1;
    let capeX = 0.12;
    let headX = 0;
    let headY = 0;
    let headZ = 0;
    let tailX = 0.1;
    let tailZ = 0;
    let ahogeX = 0;
    let ahogeZ = -0.4;
    let swordX = SWORD_REST_X;
    let swordY = SWORD_REST_Y;
    let swordZ = SWORD_REST_Z;

    switch (mode) {
      case 'idle': {
        const br = Math.sin(t * 1.8); // napas
        const sw = Math.sin(t * 0.7); // goyangan berat badan
        bodyY = BODY_Y + br * 0.008;
        torsoX = 0.02 + br * 0.008;
        torsoY = sw * 0.035;
        torsoZ = Math.sin(t * 0.9 + 0.6) * 0.02;
        armLx = 0.03 + sw * 0.04;
        armRx = 0.03 - sw * 0.04;
        armLz = 0.18 + br * 0.02;
        armRz = -0.18 - br * 0.02;
        elbowL = -0.22 - br * 0.03;
        elbowR = -0.22 - br * 0.03;
        headX = br * 0.015;
        headY = Math.sin(t * 0.45) * 0.08;
        headZ = Math.sin(t * 0.6) * 0.03;
        capeX = 0.12 + Math.sin(t * 1.2) * 0.025;
        tailX = 0.08 + Math.sin(t * 1.5) * 0.05;
        tailZ = Math.sin(t * 1.1) * 0.06;
        ahogeZ = -0.4 + Math.sin(t * 2.1) * 0.06;
        break;
      }
      case 'walk':
      case 'run': {
        // Blend kontinu antara walk dan run berdasarkan speedRatio.
        const sw = lerp(0.58, 1.04, runBlend) * moveScale;
        const kb = lerp(0.65, 1.08, runBlend) * moveScale;
        legL = sinP * sw;
        legR = -sinP * sw;
        kneeL = 0.07 + Math.max(0, -cosP) * kb;
        kneeR = 0.07 + Math.max(0, cosP) * kb;
        armLx = -sinP * sw * lerp(0.75, 0.88, runBlend);
        armRx = sinP * sw * lerp(0.75, 0.88, runBlend);
        const elbowBase = lerp(-0.46, -0.98, runBlend);
        elbowL = elbowBase - Math.max(0, sinP) * lerp(0.18, 0.28, runBlend);
        elbowR = elbowBase - Math.max(0, -sinP) * lerp(0.18, 0.28, runBlend);
        armLz = lerp(0.17, 0.14, runBlend);
        armRz = -lerp(0.17, 0.14, runBlend);
        torsoX = lerp(0.09, 0.28, runBlend) * moveScale;
        torsoY = sinP * lerp(0.09, 0.17, runBlend) * moveScale;
        torsoZ = cosP * lerp(0.022, 0.045, runBlend) * moveScale;
        bodyY = BODY_Y + Math.abs(sinP) * lerp(0.022, 0.058, runBlend) * moveScale - lerp(0, 0.022, runBlend);
        headX = -torsoX * 0.62 + sinP * 0.02;
        headZ = -cosP * lerp(0.018, 0.032, runBlend);
        capeX = lerp(0.38, 0.86, runBlend) * moveScale + Math.sin(p * 2) * lerp(0.03, 0.08, runBlend);
        tailX = lerp(0.32, 0.74, runBlend) * moveScale + Math.abs(sinP) * 0.13;
        tailZ = cosP * lerp(0.08, 0.14, runBlend);
        ahogeX = -lerp(0.12, 0.34, runBlend) * moveScale;
        ahogeZ = -0.4 + cosP * 0.08;
        break;
      }
      case 'air': {
        legL = -0.55;
        kneeL = 0.85;
        legR = 0.35;
        kneeR = 0.5;
        armLz = 0.9;
        armRz = -0.9;
        armLx = -0.4;
        armRx = -0.4;
        elbowL = -0.5;
        elbowR = -0.5;
        torsoX = 0.1;
        capeX = 0.72;
        headX = -0.12;
        tailX = 0.55;
        ahogeX = 0.22;
        break;
      }
      case 'glide': {
        const g = Math.sin(t * 1.7);
        legL = 0.3 + g * 0.03;
        kneeL = 0.35;
        legR = 0.22;
        kneeR = 0.3;
        armLz = 1.35 + g * 0.05;
        armRz = -1.35 - g * 0.05;
        armLx = -0.2;
        armRx = -0.2;
        elbowL = -0.15;
        elbowR = -0.15;
        torsoX = 0.42;
        torsoY = Math.sin(t * 0.9) * 0.05;
        torsoZ = g * 0.06;
        capeX = 1.15 + g * 0.06;
        headX = -0.34;
        tailX = 1.05 + g * 0.1;
        tailZ = g * 0.15;
        ahogeX = -0.38;
        break;
      }
      case 'climb': {
        const c = s.climbDir !== 0 ? 1 : 0;
        const cp = this.phase;
        armLx = -2.45 + Math.sin(cp) * 0.4 * c;
        armRx = -2.45 - Math.sin(cp) * 0.4 * c;
        armLz = 0.3;
        armRz = -0.3;
        elbowL = -0.55 + Math.sin(cp) * 0.2;
        elbowR = -0.55 - Math.sin(cp) * 0.2;
        legL = -0.35 + Math.sin(cp) * 0.35 * c;
        legR = -0.35 - Math.sin(cp) * 0.35 * c;
        kneeL = 0.85 + Math.sin(cp) * 0.2 * c;
        kneeR = 0.85 - Math.sin(cp) * 0.2 * c;
        torsoX = 0.1;
        torsoZ = Math.sin(cp) * 0.04 * c;
        headX = -0.3;
        capeX = 0.2;
        tailX = 0.15;
        break;
      }
    }

    // Banking/leaning torso saat berbelok sambil bergerak.
    if (mode === 'walk' || mode === 'run' || mode === 'glide') {
      const bankStrength = mode === 'glide' ? 0.08 : lerp(0.03, 0.065, runBlend);
      const bank = clamp(turnVel * bankStrength, -0.3, 0.3);
      torsoZ += bank;
      headZ -= bank * 0.35;
      tailZ -= bank * 0.6;
    }

    // Landing squash-and-stretch.
    const landActive = s.landP !== undefined && s.landP >= 0;
    if (landActive) {
      const lp = clamp(s.landP!, 0, 1);
      const squash = Math.sin(Math.min(1, lp * 1.45) * Math.PI) * (1 - lp * 0.35);
      bodyY -= squash * 0.125;
      kneeL += squash * 0.56;
      kneeR += squash * 0.56;
      legL -= squash * 0.24;
      legR -= squash * 0.24;
      torsoX += squash * 0.18;
      armLz += squash * 0.22;
      armRz -= squash * 0.22;
      scaleY = 1 - squash * 0.13;
      scaleXZ = 1 + squash * 0.075;
    }

    // Pose dash condong ke depan.
    const dashActive = s.dashP !== undefined && s.dashP >= 0;
    if (dashActive) {
      const dp = Math.sin(clamp(s.dashP!, 0, 1) * Math.PI);
      torsoX = lerp(torsoX, 0.58, dp);
      headX = lerp(headX, -0.44, dp);
      bodyY = lerp(bodyY, BODY_Y - 0.06, dp);
      bodyZ = lerp(bodyZ, 0.08, dp);
      legL = lerp(legL, -0.75, dp);
      kneeL = lerp(kneeL, 1.05, dp);
      legR = lerp(legR, 0.85, dp);
      kneeR = lerp(kneeR, 0.35, dp);
      armLx = lerp(armLx, 0.85, dp);
      armRx = lerp(armRx, 0.72, dp);
      armLz = lerp(armLz, 0.36, dp);
      armRz = lerp(armRz, -0.36, dp);
      elbowL = lerp(elbowL, -0.35, dp);
      elbowR = lerp(elbowR, -0.35, dp);
      capeX = lerp(capeX, 1.38, dp);
      tailX = lerp(tailX, 1.18, dp);
      ahogeX = lerp(ahogeX, -0.55, dp);
      scaleY = lerp(scaleY, 0.94, dp);
      scaleXZ = lerp(scaleXZ, 1.04, dp);
    }

    // Kombo 3 tebasan pedang yang sangat kontras: Forward Lunge -> 360° Whirlwind Spin -> Leaping Overhead Slam.
    const attackActive = s.attackP >= 0;
    if (attackActive) {
      const k = clamp(s.attackP, 0, 1);
      const wind = k < 0.24 ? ease(0, 0.24, k) : 1 - ease(0.24, 0.42, k);
      const snap = easeOutCubic(0.2, 0.46, k);
      const settle = 1 - ease(0.68, 1.0, k);
      const hit = snap * settle;
      const follow = ease(0.42, 0.68, k) * settle;
      const variant = ((s.attackIdx % 3) + 3) % 3;

      if (variant === 0) {
        // Variant 0: Forward Lunge Diagonal Slash — kuda-kuda maju dalam, tebas diagonal lebar kanan-atas ke kiri-bawah.
        armRx = -2.45 * wind - 0.68 * hit + 0.18 * follow;
        armRz = 0.88 * wind - 0.82 * hit;
        elbowR = -0.58 * wind - 0.16 * hit - 0.2 * follow;
        armLx = 0.35 * wind + 0.62 * hit;
        armLz = -0.45 * hit - 0.2 * wind;
        elbowL = -0.62;
        torsoY = -0.8 * wind + 0.86 * hit;
        torsoZ = -0.14 * wind + 0.16 * hit;
        torsoX = -0.06 * wind + 0.34 * hit;
        headY = -torsoY * 0.35;
        headX = -0.12 * hit;
        bodyZ += 0.24 * hit - 0.05 * wind;
        bodyY = BODY_Y - 0.03 * wind - 0.075 * hit;
        legL = -0.82 * hit + 0.14 * wind;
        kneeL = 0.94 * hit + 0.15 * wind;
        legR = 0.84 * hit - 0.1 * wind;
        kneeR = 0.16 * hit + 0.06;
        capeX = Math.max(capeX, 0.65 * hit + 0.22);
        tailX = Math.max(tailX, 0.55 * hit + 0.18);
        swordX = Math.PI * 0.85 * wind + Math.PI * 0.92 * hit + SWORD_REST_X * (1 - wind - hit);
        swordY = -0.38 * wind + 0.42 * hit;
        swordZ = SWORD_REST_Z + 0.45 * wind - 0.55 * hit;
      } else if (variant === 1) {
        // Variant 1: 360° Spinning Whirlwind Slash — putaran penuh 2π pada body.rotation.y dengan bilah mendatar.
        spinningFull = true;
        const spinP = easeOutCubic(0.08, 0.86, k);
        bodyRotY = spinP * Math.PI * 2;
        const spinEnv = Math.sin(clamp((k - 0.04) / 0.88, 0, 1) * Math.PI);
        const spinPeak = ease(0.05, 0.2, k) * (1 - ease(0.76, 1.0, k));
        armRx = -0.45 * spinPeak - 1.1 * (1 - spinPeak) * wind;
        armRz = 1.42 * spinPeak;
        elbowR = -0.06 * spinPeak - 0.3 * (1 - spinPeak);
        armLx = -0.32 * spinPeak;
        armLz = -1.18 * spinPeak;
        elbowL = -0.25 * spinPeak;
        torsoX = 0.24 * spinPeak;
        torsoY = 0.28 * spinEnv;
        torsoZ = -0.14 * spinEnv;
        headY = -0.2 * spinEnv;
        headX = -0.1 * spinPeak;
        bodyY = BODY_Y - 0.045 * spinPeak;
        bodyZ += 0.06 * spinPeak;
        legL = -0.36 * spinPeak;
        kneeL = 0.56 * spinPeak;
        legR = 0.42 * spinPeak;
        kneeR = 0.46 * spinPeak;
        // Gaya sentrifugal mengangkat jubah & ekor kuda keluar!
        capeX = Math.max(capeX, 1.42 * spinEnv + 0.35);
        tailX = Math.max(tailX, 1.32 * spinEnv + 0.3);
        tailZ = -0.52 * spinEnv;
        ahogeX = -0.45 * spinEnv;
        swordX = lerp(SWORD_REST_X, Math.PI * 0.98, spinPeak);
        swordY = 0;
        swordZ = lerp(SWORD_REST_Z, -0.08, spinPeak);
      } else {
        // Variant 2: Leaping Overhead Slam — lompatan tinggi ke udara, kedua tangan mengangkat pedang di puncak, lalu hantam bawah keras.
        const airCurve = k < 0.62 ? Math.sin(clamp((k - 0.03) / 0.59, 0, 1) * Math.PI) : 0;
        const airLift = Math.pow(airCurve, 0.82);
        const rise = ease(0.02, 0.36, k) * (1 - ease(0.42, 0.58, k));
        const slam = easeOutCubic(0.42, 0.64, k) * (1 - ease(0.76, 1.0, k));
        const landCrunch = k >= 0.56 ? Math.sin(clamp((k - 0.56) / 0.36, 0, 1) * Math.PI) : 0;

        bodyY = BODY_Y + 0.65 * airLift - 0.14 * landCrunch;
        bodyZ += 0.16 * slam;
        scaleY = 1 + 0.11 * airLift - 0.22 * landCrunch;
        scaleXZ = 1 - 0.05 * airLift + 0.15 * landCrunch;

        // Kaki tertekuk di udara saat melompat, lalu menahan bantingan saat mendarat.
        legL = -0.95 * airLift - 0.52 * landCrunch;
        kneeL = 1.42 * airLift + 0.86 * landCrunch;
        legR = -0.78 * airLift + 0.42 * landCrunch;
        kneeR = 1.32 * airLift + 0.58 * landCrunch;

        // Kedua tangan mengangkat pedang tinggi di puncak lompatan lalu menghantam vertikal ke bawah.
        armRx = -3.08 * rise - 0.52 * slam;
        armRz = -0.18 * rise - 0.08 * slam;
        elbowR = -0.32 * rise - 0.14 * slam;
        armLx = -2.88 * rise + 0.55 * slam;
        armLz = 0.22 * rise - 0.45 * slam;
        elbowL = -0.36 * rise - 0.32 * slam;
        torsoX = -0.28 * rise + 0.58 * slam + 0.16 * landCrunch;
        torsoY = -0.12 * rise + 0.1 * slam;
        headX = -0.24 * rise + 0.18 * slam;
        capeX = Math.max(capeX, 0.95 * airLift + 0.55 * slam);
        tailX = Math.max(tailX, 0.88 * airLift + 0.45 * slam);
        swordX = SWORD_REST_X + 0.45 * rise + 0.72 * slam;
        swordY = 0.06 * slam;
        swordZ = SWORD_REST_Z - 0.06 * rise + 0.12 * slam;
      }
    }

    // Skill atau Ulti (Burst): animasi melayang dramatis lalu hentakan pelepasan.
    if (s.castP >= 0) {
      const k = clamp(s.castP, 0, 1);
      if (s.castKind === 'burst') {
        const charge = ease(0.0, 0.3, k) * (1 - ease(0.48, 0.62, k));
        const levitate = k < 0.55 ? ease(0.0, 0.34, k) : 1 - easeOutCubic(0.55, 0.78, k);
        const release = easeOutCubic(0.52, 0.72, k) * (1 - ease(0.84, 1.0, k));
        const landSq = k >= 0.68 ? Math.sin(clamp((k - 0.68) / 0.28, 0, 1) * Math.PI) : 0;

        bodyY = BODY_Y + 0.42 * levitate - 0.11 * landSq;
        bodyZ += 0.22 * release;
        bodyRotY = -0.58 * charge + 0.18 * release;
        scaleY = 1 + 0.07 * levitate - 0.15 * landSq;
        scaleXZ = 1 - 0.03 * levitate + 0.1 * landSq;

        legL = -0.34 * levitate - 0.48 * release;
        kneeL = 0.62 * levitate + 0.68 * release;
        legR = 0.3 * levitate + 0.44 * release;
        kneeR = 0.35 * levitate + 0.28 * release;

        armRx = -3.05 * charge - 0.66 * release;
        armRz = 0.52 * charge - 0.58 * release;
        elbowR = -0.14 * charge - 0.15 * release;
        armLx = -2.72 * charge - 0.85 * release;
        armLz = -0.56 * charge - 0.65 * release;
        elbowL = -0.2 * charge - 0.28 * release;
        torsoX = -0.28 * charge + 0.46 * release;
        torsoY = -0.25 * charge + 0.42 * release;
        torsoZ = -0.1 * charge + 0.12 * release;
        headX = -0.3 * charge + 0.12 * release;
        headY = 0.22 * charge - 0.15 * release;

        // Jubah & rambut berkibar dramatis ke atas saat melayang.
        capeX = Math.max(capeX, 1.48 * levitate + 0.72 * release);
        tailX = Math.max(tailX, 1.38 * levitate + 0.58 * release);
        ahogeX = 0.62 * levitate - 0.32 * release;
        swordX = lerp(SWORD_REST_X, Math.PI * 0.96, charge) + 0.62 * release;
        swordY = 0.15 * release;
        swordZ = SWORD_REST_Z - 0.32 * release;
      } else {
        // Skill E: putaran kumpul cepat dengan tangan kiri mengisi & pedang ditarik (k < 0.32),
        // diikuti hentakan dorong maju energik + lompatan tipis (+0.12) dan kibaran jubah/ekor (k >= 0.32).
        const gather = k < 0.32 ? ease(0.0, 0.28, k) : 1 - ease(0.32, 0.45, k);
        const release = k >= 0.32 ? easeOutCubic(0.32, 0.54, k) * (1 - ease(0.76, 1.0, k)) : 0;
        const hop = k >= 0.32 ? Math.sin(clamp((k - 0.32) / 0.52, 0, 1) * Math.PI) : 0;

        bodyY = BODY_Y - 0.045 * gather + 0.12 * hop;
        bodyZ += -0.06 * gather + 0.22 * release;
        scaleY = 1 - 0.06 * gather + 0.07 * hop;
        scaleXZ = 1 + 0.04 * gather - 0.03 * hop;

        legL = 0.15 * gather - 0.48 * release - 0.18 * hop;
        kneeL = 0.38 * gather + 0.62 * release + 0.32 * hop;
        legR = -0.18 * gather + 0.54 * release + 0.15 * hop;
        kneeR = 0.32 * gather + 0.26 * release + 0.24 * hop;

        // Tangan kiri (off-hand) mengisi energi di dada lalu mendorong melepaskan; tangan kanan menarik bilah lalu menusuk maju.
        armLx = -1.35 * gather - 1.58 * release;
        armLz = -0.36 * gather + 0.54 * release;
        elbowL = -1.05 * gather - 0.16 * release;
        armRx = 0.68 * gather - 1.76 * release;
        armRz = -0.54 * gather + 0.28 * release;
        elbowR = -0.78 * gather - 0.12 * release;

        torsoX = -0.14 * gather + 0.34 * release;
        torsoY = -0.68 * gather + 0.58 * release;
        torsoZ = -0.12 * gather + 0.12 * release;
        headX = 0.06 * gather - 0.14 * release;
        headY = 0.32 * gather - 0.24 * release;

        capeX = Math.max(capeX, 0.36 * gather + 1.24 * release + 0.28 * hop);
        tailX = Math.max(tailX, 0.3 * gather + 1.12 * release + 0.24 * hop);
        tailZ = 0.28 * gather - 0.4 * release;
        ahogeX = 0.22 * gather - 0.45 * release;

        swordX = SWORD_REST_X - 0.38 * gather + 0.78 * release;
        swordY = -0.18 * gather + 0.2 * release;
        swordZ = SWORD_REST_Z + 0.24 * gather - 0.26 * release;
      }
    }

    // Hurt recoil: sentakan bahu, torso, dan kepala ke belakang.
    if (s.hurtP !== undefined && s.hurtP >= 0) {
      const hp = Math.sin(clamp(s.hurtP, 0, 1) * Math.PI);
      torsoX -= hp * 0.36;
      torsoZ += hp * 0.16;
      headX -= hp * 0.3;
      headZ -= hp * 0.14;
      armLx -= hp * 0.45;
      armRx -= hp * 0.38;
      armLz += hp * 0.32;
      armRz -= hp * 0.32;
      bodyY -= hp * 0.03;
      bodyZ -= hp * 0.06;
    }

    // Perhalus semua pose; lengan & pedang lebih cepat saat menyerang agar snappy.
    const sm = (cur: number, target: number, rate: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
    const rArm = attackActive || s.castP >= 0 ? 30 : 18;
    const rRate = mode === 'climb' ? 16 : 11;
    this.cur.legL = sm(this.cur.legL, legL, 18);
    this.cur.legR = sm(this.cur.legR, legR, 18);
    this.cur.kneeL = sm(this.cur.kneeL, kneeL, 22);
    this.cur.kneeR = sm(this.cur.kneeR, kneeR, 22);
    this.cur.armLx = sm(this.cur.armLx, armLx, rArm);
    this.cur.armRx = sm(this.cur.armRx, armRx, rArm);
    this.cur.armLz = sm(this.cur.armLz, armLz, rRate + 6);
    this.cur.armRz = sm(this.cur.armRz, armRz, rRate + 6);
    this.cur.elbowL = sm(this.cur.elbowL, elbowL, 24);
    this.cur.elbowR = sm(this.cur.elbowR, elbowR, 24);
    this.cur.torsoX = sm(this.cur.torsoX, torsoX, attackActive || s.castP >= 0 ? 22 : rRate);
    this.cur.torsoY = sm(this.cur.torsoY, torsoY, attackActive || s.castP >= 0 ? 24 : 14);
    this.cur.torsoZ = sm(this.cur.torsoZ, torsoZ, s.castP >= 0 ? 18 : rRate);
    this.cur.bodyY = sm(this.cur.bodyY, bodyY, attackActive || s.castP >= 0 ? 24 : 18);
    this.cur.bodyZ = sm(this.cur.bodyZ, bodyZ, attackActive || s.castP >= 0 ? 22 : 18);
    if (spinningFull) {
      this.cur.bodyRotY = bodyRotY;
    } else {
      const wrappedRotY = Math.atan2(Math.sin(this.cur.bodyRotY), Math.cos(this.cur.bodyRotY));
      this.cur.bodyRotY = sm(wrappedRotY, bodyRotY, 16);
    }
    this.cur.scaleY = sm(this.cur.scaleY, scaleY, 20);
    this.cur.scaleXZ = sm(this.cur.scaleXZ, scaleXZ, 20);
    this.cur.headX = sm(this.cur.headX, headX, 10);
    this.cur.headY = sm(this.cur.headY, headY, 10);
    this.cur.headZ = sm(this.cur.headZ, headZ, 10);
    this.cur.swordX = sm(this.cur.swordX, swordX, attackActive || s.castP >= 0 ? 32 : 14);
    this.cur.swordY = sm(this.cur.swordY, swordY, attackActive || s.castP >= 0 ? 32 : 14);
    this.cur.swordZ = sm(this.cur.swordZ, swordZ, attackActive || s.castP >= 0 ? 32 : 14);

    // Impuls fisika pegas untuk lompat, mendarat, dash, dan ayunan pedang.
    let impCapeX = 0;
    let impCapeZ = 0;
    let impTailX = 0;
    let impAhogeX = 0;
    const wasGrounded = this.prevMode === 'idle' || this.prevMode === 'walk' || this.prevMode === 'run';
    if (mode === 'air' && wasGrounded) {
      // Baru lompat -> kain & rambut tertinggal ke bawah lalu memantul.
      impCapeX += 2.2;
      impTailX += 2.4;
      impAhogeX += 2.8;
    }
    if (landActive && !this.prevLandActive) {
      // Benturan mendarat -> jubah & ekor kuda terangkat ke atas lalu turun.
      impCapeX += 4.2;
      impTailX += 3.8;
      impAhogeX -= 3.5;
    }
    if (dashActive && !this.prevDashActive) {
      impCapeX += 5.5;
      impTailX += 4.8;
      impAhogeX -= 4.2;
    }
    if (attackActive && !this.prevAttackActive) {
      const variant = ((s.attackIdx % 3) + 3) % 3;
      const sign = variant === 1 ? -1 : 1;
      impCapeZ += sign * (variant === 1 ? 5.2 : 2.8);
      impCapeX += variant === 1 ? 4.4 : variant === 2 ? 3.2 : 1.8;
      impTailX += variant === 1 ? 4.0 : 1.6;
    }
    const skillRelease = s.castKind === 'skill' && s.castP >= 0.32;
    if (skillRelease && !this.prevSkillRelease) {
      impCapeX += 4.8;
      impCapeZ += 3.4;
      impTailX += 4.4;
      impAhogeX -= 3.2;
    }
    this.prevMode = mode;
    this.prevLandActive = landActive;
    this.prevDashActive = dashActive;
    this.prevAttackActive = attackActive;
    this.prevSkillRelease = skillRelease;

    const yawVel = dt > 0 ? (this.cur.torsoY - this.prevTorsoY) / dt : 0;
    this.prevTorsoY = this.cur.torsoY;
    const capeZTarget =
      clamp(-yawVel * 0.1 - turnVel * 0.08, -0.52, 0.52) + (mode === 'glide' ? Math.sin(t * 0.9) * 0.05 : 0);
    const tailZTarget = clamp(tailZ - yawVel * 0.08 - turnVel * 0.06, -0.55, 0.55);

    const capeXPos = clamp(stepSpring(this.springCapeX, capeX, 55, 8.5, dt, impCapeX), -0.1, 1.65);
    const capeZPos = clamp(stepSpring(this.springCapeZ, capeZTarget, 48, 7.5, dt, impCapeZ), -0.65, 0.65);
    const tailXPos = clamp(stepSpring(this.springTailX, tailX, 72, 9.2, dt, impTailX), -0.25, 1.55);
    const tailZPos = clamp(stepSpring(this.springTailZ, tailZTarget, 65, 8.5, dt, impCapeZ * 0.7), -0.7, 0.7);
    const ahogeXPos = clamp(stepSpring(this.springAhogeX, ahogeX, 95, 8.0, dt, impAhogeX), -0.8, 0.75);
    const ahogeZPos = clamp(stepSpring(this.springAhogeZ, ahogeZ, 90, 8.0, dt, -turnVel * 0.03), -0.95, 0.35);

    // Kedip mata alami.
    this.blinkT += dt;
    if (this.blinkT > this.nextBlink) {
      this.blinkT = 0;
      this.nextBlink = 2.2 + Math.random() * 3.2;
    }
    const eyeTarget = this.blinkT < 0.11 ? 0.15 : 1;
    this.cur.eye = sm(this.cur.eye, eyeTarget, 45);
    for (const e of this.eyes) e.scale.y = this.cur.eye;

    // Terapkan ke rangka.
    this.legL.rotation.x = this.cur.legL;
    this.legR.rotation.x = this.cur.legR;
    this.kneeL.rotation.x = this.cur.kneeL;
    this.kneeR.rotation.x = this.cur.kneeR;
    this.armL.rotation.set(this.cur.armLx, 0, this.cur.armLz);
    this.armR.rotation.set(this.cur.armRx, 0, this.cur.armRz);
    this.elbowL.rotation.x = this.cur.elbowL;
    this.elbowR.rotation.x = this.cur.elbowR;
    this.sword.rotation.set(this.cur.swordX, this.cur.swordY, this.cur.swordZ);
    this.torso.rotation.set(this.cur.torsoX, this.cur.torsoY, this.cur.torsoZ);
    this.body.position.set(0, this.cur.bodyY, this.cur.bodyZ);
    this.body.rotation.y = this.cur.bodyRotY;
    this.body.scale.set(this.cur.scaleXZ, this.cur.scaleY, this.cur.scaleXZ);
    this.cape.rotation.set(capeXPos, 0, capeZPos);
    this.head.rotation.set(this.cur.headX, this.cur.headY, this.cur.headZ);
    this.tail.rotation.set(tailXPos + Math.sin(t * 2.3) * 0.025, 0, tailZPos);
    this.ahoge.rotation.set(ahogeXPos, 0, ahogeZPos);

    const glide = mode === 'glide';
    this.wingL.visible = glide;
    this.wingR.visible = glide;
    if (glide) {
      const flap = Math.sin(t * 3) * 0.06;
      this.wingL.rotation.set(-0.5, -0.25 + flap, 0.12);
      this.wingR.rotation.set(-0.5, 0.25 - flap, 0.12);
    }
  }
}
