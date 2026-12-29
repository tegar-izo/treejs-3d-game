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
}

const BODY_Y = 0.46;

function lam(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, flatShading: true });
}

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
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
  return m;
}

function cyl(rt: number, rb: number, h: number, sides: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, sides), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function ico(r: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** Ease halus 0..1. */
function ease(a: number, b: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

/** Karakter chibi low-poly: kepala besar, badan dan kaki pendek, dengan sendi lutut dan siku. Menghadap +Z. */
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
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();

  private accentMats: { mat: THREE.MeshLambertMaterial; mul: number }[] = [];
  private wingMats: THREE.MeshBasicMaterial[] = [];
  private eyes: THREE.Mesh[] = [];
  private phase = 0;
  private blinkT = 0;
  private nextBlink = 2.4;
  private prevTorsoY = 0;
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
    capeX: 0.12,
    capeZ: 0,
    headX: 0,
    headY: 0,
    headZ: 0,
    tailX: 0.1,
    tailZ: 0,
    eye: 1,
  };

  private registerAccent(mat: THREE.MeshLambertMaterial, mul: number): THREE.MeshLambertMaterial {
    mat.color.multiplyScalar(mul);
    this.accentMats.push({ mat, mul });
    return mat;
  }

  constructor(accentHex: number) {
    const skin = lam(0xf3c9a2);
    const skinShade = lam(0xe0b18a);
    const mouthMat = lam(0xa4685c);
    const tunic = lam(0xf6f1e3);
    const tunicTrim = lam(0xd7cbb2);
    const pants = lam(0x3c4060);
    const boots = lam(0x5b4534);
    const bootsDark = lam(0x453428);
    const dark = lam(0x24242f);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const brown = lam(0x8a5a3a);
    const brownDark = lam(0x6b4628);
    const steel = lam(0xd7e1ea);
    const steelLight = lam(0xf4f8fb);
    const gold = lam(0xe2b94d);
    const accent = this.registerAccent(lam(accentHex), 1);
    const accentDark = this.registerAccent(lam(accentHex), 0.72);
    const accentDeep = this.registerAccent(lam(accentHex), 0.5);

    // Kaki pendek: paha, lutut, betis, manset, sepatu.
    for (const [group, knee, x] of [
      [this.legL, this.kneeL, -0.105],
      [this.legR, this.kneeR, 0.105],
    ] as [THREE.Group, THREE.Group, number][]) {
      group.position.set(x, BODY_Y, 0);
      group.add(cyl(0.1, 0.092, 0.2, 6, pants, 0, -0.1, 0));
      knee.position.set(0, -0.2, 0);
      knee.add(cyl(0.088, 0.08, 0.16, 6, pants, 0, -0.08, 0));
      knee.add(cyl(0.102, 0.098, 0.055, 6, bootsDark, 0, -0.155, 0));
      knee.add(taperBox(0.17, 0.2, 0.14, 0.2, 0.3, boots, 0, -0.19, 0.035));
      group.add(knee);
      this.root.add(group);
    }

    // Badan.
    this.body.position.set(0, BODY_Y, 0);
    this.body.add(this.torso);
    this.root.add(this.body);

    // Pinggul, ikat pinggang, dan gesper.
    this.torso.add(taperBox(0.32, 0.3, 0.12, 0.22, 0.21, pants, 0, 0.04, 0));
    this.torso.add(taperBox(0.345, 0.335, 0.065, 0.235, 0.235, brown, 0, 0.115, 0));
    const buckle = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accent);
    buckle.position.set(0, 0.115, 0.125);
    buckle.scale.set(1, 1, 0.5);
    this.torso.add(buckle);
    // Tas pinggang di sisi kanan.
    const pouch = box(0.11, 0.13, 0.085, brownDark, 0.185, 0.065, 0.045);
    pouch.rotation.y = 0.4;
    this.torso.add(pouch);
    const pouchFlap = box(0.12, 0.045, 0.095, brown, 0.185, 0.12, 0.045);
    pouchFlap.rotation.y = 0.4;
    this.torso.add(pouchFlap);

    // Dada: lebar di bahu, meruncing ke pinggang.
    this.torso.add(taperBox(0.44, 0.3, 0.34, 0.27, 0.21, tunic, 0, 0.29, 0));
    // Kerah.
    this.torso.add(cyl(0.105, 0.175, 0.085, 6, tunicTrim, 0, 0.44, 0));
    // Selempang dada.
    const chest = box(0.1, 0.36, 0.05, accent, 0, 0.3, 0.117);
    chest.rotation.z = 0.55;
    this.torso.add(chest);
    const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), accentDeep);
    stud.position.set(0.015, 0.36, 0.135);
    this.torso.add(stud);

    // Jubah belakang: dua lapis meruncing dengan tepi terang.
    this.cape.position.set(0, 0.39, -0.15);
    this.torso.add(this.cape);
    this.cape.add(taperBox(0.32, 0.46, 0.42, 0.045, 0.05, accent, 0, -0.21, -0.02));
    this.cape.add(taperBox(0.46, 0.48, 0.055, 0.05, 0.055, tunicTrim, 0, -0.445, -0.02));
    // Pengait jubah di kedua bahu.
    for (const sx of [-1, 1]) {
      const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), accentDeep);
      clasp.position.set(sx * 0.19, 0.42, -0.12);
      clasp.castShadow = true;
      this.torso.add(clasp);
    }

    // Kepala besar (chibi).
    this.head.position.set(0, 0.43, 0);
    this.torso.add(this.head);
    this.head.add(cyl(0.07, 0.085, 0.09, 6, skinShade, 0, 0.03, 0));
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
      this.head.add(taperBox(0.11, 0.05, 0.36, 0.13, 0.07, accent, sx * 0.28, 0.3, 0.05));
    }
    // Rambut: atap, belakang, dan poni.
    this.head.add(taperBox(0.48, 0.6, 0.2, 0.44, 0.56, accent, 0, 0.57, -0.01));
    const capTop = taperBox(0.34, 0.48, 0.1, 0.3, 0.44, accent, 0, 0.7, -0.01);
    this.head.add(capTop);
    this.head.add(taperBox(0.56, 0.47, 0.5, 0.2, 0.26, accentDark, 0, 0.3, -0.24));
    const bangL = taperBox(0.18, 0.08, 0.22, 0.055, 0.035, accent, -0.19, 0.42, 0.23);
    bangL.rotation.z = -0.15;
    this.head.add(bangL);
    const bangR = taperBox(0.18, 0.08, 0.22, 0.055, 0.035, accent, 0.19, 0.42, 0.23);
    bangR.rotation.z = 0.15;
    this.head.add(bangR);
    this.head.add(taperBox(0.17, 0.06, 0.25, 0.055, 0.035, accent, 0, 0.41, 0.245));
    const bangML = taperBox(0.13, 0.05, 0.2, 0.05, 0.03, accent, -0.1, 0.42, 0.24);
    bangML.rotation.z = -0.06;
    this.head.add(bangML);
    const bangMR = taperBox(0.13, 0.05, 0.19, 0.05, 0.03, accent, 0.1, 0.42, 0.24);
    bangMR.rotation.z = 0.06;
    this.head.add(bangMR);
    // Jambul kecil di puncak kepala.
    const ahoge = taperBox(0.075, 0.025, 0.16, 0.075, 0.025, accent, 0.04, 0.75, 0.02);
    ahoge.rotation.z = -0.4;
    this.head.add(ahoge);
    // Ekor kuda sebagai grup tersendiri agar bisa bergoyang.
    this.tail.position.set(0, 0.3, -0.4);
    this.head.add(this.tail);
    this.tail.add(ico(0.06, accentDeep, 0, 0, 0));
    this.tail.add(taperBox(0.15, 0.055, 0.42, 0.14, 0.07, accent, 0, -0.2, -0.03));

    // Lengan pendek: bahu, lengan baju, manset, siku, lengan bawah, tangan.
    for (const [group, elbow, x] of [
      [this.armL, this.elbowL, -0.27],
      [this.armR, this.elbowR, 0.27],
    ] as [THREE.Group, THREE.Group, number][]) {
      group.position.set(x, 0.36, 0);
      const shoulder = ico(0.1, tunic, 0, -0.01, 0);
      shoulder.scale.set(1, 0.95, 1);
      group.add(shoulder);
      group.add(taperBox(0.155, 0.12, 0.2, 0.155, 0.125, tunic, 0, -0.11, 0));
      group.add(cyl(0.08, 0.085, 0.04, 6, tunicTrim, 0, -0.22, 0));
      elbow.position.set(0, -0.2, 0);
      elbow.add(cyl(0.07, 0.062, 0.16, 6, accentDark, 0, -0.09, 0));
      elbow.add(cyl(0.076, 0.076, 0.035, 6, accentDeep, 0, -0.04, 0));
      const hand = ico(0.068, skin, 0, -0.2, 0);
      hand.scale.set(0.9, 1.05, 0.95);
      elbow.add(hand);
      group.add(elbow);
      this.torso.add(group);
    }

    // Pedang di tangan kanan: gagang, pelindung emas, dan bilah baja meruncing.
    const sword = new THREE.Group();
    sword.position.set(0, -0.2, 0.02);
    sword.rotation.set(Math.PI * 0.72, 0, 0.08);
    sword.add(cyl(0.028, 0.032, 0.13, 5, brownDark, 0, 0, 0));
    sword.add(ico(0.038, gold, 0, -0.075, 0));
    sword.add(taperBox(0.26, 0.2, 0.045, 0.07, 0.06, gold, 0, 0.078, 0));
    sword.add(taperBox(0.1, 0.085, 0.26, 0.03, 0.026, steel, 0, 0.23, 0));
    sword.add(taperBox(0.085, 0.008, 0.17, 0.026, 0.006, steel, 0, 0.445, 0));
    sword.add(box(0.018, 0.3, 0.036, steelLight, 0, 0.23, 0));
    this.elbowR.add(sword);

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
    for (const m of this.wingMats) m.color.setHex(hex);
  }

  update(dt: number, s: AnimInput): void {
    const mode = s.mode;
    const moving = mode === 'walk' || mode === 'run';
    const freq = mode === 'run' ? 11.5 : 8.0;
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
    let capeX = 0.12;
    let headX = 0;
    let headY = 0;
    let headZ = 0;
    let tailX = 0.1;
    let tailZ = 0;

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
        capeX = 0.12 + Math.sin(t * 1.2) * 0.02;
        tailX = 0.08 + Math.sin(t * 1.5) * 0.05;
        tailZ = Math.sin(t * 1.1) * 0.06;
        break;
      }
      case 'walk':
      case 'run': {
        const run = mode === 'run';
        const sw = run ? 1.0 : 0.62;
        const kb = run ? 1.05 : 0.7;
        legL = sinP * sw;
        legR = -sinP * sw;
        // Lutut menekuk saat kaki diayun ke depan, lalu lurus saat menapak.
        kneeL = 0.07 + Math.max(0, -cosP) * kb;
        kneeR = 0.07 + Math.max(0, cosP) * kb;
        armLx = -sinP * sw * 0.8;
        armRx = sinP * sw * 0.8;
        elbowL = (run ? -0.95 : -0.5) - Math.max(0, sinP) * 0.2;
        elbowR = (run ? -0.95 : -0.5) - Math.max(0, -sinP) * 0.2;
        armLz = 0.16;
        armRz = -0.16;
        torsoX = run ? 0.26 : 0.1;
        torsoY = sinP * (run ? 0.15 : 0.1);
        torsoZ = cosP * (run ? 0.04 : 0.025);
        bodyY = BODY_Y + Math.abs(sinP) * (run ? 0.055 : 0.022) - (run ? 0.02 : 0);
        headX = -torsoX * 0.6 + sinP * 0.02;
        headZ = -cosP * (run ? 0.03 : 0.02);
        capeX = run ? 0.8 : 0.42;
        tailX = (run ? 0.7 : 0.35) + Math.abs(sinP) * 0.12;
        tailZ = cosP * 0.1;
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
        capeX = 0.65;
        headX = -0.12;
        tailX = 0.5;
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
        capeX = 1.1 + g * 0.05;
        headX = -0.34;
        tailX = 1.0 + g * 0.1;
        tailZ = g * 0.15;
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

    // Serangan pedang: angkat tangan (wind-up), ayun cepat, lalu kembali.
    // Kombo 3 pukulan: tebas kanan ke kiri, balik kiri ke kanan, lalu tebasan atas ke bawah.
    if (s.attackP >= 0) {
      const k = s.attackP;
      const wind = k < 0.28 ? ease(0, 0.28, k) : 1 - ease(0.28, 0.55, k);
      const hit = ease(0.24, 0.48, k) * (1 - ease(0.62, 1, k));
      const variant = ((s.attackIdx % 3) + 3) % 3;
      if (variant === 2) {
        // Tebasan atas ke bawah.
        armRx = -2.9 * wind - 0.5 * hit;
        armRz = -0.25 * wind - 0.05 * hit;
        elbowR = -0.35 - 0.25 * wind;
        armLx = 0.35 * wind + 0.25 * hit;
        armLz = 0.28;
        elbowL = -0.5;
        torsoX = 0.32 * hit - 0.14 * wind;
        torsoY = -0.15 * wind + 0.1 * hit;
        headX = 0.08 * hit - 0.12 * wind;
      } else if (variant === 0) {
        // Tebas mendatar dari kanan ke kiri.
        armRx = -2.2 * wind - 0.75 * hit;
        armRz = -0.75 * wind + 0.55 * hit;
        elbowR = -0.65 * wind - 0.12;
        armLx = 0.35 * wind + 0.3 * hit;
        armLz = 0.3;
        elbowL = -0.45;
        torsoY = -0.6 * wind + 0.6 * hit;
        torsoZ = 0.07 * wind - 0.07 * hit;
        torsoX = 0.08 * wind + 0.2 * hit;
        headY = torsoY * 0.45;
        headX = -0.08 * hit;
      } else {
        // Balasan mendatar dari kiri ke kanan.
        armRx = -1.45 * wind - 0.9 * hit;
        armRz = 0.55 * wind - 0.9 * hit;
        elbowR = -1.2 * wind - 0.1;
        armLx = -0.2 * wind + 0.35 * hit;
        armLz = 0.3;
        elbowL = -0.45;
        torsoY = 0.55 * wind - 0.6 * hit;
        torsoZ = -0.06 * wind + 0.07 * hit;
        torsoX = 0.06 * wind + 0.18 * hit;
        headY = torsoY * 0.45;
        headX = -0.08 * hit;
      }
      bodyY = BODY_Y + Math.sin(Math.min(1, k * 1.6) * Math.PI) * 0.035;
    }

    // Skill atau burst: angkat tangan dengan halus, lalu lepas.
    if (s.castP >= 0) {
      const k = s.castP;
      const lift = Math.sin(Math.min(1, k * 2.0) * Math.PI * 0.5);
      const drop = ease(0.7, 1, k);
      if (s.castKind === 'burst') {
        armLx = -2.75 * lift * (1 - drop * 0.25);
        armRx = -2.75 * lift * (1 - drop * 0.25);
        armLz = 0.45 * lift;
        armRz = -0.45 * lift;
        elbowL = -0.15 * lift;
        elbowR = -0.15 * lift;
        torsoX = -0.2 * lift + 0.08 * drop;
        torsoY = 0;
        headX = -0.22 * lift;
        bodyY = BODY_Y + lift * 0.05;
        capeX = 0.3 + lift * 0.3;
      } else {
        const push = ease(0.22, 0.42, k) * (1 - ease(0.7, 1, k));
        armRx = -1.9 * lift + 0.5 * push;
        armRz = -0.35 * lift;
        elbowR = -0.6 * lift + 0.5 * push;
        armLx = -0.35 * lift;
        elbowL = -0.45 - 0.2 * lift;
        torsoX = 0.12 * lift;
        torsoY = -0.2 * lift;
        headX = -0.08 * lift;
      }
    }

    // Perhalus semua pose; lengan lebih cepat saat menyerang agar tidak lambat.
    const sm = (cur: number, target: number, rate: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
    const rArm = s.attackP >= 0 || s.castP >= 0 ? 26 : 18;
    const rRate = mode === 'climb' ? 16 : 10;
    this.cur.legL = sm(this.cur.legL, legL, 18);
    this.cur.legR = sm(this.cur.legR, legR, 18);
    this.cur.kneeL = sm(this.cur.kneeL, kneeL, 22);
    this.cur.kneeR = sm(this.cur.kneeR, kneeR, 22);
    this.cur.armLx = sm(this.cur.armLx, armLx, rArm);
    this.cur.armRx = sm(this.cur.armRx, armRx, rArm);
    this.cur.armLz = sm(this.cur.armLz, armLz, rRate + 4);
    this.cur.armRz = sm(this.cur.armRz, armRz, rRate + 4);
    this.cur.elbowL = sm(this.cur.elbowL, elbowL, 22);
    this.cur.elbowR = sm(this.cur.elbowR, elbowR, 22);
    this.cur.torsoX = sm(this.cur.torsoX, torsoX, rRate);
    this.cur.torsoY = sm(this.cur.torsoY, torsoY, 14);
    this.cur.torsoZ = sm(this.cur.torsoZ, torsoZ, rRate);
    this.cur.bodyY = sm(this.cur.bodyY, bodyY, 16);
    this.cur.capeX = sm(this.cur.capeX, capeX, 7);
    this.cur.headX = sm(this.cur.headX, headX, 8);
    this.cur.headY = sm(this.cur.headY, headY, 8);
    this.cur.headZ = sm(this.cur.headZ, headZ, 8);
    this.cur.tailX = sm(this.cur.tailX, tailX, 9);
    this.cur.tailZ = sm(this.cur.tailZ, tailZ, 8);

    // Kain jubah ikut terayun saat badan berputar.
    const yawVel = dt > 0 ? (this.cur.torsoY - this.prevTorsoY) / dt : 0;
    this.prevTorsoY = this.cur.torsoY;
    const capeZTarget = Math.min(0.45, Math.max(-0.45, -yawVel * 0.09)) + (mode === 'glide' ? Math.sin(t * 0.9) * 0.05 : 0);
    this.cur.capeZ = sm(this.cur.capeZ, capeZTarget, 6);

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
    this.torso.rotation.set(this.cur.torsoX, this.cur.torsoY, this.cur.torsoZ);
    this.body.position.y = this.cur.bodyY;
    this.cape.rotation.x = this.cur.capeX + (mode === 'run' ? Math.sin(p * 2) * 0.06 : 0);
    this.cape.rotation.z = this.cur.capeZ;
    this.head.rotation.set(this.cur.headX, this.cur.headY, this.cur.headZ);
    this.tail.rotation.set(this.cur.tailX + Math.sin(t * 2.3) * 0.03, 0, this.cur.tailZ);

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
