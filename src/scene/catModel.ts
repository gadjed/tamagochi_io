// Котик: пухнаста модель з окрасом (рудий смугастий, сірий, чорний, «смокінг», триколірний)
import * as THREE from 'three'
import { seeded } from '../look'
import { blob, colorize, furry, shape } from './fur'
import { makeNoise } from './petPaint'
import { at, ball, capsule, mat } from './prims'

export interface CatCoat { name: string; main: number; stripe: number; white: number; whiteAmt: number; eye: number; tabby: boolean; calico?: number }

const COATS: CatCoat[] = [
  { name: 'рудий смугастий', main: 0xe08a3c, stripe: 0xa6521c, white: 0xfff4e6, whiteAmt: 0.25, eye: 0xd4a017, tabby: true },
  { name: 'сірий смугастий', main: 0x8e9196, stripe: 0x4a4d52, white: 0xf3f3f1, whiteAmt: 0.2, eye: 0x7cb342, tabby: true },
  { name: 'чорний', main: 0x2a2627, stripe: 0x1d1a1b, white: 0x2a2627, whiteAmt: 0, eye: 0xf2c94c, tabby: false },
  { name: 'смокінг', main: 0x252223, stripe: 0x1d1a1b, white: 0xfafafa, whiteAmt: 1, eye: 0x9ccc65, tabby: false },
  { name: 'триколірний', main: 0xf5efe6, stripe: 0x2b2627, white: 0xfdfaf5, whiteAmt: 0.6, eye: 0xc49a2c, tabby: false, calico: 0xd9822b },
  { name: 'кремовий', main: 0xf0d5ae, stripe: 0xd3a671, white: 0xfffaf2, whiteAmt: 0.35, eye: 0x64b5f6, tabby: true },
]

