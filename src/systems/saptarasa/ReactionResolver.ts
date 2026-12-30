import type {
  SaptarasaElementId,
  ReactionCategory,
  ReactionEvent,
  EngineEvent,
} from './types';

interface ReactionDef {
  name: string;
  category: ReactionCategory;
  bonus: number;
  multiplier: number;
  isHarmoniPuncak?: boolean;
}

const REACTIONS: Record<string, ReactionDef> = {
  // Amplifying
  'tirta+agni': { name: 'Uap Bara (Wap-Agni)', category: 'amplifying', bonus: 90, multiplier: 1.25 },
  'hima+agni': { name: 'Kejut Termal (Tapa-Dingin)', category: 'amplifying', bonus: 120, multiplier: 1.35 },
  // Transformative
  'vajra+agni': { name: 'Ledak Kilat (Agni-Petir)', category: 'transformative', bonus: 100, multiplier: 1.0 },
  'vajra+tirta': { name: 'Arus Liar (Samber-Banyu)', category: 'transformative', bonus: 100, multiplier: 1.0 },
  // Control
  'hima+tirta': { name: 'Belenggu Es (Beku-Tirta)', category: 'control', bonus: 80, multiplier: 1.0 },
  // Debuff
  'hima+vajra': { name: 'Pecah Lintang (Surya-Lintang)', category: 'debuff', bonus: 70, multiplier: 1.0 },
  // Swirl (Bayu)
  'bayu+agni': { name: 'Angin Gema (Pawana-Gema)', category: 'swirl', bonus: 70, multiplier: 1.0 },
  'bayu+tirta': { name: 'Angin Gema (Pawana-Gema)', category: 'swirl', bonus: 70, multiplier: 1.0 },
  'bayu+vajra': { name: 'Angin Gema (Pawana-Gema)', category: 'swirl', bonus: 70, multiplier: 1.0 },
  'bayu+hima': { name: 'Angin Gema (Pawana-Gema)', category: 'swirl', bonus: 70, multiplier: 1.0 },
  // Defensive (Bhumi)
  'bhumi+agni': { name: 'Kristal Prasasti (Sila-Raksa)', category: 'defensive', bonus: 60, multiplier: 1.0 },
  'bhumi+tirta': { name: 'Kristal Prasasti (Sila-Raksa)', category: 'defensive', bonus: 60, multiplier: 1.0 },
  'bhumi+vajra': { name: 'Kristal Prasasti (Sila-Raksa)', category: 'defensive', bonus: 60, multiplier: 1.0 },
  'bhumi+hima': { name: 'Kristal Prasasti (Sila-Raksa)', category: 'defensive', bonus: 60, multiplier: 1.0 },
  // Catalyst (Vana)
  'vana+tirta': { name: 'Tunas Subur', category: 'catalyst', bonus: 80, multiplier: 1.0 },
  'vana+vajra': { name: 'Sekam Menyala', category: 'catalyst', bonus: 80, multiplier: 1.0 },
  'vana+agni': { name: 'Sekam Hangus', category: 'catalyst', bonus: 90, multiplier: 1.0 },
  'vana+hima': { name: 'Embun Beku Rimba', category: 'catalyst', bonus: 80, multiplier: 1.0 },
};

const HARMONI_PUNCAK: Record<string, ReactionDef> = {
  'agni+bayu': { name: 'Pijar Badai', category: 'harmoni-puncak', bonus: 150, multiplier: 1.5, isHarmoniPuncak: true },
  'bayu+bhumi': { name: 'Badai Prasasti', category: 'harmoni-puncak', bonus: 140, multiplier: 1.4, isHarmoniPuncak: true },
  'vana+vajra': { name: 'Rimbun Guntur', category: 'harmoni-puncak', bonus: 160, multiplier: 1.6, isHarmoniPuncak: true },
};

function reactionKey(a: SaptarasaElementId, b: SaptarasaElementId): string {
  return [a, b].sort().join('+');
}

export class ReactionResolver {
  private icd = new Map<string, number>();
  private reactedThisFrame = new Set<string>();
  private currentFrame = -1;

  constructor(private emit?: (event: EngineEvent) => void) {}

  tick(dt: number): void {
    for (const [key, value] of this.icd) {
      const next = value - dt;
      if (next <= 0) this.icd.delete(key);
      else this.icd.set(key, next);
    }
  }

  beginFrame(frameId: number): void {
    if (frameId !== this.currentFrame) {
      this.currentFrame = frameId;
      this.reactedThisFrame.clear();
    }
  }

  private pairKey(a: SaptarasaElementId, b: SaptarasaElementId, targetId?: string): string {
    return `${reactionKey(a, b)}::${targetId ?? 'global'}`;
  }

  canReact(a: SaptarasaElementId, b: SaptarasaElementId, targetId?: string): boolean {
    const key = reactionKey(a, b);
    const targetKey = targetId ?? 'global';
    if (this.icd.has(targetKey) && this.icd.get(targetKey)! > 0) return false;
    const frameKey = this.pairKey(a, b, targetId);
    if (this.reactedThisFrame.has(frameKey)) return false;
    return REACTIONS[key] !== undefined;
  }

  markReacted(a: SaptarasaElementId, b: SaptarasaElementId, targetId?: string): void {
    this.reactedThisFrame.add(this.pairKey(a, b, targetId));
  }

  setIcd(targetId: string | undefined, duration: number): void {
    this.icd.set(targetId ?? 'global', duration);
  }

  resolve(
    aura: SaptarasaElementId,
    trigger: SaptarasaElementId,
    options: { targetId?: string; timestamp: number; retakMultiplier?: number; harmoniPuncak?: boolean },
  ): ReactionEvent | null {
    const key = reactionKey(aura, trigger);
    const harmoni = options.harmoniPuncak ? HARMONI_PUNCAK[key] : undefined;
    const def = harmoni ?? REACTIONS[key];
    if (!def) return null;
    const targetId = options.targetId;
    if (!this.canReact(aura, trigger, targetId)) return null;

    this.markReacted(aura, trigger, targetId);
    this.setIcd(targetId, 1.0);

    const event: ReactionEvent = {
      key,
      name: def.name,
      category: def.category,
      elements: [aura, trigger].sort() as [SaptarasaElementId, SaptarasaElementId],
      bonus: def.bonus,
      multiplier: def.multiplier * (options.retakMultiplier ?? 1.0),
      targetId,
      timestamp: options.timestamp,
      isHarmoniPuncak: def.isHarmoniPuncak,
    };

    const engineEvent: EngineEvent = {
      type: 'reaction:triggered',
      element: trigger,
      reaction: event,
      timestamp: options.timestamp,
    };
    this.emit?.(engineEvent);

    return event;
  }

  clear(): void {
    this.icd.clear();
    this.reactedThisFrame.clear();
  }
}
