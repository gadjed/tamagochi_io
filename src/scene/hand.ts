import * as THREE from 'three'
import type { FoodId } from '../config'
import { foodMesh } from './items'
import { at, ball, box, capsule, cyl } from './prims'

export type Tool = 'hand' | 'food' | 'scoop' | 'water' | 'feather' | 'medicine' | 'carry' | 'bath' | 'trick'

/** м'який перехід рукава в прозорість — рука ніби тягнеться від гравця */
function fadeMap() {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 128)
  // верх полотна — бік кисті (непрозорий), низ — бік гравця (зникає)
  grad.addColorStop(0, '#fff')
  grad.addColorStop(0.35, '#fff')
  grad.addColorStop(1, '#000')
  g.fillStyle = grad
  g.fillRect(0, 0, 4, 128)
  return new THREE.CanvasTexture(c)
}

/** палець із двох фаланг: згинається в обох суглобах */
interface Finger { base: THREE.Group; tip: THREE.Group; k: number }

export class Hand {
  root = new THREE.Group()
  private rig = new THREE.Group()
  private fingers: Finger[] = []
  private prop = new THREE.Group()
  private propKey = ''
  private curl = 0
  private yaw = 0

  constructor() {
    const skin = new THREE.MeshStandardMaterial({ color: 0xf3c4a4, roughness: 0.62 })
    const skinDark = new THREE.MeshStandardMaterial({ color: 0xe8ae8c, roughness: 0.65 })
    const nail = new THREE.MeshStandardMaterial({ color: 0xfbe3dc, roughness: 0.3 })
    // кисть: пальці вздовж -Z, тильний бік долоні догори, передпліччя — до гравця (+Z)
    const palm = new THREE.Group()
    palm.add(
      at(ball(skin, 0.5, 0.98, 0.34, 0.92), 0, 0, -0.05),
      at(ball(skin, 0.45, 0.95, 0.36, 0.75), 0, -0.02, 0.28),
      // горбик під великим пальцем
      at(ball(skinDark, 0.26, 1, 0.8, 1.3), -0.3, -0.06, 0.18),
    )
    this.rig.add(palm)
    const F = [
      { x: -0.29, a: 0.30, b: 0.27, r: 0.092, spread: 0.08 },
      { x: -0.095, a: 0.34, b: 0.30, r: 0.098, spread: 0.02 },
      { x: 0.1, a: 0.32, b: 0.28, r: 0.094, spread: -0.04 },
      { x: 0.285, a: 0.25, b: 0.22, r: 0.082, spread: -0.12 },
    ]
    for (const f of F) {
      const base = new THREE.Group()
      base.position.set(f.x, 0.02, -0.42)
      base.rotation.y = f.spread
      // кісточка
      base.add(at(ball(skin, f.r * 1.18, 1, 0.85, 1), 0, 0.02, 0))
      base.add(at(capsule(skin, f.r, f.a).rotateX(Math.PI / 2), 0, 0, -f.a / 2 - 0.02))
      const tip = new THREE.Group()
      tip.position.set(0, 0, -f.a - 0.06)
      tip.add(
        at(capsule(skin, f.r * 0.93, f.b).rotateX(Math.PI / 2), 0, 0, -f.b / 2),
        at(ball(nail, f.r * 0.8, 1, 0.35, 1.25), 0, f.r * 0.72, -f.b * 0.72),
      )
      base.add(tip)
      this.rig.add(base)
      this.fingers.push({ base, tip, k: 1 })
    }
    // великий палець: збоку й трохи знизу, дивиться навскіс
    const tb = new THREE.Group()
    tb.position.set(-0.43, -0.07, 0.12)
    tb.rotation.set(0, 0.85, 0.35)
    tb.add(at(capsule(skin, 0.112, 0.26).rotateX(Math.PI / 2), 0, 0, -0.15))
    const tt = new THREE.Group()
    tt.position.set(0, 0, -0.33)
    tt.add(
      at(capsule(skin, 0.104, 0.22).rotateX(Math.PI / 2), 0, 0, -0.11),
      at(ball(nail, 0.085, 1, 0.35, 1.25), 0, 0.075, -0.17),
    )
    tb.add(tt)
    this.rig.add(tb)
    this.fingers.push({ base: tb, tip: tt, k: 0.45 })

    // зап'ястя й передпліччя
    const fore = new THREE.CylinderGeometry(0.3, 0.36, 1.3, 20).rotateX(Math.PI / 2)
    this.rig.add(at(new THREE.Mesh(fore, skin), 0, -0.01, 1.05))
    // светр: в'язана манжета й рукав, що м'яко зникає до гравця
    const knit = new THREE.MeshStandardMaterial({ color: 0x748ffc, roughness: 0.95 })
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.06, 8, 24), knit)
      rib.position.set(0, -0.01, 1.45 + i * 0.13)
      this.rig.add(rib)
    }
    const sleeveGeo = new THREE.CylinderGeometry(0.43, 0.47, 1.5, 24, 1, true).rotateX(-Math.PI / 2)
    const sleeve = new THREE.Mesh(sleeveGeo, new THREE.MeshStandardMaterial({
      color: 0x748ffc, roughness: 0.95, transparent: true, alphaMap: fadeMap(), depthWrite: false,
    }))
    sleeve.position.set(0, -0.01, 2.55)
    // підкладка: щоб у рукав не просвічувала підлога
    const fill = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.44, 1.5, 24, 1, true).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x4c5fd0, roughness: 1, transparent: true, alphaMap: sleeve.material.alphaMap, depthWrite: false }),
    )
    fill.position.copy(sleeve.position)
    fill.renderOrder = -1
    this.rig.add(fill, sleeve)

    this.rig.scale.setScalar(1.05)
    this.root.rotation.order = 'YXZ'
    this.root.add(this.rig, this.prop)
    this.root.traverse((o) => (o.castShadow = true))
    sleeve.castShadow = false
    fill.castShadow = false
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
      case 'scoop': {
        this.prop.add(
          at(cyl(0x495057, 0.06, 0.06, 1.0).rotateX(Math.PI / 2), 0, -0.2, -0.5),
          at(box(0x20c997, 0.75, 0.08, 0.65), 0, -0.35, -1.25),
          at(box(0x20c997, 0.75, 0.25, 0.08), 0, -0.25, -0.95),
        )
        // що назбирано: грудочки на лопатці
        this.bits = []
        for (let i = 0; i < 8; i++) {
          const b = at(ball(i % 3 ? 0x6b4226 : 0x8d8566, 0.11, 1, 0.8, 1), ((i % 4) - 1.5) * 0.15, -0.24 + Math.floor(i / 4) * 0.07, -1.15 - (i % 2) * 0.17)
          b.visible = false
          this.bits.push(b)
          this.prop.add(b)
        }
        this.scoopFill(this.fill)
        break
      }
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

  private bits: THREE.Object3D[] = []
  private fill = 0

  /** скільки в совку: 0…1 */
  scoopFill(k: number) {
    this.fill = k
    const n = k > 0 ? Math.max(1, Math.round(k * this.bits.length)) : 0
    this.bits.forEach((b, i) => { b.visible = i < n })
  }

  /** target — точка в сцені під курсором */
  update(dt: number, target: THREE.Vector3, tool: Tool, food: FoodId | null, pressed: boolean, t: number, cam: THREE.Camera) {
    this.setProp(tool, food)
    // пір'їнка: кінчик на курсорі, рука вище
    let ox = 0, oz = 0.75, oy = 1.0
    if (tool === 'hand') { oy = pressed ? 0.35 : 0.75; oz = 0.55 }
    else if (tool === 'food') { oy = pressed ? 0.75 : 1.1; oz = 0.55 }
    else if (tool === 'feather') { oy = 1.5; oz = 1.45 }
    else if (tool === 'carry') { oy = pressed ? 0.05 : 0.95; oz = 0.55 }
    else if (tool === 'scoop') { oy = pressed ? 0.5 : 0.85; oz = 0.9 }
    else { oy = pressed ? 0.95 : 1.25; oz = 0.95 }
    // рука тягнеться від гравця: пальці — від камери, рукав — до неї
    const want = Math.atan2(-(target.x - cam.position.x), -(target.z - cam.position.z))
    let dy = want - this.yaw
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    this.yaw += dy * (1 - Math.exp(-14 * dt))
    this.root.rotation.y = this.yaw
    const off = new THREE.Vector3(ox, 0, oz).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw)
    const goal = new THREE.Vector3(target.x + off.x, target.y + oy, target.z + off.z)
    this.root.position.lerp(goal, 1 - Math.exp(-18 * dt))

    const wantCurl = tool === 'hand' ? (pressed ? 0.25 : 0) : tool === 'carry' ? (pressed ? -0.55 : 0) : 1.15
    this.curl += (wantCurl - this.curl) * (1 - Math.exp(-12 * dt))
    this.fingers.forEach((f, i) => {
      const idle = tool === 'hand' && !pressed ? Math.sin(t * 2 + i * 0.9) * 0.05 + 0.08 : 0
      const c = (this.curl + idle) * f.k
      f.base.rotation.x = -c * 0.8
      f.tip.rotation.x = -c * 0.9
    })
    // передпліччя піднімається до гравця — рука тягнеться «від тіла»
    this.rig.rotation.x = tool === 'hand' ? -0.1 : -0.25
    this.prop.rotation.x = tool === 'water' && pressed ? -0.7 : 0
  }
}
