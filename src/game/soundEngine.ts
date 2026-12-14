class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0,
    freqEnd?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playDiceRoll() {
    const clacks = [0, 0.055, 0.11, 0.18, 0.25, 0.34];
    clacks.forEach((d, idx) => {
      const base = 340 + ((idx * 73) % 190);
      this.tone(base, 0.045, 'triangle', 0.12 - idx * 0.012, d, base * 0.55);
      this.tone(base * 1.9, 0.025, 'square', 0.035, d, base * 0.9);
    });
  }

  public playStepHop(hopIdx = 0) {
    const pitch = 240 + (hopIdx % 6) * 26;
    this.tone(pitch, 0.055, 'triangle', 0.11, 0, pitch * 0.72);
  }

  public playCellBreakout() {
    // Metallic cell bar slide & heavy lock clang
    this.tone(175, 0.22, 'sawtooth', 0.12, 0, 110);
    this.tone(520, 0.18, 'triangle', 0.11, 0.02, 260);
    this.tone(880, 0.14, 'sine', 0.08, 0.06, 620);
  }

  public playCaptureGolpe() {
    // Heavy impact thud + sharp guard whistle chirp
    this.tone(135, 0.24, 'sawtooth', 0.22, 0, 42);
    this.tone(90, 0.26, 'sine', 0.24, 0, 36);
    this.tone(1450, 0.09, 'sine', 0.08, 0.05, 1950);
    this.tone(1680, 0.12, 'sine', 0.07, 0.14, 1250);
  }

  public playCantonSafe() {
    this.tone(392, 0.14, 'triangle', 0.11, 0);
    this.tone(493.88, 0.16, 'triangle', 0.11, 0.08);
    this.tone(587.33, 0.24, 'sine', 0.13, 0.16);
  }

  public playDoublesPares() {
    this.tone(523.25, 0.11, 'triangle', 0.1, 0);
    this.tone(659.25, 0.18, 'triangle', 0.12, 0.09);
  }

  public playVictoryFanfare() {
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
    notes.forEach((n, idx) => {
      this.tone(n, 0.36, 'triangle', 0.13, idx * 0.095);
    });
  }
}

export const soundEngine = new SoundEngine();
