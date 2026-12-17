import { CAGE, FOODS, type FoodId } from './config'
import type { Save, TrickId } from './state'

export const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v))

export const MAX_POOPS = 40
export const SICK_BELOW = 40

export function tickNeeds(s: Save, dt: number, asleep: boolean) {
  const st = s.stats
  const slow = asleep ? 0.5 : 1
  st.satiety = clamp(st.satiety - (100 / 1500) * dt * slow)
  st.hydration = clamp(st.hydration - (100 / 1200) * dt * slow)
  st.fun = clamp(st.fun - (100 / 1320) * dt * slow)
  const sleepRate = s.owned.includes('house') ? 100 / 110 : 100 / 180
  st.energy = clamp(st.energy + (asleep ? sleepRate : -100 / 1800) * dt)
  st.bowel = clamp(st.bowel + (100 / 240) * dt * slow)
  st.fur = clamp(st.fur - (100 / 2700) * dt * (1 + s.dirt / 100))
  s.dirt = clamp(s.dirt + (0.01 + s.poops.length * 0.012) * dt)

  let dh = 0
  if (st.satiety < 15) dh -= 0.09
  if (st.hydration < 15) dh -= 0.12
  if (s.dirt > 75) dh -= 0.07
  if (dh === 0 && st.satiety > 35 && st.hydration > 35 && s.dirt < 50) dh = 0.06
  st.health = clamp(st.health + dh * dt, 5)
  if (isSick(s)) st.trust = clamp(st.trust - 0.01 * dt)
}

export const isSick = (s: Save) => s.stats.health < SICK_BELOW

export function mood(s: Save) {
  const st = s.stats
  return (
    st.satiety * 0.25 + st.hydration * 0.2 + st.fun * 0.25 +
    st.health * 0.2 + (100 - s.dirt) * 0.1
  )
}

export function eat(s: Save, id: FoodId) {
  const f = FOODS[id]
  const st = s.stats
  const k = id === s.fav ? 1.4 : id === s.hated ? 0.6 : 1
  st.satiety = clamp(st.satiety + f.satiety * k)
  st.fun = clamp(st.fun + (id === s.hated ? -12 : f.fun * k + (id === s.fav ? 12 : 0)))
  st.health = clamp(st.health + f.health, 5)
  st.bowel = clamp(st.bowel + f.satiety * 0.6)
  let found: 'fav' | 'hated' | null = null
  if (id === s.fav && !s.discovered.fav) {
    s.discovered.fav = true
    found = 'fav'
  }
  if (id === s.hated && !s.discovered.hated) {
    s.discovered.hated = true
    found = 'hated'
  }
  return found
}

export const TRICKS: Record<TrickId, { name: string; icon: string; difficulty: number }> = {
  stand: { name: 'Стійка', icon: '🧍', difficulty: 0 },
  spin: { name: 'Крутись', icon: '🌀', difficulty: 0.12 },
  jump: { name: 'Стрибок', icon: '⤴️', difficulty: 0.25 },
}

export function trickChance(s: Save, id: TrickId) {
  const base = 0.45 - TRICKS[id].difficulty + s.tricks[id] * 0.006 + (s.stats.trust - 50) * 0.003
  return clamp(base, 0.1, 0.98)
}

/** причина, чому зараз не можна дати команду, або null */
export function trickBlocker(s: Save) {
  if (isSick(s)) return 'Хворій тваринці не до трюків'
  if (s.stats.trust < 40) return 'Замало довіри. Трюки — від 40'
  if (s.stats.energy < 15) return 'Немає сил, хай поспить'
  if (s.stats.satiety > 96) return 'Переїла, ласощі її зараз не цікавлять'
  return null
}

export function attemptTrick(s: Save, id: TrickId, roll: number) {
  const ok = roll < trickChance(s, id)
  const st = s.stats
  st.energy = clamp(st.energy - 4)
  s.tricks[id] = clamp(s.tricks[id] + (ok ? 9 : 4))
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
  const healthFloor = Math.min(s.stats.health, 35)
  const trust = s.stats.trust
  while (left > 0) {
    const dt = Math.min(10, left)
    left -= dt
    tickNeeds(s, dt, s.stats.energy < 30)
    s.stats.health = Math.max(s.stats.health, healthFloor)
    s.stats.energy = Math.max(s.stats.energy, 25)
    if (s.stats.bowel >= 100 && s.poops.length < MAX_POOPS) {
      s.stats.bowel = 10
      s.poops.push({
        x: (rnd() * 2 - 1) * (CAGE.halfW - 0.8),
        z: (rnd() * 2 - 1) * (CAGE.halfD - 0.8),
      })
    }
  }
  s.stats.trust = trust
}

export type Emotion =
  | 'sick' | 'scared' | 'sleeping' | 'thirsty' | 'hungry' | 'tired'
  | 'bored' | 'loved' | 'happy' | 'calm'

export function emotionOf(s: Save, ctx: { fear: number; asleep: boolean; petted: boolean }): Emotion {
  const st = s.stats
  if (isSick(s)) return 'sick'
  if (ctx.fear > 45) return 'scared'
  if (ctx.asleep) return 'sleeping'
  if (st.hydration < 25) return 'thirsty'
  if (st.satiety < 25) return 'hungry'
  if (st.energy < 20) return 'tired'
  if (ctx.petted) return 'loved'
  if (st.fun < 25) return 'bored'
  if (mood(s) > 72) return 'happy'
  return 'calm'
}

export const EMOTIONS: Record<Emotion, { icon: string; label: string }> = {
  sick: { icon: '🤒', label: 'Хворіє' },
  scared: { icon: '😱', label: 'Боїться' },
  sleeping: { icon: '😴', label: 'Спить' },
  thirsty: { icon: '💧', label: 'Хоче пити' },
  hungry: { icon: '🍽️', label: 'Хоче їсти' },
  tired: { icon: '🥱', label: 'Втома' },
  bored: { icon: '😞', label: 'Нудьгує' },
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
