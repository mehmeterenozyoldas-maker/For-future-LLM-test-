/**
 * Procedural Web Audio synthesizer for "The Pulse of the North":
 * - Filtered arctic wind bed modulated by live ridge wind speed
 * - Subtle Nordic harmonic drone
 * - Crystalline electromagnetic surge chime on turbine pinch/click
 */
export class NordicAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public async toggle(): Promise<boolean> {
    if (!this.enabled) {
      await this.enable();
      return true;
    }
    this.disable();
    return false;
  }

  public async enable(): Promise<void> {
    if (this.enabled) return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.setupGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.enabled = true;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(0.28, this.ctx.currentTime + 0.6);
    }
  }

  public disable(): void {
    this.enabled = false;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.35);
    }
  }

  public updateWind(windSpeed: number): void {
    if (!this.enabled || !this.ctx || !this.windFilter || !this.windGain) return;
    const norm = Math.max(0, Math.min(1, (windSpeed - 4) / 10));
    const now = this.ctx.currentTime;
    this.windFilter.frequency.setTargetAtTime(220 + norm * 420, now, 0.25);
    this.windGain.gain.setTargetAtTime(0.08 + norm * 0.14, now, 0.25);
  }

  public playPulseChime(intensity = 1.0, pan = 0): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    panner.connect(this.masterGain);

    // Sub-bass HVDC electromagnetic thump
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(92, now);
    subOsc.frequency.exponentialRampToValueAtTime(46, now + 0.55);
    subGain.gain.setValueAtTime(0.32 * intensity, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    subOsc.connect(subGain).connect(panner);
    subOsc.start(now);
    subOsc.stop(now + 0.65);

    // Crystalline aurora harmonic fifths (D5, A5, E6)
    const freqs = [587.33, 880.0, 1318.51];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.035);
      gain.gain.setValueAtTime(0.001, now + idx * 0.035);
      gain.gain.linearRampToValueAtTime(0.09 * intensity, now + idx * 0.035 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.035 + 1.4);
      osc.connect(gain).connect(panner);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 1.45);
    });
  }

  private setupGraph(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(ctx.destination);

    // Pinkish noise buffer for arctic mountain wind
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 280;
    this.windFilter.Q.value = 1.6;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.11;

    noiseSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);
    noiseSrc.start();

    // Subtle Nordic drone chord (D2 + A2)
    [73.42, 110.0].forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      filter.type = 'lowpass';
      filter.frequency.value = 210;
      gain.gain.value = 0.055;
      osc.connect(filter).connect(gain).connect(this.masterGain!);
      osc.start();
    });
  }

  public dispose(): void {
    this.enabled = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
