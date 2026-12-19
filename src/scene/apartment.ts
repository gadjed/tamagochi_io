// Квартира: вітальня з клітками, кухня, спальня. Меблі, стіни з дверима — і місце для вигулу.
// Координати всередині root: x, z — як у світі, y = 0 — підлога (FLOOR_Y у світі)
import * as THREE from 'three'
import { inRect, type Level, type Place, type Ramp, type Rect, type Zone } from '../brain'
import { spots, cageDims, type PlaceId, type Placement, type Spots } from '../config'
import { resolve, type Area } from '../layout'
import { DECOR, fallPath, type DecorItem, type DecorKind, type Surfaces } from '../decor'
import { makeRoom, type Cage } from '../state'
import { Equipment, type Obstacle } from './items'
import { at, ball, box, cyl, mat } from './prims'

export const FLOOR_Y = -9

/** на меблі до такої висоти кролик і шиншила застрибують (і зістрибують); вище — лише посадити рукою */
export const LOW_PERCH = 4.5
/** м'які меблі: хом'як видирається по оббивці */
export const UPHOLSTERED = ['диван', 'крісло', 'ліжко']

/** закутки на меблях, куди дістається лише хом'як (видирається по оббивці): підлокітники, спинки, подушки.
 * from — звідки лізти: з підлоги (без lvl) чи з сидіння / ліжка (назва меблів) */
