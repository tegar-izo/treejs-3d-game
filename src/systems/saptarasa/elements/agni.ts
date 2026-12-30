import type {
  ElementModule,
  ElementRuntimeState,
  ElementCastContext,
  SkillCastResult,
  BurstCastResult,
} from '../types';

export const agniModule: ElementModule = {
  id: 'agni',
  name: 'Agni',
  skillE(state: ElementRuntimeState, _ctx: ElementCastContext): SkillCastResult {
    state.stacks = Math.min(7, state.stacks + 1);
    state.extras.bara = Math.min(7, (state.extras.bara ?? 0) + 1);
    return {
      ok: true,
      element: 'agni',
      skillName: 'Tebasan Bara',
      energyDelta: 0,
      cooldown: 6,
      effects: ['bara+1'],
    };
  },
  burstQ(state: ElementRuntimeState, _ctx: ElementCastContext): BurstCastResult {
    const consumed = state.stacks;
    state.stacks = 0;
    state.extras.bara = 0;
    return {
      ok: true,
      element: 'agni',
      burstName: 'Vonis Surya',
      energyDelta: 0,
      cooldown: 8,
      effects: [`consumed:${consumed}`],
    };
  },
};
