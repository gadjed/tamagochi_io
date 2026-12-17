import * as THREE from 'three'
import { FOODS, SPECIES, type FoodId, type ItemId, type Species, type Spots } from '../config'
import type { Rect, Zone } from '../brain'
import type { Cage } from '../state'
import { at, ball, box, capsule, cyl, mat } from './prims'

export interface Obstacle { x: number; z: number; r: number }

export function foodMesh(id: FoodId): THREE.Object3D {
  const g = new THREE.Group()
  const c = FOODS[id].color
  switch (id) {
    case 'carrot': {
      const body = cyl(c, 0.13, 0.02, 0.6)
      body.rotation.z = Math.PI / 2
      g.add(at(body, 0, 0.13, 0), at(ball(0x3f9142, 0.12, 1.3, 0.7, 1), -0.38, 0.15, 0))
      break
    }
    case 'apple':
      g.add(at(ball(c, 0.22, 1, 0.92, 1), 0, 0.2, 0), at(cyl(0x5c3b1e, 0.02, 0.02, 0.16), 0, 0.46, 0))
      break
    case 'cucumber': {
      const b = capsule(c, 0.12, 0.4)
      b.rotation.z = Math.PI / 2
      g.add(at(b, 0, 0.12, 0))
      break
    }
    case 'pepper':
      g.add(at(ball(c, 0.2, 1, 1.15, 1), 0, 0.22, 0), at(cyl(0x1b5e20, 0.04, 0.04, 0.14), 0, 0.5, 0))
      break
    case 'hay':
      for (let i = 0; i < 9; i++) {
        const s = box(c, 0.55, 0.03, 0.03)
        s.rotation.set(0, i * 0.7, (i % 3) * 0.12)
        g.add(at(s, 0, 0.04 + i * 0.015, 0))
      }
      break
    case 'seeds':
    case 'pellets':
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9
        const r = i ? 0.17 : 0
        g.add(at(ball(c, 0.075, 1.3, 0.7, 0.9), Math.cos(a) * r, 0.06, Math.sin(a) * r))
      }
      break
    default:
      g.add(
        at(cyl(0xfdf6ec, 0.36, 0.28, 0.16), 0, 0.08, 0),
        at(ball(c, 0.3, 1, 0.55, 1), 0, 0.17, 0),
      )
  }
  return g
}

export function poopMesh() {
  const g = new THREE.Group()
  const m = mat(0x4a3018, 0.7)
  const a = capsule(m, 0.07, 0.14)
  a.rotation.z = Math.PI / 2
  g.add(at(a, 0, 0.07, 0))
  g.rotation.y = Math.random() * Math.PI
  return g
}

function bowl(color: number) {
  const g = new THREE.Group()
  const m = mat(color, 0.4)
  m.side = THREE.DoubleSide
  g.add(at(cyl(m, 0.62, 0.5, 0.3, true), 0, 0.15, 0), at(cyl(m, 0.5, 0.5, 0.05), 0, 0.03, 0))
  return g
}

export class Equipment {
  root = new THREE.Group()
  obstacles: Obstacle[] = []
  /** тверді стінки (хатинка, тунель) */
  boxes: Rect[] = []
  /** хатинка: усередину — лише через дверцята */
  zones: Zone[] = []
  drinker = new THREE.Group()
  private water!: THREE.Mesh
  private waterFull = 1
  private hay?: THREE.Object3D
  wheelRotor?: THREE.Object3D
  private key = ''

