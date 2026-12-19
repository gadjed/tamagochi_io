import { ADULT_AGE, INGREDIENTS, SPECIES, type FoodId, type ItemId, type OwnedId, type PlaceId, type Placement, type Species } from './config'
import { APP_VERSION } from './release'
import type { Heap } from './heaps'
import type { Rehomed } from './rehome'
import { FEEDER_STOCK, makeCat, randomToy, traitsOf, type CatGear, type CatSex, type CatToy } from './cats'
import type { DecorItem } from './decor'
import { emptyGoals, type Goals } from './goals'
import { rollLook, seeded, type Look } from './look'

export interface Traits {
  bravery: number
  curiosity: number
  gluttony: number
  playfulness: number
  affection: number
}

export interface Stats {
  satiety: number
  hydration: number
  energy: number
  fun: number
  health: number
  trust: number
  bowel: number
  fur: number
}

export type TrickId = 'stand' | 'spin' | 'jump'
export type Sex = 'f' | 'm'

export interface Pregnancy {
  /** ігрові секунди від зачаття */
  t: number
  dur: number
  father: number
}

export interface Pet {
  id: number
  name: string
  species: Species
  sex: Sex
  seed: number
  traits: Traits
  fav: FoodId
  hated: FoodId
  discovered: { fav: boolean; hated: boolean }
  stats: Stats
  tricks: Record<TrickId, number>
  look: Look
  /** вік в ігрових секундах */
  age: number
  cage: number
  pregnancy: Pregnancy | null
  /** секунди відпочинку після пологів */
  rest: number
  /** [мама, тато] */
  parents?: [number, number]
  /** гуляє по квартирі (cage — клітка, куди повертатися) */
  roam?: boolean
  /** скільки разів спробували взяти на руки без довіри (зі спроби в спробу звикає) */
  grabTries?: number
  /** стерилізована у ветеринара: малюків не буде, спокійніша */
  fixed?: boolean
}

export interface Cage {
  id: number
  /** місце в кімнаті: стіл №slot */
  slot: number
  /** рівень розширення 0…2 */
  size: number
  /** 1 — багатоповерхова, з полицями й драбинками */
  tiers: number
  style: number
  table: number
  owned: OwnedId[]
  /** куди гравець переставив предмети; без запису — на звичному місці */
  place?: Partial<Record<PlaceId, Placement>>
  /** y — на меблях у квартирі (диван, ліжко); без y — на підлозі */
  poops: { x: number; z: number; y?: number }[]
  /** норки в підстилці, які нарили хом'яки (h < 0) (локальні координати клітки) */
  heaps?: Heap[]
  dirt: number
  water: number
  hay: number
  /** корм у мисці 0…100: насипають кліком корму по мисці, тваринки їдять самі */
  food?: number
  /** пташина клітка: висока, з жердинками; живуть лише птахи */
  bird?: boolean
  /** яйця, які знесли птахи (у гнізді або на дні) */
  eggs?: Egg[]
}

/** яйце: гріють, сидячи на ньому; зігріли досить — вилуплюється пташеня */
export interface Egg {
  id: number
  /** мама й тато */
  mom: number
  dad: number
  /** скільки секунд уже гріли */
  warm: number
  /** де лежить (у гнізді — біля нього) */
  x: number
  z: number
}

/** домашній котик: живе на волі, має свої миски */
export interface Cat {
  id: number
  name: string
  sex: CatSex
  seed: number
  /** вік, ігрові секунди (кошеня — до CAT_ADULT) */
  age: number
  stats: { satiety: number; hydration: number; energy: number; fun: number; bowel?: number }
  /** вагітна кішка */
  pregnancy?: { t: number; dur: number; father: number }
  /** відпочинок після пологів, с */
  rest?: number
  /** мама кошеняти */
  mom?: number
  /** улюблена іграшка: її котик обирає частіше й грається довше */
  fav?: CatToy
  /** стерилізований: кошенят не буде, рідше бʼється */
  fixed?: boolean
  /** характер, як у тваринок: ласкавий терпить гладження довше, грайливий — ганяє іграшки, цікавий — лазить усюди */
  traits?: Traits
}

/** старе збереження: один котик зі своїми мисками */
interface LegacyCat { name: string; seed: number; bowl: number; water: number; stats: Cat['stats'] }

