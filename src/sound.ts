// Усі звуки синтезуються WebAudio — без аудіофайлів
export type SoundId =
  | 'squeak' | 'crunch' | 'creak' | 'purr' | 'splash' | 'sand' | 'slurp'
  | 'success' | 'fail' | 'plop' | 'happy'

const MUTE_KEY = 'tamagochi_io.muted'

function readMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1' } catch { return false }
}

class Sound {
  private ctx?: AudioContext
  private noiseBuf?: AudioBuffer
  private last: Partial<Record<SoundId, number>> = {}
  muted = readMuted()
  played: SoundId[] = []

  /** браузер дозволяє звук лише після дії користувача */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate)
      const d = this.noiseBuf.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  toggle() {
    this.muted = !this.muted
    try { localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0') } catch { /* без збереження */ }
    return this.muted
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay
    const o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(to, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 3))
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(c.destination)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  private noise(type: BiquadFilterType, freq: number, dur: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    src.buffer = this.noiseBuf!
    f.type = type
    f.frequency.value = freq
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(c.destination)
    src.start(t, Math.random() * 0.5, dur + 0.02)
  }

  /** every — мінімальна пауза (с) між повторами цього звуку */
  play(id: SoundId, every = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    if (now - (this.last[id] ?? -999) < every) return
    this.last[id] = now
    this.played.push(id)
    if (this.played.length > 200) this.played.shift()
    switch (id) {
      case 'squeak':
        this.tone('triangle', 1400, 2600, 0.12, 0.09)
        this.tone('triangle', 1700, 2900, 0.14, 0.08, 0.15)
        break
      case 'happy':
        for (let i = 0; i < 3; i++) this.tone('sine', 900 + i * 180, 1500 + i * 200, 0.1, 0.06, i * 0.11)
        break
      case 'crunch':
        for (let i = 0; i < 3; i++) this.noise('bandpass', 2500 + Math.random() * 1500, 0.06, 0.12, i * 0.09)
        break
      case 'slurp':
        this.tone('sine', 420, 700, 0.09, 0.045)
        break
      case 'creak':
        this.tone('sawtooth', 620, 840, 0.16, 0.018)
        break
      case 'purr':
        for (let i = 0; i < 6; i++) this.tone('triangle', 190, 150, 0.07, 0.05, i * 0.075)
        break
      case 'splash':
        this.noise('lowpass', 1800, 0.3, 0.09)
        this.tone('sine', 500, 1100, 0.12, 0.035, 0.08)
        break
      case 'sand':
        this.noise('highpass', 3500, 0.28, 0.07)
        break
      case 'success':
        ;[523, 659, 784].forEach((f, i) => this.tone('sine', f, f, 0.22, 0.09, i * 0.1))
        break
      case 'fail':
        this.tone('triangle', 420, 240, 0.35, 0.07)
        break
      case 'plop':
        this.tone('sine', 380, 120, 0.14, 0.08)
        break
    }
  }
}

export const sound = new Sound()
