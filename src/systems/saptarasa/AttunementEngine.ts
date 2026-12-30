import type {
  SaptarasaElementId,
  AttunementSnapshot,
  EngineEvent,
  EnginePorts,
  SkillCastResult,
  BurstCastResult,
} from './types';
import { EventBus } from './EventBus';
import { SeededRng } from './SeededRng';

const SHARED_SWITCH_CD = 1.8;
const GEMA_SELARAS_DUR = 0.6;
const RETAK_WINDOW = 4.0;
const RETAK_EFFECT_DUR = 1.5;
const RETAK_MULTIPLIER = 1.35;
const SHARD_CAP = 7;

export class AttunementEngine {
  private activeElement: SaptarasaElementId;
  private shards: Record<SaptarasaElementId, number>;
  private switchCd = 0;
  private gemaT = 0;
  private retakT = 0;
  private retakMultiplier = 1.0;
  private lastBurstElement: SaptarasaElementId | null = null;
  private lastBurstTime = -Infinity;
  private now = 0;
  private rngSeed = 0;
  private rng: SeededRng | null = null;
  private readonly bus: EventBus;
  private readonly ports: EnginePorts;

  constructor(
    initialElement: SaptarasaElementId = 'bayu',
    elements: SaptarasaElementId[] = [
      'agni',
      'tirta',
      'vajra',
      'hima',
      'bayu',
      'bhumi',
      'vana',
    ],
    ports: EnginePorts = {},
    bus?: EventBus,
  ) {
    this.activeElement = initialElement;
    this.shards = Object.fromEntries(elements.map((e) => [e, 0])) as Record<
      SaptarasaElementId,
      number
    >;
    this.ports = ports;
    this.bus = bus ?? new EventBus();
  }

  setNow(t: number): void {
    this.now = t;
    if (this.ports.now) this.ports.now();
  }

  update(dt: number): void {
    this.step(dt);
  }

  /** Deterministic tick entry point (alias of update). */
  step(dt: number, rngSeed?: number): void {
    if (rngSeed !== undefined && rngSeed !== this.rngSeed) {
      this.rngSeed = rngSeed;
      this.rng = new SeededRng(rngSeed);
    }
    if (this.switchCd > 0) this.switchCd = Math.max(0, this.switchCd - dt);
    if (this.gemaT > 0) this.gemaT = Math.max(0, this.gemaT - dt);
    if (this.retakT > 0) {
      this.retakT = Math.max(0, this.retakT - dt);
      if (this.retakT <= 0) this.retakMultiplier = 1.0;
    }
  }

  tick(dt: number, rngSeed?: number): void {
    this.step(dt, rngSeed);
  }

  getEventBus(): EventBus {
    return this.bus;
  }

  getActiveElement(): SaptarasaElementId {
    return this.activeElement;
  }

  switchTo(next: SaptarasaElementId): { ok: boolean; cooldown: number } {
    if (next === this.activeElement) {
      return { ok: false, cooldown: this.switchCd };
    }
    if (this.switchCd > 0) {
      return { ok: false, cooldown: this.switchCd };
    }
    const prev = this.activeElement;
    this.activeElement = next;
    this.switchCd = SHARED_SWITCH_CD;
    this.gemaT = GEMA_SELARAS_DUR;

    const switchEvent: EngineEvent = {
      type: 'switch:changed',
      from: prev,
      to: next,
      duration: this.switchCd,
      timestamp: this.now,
    };
    this.bus.emit('switch:changed', switchEvent);
    this.ports.emit?.(switchEvent);

    const gemaEvent: EngineEvent = {
      type: 'gema:started',
      element: next,
      duration: GEMA_SELARAS_DUR,
      timestamp: this.now,
    };
    this.bus.emit('gema:started', gemaEvent);
    this.ports.emit?.(gemaEvent);
    this.ports.requestVfx?.('gema', { element: next, duration: GEMA_SELARAS_DUR });

    return { ok: true, cooldown: this.switchCd };
  }

  castSkill(element: SaptarasaElementId): SkillCastResult {
    const result: SkillCastResult = {
      ok: true,
      element,
      skillName: `${element}-skill`,
      energyDelta: 0,
      cooldown: 6,
      effects: [],
    };

    this.shards[element] = Math.min(SHARD_CAP, (this.shards[element] ?? 0) + 1);
    result.effects.push('shard+1');

    const retak =
      this.lastBurstElement !== null &&
      this.lastBurstElement !== element &&
      this.now - this.lastBurstTime <= RETAK_WINDOW;

    if (retak) {
      this.retakT = RETAK_EFFECT_DUR;
      this.retakMultiplier = RETAK_MULTIPLIER;
      this.lastBurstElement = null;
      result.retak = true;
      result.multiplier = RETAK_MULTIPLIER;
      result.effects.push('retak-harmoni');

      const retakEvent: EngineEvent = {
        type: 'retak:started',
        element,
        duration: RETAK_EFFECT_DUR,
        multiplier: RETAK_MULTIPLIER,
        timestamp: this.now,
      };
      this.bus.emit('retak:started', retakEvent);
      this.ports.emit?.(retakEvent);
      this.ports.requestVfx?.('retak', { element, duration: RETAK_EFFECT_DUR });
    }

    this.emitShardChange(element);

    const event: EngineEvent = {
      type: 'skill:cast',
      element,
      result,
      timestamp: this.now,
    };
    this.bus.emit('skill:cast', event);
    this.ports.emit?.(event);

    return result;
  }

  castBurst(element: SaptarasaElementId): BurstCastResult {
    const result: BurstCastResult = {
      ok: true,
      element,
      burstName: `${element}-burst`,
      energyDelta: 0,
      cooldown: 8,
      effects: [],
    };

    this.shards[element] = Math.min(SHARD_CAP, (this.shards[element] ?? 0) + 1);
    result.effects.push('shard+1');

    this.lastBurstElement = element;
    this.lastBurstTime = this.now;

    this.emitShardChange(element);

    const event: EngineEvent = {
      type: 'burst:cast',
      element,
      result,
      timestamp: this.now,
    };
    this.bus.emit('burst:cast', event);
    this.ports.emit?.(event);

    return result;
  }

  gemaActive(): boolean {
    return this.gemaT > 0;
  }

  retakActive(): boolean {
    return this.retakT > 0;
  }

  retakMultiplierValue(): number {
    return this.retakT > 0 ? this.retakMultiplier : 1.0;
  }

  snapshot(): AttunementSnapshot {
    return {
      activeElement: this.activeElement,
      shards: { ...this.shards },
      switchCd: this.switchCd,
      gemaT: this.gemaT,
      retakT: this.retakT,
      lastBurstElement: this.lastBurstElement,
      lastBurstTime: this.lastBurstTime,
    };
  }

  private emitShardChange(element: SaptarasaElementId): void {
    const event: EngineEvent = {
      type: 'shard:changed',
      element,
      shards: { ...this.shards },
      timestamp: this.now,
    };
    this.bus.emit('shard:changed', event);
    this.ports.emit?.(event);
  }
}
