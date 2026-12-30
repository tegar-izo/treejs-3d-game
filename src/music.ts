// Mesin musik klasik polifonik adaptif berbasis WebAudio.
// 100% prosedural (tanpa berkas audio eksternal), hangat, dan ringan untuk ponsel.

export type MusicMood = 'day' | 'night' | 'combat';

interface NoteEvent {
  midi: number;
  durSteps: number;
  vel: number;
  voice?: 'piano' | 'string';
}

interface BarHarmony {
  bass: number;
  pad: number[];
  arp: number[];
  timpani?: number;
}

interface MoodScore {
  bpm: number;
  stepsPerBar: number;
  bars: BarHarmony[];
  melody: Record<number, NoteEvent>;
  counter?: Record<number, NoteEvent>;
  staccatoBass?: boolean;
  ostinato?: number[][];
}

// Konversi MIDI -> frekuensi (Hz)
function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Clamp aman untuk nilai 0..1
function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Transisi AudioParam halus tanpa klik/pop di semua browser
function rampParam(param: AudioParam, target: number, now: number, dur: number): void {
  const safeTarget = Math.max(0.0001, target);
  const p = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
  if (typeof p.cancelAndHoldAtTime === 'function') {
    p.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues(now);
    param.setValueAtTime(Math.max(0.0001, param.value), now);
  }
  param.linearRampToValueAtTime(safeTarget, now + Math.max(0.015, dur));
}

// ============================================================================
// KOMPOSISI 3 TEMA KLASIK (8 BAR MASING-MASING)
// ============================================================================

// Konstanta MIDI agar partitur mudah dibaca & akurat secara harmonis
const D2 = 38, E2 = 40, F2 = 41, Fs2 = 42, G2 = 43, A2 = 45, Bb2 = 46, B2 = 47;
const C3 = 48, Cs3 = 49, D3 = 50, E3 = 52, F3 = 53, Fs3 = 54, G3 = 55, A3 = 57, Bb3 = 58, B3 = 59;
const C4 = 60, Cs4 = 61, D4 = 62, Ds4 = 63, E4 = 64, F4 = 65, Fs4 = 66, G4 = 67, A4 = 69, Bb4 = 70, B4 = 71;
const C5 = 72, Cs5 = 73, D5 = 74, Ds5 = 75, E5 = 76, F5 = 77, Fs5 = 78, G5 = 79, A5 = 81, Bb5 = 82, B5 = 83;

/**
 * 1. SIANG — Pastoral Waltz (3/4, G Major, 96 BPM, 8 bar = 48 langkah seperdelapan)
 * Nuansa padang angin Eropa / Mondstadt: harpa waltz mengalir, piano lirikal, cello hangat.
 */
const DAY_SCORE: MoodScore = {
  bpm: 96,
  stepsPerBar: 6, // 3/4 dalam not seperdelapan
  bars: [
    // Bar 0: G major
    { bass: G2, pad: [B3, D4], arp: [G3, B3, D4, G4, D4, B3] },
    // Bar 1: D/F#
    { bass: Fs2, pad: [A3, D4], arp: [A3, D4, Fs4, A4, Fs4, D4] },
    // Bar 2: Em7
    { bass: E2, pad: [G3, B3], arp: [G3, B3, E4, G4, E4, B3] },
    // Bar 3: Bm7
    { bass: B2, pad: [D4, Fs4], arp: [Fs3, B3, D4, Fs4, D4, B3] },
    // Bar 4: Cmaj7
    { bass: C3, pad: [E4, G4], arp: [G3, C4, E4, B4, E4, C4] },
    // Bar 5: G/B
    { bass: B2, pad: [D4, G4], arp: [G3, B3, D4, G4, D4, B3] },
    // Bar 6: Am7
    { bass: A2, pad: [C4, E4], arp: [E3, A3, C4, E4, C4, A3] },
    // Bar 7: D7
    { bass: D3, pad: [C4, Fs4], arp: [A3, D4, Fs4, C5, Fs4, D4] },
  ],
  melody: {
    // Bar 0 (0..5): B4 (q) - D5 (8th) - G5 (dotted q)
    0: { midi: B4, durSteps: 2.2, vel: 0.52 },
    2: { midi: D5, durSteps: 1.2, vel: 0.46 },
    3: { midi: G5, durSteps: 3.2, vel: 0.58 },
    // Bar 1 (6..11): F#5 (q) - E5 (8th) - D5 (q) - A4 (8th)
    6: { midi: Fs5, durSteps: 2.0, vel: 0.52 },
    8: { midi: E5, durSteps: 1.2, vel: 0.45 },
    9: { midi: D5, durSteps: 2.0, vel: 0.48 },
    11: { midi: A4, durSteps: 1.2, vel: 0.40 },
    // Bar 2 (12..17): B4 (q) - G4 (8th) - E5 (q) - D5 (8th)
    12: { midi: B4, durSteps: 2.0, vel: 0.50 },
    14: { midi: G4, durSteps: 1.2, vel: 0.42 },
    15: { midi: E5, durSteps: 2.0, vel: 0.55 },
    17: { midi: D5, durSteps: 1.2, vel: 0.46 },
    // Bar 3 (18..23): D5 (h) - B4 (q)
    18: { midi: D5, durSteps: 4.0, vel: 0.50 },
    22: { midi: B4, durSteps: 2.0, vel: 0.44 },
    // Bar 4 (24..29): C5 (q) - E5 (8th) - G5 (q) - F#5 (8th)
    24: { midi: C5, durSteps: 2.0, vel: 0.52 },
    26: { midi: E5, durSteps: 1.2, vel: 0.48 },
    27: { midi: G5, durSteps: 2.2, vel: 0.58 },
    29: { midi: Fs5, durSteps: 1.2, vel: 0.48 },
    // Bar 5 (30..35): D5 (h) - B4 (q)
    30: { midi: D5, durSteps: 4.0, vel: 0.52 },
    34: { midi: B4, durSteps: 2.0, vel: 0.44 },
    // Bar 6 (36..41): C5 (q) - B4 (8th) - A4 (q) - G4 (8th)
    36: { midi: C5, durSteps: 2.0, vel: 0.48 },
    38: { midi: B4, durSteps: 1.2, vel: 0.43 },
    39: { midi: A4, durSteps: 2.0, vel: 0.46 },
    41: { midi: G4, durSteps: 1.2, vel: 0.40 },
    // Bar 7 (42..47): A4 (h) - F#4 (8th) - A4 (8th)
    42: { midi: A4, durSteps: 3.8, vel: 0.46 },
    46: { midi: Fs4, durSteps: 1.1, vel: 0.38 },
    47: { midi: A4, durSteps: 1.2, vel: 0.42 },
  },
  // Variasi lembut pada siklus pengulangan genap (string/celesta counter-melody)
  counter: {
    3: { midi: B4, durSteps: 3.0, vel: 0.24, voice: 'string' },
    15: { midi: G5, durSteps: 3.0, vel: 0.22, voice: 'string' },
    24: { midi: E5, durSteps: 6.0, vel: 0.24, voice: 'string' },
    30: { midi: G5, durSteps: 4.0, vel: 0.22, voice: 'piano' },
    42: { midi: Fs5, durSteps: 4.0, vel: 0.20, voice: 'piano' },
  },
};

