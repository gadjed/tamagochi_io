import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CAGE } from '../config'
import { at, box, cyl, mat } from './prims'

export class World {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
  controls: OrbitControls
  floor: THREE.Mesh
  private bedding: THREE.MeshStandardMaterial
  private sun = new THREE.DirectionalLight(0xfff2dd, 2.4)
  private hemi = new THREE.HemisphereLight(0xfff8ee, 0x8a6a50, 1.3)

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
    this.controls.enablePan = false
    this.controls.enableDamping = true
    this.controls.target.set(0, 0.8, 0)
    this.controls.minDistance = 8
    this.controls.maxDistance = 24
    this.controls.minPolarAngle = 0.35
    this.controls.maxPolarAngle = 1.35
    this.controls.minAzimuthAngle = -0.9
    this.controls.maxAzimuthAngle = 0.9
    this.camera.position.set(0, 8, 14.5)

    this.sun.position.set(5, 11, 7)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const sc = this.sun.shadow.camera
    sc.left = -9; sc.right = 9; sc.top = 8; sc.bottom = -8
    this.sun.shadow.bias = -0.0005
    this.scene.add(this.sun, this.hemi)

    const { halfW: W, halfD: D, height: H } = CAGE

    this.bedding = mat(0xecd9a8, 1)
    this.floor = box(this.bedding, W * 2, 0.2, D * 2)
    this.floor.position.y = -0.1
    this.floor.castShadow = false
    this.scene.add(this.floor)
    this.scene.add(this.shavings())

    // піддон
    const tray = 0x4dabf7
    const t = 0.25, rim = 0.65
    this.scene.add(
      at(box(tray, W * 2 + t * 2, rim, t), 0, rim / 2 - 0.2, D + t / 2),
      at(box(tray, W * 2 + t * 2, rim, t), 0, rim / 2 - 0.2, -D - t / 2),
      at(box(tray, t, rim, D * 2), -W - t / 2, rim / 2 - 0.2, 0),
      at(box(tray, t, rim, D * 2), W + t / 2, rim / 2 - 0.2, 0),
      at(box(tray, W * 2 + t * 2, 0.3, D * 2 + t * 2), 0, -0.35, 0),
    )

    // прути (передня стінка відкрита — через неї дивиться гравець)
    const wire = new THREE.MeshStandardMaterial({ color: 0xc7ced6, metalness: 0.7, roughness: 0.35 })
    const bar = (x: number, z: number) => {
      const b = cyl(wire, 0.035, 0.035, H)
      b.castShadow = false
      return at(b, x, H / 2, z)
    }
    for (let x = -W; x <= W + 0.01; x += 0.6) this.scene.add(bar(x, -D - 0.1))
    for (let z = -D + 0.5; z <= D + 0.01; z += 0.6) this.scene.add(bar(-W - 0.1, z), bar(W + 0.1, z))
    for (const y of [H / 2, H]) {
      this.scene.add(
        at(box(wire, W * 2 + 0.3, 0.07, 0.07), 0, y, -D - 0.1),
        at(box(wire, 0.07, 0.07, D * 2 + 0.2), -W - 0.1, y, 0),
        at(box(wire, 0.07, 0.07, D * 2 + 0.2), W + 0.1, y, 0),
      )
    }

    // кімната
    const table = box(0xa9744f, 30, 0.4, 16)
    table.position.y = -0.7
    table.castShadow = false
    const wall = box(0xf3e3d3, 50, 26, 0.3)
    wall.position.set(0, 8, -8)
    wall.castShadow = false
    this.scene.add(table, wall)

    addEventListener('resize', () => this.resize())
    this.resize()
    this.updateLight()
  }

  private shavings() {
    const n = 500
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.03, 0.07), mat(0xffffff, 1), n)
    const d = new THREE.Object3D()
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      d.position.set((Math.random() * 2 - 1) * (CAGE.halfW - 0.15), 0.02, (Math.random() * 2 - 1) * (CAGE.halfD - 0.15))
      d.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3)
      d.updateMatrix()
      inst.setMatrixAt(i, d.matrix)
      inst.setColorAt(i, c.setHSL(0.11, 0.55, 0.6 + Math.random() * 0.25))
    }
    inst.receiveShadow = true
    return inst
  }

  setDirt(dirt: number) {
    this.bedding.color.set(0xecd9a8).lerp(new THREE.Color(0x8b7345), (dirt / 100) * 0.85)
  }

  updateLight(date = new Date()) {
    const h = date.getHours() + date.getMinutes() / 60
    const day = THREE.MathUtils.smoothstep(h, 6, 9) * (1 - THREE.MathUtils.smoothstep(h, 19, 22))
    this.sun.intensity = 0.7 + 1.7 * day
    this.hemi.intensity = 0.65 + 0.65 * day
    this.scene.background = new THREE.Color(0x2b2d42).lerp(new THREE.Color(0xf7ece1), day)
  }

  resize() {
    const w = innerWidth, h = innerHeight
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.fov = w / h < 1.3 ? 55 : 42
    this.camera.updateProjectionMatrix()
  }
}
