export type Species = 'hamster' | 'guinea' | 'chinchilla' | 'rabbit'

export type FoodId =
  | 'pellets' | 'carrot' | 'apple' | 'cucumber' | 'seeds' | 'hay' | 'pepper'
  | 'salad' | 'granola' | 'vitamin' | 'haycake' | 'fruitmix' | 'mush'

export interface FoodDef {
  name: string
  icon: string
  color: number
  satiety: number
  fun: number
  health: number
  price: number // 0 — не продається
  dish?: boolean
}

export const FOODS: Record<FoodId, FoodDef> = {
  pellets: { name: 'Корм', icon: '🟤', color: 0x9a6b3f, satiety: 22, fun: 0, health: 0, price: 0 },
  carrot: { name: 'Морква', icon: '🥕', color: 0xf5821f, satiety: 26, fun: 6, health: 3, price: 6 },
  apple: { name: 'Яблуко', icon: '🍎', color: 0xe03131, satiety: 24, fun: 9, health: 2, price: 8 },
  cucumber: { name: 'Огірок', icon: '🥒', color: 0x51a351, satiety: 18, fun: 5, health: 4, price: 5 },
  seeds: { name: 'Насіння', icon: '🌻', color: 0xf0c040, satiety: 30, fun: 8, health: -1, price: 7 },
  hay: { name: 'Сіно', icon: '🌾', color: 0xc9b458, satiety: 20, fun: 3, health: 3, price: 4 },
  pepper: { name: 'Перець', icon: '🫑', color: 0x2f9e44, satiety: 20, fun: 4, health: 8, price: 10 },
  salad: { name: 'Хрумкий салат', icon: '🥗', color: 0x82c91e, satiety: 55, fun: 20, health: 10, price: 0, dish: true },
  granola: { name: 'Гранола', icon: '🥣', color: 0xd9a05b, satiety: 65, fun: 28, health: 4, price: 0, dish: true },
  vitamin: { name: 'Вітамінна миска', icon: '🥙', color: 0x40c057, satiety: 50, fun: 15, health: 28, price: 0, dish: true },
  haycake: { name: 'Сінний пиріжок', icon: '🥧', color: 0xe8b04a, satiety: 60, fun: 24, health: 12, price: 0, dish: true },
  fruitmix: { name: 'Фруктовий мікс', icon: '🍱', color: 0xff8787, satiety: 58, fun: 32, health: 9, price: 0, dish: true },
  mush: { name: 'Каша-малаша', icon: '🫕', color: 0x8d8566, satiety: 30, fun: -5, health: 0, price: 0, dish: true },
}

export const INGREDIENTS: FoodId[] = ['carrot', 'apple', 'cucumber', 'seeds', 'hay', 'pepper']

export const RECIPES: { a: FoodId; b: FoodId; out: FoodId }[] = [
  { a: 'carrot', b: 'cucumber', out: 'salad' },
  { a: 'apple', b: 'seeds', out: 'granola' },
  { a: 'pepper', b: 'cucumber', out: 'vitamin' },
  { a: 'carrot', b: 'hay', out: 'haycake' },
  { a: 'apple', b: 'carrot', out: 'fruitmix' },
]

export function cookResult(a: FoodId, b: FoodId): FoodId {
  const r = RECIPES.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))
  return r ? r.out : 'mush'
}

export type ItemId =
  | 'house' | 'bottle' | 'wheel' | 'hayrack' | 'ball' | 'chew' | 'tunnel' | 'litter'

export interface ItemDef {
  name: string
  icon: string
  price: number
  desc: string
  /** лише для цих видів */
  species?: Species[]
}

export const ITEMS: Record<ItemId, ItemDef> = {
  chew: { name: 'Гризак', icon: '🪵', price: 40, desc: 'Можна гризти, коли нудно' },
  ball: { name: "М'ячик", icon: '⚽', price: 50, desc: 'Можна штовхати по клітці' },
  house: { name: 'Хатинка', icon: '🏠', price: 60, desc: 'Швидший сон і сховок, коли страшно' },
  bottle: { name: 'Поїлка-пляшечка', icon: '🍼', price: 80, desc: 'Вода витрачається втричі повільніше' },
  litter: { name: 'Лоток', icon: '🚽', price: 90, desc: 'Більшість какульок — в одному місці' },
  hayrack: { name: 'Сінниця', icon: '🌾', price: 100, desc: 'Травоїдні самі їдять сіно, коли голодні', species: ['guinea', 'rabbit', 'chinchilla'] },
  wheel: { name: 'Колесо', icon: '🎡', price: 120, desc: 'Бігати в колесі й веселитися', species: ['hamster', 'chinchilla'] },
  tunnel: { name: 'Тунель', icon: '🌈', price: 140, desc: 'Пробіжки крізь тунель' },
}

export interface SpeciesDef {
  name: string
  /** родовий відмінок множини: «хом'яків» */
  many: string
  icon: string
  blurb: string
  speed: number
  price: number
  /** місць у клітці, які займає дорослий */
  room: number
  /** лазить по поверхах — живе в багатоповерховій клітці */
  climber: boolean
  /** чим купати: пісок, вода або щітка */
  bath: 'sand' | 'water' | 'brush'
  /** від центру до носа і радіус тіла (для зустрічей і розштовхування) */
  reach: number
  radius: number
  /** у скільки разів більша хатинка */
  house: number
  names: { f: string; m: string }
}

/** чи підходить обладнання комусь із мешканців (порожній клітці — усе) */
export function itemFits(id: ItemId, residents: Set<Species>) {
  const only = ITEMS[id].species
  return !only || !residents.size || only.some((sp) => residents.has(sp))
}

