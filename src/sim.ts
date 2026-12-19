import { ADULT_AGE, CAPACITY, cageDims, EGG_WARM, FOODS, interests, PREGNANCY, SPECIES, type FoodId } from './config'
import type { Cage, Pet, Save, TrickId } from './state'
import { isNewbornCat } from './cats'

export const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v))

export const MAX_POOPS = 40
export const SICK_BELOW = 40

export const isAdult = (p: Pet) => p.age >= ADULT_AGE
/** 0 — новонароджений, 1 — дорослий */
export const growth = (p: Pet) => Math.min(1, p.age / ADULT_AGE)

/** етап «малюк»: до цієї частки росту п'є мамине молоко, слабенький і тримається мами */
export const NEWBORN = 0.35
export const isNewborn = (p: Pet) => growth(p) < NEWBORN

/** скільки місця займає тваринка */
export function room(p: Pet) {
  return SPECIES[p.species].room * (isAdult(p) ? 1 : 0.5)
}

/** у клітці живуть різні види — їм погано разом */
export function mixed(s: Save, c: Cage) {
  return new Set(s.pets.filter((p) => p.cage === c.id && !p.roam).map((p) => p.species)).size > 1
}

/** стрес клітки для потреб: тіснота плюс чужий вид поруч */
export const stress = (s: Save, c: Cage) => overcrowd(s, c) + (mixed(s, c) ? 0.6 : 0)

/** тіснота: зайняті місця / місткість (1 — повна, більше — тісно) */
export function crowding(s: Save, c: Cage) {
  const used = s.pets.filter((p) => p.cage === c.id && !p.roam).reduce((n, p) => n + room(p), 0)
  return used / CAPACITY[c.size]
}

/** наскільки перевищено місткість: 0 — нормально */
export const overcrowd = (s: Save, c: Cage) => Math.max(0, crowding(s, c) - 1)

/** бруд від какульок — раз на клітку */
export function tickCage(c: Cage, dt: number) {
  c.dirt = clamp(c.dirt + c.poops.length * 0.012 * dt)
}

/** crowd — перевищення місткості клітки (0 — нормально) */
export function tickNeeds(p: Pet, c: Cage, dt: number, asleep: boolean, crowd = 0) {
  const st = p.stats
  const slow = asleep ? 0.5 : 1
  const preg = p.pregnancy ? 1.5 : 1
  // малюк голоднішає швидше — і частіше п'є молоко; спить більше
  const young = isAdult(p) ? 1 : isNewborn(p) ? 1.5 : 1.25
  // фідбек «корм закінчується дуже швидко»: від ситої до голодної — 50 хв гри, а не 25
  st.satiety = clamp(st.satiety - (100 / 3000) * dt * slow * preg * young)
  st.hydration = clamp(st.hydration - (100 / 1200) * dt * slow * (p.pregnancy ? 1.3 : 1))
  // у тісноті нудно і нервово
  st.fun = clamp(st.fun - (100 / 1320) * dt * slow * (1 + crowd * 1.5))
  const sleepRate = c.owned.includes('house') ? 100 / 110 : 100 / 180
  st.energy = clamp(st.energy + (asleep ? sleepRate : -100 / 1800 * (isNewborn(p) ? 2 : 1)) * dt)
  st.bowel = clamp(st.bowel + (100 / 240) * dt * slow)
  st.fur = clamp(st.fur - (100 / 2700) * dt * (1 + c.dirt / 100))
  c.dirt = clamp(c.dirt + 0.01 * dt * (isAdult(p) ? 1 : 0.5) * (1 + crowd))

  let dh = 0
  if (st.satiety < 15) dh -= 0.09
  if (st.hydration < 15) dh -= 0.12
  if (c.dirt > 75) dh -= 0.07
  if (crowd > 0.5) dh -= 0.02
  if (dh === 0 && st.satiety > 35 && st.hydration > 35 && c.dirt < 50) dh = 0.06
  st.health = clamp(st.health + dh * dt, 5)
  if (isSick(p)) st.trust = clamp(st.trust - 0.01 * dt)

  p.age += dt
  if (p.rest > 0) p.rest = Math.max(0, p.rest - dt)
  if (p.pregnancy) p.pregnancy.t += dt
}

export const isSick = (p: Pet) => p.stats.health < SICK_BELOW

export function mood(p: Pet, c: Cage) {
  const st = p.stats
  return (
    st.satiety * 0.25 + st.hydration * 0.2 + st.fun * 0.25 +
    st.health * 0.2 + (100 - c.dirt) * 0.1
  )
}

export function eat(p: Pet, id: FoodId) {
  const f = FOODS[id]
  const st = p.stats
  const k = id === p.fav ? 1.4 : id === p.hated ? 0.6 : 1
  st.satiety = clamp(st.satiety + f.satiety * k)
  st.fun = clamp(st.fun + (id === p.hated ? -12 : f.fun * k + (id === p.fav ? 12 : 0)))
  st.health = clamp(st.health + f.health, 5)
  st.bowel = clamp(st.bowel + f.satiety * 0.6)
  let found: 'fav' | 'hated' | null = null
  if (id === p.fav && !p.discovered.fav) {
    p.discovered.fav = true
    found = 'fav'
  }
  if (id === p.hated && !p.discovered.hated) {
    p.discovered.hated = true
    found = 'hated'
  }
  return found
}

