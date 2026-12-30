import type { SaptarasaElementId } from './types';

export type Tick = number;
export type EntityId = number;
export type OwnerId = number;

export type PlayerCommandType =
  | 'SWITCH_ELEMENT'
  | 'CAST_SKILL'
  | 'CAST_BURST'
  | 'HIT_CANDIDATE';

export interface PlayerCommand {
  type: PlayerCommandType;
  clientSeq: number;
  tick: Tick;
  ownerId: OwnerId;
  element?: SaptarasaElementId;
  targetId?: EntityId;
  payload?: Record<string, number | string>;
}

export interface ReplicatedEvent {
  tick: Tick;
  seq: number;
  sourceId: OwnerId;
  targetId?: EntityId;
  reactionId?: string;
  tier?: number;
  elementAura?: SaptarasaElementId;
  elementTrigger?: SaptarasaElementId;
}

export interface ConstructState {
  entityId: EntityId;
  ownerId: OwnerId;
  tier: number;
  expiresAtTick: Tick;
}

export interface SeedState {
  entityId: EntityId;
  ownerId: OwnerId;
  tier: number;
  expiresAtTick: Tick;
}

export interface StateSnapshot {
  tick: Tick;
  shards?: Record<SaptarasaElementId, number>;
  constructs?: ConstructState[];
  seeds?: SeedState[];
}
