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
  "agni+tirta": { name: "Uap Bara (Wap-Agni)", category: "amplifying", bonus: 90, multiplier: 1.25 },
  "agni+hima": { name: "Kejut Termal (Tapa-Dingin)", category: "amplifying", bonus: 120, multiplier: 1.35 },
  // Transformative
  "agni+vajra": { name: "Ledak Kilat (Agni-Petir)", category: "transformative", bonus: 100, multiplier: 1.0 },
  "tirta+vajra": { name: "Arus Liar (Samber-Banyu)", category: "transformative", bonus: 100, multiplier: 1.0 },
  // Control
  "hima+tirta": { name: "Belenggu Es (Beku-Tirta)", category: "control", bonus: 80, multiplier: 1.0 },
  // Debuff
  "hima+vajra": { name: "Pecah Lintang (Surya-Lintang)", category: "debuff", bonus: 70, multiplier: 1.0 },
  // Swirl (Bayu)
  "agni+bayu": { name: "Angin Gema (Pawana-Gema)", category: "swirl", bonus: 70, multiplier: 1.0 },
  "bayu+tirta": { name: "Angin Gema (Pawana-Gema)", category: "swirl", bonus: 70, multiplier: 1.0 },
  "bayu+vajra": { name: "Angin Gema (Pawana-Gema)", category: "swirl", bonus: 70, multiplier: 1.0 },
  "bayu+hima": { name: "Angin Gema (Pawana-Gema)", category: "swirl", bonus: 70, multiplier: 1.0 },
  // Defensive (Bhumi)
  "agni+bhumi": { name: "Kristal Prasasti (Sila-Raksa)", category: "defensive", bonus: 60, multiplier: 1.0 },
  "bhumi+tirta": { name: "Kristal Prasasti (Sila-Raksa)", category: "defensive", bonus: 60, multiplier: 1.0 },
  "bhumi+vajra": { name: "Kristal Prasasti (Sila-Raksa)", category: "defensive", bonus: 60, multiplier: 1.0 },
  "bhumi+hima": { name: "Kristal Prasasti (Sila-Raksa)", category: "defensive", bonus: 60, multiplier: 1.0 },
  // Catalyst (Vana)
  "tirta+vana": { name: "Tunas Subur", category: "catalyst", bonus: 80, multiplier: 1.0 },
  "vajra+vana": { name: "Sekam Menyala", category: "catalyst", bonus: 80, multiplier: 1.0 },
  "agni+vana": { name: "Sekam Hangus", category: "catalyst", bonus: 90, multiplier: 1.0 },
  "hima+vana": { name: "Embun Beku Rimba", category: "catalyst", bonus: 80, multiplier: 1.0 },
};

const HARMONI_PUNCAK: Record<string, ReactionDef> = {
  "agni+bayu": { name: "Pijar Badai", category: "harmoni-puncak", bonus: 150, multiplier: 1.5, isHarmoniPuncak: true },
  "bayu+bhumi": { name: "Badai Prasasti", category: "harmoni-puncak", bonus: 140, multiplier: 1.4, isHarmoniPuncak: true },
  "vajra+vana": { name: "Rimbun Guntur", category: "harmoni-puncak", bonus: 160, multiplier: 1.6, isHarmoniPuncak: true },
};

function reactionKey(a: SaptarasaElementId, b: SaptarasaElementId): string {
  return [a, b].sort().join('+');
}

export class ReactionResolver {
  private icd = new Map<string, number>();
  private reactedThisFrame = new Set<string>();
  private currentFrame = -1;
  // Reusable result objects to avoid per-call allocation in hot path.
  private reactionResult: ReactionEvent = {
    key: '',
    name: '',
    category: 'amplifying',
    elements: ['agni', 'agni'],
    bonus: 0,
    multiplier: 1,
    timestamp: 0,
  };
  private engineResult: EngineEvent = { type: 'reaction:triggered', timestamp: 0 };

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

    // Reuse pooled objects (zero-allocation hot path).
    const first = aura <= trigger ? aura : trigger;
    const second = aura <= trigger ? trigger : aura;
    const r = this.reactionResult;
    r.key = key;
    r.name = def.name;
    r.category = def.category;
    r.elements[0] = first;
    r.elements[1] = second;
    r.bonus = def.bonus;
    r.multiplier = def.multiplier * (options.retakMultiplier ?? 1.0);
    r.targetId = targetId;
    r.timestamp = options.timestamp;
    r.isHarmoniPuncak = def.isHarmoniPuncak;

    const e = this.engineResult;
    e.type = 'reaction:triggered';
    e.element = trigger;
    e.reaction = r;
    e.timestamp = options.timestamp;
    this.emit?.(e);

    return r;
  }

  clear(): void {
    this.icd.clear();
    this.reactedThisFrame.clear();
  }
}
