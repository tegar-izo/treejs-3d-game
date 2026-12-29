import * as THREE from 'three';
import { Character, type AnimMode } from './character';
import { CONFIG, ELEMENT_BY_ID, type ElementId } from './config';
import { terrainHeight, slopeAt, WATER_LEVEL } from './terrain';
import type { EnemyManager, Enemy, CombatHooks } from './enemies';
import type { FX } from './fx';
import type { SFX } from './audio';
import type { World } from './world';

export interface PlayerInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  camYaw: number;
}

type MoveMode = 'ground' | 'air' | 'glide' | 'climb';

export const SPAWN_POINT = { x: -36, z: -58 };

function lam(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, flatShading: true });
}

export class Player {
  pos = new THREE.Vector3(SPAWN_POINT.x, terrainHeight(SPAWN_POINT.x, SPAWN_POINT.z), SPAWN_POINT.z);
  facing = Math.PI;
  hp = CONFIG.maxHp;
  shield = 0;
  shieldT = 0;
  stamina = CONFIG.maxStamina;
  energy = 0;
  rupie = 0;
  element: ElementId = CONFIG.startElement;
  alive = true;
  deathT = 0;
  switchCd = 0;
  skillCd = 0;
  attackIdx = 0;
  attackTimer = -1;
  attackHitDone = true;
  comboT = 0;
  castT = -1;
  castKind: 'skill' | 'burst' | null = null;
  dashT = 0;
  dashCd = 0;
  invulnT = 0;
  hurtT = 0;
  grounded = true;
  mode: MoveMode = 'ground';
  lastWaypoint = { x: SPAWN_POINT.x, z: SPAWN_POINT.z, name: 'Titik Awal' };

  char: Character;
  private vy = 0;
  private hvx = 0;
  private hvz = 0;
  private staminaDelay = 0;
  private stepT = 0;
  private dashX = 0;
  private dashZ = 0;
  private climbLock = false;
  private wishX = 0;
  private wishZ = 0;
  private wishLen = 0;
  private shieldMesh: THREE.Mesh;
  private shieldMat: THREE.MeshBasicMaterial;
  private lockTarget: Enemy | null = null;