/**
 * 2. MALAM — Moonlight Nocturne (4/4, E Minor, 68 BPM, 8 bar = 64 langkah seperdelapan)
 * Nuansa malam berbintang gaya Chopin/Debussy: arpeggio pelan, piano halus, string rendah hangat.
 */
const NIGHT_SCORE: MoodScore = {
  bpm: 68,
  stepsPerBar: 8, // 4/4 dalam not seperdelapan
  bars: [
    // Bar 0: Em9
    { bass: E2, pad: [B3, Fs4], arp: [E3, B3, E4, Fs4, G4, Fs4, E4, B3] },
    // Bar 1: Cmaj7
    { bass: C3, pad: [G3, B3], arp: [C3, G3, C4, E4, G4, E4, B3, G3] },
    // Bar 2: Am9
    { bass: A2, pad: [E3, B3], arp: [A3, C4, E4, B4, E4, C4, A3, E3] },
    // Bar 3: B7
    { bass: B2, pad: [Fs3, Ds4], arp: [B2, Fs3, A3, Ds4, Fs4, Ds4, A3, Fs3] },
    // Bar 4: Em
    { bass: E2, pad: [G3, B3], arp: [E3, B3, G4, B4, G4, E4, B3, G3] },
    // Bar 5: Gmaj7
    { bass: G2, pad: [B3, Fs4], arp: [G3, D4, G4, B4, Fs4, D4, B3, G3] },
    // Bar 6: Am7 -> F#m7b5
    { bass: A2, pad: [C4, E4], arp: [A3, C4, E4, A4, Fs3, C4, E4, A4] },
    // Bar 7: B7
    { bass: B2, pad: [A3, Ds4], arp: [B2, Fs3, A3, Ds4, Fs4, A4, Fs4, Ds4] },
  ],
  melody: {
    // Bar 0 (0..7): rest - B4 (dotted q) - G4 (8th) - F#4 (q)
    2: { midi: B4, durSteps: 3.2, vel: 0.42 },
    5: { midi: G4, durSteps: 1.3, vel: 0.36 },
    6: { midi: Fs4, durSteps: 2.2, vel: 0.38 },
    // Bar 1 (8..15): G4 (h) - B4 (q) - E5 (q)
    8: { midi: G4, durSteps: 4.0, vel: 0.42 },
    12: { midi: B4, durSteps: 2.2, vel: 0.44 },
    14: { midi: E5, durSteps: 2.4, vel: 0.48 },
    // Bar 2 (16..23): D5 (q) - C5 (8th) - B4 (8th) - A4 (h)
    16: { midi: D5, durSteps: 2.0, vel: 0.46 },
    18: { midi: C5, durSteps: 1.2, vel: 0.41 },
    19: { midi: B4, durSteps: 1.2, vel: 0.39 },
    20: { midi: A4, durSteps: 4.0, vel: 0.42 },
    // Bar 3 (24..31): F#4 (dotted q) - A4 (8th) - B4 (q) - D#5 (q)
    24: { midi: Fs4, durSteps: 3.0, vel: 0.40 },
    27: { midi: A4, durSteps: 1.2, vel: 0.38 },
    28: { midi: B4, durSteps: 2.0, vel: 0.43 },
    30: { midi: Ds5, durSteps: 2.3, vel: 0.46 },
    // Bar 4 (32..39): E5 (h) - B4 (q) - G4 (q)
    32: { midi: E5, durSteps: 4.2, vel: 0.48 },
    36: { midi: B4, durSteps: 2.0, vel: 0.42 },
    38: { midi: G4, durSteps: 2.2, vel: 0.38 },
    // Bar 5 (40..47): F#5 (dotted q) - E5 (8th) - D5 (h)
    40: { midi: Fs5, durSteps: 3.2, vel: 0.46 },
    43: { midi: E5, durSteps: 1.2, vel: 0.42 },
    44: { midi: D5, durSteps: 4.0, vel: 0.43 },
    // Bar 6 (48..55): C5 (q) - B4 (8th) - A4 (8th) - G4 (q) - F#4 (q)
    48: { midi: C5, durSteps: 2.0, vel: 0.44 },
    50: { midi: B4, durSteps: 1.2, vel: 0.39 },
    51: { midi: A4, durSteps: 1.2, vel: 0.38 },
    52: { midi: G4, durSteps: 2.0, vel: 0.38 },
    54: { midi: Fs4, durSteps: 2.0, vel: 0.36 },
    // Bar 7 (56..63): F#4 (h) - D#4 (q) - rest
    56: { midi: Fs4, durSteps: 4.0, vel: 0.38 },
    60: { midi: Ds4, durSteps: 2.5, vel: 0.34 },
  },
  // Kilau celesta/string lembut pada pengulangan berikutnya
  counter: {
    14: { midi: B5, durSteps: 3.0, vel: 0.18, voice: 'piano' },
    32: { midi: G5, durSteps: 4.0, vel: 0.20, voice: 'string' },
    40: { midi: B5, durSteps: 3.0, vel: 0.17, voice: 'piano' },
    56: { midi: B4, durSteps: 4.5, vel: 0.18, voice: 'string' },
  },
};

