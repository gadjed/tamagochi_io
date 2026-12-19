// Прев'ю у вікні «Характер»: тваринка чи котик крупним планом, що повільно крутиться.
// Окремий маленький рендерер, один на всю гру; полотно переноситься у вікно при кожному перемальовуванні
import * as THREE from 'three'
import type { Species } from '../config'
import type { Look } from '../look'
import { CatModel } from './catModel'
import { PetModel } from './petModel'

type Subject =
  | { kind: 'pet'; key: string; species: Species; look: Look; growth: number; fur: number; belly: number }
  | { kind: 'cat'; key: string; seed: number; scale: number }

const SIZE = 168

export class Preview {
  readonly canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer | null = null
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
  private pivot = new THREE.Group()
  private pet: PetModel | null = null
  private cat: CatModel | null = null
  private key = ''
  private fur = 100
  private belly = 0
  private t = 0
  private last = 0
  private running = false

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'preview-3d'
    this.canvas.width = this.canvas.height = SIZE * 2
    this.scene.add(new THREE.HemisphereLight(0xfff8f0, 0x8a7a6a, 2.2))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(3, 6, 5)
    this.scene.add(sun, this.pivot)
  }

  /** показати тваринку чи котика; той самий — лише оновити живіт і шерсть */
  show(s: Subject) {
    if (s.kind === 'pet') { this.fur = s.fur; this.belly = s.belly }
    if (s.key === this.key) return this.start()
    this.key = s.key
    this.clear()
    let model: THREE.Object3D, skip: THREE.Object3D
    if (s.kind === 'pet') {
      this.pet = new PetModel(s.species, s.look)
      this.pet.setGrowth(s.growth)
      model = this.pet.root
      skip = this.pet.hitbox
    } else {
      this.cat = new CatModel(s.seed)
      this.cat.root.scale.setScalar(s.scale)
      model = this.cat.root
      skip = this.cat.hitbox
    }
    this.pivot.add(model)
    this.frame(model, skip)
    this.start()
  }

  /** камера так, щоб модель уміщалася в кадр (без невидимого хітбокса й значка над головою) */
  private frame(model: THREE.Object3D, skip: THREE.Object3D) {
    this.animate(0)
    model.updateMatrixWorld(true)
    const box = new THREE.Box3()
    model.traverse((o) => {
      if (o === skip || (o as THREE.Sprite).isSprite || !(o as THREE.Mesh).isMesh || !o.visible) return
      box.expandByObject(o)
    })
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(1.5, 1.2, 1.5))
    const c = box.getCenter(new THREE.Vector3())
    const r = box.getSize(new THREE.Vector3()).length() / 2
    const d = r / Math.sin(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 0.95
    this.cam.position.set(c.x, c.y + d * 0.35, c.z + d)
    this.cam.lookAt(c)
  }

  private animate(dt: number) {
    this.t += dt
    this.pivot.rotation.y = Math.sin(this.t * 0.6) * 0.8 + 0.35
    this.pet?.animate(dt, { speed: 0, emotion: 'calm', action: 'idle', t: this.t, actT: this.t, fur: this.fur, belly: this.belly })
    this.cat?.animate(dt, { action: 'sit', speed: 0, t: this.t })
  }

  private start() {
    if (this.running) return
    this.running = true
    this.last = performance.now()
    const loop = (now: number) => {
      // вікно закрили або полотно прибрали — зупиняємось, щоб не крутити GPU даремно
      if (!this.canvas.isConnected) { this.running = false; return }
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      this.animate(dt)
      this.render()
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  }

  private render() {
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true })
        this.renderer.setSize(SIZE, SIZE, false)
        this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      } catch {
        return
      }
    }
    this.renderer.render(this.scene, this.cam)
  }

  private clear() {
    if (this.pet) { this.pivot.remove(this.pet.root); this.pet.dispose() }
    if (this.cat) {
      this.pivot.remove(this.cat.root)
      this.cat.root.traverse((o) => {
        const mesh = o as THREE.Mesh
        mesh.geometry?.dispose()
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
        for (const x of mats) { (x as THREE.MeshStandardMaterial).map?.dispose(); (x as THREE.MeshStandardMaterial).alphaMap?.dispose(); x.dispose() }
      })
    }
    this.pet = this.cat = null
  }
}
