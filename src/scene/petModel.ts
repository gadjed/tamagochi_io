import * as THREE from 'three'
import type { Rodent, Species } from '../config'
import type { Look } from '../look'
import { EMOTIONS, type Emotion } from '../sim'
import { blob, colorize, furry, shape, type Bump } from './fur'
import { makePainter } from './petPaint'
import { at, ball, cyl, mat } from './prims'

export type AnimState = {
  /** у повітрі (падає) */
  air?: boolean
  /** ступінь перекидання на спинку після падіння, 0…1 */
  roll?: number
  /** падає з висоти — перекидається на спинку */
  flip?: boolean
  speed: number
  emotion: Emotion
  action: string
  t: number
  /** секунди від початку поточної дії */
  actT: number
  fur: number
  /** вагітність 0…1 — круглішає живіт */
  belly?: number
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const sides = [-1, 1] as const

const EYE_COLORS = { black: 0x0e0b0a, ruby: 0x4a0c14, red: 0xa8222e }

/** будова тіла кожного виду */
interface BodyDef {
  len: number; rx: number; ry: number; cy: number
  bodyBumps: Bump[]
  hx: number; hy: number; hz: number
  headBumps: Bump[]
  headBase: THREE.Vector3
  noseY: number; noseR: number; noseSx: number; mouthY: number
  eyeR: number; eyeDir: THREE.Vector3
  ear: 'cup' | 'petal' | 'round' | 'long'; earR: number
  whiskerY: number; whiskerLen: number
  legX: number; legZ: number; legR: number; padR: number
  /** довжина ступні: передньої, задньої */
  foot: [number, number]
  tail: 'stub' | 'none' | 'cotton' | 'bushy'
  fur: Partial<Record<'short' | 'long' | 'rosette', number>>
  density: [number, number]
  comb: THREE.Vector3
  scale: number; hit: number; bubbleY: number
}

const BODY: Record<Rodent, BodyDef> = {
  hamster: {
    len: 0.66, rx: 0.5, ry: 0.45, cy: 0.55,
    bodyBumps: [
      ...sides.map((s) => ({ d: V(s * 0.6, -0.15, -0.6), a: 0.11, w: 0.15 })),
      { d: V(0, 0.45, -0.75), a: 0.06, w: 0.2 },
      { d: V(0, 0.5, 0.8), a: -0.05, w: 0.12 },
    ],
    hx: 0.41, hy: 0.37, hz: 0.4,
    headBumps: [
      // знамениті щоки
      ...sides.map((s) => ({ d: V(s * 0.8, -0.38, 0.4), a: 0.24, w: 0.1 })),
      { d: V(0, -0.25, 1), a: 0.12, w: 0.07 },
      { d: V(0, 0.65, 0.5), a: 0.05, w: 0.15 },
    ],
    headBase: V(0, 0.82, 0.62),
    noseY: -0.12, noseR: 0.055, noseSx: 1.25, mouthY: -0.5,
    eyeR: 0.085, eyeDir: V(0.55, 0.28, 0.8),
    ear: 'cup', earR: 0.165, whiskerY: -0.22, whiskerLen: 1,
    legX: 0.94, legZ: 1, legR: 0.095, padR: 0.08, foot: [1.25, 1.7],
    tail: 'stub', fur: { short: 0.045, long: 0.12 }, density: [4, 2.5], comb: V(0, -0.35, -0.9),
    scale: 0.85, hit: 1.0, bubbleY: 2.05,
  },
  guinea: {
    len: 0.95, rx: 0.52, ry: 0.47, cy: 0.55,
    bodyBumps: [
      { d: V(0, 0.35, -0.9), a: 0.06, w: 0.25 },
      ...sides.map((s) => ({ d: V(s * 0.7, -0.15, -0.55), a: 0.07, w: 0.15 })),
      // плечі переходять у голову без шиї
      { d: V(0, 0.4, 0.9), a: 0.06, w: 0.2 },
    ],
    hx: 0.38, hy: 0.37, hz: 0.46,
    headBumps: [
      { d: V(0, -0.1, 1), a: 0.1, w: 0.15 },
      { d: V(0, 0.55, 0.75), a: 0.07, w: 0.12 },
      ...sides.map((s) => ({ d: V(s * 0.7, -0.4, 0.45), a: 0.1, w: 0.12 })),
    ],
    headBase: V(0, 0.72, 0.82),
    noseY: -0.02, noseR: 0.065, noseSx: 1.5, mouthY: -0.4,
    eyeR: 0.08, eyeDir: V(0.78, 0.3, 0.55),
    ear: 'petal', earR: 0.2, whiskerY: -0.12, whiskerLen: 1,
    legX: 0.85, legZ: 1.3, legR: 0.095, padR: 0.07, foot: [1.25, 1.5],
    tail: 'none', fur: { short: 0.055, rosette: 0.075, long: 0.2 }, density: [4, 2.5], comb: V(0, -0.35, -0.9),
    scale: 0.95, hit: 1.2, bubbleY: 2.05,
  },
  chinchilla: {
    len: 0.74, rx: 0.55, ry: 0.53, cy: 0.6,
    bodyBumps: [
      // потужні стегна для стрибків
      ...sides.map((s) => ({ d: V(s * 0.65, -0.1, -0.6), a: 0.1, w: 0.18 })),
      { d: V(0, 0.4, -0.7), a: 0.06, w: 0.2 },
      { d: V(0, 0.45, 0.85), a: 0.02, w: 0.15 },
    ],
    hx: 0.4, hy: 0.39, hz: 0.41,
    headBumps: [
      { d: V(0, -0.2, 1), a: 0.06, w: 0.12 },
      ...sides.map((s) => ({ d: V(s * 0.75, -0.3, 0.5), a: 0.08, w: 0.12 })),
    ],
    headBase: V(0, 0.97, 0.7),
    noseY: -0.08, noseR: 0.045, noseSx: 1.3, mouthY: -0.45,
    eyeR: 0.1, eyeDir: V(0.68, 0.26, 0.62),
    ear: 'round', earR: 0.27, whiskerY: -0.16, whiskerLen: 1.6,
    legX: 0.9, legZ: 1.15, legR: 0.09, padR: 0.075, foot: [1.1, 2.1],
    tail: 'bushy', fur: { short: 0.085 }, density: [5.5, 3.4], comb: V(0, -0.15, -0.5),
    scale: 0.92, hit: 1.15, bubbleY: 2.25,
  },
  rabbit: {
    len: 0.98, rx: 0.52, ry: 0.52, cy: 0.62,
    bodyBumps: [
      ...sides.map((s) => ({ d: V(s * 0.6, -0.05, -0.55), a: 0.12, w: 0.2 })),
      { d: V(0, 0.4, -0.75), a: 0.09, w: 0.22 },
      { d: V(0, 0.45, 0.8), a: -0.04, w: 0.14 },
    ],
    hx: 0.37, hy: 0.37, hz: 0.5,
    headBumps: [
      { d: V(0, -0.25, 1), a: 0.1, w: 0.12 },
      ...sides.map((s) => ({ d: V(s * 0.7, -0.4, 0.5), a: 0.07, w: 0.12 })),
      { d: V(0, 0.6, 0.6), a: 0.04, w: 0.15 },
    ],
    headBase: V(0, 0.98, 0.98),
    noseY: -0.1, noseR: 0.05, noseSx: 1.3, mouthY: -0.48,
    eyeR: 0.09, eyeDir: V(0.82, 0.3, 0.45),
    ear: 'long', earR: 0.36, whiskerY: -0.18, whiskerLen: 1.1,
    legX: 0.9, legZ: 1.55, legR: 0.11, padR: 0.085, foot: [1.2, 2.8],
    tail: 'cotton', fur: { short: 0.05, long: 0.14 }, density: [4.5, 3], comb: V(0, -0.3, -0.9),
    scale: 1.0, hit: 1.35, bubbleY: 2.6,
  },
}

/** стани, про які варто сказати гравцеві значком над головою */
export const ALERT = new Set<Emotion>(['milk', 'yuck', 'annoyed', 'sick', 'scared', 'thirsty', 'hungry', 'tired', 'bored', 'cramped', 'stranger', 'homesick'])
/** гарні стани — значок лише на мить, коли настрій щойно покращився */
export const GOOD = new Set<Emotion>(['happy', 'loved', 'calm', 'curious'])
/** дії, після яких тваринка показує, як їй добре */
export const DEEDS = new Set(['eat', 'eatHand', 'chew', 'hay', 'drink', 'petted', 'ball', 'wheel', 'bath', 'stand', 'spin', 'jump', 'cuddle', 'held', 'tunnel'])

export class PetModel {
  root = new THREE.Group()
  private body = new THREE.Group()
  /** тулуб разом із лапками — для рухів усім тілом */
  private whole = new THREE.Group()
  private topY = 0.8
  private head = new THREE.Group()
  private legs: THREE.Object3D[] = []
  private ears: THREE.Object3D[] = []
  private eyes: THREE.Object3D[] = []
  private happyEyes: THREE.Object3D[] = []
  private whiskers: THREE.Object3D[] = []
  private bubble: THREE.Sprite
  private bubbleIcon = ''
  private phase = 0
  private headBase = new THREE.Vector3()
  private specks: THREE.Object3D[] = []
  private torso!: THREE.Object3D
  private gloves: THREE.Object3D[] = []
  private stars: { s: THREE.Sprite; v: THREE.Vector3; life: number }[] = []
  private nextHit = 0
  private baseScale = 1
  private bubbleY = 2.05
  private tail?: THREE.Object3D
  hitbox: THREE.Mesh

  constructor(species: Species, look: Look) {
    const P = BODY[species as Rodent]
    const L = look
    const { paint, skinFor } = makePainter(L, species)
    const tmp = new THREE.Vector3()

    // ---- тулуб: тваринка дивиться вздовж +Z
    const len = P.len
    const rx = P.rx * L.chub
    const ry = P.ry * (0.96 + (L.chub - 1) * 0.5)
    const cy = P.cy
    const floor = -ry * 0.72
    const bodyShape = shape(rx, ry, len, P.bodyBumps, (p) => {
      // сплющений низ — тваринка сидить, а не лежить кулькою
      if (p.y < floor) p.y = floor + (p.y - floor) * 0.25
    })
    const bodyGeo = blob(bodyShape, 72, 44)
    colorize(bodyGeo, (p) => paint('body', { u: p.z / len, v: p.y / ry, x: p.x / rx, p: tmp.set(p.x, p.y + cy, p.z) }))

    // ---- шерсть
    const furLen = P.fur[L.hair] ?? P.fur.short!
    const swirl = makeSwirl(L.noise)
    const bodyFur = furry(bodyGeo, {
      len: furLen,
      layers: 14,
      repeat: P.density,
      comb: L.hair === 'long' ? V(0, -1.1, -0.6) : P.comb,
      lenAt: L.hair === 'rosette'
        ? (p) => 0.6 + 0.8 * Math.max(0, swirl.len(tmp.set(p.x, p.y + cy, p.z)))
        : L.hair === 'long' ? (p, n) => 1 + Math.max(0, -n.y) * 0.4 + Math.max(0, -p.z / len) * 0.5 : undefined,
      combAt: L.hair === 'rosette' ? (p, _n, out) => swirl.dir(tmp.set(p.x, p.y + cy, p.z), out) : undefined,
    })
    bodyFur.position.y = cy
    this.torso = bodyFur
    this.body.add(bodyFur)

    // ---- хвіст
    const tailCol = paint('tail', { u: -1, v: 0.2, x: 0, p: V(0, cy, -len) })
    if (P.tail === 'stub') {
      const tail = ball(mat(tailCol.getHex(), 0.9), 0.075, 1, 0.9, 1.3)
      this.body.add(at(tail, 0, cy + 0.05, -len - 0.02))
    } else if (P.tail === 'cotton') {
      // кролячий хвостик-помпон, знизу білий
      const tg = blob(shape(0.15, 0.14, 0.13, []), 20, 14)
      colorize(tg, (p) => new THREE.Color(L.pattern === 'agouti' || L.pattern === 'self' && L.main < 0x777777 ? L.light : tailCol.getHex()).lerp(new THREE.Color(L.white), p.y < 0 ? 0.8 : 0.2))
      const tail = furry(tg, { len: 0.07, layers: 10, repeat: [1.2, 0.8], comb: V(0, 0.2, -0.3) })
      this.body.add(at(tail, 0, cy + ry * 0.25, -len - 0.06))
    } else if (P.tail === 'bushy') {
      // пишний хвіст шиншили, закручений угору
      const tg = blob(shape(0.085, 0.085, 0.4, []), 20, 18)
      tg.translate(0, 0, -0.38)
      colorize(tg, (p) => new THREE.Color(L.main).lerp(new THREE.Color(L.second), THREE.MathUtils.smoothstep(-p.z, 0.2, 0.75) * 0.7))
      const tail = furry(tg, { len: 0.13, layers: 12, repeat: [1.5, 2.5], comb: V(0, 0.6, -0.5) })
      tail.position.set(0, cy - ry * 0.35, -len + 0.08)
      tail.rotation.x = -0.75
      this.tail = tail
      this.body.add(tail)
    }

    // ---- голова
    const { hx, hy, hz } = P
    const headShape = shape(hx, hy, hz, P.headBumps)
    const headGeo = blob(headShape, 56, 36)
    this.headBase.copy(P.headBase)
    colorize(headGeo, (p) => paint('head', {
      u: p.z / hz, v: p.y / hy, x: p.x / hx, p: tmp.copy(p).add(this.headBase),
    }))
    const headFur = furLen * (L.hair === 'long' ? 0.5 : L.hair === 'rosette' ? 0.6 : 0.8)
    // на морді шерсть коротка, до потилиці довшає
    const faceFur = Math.min(headFur, 0.035)
    const faceK = (p: THREE.Vector3) => {
      const k = THREE.MathUtils.smoothstep(p.z / hz, -0.1, 0.65)
      return 1 - k * (1 - faceFur / headFur)
    }
    this.head.add(furry(headGeo, {
      len: headFur,
      layers: 12,
      repeat: [P.density[0] * 0.75, P.density[1] * 0.72],
      comb: V(0, -0.15, -1),
      lenAt: L.hair === 'rosette'
        ? (p) => faceK(p) * (0.4 + 1.1 * Math.max(0, swirl.len(tmp.copy(p).add(this.headBase))))
        : faceK,
    }))
    const onHead = (x: number, y: number, z: number, k = 1) => headShape(V(x, y, z).normalize(), new THREE.Vector3()).multiplyScalar(k)

    // ---- ніс, рот, зуби
    const noseMat = new THREE.MeshStandardMaterial({ color: skinFor('nose'), roughness: 0.4 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x241a17, roughness: 0.6 })
    const noseAt = onHead(0, P.noseY, 1, 1.01)
    const nose = new THREE.Group()
    nose.position.copy(noseAt)
    nose.add(ball(noseMat, P.noseR, P.noseSx, 0.8, 0.7))
    for (const s of sides) nose.add(at(ball(dark, 0.014, 1.3, 0.7, 0.6), s * 0.028, -0.008, 0.03))
    nose.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.01), dark), 0, -0.06, 0.02))
    this.head.add(nose)
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.3 })
    const mouth = onHead(0, P.mouthY, 0.9, 1)
    for (const s of sides) {
      this.head.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.065, 0.02), toothMat), s * 0.018, mouth.y - 0.02, mouth.z + 0.005))
    }

    // ---- очі
    const eyeR = P.eyeR * L.eyeSize
    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: EYE_COLORS[L.eye], roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04,
    })
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x1c1412, roughness: 0.6 })
    for (const s of sides) {
      const dir = V(s * P.eyeDir.x, P.eyeDir.y, P.eyeDir.z)
      // очі визирають із шерсті, а не ховаються під нею
      const p = onHead(dir.x, dir.y, dir.z, 1).addScaledVector(dir.clone().normalize(), faceFur * 0.6 - eyeR * 0.3)
      const eye = new THREE.Group()
      eye.add(ball(eyeMat, eyeR, 1, 1.05, 0.75))
      eye.add(at(ball(glint, eyeR * 0.28), eyeR * 0.3, eyeR * 0.38, eyeR * 0.62))
      eye.add(at(ball(glint, eyeR * 0.12), -eyeR * 0.3, -eyeR * 0.25, eyeR * 0.68))
      eye.position.copy(p)
      eye.rotation.y = Math.atan2(dir.x, dir.z) * 0.85
      this.eyes.push(eye)
      this.head.add(eye)

      const arc = new THREE.Mesh(new THREE.TorusGeometry(eyeR, eyeR * 0.28, 6, 16, Math.PI), lidMat)
      arc.position.copy(p).addScaledVector(dir.normalize(), 0.03)
      arc.rotation.y = eye.rotation.y
      arc.visible = false
      this.happyEyes.push(arc)
      this.head.add(arc)
    }

    // ---- вуха
    const earCol = paint('ear', { u: -0.2, v: 1, x: 0, p: V(0, 1.2, this.headBase.z) }).clone()
    if (L.pattern !== 'himalayan') earCol.multiplyScalar(0.88)
    const earMat = new THREE.MeshStandardMaterial({ color: earCol, roughness: 0.85 })
    const inner = new THREE.MeshStandardMaterial({
      color: skinFor('inner'), roughness: 0.7, emissive: skinFor('inner'), emissiveIntensity: 0.18,
    })
    for (const s of sides) {
      const ear = new THREE.Group()
      const er = P.earR * L.ears
      let droop = 1.6
      if (P.ear === 'petal') {
        // пелюстка, що звисає вбік
        ear.add(at(ball(earMat, er, 1, 0.78, 0.2), s * 0.1, -0.03, 0))
        ear.add(at(ball(inner, er * 0.72, 1, 0.7, 0.12), s * 0.1, -0.03, 0.025))
        ear.position.copy(onHead(s * 0.75, 0.62, -0.15, 0.9))
        ear.rotation.y = s * 0.5
        ear.userData.baseZ = -s * 0.55
      } else if (P.ear === 'cup') {
        // кругле тонке вушко-чашечка
        ear.add(ball(earMat, er, 1, 1.08, 0.3))
        ear.add(at(ball(inner, er * 0.78, 1, 1.05, 0.2), 0, 0.01, 0.03))
        ear.position.copy(onHead(s * 0.55, 0.8, -0.05, 0.92))
        ear.rotation.y = s * 0.25
        ear.userData.baseZ = -s * 0.25
      } else if (P.ear === 'round') {
        // великі круглі вуха шиншили, майже прозорі
        ear.add(at(ball(earMat, er, 1, 1.12, 0.16), 0, er * 0.85, 0))
        ear.add(at(ball(inner, er * 0.82, 1, 1.08, 0.1), 0, er * 0.85, 0.02))
        ear.position.copy(onHead(s * 0.5, 0.82, -0.2, 0.9))
        ear.rotation.set(-0.15, s * 0.35, 0)
        ear.userData.baseZ = -s * 0.3
      } else {
        // довгі кролячі вуха: стоять або (у вислоухих) звисають по боках
        const lop = !!L.lop
        const el = lop ? er * 1.15 : er, ew = lop ? 1.6 : 1.15
        ear.add(at(ball(earMat, 0.1, ew, el / 0.1, 0.32), 0, el * 0.92, 0))
        ear.add(at(ball(inner, 0.07, ew, (el * 0.85) / 0.07, 0.2), 0, el * 0.95, 0.022))
        ear.position.copy(onHead(s * 0.35, 0.86, -0.3, 0.92))
        ear.rotation.set(lop ? 0.1 : -0.3, s * (lop ? -0.2 : 0.25), 0)
        ear.userData.baseZ = -s * (lop ? 2.55 : 0.12)
        droop = lop ? 1 : 4
      }
      ear.userData.droop = droop
      this.ears.push(ear)
      this.head.add(ear)
    }

    // ---- вуса
    const lightCoat = new THREE.Color(L.main).getHSL({ h: 0, s: 0, l: 0 }).l > 0.55
    const whiskerMat = new THREE.LineBasicMaterial({
      color: lightCoat ? 0x4a3f3a : 0xf3ece4, transparent: true, opacity: 0.75,
    })
    for (const s of sides) {
      const root = onHead(s * 0.3, P.whiskerY, 0.95, 0.98)
      const pts: number[] = []
      for (let k = 0; k < 5; k++) {
        const wl = (0.36 + k * 0.03) * L.whiskers * P.whiskerLen
        const up = 0.18 - k * 0.09
        const d = V(s * 0.95, up, 0.35 - k * 0.06).normalize()
        const mid = d.clone().multiplyScalar(wl * 0.5)
        const end = mid.clone().add(V(d.x, d.y - 0.25, d.z - 0.15).normalize().multiplyScalar(wl * 0.5))
        pts.push(0, 0, 0, mid.x, mid.y, mid.z, mid.x, mid.y, mid.z, end.x, end.y, end.z)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
      const w = new THREE.LineSegments(g, whiskerMat)
      w.position.copy(root)
      this.whiskers.push(w)
      this.head.add(w)
    }

    this.head.position.copy(this.headBase)
    this.body.add(this.head)

    // ---- лапки
    const pad = new THREE.MeshStandardMaterial({ color: skinFor('pad'), roughness: 0.6 })
    for (const [x, z] of [[-0.29, 0.42], [0.29, 0.42], [-0.32, -0.38], [0.32, -0.38]]) {
      const front = z > 0
      const leg = new THREE.Group()
      const legCol = paint('leg', { u: front ? 0.8 : -0.8, v: -0.6, x: Math.sign(x), p: V(x, 0.3, z) })
      leg.add(at(ball(mat(legCol.multiplyScalar(0.85).getHex(), 0.95), P.legR, 1, 1.1, 1.1), 0, 0.01, 0))
      const footLen = front ? P.foot[0] : P.foot[1]
      leg.add(at(ball(pad, P.padR, 1.05, 0.45, footLen), 0, -0.19, 0.07))
      for (let k = 0; k < (front ? 4 : 3); k++) {
        const n = front ? 4 : 3
        const ox = (k - (n - 1) / 2) * 0.042
        leg.add(at(ball(pad, 0.024), ox, -0.2, 0.07 + 0.08 * footLen - Math.abs(ox) * 0.4))
      }
      leg.position.set(x * P.legX * (1 + (L.chub - 1) * 0.6), 0.24, z * P.legZ)
      leg.userData.base = leg.position.clone()
      if (front) {
        // боксерська рукавичка — лише для спарингу
        const glove = new THREE.Group()
        glove.add(
          ball(new THREE.MeshPhysicalMaterial({ color: 0xe03131, roughness: 0.3, clearcoat: 0.8 }), 0.17, 1, 0.95, 1.15),
          at(cyl(0xffffff, 0.1, 0.11, 0.1), 0, 0.05, -0.1).rotateX(Math.PI / 2.5),
        )
        glove.position.set(0, -0.14, 0.12)
        glove.visible = false
        this.gloves.push(glove)
        leg.add(glove)
      }
      this.legs.push(leg)
      this.whole.add(leg)
    }

    // ---- бруд на шерсті: точки на спині й боках
    const mud = mat(0x5b4327, 1)
    const bp = bodyGeo.attributes.position as THREE.BufferAttribute
    const bn = bodyGeo.attributes.normal as THREE.BufferAttribute
    const cands: number[] = []
    for (let i = 0; i < bp.count; i += 7) if (bn.getY(i) > 0.15 && bn.getY(i) < 0.95) cands.push(i)
    for (let k = 0; k < 9; k++) {
      const i = cands[Math.floor(((k * 0.618 + 0.13) % 1) * cands.length)]
      const sp = ball(mud, 0.08, 1.2, 0.6, 1.3)
      sp.position.set(
        bp.getX(i) + bn.getX(i) * furLen, bp.getY(i) + cy + bn.getY(i) * furLen, bp.getZ(i) + bn.getZ(i) * furLen,
      )
      sp.lookAt(sp.position.clone().add(V(bn.getX(i), bn.getY(i), bn.getZ(i))))
      this.specks.push(sp)
      this.body.add(sp)
    }

    this.whole.add(this.body)
    this.root.add(this.whole)
    this.root.rotation.order = 'YXZ'

    // висота спинки: на скільки підняти, коли лежить догори лапками
    this.topY = new THREE.Box3().setFromObject(this.whole).max.y / (this.root.scale.y || 1)

    this.hitbox = new THREE.Mesh(
      new THREE.SphereGeometry(P.hit, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    this.hitbox.position.set(0, 0.7, 0.25)
    this.root.add(this.hitbox)

    this.bubbleY = P.bubbleY
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }))
    this.bubble.scale.set(0.8, 0.8, 1)
    this.bubble.position.set(0, this.bubbleY, 0.3)
    this.bubble.renderOrder = 100
    this.root.add(this.bubble)
    this.baseScale = P.scale * L.size
    this.root.scale.setScalar(this.baseScale)

    const starTex = starTexture()
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, transparent: true, depthWrite: false }))
      s.visible = false
      s.renderOrder = 100
      this.root.add(s)
      this.stars.push({ s, v: new THREE.Vector3(), life: 0 })
    }
  }

  /** 0 — новонароджений: крихітний, з великою головою; 1 — дорослий */
  setGrowth(g: number) {
    this.root.scale.setScalar(this.baseScale * (0.4 + 0.6 * g))
    this.head.scale.setScalar(1 + 0.4 * (1 - g))
  }

  /** білі зірочки розлітаються від голови, як у мультиках */
  private burst() {
    let n = 3
    for (const st of this.stars) {
      if (st.life > 0) continue
      st.life = 0.6 + Math.random() * 0.3
      st.s.position.set((Math.random() - 0.5) * 0.4, this.headBase.y + 0.35, this.headBase.z + 0.2)
      st.v.set((Math.random() - 0.5) * 3, 2 + Math.random() * 1.5, (Math.random() - 0.3) * 2)
      st.s.visible = true
      if (--n === 0) break
    }
  }

  private updateStars(dt: number) {
    for (const st of this.stars) {
      if (st.life <= 0) continue
      st.life -= dt
      st.v.y -= 6 * dt
      st.s.position.addScaledVector(st.v, dt)
      const k = Math.max(0, st.life)
      st.s.scale.setScalar(0.3 + k * 0.35)
      st.s.material.opacity = Math.min(1, k * 2.5)
      st.s.material.rotation += dt * 6
      if (st.life <= 0) st.s.visible = false
    }
  }

  /** звільняє відеопам'ять (геометрії, матеріали, текстури) */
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

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const x of mats) {
        ;(x as THREE.MeshStandardMaterial).alphaMap?.dispose()
        ;(x as THREE.SpriteMaterial).map?.dispose()
        x.dispose()
      }
    })
  }

  private lastAction = ''
  private flashT = 0

  private setBubble(icon: string) {
    if (icon === this.bubbleIcon) return
    this.bubbleIcon = icon
    paintBubble(this.bubble, icon)
  }

  animate(dt: number, st: AnimState) {
    const moving = st.speed > 0.1
    this.phase += dt * (moving ? 5 + st.speed * 3.5 : 2)
    const p = this.phase
    const b = this.body
    b.position.set(0, 0, 0)
    b.rotation.set(0, 0, 0)
    b.scale.set(1, 1, 1)
    this.whole.position.y = 0
    this.whole.rotation.set(0, 0, 0)
    this.head.position.copy(this.headBase)
    this.head.rotation.set(0, 0, 0)

    this.legs.forEach((leg, i) => {
      leg.position.copy(leg.userData.base as THREE.Vector3)
      leg.rotation.x = moving ? Math.sin(p + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.8 : 0
    })

    if (moving) {
      b.position.y = Math.abs(Math.sin(p)) * 0.08
    } else {
      const breath = Math.sin(p * (st.action === 'sleep' ? 0.8 : 1.6)) * 0.025
      b.scale.set(1 + breath, 1 + breath, 1)
    }

    switch (st.action) {
      case 'sleep':
        b.position.y = -0.1
        this.head.position.y -= 0.17
        this.head.rotation.x = 0.35
        break
      case 'eat':
      case 'drink':
      case 'chew':
        this.head.rotation.x = 0.4 + Math.sin(st.t * 14) * 0.12
        this.head.position.y -= 0.12
        break
      case 'eatHand':
      case 'beg':
        b.rotation.x = -0.5
        b.position.y = 0.3
        this.head.rotation.x = st.action === 'eatHand' ? Math.sin(st.t * 14) * 0.15 : -0.1
        break
      case 'groom':
        b.rotation.x = -0.3
        b.position.y = 0.15
        this.head.rotation.x = 0.35 + Math.sin(st.t * 10) * 0.2
        this.head.rotation.z = Math.sin(st.t * 5) * 0.2
        break
      case 'poop':
        b.rotation.x = -0.2
        b.scale.set(1.08, 0.82 + Math.sin(st.t * 18) * 0.03, 1.02)
        break
      case 'petted':
        b.scale.set(1.08, 0.9, 1.04)
        this.head.rotation.z = Math.sin(st.t * 3) * 0.15
        break
      case 'idle':
        this.head.rotation.y = Math.sin(st.t * 1.1) * 0.5
        break
      case 'scale': {
        // дереться по ґратах: тіло стовпчиком, передні лапки по черзі чіпляються вище
        b.rotation.x = -1.35
        b.position.y = 0.45
        this.legs.forEach((leg, i) => {
          const base = leg.userData.base as THREE.Vector3
          const reach = Math.sin(st.t * 9 + i * Math.PI)
          if (i < 2) {
            leg.position.set(base.x * 0.9, 1.15 + reach * 0.12, base.z + 0.2)
            leg.rotation.x = -1.9 + reach * 0.2
          } else leg.rotation.x = 0.5 + Math.max(0, reach) * 0.4
        })
        this.head.rotation.x = -0.35
        break
      }
      case 'flop': {
        // падіння зі стінки: тіло відхилене назад, лапки розкидані; на землі плавно перекидається на спинку
        // з низу приземляється на лапки — без перекидання
        const roll = st.flip ? st.roll ?? 1 : 0
        this.whole.rotation.x = st.flip ? -0.6 * (1 - roll) : st.air ? -0.2 : 0
        this.whole.rotation.z = Math.PI * roll
        this.whole.position.y = this.topY * Math.sin(roll * Math.PI / 2)
        // у повітрі лапки розкидані, на землі — дриґаються
        this.legs.forEach((leg, i) => {
          leg.rotation.x = st.air ? 0.9 * Math.sin(st.t * 14 + i * 1.3) - 0.3 : Math.sin(st.t * 16 + i * 1.7) * 0.7
        })
        // отетеріла: голова відвернута назад і звисає, хитається з боку на боку
        const k = st.flip ? Math.max(0.4, roll) : 0
        this.head.rotation.y = Math.PI * 0.75 * k + Math.sin(st.t * 5) * 0.2 * k
        this.head.rotation.x = 0.5 * k + Math.sin(st.t * 11) * 0.25 * k
        this.head.rotation.z = Math.sin(st.t * 7) * 0.35 * k
        break
      }
      case 'rollover': {
        // перевертається назад на лапки
        const k = 1 - Math.min(1, st.actT / 0.5)
        this.whole.rotation.x = 0
        this.whole.rotation.z = -Math.PI * k
        this.whole.position.y = this.topY * Math.sin(k * Math.PI / 2)
        this.head.rotation.y = Math.PI * 0.75 * k + Math.sin(st.t * 5) * 0.2 * k
        this.head.rotation.x = 0.5 * k + Math.sin(st.t * 11) * 0.25 * k
        this.head.rotation.z = Math.sin(st.t * 7) * 0.35 * k
        break
      }
      case 'itch': {
        // чухається задньою лапкою: тулуб трохи збоку, лапка ритмічно скребе бочок
        b.rotation.z = 0.12
        this.head.rotation.z = 0.3
        this.legs[3].rotation.x = -0.4 + Math.sin(st.t * 22) * 0.9
        break
      }
      case 'rearLick': {
        // вигнувшись, вилизує зад: голова низько й відвернута назад
        b.rotation.y = 1.0
        b.rotation.z = 0.2
        this.head.rotation.x = 0.9 + Math.sin(st.t * 14) * 0.2
        this.head.rotation.y = 2.4
        break
      }
      case 'stretch': {
        // потягується: передні лапки далеко вперед, зад піднятий, голова вниз
        const k = Math.min(1, st.actT / 0.6)
        b.rotation.x = 0.35 * k
        this.legs[0].rotation.x = this.legs[1].rotation.x = -1.2 * k
        this.head.rotation.x = 0.5 * k
        break
      }
      case 'lieSide': {
        // лежить на боці, розслаблено; лапки іноді ворушаться
        this.whole.rotation.z = Math.PI / 2
        this.whole.position.y = this.topY * 0.5
        this.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(st.t * 1.5 + i) * 0.15 })
        break
      }
      case 'roll': {
        // перекидається через бік на повний круг
        const k = Math.min(1, st.actT / 1.2)
        this.whole.rotation.z = k * Math.PI * 2
        this.whole.position.y = this.topY * 0.5
        break
      }
      case 'somersault': {
        // кувырок уперед на повний оберт
        const k = Math.min(1, st.actT / 1.0)
        this.whole.rotation.x = k * Math.PI * 2
        this.whole.position.y = this.topY * 0.5
        break
      }
      case 'dig': {
        // ніс у підстилку, лапки по черзі загрібають
        this.head.rotation.x = 0.7
        this.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(st.t * 9 + i * Math.PI) * 0.9 })
        break
      }
      case 'dustbath': {
        // качається в піску: тулуб перекочується з боку на бік, лапки загрібають
        b.position.y = -0.06
        b.rotation.z = Math.sin(st.t * 4) * 0.7
        this.head.rotation.x = 0.25
        this.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(st.t * 6 + i * 1.3) * 0.5 })
        break
      }
      case 'hop': {
        // скік: задні лапки відштовхуються в польоті
        const air = Math.abs(Math.sin((st.actT / 0.5) * Math.PI))
        this.legs[2].rotation.x = this.legs[3].rotation.x = -air * 0.9
        b.rotation.x = -air * 0.12
        break
      }
      case 'gnaw': {
        // стоїть на задніх лапках, тримається за ґрати й гризе, мотаючи головою
        b.rotation.x = -0.85
        b.position.y = 0.38
        this.legs.forEach((leg, i) => {
          if (i > 1) return
          const base = leg.userData.base as THREE.Vector3
          leg.position.set(base.x * 0.9, 1.0, base.z + 0.12)
          leg.rotation.x = -1.6 + Math.sin(st.t * 6 + i * Math.PI) * 0.08
        })
        this.head.rotation.x = 0.2 + Math.sin(st.t * 16) * 0.12
        this.head.rotation.y = Math.sin(st.t * 3) * 0.25
        break
      }
    }

    // зустрічі
    const sparring = st.action === 'spar'
    this.gloves.forEach((g) => (g.visible = sparring))
    if (sparring) {
      // стійка на задніх лапках, рукавички біля грудей, по черзі — джеб
      const hop = Math.abs(Math.sin(st.t * 9)) * 0.08
      b.rotation.x = -0.75
      b.position.y = 0.4 + hop
      this.legs.forEach((leg, i) => {
        if (i > 1) return
        const base = leg.userData.base as THREE.Vector3
        const jab = Math.max(0, Math.sin(st.t * 11 + i * Math.PI))
        leg.position.set(base.x * 0.8, 0.95 + hop, base.z + 0.05 + jab * 0.35)
        leg.rotation.x = -1.5 + jab * 0.2
      })
      this.nextHit -= dt
      if (this.nextHit <= 0) {
        this.nextHit = 0.35 + Math.random() * 0.3
        this.burst()
      }
    } else if (st.action === 'cuddle') {
      b.scale.set(1.06, 0.92, 1.03)
      this.head.rotation.z = Math.sin(st.t * 1.4) * 0.12
      this.head.rotation.x = 0.15
    } else if (st.action === 'lick') {
      // друг вилизує друга: голівка тягнеться то вперед, то вниз
      b.rotation.x = -0.12
      this.head.rotation.x = 0.45 + Math.sin(st.t * 12) * 0.22
      this.head.rotation.y = Math.sin(st.t * 2) * 0.3
    }
    this.updateStars(dt)

    const q = Math.min(1, st.actT / 1.6)
    switch (st.action) {
      case 'held':
        b.rotation.x = -0.15
        b.scale.set(0.95, 1.08, 1)
        this.legs.forEach((leg, i) => (leg.rotation.x = 0.5 + Math.sin(st.t * 4 + i) * 0.25))
        break
      case 'bath':
        b.rotation.z = Math.sin(st.t * 13) * 0.14
        b.position.y = -0.08
        break
      case 'stand': {
        const up = Math.min(1, Math.sin(q * Math.PI) * 2.2)
        b.rotation.x = -0.95 * up
        b.position.y = 0.55 * up
        break
      }
      case 'spin':
        this.whole.rotation.y = THREE.MathUtils.smoothstep(q, 0, 1) * Math.PI * 4
        break
      case 'jump':
        this.whole.position.y = Math.sin(q * Math.PI) * 1.5
        b.rotation.x = Math.sin(q * Math.PI * 2) * -0.35
        break
      case 'confused':
        this.head.rotation.z = Math.sin(q * Math.PI) * 0.6
        break
    }
    const dirty = Math.ceil(((60 - st.fur) / 60) * this.specks.length)
    this.specks.forEach((sp, i) => (sp.visible = i < dirty))

    const e = st.emotion
    if (e === 'happy' && st.action === 'idle') {
      const jump = Math.sin(st.t * 6)
      if (Math.sin(st.t * 1.3) > 0.6) this.whole.position.y = Math.max(0, jump) * 0.55
    }
    if (e === 'scared') b.position.x = Math.sin(st.t * 45) * 0.035
    if (e === 'sick') b.rotation.z = Math.sin(st.t * 1.5) * 0.08

    const happyFace = e === 'loved' || st.action === 'petted'
    const closed = st.action === 'sleep'
    const blink = st.t % 3.7 < 0.12
    const open = closed || blink ? 0.08 : e === 'scared' ? 1.35 : e === 'sick' || e === 'tired' ? 0.45 : 1
    this.eyes.forEach((eye) => {
      eye.visible = !happyFace
      eye.scale.set(e === 'scared' ? 1.25 : 1, open, 1)
    })
    this.happyEyes.forEach((a) => (a.visible = happyFace))

    const droop = e === 'scared' || e === 'sick' || e === 'bored' || closed ? 1.6 : 1
    this.ears.forEach((ear) => (ear.rotation.z = (ear.userData.baseZ as number) * (droop > 1 ? ear.userData.droop as number : 1)))
    // вуса ворушаться, коли тваринка принюхується
    const sniff = closed ? 0 : Math.max(0, Math.sin(st.t * 1.7)) * Math.sin(st.t * 28) * 0.07
    this.whiskers.forEach((w, i) => (w.rotation.y = (i ? -1 : 1) * sniff))

    const belly = st.belly ?? 0
    this.torso.scale.set(1 + 0.24 * belly, 1 + 0.1 * belly, 1 + 0.06 * belly)

    // значок — лише коли щось не так або щойно щось сталося; спокійна й щаслива тваринка — без значка
    const social = st.action === 'cuddle' ? '💕' : sparring ? '😤' : st.action === 'gnaw' ? '🦷' : null
    if (st.action !== this.lastAction) {
      // щойно щось сталося (поїла, погладили, погралася) — настрій видно кілька секунд
      if (DEEDS.has(this.lastAction) && GOOD.has(e)) this.flashT = 2.5
      this.lastAction = st.action
    }
    this.flashT = Math.max(0, this.flashT - dt)
    // спить — 😴 видно весь час, щоб не будити й не гадати, чому лежить
    const show = social !== null || ALERT.has(e) || e === 'loved' || e === 'sleeping' || this.flashT > 0
    this.setBubble(social ?? EMOTIONS[e].icon)
    this.bubble.visible = st.action !== 'mate' && show
    this.bubble.position.y = this.bubbleY + Math.sin(st.t * 2) * 0.07
    if (this.tail) this.tail.rotation.z = Math.sin(st.t * 1.3) * 0.12 + (moving ? Math.sin(p * 0.5) * 0.15 : 0)
  }
}

