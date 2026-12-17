import { ADULT_AGE, INGREDIENTS, SPECIES, type FoodId, type ItemId, type Species } from './config'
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
  owned: ItemId[]
  poops: { x: number; z: number }[]
  dirt: number
  water: number
  hay: number
}

/** домашній котик: живе на волі, має свої миски */
export interface Cat {
  name: string
  seed: number
  /** заповненість мисок 0…100 */
  bowl: number
  water: number
  stats: { satiety: number; hydration: number; energy: number; fun: number }
}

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
  cat: Cat
  /** налаштування гравця */
  settings?: { free?: boolean }
}

export function makeCat(rnd: () => number = Math.random): Cat {
  const names = ['Мурчик', 'Барсик', 'Рижик', 'Пухнастик', 'Масік', 'Котофей']
  return {
    name: names[Math.floor(rnd() * names.length)],
    seed: Math.floor(rnd() * 1e9),
    bowl: 80,
    water: 100,
    stats: { satiety: 70, hydration: 80, energy: 80, fun: 60 },
  }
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
  return { id: s.nextId++, slot, size: 0, tiers, style, table, owned: [], poops: [], dirt: 5, water: 100, hay: 100 }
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
    cat: makeCat(rnd),
  }
  // хом'якам і шиншилам одразу — багатоповерхова клітка з драбинками
  const cage = makeCage(s, 0, 0, 0, SPECIES[species].climber ? 1 : 0)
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
    cat: makeCat(seeded(o.seed)),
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
  for (const c of s.cages) c.tiers ??= 0
  s.cat ??= makeCat(seeded(s.seed))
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
  const other = s.pets.find((o) => o.cage === c.id && o.id !== p.id && o.species !== p.species)
  if (other) return `Тут живуть ${SPECIES[other.species].many}. Різним видам не можна в одну клітку`
  if (c.tiers && !SPECIES[p.species].climber) {
    return `${SPECIES[p.species].name}: з драбинок і полиць легко впасти. Потрібна одноповерхова клітка`
  }
  return null
}
