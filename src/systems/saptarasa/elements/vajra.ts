import type {
  ElementModule,
  ElementRuntimeState,
  ElementCastContext,
  SkillCastResult,
  BurstCastResult,
} from '../types';

export const vajraModule: ElementModule = {
  id: 'vajra',
  name: 'Vajra',
  skillE(state: ElementRuntimeState, _ctx: ElementCastContext): SkillCastResult {
    state.extras.nodes = Math.min(3, (state.extras.nodes ?? 0) + 1);
    state.stacks = Math.min(7, state.stacks + 1);
    return {
      ok: true,
      element: 'vajra',
      skillName: 'Simpul Kilat',
      energyDelta: 0,
      cooldown: 6,
      effects: ['node+1'],
    };
  },
  burstQ(state: ElementRuntimeState, _ctx: ElementCastContext): BurstCastResult {
    state.extras.cage = 1;
    state.stacks = 0;
    return {
      ok: true,
      element: 'vajra',
      burstName: 'Sangkar Guntur',
      energyDelta: 0,
      cooldown: 8,
      effects: ['cage'],
    };
  },
};
