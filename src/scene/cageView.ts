// Одна клітка на своєму столі: стіл, піддон, підстилка, прути, обладнання
import * as THREE from 'three'
import type { Level, Place, Ramp } from '../brain'
import { HOLE_MAX, type Heap } from '../heaps'

/** радіус нори в підлозі (м) і найглибше продавлювання — корпус лежить нижче */
const HOLE_SIGMA = 0.35
const HOLE_DEPTH_MAX = HOLE_MAX
import { CAGE_STYLES, cageDims, EGG_WARM, SLOT_STEP, spots, TABLE_STYLES, TIER_Y, type Dims, type PlaceId, type Placement, type Spots } from '../config'
import { resolve, type Area } from '../layout'
import type { Cage, Egg } from '../state'
import { Equipment } from './items'
import { at, box, cyl, mat, merged } from './prims'
import { FLOOR_Y } from './apartment'

export class CageView implements Place {
  readonly roam = false
  pois: Place['pois'] = []
  levels: Level[] = []
  ramps: Ramp[] = []
  /** розмір хатинки — під найбільшого мешканця */
  houseScale = 1
  /** світові координати клітки; усе всередині — у локальних */
  root = new THREE.Group()
  /** вміст клітки: тваринки, їжа, какульки — не перебудовується при розширенні */
  inner = new THREE.Group()
  poops = new THREE.Group()
  eq = new Equipment()
  dims!: Dims
  /** де обладнання: з урахуванням того, куди його переставили (з поверхом) */
  spots!: Spots
  /** звичні місця обладнання для такого розміру клітки */
  private baseSpots!: Spots
  /** де стоїть кожен предмет */
  place: Partial<Record<PlaceId, Placement>> = {}
  floor!: THREE.Mesh
  /** стіл, лоток і ґрати — тверді для руки */
  shell = new THREE.Group()
  private bedding = mat(0xecd9a8, 1)
  private size = -1
  private tiers = -1
  private shape = ''

  constructor(public cage: Cage, houseScale = 1) {
    this.houseScale = houseScale
    this.root.position.set(cage.slot * SLOT_STEP, 0, 0)
    this.root.add(this.shell, this.eq.root, this.poops, this.inner, this.eggs)
    this.sync()
  }

  /** перебудувати, якщо клітку розширили або купили обладнання */
  sync() {
    const shape = `${!!this.cage.bird}|${this.cage.owned.includes('swing')}`
    if (this.cage.size !== this.size || this.cage.tiers !== this.tiers || shape !== this.shape) {
      this.size = this.cage.size
      this.tiers = this.cage.tiers
      this.shape = shape
      // пташина — висока, як багатоповерхова
      this.dims = cageDims(this.size, !!this.tiers || !!this.cage.bird)
      this.baseSpots = spots(this.dims)
      this.layout()
      this.build()
      // каркас клітки нерухомий: локальні матриці рахуємо раз, а не щокадру (світові — однаково за батьком)
      this.shell.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
      this.swing?.traverse((o) => { o.matrixAutoUpdate = true })
      this.shell.matrixAutoUpdate = true
    }
    this.place = resolve(this.area, this.cage)
    const sp = { ...this.baseSpots } as Record<string, Spots[keyof Spots]>
    // копії («hammock~2») теж мають своє місце
    for (const [id, p] of Object.entries(this.place)) if (id in sp || id.includes('~')) sp[id] = { x: p.x, z: p.z, lvl: p.lvl, rot: p.rot }
    this.spots = sp as Spots
    this.eq.sync(this.cage, this.place, this.baseSpots, this.dims.halfW, this.houseScale, { levelY: TIER_Y })
  }

  /** куди тут можна ставити предмети */
  get area(): Area {
    const S = this.baseSpots
    const bottle = this.cage.owned.includes('bottle')
    return {
      levels: this.levels, ramps: this.ramps, spots: S,
      // з пляшечкою миски з водою немає, а сама пляшечка висить на стінці
      builtins: bottle ? ['food'] : ['food', 'water'],
      fixed: bottle ? [{ x: -this.dims.halfW + 0.6, z: S.water.z, r: 0.6, lvl: 0 }] : [],
    }
  }

  get boxes() {
    return this.eq.boxes
  }

  get zones() {
    return this.eq.zones
  }

