import type {
  ElementModule,
  ElementRuntimeState,
  ElementCastContext,
  SkillCastResult,
  BurstCastResult,
} from '../types';

export const vanaModule: ElementModule = {
  id: 'vana',
  name: 'Vana',
  skillE(state: ElementRuntimeState, _ctx: ElementCastContext): SkillCastResult {
    state.extras.seeds = (state.extras.seeds ?? 0) + 1;
    state.stacks = Math.min(7, state.stacks + 1);
    return {
      ok: true,
      element: 'vana',
      skillName: 'Mekar Rimba',
      energyDelta: 0,
      cooldown: 7,
      effects: ['seed+1'],
    };
  },
  burstQ(state: ElementRuntimeState, _ctx: ElementCastContext): BurstCastResult {
    const seeds = state.extras.seeds ?? 0;
    if (seeds > 0) {
      state.extras.tier = Math.min(3, (state.extras.tier ?? 0) + 1);
      state.extras.matured = seeds;
      state.extras.seeds = 0;
    }
    state.stacks = 0;
    return {
      ok: true,
      element: 'vana',
      burstName: 'Kanopi Wanua',
      energyDelta: 0,
      cooldown: 9,
      effects: [`matured:${seeds}`],
    };
  },
};