export interface Save {
  v: 2
  seed: number
  pets: Pet[]
  cages: Cage[]
  coins: number
  inventory: Partial<Record<FoodId, number>>
  recipes: FoodId[]
  /** стосунки пари: ключ relKey(a, b), −100…100 */
  relations: Record<string, number>
  nextId: number
  selected: number
  lastSeen: number
  goals: Goals
  /** котики квартири: їх купують у магазині, а пара різної статі заводить кошенят */
  cats: Cat[]
  /** старе збереження (лише для міграції) */
  cat?: LegacyCat
  /** спільні котячі миски: заповненість 0…100 */
  catBowls: { bowl: number; water: number }
  /** запас корму в автокормушці: скільки «їжі» лишилось (коштує монет, поповнюється кліком їжею) */
  feederStock?: number
  /** речі для котиків, які треба поставити в квартиру (подарунок старим збереженням) */
  giftGear?: CatGear[]
  /** підлога квартири як «клітка»: предмети, які винесли з кліток, і какульки з вигулу */
  room?: Cage
  /** що назбирано в совок: какульки й залишки їжі — до смітника */
  scoop?: { poops: number; food: FoodId[] }
  /** посуд і книжки на меблях квартири (їх переставляють, а котик скидає); порожньо — ще не розставлено */
  decor?: DecorItem[]
  /** налаштування гравця */
  settings?: { free?: boolean; noBreed?: boolean }
  /** до коли (мс, реальний час) діють антизаплідні таблетки — для всіх тваринок і котиків */
  pill?: number
  /** хто поїхав у нову родину — і листівки від них */
  rehomed?: Rehomed[]
  /** версія гри, яка востаннє зберігала гру */
  ver?: string
}

const KEY = 'tamagochi_io.save'

export function makeTraits(rnd: () => number): Traits {
  const trait = () => Math.round(10 + rnd() * 85)
  return { bravery: trait(), curiosity: trait(), gluttony: trait(), playfulness: trait(), affection: trait() }
}

export function pickTastes(rnd: () => number) {
  const pool = [...INGREDIENTS]
  const fav = pool.splice(Math.floor(rnd() * pool.length), 1)[0]
  const hated = pool[Math.floor(rnd() * pool.length)]
  return { fav, hated }
}

export interface PetOpts { sex?: Sex; look?: Look; age?: number; cage?: number; traits?: Traits }

export function makePet(s: Save, species: Species, name: string, rnd: () => number = Math.random, o: PetOpts = {}): Pet {
  const { fav, hated } = pickTastes(rnd)
  return {
    id: s.nextId++,
    name,
    species,
    sex: o.sex ?? (rnd() < 0.5 ? 'f' : 'm'),
    seed: Math.floor(rnd() * 1e9),
    traits: o.traits ?? makeTraits(rnd),
    fav,
    hated,
    discovered: { fav: false, hated: false },
    stats: { satiety: 55, hydration: 70, energy: 85, fun: 55, health: 100, trust: 30, bowel: 30, fur: 90 },
    tricks: { stand: 0, spin: 0, jump: 0 },
    look: o.look ?? rollLook(species, rnd),
    age: o.age ?? ADULT_AGE,
    cage: o.cage ?? s.cages[0]?.id ?? 0,
    pregnancy: null,
    rest: 0,
  }
}

export function makeCage(s: Save, slot: number, style = slot % 5, table = slot % 4, tiers = 0): Cage {
  return { id: s.nextId++, slot, size: 0, tiers, style, table, owned: [], poops: [], dirt: 5, water: 100, hay: 100, food: 100 }
}

/** скільки вміщає совок */
export const SCOOP_CAP = 10

export const scoopLoad = (s: Save) => (s.scoop ? s.scoop.poops + s.scoop.food.length : 0)

/** підлога квартири: свій «піддон» для предметів і какульок */
export function makeRoom(): Cage {
  return { id: -1, slot: -1, size: 0, tiers: 0, style: 0, table: 0, owned: [], place: {}, poops: [], dirt: 0, water: 0, hay: 0 }
}

export function newGame(
  species: Species, name: string, rnd: () => number = Math.random, look?: Look, sex?: Sex,
): Save {
  const s: Save = {
    v: 2,
    seed: Math.floor(rnd() * 1e9),
    pets: [],
    cages: [],
    coins: 100,
    inventory: { carrot: 2, apple: 1, cucumber: 2 },
    recipes: [],
    relations: {},
    nextId: 1,
    selected: 0,
    lastSeen: Date.now(),
    goals: emptyGoals(),
    // котика ще нема: його купують у магазині
    cats: [],
    catBowls: { bowl: 0, water: 0 },
    room: makeRoom(),
    scoop: { poops: 0, food: [] },
  }
  // хом'якам і шиншилам одразу — багатоповерхова клітка з драбинками; папужкам — пташина
  const cage = makeCage(s, 0, 0, 0, SPECIES[species].climber && !SPECIES[species].bird ? 1 : 0)
  if (SPECIES[species].bird) cage.bird = true
  s.cages.push(cage)
  const pet = makePet(s, species, name, rnd, { look, sex, cage: cage.id })
  s.pets.push(pet)
  s.selected = pet.id
  return s
}

/** збереження v0.1–v0.4: одна тваринка, поля клітки лежали прямо в корені */
interface SaveV1 {
  v: 1
  species: Species
  name: string
  seed: number
  traits: Traits
  fav: FoodId
  hated: FoodId
  discovered: { fav: boolean; hated: boolean; recipes: FoodId[] }
  stats: Stats & { fur?: number }
  dirt: number
  water: number
  hay: number
  coins: number
  inventory: Partial<Record<FoodId, number>>
  owned: ItemId[]
  poops: { x: number; z: number }[]
  lastSeen: number
  tricks?: Record<TrickId, number>
  goals?: Goals
  look?: Look
}

