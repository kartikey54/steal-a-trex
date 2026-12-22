/**
 * All sound is synthesised with Web Audio: no files to load, nothing to license.
 * A sneaky pizzicato music bed, an alarm layer, and one-shots for every game event.
 */

type Wave = OscillatorType;

export class HeistAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicTimer: number | null = null;
  private step = 0;
  private nextNoteTime = 0;
  private tension = 0; // 0 calm, 1 chase, 2 lockdown
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private squeakTimer: number | null = null;
  public muted = false;

  /** Call from a user gesture (Start button) so browsers allow audio. */
  public unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.32;
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.7;
      this.sfxBus.connect(this.master);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  public setPaused(p: boolean): void {
    if (!this.ctx) return;
    if (p) void this.ctx.suspend(); else void this.ctx.resume();
  }

  // --------------------------------------------------------------------------
  // Music: a 16-step pizzicato sneak in D minor. Tension adds drums and speed.
  // --------------------------------------------------------------------------
  public startMusic(): void {
    if (!this.ctx || this.musicTimer !== null) return;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 50);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.setSiren(false);
  }

  public setTension(t: number): void {
    this.tension = t;
    this.setSiren(t >= 2);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const bpm = this.tension >= 1 ? 150 : 112;
    const stepDur = 60 / bpm / 2; // eighth notes
    // D minor walking line (semitones from D3) and a plucked top line.
    const bass = [0, -1, 0, 3, 5, 3, 0, -2, 0, -1, 0, 3, 7, 5, 3, 1];
    const top = [12, -99, 15, -99, 17, 15, -99, 12, 10, -99, 12, -99, 19, 17, 15, -99];
    while (this.nextNoteTime < ctx.currentTime + 0.15) {
      const i = this.step % 16;
      const t = this.nextNoteTime;
      const d3 = 146.83;
      this.pluck(d3 * Math.pow(2, bass[i] / 12) / 2, t, 0.22, 0.5, 'triangle', this.musicBus);
      if (top[i] > -50 && (this.tension >= 1 || i % 2 === 0 || this.step % 32 >= 16)) {
        this.pluck(d3 * Math.pow(2, top[i] / 12), t, 0.12, 0.16, 'square', this.musicBus);
      }
      if (this.tension >= 1) {
        if (i % 4 === 0) this.kick(t);
        if (i % 4 === 2) this.hat(t, 0.12);
      } else if (i % 8 === 4) {
        this.hat(t, 0.05);
      }
      this.nextNoteTime += stepDur;
      this.step++;
    }
  }

  private pluck(freq: number, t: number, dur: number, vol: number, type: Wave, bus: AudioNode): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    o.type = type;
    o.frequency.value = freq;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(400, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private kick(t: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(this.musicBus!);
    o.start(t);
    o.stop(t + 0.2);
  }

  private noise(t: number, dur: number, vol: number, hp: number, bus: AudioNode): void {
    const ctx = this.ctx!;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t);
  }

  private hat(t: number, vol: number): void {
    this.noise(t, 0.05, vol, 7000, this.musicBus!);
  }

  private setSiren(on: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    if (on && !this.sirenOsc) {
      const o = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = 620;
      lfo.frequency.value = 1.6;
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain).connect(o.frequency);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1800;
      g.gain.value = 0.0001;
      g.gain.setTargetAtTime(0.09, ctx.currentTime, 0.1);
      o.connect(f).connect(g).connect(this.sfxBus);
      o.start();
      lfo.start();
      this.sirenOsc = o;
      this.sirenGain = g;
      o.onended = () => lfo.stop();
    } else if (!on && this.sirenOsc && this.sirenGain) {
      this.sirenGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
      this.sirenOsc.stop(ctx.currentTime + 0.4);
      this.sirenOsc = null;
      this.sirenGain = null;
    }
  }

  // --------------------------------------------------------------------------
  // One-shots
  // --------------------------------------------------------------------------
  private tone(freq: number, dur: number, vol: number, type: Wave = 'sine', slideTo?: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Bone lifted off its pedestal: a rising xylophone run. */
  public grab(): void {
    [0, 4, 7, 12].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.18, 0.25, 'triangle', undefined, i * 0.05));
  }

  /** Bone banked in the van: thunk, a cash-register ding and a chord that climbs with every bone. */
  public bank(count = 1): void {
    const root = 392 * Math.pow(2, Math.min(7, count - 1) * 2 / 12);
    this.tone(110, 0.25, 0.6, 'sine', 55);
    if (this.ctx && this.sfxBus && !this.muted) this.noise(this.ctx.currentTime, 0.08, 0.25, 2500, this.sfxBus);
    [0, 4, 7, 11, 14].forEach((s, i) => this.tone(root * Math.pow(2, s / 12), 0.5, 0.16, 'triangle', undefined, 0.08 + i * 0.04));
    this.tone(root * 4, 0.6, 0.12, 'sine', undefined, 0.3);
    this.tone(root * 5.04, 0.5, 0.09, 'sine', undefined, 0.33);
  }

  /** A guard starts to notice: a soft rising "hm?". */
  public suspicious(): void {
    this.tone(330, 0.25, 0.18, 'sine', 440);
  }

  /** Spotted: the classic stab. */
  public spotted(): void {
    this.tone(880, 0.12, 0.35, 'square');
    this.tone(1175, 0.3, 0.3, 'square', undefined, 0.08);
  }

  /** Busted: a sad trombone slide. */
  public busted(): void {
    [0, -1, -2].forEach((s, i) => this.tone(233 * Math.pow(2, s / 12), 0.28, 0.3, 'sawtooth', undefined, i * 0.3));
    this.tone(207, 0.9, 0.3, 'sawtooth', 160, 0.9);
  }

  /** Rubber chicken squeak. */
  public squeak(): void {
    this.tone(1400, 0.16, 0.22, 'square', 2300);
    this.tone(2100, 0.2, 0.16, 'square', 1200, 0.14);
  }

  /** Keep squeaking for a while where it landed. */
  public squeakFor(seconds: number): void {
    if (this.squeakTimer !== null) window.clearInterval(this.squeakTimer);
    let left = Math.floor(seconds / 0.7);
    this.squeak();
    this.squeakTimer = window.setInterval(() => {
      if (--left <= 0 && this.squeakTimer !== null) {
        window.clearInterval(this.squeakTimer);
        this.squeakTimer = null;
        return;
      }
      this.squeak();
    }, 700);
  }

  public whoosh(): void {
    if (!this.ctx || !this.sfxBus) return;
    this.noise(this.ctx.currentTime, 0.25, 0.18, 1500, this.sfxBus);
  }

  /** Laser trip: zap then the alarm. */
  public laserTrip(): void {
    this.tone(1800, 0.3, 0.3, 'sawtooth', 200);
  }

  /** Pose on a plinth: a little "ta-da". */
  public pose(): void {
    this.tone(659, 0.12, 0.2, 'triangle');
    this.tone(988, 0.3, 0.2, 'triangle', undefined, 0.1);
  }

  /** The T-Rex roars on the trailer. */
  public roar(): void {
    if (!this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    this.tone(90, 1.4, 0.5, 'sawtooth', 50);
    this.tone(140, 1.2, 0.25, 'square', 70);
    this.noise(t, 1.3, 0.25, 300, this.sfxBus);
  }

  public tick(): void {
    this.tone(1500, 0.04, 0.12, 'square');
  }

  public uiClick(): void {
    this.tone(700, 0.06, 0.15, 'triangle');
  }

  public shutter(): void {
    if (!this.ctx || !this.sfxBus) return;
    this.noise(this.ctx.currentTime, 1.2, 0.2, 200, this.sfxBus);
    this.tone(70, 1.2, 0.3, 'sawtooth', 50);
  }

  public footstep(heavy: boolean): void {
    if (!this.ctx || !this.sfxBus) return;
    this.noise(this.ctx.currentTime, 0.04, heavy ? 0.06 : 0.025, heavy ? 600 : 2500, this.sfxBus);
    if (heavy) this.tone(180 + Math.random() * 40, 0.06, 0.05, 'square');
  }
}

export const AUDIO = new HeistAudio();
