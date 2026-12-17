// Квартира: вітальня з клітками, кухня, спальня. Меблі, стіни з дверима — і місце для вигулу.
// Координати всередині root: x, z — як у світі, y = 0 — підлога (FLOOR_Y у світі)
import * as THREE from 'three'
import { inRect, type Level, type Place, type Rect, type Zone } from '../brain'
import { spots, cageDims } from '../config'
import type { Cage } from '../state'
import type { Obstacle } from './items'
import { at, ball, box, cyl, mat } from './prims'

export const FLOOR_Y = -9

/** межі кімнат */
export const ROOMS = {
  living: { minX: -24, maxX: 114, minZ: -12, maxZ: 26, name: 'Вітальня' },
  kitchen: { minX: -24, maxX: 44, minZ: 26, maxZ: 56, name: 'Кухня' },
  bedroom: { minX: 44, maxX: 114, minZ: 26, maxZ: 56, name: 'Спальня' },
}

/** низькі стіни, щоб не затуляли огляд (як у Sims) */
const WALL_H = 2.8
const T = 0.4

/** миски котика на кухні */
export const CAT_BOWL = { x: 30, z: 52.5 }
export const CAT_WATER = { x: 34, z: 52.5 }
export const CAT_BED = { x: -14, z: 19 }

/** куди котик може застрибнути: з точки на підлозі — на поверхню на висоті y */
export interface Perch {
  name: string
  from: { x: number; z: number }
  /** уся верхня поверхня меблів: приземлятися — на її край */
  top: Rect
  /** де котикові подобається вмоститися нагорі */
  area: Rect
  y: number
  /** куди дивитися нагорі (клітка) */
  look?: { x: number; z: number }
  /** проміжні сходинки (табуретки): з from — на сидіння, а звідти — на край стола */
  steps?: { from: { x: number; z: number }; top: Rect; y: number }[]
}

/** точка на краю поверхні, найближча до from, на півтора кроку всередину */
export function edgeOf(top: Rect, from: { x: number; z: number }, inset = 0.9) {
  const c = THREE.MathUtils.clamp
  return {
    x: c(from.x, top.minX + inset, top.maxX - inset),
    z: c(from.z, top.minZ + inset, top.maxZ - inset),
  }
}

/** вазон, який котик може перекинути */
export interface Plant {
  x: number
  z: number
  pivot: THREE.Group
  inner: THREE.Group
  soil: THREE.Mesh
  down: boolean
  /** 0 — стоїть, 1 — лежить */
  k: number
  v: number
}

/** місце, де котик дере меблі: стоїть у from, дряпає в бік face */
export interface ScratchSpot {
  name: string
  from: { x: number; z: number }
  face: { x: number; z: number }
  marks: THREE.Group
  n: number
}

export class Apartment implements Place {
  readonly roam = true
  root = new THREE.Group()
  /** тваринки на вигулі, їжа на підлозі */
  inner = new THREE.Group()
  poops = new THREE.Group()
  cage: Cage = { id: -1, slot: -1, size: 0, tiers: 0, style: 0, table: 0, owned: [], poops: [], dirt: 0, water: 0, hay: 0 }
  spots = spots(cageDims(0))
  levels: Level[] = [{ y: 0, minX: -23.4, maxX: 113.4, minZ: -11.4, maxZ: 55.4 }]
  ramps = []
  boxes: Rect[] = []
  zones: Zone[] = []
  pois: Place['pois'] = []
  eq: { obstacles: Obstacle[]; wheelRotor?: THREE.Object3D; drinker: THREE.Group; update(): void } = {
    obstacles: [], drinker: new THREE.Group(), update() {},
  }
  perches: Perch[] = []
  private cagePerches: Perch[] = []
  plants: Plant[] = []
  scratchSpots: ScratchSpot[] = []
  private furnitureObs: Obstacle[] = []
  private legsObs: Obstacle[] = []
  catBowl!: THREE.Mesh
  catWater!: THREE.Mesh

