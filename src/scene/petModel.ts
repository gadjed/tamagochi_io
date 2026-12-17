import * as THREE from 'three'
import type { Species } from '../config'
import { EMOTIONS, type Emotion } from '../sim'
import { at, ball, mat } from './prims'

const COATS: Record<Species, [number, number, number][]> = {
  // [основна, світла, плями]
  hamster: [
    [0xe8a04c, 0xfff3e0, 0xc97b2d],
    [0xb9bec7, 0xffffff, 0x868e96],
    [0x9c6b4a, 0xf3e5d8, 0x6f4429],
    [0xf0d2a0, 0xfffaf0, 0xd9a95f],
  ],
  guinea: [
    [0xfaf0e0, 0xffffff, 0xc4702b],
    [0x3b3230, 0xf8f4ef, 0xb5651d],
    [0xc98a4b, 0xfff6e9, 0x4a3428],
    [0xd9d4cf, 0xffffff, 0x5c5552],
  ],
}

type AnimState = {
  speed: number
  emotion: Emotion
  action: string
  t: number
  /** секунди від початку поточної дії */
  actT: number
  fur: number
}

export class PetModel {
  root = new THREE.Group()
  private body = new THREE.Group()
  /** тулуб разом із лапками — для рухів усім тілом */
  private whole = new THREE.Group()
  private head = new THREE.Group()
  private legs: THREE.Object3D[] = []
  private ears: THREE.Object3D[] = []
  private eyes: THREE.Object3D[] = []
  private happyEyes: THREE.Object3D[] = []
  private bubble: THREE.Sprite
  private bubbleIcon = ''
  private phase = 0
  private headBase = new THREE.Vector3()
  private specks: THREE.Object3D[] = []
  hitbox: THREE.Mesh

