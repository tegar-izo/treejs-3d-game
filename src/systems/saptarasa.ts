import { CONFIG, type ElementId } from '../core/config';

export type ReactionCategory =
  | 'amplifying'
  | 'transformative'
  | 'control'
  | 'debuff'
  | 'swirl'
  | 'defensive'
  | 'catalyst';

export interface ReactionDef {
  name: string;
  key: string;
  category: ReactionCategory;
  bonus: number;
  multiplier: number;
}

// Pasangan reaksi Saptarasa. Kunci = dua elemen diurutkan.
const REACTIONS: Record<string, ReactionDef> = {
  'hydro+pyro': { name: 'Uap Bara (Wap-Agni)', key: 'hydro+pyro', category: 'amplifying', bonus: 90, multiplier: 1.25 },
  'cryo+pyro': { name: 'Kejut Termal (Tapa-Dingin)', key: 'cryo+pyro', category: 'amplifying', bonus: 120, multiplier: 1.35 },
  'electro+pyro': { name: 'Ledak Kilat (Agni-Petir)', key: 'electro+pyro', category: 'transformative', bonus: 100, multiplier: 1.0 },
  'electro+hydro': { name: 'Arus Liar (Samber-Banyu)', key: 'electro+hydro', category: 'transformative', bonus: 100, multiplier: 1.0 },
  'cryo+hydro': { name: 'Belenggu Es (Beku-Tirta)', key: 'cryo+hydro', category: 'control', bonus: 80, multiplier: 1.0 },
  'cryo+electro': { name: 'Pecah Lintang (Surya-Lintang)', key: 'cryo+electro', category: 'debuff', bonus: 70, multiplier: 1.0 },
  // Bayu (anemo) swirl
  'anemo+pyro': { name: 'Angin Gema (Pawana-Gema)', key: 'anemo+pyro', category: 'swirl', bonus: 70, multiplier: 1.0 },
  'anemo+hydro': { name: 'Angin Gema (Pawana-Gema)', key: 'anemo+hydro', category: 'swirl', bonus: 70, multiplier: 1.0 },
  'anemo+electro': { name: 'Angin Gema (Pawana-Gema)', key: 'anemo+electro', category: 'swirl', bonus: 70, multiplier: 1.0 },
  'anemo+cryo': { name: 'Angin Gema (Pawana-Gema)', key: 'anemo+cryo', category: 'swirl', bonus: 70, multiplier: 1.0 },
  // Bhumi (geo) defensive
  'geo+pyro': { name: 'Kristal Prasasti (Sila-Raksa)', key: 'geo+pyro', category: 'defensive', bonus: 60, multiplier: 1.0 },
  'geo+hydro': { name: 'Kristal Prasasti (Sila-Raksa)', key: 'geo+hydro', category: 'defensive', bonus: 60, multiplier: 1.0 },
  'geo+electro': { name: 'Kristal Prasasti (Sila-Raksa)', key: 'geo+electro', category: 'defensive', bonus: 60, multiplier: 1.0 },
  'geo+cryo': { name: 'Kristal Prasasti (Sila-Raksa)', key: 'geo+cryo', category: 'defensive', bonus: 60, multiplier: 1.0 },
  // Vana (dendro) catalyst
  'dendro+hydro': { name: 'Tunas Subur', key: 'dendro+hydro', category: 'catalyst', bonus: 80, multiplier: 1.0 },
  'dendro+electro': { name: 'Sekam Menyala', key: 'dendro+electro', category: 'catalyst', bonus: 80, multiplier: 1.0 },
  'dendro+pyro': { name: 'Sekam Hangus', key: 'dendro+pyro', category: 'catalyst', bonus: 90, multiplier: 1.0 },
  'dendro+cryo': { name: 'Embun Beku Rimba', key: 'dendro+cryo', category: 'catalyst', bonus: 80, multiplier: 1.0 },
};

export function reactionKey(a: ElementId, b: ElementId): string {
  return [a, b].sort().join('+');
}

export function resolveReaction(a: ElementId, b: ElementId): ReactionDef | null {
  return REACTIONS[reactionKey(a, b)] ?? null;
}

export interface AttunementSnapshot {
  shards: Record<ElementId, number>;
  gemaSelarasT: number;
  retakT: number;
  lastBurstElement: ElementId | null;
  lastBurstTime: number;
}

export class SaptarasaAttunement {
  private shards: Record<ElementId, number>;
  private gemaSelarasT = 0;
  private lastBurstElement: ElementId | null = null;
  private lastBurstTime = -Infinity;
  private retakT = 0;
  private retakElement: ElementId | null = null;
  private now = 0;

  constructor(elements: ElementId[]) {
    this.shards = Object.fromEntries(elements.map((e) => [e, 0])) as Record<ElementId, number>;
  }

  setNow(t: number): void {
    this.now = t;
  }

  update(dt: number): void {
    if (this.gemaSelarasT > 0) this.gemaSelarasT = Math.max(0, this.gemaSelarasT - dt);
    if (this.retakT > 0) this.retakT = Math.max(0, this.retakT - dt);
  }

  onSwitch(prev: ElementId, next: ElementId): void {
    if (prev === next) return;
    this.gemaSelarasT = CONFIG.gemaSelarasDur;
  }

  onSkill(el: ElementId): { retak: boolean; multiplier: number } {
    this.shards[el] = Math.min(5, (this.shards[el] ?? 0) + 1);
    const window = CONFIG.retakHarmoniWindow;
    const retak =
      this.lastBurstElement !== null &&
      this.lastBurstElement !== el &&
      this.now - this.lastBurstTime <= window;
    if (retak) {
      this.retakT = 1.5;
      this.retakElement = el;
      this.lastBurstElement = null;
      return { retak: true, multiplier: CONFIG.retakMultiplier };
    }
    return { retak: false, multiplier: 1.0 };
  }

  onBurst(el: ElementId): void {
    this.shards[el] = Math.min(5, (this.shards[el] ?? 0) + 1);
    this.lastBurstElement = el;
    this.lastBurstTime = this.now;
  }

  gemaActive(): boolean {
    return this.gemaSelarasT > 0;
  }

  retakActive(): boolean {
    return this.retakT > 0;
  }

  retakMultiplier(): number {
    return this.retakT > 0 ? CONFIG.retakMultiplier : 1.0;
  }

  snapshot(): AttunementSnapshot {
    return {
      shards: { ...this.shards },
      gemaSelarasT: this.gemaSelarasT,
      retakT: this.retakT,
      lastBurstElement: this.lastBurstElement,
      lastBurstTime: this.lastBurstTime,
    };
  }
}