  constructor() {
    this.root.position.y = FLOOR_Y
    this.root.add(this.inner, this.poops)
    this.buildFloors()
    this.buildWalls()
    this.buildLiving()
    this.buildKitchen()
    this.buildBedroom()
    const { living: L, kitchen: K, bedroom: B } = ROOMS
    this.zones = [
      { ...L, doors: [
        { x: 12, z: 24.6, ox: 12, oz: 27.6, to: 1 },
        { x: 80, z: 24.6, ox: 80, oz: 27.6, to: 2 },
      ] },
      { ...K, doors: [
        { x: 12, z: 27.6, ox: 12, oz: 24.6, to: 0 },
        { x: 42.4, z: 41, ox: 45.6, oz: 41, to: 2 },
      ] },
      { ...B, doors: [
        { x: 80, z: 27.6, ox: 80, oz: 24.6, to: 0 },
        { x: 45.6, z: 41, ox: 42.4, oz: 41, to: 1 },
      ] },
    ]
    this.eq.obstacles = this.furnitureObs
  }

  /** ніжки столів під клітками — перешкоди для тих, хто гуляє */
  setCages(list: { x: number; halfW: number; halfD: number }[]) {
    this.legsObs = []
    for (const c of list) {
      const tw = c.halfW * 2 + 7, td = c.halfD * 2 + 8
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        this.legsObs.push({ x: c.x + sx * (tw / 2 - 0.8), z: sz * (td / 2 - 0.8), r: 0.5 })
      }
    }
    this.eq.obstacles = [...this.furnitureObs, ...this.legsObs]
    // котик застрибує на стіл і сидить поруч із кліткою — лише дивиться
    this.cagePerches = []
    for (const c of list) {
      const td = c.halfD * 2 + 8
      for (const sx of [-1, 1]) {
        const x = c.x + sx * (c.halfW + 1.8)
        const tw = c.halfW * 2 + 7
        this.cagePerches.push({
          name: 'стіл із кліткою', from: { x, z: td / 2 + 1.6 },
          top: { minX: c.x - tw / 2, maxX: c.x + tw / 2, minZ: -td / 2, maxZ: td / 2 },
          area: { minX: x - 0.3, maxX: x + 0.3, minZ: -0.5, maxZ: 0.5 }, y: 8.5, look: { x: c.x, z: 0 },
        })
      }
    }
    // під столами затишно
    this.pois = this.pois.filter((p) => !p.table).concat(list.map((c) => ({ x: c.x, z: -2, hide: true, table: true })))
  }

  /** усі місця для стрибків */
  allPerches() {
    return [...this.perches, ...this.cagePerches]
  }

  /** котик штовхнув вазон лапкою: падає від котика */
  knock(i: number, fromX: number, fromZ: number) {
    const pl = this.plants[i]
    if (!pl || pl.down) return
    let dx = pl.x - fromX, dz = pl.z - fromZ
    const d = Math.hypot(dx, dz) || 1
    dx /= d; dz /= d
    // обертаємось довкола краю дна, з того боку, куди падає
    pl.pivot.position.set(pl.x + dx * 1.2, 0, pl.z + dz * 1.2)
    pl.inner.position.set(-dx * 1.2, 0, -dz * 1.2)
    pl.pivot.userData.axis = new THREE.Vector3(0, 1, 0).cross(new THREE.Vector3(dx, 0, dz)).normalize()
    pl.soil.position.set(pl.x + dx * 3.6, 0.04, pl.z + dz * 3.6)
    pl.soil.rotation.y = Math.atan2(dx, dz)
    pl.down = true
    pl.v = 0
  }

  /** гравець поставив вазон на місце й замів землю */
  raise(i: number) {
    const pl = this.plants[i]
    if (!pl?.down) return
    pl.down = false
    pl.k = 0
    pl.pivot.position.set(pl.x, 0, pl.z)
    pl.inner.position.set(0, 0, 0)
    pl.pivot.quaternion.identity()
    pl.soil.visible = false
  }

  /** котик подряпав меблі: ще кілька рисок */
  scratch(i: number) {
    const sp = this.scratchSpots[i]
    if (!sp || sp.n >= 9) return
    sp.n++
    const k = sp.n
    const fx = sp.face.x - sp.from.x, fz = sp.face.z - sp.from.z
    const d = Math.hypot(fx, fz) || 1
    const side = { x: -fz / d, z: fx / d }
    const off = (k % 3 - 1) * 0.35 + (Math.floor(k / 3) - 1) * 0.9
    for (let j = 0; j < 3; j++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.06), new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 1 }))
      const o = off + (j - 1) * 0.13
      m.position.set(sp.face.x + side.x * o, 2.0 + (k % 2) * 0.3, sp.face.z + side.z * o)
      m.rotation.set(0.12, 0, 0.12)
      sp.marks.add(m)
    }
  }

  /** анімація вазонів, що падають */
  tick(dt: number) {
    for (const pl of this.plants) {
      if (!pl.down || pl.k >= 1) continue
      pl.v += 9 * dt
      pl.k = Math.min(1, pl.k + pl.v * dt)
      const ang = 1.38 * pl.k
      pl.pivot.quaternion.setFromAxisAngle(pl.pivot.userData.axis, ang)
      pl.soil.visible = pl.k > 0.6
      pl.soil.scale.setScalar(Math.max(0.01, (pl.k - 0.6) / 0.4))
    }
  }

  /** точка на підлозі квартири? */
  local(world: THREE.Vector3, out: THREE.Vector3) {
    out.set(world.x, world.y - FLOOR_Y, world.z)
    return inRect(this.levels[0], out.x, out.z)
  }

  get centerX() {
    return 0
  }

  sync() {}
  setDirt() {}

  private solid(minX: number, maxX: number, minZ: number, maxZ: number) {
    this.boxes.push({ minX, maxX, minZ, maxZ })
  }

  private add(o: THREE.Object3D) {
    this.root.add(o)
    return o
  }

  private buildFloors() {
    const { living: L, kitchen: K, bedroom: B } = ROOMS
    // дощата підлога у вітальні
    // дошки рівно до стіни: не налазять на плитку кухні й ковролін спальні
    const n = Math.round((L.maxZ - L.minZ) / 2.2), pw = (L.maxZ - L.minZ) / n
    for (let i = 0; i < n; i++) {
      const c = new THREE.Color(0xa47148).offsetHSL(0, 0, (i % 3) * 0.025 - 0.02)
      const plank = box(mat(c.getHex(), 0.8), L.maxX - L.minX, 0.2, pw)
      plank.position.set((L.minX + L.maxX) / 2, -0.1, L.minZ + (i + 0.5) * pw)
      plank.castShadow = false
      this.add(plank)
    }
    // плитка на кухні
    // рівно в межах кухні: плитка не залазить під ковролін спальні (звідти й було мерехтіння)
    const TX = 17, TZ = 8, tw = (K.maxX - K.minX) / TX, td = (K.maxZ - K.minZ) / TZ
    const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(tw, 0.2, td), mat(0xffffff, 0.5), TX * TZ)
    const d = new THREE.Object3D()
    const col = new THREE.Color()
    let k = 0
    for (let ix = 0; ix < TX; ix++) {
      for (let iz = 0; iz < TZ; iz++) {
        d.position.set(K.minX + (ix + 0.5) * tw, -0.1, K.minZ + (iz + 0.5) * td)
        d.updateMatrix()
        tiles.setMatrixAt(k, d.matrix)
        tiles.setColorAt(k++, col.set((ix + iz) % 2 ? 0xe9ecef : 0xf8f3ea))
      }
    }
    tiles.receiveShadow = true
    this.add(tiles)
    // ковролін у спальні
    const carpet = box(mat(0xd8c3e0, 1), B.maxX - B.minX, 0.2, B.maxZ - B.minZ)
    carpet.position.set((B.minX + B.maxX) / 2, -0.1, (B.minZ + B.maxZ) / 2)
    carpet.castShadow = false
    this.add(carpet)
  }

  private wall(x0: number, z0: number, x1: number, z1: number, h = WALL_H) {
    const w = Math.abs(x1 - x0) || T, dd = Math.abs(z1 - z0) || T
    const m = mat(0xf3e3d3, 1)
    const g = new THREE.Group()
    const body = box(m, w, h, dd)
    body.position.y = h / 2
    body.castShadow = false
    g.add(body)
    if (h < 10) {
      // дерев'яна накладка зверху — видно товщину стіни
      const cap = box(mat(0xc4a07a, 0.7), w + 0.05, 0.14, dd + 0.05)
      cap.position.y = h + 0.07
      g.add(cap)
    }
    g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2)
    this.add(g)
    this.solid(Math.min(x0, x1) - (w === T ? T / 2 : 0), Math.max(x0, x1) + (w === T ? T / 2 : 0),
      Math.min(z0, z1) - (dd === T ? T / 2 : 0), Math.max(z0, z1) + (dd === T ? T / 2 : 0))
  }

  private buildWalls() {
    const { living: L } = ROOMS
    // задня стіна вітальні — висока, з вікнами над столами
    const back = box(mat(0xf3e3d3, 1), L.maxX - L.minX, 30, 0.3)
    back.position.set((L.minX + L.maxX) / 2, 15, -12)
    back.castShadow = false
    this.add(back)
    const skirting = box(0xffffff, L.maxX - L.minX, 0.8, 0.2)
    skirting.position.set((L.minX + L.maxX) / 2, 0.4, -11.8)
    skirting.castShadow = false
    this.add(skirting)
    for (let i = 0; i < 4; i++) {
      const win = new THREE.Group()
      const frame = mat(0xffffff, 0.6)
      win.add(
        at(box(new THREE.MeshBasicMaterial({ color: 0xcfe8ff }), 9, 7, 0.1), 0, 0, 0),
        at(box(frame, 9.4, 0.3, 0.25), 0, 3.6, 0), at(box(frame, 9.4, 0.3, 0.25), 0, -3.6, 0),
        at(box(frame, 0.3, 7.4, 0.25), -4.6, 0, 0), at(box(frame, 0.3, 7.4, 0.25), 4.6, 0, 0),
        at(box(frame, 0.2, 7, 0.2), 0, 0, 0), at(box(frame, 9, 0.2, 0.2), 0, 0, 0),
      )
      win.position.set(i * 30, 18, -11.8)
      win.traverse((o) => (o.castShadow = false))
      this.add(win)
    }
    // бокові стіни вітальні — високі, далі — низькі
    for (const x of [L.minX, L.maxX]) {
      const side = box(mat(0xf3e3d3, 1), 0.3, 30, 38)
      side.position.set(x, 15, 7)
      side.castShadow = false
      this.add(side)
    }
    this.solid(L.minX - 1, L.minX, -12, 56)
    this.solid(L.maxX, L.maxX + 1, -12, 56)
    this.solid(L.minX, L.maxX, -13, -12)
    // внутрішні стіни з дверима
    this.wall(-24, 26, 8, 26)
    this.wall(16, 26, 76, 26)
    this.wall(84, 26, 114, 26)
    this.wall(44, 26, 44, 37)
    this.wall(44, 45, 44, 56)
    // зовнішні низькі
    this.wall(-24, 56, 114, 56)
    this.wall(-24, 26, -24, 56)
    this.wall(114, 26, 114, 56)
    // наличники дверей
    for (const [x, z, alongX] of [[8, 26, true], [16, 26, true], [76, 26, true], [84, 26, true], [44, 37, false], [44, 45, false]] as const) {
      const post = box(mat(0xc4a07a, 0.7), alongX ? 0.5 : 0.7, WALL_H + 0.4, alongX ? 0.7 : 0.5)
      post.position.set(x, (WALL_H + 0.4) / 2, z)
      this.add(post)
    }
  }

  private obstacle(x: number, z: number, r: number) {
    this.furnitureObs.push({ x, z, r })
  }

  /** стіл чи ліжко на ніжках: під ним можна пройти */
  private legs(minX: number, maxX: number, minZ: number, maxZ: number, h: number, color: number, r = 0.35) {
    for (const x of [minX + 0.6, maxX - 0.6]) {
      for (const z of [minZ + 0.6, maxZ - 0.6]) {
        this.add(at(cyl(mat(color, 0.7), r, r, h), x, h / 2, z))
        this.obstacle(x, z, r + 0.15)
      }
    }
  }

  private buildLiving() {
    // диван спинкою до стіни, обличчям до кліток
    const sofa = mat(0x5c7cfa, 0.95)
    const sx0 = 22, sx1 = 44, sz0 = 18, sz1 = 25.5
    const g = new THREE.Group()
    g.add(
      at(box(sofa, sx1 - sx0, 2.6, sz1 - sz0), 0, 1.6, 0),
      at(box(sofa, sx1 - sx0, 5, 2), 0, 4.2, (sz1 - sz0) / 2 - 1),
      at(box(sofa, 2, 4, sz1 - sz0), -(sx1 - sx0) / 2 + 1, 3, 0),
      at(box(sofa, 2, 4, sz1 - sz0), (sx1 - sx0) / 2 - 1, 3, 0),
    )
    for (let i = 0; i < 3; i++) {
      g.add(at(box(mat(0x748ffc, 1), 6, 0.9, 5), -6.5 + i * 6.5, 3.3, -0.5))
    }
    g.position.set((sx0 + sx1) / 2, 0, (sz0 + sz1) / 2)
    this.add(g)
    this.solid(sx0, sx1, sz0, sz1)
    // килим і журнальний столик (під ним можна сховатися)
    const rug = box(mat(0xe8590c, 1), 30, 0.06, 9)
    rug.position.set(33, 0.03, 12.5)
    rug.castShadow = false
    this.add(rug)
    this.add(at(box(mat(0x8d5b3a, 0.6), 11, 0.5, 5.5), 33, 4, 12.5))
    this.legs(27.5, 38.5, 9.75, 15.25, 3.75, 0x6b4430, 0.25)
    this.pois.push({ x: 33, z: 12.5, hide: true }, { x: 33, z: 16 })
    // крісло
    const chair = mat(0xf59f00, 0.95)
    const a = new THREE.Group()
    a.add(at(box(chair, 8, 2.8, 8), 0, 1.6, 0), at(box(chair, 8, 4, 1.8), 0, 4.2, 3.1),
      at(box(chair, 1.6, 3.6, 8), -3.2, 3, 0), at(box(chair, 1.6, 3.6, 8), 3.2, 3, 0))
    a.position.set(56, 0, 20)
    this.add(a)
    this.solid(52, 60, 16, 24)
    this.pois.push({ x: 56, z: 14 })
    this.perches.push(
      { name: 'диван', from: { x: 33, z: 16.2 }, top: { minX: 24, maxX: 42, minZ: 18, maxZ: 23.4 }, area: { minX: 26, maxX: 40, minZ: 20, maxZ: 22 }, y: 3.75 },
      { name: 'крісло', from: { x: 56, z: 14.2 }, top: { minX: 53.6, maxX: 58.4, minZ: 16, maxZ: 22 }, area: { minX: 55.5, maxX: 56.5, minZ: 18.5, maxZ: 19.5 }, y: 3.0 },
      { name: 'журнальний столик', from: { x: 33, z: 7.6 }, top: { minX: 27.5, maxX: 38.5, minZ: 9.75, maxZ: 15.25 }, area: { minX: 30, maxX: 36, minZ: 11.5, maxZ: 13.5 }, y: 4.25 },
    )
    const marks = () => this.add(new THREE.Group()) as THREE.Group
    this.scratchSpots.push(
      { name: 'диван', from: { x: 20.3, z: 20.5 }, face: { x: 21.95, z: 20.5 }, marks: marks(), n: 0 },
      { name: 'диван', from: { x: 45.7, z: 20.5 }, face: { x: 44.05, z: 20.5 }, marks: marks(), n: 0 },
      { name: 'крісло', from: { x: 50.3, z: 19 }, face: { x: 51.95, z: 19 }, marks: marks(), n: 0 },
      { name: 'крісло', from: { x: 61.7, z: 19 }, face: { x: 60.05, z: 19 }, marks: marks(), n: 0 },
    )
    // книжкова шафа
    const shelf = new THREE.Group()
    shelf.add(at(box(mat(0x8d5b3a, 0.7), 14, 16, 3), 0, 8, 0))
    const bookColors = [0xe03131, 0x1971c2, 0x2f9e44, 0xf08c00, 0x7048e8, 0xffffff]
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 10; i++) {
        const h = 2.2 + ((i * 7 + row) % 3) * 0.4
        shelf.add(at(box(bookColors[(i + row) % bookColors.length], 1.1, h, 2), -6 + i * 1.3, 1.2 + row * 3.8 + h / 2, -1.7))
      }
    }
    shelf.position.set(103, 0, 24)
    this.add(shelf)
    this.solid(96, 110, 22.5, 25.6)
    // вазони
    for (const [x, z] of [[-20, 22], [108, 14], [50, 52]] as const) this.plant(x, z)
    // торшер
    this.add(at(cyl(mat(0x495057, 0.4), 0.12, 0.12, 14), 66, 7, 23))
    this.add(at(cyl(mat(0x495057, 0.4), 1, 1, 0.3), 66, 0.15, 23))
    this.add(at(cyl(new THREE.MeshStandardMaterial({ color: 0xfff3bf, emissive: 0xffe066, emissiveIntensity: 0.4 }), 1.2, 2, 2.2, true), 66, 14.5, 23))
    this.obstacle(66, 23, 1.1)
    // лежанка котика
    const bed = new THREE.Group()
    bed.add(at(new THREE.Mesh(new THREE.TorusGeometry(2, 0.8, 12, 28), mat(0xc2255c, 1)).rotateX(Math.PI / 2), 0, 0.6, 0))
    bed.add(at(cyl(mat(0xfcc2d7, 1), 2.1, 2.1, 0.4), 0, 0.2, 0))
    bed.position.set(CAT_BED.x, 0, CAT_BED.z)
    this.add(bed)
    this.pois.push({ x: 0, z: 12 }, { x: 60, z: 12 }, { x: 90, z: 14 })
  }

  private plant(x: number, z: number) {
    const g = new THREE.Group()
    g.add(at(cyl(mat(0xd9480f, 0.8), 1.4, 1.1, 2.6), 0, 1.3, 0))
    for (let i = 0; i < 9; i++) {
      const leaf = ball(mat(0x2b8a3e, 0.7), 0.9, 0.5, 2.2, 0.25)
      const a = (i / 9) * Math.PI * 2
      leaf.position.set(Math.cos(a) * 0.8, 4 + (i % 3) * 0.6, Math.sin(a) * 0.8)
      leaf.rotation.set(Math.sin(a) * 0.6, a, Math.cos(a) * 0.6)
      g.add(leaf)
    }
    const pivot = new THREE.Group()
    pivot.add(g)
    pivot.position.set(x, 0, z)
    this.add(pivot)
    // земля, що висипалась
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.08, 18), mat(0x5c3d24, 1))
    soil.scale.setScalar(0.01)
    soil.visible = false
    soil.receiveShadow = true
    this.add(soil)
    this.plants.push({ x, z, pivot, inner: g, soil, down: false, k: 0, v: 0 })
    this.obstacle(x, z, 1.5)
    this.pois.push({ x: x + 2.2, z: z - 2.2 })
  }

  private buildKitchen() {
    const { kitchen: K } = ROOMS
    // шафки вздовж стіни зі стільницею
    const cab = new THREE.Group()
    cab.add(at(box(mat(0x96f2d7, 0.6), 44, 8.6, 5.4), 0, 4.3, 0), at(box(mat(0xf1f3f5, 0.3), 44.4, 0.5, 5.8), 0, 8.85, 0))
    for (let i = 0; i < 8; i++) cab.add(at(box(mat(0xdee2e6, 0.3), 0.3, 0.3, 1.2), -19 + i * 5.4, 7.2, -2.75).rotateY(Math.PI / 2))
    cab.position.set(K.minX + 22, 0, 52.9)
    this.add(cab)
    this.solid(K.minX, K.minX + 44, 50.2, 55.6)
    // холодильник
    const fr = new THREE.Group()
    fr.add(at(box(mat(0xf8f9fa, 0.3), 7.5, 19, 7), 0, 9.5, 0), at(box(mat(0xadb5bd, 0.3), 0.3, 5, 0.4), 3, 12, 3.6))
    fr.position.set(-19.8, 0, 31)
    this.add(fr)
    this.solid(-23.6, -16, 27.5, 34.5)
    // обідній стіл зі стільцями: під ним можна сховатися
    this.add(at(box(mat(0xd9a066, 0.6), 14, 0.5, 9), 12, 7.5, 40))
    this.legs(5, 19, 35.5, 44.5, 7.25, 0xb07a44)
    for (const [x, z] of [[8, 33], [16, 33], [8, 47], [16, 47]] as const) {
      this.add(at(box(mat(0xe8b77a, 0.7), 3.6, 0.4, 3.6), x, 4.4, z))
      this.add(at(box(mat(0xe8b77a, 0.7), 3.6, 4, 0.4), x, 6.4, z + (z < 40 ? -1.6 : 1.6)))
      this.legs(x - 1.8, x + 1.8, z - 1.8, z + 1.8, 4.2, 0xb07a44, 0.18)
    }
    this.pois.push({ x: 12, z: 40, hide: true }, { x: 0, z: 46 }, { x: 30, z: 44 })
    // на стіл — одразу на край або через стілець
    const seat = (x: number, z: number) => ({ minX: x - 1.8, maxX: x + 1.8, minZ: z - 1.4, maxZ: z + 1.4 })
    this.perches.push({
      name: 'обідній стіл', from: { x: 2.4, z: 40 }, top: { minX: 5, maxX: 19, minZ: 35.5, maxZ: 44.5 },
      area: { minX: 7, maxX: 17, minZ: 38, maxZ: 42 }, y: 7.75,
      steps: [
        { from: { x: 3.6, z: 33.3 }, top: seat(8, 33.3), y: 4.6 },
        { from: { x: 20.4, z: 33.3 }, top: seat(16, 33.3), y: 4.6 },
        { from: { x: 3.6, z: 46.7 }, top: seat(8, 46.7), y: 4.6 },
        { from: { x: 20.4, z: 46.7 }, top: seat(16, 46.7), y: 4.6 },
      ],
    })
    // миски котика
    const bowl = (color: number) => {
      const m = mat(color, 0.4)
      m.side = THREE.DoubleSide
      const g = new THREE.Group()
      g.add(at(cyl(m, 1.1, 0.9, 0.55, true), 0, 0.28, 0), at(cyl(m, 0.9, 0.9, 0.06), 0, 0.03, 0))
      return g
    }
    const fb = bowl(0xf76707)
    this.catBowl = at(cyl(mat(0x8f5b34, 0.9), 0.95, 0.85, 0.3), 0, 0.2, 0)
    fb.add(this.catBowl)
    this.add(at(fb, CAT_BOWL.x, 0, CAT_BOWL.z))
    const wb = bowl(0x4dabf7)
    this.catWater = at(cyl(new THREE.MeshStandardMaterial({ color: 0x3bc9db, roughness: 0.1, transparent: true, opacity: 0.8 }), 0.95, 0.85, 0.3), 0, 0.2, 0)
    wb.add(this.catWater)
    this.add(at(wb, CAT_WATER.x, 0, CAT_WATER.z))
    this.add(at(box(mat(0xffd8a8, 1), 9, 0.05, 4), 32, 0.03, 52.5))
    this.obstacle(CAT_BOWL.x, CAT_BOWL.z, 1.2)
    this.obstacle(CAT_WATER.x, CAT_WATER.z, 1.2)
  }

  /** заповненість мисок котика */
  setCatBowls(food: number, water: number) {
    this.catBowl.visible = food > 1
    this.catBowl.scale.y = Math.max(0.1, food / 100)
    this.catWater.visible = water > 1
    this.catWater.scale.y = Math.max(0.1, water / 100)
  }

  private buildBedroom() {
    // ліжко узголів'ям до стіни; під ним темно й затишно
    const bed = new THREE.Group()
    bed.add(
      at(box(mat(0x8d5b3a, 0.7), 22, 1.4, 18), 0, 4, 0),
      at(box(mat(0xffffff, 0.9), 21, 1.4, 17), 0, 5.3, 0),
      at(box(mat(0x4c6ef5, 0.95), 21.4, 0.8, 11), -0.2, 6.2, 3),
      at(box(mat(0x8d5b3a, 0.7), 1, 8, 18), 11, 4, 0),
      at(box(mat(0xf8f9fa, 1), 4, 1.4, 6), 7.5, 6.6, -4.2),
      at(box(mat(0xf8f9fa, 1), 4, 1.4, 6), 7.5, 6.6, 4.2),
    )
    bed.position.set(102.4, 0, 41)
    this.add(bed)
    this.legs(91.4, 113.4, 32, 50, 3.3, 0x6b4430)
    this.solid(112.8, 113.6, 32, 50)
    this.pois.push({ x: 100, z: 41, hide: true }, { x: 86, z: 41 })
    this.perches.push({ name: 'ліжко', from: { x: 89.2, z: 41 }, top: { minX: 91.6, maxX: 108, minZ: 32.4, maxZ: 49.6 }, area: { minX: 95, maxX: 104, minZ: 37, maxZ: 46 }, y: 6.6 })
    this.scratchSpots.push({ name: 'ліжко', from: { x: 89.6, z: 47.5 }, face: { x: 91.35, z: 47.5 }, marks: this.add(new THREE.Group()) as THREE.Group, n: 0 })
    // тумбочка
    this.add(at(box(mat(0xa9744f, 0.7), 5, 5.5, 4.5), 110.5, 2.75, 53))
    this.solid(108, 113.6, 50.7, 55.6)
    // шафа
    const w = new THREE.Group()
    w.add(at(box(mat(0xe9d8c4, 0.6), 18, 20, 5), 0, 10, 0))
    w.add(at(box(mat(0x868e96, 0.3), 0.3, 3, 0.4), -0.8, 10, -2.6), at(box(mat(0x868e96, 0.3), 0.3, 3, 0.4), 0.8, 10, -2.6))
    w.position.set(65, 0, 53)
    this.add(w)
    this.solid(56, 74, 50.4, 55.6)
    // круглий килим
    const rug = cyl(mat(0xf3d9fa, 1), 8, 8, 0.06)
    rug.position.set(72, 0.03, 40)
    rug.castShadow = false
    this.add(rug)
    this.pois.push({ x: 72, z: 40 }, { x: 56, z: 32 })
  }
}
