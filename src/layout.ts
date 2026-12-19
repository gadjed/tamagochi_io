// Де стоять предмети: у клітці (дно й полиці) або на підлозі квартири. Чиста логіка без DOM і three.js
import { inRect, type Level, type Ramp } from './brain'
import {
  APPROACH, baseOf, copyId, isBuiltin, isMulti, maxCopies, placeDef, turn, WALL_GAP, WALL_HALF,
  type ItemId, type OwnedId, type PlaceId, type Placement, type Spots,
} from './config'
import type { Cage } from './state'

export type Placements = Partial<Record<PlaceId, Placement>>

/** місце, куди можна ставити предмети */
export interface Area {
  levels: Level[]
  ramps: Ramp[]
  /** звичні місця обладнання (для старих збережень і як перша спроба) */
  spots: Spots
  /** миски, які тут є завжди (у клітці — так, на підлозі квартири — ні) */
  builtins: ('food' | 'water')[]
  /** те, що не переставляється: пляшечка на стінці */
  fixed: { x: number; z: number; r: number; lvl: number }[]
  /** квартира: поверхи — це підлога й поверхні меблів */
  roam?: boolean
  /** зайнято меблями чи стіною (квартира); lvl — на якій поверхні; kind — хто ставиться (фонтанчик/автокормушка — на місце мисок) */
  blocked?(x: number, z: number, r: number, lvl: number, kind?: string): boolean
}

/** скільки відступати від краю поверху: щоб предмет не звисав */
const edge = (id: PlaceId) => placeDef(id).r * 0.7
/** від кінця драбинки: прохід вільний */
const RAMP_GAP = 0.9

/**
 * настінна річ: до найближчої стінки, спиною до неї. rot 0 — задня стінка (minZ), 1 — ліва (minX),
 * 2 — передня (maxZ), 3 — права (maxX); уздовж стінки — не за кут
 */
export function snapWall(L: Level, at: { x: number; z: number; lvl: number }): Placement {
  const d = [at.z - L.minZ, at.x - L.minX, L.maxZ - at.z, L.maxX - at.x]
  const rot = d.indexOf(Math.min(...d))
  const cx = (v: number) => Math.max(L.minX + WALL_HALF, Math.min(L.maxX - WALL_HALF, v))
  const cz = (v: number) => Math.max(L.minZ + WALL_HALF, Math.min(L.maxZ - WALL_HALF, v))
  const p = rot === 0 ? { x: cx(at.x), z: L.minZ + WALL_GAP }
    : rot === 1 ? { x: L.minX + WALL_GAP, z: cz(at.z) }
    : rot === 2 ? { x: cx(at.x), z: L.maxZ - WALL_GAP }
    : { x: L.maxX - WALL_GAP, z: cz(at.z) }
  return { ...p, lvl: at.lvl, ...(rot ? { rot } : {}) }
}

const onWall = (L: Level, p: Placement) => {
  const q = snapWall(L, p)
  return Math.abs(q.x - p.x) < 1e-3 && Math.abs(q.z - p.z) < 1e-3 && (q.rot ?? 0) === (p.rot ?? 0)
}

/** що тут стоїть і може мати місце: миски й куплене (крім м'ячика, що котиться, і пляшечки на стінці) */
const placeable = (area: Area, cage: Cage): PlaceId[] =>
  [...area.builtins, ...cage.owned.filter((id) => !placeDef(id).fixed && baseOf(id) in area.spots)]

/** скільки однакових предметів уміщає ця клітка (підлога квартири — до 3) */
export const copyLimit = (cage: Cage) => (cage.id < 0 ? 3 : maxCopies(cage.size))

/** скільки штук цього предмета вже є */
export const countOf = (cage: Cage, id: ItemId) => cage.owned.filter((o) => baseOf(o) === id).length

/** під яким id поставити ще один такий предмет; null — більше не можна (не кратний чи клітка замала) */
export function freeCopy(cage: Cage, id: ItemId): OwnedId | null {
  if (!isMulti(id)) return cage.owned.includes(id) ? null : id
  for (let k = 1; k <= copyLimit(cage); k++) {
    const c = copyId(id, k)
    if (!cage.owned.includes(c)) return c
  }
  return null
}

/** де зараз стоїть кожен предмет: куди переставили, а якщо не влазить (клітку змінили) — на звичному місці */
export function resolve(area: Area, cage: Cage): Placements {
  const out: Placements = {}
  for (const id of placeable(area, cage)) {
    const sp = area.spots[baseOf(id) as keyof Spots]
    const p = cage.place?.[id]
    const L = p && area.levels[p.lvl]
    const m = edge(id)
    if (placeDef(id).wall) {
      // сінниця — завжди на стінці (і в старих збереженнях, де стояла посеред клітки)
      const L0 = area.levels[0]
      out[id] = snapWall(L0, p && p.lvl === 0 ? p : { x: sp.x, z: sp.z, lvl: 0 })
      continue
    }
    if (p && L && p.x >= L.minX + m - 1e-6 && p.x <= L.maxX - m + 1e-6 && p.z >= L.minZ + m - 1e-6 && p.z <= L.maxZ - m + 1e-6) {
      out[id] = p
    } else if (id !== baseOf(id)) {
      // копія без свого місця (клітку зменшили?) — поруч зі звичним, а не просто в ньому
      out[id] = { x: sp.x + (Number(id.split('~')[1]) - 1) * 1.6 * (sp.x > 0 ? -1 : 1), z: sp.z, lvl: 0 }
    } else {
      out[id] = { x: sp.x, z: sp.z, lvl: 0 }
    }
  }
  return out
}

