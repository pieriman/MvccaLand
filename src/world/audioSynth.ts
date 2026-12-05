import {
  OmnichordDistortionMode,
  buildWaveShaperCurve,
} from '../games/omnichordChords';

class MvccaAudioSynth {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private grassNoise: AudioBufferSourceNode | null = null;
  private grassGain: GainNode | null = null;
  private rotorNoise: AudioBufferSourceNode | null = null;
  private rotorGain: GainNode | null = null;

  // Sustained Omnichord chord pad nodes & real WaveShaper FX bus
  private sustainOscs: OscillatorNode[] = [];
  private sustainGain: GainNode | null = null;
  private omniInputGain: GainNode | null = null;
  private omniPreGain: GainNode | null = null;
  private omniShaper: WaveShaperNode | null = null;
  private omniToneFilter: BiquadFilterNode | null = null;
  private omniChorusWetGain: GainNode | null = null;
  private omniOutGain: GainNode | null = null;
  private omniFxMode: OmnichordDistortionMode = 'clean';
  private omniFxDrive = 0.45;
  private omniFxTone = 0.72;

  // Cooldowns to prevent physics jitter spamming SFX
  private lastBoingAt = 0;
  private lastWoodAt = 0;
  private lastMetalAt = 0;
  private lastPlasticAt = 0;
  private lastAnimalAt = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isMuted(): boolean {
    return !this.enabled;
  }

  public setEnabled(next: boolean): boolean {
    if (this.enabled === next) {
      if (!next) this.silenceEngine();
      return this.enabled;
    }
    return this.toggle();
  }