  /** hk — розмір хатинки під найбільшого мешканця */
  sync(c: Cage, SPOTS: Spots, halfW: number, hk = 1) {
    const key = c.owned.join() + ':' + halfW + ':' + hk
    if (key === this.key) return
    this.key = key
    this.root.clear()
    this.obstacles = []
    this.boxes = []
    this.zones = []
    this.drinker = new THREE.Group()
    this.hay = this.wheelRotor = undefined
    const has = (id: ItemId) => c.owned.includes(id)

    const food = bowl(0xff922b)
    this.root.add(at(food, SPOTS.food.x, 0, SPOTS.food.z))

    const waterMat = new THREE.MeshStandardMaterial({ color: 0x3bc9db, roughness: 0.15, transparent: true, opacity: 0.8 })
    if (has('bottle')) {
      const glass = new THREE.MeshStandardMaterial({ color: 0xe7f5ff, transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false })
      this.water = cyl(waterMat, 0.3, 0.3, 1.5)
      this.waterFull = 1.5
      const nozzle = cyl(0xadb5bd, 0.06, 0.06, 0.7)
      nozzle.rotation.z = 0.9
      this.drinker.add(
        at(cyl(glass, 0.35, 0.35, 1.65), 0, 2.0, 0), this.water,
        at(cyl(0xe64980, 0.37, 0.37, 0.2), 0, 2.9, 0), at(nozzle, 0.25, 0.95, 0),
      )
      this.drinker.position.set(-halfW + 0.35, 0, SPOTS.water.z)
    } else {
      this.water = cyl(waterMat, 0.53, 0.48, 0.22)
      this.waterFull = 0.22
      this.drinker.add(bowl(0x748ffc), this.water)
      this.drinker.position.set(SPOTS.water.x, 0, SPOTS.water.z)
      this.obstacles.push({ x: SPOTS.water.x, z: SPOTS.water.z, r: 0.6 })
    }
    this.root.add(this.drinker)

    if (has('house')) {
      const g = new THREE.Group()
      const wood = 0xd9a066
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.0, 4), mat(0xe03131))
      roof.rotation.y = Math.PI / 4
      roof.castShadow = true
      g.add(
        at(box(wood, 2.2, 1.35, 0.1), 0, 0.68, -0.9),
        at(box(wood, 0.1, 1.35, 1.9), -1.1, 0.68, 0),
        at(box(wood, 0.1, 1.35, 1.9), 1.1, 0.68, 0),
        at(box(wood, 0.5, 1.35, 0.1), -0.85, 0.68, 0.9),
        at(box(wood, 0.5, 1.35, 0.1), 0.85, 0.68, 0.9),
        at(box(wood, 1.2, 0.3, 0.1), 0, 1.2, 0.9),
        at(roof, 0, 1.85, 0),
      )
      g.scale.setScalar(hk)
      this.root.add(at(g, SPOTS.house.x, 0, SPOTS.house.z))
      // стінки тверді, вхід — лише спереду
      const hx = SPOTS.house.x, hz = SPOTS.house.z, k = hk
      const wall = (x0: number, x1: number, z0: number, z1: number) =>
        this.boxes.push({ minX: hx + x0 * k, maxX: hx + x1 * k, minZ: hz + z0 * k, maxZ: hz + z1 * k })
      wall(-1.16, 1.16, -0.96, -0.84)
      wall(-1.16, -1.04, -0.96, 0.96)
      wall(1.04, 1.16, -0.96, 0.96)
      wall(-1.16, -0.6, 0.84, 0.96)
      wall(0.6, 1.16, 0.84, 0.96)
      this.zones.push({
        minX: hx - 1.04 * k, maxX: hx + 1.04 * k, minZ: hz - 0.84 * k, maxZ: hz + 0.84 * k,
        doors: [{ x: hx, z: hz + 0.45 * k, ox: hx, oz: hz + 0.96 * k + 0.6, to: -1 }],
      })
    }

    if (has('wheel')) {
      const g = new THREE.Group()
      const rotor = new THREE.Group()
      const rim = mat(0x9775fa, 0.4)
      for (const z of [-0.4, 0.4]) {
        rotor.add(at(new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.07, 10, 48), rim), 0, 0, z))
      }
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2
        const rung = cyl(rim, 0.035, 0.035, 0.8)
        rung.rotation.x = Math.PI / 2
        rotor.add(at(rung, Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0))
      }
      for (let i = 0; i < 4; i++) {
        const spoke = box(rim, 2.5, 0.07, 0.07)
        spoke.rotation.z = (i * Math.PI) / 4
        rotor.add(at(spoke, 0, 0, -0.45))
      }
      rotor.position.y = 1.45
      this.wheelRotor = rotor
      g.add(rotor, at(box(0x5f3dc4, 0.2, 1.5, 0.15), 0, 0.75, -0.58), at(box(0x5f3dc4, 1.6, 0.12, 0.6), 0, 0.06, -0.4))
      this.root.add(at(g, SPOTS.wheel.x, 0, SPOTS.wheel.z))
      this.obstacles.push({ x: SPOTS.wheel.x, z: SPOTS.wheel.z - 0.2, r: 1.0 })
    }

    if (has('hayrack')) {
      const g = new THREE.Group()
      const wood = 0xb08968
      for (let x = -0.9; x <= 0.91; x += 0.3) {
        const slat = box(wood, 0.07, 1.2, 0.07)
        slat.rotation.x = 0.4
        g.add(at(slat, x, 0.75, 0.2))
      }
      const hay = new THREE.Group()
      for (let i = 0; i < 40; i++) {
        const st = box(0xc9b458, 0.7, 0.035, 0.035)
        st.rotation.set(Math.random(), Math.random() * 3, Math.random() * 2)
        hay.add(at(st, (Math.random() - 0.5) * 1.4, Math.random() * 0.8, (Math.random() - 0.5) * 0.35))
      }
      hay.position.set(0, 0.35, -0.05)
      this.hay = hay
      g.add(hay, at(box(wood, 2, 1.3, 0.08), 0, 0.75, -0.3))
      this.root.add(at(g, SPOTS.hayrack.x, 0, SPOTS.hayrack.z))
      this.obstacles.push({ x: SPOTS.hayrack.x, z: SPOTS.hayrack.z - 0.2, r: 0.75 })
    }

    if (has('tunnel')) {
      const g = new THREE.Group()
      const colors = [0xff6b6b, 0xff922b, 0xfcc419, 0x51cf66, 0x339af0, 0x845ef7]
      colors.forEach((c, i) => {
        const m = mat(c, 0.6)
        m.side = THREE.DoubleSide
        const seg = cyl(m, 0.78, 0.78, 0.45, true)
        seg.rotation.z = Math.PI / 2
        g.add(at(seg, (i - 2.5) * 0.45, 0.62, 0))
      })
      this.root.add(at(g, SPOTS.tunnel.x, 0, SPOTS.tunnel.z))
      const { x, z } = SPOTS.tunnel
      this.boxes.push(
        { minX: x - 1.35, maxX: x + 1.35, minZ: z + 0.68, maxZ: z + 0.86 },
        { minX: x - 1.35, maxX: x + 1.35, minZ: z - 0.86, maxZ: z - 0.68 },
      )
    }

    if (has('chew')) {
      const log = cyl(0x8a5a32, 0.28, 0.28, 1.3)
      log.rotation.z = Math.PI / 2
      this.root.add(at(log, SPOTS.chew.x, 0.28, SPOTS.chew.z))
      this.obstacles.push({ x: SPOTS.chew.x, z: SPOTS.chew.z, r: 0.5 })
    }

    if (has('litter')) {
      const g = new THREE.Group()
      g.add(at(box(0xfaa2c1, 2, 0.12, 1.6), 0, 0.06, 0), at(box(0xf1f3f5, 1.8, 0.06, 1.4), 0, 0.14, 0))
      this.root.add(at(g, SPOTS.litter.x, 0, SPOTS.litter.z))
    }
  }

  update(s: Cage) {
    const k = Math.max(0.02, s.water / 100)
    this.water.visible = s.water > 1
    this.water.scale.y = k
    const h = this.waterFull * k
    this.water.position.y = this.waterFull > 1 ? 1.25 + h / 2 : 0.04 + h / 2
    if (this.hay) this.hay.scale.setScalar(0.25 + 0.75 * (s.hay / 100))
  }
}