/** чому сюди не можна поставити предмет; null — можна. Старе місце самого предмета не заважає */
export function placeBlocker(area: Area, cage: Cage, id: PlaceId, at: Placement): string | null {
  const it = placeDef(id)
  if (it.fixed) return `${it.name} не переставляється`
  const L = area.levels[at.lvl]
  if (!L) return 'Сюди не поставиш'
  if (it.floor && at.lvl > 0) return area.roam ? `${it.name} завелика для меблів — лише на підлогу` : `${it.name} завелика для полиці — лише на дно`
  if (it.wall) {
    if (area.roam) return `${it.name} вішається лише на стінку клітки`
    if (!onWall(L, at)) return `${it.name} вішається на стінку`
  } else {
    const m = edge(id)
    if (at.x < L.minX + m || at.x > L.maxX - m || at.z < L.minZ + m || at.z > L.maxZ - m) return 'Не влазить — надто близько до краю'
  }
  // до входу чи до колеса тваринка має підійти
  for (const [dx, dz] of isBuiltin(id) ? [] : APPROACH[baseOf(id) as ItemId] ?? []) {
    const q = turn(at, dx, dz)
    if (!inRect(L, q.x, q.z) || area.blocked?.(q.x, q.z, 0.3, at.lvl)) return 'Вхід упирається в стінку — поверни клавішею R'
  }
  for (const r of area.ramps) {
    // переліт птаха — у повітрі, предметам на дні не заважає
    if (r.kind === 'fly') continue
    for (const e of [r.lo, r.hi]) {
      if (e.lvl === at.lvl && Math.hypot(e.x - at.x, e.z - at.z) < it.r + RAMP_GAP) return 'Не загороджуй драбинку'
    }
  }
  for (const f of area.fixed) {
    if (f.lvl === at.lvl && Math.hypot(f.x - at.x, f.z - at.z) < it.r + f.r) return 'Тут висить поїлка'
  }
  const now = resolve(area, cage)
  for (const [other, p] of Object.entries(now) as [PlaceId, Placement][]) {
    if (other === id) continue
    if (p.lvl === at.lvl && Math.hypot(p.x - at.x, p.z - at.z) < (it.r + placeDef(other).r) * 0.85) {
      return `Тут уже стоїть ${placeDef(other).name.toLowerCase()}`
    }
  }
  if (area.blocked?.(at.x, at.z, it.r, at.lvl)) return 'Тут меблі чи стіна'
  return null
}

/** куди поставити щойно куплене: на звичне місце, а якщо зайнято — у перше вільне.
 * Лежанки й хатки — спершу на полиці (щоб верхні поверхи не пустували) */
export function autoPlace(area: Area, cage: Cage, id: OwnedId): Placement | null {
  const it = placeDef(id)
  const levels = area.levels.map((_, i) => i).filter((i) => !(it.floor && i > 0) && !(area.roam && i > 0))
  const order = !it.floor && levels.length > 1 ? [...levels.filter((i) => i > 0), 0] : levels
  const sp = area.spots[baseOf(id) as keyof Spots]
  const tryAt = (p: Placement) => (placeBlocker(area, cage, id, p) ? null : p)
  if (it.wall) {
    // уздовж стінок: спершу звичне місце, далі — по периметру
    const L = area.levels[0]
    if (!L || area.roam) return null
    const cand: Placement[] = [snapWall(L, { x: sp.x, z: sp.z, lvl: 0 })]
    for (let x = L.minX; x <= L.maxX; x += 0.4) cand.push(snapWall(L, { x, z: L.minZ, lvl: 0 }), snapWall(L, { x, z: L.maxZ, lvl: 0 }))
    for (let z = L.minZ; z <= L.maxZ; z += 0.4) cand.push(snapWall(L, { x: L.minX, z, lvl: 0 }), snapWall(L, { x: L.maxX, z, lvl: 0 }))
    return cand.find((p) => !placeBlocker(area, cage, id, p)) ?? null
  }
  for (const lvl of order) {
    if (lvl === 0) {
      const p = tryAt({ x: sp.x, z: sp.z, lvl: 0 })
      if (p) return p
    }
    // перебираємо від задньої стінки вперед: позаду предмети не заважають дивитися
    const L = area.levels[lvl], m = edge(id), step = 0.4
    for (let z = L.minZ + m; z <= L.maxZ - m + 1e-6; z += step) {
      for (let x = L.minX + m; x <= L.maxX - m + 1e-6; x += step) {
        for (const rot of [0, 1, 3, 2]) {
          const p = tryAt({ x, z, lvl, ...(rot ? { rot } : {}) })
          if (p) return p
        }
      }
    }
  }
  return null
}

/** переставити предмет (уже перевірено placeBlocker): у межах клітки або з однієї в іншу (миски — лише у своїй) */
export function moveItem(from: Cage, to: Cage, id: PlaceId, at: Placement): PlaceId {
  // в іншій клітці копія дістає вільний там номер («hammock~2» → «hammock»)
  let dest = id
  if (from !== to && !isBuiltin(id)) {
    const i = from.owned.indexOf(id)
    if (i >= 0) from.owned.splice(i, 1)
    if (from.place) delete from.place[id]
    dest = freeCopy(to, baseOf(id)) ?? id
    to.owned.push(dest)
  }
  to.place = { ...to.place, [dest]: { x: at.x, z: at.z, lvl: at.lvl, ...(at.rot ? { rot: at.rot } : {}) } }
  return dest
}