/** розетки абісінської шерсті: шерсть розходиться віялом від кількох центрів */
function makeSwirl(seed: number) {
  const r = (k: number) => ((Math.sin(seed * 0.0001 + k * 12.9898) * 43758.5453) % 1 + 1) % 1
  const centers = Array.from({ length: 9 }, (_, k) => new THREE.Vector3(
    (r(k) - 0.5) * 1.1, 0.75 + r(k + 20) * 0.5, (r(k + 40) - 0.5) * 2.2,
  ))
  const nearest = (p: THREE.Vector3) => {
    let best = centers[0], bd = Infinity
    for (const c of centers) {
      const d = c.distanceToSquared(p)
      if (d < bd) { bd = d; best = c }
    }
    return { c: best, d: Math.sqrt(bd) }
  }
  return {
    /** довша шерсть на межах розеток — там утворюються гребені */
    len(p: THREE.Vector3) {
      return Math.min(1, nearest(p).d * 2.2) - 0.15
    },
    /** p — у просторі тіла */
    dir(p: THREE.Vector3, out: THREE.Vector3) {
      const { c } = nearest(p)
      out.copy(p).sub(c).normalize().multiplyScalar(0.55)
    },
  }
}

let starTex: THREE.Texture | null = null

function starTexture() {
  if (starTex) return starTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  g.translate(32, 32)
  g.shadowColor = 'rgba(255,255,255,0.9)'
  g.shadowBlur = 10
  g.fillStyle = '#ffffff'
  g.strokeStyle = '#ffd43b'
  g.lineWidth = 2
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 26
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  g.closePath()
  g.fill()
  g.stroke()
  starTex = new THREE.CanvasTexture(c)
  starTex.colorSpace = THREE.SRGBColorSpace
  return starTex
}

/** значок над тваринкою: емодзі в білому кружечку */
export function paintBubble(bubble: THREE.Sprite, icon: string) {
  {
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
    const m = bubble.material
    m.map?.dispose()
    m.map = new THREE.CanvasTexture(c)
    m.map.colorSpace = THREE.SRGBColorSpace
    m.needsUpdate = true
  }
}
