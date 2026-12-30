export type SaptarasaElementId =
  | 'agni'
  | 'tirta'
  | 'vajra'
  | 'hima'
  | 'bayu'
  | 'bhumi'
  | 'vana';

export type ReactionCategory =
  | 'amplifying'
  | 'transformative'
  | 'control'
  | 'debuff'
  | 'swirl'
  | 'defensive'
  | 'catalyst'
  | 'harmoni-puncak';

export interface AuraState {
  element: SaptarasaElementId;
  stacks: number;
  duration: number;
  sourceId?: string;
}

export interface ReactionEvent {
  key: string;
  name: string;
  category: ReactionCategory;
  elements: [SaptarasaElementId, SaptarasaElementId];
  bonus: number;
  multiplier: number;
  targetId?: string;
  timestamp: number;
  isHarmoniPuncak?: boolean;
}

export interface SkillCastResult {
  ok: boolean;
  element: SaptarasaElementId;
  skillName: string;
  energyDelta: number;
  cooldown: number;
  effects: string[];
  retak?: boolean;
  multiplier?: number;
}

export interface BurstCastResult {
  ok: boolean;
  element: SaptarasaElementId;
  burstName: string;
  energyDelta: number;
  cooldown: number;
  effects: string[];
}

export type EngineEventType =
  | 'shard:changed'
  | 'gema:started'
  | 'retak:started'
  | 'switch:changed'
  | 'skill:cast'
  | 'burst:cast'
  | 'reaction:triggered';

export interface EngineEvent {
  type: EngineEventType;
  element?: SaptarasaElementId;
  from?: SaptarasaElementId;
  to?: SaptarasaElementId;
  shards?: Record<SaptarasaElementId, number>;
  duration?: number;
  multiplier?: number;
  result?: SkillCastResult | BurstCastResult;
  reaction?: ReactionEvent;
  timestamp: number;
}

export interface EnginePorts {
  now?: () => number;
  emit?: (event: EngineEvent) => void;
  requestVfx?: (kind: string, payload: Record<string, number | string>) => void;
  requestAudio?: (kind: string, payload?: Record<string, number | string>) => void;
}

export interface ElementRuntimeState {
  stacks: number;
  gauge: number;
  timer: number;
  extras: Record<string, number>;
}

export interface ElementCastContext {
  now: number;
  energy: number;
}

export interface ElementModule {
  id: SaptarasaElementId;
  name: string;
  skillE(state: ElementRuntimeState, ctx: ElementCastContext): SkillCastResult;
  burstQ(state: ElementRuntimeState, ctx: ElementCastContext): BurstCastResult;
}

export interface AttunementSnapshot {
  activeElement: SaptarasaElementId;
  shards: Record<SaptarasaElementId, number>;
  switchCd: number;
  gemaT: number;
  retakT: number;
  lastBurstElement: SaptarasaElementId | null;
  lastBurstTime: number;
}
