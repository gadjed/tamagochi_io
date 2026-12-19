// Генетика зовнішності: окрас, шерсть, очі, пропорції. Чиста логіка — для тестів і збережень
import type { Species } from './config'

export type Pattern =
  | 'self' | 'agouti' | 'banded' | 'spot' | 'roan'
  | 'dutch' | 'tort' | 'tricolor' | 'himalayan'
export type Hair = 'short' | 'long' | 'rosette'
export type EyeColor = 'black' | 'ruby' | 'red'

export interface Look {
  pattern: Pattern
  /** назва основного кольору */
  colorName: string
  main: number
  /** світле черевце */
  light: number
  /** другий колір: темний хребет, плями, «точки» гімалайця */
  second: number
  white: number
  eye: EyeColor
  hair: Hair
  /** ніс, вуха зсередини, лапки */
  skin: number
  size: number
  chub: number
  ears: number
  eyeSize: number
  whiskers: number
  /** зерно для плям */
  noise: number
  /** вислі вуха (у кроликів) */
  lop?: boolean
}

interface Coat { name: string; main: number; light: number; dark: number; ruby?: number }

const HAMSTER_COATS: Coat[] = [
  { name: 'золотистий', main: 0xd98b3a, light: 0xfff0d9, dark: 0x8a5524 },
  { name: 'кремовий', main: 0xf0cf9a, light: 0xfff8ec, dark: 0xc99a5c, ruby: 0.4 },
  { name: 'чорний', main: 0x2e2622, light: 0x5c4d43, dark: 0x1a1513 },
  { name: 'корицевий', main: 0xcc7a3e, light: 0xffeedd, dark: 0x9a5426, ruby: 0.7 },
  { name: 'димчастий', main: 0x9a9ba0, light: 0xf2f2f2, dark: 0x5c5e63 },
  { name: 'шоколадний', main: 0x6b4330, light: 0xd9bfa8, dark: 0x4a2c1f },
  { name: 'медовий', main: 0xe3a857, light: 0xfff5e6, dark: 0xb37a35 },
]

const GUINEA_COATS: Coat[] = [
  { name: 'рудий', main: 0xd4823b, light: 0xf2c48a, dark: 0x8f4f1f },
  { name: 'чорний', main: 0x2a2422, light: 0x4a403c, dark: 0x151110 },
  { name: 'шоколадний', main: 0x5e3a28, light: 0x8c6450, dark: 0x3b2318 },
  { name: 'кремовий', main: 0xecd2a8, light: 0xfaf0dd, dark: 0xc4a372, ruby: 0.35 },
  { name: 'лимонний', main: 0xf0c870, light: 0xfbe9bb, dark: 0xc79a3c },
  { name: 'бузковий', main: 0xb3a5a5, light: 0xdcd2d0, dark: 0x7e7070, ruby: 0.5 },
  { name: 'агуті', main: 0x8f6639, light: 0xd6b07a, dark: 0x3d2a1a },
]

const CHINCHILLA_COATS: Coat[] = [
  { name: 'стандартний сірий', main: 0x8d9096, light: 0xf4f4f2, dark: 0x4e5258 },
  { name: 'бежевий', main: 0xd9c1a0, light: 0xf8f0e4, dark: 0xa88d6c, ruby: 0.6 },
  { name: 'чорний оксамит', main: 0x3c3d42, light: 0xeeeeec, dark: 0x1c1c20 },
  { name: 'фіолетовий', main: 0x9d93a6, light: 0xf2eff4, dark: 0x6d6478 },
  { name: 'ебоні', main: 0x2b2a2c, light: 0x4a494c, dark: 0x161517 },
  { name: 'білий вілсон', main: 0xf1efea, light: 0xffffff, dark: 0xc9c6c0 },
]

