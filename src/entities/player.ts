import * as THREE from 'three';
import { Character, type AnimMode } from './character';
import { CONFIG, ELEMENT_BY_ID, ELEMENT_ORDER, type ElementId } from '../core/config';
import { SaptarasaAttunement } from '../systems/saptarasa';
import { terrainHeight, slopeAt, WATER_LEVEL } from '../terrain/terrain';
import type { EnemyManager, Enemy, CombatHooks } from './enemies';
import { SwordTrail, type FX } from '../systems/fx';
import type { SFX } from '../systems/audio';
import type { World } from '../world/world';

export interface PlayerInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  moveX?: number;
  moveY?: number;
  sprint: boolean;
  camYaw: number;
}

type MoveMode = 'ground' | 'air' | 'glide' | 'climb';

export const SPAWN_POINT = { x: -36, z: -58 };
const LAND_DUR = 0.24;
const HURT_DUR = 0.25;

export class Player {
  pos = new THREE.Vector3(SPAWN_POINT.x, terrainHeight(SPAWN_POINT.x, SPAWN_POINT.z), SPAWN_POINT.z);
  facing = Math.PI;
  hp = CONFIG.maxHp;
  maxHp = CONFIG.maxHp;
  atkMult = 1;
  shield = 0;
  shieldT = 0;
  stamina = CONFIG.maxStamina;
  energy = 0;
  rupie = 0;
  element: ElementId = CONFIG.startElement;
  attunement = new SaptarasaAttunement(ELEMENT_ORDER);
  gameTime = 0;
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
  ultiAnimT = 0;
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
  private landT = 0;
  private prevFacing = Math.PI;
  private turnVel = 0;
  private swordTrail: SwordTrail;
  private swordBase = new THREE.Vector3();
  private swordTip = new THREE.Vector3();
  private pendingBurstEl: ElementId | null = null;
  private pendingBurstT = 0;
  private lungeT = 0;

