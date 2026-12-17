import type { MusicTrack } from '../types';

const PRESET_CHORDS: Record<string, { notes: number[]; tempoMs: number; wave: OscillatorType }> = {
  nocturne_rose: {
    // Warm Fmaj7 - Dm7 - Bbmaj7 - Csus4 arpeggio frequencies (Hz)
    notes: [261.63, 329.63, 392.0, 440.0, 349.23, 293.66, 349.23, 392.0],
    tempoMs: 900,
    wave: 'sine',
  },
  golden_waltz: {
    notes: [293.66, 369.99, 440.0, 554.37, 440.0, 369.99, 329.63, 440.0],
    tempoMs: 780,
    wave: 'triangle',
  },
  twilight_piano: {
    notes: [220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 246.94, 329.63],
    tempoMs: 1050,
    wave: 'sine',
  },
  meadow_strings: {
    notes: [261.63, 329.63, 392.0, 523.25, 493.88, 392.0, 329.63, 392.0],
    tempoMs: 840,
    wave: 'triangle',
  },
};

export class RomanticAudioController {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private htmlAudio: HTMLAudioElement | null = null;
  private blobUrl: string | null = null;
  private step = 0;

  async start(track: MusicTrack, authToken?: string | null): Promise<void> {
    this.stop();

    if (track.source_type === 'upload' && track.audio_url) {
      if (track.audio_url.startsWith('/api/music/') && authToken) {
        const res = await fetch(track.audio_url, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) throw new Error('Could not load uploaded audio.');
        const blob = await res.blob();
        this.blobUrl = URL.createObjectURL(blob);
        this.htmlAudio = new Audio(this.blobUrl);
      } else {
        this.htmlAudio = new Audio(track.audio_url);
      }
      this.htmlAudio.loop = true;
      this.htmlAudio.volume = 0.65;
      await this.htmlAudio.play();
      return;
    }

    const preset = PRESET_CHORDS[track.preset_key || 'nocturne_rose'] || PRESET_CHORDS.nocturne_rose;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const playNote = () => {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const freq = preset.notes[this.step % preset.notes.length];
      this.step += 1;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = preset.wave;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.7);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 1.8);
    };

    playNote();
    this.timer = window.setInterval(playNote, preset.tempoMs);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.src = '';
      this.htmlAudio = null;
    }
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
    this.step = 0;
  }
}