const RABBIT_COATS: Coat[] = [
  { name: 'сірий заєць', main: 0x8a7158, light: 0xe8dccb, dark: 0x4a3a2c },
  { name: 'чорний', main: 0x29231f, light: 0x4d433c, dark: 0x141110 },
  { name: 'білий', main: 0xf6f2ea, light: 0xffffff, dark: 0xd8d2c8, ruby: 0.7 },
  { name: 'рудий', main: 0xd88a43, light: 0xf6d9b2, dark: 0x9c5a24 },
  { name: 'блакитний', main: 0x7d838f, light: 0xd9dbe0, dark: 0x4c515b },
  { name: 'шоколадний', main: 0x5a3b2b, light: 0x9c7a63, dark: 0x352218 },
  { name: 'палевий', main: 0xe2c79b, light: 0xfaefdc, dark: 0xb79664 },
]

/** папужки: main — тіло, light — «маска» на голові, dark — хвилясті смужки на крилах */
const BUDGIE_COATS: Coat[] = [
  { name: 'зелений', main: 0x5fbf3f, light: 0xf4dc3c, dark: 0x1d1d1b },
  { name: 'блакитний', main: 0x4aa3df, light: 0xf4f6f8, dark: 0x1d1d1b },
  { name: 'фіолетовий', main: 0x8e6cc8, light: 0xf4f6f8, dark: 0x22202a },
  { name: 'оливковий', main: 0x8a9a3c, light: 0xf0d64a, dark: 0x262618 },
  { name: 'сірий', main: 0x9aa0a6, light: 0xf2f2f2, dark: 0x2a2b2d },
  { name: 'жовтий лютино', main: 0xf4dc3c, light: 0xfff3a0, dark: 0xe3c440, ruby: 1 },
  { name: 'білий альбінос', main: 0xf6f6f4, light: 0xffffff, dark: 0xdcdcd8, ruby: 1 },
]

const COATS: Record<Species, Coat[]> = {
  hamster: HAMSTER_COATS, guinea: GUINEA_COATS, chinchilla: CHINCHILLA_COATS, rabbit: RABBIT_COATS, budgie: BUDGIE_COATS,
}

const WHITE = 0xfbf7f1

const PATTERNS: Record<Species, [Pattern, number][]> = {
  hamster: [['self', 3], ['agouti', 3], ['banded', 2], ['spot', 1.5], ['roan', 1]],
  guinea: [['self', 2], ['dutch', 2], ['tort', 1.5], ['tricolor', 2], ['himalayan', 1], ['agouti', 1.5], ['roan', 1]],
  // у шиншил «агуті» — це стандартне забарвлення: темніша спина, біле черевце
  chinchilla: [['agouti', 4], ['self', 2.5], ['spot', 1.5]],
  rabbit: [['agouti', 2], ['self', 2.5], ['dutch', 1.5], ['spot', 1.5], ['himalayan', 1]],
  // папужки: звичайні й строкаті («пайд» — світлі плями на тілі)
  budgie: [['self', 4], ['spot', 1.5]],
}

const HAIR: Record<Species, [Hair, number][]> = {
  hamster: [['short', 7], ['long', 3]],
  guinea: [['short', 5], ['rosette', 3], ['long', 2]],
  chinchilla: [['short', 1]],
  rabbit: [['short', 7], ['long', 2]],
  budgie: [['short', 1]],
}

export const PATTERN_NAMES: Record<Pattern, string> = {
  self: 'однотонний',
  agouti: 'агуті',
  banded: 'з поясом',
  spot: 'плямистий',
  roan: 'роан',
  dutch: 'голландський',
  tort: 'черепаховий',
  tricolor: 'триколірний',
  himalayan: 'гімалайський',
}

export const HAIR_NAMES: Record<Hair, string> = { short: 'гладка', long: 'довга', rosette: 'абісінська, з розетками' }
export const EYE_NAMES: Record<EyeColor, string> = { black: 'чорні', ruby: 'рубінові', red: 'червоні' }

function pick<T>(rnd: () => number, opts: [T, number][]): T {
  let r = rnd() * opts.reduce((n, o) => n + o[1], 0)
  for (const [v, w] of opts) if ((r -= w) <= 0) return v
  return opts[opts.length - 1][0]
}

