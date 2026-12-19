// Котики: купівля, стать, кошенята, речі для котиків. Чиста логіка без three.js
import { catCrowding, fedLitter, fertility, homeBlock, litterFit, catSpace } from './breeding'
import type { Cat, Save, Traits } from './state'

export type CatSex = 'm' | 'f'

/** скільки коштує котик у магазині */
export const CAT_PRICE = 250
/** більше котиків у квартиру не вміщається (і кошенят теж) */
export const CAT_MAX = 6
/** кошеня дорослішає за стільки ігрових секунд */
export const CAT_ADULT = 1800
/** вагітність кішки, ігрові секунди */
export const CAT_PREGNANCY = 900
/** відпочинок кішки після пологів */
export const CAT_REST = 2400
/** скільки кошенят у посліді */
export const CAT_LITTER: [number, number] = [1, 3]
/** як часто дорослому котику треба справляти потреби, ігрові секунди (кошенята — ще ні) */
export const CAT_POOP_SEC = 240

const NAMES: Record<CatSex, string[]> = {
  m: ['Мурчик', 'Барсик', 'Рижик', 'Пухнастик', 'Масік', 'Котофей', 'Тигрик', 'Персик', 'Сніжок', 'Вуглик'],
  f: ['Мурка', 'Ласка', 'Мася', 'Пушинка', 'Багіра', 'Соня', 'Ліза', 'Кіса', 'Зірочка', 'Маркіза'],
}
const KITTEN_NAMES: Record<CatSex, string[]> = {
  m: ['Пиріжок', 'Бублик', 'Кекс', 'Мурчик-молодший', 'Чіп', 'Гудзик', 'Тофі'],
  f: ['Іриска', 'Кнопочка', 'Мишка', 'Зефірка', 'Плюшка', 'Ягідка', 'Ромашка'],
}

export const sexIcon = (c: Pick<Cat, 'sex'>) => (c.sex === 'f' ? '♀' : '♂')
export const catNoun = (c: Pick<Cat, 'sex'>) => (c.sex === 'f' ? 'кішечка' : 'котик')

const TRAIT_KEYS: (keyof Traits)[] = ['bravery', 'curiosity', 'gluttony', 'playfulness', 'affection']

/** випадковий характер котика (10…95) */
export function rollCatTraits(rnd: () => number = Math.random): Traits {
  const t = () => Math.round(10 + rnd() * 85)
  return { bravery: t(), curiosity: t(), gluttony: t(), playfulness: t(), affection: t() }
}

/** характер котика; у старих збереженнях (до 0.12.15) — сталий, із seed */
export function traitsOf(c: Pick<Cat, 'seed' | 'traits'>): Traits {
  if (c.traits) return c.traits
  const r = (k: number) => 25 + ((c.seed >>> k) % 60)
  return { bravery: r(1), curiosity: r(5), gluttony: r(9), playfulness: r(13), affection: r(17) }
}

/** кошеня — у батьків: середнє з розкидом */
export function inheritCatTraits(a: Traits, b: Traits, rnd: () => number): Traits {
  const out = {} as Traits
  for (const k of TRAIT_KEYS) out[k] = Math.round(Math.max(5, Math.min(100, (a[k] + b[k]) / 2 + (rnd() - 0.5) * 30)))
  return out
}

export function makeCat(id: number, rnd: () => number = Math.random, sex: CatSex = rnd() < 0.5 ? 'm' : 'f', o: Partial<Cat> = {}): Cat {
  const names = NAMES[sex]
  return {
    id,
    name: names[Math.floor(rnd() * names.length)],
    sex,
    seed: Math.floor(rnd() * 1e9),
    age: CAT_ADULT,
    fav: randomToy(rnd),
    traits: rollCatTraits(rnd),
    stats: { satiety: 70, hydration: 80, energy: 80, fun: 60, bowel: 0 },
    ...o,
  }
}

export const isKitten = (c: Cat) => (c.age ?? CAT_ADULT) < CAT_ADULT
/** етап «малюк»: кошеня п'є мамине молоко, слабеньке й тримається мами */
export const CAT_NEWBORN = 0.35
export const isNewbornCat = (c: Cat) => (c.age ?? CAT_ADULT) < CAT_ADULT * CAT_NEWBORN
/** розмір: кошеня — трохи більше половини дорослого, росте поступово */
export const catScale = (c: Cat) => 0.55 + 0.45 * Math.min(1, (c.age ?? CAT_ADULT) / CAT_ADULT)

