// Хвилястий папужка. Анатомія: стрункий тулуб-крапля з шиєю (одна обточена форма), кругла голова з
// «маскою» й смугастим тім'ям, складені крила-листки зі «лускою» пір'я, віяло довгих хвостових пір'їн,
// короткі лапки з двома пальцями вперед і двома назад. Набір методів — як у PetModel
import * as THREE from 'three'
import type { Look } from '../look'
import type { Sex } from '../state'
import { EMOTIONS } from '../sim'
import { ALERT, DEEDS, GOOD, paintBubble, type AnimState } from './petModel'
import { at, ball, cyl, mat, merged } from './prims'

const sides = [-1, 1] as const
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
const mix = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex()

function canvasTex(draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, W = 256, H = 256) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  draw(c.getContext('2d')!, W, H)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** нахил тулуба: верх (груди, шия) — уперед; сидить майже вертикально, як на жердинці */
const LEAN = 0.38
/** хвіст іде вниз і назад — продовжує лінію спини */
const TAIL = 0.28

/** профіль тулуба від клоаки (0) до шиї: найширший — груди; далі звужується в шию під голову */
const BODY_PROFILE: [number, number][] = [
  [0.03, 0], [0.09, 0.05], [0.175, 0.12], [0.24, 0.22], [0.275, 0.33], [0.285, 0.42], [0.27, 0.52],
  [0.235, 0.61], [0.19, 0.69], [0.16, 0.76], [0.15, 0.8],
]

/** тулуб: основний колір; на загривку — смужки (продовження тім'я); у строкатих — світлі плями.
 * UV токарної форми: u — довкола (0 — груди, 0.5 — спина), v — знизу вгору */
function bodyTexture(main: number, light: number, dark: number, pied: boolean, seed: number) {
  return canvasTex((g, W, H) => {
    g.fillStyle = hex(main)
    g.fillRect(0, 0, W, H)
    // загривок і верх спини смугасті
    g.strokeStyle = hex(dark)
    g.lineCap = 'round'
    for (let k = 0; k < 7; k++) {
      const y = 4 + k * 7
      g.globalAlpha = 0.85 * (1 - k / 8)
      g.lineWidth = 2.4
      g.beginPath()
      for (let x = W * 0.3; x <= W * 0.7; x += 3) {
        const edge = Math.min(x - W * 0.3, W * 0.7 - x) / (W * 0.08)
        if (edge < 0) continue
        g.lineTo(x, y + Math.sin(x * 0.35) * 1.6 + (1 - Math.min(1, edge)) * 4)
      }
      g.stroke()
    }
    g.globalAlpha = 1
    if (pied) {
      g.fillStyle = hex(light)
      let s = seed
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
      for (let k = 0; k < 5; k++) {
        g.beginPath()
        g.ellipse(r() * W, H * 0.35 + r() * H * 0.55, 18 + r() * 26, 12 + r() * 20, r() * 3, 0, Math.PI * 2)
        g.fill()
      }
    }
  })
}

/** голова — сфера, повернута полюсами вбік (до щік, під цятки й очі): тоді меридіани йдуть поперек тім'я,
 * як справжні смужки. u: 0 — під дзьобом, 0.25 — обличчя, 0.5 — маківка, 0.75 — потилиця */
function headTexture(light: number, dark: number, main: number) {
  return canvasTex((g, W, H) => {
    g.fillStyle = hex(light)
    g.fillRect(0, 0, W, H)
    // потилиця й шия ззаду переходять у колір тулуба
    const grad = g.createLinearGradient(W * 0.78, 0, W * 0.98, 0)
    grad.addColorStop(0, hex(light))
    grad.addColorStop(1, hex(main))
    g.fillStyle = grad
    g.fillRect(W * 0.78, 0, W * 0.22, H)
    g.fillStyle = hex(main)
    g.fillRect(W * 0.97, 0, W * 0.03, H)
    // смужки: від лоба (тонкі, рідкі) до потилиці (густі й темні); біля полюсів (боки голови) — гаснуть
    g.strokeStyle = hex(dark)
    g.lineCap = 'round'
    for (let x = W * 0.43; x < W * 0.93; x += W * 0.024) {
      const k = (x - W * 0.43) / (W * 0.5)
      g.lineWidth = 1.2 + k * 2.2
      g.globalAlpha = Math.min(1, 0.35 + k * 1.2)
      g.beginPath()
      for (let y = H * 0.16; y <= H * 0.84; y += 3) {
        const fade = Math.min(y - H * 0.16, H * 0.84 - y) / (H * 0.12)
        if (fade < 1 && (y * 7 + x) % 11 > fade * 11) continue
        g.lineTo(x + Math.sin(y * 0.14 + x) * 2.2, y)
      }
      g.stroke()
    }
    g.globalAlpha = 1
  }, 256, 128)
}

