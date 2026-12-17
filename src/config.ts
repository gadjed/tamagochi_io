export type Species = 'hamster' | 'guinea'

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
  species?: Species
}

export const ITEMS: Record<ItemId, ItemDef> = {
  chew: { name: 'Гризак', icon: '🪵', price: 40, desc: 'Можна гризти, коли нудно' },
  ball: { name: "М'ячик", icon: '⚽', price: 50, desc: 'Можна штовхати по клітці' },
  house: { name: 'Хатинка', icon: '🏠', price: 60, desc: 'Швидший сон і сховок, коли страшно' },
  bottle: { name: 'Поїлка-пляшечка', icon: '🍼', price: 80, desc: 'Вода витрачається втричі повільніше' },
  litter: { name: 'Лоток', icon: '🚽', price: 90, desc: 'Більшість какульок — в одному місці' },
  hayrack: { name: 'Сінниця', icon: '🌾', price: 100, desc: 'Свинка сама їсть сіно, коли голодна', species: 'guinea' },
  wheel: { name: 'Колесо', icon: '🎡', price: 120, desc: "Хом'як бігає в колесі й веселиться", species: 'hamster' },
  tunnel: { name: 'Тунель', icon: '🌈', price: 140, desc: 'Пробіжки крізь тунель' },
}

export const SPECIES: Record<Species, { name: string; icon: string; blurb: string; speed: number }> = {
  hamster: { name: "Хом'як", icon: '🐹', blurb: 'Маленький, швидкий, щокатий. Обожнює колесо.', speed: 2.7 },
  guinea: { name: 'Морська свинка', icon: '🐷', blurb: 'Поважна, балакуча, від радості підстрибує. Жить не може без сіна.', speed: 2.2 },
}

export const CAGE = { halfW: 6, halfD: 3.6, height: 4.2 }

export const SPOTS = {
  food: { x: -4.4, z: 2.0 },
  water: { x: -4.7, z: 0.1 },
  house: { x: 4.2, z: -2.0 },
  wheel: { x: 0.2, z: -2.6 },
  hayrack: { x: 0.2, z: -3.0 },
  litter: { x: -4.6, z: -2.4 },
  tunnel: { x: 3.1, z: 2.1 },
  chew: { x: -2.0, z: -2.9 },
}
