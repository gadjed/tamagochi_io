// Хвилястий папужка: кругле тільце, «маска» на голові, хвилясті смужки на крилах, довгий хвіст.
// Той самий набір методів, що й у PetModel: main.ts і прев'ю працюють з обома однаково
import * as THREE from 'three'
import type { Look } from '../look'
import type { Sex } from '../state'
import { EMOTIONS } from '../sim'
import { ALERT, DEEDS, GOOD, paintBubble, type AnimState } from './petModel'
import { at, ball, cyl, mat } from './prims'

const sides = [-1, 1] as const

/** крила й спинка: світле тло з темними хвилястими дужками — звідси й «хвилястий» */
function wavyTexture(base: number, wave: number, edge: number) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
  g.fillStyle = hex(base)
  g.fillRect(0, 0, 128, 128)
  g.strokeStyle = hex(wave)
  g.lineWidth = 3
  for (let row = 0; row < 14; row++) {
    for (let col = -1; col < 10; col++) {
      const x = col * 16 + (row % 2) * 8, y = row * 10
      g.beginPath()
      g.arc(x + 8, y, 7, 0.15 * Math.PI, 0.85 * Math.PI)
      g.stroke()
    }
  }
  // краї пір'їн — тонка світла облямівка
  g.strokeStyle = hex(edge)
  g.lineWidth = 1.5
  for (let row = 0; row < 14; row++) {
    g.beginPath()
    g.moveTo(0, row * 10 + 6)
    g.lineTo(128, row * 10 + 6)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** голова: спереду — світла маска (чоло, обличчя), на тімʼї й потилиці — хвилясті смужки.
 * У SphereGeometry перед (+z) — u≈0.25, потилиця — u≈0.75; верх текстури — тімʼя */
function headTexture(light: number, dark: number) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
  g.fillStyle = hex(light)
  g.fillRect(0, 0, 128, 128)
  g.strokeStyle = hex(dark)
  g.lineWidth = 2.5
  for (let y = 8; y < 90; y += 8) {
    g.beginPath()
    for (let x = 0; x <= 128; x += 2) g.lineTo(x, y + Math.sin(x * 0.4) * 1.5)
    g.stroke()
  }
  // маска поверх смужок: від чола до горла, по щоках
  g.fillStyle = hex(light)
  g.beginPath()
  g.ellipse(32, 78, 30, 62, 0, 0, Math.PI * 2)
  g.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** тільце: основний колір; у строкатих («пайд») — світлі плями */
function bodyTexture(main: number, light: number, pied: boolean, seed: number) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
  g.fillStyle = hex(main)
  g.fillRect(0, 0, 128, 128)
  if (pied) {
    g.fillStyle = hex(light)
    let s = seed
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (let k = 0; k < 4; k++) {
      g.beginPath()
      g.ellipse(r() * 128, 40 + r() * 70, 14 + r() * 20, 10 + r() * 16, r() * 3, 0, Math.PI * 2)
      g.fill()
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const mix = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex()

export class BirdModel {
  root = new THREE.Group()
  hitbox: THREE.Mesh
  /** тулуб із головою, крилами й хвостом — нахиляється й підстрибує цілим */
  private whole = new THREE.Group()
  private body = new THREE.Group()
  private head = new THREE.Group()
  private headBase = new THREE.Vector3(0, 0.98, 0.12)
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
    const main = look.main, light = look.light
    const dark = look.second
    const ruby = look.eye !== 'black'

    // тільце: трохи нахилене яйце — груди вперед, спинка назад
    const bodyMat = new THREE.MeshStandardMaterial({ map: bodyTexture(main, light, look.pattern === 'spot', seed), roughness: 0.75 })
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 22, 16), bodyMat)
    torso.scale.set(0.88, 1.18, 0.96)
    torso.rotation.x = -0.35
    torso.castShadow = true
    this.body.add(at(torso, 0, 0.55, 0))
    // світліша пухнаста грудка
    const chest = ball(mat(mix(main, 0xffffff, 0.12), 0.85), 0.27, 0.95, 1.1, 0.7)
    this.body.add(at(chest, 0, 0.5, 0.13))

    // крила: пласкі краплі вздовж боків, з хвилястим візерунком; крутяться в плечі
    const wingMat = new THREE.MeshStandardMaterial({
      map: wavyTexture(look.pattern === 'spot' ? mix(light, main, 0.3) : light, dark, mix(light, 0xffffff, 0.4)), roughness: 0.8,
    })
    for (const s of sides) {
      // крила складені на спинці: довгі пласкі, кінчики сходяться над хвостом
      const pivot = new THREE.Group()
      pivot.position.set(s * 0.2, 0.84, -0.12)
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), wingMat)
      wing.scale.set(0.3, 1.12, 0.55)
      wing.rotation.set(-0.42, s * 0.3, s * 0.12)
      wing.castShadow = true
      pivot.add(at(wing, s * 0.03, -0.28, -0.1))
      // темні кінчики махових пір'їн
      const tip = ball(mat(mix(dark, main, 0.25), 0.8), 0.1, 0.4, 1.6, 0.45)
      tip.rotation.set(-0.5, s * 0.3, 0)
      pivot.add(at(tip, s * -0.01, -0.58, -0.27))
      pivot.userData.side = s
      this.wings.push(pivot)
      this.body.add(pivot)
    }

    // хвіст: дві довгі вузькі пір'їни, темно-сині в зелених і блакитних
    const tailCol = mix(main, look.eye === 'black' ? 0x1f3f7a : main, 0.55)
    const tailMat = mat(tailCol, 0.7)
    for (const s of sides) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.075, 1.0, 6), tailMat)
      f.scale.set(1, 1, 0.35)
      f.rotation.x = Math.PI
      f.castShadow = true
      this.tail.add(at(f, s * 0.035, -0.5, 0))
    }
    this.tail.position.set(0, 0.32, -0.26)
    this.tail.rotation.x = -0.55
    this.body.add(this.tail)

    // голова: смугаста потилиця, світла «маска» спереду
    const headMat = new THREE.MeshStandardMaterial({ map: headTexture(light, dark), roughness: 0.8 })
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.26, 22, 16), headMat)
    skull.castShadow = true
    this.head.add(skull)
    // фіолетові щічки й чорні цятки на горлі
    const cheek = mat(look.pattern === 'spot' || ruby ? mix(light, 0x9b8fd6, 0.4) : 0x6c4fd0, 0.6)
    for (const s of sides) this.head.add(at(ball(cheek, 0.05, 0.6, 1.2, 0.6), s * 0.17, -0.12, 0.15))
    const dot = mat(ruby ? mix(light, 0x777777, 0.3) : 0x15151a, 0.6)
    for (const x of [-0.11, -0.04, 0.04, 0.11]) this.head.add(at(ball(dot, 0.022), x, -0.2, 0.19 - Math.abs(x) * 0.25))

    // дзьоб гачком і восковиця над ним: у хлопчика — синя, у дівчинки — коричнева
    const beakMat = mat(0xe7bf86, 0.45)
    // дзьоб — короткий гачок донизу, наполовину схований у пір'ї маски
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.13, 10), beakMat)
    beak.rotation.x = Math.PI * 0.9
    this.head.add(at(beak, 0, -0.06, 0.255))
    this.jaw = at(ball(beakMat, 0.035, 1, 0.6, 1), 0, -0.1, 0.23)
    this.head.add(this.jaw)
    const cere = ball(mat(sex === 'm' ? (ruby ? 0xd99ac0 : 0x3d6fd6) : 0xc9a17a, 0.5), 0.055, 1.3, 0.6, 0.7)
    this.head.add(at(cere, 0, 0.02, 0.255))

    // очі: темні (у лютино й альбіносів — червоні) з білим кільцем і відблиском
    const eyeMat = mat(ruby ? 0x8a1020 : 0x0d0c0b, 0.25)
    const ring = mat(0xf3efe6, 0.5)
    for (const s of sides) {
      const eye = new THREE.Group()
      eye.position.set(s * 0.17, 0.05, 0.16)
      eye.rotation.y = s * 0.75
      eye.add(ball(ring, 0.058, 1, 1, 0.45), at(ball(eyeMat, 0.042, 1, 1, 0.6), 0, 0, 0.015), at(ball(0xffffff, 0.012), 0.012, 0.015, 0.04))
      this.eyes.push(eye)
      this.head.add(eye)
    }
    this.head.position.copy(this.headBase)

    // лапки: тонкі рожево-сірі, два пальці вперед і два назад
    const legMat = mat(0xd5a3a0, 0.6)
    for (const s of sides) {
      const leg = new THREE.Group()
      leg.position.set(s * 0.1, 0.24, 0.02)
      leg.add(at(cyl(legMat, 0.025, 0.025, 0.24), 0, -0.12, 0))
      for (const [dz, rx] of [[0.06, 1.2], [-0.05, -1.2]] as const) {
        for (const dx of [-0.025, 0.025]) {
          const toe = cyl(legMat, 0.015, 0.012, 0.12)
          toe.rotation.x = rx
          leg.add(at(toe, dx, -0.235, dz))
        }
      }
      this.legs.push(leg)
      this.whole.add(leg)
    }

    this.whole.add(this.body, this.head)
    this.root.add(this.whole)

    this.hitbox = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), new THREE.MeshBasicMaterial({ visible: false }))
    this.hitbox.position.set(0, 0.7, 0)
    this.root.add(this.hitbox)

    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }))
    this.bubble.scale.set(0.8, 0.8, 1)
    this.bubble.position.set(0, 1.85, 0)
    this.bubble.renderOrder = 100
    // значок без картинки — білий квадрат: ховаємо, поки animate його не намалює
    this.bubble.visible = false
    this.root.add(this.bubble)

    this.baseScale = 1.05 * look.size
    this.root.scale.setScalar(this.baseScale)
    this.root.rotation.order = 'YXZ'
    this.phase = (seed % 100) / 10
  }

  /** пташеня: менше, з більшою головою */
  setGrowth(g: number) {
    this.root.scale.setScalar(this.baseScale * (0.5 + 0.5 * g))
    this.head.scale.setScalar(1 + 0.35 * (1 - g))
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
      if (m.geometry.boundingSphere!.radius * s < 0.07) this.fine!.push(m)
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
    const W = this.whole, B = this.body, H = this.head

    W.position.set(0, 0, 0)
    W.rotation.set(0, 0, 0)
    B.scale.set(1, 1, 1)
    H.position.copy(this.headBase)
    H.rotation.set(0, 0, 0)
    this.jaw.rotation.x = 0
    this.tail.rotation.x = -0.55
    for (const l of this.legs) { l.visible = true; l.rotation.set(0, 0, 0); l.scale.set(1, 1, 1) }
    let wing = 0.05
    let eyesOpen = 1

    // голову повертає ривками — як справжні птахи: дивиться то одним оком, то іншим
    this.yawT -= dt
    if (this.yawT <= 0) {
      this.yawT = 0.6 + Math.random() * 2.2
      this.yawGoal = (Math.random() - 0.5) * 1.4
    }
    this.yaw += (this.yawGoal - this.yaw) * (1 - Math.exp(-dt * 18))

    // дихання — пір'я ледь здіймається
    const breath = 1 + Math.sin(t * 2.4) * 0.02
    B.scale.set(breath, breath, breath)

    if (flying) {
      // летить: крила махають, тільце горизонтально, лапки підібрані
      wing = 0.35 + Math.sin(t * 34) * 1.05
      W.rotation.x = 0.55
      W.position.y = 0.15
      for (const l of this.legs) { l.rotation.x = -1.1; l.scale.set(1, 0.6, 1) }
      this.tail.rotation.x = -0.95
    } else if (moving) {
      // по жердинці й дну — дрібними стрибками
      W.position.y = Math.abs(Math.sin(p)) * 0.1
      W.rotation.x = 0.15
      this.legs.forEach((l, i) => (l.rotation.x = Math.sin(p + i * Math.PI) * 0.35))
      H.rotation.y = this.yaw * 0.3
    } else {
      switch (a) {
        case 'brood': {
          // висиджує: пухнаста кулька на яйцях, лапок не видно; зрідка перевертає яйця дзьобом
          W.position.y = -0.22
          B.scale.set(1.16, 1.06, 1.12)
          for (const l of this.legs) l.visible = false
          const turn = Math.max(0, Math.sin(t * 0.55) - 0.86) * 7
          H.rotation.x = turn * 0.9
          H.position.y -= turn * 0.08
          W.rotation.z = Math.sin(t * 0.9) * 0.04
          eyesOpen = turn > 0.1 ? 1 : 0.45
          this.tail.rotation.x = -0.25
          break
        }
        case 'sleep':
          // спить: пір'я настовбурчене, голова під крилом, одна лапка підібрана
          B.scale.set(1.14, 1.05, 1.12)
          H.rotation.set(0.35, 2.5, 0)
          H.position.y -= 0.12
          eyesOpen = 0
          this.legs[1].visible = false
          break
        case 'eat': case 'eatHand': case 'hay': case 'bowl': case 'drink': case 'sniff': {
          // клює: голова вниз-вгору
          const peck = Math.max(0, Math.sin(t * 8))
          W.rotation.x = 0.3
          H.rotation.x = 0.4 + peck * 0.7
          H.position.z += peck * 0.05
          break
        }
        case 'groom': {
          // чистить пір'я під крилом
          const sd = Math.sin(t * 0.4) > 0 ? 1 : -1
          H.rotation.set(0.6, sd * 1.9, 0)
          H.position.x += sd * 0.06
          H.position.y += Math.sin(t * 22) * 0.012
          wing = sd > 0 ? 0.25 : 0.05
          break
        }
        case 'rearLick':
          // перебирає хвіст
          H.rotation.set(0.9, 2.6, 0)
          this.tail.rotation.x = -0.25
          break
        case 'stretch':
          // потягується: крило вбік і лапку назад
          wing = 1.1
          this.legs[0].rotation.x = -0.9
          break
        case 'itch':
          // чухає голівку лапкою
          this.legs[0].rotation.set(-1.6, 0, 0.4)
          this.legs[0].position.y = 0.4
          H.rotation.z = 0.35 + Math.sin(t * 25) * 0.05
          break
        case 'sing': case 'mirror': case 'cuddle': case 'lick':
          // щебече: голова кивками, дзьобик відкривається
          H.rotation.x = Math.sin(t * 9) * 0.18
          H.rotation.y = this.yaw * 0.5
          this.jaw.rotation.x = Math.max(0, Math.sin(t * 17)) * 0.6
          this.tail.rotation.x = -0.55 + Math.sin(t * 9) * 0.1
          break
        case 'held':
          wing = 0.35 + Math.sin(t * 10) * 0.1
          break
        case 'petted':
          eyesOpen = 0.35
          H.rotation.z = 0.3
          B.scale.set(1.08, 1.03, 1.08)
          break
        default:
          H.rotation.y = this.yaw
          H.rotation.x = Math.sin(t * 0.7) * 0.06
          this.tail.rotation.x = -0.55 + Math.max(0, Math.sin(t * 1.3) - 0.9) * 2
      }
    }

    for (const w of this.wings) w.rotation.z = (w.userData.side as number) * wing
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
    this.bubble.position.y = 1.85 + Math.sin(t * 2) * 0.07
  }
}
