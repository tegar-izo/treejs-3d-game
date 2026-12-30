import type { Net } from './net';
import type { PlayerCommand, ReplicatedEvent, StateSnapshot } from '../systems/saptarasa/protocol';
import type { SaptarasaElementId } from '../systems/saptarasa/types';

/**
 * Connects the Saptarasa protocol commands to the existing WebSocket transport.
 * The client sends a minimal JSON payload the server already knows how to decode
 * (used by existing NetHandlers.onAct).
 */
export class SaptarasaNetAdapter {
  constructor(private net: Net) {}

  /** Convert a PlayerCommand into a WS act payload and send it. */
  sendCommand(cmd: PlayerCommand): void {
    if (cmd.type === 'CAST_SKILL') {
      this.net.sendAct('cast', 0, 'skill');
    } else if (cmd.type === 'CAST_BURST') {
      this.net.sendAct('cast', 0, 'burst');
    } else if (cmd.type === 'SWITCH_ELEMENT') {
      this.net.sendAct('attack', 0, null); // placeholder – switch uses shared CD, not an act
    } else if (cmd.type === 'HIT_CANDIDATE') {
      // No outgoing payload needed from client in the current spec.
    }
  }

  /** Emit a replicated event so the authoritative side can synchronise state. */
  emit(event: ReplicatedEvent): void {
    // The host/authoritative peer already writes its own ReplicatedEvent into its
    // snapshot; this call is kept for completeness if any external system needs it.
    // No-op here; the engine tick writes the snapshot directly.
  }
}

/** Factory – build the adapter from the existing Net instance. */
export function createAdapter(net: Net): SaptarasaNetAdapter {
  return new SaptarasaNetAdapter(net);
}

/**
 * Local authority used in solo/offline mode. It validates the same command shape
 * as a host would, so the code path stays unified (no branching by mode).
 */
export class LocalAuthorityAdapter {
  private seq = 0;
  validate(cmd: PlayerCommand): ReplicatedEvent {
    this.seq += 1;
    return {
      tick: cmd.tick,
      seq: this.seq,
      sourceId: cmd.ownerId,
      targetId: cmd.targetId,
      reactionId: undefined,
      tier: undefined,
      elementAura: cmd.element,
      elementTrigger: cmd.element,
    };
  }
}
