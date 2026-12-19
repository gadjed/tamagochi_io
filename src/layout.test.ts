import { describe, expect, it } from 'vitest'
import { placeDef } from './config'
import { autoPlace, copyLimit, countOf, freeCopy, moveItem, placeBlocker, resolve, snapWall } from './layout'
import { Apartment } from './scene/apartment'
import { CageView } from './scene/cageView'
import { makeCage, makeRoom, newGame } from './state'

function tiered() {
  const s = newGame('hamster', 'Х', () => 0.3, undefined, 'f')
  const cage = s.cages[0]
  cage.size = 1
  return { s, cage, view: new CageView(cage) }
}

describe('розміщення предметів', () => {
  it('без запису — на звичному місці; переставлене — там, куди поставили', () => {
    const { cage, view } = tiered()
    cage.owned = ['wheel', 'chew', 'ball', 'bottle']
    const S = view.area.spots
    // з пляшечкою миски з водою немає — лише миска для корму
    expect(resolve(view.area, cage)).toEqual({
      food: { x: S.food.x, z: S.food.z, lvl: 0 },
      wheel: { x: S.wheel.x, z: S.wheel.z, lvl: 0 },
      chew: { x: S.chew.x, z: S.chew.z, lvl: 0 },
    })
    const L = view.levels[1]
    const at = { x: (L.minX + L.maxX) / 2, z: (L.minZ + L.maxZ) / 2, lvl: 1 }
    expect(placeBlocker(view.area, cage, 'chew', at)).toBeNull()
    moveItem(cage, cage, 'chew', at)
    expect(resolve(view.area, cage).chew).toEqual(at)
  })

  it('великі предмети — лише на дно; закріплені не переставляються; край, драбинка, миска й сусіди заважають', () => {
    const { cage, view } = tiered()
    cage.owned = ['house', 'wheel', 'bottle']
    const A = view.area
    const L1 = view.levels[1], L0 = view.levels[0]
    const mid1 = { x: (L1.minX + L1.maxX) / 2, z: (L1.minZ + L1.maxZ) / 2, lvl: 1 }
    expect(placeBlocker(A, cage, 'wheel', mid1)).toMatch(/лише на дно/)
    expect(placeBlocker(A, cage, 'bottle', { x: 0, z: 0, lvl: 0 })).toMatch(/не переставляється/)
    expect(placeBlocker(A, cage, 'house', { x: L0.maxX - 0.2, z: 0, lvl: 0 })).toMatch(/краю/)
    const r = view.ramps[0], RL = view.levels[r.lo.lvl]
    const nearRamp = {
      x: Math.max(RL.minX + 0.6, Math.min(RL.maxX - 0.6, r.lo.x)),
      z: Math.max(RL.minZ + 0.6, Math.min(RL.maxZ - 0.6, r.lo.z)), lvl: r.lo.lvl,
    }
    expect(placeBlocker(A, cage, 'bed', nearRamp)).toMatch(/драбинку/)
    expect(placeBlocker(A, cage, 'bed', { x: A.spots.food.x, z: A.spots.food.z, lvl: 0 })).toMatch(/миска/)
    const house = resolve(A, cage).house!
    expect(placeBlocker(A, cage, 'wheel', house)).toMatch(/хатинка/)
    // сам на своєму місці собі не заважає
    expect(placeBlocker(A, cage, 'house', house)).toBeNull()
  })

  it('поворот: вхід не можна розвернути в стінку; миски теж переставляються', () => {
    const s = newGame('guinea', 'С', () => 0.3, undefined, 'f')
    const cage = s.cages[0]
    const view = new CageView(cage)
    cage.owned = ['house']
    const A = view.area, L0 = view.levels[0]
    // хатинка біля задньої стінки: вхідом уперед можна, до стінки — ні
    const back = { x: A.spots.house.x, z: A.spots.house.z, lvl: 0 }
    expect(placeBlocker(A, cage, 'house', back)).toBeNull()
    expect(placeBlocker(A, cage, 'house', { ...back, rot: 2 })).toMatch(/поверни/)
    moveItem(cage, cage, 'house', { ...back, rot: 0 })
    view.sync()
    // двері хатинки дивляться туди ж, куди й вхід
    const door = view.zones[0].doors[0]
    expect(door.oz).toBeGreaterThan(back.z)
    // повернута на чверть: вхід дивиться праворуч
    moveItem(cage, cage, 'house', { ...back, rot: 1 })
    view.sync()
    const d2 = view.zones[0].doors[0]
    expect(d2.ox).toBeGreaterThan(back.x + 1)
    expect(d2.oz).toBeCloseTo(back.z)
    // миску для води — в інший куток
    const w = { x: L0.maxX - 1.2, z: L0.maxZ - 1.2, lvl: 0 }
    expect(placeBlocker(A, cage, 'water', w)).toBeNull()
    moveItem(cage, cage, 'water', w)
    view.sync()
    expect(view.spots.water).toMatchObject({ x: w.x, z: w.z })
    expect(view.eq.drinker.position.x).toBeCloseTo(w.x)
  })

  it('куплене стає на вільне місце; лежанки й хатки — спершу на полиці', () => {
    const { cage, view } = tiered()
    cage.owned = ['house', 'wheel', 'tunnel', 'chew', 'litter']
    for (const id of ['bed', 'hut'] as const) {
      const at = autoPlace(view.area, cage, id)!
      expect(at.lvl).toBeGreaterThan(0)
      cage.place = { ...cage.place, [id]: at }
      cage.owned.push(id)
    }
    const all = resolve(view.area, cage)
    const ids = Object.keys(all) as (keyof typeof all)[]
    // ніщо ні з чим не злиплося
    for (const a of ids) for (const b of ids) {
      if (a >= b || all[a]!.lvl !== all[b]!.lvl) continue
      expect(Math.hypot(all[a]!.x - all[b]!.x, all[a]!.z - all[b]!.z)).toBeGreaterThan((placeDef(a).r + placeDef(b).r) * 0.8)
    }
    const hammock = autoPlace(view.area, cage, 'hammock')
    expect(hammock?.lvl).toBe(0)
  })

  it('з клітки в клітку й на підлогу квартири: предмет переходить разом зі своїм місцем', () => {
    const { s, cage, view } = tiered()
    const other = makeCage(s, 1)
    s.cages.push(other)
    const room = makeRoom()
    cage.owned = ['wheel', 'chew']
    const v2 = new CageView(other)
    const at = autoPlace(v2.area, other, 'wheel')!
    expect(placeBlocker(v2.area, other, 'wheel', at)).toBeNull()
    moveItem(cage, other, 'wheel', at)
    expect(cage.owned).toEqual(['chew'])
    expect(other.owned).toEqual(['wheel'])
    expect(cage.place?.wheel).toBeUndefined()
    expect(resolve(v2.area, other).wheel).toEqual(at)
    void view

    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }, { x: 30, halfW: 6, halfD: 3.6 }])
    apt.cage = room
    const spot = autoPlace(apt.area, room, 'chew')!
    expect(spot.lvl).toBe(0)
    expect(placeBlocker(apt.area, room, 'chew', spot)).toBeNull()
    // на сидіння дивана — маленьке можна, колесо — ні; у сам диван на підлозі — ні
    const si = apt.levelNames.indexOf('диван'), sofa = apt.levels[si]
    const seat = { x: (sofa.minX + sofa.maxX) / 2, z: (sofa.minZ + sofa.maxZ) / 2 }
    expect(placeBlocker(apt.area, room, 'bed', { ...seat, lvl: si })).toBeNull()
    expect(placeBlocker(apt.area, room, 'wheel', { ...seat, lvl: si })).toMatch(/лише на підлогу/)
    expect(placeBlocker(apt.area, room, 'chew', { ...seat, lvl: 0 })).not.toBeNull()
    // на подушку лежанка вміщається
    const pi = apt.levelNames.indexOf('подушка'), pil = apt.levels[pi]
    expect(placeBlocker(apt.area, room, 'bed', { x: (pil.minX + pil.maxX) / 2, z: (pil.minZ + pil.maxZ) / 2, lvl: pi })).toBeNull()
    moveItem(cage, room, 'chew', spot)
    apt.syncItems()
    expect(apt.items.obstacles.length).toBe(1)
    expect(apt.eq.obstacles).toContain(apt.items.obstacles[0])
    expect(apt.spots.chew).toEqual(spot)
  })
})