  constructor(species: Species, seed: number) {
    const coats = COATS[species]
    const [base, light, patch] = coats[seed % coats.length]
    const fur = mat(base, 1)
    const belly = mat(light, 1)
    const spot = mat(patch, 1)
    const pink = mat(0xf5a3a3, 0.8)
    const dark = mat(0x161210, 0.25)
    const gp = species === 'guinea'
    const len = gp ? 0.95 : 0.66
    const rad = gp ? 0.52 : 0.5

    // тваринка дивиться вздовж +Z
    this.body.add(
      at(ball(fur, rad, 0.95, 0.9, len / rad), 0, 0.55, 0),
      at(ball(belly, rad * 0.92, 0.92, 0.75, (len / rad) * 0.98), 0, 0.46, 0.05),
    )
    if (gp) {
      this.body.add(
        at(ball(spot, 0.42, 1.05, 0.95, 1.05), 0.12, 0.66, -0.45),
        at(ball(spot, 0.3, 1.1, 1, 1.1), -0.24, 0.73, 0.3),
      )
    } else {
      this.body.add(
        at(ball(spot, 0.34, 0.7, 0.75, 1.5), 0, 0.73, -0.1),
        at(ball(fur, 0.1), 0, 0.55, -0.7),
      )
    }

    const hr = gp ? 0.42 : 0.41
    this.head.add(ball(fur, hr, 1, 0.95, gp ? 1.1 : 1))
    this.head.add(at(ball(belly, 0.25, 1.15, 0.8, 0.9), 0, -0.13, gp ? 0.29 : 0.22))
    this.head.add(at(ball(pink, 0.065, 1.2, 0.8, 0.8), 0, -0.03, gp ? 0.52 : 0.44))
    if (!gp) {
      this.head.add(at(ball(belly, 0.21), -0.27, -0.17, 0.13), at(ball(belly, 0.21), 0.27, -0.17, 0.13))
    }
    const tooth = ball(0xffffff, 0.05, 1.2, 1.3, 0.5)
    this.head.add(at(tooth, 0, -0.23, gp ? 0.48 : 0.41))

    for (const s of [-1, 1]) {
      const ear = new THREE.Group()
      if (gp) {
        ear.add(at(ball(spot, 0.19, 1, 0.85, 0.35), s * 0.08, -0.04, 0))
        ear.position.set(s * 0.35, 0.22, -0.08)
      } else {
        ear.add(ball(fur, 0.16, 1, 1.1, 0.4), at(ball(pink, 0.11, 1, 1.1, 0.4), 0, 0, 0.04))
        ear.position.set(s * 0.27, 0.37, -0.02)
      }
      ear.userData.baseZ = -s * (gp ? 0.55 : 0.25)
      this.ears.push(ear)
      this.head.add(ear)

      const eye = new THREE.Group()
      eye.add(ball(dark, 0.085, 1, 1.15, 0.7), at(ball(0xffffff, 0.028), 0.03, 0.04, 0.06))
      eye.position.set(s * 0.19, 0.09, gp ? 0.39 : 0.35)
      eye.rotation.y = s * 0.45
      this.eyes.push(eye)
      this.head.add(eye)

      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.025, 6, 16, Math.PI), dark)
      arc.position.copy(eye.position).z += 0.03
      arc.rotation.y = s * 0.45
      arc.visible = false
      this.happyEyes.push(arc)
      this.head.add(arc)
    }
    this.headBase.set(0, gp ? 0.74 : 0.82, gp ? 0.95 : 0.62)
    this.head.position.copy(this.headBase)
    this.body.add(this.head)

    for (const [x, z] of [[-0.29, 0.42], [0.29, 0.42], [-0.32, -0.38], [0.32, -0.38]]) {
      const leg = new THREE.Group()
      leg.add(at(ball(pink, 0.13, 0.9, 0.8, 1.4), 0, -0.14, 0.07))
      leg.position.set(x, 0.24, z * (gp ? 1.35 : 1))
      this.legs.push(leg)
      this.whole.add(leg)
    }

    const mud = mat(0x5b4327, 1)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, up = 0.25 + (i % 3) * 0.28
      const ring = Math.sqrt(1 - up * up)
      const sp = ball(mud, 0.085, 1.2, 0.7, 1.2)
      sp.position.set(Math.cos(a) * ring * rad * 0.97, 0.55 + up * rad * 0.93, Math.sin(a) * ring * len * 0.97)
      this.specks.push(sp)
      this.body.add(sp)
    }

    this.whole.add(this.body)
    this.root.add(this.whole)

    this.hitbox = new THREE.Mesh(
      new THREE.SphereGeometry(gp ? 1.2 : 1.0, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    this.hitbox.position.set(0, 0.7, 0.25)
    this.root.add(this.hitbox)

    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }))
    this.bubble.scale.set(0.8, 0.8, 1)
    this.bubble.position.set(0, 2.05, 0.3)
    this.bubble.renderOrder = 10
    this.root.add(this.bubble)
    this.root.scale.setScalar(gp ? 0.95 : 0.85)
  }

  private setBubble(icon: string) {
    if (icon === this.bubbleIcon) return
    this.bubbleIcon = icon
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

  animate(dt: number, st: AnimState) {
    const moving = st.speed > 0.1
    this.phase += dt * (moving ? 5 + st.speed * 3.5 : 2)
    const p = this.phase
    const b = this.body
    b.position.set(0, 0, 0)
    b.rotation.set(0, 0, 0)
    b.scale.set(1, 1, 1)
    this.whole.position.y = 0
    this.whole.rotation.y = 0
    this.head.position.copy(this.headBase)
    this.head.rotation.set(0, 0, 0)

    this.legs.forEach((leg, i) => {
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
    }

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
    this.ears.forEach((ear) => (ear.rotation.z = (ear.userData.baseZ as number) * droop))

    this.setBubble(EMOTIONS[e].icon)
    this.bubble.visible = e !== 'calm'
    this.bubble.position.y = 2.05 + Math.sin(st.t * 2) * 0.07
  }
}
