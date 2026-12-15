import { settingsStore } from './store';

/** All sound is synthesised with WebAudio — no audio files to download, works offline. */
type Sfx = 'click' | 'pop' | 'join' | 'ready' | 'start' | 'tick' | 'reveal' | 'clue' | 'vote' | 'win' | 'lose' | 'error' | 'turn' | 'ballot' | 'snap' | 'sting' | 'crank' | 'boing' | 'bonk';

class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private musicTimer = 0;
  private nextBar = 0;
  private bar = 0;

  /** Must be called from a user gesture (browsers block audio before one). */
  unlock = () => {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      settingsStore.subscribe(() => this.applySettings());
      this.applySettings();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  };

  private applySettings() {
    if (!this.ctx) return;
    const s = settingsStore.get();
    this.master.gain.value = s.volume;
    this.musicBus.gain.value = s.music ? 0.16 : 0;
    if (s.music && !this.musicTimer) {
      this.nextBar = this.ctx.currentTime + 0.1;
      this.musicTimer = window.setInterval(() => this.schedule(), 200);
    } else if (!s.music && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = 0;
    }
  }

  private tone(freq: number, dur: number, o: { type?: OscillatorType; vol?: number; to?: number; at?: number; bus?: AudioNode } = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = o.at ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type ?? 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol ?? 0.2, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(o.bus ?? this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, at?: number, bus?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = at ?? ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(bus ?? this.master);
    src.start(t0);
  }

  suspense(on: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(on ? 0 : settingsStore.get().music ? .16 : 0,t,.08);
    if (!on || !settingsStore.get().sfx) return;
    // A double thump under each ballot, accelerating into the pause.
    for (const at of [0,.93,1.8,2.65,3.6,4.55,5.5,6.38,6.9,7.42]) {
      this.tone(123,.31,{at:t+at,type:'sine',vol:.37,to:40});
      this.tone(98,.22,{at:t+at+.16,type:'sine',vol:.23,to:54});
    }
  }

  play(name: Sfx) {
    if (!this.ctx || !settingsStore.get().sfx) return;
    const now = this.ctx.currentTime;
    const seq = (notes: number[], step: number, dur: number, type: OscillatorType = 'triangle', vol = 0.18) => notes.forEach((n, i) => this.tone(n, dur, { at: now + i * step, type, vol }));
    switch (name) {
      case 'ballot':
        this.noise(.1,.28,2300); this.tone(350,.18,{vol:.23,to:180});
        this.tone(1080,.12,{at:now+.05,vol:.11,to:670}); break;
      case 'snap': this.noise(.22,.4,1200); this.tone(160,.32,{vol:.32,to:52}); break;
      case 'sting':
        this.noise(.62,.29,4200);
        seq([165,330,415,494,660],.058,.66,'triangle',.23); break;
      case 'crank':
        [0,.21,.37,.5,.6].forEach((d,i)=>this.tone(390-55*i,.11,{at:now+d,to:210-32*i,vol:.17})); break;
      case 'boing':
        this.tone(85,.48,{vol:.32,to:1200});
        this.tone(128,.28,{vol:.18,to:750,type:'sine'});
        this.noise(.42,.17,2700);
        this.tone(1430,1.45,{at:now+.74,type:'sine',vol:.1,to:165}); break;
      case 'bonk':
        this.tone(270,.22,{vol:.29,to:51}); this.noise(.14,.2,980);
        seq([1060,1550,1320],.12,.22,'sine',.13); break;
      case 'click': this.tone(620, 0.07, { to: 900, vol: 0.14 }); break;
      case 'pop': this.tone(280, 0.16, { to: 640, type: 'sine', vol: 0.22 }); break;
      case 'tick': this.tone(1100, 0.035, { type: 'square', vol: 0.05 }); break;
      case 'clue': seq([784, 988], 0.07, 0.1); break;
      case 'join': seq([523, 659, 784], 0.08, 0.14); break;
      case 'ready': seq([659, 880], 0.09, 0.14, 'sine', 0.2); break;
      case 'turn': seq([880, 1175], 0.1, 0.16, 'sine', 0.2); break;
      case 'start': seq([523, 659, 784, 1047], 0.11, 0.22); break;
      case 'reveal': this.noise(0.5, 0.16, 1400); seq([392, 523, 659], 0.09, 0.3, 'sine', 0.16); break;
      case 'vote': this.tone(200, 0.16, { to: 110, type: 'square', vol: 0.12 }); break;
      case 'win': seq([523, 659, 784, 1047, 1319, 1568], 0.1, 0.32); break;
      case 'lose': seq([440, 392, 330, 262], 0.16, 0.3, 'sawtooth', 0.08); break;
      case 'error': this.tone(160, 0.2, { type: 'sawtooth', vol: 0.09 }); break;
    }
  }

  // A tiny generative loop: bouncy bass, pluck arpeggio and a shaker over I–vi–IV–V.
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const beat = 60 / 116;
    while (this.nextBar < ctx.currentTime + 0.5) {
      const chords = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]];
      const ch = chords[this.bar % 4];
      const t0 = this.nextBar;
      for (let b = 0; b < 4; b++) {
        this.tone(ch[0] / 2, beat * 0.5, { at: t0 + b * beat, type: 'triangle', vol: 0.5, bus: this.musicBus });
        this.noise(0.05, 0.12, 6000, t0 + b * beat + beat / 2, this.musicBus);
        const arp = [ch[0], ch[1], ch[2], ch[1] * 2];
        for (let k = 0; k < 2; k++) {
          const n = arp[(b * 2 + k + (this.bar % 2)) % 4] * 2;
          this.tone(n, beat * 0.42, { at: t0 + b * beat + (k * beat) / 2, type: 'sine', vol: 0.28, bus: this.musicBus });
        }
      }
      if (this.bar % 8 === 7) this.tone(ch[2] * 4, beat * 1.5, { at: t0 + beat * 2, type: 'sine', vol: 0.18, bus: this.musicBus });
      this.nextBar += beat * 4;
      this.bar++;
    }
  }
}

export const sound = new Sound();
