// Підстилка в місцях, де копав хом'як: нора — заглиблення (h < 0), совок вирівнює її назад до нуля.
// Координати — локальні в клітці, як у какульок.

export interface Heap { x: number; z: number; h: number }

/** найглибша нора, на яку хом'як може розрити підстилку (м) */
export const HOLE_MAX = 0.3
/** найбільше нір у клітці: далі копання лише поглиблює найближчу (інакше масив і перерахунок підлоги ростуть без кінця) */
export const MAX_HOLES = 40
/** на якій відстані від центру копання нора ще та сама */
const SAME_HOLE = 0.35
/** менше — вважається вирівняним і зникає */
const FLAT = 0.03

/** хом'як риє в (x, z): нора поглиблюється, поки не досягне HOLE_MAX */
export function digHole(heaps: Heap[], x: number, z: number, amount: number): void {
  let best: Heap | undefined
  let bestD = SAME_HOLE
  for (const hp of heaps) {
    const d = Math.hypot(hp.x - x, hp.z - z)
    if (d < bestD) { bestD = d; best = hp }
  }
  if (!best && heaps.length >= MAX_HOLES) {
    // місце скінчилось — поглиблюємо найближчу будь-яку, нових не додаємо
    for (const hp of heaps) {
      const d = Math.hypot(hp.x - x, hp.z - z)
      if (!best || d < Math.hypot(best.x - x, best.z - z)) best = hp
    }
  }
  if (!best) {
    heaps.push({ x, z, h: -Math.min(HOLE_MAX, amount) })
    return
  }
  best.h = Math.max(-HOLE_MAX, best.h - amount)
}

/** совок веде по підстилці в (x, z) — нори в радіусі засипаються (шар повертається до рівня підлоги); вирівняні зникають */
export function levelHeaps(heaps: Heap[], x: number, z: number, amount: number, radius = 0.5): void {
  for (let i = heaps.length - 1; i >= 0; i--) {
    const hp = heaps[i]
    if (Math.hypot(hp.x - x, hp.z - z) > radius) continue
    // до нуля, без перескоку
    hp.h = hp.h < 0 ? Math.min(0, hp.h + amount) : Math.max(0, hp.h - amount)
    if (Math.abs(hp.h) < FLAT) heaps.splice(i, 1)
  }
}
