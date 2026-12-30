import type {
  ElementModule,
  ElementRuntimeState,
  ElementCastContext,
  SkillCastResult,
  BurstCastResult,
} from '../types';

export const bhumiModule: ElementModule = {
  id: 'bhumi',
  name: 'Bhumi',
  skillE(state: ElementRuntimeState, _ctx: ElementCastContext): SkillCastResult {
    state.extras.tugu = (state.extras.tugu ?? 0) + 1;
    state.stacks = Math.min(7, state.stacks + 1);
    return {
      ok: true,
      element: 'bhumi',
      skillName: 'Pilar Resonansi',
      energyDelta: 0,
      cooldown: 7,
      effects: ['tugu+1'],
    };
  },
  burstQ(state: ElementRuntimeState, _ctx: ElementCastContext): BurstCastResult {
    state.extras.kubu = 1;
    state.stacks = 0;
    return {
      ok: true,
      element: 'bhumi',
      burstName: 'Kubu Batu',
      energyDelta: 0,
      cooldown: 9,
      effects: ['shield-wall'],
    };
  },
};
