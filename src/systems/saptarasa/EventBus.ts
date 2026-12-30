import type { EngineEvent } from './types';

type Listener<T> = (payload: T) => void;

export class EventBus<TEvents extends Record<string, unknown> = Record<string, EngineEvent>> {
  private listeners = new Map<keyof TEvents, Set<Listener<any>>>();

  on<K extends keyof TEvents>(event: K, listener: Listener<TEvents[K]>): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener as Listener<any>);
    return () => this.off(event, listener);
  }

  off<K extends keyof TEvents>(event: K, listener: Listener<TEvents[K]>): void {
    this.listeners.get(event)?.delete(listener as Listener<any>);
  }

  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(payload);
      } catch {
        // Listener errors must not break the engine tick.
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export type SaptarasaEventMap = {
  'shard:changed': EngineEvent;
  'gema:started': EngineEvent;
  'retak:started': EngineEvent;
  'switch:changed': EngineEvent;
  'skill:cast': EngineEvent;
  'burst:cast': EngineEvent;
  'reaction:triggered': EngineEvent;
};