export const TRICKS: Record<TrickId, { name: string; icon: string; difficulty: number }> = {
  stand: { name: 'Стійка', icon: '🧍', difficulty: 0 },
  spin: { name: 'Крутись', icon: '🌀', difficulty: 0.12 },
  jump: { name: 'Стрибок', icon: '⤴️', difficulty: 0.25 },
}

export function trickChance(p: Pet, id: TrickId) {
  const base = 0.45 - TRICKS[id].difficulty + p.tricks[id] * 0.006 + (p.stats.trust - 50) * 0.003
  return clamp(base, 0.1, 0.98)
}

/** причина, чому зараз не можна дати команду, або null */
export function trickBlocker(p: Pet) {
  if (isSick(p)) return 'Хворій тваринці не до трюків'
  if (!isAdult(p)) return 'Малюк ще замалий для трюків'
  if (p.stats.trust < 40) return 'Замало довіри. Трюки — від 40'
  if (p.stats.energy < 15) return 'Немає сил, хай поспить'
  if (p.stats.satiety > 96) return 'Переїла, ласощі її зараз не цікавлять'
  return null
}

export function attemptTrick(s: Save, p: Pet, id: TrickId, roll: number) {
  const ok = roll < trickChance(p, id)
  const st = p.stats
  st.energy = clamp(st.energy - 4)
  p.tricks[id] = clamp(p.tricks[id] + (ok ? 9 : 4))
  if (ok) {
    st.satiety = clamp(st.satiety + 4)
    st.fun = clamp(st.fun + 9)
    st.trust = clamp(st.trust + 1.5)
    s.coins += 4
  }
  return ok
}

export const OFFLINE_CAP_SEC = 12 * 3600
export const OFFLINE_SCALE = 0.04

export function applyOffline(s: Save, elapsedSec: number, rnd: () => number = Math.random) {
  let left = Math.min(Math.max(0, elapsedSec), OFFLINE_CAP_SEC) * OFFLINE_SCALE
  const floors = new Map(s.pets.map((p) => [p.id, {
    health: Math.min(p.stats.health, 35),
    trust: p.stats.trust,
    // пологи — лише при гравцеві: офлайн вагітність доходить майже до кінця, але не далі і не назад
    pregCap: p.pregnancy ? Math.max(p.pregnancy.t, p.pregnancy.dur - 5) : 0,
  }]))
  while (left > 0) {
    const dt = Math.min(10, left)
    left -= dt
    for (const c of s.cages) {
      tickCage(c, dt)
      // яйця гріють і без нас (повільніше), але вилуплюються — лише при гравцеві
      if (c.eggs?.length && s.pets.some((p) => p.cage === c.id && c.eggs!.some((e) => e.mom === p.id || e.dad === p.id))) {
        for (const e of c.eggs) e.warm = Math.max(e.warm, Math.min(EGG_WARM - 5, e.warm + dt * 0.5))
      }
      const crowd = stress(s, c)
      const d = cageDims(c.size)
      for (const p of s.pets) {
        if (p.cage !== c.id) continue
        tickNeeds(p, c, dt, p.stats.energy < 30, crowd)
        const f = floors.get(p.id)!
        p.stats.health = Math.max(p.stats.health, f.health)
        p.stats.energy = Math.max(p.stats.energy, 25)
        if (p.pregnancy) p.pregnancy.t = Math.min(p.pregnancy.t, f.pregCap)
        // поки нас нема — їдять самі: немовля при мамі — молоко, решта — корм із миски, травоїдні — сіно
        const mom = isNewborn(p) && p.parents ? s.pets.find((m) => m.id === p.parents![0] && m.cage === c.id) : undefined
        if (mom) {
          if (p.stats.satiety < 70) {
            p.stats.satiety = clamp(p.stats.satiety + 4 * dt)
            p.stats.hydration = clamp(p.stats.hydration + 3 * dt)
            mom.stats.satiety = clamp(mom.stats.satiety - 0.4 * dt)
          }
        } else if (p.stats.satiety < 60 && (c.food ?? 0) > 0) {
          const k = Math.min(c.food ?? 0, 3 * dt)
          c.food = (c.food ?? 0) - k
          p.stats.satiety = clamp(p.stats.satiety + k * 3)
        } else if (p.stats.satiety < 60 && c.owned.includes('hayrack') && c.hay > 0 && interests('hayrack', p.species)) {
          const k = Math.min(c.hay, 5 * dt * 0.3)
          c.hay -= k
          p.stats.satiety = clamp(p.stats.satiety + k * 1.4)
        }
        if (p.stats.bowel >= 100 && c.poops.length < MAX_POOPS) {
          p.stats.bowel = 10
          c.poops.push({
            x: (rnd() * 2 - 1) * (d.halfW - 0.8),
            z: (rnd() * 2 - 1) * (d.halfD - 0.8),
          })
        }
      }
    }
  }
  for (const p of s.pets) {
    p.stats.trust = floors.get(p.id)!.trust
    // кинули на вигулі саму: сховалась і перелякалась
    if (p.roam && elapsedSec > 600) {
      p.stats.trust = clamp(p.stats.trust - 8)
      p.stats.fur = clamp(p.stats.fur - 20)
    }
  }
  // котики самі собі господарі: їдять і п'ють зі спільних мисок
  const k = Math.min(Math.max(0, elapsedSec), OFFLINE_CAP_SEC) * OFFLINE_SCALE
  for (const cat of s.cats ?? []) {
    cat.stats.satiety = clamp(cat.stats.satiety - k * 0.05)
    cat.stats.hydration = clamp(cat.stats.hydration - k * 0.06)
    // немовля при мамі — на молоці
    const mom = isNewbornCat(cat) ? s.cats.find((m) => m.id === cat.mom) : undefined
    if (mom) {
      cat.stats.satiety = 90
      cat.stats.hydration = 90
      mom.stats.satiety = clamp(mom.stats.satiety - 8)
      continue
    }
    const eatK = Math.min(s.catBowls.bowl, 100 - cat.stats.satiety)
    s.catBowls.bowl -= eatK
    cat.stats.satiety += eatK
    const drinkK = Math.min(s.catBowls.water, 100 - cat.stats.hydration)
    s.catBowls.water -= drinkK
    cat.stats.hydration += drinkK
  }
}