/**
 * 3. PERTARUNGAN / BOS — Baroque Allegro (4/4, D Minor, 132 BPM, 8 bar = 64 langkah)
 * Nuansa konserto Barok Vivaldi/Bach: ostinato cello staccato energik, motif biola/piano
 * dramatis, dan aksen timpani berwibawa.
 */
const COMBAT_SCORE: MoodScore = {
  bpm: 132,
  stepsPerBar: 8,
  staccatoBass: true,
  bars: [
    // Bar 0: Dm
    { bass: D2, pad: [A3, D4], arp: [D4, F4, A4, D5, A4, F4, D4, A3], timpani: D2 },
    // Bar 1: Dm/C
    { bass: C3, pad: [A3, D4], arp: [C4, F4, A4, D5, A4, F4, C4, A3], timpani: A2 },
    // Bar 2: Bbmaj7
    { bass: Bb2, pad: [F3, Bb3], arp: [Bb3, D4, F4, A4, F4, D4, Bb3, F3], timpani: Bb2 },
    // Bar 3: A7
    { bass: A2, pad: [G3, Cs4], arp: [A3, Cs4, E4, G4, E4, Cs4, A3, E3], timpani: A2 },
    // Bar 4: Gm
    { bass: G2, pad: [G3, Bb3], arp: [G3, Bb3, D4, G4, D4, Bb3, G3, D3], timpani: G2 },
    // Bar 5: Dm/F
    { bass: F2, pad: [A3, D4], arp: [F3, A3, D4, F4, D4, A3, F3, D3], timpani: D2 },
    // Bar 6: Edim7
    { bass: E2, pad: [G3, Bb3], arp: [E3, G3, Bb3, Cs4, Bb3, G3, E3, Bb2], timpani: A2 },
    // Bar 7: A7
    { bass: A2, pad: [E3, Cs4], arp: [A3, Cs4, E4, A4, G4, E4, Cs4, A3], timpani: A2 },
  ],
  // Pola ostinato cello staccato per bar (8 not seperdelapan)
  ostinato: [
    [D3, D3, A2, D3, F3, D3, A2, D3],
    [C3, C3, A2, C3, F3, C3, A2, C3],
    [Bb2, Bb2, F2, Bb2, D3, Bb2, F2, Bb2],
    [A2, A2, E2, A2, Cs3, A2, E2, A2],
    [G2, G2, D3, G2, Bb2, G2, D3, G2],
    [F2, F2, A2, D3, F3, D3, A2, F2],
    [E2, E2, Bb2, E2, G2, E2, Bb2, G2],
    [A2, A2, E2, A2, Cs3, E3, A2, E2],
  ],
  melody: {
    // Bar 0 (0..7): A5 (q) - F5 - E5 - D5 - E5 - F5 - D5
    0: { midi: A5, durSteps: 2.0, vel: 0.62 },
    2: { midi: F5, durSteps: 1.0, vel: 0.54 },
    3: { midi: E5, durSteps: 1.0, vel: 0.52 },
    4: { midi: D5, durSteps: 1.0, vel: 0.58 },
    5: { midi: E5, durSteps: 1.0, vel: 0.52 },
    6: { midi: F5, durSteps: 1.0, vel: 0.55 },
    7: { midi: D5, durSteps: 1.0, vel: 0.50 },
    // Bar 1 (8..15): A5 (q) - G5 - F5 - E5 (q) - D5 (q)
    8: { midi: A5, durSteps: 2.0, vel: 0.60 },
    10: { midi: G5, durSteps: 1.0, vel: 0.54 },
    11: { midi: F5, durSteps: 1.0, vel: 0.52 },
    12: { midi: E5, durSteps: 2.0, vel: 0.56 },
    14: { midi: D5, durSteps: 2.0, vel: 0.52 },
    // Bar 2 (16..23): D5 - F5 - A5 (q) - G5 - F5 - E5 - D5
    16: { midi: D5, durSteps: 1.0, vel: 0.52 },
    17: { midi: F5, durSteps: 1.0, vel: 0.54 },
    18: { midi: A5, durSteps: 2.0, vel: 0.62 },
    20: { midi: G5, durSteps: 1.0, vel: 0.55 },
    21: { midi: F5, durSteps: 1.0, vel: 0.52 },
    22: { midi: E5, durSteps: 1.0, vel: 0.50 },
    23: { midi: D5, durSteps: 1.0, vel: 0.48 },
    // Bar 3 (24..31): C#5 (q) - E5 (q) - A5 (q) - G5 - E5
    24: { midi: Cs5, durSteps: 2.0, vel: 0.58 },
    26: { midi: E5, durSteps: 2.0, vel: 0.56 },
    28: { midi: A5, durSteps: 2.0, vel: 0.64 },
    30: { midi: G5, durSteps: 1.0, vel: 0.54 },
    31: { midi: E5, durSteps: 1.0, vel: 0.52 },
    // Bar 4 (32..39): Bb5 (q) - A5 - G5 - F5 - G5 - A5 - G5
    32: { midi: Bb5, durSteps: 2.0, vel: 0.64 },
    34: { midi: A5, durSteps: 1.0, vel: 0.56 },
    35: { midi: G5, durSteps: 1.0, vel: 0.54 },
    36: { midi: F5, durSteps: 1.0, vel: 0.56 },
    37: { midi: G5, durSteps: 1.0, vel: 0.52 },
    38: { midi: A5, durSteps: 1.0, vel: 0.56 },
    39: { midi: G5, durSteps: 1.0, vel: 0.52 },
    // Bar 5 (40..47): A5 (q) - F5 - D5 - F5 (q) - A5 (q)
    40: { midi: A5, durSteps: 2.0, vel: 0.62 },
    42: { midi: F5, durSteps: 1.0, vel: 0.54 },
    43: { midi: D5, durSteps: 1.0, vel: 0.52 },
    44: { midi: F5, durSteps: 2.0, vel: 0.56 },
    46: { midi: A5, durSteps: 2.0, vel: 0.60 },
    // Bar 6 (48..55): Bb5 (q) - G5 - E5 - G5 (q) - E5 - C#5
    48: { midi: Bb5, durSteps: 2.0, vel: 0.64 },
    50: { midi: G5, durSteps: 1.0, vel: 0.55 },
    51: { midi: E5, durSteps: 1.0, vel: 0.54 },
    52: { midi: G5, durSteps: 2.0, vel: 0.58 },
    54: { midi: E5, durSteps: 1.0, vel: 0.52 },
    55: { midi: Cs5, durSteps: 1.0, vel: 0.54 },
    // Bar 7 (56..63): A5 - G5 - F5 - E5 - D5 - C#5 - E5 (q)
    56: { midi: A5, durSteps: 1.0, vel: 0.62 },
    57: { midi: G5, durSteps: 1.0, vel: 0.56 },
    58: { midi: F5, durSteps: 1.0, vel: 0.54 },
    59: { midi: E5, durSteps: 1.0, vel: 0.52 },
    60: { midi: D5, durSteps: 1.0, vel: 0.56 },
    61: { midi: Cs5, durSteps: 1.0, vel: 0.54 },
    62: { midi: E5, durSteps: 2.0, vel: 0.60 },
  },
  // Aksen biola oktaf rendah untuk ketebalan orkestra
  counter: {
    0: { midi: F4, durSteps: 4.0, vel: 0.30, voice: 'string' },
    8: { midi: A4, durSteps: 4.0, vel: 0.28, voice: 'string' },
    16: { midi: Bb4, durSteps: 4.0, vel: 0.30, voice: 'string' },
    24: { midi: A4, durSteps: 4.0, vel: 0.30, voice: 'string' },
    32: { midi: D5, durSteps: 4.0, vel: 0.32, voice: 'string' },
    40: { midi: D5, durSteps: 4.0, vel: 0.30, voice: 'string' },
    48: { midi: Cs5, durSteps: 4.0, vel: 0.32, voice: 'string' },
    56: { midi: Cs5, durSteps: 4.0, vel: 0.32, voice: 'string' },
  },
};

