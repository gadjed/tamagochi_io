// Звуки: справжні записи тваринок (public/sounds), решта синтезується WebAudio
import type { Species } from './config'
export type SoundId =
  | 'squeak' | 'crunch' | 'creak' | 'purr' | 'splash' | 'sand' | 'slurp'
  | 'success' | 'fail' | 'plop' | 'happy' | 'bonk' | 'love' | 'birth' | 'meow' | 'brush'

const MUTE_KEY = 'tamagochi_io.muted'

/** що «каже» тваринка */
export type Voice = 'squeak' | 'call' | 'talk' | 'eat' | 'hay' | 'spar' | 'baby' | 'run' | 'wheel' | 'toy' | 'gnaw'
export type CatVoice = 'meow' | 'purr' | 'eat' | 'drink' | 'scratch'

interface SampleDef { files: string[]; /** найдовший шматок, с */ max: number; vol: number }

const S = (files: string[], max = 2.5, vol = 0.8): SampleDef => ({ files, max, vol: vol * 0.6 })

/** банк записів: для довгих файлів грається випадковий шматок */
const BANK: Record<string, SampleDef> = {
  'hamster:squeak': S(['hamster/squeak1', 'hamster/squeak2'], 1.4),
  'hamster:call': S(['hamster/squeak1'], 1.2, 0.6),
  'hamster:talk': S(['hamster/rustle', 'hamster/scratch'], 2.5, 0.45),
  'hamster:spar': S(['hamster/squeak2'], 1.2),
  'hamster:baby': S(['hamster/squeak1'], 1, 0.5),
  'hamster:run': S(['hamster/run1', 'hamster/run2'], 1.2, 0.5),
  'hamster:wheel': S(['hamster/wheel'], 4, 0.5),
  'hamster:toy': S(['hamster/toy'], 2, 0.5),
  'hamster:gnaw': S(['hamster/scratch'], 3, 0.7),
  'guinea:squeak': S(['guinea/squeak1', 'guinea/squeak2', 'guinea/squeak3'], 1.5),
  'guinea:call': S(['guinea/call', 'guinea/wheek'], 3),
  'guinea:talk': S(['guinea/talk', 'guinea/idle'], 3, 0.6),
  'guinea:eat': S(['guinea/eat'], 2.5, 0.6),
  'guinea:hay': S(['guinea/hay', 'guinea/eat'], 3, 0.6),
  'guinea:spar': S(['guinea/squeak3', 'guinea/wheek'], 1.5),
  'guinea:baby': S(['guinea/squeak2'], 1, 0.6),
  'chinchilla:squeak': S(['chinchilla/scared', 'chinchilla/cry'], 1.5),
  'chinchilla:call': S(['chinchilla/talk'], 2.5, 0.6),
  'chinchilla:talk': S(['chinchilla/talk'], 2.5, 0.5),
  'chinchilla:spar': S(['chinchilla/grumble'], 2),
  'chinchilla:baby': S(['chinchilla/baby1', 'chinchilla/baby2'], 2, 0.6),
  'rabbit:squeak': S(['rabbit/grumble'], 1.2),
  'rabbit:call': S(['rabbit/talk1', 'rabbit/talk2'], 2.5, 0.6),
  'rabbit:talk': S(['rabbit/talk1', 'rabbit/talk2'], 2.5, 0.5),
  'rabbit:eat': S(['rabbit/eat1', 'rabbit/eat2'], 2.5, 0.7),
  'rabbit:hay': S(['rabbit/eat2'], 3, 0.7),
  'rabbit:spar': S(['rabbit/grumble'], 2),
  'rabbit:baby': S(['rabbit/babies'], 2.5, 0.6),
  'cat:meow': S(['cat/meow1', 'cat/meow2', 'cat/meow3'], 2.2),
  'cat:purr': S(['cat/purr'], 2, 0.9),
  'cat:eat': S(['cat/eat1', 'cat/eat2', 'cat/eat3'], 3, 0.6),
  'cat:drink': S(['cat/drink'], 3, 0.6),
  'cat:scratch': S(['cat/scratch'], 2.5, 0.5),
}

function readMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1' } catch { return false }
}

class Sound {
  private ctx?: AudioContext
  private noiseBuf?: AudioBuffer
  private last: Partial<Record<SoundId, number>> = {}
  muted = readMuted()
  /** гучність поточного синтезованого звуку (за відстанню) */
  private k = 1
  played: string[] = []
  private buffers = new Map<string, AudioBuffer | 'loading' | 'failed'>()