/** складене крило: ряди пір'їн — темні серединки зі світлою облямівкою («луска»), а махові
 * на кінчику — довгі й темні. Канва: верх — плече, низ — кінчик крила */
function wingTexture(light: number, dark: number, main: number) {
  return canvasTex((g, W, H) => {
    g.fillStyle = hex(light)
    g.fillRect(0, 0, W, H)
    g.fillStyle = hex(dark)
    // покривні пір'їни: дрібні вгорі, більші донизу
    let y = 6, row = 0
    while (y < H * 0.62) {
      const s = 13 + (y / H) * 26
      for (let x = -s + (row % 2) * s * 0.5; x < W + s; x += s) {
        g.beginPath()
        g.ellipse(x, y, s * 0.36, s * 0.42, 0, 0, Math.PI * 2)
        g.fill()
      }
      y += s * 0.62
      row++
    }
    // махові: довгі пір'їни з тонкими світлими краями
    const top = H * 0.6
    g.fillStyle = hex(mix(dark, main, 0.15))
    g.fillRect(0, top, W, H - top)
    g.strokeStyle = hex(mix(light, dark, 0.35))
    g.lineWidth = 2
    for (let x = 6; x < W; x += 16) {
      g.beginPath()
      g.moveTo(x, top)
      g.lineTo(x + 4, H)
      g.stroke()
    }
  })
}

/** листок: сфера, витягнута вздовж y і звужена до кінчика (низ) — крило чи пір'їна хвоста.
 * len — довжина, wid — ширина, th — товщина; widest — де найширша (0 — верх, 1 — низ) */
function leafGeo(len: number, wid: number, th: number, widest = 0.35, sweep = 0) {
  const g = new THREE.SphereGeometry(1, 16, 20)
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    const t = (1 - y) / 2
    const f = t < widest ? 0.72 + 0.28 * Math.sin((t / widest) * Math.PI / 2) : 1 - ((t - widest) / (1 - widest)) ** 1.5 * 0.94
    p.setX(i, p.getX(i) * f)
    // кінчик трохи загнутий назад — щоб крило лягало по спинці
    p.setZ(i, p.getZ(i) * f - sweep * t * t)
  }
  g.scale(th / 2, len / 2, wid / 2)
  g.computeVertexNormals()
  return g
}

export class BirdModel {
  root = new THREE.Group()
  hitbox: THREE.Mesh
  /** усе тіло: підстрибує й нахиляється цілим */
  private whole = new THREE.Group()
  /** тулуб із крилами й хвостом — під нахилом LEAN */
  private torso = new THREE.Group()
  private torsoMesh: THREE.Mesh
  private head = new THREE.Group()
  private headBase = new THREE.Vector3()
  private tmp = new THREE.Vector3()
  private wings: THREE.Group[] = []
  private legs: THREE.Group[] = []
  private eyes: THREE.Object3D[] = []
  private jaw: THREE.Object3D
  private tail = new THREE.Group()
  private bubble: THREE.Sprite
  private bubbleIcon = ''
  private baseScale: number
  private phase = 0
  private yaw = 0
  private yawGoal = 0
  private yawT = 0
  private lastAction = ''
  private flashT = 0

  constructor(look: Look, sex: Sex = 'm') {
    const seed = Math.floor(look.noise * 1e6) || 7
    const main = look.main, light = look.light, dark = look.second
    const ruby = look.eye !== 'black'
    const pied = look.pattern === 'spot'

    // ── тулуб: токарна крапля, від клоаки до шиї ──
    const profile = BODY_PROFILE.map(([r, y]) => new THREE.Vector2(r, y))
    const bodyGeo = new THREE.LatheGeometry(profile, 28)
    bodyGeo.scale(0.9, 1, 1)
    this.torsoMesh = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({
      map: bodyTexture(main, light, dark, pied, seed), roughness: 0.78,
    }))
    this.torsoMesh.castShadow = true
    this.torso.add(this.torsoMesh)
    this.torso.position.set(0, 0.13, -0.06)
    this.torso.rotation.x = LEAN