const SCORES: Record<MusicMood, MoodScore> = {
  day: DAY_SCORE,
  night: NIGHT_SCORE,
  combat: COMBAT_SCORE,
};

const SCHEDULE_INTERVAL_MS = 45;
const LOOKAHEAD_SEC = 0.15;

export class ClassicalMusic {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private moodBuses: Record<MusicMood, GainNode> | null = null;
  private timerId: number | null = null;

  private _mood: MusicMood = 'day';
  private _volume = 0.55;
  private _muted = false;
  private _paused = false;

  private stepIndex = 0;
  private cycleIndex = 0;
  private nextStepTime = 0;

  get muted(): boolean {
    return this._muted;
  }

  get volume(): number {
    return this._volume;
  }

  /**
   * Inisialisasi atau lanjutkan AudioContext (panggil dari gestur pengguna)
   * dan mulai penjadwalan musik klasik.
   */
  start(): void {
    if (!this.ctx) {
      if (!this.initGraph()) return;
    }
    const ctx = this.ctx;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (this.timerId === null) {
      this.nextStepTime = ctx.currentTime + 0.08;
      this.timerId = window.setInterval(() => this.schedulerTick(), SCHEDULE_INTERVAL_MS);
    }
    this.updateMasterGain(0.35);
  }

  /**
   * Beralih halus antar suasana 'day', 'night', dan 'combat' melalui crossfade bus.
   */
  setMood(mood: MusicMood): void {
    if (mood === this._mood) return;
    const prevMood = this._mood;
    this._mood = mood;

    const ctx = this.ctx;
    const buses = this.moodBuses;
    if (!ctx || !buses) {
      this.stepIndex = 0;
      this.cycleIndex = 0;
      return;
    }

    const now = ctx.currentTime;
    const fadeOut = mood === 'combat' ? 0.65 : 1.35;
    const fadeIn = mood === 'combat' ? 0.45 : 1.1;

    // Redupkan bus suasana sebelumnya dengan halus (reverb tetap memudar alami)
    rampParam(buses[prevMood].gain, 0.0001, now, fadeOut);
    // Pastikan bus ketiga juga senyap
    for (const key of ['day', 'night', 'combat'] as const) {
      if (key !== prevMood && key !== mood) {
        rampParam(buses[key].gain, 0.0001, now, 0.4);
      }
    }
    // Naikkan bus suasana baru
    rampParam(buses[mood].gain, 1.0, now, fadeIn);

    // Mulai frasa komposisi baru dengan bersih dari bar 1 ketukan 1
    this.stepIndex = 0;
    this.cycleIndex = 0;
    this.nextStepTime = now + 0.06;
  }

