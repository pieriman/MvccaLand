class MvccaAudioSynth {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rotorNoise: AudioBufferSourceNode | null = null;
  private rotorGain: GainNode | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0.035, this.ctx.currentTime, 0.1);
      }
      this.playTone(520, 0.08, 'triangle', 0.08);
    } else {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      if (this.rotorGain && this.ctx) {
        this.rotorGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }
    return this.enabled;
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    // Subtle procedural engine oscillator
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
  }

  public updateEngine(speedKmh: number, helicopterActive: boolean): void {
    if (!this.enabled || !this.ctx || !this.engineOsc || !this.engineGain) return;
    const t = this.ctx.currentTime;
    const freq = 48 + Math.min(120, speedKmh * 1.6);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
    const vol = helicopterActive ? 0.01 : 0.025 + Math.min(0.04, speedKmh * 0.0005);
    this.engineGain.gain.setTargetAtTime(vol, t, 0.08);

    if (helicopterActive && !this.rotorNoise) {
      this.startRotor();
    } else if (!helicopterActive && this.rotorGain) {
      this.rotorGain.gain.setTargetAtTime(0, t, 0.1);
    } else if (helicopterActive && this.rotorGain) {
      this.rotorGain.gain.setTargetAtTime(0.07, t, 0.1);
    }
  }

  private startRotor(): void {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 0.15;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (i < bufferSize * 0.3 ? 1 : 0.25);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.06;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
    this.rotorNoise = src;
    this.rotorGain = gain;
  }

  public playTone(freq: number, dur = 0.12, type: OscillatorType = 'sine', vol = 0.08): void {
    if (!this.enabled || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  public playImpact(strength = 1): void {
    if (!this.enabled || !this.ctx) return;
    this.playTone(110 + Math.random() * 60, 0.09, 'triangle', Math.min(0.12, 0.04 * strength));
  }

  public playSplash(): void {
    if (!this.enabled || !this.ctx) return;
    this.playTone(240, 0.22, 'sine', 0.1);
    setTimeout(() => this.playTone(160, 0.28, 'triangle', 0.09), 60);
  }

  public playCrystal(): void {
    if (!this.enabled || !this.ctx) return;
    this.playTone(660, 0.18, 'triangle', 0.1);
    setTimeout(() => this.playTone(880, 0.22, 'sine', 0.1), 90);
    setTimeout(() => this.playTone(1320, 0.28, 'sine', 0.09), 180);
  }

  public playFanfare(): void {
    if (!this.enabled || !this.ctx) return;
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.22, 'triangle', 0.09), idx * 90);
    });
  }
}

export const audioSynth = new MvccaAudioSynth();