    // ── крила: складені на спинці, кінчики сходяться над хвостом ──
    const wingMat = new THREE.MeshStandardMaterial({ map: wingTexture(pied ? mix(light, main, 0.2) : light, dark, main), roughness: 0.8 })
    const wingGeo = leafGeo(0.74, 0.42, 0.07, 0.32, 0.12)
    for (const s of sides) {
      const pivot = new THREE.Group()
      pivot.position.set(s * 0.1, 0.6, -0.12)
      const w = new THREE.Mesh(wingGeo, wingMat)
      w.position.set(s * 0.02, -0.3, -0.155)
      // лежить на спинці: площина крила — дотична до тулуба, кінчик — до середини над хвостом
      w.rotation.set(0.14, s * 1.05, -s * 0.1)
      w.castShadow = true
      pivot.add(w)
      pivot.userData.side = s
      this.wings.push(pivot)
      this.torso.add(pivot)
    }

    // ── хвіст: віяло з довгих пір'їн, середні — найдовші ──
    const tailCol = ruby ? mix(light, main, 0.4) : mix(0x22407e, main, 0.25)
    const tailMat = mat(tailCol, 0.65)
    const tailEdge = mat(mix(tailCol, 0x0d1a33, ruby ? 0.1 : 0.4), 0.65)
    for (const [x, len, fan, m] of [[0, 0.85, 0, tailMat], [0.04, 0.62, 0.05, tailEdge], [0.07, 0.46, 0.1, tailEdge]] as const) {
      for (const s of x ? sides : [0]) {
        const f = new THREE.Mesh(leafGeo(len, 0.11, 0.025, 0.25), m)
        f.rotation.y = Math.PI / 2
        const holder = new THREE.Group()
        holder.rotation.z = s * fan
        holder.position.x = s * x
        holder.add(at(f, 0, -len / 2, 0))
        f.castShadow = true
        this.tail.add(holder)
      }
    }
    this.tail.position.set(0, 0.07, -0.13)
    this.tail.rotation.x = TAIL
    this.torso.add(this.tail)

    // ── голова: на шиї, трохи попереду ──
    this.neckAt(this.headBase)

    const R = 0.21
    const skullGeo = new THREE.SphereGeometry(R, 32, 20).rotateZ(Math.PI / 2)
    const skull = new THREE.Mesh(skullGeo, new THREE.MeshStandardMaterial({ map: headTexture(light, dark, main), roughness: 0.8 }))
    skull.scale.set(0.92, 1, 1.02)
    skull.castShadow = true
    this.head.add(skull)
    /** точка на поверхні голови в напрямку (x, y, z) */
    const on = (x: number, y: number, z: number, k = 1) => new THREE.Vector3(x * 0.92, y, z * 1.02).normalize().multiplyScalar(R * k)
    const stick = (o: THREE.Object3D, p: THREE.Vector3) => {
      o.position.copy(p)
      o.lookAt(p.clone().multiplyScalar(2))
      this.head.add(o)
      return o
    }

    // пухкі щічки маски під дзьобом — дзьоб ніби тоне в пір'ї
    const maskMat = mat(light, 0.85)
    for (const s of sides) this.head.add(at(ball(maskMat, 0.075, 1, 0.8, 0.85), s * 0.05, -0.085, 0.12))
    // фіолетові плямки на щоках (у світлих — блідіші)
    const cheekMat = mat(ruby ? mix(light, 0xb8a9e0, 0.45) : 0x5b3fc4, 0.55)
    for (const s of sides) stick(ball(cheekMat, 0.048, 1, 1.25, 0.35), on(s * 0.78, -0.48, 0.45, 0.99))
    // «намисто»: чорні цятки на горлі
    const dotMat = mat(ruby ? mix(light, 0x8a8a8a, 0.35) : 0x121214, 0.6)
    for (const [x, r] of [[-0.42, 0.024], [-0.2, 0.02], [0.2, 0.02], [0.42, 0.024]] as const) stick(ball(dotMat, r, 1, 1, 0.4), on(x, -0.78, 0.5, 1.0))