  /** Atur volume musik (0..1, bawaan 0.55). */
  setVolume(vol: number): void {
    this._volume = clamp01(vol);
    this.updateMasterGain(0.08);
  }

  /** Bisukan atau bunyikan kembali musik dengan transisi lembut. */
  setMuted(muted: boolean): void {
    this._muted = Boolean(muted);
    if (!this._muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.updateMasterGain(0.1);
  }

  /** Redupkan musik secara lembut ketika gim dijeda. */
  setPaused(paused: boolean): void {
    this._paused = Boolean(paused);
    if (!this._paused && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.updateMasterGain(0.28);
  }

  // ==========================================================================
  // GRAFIK AUDIO & REVERB RUANG KONSER PROSEDURAL
  // ==========================================================================

  private initGraph(): boolean {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return false;

      const ctx = new Ctor();
      this.ctx = ctx;

      // Filter hangat master (~6200 Hz) agar suara akustik lembut & bebas kasar
      const warmFilter = ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = 6200;
      warmFilter.Q.value = 0.5;

      // Campuran kering (dry) + ruang konser (wet ConvolverNode)
      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.68;

      const convolver = ctx.createConvolver();
      convolver.buffer = this.createConcertHallIR(ctx, 2.2);

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.4;

      // Kompresor lembut mencegah kliping saat akor penuh di speaker ponsel
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      comp.attack.value = 0.015;
      comp.release.value = 0.22;

      const master = ctx.createGain();
      master.gain.value = 0.0001;
      this.masterGain = master;

      // Tiga bus suasana untuk crossfade bebas klik
      const dayBus = ctx.createGain();
      const nightBus = ctx.createGain();
      const combatBus = ctx.createGain();
      dayBus.gain.value = this._mood === 'day' ? 1.0 : 0.0001;
      nightBus.gain.value = this._mood === 'night' ? 1.0 : 0.0001;
      combatBus.gain.value = this._mood === 'combat' ? 1.0 : 0.0001;

      dayBus.connect(warmFilter);
      nightBus.connect(warmFilter);
      combatBus.connect(warmFilter);
      this.moodBuses = { day: dayBus, night: nightBus, combat: combatBus };

      warmFilter.connect(dryGain);
      warmFilter.connect(convolver);
      convolver.connect(wetGain);

      dryGain.connect(comp);
      wetGain.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);

      return true;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      this.moodBuses = null;
      return false;
    }
  }

