import type {
  ElementModule,
  ElementRuntimeState,
  ElementCastContext,
  SkillCastResult,
  BurstCastResult,
} from '../types';

export const bayuModule: ElementModule = {
  id: 'bayu',
  name: 'Bayu',
  skillE(state: ElementRuntimeState, _ctx: ElementCastContext): SkillCastResult {
    state.extras.pusaran = (state.extras.pusaran ?? 0) + 1;
    state.stacks = Math.min(7, state.stacks + 1);
    return {
      ok: true,
      element: 'bayu',
      skillName: 'Dorongan Angin',
      energyDelta: 0,
      cooldown: 6,
      effects: ['pusaran+1'],
    };
  },
  burstQ(state: ElementRuntimeState, _ctx: ElementCastContext): BurstCastResult {
    state.extras.mataBadai = 1;
    state.stacks = 0;
    return {
      ok: true,
      element: 'bayu',
      burstName: 'Mata Badai',
      energyDelta: 0,
      cooldown: 8,
      effects: ['absorb-element'],
    };
  },
};
