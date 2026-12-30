import type {
  ElementModule,
  ElementRuntimeState,
  ElementCastContext,
  SkillCastResult,
  BurstCastResult,
} from '../types';

export const tirtaModule: ElementModule = {
  id: 'tirta',
  name: 'Tirta',
  skillE(state: ElementRuntimeState, _ctx: ElementCastContext): SkillCastResult {
    state.stacks = Math.min(7, state.stacks + 1);
    state.extras.tabir = (state.extras.tabir ?? 0) + 1;
    return {
      ok: true,
      element: 'tirta',
      skillName: 'Tetesan Tirta',
      energyDelta: 0,
      cooldown: 6,
      effects: ['tabir+1'],
    };
  },
  burstQ(state: ElementRuntimeState, _ctx: ElementCastContext): BurstCastResult {
    state.extras.tandaPusaran = (state.extras.tandaPusaran ?? 0) + 1;
    state.stacks = 0;
    return {
      ok: true,
      element: 'tirta',
      burstName: 'Samudra Tirta',
      energyDelta: 0,
      cooldown: 8,
      effects: ['vortex-tag'],
    };
  },
};