export function ballMesh() {
  const g = new THREE.Group()
  g.add(ball(0xffffff, 0.34))
  for (let i = 0; i < 6; i++) {
    const p = ball(0x343a40, 0.11)
    const v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][i]
    g.add(at(p, v[0] * 0.27, v[1] * 0.27, v[2] * 0.27))
  }
  return g
}

export function tubMesh(species: Species) {
  const g = new THREE.Group()
  g.visible = false
  // кроликів не купають — розчісують щіткою
  if (SPECIES[species].bath === 'brush') return g
  const water = SPECIES[species].bath === 'water'
  const shell = mat(water ? 0xf8f9fa : 0xc77d4a, 0.5)
  shell.side = THREE.DoubleSide
  g.add(at(cyl(shell, 1.3, 1.1, 0.6, true), 0, 0.3, 0))
  const fill = new THREE.MeshStandardMaterial({
    color: water ? 0x74c0fc : 0xe9d3a1, roughness: water ? 0.15 : 1, transparent: water, opacity: water ? 0.75 : 1,
  })
  g.add(at(cyl(fill, 1.2, 1.1, 0.36), 0, 0.19, 0))
  for (let i = 0; i < 10; i++) {
    const a = i * 0.63, p = ball(water ? 0xffffff : 0xd4b77c, water ? 0.13 + (i % 3) * 0.05 : 0.07)
    g.add(at(p, Math.cos(a) * (0.75 + (i % 2) * 0.3), 0.42, Math.sin(a) * (0.75 + (i % 2) * 0.3)))
  }
  g.visible = false
  return g
}