  constructor(
    private scene: THREE.Scene,
    private world: World,
    private enemies: EnemyManager,
    private fx: FX,
    private audio: SFX,
    private hooks: CombatHooks,
  ) {
    this.char = new Character(ELEMENT_BY_ID[this.element].hex);
    scene.add(this.char.root);
    // Bola tameng tanah.
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: ELEMENT_BY_ID.geo.hex,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), this.shieldMat);
    this.shieldMesh.position.y = 0.8;
    this.shieldMesh.visible = false;
    this.char.root.add(this.shieldMesh);
    this.world.collide(this.pos, 0.45);
    this.pos.y = terrainHeight(this.pos.x, this.pos.z);
  }

  // ---------- Query untuk UI ----------

  get skillCdMax(): number {
    return ELEMENT_BY_ID[this.element].skillCd;
  }

  get skillReady(): boolean {
    return this.skillCd <= 0;
  }

  get burstReady(): boolean {
    return this.energy >= 100;
  }

  setLastWaypoint(x: number, z: number, name: string): void {
    this.lastWaypoint = { x, z, name };
  }

  teleportTo(x: number, z: number): void {
    this.pos.set(x, terrainHeight(x, z), z);
    this.vy = 0;
    this.hvx = 0;
    this.hvz = 0;
    this.mode = 'ground';
    this.dashT = 0;
    this.castT = -1;
    this.attackTimer = -1;
    this.char.root.position.copy(this.pos);
    this.fx.ring(this.pos, 0x7fe8ff, 3.2, 0.6);
    this.fx.pillar(this.pos, 0x7fe8ff, 1.2, 5, 0.6);
    this.audio.play('teleport');
  }

  // ---------- Aksi pemain ----------

  onJump(): void {
    if (!this.alive) return;
    if (this.mode === 'climb') {
      this.detachClimb();
      return;
    }
    if (this.mode === 'ground') {
      this.vy = CONFIG.jumpSpeed;
      this.mode = 'air';
      this.grounded = false;
      this.audio.play('jump');
      return;
    }
    if (this.mode === 'air') {
      if (this.stamina > 3) {
        this.mode = 'glide';
        if (this.vy > 0) this.vy = Math.max(this.vy * 0.3, 0);
        this.audio.play('glide');
      }
      return;
    }
    if (this.mode === 'glide') {
      this.mode = 'air';
    }
  }

  tryAttack(): void {
    if (!this.alive || this.mode === 'climb') return;
    if (this.attackTimer > 0.16 || this.castT >= 0 || this.dashT > 0) return;
    this.attackIdx = this.comboT > 0 ? (this.attackIdx + 1) % 3 : 0;
    this.comboT = 0.95;
    this.attackTimer = CONFIG.attackDur;
    this.attackHitDone = false;
    this.audio.play('swing');

    // Arah serangan: kunci musuh terdekat di depan, kalau tidak ada pakai arah gerak/kamera.
    const camF = this.camForward();
    let target: Enemy | null = this.enemies.nearestInFront(this.pos, camF.x, camF.z, CONFIG.attackLockRange);
    if (!target && this.wishLen > 0.1) {
      target = this.enemies.nearestInFront(this.pos, this.wishX, this.wishZ, CONFIG.attackLockRange);
    }
    this.lockTarget = target;
    if (target) {
      this.facing = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
    } else if (this.wishLen > 0.1) {
      this.facing = Math.atan2(this.wishX, this.wishZ);
    } else {
      this.facing = Math.atan2(camF.x, camF.z);
    }
  }

  trySkill(): void {
    if (!this.alive || this.mode === 'climb') return;
    if (this.castT >= 0 || this.skillCd > 0) return;
    const def = ELEMENT_BY_ID[this.element];
    this.skillCd = def.skillCd;
    this.castT = 0.42;
    this.castKind = 'skill';
    this.attackTimer = -1;
    this.aimForSkill(9);
    this.audio.play('skill');
    this.doSkill(this.element);
  }

  tryBurst(): void {
    if (!this.alive || this.mode === 'climb') return;
    if (this.castT >= 0 || this.energy < 100) return;
    this.energy = 0;
    this.castT = 0.62;
    this.castKind = 'burst';
    this.attackTimer = -1;
    this.aimForSkill(12);
    this.audio.play('burst');
    this.hooks.shake(0.5);
    const def = ELEMENT_BY_ID[this.element];
    this.fx.flash(this.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), def.hex, 2.6, 0.4);
    this.doBurst(this.element);
  }

  tryDash(): void {
    if (!this.alive || this.mode === 'climb' || this.dashT > 0 || this.dashCd > 0) return;
    if (this.stamina < CONFIG.staminaDash) return;
    this.stamina -= CONFIG.staminaDash;
    this.staminaDelay = 0.7;
    this.dashT = CONFIG.dashDur;
    this.dashCd = CONFIG.dashCooldown;
    this.invulnT = 0.35;
    if (this.wishLen > 0.1) {
      this.dashX = this.wishX;
      this.dashZ = this.wishZ;
      this.facing = Math.atan2(this.dashX, this.dashZ);
    } else {
      this.dashX = Math.sin(this.facing);
      this.dashZ = Math.cos(this.facing);
    }
    this.audio.play('swing');
  }

  switchElement(el: ElementId): void {
    if (!this.alive || el === this.element) return;
    if (this.switchCd > 0) return;
    this.element = el;
    this.switchCd = CONFIG.switchCooldown;
    this.char.setAccent(ELEMENT_BY_ID[el].hex);
    this.audio.play('switch');
    const def = ELEMENT_BY_ID[el];
    this.fx.ring(this.pos, def.hex, 1.8, 0.4, 0.28, 0.3);
    this.fx.burst(this.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), def.hex, 12, 3.5, 0.5, 0.26, 2, 0.2);
  }

  takeDamage(amount: number, fromX: number, fromZ: number): void {
    if (!this.alive || this.invulnT > 0) return;
    let dmg = amount;
    let absorbed = 0;
    if (this.shield > 0) {
      absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
      if (this.shield <= 0) {
        this.shield = 0;
        this.shieldT = 0;
        this.fx.ring(this.pos, ELEMENT_BY_ID.geo.hex, 2.2, 0.4);
      }
    }
    const top = new THREE.Vector3(this.pos.x, this.pos.y + 2.0, this.pos.z);
    if (absorbed > 0) {
      this.hooks.number(top, `Tameng ${Math.round(absorbed)}`, ELEMENT_BY_ID.geo.css, false);
    }
    if (dmg <= 0) return;
    this.hp -= dmg;
    this.hurtT = 0.25;
    this.hooks.shake(0.45);
    this.audio.play('hurt');
    this.hooks.number(top, `-${Math.round(dmg)}`, '#ff6b6b', false);
    // Dorongan kecil menjauh dari sumber serangan.
    if (this.mode !== 'climb') {
      const dx = this.pos.x - fromX;
      const dz = this.pos.z - fromZ;
      const d = Math.hypot(dx, dz) || 1;
      this.pos.x += (dx / d) * 0.7;
      this.pos.z += (dz / d) * 0.7;
      this.world.collide(this.pos, 0.45);
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deathT = 0;
      this.mode = 'air';
      this.fx.burst(this.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffffff, 20, 5, 0.7, 0.3);
    }
  }

  heal(amount: number): void {
    if (!this.alive) return;
    const before = this.hp;
    this.hp = Math.min(CONFIG.maxHp, this.hp + amount);
    if (this.hp > before) {
      this.hooks.number(new THREE.Vector3(this.pos.x, this.pos.y + 2.0, this.pos.z), `+${Math.round(this.hp - before)}`, ELEMENT_BY_ID.dendro.css, false);
    }
  }

  addEnergy(amount: number): void {
    if (this.energy < 100) this.energy = Math.min(100, this.energy + amount);
  }

  // ---------- Bantuan arah ----------

  private camForward(): { x: number; z: number } {
    // Diisi dari update(); nilai awal menghadap -Z.
    return { x: this.camFx, z: this.camFz };
  }

  private camFx = 0;
  private camFz = -1;

  private aimForSkill(range: number): void {
    const f = this.camForward();
    const target = this.enemies.nearestInFront(this.pos, f.x, f.z, range, -0.25);
    if (target) {
      this.facing = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
    } else if (this.wishLen < 0.1) {
      this.facing = Math.atan2(f.x, f.z);
    }
  }

  private fwd(): { x: number; z: number } {
    return { x: Math.sin(this.facing), z: Math.cos(this.facing) };
  }

  private groundAt(x: number, z: number): number {
    const h = terrainHeight(x, z);
    return h < 0.85 ? h : h;
  }

  private surfaceY(x: number, z: number): number {
    const h = terrainHeight(x, z);
    return h < -0.9 ? WATER_LEVEL - 0.55 : h;
  }

  private moveEnemyTo(e: Enemy, x: number, z: number): void {
    if (e.type === 'boss') return;
    const h = terrainHeight(x, z);
    if (h < 0.3) return;
    e.pos.x = x;
    e.pos.z = z;
    if (e.type !== 'slime') e.pos.y = h;
    e.group.position.set(e.pos.x, e.pos.y, e.pos.z);
  }

  private pullToward(e: Enemy, cx: number, cz: number, radius: number): void {
    const dx = e.pos.x - cx;
    const dz = e.pos.z - cz;
    const d = Math.hypot(dx, dz);
    if (d <= radius) return;
    const r = e.type === 'boss' ? radius + 2.5 : radius;
    this.moveEnemyTo(e, cx + (dx / d) * r, cz + (dz / d) * r);
  }

  // ---------- Skill dan burst ----------

  private doSkill(el: ElementId): void {
    const def = ELEMENT_BY_ID[el];
    const color = def.hex;
    const f = this.fwd();
    const p = this.pos.clone();
    const up = new THREE.Vector3(0, 1, 0);
    const E = this.enemies;
    const S: { source: 'skill' } = { source: 'skill' };

    switch (el) {
      case 'anemo': {
        const c = new THREE.Vector3(p.x + f.x * 4.2, 0, p.z + f.z * 4.2);
        c.y = terrainHeight(c.x, c.z);
        this.fx.tornado(c, color, 2.6, 4.5, 1.3);
        this.fx.ring(c, color, 8, 0.5);
        for (const e of E.inRadius(c, 8.5)) {
          const dx = e.pos.x - c.x;
          const dz = e.pos.z - c.z;
          const d = Math.hypot(dx, dz) || 1;
          const r = e.type === 'boss' ? 3.2 : 2.2;
          this.moveEnemyTo(e, c.x + (dx / d) * r, c.z + (dz / d) * r);
          E.damage(e, 95, 'anemo', { source: 'skill', from: c, knockback: 0 });
        }
        this.fx.burst(new THREE.Vector3(c.x, c.y + 0.5, c.z), color, 16, 5, 0.6, 0.28, 2);
        break;
      }
      case 'geo': {
        this.shield = 320;
        this.shieldT = 10;
        this.fx.ring(p, color, 5.4, 0.5);
        this.fx.pillar(p, color, 1.5, 3.2, 0.55);
        this.fx.burst(p.clone().add(up.clone().multiplyScalar(0.5)), color, 22, 7, 0.7, 0.32, 8, 0.4);
        this.hooks.shake(0.4);
        for (const e of E.inRadius(p, 5.4)) E.damage(e, 120, 'geo', { source: 'skill', from: p, knockback: 1.5 });
        break;
      }
      case 'electro': {
        const targets: Enemy[] = [];
        const first = E.nearestInFront(p, f.x, f.z, 10, -1);
        if (first) {
          targets.push(first);
          let cur = first;
          for (let i = 0; i < 2; i++) {
            let best: Enemy | null = null;
            let bd = 6.5;
            for (const o of E.list) {
              if (!o.alive || targets.includes(o)) continue;
              const d = Math.hypot(o.pos.x - cur.pos.x, o.pos.z - cur.pos.z);
              if (d < bd) {
                bd = d;
                best = o;
              }
            }
            if (!best) break;
            targets.push(best);
            cur = best;
          }
        }
        if (!targets.length) {
          this.fx.burst(p.clone().add(new THREE.Vector3(f.x * 3, 1, f.z * 3)), color, 14, 5, 0.5, 0.28);
          this.fx.ring(p, color, 3, 0.4);
          break;
        }
        let prev = new THREE.Vector3(p.x, p.y + 1.3, p.z);
        for (let i = 0; i < targets.length; i++) {
          const e = targets[i];
          const to = new THREE.Vector3(e.pos.x, e.pos.y + 1.2, e.pos.z);
          this.fx.bolt(prev, to, color, 0.3);
          this.fx.burst(to, color, 10, 4, 0.45, 0.24, 2);
          E.damage(e, i === 0 ? 105 : 95, 'electro', { source: 'skill', from: p });
          prev = to;
        }
        break;
      }
      case 'dendro': {
        this.fx.ring(p, color, 6.4, 0.6);
        this.fx.burst(p.clone().add(up.clone().multiplyScalar(0.4)), color, 18, 5, 0.8, 0.3, 3);
        for (const e of E.inRadius(p, 6.4)) {
          E.damage(e, 80, 'dendro', { source: 'skill', from: p });
          if (e.alive) e.rootT = Math.max(e.rootT, 2.5);
          this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 0.6, e.pos.z), color, 8, 3, 0.6, 0.24, 2);
        }
        this.heal(150);
        break;
      }
      case 'hydro': {
        const dotMin = Math.cos(0.6);
        const burstPos = new THREE.Vector3(p.x + f.x * 3.5, 0, p.z + f.z * 3.5);
        burstPos.y = terrainHeight(burstPos.x, burstPos.z);
        this.fx.ring(burstPos, color, 6.5, 0.55, 0.3, 0.25);
        this.fx.burst(burstPos.clone().add(up.clone().multiplyScalar(1.0)), color, 26, 9, 0.7, 0.34, 4);
        for (const e of E.inRadius(p, 12.5)) {
          const dx = e.pos.x - p.x;
          const dz = e.pos.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 1.2 && (dx * f.x + dz * f.z) / d < dotMin) continue;
          E.damage(e, 120, 'hydro', { source: 'skill', from: p });
          if (e.alive && e.type !== 'boss') {
            const nx = e.pos.x + (dx / d) * 5;
            const nz = e.pos.z + (dz / d) * 5;
            this.fx.ring(new THREE.Vector3(e.pos.x, terrainHeight(e.pos.x, e.pos.z), e.pos.z), color, 1.6, 0.35);
            this.moveEnemyTo(e, nx, nz);
          }
        }
        break;
      }
      case 'pyro': {
        const c = new THREE.Vector3(p.x + f.x * 2.6, 0, p.z + f.z * 2.6);
        c.y = terrainHeight(c.x, c.z);
        this.fx.ring(c, color, 5.3, 0.5);
        this.fx.flash(c.clone().add(up.clone().multiplyScalar(0.9)), color, 2.2, 0.32);
        this.fx.burst(c.clone().add(up.clone().multiplyScalar(0.6)), color, 28, 8, 0.75, 0.4, 5, 0.5);
        this.hooks.shake(0.35);
        for (const e of E.inRadius(c, 5.3)) {
          E.damage(e, 130, 'pyro', { source: 'skill', from: c, knockback: 1.4 });
          if (e.alive) {
            e.burnT = Math.max(e.burnT, 4);
            e.burnDps = Math.max(e.burnDps, 20);
          }
        }
        this.world.lightTorches(p, 10);
        break;
      }
      case 'cryo': {
        const dotMin = Math.cos(0.55);
        const mid = new THREE.Vector3(p.x + f.x * 3.4, 0, p.z + f.z * 3.4);
        mid.y = terrainHeight(mid.x, mid.z);
        this.fx.ring(mid, color, 5.2, 0.5, 0.22, 0.2);
        for (let i = 0; i < 4; i++) {
          const q = new THREE.Vector3(p.x + f.x * (1.6 + i * 1.8), 0, p.z + f.z * (1.6 + i * 1.8));
          q.y = terrainHeight(q.x, q.z) + 1.0;
          this.fx.burst(q, color, 9, 4, 0.55, 0.3, 1);
        }
        for (const e of E.inRadius(p, 8.4)) {
          const dx = e.pos.x - p.x;
          const dz = e.pos.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 1.2 && (dx * f.x + dz * f.z) / d < dotMin) continue;
          E.damage(e, 100, 'cryo', { source: 'skill', from: p });
          if (e.alive && e.freezeT <= 0) e.slowT = Math.max(e.slowT, 3);
        }
        break;
      }
    }
  }

  private doBurst(el: ElementId): void {
    const def = ELEMENT_BY_ID[el];
    const color = def.hex;
    const f = this.fwd();
    const p = this.pos.clone();
    const up = new THREE.Vector3(0, 1, 0);
    const E = this.enemies;

    switch (el) {
      case 'anemo': {
        const c = new THREE.Vector3(p.x + f.x * 5, 0, p.z + f.z * 5);
        c.y = terrainHeight(c.x, c.z);
        this.fx.tornado(c, color, 3.6, 8.5, 2.7);
        this.fx.ring(c, color, 8, 0.6);
        E.addZone({ pos: c, r: 7, el: 'anemo', dmg: 50, interval: 0.4, dur: 2.4, pull: 5.5, source: 'burst' });
        break;
      }
      case 'geo': {
        this.fx.ring(p, color, 8.4, 0.65);
        this.hooks.shake(0.7);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + 0.3;
          const r = 2.5 + (i % 3) * 2.1;
          const q = new THREE.Vector3(p.x + Math.cos(a) * r, 0, p.z + Math.sin(a) * r);
          q.y = terrainHeight(q.x, q.z);
          this.fx.pillar(q, color, 0.9, 3.6 + (i % 2), 0.6);
        }
        this.fx.flash(p.clone().add(up.clone().multiplyScalar(1.0)), color, 3.4, 0.45);
        for (const e of E.inRadius(p, 8.4)) E.damage(e, 330, 'geo', { source: 'burst', from: p, knockback: 2 });
        break;
      }
      case 'electro': {
        this.fx.ring(p, color, 12.2, 0.75);
        this.fx.flash(p.clone().add(up.clone().multiplyScalar(1.4)), color, 3.6, 0.4);
        this.hooks.shake(0.5);
        for (const e of E.inRadius(p, 12.2)) {
          const to = new THREE.Vector3(e.pos.x, e.pos.y + 1.0, e.pos.z);
          this.fx.bolt(new THREE.Vector3(e.pos.x + (Math.random() - 0.5) * 4, e.pos.y + 15, e.pos.z + (Math.random() - 0.5) * 4), to, color, 0.35);
          this.fx.burst(to, color, 12, 5, 0.5, 0.28, 2);
          E.damage(e, 310, 'electro', { source: 'burst', from: p });
        }
        break;
      }
      case 'dendro': {
        this.fx.ring(p, color, 7.2, 0.7);
        this.fx.burst(p.clone().add(up.clone().multiplyScalar(0.5)), color, 28, 6, 1.0, 0.32, 2, 0.5);
        const center = p.clone();
        E.addZone({
          pos: center,
          r: 7,
          el: 'dendro',
          dmg: 60,
          interval: 0.8,
          dur: 4.0,
          heal: 60,
          source: 'burst',
          tick: 0.15,
          onTick: () => {
            this.fx.ring(center, color, 7, 0.8, 0.14, 0.55);
            this.fx.burst(center.clone().add(up.clone().multiplyScalar(0.5)), color, 12, 3.5, 0.7, 0.26, 1, 0.4);
          },
        });
        break;
      }
      case 'hydro': {
        const c = new THREE.Vector3(p.x + f.x * 5, 0, p.z + f.z * 5);
        c.y = terrainHeight(c.x, c.z);
        this.fx.ring(c, color, 9, 0.7);
        E.addZone({
          pos: c,
          r: 9,
          el: 'hydro',
          dmg: 60,
          interval: 0.5,
          dur: 2.6,
          source: 'burst',
          onTick: () => {
            this.fx.ring(c, color, 9, 0.8, 0.12, 0.5);
            this.fx.burst(c.clone().add(new THREE.Vector3(0, 5.5, 0)), color, 14, 5, 0.5, 0.26, 16, 0);
          },
        });
        break;
      }
      case 'pyro': {
        const c = new THREE.Vector3(p.x + f.x * 6, 0, p.z + f.z * 6);
        c.y = terrainHeight(c.x, c.z);
        this.fx.fallingStreak(c.x, c.y, c.z, color, 0.4);
        this.fx.ring(c, color, 8.3, 0.7);
        this.fx.flash(c.clone().add(up.clone().multiplyScalar(1.2)), color, 4.2, 0.5);
        this.fx.burst(c.clone().add(up.clone().multiplyScalar(0.8)), color, 44, 12, 0.95, 0.5, 5, 0.5);
        this.hooks.shake(0.8);
        for (const e of E.inRadius(c, 8.3)) {
          E.damage(e, 330, 'pyro', { source: 'burst', from: c, knockback: 2 });
          if (e.alive) {
            e.burnT = Math.max(e.burnT, 5);
            e.burnDps = Math.max(e.burnDps, 25);
          }
        }
        this.world.lightTorches(p, 14);
        break;
      }
      case 'cryo': {
        this.fx.ring(p, color, 9.2, 0.75);
        this.fx.flash(p.clone().add(up.clone().multiplyScalar(1.2)), color, 3.4, 0.45);
        this.hooks.shake(0.4);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.5;
          const r = 2.4 + (i % 3) * 2.4;
          const q = new THREE.Vector3(p.x + Math.cos(a) * r, 0, p.z + Math.sin(a) * r);
          q.y = terrainHeight(q.x, q.z);
          this.fx.pillar(q, color, 0.75, 3.4, 0.6);
        }
        for (const e of E.inRadius(p, 9.2)) {
          E.damage(e, 290, 'cryo', { source: 'burst', from: p });
          if (e.alive) e.freezeT = Math.max(e.freezeT, e.type === 'boss' ? 1.0 : 1.8);
        }
        break;
      }
    }
  }

  // ---------- Serangan biasa ----------

  private doNormalHit(): void {
    const idx = this.attackIdx;
    const range = CONFIG.attackRange + (idx === 2 ? 0.4 : 0);
    const f = this.fwd();
    const def = ELEMENT_BY_ID[this.element];
    const p = this.pos.clone();

    this.fx.slash(p, this.facing, def.hex, range, 0.22);

    let hitAny = false;
    for (const e of this.enemies.inRadius(p, range + 0.6)) {
      const dx = e.pos.x - p.x;
      const dz = e.pos.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const dot = (dx * f.x + dz * f.z) / d;
      if (d > 1.0 && d > e.radius * 0.5 && dot < Math.cos(CONFIG.attackArc / 2)) continue;
      this.enemies.damage(e, CONFIG.attackDamage[idx], this.element, {
        source: 'attack',
        from: p,
        knockback: idx === 2 ? 1.3 : 0.25,
      });
      hitAny = true;
      this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 1.1, e.pos.z), def.hex, 8, 4.5, 0.4, 0.24, 2);
    }
    if (hitAny) {
      this.addEnergy(CONFIG.attackEnergy);
      this.audio.play('hit');
      this.hooks.shake(idx === 2 ? 0.25 : 0.1);
    }
    if (this.element === 'pyro') {
      this.world.lightTorches(p, 4.2);
    }
  }

  // ---------- Update utama ----------

  update(dt: number, input: PlayerInput, time: number): void {
    // Timer.
    if (this.switchCd > 0) this.switchCd = Math.max(0, this.switchCd - dt);
    if (this.skillCd > 0) this.skillCd = Math.max(0, this.skillCd - dt);
    if (this.attackTimer >= 0) {
      this.attackTimer -= dt;
      if (!this.attackHitDone && this.attackTimer <= CONFIG.attackDur * 0.6) {
        this.attackHitDone = true;
        this.doNormalHit();
      }
      if (this.attackTimer <= 0) this.attackTimer = -1;
    }
    if (this.comboT > 0) this.comboT -= dt;
    if (this.castT >= 0) {
      this.castT -= dt;
      if (this.castT <= 0) {
        this.castT = -1;
        this.castKind = null;
      }
    }
    if (this.dashT > 0) this.dashT = Math.max(0, this.dashT - dt);
    if (this.dashCd > 0) this.dashCd = Math.max(0, this.dashCd - dt);
    if (this.invulnT > 0) this.invulnT = Math.max(0, this.invulnT - dt);
    if (this.hurtT > 0) this.hurtT = Math.max(0, this.hurtT - dt);
    if (this.shieldT > 0) {
      this.shieldT -= dt;
      if (this.shieldT <= 0) this.shield = 0;
    }
    this.shieldMesh.visible = this.shield > 0;
    if (this.shield > 0) {
      this.shieldMat.opacity = 0.13 + Math.sin(time * 5) * 0.03;
      this.shieldMesh.rotation.y += dt * 0.8;
    }

    // Mati: tunggu sebentar lalu muncul di titik teleport terakhir.
    if (!this.alive) {
      this.deathT += dt;
      if (this.deathT >= 1.6) {
        this.alive = true;
        this.hp = CONFIG.maxHp;
        this.stamina = CONFIG.maxStamina;
        this.shield = 0;
        this.teleportTo(this.lastWaypoint.x, this.lastWaypoint.z);
        this.hooks.toast(`Muncul lagi di ${this.lastWaypoint.name}`);
      }
      this.char.update(dt, {
        mode: 'idle',
        t: time,
        attackP: -1,
        attackIdx: 0,
        castP: -1,
        castKind: null,
        climbDir: 0,
      });
      this.char.root.position.copy(this.pos);
      return;
    }

    // Arah kamera.
    const camF = { x: -Math.sin(input.camYaw), z: -Math.cos(input.camYaw) };
    this.camFx = camF.x;
    this.camFz = camF.z;
    const camR = { x: -camF.z, z: camF.x };
    let wx = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    let wz = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let mx = camF.x * wx + camR.x * wz;
    let mz = camF.z * wx + camR.z * wz;
    const ml = Math.hypot(mx, mz);
    if (ml > 0.001) {
      mx /= ml;
      mz /= ml;
    }
    this.wishX = mx;
    this.wishZ = mz;
    this.wishLen = ml > 0.001 ? 1 : 0;

    let usedStamina = false;
    const h0 = terrainHeight(this.pos.x, this.pos.z);
    const swim = h0 < -0.9;

    // Masuk mode panjat.
    if (this.mode === 'ground' && this.wishLen > 0 && this.stamina > 0) {
      const s = slopeAt(this.pos.x, this.pos.z);
      if (s.mag > CONFIG.climbMinSlope) {
        const ux = s.gx / s.mag;
        const uz = s.gz / s.mag;
        if (mx * ux + mz * uz > 0.2) {
          this.mode = 'climb';
          this.vy = 0;
          this.hvx = 0;
          this.hvz = 0;
        }
      }
    }

    if (this.mode === 'climb') {
      usedStamina = this.updateClimb(dt, input);
    } else if (this.mode === 'ground') {
      usedStamina = this.updateGround(dt, input, mx, mz, ml, swim);
    } else {
      usedStamina = this.updateAir(dt, input, mx, mz, ml);
    }

    // Dash.
    if (this.dashT > 0) {
      this.pos.x += this.dashX * CONFIG.dashSpeed * dt;
      this.pos.z += this.dashZ * CONFIG.dashSpeed * dt;
      this.world.collide(this.pos, 0.45);
      if (this.mode === 'ground') {
        const sy = this.surfaceY(this.pos.x, this.pos.z);
        this.pos.y = sy;
      }
      if (Math.random() < dt * 40) {
        this.fx.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.9, this.pos.z), ELEMENT_BY_ID[this.element].hex, 3, 1.2, 0.35, 0.2, 0);
      }
    }

    // Batas pulau.
    const rr = Math.hypot(this.pos.x, this.pos.z);
    if (rr > 194) {
      const k = 194 / rr;
      this.pos.x *= k;
      this.pos.z *= k;
    }
    this.world.collide(this.pos, 0.45);

    // Stamina.
    if (usedStamina) {
      this.staminaDelay = 0.7;
    } else if (this.staminaDelay > 0) {
      this.staminaDelay -= dt;
    } else if (this.stamina < CONFIG.maxStamina) {
      this.stamina = Math.min(CONFIG.maxStamina, this.stamina + CONFIG.staminaRegen * dt);
    }

    // Posisi dan arah karakter.
    this.char.root.position.copy(this.pos);
    this.char.root.rotation.y = this.facing;

    // Animasi.
    let animMode: AnimMode = 'idle';
    const speed = Math.hypot(this.hvx, this.hvz);
    if (this.mode === 'climb') animMode = 'climb';
    else if (this.mode === 'glide') animMode = 'glide';
    else if (this.mode === 'air') animMode = 'air';
    else if (speed > 0.6) animMode = speed > 6.2 ? 'run' : 'walk';

    const attackP = this.attackTimer >= 0 ? 1 - Math.max(0, this.attackTimer) / CONFIG.attackDur : -1;
    let castP = -1;
    if (this.castT >= 0) {
      const dur = this.castKind === 'burst' ? 0.62 : 0.42;
      castP = 1 - Math.max(0, this.castT) / dur;
    }
    this.char.update(dt, {
      mode: animMode,
      t: time,
      attackP,
      attackIdx: this.attackIdx,
      castP,
      castKind: this.castKind,
      climbDir: this.mode === 'climb' ? Math.round(input.forward ? 1 : 0) - Math.round(input.back ? 1 : 0) : 0,
    });

    // Langkah kaki.
    if (this.mode === 'ground' && speed > 0.6) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = speed > 6.2 ? 0.27 : 0.4;
        this.audio.play('step');
        if (speed > 6.2) {
          this.fx.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.1, this.pos.z), 0xe8dcc0, 2, 0.8, 0.35, 0.18, 4, 0.2);
        }
      }
    } else {
      this.stepT = 0;
    }
  }

  private updateGround(dt: number, input: PlayerInput, mx: number, mz: number, ml: number, swim: boolean): boolean {
    const sprinting = input.sprint && ml > 0.001 && !swim && this.stamina > 0;
    let speed = sprinting ? CONFIG.runSpeed : CONFIG.walkSpeed;
    if (swim) speed *= 0.55;
    if (this.attackTimer >= 0) speed *= 0.35;
    if (this.castT >= 0) speed *= 0.5;

    const accel = 14;
    const k = Math.min(1, dt * accel);
    this.hvx += (mx * ml * speed - this.hvx) * k;
    this.hvz += (mz * ml * speed - this.hvz) * k;

    this.pos.x += this.hvx * dt;
    this.pos.z += this.hvz * dt;
    this.world.collide(this.pos, 0.45);

    const sy = this.surfaceY(this.pos.x, this.pos.z);
    if (this.pos.y - sy > 0.9) {
      // Terjun dari tebing.
      this.mode = 'air';
      this.vy = 0;
      this.grounded = false;
    } else {
      this.pos.y = sy;
      this.vy = 0;
    }

    if (ml > 0.001 && this.attackTimer < 0 && this.castT < 0) {
      const target = Math.atan2(mx, mz);
      this.facing = this.turnToward(this.facing, target, dt * 14);
    }

    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - CONFIG.staminaSprint * dt);
      return true;
    }
    return false;
  }

  private updateAir(dt: number, input: PlayerInput, mx: number, mz: number, ml: number): boolean {
    const gliding = this.mode === 'glide';
    if (gliding) {
      if (this.stamina <= 0.5) {
        this.mode = 'air';
      } else {
        this.stamina = Math.max(0, this.stamina - CONFIG.staminaGlide * dt);
        this.vy += (-CONFIG.glideFall - this.vy) * Math.min(1, dt * 6);
        let dx: number;
        let dz: number;
        if (ml > 0.001) {
          dx = mx;
          dz = mz;
        } else {
          const f = this.fwd();
          dx = f.x;
          dz = f.z;
        }
        const k = Math.min(1, dt * 4);
        this.hvx += (dx * CONFIG.glideSpeed - this.hvx) * k;
        this.hvz += (dz * CONFIG.glideSpeed - this.hvz) * k;
        this.facing = this.turnToward(this.facing, Math.atan2(dx, dz), dt * 6);
        this.pos.x += this.hvx * dt;
        this.pos.z += this.hvz * dt;
        this.world.collide(this.pos, 0.45);
        this.pos.y += this.vy * dt;
        const sy = this.surfaceY(this.pos.x, this.pos.z);
        if (this.pos.y <= sy) {
          this.pos.y = sy;
          this.mode = 'ground';
          this.grounded = true;
          this.vy = 0;
          this.hvx *= 0.5;
          this.hvz *= 0.5;
          this.audio.play('land');
          this.fx.ring(this.pos, 0xe8dcc0, 1.2, 0.3, 0.3, 0.4);
        }
        return true;
      }
    }

    // Mode udara biasa.
    this.vy -= CONFIG.gravity * dt;
    if (this.vy < -40) this.vy = -40;
    const airSpeed = this.attackTimer >= 0 ? CONFIG.walkSpeed * 0.5 : CONFIG.runSpeed * 0.85;
    const k = Math.min(1, dt * 5);
    this.hvx += (mx * ml * airSpeed - this.hvx) * k;
    this.hvz += (mz * ml * airSpeed - this.hvz) * k;
    this.pos.x += this.hvx * dt;
    this.pos.z += this.hvz * dt;
    this.pos.y += this.vy * dt;
    this.world.collide(this.pos, 0.45);

    if (ml > 0.001 && this.attackTimer < 0) {
      this.facing = this.turnToward(this.facing, Math.atan2(mx, mz), dt * 8);
    }

    const sy = this.surfaceY(this.pos.x, this.pos.z);
    if (this.pos.y <= sy) {
      const impact = -this.vy;
      this.pos.y = sy;
      this.vy = 0;
      this.mode = 'ground';
      this.grounded = true;
      if (impact > 4) {
        this.audio.play('land');
        this.fx.ring(this.pos, 0xe8dcc0, 1.4, 0.32, 0.3, 0.35);
      }
    }
    return false;
  }

  private updateClimb(dt: number, input: PlayerInput): boolean {
    const s = slopeAt(this.pos.x, this.pos.z);
    if (s.mag < CONFIG.climbReleaseSlope) {
      // Sudah sampai atas.
      this.mode = 'ground';
      const f = this.fwd();
      this.pos.x += f.x * 0.35;
      this.pos.z += f.z * 0.35;
      this.pos.y = this.surfaceY(this.pos.x, this.pos.z);
      return false;
    }
    const ux = s.gx / s.mag;
    const uz = s.gz / s.mag;
    // Kiri-kanan mengikuti garis kontur.
    const sx = -uz;
    const sz = ux;
    const up = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const side = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let mvx = ux * up + sx * side;
    let mvz = uz * up + sz * side;
    const ml = Math.hypot(mvx, mvz);
    if (ml > 0.001) {
      mvx /= ml;
      mvz /= ml;
      const step = CONFIG.climbSpeed * dt * (s.mag > 2.0 ? 0.75 : 1);
      this.pos.x += mvx * step;
      this.pos.z += mvz * step;
      this.world.collide(this.pos, 0.45);
      this.pos.y = Math.max(terrainHeight(this.pos.x, this.pos.z), 0);
      this.stamina = Math.max(0, this.stamina - CONFIG.staminaClimb * dt);
      if (this.stamina <= 0) {
        this.detachClimb();
        return true;
      }
    } else {
      this.pos.y = Math.max(terrainHeight(this.pos.x, this.pos.z), 0);
    }
    this.hvx = 0;
    this.hvz = 0;
    this.vy = 0;
    this.facing = this.turnToward(this.facing, Math.atan2(ux, uz), dt * 12);
    return true;
  }

  private detachClimb(): void {
    const s = slopeAt(this.pos.x, this.pos.z);
    if (s.mag > 0.01) {
      const ux = s.gx / s.mag;
      const uz = s.gz / s.mag;
      this.pos.x -= ux * 0.5;
      this.pos.z -= uz * 0.5;
      this.hvx = -ux * 3;
      this.hvz = -uz * 3;
    }
    this.mode = 'air';
    this.grounded = false;
    this.vy = 2.2;
  }

  private turnToward(cur: number, target: number, t: number): number {
    let diff = target - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return cur + diff * Math.min(1, t);
  }

  /** Dipakai untuk menyimpan. */
  snapshot(): { pos: [number, number, number]; facing: number } {
    return { pos: [this.pos.x, this.pos.y, this.pos.z], facing: this.facing };
  }
}
