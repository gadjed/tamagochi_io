// «Знайти нову родину»: тваринку чи котика не продають і не здають — гравець сам обирає їм добру родину
// з трьох листів-анкет, прощається, а потім отримує листівки, як їм живеться. Чиста логіка
import { SPECIES, type Species } from './config'
import type { Look } from './look'
import { isKitten } from './cats'
import { isAdult } from './sim'
import type { Cat, Pet, Save, Traits } from './state'

export interface Family {
  id: string
  icon: string
  name: string
  /** хто вони і який у них дім */
  about: string
  /** які риси характеру їм до душі (вага −1…1) */
  likes: Partial<Record<keyof Traits, number>>
  /** чим займатимуться разом — для листівок */
  joys: string[]
}

export const FAMILIES: Family[] = [
  {
    id: 'granny', icon: '👵', name: 'Бабуся Ганна', about: 'Тихий будиночок із садом і теплою грубкою. Любить посидіти з кимось на колінах',
    likes: { affection: 1, playfulness: -0.4, bravery: -0.2 },
    joys: ['спить у бабусі на колінах, поки та в\'яже шкарпетки', 'отримує щоранку свіжу морквинку з городу', 'гріється біля грубки на м\'якій подушці'],
  },
  {
    id: 'kids', icon: '👨‍👩‍👧‍👦', name: 'Родина Коваленків', about: 'Двоє дітей, просторий дім і безліч іграшок. Тут завжди весело й гамірно',
    likes: { playfulness: 1, bravery: 0.6, affection: 0.3 },
    joys: ['грається з дітьми в хованки', 'має власний будиночок, який діти розмалювали', 'бігає наввипередки з молодшою донькою'],
  },
  {
    id: 'student', icon: '🧑‍🎓', name: 'Студентка Оля', about: 'Затишна квартира в центрі, мріяла про друга, з яким не нудно вчитися',
    likes: { curiosity: 1, playfulness: 0.4 },
    joys: ['сидить поруч, поки Оля вчиться, і нюшить конспекти', 'досліджує кожну полицю нової квартири', 'стала зіркою Олиного блогу'],
  },
  {
    id: 'farm', icon: '🌻', name: 'Фермер Петро', about: 'Велике подвір\'я, сіно, сонце й чисте повітря. Місця — скільки завгодно',
    likes: { bravery: 1, gluttony: 0.5, curiosity: 0.4 },
    joys: ['гуляє в загороді під соняхами', 'їсть найсвіжіше сіно на всьому селі', 'потоваришувала з добрим старим псом Бровком'],
  },
  {
    id: 'cook', icon: '👨‍🍳', name: 'Кухар Максим', about: 'Працює в кафе, вдома завжди смачно пахне. Обіцяє найкращі ласощі',
    likes: { gluttony: 1, affection: 0.3 },
    joys: ['куштує нові ласощі, які Максим готує спеціально', 'має власну мисочку з вензелем', 'чекає Максима з роботи біля дверей'],
  },
  {
    id: 'quiet', icon: '📚', name: 'Пані Ірина', about: 'Бібліотекарка. Тихо, затишно, ніхто не галасує й не лякає',
    likes: { bravery: -1, affection: 0.4, playfulness: -0.3 },
    joys: ['дрімає між книжками на підвіконні', 'слухає, як Ірина читає вголос', 'нарешті нікого не боїться'],
  },
]

const KEYS: (keyof Traits)[] = ['bravery', 'curiosity', 'gluttony', 'playfulness', 'affection']

/** наскільки родина пасує характеру, 0…100 */
export function fit(f: Family, t: Traits) {
  let v = 0, w = 0
  for (const k of KEYS) {
    const like = f.likes[k] ?? 0
    v += like * (t[k] - 50) / 50
    w += Math.abs(like)
  }
  return Math.round(Math.max(0, Math.min(100, 55 + (w ? v / w : 0) * 45)))
}

/** котик характеру не має — характер «з вигляду»: кошеня веселе, улюблена іграшка підказує */
export function catTraits(c: Cat): Traits {
  const r = (k: number) => 30 + ((c.seed >>> k) % 50)
  return { bravery: r(1), curiosity: r(5), gluttony: r(9), playfulness: isKitten(c) ? 85 : r(13), affection: r(17) }
}

