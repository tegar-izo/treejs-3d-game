import * as THREE from 'three';
import { Character } from '../entities/character';
import { CONFIG, ELEMENT_BY_ID, type ElementId } from '../core/config';
import { SwordTrail } from '../systems/fx';
import type { NetAnim, NetPlayer } from './net';

const CAST_DUR = { skill: 0.42, burst: 0.62 } as const;

interface Remote {
  id: number;
  name: string;
  element: ElementId;
  char: Character;
  trail: SwordTrail;
  label: THREE.Sprite;
  tx: number;
  ty: number;
  tz: number;
  tRy: number;
  turnVel: number;
  anim: NetAnim;
  attackT: number;
  attackIdx: number;
  castT: number;
  castKind: 'skill' | 'burst' | null;
}

function toElement(el: string, fallback: ElementId = 'anemo'): ElementId {
  return el in ELEMENT_BY_ID ? (el as ElementId) : fallback;
}

function toAnim(v: unknown): NetAnim {
  return v === 'walk' || v === 'run' || v === 'air' || v === 'glide' || v === 'climb' ? v : 'idle';
}

/** Karakter pemain lain di dunia yang sama. */
export class RemotePlayers {
  private map = new Map<number, Remote>();
  private swordBase = new THREE.Vector3();
  private swordTip = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {}

  get count(): number {
    return this.map.size;
  }

  getPositions(): { x: number; z: number; css: string; name: string }[] {
    const out: { x: number; z: number; css: string; name: string }[] = [];
    for (const r of this.map.values()) {
      out.push({
        x: r.char.root.position.x,
        z: r.char.root.position.z,
        css: ELEMENT_BY_ID[r.element].css,
        name: r.name,
      });
    }
    return out;
  }

