import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { inRect } from './brain'
import { CatBrain } from './cat'
import { DECOR, decorBlocker, defaultDecor, fallPath, type DecorItem } from './decor'
import { Apartment, CAT_BOWL, CAT_WATER, decorMesh } from './scene/apartment'
import { newGame, type Save } from './state'
import { makeCat } from './cats'

/** у новій грі котика нема — у тестах беремо одного */
function catOf(s: Save) {
  if (!s.cats.length) s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
  return s.cats[0]
}

function withRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random
  let x = seed
  Math.random = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296)
  try { return fn() } finally { Math.random = orig }
}

const apt = new Apartment()
apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
const S = apt.surfaces

describe('посуд у квартирі', () => {
  it('розставлено по своїх поверхнях, у межах і без накладань', () => {
    const list = defaultDecor(S)
    expect(list.length).toBeGreaterThanOrEqual(10)
    for (const on of ['обідній стіл', 'журнальний столик', 'кухонна стільниця', 'тумбочка']) {
      expect(list.some((d) => S.names[d.lvl] === on)).toBe(true)
    }
    for (const d of list) expect(decorBlocker(S, list, d, d)).toBeNull()
  })

  it('кожна поверхня — свої межі: за край і впритул до іншого не ставиться', () => {
    const list = defaultDecor(S)
    const cup = list.find((d) => d.kind === 'cup')!
    const t = S.names.indexOf('обідній стіл'), T = S.levels[t]
    expect(decorBlocker(S, list, cup, { x: T.maxX - 0.05, z: (T.minZ + T.maxZ) / 2, lvl: t })).toMatch(/краю/)
    const plate = list.find((d) => d.kind === 'plate' && d.lvl === t)!
    expect(decorBlocker(S, list, cup, { x: plate.x + 0.2, z: plate.z, lvl: t })).toMatch(/тарілка/)
    expect(decorBlocker(S, list, cup, { x: (T.minX + T.maxX) / 2, z: T.maxZ - 1, lvl: t })).toBeNull()
    // на подушку й на підлогу — теж можна; у шафу на підлозі — ні
    const p = S.names.indexOf('подушка'), P = S.levels[p]
    expect(decorBlocker(S, list, cup, { x: (P.minX + P.maxX) / 2, z: (P.minZ + P.maxZ) / 2, lvl: p })).toBeNull()
    const A = apt.area
    expect(decorBlocker(S, list, cup, { x: 20, z: 10, lvl: 0 }, (x, z, r) => !!A.blocked?.(x, z, r, 0))).toBeNull()
    expect(decorBlocker(S, list, cup, { x: 33, z: 20, lvl: 0 }, (x, z, r) => !!A.blocked?.(x, z, r, 0))).toMatch(/меблі/)
  })

  it('штовхнули — ковзає до краю й падає за край: на підлогу, а зі спинки дивана — на сидіння', () => {
    const t = S.names.indexOf('обідній стіл'), T = S.levels[t]
    const cup: DecorItem = { id: 1, kind: 'cup', x: (T.minX + T.maxX) / 2, z: (T.minZ + T.maxZ) / 2, lvl: t }
    const f = fallPath(S, cup, 1, 0)
    expect(f.edge.x).toBeCloseTo(T.maxX, 0)
    expect(f.land.lvl).toBe(0)
    expect(inRect(T, f.land.x, f.land.z)).toBe(false)
    const b = S.names.indexOf('спинка дивана'), B = S.levels[b]
    const g = fallPath(S, { id: 2, kind: 'glass', x: 33, z: (B.minZ + B.maxZ) / 2, lvl: b }, 0, -1)
    expect(S.names[g.land.lvl]).toBe('диван')
  })

  it('котик на меблях скидає посуд — і той опиняється нижче', () => withRandom(7, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const home = new Apartment()
    home.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const list = defaultDecor(home.surfaces)
    home.setDecor(list)
    const before = new Map(list.map((d) => [d.id, home.levels[d.lvl].y]))
    const swiped: string[] = []
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls,
      place: home, roamers: () => [], cages: () => [],
      event: (e) => { if (e.kind === 'swipe') swiped.push(e.name) },
    })
    for (let i = 0; i < 72000 && swiped.length < 2; i++) {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      // потреба какає заморожена: щоб лоток не змішував RNG цього тесту
      s.cats[0].stats.bowel = 0
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      home.tick(0.05)
    }
    for (let i = 0; i < 40; i++) home.tick(0.05)
    expect(swiped.length).toBeGreaterThan(0)
    const fell = list.filter((d) => d.down)
    expect(fell.length).toBeGreaterThan(0)
    for (const d of fell) {
      expect(home.levels[d.lvl].y).toBeLessThan(before.get(d.id)!)
      expect(inRect(home.levels[d.lvl], d.x, d.z)).toBe(true)
      expect(DECOR[d.kind]).toBeDefined()
    }
  }))
})

describe('автокормушка і фонтанчик на килимку', () => {
  it('техніка ставить просто на місце миски; инші речі — ні', () => {
    expect(apt.area.blocked?.(CAT_BOWL.x, CAT_BOWL.z, 1.0, 0, 'feeder')).toBeFalsy()
    expect(apt.area.blocked?.(CAT_WATER.x, CAT_WATER.z, 1.0, 0, 'fountain')).toBeFalsy()
    // а от іграшку біля миски не поставити — кіт має підхід; автоkормушку — не на поїлку
    expect(apt.area.blocked?.(CAT_BOWL.x, CAT_BOWL.z, 1.0, 0, 'mouse')).toBeTruthy()
    expect(apt.area.blocked?.(CAT_WATER.x, CAT_WATER.z, 1.0, 0, 'feeder')).toBeTruthy()
  })

  it('автокормушка стоїть фронтом (віконцем і мискою) до -Z — звідки підходить кіт', () => {
    const m = decorMesh('feeder')
    m.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(m)
    expect(box.min.z).toBeLessThan(-1.0)
  })
})

describe('падіння речі з краю', () => {
  it('на підлозі приземлення лишається в межах квартири, навіть біля самої стіни', () => {
    const home = new Apartment()
    home.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const F = home.surfaces.levels[0]
    const item = { id: 1, kind: 'book', x: F.maxX - 0.3, z: 0, lvl: 0 } as unknown as DecorItem
    const { land } = fallPath(home.surfaces, item, 1, 0)
    expect(land.lvl).toBe(0)
    expect(land.x).toBeLessThanOrEqual(F.maxX)
    expect(land.x).toBeGreaterThanOrEqual(F.minX)
  })
})
