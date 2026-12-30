/**
 * Deterministic PRNG: mulberry32.
 * One seed produces a reproducible sequence across tick frames.
 * State is a single 32‑bit int – fully replayable.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Advance once and return a float in [0,1). */
  next(): number {
    const t = this.state += 0x6D2B79F5;
    // The classic mulberry32 mix:
    const t1 = ((t & 0xffff) << 16) | (t >> 16);
    const t2 = t1 ^ (t1 >>> 15);
    const t3 = (t2 + 0x27D00000) | 0;
    const t4 = t3 ^ (t3 >>> 13);
    const t5 = (t4 + 0x2D2CCA5E) | 0;
    const t6 = t5 ^ (t5 >>> 16);
    this.state = t6;
    return (t6 >>> 0) / 0x100000000;
  }

  /** Return a deterministic integer in [0, max). */
  nextInt(max: number): number {
    return Math.floor(this.next() * max);
  }

  /** Create a forked copy that continues from the current point. */
  fork(): SeededRng {
    return new SeededRng(this.state);
  }
}

/** Factory – create a fresh rng from a string seed (used in serialization). */
export function createRng(seed: string | number): SeededRng {
  const num = typeof seed === 'number' ? seed : seed.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return new SeededRng(num);
}