    // дзьоб: гачок униз, наполовину в пір'ї; знизу — коротка нижня щелепа
    const beakMat = mat(0xe8bf7e, 0.4)
    // верхня щелепа — гачок: дуга з кульок, що тоншають від основи (під восковицею) вперед і вниз,
    // а кінчик загинається трохи назад, до горла
    const beak = new THREE.Group()
    const arc: THREE.Mesh[] = []
    const N = 22, rc = 0.046
    for (let k = 0; k <= N; k++) {
      const f = k / N, a = f * 2.2
      const r = 0.039 * (1 - f) ** 0.8 + 0.006 * f
      arc.push(at(ball(beakMat, r, 0.85, 1, 1), 0, rc * Math.cos(a) - rc, rc * Math.sin(a)))
    }
    beak.add(merged(arc, beakMat))
    beak.position.set(0, -0.01, R * 0.9)
    this.head.add(beak)
    this.jaw = at(ball(mat(0xd9ad6c, 0.5), 0.026, 1.1, 0.6, 1), 0, -0.085, R * 0.86)
    this.head.add(this.jaw)
    // восковиця: у хлопчика — синя, у дівчинки — коричнева (у лютино-хлопчика — рожева)
    const cere = mat(sex === 'm' ? (ruby ? 0xd99ac0 : 0x3a64d0) : 0xc39a72, 0.45)
    this.head.add(at(ball(cere, 0.044, 1.35, 0.6, 0.75), 0, 0.022, R * 0.93))

    // очі: темні (у лютино й альбіносів — червоні), з білим кільцем райдужки й відблиском
    const eyeMat = mat(ruby ? 0x9a1224 : 0x0b0a0a, 0.2)
    const iris = mat(0xf4efe4, 0.5)
    for (const s of sides) {
      const eye = new THREE.Group()
      eye.add(ball(iris, 0.042, 1, 1, 0.45), at(ball(eyeMat, 0.031, 1, 1, 0.55), 0, 0, 0.012), at(ball(0xffffff, 0.009), 0.01, 0.012, 0.032))
      stick(eye, on(s * 0.8, 0.2, 0.52, 0.97))
      this.eyes.push(eye)
    }
    this.head.position.copy(this.headBase)

    // ── лапки: коротка цівка, два пальці вперед і два назад, пальці загнуті, ніби тримають жердинку ──
    const legMat = mat(0xbf9a9c, 0.6)
    for (const s of sides) {
      const leg = new THREE.Group()
      leg.position.set(s * 0.085, 0.14, 0.05)
      leg.add(at(cyl(legMat, 0.024, 0.022, 0.13), 0, -0.06, 0))
      for (const [dz, dir] of [[1, 1], [-1, -1]] as const) {
        for (const dx of [-0.022, 0.022]) {
          const toe = new THREE.Group()
          toe.position.set(dx, -0.125, 0)
          toe.rotation.y = dx * 4 * dir
          const a = at(cyl(legMat, 0.014, 0.012, 0.07), 0, 0, dz * 0.035)
          a.rotation.x = Math.PI / 2
          const b = at(cyl(0x5c5050, 0.011, 0.004, 0.04), 0, -0.012, dz * 0.075)
          b.rotation.x = Math.PI / 2 + dz * 0.9
          toe.add(a, b)
          leg.add(toe)
        }
      }
      this.legs.push(leg)
      this.whole.add(leg)
    }

    this.whole.add(this.torso, this.head)
    this.root.add(this.whole)