interface Nook { name: string; top: Rect; y: number; ways: { lo: { x: number; z: number; on?: string }; hi: { x: number; z: number } }[] }
const NOOKS: Nook[] = [
  { name: 'підлокітник дивана', y: 5.0, top: { minX: 22.15, maxX: 23.85, minZ: 18.2, maxZ: 23.4 },
    ways: [{ lo: { x: 21.0, z: 20.5 }, hi: { x: 22.8, z: 20.5 } }, { lo: { x: 24.8, z: 20.5, on: 'диван' }, hi: { x: 23.4, z: 20.5 } }] },
  { name: 'підлокітник дивана', y: 5.0, top: { minX: 42.15, maxX: 43.85, minZ: 18.2, maxZ: 23.4 },
    ways: [{ lo: { x: 45.0, z: 20.5 }, hi: { x: 43.2, z: 20.5 } }, { lo: { x: 41.2, z: 20.5, on: 'диван' }, hi: { x: 42.6, z: 20.5 } }] },
  { name: 'спинка дивана', y: 6.7, top: { minX: 24, maxX: 42, minZ: 23.6, maxZ: 25.4 },
    ways: [{ lo: { x: 33, z: 22.6, on: 'диван' }, hi: { x: 33, z: 24.2 } }] },
  { name: 'підлокітник крісла', y: 4.8, top: { minX: 52.1, maxX: 53.5, minZ: 16.2, maxZ: 22 },
    ways: [{ lo: { x: 51.0, z: 19 }, hi: { x: 52.6, z: 19 } }, { lo: { x: 54.4, z: 19, on: 'крісло' }, hi: { x: 53.1, z: 19 } }] },
  { name: 'підлокітник крісла', y: 4.8, top: { minX: 58.5, maxX: 59.9, minZ: 16.2, maxZ: 22 },
    ways: [{ lo: { x: 61.0, z: 19 }, hi: { x: 59.4, z: 19 } }, { lo: { x: 57.6, z: 19, on: 'крісло' }, hi: { x: 58.9, z: 19 } }] },
  { name: 'спинка крісла', y: 6.2, top: { minX: 53.6, maxX: 58.4, minZ: 22.3, maxZ: 23.9 },
    ways: [{ lo: { x: 56, z: 21.4, on: 'крісло' }, hi: { x: 56, z: 23 } }] },
  { name: 'подушка', y: 7.3, top: { minX: 108.1, maxX: 111.7, minZ: 34, maxZ: 39.6 },
    ways: [{ lo: { x: 107.2, z: 36.8, on: 'ліжко' }, hi: { x: 108.7, z: 36.8 } }] },
  { name: 'подушка', y: 7.3, top: { minX: 108.1, maxX: 111.7, minZ: 42.4, maxZ: 48 },
    ways: [{ lo: { x: 107.2, z: 45.2, on: 'ліжко' }, hi: { x: 108.7, z: 45.2 } }] },
]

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
/** смітник: у кутку вітальні, поруч із клітками — туди висипають совок */
export const TRASH = { x: -20.5, z: -8.5 }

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
  /** підлога квартири як «клітка»: предмети, винесені з кліток (підміняється збереженням) */
  cage: Cage = makeRoom()
  spots: Spots = spots(cageDims(0))
  private baseSpots = spots(cageDims(0))
  /** предмети на підлозі */
  items = new Equipment()
  place: Partial<Record<PlaceId, Placement>> = {}
  /** стіни й меблі без предметів на підлозі */
  private baseBoxes: Rect[] = []
  levels: Level[] = [{ y: 0, minX: -23.4, maxX: 113.4, minZ: -11.4, maxZ: 55.4 }]
  ramps: Ramp[] = []
  boxes: Rect[] = []
  zones: Zone[] = []
  pois: Place['pois'] = []
  eq: { obstacles: Obstacle[]; wheelRotor?: THREE.Object3D; drinker: THREE.Group; update(): void } = {
    obstacles: [], drinker: new THREE.Group(), update() {},
  }
  perches: Perch[] = []
  /** назва кожного поверху квартири (0 — підлога) */
  levelNames: string[] = []
  private cagePerches: Perch[] = []
  plants: Plant[] = []
  scratchSpots: ScratchSpot[] = []
  private furnitureObs: Obstacle[] = []
  private legsObs: Obstacle[] = []
  /** перешкоди мисок: автокормушка й фонтанчик ЗАМІНЮЮТЬ їх — мають право стояти саме тут */
  private obsFood!: Obstacle
  private obsWater!: Obstacle
  catBowl!: THREE.Mesh
  catWater!: THREE.Mesh
  /** групи мисок: ховаються, коли миску замінила техніка (автокормушка / фонтанчик) */
  foodStation!: THREE.Group
  waterStation!: THREE.Group

  constructor() {
    this.root.position.y = FLOOR_Y
    this.root.add(this.inner, this.poops, this.items.root, this.decorRoot)
    this.buildFloors()
    this.buildWalls()
    this.buildLiving()
    this.buildTrash()
    this.freezeStatic()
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
    // верхні поверхні меблів (диван, ліжко, столи) — поверхи квартири: туди можна посадити тваринку
    this.levels = [this.levels[0], ...this.perches.map((p) => ({ y: p.y, ...p.top })), ...NOOKS.map((n) => ({ y: n.y, ...n.top }))]
    this.levelNames = ['підлога', ...this.perches.map((p) => p.name), ...NOOKS.map((n) => n.name)]
    // самі тваринки потрапляють нагору так: стрибуни — на низькі меблі, хом'як — по м'якій оббивці
    this.ramps = this.perches.flatMap((p, i) => {
      const hi = edgeOf(p.top, p.from, 0.6)
      const ends = { lo: { x: p.from.x, z: p.from.z, lvl: 0 }, hi: { x: hi.x, z: hi.z, lvl: i + 1 } }
      const out: Ramp[] = []
      if (p.y <= LOW_PERCH) out.push({ ...ends, kind: 'jump' })
      if (UPHOLSTERED.includes(p.name)) out.push({ ...ends, kind: 'climb' })
      return out
    })
    // на підлокітники, спинки й подушки — лише видертися по оббивці
    NOOKS.forEach((n, i) => {
      const lvl = 1 + this.perches.length + i
      for (const w of n.ways) {
        const from = w.lo.on ? 1 + this.perches.findIndex((p) => p.name === w.lo.on) : 0
        this.ramps.push({ lo: { x: w.lo.x, z: w.lo.z, lvl: from }, hi: { x: w.hi.x, z: w.hi.z, lvl }, kind: 'climb' })
      }
    })
    this.ramps.push(...this.flights())
    this.baseBoxes = this.boxes
  }

  /** перельоти птахів: з підлоги — на будь-які меблі (звідти ж, звідки стрибають звірятка), на підлокітники
   * й подушки — тими ж шляхами, а між меблями — напряму, якщо вони в одній кімнаті й недалеко */
  private flights(): Ramp[] {
    const out: Ramp[] = []
    this.perches.forEach((p, i) => {
      const hi = edgeOf(p.top, p.from, 0.6)
      out.push({ lo: { x: p.from.x, z: p.from.z, lvl: 0 }, hi: { x: hi.x, z: hi.z, lvl: i + 1 }, kind: 'fly' })
    })
    for (const r of this.ramps) if (r.lo.lvl > 0 || r.hi.lvl > this.perches.length) out.push({ lo: r.lo, hi: r.hi, kind: 'fly' })
    const zone = (L: Rect) => this.zones.findIndex((z) => inRect(z, (L.minX + L.maxX) / 2, (L.minZ + L.maxZ) / 2))
    const near = (L: Rect, x: number, z: number) => edgeOf(L, { x, z }, Math.min(0.6, (L.maxX - L.minX) / 2, (L.maxZ - L.minZ) / 2))
    const L = this.levels
    for (let a = 1; a < L.length; a++) {
      for (let b = a + 1; b < L.length; b++) {
        if (zone(L[a]) !== zone(L[b]) || zone(L[a]) < 0) continue
        const ca = { x: (L[a].minX + L[a].maxX) / 2, z: (L[a].minZ + L[a].maxZ) / 2 }
        const cb = { x: (L[b].minX + L[b].maxX) / 2, z: (L[b].minZ + L[b].maxZ) / 2 }
        if (Math.hypot(ca.x - cb.x, ca.z - cb.z) > 14) continue
        const pa = near(L[a], cb.x, cb.z), pb = near(L[b], ca.x, ca.z)
        const [lo, hi] = L[a].y <= L[b].y ? [{ ...pa, lvl: a }, { ...pb, lvl: b }] : [{ ...pb, lvl: b }, { ...pa, lvl: a }]
        out.push({ lo, hi, kind: 'fly' })
      }
    }
    return out
  }

  /** перебудувати предмети на підлозі: після перенесення чи завантаження */
  syncItems() {
    this.place = resolve(this.area, this.cage)
    const sp = { ...this.baseSpots } as Record<string, Spots[keyof Spots]>
    for (const [id, p] of Object.entries(this.place)) if (id in sp) sp[id] = { x: p.x, z: p.z, lvl: p.lvl, rot: p.rot }
    this.spots = sp as Spots
    this.items.sync(this.cage, this.place, this.baseSpots, 0, 1, { builtins: false, levelY: this.levels.map((L) => L.y) })
    // нова перешкода — новий масив: сітка маршрутів сама перебудується
    this.eq.obstacles = [...this.furnitureObs, ...this.legsObs, ...this.items.obstacles]
    this.eq.wheelRotor = this.items.wheelRotor
    this.boxes = [...this.baseBoxes, ...this.items.boxes]
  }

  /** куди на підлозі можна поставити предмет: не в меблі, не в двері, не до мисок котика */
  get area(): Area {
    const solidObs = [...this.furnitureObs, ...this.legsObs]
    const doors = this.zones.flatMap((z) => z.doors)
    const cat = [CAT_BOWL, CAT_WATER]
    return {
      levels: this.levels, ramps: [], spots: this.baseSpots, builtins: [], fixed: [], roam: true,
      // на меблях заважає лише край поверхні (його перевіряє сам layout);
      // kind — хто ставиться: фонтанчик і автокормушка ЗАМІНЮЮТЬ миски, тож саме на них їм і місце
      blocked: (x, z, r, lvl, kind) => lvl === 0 && (
        this.baseBoxes.some((b) => inRect(b, x, z, r * 0.8)) ||
        solidObs.some((o) => !((o === this.obsFood && kind === 'feeder') || (o === this.obsWater && kind === 'fountain')) &&
          Math.hypot(o.x - x, o.z - z) < o.r + r * 0.8) ||
        this.levels.slice(1).some((L) => inRect(L, x, z, r * 0.5)) ||
        doors.some((d) => Math.hypot(d.x - x, d.z - z) < r + 1.5) ||
        cat.some((c, i) => !((i === 0 && kind === 'feeder') || (i === 1 && kind === 'fountain')) &&
          Math.hypot(c.x - x, c.z - z) < r + 1.5)),
    }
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
    this.eq.obstacles = [...this.furnitureObs, ...this.legsObs, ...this.items.obstacles]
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
  // ---- посуд і книжки на меблях
  /** що де стоїть (той самий масив, що й у збереженні) */
  decor: DecorItem[] = []
  decorRoot = new THREE.Group()
  private decorMeshes = new Map<number, THREE.Object3D>()
  private falls = new Map<number, { t: number; from: THREE.Vector3; edge: { x: number; z: number }; land: { x: number; z: number; lvl: number } }>()
  /** щось упало чи переставили — зберегти */
  onDecorChange?: () => void

  get surfaces(): Surfaces {
    return { levels: this.levels, names: this.levelNames }
  }

  setDecor(list: DecorItem[]) {
    this.decor = list
    this.decorRoot.clear()
    this.decorMeshes.clear()
    this.falls.clear()
    for (const d of list) {
      // поверхні могли змінитися: те, що опинилося поза своєю, — на підлогу
      if (!this.levels[d.lvl] || !inRect(this.levels[d.lvl], d.x, d.z)) d.lvl = 0
      const m = decorMesh(d.kind)
      m.userData.decor = d.id
      m.userData.item = 'decor'
      this.decorRoot.add(m)
      this.decorMeshes.set(d.id, m)
      this.placeDecor(d)
    }
  }

  /** поставити меш туди, де предмет стоїть (лежить) */
  placeDecor(d: DecorItem) {
    const m = this.decorMeshes.get(d.id)
    if (!m) return
    const r = DECOR[d.kind].r
    const lying = d.down && (d.kind === 'cup' || d.kind === 'glass')
    m.position.set(d.x, this.levels[d.lvl].y + (lying ? r * 0.8 : 0), d.z)
    m.rotation.set(0, ((d.rot ?? 0) * Math.PI) / 2, lying ? Math.PI / 2 : 0)
  }

  /** перемістити меш предмета, не рухаючи сам предмет (робот-пилосос їздить квартирою) */
  poseDecor(id: number, x: number, z: number, heading: number) {
    const m = this.decorMeshes.get(id)
    if (!m) return
    m.position.set(x, this.levels[0].y, z)
    m.rotation.y = heading
  }

  /** додати річ (купили лежанку, дряпалку, іграшку) */
  addDecor(d: DecorItem) {
    this.decor.push(d)
    this.setDecor(this.decor)
  }

  /** котик штовхнув іграшку: котиться по підлозі, поки не вперлась у меблі */
  nudgeDecor(id: number, dx: number, dz: number, free: (x: number, z: number) => boolean) {
    const d = this.decor.find((q) => q.id === id)
    if (!d || d.lvl !== 0) return
    const n = Math.ceil(Math.hypot(dx, dz) / 0.25)
    for (let i = 0; i < n; i++) {
      const x = d.x + dx / n, z = d.z + dz / n
      if (!free(x, z) || !inRect(this.levels[0], x, z, 0.6)) break
      d.x = x; d.z = z
    }
    d.rot = ((d.rot ?? 0) + 1) % 4
    this.placeDecor(d)
    this.rolling.set(id, 0.5)
  }
  /** іграшка, що котиться: крутиться ще пів секунди */
  private rolling = new Map<number, number>()

  /** чи падає зараз */
  falling(id: number) {
    return this.falls.has(id)
  }

  /** котик штовхнув: ковзає до краю й летить униз */
  knockDecor(id: number, dx: number, dz: number) {
    const d = this.decor.find((q) => q.id === id)
    const m = this.decorMeshes.get(id)
    if (!d || !m || this.falls.has(id)) return
    const path = fallPath(this.surfaces, d, dx, dz)
    this.falls.set(id, { t: 0, from: m.position.clone(), edge: path.edge, land: path.land })
  }

  private tickFalls(dt: number) {
    for (const [id, f] of this.falls) {
      const d = this.decor.find((q) => q.id === id)
      const m = this.decorMeshes.get(id)
      if (!d || !m) { this.falls.delete(id); continue }
      f.t += dt
      const SLIDE = 0.3, DROP = 0.45
      if (f.t < SLIDE) {
        const k = f.t / SLIDE
        m.position.set(THREE.MathUtils.lerp(f.from.x, f.edge.x, k), f.from.y, THREE.MathUtils.lerp(f.from.z, f.edge.z, k))
      } else if (f.t < SLIDE + DROP) {
        // летить дугою й перекидається
        const k = (f.t - SLIDE) / DROP
        const y1 = this.levels[f.land.lvl].y
        m.position.set(
          THREE.MathUtils.lerp(f.edge.x, f.land.x, k), THREE.MathUtils.lerp(f.from.y, y1, k * k) + Math.sin(k * Math.PI) * 0.4,
          THREE.MathUtils.lerp(f.edge.z, f.land.z, k),
        )
        m.rotation.z = k * Math.PI * 1.5
      } else {
        this.falls.delete(id)
        Object.assign(d, { x: f.land.x, z: f.land.z, lvl: f.land.lvl, down: true })
        this.placeDecor(d)
        this.onDecorChange?.()
      }
    }
  }

  tick(dt: number) {
    this.tickFalls(dt)
    for (const [id, t] of this.rolling) {
      const m = this.decorMeshes.get(id)
      if (!m || t <= 0) { this.rolling.delete(id); continue }
      m.rotation.x += dt * 12
      this.rolling.set(id, t - dt)
    }
    // кришка смітника відкривається, коли висипають совок, і сама закривається
    this.lidOpen = Math.max(0, this.lidOpen - dt)
    const want = this.lidOpen > 0 ? -1.2 : 0
    this.lid.rotation.x += (want - this.lid.rotation.x) * (1 - Math.exp(-10 * dt))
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

  /** стіни й меблі нерухомі: локальні матриці рахуємо раз, а не щокадру для тисяч обʼєктів.
   * Рухоме (вазони, кришка смітника, миски котика, декор, предмети) — як і було */
  private freezeStatic() {
    this.root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false })
    const live = (o: THREE.Object3D) => o.traverse((x) => { x.matrixAutoUpdate = true })
    this.root.matrixAutoUpdate = true
    for (const g of [this.inner, this.poops, this.items.root, this.decorRoot]) live(g)
    for (const pl of this.plants) { live(pl.pivot); live(pl.soil) }
    for (const o of [this.lid, this.catBowl, this.catWater, this.foodStation, this.waterStation]) if (o) live(o)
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

  /** смітник: відро з педаллю й кришкою на завісі */
  bin = new THREE.Group()
  private lid = new THREE.Group()
  private lidOpen = 0

  private buildTrash() {
    const body = mat(0x868e96, 0.35)
    this.bin.add(
      at(cyl(body, 1.15, 0.95, 3.2), 0, 1.6, 0),
      at(cyl(mat(0x495057, 0.6), 1.2, 1.2, 0.12), 0, 3.2, 0),
      at(box(mat(0x343a40, 0.5), 0.8, 0.12, 0.7), 0, 0.15, 1.2),
    )
    // кришка повертається навколо заднього краю
    this.lid.position.set(0, 3.3, -1.15)
    this.lid.add(at(cyl(mat(0xadb5bd, 0.3), 1.22, 1.22, 0.16), 0, 0, 1.15), at(box(mat(0x495057, 0.5), 0.6, 0.2, 0.25), 0, 0.12, 2.1))
    this.bin.add(this.lid)
    this.bin.position.set(TRASH.x, 0, TRASH.z)
    this.add(this.bin)
    this.obstacle(TRASH.x, TRASH.z, 1.5)
  }

  /** висипали совок — кришка відкривається */
  openBin() {
    this.lidOpen = 0.9
  }

  private obstacle(x: number, z: number, r: number): Obstacle {
    const o = { x, z, r }
    this.furnitureObs.push(o)
    return o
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
    // кухонна стільниця: котик туди застрибує — і там стоїть посуд
    this.perches.push({
      name: 'кухонна стільниця', from: { x: -4, z: 48.2 }, top: { minX: -23.6, maxX: 19.8, minZ: 50.4, maxZ: 55.4 },
      area: { minX: -14, maxX: 10, minZ: 52.2, maxZ: 53.6 }, y: 9.1,
    })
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
    this.foodStation = fb
    this.add(at(fb, CAT_BOWL.x, 0, CAT_BOWL.z))
    const wb = bowl(0x4dabf7)
    this.catWater = at(cyl(new THREE.MeshStandardMaterial({ color: 0x3bc9db, roughness: 0.1, transparent: true, opacity: 0.8 }), 0.95, 0.85, 0.3), 0, 0.2, 0)
    wb.add(this.catWater)
    this.waterStation = wb
    this.add(at(wb, CAT_WATER.x, 0, CAT_WATER.z))
    this.add(at(box(mat(0xffd8a8, 1), 9, 0.05, 4), 32, 0.03, 52.5))
    this.obsFood = this.obstacle(CAT_BOWL.x, CAT_BOWL.z, 1.2)
    this.obsWater = this.obstacle(CAT_WATER.x, CAT_WATER.z, 1.2)
  }

  /** заповненість мисок котика; автокормушка і фонтанчик ЗАМІНЮЮТЬ миски — тоді їх не видно */
  setCatBowls(food: number, water: number) {
    this.foodStation.visible = !this.decor.some((d) => d.kind === 'feeder')
    this.waterStation.visible = !this.decor.some((d) => d.kind === 'fountain')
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
    this.perches.push({
      name: 'тумбочка', from: { x: 106.2, z: 53 }, top: { minX: 108.2, maxX: 112.8, minZ: 51, maxZ: 55 },
      area: { minX: 109.8, maxX: 111.2, minZ: 52.6, maxZ: 53.4 }, y: 5.5,
    })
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

/** меш дрібнички: центр знизу, на поверхні */
export function decorMesh(kind: DecorKind) {
  const g = new THREE.Group()
  switch (kind) {
    case 'plate': {
      const m = mat(0xf8f9fa, 0.35)
      g.add(at(cyl(m, 0.6, 0.45, 0.08), 0, 0.04, 0), at(cyl(mat(0x74c0fc, 0.4), 0.42, 0.42, 0.01), 0, 0.085, 0))
      break
    }
    case 'cup': {
      const m = mat(0xff8787, 0.4)
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 8, 16), m)
      handle.position.set(0.3, 0.22, 0)
      g.add(at(cyl(m, 0.25, 0.2, 0.42), 0, 0.21, 0), at(cyl(mat(0x5c3d2e, 0.3), 0.22, 0.22, 0.01), 0, 0.4, 0), handle)
      break
    }
    case 'glass': {
      const m = new THREE.MeshStandardMaterial({ color: 0xe7f5ff, roughness: 0.05, transparent: true, opacity: 0.5 })
      g.add(at(cyl(m, 0.22, 0.18, 0.55), 0, 0.275, 0), at(cyl(new THREE.MeshStandardMaterial({ color: 0x74c0fc, transparent: true, opacity: 0.6 }), 0.19, 0.17, 0.3), 0, 0.16, 0))
      break
    }
    case 'catbed': {
      g.add(at(new THREE.Mesh(new THREE.TorusGeometry(2, 0.8, 12, 28), mat(0xc2255c, 1)).rotateX(Math.PI / 2), 0, 0.6, 0))
      g.add(at(cyl(mat(0xfcc2d7, 1), 2.1, 2.1, 0.4), 0, 0.2, 0))
      break
    }
    case 'post': {
      // стовпчик, обмотаний мотузкою, на підставці, з помпончиком
      g.add(at(box(mat(0xd6b98c, 0.9), 2.4, 0.3, 2.4), 0, 0.15, 0))
      g.add(at(cyl(mat(0xc9a66b, 1), 0.45, 0.45, 4.2), 0, 2.4, 0))
      for (let i = 0; i < 14; i++) g.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.05, 6, 16), mat(0xa47e4d, 1)).rotateX(Math.PI / 2), 0, 0.6 + i * 0.28, 0))
      g.add(at(box(mat(0xd6b98c, 0.9), 1.6, 0.25, 1.6), 0, 4.6, 0))
      const pom = ball(mat(0xf06595, 1), 0.3)
      pom.position.set(0.7, 3.9, 0)
      g.add(pom, at(cyl(mat(0x495057, 1), 0.02, 0.02, 0.8), 0.7, 4.3, 0))
      break
    }
    case 'litter': {
      // лоток: піддон із бортами (передній нижчий — щоб заходити), усередині — наповнювач
      const m = mat(0x4dabf7, 0.4)
      g.add(at(box(m, 2.2, 0.14, 1.6), 0, 0.07, 0))
      g.add(at(box(m, 2.2, 0.55, 0.12), 0, 0.27, -0.74))
      g.add(at(box(m, 2.2, 0.4, 0.12), 0, 0.2, 0.74))
      g.add(at(box(m, 0.12, 0.55, 1.48), -1.04, 0.27, 0))
      g.add(at(box(m, 0.12, 0.55, 1.48), 1.04, 0.27, 0))
      g.add(at(box(mat(0xffe8cc, 1), 1.96, 0.16, 1.36), 0, 0.22, 0))
      break
    }
    case 'fountain': {
      // два яруси з водою: нижча чаша, колонка, верхня чаша — і струмінь посередині
      const white = mat(0xf1f3f5, 0.5)
      const water = new THREE.MeshStandardMaterial({ color: 0x4dabf7, roughness: 0.15, transparent: true, opacity: 0.8 })
      g.add(at(cyl(white, 0.95, 1.05, 0.4), 0, 0.2, 0))
      g.add(at(cyl(water, 0.85, 0.85, 0.06), 0, 0.42, 0))
      g.add(at(cyl(white, 0.14, 0.18, 0.75), 0, 0.75, 0))
      g.add(at(cyl(white, 0.5, 0.4, 0.24), 0, 1.2, 0))
      g.add(at(cyl(water, 0.44, 0.44, 0.05), 0, 1.33, 0))
      g.add(at(cyl(water, 0.05, 0.07, 0.55), 0, 0.95, 0))
      break
    }
    case 'feeder': {
      // корпус-бункер із куполом, «віконце» із зерном і миска знизу — фронтом до -Z, звідки підходить кіт
      g.add(at(box(mat(0xffe8cc, 0.7), 1.5, 2.0, 1.3), 0, 1.0, 0.15))
      g.add(at(cyl(mat(0xe8590c, 0.6), 0.55, 0.62, 0.3), 0, 2.1, 0.15))
      g.add(at(box(mat(0x9a6b3f, 0.5), 0.6, 1.3, 0.06), 0, 1.05, -0.52))
      g.add(at(cyl(mat(0xe03131, 0.5), 0.55, 0.65, 0.3), 0, 0.15, -0.85))
      g.add(at(cyl(mat(0x9a6b3f, 1), 0.45, 0.45, 0.06), 0, 0.28, -0.85))
      break
    }
    case 'robot': {
      // плоский темний диск із зеленим вогником і щіткою-бампером спереду
      g.add(at(cyl(mat(0x343a40, 0.5), 0.85, 0.9, 0.2), 0, 0.1, 0))
      g.add(at(cyl(mat(0x495057, 0.4), 0.72, 0.72, 0.07), 0, 0.23, 0))
      g.add(at(ball(new THREE.MeshStandardMaterial({ color: 0x51cf66, emissive: 0x2f9e44, emissiveIntensity: 0.6 }), 0.08), 0, 0.3, 0.35))
      g.add(at(box(mat(0x212529, 0.9), 1.0, 0.12, 0.16), 0, 0.08, 0.88))
      break
    }
    case 'mouse': {
      const m = mat(0x868e96, 1)
      const body = ball(m, 0.3, 0.9, 0.75, 1.4)
      body.position.y = 0.22
      const ear = (x: number) => at(cyl(mat(0xffc9c9, 1), 0.1, 0.1, 0.03).rotateX(Math.PI / 2), x, 0.42, 0.22)
      const tail = at(cyl(mat(0xffc9c9, 1), 0.025, 0.015, 0.7).rotateX(Math.PI / 2.3), 0, 0.12, -0.7)
      g.add(body, ear(-0.13), ear(0.13), tail)
      break
    }
    case 'yarn': {
      const y = ball(mat(0xff6b6b, 1), 0.45)
      y.position.y = 0.45
      g.add(y)
      for (let i = 0; i < 3; i++) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 6, 20), mat(0xe03131, 1))
        t.position.y = 0.45
        t.rotation.set(i * 1.1, i * 0.7, 0)
        g.add(t)
      }
      break
    }
    case 'bell': {
      const b = ball(new THREE.MeshStandardMaterial({ color: 0x74c0fc, roughness: 0.3, transparent: true, opacity: 0.75 }), 0.38)
      b.position.y = 0.38
      const bell = ball(new THREE.MeshStandardMaterial({ color: 0xfab005, metalness: 0.8, roughness: 0.25 }), 0.14)
      bell.position.y = 0.38
      g.add(b, bell)
      break
    }
    case 'fish': {
      const m = mat(0x51cf66, 1)
      const body = ball(m, 0.25, 0.8, 0.9, 2.2)
      body.position.y = 0.25
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.4, 3), mat(0x2f9e44, 1))
      tail.rotation.x = -Math.PI / 2
      tail.position.set(0, 0.25, -0.7)
      const eye = (x: number) => at(ball(mat(0x212529, 0.5), 0.05), x, 0.33, 0.38)
      g.add(body, tail, eye(-0.14), eye(0.14))
      break
    }
    case 'book': {
      const cover = [0xe03131, 0x1971c2, 0x2f9e44][Math.floor(Math.random() * 3)]
      g.add(at(box(mat(cover, 0.7), 0.85, 0.22, 1.15), 0, 0.11, 0), at(box(mat(0xfff9db, 0.9), 0.78, 0.18, 1.1), 0.04, 0.11, 0))
      break
    }
  }
  g.traverse((o) => { (o as THREE.Mesh).castShadow = true })
  return g
}
