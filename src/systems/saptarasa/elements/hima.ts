import type {
  ElementModule,
  ElementRuntimeState,
  ElementCastContext,
  SkillCastResult,
  BurstCastResult,
} from '../types';

export const himaModule: ElementModule = {
  id: 'hima',
  name: 'Hima',
  skillE(state: ElementRuntimeState, _ctx: ElementCastContext): SkillCastResult {
    state.extras.rapuh = Math.min(3, (state.extras.rapuh ?? 0) + 1);
    state.stacks = Math.min(7, state.stacks + 1);
    return {
      ok: true,
      element: 'hima',
      skillName: 'Tombak Beku',
      energyDelta: 0,
      cooldown: 6,
      effects: ['rapuh+1'],
    };
  },
  burstQ(state: ElementRuntimeState, _ctx: ElementCastContext): BurstCastResult {
    state.extras.ranah = 1;
    state.stacks = 0;
    return {
      ok: true,
      element: 'hima',
      burstName: 'Ranah Ibnu Es',
      energyDelta: 0,
      cooldown: 8,
      effects: ['domain'],
    };
  },
};