describe('сінниця на стінці', () => {
  it('завжди висить на стінці, сіном досередини; посеред клітки й у квартирі — ні', () => {
    const s = newGame('guinea', 'С', () => 0.3, undefined, 'f')
    const cage = s.cages[0]
    cage.owned.push('hayrack')
    const view = new CageView(cage)
    const A = view.area, L = A.levels[0]
    // старе збереження: стояла посеред дна — тепер на найближчій стінці
    cage.place = { ...cage.place, hayrack: { x: 0, z: 0.4, lvl: 0 } }
    const p = resolve(A, cage).hayrack!
    expect(Math.min(p.z - L.minZ, L.maxZ - p.z, p.x - L.minX, L.maxX - p.x)).toBeCloseTo(0.35)
    expect(placeBlocker(A, cage, 'hayrack', { x: 0, z: 0, lvl: 0 })).toMatch(/стінку/)
    // до лівої стінки — повертається сіном праворуч (rot 1)
    const left = snapWall(L, { x: L.minX + 0.5, z: 0.3, lvl: 0 })
    expect(left.rot).toBe(1)
    expect(left.x).toBeCloseTo(L.minX + 0.35)
    const at = autoPlace(A, { ...cage, owned: cage.owned.filter((i) => i !== 'hayrack'), place: {} }, 'hayrack')
    expect(at).not.toBeNull()
    const room = makeRoom()
    const apt = new Apartment()
    expect(placeBlocker(apt.area, room, 'hayrack', { x: 20, z: 10, lvl: 0 })).toMatch(/клітки/)
  })
})