export const SPECIES: Record<Species, SpeciesDef> = {
  hamster: {
    name: "Хом'як", many: "хом'яків", icon: '🐹', blurb: 'Маленький, швидкий, щокатий. Обожнює колесо й драбинки.',
    speed: 2.7, price: 120, room: 1, climber: true, bath: 'sand', reach: 0.87, radius: 0.55, house: 1,
    names: { f: 'Хрумка', m: 'Хрумчик' },
  },
  guinea: {
    name: 'Морська свинка', many: 'свинок', icon: '🐷', blurb: 'Поважна, балакуча, від радості підстрибує. Жить не може без сіна.',
    speed: 2.2, price: 160, room: 1.5, climber: false, bath: 'water', reach: 1.2, radius: 0.75, house: 1.2,
    names: { f: 'Пушинка', m: 'Пушок' },
  },
  chinchilla: {
    name: 'Шиншила', many: 'шиншил', icon: '🐭', blurb: 'Найм\'якше хутро на світі. Стрибає по полицях і купається в піску.',
    speed: 3.1, price: 220, room: 1.5, climber: true, bath: 'sand', reach: 1.05, radius: 0.7, house: 1.25,
    names: { f: 'Сніжка', m: 'Попелюх' },
  },
  rabbit: {
    name: 'Кролик', many: 'кроликів', icon: '🐰', blurb: 'Довгі вуха, пухнастий хвостик. Любить простір і не любить драбин.',
    speed: 2.9, price: 200, room: 2, climber: false, bath: 'brush', reach: 1.35, radius: 0.85, house: 1.45,
    names: { f: 'Зайка', m: 'Вуханчик' },
  },
}

/** чи можна цим видам жити в одній клітці: лише однаковим */
export const sameKind = (a: Species, b: Species) => a === b

export const CAGE_H = 4.2
export const CAGE_D = 3.6
/** напівширина клітки за рівнем розширення */
export const CAGE_W = [6, 8.5, 11] as const
/** скільки «місць» у клітці: дорослий хом'як — 1, свинка — 1.5, малюк — половина */
export const CAPACITY = [2, 4, 6] as const
export const EXPAND_PRICE = [150, 300] as const
export const CAGE_PRICE = 250
export const MAX_CAGES = 4
export const MAX_PETS = 12
/** добудувати поверхи з драбинками */
export const TIER_PRICE = 120
/** відстань між столами в кімнаті */
export const SLOT_STEP = 30

/** висота поверхів багатоповерхової клітки */
export const TIER_Y = [0, 2.9, 5.6] as const
export const CAGE_H_TIERED = 7.7

export interface Dims { halfW: number; halfD: number; height: number }

export function cageDims(size: number, tiered = false): Dims {
  return { halfW: CAGE_W[Math.max(0, Math.min(2, size))], halfD: CAGE_D, height: tiered ? CAGE_H_TIERED : CAGE_H }
}

export type Spots = Record<'food' | 'water' | 'house' | 'wheel' | 'hayrack' | 'litter' | 'tunnel' | 'chew', { x: number; z: number }>

/** місця обладнання прив'язані до стінок, тож у ширшій клітці воно розходиться */
export function spots(d: Dims): Spots {
  const W = d.halfW, D = d.halfD
  return {
    food: { x: -W + 1.6, z: D - 1.6 },
    water: { x: -W + 1.3, z: 0.1 },
    house: { x: W - 1.8, z: -D + 1.6 },
    wheel: { x: 0.2, z: -D + 1.0 },
    hayrack: { x: 0.2, z: -D + 0.6 },
    litter: { x: -W + 1.4, z: -D + 1.2 },
    tunnel: { x: W - 2.9, z: D - 1.5 },
    chew: { x: -2.0, z: -D + 0.7 },
  }
}

/** кольори піддону й прутів */
export const CAGE_STYLES = [
  { name: 'Небесна', tray: 0x4dabf7, bars: 0xc7ced6 },
  { name: 'Рожева', tray: 0xf783ac, bars: 0xe9ecef },
  { name: "М'ятна", tray: 0x38d9a9, bars: 0xadb5bd },
  { name: 'Бузкова', tray: 0x9775fa, bars: 0xdee2e6 },
  { name: 'Сонячна', tray: 0xffa94d, bars: 0xced4da },
]

/** столи: стільниця, ніжки, форма */
export const TABLE_STYLES = [
  { name: 'Дубовий', top: 0xa9744f, legs: 0x7a4f32, metal: false },
  { name: 'Білий', top: 0xf1f3f5, legs: 0x868e96, metal: true },
  { name: 'Горіховий', top: 0x6f4a33, legs: 0x4a3122, metal: false },
  { name: 'Сосновий', top: 0xd9b382, legs: 0xb08960, metal: false },
]

/** вік дорослішання, ігрові секунди */
export const ADULT_AGE = 1500
export const PREGNANCY: Record<Species, { dur: number; litter: [number, number] }> = {
  hamster: { dur: 480, litter: [2, 4] },
  guinea: { dur: 720, litter: [1, 3] },
  chinchilla: { dur: 840, litter: [1, 2] },
  rabbit: { dur: 600, litter: [2, 4] },
}
/** відпочинок мами після пологів, перш ніж знову можна */
export const REST_AFTER_BIRTH = 600

export const BABY_NAMES = {
  f: ['Ромашка', 'Ірис', 'Булочка', 'Кнопка', 'Вишенька', 'Зефірка', 'Плюшка', 'Ягідка', 'Сонечко', 'Пушинка', 'Квасолька', 'Лиска'],
  m: ['Горішок', 'Пиріжок', 'Бобик', 'Кекс', 'Сухарик', 'Тофі', 'Мармелад', 'Шкварчик', 'Фундук', 'Пряник', 'Кексик', 'Каштан'],
}