  /** браузер дозволяє звук лише після дії користувача */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate)
      const d = this.noiseBuf.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    if (!this.buffers.size) for (const d of Object.values(BANK)) d.files.forEach((f) => this.load(f))
  }

  private load(file: string) {
    if (this.buffers.has(file) || !this.ctx) return
    this.buffers.set(file, 'loading')
    fetch(`${import.meta.env.BASE_URL}sounds/${file}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => this.ctx!.decodeAudioData(b))
      .then((buf) => this.buffers.set(file, buf))
      .catch(() => this.buffers.set(file, 'failed'))
  }

  /** справжній запис; false — ще не завантажено або немає (тоді хай звучить синтез) */
  private sample(key: string, vol: number, every: number) {
    const def = BANK[key]
    if (!def || this.muted || !this.ctx || this.ctx.state !== 'running') return false
    if (vol < 0.02) return true
    const now = this.ctx.currentTime
    const lastKey = key as SoundId
    if (now - (this.last[lastKey] ?? -999) < every) return true
    const file = def.files[Math.floor(Math.random() * def.files.length)]
    const buf = this.buffers.get(file)
    if (!(buf instanceof AudioBuffer)) return false
    this.last[lastKey] = now
    this.played.push(key)
    if (this.played.length > 200) this.played.shift()
    const c = this.ctx, t = c.currentTime
    const dur = Math.min(def.max, buf.duration)
    const offset = buf.duration > dur ? Math.random() * (buf.duration - dur) : 0
    const src = c.createBufferSource(), g = c.createGain()
    src.buffer = buf
    const v = Math.max(0.0002, def.vol * vol)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + 0.04)
    g.gain.setValueAtTime(v, t + Math.max(0.05, dur - 0.25))
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(g).connect(c.destination)
    src.start(t, offset, dur)
    return true
  }

  /** голос тваринки; vol — гучність з урахуванням відстані до камери */
  voice(species: Species, v: Voice, vol = 1, every = 0) {
    if (species === 'budgie') return this.chirp(v, vol, every)
    return this.sample(`${species}:${v}`, vol, every)
  }

  private lastChirp = -999
  /** папужка: записів нема — щебет синтезом, кілька швидких висвистів угору-вниз */
  private chirp(v: Voice, vol: number, every: number) {
    // їсть, гризе, бігає — не щебече: хай звучить звичайний синтез (хрумкіт)
    if (v === 'eat' || v === 'hay' || v === 'gnaw' || v === 'run' || v === 'wheel' || v === 'toy') return false
    const c = this.ctx
    if (this.muted || !c || c.state !== 'running' || vol < 0.02) return true
    if (c.currentTime - this.lastChirp < Math.max(every, 0.25)) return true
    this.lastChirp = c.currentTime
    const n = v === 'talk' ? 3 + Math.floor(Math.random() * 4) : v === 'baby' ? 2 : v === 'spar' ? 4 : 1 + Math.floor(Math.random() * 2)
    const base = v === 'baby' ? 3400 : v === 'spar' ? 2000 : 2600
    let d = 0
    for (let i = 0; i < n; i++) {
      const f = base * (0.85 + Math.random() * 0.4), len = 0.05 + Math.random() * 0.07
      const up = Math.random() < 0.6
      this.tone('sine', up ? f : f * 1.35, up ? f * 1.35 : f, len, 0.05 * vol, d)
      d += len + 0.02 + Math.random() * 0.05
    }
    return true
  }

  catVoice(v: CatVoice, vol = 1, every = 0) {
    return this.sample(`cat:${v}`, vol, every)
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
    vol = Math.max(0.0002, vol * this.k)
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
    g.gain.setValueAtTime(Math.max(0.0002, vol * this.k), t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(c.destination)
    src.start(t, Math.random() * 0.5, dur + 0.02)
  }

  /** every — мінімальна пауза (с) між повторами цього звуку */
  play(id: SoundId, every = 0, vol = 1) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || vol < 0.02) return
    const now = this.ctx.currentTime
    if (now - (this.last[id] ?? -999) < every) return
    this.last[id] = now
    this.k = vol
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
      case 'bonk':
        // мультяшний «бумц» рукавичкою
        this.tone('square', 260, 90, 0.11, 0.05)
        this.noise('lowpass', 900, 0.08, 0.1)
        this.tone('sine', 1800, 2600, 0.08, 0.03, 0.05)
        break
      case 'love':
        ;[660, 880].forEach((f, i) => this.tone('sine', f, f * 1.08, 0.3, 0.06, i * 0.18))
        break
      case 'meow':
        // «мяу»: голос піднімається й опускається
        this.tone('triangle', 520, 780, 0.18, 0.12)
        this.tone('triangle', 780, 430, 0.32, 0.12, 0.16)
        break
      case 'brush':
        this.noise('highpass', 3500, 0.12, 0.05)
        break
      case 'birth':
        ;[523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.25, 0.08, i * 0.12))
        for (let i = 0; i < 3; i++) this.tone('triangle', 1800, 3000, 0.1, 0.05, 0.6 + i * 0.13)
        break
    }
  }
}

export const sound = new Sound()
