// Меблі клітки: гамак має провисати між стійками, а не стояти вертикально
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { cageDims, spots } from './config'
import { Equipment } from './scene/items'
import type { Cage } from './state'

describe('гамак-люлька для свинок', () => {
  it('тканина низько провисає між стійками — свинка може застрибнути й лежати в ній', () => {
    const eq = new Equipment()
    eq.sync({ owned: ['hammock'] } as unknown as Cage, {}, spots(cageDims(0)), 6)
    const g = eq.root.children.find((c) => c.userData.item === 'hammock')
    expect(g).toBeDefined()
    // остання дитина групи — тканина (перші чотири — стійки)
    const cloth = g!.children[g!.children.length - 1]
    const box = new THREE.Box3().setFromObject(cloth)
    const size = box.getSize(new THREE.Vector3())
    // широка вбік (між стійками на ±0.65), а не вгору
    expect(size.z).toBeGreaterThan(size.y)
    // низька люлька: краї ~0.75, провисання ~0.45 — під стелею стійок (1.0), над підлогою
    expect(box.max.y).toBeLessThanOrEqual(0.8)
    expect(box.min.y).toBeGreaterThan(0.3)
    // і сама конструкція не висока: стійки ~1.0
    expect(new THREE.Box3().setFromObject(g!).max.y).toBeLessThanOrEqual(1.05)
  })
})