export function catCoat(seed: number) {
  return COATS[Math.floor(seeded(seed)() * COATS.length)]
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const sm = THREE.MathUtils.smoothstep

export interface CatAnim {
  action: string
  speed: number
  t: number
  /** голова дивиться вгору (на клітку) */
  lookUp?: number
  /** нахил тулуба в стрибку */
  pitch?: number
}

export class CatModel {
  root = new THREE.Group()
  hitbox: THREE.Mesh
  private body = new THREE.Group()
  private head = new THREE.Group()
  private tail = new THREE.Group()
  private legs: THREE.Object3D[] = []
  private eyes: THREE.Object3D[] = []
  private closed: THREE.Object3D[] = []
  private bubble: THREE.Sprite
  private icon = ''
  private phase = 0
  private tongue: THREE.Mesh
  coat: CatCoat

  constructor(seed: number) {
    const coat = (this.coat = catCoat(seed))
    const noise = makeNoise(seed)
    const main = new THREE.Color(coat.main), stripe = new THREE.Color(coat.stripe), white = new THREE.Color(coat.white)
    const out = new THREE.Color()
    // окрас у точці тіла: смужки, біле черевце й лапки, плями триколірки
    const paint = (p: THREE.Vector3, belly: number) => {
      out.copy(main)
      if (coat.tabby) {
        const s = Math.sin(p.z * 9 + noise(p.x * 2, p.y * 2, p.z * 2) * 2.5)
        out.lerp(stripe, sm(s, 0.25, 0.6) * sm(p.y, -0.1, 0.35) * 0.85)
      }
      if (coat.calico) {
        const n = noise(p.x * 1.6 + 3, p.y * 1.6, p.z * 1.6)
        if (n > 0.18) out.copy(stripe)
        else if (n < -0.12) out.set(coat.calico)
      }
      return out.lerp(white, sm(belly, 1 - coat.whiteAmt, 1.15 - coat.whiteAmt * 0.6) * (coat.whiteAmt > 0 ? 1 : 0))
    }

    // тулуб
    const len = 1.05, cy = 1.12
    const bodyGeo = blob(shape(0.46, 0.48, len, [
      { d: V(0, 0.5, -0.7), a: 0.06, w: 0.2 },
      { d: V(0, -0.6, 0.6), a: 0.05, w: 0.2 },
    ]), 56, 36)
    colorize(bodyGeo, (p) => paint(V(p.x, p.y, p.z), -p.y / 0.48 * 0.9))
    const bodyFur = furry(bodyGeo, { len: 0.075, layers: 12, repeat: [4, 3], comb: V(0, -0.3, -1) })
    bodyFur.position.y = cy
    this.body.add(bodyFur)

    // голова
    const headShape = shape(0.5, 0.44, 0.44, [
      { d: V(0, -0.35, 1), a: 0.12, w: 0.12 },
      ...[-1, 1].map((s) => ({ d: V(s * 0.85, -0.2, 0.3), a: 0.1, w: 0.12 })),
    ])
    const headGeo = blob(headShape, 48, 32)
    colorize(headGeo, (p) => {
      const c = paint(V(p.x, p.y + 0.6, p.z + 1.2), -p.y / 0.44 * 1.2 + (p.z > 0.25 ? 0.25 : 0))
      // біла «маска» на носі у смокінга
      if (coat.whiteAmt >= 1 && p.z > 0.2 && Math.abs(p.x) < 0.14 + (0.3 - p.y) * 0.3) c.copy(white)
      return c
    })
    this.head.add(furry(headGeo, { len: 0.045, layers: 10, repeat: [3, 2], comb: V(0, -0.2, -1) }))
    const onHead = (x: number, y: number, z: number) => headShape(V(x, y, z).normalize(), new THREE.Vector3())
    // вуха-трикутники
    for (const s of [-1, 1]) {
      const earCol = paint(V(s * 0.3, 1, 1.1), -1).getHex()
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 3), mat(earCol, 0.9))
      ear.castShadow = true
      ear.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 3), mat(0xf4a6a6, 0.8)), 0, -0.03, 0.05))
      ear.position.copy(onHead(s * 0.55, 0.8, 0.05)).multiplyScalar(0.92)
      ear.rotation.set(-0.1, s * 0.2, -s * 0.25)
      this.head.add(ear)
    }
    // очі з вертикальною зіницею
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: coat.eye, roughness: 0.1, clearcoat: 1 })
    const pupil = new THREE.MeshBasicMaterial({ color: 0x0c0a0a })
    const lid = mat(coat.main, 0.9)
    for (const s of [-1, 1]) {
      const dir = V(s * 0.45, 0.22, 0.88).normalize()
      const p = onHead(dir.x, dir.y, dir.z).addScaledVector(dir, 0.01)
      const eye = new THREE.Group()
      eye.add(ball(eyeMat, 0.11, 1, 1.1, 0.6))
      eye.add(at(ball(pupil, 0.04, 0.55, 1.9, 0.5), 0, 0, 0.05))
      eye.add(at(ball(new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.025), 0.03, 0.04, 0.07))
      eye.position.copy(p)
      eye.rotation.y = Math.atan2(dir.x, dir.z)
      this.eyes.push(eye)
      this.head.add(eye)
      const shut = at(new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 14, Math.PI), lid), p.x, p.y - 0.02, p.z + 0.02)
      shut.rotation.set(Math.PI, eye.rotation.y, 0)
      shut.visible = false
      this.closed.push(shut)
      this.head.add(shut)
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.06, 3), mat(0xe8828f, 0.5))
    nose.rotation.x = Math.PI
    nose.position.copy(onHead(0, -0.05, 1)).add(V(0, 0, 0.02))
    this.head.add(nose)
    // вуса
    const wm = new THREE.LineBasicMaterial({ color: 0xf8f4ee, transparent: true, opacity: 0.8 })
    for (const s of [-1, 1]) {
      const pts: number[] = []
      for (let k = 0; k < 4; k++) {
        const d = V(s, 0.12 - k * 0.1, 0.15).normalize().multiplyScalar(0.75)
        pts.push(0, 0, 0, d.x, d.y, d.z)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
      const w = new THREE.LineSegments(g, wm)
      w.position.copy(onHead(s * 0.25, -0.25, 1))
      this.head.add(w)
    }
    // язичок — видно, коли вилизується
    this.tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.1, 4, 8), mat(0xf0838f, 0.4))
    this.tongue.scale.set(1.3, 0.45, 1)
    this.tongue.rotation.x = Math.PI / 2
    this.tongue.position.copy(onHead(0, -0.55, 0.85)).add(V(0, -0.02, 0.06))
    this.tongue.visible = false
    this.head.add(this.tongue)
    this.head.position.set(0, 1.72, 1.15)
    this.body.add(this.head)

    // лапи
    for (const [x, z] of [[-0.25, 0.7], [0.25, 0.7], [-0.27, -0.7], [0.27, -0.7]]) {
      const leg = new THREE.Group()
      const col = coat.whiteAmt >= 0.6 ? coat.white : paint(V(x, 0.1, z), 0).getHex()
      // білі «шкарпетки» в усіх, хто має біле
      const paw = coat.whiteAmt > 0 ? coat.white : col
      leg.add(at(capsule(mat(col, 0.9), 0.18, 0.5), 0, -0.4, 0))
      leg.add(at(ball(mat(paw, 0.9), 0.18, 1, 0.7, 1.3), 0, -0.82, 0.08))
      leg.position.set(x, 0.92, z)
      this.legs.push(leg)
      this.body.add(leg)
    }

    // хвіст — пухнаста трубка
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, 0.25, -0.5), V(0, 0.9, -0.9), V(0, 1.5, -0.8)])
    const tg = new THREE.TubeGeometry(curve, 24, 0.12, 10)
    colorize(tg, (p) => paint(V(p.x, 0.3, -1 - p.y), -1))
    if (coat.tabby) {
      // кільця на хвості
      const c = tg.attributes.color as THREE.BufferAttribute
      const pos = tg.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        const k = sm(Math.sin((pos.getY(i) - pos.getZ(i)) * 9), 0.3, 0.7) * 0.8
        c.setXYZ(i, c.getX(i) + (stripe.r - c.getX(i)) * k, c.getY(i) + (stripe.g - c.getY(i)) * k, c.getZ(i) + (stripe.b - c.getZ(i)) * k)
      }
    }
    this.tail.add(furry(tg, { len: 0.08, layers: 10, repeat: [1, 6], comb: V(0, 0.2, -0.5) }))
    this.tail.position.set(0, 1.25, -1.0)
    this.body.add(this.tail)

    this.root.add(this.body)
    this.root.scale.setScalar(1.5)

    this.hitbox = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), new THREE.MeshBasicMaterial({ visible: false }))
    this.hitbox.position.set(0, 1.2, 0.2)
    this.root.add(this.hitbox)

    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }))
    this.bubble.scale.set(0.75, 0.75, 1)
    this.bubble.renderOrder = 100
    this.bubble.visible = false
    this.bubble.position.set(0, 2.9, 0.6)
    this.root.add(this.bubble)
  }

  /** деталізація шерсті: 0 — повна, 1 — здалеку (менше шарів), 2 — дуже далеко (без шерсті) */
  private detail = 0
  setDetail(level: number) {
    if (level === this.detail) return
    this.detail = level
    this.root.traverse((o) => (o.userData.furLod as ((l: number) => void) | undefined)?.(level))
    // дрібниці (очі, відблиски, носик, зубки, подушечки) здалеку не видно — шар 1 камера не малює
    for (const m of this.fineParts()) m.layers.set(level ? 1 : 0)
  }

  private fine?: THREE.Mesh[]
  /** дрібні деталі моделі; тіні від них не видно — їх і не малюємо в карту тіней */
  private fineParts() {
    if (this.fine) return this.fine
    this.fine = []
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || o.userData.furLod || m.parent?.userData.furLod || m === (this as { hitbox?: THREE.Object3D }).hitbox) return
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
      let s = 1
      for (let q: THREE.Object3D | null = m; q && q !== this.root; q = q.parent) s *= Math.max(q.scale.x, q.scale.y, q.scale.z)
      if (m.geometry.boundingSphere!.radius * s < 0.07) this.fine!.push(m)
    })
    return this.fine
  }

  /** дрібним деталям — без тіні: пару тисяч зайвих малювань у карту тіней за кадр */
  dropFineShadows() {
    for (const m of this.fineParts()) m.castShadow = false
  }

  setBubble(icon: string | null) {
    this.bubble.visible = !!icon
    if (!icon || icon === this.icon) return
    this.icon = icon
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = 'rgba(255,255,255,0.92)'
    g.beginPath()
    g.arc(64, 64, 60, 0, Math.PI * 2)
    g.fill()
    g.font = '76px system-ui'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(icon, 64, 70)
    const m = this.bubble.material
    m.map?.dispose()
    m.map = new THREE.CanvasTexture(c)
    m.map.colorSpace = THREE.SRGBColorSpace
    m.needsUpdate = true
  }

  /** нахилити тулуб довкола стегон (задні лапи лишаються на місці) */
  private rear(a: number) {
    const hy = 0.92, hz = -0.7
    const c = Math.cos(a), s = Math.sin(a)
    this.body.rotation.x = a
    this.body.position.set(0, hy - (hy * c - hz * s), hz - (hy * s + hz * c))
    this.legs[2].rotation.x = this.legs[3].rotation.x = -a
  }

  animate(dt: number, st: CatAnim) {
    const moving = st.speed > 0.1
    this.phase += dt * (moving ? 3 + st.speed * 1.6 : 1.5)
    const p = this.phase
    const b = this.body, h = this.head
    b.position.set(0, 0, 0)
    b.rotation.set(0, 0, 0)
    b.scale.set(1, 1, 1)
    h.rotation.set(0, 0, 0)
    h.position.set(0, 1.72, 1.15)
    this.legs.forEach((leg, i) => {
      leg.rotation.set(moving ? Math.sin(p + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 : 0, 0, 0)
      leg.position.y = 0.92
      leg.visible = true
    })
    // хвіст гойдається завжди — котик спокійний і доброзичливий
    this.tail.rotation.set(0, Math.sin(st.t * 1.6) * 0.35, Math.sin(st.t * 0.9) * 0.15)
    let eyesShut = false
    this.tongue.visible = false
    const lick = Math.max(0, Math.sin(st.t * 7))
    switch (st.action) {
      case 'sit':
      case 'watch':
      case 'beg':
        // сидить: зад опущено, передні лапи прямі
        b.rotation.x = -0.45
        b.position.set(0, -0.35, -0.3)
        this.legs[2].rotation.x = this.legs[3].rotation.x = 1.3
        this.legs[0].rotation.x = this.legs[1].rotation.x = 0.4
        h.rotation.x = st.action === 'watch' ? -0.35 - (st.lookUp ?? 0) * 0.3 : 0.2
        if (st.action === 'watch') h.rotation.y = Math.sin(st.t * 0.7) * 0.25
        break
      case 'sleep':
        b.scale.set(1.1, 0.65, 0.85)
        b.position.y = -0.55
        h.position.set(0.4, 1.3, 1.0)
        h.rotation.set(0.3, 0.5, 0.3)
        this.legs.forEach((l) => (l.visible = false))
        this.tail.rotation.set(0.9, 1.6, 0)
        eyesShut = true
        break
      case 'groom':
        // сидить і вилизує піднятую лапку, потім проводить нею по мордочці
        b.rotation.x = -0.45
        b.position.set(0, -0.35, -0.3)
        this.legs[2].rotation.x = this.legs[3].rotation.x = 1.3
        this.legs[1].rotation.x = 0.4
        this.legs[0].rotation.set(-1.55 + lick * 0.15, 0, -0.35)
        this.legs[0].position.y = 1.05
        h.rotation.set(0.55 + lick * 0.18, -0.3, -0.15)
        this.tongue.visible = lick > 0.35
        eyesShut = true
        break
      case 'groomFlank':
        // лежить на боці й вилизує бочок: голова повернута назад
        b.rotation.set(0, 0, 0.5)
        b.position.set(0, -0.45, 0)
        h.position.set(0.25, 1.45, 0.75)
        h.rotation.set(0.55 + lick * 0.15, 2.3, 0.2)
        this.legs[0].rotation.x = -0.7
        this.legs[1].rotation.x = -0.4
        this.legs[2].rotation.x = 0.6
        this.legs[3].rotation.x = 0.9
        this.tongue.visible = lick > 0.35
        eyesShut = true
        this.tail.rotation.set(0.9, 1.2, 0)
        break
      case 'itch': {
        // сидить і чухає бочок задньою лапкою, голівка набік
        b.rotation.x = -0.45
        b.position.set(0, -0.35, -0.3)
        this.legs[2].rotation.x = 1.3
        this.legs[3].rotation.x = 1.0 + Math.sin(st.t * 22) * 0.6
        this.legs[0].rotation.x = this.legs[1].rotation.x = 0.4
        h.rotation.set(0.3, 0, 0.3)
        eyesShut = Math.sin(st.t * 3) > 0
        break
      }
      case 'rearLick':
        // лежить на боці й вилизує зад: голова низько, повернута назад
        b.rotation.set(0, 0, 0.35)
        b.position.set(0, -0.4, 0)
        h.position.set(0.25, 1.35, 0.8)
        h.rotation.set(0.9 + lick * 0.15, 2.6, 0.2)
        this.legs[0].rotation.x = -0.7
        this.legs[1].rotation.x = -0.4
        this.legs[2].rotation.x = 0.6
        this.legs[3].rotation.x = 0.9
        this.tongue.visible = lick > 0.35
        eyesShut = true
        this.tail.rotation.set(0.9, 1.2, 0)
        break
      case 'stretch':
        // потягується: зад піднятий, передні лапки далеко вперед, голова вниз
        b.rotation.x = 0.35
        b.position.set(0, -0.15, 0.1)
        this.legs[0].rotation.x = this.legs[1].rotation.x = -1.2
        this.legs[2].rotation.x = this.legs[3].rotation.x = 0.6
        h.rotation.x = 0.5
        this.tail.rotation.set(-0.8, 0, 0)
        break
      case 'arch':
        // вигнув спину дугою, лапки прямі, хвіст сторчма
        b.scale.set(0.95, 1.22, 1.0)
        b.position.y = 0.12
        this.legs.forEach((l) => (l.rotation.x = 0))
        h.rotation.x = 0.4
        this.tail.rotation.set(-1.0, 0, 0)
        break
      case 'roll':
        // на спинці: лапки дриґаються в повітрі, хвіст гойдається
        b.rotation.z = 1.4
        b.position.set(0, -0.3, 0)
        this.legs.forEach((l, i) => { l.rotation.x = -0.9 + Math.sin(st.t * 5 + i) * 0.5 })
        h.rotation.z = 0.4
        eyesShut = true
        break
      case 'lieSide':
        // лежить на боці й дрімає, лапки ледь ворушаться
        b.rotation.set(0, 0, 0.5)
        b.position.set(0, -0.45, 0)
        h.position.set(0.2, 1.2, 0.8)
        h.rotation.set(0.1, 0.4, 0.2)
        this.legs.forEach((l, i) => { l.rotation.x = Math.sin(st.t * 1.5 + i) * 0.15 })
        eyesShut = true
        break
      case 'lick':
        // сидить поруч з приятелем і вилизує його: голівка тягнеться вперед-вниз
        b.rotation.x = -0.45
        b.position.set(0, -0.35, -0.3)
        this.legs[2].rotation.x = this.legs[3].rotation.x = 1.3
        this.legs[0].rotation.x = this.legs[1].rotation.x = 0.4
        h.rotation.set(0.35 + Math.sin(st.t * 10) * 0.2, 0.35, 0)
        this.tongue.visible = Math.sin(st.t * 10) > 0.2
        break
      case 'jump': {
        // у польоті: передні лапи вперед, задні назад, хвіст для рівноваги
        const pch = st.pitch ?? 0
        b.rotation.x = -pch
        b.position.y = 0.15
        this.legs[0].rotation.x = this.legs[1].rotation.x = -1.0 + pch * 0.5
        this.legs[2].rotation.x = this.legs[3].rotation.x = 1.0
        this.tail.rotation.set(1.1, 0, 0)
        h.rotation.x = pch * 0.6
        break
      }
      case 'scratch': {
        // стає на задні лапи й по черзі дере меблі передніми
        this.rear(-1.05)
        const s1 = Math.sin(st.t * 9)
        this.legs[0].rotation.x = -0.85 + s1 * 0.45
        this.legs[1].rotation.x = -0.85 - s1 * 0.45
        this.legs[0].position.y = 0.92 + Math.max(0, s1) * 0.12
        this.legs[1].position.y = 0.92 + Math.max(0, -s1) * 0.12
        h.rotation.x = 0.85
        this.tail.rotation.set(1.3, Math.sin(st.t * 3) * 0.4, 0)
        eyesShut = s1 > 0.6
        break
      }
      case 'paw': {
        // хитро штовхає лапкою вазон
        const tap = Math.max(0, Math.sin(st.t * 4))
        b.rotation.x = -0.12
        this.legs[0].rotation.set(-0.9 - tap * 0.7, 0, -tap * 0.3)
        this.legs[0].position.y = 0.92 + tap * 0.35
        h.rotation.set(0.35, 0, Math.sin(st.t * 2) * 0.2)
        this.tail.rotation.set(-0.2, Math.sin(st.t * 6) * 0.5, 0)
        break
      }
      case 'eat':
      case 'drink':
        b.rotation.x = 0.15
        h.position.y -= 0.5
        h.rotation.x = 0.7 + Math.sin(st.t * (st.action === 'drink' ? 16 : 9)) * 0.08
        break
      case 'poop': {
        // присів: таз опущено, голова дивиться униз, хвіст піднятий угору боком
        b.rotation.x = -0.5
        b.position.set(0, -0.48, -0.2)
        this.legs[2].rotation.x = this.legs[3].rotation.x = 1.5
        this.legs[0].rotation.x = this.legs[1].rotation.x = 0.7
        h.rotation.x = 0.6
        this.tail.rotation.set(-0.8, Math.sin(st.t * 1.4) * 0.25, 0.35)
        eyesShut = Math.sin(st.t * 2.2) > 0.45
        break
      }
      case 'play': {
        // «поклін»: передні лапи вниз, хвіст трубою, лапкою легенько торкається
        b.rotation.x = 0.28
        b.position.y = -0.15
        this.tail.rotation.set(-0.4, Math.sin(st.t * 5) * 0.6, 0)
        const tap = Math.max(0, Math.sin(st.t * 3.2))
        this.legs[0].rotation.x = -tap * 1.1
        this.legs[0].position.y = 0.92 + tap * 0.25
        h.rotation.z = Math.sin(st.t * 1.5) * 0.25
        break
      }
      case 'held':
        // на руках: лапки звисають, хвіст униз, трохи погойдується й муркоче
        b.rotation.x = 0.15
        this.legs.forEach((l, i) => { l.rotation.x = (i < 2 ? -0.35 : 0.45) + Math.sin(st.t * 1.6 + i) * 0.08 })
        this.tail.rotation.set(-0.6, Math.sin(st.t * 1.2) * 0.4, 0)
        h.rotation.set(-0.1, Math.sin(st.t * 0.8) * 0.35, 0)
        eyesShut = Math.sin(st.t * 0.5) > 0.3
        break
      case 'petted':
        b.scale.set(1.04, 0.94 + Math.sin(st.t * 18) * 0.012, 1)
        h.rotation.set(-0.25, 0, Math.sin(st.t * 2) * 0.2)
        eyesShut = true
        break
    }
    if (moving) b.position.y += Math.abs(Math.sin(p)) * 0.05
    const blink = st.t % 4.3 < 0.13
    this.eyes.forEach((e) => (e.visible = !eyesShut && !blink))
    this.closed.forEach((e) => (e.visible = eyesShut || blink))
    this.bubble.position.y = 2.9 + Math.sin(st.t * 2) * 0.07
  }
}