  /** поверхи й драбинки (у багатоповерховій): полиця справа, вище — зліва */
  private layout() {
    const { halfW: W, halfD: D } = this.dims
    this.levels = [{ y: 0, minX: -W + 0.6, maxX: W - 0.6, minZ: -D + 0.5, maxZ: D - 0.5 }]
    this.ramps = []
    this.perches = []
    if (this.cage.bird) return this.birdLayout()
    if (!this.tiers) return
    const sw = this.shelfW, front = this.shelfFront
    this.levels.push(
      { y: TIER_Y[1], minX: W - sw + 0.25, maxX: W - 0.6, minZ: -D + 0.5, maxZ: front - 0.3 },
      { y: TIER_Y[2], minX: -W + 0.6, maxX: -W + sw - 0.25, minZ: -D + 0.5, maxZ: front - 0.3 },
    )
    this.ramps.push(
      { lo: { x: W - 1.0, z: D - 0.5, lvl: 0 }, hi: { x: W - 1.0, z: front - 0.3, lvl: 1 } },
      { lo: { x: W - sw + 0.5, z: -D + 0.8, lvl: 1 }, hi: { x: -W + sw - 0.25, z: -D + 0.8, lvl: 2 } },
    )
  }

  /** жердинки пташиної клітки: кожна — вузький «поверх»; між будь-якими двома (і дном) — переліт */
  perches: { y: number; x0: number; x1: number; z: number; swing?: boolean }[] = []
  /** поверх-гойдалка: на ньому птах гойдається */
  get swingLvl() {
    const i = this.perches.findIndex((p) => p.swing)
    return this.cage.bird && i >= 0 ? i + 1 : undefined
  }

  private birdLayout() {
    const { halfW: W } = this.dims
    const P: CageView['perches'] = [
      { y: 2.3, x0: -W + 0.7, x1: -W * 0.2, z: -0.7 },
      { y: 3.8, x0: W * 0.2, x1: W - 0.7, z: 0.5 },
      { y: 5.3, x0: -W * 0.45, x1: W * 0.45, z: -1.4 },
    ]
    if (this.size >= 1) P.push({ y: 4.3, x0: -W + 0.7, x1: -W * 0.45, z: 0.9 })
    if (this.size >= 2) P.push({ y: 2.6, x0: W * 0.5, x1: W - 0.7, z: -1.6 })
    // гойдалка під дахом
    if (this.cage.owned.includes('swing')) P.push({ y: 6.4, x0: -0.5, x1: 0.5, z: 0.2, swing: true })
    this.perches = P
    for (const p of P) this.levels.push({ y: p.y, minX: p.x0 + 0.15, maxX: p.x1 - 0.15, minZ: p.z - 0.04, maxZ: p.z + 0.04 })
    const L = this.levels
    // точка на поверсі i, найближча до (x, z): звідти й злітає
    const near = (i: number, x: number, z: number) => {
      const l = L[i]
      return { x: THREE.MathUtils.clamp(x, l.minX, l.maxX), z: THREE.MathUtils.clamp(z, l.minZ, l.maxZ), lvl: i }
    }
    const mid = (l: Level) => ({ x: (l.minX + l.maxX) / 2, z: (l.minZ + l.maxZ) / 2 })
    for (let a = 0; a < L.length; a++) {
      for (let b = a + 1; b < L.length; b++) {
        const ma = mid(L[a]), mb = mid(L[b])
        const lo = near(a, mb.x, mb.z), hi = near(b, ma.x, ma.z)
        // нижчий — lo
        const [x, y] = L[a].y <= L[b].y ? [lo, hi] : [hi, lo]
        this.ramps.push({ lo: x, hi: y, kind: 'fly' })
      }
    }
  }

  private get shelfW() {
    return this.dims.halfW * 2 * 0.42
  }

  private get shelfFront() {
    return this.dims.halfD * 0.2
  }

