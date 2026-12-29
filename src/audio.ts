// Efek suara sederhana dari WebAudio. Tidak ada file suara.

export type SfxName =
  | 'step'
  | 'jump'
  | 'land'
  | 'glide'
  | 'swing'
  | 'hit'
  | 'hurt'
  | 'skill'
  | 'burst'
  | 'switch'
  | 'chest'
  | 'teleport'
  | 'kill'
  | 'reaction'
  | 'boss'
  | 'click';

export class SFX {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  /** Panggil setelah pengguna menekan tombol (aturan browser). */
  init(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
      // Buffer derau putih untuk suara angin dan pukulan.
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch {
      this.ctx = null;
    }
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, filterFreq: number, delay = 0, endFreq?: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuf || this.muted) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(filterFreq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  play(name: SfxName): void {
    switch (name) {
      case 'step':
        this.noise(0.07, 0.12, 900 + Math.random() * 300);
        break;
      case 'jump':
        this.tone(260, 520, 0.16, 'triangle', 0.16);
        break;
      case 'land':
        this.noise(0.14, 0.3, 220);
        break;
      case 'glide':
        this.noise(0.5, 0.28, 700, 0, 1500);
        break;
      case 'swing':
        this.noise(0.14, 0.3, 1400, 0, 500);
        break;
      case 'hit':
        this.tone(190, 70, 0.13, 'square', 0.2);
        this.noise(0.08, 0.25, 1800);
        break;
      case 'hurt':
        this.tone(180, 90, 0.22, 'sawtooth', 0.22);
        break;
      case 'skill':
        this.tone(420, 880, 0.22, 'triangle', 0.22);
        this.noise(0.28, 0.25, 600, 0, 2400);
        break;
      case 'burst':
        this.tone(160, 640, 0.5, 'sawtooth', 0.18);
        this.noise(0.7, 0.4, 300, 0, 2600);
        break;
      case 'switch':
        this.tone(660, 990, 0.14, 'sine', 0.16);
        break;
      case 'chest':
        this.tone(523, 523, 0.14, 'triangle', 0.18);
        this.tone(784, 784, 0.18, 'triangle', 0.18, 0.1);
        this.tone(1046, 1046, 0.3, 'triangle', 0.16, 0.2);
        break;
      case 'teleport':
        this.tone(300, 1200, 0.4, 'sine', 0.2);
        this.noise(0.4, 0.18, 1800, 0, 4000);
        break;
      case 'kill':
        this.tone(320, 80, 0.25, 'triangle', 0.22);
        this.noise(0.2, 0.25, 700);
        break;
      case 'reaction':
        this.tone(700, 1400, 0.2, 'sine', 0.2);
        this.tone(1400, 700, 0.25, 'sine', 0.14, 0.08);
        break;
      case 'boss':
        this.tone(90, 45, 0.7, 'sawtooth', 0.32);
        this.noise(0.6, 0.35, 160);
        break;
      case 'click':
        this.tone(700, 700, 0.05, 'square', 0.08);
        break;
    }
  }
}
