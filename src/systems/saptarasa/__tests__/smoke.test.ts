import { AttunementEngine } from '../AttunementEngine';
import { ReactionResolver } from '../ReactionResolver';
import { SeededRng, createRng } from '../SeededRng';
import { vanaModule } from '../elements/vana';
import type { ElementRuntimeState } from '../types';

export function runSaptarasaSmoke(): string[] {
  const results: string[] = [];

  // Uap Bara
  const resolver = new ReactionResolver();
  const rx = resolver.resolve('tirta', 'agni', { timestamp: 1.0 });
  if (!rx || rx.name !== 'Uap Bara (Wap-Agni)') throw new Error('Uap Bara failed');
  results.push('Uap Bara OK');

  // Anti double-dip per frame
  resolver.beginFrame(1);
  const first = resolver.resolve('tirta', 'agni', { targetId: 'e1', timestamp: 2.0 });
  const second = resolver.resolve('tirta', 'agni', { targetId: 'e1', timestamp: 2.0 });
  if (!first || second !== null) throw new Error('anti-double-dip failed');
  results.push('anti-double-dip OK');

  // Retak Harmoni
  const engine = new AttunementEngine('agni');
  engine.setNow(0);
  engine.castBurst('agni');
  engine.setNow(1.0);
  const skill = engine.castSkill('tirta');
  if (!skill.retak) throw new Error('Retak Harmoni failed');
  results.push('Retak Harmoni OK');

  // Overcap Agni
  const e2 = new AttunementEngine('agni');
  e2.setNow(0);
  for (let i = 0; i < 8; i++) e2.castSkill('agni');
  const snap = e2.snapshot();
  if (snap.shards.agni !== 7) throw new Error('overcap Agni failed');
  results.push('overcap Agni OK');

  // Matriks Benih Vana
  const state: ElementRuntimeState = { stacks: 0, gauge: 0, timer: 0, extras: {} };
  vanaModule.skillE(state, { now: 0, energy: 0 });
  vanaModule.skillE(state, { now: 0, energy: 0 });
  vanaModule.skillE(state, { now: 0, energy: 0 });
  vanaModule.burstQ(state, { now: 0, energy: 0 });
  if ((state.extras.tier ?? 0) < 1) throw new Error('Matriks Benih failed');
  results.push('Matriks Benih OK');

  // Seeded RNG determinism
  const a = createRng(42);
  const b = createRng(42);
  for (let i = 0; i < 5; i++) {
    if (a.next() !== b.next()) throw new Error('seeded rng failed');
  }
  results.push('seeded rng OK');

  // Harmoni Puncak
  const r2 = new ReactionResolver();
  const hp = r2.resolve('agni', 'bayu', { timestamp: 3.0, harmoniPuncak: true });
  if (!hp || hp.name !== 'Pijar Badai') throw new Error('Harmoni Puncak failed');
  results.push('Harmoni Puncak OK');

  return results;
}