  private triggerHitStop(sec: number): void {
    this.hooks.hitStop?.(sec);
  }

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
    this.swordTrail = new SwordTrail(scene);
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
    this.landT = 0;
    this.castT = -1;
    this.castKind = null;
    this.ultiAnimT = 0;
    this.pendingBurstEl = null;
    this.pendingBurstT = 0;
    this.lungeT = 0;
    this.attackTimer = -1;
    this.swordTrail.clear();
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
    this.comboT = 1.15;
    this.attackTimer = CONFIG.attackDur;
    this.attackHitDone = false;
    this.lungeT = this.attackIdx === 0 ? 0.16 : 0;
    this.audio.play('swing');
    this.hooks.onNormalAttack?.(this.element);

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
    if (this.attackIdx === 0) {
      const f = this.fwd();
      this.hvx = f.x * 5.2;
      this.hvz = f.z * 5.2;
    }
  }

  trySkill(): void {
    if (!this.alive || this.mode === 'climb') return;
    if (this.castT >= 0) return;
    if (this.skillCd > 0) {
      this.hooks.onSkillFeedback?.('skillE', `Skill cooldown ${Math.ceil(this.skillCd)} dtk`);
      return;
    }
    const def = ELEMENT_BY_ID[this.element];
    this.skillCd = def.skillCd;
    this.castT = 0.42;
    this.castKind = 'skill';
    this.attackTimer = -1;
    this.lungeT = 0;
    this.aimForSkill(9);
    this.audio.play('skill');
    this.addEnergy(22);
    this.fx.skillCastBurst(this.pos, this.facing, def.hex);
    this.hooks.onSkillStart?.(def.name, def.skillName, def.css, def.hex);
    this.hooks.shake(0.22);
    this.hooks.onCombatEvent?.();
    this.attunement.setNow(this.gameTime);
    const rh = this.attunement.onSkill(this.element);
    if (rh.retak) {
      this.enemies.setRetakMultiplier(rh.multiplier, 1.5);
      this.fx.ring(this.pos, def.hex, 2.6, 0.55);
      this.hooks.toast('Retak Harmoni!');
    }
    this.doSkill(this.element);
  }

  tryBurst(): void {
    if (!this.alive || this.mode === 'climb') return;
    if (this.castT >= 0) return;
    if (this.energy < 100) {
      this.hooks.onSkillFeedback?.('skillQ', `Energi Ulti ${Math.floor(this.energy)}% — serang musuh untuk mengisi`);
      return;
    }
    const def = ELEMENT_BY_ID[this.element];
    this.energy = 0;
    this.invulnT = 0.9;
    this.castT = 0.72;
    this.ultiAnimT = 0.68;
    this.castKind = 'burst';
    this.attackTimer = -1;
    this.lungeT = 0;
    this.aimForSkill(12);
    this.audio.playBurstElem(this.element);
    this.hooks.shake(0.45);
    this.fx.ultiCircle(this.pos, def.hex, 0.85);
    this.fx.flash(this.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), def.hex, 2.4, 0.4);
    this.hooks.onUltiStart?.(def.name, def.burstName, def.css);
    this.hooks.onCombatEvent?.();
    this.attunement.setNow(this.gameTime);
    this.attunement.onBurst(this.element);
    this.pendingBurstEl = this.element;
    this.pendingBurstT = 0.32;
  }

  tryDash(): void {
    if (!this.alive || this.mode === 'climb' || this.dashT > 0 || this.dashCd > 0) return;
    if (this.stamina < CONFIG.staminaDash) return;
    this.stamina -= CONFIG.staminaDash;
    this.staminaDelay = 0.7;
    this.dashT = CONFIG.dashDur;
    this.dashCd = CONFIG.dashCooldown;
    this.invulnT = 0.35;
    this.lungeT = 0;
    if (this.wishLen > 0.1) {
      this.dashX = this.wishX;
      this.dashZ = this.wishZ;
      this.facing = Math.atan2(this.dashX, this.dashZ);
    } else {
      this.dashX = Math.sin(this.facing);
      this.dashZ = Math.cos(this.facing);
    }
    this.fx.dust(this.pos, 7, 0.45);
    this.fx.dashBurst(this.pos, this.dashX, this.dashZ, ELEMENT_BY_ID[this.element].hex);
    this.hooks.onDashFx?.();
    this.audio.play('swing');
  }

  switchElement(el: ElementId): void {
    if (!this.alive || el === this.element) return;
    if (this.switchCd > 0) return;
    const prev = this.element;
    this.element = el;
    this.switchCd = CONFIG.sharedSwitchCd;
    this.attunement.setNow(this.gameTime);
    this.attunement.onSwitch(prev, el);
    this.char.setAccent(ELEMENT_BY_ID[el].hex);
    this.audio.play('switch');
    const def = ELEMENT_BY_ID[el];
    // Gema Selaras: aura ringan 0.6s di area sekitar.
    this.fx.ring(this.pos, def.hex, 2.0, 0.6, 0.28, 0.3);
    this.fx.burst(this.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), def.hex, 14, 3.8, 0.55, 0.28, 2, 0.2);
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
    this.hooks.onCombatEvent?.();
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
      this.ultiAnimT = 0;
      this.pendingBurstEl = null;
      this.pendingBurstT = 0;
      this.lungeT = 0;
      this.fx.burst(this.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffffff, 20, 5, 0.7, 0.3);
    }
  }

  setCloakOverride(hex: number | null): void {
    this.char.setCloakOverride(hex, ELEMENT_BY_ID[this.element].hex);
  }

  heal(amount: number): void {
    if (!this.alive) return;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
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
    let hitAny = false;

    switch (el) {
      case 'anemo': {
        // Dorongan angin: musuh di depan didorong menjauh; bisa di-charge (max 3s) untuk dorongan lebih jauh.
        const c = new THREE.Vector3(p.x + f.x * 4.2, 0, p.z + f.z * 4.2);
        c.y = terrainHeight(c.x, c.z);
        this.fx.ring(c, color, 8, 0.5);
        this.fx.burst(c, color, 18, 6, 0.6, 0.28, 3);
        for (const e of E.inRadius(p, 8.5)) {
          const dx = e.pos.x - p.x;
          const dz = e.pos.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          const dot = (dx * f.x + dz * f.z) / d;
          if (dot < 0.3) continue;
          const push = 6.0;
          const nx = e.pos.x + f.x * push;
          const nz = e.pos.z + f.z * push;
          if (terrainHeight(nx, nz) > 0.2) {
            e.pos.x = nx;
            e.pos.z = nz;
            e.group.position.x = nx;
            e.group.position.z = nz;
          }
          E.damage(e, 95 * this.atkMult, 'anemo', { source: 'skill', from: p, knockback: 0 });
          hitAny = true;
        }
        break;
      }
      case 'geo': {
        this.shield = 320;
        this.shieldT = 10;
        this.fx.geoShockwave(p, color);
        this.fx.pillar(p, color, 1.5, 3.2, 0.55);
        this.fx.burst(p.clone().add(up.clone().multiplyScalar(0.5)), color, 22, 7, 0.7, 0.32, 8, 0.4);
        this.hooks.shake(0.4);
        for (const e of E.inRadius(p, 5.4)) {
          E.damage(e, 120 * this.atkMult, 'geo', { source: 'skill', from: p, knockback: 1.5 });
          hitAny = true;
        }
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
          const end = new THREE.Vector3(p.x + f.x * 4.5, p.y + 1.15, p.z + f.z * 4.5);
          this.fx.electroChainFx(new THREE.Vector3(p.x, p.y + 1.3, p.z), end, color);
          this.fx.ring(p, color, 3, 0.4);
          break;
        }
        let prev = new THREE.Vector3(p.x, p.y + 1.3, p.z);
        for (let i = 0; i < targets.length; i++) {
          const e = targets[i];
          const to = new THREE.Vector3(e.pos.x, e.pos.y + 1.2, e.pos.z);
          this.fx.electroChainFx(prev, to, color);
          E.damage(e, (i === 0 ? 105 : 95) * this.atkMult, 'electro', { source: 'skill', from: p });
          hitAny = true;
          prev = to;
        }
        break;
      }
      case 'dendro': {
        this.fx.dendroVines(p, color);
        this.fx.ring(p, color, 6.4, 0.6);
        this.fx.burst(p.clone().add(up.clone().multiplyScalar(0.4)), color, 18, 5, 0.8, 0.3, 3);
        for (const e of E.inRadius(p, 6.4)) {
          E.damage(e, 80 * this.atkMult, 'dendro', { source: 'skill', from: p });
          hitAny = true;
          if (e.alive) e.rootT = Math.max(e.rootT, 2.0);
          if (e.alive && Math.random() < 0.15) e.freezeT = Math.max(e.freezeT, 1.0);
          this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 0.6, e.pos.z), color, 8, 3, 0.6, 0.24, 2);
        }
        this.heal(150);
        break;
      }
      case 'hydro': {
        const dotMin = Math.cos(0.6);
        const burstPos = new THREE.Vector3(p.x + f.x * 3.5, 0, p.z + f.z * 3.5);
        burstPos.y = terrainHeight(burstPos.x, burstPos.z);
        this.fx.hydroWave(p, f.x, f.z, color);
        this.fx.ring(burstPos, color, 6.5, 0.55, 0.3, 0.25);
        this.fx.burst(burstPos.clone().add(up.clone().multiplyScalar(1.0)), color, 20, 8, 0.65, 0.32, 4);
        for (const e of E.inRadius(p, 12.5)) {
          const dx = e.pos.x - p.x;
          const dz = e.pos.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 1.2 && (dx * f.x + dz * f.z) / d < dotMin) continue;
          E.damage(e, 120 * this.atkMult, 'hydro', { source: 'skill', from: p });
          hitAny = true;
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
        // Aura api di sekitar karakter: damage saat musuh mendekat.
        this.fx.ring(p, color, 4.2, 0.6);
        this.fx.burst(p.clone().add(up.clone().multiplyScalar(0.6)), color, 18, 5, 0.6, 0.3, 2);
        this.hooks.shake(0.25);
        E.addZone({ pos: p.clone(), r: 4.2, el: 'pyro', dmg: 60, interval: 0.5, dur: 5, source: 'skill' });
        for (const e of E.inRadius(p, 4.2)) {
          E.damage(e, 130 * this.atkMult, 'pyro', { source: 'skill', from: p, knockback: 1.0 });
          hitAny = true;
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
        this.fx.cryoCone(p, f.x, f.z, color);
        this.fx.ring(mid, color, 5.2, 0.5, 0.22, 0.2);
        for (let i = 0; i < 3; i++) {
          const q = new THREE.Vector3(p.x + f.x * (2.0 + i * 2.2), 0, p.z + f.z * (2.0 + i * 2.2));
          q.y = terrainHeight(q.x, q.z) + 1.0;
          this.fx.burst(q, color, 8, 4, 0.55, 0.28, 1);
        }
        for (const e of E.inRadius(p, 8.4)) {
          const dx = e.pos.x - p.x;
          const dz = e.pos.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 1.2 && (dx * f.x + dz * f.z) / d < dotMin) continue;
          E.damage(e, 100 * this.atkMult, 'cryo', { source: 'skill', from: p });
          hitAny = true;
          if (e.alive && e.freezeT <= 0) e.slowT = Math.max(e.slowT, 5);
        }
        break;
      }
    }

    if (hitAny) this.triggerHitStop(0.03);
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
        this.fx.tornado(c, color, 3.6, 8.5, 8);
        this.fx.ring(c, color, 8, 0.6);
        E.addZone({ pos: c, r: 7, el: 'anemo', dmg: 50, interval: 0.4, dur: 8, pull: 5.5, source: 'burst' });
        break;
      }
      case 'geo': {
        this.fx.ring(p, color, 8.4, 0.65);
        this.fx.geoField(p, color, 15);
        // Dinding batu di sekeliling karakter.
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const r = 4.2;
          const q = new THREE.Vector3(p.x + Math.cos(a) * r, 0, p.z + Math.sin(a) * r);
          q.y = terrainHeight(q.x, q.z);
          this.fx.pillar(q, color, 0.8, 3.5, 0.7);
        }
        this.hooks.shake(0.7);
        this.fx.flash(p.clone().add(up.clone().multiplyScalar(1.0)), color, 3.4, 0.45);
        const geoTargets = E.inRadius(p, 8.4);
        for (const e of geoTargets) E.damage(e, 330 * this.atkMult, 'geo', { source: 'burst', from: p, knockback: 2 });
        E.addZone({
          pos: p.clone(),
          r: 4,
          el: 'geo',
          dmg: 60,
          interval: 0.6,
          dur: 15,
          source: 'burst',
        });
        if (geoTargets.length > 0) this.triggerHitStop(0.045);
        break;
      }
      case 'electro': {
        this.fx.ring(p, color, 12.2, 0.75);
        this.fx.flash(p.clone().add(up.clone().multiplyScalar(1.4)), color, 3.6, 0.4);
        this.fx.electroCloud(p, color, 8);
        this.hooks.shake(0.5);
        const electroTargets = E.inRadius(p, 12.2);
        for (const e of electroTargets) {
          const to = new THREE.Vector3(e.pos.x, e.pos.y + 1.0, e.pos.z);
          this.fx.bolt(new THREE.Vector3(e.pos.x + (Math.random() - 0.5) * 4, e.pos.y + 15, e.pos.z + (Math.random() - 0.5) * 4), to, color, 0.35);
          this.fx.burst(to, color, 12, 5, 0.5, 0.28, 2);
          E.damage(e, 310 * this.atkMult, 'electro', { source: 'burst', from: p });
        }
        E.addZone({
          pos: p.clone(),
          r: 6,
          el: 'electro',
          dmg: 40,
          interval: 0.3,
          dur: 8,
          source: 'burst',
          onTick: () => {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * 6;
            const q = new THREE.Vector3(p.x + Math.cos(a) * r, 0, p.z + Math.sin(a) * r);
            q.y = terrainHeight(q.x, q.z);
            this.fx.bolt(new THREE.Vector3(q.x + (Math.random() - 0.5) * 2, q.y + 12, q.z + (Math.random() - 0.5) * 2), new THREE.Vector3(q.x, q.y + 0.3, q.z), color, 0.3);
            this.fx.burst(new THREE.Vector3(q.x, q.y + 0.4, q.z), color, 6, 4, 0.4, 0.22, 2);
          },
        });
        if (electroTargets.length > 0) this.triggerHitStop(0.045);
        break;
      }
      case 'dendro': {
        this.fx.ring(p, color, 7.2, 0.7);
        this.fx.dendroFlower(p, color, 8);
        this.fx.burst(p.clone().add(up.clone().multiplyScalar(0.5)), color, 28, 6, 1.0, 0.32, 2, 0.5);
        const center = p.clone();
        E.addZone({
          pos: center,
          r: 7,
          el: 'dendro',
          dmg: 60,
          interval: 0.8,
          dur: 8,
          heal: 60,
          source: 'burst',
          tick: 0.15,
          onTick: () => {
            this.fx.ring(center, color, 7, 0.8, 0.14, 0.55);
            this.fx.burst(center.clone().add(up.clone().multiplyScalar(0.5)), color, 12, 3.5, 0.7, 0.26, 1, 0.4);
            for (const e of E.inRadius(center, 7)) {
              if (!e.alive) continue;
              e.rootT = Math.max(e.rootT, 1.0);
              if (Math.random() < 0.2) e.freezeT = Math.max(e.freezeT, 0.8);
            }
          },
        });
        break;
      }
      case 'hydro': {
        // Area air mengikuti karakter, gelombang setiap beberapa detik.
        this.fx.ring(p, color, 9, 0.7);
        E.addZone({
          pos: p.clone(),
          r: 9,
          el: 'hydro',
          dmg: 60,
          interval: 0.5,
          dur: 8,
          source: 'burst',
          followPlayer: true,
          onTick: () => {
            const cp = this.pos.clone();
            this.fx.ring(cp, color, 9, 0.8, 0.12, 0.5);
            this.fx.burst(cp.clone().add(new THREE.Vector3(0, 5.5, 0)), color, 14, 5, 0.5, 0.26, 16, 0);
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
        this.fx.pyroOrbs(p, color, 8);
        this.hooks.shake(0.8);
        const pyroTargets = E.inRadius(c, 8.3);
        for (const e of pyroTargets) {
          E.damage(e, 330 * this.atkMult, 'pyro', { source: 'burst', from: c, knockback: 2 });
          if (e.alive) {
            e.burnT = Math.max(e.burnT, 5);
            e.burnDps = Math.max(e.burnDps, 25);
          }
        }
        E.addZone({
          pos: p.clone(),
          r: 2.5,
          el: 'pyro',
          dmg: 40,
          interval: 0.5,
          dur: 8,
          source: 'burst',
        });
        if (pyroTargets.length > 0) this.triggerHitStop(0.045);
        this.world.lightTorches(p, 14);
        break;
      }
      case 'cryo': {
        this.fx.ring(p, color, 9.2, 0.75);
        this.fx.flash(p.clone().add(up.clone().multiplyScalar(1.2)), color, 3.4, 0.45);
        this.fx.cryoAxe(p, color, 10);
        this.hooks.shake(0.4);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.5;
          const r = 2.4 + (i % 3) * 2.4;
          const q = new THREE.Vector3(p.x + Math.cos(a) * r, 0, p.z + Math.sin(a) * r);
          q.y = terrainHeight(q.x, q.z);
          this.fx.pillar(q, color, 0.75, 3.4, 0.6);
        }
        const cryoTargets = E.inRadius(p, 9.2);
        for (const e of cryoTargets) {
          E.damage(e, 290 * this.atkMult, 'cryo', { source: 'burst', from: p });
          if (e.alive) e.freezeT = Math.max(e.freezeT, e.type === 'boss' ? 1.0 : 1.8);
        }
        E.addZone({
          pos: p.clone(),
          r: 5,
          el: 'cryo',
          dmg: 60,
          interval: 0.6,
          dur: 10,
          source: 'burst',
        });
        if (cryoTargets.length > 0) this.triggerHitStop(0.045);
        break;
      }
    }
  }

  // ---------- Serangan biasa ----------

  private doNormalHit(): void {
    const idx = this.attackIdx;
    const isSpin = idx === 1;
    const isSlam = idx === 2;
    const range = isSpin ? CONFIG.attackRange * 1.05 : CONFIG.attackRange + (isSlam ? 0.4 : 0);
    const f = this.fwd();
    const def = ELEMENT_BY_ID[this.element];
    const p = this.pos.clone();

    if (isSpin) {
      this.fx.spinSlash(p, def.hex, CONFIG.attackRange * 0.95);
    } else {
      this.fx.slash(p, this.facing, def.hex, range, 0.22);
    }

    if (isSlam) {
      const hitCenter = new THREE.Vector3(p.x + f.x * 1.35, 0, p.z + f.z * 1.35);
      hitCenter.y = terrainHeight(hitCenter.x, hitCenter.z);
      this.fx.ring(hitCenter, def.hex, 3.0, 0.42);
      this.fx.dust(hitCenter, 8, 0.6);
      this.hooks.shake(0.35);
      this.triggerHitStop(0.05);
    }

    let hitAny = false;
    for (const e of this.enemies.inRadius(p, range + (isSpin ? 0.2 : 0.6))) {
      const dx = e.pos.x - p.x;
      const dz = e.pos.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (!isSpin) {
        const dot = (dx * f.x + dz * f.z) / d;
        if (d > 1.0 && d > e.radius * 0.5 && dot < Math.cos(CONFIG.attackArc / 2)) continue;
      }
      this.enemies.damage(e, CONFIG.attackDamage[idx] * this.atkMult, this.element, {
        source: 'attack',
        from: p,
        knockback: isSlam ? 1.45 : isSpin ? 0.6 : 0.25,
      });
      hitAny = true;
      this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 1.1, e.pos.z), def.hex, 8, 4.5, 0.4, 0.24, 2);
    }
    if (hitAny) {
      this.addEnergy(CONFIG.attackEnergy);
      this.audio.play('hit');
      if (!isSlam) this.hooks.shake(isSpin ? 0.16 : 0.1);
    }
    if (this.element === 'pyro') {
      this.world.lightTorches(p, 4.2);
    }
  }

  // ---------- Update utama ----------

  update(dt: number, input: PlayerInput, time: number): void {
    this.gameTime = time;
    this.attunement.setNow(time);
    this.attunement.update(dt);
    // Timer.
    if (this.switchCd > 0) this.switchCd = Math.max(0, this.switchCd - dt);
    if (this.skillCd > 0) this.skillCd = Math.max(0, this.skillCd - dt);
    if (this.attackTimer >= 0) {
      this.attackTimer -= dt;
      const hitThreshold = this.attackIdx === 2 ? CONFIG.attackDur * 0.44 : CONFIG.attackDur * 0.62;
      if (!this.attackHitDone && this.attackTimer <= hitThreshold) {
        this.attackHitDone = true;
        this.doNormalHit();
      }
      if (this.attackTimer <= 0) this.attackTimer = -1;
    }
    if (this.comboT > 0) this.comboT -= dt;
    if (this.ultiAnimT > 0) this.ultiAnimT = Math.max(0, this.ultiAnimT - dt);
    if (this.pendingBurstEl && this.pendingBurstT > 0) {
      this.pendingBurstT -= dt;
      if (this.pendingBurstT <= 0) {
        const el = this.pendingBurstEl;
        this.pendingBurstEl = null;
        this.pendingBurstT = 0;
        if (this.alive) {
          this.hooks.shake(0.55);
          this.doBurst(el);
        }
      }
    }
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
    if (this.landT > 0) this.landT = Math.max(0, this.landT - dt);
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
        this.hp = this.maxHp;
        this.stamina = CONFIG.maxStamina;
        this.shield = 0;
        this.teleportTo(this.lastWaypoint.x, this.lastWaypoint.z);
        this.hooks.toast(`Muncul lagi di ${this.lastWaypoint.name}`);
      }
      this.swordTrail.clear();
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
    const kbForward = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const kbRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const ax = input.moveX ?? 0;
    const ay = input.moveY ?? 0;
    const aMag = Math.hypot(ax, ay);

    let inForward = 0;
    let inRight = 0;
    let wishMag = 0;
    if (kbForward !== 0 || kbRight !== 0) {
      inForward = kbForward;
      inRight = kbRight;
      wishMag = 1;
    } else if (aMag > 0.08) {
      inForward = ay;
      inRight = ax;
      wishMag = Math.min(1, aMag);
    }

    let mx = camF.x * inForward + camR.x * inRight;
    let mz = camF.z * inForward + camR.z * inRight;
    const rawLen = Math.hypot(mx, mz);
    if (rawLen > 0.001) {
      mx /= rawLen;
      mz /= rawLen;
    } else {
      mx = 0;
      mz = 0;
      wishMag = 0;
    }
    const ml = wishMag;
    this.wishX = mx;
    this.wishZ = mz;
    this.wishLen = ml;

    let usedStamina = false;
    const h0 = terrainHeight(this.pos.x, this.pos.z);
    const swim = h0 < -0.9;
    const climbForward = input.forward || (input.moveY ?? 0) > 0.25;
    const climbBack = input.back || (input.moveY ?? 0) < -0.25;

    // Masuk mode panjat.
    if (this.mode === 'ground' && (climbForward || this.wishLen > 0.25) && this.stamina > 0) {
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

    // Dorongan langkah maju ringan untuk Basic Attack tahap 1 (Forward Lunge).
    if (this.lungeT > 0 && this.mode !== 'climb' && this.dashT <= 0) {
      this.lungeT = Math.max(0, this.lungeT - dt);
      const f = this.fwd();
      this.pos.x += f.x * 3.8 * dt;
      this.pos.z += f.z * 3.8 * dt;
      this.world.collide(this.pos, 0.45);
      if (this.mode === 'ground') {
        this.pos.y = this.surfaceY(this.pos.x, this.pos.z);
      }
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
    let dFace = this.facing - this.prevFacing;
    dFace = Math.atan2(Math.sin(dFace), Math.cos(dFace));
    const rawTurn = dt > 0 ? dFace / dt : 0;
    this.turnVel += (rawTurn - this.turnVel) * Math.min(1, dt * 12);
    this.prevFacing = this.facing;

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
      const dur = this.castKind === 'burst' ? 0.72 : 0.42;
      castP = 1 - Math.max(0, this.castT) / dur;
    }
    const speedRatio = Math.min(1, speed / CONFIG.runSpeed);
    const dashP = this.dashT > 0 ? 1 - this.dashT / CONFIG.dashDur : -1;
    const landP = this.landT > 0 ? 1 - this.landT / LAND_DUR : -1;
    const hurtP = this.hurtT > 0 ? 1 - this.hurtT / HURT_DUR : -1;

    this.char.update(dt, {
      mode: animMode,
      t: time,
      attackP,
      attackIdx: this.attackIdx,
      castP,
      castKind: this.castKind,
      climbDir: this.mode === 'climb' ? (climbForward ? 1 : 0) - (climbBack ? 1 : 0) : 0,
      speedRatio,
      turnVel: this.turnVel,
      dashP,
      landP,
      hurtP,
    });

    // Sword ribbon trail selama jendela ayunan aktif (termasuk putaran 360°, Skill E, & animasi Ulti).
    const trailAttack =
      attackP >= 0 &&
      (this.attackIdx === 1 ? attackP >= 0.08 && attackP <= 0.86 : attackP >= 0.18 && attackP <= 0.72);
    const trailSkill = this.castKind === 'skill' && castP >= 0.28 && castP <= 0.78;
    const trailBurst = this.castKind === 'burst' && castP >= 0.12 && castP <= 0.85;
    if (trailAttack || trailSkill || trailBurst) {
      this.char.getSwordSegment(this.swordBase, this.swordTip);
      this.swordTrail.push(this.swordBase, this.swordTip, ELEMENT_BY_ID[this.element].hex);
    }
    this.swordTrail.update(dt);

    // Langkah kaki.
    if (this.mode === 'ground' && speed > 0.6) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = speed > 6.2 ? 0.27 : 0.4;
        this.audio.play('step');
        if (speed > 6.2) {
          this.fx.dust(this.pos, 4, 0.35);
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
          this.landT = LAND_DUR;
          this.audio.play('land');
          this.fx.ring(this.pos, 0xe8dcc0, 1.2, 0.3, 0.3, 0.4);
          this.fx.dust(this.pos, 6, 0.5);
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
        this.landT = LAND_DUR;
        this.audio.play('land');
        this.fx.ring(this.pos, 0xe8dcc0, 1.4, 0.32, 0.3, 0.35);
        this.fx.dust(this.pos, impact > 10 ? 9 : 6, 0.55);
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
    const pushUp = input.forward || (input.moveY ?? 0) > 0.25;
    const pushDown = input.back || (input.moveY ?? 0) < -0.25;
    const pushRight = input.right || (input.moveX ?? 0) > 0.25;
    const pushLeft = input.left || (input.moveX ?? 0) < -0.25;
    const up = (pushUp ? 1 : 0) - (pushDown ? 1 : 0);
    const side = (pushRight ? 1 : 0) - (pushLeft ? 1 : 0);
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