const range = (rnd: () => number, a: number, b: number) => a + rnd() * (b - a)

/** невелике випадкове відхилення яскравості й відтінку, щоб двох однакових не було */
export function jitter(c: number, rnd: () => number, amt = 0.06) {
  const k = 1 + (rnd() * 2 - 1) * amt
  const ch = (shift: number) => {
    const v = ((c >> shift) & 255) * k * (1 + (rnd() * 2 - 1) * amt * 0.4)
    return Math.max(0, Math.min(255, Math.round(v)))
  }
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** детермінований генератор (mulberry32) — вигляд відтворюється із зерна */
export function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const isLight = (c: number) => ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11 > 150

export function rollLook(species: Species, rnd: () => number = Math.random): Look {
  const coats = COATS[species]
  const pattern = pick(rnd, PATTERNS[species])
  let coat = coats[Math.floor(rnd() * coats.length)]
  if (species === 'chinchilla' && pattern === 'spot') coat = coats[0]
  if (species === 'chinchilla' && pattern === 'agouti' && rnd() < 0.7) coat = coats[0]
  if (species === 'rabbit' && pattern === 'agouti') coat = coats[0]
  // агуті буває лише в «диких» кольорах
  if (pattern === 'agouti' && species === 'hamster' && !['золотистий', 'корицевий', 'димчастий', 'медовий'].includes(coat.name)) {
    coat = coats[0]
  }
  if (pattern === 'agouti' && species === 'guinea') coat = coats[6]
  const others = coats.filter((c) => c !== coat && c.name !== 'агуті')
  let other = others[Math.floor(rnd() * others.length)]
  if (pattern === 'tort' && isLight(coat.main) === isLight(other.main)) {
    // черепаховий — це контраст темного й рудого
    other = isLight(coat.main) ? coats[1] : coats[0]
  }

  let second = coat.dark
  if (pattern === 'tort' || pattern === 'tricolor') second = other.main
  if (pattern === 'himalayan') second = rnd() < 0.6 ? 0x2a2422 : 0x5e3a28

  let eye: EyeColor = 'black'
  if (pattern === 'himalayan') eye = 'red'
  else if (species === 'rabbit' && coat.name === 'білий' && pattern === 'self' && rnd() < 0.6) eye = 'red'
  else if (coat.ruby && rnd() < coat.ruby) eye = 'ruby'
  else if (pattern === 'spot' && rnd() < 0.25) eye = 'ruby'

  const darkCoat = !isLight(coat.main) && pattern !== 'himalayan' && pattern !== 'dutch' && pattern !== 'tricolor'
  const skin = darkCoat && rnd() < 0.6 ? jitter(0x6e5c57, rnd) : jitter(0xf0a8a0, rnd)
  const hair = pick(rnd, HAIR[species])

  return {
    pattern,
    colorName: pattern === 'himalayan' ? (second === 0x2a2422 ? 'чорні точки' : 'шоколадні точки') : coat.name,
    main: jitter(coat.main, rnd),
    light: jitter(coat.light, rnd, 0.03),
    second: jitter(second, rnd),
    white: jitter(WHITE, rnd, 0.015),
    eye,
    hair,
    skin,
    size: range(rnd, 0.92, 1.08),
    chub: range(rnd, 0.92, 1.12),
    ears: range(rnd, 0.85, 1.2),
    eyeSize: range(rnd, 0.9, 1.15),
    whiskers: range(rnd, 0.8, 1.25),
    noise: Math.floor(rnd() * 1e9),
    ...(species === 'rabbit' ? { lop: rnd() < 0.35 } : {}),
  }
}

export function describeLook(l: Look) {
  return `${PATTERN_NAMES[l.pattern]}, ${l.colorName} · шерсть ${HAIR_NAMES[l.hair]} · очі ${EYE_NAMES[l.eye]}${l.lop ? ' · вислоухий' : ''}`
}
