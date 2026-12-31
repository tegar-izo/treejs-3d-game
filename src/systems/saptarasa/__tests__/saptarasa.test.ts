import { describe, it, expect } from 'vitest';
import { runSaptarasaSmoke } from './smoke.test';
import { AttunementEngine } from '../AttunementEngine';
import { ReactionResolver } from '../ReactionResolver';

describe('Saptarasa Engine', () => {
  it('passes smoke test suite', () => {
    const results = runSaptarasaSmoke();
    expect(results.length).toBeGreaterThanOrEqual(3);
    expect(results).toContain('Uap Bara OK');
    expect(results).toContain('anti-double-dip OK');
    expect(results).toContain('Retak Harmoni OK');
  });

  it('initializes AttunementEngine with requested element', () => {
    const engine = new AttunementEngine('agni');
    expect(engine.snapshot().activeElement).toBe('agni');
  });

  it('resolves elemental reaction and enforces per-frame anti-double-dip', () => {
    const resolver = new ReactionResolver();
    resolver.beginFrame(10);
    const first = resolver.resolve('tirta', 'agni', { targetId: 'boss-1', timestamp: 1.0 });
    const dup = resolver.resolve('tirta', 'agni', { targetId: 'boss-1', timestamp: 1.0 });
    expect(first).not.toBeNull();
    expect(dup).toBeNull();
  });
});