  private makeLabel(name: string, hex: number): THREE.Sprite {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const font = 'bold 52px "Segoe UI", "Trebuchet MS", sans-serif';
    ctx.font = font;
    const tw = Math.min(420, ctx.measureText(name).width);
    const bw = Math.min(500, tw + 108);
    const x0 = (512 - bw) / 2;
    const y0 = 26;
    const h = 76;
    const r = 36;
    ctx.fillStyle = 'rgba(12, 20, 38, 0.78)';
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.lineTo(x0 + bw - r, y0);
    ctx.arc(x0 + bw - r, y0 + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x0 + r, y0 + h);
    ctx.arc(x0 + r, y0 + r, r, Math.PI / 2, Math.PI * 1.5);
    ctx.closePath();
    ctx.fill();
    // Titik warna elemen.
    ctx.fillStyle = '#' + hex.toString(16).padStart(6, '0');
    ctx.beginPath();
    ctx.arc(x0 + r + 6, y0 + r, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 256 + 20, y0 + r + 3, 400);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.3, 0.325, 1);
    sprite.position.set(0, 1.92, 0);
    return sprite;
  }

  add(p: NetPlayer): void {
    if (this.map.has(p.id)) {
      this.state(p);
      return;
    }
    const el = toElement(String(p.element || 'anemo'));
    const name = String(p.name || 'Petualang').slice(0, 14);
    const char = new Character(ELEMENT_BY_ID[el].hex);
    const x = Number(p.x) || 0;
    const y = Number(p.y) || 0;
    const z = Number(p.z) || 0;
    const ry = Number(p.ry) || 0;
    char.root.position.set(x, y, z);
    char.root.rotation.y = ry;
    const label = this.makeLabel(name, ELEMENT_BY_ID[el].hex);
    char.root.add(label);
    this.scene.add(char.root);
    this.map.set(p.id, {
      id: p.id,
      name,
      element: el,
      char,
      trail: new SwordTrail(this.scene),
      label,
      tx: x,
      ty: y,
      tz: z,
      tRy: ry,
      turnVel: 0,
      anim: toAnim(p.anim),
      attackT: -1,
      attackIdx: 0,
      castT: -1,
      castKind: null,
    });
  }

  private setElement(r: Remote, el: string): void {
    if (!el || !(el in ELEMENT_BY_ID)) return;
    const next = el as ElementId;
    if (next === r.element) return;
    r.element = next;
    r.char.setAccent(ELEMENT_BY_ID[next].hex);
  }

  state(p: NetPlayer): void {
    const r = this.map.get(p.id);
    if (!r) {
      this.add(p);
      return;
    }
    const x = Number(p.x);
    const y = Number(p.y);
    const z = Number(p.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      r.tx = x;
      r.ty = y;
      r.tz = z;
    }
    if (Number.isFinite(Number(p.ry))) r.tRy = Number(p.ry);
    r.anim = toAnim(p.anim);
    if (p.element) this.setElement(r, String(p.element));
  }

  act(id: number, kind: string, idx: number, cast: string | null, element: string): void {
    const r = this.map.get(id);
    if (!r) return;
    if (element) this.setElement(r, element);
    if (kind === 'attack') {
      r.attackT = CONFIG.attackDur;
      r.attackIdx = idx | 0;
    } else if (kind === 'cast') {
      const k = cast === 'burst' ? 'burst' : 'skill';
      r.castT = CAST_DUR[k];
      r.castKind = k;
    }
  }

  remove(id: number): void {
    const r = this.map.get(id);
    if (!r) return;
    this.dispose(r);
    this.map.delete(id);
  }

  clear(): void {
    for (const r of this.map.values()) this.dispose(r);
    this.map.clear();
  }

  private dispose(r: Remote): void {
    r.trail.dispose();
    this.scene.remove(r.char.root);
    if (r.label.material.map) r.label.material.map.dispose();
    r.label.material.dispose();
  }

  update(dt: number, time: number): void {
    const k = 1 - Math.exp(-14 * dt);
    for (const r of this.map.values()) {
      const root = r.char.root;
      const prevX = root.position.x;
      const prevZ = root.position.z;
      const prevRy = root.rotation.y;
      root.position.x += (r.tx - root.position.x) * k;
      root.position.y += (r.ty - root.position.y) * k;
      root.position.z += (r.tz - root.position.z) * k;
      let d = r.tRy - root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      root.rotation.y += d * Math.min(1, k * 1.2);

      const moveSpeed = dt > 0 ? Math.hypot(root.position.x - prevX, root.position.z - prevZ) / dt : 0;
      const speedRatio =
        r.anim === 'run' ? Math.max(0.75, Math.min(1, moveSpeed / CONFIG.runSpeed)) : r.anim === 'walk' ? Math.min(0.6, Math.max(0.35, moveSpeed / CONFIG.runSpeed)) : 0;
      let dRy = root.rotation.y - prevRy;
      dRy = Math.atan2(Math.sin(dRy), Math.cos(dRy));
      const rawTurn = dt > 0 ? dRy / dt : 0;
      r.turnVel += (rawTurn - r.turnVel) * Math.min(1, dt * 10);

      if (r.attackT >= 0) {
        r.attackT -= dt;
        if (r.attackT < 0) r.attackT = -1;
      }
      if (r.castT >= 0) {
        r.castT -= dt;
        if (r.castT < 0) {
          r.castT = -1;
          r.castKind = null;
        }
      }
      const attackP = r.attackT >= 0 ? 1 - r.attackT / CONFIG.attackDur : -1;
      const castDur = r.castKind === 'burst' ? CAST_DUR.burst : CAST_DUR.skill;
      const castP = r.castT >= 0 && r.castKind ? 1 - r.castT / castDur : -1;
      r.char.update(dt, {
        mode: r.anim,
        t: time,
        attackP,
        attackIdx: r.attackIdx,
        castP,
        castKind: r.castKind,
        climbDir: 1,
        speedRatio,
        turnVel: r.turnVel,
      });

      if (attackP >= 0.2 && attackP <= 0.68) {
        r.char.getSwordSegment(this.swordBase, this.swordTip);
        r.trail.push(this.swordBase, this.swordTip, ELEMENT_BY_ID[r.element].hex);
      }
      r.trail.update(dt);
    }
  }
}
