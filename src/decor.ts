// Дрібниці в квартирі: тарілки, чашки, склянки, книжки. Стоять на поверхнях меблів, їх переставляють рукою,
// а котик любить їх скидати. Чиста логіка без three.js
import { inRect, type Level } from './brain'
import type { CatGear } from './cats'

export type DecorKind = 'plate' | 'cup' | 'glass' | 'book' | CatGear

/** floor — лише на підлогу (котячі речі) */
export const DECOR: Record<DecorKind, { name: string; icon: string; r: number; floor?: boolean }> = {
  plate: { name: 'Тарілка', icon: '🍽️', r: 0.6 },
  cup: { name: 'Чашка', icon: '☕', r: 0.38 },
  glass: { name: 'Склянка', icon: '🥛', r: 0.3 },
  book: { name: 'Книжка', icon: '📕', r: 0.7 },
  catbed: { name: 'Лежанка для котика', icon: '🛏️', r: 2.6, floor: true },
  post: { name: 'Дряпалка', icon: '🪵', r: 1.3, floor: true },
  litter: { name: 'Котячий лоток', icon: '🚽', r: 1.2, floor: true },
  fountain: { name: 'Водний фонтанчик', icon: '⛲', r: 1.0, floor: true },
  feeder: { name: 'Автокормушка', icon: '🥫', r: 1.0, floor: true },
  robot: { name: 'Робот-пилосос', icon: '🤖', r: 0.9, floor: true },
  mouse: { name: 'Іграшкова мишка', icon: '🐭', r: 0.5, floor: true },
  yarn: { name: 'Клубок', icon: '🧶', r: 0.5, floor: true },
  bell: { name: 'М\'ячик з дзвіночком', icon: '🔔', r: 0.4, floor: true },
  fish: { name: 'Рибка з м\'ятою', icon: '🐟', r: 0.6, floor: true },
}

/** посуд і книжки: це котик любить скидати */
export const DISHES: DecorKind[] = ['plate', 'cup', 'glass', 'book']

/** що де стоїть; down — упало й лежить на боці */
export interface DecorItem { id: number; kind: DecorKind; x: number; z: number; lvl: number; rot?: number; down?: boolean }

/** поверхні квартири: їхні межі й назви (0 — підлога) */
export interface Surfaces { levels: Level[]; names: string[] }

/** звична розстановка: на обідньому столі — посуд, на журнальному столику — чашка й книжка, на стільниці — тарілки, на тумбочці — склянка */
export function defaultDecor(S: Surfaces): DecorItem[] {
  const out: DecorItem[] = []
  const put = (on: string, kind: DecorKind, x: number, z: number, rot = 0) => {
    const lvl = S.names.indexOf(on)
    if (lvl > 0 && inRect(S.levels[lvl], x, z)) out.push({ id: out.length + 1, kind, x, z, lvl, ...(rot ? { rot } : {}) })
  }
  put('обідній стіл', 'plate', 8.5, 37.8)
  put('обідній стіл', 'plate', 15.5, 37.8)
  put('обідній стіл', 'plate', 8.5, 42.2)
  put('обідній стіл', 'glass', 11, 39.2)
  put('обідній стіл', 'glass', 13, 40.8)
  put('журнальний столик', 'cup', 30, 11.8)
  put('журнальний столик', 'book', 35.5, 12.5, 1)
  put('кухонна стільниця', 'plate', -12, 52.6)
  put('кухонна стільниця', 'cup', -6, 52.4)
  put('кухонна стільниця', 'glass', 2, 52.6)
  put('тумбочка', 'glass', 109.6, 52.2)
  put('тумбочка', 'book', 111.4, 54, 1)
  put('ліжко', 'book', 99, 46.5)
  return out
}

/** чому сюди не можна поставити; null — можна. На підлозі ще й меблі заважають (blocked) */
export function decorBlocker(S: Surfaces, list: DecorItem[], it: DecorItem, at: { x: number; z: number; lvl: number },
  blocked?: (x: number, z: number, r: number) => boolean): string | null {
  const L = S.levels[at.lvl]
  if (!L) return 'Сюди не поставиш'
  const r = DECOR[it.kind].r
  if (DECOR[it.kind].floor && at.lvl > 0) return `${DECOR[it.kind].name} — лише на підлогу`
  const m = at.lvl === 0 ? 0 : r * 0.7
  if (at.x < L.minX + m || at.x > L.maxX - m || at.z < L.minZ + m || at.z > L.maxZ - m) return 'Не влазить — надто близько до краю'
  for (const o of list) {
    if (o.id === it.id || o.lvl !== at.lvl) continue
    if (Math.hypot(o.x - at.x, o.z - at.z) < (r + DECOR[o.kind].r) * 0.85) return `Тут уже стоїть ${DECOR[o.kind].name.toLowerCase()}`
  }
  if (at.lvl === 0 && blocked?.(at.x, at.z, r)) return 'Тут меблі чи стіна'
  return null
}

/** котик штовхнув лапкою в напрямку (dx, dz): предмет ковзає до краю й падає — на нижчу поверхню під ним або на підлогу */
export function fallPath(S: Surfaces, it: DecorItem, dx: number, dz: number) {
  const d = Math.hypot(dx, dz) || 1
  const ux = dx / d, uz = dz / d
  const L = S.levels[it.lvl]
  // до краю
  let t = 0
  while (t < 40 && inRect(L, it.x + ux * t, it.z + uz * t)) t += 0.05
  const edge = { x: it.x + ux * t, z: it.z + uz * t }
  let land = { x: edge.x + ux * 0.7, z: edge.z + uz * 0.7 }
  // нижча поверхня під точкою падіння (зі спинки дивана — на сидіння), інакше — підлога
  let lvl = 0
  for (let i = 1; i < S.levels.length; i++) {
    const Q = S.levels[i]
    if (Q.y < L.y - 0.3 && inRect(Q, land.x, land.z, -DECOR[it.kind].r * 0.3) && (lvl === 0 || Q.y > S.levels[lvl].y)) lvl = i
  }
  // на підлозі — не далі за стіни кімнати: річ з краю стола падає в межах квартири
  if (lvl === 0) {
    const F = S.levels[0], m = 0.2
    land = { x: Math.min(F.maxX - m, Math.max(F.minX + m, land.x)), z: Math.min(F.maxZ - m, Math.max(F.minZ + m, land.z)) }
  }
  return { edge, land: { ...land, lvl } }
}

/** вільне місце на підлозі для нової речі: біля бажаної точки, по спіралі */
export function freeFloorSpot(S: Surfaces, list: DecorItem[], it: DecorItem, want: { x: number; z: number },
  blocked?: (x: number, z: number, r: number) => boolean) {
  for (let r = 0; r < 30; r += 1.5) {
    const n = r === 0 ? 1 : Math.ceil(r * 4)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const at = { x: want.x + Math.cos(a) * r, z: want.z + Math.sin(a) * r, lvl: 0 }
      if (!decorBlocker(S, list, it, at, blocked)) return at
    }
  }
  return null
}