  /**
   * Membangun impulse response ruang konser stereo (~2.2 detik) dengan
   * pantulan awal halus & redaman frekuensi tinggi progresif (dinding kayu).
   */
  private createConcertHallIR(ctx: AudioContext, durationSec: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * durationSec));
    const buf = ctx.createBuffer(2, len, rate);
    const preDelay = Math.floor(rate * 0.016);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lpState = 0;
      let lpState2 = 0;

      for (let i = 0; i < len; i++) {
        if (i < preDelay) {
          data[i] = 0;
          continue;
        }
        const t = (i - preDelay) / (len - preDelay);
        const env = Math.pow(1 - t, 2.75);
        // Derau putih terfilter progresif: makin akhir ekor reverb makin hangat
        const white = Math.random() * 2 - 1;
        const alpha = 0.24 * (1 - t * 0.65) + 0.05;
        lpState += alpha * (white - lpState);
        lpState2 += (alpha * 0.85) * (lpState - lpState2);
        data[i] = lpState2 * env * 0.68;
      }

      // Pantulan awal lembut untuk ruang stereo alami
      const taps = ch === 0 ? [0.011, 0.023, 0.037] : [0.014, 0.028, 0.043];
      const amps = [0.22, 0.14, 0.09];
      for (let k = 0; k < taps.length; k++) {
        const idx = Math.floor(rate * taps[k]);
        if (idx < len) data[idx] += amps[k] * (ch === 0 ? 1 : -1);
      }
    }
    return buf;
  }

  private targetMasterGain(): number {
    if (this._muted || this._volume <= 0.001) return 0.0001;
    const curved = Math.pow(this._volume, 1.35) * 0.66;
    const duck = this._paused ? 0.28 : 1.0;
    return Math.max(0.0001, curved * duck);
  }

  private updateMasterGain(rampSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    rampParam(this.masterGain.gain, this.targetMasterGain(), this.ctx.currentTime, rampSec);
  }

  // ==========================================================================
  // PENJADWAL LOOKAHEAD (PRESISI TINGGI & AMAN SAAT TAB DI-BACKGROUND)
  // ==========================================================================

  private schedulerTick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.moodBuses) return;

    // Jangan menjadwalkan nada saat AudioContext masih tertunda
    if (ctx.state !== 'running') {
      this.nextStepTime = ctx.currentTime + 0.08;
      return;
    }

    const now = ctx.currentTime;
    // Pulihkan dengan mulus jika tab sempat terhenti atau jam melompat
    if (this.nextStepTime < now - 0.25 || this.nextStepTime > now + 1.5) {
      this.nextStepTime = now + 0.05;
    }

    const score = SCORES[this._mood];
    const stepDur = 60 / score.bpm / 2; // durasi 1 not seperdelapan
    const totalSteps = score.bars.length * score.stepsPerBar;

    while (this.nextStepTime < now + LOOKAHEAD_SEC) {
      if (!this._muted && this._volume > 0.001) {
        this.scheduleStep(this._mood, score, this.stepIndex, this.cycleIndex, this.nextStepTime, stepDur);
      }
      this.nextStepTime += stepDur;
      this.stepIndex++;
      if (this.stepIndex >= totalSteps) {
        this.stepIndex = 0;
        this.cycleIndex++;
      }
    }
  }

  private scheduleStep(
    mood: MusicMood,
    score: MoodScore,
    step: number,
    cycle: number,
    time: number,
    stepDur: number
  ): void {
    const bus = this.moodBuses?.[mood];
    if (!bus) return;

    const barIdx = Math.floor(step / score.stepsPerBar);
    const stepInBar = step % score.stepsPerBar;
    const bar = score.bars[barIdx];
    const barDur = score.stepsPerBar * stepDur;

    // Humanisasi halus agar terasa dimainkan musisi asli
    const jitter = (Math.random() - 0.5) * 0.008;
    const velVar = 0.94 + Math.random() * 0.12;
    const t = time + Math.max(0, jitter);

    // 1. HARPA / LUTE ARPEGGIO
    const arpMidi = bar.arp[stepInBar % bar.arp.length];
    if (arpMidi !== undefined) {
      const isDownbeat = stepInBar === 0;
      const isBeat = stepInBar % 2 === 0;
      let arpVel = mood === 'night' ? 0.21 : mood === 'combat' ? 0.24 : 0.26;
      if (isDownbeat) arpVel *= 1.25;
      else if (isBeat) arpVel *= 1.05;
      const arpDur = mood === 'night' ? stepDur * 4.2 : mood === 'combat' ? stepDur * 1.9 : stepDur * 3.1;
      this.playHarp(bus, arpMidi, t, arpDur, arpVel * velVar);
    }

    // 2. CELLO BASS & CHAMBER STRINGS PAD
    if (score.staccatoBass && score.ostinato) {
      // Tema pertarungan: ostinato cello Barok staccato yang bertenaga
      const bassNote = score.ostinato[barIdx][stepInBar];
      const accent = stepInBar === 0 ? 1.25 : stepInBar === 4 ? 1.12 : 0.88;
      this.playString(bus, bassNote, t, stepDur * 0.78, 0.34 * accent * velVar, true);
      // Lapisan string legato tipis pada ketukan 1 setiap bar
      if (stepInBar === 0) {
        for (let i = 0; i < bar.pad.length; i++) {
          this.playString(bus, bar.pad[i], t, barDur * 0.96, 0.14, false);
        }
      }
    } else if (stepInBar === 0) {
      // Tema siang & malam: bass cello legato hangat
      const bassVel = mood === 'night' ? 0.28 : 0.3;
      this.playString(bus, bar.bass, t, barDur * 0.98, bassVel, false);

      // Lapisan string kamar lembut di bar genap (atau tiap bar di malam hari)
      if (mood === 'night' || barIdx % 2 === 0) {
        const padDur = mood === 'day' ? barDur * 1.85 : barDur * 0.96;
        const padVel = mood === 'night' ? 0.13 : 0.11;
        for (let i = 0; i < bar.pad.length; i++) {
          this.playString(bus, bar.pad[i], t + 0.03, padDur, padVel, false);
        }
      }
    }

    // 3. MELODI UTAMA (GRAND PIANO / CELESTA + LAPISAN BIOLA SAAT PERTARUNGAN)
    const mel = score.melody[step];
    if (mel) {
      const dur = mel.durSteps * stepDur;
      const bright = mood === 'combat' ? 0.72 : mood === 'day' ? 0.54 : 0.34;
      this.playPiano(bus, mel.midi, t, dur, mel.vel * velVar, bright);

      // Saat pertarungan, nada melodi panjang diperkuat string biola agar megah
      if (mood === 'combat' && mel.durSteps >= 2) {
        this.playString(bus, mel.midi, t + 0.01, dur * 0.92, mel.vel * 0.34, true);
      }
    }

    // 4. VARIASI FRASA PADA PENGULANGAN BERIKUTNYA (atau harmoni tetap di combat)
    if (score.counter && (mood === 'combat' || cycle % 2 === 1)) {
      const cNote = score.counter[step];
      if (cNote) {
        const cDur = cNote.durSteps * stepDur;
        if (cNote.voice === 'string') {
          this.playString(bus, cNote.midi, t + 0.015, cDur, cNote.vel, false);
        } else {
          this.playPiano(bus, cNote.midi, t + 0.012, cDur, cNote.vel, 0.42);
        }
      }
    }

    // 5. TIMPANI LEMBUT KHUSUS PERTARUNGAN
    if (mood === 'combat' && bar.timpani !== undefined) {
      if (stepInBar === 0) {
        this.playTimpani(bus, bar.timpani, t, 0.52 * velVar);
      } else if (stepInBar === 4) {
        this.playTimpani(bus, bar.timpani, t, 0.36 * velVar);
      } else if ((barIdx === 3 || barIdx === 7) && (stepInBar === 6 || stepInBar === 7)) {
        // Gulungan kecil dramatis menuju bar berikutnya
        this.playTimpani(bus, A2, t, (stepInBar === 6 ? 0.28 : 0.42) * velVar);
      }
    }
  }

  // ==========================================================================
  // 4 SUARA INSTRUMEN KLASIK (ADS-R ALAMI & BEBAS KLIK)
  // ==========================================================================

  /**
   * 1. Harpa / Lute: petikan segitiga + harmonik kedua sinus, filter lowpass meluruh hangat.
   */
  private playHarp(bus: GainNode, midi: number, time: number, dur: number, vel: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const t = Math.max(ctx.currentTime + 0.004, time);
    const freq = midiToHz(midi);
    const safeDur = Math.max(0.18, dur);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, t);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.0001, t);
    overtoneGain.gain.linearRampToValueAtTime(0.28, t + 0.006);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, t + safeDur * 0.48);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.75;
    filter.frequency.setValueAtTime(Math.min(4400, freq * 5.2), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.75), t + Math.min(safeDur, 0.95));

    const env = ctx.createGain();
    const peak = Math.max(0.001, vel * 0.44);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.007);
    env.gain.exponentialRampToValueAtTime(peak * 0.24, t + safeDur * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

    osc1.connect(filter);
    osc2.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(env);
    env.connect(bus);

    const stopAt = t + safeDur + 0.04;
    osc1.start(t);
    osc2.start(t);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  /**
   * 2. Grand Piano / Celesta: lapisan sinus + segitiga sedikit detuned + harmonik atas lembut.
   */
  private playPiano(
    bus: GainNode,
    midi: number,
    time: number,
    dur: number,
    vel: number,
    bright = 0.5
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const t = Math.max(ctx.currentTime + 0.004, time);
    const freq = midiToHz(midi);
    const ringDur = Math.max(0.32, dur + 0.34);

    // Dasar segitiga (hangat)
    const oscTri = ctx.createOscillator();
    oscTri.type = 'triangle';
    oscTri.frequency.setValueAtTime(freq, t);

    // Unison sinus sedikit detuned (+1.6 cent) untuk kedalaman piano akustik
    const oscSine = ctx.createOscillator();
    oscSine.type = 'sine';
    oscSine.frequency.setValueAtTime(freq, t);
    oscSine.detune.setValueAtTime(1.6, t);

    // Harmonik ke-2 (kilau palu piano / celesta)
    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'sine';
    oscHarm.frequency.setValueAtTime(freq * 2, t);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.0001, t);
    harmGain.gain.linearRampToValueAtTime(0.2 + bright * 0.16, t + 0.009);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(ringDur * 0.55, 0.75));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.55;
    filter.frequency.setValueAtTime(Math.min(5400, freq * (3.8 + bright * 2.4)), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(650, freq * 2.0), t + 0.45);

    const env = ctx.createGain();
    const peak = Math.max(0.001, vel * 0.38);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.011);
    env.gain.exponentialRampToValueAtTime(peak * 0.44, t + Math.min(0.28, ringDur * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, t + ringDur);

    const triGain = ctx.createGain();
    triGain.gain.value = 0.62;
    const sineGain = ctx.createGain();
    sineGain.gain.value = 0.48;

    oscTri.connect(triGain);
    oscSine.connect(sineGain);
    oscHarm.connect(harmGain);

    triGain.connect(filter);
    sineGain.connect(filter);
    harmGain.connect(filter);
    filter.connect(env);
    env.connect(bus);

    const stopAt = t + ringDur + 0.04;
    oscTri.start(t);
    oscSine.start(t);
    oscHarm.start(t);
    oscTri.stop(stopAt);
    oscSine.stop(stopAt);
    oscHarm.stop(stopAt);
  }

  /**
   * 3. Chamber Strings / Cello: pasangan sawtooth detuned lewat filter lowpass hangat
   * (950–1350 Hz) dengan serangan legato lambat atau staccato Barok.
   */
  private playString(
    bus: GainNode,
    midi: number,
    time: number,
    dur: number,
    vel: number,
    staccato = false
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const t = Math.max(ctx.currentTime + 0.004, time);
    const freq = midiToHz(midi);
    const safeDur = Math.max(0.14, dur);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, t);
    oscA.detune.setValueAtTime(-5.5, t);

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(freq, t);
    oscB.detune.setValueAtTime(5.5, t);

    // Register rendah (cello) lebih gelap (~950 Hz), register atas lebih terbuka (~1350 Hz)
    const regNorm = clamp01((midi - 40) / 36);
    const baseCutoff = 950 + regNorm * 400;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;

    const env = ctx.createGain();
    const peak = Math.max(0.001, vel * 0.25);

    if (staccato) {
      const release = 0.09;
      filter.frequency.setValueAtTime(Math.min(1650, baseCutoff * 1.25), t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(680, baseCutoff * 0.82), t + safeDur);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak * 1.15, t + 0.014);
      env.gain.exponentialRampToValueAtTime(peak * 0.55, t + safeDur * 0.75);
      env.gain.exponentialRampToValueAtTime(0.0001, t + safeDur + release);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(env);
      env.connect(bus);

      const stopAt = t + safeDur + release + 0.04;
      oscA.start(t);
      oscB.start(t);
      oscA.stop(stopAt);
      oscB.stop(stopAt);
    } else {
      const attack = Math.min(0.32, safeDur * 0.34);
      const release = Math.min(0.38, safeDur * 0.35 + 0.14);

      filter.frequency.setValueAtTime(baseCutoff * 0.78, t);
      filter.frequency.linearRampToValueAtTime(baseCutoff, t + attack);
      filter.frequency.linearRampToValueAtTime(baseCutoff * 0.84, t + safeDur + release);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + attack);
      env.gain.linearRampToValueAtTime(peak * 0.9, t + Math.max(attack + 0.02, safeDur * 0.85));
      env.gain.exponentialRampToValueAtTime(0.0001, t + safeDur + release);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(env);
      env.connect(bus);

      const stopAt = t + safeDur + release + 0.04;
      oscA.start(t);
      oscB.start(t);
      oscA.stop(stopAt);
      oscB.stop(stopAt);
    }
  }

  /**
   * 4. Soft Timpani: penurunan nada sinus bernada + dentuman palu kain terfilter lembut.
   */
  private playTimpani(bus: GainNode, midi: number, time: number, vel: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const t = Math.max(ctx.currentTime + 0.004, time);
    const freq = midiToHz(midi);
    const dur = 0.68;

    // Resonansi utama timpani (pitch settle khas membran drum orkestra)
    const oscBody = ctx.createOscillator();
    oscBody.type = 'sine';
    oscBody.frequency.setValueAtTime(freq * 1.18, t);
    oscBody.frequency.exponentialRampToValueAtTime(freq, t + 0.055);
    oscBody.frequency.exponentialRampToValueAtTime(freq * 0.97, t + dur);

    // Dentuman lembut palu felt (harmonik 1.5x terfilter rendah)
    const oscThud = ctx.createOscillator();
    oscThud.type = 'triangle';
    oscThud.frequency.setValueAtTime(freq * 1.5, t);
    oscThud.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.09);

    const thudFilter = ctx.createBiquadFilter();
    thudFilter.type = 'lowpass';
    thudFilter.frequency.setValueAtTime(360, t);
    thudFilter.Q.value = 0.8;

    const thudGain = ctx.createGain();
    const peak = Math.max(0.001, vel * 0.56);
    thudGain.gain.setValueAtTime(0.0001, t);
    thudGain.gain.linearRampToValueAtTime(peak * 0.35, t + 0.006);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.linearRampToValueAtTime(peak, t + 0.008);
    bodyGain.gain.exponentialRampToValueAtTime(peak * 0.25, t + 0.24);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    oscBody.connect(bodyGain);
    bodyGain.connect(bus);

    oscThud.connect(thudFilter);
    thudFilter.connect(thudGain);
    thudGain.connect(bus);

    const stopAt = t + dur + 0.04;
    oscBody.start(t);
    oscThud.start(t);
    oscBody.stop(stopAt);
    oscThud.stop(stopAt);
  }
}