/** три родини-анкети: найкраще вбрана і дві інші; кожен раз трохи різні */
export function offers(t: Traits, rnd: () => number = Math.random): { family: Family; fit: number }[] {
  const all = FAMILIES.map((family) => ({ family, fit: fit(family, t), r: rnd() }))
  all.sort((a, b) => b.fit - a.fit)
  const best = all[0]
  const rest = all.slice(1).sort((a, b) => a.r - b.r).slice(0, 2)
  return [best, ...rest].sort((a, b) => a.r - b.r).map(({ family, fit }) => ({ family, fit }))
}

export type Who = { kind: 'pet'; pet: Pet } | { kind: 'cat'; cat: Cat }

/** чому зараз не можна шукати родину, або null */
export function rehomeBlocker(s: Save, w: Who): string | null {
  const total = s.pets.length + s.cats.length
  if (total <= 1) return 'це твоя єдина тваринка — без неї буде зовсім порожньо'
  if (w.kind === 'pet') {
    const p = w.pet
    if (!isAdult(p)) return 'ще малюк — хай підросте біля мами'
    if (p.pregnancy) return 'чекає малюків — спершу пологи'
    if (p.roam) return 'спершу поверни з вигулу в клітку'
    if (s.pets.some((b) => b.parents?.[0] === p.id && !isAdult(b))) return 'ще годує малюків'
  } else {
    const c = w.cat
    if (isKitten(c)) return 'ще кошеня — хай підросте біля мами'
    if (c.pregnancy) return 'чекає кошенят — спершу пологи'
    if (s.cats.some((k) => k.mom === c.id && isKitten(k))) return 'ще няньчить кошенят'
  }
  return null
}

/** хто поїхав у нову родину: щоб приходили листівки й було видно в альбомі */
export interface Rehomed {
  name: string
  kind: 'pet' | 'cat'
  species?: Species
  look?: Look
  seed: number
  family: string
  /** коли поїхав, мс */
  at: number
  /** які листівки вже прийшли: номер радості родини й коли */
  cards: { joy: number; at: number }[]
}

/** перша листівка — за 10 хв, далі — раз на 6 год, усього до 4 */
export const CARD_FIRST = 10 * 60 * 1000
export const CARD_EVERY = 6 * 3600 * 1000
export const CARD_MAX = 4

export const familyOf = (id: string) => FAMILIES.find((f) => f.id === id) ?? FAMILIES[0]

/** записати переїзд (саму тваринку прибирає той, хто викликає) */
export function sendOff(s: Save, w: Who, family: Family, now = Date.now()): Rehomed {
  const r: Rehomed = w.kind === 'pet'
    ? { name: w.pet.name, kind: 'pet', species: w.pet.species, look: w.pet.look, seed: w.pet.seed, family: family.id, at: now, cards: [] }
    : { name: w.cat.name, kind: 'cat', seed: w.cat.seed, family: family.id, at: now, cards: [] }
  s.rehomed = [...(s.rehomed ?? []), r]
  if (w.kind === 'pet') {
    const id = w.pet.id
    s.pets = s.pets.filter((p) => p.id !== id)
    for (const k of Object.keys(s.relations)) if (k.split('-').includes(String(id))) delete s.relations[k]
    if (s.selected === id) s.selected = s.pets[0]?.id ?? 0
  } else {
    s.cats = s.cats.filter((c) => c.id !== w.cat.id)
  }
  return r
}

/** нові листівки, що вже мали прийти */
export function dueCards(s: Save, now = Date.now()): { r: Rehomed; joy: number }[] {
  const out: { r: Rehomed; joy: number }[] = []
  for (const r of s.rehomed ?? []) {
    while (r.cards.length < CARD_MAX) {
      const when = r.at + CARD_FIRST + r.cards.length * CARD_EVERY
      if (when > now) break
      const joys = familyOf(r.family).joys
      const joy = (r.seed + r.cards.length) % joys.length
      r.cards.push({ joy, at: when })
      out.push({ r, joy })
    }
  }
  return out
}

/** текст листівки */
export function cardText(r: Rehomed, joy: number) {
  const f = familyOf(r.family)
  const who = r.kind === 'cat' ? '🐈' : SPECIES[r.species ?? 'hamster'].icon
  return `${who} ${r.name} ${f.joys[joy % f.joys.length]}. Дякуємо! — ${f.name} ${f.icon}`
}
