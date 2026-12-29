import * as THREE from 'three';
import { terrainHeight, PLACES, RUINS_Y } from './terrain';
import { CONFIG, ELEMENT_BY_ID, type ElementId } from './config';
import type { FX } from './fx';
import type { World } from './world';
import type { SFX } from './audio';
import { tex } from './textures';

export type EnemyType = 'slime' | 'goblin' | 'boss';
export type DamageSource = 'attack' | 'skill' | 'burst' | 'reaction' | 'burn';

export interface CombatHooks {
  number(pos: THREE.Vector3, text: string, css: string, big?: boolean): void;
  toast(text: string): void;
  damagePlayer(amount: number, fromX: number, fromZ: number): void;
  healPlayer(amount: number): void;
  addEnergy(amount: number): void;
  shake(amount: number): void;
  onBossDefeated(): void;
  addRupie(amount: number, pos?: THREE.Vector3): void;
  playerPos(): THREE.Vector3;
}

export interface Enemy {
  id: number;
  type: EnemyType;
  name: string;
  group: THREE.Group;
  visual: THREE.Group;
  armR: THREE.Group | null;
  armL: THREE.Group | null;
  pos: THREE.Vector3;
  home: THREE.Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  radius: number;
  respawnT: number;
  statusEl: ElementId | null;
  statusT: number;
  freezeT: number;
  rootT: number;
  slowT: number;
  burnT: number;
  burnDps: number;
  state: string;
  timer: number;
  cd: number;
  vy: number;
  vx: number;
  vz: number;
  hitFlashT: number;
  staggerT: number;
  staggerMeter: number;
  aggro: boolean;
  phase: number;
  baseY: number;
  facing: number;
}

export interface Zone {
  pos: THREE.Vector3;
  r: number;
  el: ElementId;
  dmg: number;
  interval: number;
  t: number;
  dur: number;
  tick: number;
  pull?: number;
  heal?: number;
  onTick?: () => void;
  source?: DamageSource;
  /** Musuh yang sudah kena di zona ini (opsional, dicatat per tick). */
  hitSet?: Set<number>;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dmg: number;
  life: number;
  spin: THREE.Vector3;
}

const SLIME_SPAWNS: [number, number][] = [
  [-90, 5],
  [-70, -30],
  [0, 40],
  [70, 30],
  [-20, 70],
  [100, 10],
  [-120, -50],
  [20, -10],
  [55, 85],
  [-45, 100],
];

const SLIME_COLORS = [0x6ec6f2, 0x7fd16a, 0xff8a5c, 0xc79bff];

const GOBLIN_SPAWNS: [number, number][] = [
  [-70, 75],
  [85, 60],
  [-25, -25],
  [110, -85],
  [-100, 20],
  [75, 95],
];

// Reaksi: kunci = dua elemen diurutkan alfabetis.
const REACTIONS: Record<string, { name: string; bonus: number }> = {
  'cryo+hydro': { name: 'Beku', bonus: 80 },
  'dendro+pyro': { name: 'Bakar', bonus: 60 },
  'electro+hydro': { name: 'Sengatan', bonus: 80 },
  'anemo+pyro': { name: 'Kobar', bonus: 70 },
  'cryo+pyro': { name: 'Leleh', bonus: 150 },
};

function reactionKey(a: ElementId, b: ElementId): string {
  return [a, b].sort().join('+');
}

function lam(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, flatShading: true });
}

function lamT(color: number, map: THREE.Texture): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, map });
}