export function fromV1(o: SaveV1): Save {
  const cage: Cage = {
    id: 1, slot: 0, size: 0, tiers: 0, style: 0, table: 0,
    owned: o.owned, poops: o.poops, dirt: o.dirt, water: o.water, hay: o.hay,
  }
  const rnd = seeded(o.seed ^ 0x5a5a)
  const pet: Pet = {
    id: 2,
    name: o.name,
    species: o.species,
    sex: rnd() < 0.5 ? 'f' : 'm',
    seed: o.seed,
    traits: o.traits,
    fav: o.fav,
    hated: o.hated,
    discovered: { fav: o.discovered.fav, hated: o.discovered.hated },
    stats: { ...o.stats, fur: o.stats.fur ?? 90 },
    tricks: Object.assign({ stand: 0, spin: 0, jump: 0 }, o.tricks),
    // до v0.4 вигляд залежав лише від seed — генеруємо з нього ж, щоб тваринка була сталою
    look: o.look ?? rollLook(o.species, seeded(o.seed)),
    age: ADULT_AGE,
    cage: 1,
    pregnancy: null,
    rest: 0,
  }
  return {
    v: 2,
    seed: o.seed,
    pets: [pet],
    cages: [cage],
    coins: o.coins,
    inventory: o.inventory,
    recipes: o.discovered.recipes ?? [],
    relations: {},
    nextId: 3,
    selected: 2,
    lastSeen: o.lastSeen,
    goals: Object.assign(emptyGoals(), o.goals),
    cats: [],
    catBowls: { bowl: 0, water: 0 },
  }
}

/** режим «Без грошей»: усе купується, монети не витрачаються */
export const canPay = (s: Save, price: number) => !!s.settings?.free || s.coins >= price

export function pay(s: Save, price: number) {
  if (!s.settings?.free) s.coins -= price
}

/** доповнює збереження зі старіших версій */
export function migrate(raw: Save | SaveV1): Save {
  const s = raw.v === 1 ? fromV1(raw) : raw
  s.goals = Object.assign(emptyGoals(), s.goals)
  for (const p of s.pets) {
    p.tricks = Object.assign({ stand: 0, spin: 0, jump: 0 }, p.tricks)
    p.look ??= rollLook(p.species, seeded(p.seed))
  }
  for (const c of s.cages) {
    c.tiers ??= 0
    // миска з кормом з'явилась у 0.12.11: старим кліткам — насипано
    c.food ??= 100
  }
  // колись котик жив у квартирі одразу, з лежанкою: він лишається, лежанка — теж
  if (!s.cats) {
    const old = s.cat
    s.cats = old ? [makeCat(s.nextId++, seeded(old.seed), 'm', { name: old.name, seed: old.seed, stats: old.stats })] : []
    s.catBowls = { bowl: old?.bowl ?? 0, water: old?.water ?? 0 }
    if (old) s.giftGear = ['catbed']
    delete s.cat
  }
  s.catBowls ??= { bowl: 0, water: 0 }
  s.feederStock ??= FEEDER_STOCK
  for (const c of s.cats) {
    c.fav ??= randomToy(seeded(c.seed))
    // характер котикам — з 0.12.15: старим — сталий, із вигляду (seed)
    c.traits ??= traitsOf(c)
  }
  s.room ??= makeRoom()
  s.scoop ??= { poops: 0, food: [] }
  s.settings ??= {}
  if (!s.pets.some((p) => p.id === s.selected)) s.selected = s.pets[0]?.id ?? 0
  return s
}

export function load(): Save | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Save | SaveV1
    return s.v === 1 || s.v === 2 ? migrate(s) : null
  } catch {
    return null
  }
}

export function persist(s: Save) {
  s.lastSeen = Date.now()
  s.ver = APP_VERSION
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // сховище недоступне — граємо без збереження
  }
}

export function wipe() {
  localStorage.removeItem(KEY)
}

export const petById = (s: Save, id: number) => s.pets.find((p) => p.id === id)
export const cageById = (s: Save, id: number) => s.cages.find((c) => c.id === id)!
/** мешканці клітки (без тих, хто зараз на вигулі) */
export const petsIn = (s: Save, cageId: number) => s.pets.filter((p) => p.cage === cageId && !p.roam)

/** чому тваринці не можна жити в цій клітці, або null */
export function cageBlocker(s: Save, p: { species: Species; id?: number }, c: Cage): string | null {
  if (SPECIES[p.species].bird && !c.bird) return `${SPECIES[p.species].name}: потрібна висока пташина клітка з жердинками`
  if (!SPECIES[p.species].bird && c.bird) return `Пташина клітка — лише для птахів`
  const other = s.pets.find((o) => o.cage === c.id && o.id !== p.id && o.species !== p.species)
  if (other) return `Тут живуть ${SPECIES[other.species].many}. Різним видам не можна в одну клітку`
  if (c.tiers && !SPECIES[p.species].climber) {
    return `${SPECIES[p.species].name}: з драбинок і полиць легко впасти. Потрібна одноповерхова клітка`
  }
  return null
}