/** чи хочуть ці двоє одне до одного залицятися: різна стать, дорослі, ситі й веселі, не стерилізовані */
export function canCourt(a: Cat, b: Cat) {
  if (a.sex === b.sex || a.fixed || b.fixed) return false
  const mom = a.sex === 'f' ? a : b
  const ok = (c: Cat) => !isKitten(c) && c.stats.satiety > 35 && c.stats.fun > 30
  return ok(a) && ok(b) && !mom.pregnancy && !(mom.rest && mom.rest > 0)
}

/** пара залицяється, але кошенят не буде через дім: налаштування, таблетки, ліміт, тіснота. Або null */
export function catHomeBlocker(s: Save, now = Date.now(), mom?: Cat): string | null {
  const home = homeBlock(s, now)
  if (home) return home
  // поки кошенята малі, мама няньчить їх і нових не заводить
  if (mom && s.cats.some((k) => k.mom === mom.id && isKitten(k))) return `${mom.name} ще няньчить кошенят`
  if (s.cats.length >= CAT_MAX) return `більше ${CAT_MAX} котиків квартира не вмістить`
  if (fertility(catCrowding(s, isKitten)) <= 0) return 'котикам тісно — не до кошенят. Кожна лежанка — ще одне місце'
  return null
}

/** шанс, що залицяння закінчиться кошенятами: у тісноті менший */
export const catFertility = (s: Save) => fertility(catCrowding(s, isKitten))

/** чи можуть ці двоє завести котят */
export function canMate(s: Save, a: Cat, b: Cat, now = Date.now()) {
  return canCourt(a, b) && !catHomeBlocker(s, now, a.sex === 'f' ? a : b)
}

/** шанс, що одне залицяння закінчиться вагітністю */
export const CAT_CONCEIVE = 0.3

export function conceiveCat(mom: Cat, dad: Cat) {
  mom.pregnancy = { t: 0, dur: CAT_PREGNANCY, father: dad.id }
}

export const catPregnancy = (c: Cat) => (c.pregnancy ? Math.min(1, c.pregnancy.t / c.pregnancy.dur) : 0)

/** кошенята від кішки: окрас — мамин або татів, ім'я — дитяче */
export function birthKittens(s: Save, mom: Cat, rnd: () => number = Math.random): Cat[] {
  const preg = mom.pregnancy
  if (!preg) return []
  const dad = s.cats.find((c) => c.id === preg.father)
  const [lo, hi] = CAT_LITTER
  // скільки кошенят — залежить від місця (лежанок) і ситості мами; хоч одне — завжди
  const taken = s.cats.reduce((n, c) => n + (isKitten(c) ? 0.5 : 1), 0)
  const n = fedLitter(litterFit(lo + Math.floor(rnd() * (hi - lo + 1)), taken, catSpace(s), 0.5), mom.stats.satiety)
  const used = new Set(s.cats.map((c) => c.name))
  const out: Cat[] = []
  for (let i = 0; i < n; i++) {
    const sex: CatSex = rnd() < 0.5 ? 'm' : 'f'
    const pool = KITTEN_NAMES[sex].filter((x) => !used.has(x))
    const name = pool.length ? pool[Math.floor(rnd() * pool.length)] : `${KITTEN_NAMES[sex][0]} ${i + 2}`
    used.add(name)
    const r = rnd()
    const seed = r < 0.4 ? mom.seed : r < 0.8 && dad ? dad.seed : Math.floor(rnd() * 1e9)
    const kit = makeCat(s.nextId++, rnd, sex, {
      name, seed, age: 0, mom: mom.id,
      traits: inheritCatTraits(traitsOf(mom), dad ? traitsOf(dad) : traitsOf(mom), rnd),
      stats: { satiety: 80, hydration: 80, energy: 90, fun: 80 },
    })
    out.push(kit)
  }
  s.cats.push(...out)
  mom.pregnancy = undefined
  mom.rest = CAT_REST
  return out
}

/** час іде: кошенята ростуть, кішка виношує котят. Повертає, хто народився */
export function catLife(s: Save, dt: number, rnd: () => number = Math.random) {
  const births: { mom: Cat; kittens: Cat[] }[] = []
  for (const c of [...s.cats]) {
    c.age = (c.age ?? CAT_ADULT) + dt
    if (c.rest) c.rest = Math.max(0, c.rest - dt)
    if (c.pregnancy) {
      c.pregnancy.t += dt
      if (c.pregnancy.t >= c.pregnancy.dur) births.push({ mom: c, kittens: birthKittens(s, c, rnd) })
    }
  }
  return births
}

