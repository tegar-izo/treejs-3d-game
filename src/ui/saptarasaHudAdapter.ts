import type { AttunementEngine } from '../systems/saptarasa/AttunementEngine';
import type { ReactionEvent, EngineEvent } from '../systems/saptarasa/types';

export class SaptarasaHudAdapter {
  private offHandlers: Array<() => void> = [];
  private lastReaction: ReactionEvent | null = null;

  constructor(private engine: AttunementEngine) {}

  attach(): void {
    const bus = this.engine.getEventBus();
    this.offHandlers.push(
      bus.on('reaction:triggered', (ev: EngineEvent) => {
        this.lastReaction = (ev.reaction as ReactionEvent) ?? null;
      }),
    );
  }

  detach(): void {
    for (const off of this.offHandlers) off();
    this.offHandlers = [];
  }

  getLastReaction(): ReactionEvent | null {
    return this.lastReaction;
  }
}