    this.hitbox = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), new THREE.MeshBasicMaterial({ visible: false }))
    this.hitbox.position.set(0, 0.62, 0)
    this.root.add(this.hitbox)

    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }))
    this.bubble.scale.set(0.8, 0.8, 1)
    this.bubble.position.set(0, 1.6, 0)
    this.bubble.renderOrder = 100
    // значок без картинки — білий квадрат: ховаємо, поки animate його не намалює
    this.bubble.visible = false
    this.root.add(this.bubble)

    this.baseScale = 1.25 * look.size
    this.root.scale.setScalar(this.baseScale)
    this.root.rotation.order = 'YXZ'
    this.phase = (seed % 100) / 10
  }

  /** де шия (під голову) за нинішнього нахилу й пухнастості тулуба — голова завжди сидить на шиї */
  private neckAt(out: THREE.Vector3) {
    const T = this.torso, r = T.rotation.x
    const y = 0.86, z = 0.05 * T.scale.z
    return out.set(0, T.position.y + y * Math.cos(r) - z * Math.sin(r), T.position.z + y * Math.sin(r) + z * Math.cos(r))
  }

  /** пташеня: менше, голова більша, хвостик короткий, пір'я пухкіше */
  setGrowth(g: number) {
    this.root.scale.setScalar(this.baseScale * (0.55 + 0.45 * g))
    this.head.scale.setScalar(1 + 0.3 * (1 - g))
    this.tail.scale.setScalar(0.35 + 0.65 * g)
    const fluff = 1 + 0.12 * (1 - g)
    this.torsoMesh.scale.set(fluff, 1, fluff)
  }

  private detail = 0
  setDetail(level: number) {
    if (level === this.detail) return
    this.detail = level
    for (const m of this.fineParts()) m.layers.set(level ? 1 : 0)
  }

  private fine?: THREE.Mesh[]
  private fineParts() {
    if (this.fine) return this.fine
    this.fine = []
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || m === this.hitbox) return
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
      let s = 1
      for (let q: THREE.Object3D | null = m; q && q !== this.root; q = q.parent) s *= Math.max(q.scale.x, q.scale.y, q.scale.z)
      if (m.geometry.boundingSphere!.radius * s < 0.06) this.fine!.push(m)
    })
    return this.fine
  }

  dropFineShadows() {
    for (const m of this.fineParts()) m.castShadow = false
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const x of mats) {
        ;(x as THREE.MeshStandardMaterial).map?.dispose()
        x.dispose()
      }
    })
  }

  private setBubble(icon: string) {
    if (icon === this.bubbleIcon) return
    this.bubbleIcon = icon
    paintBubble(this.bubble, icon)
  }

  animate(dt: number, st: AnimState) {
    const a = st.action
    const moving = st.speed > 0.1
    const flying = a === 'fly' || st.air
    this.phase += dt * (moving ? 9 : 2)
    const p = this.phase, t = st.t
    const W = this.whole, T = this.torso, H = this.head

    W.position.set(0, 0, 0)
    W.rotation.set(0, 0, 0)
    T.rotation.x = LEAN
    T.scale.set(1, 1, 1)
    H.position.copy(this.headBase)
    H.rotation.set(0, 0, 0)
    this.jaw.rotation.x = 0
    this.tail.rotation.set(TAIL, 0, 0)
    this.tail.scale.x = 1
    for (const l of this.legs) { l.visible = true; l.rotation.set(0, 0, 0); l.scale.set(1, 1, 1); l.position.y = 0.14 }
    // крило: out — наскільки розкрите вбік (0 — складене), lift — підняте над спиною
    let out = 0, lift = 0
    let eyesOpen = 1

    // голову повертає ривками — як справжні птахи: дивиться то одним оком, то іншим
    this.yawT -= dt
    if (this.yawT <= 0) {
      this.yawT = 0.5 + Math.random() * 2.2
      this.yawGoal = (Math.random() - 0.5) * 1.5
    }
    this.yaw += (this.yawGoal - this.yaw) * (1 - Math.exp(-dt * 20))

    // дихання — пір'я ледь здіймається
    const breath = 1 + Math.sin(t * 2.6) * 0.018
    T.scale.set(breath, 1, breath)

    if (flying) {
      // летить: тулуб горизонтально, голова дивиться вперед, крила махають, хвіст розкритий, лапки підібрані
      W.rotation.x = 0.95
      W.position.y = 0.25
      H.rotation.x = -0.85
      const beat = Math.sin(t * 30)
      out = 1.25 + beat * 0.85
      lift = 0.3 + beat * 0.25
      this.tail.rotation.x = TAIL + 0.2
      this.tail.scale.x = 1.6
      for (const l of this.legs) { l.rotation.x = -1.3; l.scale.set(1, 0.7, 1) }
    } else if (moving) {
      // по жердинці й дну — дрібними стрибками, кивая головою
      W.position.y = Math.abs(Math.sin(p)) * 0.09
      W.rotation.x = 0.12
      this.legs.forEach((l, i) => (l.rotation.x = Math.sin(p + i * Math.PI) * 0.3))
      H.rotation.x = Math.sin(p * 2) * 0.08
      H.rotation.y = this.yaw * 0.3
      this.tail.rotation.x = TAIL + Math.sin(p) * 0.08
    } else {
      switch (a) {
        case 'brood': {
          // висиджує: низько, настовбурчена кулька, лапок не видно; зрідка перевертає яйця дзьобом
          W.position.y = -0.17
          T.rotation.x = LEAN + 0.35
          T.scale.set(1.2, 0.95, 1.18)
          for (const l of this.legs) l.visible = false
          this.tail.rotation.x = TAIL + 0.5
          const turn = Math.max(0, Math.sin(t * 0.55) - 0.86) * 7
          H.position.y -= 0.02 + turn * 0.1
          H.position.z += turn * 0.06
          H.rotation.x = turn * 1.0
          H.rotation.y = turn ? 0 : this.yaw * 0.4
          W.rotation.z = Math.sin(t * 0.9) * 0.035
          eyesOpen = turn > 0.1 ? 1 : 0.4
          break
        }
        case 'sleep':
          // спить: пухнастий, голова повернута назад і захована в пір'я спини, одна лапка підібрана
          T.scale.set(1.14, 1, 1.12)
          H.rotation.set(0.25, 2.7, 0)
          H.position.y -= 0.1
          H.position.z -= 0.12
          eyesOpen = 0
          this.legs[1].visible = false
          break
        case 'eat': case 'eatHand': case 'hay': case 'bowl': case 'drink': case 'sniff': {
          // клює: нахиляється, голова вниз-угору
          const peck = Math.max(0, Math.sin(t * 8))
          W.rotation.x = 0.35
          H.rotation.x = 0.5 + peck * 0.6
          H.position.z += peck * 0.05
          this.jaw.rotation.x = peck * 0.4
          break
        }
        case 'groom': {
          // чистить пір'я: дзьоб під крилом, крило трохи відставлене
          const sd = Math.sin(t * 0.4) > 0 ? 1 : -1
          H.rotation.set(0.7, sd * 1.7, 0)
          H.position.x += sd * 0.05
          H.position.y -= 0.05 + Math.abs(Math.sin(t * 20)) * 0.012
          this.wings[sd > 0 ? 1 : 0].userData.groom = true
          out = 0
          lift = 0
          break
        }
        case 'rearLick':
          // перебирає хвіст
          H.rotation.set(1.0, 2.7, 0)
          H.position.y -= 0.12
          this.tail.rotation.set(TAIL + 0.2, 0.4, 0)
          break
        case 'stretch':
          // потягується: обидва крила вгору над спиною, потім — одне з лапкою назад
          if (Math.sin(t * 0.8) > 0) { out = 0.4; lift = 1.1 } else { this.legs[0].rotation.x = -0.9 }
          break
        case 'itch':
          // чухає голівку лапкою з-під крила
          this.legs[0].rotation.set(-1.7, 0, 0.5)
          this.legs[0].position.y = 0.36
          H.rotation.z = 0.4 + Math.sin(t * 25) * 0.05
          H.rotation.x = 0.2
          break
        case 'sing': case 'mirror': case 'cuddle': case 'lick':
          // щебече: кивки, дзьобик відкривається, хвіст смикається
          H.rotation.x = Math.sin(t * 9) * 0.2
          H.rotation.y = this.yaw * 0.5
          this.jaw.rotation.x = Math.max(0, Math.sin(t * 17)) * 0.5
          this.tail.rotation.x = TAIL + Math.sin(t * 9) * 0.1
          T.rotation.x = LEAN + Math.sin(t * 4.5) * 0.04
          break
        case 'held':
          out = 0.3 + Math.sin(t * 10) * 0.1
          break
        case 'petted':
          eyesOpen = 0.3
          H.rotation.z = 0.3
          H.rotation.x = 0.25
          T.scale.set(1.08, 1, 1.08)
          break
        default:
          H.rotation.y = this.yaw
          H.rotation.x = Math.sin(t * 0.7) * 0.06
          // зрідка струшується: хвіст смикнувся
          this.tail.rotation.y = Math.max(0, Math.sin(t * 1.3) - 0.92) * 3 * Math.sin(t * 30)
      }
    }

    // голова — на шиї: зсуви пози додаються до того, куди шия переїхала з нахилом тулуба
    H.position.sub(this.headBase).add(this.neckAt(this.tmp))
    for (const w of this.wings) {
      const s = w.userData.side as number
      const groom = !!w.userData.groom
      w.userData.groom = false
      w.rotation.set(-lift * 0.4 + (groom ? -0.25 : 0), s * lift * 0.5, s * (out + (groom ? 0.35 : 0)))
    }
    for (const e of this.eyes) e.scale.y = Math.max(0.12, eyesOpen)

    // значок — як у тваринок: коли щось не так, коли щойно щось сталося, і поки спить
    const e = st.emotion
    if (a !== this.lastAction) {
      if (DEEDS.has(this.lastAction) && GOOD.has(e)) this.flashT = 2.5
      this.lastAction = a
    }
    this.flashT = Math.max(0, this.flashT - dt)
    const social = a === 'brood' ? '🥚' : a === 'cuddle' ? '💕' : null
    const show = social !== null || ALERT.has(e) || e === 'loved' || e === 'sleeping' || this.flashT > 0
    this.setBubble(social ?? EMOTIONS[e].icon)
    this.bubble.visible = show
    this.bubble.position.y = 1.6 + Math.sin(t * 2) * 0.07
  }
}
