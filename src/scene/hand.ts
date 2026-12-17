import * as THREE from 'three'
import type { FoodId } from '../config'
import { foodMesh } from './items'
import { at, ball, box, capsule, cyl, mat } from './prims'

export type Tool = 'hand' | 'food' | 'scoop' | 'water' | 'feather' | 'medicine' | 'carry' | 'bath' | 'trick'

export class Hand {
  root = new THREE.Group()
  private rig = new THREE.Group()
  private fingers: THREE.Group[] = []
  private prop = new THREE.Group()
  private propKey = ''
  private curl = 0

  constructor() {
    const skin = mat(0xf2bd9b, 0.7)
    // пальці дивляться вздовж -Z, рукав — до камери
    this.rig.add(
      ball(skin, 0.5, 0.95, 0.38, 1.05),
      at(capsule(skin, 0.3, 0.5).rotateX(Math.PI / 2), 0, 0, 0.75),
      at(cyl(0x4263eb, 0.45, 0.5, 2.2).rotateX(Math.PI / 2), 0, 0, 2.2),
      at(cyl(0xffffff, 0.47, 0.47, 0.22).rotateX(Math.PI / 2), 0, 0, 1.12),
    )
    const lens = [0.42, 0.5, 0.46, 0.34]
    lens.forEach((l, i) => {
      const f = new THREE.Group()
      f.add(
        at(capsule(skin, 0.105, l).rotateX(Math.PI / 2), 0, 0, -l / 2 - 0.05),
        at(ball(0xfde8df, 0.07, 1, 0.4, 1.2), 0, 0.09, -l - 0.07),
      )
      f.position.set((i - 1.5) * 0.225, 0, -0.42)
      this.fingers.push(f)
      this.rig.add(f)
    })
    const thumb = new THREE.Group()
    thumb.add(at(capsule(skin, 0.12, 0.38).rotateX(Math.PI / 2), 0, 0, -0.25))
    thumb.position.set(-0.43, -0.05, 0.05)
    thumb.rotation.y = 0.75
    this.fingers.push(thumb)
    this.rig.add(thumb)

    this.rig.scale.setScalar(0.72)
    this.root.add(this.rig, this.prop)
    this.root.traverse((o) => (o.castShadow = true))
  }

  private setProp(tool: Tool, food: FoodId | null) {
    const key = tool + (food ?? '')
    if (key === this.propKey) return
    this.propKey = key
    this.prop.clear()
    this.prop.rotation.set(0, 0, 0)
    switch (tool) {
      case 'food':
        if (food) this.prop.add(at(foodMesh(food), 0, -0.55, -0.75))
        break
      case 'scoop':
        this.prop.add(
          at(cyl(0x495057, 0.06, 0.06, 1.0).rotateX(Math.PI / 2), 0, -0.2, -0.5),
          at(box(0x20c997, 0.75, 0.08, 0.65), 0, -0.35, -1.25),
          at(box(0x20c997, 0.75, 0.25, 0.08), 0, -0.25, -0.95),
        )
        break
      case 'water':
        this.prop.add(
          at(cyl(0x74c0fc, 0.38, 0.32, 0.8), 0, -0.25, -0.75),
          at(cyl(0x74c0fc, 0.07, 0.1, 0.7).rotateX(-0.9), 0, -0.05, -1.3),
        )
        break
      case 'feather': {
        this.prop.add(
          at(cyl(0x8a5a32, 0.04, 0.04, 1.9).rotateX(Math.PI / 2 - 0.55), 0, -0.55, -1.2),
          at(ball(0xf06595, 0.3, 0.55, 1.5, 0.3), 0, -1.25, -2.0),
          at(ball(0x66d9e8, 0.22, 0.5, 1.4, 0.3), 0.16, -1.18, -1.95),
        )
        break
      }
      case 'bath':
        this.prop.add(
          at(box(0xffe066, 0.75, 0.35, 0.55), 0, -0.45, -0.75),
          at(box(0x40c057, 0.75, 0.12, 0.55), 0, -0.68, -0.75),
        )
        break
      case 'trick':
        this.prop.add(at(ball(0xf08c00, 0.16, 1.3, 0.8, 1), 0, -0.4, -0.85))
        break
      case 'medicine':
        this.prop.add(
          at(cyl(0xe7f5ff, 0.15, 0.15, 0.9).rotateX(Math.PI / 2), 0, -0.25, -0.85),
          at(cyl(0xf03e3e, 0.05, 0.08, 0.35).rotateX(-Math.PI / 2), 0, -0.25, -1.45),
          at(ball(0xf03e3e, 0.17, 1, 1, 0.5), 0, -0.25, -0.35),
        )
        break
    }
  }

  /** target — точка в сцені під курсором */
  update(dt: number, target: THREE.Vector3, tool: Tool, food: FoodId | null, pressed: boolean, t: number) {
    this.setProp(tool, food)
    // пір'їнка: кінчик на курсорі, рука вище
    let ox = 0, oz = 0.75, oy = 1.0
    if (tool === 'hand') { oy = pressed ? 0.35 : 0.75; oz = 0.55 }
    else if (tool === 'food') { oy = pressed ? 0.75 : 1.1; oz = 0.55 }
    else if (tool === 'feather') { oy = 1.5; oz = 1.45 }
    else if (tool === 'carry') { oy = pressed ? 0.05 : 0.95; oz = 0.55 }
    else if (tool === 'scoop') { oy = pressed ? 0.5 : 0.85; oz = 0.9 }
    else { oy = pressed ? 0.95 : 1.25; oz = 0.95 }
    const goal = new THREE.Vector3(target.x + ox, target.y + oy, target.z + oz)
    this.root.position.lerp(goal, 1 - Math.exp(-18 * dt))

    const wantCurl = tool === 'hand' ? (pressed ? 0.25 : 0) : tool === 'carry' ? (pressed ? -0.55 : 0) : 1.15
    this.curl += (wantCurl - this.curl) * (1 - Math.exp(-12 * dt))
    this.fingers.forEach((f, i) => {
      const idle = tool === 'hand' && !pressed ? Math.sin(t * 2 + i) * 0.04 : 0
      f.rotation.x = -(this.curl + idle) * (i === 4 ? 0.5 : 1)
    })
    this.rig.rotation.x = tool === 'hand' ? -0.12 : -0.3
    this.prop.rotation.x = tool === 'water' && pressed ? -0.7 : 0
  }
}
