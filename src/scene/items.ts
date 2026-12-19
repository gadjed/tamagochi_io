import * as THREE from 'three'
import { baseOf, FOODS, SPECIES, turn, turnRect, type FoodId, type ItemId, type PlaceId, type Placement, type Species, type Spots } from '../config'
import type { Rect, Zone } from '../brain'
import type { Cage } from '../state'
import { at, ball, box, capsule, cyl, mat, merged } from './prims'

/** кругла перешкода; lvl — на якому поверсі (без нього — на дні чи підлозі) */
/** id — предмет, якому належить перешкода: легкий тваринка може відсунути носом */
export interface Obstacle { x: number; z: number; r: number; lvl?: number; id?: PlaceId }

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

/** лежанка: м'який валик по колу і подушечка */
function bedMesh() {
  const g = new THREE.Group()
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.2, 10, 28), mat(0x91a7ff, 0.95))
  rim.rotation.x = Math.PI / 2
  rim.castShadow = true
  g.add(at(rim, 0, 0.2, 0), at(cyl(0xdbe4ff, 0.6, 0.62, 0.14), 0, 0.08, 0))
  return g
}

/** маленька хатка: куполок із круглим входом спереду */
function hutMesh() {
  const g = new THREE.Group()
  const m = mat(0xc9a36b, 0.9)
  m.side = THREE.DoubleSide
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.82, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), m)
  dome.castShadow = true
  const door = new THREE.Mesh(new THREE.CircleGeometry(0.34, 18), mat(0x3b2a1a, 1))
  door.position.set(0, 0.3, 0.8)
  const thatch = at(cyl(0xa47148, 0.06, 0.18, 0.3), 0, 0.9, 0)
  g.add(dome, door, thatch, at(cyl(0xe9d8b4, 0.8, 0.8, 0.05), 0, 0.02, 0))
  return g
}

/** гніздо: сплетена з гілочок мисочка з м'якою підстилкою — туди несуть і там висиджують яйця */
function nestMesh() {
  const g = new THREE.Group()
  const twig = mat(0x8a6a44, 1)
  const ring: THREE.Mesh[] = []
  for (let k = 0; k < 3; k++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.75 - k * 0.06, 0.14, 8, 22), twig)
    t.rotation.x = Math.PI / 2
    t.rotation.z = k * 0.7
    ring.push(at(t, 0, 0.12 + k * 0.12, 0))
  }
  g.add(merged(ring, twig))
  const soft = new THREE.Mesh(new THREE.CircleGeometry(0.66, 20), mat(0xe9dcc2, 1))
  soft.rotation.x = -Math.PI / 2
  g.add(at(soft, 0, 0.1, 0))
  return g
}

/** дзеркальце на ніжці з дзвіночком: папужка щебече до «сусіда» */
function mirrorMesh() {
  const g = new THREE.Group()
  g.add(at(cyl(0xadb5bd, 0.05, 0.05, 1.2), 0, 0.6, 0))
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 24), mat(0xf783ac, 0.5))
  g.add(at(frame, 0, 1.45, 0))
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), new THREE.MeshStandardMaterial({ color: 0xcfe6f7, metalness: 0.25, roughness: 0.12, emissive: 0x3a5a78, emissiveIntensity: 0.35 }))
  g.add(at(glass, 0, 1.45, 0.01))
  g.add(at(ball(0xfcc419, 0.12), 0, 0.92, 0.12))
  return g
}