  private build() {
    const g = this.shell
    g.clear()
    const { halfW: W, halfD: D, height: H } = this.dims
    const style = CAGE_STYLES[this.cage.style % CAGE_STYLES.length]
    const trayMat = mat(style.tray, 0.6)
    const table = TABLE_STYLES[this.cage.table % TABLE_STYLES.length]

    // стіл
    const tw = W * 2 + 7, td = D * 2 + 8
    const top = box(mat(table.top, table.metal ? 0.4 : 0.75), tw, 0.4, td)
    top.position.y = -0.7
    top.castShadow = false
    g.add(top)
    const legH = -0.9 - FLOOR_Y
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = table.metal
          ? cyl(mat(table.legs, 0.3), 0.18, 0.14, legH)
          : box(mat(table.legs, 0.8), 0.7, legH, 0.7)
        leg.position.set(sx * (tw / 2 - 0.8), FLOOR_Y + legH / 2, sz * (td / 2 - 0.8))
        g.add(leg)
      }
    }
    if (!table.metal) {
      // царга під стільницею
      g.add(at(box(mat(table.legs, 0.8), tw - 1, 0.8, 0.3), 0, -1.3, td / 2 - 0.8))
      g.add(at(box(mat(table.legs, 0.8), tw - 1, 0.8, 0.3), 0, -1.3, -td / 2 + 0.8))
    }

    // підстилка: верхня поверхня — сітка, яку можна продавити в норах; під нею — корпус
    const depth = 0.35
    const base = box(this.bedding, W * 2, depth, D * 2)
    base.position.y = -depth
    base.castShadow = false
    g.add(base)
    for (const [x, z, sx, sz] of [[-W, 0, 0.05, D * 2], [W, 0, 0.05, D * 2], [0, -D, W * 2, 0.05], [0, D, W * 2, 0.05]] as const) {
      const wall = box(this.bedding, sx, depth, sz)
      wall.position.set(x, -depth / 2, z)
      wall.castShadow = false
      g.add(wall)
    }
    this.floorGeo = new THREE.PlaneGeometry(W * 2, D * 2, 48, 48)
    this.floorGeo.rotateX(-Math.PI / 2)
    this.floorBase = (this.floorGeo.attributes.position.array as Float32Array).slice()
    this.floor = new THREE.Mesh(this.floorGeo, this.bedding)
    this.floor.receiveShadow = true
    g.add(this.floor, this.shavings())

    // піддон
    const tray = style.tray
    const t = 0.25, rim = 0.65
    g.add(
      at(box(tray, W * 2 + t * 2, rim, t), 0, rim / 2 - 0.2, D + t / 2),
      at(box(tray, W * 2 + t * 2, rim, t), 0, rim / 2 - 0.2, -D - t / 2),
      at(box(tray, t, rim, D * 2), -W - t / 2, rim / 2 - 0.2, 0),
      at(box(tray, t, rim, D * 2), W + t / 2, rim / 2 - 0.2, 0),
      at(box(tray, W * 2 + t * 2, 0.3, D * 2 + t * 2), 0, -0.35, 0),
    )

    // прути (передня стінка відкрита — через неї дивиться гравець)
    const wire = new THREE.MeshStandardMaterial({ color: style.bars, metalness: 0.7, roughness: 0.35 })
    const barGeo = new THREE.CylinderGeometry(0.035, 0.035, H, 8)
    const bars: THREE.Vector3[] = []
    for (let x = -W; x <= W + 0.01; x += 0.6) bars.push(new THREE.Vector3(x, H / 2, -D - 0.1))
    for (let z = -D + 0.5; z <= D + 0.01; z += 0.6) bars.push(new THREE.Vector3(-W - 0.1, H / 2, z), new THREE.Vector3(W + 0.1, H / 2, z))
    const inst = new THREE.InstancedMesh(barGeo, wire, bars.length)
    const m = new THREE.Matrix4()
    bars.forEach((p, i) => inst.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)))
    g.add(inst)
    for (const y of [H / 2, H]) {
      g.add(
        at(box(wire, W * 2 + 0.3, 0.07, 0.07), 0, y, -D - 0.1),
        at(box(wire, 0.07, 0.07, D * 2 + 0.2), -W - 0.1, y, 0),
        at(box(wire, 0.07, 0.07, D * 2 + 0.2), W + 0.1, y, 0),
      )
    }
    if (this.tiers) this.buildTiers(g, trayMat)
    if (this.cage.bird) this.buildPerches(g, wire)
  }

  /** яйця кладки: з'являються й зникають за станом клітки; перед вилупленням похитуються */
  eggs = new THREE.Group()
  private eggMeshes = new Map<number, THREE.Mesh>()
  private static eggGeo = new THREE.SphereGeometry(0.13, 14, 10).scale(1, 1.3, 1)
  private static eggMat = new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.55 })
  syncEggs(list: Egg[] | undefined, t: number) {
    const seen = new Set<number>()
    for (const e of list ?? []) {
      seen.add(e.id)
      let m = this.eggMeshes.get(e.id)
      if (!m) {
        m = new THREE.Mesh(CageView.eggGeo, CageView.eggMat)
        m.castShadow = true
        m.position.set(e.x, 0.15, e.z)
        m.rotation.z = (e.id % 5 - 2) * 0.35
        this.eggMeshes.set(e.id, m)
        this.eggs.add(m)
      }
      // вже скоро — яйце хитається, а за мить до вилуплення — тріскається (стрибає)
      const k = e.warm / EGG_WARM
      const wob = k > 0.85 ? Math.sin(t * (k > 0.97 ? 22 : 9) + e.id) * (k > 0.97 ? 0.3 : 0.15) * Math.max(0, Math.sin(t * 1.3 + e.id)) : 0
      m.rotation.x = wob
      m.position.y = 0.15 + (k > 0.97 ? Math.abs(wob) * 0.1 : 0)
    }
    for (const [id, m] of this.eggMeshes) {
      if (seen.has(id)) continue
      this.eggs.remove(m)
      this.eggMeshes.delete(id)
    }
  }

  /** гойдалка (якщо є): гойдається сама, а сильніше — коли на ній сидить пташка */
  swing: THREE.Group | null = null
  private swingT = 0
  /** погойдати гойдалку; busy — на ній хтось сидить */
  tickSwing(dt: number, busy: boolean) {
    if (!this.swing) return
    this.swingT += dt * (busy ? 2.2 : 1.2)
    this.swing.rotation.x = Math.sin(this.swingT) * (busy ? 0.22 : 0.06)
  }

  /** жердинки — дерев'яні палички від стінки до стінки; дах — ґратки */
  private buildPerches(g: THREE.Group, wire: THREE.Material) {
    const { halfW: W, halfD: D, height: H } = this.dims
    const wood = mat(0xb5824e, 0.8)
    this.swing = null
    for (const p of this.perches) {
      const len = p.x1 - p.x0
      if (p.swing) {
        // гойдалка: перекладина на двох мотузках від даху; крутиться довкола точки кріплення
        const sw = new THREE.Group()
        sw.position.set((p.x0 + p.x1) / 2, H, p.z)
        const rod = cyl(wood, 0.07, 0.07, len)
        rod.rotation.z = Math.PI / 2
        sw.add(at(rod, 0, p.y - H, 0))
        for (const s of [-1, 1]) sw.add(at(cyl(0xd9c9a8, 0.025, 0.025, H - p.y), s * len / 2, (p.y - H) / 2, 0))
        // кольорові намистинки
        for (const [k, c] of [[-0.25, 0xff6b6b], [0, 0xfcc419], [0.25, 0x4dabf7]] as const) sw.add(at(cyl(c, 0.06, 0.06, 0.1), k * len, (p.y - H) / 2 - 0.3, 0))
        sw.userData.live = true
        this.swing = sw
        g.add(sw)
        continue
      }
      const rod = cyl(wood, 0.09, 0.09, len)
      rod.rotation.z = Math.PI / 2
      g.add(at(rod, (p.x0 + p.x1) / 2, p.y - 0.09, p.z))
      // кріплення до задньої стінки
      for (const x of [p.x0 + 0.1, p.x1 - 0.1]) {
        const arm = cyl(wire, 0.03, 0.03, p.z + D)
        arm.rotation.x = Math.PI / 2
        g.add(at(arm, x, p.y - 0.09, (p.z - D) / 2))
      }
    }
    // дах — ґратки, щоб не вилетіли
    const roof: THREE.Mesh[] = []
    for (let z = -D; z <= D + 0.01; z += 0.6) {
      const b = cyl(wire, 0.03, 0.03, W * 2 + 0.2)
      b.rotation.z = Math.PI / 2
      roof.push(at(b, 0, H, z))
    }
    g.add(merged(roof, wire))
  }

  /** полиці з бортиком і драбинки зі сходинками */
  private buildTiers(g: THREE.Group, trayColor: THREE.Material) {
    const { halfW: W, halfD: D } = this.dims
    const sw = this.shelfW, front = this.shelfFront
    const depth = front + D
    const board = mat(0xe6c79c, 0.8)
    for (const [lvl, x0] of [[1, W - sw], [2, -W]] as const) {
      const y = TIER_Y[lvl]
      const shelf = box(board, sw, 0.14, depth)
      shelf.position.set(x0 + sw / 2, y - 0.07, -D + depth / 2)
      g.add(shelf)
      // підстилка на поличці — той самий шар, що й на підлозі
      const bed = box(this.bedding, sw - 0.12, 0.12, depth - 0.12)
      bed.position.set(x0 + sw / 2, y + 0.06, -D + depth / 2 + 0.06)
      bed.castShadow = false
      g.add(bed)
      // кольоровий бортик спереду, щоб не впасти
      g.add(at(box(trayColor, sw, 0.3, 0.08), x0 + sw / 2, y + 0.1, front))
    }
    const wood = mat(0xc08a52, 0.8)
    for (const r of this.ramps) {
      const a = new THREE.Vector3(r.lo.x, TIER_Y[r.lo.lvl], r.lo.z)
      const b = new THREE.Vector3(r.hi.x, TIER_Y[r.hi.lvl], r.hi.z)
      const len = a.distanceTo(b)
      const ramp = new THREE.Group()
      ramp.add(at(box(wood, 0.85, 0.08, len), 0, -0.04, 0))
      for (let k = 0.3; k < len - 0.2; k += 0.42) ramp.add(at(box(wood, 0.85, 0.07, 0.07), 0, 0.03, k - len / 2))
      ramp.position.copy(a).add(b).multiplyScalar(0.5)
      ramp.lookAt(b)
      g.add(ramp)
    }
  }

  private shavings() {
    const { halfW: W, halfD: D } = this.dims
    const n = Math.round(500 * (W / 6))
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.03, 0.07), mat(0xffffff, 1), n)
    const d = new THREE.Object3D()
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      d.position.set((Math.random() * 2 - 1) * (W - 0.15), 0.02, (Math.random() * 2 - 1) * (D - 0.15))
      d.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3)
      d.updateMatrix()
      inst.setMatrixAt(i, d.matrix)
      inst.setColorAt(i, c.setHSL(0.11, 0.55, 0.6 + Math.random() * 0.25))
    }
    inst.receiveShadow = true
    return inst
  }

  private heapKey = ''
  /** сітка підлоги: нори продавлюють її вершини */
  floorGeo!: THREE.PlaneGeometry
  private floorBase!: Float32Array

  /** нори — плавні западини в підлозі (рівень поверхні справді опускається); перераховуються, лише коли змінилися */
  setHeaps(heaps: Heap[]) {
    const key = heaps.map((h) => `${h.x.toFixed(2)},${h.z.toFixed(2)},${h.h.toFixed(2)}`).join(';')
    if (key === this.heapKey || !this.floorGeo) return
    this.heapKey = key
    const pos = this.floorGeo.attributes.position as THREE.BufferAttribute
    const holes = heaps.filter((h) => h.h < 0)
    const s2 = 2 * HOLE_SIGMA * HOLE_SIGMA
    for (let i = 0; i < pos.count; i++) {
      const x = this.floorBase[i * 3], z = this.floorBase[i * 3 + 2]
      let dip = 0
      for (const hp of holes) {
        const dx = x - hp.x, dz = z - hp.z
        dip += -hp.h * Math.exp(-(dx * dx + dz * dz) / s2)
      }
      pos.setY(i, -Math.min(dip, HOLE_DEPTH_MAX))
    }
    pos.needsUpdate = true
    this.floorGeo.computeVertexNormals()
  }

  setDirt(dirt: number) {
    this.bedding.color.set(0xecd9a8).lerp(new THREE.Color(0x8b7345), (dirt / 100) * 0.85)
  }

  /** точка у світі → локальна в клітці, і чи вона всередині */
  local(world: THREE.Vector3, out: THREE.Vector3) {
    out.set(world.x - this.root.position.x, world.y, world.z - this.root.position.z)
    return Math.abs(out.x) <= this.dims.halfW && Math.abs(out.z) <= this.dims.halfD
  }

  get centerX() {
    return this.root.position.x
  }
}