/** Balok meruncing: lebar/tebal atas dan bawah berbeda. */
function taperBox(wTop: number, wBot: number, h: number, dTop: number, dBot: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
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

export class EnemyManager {
  list: Enemy[] = [];
  boss!: Enemy;
  zones: Zone[] = [];
  private projectiles: Projectile[] = [];
  private nextId = 1;
  private time = 0;

  constructor(
    private scene: THREE.Scene,
    private world: World,
    private fx: FX,
    private audio: SFX,
    private hooks: CombatHooks,
  ) {
    this.spawnAll();
  }

  // ---------- Pembuatan musuh ----------

  private makeSlime(color: number): { group: THREE.Group; visual: THREE.Group } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);
    const bodyMat = new THREE.MeshLambertMaterial({ color, flatShading: true, transparent: true, opacity: 0.94 });
    const dark = lam(0x22222e);
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), bodyMat);
    body.scale.set(1, 0.78, 1);
    body.position.y = 0.46;
    body.castShadow = true;
    visual.add(body);
    // Tetesan lendir di kedua sisi.
    for (const sx of [-1, 1]) {
      const drip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), bodyMat);
      drip.scale.set(0.9, 0.75, 0.9);
      drip.position.set(sx * 0.46, 0.2, 0.05);
      drip.castShadow = true;
      visual.add(drip);
    }
    // Kilau di atas kepala.
    const shine = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }),
    );
    shine.scale.set(1.3, 0.45, 1);
    shine.position.set(-0.2, 0.9, 0.18);
    shine.rotation.y = 0.5;
    visual.add(shine);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.05), dark);
      eye.position.set(sx * 0.2, 0.55, 0.5);
      visual.add(eye);
    }
    // Mulut kecil.
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.03), dark);
    mouth.position.set(0, 0.38, 0.53);
    visual.add(mouth);
    // Dua daun di kepala.
    for (const [sx, rot] of [
      [0.1, -0.5],
      [-0.08, 0.55],
    ] as [number, number][]) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.36, 4), lam(0x4c8f56));
      leaf.position.set(sx, 1.0, -0.05);
      leaf.rotation.z = rot;
      leaf.castShadow = true;
      visual.add(leaf);
    }
    return { group, visual };
  }

  private makeGoblin(): { group: THREE.Group; visual: THREE.Group; armR: THREE.Group } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);
    const skin = lam(0x86a055);
    const skinShade = lam(0x6f8a45);
    const cloth = lamT(0x8a6a4a, tex('grain'));
    const dark = lam(0x4a3d30);
    const leather = lamT(0x5c4630, tex('bark'));
    const eyeMat = lam(0x2a2a2a);
    // Badan: bidang dada lebih lebar dari pinggang.
    visual.add(taperBox(0.68, 0.5, 0.72, 0.46, 0.4, cloth, 0, 0.96, 0));
    visual.add(taperBox(0.56, 0.54, 0.08, 0.43, 0.42, dark, 0, 0.66, 0));
    // Kepala meruncing ke dagu.
    visual.add(taperBox(0.48, 0.4, 0.42, 0.44, 0.4, skin, 0, 1.54, 0));
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.06), lam(0xf0e6cf));
    mask.position.set(0, 1.56, 0.21);
    visual.add(mask);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), skinShade);
    nose.position.set(0, 1.47, 0.25);
    nose.rotation.x = Math.PI / 2;
    visual.add(nose);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.03), eyeMat);
      eye.position.set(sx * 0.13, 1.58, 0.235);
      visual.add(eye);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 4), skin);
      ear.position.set(sx * 0.34, 1.62, -0.02);
      ear.rotation.z = -sx * 1.25;
      ear.rotation.y = sx * 0.4;
      ear.castShadow = true;
      visual.add(ear);
    }
    // Kaki: betis ramping dan sepatu.
    for (const sx of [-1, 1]) {
      visual.add(cyl(0.1, 0.085, 0.6, 6, dark, sx * 0.17, 0.3, 0));
      visual.add(taperBox(0.2, 0.22, 0.14, 0.24, 0.32, leather, sx * 0.17, 0.07, 0.04));
    }
    // Lengan kiri.
    visual.add(cyl(0.09, 0.08, 0.62, 6, skin, -0.44, 1.0, 0));
    visual.add(ico(0.09, skin, -0.45, 0.66, 0));
    // Lengan kanan pemegang pentungan.
    const armR = new THREE.Group();
    armR.position.set(0.44, 1.28, 0);
    armR.add(cyl(0.095, 0.08, 0.62, 6, skin, 0, -0.3, 0));
    armR.add(ico(0.09, skin, 0, -0.64, 0));
    armR.add(taperBox(0.13, 0.2, 0.95, 0.13, 0.2, leather, 0, -1.05, 0));
    const clubHead = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), lamT(0x7a5636, tex('grain')));
    clubHead.position.y = -1.55;
    clubHead.castShadow = true;
    armR.add(clubHead);
    armR.rotation.x = -0.25;
    visual.add(armR);
    return { group, visual, armR };
  }

  private makeGolem(): { group: THREE.Group; visual: THREE.Group; armR: THREE.Group; armL: THREE.Group } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);
    const stone = lamT(0x8f8a80, tex('grain'));
    const stoneDark = lamT(0x6f6b63, tex('grain'));
    const stoneLight = lamT(0xa9a399, tex('grain'));
    const eyeMat = new THREE.MeshLambertMaterial({ color: 0xffc46b, emissive: 0xff9a2f, emissiveIntensity: 1.6 });
    // Badan: bahu lebar, pinggang sempit.
    const torso = taperBox(3.4, 2.5, 2.6, 2.3, 1.9, stone, 0, 3.3, 0);
    torso.receiveShadow = true;
    visual.add(torso);
    // Pelat dada.
    visual.add(taperBox(2.3, 1.6, 1.4, 0.5, 0.4, stoneLight, 0, 3.55, 0.95));
    // Lumut di bahu kiri.
    const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), lam(0x5f9a55));
    moss.scale.set(1.5, 0.3, 1.2);
    moss.position.set(-0.8, 4.62, -0.2);
    visual.add(moss);
    // Kepala meruncing dengan alis batu.
    visual.add(taperBox(1.5, 1.2, 1.15, 1.35, 1.1, stoneLight, 0, 5.25, 0.05));
    visual.add(taperBox(1.55, 1.35, 0.3, 0.4, 0.3, stoneDark, 0, 5.66, 0.6));
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.1), eyeMat);
    eye.position.set(0, 5.36, 0.64);
    visual.add(eye);
    // Celah mulut.
    visual.add(taperBox(0.6, 0.44, 0.08, 0.1, 0.08, stoneDark, 0, 4.95, 0.6));
    // Bahu dan lengan sebagai grup yang bisa diangkat.
    const arms: THREE.Group[] = [];
    for (const sx of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sx * 2.3, 4.1, 0);
      const shoulder = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 0), stoneDark);
      shoulder.scale.set(1.05, 0.85, 1.0);
      shoulder.position.y = 0.15;
      shoulder.castShadow = true;
      arm.add(shoulder);
      arm.add(taperBox(1.7, 1.35, 1.2, 1.7, 1.4, stoneDark, 0, -0.25, 0));
      arm.add(taperBox(1.15, 1.0, 1.6, 1.15, 1.0, stone, 0, -1.45, 0));
      arm.add(taperBox(1.55, 1.4, 1.45, 1.55, 1.4, stoneLight, 0, -2.95, 0));
      arm.rotation.x = -0.1;
      visual.add(arm);
      arms.push(arm);
    }
    // Kaki: paha meruncing dan telapak lebar.
    for (const sx of [-0.9, 0.9]) {
      visual.add(taperBox(1.4, 1.15, 2.0, 1.45, 1.25, stoneDark, sx, 1.0, 0));
      visual.add(taperBox(1.5, 1.7, 0.72, 2.1, 2.25, stone, sx, 0.36, 0.2));
    }
    // Kristal di punggung.
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshLambertMaterial({ color: 0xffb04a, emissive: 0xd96a1a, emissiveIntensity: 1.1, flatShading: true }),
    );
    crystal.position.set(0, 4.9, -1.25);
    crystal.scale.set(1, 1.7, 1);
    visual.add(crystal);
    return { group, visual, armR: arms[1], armL: arms[0] };
  }

  private addEnemy(type: EnemyType, name: string, x: number, z: number, make: () => { group: THREE.Group; visual: THREE.Group; armR?: THREE.Group | null; armL?: THREE.Group | null }): Enemy {
    const { group, visual, armR, armL } = make();
    const y = terrainHeight(x, z);
    group.position.set(x, y, z);
    this.scene.add(group);
    const cfg = type === 'slime' ? CONFIG.slime : type === 'goblin' ? CONFIG.goblin : CONFIG.boss;
    const e: Enemy = {
      id: this.nextId++,
      type,
      name,
      group,
      visual,
      armR: armR ?? null,
      armL: armL ?? null,
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      hp: cfg.hp,
      maxHp: cfg.hp,
      alive: true,
      radius: type === 'slime' ? 0.65 : type === 'goblin' ? 0.55 : 2.3,
      respawnT: 0,
      statusEl: null,
      statusT: 0,
      freezeT: 0,
      rootT: 0,
      slowT: 0,
      burnT: 0,
      burnDps: 0,
      state: 'idle',
      timer: Math.random() * 1.2,
      cd: 0,
      vy: 0,
      vx: 0,
      vz: 0,
      hitFlashT: 0,
      staggerT: 0,
      staggerMeter: 0,
      aggro: false,
      phase: Math.random() * 6.28,
      baseY: y,
      facing: 0,
    };
    this.list.push(e);
    return e;
  }

  private spawnAll(): void {
    for (let i = 0; i < SLIME_SPAWNS.length; i++) {
      const [x, z] = SLIME_SPAWNS[i];
      const color = SLIME_COLORS[i % SLIME_COLORS.length];
      this.addEnemy('slime', 'Slime', x, z, () => this.makeSlime(color));
    }
    for (const [x, z] of GOBLIN_SPAWNS) {
      this.addEnemy('goblin', 'Goblin', x, z, () => this.makeGoblin());
    }
    this.boss = this.addEnemy('boss', 'Golem Batu', PLACES.ruins.x, PLACES.ruins.z, () => this.makeGolem());
  }

  /** Dipakai saat memuat simpanan: bos yang sudah kalah punya sisa waktu. */
  setBossRespawn(seconds: number): void {
    const b = this.boss;
    if (seconds <= 0) {
      b.alive = true;
      b.hp = b.maxHp;
      b.group.visible = true;
      b.respawnT = 0;
      return;
    }
    b.alive = false;
    b.hp = 0;
    b.group.visible = false;
    b.respawnT = seconds;
  }

  // ---------- Query ----------

  aliveEnemies(): Enemy[] {
    return this.list.filter((e) => e.alive);
  }

  inRadius(pos: THREE.Vector3, r: number, includeBoss = true): Enemy[] {
    const out: Enemy[] = [];
    for (const e of this.list) {
      if (!e.alive) continue;
      if (!includeBoss && e.type === 'boss') continue;
      if (Math.abs(e.pos.y - pos.y) > 7) continue;
      if (Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) <= r + e.radius * 0.4) out.push(e);
    }
    return out;
  }

  /** Musuh terdekat di dalam kerucut arah (untuk kunci target lunak). */
  nearestInFront(pos: THREE.Vector3, dirX: number, dirZ: number, range: number, minDot = -0.15): Enemy | null {
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.list) {
      if (!e.alive) continue;
      if (Math.abs(e.pos.y - pos.y) > 5) continue;
      const dx = e.pos.x - pos.x;
      const dz = e.pos.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      const dot = d > 0.01 ? (dx * dirX + dz * dirZ) / d : 1;
      if (dot < minDot) continue;
      const score = d - dot * 2;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  // ---------- Damage ----------

  damage(e: Enemy, amount: number, element: ElementId | null, opts: { source?: DamageSource; from?: THREE.Vector3; knockback?: number; noReaction?: boolean } = {}): void {
    if (!e.alive) return;
    const source = opts.source ?? 'skill';
    let dmg = amount;
    let reactionName: string | null = null;
    let reactionBonus = 0;

    if (element && !opts.noReaction) {
      if (e.statusEl && e.statusEl !== element && e.statusT > 0) {
        const rx = REACTIONS[reactionKey(e.statusEl, element)];
        if (rx) {
          reactionName = rx.name;
          reactionBonus = rx.bonus;
          this.applyReactionEffect(e, rx.name, element);
          e.statusEl = null;
          e.statusT = 0;
        } else {
          e.statusEl = element;
          e.statusT = CONFIG.enemyStatusDur;
        }
      } else if (!e.statusEl || e.statusT <= 0 || e.statusEl === element) {
        e.statusEl = element;
        e.statusT = CONFIG.enemyStatusDur;
      }
    }

    if (e.staggerT > 0) dmg *= 1.5;
    e.hp -= dmg;
    e.hitFlashT = 0.14;
    e.aggro = true;
    if (e.type === 'goblin') e.state = e.state === 'windup' ? e.state : 'chase';

    const css = element ? ELEMENT_BY_ID[element].css : '#ffffff';
    const top = new THREE.Vector3(e.pos.x, e.pos.y + (e.type === 'boss' ? 6.4 : 1.9), e.pos.z);
    this.hooks.number(top, String(Math.round(dmg)), css, source === 'burst');

    if (source === 'attack' || source === 'skill') this.hooks.addEnergy(source === 'attack' ? 0 : 3);

    if (reactionName) {
      const rgbonus = e.staggerT > 0 ? reactionBonus * 1.5 : reactionBonus;
      e.hp -= rgbonus;
      this.hooks.number(top.clone().add(new THREE.Vector3(0, 0.6, 0)), `${reactionName} ${Math.round(rgbonus)}`, '#ffe08a', true);
      this.audio.play('reaction');
    }

    if (opts.knockback && e.type !== 'boss' && !e.freezeT && !e.rootT) {
      const from = opts.from ?? this.hooks.playerPos();
      const dx = e.pos.x - from.x;
      const dz = e.pos.z - from.z;
      const d = Math.hypot(dx, dz) || 1;
      const nx = e.pos.x + (dx / d) * opts.knockback;
      const nz = e.pos.z + (dz / d) * opts.knockback;
      if (terrainHeight(nx, nz) > 0.2) {
        e.pos.x = nx;
        e.pos.z = nz;
        e.group.position.x = nx;
        e.group.position.z = nz;
      }
    }

    // Bos terhuyung setelah cukup banyak kerusakan.
    if (e.type === 'boss' && e.staggerT <= 0) {
      e.staggerMeter += dmg;
      if (e.staggerMeter >= CONFIG.boss.staggerAt) {
        e.staggerMeter = 0;
        e.staggerT = CONFIG.boss.staggerDur;
        e.state = 'stagger';
        this.hooks.toast('Golem terhuyung! Serang sekarang!');
        this.audio.play('boss');
      }
    }

    if (e.hp <= 0) this.kill(e);
  }

  private applyReactionEffect(e: Enemy, name: string, el: ElementId): void {
    const p = new THREE.Vector3(e.pos.x, e.pos.y + 1.2, e.pos.z);
    switch (name) {
      case 'Beku':
        e.freezeT = Math.max(e.freezeT, e.type === 'boss' ? 1.2 : 2.5);
        this.fx.burst(p, 0xbfefff, 16, 5, 0.6, 0.3);
        this.fx.ring(e.pos, 0xa8ecff, 2.6, 0.5);
        break;
      case 'Bakar':
        e.burnT = Math.max(e.burnT, 5);
        e.burnDps = Math.max(e.burnDps, 30);
        this.fx.burst(p, 0xff7a3c, 16, 5, 0.6, 0.32);
        break;
      case 'Sengatan': {
        const others = this.inRadius(e.pos, 6, false).filter((o) => o.id !== e.id).slice(0, 2);
        for (const o of others) {
          this.fx.bolt(new THREE.Vector3(e.pos.x, e.pos.y + 1.2, e.pos.z), new THREE.Vector3(o.pos.x, o.pos.y + 1.0, o.pos.z), 0x9f7bff);
          this.damage(o, 90 + 10, 'electro', { source: 'reaction', noReaction: true });
        }
        this.fx.burst(p, 0x9f7bff, 14, 5, 0.5, 0.28);
        break;
      }
      case 'Kobar': {
        this.fx.burst(p, 0xffa04a, 22, 8, 0.7, 0.36);
        this.fx.ring(e.pos, 0xff8a4a, 4.2, 0.45);
        for (const o of this.inRadius(e.pos, 4.2)) {
          if (o.id === e.id) continue;
          this.damage(o, 100, null, { source: 'reaction' });
        }
        break;
      }
      case 'Leleh':
        this.fx.burst(p, 0xffd28a, 20, 7, 0.6, 0.34);
        this.fx.flash(p, 0xffe0b0, 2.4, 0.35);
        break;
    }
    void el;
  }

  private kill(e: Enemy): void {
    e.alive = false;
    e.hp = 0;
    e.statusEl = null;
    e.statusT = 0;
    e.freezeT = 0;
    e.rootT = 0;
    e.slowT = 0;
    e.burnT = 0;
    e.staggerT = 0;
    e.staggerMeter = 0;
    e.aggro = false;
    e.group.visible = false;
    const cfg = e.type === 'slime' ? CONFIG.slime : e.type === 'goblin' ? CONFIG.goblin : CONFIG.boss;
    e.respawnT = cfg.respawn;
    const p = new THREE.Vector3(e.pos.x, e.pos.y + 1.0, e.pos.z);
    // Rupie dari mengalahkan monster.
    const reward = e.type === 'slime' ? 6 : e.type === 'goblin' ? 14 : 180;
    this.hooks.addRupie(reward, new THREE.Vector3(e.pos.x, e.pos.y + (e.type === 'boss' ? 6.6 : 2.3), e.pos.z));
    if (e.type === 'boss') {
      this.fx.burst(p, 0xffb04a, 46, 12, 1.2, 0.5);
      this.fx.ring(e.pos, 0xffc46b, 10, 0.9);
      this.hooks.toast('Golem Batu kalah! Ia akan muncul lagi dalam 5 menit.');
      this.audio.play('burst');
      this.hooks.shake(0.8);
      this.hooks.onBossDefeated();
    } else {
      this.fx.burst(p, e.type === 'slime' ? 0x8fd8f5 : 0xc9e08a, 18, 6, 0.6, 0.3);
      this.audio.play('kill');
    }
  }

  private revive(e: Enemy): void {
    e.alive = true;
    e.hp = e.maxHp;
    e.pos.copy(e.home);
    e.group.position.copy(e.home);
    e.group.visible = true;
    e.state = 'idle';
    e.timer = 0.8 + Math.random();
    e.cd = 0.6;
    e.vy = 0;
    e.aggro = false;
    e.freezeT = 0;
    e.rootT = 0;
    e.slowT = 0;
    e.burnT = 0;
    e.staggerT = 0;
    e.staggerMeter = 0;
    e.visual.rotation.set(0, 0, 0);
    if (e.type === 'boss') {
      this.hooks.toast('Golem Batu muncul lagi di reruntuhan!');
    }
  }

  addZone(z: Omit<Zone, 't' | 'tick'> & { t?: number; tick?: number }): void {
    this.zones.push({ ...z, t: z.t ?? 0, tick: z.tick ?? 0 });
  }

  // ---------- Update ----------

  update(dt: number, time: number): void {
    this.time = time;
    const playerPos = this.hooks.playerPos();

    // Zona efek.
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t += dt;
      z.tick -= dt;
      if (z.pull) {
        for (const e of this.inRadius(z.pos, z.r + 1)) {
          if (e.freezeT > 0 || e.rootT > 0 || e.type === 'boss') continue;
          const dx = z.pos.x - e.pos.x;
          const dz = z.pos.z - e.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 1.2) {
            const step = Math.min(d - 1.0, z.pull * dt);
            e.pos.x += (dx / d) * step;
            e.pos.z += (dz / d) * step;
            e.group.position.x = e.pos.x;
            e.group.position.z = e.pos.z;
          }
        }
      }
      let guard = 0;
      while (z.tick <= 0 && z.t < z.dur && guard++ < 4) {
        z.tick += z.interval;
        const targets = this.inRadius(z.pos, z.r);
        for (const e of targets) this.damage(e, z.dmg, z.el, { source: z.source ?? 'skill', from: z.pos });
        if (z.heal) this.hooks.healPlayer(z.heal);
        z.onTick?.();
      }
      if (z.t >= z.dur) this.zones.splice(i, 1);
    }

    // Proyektil bos.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      const dx = p.pos.x - playerPos.x;
      const dz = p.pos.z - playerPos.z;
      const dy = p.pos.y - (playerPos.y + 1.0);
      let done = false;
      if (Math.hypot(dx, dz) < 1.5 && Math.abs(dy) < 1.8) {
        this.hooks.damagePlayer(p.dmg, p.pos.x, p.pos.z);
        done = true;
      } else if (terrainHeight(p.pos.x, p.pos.z) > p.pos.y - 0.4 || p.life <= 0) {
        done = true;
      }
      if (done) {
        this.fx.burst(p.pos, 0xc9b08a, 16, 6, 0.55, 0.32);
        this.fx.ring(new THREE.Vector3(p.pos.x, Math.max(terrainHeight(p.pos.x, p.pos.z), 0), p.pos.z), 0xd9c09a, 2.6, 0.4);
        if (p.life > 0) this.audio.play('land');
        this.scene.remove(p.mesh);
        (p.mesh.geometry as THREE.BufferGeometry).dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }

    for (const e of this.list) {
      if (!e.alive) {
        e.respawnT -= dt;
        if (e.respawnT <= 0) this.revive(e);
        continue;
      }
      this.updateTimers(e, dt);
      if (e.type === 'slime') this.updateSlime(e, dt, time, playerPos);
      else if (e.type === 'goblin') this.updateGoblin(e, dt, time, playerPos);
      else this.updateBoss(e, dt, time, playerPos);
    }
  }

  private updateTimers(e: Enemy, dt: number): void {
    if (e.statusT > 0) {
      e.statusT -= dt;
      if (e.statusT <= 0) e.statusT = 0;
    }
    if (e.freezeT > 0) e.freezeT -= dt;
    if (e.rootT > 0) e.rootT -= dt;
    if (e.slowT > 0) e.slowT -= dt;
    if (e.burnT > 0) {
      e.burnT -= dt;
      e.hp -= e.burnDps * dt;
      if (Math.random() < dt * 5) {
        this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 1.0, e.pos.z), 0xff7a3c, 4, 2, 0.4, 0.22, 2);
      }
      if (e.hp <= 0) {
        this.kill(e);
        return;
      }
    }
    if (e.staggerT > 0) {
      e.staggerT -= dt;
      if (e.staggerT <= 0 && e.type === 'boss') e.state = 'idle';
    }
    if (e.hitFlashT > 0) e.hitFlashT -= dt;
    if (e.cd > 0) e.cd -= dt;
  }

  private facingTo(e: Enemy, tx: number, tz: number, dt: number, speed = 8): void {
    const target = Math.atan2(tx - e.pos.x, tz - e.pos.z);
    let diff = target - e.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    e.facing += diff * Math.min(1, dt * speed);
    e.group.rotation.y = e.facing;
  }

  private moveEnemy(e: Enemy, dx: number, dz: number, speed: number, dt: number): void {
    const d = Math.hypot(dx, dz);
    if (d < 0.001) return;
    const step = Math.min(d, speed * dt);
    const nx = e.pos.x + (dx / d) * step;
    const nz = e.pos.z + (dz / d) * step;
    const h = terrainHeight(nx, nz);
    if (h < 0.3) return;
    e.pos.x = nx;
    e.pos.z = nz;
    if (e.type !== 'slime') e.pos.y = h;
    e.group.position.set(e.pos.x, e.pos.y, e.pos.z);
    this.world.collide(e.pos, e.radius * 0.8);
    if (e.type !== 'slime') {
      e.pos.y = Math.max(terrainHeight(e.pos.x, e.pos.z), 0.3);
      e.group.position.set(e.pos.x, e.pos.y, e.pos.z);
    }
  }

  private updateSlime(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 22) e.aggro = true;
    if (e.aggro && (dist > 34 || homeDist > 40)) e.aggro = false;

    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;

    if (e.vy === 0 && e.pos.y <= terrainHeight(e.pos.x, e.pos.z) + 0.05) {
      // Di tanah: siap lompat.
      e.pos.y = terrainHeight(e.pos.x, e.pos.z);
      e.timer -= dt * slow;
      if (!frozen && e.timer <= 0 && e.aggro && dist < 26) {
        const sx = e.aggro && homeDist < 40 ? dx : e.home.x - e.pos.x;
        const sz = e.aggro && homeDist < 40 ? dz : e.home.z - e.pos.z;
        const d = Math.hypot(sx, sz) || 1;
        e.vx = (sx / d) * 4.8 * slow;
        e.vz = (sz / d) * 4.8 * slow;
        e.vy = 6.4;
        e.timer = 1.35 + Math.random() * 0.5;
      }
    } else {
      // Di udara.
      e.vy -= 21 * dt * slow;
      let nx = e.pos.x + e.vx * dt * slow;
      let nz = e.pos.z + e.vz * dt * slow;
      const gh = terrainHeight(nx, nz);
      if (gh < 0.2) {
        nx = e.pos.x;
        nz = e.pos.z;
      }
      e.pos.x = nx;
      e.pos.z = nz;
      e.pos.y += e.vy * dt * slow;
      const ground = terrainHeight(e.pos.x, e.pos.z);
      if (e.pos.y <= ground) {
        e.pos.y = ground;
        e.vy = 0;
        e.vx = 0;
        e.vz = 0;
      }
    }
    e.group.position.copy(e.pos);
    this.facingTo(e, e.pos.x + (e.aggro ? dx : 0), e.pos.z + (e.aggro ? dz : 1), dt, 5);

    // Bentuk slime: memipih saat mendarat, memanjang saat melompat.
    const squash = e.vy > 1 ? 1.15 : e.vy < -1 ? 0.92 : 1 + Math.sin(time * 4 + e.phase) * 0.05;
    e.visual.scale.set(2 - squash > 1 ? 1.06 : 1, squash, 1.06);
    if (frozen) e.visual.scale.set(1.05, 0.95, 1.05);

    if (!frozen && e.cd <= 0 && dist < 1.25 && Math.abs(e.pos.y - playerPos.y) < 1.6) {
      this.hooks.damagePlayer(CONFIG.slime.dmg, e.pos.x, e.pos.z);
      e.cd = 1.1;
    }
  }

  private updateGoblin(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 21) e.aggro = true;
    if (e.aggro && (dist > 34 || homeDist > 42)) {
      e.aggro = false;
      e.state = 'idle';
    }
    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;
    let armTarget = -0.25 + Math.sin(time * 7 + e.phase) * 0.12;
    let moving = false;

    if (frozen) {
      armTarget = -0.25;
    } else if (e.state === 'windup') {
      e.timer -= dt * slow;
      armTarget = -2.5;
      this.facingTo(e, playerPos.x, playerPos.z, dt, 10);
      if (e.timer <= 0) {
        armTarget = 0.7;
        if (dist < 3.1 && Math.abs(e.pos.y - playerPos.y) < 2.2) {
          this.hooks.damagePlayer(CONFIG.goblin.dmg, e.pos.x, e.pos.z);
        }
        this.fx.ring(new THREE.Vector3(e.pos.x + Math.sin(e.facing) * 1.6, e.pos.y, e.pos.z + Math.cos(e.facing) * 1.6), 0xffd28a, 1.8, 0.25);
        this.audio.play('swing');
        e.state = 'recover';
        e.timer = 0.5;
        e.cd = 1.4;
      }
    } else if (e.state === 'recover') {
      e.timer -= dt * slow;
      armTarget = 0.5;
      if (e.timer <= 0) e.state = 'chase';
    } else if (e.aggro) {
      this.facingTo(e, playerPos.x, playerPos.z, dt, 8);
      if (e.cd <= 0 && dist < 2.7 && Math.abs(e.pos.y - playerPos.y) < 2.0) {
        e.state = 'windup';
        e.timer = 0.45;
      } else if (dist > 2.0) {
        this.moveEnemy(e, dx, dz, 3.4 * slow, dt);
        moving = true;
      }
    } else if (homeDist > 1.5) {
      this.moveEnemy(e, e.home.x - e.pos.x, e.home.z - e.pos.z, 2.2, dt);
      this.facingTo(e, e.home.x, e.home.z, dt, 6);
      moving = true;
    }

    if (e.armR) {
      const cur = e.armR.rotation.x;
      e.armR.rotation.x = cur + (armTarget - cur) * Math.min(1, dt * 14);
    }
    // Langkah kecil saat berjalan.
    if (moving) e.visual.position.y = Math.abs(Math.sin(time * 9 + e.phase)) * 0.08;
    else e.visual.position.y = 0;
  }

  private spawnRock(e: Enemy, target: THREE.Vector3): void {
    const mat = new THREE.MeshLambertMaterial({ color: 0x9a8f80, flatShading: true, map: tex('grain') });
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), mat);
    mesh.castShadow = true;
    const from = new THREE.Vector3(e.pos.x, e.pos.y + 5.2, e.pos.z);
    from.x += Math.sin(e.facing) * 1.6;
    from.z += Math.cos(e.facing) * 1.6;
    const vel = new THREE.Vector3(target.x - from.x, target.y + 0.8 - from.y + 3.2, target.z - from.z);
    const flight = Math.max(0.8, vel.length() / 17);
    vel.multiplyScalar(1 / flight);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      pos: from.clone(),
      vel,
      dmg: CONFIG.boss.throwDmg,
      life: 5,
      spin: new THREE.Vector3(3 + Math.random() * 3, 2 + Math.random() * 2, 1),
    });
  }

  private updateBoss(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 28) e.aggro = true;
    if (e.aggro && dist > 48) {
      e.aggro = false;
      e.state = 'return';
    }
    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;
    let moving = false;
    let slam = (e.armR?.rotation.x ?? 0);
    let slamL = (e.armL?.rotation.x ?? 0);

    if (e.staggerT > 0 || frozen) {
      // Terhuyung atau beku: diam.
      e.visual.rotation.x = e.staggerT > 0 ? 0.22 : 0;
      e.visual.position.y = 0;
      return;
    }
    e.visual.rotation.x = 0;

    switch (e.state) {
      case 'idle':
        if (e.aggro) {
          e.state = 'walk';
          break;
        }
        this.facingTo(e, e.home.x + Math.sin(time * 0.3) * 6, e.home.z + Math.cos(time * 0.3) * 6, dt, 1.5);
        break;
      case 'return': {
        this.moveEnemy(e, e.home.x - e.pos.x, e.home.z - e.pos.z, 3.0, dt);
        this.facingTo(e, e.home.x, e.home.z, dt, 5);
        moving = true;
        if (homeDist < 1.5) {
          e.hp = e.maxHp;
          e.state = 'idle';
          e.staggerMeter = 0;
          e.statusEl = null;
        }
        break;
      }
      case 'walk': {
        this.facingTo(e, playerPos.x, playerPos.z, dt, 4);
        if (dist > 5.5) {
          this.moveEnemy(e, dx, dz, 2.1 * slow, dt);
          moving = true;
        }
        if (e.cd <= 0) {
          if (dist < 8.5) {
            e.state = 'slamWind';
            e.timer = 1.15;
            this.fx.ring(e.pos, 0xff8a4a, 7.6, 1.15, 0.35, 0.05);
            this.fx.ring(e.pos, 0xffc46b, 7.6, 1.15, 0.12, 0.05);
            this.audio.play('boss');
            this.hooks.toast('Golem mengangkat tinjunya! Menjauh atau lompat!');
          } else if (dist < 34) {
            e.state = 'throwWind';
            e.timer = 0.85;
            this.audio.play('swing');
          } else {
            e.cd = 0.5;
          }
        }
        break;
      }
      case 'slamWind': {
        e.timer -= dt;
        const k = 1 - Math.max(0, e.timer) / 1.15;
        slam = -0.1 - 2.4 * k;
        slamL = -0.1 - 2.4 * k;
        if (e.timer <= 0) {
          slam = 0.55;
          slamL = 0.55;
          const hit = new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z);
          this.fx.ring(hit, 0xffb04a, 8.2, 0.5, 0.35, 0.1);
          this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 0.6, e.pos.z), 0xd9c09a, 30, 9, 0.8, 0.42, 10, 0.6);
          this.audio.play('land');
          this.hooks.shake(0.9);
          if (dist < 7.8 && Math.abs(playerPos.y - e.pos.y) < 4.0) {
            this.hooks.damagePlayer(CONFIG.boss.slamDmg, e.pos.x, e.pos.z);
          }
          e.state = 'slamRec';
          e.timer = 1.0;
        }
        break;
      }
      case 'slamRec': {
        e.timer -= dt;
        slam = 0.55;
        slamL = 0.55;
        if (e.timer <= 0) {
          e.state = 'walk';
          e.cd = 0.6;
        }
        break;
      }
      case 'throwWind': {
        e.timer -= dt;
        this.facingTo(e, playerPos.x, playerPos.z, dt, 5);
        slam = -0.1 - 2.6 * (1 - Math.max(0, e.timer) / 0.85);
        if (e.timer <= 0) {
          slam = 0.9;
          this.spawnRock(e, playerPos.clone());
          this.audio.play('swing');
          e.state = 'throwRec';
          e.timer = 0.45;
        }
        break;
      }
      case 'throwRec': {
        e.timer -= dt;
        slam = 0.5;
        if (e.timer <= 0) {
          e.state = 'walk';
          e.cd = 1.1;
        }
        break;
      }
      case 'stagger':
        e.state = 'idle';
        break;
    }

    if (e.armR) {
      const cur = e.armR.rotation.x;
      e.armR.rotation.x = cur + (slam - cur) * Math.min(1, dt * 10);
    }
    if (e.armL) {
      const cur = e.armL.rotation.x;
      e.armL.rotation.x = cur + (slamL - cur) * Math.min(1, dt * 10);
    }
    // Langkah berat.
    if (moving) {
      e.visual.position.y = Math.abs(Math.sin(time * 3.4)) * 0.16;
      this.hooks.shake(0.08);
      if (Math.random() < dt * 1.2) this.audio.play('step');
    } else {
      e.visual.position.y = 0;
    }
  }
}
