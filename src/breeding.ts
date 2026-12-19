// Контроль популяції без смерті, притулку й продажу: тіснота гасить плідність,
// стерилізація у ветеринара, антизаплідні таблетки на дві доби й вимикач у налаштуваннях. Чиста логіка
import { clamp } from './sim'
import type { Cat, Pet, Save } from './state'

/** за якої тісноти (зайнято / місткість) малюків уже не буде */
export const FERTILE_UNTIL = 1.75
/** до цієї тісноти плідність повна */
const FERTILE_FULL = 1

/** плідність 0…1: до повної клітки — повна, далі згасає й на FERTILE_UNTIL зникає */
export const fertility = (crowd: number) => clamp((FERTILE_UNTIL - crowd) / (FERTILE_UNTIL - FERTILE_FULL), 0, 1)

/** скільки малюків уміститься: щоб тіснота після пологів не перевищила FERTILE_UNTIL; хоч один — завжди */
export function litterFit(rolled: number, used: number, cap: number, babyRoom: number) {
  const free = Math.floor((cap * FERTILE_UNTIL - used) / babyRoom + 1e-9)
  return Math.max(1, Math.min(rolled, free))
}

/** голодна мама — на одного малюка менше (але хоч один) */
export const fedLitter = (n: number, satiety: number) => (satiety < 45 ? Math.max(1, n - 1) : n)

// ---- стерилізація

export const FIX_PRICE = { pet: 60, cat: 120 } as const
/** скасувати стерилізацію — дорожче, ніж зробити */
export const UNFIX_PRICE = { pet: 90, cat: 180 } as const

/** чому зараз не можна стерилізувати, або null */
export function fixBlocker(a: Pick<Pet, 'pregnancy'> & { fixed?: boolean } | Cat): string | null {
  if (a.fixed) return 'вже стерилізовано'
  if (a.pregnancy) return 'вагітна — спершу пологи'
  return null
}

// ---- таблетки

/** антизаплідні таблетки: курс для всіх тваринок і котиків */
export const PILL_PRICE = 50
/** діють дві доби реального часу */
export const PILL_MS = 48 * 3600 * 1000

export const pillLeft = (s: Save, now = Date.now()) => Math.max(0, (s.pill ?? 0) - now)

/** купили ще курс — термін додається до того, що лишився */
export function takePill(s: Save, now = Date.now()) {
  s.pill = Math.max(now, s.pill ?? 0) + PILL_MS
}

/** «1 д 23 год», «5 год 10 хв», «12 хв» */
export function leftText(ms: number) {
  const min = Math.ceil(ms / 60000)
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60
  if (d) return `${d} д${h ? ` ${h} год` : ''}`
  if (h) return `${h} год${m ? ` ${m} хв` : ''}`
  return `${m} хв`
}

/** чому в домі зараз не буде малюків — для всіх одразу (налаштування, таблетки), або null */
export function homeBlock(s: Save, now = Date.now()): string | null {
  if (s.settings?.noBreed) return 'малюків вимкнено в налаштуваннях'
  if (pillLeft(s, now) > 0) return `діють антизаплідні таблетки (ще ${leftText(pillLeft(s, now))})`
  return null
}

// ---- місце для котиків

/** квартира вміщає котиків: 2 + по одному на кожну лежанку */
export const catSpace = (s: Save) => 2 + (s.decor ?? []).filter((d) => d.kind === 'catbed').length

/** кошеня займає пів місця */
export const catRoom = (c: Cat, isKitten: (c: Cat) => boolean) => (isKitten(c) ? 0.5 : 1)

export function catCrowding(s: Save, isKitten: (c: Cat) => boolean) {
  return s.cats.reduce((n, c) => n + catRoom(c, isKitten), 0) / catSpace(s)
}