// ---- речі для котиків

export type CatGear = 'catbed' | 'post' | 'litter' | 'fountain' | 'feeder' | 'robot' | CatToy
/** іграшки: у кожного котика одна з них — улюблена */
export type CatToy = 'mouse' | 'yarn' | 'bell' | 'fish'
export const CAT_TOYS: CatToy[] = ['mouse', 'yarn', 'bell', 'fish']
export const randomToy = (rnd: () => number = Math.random) => CAT_TOYS[Math.floor(rnd() * CAT_TOYS.length)]

/** наскільки цікава іграшка цьому котику: улюблена — у рази більше за інші */
export const toyLove = (c: Pick<Cat, 'fav'>, toy: string) => (c.fav === toy ? 6 : 1)

export const CAT_GEAR: Record<CatGear, { name: string; icon: string; price: number; desc: string }> = {
  catbed: { name: 'Лежанка для котика', icon: '🛏️', price: 60, desc: 'Своє м\'яке місце: котики сплять у ній, а не лише на дивані. Кожна лежанка — ще одне місце для котиків: де тісно, кошенят не буде' },
  post: { name: 'Дряпалка', icon: '🪵', price: 90, desc: 'Без неї котики деруть диван, крісло й ліжко' },
  litter: { name: 'Котячий лоток', icon: '🚽', price: 70, desc: 'Котики справляють потреби саме сюди — і не на підлогу. Повний — збирай совком' },
  fountain: { name: 'Водний фонтанчик', icon: '⛲', price: 350, desc: 'Замінює миску з водою: котики люблять живучу воду — фонтанчик тримає її повною сам, глечик більше не потрібен' },
  feeder: { name: 'Автокормушка', icon: '🥫', price: 500, desc: 'Замінює миску з кормом: великий запас (1200), і миска наповнюється сама. Спустіє — поповни, клікаючи їжею біля неї' },
  robot: { name: 'Робот-пилосос', icon: '🤖', price: 900, desc: 'Сам їздить квартирою і збирає какулі на підлозі. А от із лотком працює совок' },
  mouse: { name: 'Іграшкова мишка', icon: '🐭', price: 25, desc: 'Котик ганяє її лапкою по підлозі — весело' },
  yarn: { name: 'Клубок', icon: '🧶', price: 20, desc: 'Котиться від лапки — котик за ним' },
  bell: { name: 'М\'ячик з дзвіночком', icon: '🔔', price: 30, desc: 'Дзеленчить, коли котиться' },
  fish: { name: 'Рибка з м\'ятою', icon: '🐟', price: 35, desc: 'Пахне котячою м\'ятою: її обіймають і гризуть' },
}

/** куди ставимо нову річ, поки її не переставили */
export const GEAR_SPOT: Record<CatGear, { x: number; z: number }> = {
  catbed: { x: -14, z: 19 },
  post: { x: 18, z: 25 },
  litter: { x: 38, z: 18 },
  fountain: { x: 26, z: 50 },
  feeder: { x: 38, z: 50 },
  robot: { x: 14, z: 30 },
  mouse: { x: 10, z: 14 },
  yarn: { x: 48, z: 12 },
  bell: { x: 30, z: 6 },
  fish: { x: 60, z: 8 },
}

// ---- котячі технології: фонтанчик, автокормушка, робот-пилосос

/** фонтанчик: скільки води наповнює поїлку за секунду — живуча вода сама тримається повною */
export const FOUNTAIN_RATE = 6
/** автокормушка: стартовий запас корма, скільки перекачує в миску за секунду, і скільки дає клік їжею біля неї */
export const FEEDER_STOCK = 1200
export const FEEDER_RATE = 8
export const FEEDER_REFILL = 400
/** робот-пилосос: швидкість, м/с (поведінка — у robot.ts) */
export const ROBOT_SPEED = 1.5

/** котячі технології: фонтанчик тримає поїлку повною; автокормушка повільно перекачує корм із запасу в миску */
export function tickCatTech(s: Save, dt: number, has: { fountain: boolean; feeder: boolean }) {
  if (has.fountain && s.catBowls.water < 100) s.catBowls.water = Math.min(100, s.catBowls.water + FOUNTAIN_RATE * dt)
  if (has.feeder && s.catBowls.bowl < 100) {
    const stock = s.feederStock ?? FEEDER_STOCK
    const k = Math.min(FEEDER_RATE * dt, 100 - s.catBowls.bowl, stock)
    if (k > 0) {
      s.catBowls.bowl += k
      s.feederStock = stock - k
    }
  }
}