describe('кілька однакових предметів (фідбек)', () => {
  it('гамаків і гризаків — скільки вміщає клітка: мала 1, середня 2, велика 3; колесо — одне', () => {
    const s = newGame('guinea', 'С')
    const cage = s.cages[0]
    expect(copyLimit(cage)).toBe(1)
    cage.owned = ['hammock', 'wheel']
    expect(freeCopy(cage, 'hammock')).toBeNull()
    expect(freeCopy(cage, 'wheel')).toBeNull()
    cage.size = 2
    expect(freeCopy(cage, 'hammock')).toBe('hammock~2')
    const view = new CageView(cage)
    for (const id of ['hammock~2', 'hammock~3'] as const) {
      const at = autoPlace(view.area, cage, id)
      expect(at).not.toBeNull()
      cage.place = { ...cage.place, [id]: at! }
      cage.owned.push(id)
    }
    expect(countOf(cage, 'hammock')).toBe(3)
    expect(freeCopy(cage, 'hammock')).toBeNull()
    // копії стоять окремо, не одна в одній
    const r = resolve(view.area, cage)
    const ps = [r.hammock!, r['hammock~2']!, r['hammock~3']!]
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z)).toBeGreaterThan(1)
  })

  it('копію переносять в іншу клітку — там вона дістає вільний номер', () => {
    const s = newGame('guinea', 'С')
    const a = s.cages[0]
    a.size = 1
    a.owned = ['chew', 'chew~2']
    const b = makeCage(s, 1)
    const dest = moveItem(a, b, 'chew~2', { x: 0, z: 0, lvl: 0 })
    expect(dest).toBe('chew')
    expect(a.owned).toEqual(['chew'])
    expect(b.owned).toEqual(['chew'])
    expect(b.place?.chew).toEqual({ x: 0, z: 0, lvl: 0 })
  })
})
