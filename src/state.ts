import { INGREDIENTS, type FoodId, type ItemId, type Species } from './config'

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

export interface Save {
  v: 1
  species: Species
  name: string
  seed: number
  traits: Traits
  fav: FoodId
  hated: FoodId
  discovered: { fav: boolean; hated: boolean; recipes: FoodId[] }
  stats: Stats
  dirt: number
  water: number
  hay: number
  coins: number
  inventory: Partial<Record<FoodId, number>>
  owned: ItemId[]
  poops: { x: number; z: number }[]
  lastSeen: number
  tricks: Record<TrickId, number>
}

const KEY = 'tamagochi_io.save'

export function newGame(species: Species, name: string, rnd: () => number = Math.random): Save {
  const trait = () => Math.round(10 + rnd() * 85)
  const pool = [...INGREDIENTS]
  const fav = pool.splice(Math.floor(rnd() * pool.length), 1)[0]
  const hated = pool[Math.floor(rnd() * pool.length)]
  return {
    v: 1,
    species,
    name,
    seed: Math.floor(rnd() * 1e9),
    traits: {
      bravery: trait(),
      curiosity: trait(),
      gluttony: trait(),
      playfulness: trait(),
      affection: trait(),
    },
    fav,
    hated,
    discovered: { fav: false, hated: false, recipes: [] },
    stats: { satiety: 55, hydration: 70, energy: 85, fun: 55, health: 100, trust: 30, bowel: 30, fur: 90 },
    dirt: 5,
    water: 100,
    hay: 100,
    coins: 100,
    inventory: { carrot: 2, apple: 1, cucumber: 2 },
    owned: [],
    poops: [],
    lastSeen: Date.now(),
    tricks: { stand: 0, spin: 0, jump: 0 },
  }
}

/** доповнює збереження зі старіших версій новими полями */
export function migrate(s: Save): Save {
  s.stats.fur ??= 90
  s.tricks = Object.assign({ stand: 0, spin: 0, jump: 0 }, s.tricks)
  return s
}

export function load(): Save | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Save
    return s.v === 1 ? migrate(s) : null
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