/** гамак-люлька для свинок: тканина низько між чотирма стійками — свинка застрибує в неї і лежить у провисанні */
function hammockMesh() {
  const g = new THREE.Group()
  const post = mat(0xadb5bd, 0.4)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(cyl(post, 0.04, 0.04, 1.0), sx * 1.0, 0.5, sz * 0.65))
  const cloth = mat(0xf06595, 0.95)
  cloth.side = THREE.DoubleSide
  // провисла тканина: половинка циліндра донизу — широка між стійками (z) і провисає (y): краї ~0.75, низ ~0.45
  const sag = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 2.0, 18, 1, true, Math.PI, Math.PI), cloth)
  sag.rotation.z = Math.PI / 2
  sag.scale.set(0.45, 1, 1)
  sag.castShadow = true
  g.add(at(sag, 0, 0.75, 0))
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
  private water?: THREE.Mesh
  private waterFull = 1
  private hay?: THREE.Object3D
  /** корм у мисці: гірка гранул, що меншає */
  private kibble?: THREE.Object3D
  wheelRotor?: THREE.Object3D
  private key = ''

  /** place — де стоїть кожен предмет; hk — розмір хатинки під найбільшого мешканця;
   * builtins — миска й поїлка (у клітці є завжди, на підлозі квартири — ні); levelY — висота поверхів */
  sync(c: Cage, place: Partial<Record<PlaceId, Placement>>, SPOTS: Spots, halfW: number, hk = 1,
    opts: { builtins?: boolean; levelY?: readonly number[] } = {}) {
    const builtins = opts.builtins ?? true
    const levelY = opts.levelY ?? [0]
    const key = c.owned.join() + ':' + JSON.stringify(place) + ':' + halfW + ':' + hk + ':' + builtins
    if (key === this.key) return
    this.key = key
    this.root.clear()
    this.obstacles = []
    this.boxes = []
    this.zones = []
    this.drinker = new THREE.Group()
    this.water = undefined
    this.hay = this.kibble = this.wheelRotor = undefined
    const has = (id: ItemId) => c.owned.includes(id)
    const P = (id: PlaceId): Placement => place[id] ?? { x: SPOTS[baseOf(id) as keyof Spots].x, z: SPOTS[baseOf(id) as keyof Spots].z, lvl: 0 }
    /** усі копії предмета (гамаків, гризаків може бути кілька) */
    const each = (id: ItemId) => c.owned.filter((o) => baseOf(o) === id)
    /** поставити предмет на його місце й повернути; userData.item — щоб рукою можна було взяти й переставити */
    let cur: PlaceId | undefined
    const put = (id: PlaceId, g: THREE.Object3D) => {
      cur = id
      const p = P(id)
      g.position.set(p.x, levelY[p.lvl] ?? 0, p.z)
      g.rotation.y = ((p.rot ?? 0) * Math.PI) / 2
      g.userData.item = id
      this.root.add(g)
      return p
    }
    /** кругла перешкода, зсунута в осях предмета */
    const obstacle = (p: Placement, dx: number, dz: number, r: number) => {
      const q = turn(p, dx, dz)
      this.obstacles.push({ x: q.x, z: q.z, r, lvl: p.lvl, id: cur })
    }

    if (builtins) {
      // через миску з кормом тваринки ступають: їжу насипають просто в неї
      const fb = bowl(0xff922b)
      const kib = new THREE.Group()
      const km = mat(0x9a6b3f, 0.8)
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4, r = 0.12 + (i % 4) * 0.09
        kib.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), km), Math.cos(a) * r, 0.04 + (i % 3) * 0.05, Math.sin(a) * r))
      }
      kib.position.y = 0.06
      this.kibble = kib
      fb.add(kib)
      put('food', fb)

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
        const wp = put('water', this.drinker)
        this.obstacles.push({ x: wp.x, z: wp.z, r: 0.6, id: 'water' })
      }
      if (!this.drinker.parent) this.root.add(this.drinker)
    }

    if (has('house')) {
      const g = new THREE.Group()
      const wood = 0xd9a066
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.0, 4), mat(0xe03131))
      roof.rotation.y = Math.PI / 4
      roof.castShadow = true
      const body = new THREE.Group()
      body.add(
        at(box(wood, 2.2, 1.35, 0.1), 0, 0.68, -0.9),
        at(box(wood, 0.1, 1.35, 1.9), -1.1, 0.68, 0),
        at(box(wood, 0.1, 1.35, 1.9), 1.1, 0.68, 0),
        at(box(wood, 0.5, 1.35, 0.1), -0.85, 0.68, 0.9),
        at(box(wood, 0.5, 1.35, 0.1), 0.85, 0.68, 0.9),
        at(box(wood, 1.2, 0.3, 0.1), 0, 1.2, 0.9),
        at(roof, 0, 1.85, 0),
      )
      body.scale.setScalar(hk)
      g.add(body)
      const hp = put('house', g)
      // стінки тверді, вхід — лише спереду (у повернутої хатинки — туди, куди її повернули)
      const k = hk
      const wall = (x0: number, x1: number, z0: number, z1: number) =>
        this.boxes.push(turnRect(hp, { minX: x0 * k, maxX: x1 * k, minZ: z0 * k, maxZ: z1 * k }))
      wall(-1.16, 1.16, -0.96, -0.84)
      wall(-1.16, -1.04, -0.96, 0.96)
      wall(1.04, 1.16, -0.96, 0.96)
      wall(-1.16, -0.6, 0.84, 0.96)
      wall(0.6, 1.16, 0.84, 0.96)
      const door = turn(hp, 0, 0.45 * k), out = turn(hp, 0, 0.96 * k + 0.6)
      this.zones.push({
        ...turnRect(hp, { minX: -1.04 * k, maxX: 1.04 * k, minZ: -0.84 * k, maxZ: 0.84 * k }),
        doors: [{ x: door.x, z: door.z, ox: out.x, oz: out.z, to: -1 }],
      })
    }

    if (has('wheel')) {
      const g = new THREE.Group()
      const rotor = new THREE.Group()
      const rim = mat(0x9775fa, 0.4)
      // ободи, перекладини й спиці — один меш (крутиться весь ротор)
      const parts: THREE.Mesh[] = []
      for (const z of [-0.4, 0.4]) {
        parts.push(at(new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.07, 10, 48), rim), 0, 0, z))
      }
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2
        const rung = cyl(rim, 0.035, 0.035, 0.8)
        rung.rotation.x = Math.PI / 2
        parts.push(at(rung, Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0))
      }
      for (let i = 0; i < 4; i++) {
        const spoke = box(rim, 2.5, 0.07, 0.07)
        spoke.rotation.z = (i * Math.PI) / 4
        parts.push(at(spoke, 0, 0, -0.45))
      }
      rotor.add(merged(parts, rim))
      rotor.position.y = 1.45
      this.wheelRotor = rotor
      g.add(rotor, at(box(0x5f3dc4, 0.2, 1.5, 0.15), 0, 0.75, -0.58), at(box(0x5f3dc4, 1.6, 0.12, 0.6), 0, 0.06, -0.4))
      obstacle(put('wheel', g), 0, -0.2, 1.0)
    }

    if (has('hayrack')) {
      const g = new THREE.Group()
      const wood = 0xb08968
      const slats: THREE.Mesh[] = []
      for (let x = -0.9; x <= 0.91; x += 0.3) {
        const slat = box(wood, 0.07, 1.2, 0.07)
        slat.rotation.x = 0.4
        slats.push(at(slat, x, 0.75, 0.2))
      }
      g.add(merged(slats))
      const hay = new THREE.Group()
      const straws: THREE.Mesh[] = []
      for (let i = 0; i < 40; i++) {
        const st = box(0xc9b458, 0.7, 0.035, 0.035)
        st.rotation.set(Math.random(), Math.random() * 3, Math.random() * 2)
        straws.push(at(st, (Math.random() - 0.5) * 1.4, Math.random() * 0.8, (Math.random() - 0.5) * 0.35))
      }
      hay.add(merged(straws))
      hay.position.set(0, 0.35, -0.05)
      this.hay = hay
      g.add(hay, at(box(wood, 2, 1.3, 0.08), 0, 0.75, -0.3))
      // висить на стінці: піднята над дном, задня дошка — до прутів, два гачки зверху
      g.position.set(0, 0.55, 0)
      for (const x of [-0.7, 0.7]) g.add(at(box(0x868e96, 0.06, 0.25, 0.25), x, 1.45, -0.32))
      const mount = new THREE.Group()
      mount.add(g)
      obstacle(put('hayrack', mount), 0, -0.1, 0.55)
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
      const tp = put('tunnel', g)
      this.boxes.push(
        turnRect(tp, { minX: -1.35, maxX: 1.35, minZ: 0.68, maxZ: 0.86 }),
        turnRect(tp, { minX: -1.35, maxX: 1.35, minZ: -0.86, maxZ: -0.68 }),
      )
    }

    if (has('sand')) {
      // миска з піском: шиншила в ній купається сама
      const g = new THREE.Group()
      g.add(bowl(0xd9c49a), at(cyl(0xf1e2b8, 0.55, 0.55, 0.08), 0, 0.2, 0))
      obstacle(put('sand', g), 0, 0, 0.55)
    }

    for (const cid of each('chew')) {
      const g = new THREE.Group()
      const log = cyl(0x8a5a32, 0.28, 0.28, 1.3)
      log.rotation.z = Math.PI / 2
      g.add(at(log, 0, 0.28, 0))
      obstacle(put(cid, g), 0, 0, 0.5)
    }

    if (has('litter')) {
      const g = new THREE.Group()
      g.add(at(box(0xfaa2c1, 2, 0.12, 1.6), 0, 0.06, 0), at(box(0xf1f3f5, 1.8, 0.06, 1.4), 0, 0.14, 0))
      put('litter', g)
    }

    // на лежанці, у хатці й під гамаком сплять — тож це не перешкоди
    for (const id of each('bed')) put(id, bedMesh())
    for (const id of each('hut')) put(id, hutMesh())
    for (const id of each('hammock')) put(id, hammockMesh())
    // у гніздо залазять — не перешкода
    if (has('nest')) put('nest', nestMesh())
    if (has('mirror')) put('mirror', mirrorMesh())
  }

  update(s: Cage) {
    if (this.water) {
      const k = Math.max(0.02, s.water / 100)
      this.water.visible = s.water > 1
      this.water.scale.y = k
      const h = this.waterFull * k
      this.water.position.y = this.waterFull > 1 ? 1.25 + h / 2 : 0.04 + h / 2
    }
    if (this.hay) this.hay.scale.setScalar(0.25 + 0.75 * (s.hay / 100))
    if (this.kibble) {
      const f = s.food ?? 0
      this.kibble.visible = f > 1
      this.kibble.scale.set(0.5 + 0.5 * f / 100, 0.3 + 0.7 * f / 100, 0.5 + 0.5 * f / 100)
    }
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