  public enableIfDisabled(): boolean {
    if (!this.enabled) {
      return this.toggle();
    }
    return true;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      this.playTone(520, 0.08, 'triangle', 0.08);
    } else {
      this.stopSustainedChord();
      this.silenceEngine(true);
      if (this.ctx?.state === 'running') {
        void this.ctx.suspend();
      }
    }
    return this.enabled;
  }

  public silenceEngine(immediate = false): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const zero = (g: GainNode | null) => {
      if (!g) return;
      if (immediate) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(0, t);
      } else {
        g.gain.setTargetAtTime(0, t, 0.04);
      }
    };
    zero(this.engineGain);
    zero(this.grassGain);
    zero(this.rotorGain);
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    // 1. Subtle procedural vehicle engine oscillator
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 180;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engFilter);
    engFilter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();

    // 2. Soft continuous filtered grass/wheat rustle noise generator
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      ch[i] = (lastOut + 0.08 * white) / 1.08;
      lastOut = ch[i];
      ch[i] *= 2.4;
    }
    this.grassNoise = this.ctx.createBufferSource();
    this.grassNoise.buffer = buf;
    this.grassNoise.loop = true;

    const grassFilter = this.ctx.createBiquadFilter();
    grassFilter.type = 'bandpass';
    grassFilter.frequency.value = 1250;
    grassFilter.Q.value = 1.1;

    this.grassGain = this.ctx.createGain();
    this.grassGain.gain.value = 0;

    this.grassNoise.connect(grassFilter);
    grassFilter.connect(this.grassGain);
    this.grassGain.connect(this.ctx.destination);
    this.grassNoise.start();
  }

  public updateEngine(
    speedKmh: number,
    helicopterActive: boolean,
    surface: 'road' | 'parking' | 'grass' | 'wheat' | 'sand' | 'water' | 'pond' = 'road',
    onGround = true,
    hasThrottleInput = false,
    isPaused = false
  ): void {
    if (!this.enabled) {
      this.silenceEngine(true);
      return;
    }
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const t = this.ctx.currentTime;

    if (isPaused) {
      this.silenceEngine();
      return;
    }

    const isMovingOrRevving = speedKmh >= 1 || hasThrottleInput;
    const freq = 48 + Math.min(125, speedKmh * 1.55) + (hasThrottleInput && speedKmh < 4 ? 12 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
    const vol = helicopterActive
      ? 0.008
      : isMovingOrRevving
        ? 0.016 + Math.min(0.042, speedKmh * 0.00055) + (hasThrottleInput ? 0.008 : 0)
        : 0;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.07);

    // Grass / off-road rustle proportional to speed
    if (this.grassGain) {
      const isOffroad = onGround && (surface === 'grass' || surface === 'wheat' || surface === 'sand');
      const rustleVol =
        !helicopterActive && isOffroad && speedKmh > 3
          ? Math.min(0.075, (speedKmh / 65) * (surface === 'wheat' ? 0.072 : 0.055))
          : 0;
      this.grassGain.gain.setTargetAtTime(rustleVol, t, 0.09);
    }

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
    this.playTone(115 + Math.random() * 55, 0.09, 'triangle', Math.min(0.12, 0.045 * strength));
  }

  /**
   * Warm wooden thud + subtle foliage rustle (trees, crates, bridges).
   */
  public playWoodImpact(withFoliageRustle = true): void {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastWoodAt < 110) return;
    this.lastWoodAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145 + Math.random() * 25, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.14);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);

    if (withFoliageRustle) {
      const len = Math.floor(this.ctx.sampleRate * 0.36);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, t);
      bp.Q.value = 0.8;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.085, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.ctx.destination);
      src.start(t);
    }
  }

  /**
   * Metallic resonant clang/ring (street lamps, poles, tin cans).
   */
  public playMetalImpact(bright = false): void {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastMetalAt < 100) return;
    this.lastMetalAt = now;

    const t = this.ctx.currentTime;
    const base = bright ? 620 + Math.random() * 140 : 340 + Math.random() * 80;
    const ratios = [1, 1.56, 2.38];
    ratios.forEach((r, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(base * r, t);
      osc.frequency.exponentialRampToValueAtTime(base * r * 0.96, t + 0.28);
      g.gain.setValueAtTime(0.085 / (idx + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (0.34 - idx * 0.06));
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /**
   * Dry crisp plastic clack (bowling pins, cones).
   */
  public playPlasticClack(): void {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastPlasticAt < 75) return;
    this.lastPlasticAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(760 + Math.random() * 240, t);
    osc.frequency.exponentialRampToValueAtTime(290, t + 0.055);
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 2.4;
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  /**
   * Warm Chianina cow "Muu" formant synth.
   */
  public playCowMoo(): void {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastAnimalAt < 450) return;
    this.lastAnimalAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const formant = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.linearRampToValueAtTime(142, t + 0.14);
    osc.frequency.linearRampToValueAtTime(98, t + 0.65);

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(290, t);
    formant.frequency.linearRampToValueAtTime(490, t + 0.22);
    formant.frequency.linearRampToValueAtTime(320, t + 0.65);
    formant.Q.value = 3.2;

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.15, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);

    osc.connect(formant);
    formant.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.72);
  }

  /**
   * Playful cartoon "Plop" bubble pop SFX for cow pink poop drops.
   */
  public playPlop(): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(185, t);
    osc.frequency.exponentialRampToValueAtTime(430, t + 0.085);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  /**
   * Playful Pond Duck "Quack" nasal synth.
   */
  public playDuckQuack(): void {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastAnimalAt < 420) return;
    this.lastAnimalAt = now;

    [0, 0.16].forEach((offset) => {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + offset;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(360 + Math.random() * 40, t);
      osc.frequency.exponentialRampToValueAtTime(270, t + 0.11);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, t);
      filter.frequency.exponentialRampToValueAtTime(640, t + 0.11);
      filter.Q.value = 4.5;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  /**
   * Night firework launch whistle + starburst crackle/boom.
   */
  public playFireworkLaunch(): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(1450, t + 0.45);
    g.gain.setValueAtTime(0.035, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.5);
  }

  public playFireworkBurst(): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;

    // Deep air-burst thump
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, t);
    sub.frequency.exponentialRampToValueAtTime(38, t + 0.34);
    subG.gain.setValueAtTime(0.18, t);
    subG.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    sub.connect(subG);
    subG.connect(this.ctx.destination);
    sub.start(t);
    sub.stop(t + 0.38);

    // Shimmer crackle tail
    const len = Math.floor(this.ctx.sampleRate * 0.55);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.38));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + 0.55);
    const nG = this.ctx.createGain();
    nG.gain.setValueAtTime(0.14, t);
    nG.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    src.connect(lp);
    lp.connect(nG);
    nG.connect(this.ctx.destination);
    src.start(t);
  }

  /**
   * Elastic funny "Boing / Sboing" synth sound for bouncy balls, letters, and rubber collisions.
   */
  public playBoing(pitchScale = 1): void {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastBoingAt < 90) return;
    this.lastBoingAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    const baseF = (145 + Math.random() * 35) * pitchScale;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseF, t);
    osc.frequency.exponentialRampToValueAtTime(baseF * 2.45, t + 0.08);
    osc.frequency.exponentialRampToValueAtTime(baseF * 1.4, t + 0.34);

    lfo.frequency.value = 26;
    lfoGain.gain.value = 22 * pitchScale;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.37);
    lfo.stop(t + 0.37);
  }

  /**
   * Crisp hollow plastic "clack / tok" sound when knocking a Go-Kart apex bollard.
   */
  public playBollardClack(impactSpeedMs = 14): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const intensity = Math.max(0.45, Math.min(1.0, impactSpeedMs / 24));

    // Short hollow plastic knock body
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    const pitch = 390 + Math.random() * 85;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(145, t + 0.065);
    oscGain.gain.setValueAtTime(0.18 * intensity, t);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);

    // High plastic snap transient (bandpass-filtered noise)
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * 0.045));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650 + Math.random() * 350, t);
    bp.Q.value = 2.6;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.22 * intensity, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t);
  }

  /**
   * Rich bubbly splash sound when falling into the sea or pond.
   */
  public playSplash(): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;

    const len = Math.floor(this.ctx.sampleRate * 0.42);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, t);
    bp.frequency.exponentialRampToValueAtTime(280, t + 0.4);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.22, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    src.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.ctx.destination);
    src.start(t);

    for (let b = 0; b < 5; b++) {
      const delay = 45 + b * 65;
      setTimeout(() => {
        if (!this.enabled || !this.ctx) return;
        const bt = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        const f0 = 260 + b * 85 + Math.random() * 60;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0, bt);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.9, bt + 0.08);
        bg.gain.setValueAtTime(0.08, bt);
        bg.gain.exponentialRampToValueAtTime(0.0001, bt + 0.09);
        osc.connect(bg);
        bg.connect(this.ctx.destination);
        osc.start(bt);
        osc.stop(bt + 0.095);
      }, delay);
    }
  }

  private ensureOmnichordBus(): AudioNode {
    this.ensureContext();
    if (!this.ctx) return null as unknown as AudioNode;
    if (this.omniInputGain) return this.omniInputGain;

    const input = this.ctx.createGain();
    input.gain.value = 1.0;

    const pre = this.ctx.createGain();
    const shaper = this.ctx.createWaveShaper();
    shaper.oversample = '2x';

    const toneFilter = this.ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.Q.value = 0.85;

    const out = this.ctx.createGain();
    out.gain.value = 0.92;

    // Parallel Space Chorus Delay + Triangle LFO
    const chorusDelay = this.ctx.createDelay(0.1);
    chorusDelay.delayTime.value = 0.019;
    const chorusLfo = this.ctx.createOscillator();
    chorusLfo.type = 'sine';
    chorusLfo.frequency.value = 0.52;
    const chorusDepth = this.ctx.createGain();
    chorusDepth.gain.value = 0.0055;
    const chorusWet = this.ctx.createGain();
    chorusWet.gain.value = 0;

    chorusLfo.connect(chorusDepth);
    chorusDepth.connect(chorusDelay.delayTime);
    chorusLfo.start();

    input.connect(pre);
    pre.connect(shaper);
    shaper.connect(toneFilter);
    toneFilter.connect(out);

    toneFilter.connect(chorusDelay);
    chorusDelay.connect(chorusWet);
    chorusWet.connect(out);

    out.connect(this.ctx.destination);

    this.omniInputGain = input;
    this.omniPreGain = pre;
    this.omniShaper = shaper;
    this.omniToneFilter = toneFilter;
    this.omniChorusWetGain = chorusWet;
    this.omniOutGain = out;

    this.applyOmnichordFxParams();
    return input;
  }

  private applyOmnichordFxParams(): void {
    if (!this.ctx || !this.omniShaper || !this.omniPreGain || !this.omniToneFilter || !this.omniChorusWetGain || !this.omniOutGain) {
      return;
    }
    const t = this.ctx.currentTime;
    const drive = Math.max(0, Math.min(1, this.omniFxDrive));
    const tone = Math.max(0, Math.min(1, this.omniFxTone));

    this.omniShaper.curve = buildWaveShaperCurve(this.omniFxMode, drive);

    // Balance output level so heavy distortions don't clip loudly compared to Clean
    const preVal =
      this.omniFxMode === 'clean'
        ? 1.0
        : this.omniFxMode === 'chorus'
          ? 1.05
          : this.omniFxMode === 'overdrive'
            ? 1.15 + drive * 0.85
            : this.omniFxMode === 'fuzz'
              ? 1.3 + drive * 1.1
              : 1.1 + drive * 0.4;
    const outVal =
      this.omniFxMode === 'fuzz'
        ? 0.62
        : this.omniFxMode === 'overdrive'
          ? 0.78
          : this.omniFxMode === 'bitcrush'
            ? 0.72
            : 0.94;

    this.omniPreGain.gain.setTargetAtTime(preVal, t, 0.02);
    this.omniOutGain.gain.setTargetAtTime(outVal, t, 0.02);

    const minCutoff = this.omniFxMode === 'fuzz' || this.omniFxMode === 'overdrive' ? 700 : 950;
    const maxCutoff = this.omniFxMode === 'bitcrush' ? 6800 : 7600;
    const cutoff = minCutoff * Math.pow(maxCutoff / minCutoff, tone);
    this.omniToneFilter.frequency.setTargetAtTime(cutoff, t, 0.025);

    const chorusMix = this.omniFxMode === 'chorus' ? 0.58 + drive * 0.35 : 0;
    this.omniChorusWetGain.gain.setTargetAtTime(chorusMix, t, 0.03);
  }

  public setOmnichordFx(
    mode: OmnichordDistortionMode,
    drive01: number,
    tone01: number
  ): void {
    this.omniFxMode = mode;
    this.omniFxDrive = drive01;
    this.omniFxTone = tone01;
    if (this.ctx) {
      this.ensureOmnichordBus();
      this.applyOmnichordFxParams();
    }
  }

  /**
   * Warm Suzuki Omnichord / Electric Piano note (routed through active FX bus).
   */
  public playPianoNote(freq: number, dur = 0.55, vol = 0.12, allowAutoEnable = false): void {
    if (allowAutoEnable) this.enableIfDisabled();
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dest = this.ensureOmnichordBus() || this.ctx.destination;

    const fundamental = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    fundamental.type = 'triangle';
    fundamental.frequency.setValueAtTime(freq, t);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, t);
    filter.frequency.exponentialRampToValueAtTime(750, t + dur);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    fundamental.connect(filter);
    overtone.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    fundamental.start(t);
    overtone.start(t);
    fundamental.stop(t + dur + 0.02);
    overtone.stop(t + dur + 0.02);
  }

  /**
   * Sustained warm Suzuki organ synth pad for HOLD / press-and-hold chords.
   */
  public startSustainedChord(freqs: number[]): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx || freqs.length === 0) return;

    this.stopSustainedChord();

    const t = this.ctx.currentTime;
    const dest = this.ensureOmnichordBus() || this.ctx.destination;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, t);
    filter.Q.value = 0.8;

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, t);
    masterGain.gain.linearRampToValueAtTime(0.11, t + 0.045);

    filter.connect(masterGain);
    masterGain.connect(dest);

    const oscs: OscillatorNode[] = [];
    // Add warm sub-root octave bass anchor for full OM-84 chord presence
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(freqs[0] * 0.5, t);
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.34;
    subOsc.connect(subGain);
    subGain.connect(filter);
    subOsc.start(t);
    oscs.push(subOsc);

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.detune.setValueAtTime(idx % 2 === 0 ? -4.5 : 4.5, t);
      const voiceGain = this.ctx.createGain();
      voiceGain.gain.value = idx === 0 ? 0.38 : 0.24;
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start(t);
      oscs.push(osc);
    });

    this.sustainOscs = oscs;
    this.sustainGain = masterGain;
  }

  public stopSustainedChord(): void {
    if (!this.ctx) {
      this.sustainOscs = [];
      this.sustainGain = null;
      return;
    }
    const oscs = this.sustainOscs;
    const gain = this.sustainGain;
    this.sustainOscs = [];
    this.sustainGain = null;

    if (gain) {
      const t = this.ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      } catch {
        // ignore audio node state errors
      }
      window.setTimeout(() => {
        oscs.forEach((o) => {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // ignore
          }
        });
        try {
          gain.disconnect();
        } catch {
          // ignore
        }
      }, 90);
    }
  }

  public playOmnichordChord(freqs: number[], dur = 0.65): void {
    if (!this.enabled) return;
    freqs.forEach((f, idx) => {
      setTimeout(() => this.playPianoNote(f, dur, 0.07), idx * 24);
    });
  }

  /**
   * Crystalline electronic harp chime for Suzuki Omnichord Strumplate (routed through FX bus).
   */
  public playHarpStrumNote(freq: number): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;

    const t = this.ctx.currentTime;
    const dest = this.ensureOmnichordBus() || this.ctx.destination;
    const dur = 0.85;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, t);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.32, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(dest);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.02);
    osc2.stop(t + 0.2);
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

  /**
   * Dramatic downward buzzer/chord when Ghigliottina prize halves.
   */
  public playGhigliottinaHalf(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [330, 247, 175].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t + idx * 0.07);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t + idx * 0.07 + 0.14);
      g.gain.setValueAtTime(0.08, t + idx * 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.07 + 0.16);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t + idx * 0.07);
      osc.stop(t + idx * 0.07 + 0.18);
    });
  }

  /**
   * Crisp wooden/brass peg tick-clang as Ruota del Brief pegs pass under the top flapper.
   */
  public playWheelClang(speedNorm = 1): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const pitch = 780 + Math.min(280, speedNorm * 240);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.045);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(pitch * 2.15, t);
    overtone.frequency.exponentialRampToValueAtTime(880, t + 0.035);

    g.gain.setValueAtTime(0.085, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
    osc.connect(g);
    overtone.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    overtone.start(t);
    osc.stop(t + 0.06);
    overtone.stop(t + 0.06);
  }

  /**
   * Mechanical slot lever ratchet sound.
   */
  public playLeverPull(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;
    [0, 0.055, 0.11].forEach((offset, i) => {
      setTimeout(() => this.playTone(220 + i * 75, 0.045, 'square', 0.065), offset * 1000);
    });
  }

  public playReelTick(): void {
    if (!this.enabled || !this.ctx) return;
    this.playTone(620 + Math.random() * 90, 0.028, 'triangle', 0.045);
  }

  public playReelLock(reelIndex = 0): void {
    if (!this.enabled || !this.ctx) return;
    this.playTone(240 + reelIndex * 70, 0.08, 'square', 0.08);
    setTimeout(() => this.playTone(480 + reelIndex * 110, 0.06, 'triangle', 0.07), 22);
  }

  /**
   * Metallic coin clink chime for coin rain & rewards.
   */
  public playCoinClink(intensity = 1): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 1750 + Math.random() * 480;
    [1, 1.48].forEach((mult, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * mult, t + idx * 0.025);
      g.gain.setValueAtTime(Math.min(0.11, 0.055 * intensity), t + idx * 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.025 + 0.16);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t + idx * 0.025);
      osc.stop(t + idx * 0.025 + 0.18);
    });
  }

  /**
   * Rising turbo exhaust whoosh when boost reward is triggered.
   */
  public playTurboWhoosh(): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(620, t + 0.25);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.65);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.7);
  }

  /**
   * Hollow tin-can metallic rattle for Risograph cans.
   */
  public playCanClatter(): void {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastMetalAt < 85) return;
    this.lastMetalAt = now;

    const t = this.ctx.currentTime;
    [0, 0.055].forEach((offset, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const f = 920 + i * 240 + Math.random() * 140;
      osc.frequency.setValueAtTime(f, t + offset);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + offset + 0.12);
      g.gain.setValueAtTime(0.095, t + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.13);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.14);
    });
  }

  /**
   * Crisp Go-Kart stopwatch / checkered flag chime on lap start or completion.
   * Strictly honors muted state so entering the track NEVER wakes up the engine sound!
   */
  public playLapChime(isNewBest = false): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;

    const seq = isNewBest ? [587.33, 783.99, 987.77, 1174.66] : [523.25, 659.25, 783.99];
    seq.forEach((freq, idx) => {
      setTimeout(() => {
        if (!this.enabled) return;
        this.playTone(freq, 0.18, 'triangle', 0.095);
      }, idx * 75);
    });
  }

  /**
   * Classic Italian two-tone car horn (FIAMM dual-pitch chord), supports distance gain scaling.
   */
  public playHorn(volumeScale = 1): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    if (!this.ctx) return;

    const gainScale = Math.max(0.05, Math.min(1, volumeScale));
    const t = this.ctx.currentTime;
    const freqs = [392, 493.88];
    freqs.forEach((f) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1650, t);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.075 * gainScale, t + 0.02);
      g.gain.setValueAtTime(0.075 * gainScale, t + 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.31);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.33);
    });
  }
}

export const audioSynth = new MvccaAudioSynth();
