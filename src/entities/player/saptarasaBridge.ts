import type { Player } from '../player';
import type { FX } from '../../systems/fx';
import type { SFX } from '../../systems/audio';
import { AttunementEngine } from '../../systems/saptarasa/AttunementEngine';
import { ReactionResolver } from '../../systems/saptarasa/ReactionResolver';
import { EventBus } from '../../systems/saptarasa/EventBus';
import type { SaptarasaElementId } from '../../systems/saptarasa/types';

function toSaptarasa(el: string): SaptarasaElementId {
  switch (el) {
    case 'anemo':
      return 'bayu';
    case 'geo':
      return 'bhumi';
    case 'electro':
      return 'vajra';
    case 'dendro':
      return 'vana';
    case 'hydro':
      return 'tirta';
    case 'pyro':
      return 'agni';
    case 'cryo':
      return 'hima';
    default:
      return 'bayu';
  }
}

export class SaptarasaBridge {
  readonly bus = new EventBus();
  readonly engine: AttunementEngine;
  readonly resolver = new ReactionResolver((e) => this.bus.emit('reaction:triggered', e));
  private lastElement: SaptarasaElementId;

  constructor(
    private player: Player,
    private fx: FX,
    private audio: SFX,
  ) {
    const initial = toSaptarasa(player.element);
    this.engine = new AttunementEngine(initial, undefined, {}, this.bus);
    this.lastElement = initial;
  }

  /** Sinkronkan ulang elemen engine saat save dimuat atau permainan baru dimulai. */
  resync(): void {
    const next = toSaptarasa(this.player.element);
    if (this.lastElement !== next) {
      this.engine.switchTo(next);
      this.lastElement = next;
    }
    this.engine.setNow(this.player.gameTime);
  }

  update(dt: number): void {
    const next = toSaptarasa(this.player.element);
    if (this.lastElement !== null && this.lastElement !== next) {
      this.engine.switchTo(next);
    }
    this.lastElement = next;
    this.engine.setNow(this.player.gameTime);
    this.engine.update(dt);
    this.resolver.tick(dt);
  }

  onSkillCast(): void {
    const el = toSaptarasa(this.player.element);
    const result = this.engine.castSkill(el);
    this.bus.emit('skill:cast', {
      type: 'skill:cast',
      element: el,
      result,
      timestamp: this.player.gameTime,
    });
    if (result.retak) {
      this.fx.ring?.(this.player.pos.clone(), ELEMENT_BY_ID_HEX(el), 1.8);
    }
  }

  onBurstCast(): void {
    const el = toSaptarasa(this.player.element);
    const result = this.engine.castBurst(el);
    this.bus.emit('burst:cast', {
      type: 'burst:cast',
      element: el,
      result,
      timestamp: this.player.gameTime,
    });
  }

  getSnapshot() {
    return this.engine.snapshot();
  }
}

// Minimal hex lookup without importing three-heavy config mapping.
function ELEMENT_BY_ID_HEX(el: SaptarasaElementId): number {
  switch (el) {
    case 'agni':
      return 0xff6b35;
    case 'tirta':
      return 0x3fb6f5;
    case 'vajra':
      return 0xb07cff;
    case 'hima':
      return 0xa8e6ff;
    case 'bayu':
      return 0x5fe0c0;
    case 'bhumi':
      return 0xf2c14e;
    case 'vana':
      return 0x86d14a;
  }
}
