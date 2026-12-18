// Меблі клітки: гамак має провисати між стійками, а не стояти вертикально
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { cageDims, spots } from './config'
import { Equipment } from './scene/items'
import type { Cage } from './state'

describe('гамак для свинок', () => {
  it('тканина провисає впоперек між стійками, а не висить вертикально', () => {
    const eq = new Equipment()
    eq.sync({ owned: ['hammock'] } as unknown as Cage, {}, spots(cageDims(0)), 6)
    const g = eq.root.children.find((c) => c.userData.item === 'hammock')
    expect(g).toBeDefined()
    // останній дитина групи — тканина (перші чотири — стійки)
    const cloth = g!.children[g!.children.length - 1]
    const box = new THREE.Box3().setFromObject(cloth)
    const size = box.getSize(new THREE.Vector3())
    // широка вбік (між стійками на ±0.65), а не вгору
    expect(size.z).toBeGreaterThan(size.y)
    // провисає вниз від країв і не височіє над стійками (висота стійок 1.6)
    expect(box.max.y).toBeLessThanOrEqual(1.61)
    expect(box.min.y).toBeGreaterThan(1.0)
  })
})