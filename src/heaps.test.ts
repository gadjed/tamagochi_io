import { describe, expect, it } from 'vitest'
import { HOLE_MAX, MAX_HOLES, digHole, levelHeaps, type Heap } from './heaps'

describe('нори в підстилці', () => {
  it('копання в одному місці поглиблює ту саму нору, а не створює нову', () => {
    const hs: Heap[] = []
    digHole(hs, 1, 1, 0.1)
    digHole(hs, 1.1, 1.05, 0.1)
    expect(hs).toHaveLength(1)
    expect(hs[0].h).toBeCloseTo(-0.2)
  })

  it('нора не глибша за HOLE_MAX', () => {
    const hs: Heap[] = []
    for (let i = 0; i < 100; i++) digHole(hs, 0, 0, 0.5)
    expect(hs[0].h).toBe(-HOLE_MAX)
  })

  it('копання створює заглиблення, а не горбок', () => {
    const hs: Heap[] = []
    digHole(hs, 0, 0, 0.2)
    expect(hs[0].h).toBeLessThan(0)
  })

  it('нір не більше MAX_HOLES, навіть коли хом’як риє скрізь', () => {
    const hs: Heap[] = []
    for (let i = 0; i < MAX_HOLES * 3; i++) digHole(hs, i * 1.0, (i % 7) * 1.0, 0.05)
    expect(hs.length).toBeLessThanOrEqual(MAX_HOLES)
  })

  it('далекі копання — різні нори', () => {
    const hs: Heap[] = []
    digHole(hs, 0, 0, 0.1)
    digHole(hs, 2, 2, 0.1)
    expect(hs).toHaveLength(2)
  })

  it('совок засипає нору в радіусі, поза радіусом — не чіпає', () => {
    const hs: Heap[] = [{ x: 0, z: 0, h: -0.2 }, { x: 3, z: 3, h: -0.2 }]
    levelHeaps(hs, 0.1, 0, 0.05)
    expect(hs[0].h).toBeCloseTo(-0.15)
    expect(hs[1].h).toBe(-0.2)
  })

  it('засипана нора не переходить за рівень підлоги і зникає', () => {
    const hs: Heap[] = [{ x: 0, z: 0, h: -0.1 }]
    levelHeaps(hs, 0, 0, 0.5)
    expect(hs).toHaveLength(0)
  })
})

import { CageView } from './scene/cageView'
import { newGame } from './state'
import { seeded } from './look'

describe('нора справді змінює рівень підлоги', () => {
  it('над норою поверхня нижча, поза нею — на рівні підлоги, і вирівнювання повертає рівень', () => {
    const s = newGame('hamster', 'Х', seeded(1), undefined, 'f')
    const view = new CageView(s.cages[0])
    const geo = view.floorGeo
    const yAt = (x: number, z: number) => {
      let best = Infinity, y = 0
      const pos = geo.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const d = Math.hypot(pos.getX(i) - x, pos.getZ(i) - z)
        if (d < best) { best = d; y = pos.getY(i) }
      }
      return y
    }
    view.setHeaps([{ x: 0, z: 0, h: -0.3 }])
    expect(yAt(0, 0)).toBeLessThan(-0.2)
    expect(yAt(2.5, 2.5)).toBeCloseTo(0, 5)
    view.setHeaps([])
    expect(yAt(0, 0)).toBeCloseTo(0, 5)
  })
})