export type Emotion =
  | 'sick' | 'scared' | 'sleeping' | 'thirsty' | 'hungry' | 'tired'
  | 'bored' | 'cramped' | 'stranger' | 'homesick' | 'loved' | 'happy' | 'curious' | 'calm'
  | 'yuck' | 'annoyed' | 'milk'

export interface EmotionCtx {
  fear: number
  asleep: boolean
  petted: boolean
  crowd?: number
  /** у клітці чужий вид */
  mixed?: boolean
  /** секунди на вигулі; undefined — у клітці */
  roamT?: number
  /** відмовляється від нелюбої їжі */
  yuck?: boolean
  /** набридло, що гладять */
  annoyed?: boolean
}

/** коли тваринці на вигулі вже час додому */
export const homesick = (p: Pet, roamT: number) =>
  roamT > 150 || p.stats.hydration < 45 || p.stats.energy < 30 || p.stats.satiety < 30

export function emotionOf(p: Pet, c: Cage, ctx: EmotionCtx): Emotion {
  const st = p.stats
  if (isSick(p)) return 'sick'
  if (ctx.fear > 45) return 'scared'
  if (ctx.asleep) return 'sleeping'
  if (ctx.yuck) return 'yuck'
  if (ctx.annoyed) return 'annoyed'
  if (st.hydration < 25) return 'thirsty'
  if (st.satiety < 25) return isNewborn(p) ? 'milk' : 'hungry'
  if (st.energy < 20) return 'tired'
  if (ctx.petted) return 'loved'
  if (ctx.roamT !== undefined) return homesick(p, ctx.roamT) ? 'homesick' : 'curious'
  if (ctx.mixed) return 'stranger'
  if ((ctx.crowd ?? 0) > 0.25) return 'cramped'
  if (st.fun < 25) return 'bored'
  if (mood(p, c) > 72) return 'happy'
  return 'calm'
}

export const EMOTIONS: Record<Emotion, { icon: string; label: string }> = {
  sick: { icon: '🤒', label: 'Хворіє' },
  yuck: { icon: '🤢', label: 'Фу, нелюба їжа!' },
  milk: { icon: '🍼', label: 'Хоче маминого молочка' },
  annoyed: { icon: '😾', label: 'Набридло — дай спокій' },
  scared: { icon: '😱', label: 'Боїться' },
  sleeping: { icon: '😴', label: 'Спить' },
  thirsty: { icon: '💧', label: 'Хоче пити' },
  hungry: { icon: '🍽️', label: 'Хоче їсти' },
  tired: { icon: '🥱', label: 'Втома' },
  bored: { icon: '😞', label: 'Нудьгує' },
  cramped: { icon: '😤', label: 'Тісно!' },
  stranger: { icon: '😣', label: 'Чужинці в клітці!' },
  homesick: { icon: '🏠', label: 'Хоче додому, у клітку' },
  curious: { icon: '🐾', label: 'Досліджує квартиру' },
  loved: { icon: '😍', label: 'Балдіє' },
  happy: { icon: '😊', label: 'Щаслива тваринка' },
  calm: { icon: '🙂', label: 'Спокійно' },
}

export function trustLabel(t: number) {
  if (t < 25) return 'Дика'
  if (t < 50) return 'Насторожена'
  if (t < 75) return 'Звикла'
  return 'Ручна'
}

/** скільки лишилося до пологів, 0…1 */
export const pregnancyProgress = (p: Pet) => (p.pregnancy ? Math.min(1, p.pregnancy.t / p.pregnancy.dur) : 0)
export const pregnancyDur = (p: Pet) => PREGNANCY[p.species].dur
