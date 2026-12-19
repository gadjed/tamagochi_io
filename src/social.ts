// Стосунки між тваринками, зустрічі, вагітність, народження. Чиста логіка
import { ADULT_AGE, BABY_NAMES, CAPACITY, EGG_WARM, isBird, MAX_PETS, PREGNANCY, REST_AFTER_BIRTH, SPECIES } from './config'
import { jitter, rollLook, type Hair, type Look } from './look'
import { fedLitter, fertility, homeBlock, litterFit } from './breeding'
import { clamp, crowding, isAdult, isSick, NEWBORN, room } from './sim'
import { makePet, type Cage, type Egg, type Pet, type Save, type Sex, type Traits } from './state'

export const relKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

/** детермінований «характерний» шум пари */
function pairNoise(a: Pet, b: Pet) {
  let h = (Math.min(a.seed, b.seed) * 31 + Math.max(a.seed, b.seed)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 * 2 - 1
}

export const isFamily = (a: Pet, b: Pet) =>
  !!(a.parents?.includes(b.id) || b.parents?.includes(a.id) ||
    (a.parents && b.parents && a.parents[0] === b.parents[0]))

/**
 * Сумісність характерів, приблизно −50…60. Ласкаві й схожі за темпераментом ладнають,
 * двоє полохливих чи «двигун» із «флегмою» — гірше. Рідні ладнають краще.
 */
export function compat(a: Pet, b: Pet) {
  const ta = a.traits, tb = b.traits
  let v = 5 + (ta.affection + tb.affection) * 0.18
  v -= Math.abs(ta.playfulness - tb.playfulness) * 0.35
  v -= Math.abs(ta.bravery - tb.bravery) * 0.15
  v -= Math.max(0, 50 - (ta.bravery + tb.bravery) / 2) * 0.3
  v += pairNoise(a, b) * 25
  if (a.species !== b.species) v *= 0.5
  if (isFamily(a, b)) v += 25
  return clamp(v, -50, 60)
}

export function getRel(s: Save, a: Pet, b: Pet) {
  const k = relKey(a.id, b.id)
  // перше знайомство: насторожено, але з ухилом у бік характерів
  s.relations[k] ??= Math.round(compat(a, b) * 0.4)
  return s.relations[k]
}

export function addRel(s: Save, a: Pet, b: Pet, d: number) {
  const k = relKey(a.id, b.id)
  s.relations[k] = clamp(getRel(s, a, b) + d, -100, 100)
  return s.relations[k]
}

export function relLabel(v: number) {
  if (v >= 60) return { icon: '💞', text: 'нерозлучні' }
  if (v >= 25) return { icon: '😊', text: 'дружать' }
  if (v > -25) return { icon: '🙂', text: 'нейтрально' }
  if (v > -60) return { icon: '😤', text: 'не ладнають' }
  return { icon: '🥊', text: 'вороги' }
}

export const MATE_REL = 60

/** хлопчик і дівчинка одного виду, дорослі, не родичі, не стерилізовані — їх тягне одне до одного */
export const suitors = (a: Pet, b: Pet) =>
  a.species === b.species && a.sex !== b.sex && isAdult(a) && isAdult(b) && !a.fixed && !b.fixed && !isFamily(a, b)

/** наскільки симпатія пари-«залицяльників» тягнеться вище за сумісність характерів */
export const ATTRACTION = 35
export const SPAR_REL = -25

/** чому пара за природою не може мати малюків (вид, стать, вік, родичі, здоров'я, симпатія), або null */
export function bioBlocker(s: Save, a: Pet, b: Pet): string | null {
  if (a.species !== b.species) return 'різні види'
  if (a.sex === b.sex) return 'одна стать'
  if (!isAdult(a) || !isAdult(b)) return 'ще малі'
  if (isFamily(a, b)) return 'родичі'
  if (a.fixed || b.fixed) return 'стерилізовані'
  const mom = a.sex === 'f' ? a : b
  if (mom.pregnancy) return 'вже вагітна'
  if (mom.rest > 0) return 'мама відпочиває після пологів'
  if (isSick(a) || isSick(b) || a.stats.health < 55 || b.stats.health < 55) return 'нездужають'
  if (getRel(s, a, b) < MATE_REL) return 'замало симпатії'
  return null
}

/** тіснота в клітці мами: там народяться малюки */
const momCrowd = (s: Save, mom: Pet) => {
  const c = s.cages.find((x) => x.id === mom.cage)
  return c ? crowding(s, c) : 0
}

/**
 * Пара хоче малюків, але щось у домі заважає: налаштування, таблетки, тіснота, ліміт тваринок.
 * Лише коли за природою все гаразд — інакше null
 */
export function homeBlocker(s: Save, a: Pet, b: Pet, now = Date.now()): string | null {
  if (bioBlocker(s, a, b)) return null
  const home = homeBlock(s, now)
  if (home) return home
  if (s.pets.length >= MAX_PETS) return `більше ${MAX_PETS} тваринок квартира не вмістить`
  if (fertility(momCrowd(s, a.sex === 'f' ? a : b)) <= 0) return 'у клітці тісно — не до малюків. Розшир клітку чи розсели'
  return null
}

/** причина, чому пара не може мати малюків, або null */
export const mateBlocker = (s: Save, a: Pet, b: Pet, now = Date.now()) => bioBlocker(s, a, b) ?? homeBlocker(s, a, b, now)

export type Meeting = 'sniff' | 'cuddle' | 'spar' | 'mate' | 'lick'

/**
 * Зустріч двох тваринок: обирає, що станеться, і змінює стосунки.
 * crowd — перевищення місткості клітки: у тісноті сваряться частіше.
 */
export function meet(s: Save, a: Pet, b: Pet, crowd: number, rnd: () => number = Math.random): Meeting {
  const rel = getRel(s, a, b)
  const c = compat(a, b)
  if (a.species !== b.species) {
    // різні види одне одного не розуміють: лише насторожено обнюхуються
    addRel(s, a, b, -3)
    return 'sniff'
  }
  const mom = a.sex === 'f' ? a : b
  if (!mateBlocker(s, a, b) && rnd() < 0.45 * fertility(momCrowd(s, mom))) {
    addRel(s, a, b, 2)
    conceive(a.sex === 'f' ? a : b, a.sex === 'f' ? b : a)
    return 'mate'
  }
  // стерилізовані спокійніші: сваряться вдвічі рідше
  if (rel <= SPAR_REL && rnd() < (0.55 + crowd * 0.3) * (a.fixed || b.fixed ? 0.5 : 1)) {
    addRel(s, a, b, -2)
    // смішно лише збоку: обом після сутички зле
    for (const p of [a, b]) p.stats.fun = clamp(p.stats.fun - 6)
    return 'spar'
  }
  if (rel >= 25 && rnd() < 0.6) {
    addRel(s, a, b, 4 + (suitors(a, b) ? 3 : 0) - crowd * 4)
    return 'cuddle'
  }
  // друзі одного виду іноді вилизують одне одного
  if (rel >= 15 && rnd() < 0.35) {
    addRel(s, a, b, 3 + (suitors(a, b) ? 2 : 0))
    return 'lick'
  }
  // обнюхались: стосунки тягнуться до сумісності характерів (а хлопчика й дівчинку — тягне вище), у тісноті — гіршають
  const target = c + (suitors(a, b) ? ATTRACTION : 0)
  addRel(s, a, b, (target - rel) * 0.15 + 1.5 - crowd * 6)
  return 'sniff'
}

export function conceive(mom: Pet, dad: Pet) {
  mom.pregnancy = { t: 0, dur: PREGNANCY[mom.species].dur, father: dad.id }
}

/** постійне тертя в тісній клітці: стосунки всіх пар повільно гіршають */
export function crowdDrift(s: Save, pets: Pet[], crowd: number, dt: number) {
  if (crowd <= 0) return
  for (let i = 0; i < pets.length; i++) {
    for (let j = i + 1; j < pets.length; j++) addRel(s, pets[i], pets[j], -crowd * 0.03 * dt)
  }
}

const pickOf = <T>(rnd: () => number, a: T, b: T) => (rnd() < 0.5 ? a : b)

function mixColor(a: number, b: number, k: number) {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** малюк схожий на батьків: окрас і шерсть від одного з них, іноді — мутація */
export function inheritLook(m: Look, f: Look, species: Pet['species'], rnd: () => number): Look {
  const random = rollLook(species, rnd)
  const src = pickOf(rnd, m, f)
  const other = src === m ? f : m
  const avg = (k: 'size' | 'chub' | 'ears' | 'eyeSize' | 'whiskers', lo: number, hi: number) =>
    clamp((m[k] + f[k]) / 2 + (rnd() - 0.5) * 0.08, lo, hi)
  const mutate = rnd() < 0.15
  const blend = rnd() < 0.3 ? 0.35 : 0
  const hair: Hair = rnd() < 0.1 ? random.hair : pickOf(rnd, m.hair, f.hair)
  return {
    pattern: mutate ? random.pattern : src.pattern,
    colorName: src.colorName,
    main: jitter(mixColor(src.main, other.main, blend), rnd, 0.04),
    light: src.light,
    second: mutate ? random.second : pickOf(rnd, src.second, other.second),
    white: src.white,
    eye: src.pattern === 'himalayan' && !mutate ? 'red' : pickOf(rnd, m.eye, f.eye),
    hair,
    skin: pickOf(rnd, m.skin, f.skin),
    size: avg('size', 0.9, 1.1),
    chub: avg('chub', 0.9, 1.15),
    ears: avg('ears', 0.82, 1.22),
    eyeSize: avg('eyeSize', 0.88, 1.18),
    whiskers: avg('whiskers', 0.78, 1.28),
    noise: Math.floor(rnd() * 1e9),
    ...(species === 'rabbit' ? { lop: rnd() < 0.1 ? !src.lop : pickOf(rnd, !!m.lop, !!f.lop) } : {}),
  }
}

export function inheritTraits(a: Traits, b: Traits, rnd: () => number): Traits {
  const t = (k: keyof Traits) => Math.round(clamp((a[k] + b[k]) / 2 + (rnd() - 0.5) * 30, 5, 100))
  return { bravery: t('bravery'), curiosity: t('curiosity'), gluttony: t('gluttony'), playfulness: t('playfulness'), affection: t('affection') }
}

function babyName(s: Save, sex: Sex, rnd: () => number) {
  const used = new Set(s.pets.map((p) => p.name))
  const pool = BABY_NAMES[sex].filter((n) => !used.has(n))
  if (pool.length) return pool[Math.floor(rnd() * pool.length)]
  return `${BABY_NAMES[sex][Math.floor(rnd() * BABY_NAMES[sex].length)]} ${s.nextId}`
}

/** скільки малюків (чи яєць): залежить від місця в клітці й ситості мами; але хоч один є завжди */
function broodSize(s: Save, mom: Pet, rnd: () => number) {
  const [lo, hi] = PREGNANCY[mom.species].litter
  const cage = s.cages.find((c) => c.id === mom.cage)
  const used = s.pets.filter((p) => p.cage === mom.cage && !p.roam).reduce((n, p) => n + room(p), 0)
  const cap = cage ? CAPACITY[cage.size] : used
  const rolled = lo + Math.floor(rnd() * (hi - lo + 1))
  return fedLitter(litterFit(rolled, used, cap, SPECIES[mom.species].room * 0.5), mom.stats.satiety)
}

/** малюк від мами й тата: успадковує вигляд і характер */
function makeBaby(s: Save, mom: Pet | undefined, momLook: Look, dad: Pet | undefined, dadLook: Look, dadTraits: Traits,
  dadId: number, cage: number, age: number, rnd: () => number) {
  const sp = mom?.species ?? dad!.species
  const sex: Sex = rnd() < 0.5 ? 'f' : 'm'
  const baby = makePet(s, sp, babyName(s, sex, rnd), rnd, {
    sex,
    age,
    cage,
    look: inheritLook(momLook, dadLook, sp, rnd),
    traits: inheritTraits(mom?.traits ?? dadTraits, dadTraits, rnd),
  })
  baby.parents = [mom?.id ?? -1, dadId]
  // мамі вони довіряють, людині — ще ні
  baby.stats.trust = clamp(Math.round(((mom?.stats.trust ?? 30) + (dad?.stats.trust ?? 30)) / 4), 10, 40)
  baby.stats.satiety = 70
  baby.stats.energy = 70
  s.pets.push(baby)
  if (mom) s.relations[relKey(mom.id, baby.id)] = 70
  return baby
}

/** птаха несе яйця: лягають кладкою біля (x, z) — у гнізді чи там, де вона сидить. Повертає кладку */
export function layEggs(s: Save, mom: Pet, x: number, z: number, rnd: () => number = Math.random): Egg[] {
  const preg = mom.pregnancy
  const cage = s.cages.find((c) => c.id === mom.cage)
  if (!preg || !cage) return []
  const n = broodSize(s, mom, rnd)
  cage.eggs ??= []
  const laid: Egg[] = []
  const at0 = cage.eggs.length
  for (let i = 0; i < n; i++) {
    // кружечком, щільно — щоб уміщалися під мамою
    const a = ((at0 + i) / 5) * Math.PI * 2 + 0.4, r = n === 1 && !at0 ? 0 : 0.26
    const egg: Egg = { id: s.nextId++, mom: mom.id, dad: preg.father, warm: 0, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }
    cage.eggs.push(egg)
    laid.push(egg)
  }
  mom.pregnancy = null
  mom.rest = REST_AFTER_BIRTH
  return laid
}

/** зігріті яйця: на скільки секунд гріє кожне — warm; повертає ті, що вже готові вилупитися */
export function warmEggs(cage: Cage, warm: number): Egg[] {
  const ready: Egg[] = []
  for (const e of cage.eggs ?? []) {
    e.warm += warm
    if (e.warm >= EGG_WARM) ready.push(e)
  }
  return ready
}

/** з яйця вилуплюється пташеня — одразу на етапі після «малюка» (молока птахам не треба) */
export function hatch(s: Save, cage: Cage, egg: Egg, rnd: () => number = Math.random): Pet | null {
  cage.eggs = (cage.eggs ?? []).filter((e) => e !== egg)
  const mom = s.pets.find((p) => p.id === egg.mom)
  const dad = s.pets.find((p) => p.id === egg.dad)
  const parent = mom ?? dad
  if (!parent) return null
  const momLook = mom?.look ?? rollLook(parent.species, rnd)
  const dadLook = dad?.look ?? rollLook(parent.species, rnd)
  const baby = makeBaby(s, mom, momLook, dad, dadLook, dad?.traits ?? parent.traits, egg.dad, cage.id, NEWBORN * ADULT_AGE, rnd)
  // пташенята з однієї кладки — рідні
  for (const p of s.pets) {
    if (p !== baby && p.parents?.[0] === egg.mom && p.parents?.[1] === egg.dad && p.cage === cage.id) s.relations[relKey(p.id, baby.id)] ??= 50
  }
  return baby
}

export const dueNow = (p: Pet) => !!p.pregnancy && p.pregnancy.t >= p.pregnancy.dur

/** пологи: малюки з'являються в клітці мами. Повертає новонароджених */
export function giveBirth(s: Save, mom: Pet, rnd: () => number = Math.random): Pet[] {
  const preg = mom.pregnancy
  if (!preg) return []
  const dad = s.pets.find((p) => p.id === preg.father)
  const dadLook = dad?.look ?? rollLook(mom.species, rnd)
  const dadTraits = dad?.traits ?? mom.traits
  // птахи не народжують, а несуть яйця: див. layEggs
  if (isBird(mom.species)) return []
  // скільки народиться — залежить від місця в клітці й ситості мами; але вагітність не зникає: хоч один малюк є завжди
  const n = broodSize(s, mom, rnd)
  const babies: Pet[] = []
  for (let i = 0; i < n; i++) babies.push(makeBaby(s, mom, mom.look, dad, dadLook, dadTraits, preg.father, mom.cage, 0, rnd))
  for (let i = 0; i < babies.length; i++) {
    for (let j = i + 1; j < babies.length; j++) s.relations[relKey(babies[i].id, babies[j].id)] = 50
  }
  mom.pregnancy = null
  mom.rest = REST_AFTER_BIRTH
  return babies
}
