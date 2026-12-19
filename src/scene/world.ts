import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Apartment, FLOOR_Y } from './apartment'

/** підлога кімнати: столи стоять на ній, клітки — на столах (дно клітки y = 0) */
export { FLOOR_Y }

/** швидкість повороту клавішами Q / E, рад/с (≈ 90°/с) */
const TURN_SPEED = Math.PI / 2
/** Z / X — нахил камери: радіан за секунду */
const TILT_SPEED = 0.9

export class World {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(42, 1, 0.5, 260)
  /** камера, з якої реально дивимося: як camera, але не виходить за стіни. Нею ж цілимося курсором */
  view = new THREE.PerspectiveCamera(42, 1, 0.5, 260)
  controls: OrbitControls
  private sun = new THREE.DirectionalLight(0xfff2dd, 2.4)
  private hemi = new THREE.HemisphereLight(0xfff8ee, 0x8a6a50, 1.3)
  /** куди плавно летить камера (після вибору тваринки в іншій клітці) */
  private fly: { x: number; z: number } | null = null
  apartment = new Apartment()
  /** клітки на столах */
  cageSpans: { x: number; halfW: number }[] = []
  /** присів (утримувати C): погляд опускається до підлоги */
  crouch = false
  private keys = new Set<string>()
  /** межі руху по квартирі */
  minX = -20
  maxX = 110

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    // PCFSoft у цій версії three вже немає (і так падала на PCF із попередженням)
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    // карту тіней перемальовуємо через кадр (див. render): тваринки повільні — різниці не видно, а малювань удвічі менше
    this.renderer.shadowMap.autoUpdate = false

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
    this.controls.enablePan = false
    this.controls.enableDamping = true
    this.controls.target.set(0, 0.8, 0)
    // коліщатко миші — ближче/далі
    this.controls.minDistance = 3
    this.controls.maxDistance = 45
    this.controls.zoomSpeed = 1.2
    // ПКМ — оглянутися довкола на всі 360°
    this.controls.minPolarAngle = 0.2
    this.controls.maxPolarAngle = 1.45
    // на дотик один палець — для руки й тваринок (не крутить камеру), два — зум і поворот
    const touch = matchMedia('(pointer: coarse)').matches
    if (touch) this.controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE }
    this.camera.position.set(0, 8, 14.5)

    this.sun.castShadow = true
    // на телефоні тіні в половину роздільності — менше навантаження на GPU
    this.sun.shadow.mapSize.set(2048, 2048)
    const sc = this.sun.shadow.camera
    sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 80
    this.sun.shadow.bias = -0.0005
    this.sun.shadow.normalBias = 0.03
    this.scene.add(this.sun, this.sun.target, this.hemi)
    this.scene.add(this.apartment.root)

    addEventListener('resize', () => this.resize())
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest?.('input, textarea')) return
      this.keys.add(e.code)
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => this.keys.clear())
    this.resize()
    this.updateLight()
    this.followSun()
  }

  /** WASD / стрілки: ходимо вздовж столів; плавний переліт до клітки */
  moveTick(dt: number) {
    const k = this.keys
    const fast = k.has('ShiftLeft') || k.has('ShiftRight') ? 2.2 : 1
    let dx = 0, dz = 0
    if (k.has('KeyA') || k.has('ArrowLeft')) dx -= 1
    if (k.has('KeyD') || k.has('ArrowRight')) dx += 1
    if (k.has('KeyW') || k.has('ArrowUp')) dz -= 1
    if (k.has('KeyS') || k.has('ArrowDown')) dz += 1
    const t = this.controls.target
    const ease = 1 - Math.exp(-5 * dt)
    // Q / E — повернути погляд ліворуч / праворуч (довкола цілі)
    const turn = (k.has('KeyQ') ? 1 : 0) - (k.has('KeyE') ? 1 : 0)
    if (turn) this.orbit(turn * TURN_SPEED * dt)
    // Z / X — нахилити камеру: подивитися згори чи збоку
    const tilt = (k.has('KeyX') ? 1 : 0) - (k.has('KeyZ') ? 1 : 0)
    if (tilt) this.tilt(tilt * TILT_SPEED * dt)
    if (dx || dz) {
      this.fly = null
      // рух відносно камери, але лише в площині підлоги
      const fwd = new THREE.Vector3().subVectors(t, this.camera.position).setY(0).normalize()
      const side = new THREE.Vector3(-fwd.z, 0, fwd.x)
      const v = side.multiplyScalar(dx).add(fwd.multiplyScalar(-dz)).multiplyScalar(18 * fast * dt)
      this.shift(v.x, v.z, 0)
    } else if (this.fly) {
      const f = this.fly
      const ex = f.x - t.x, ez = f.z - t.z
      if (Math.abs(ex) < 0.05 && Math.abs(ez) < 0.05) this.fly = null
      else this.shift(ex * ease, ez * ease, 0)
    }
    // висота голови стала; присів — дивимося на підлогу
    this.crouch = k.has('KeyC')
    const want = this.crouch ? FLOOR_Y + 1.5 : 0.8
    this.shift(0, 0, (want - t.y) * (1 - Math.exp(-6 * dt)))
    return !!(dx || dz)
  }

  /** обертає камеру довкола цілі по горизонталі; висота й відстань лишаються */
  private orbit(angle: number) {
    const t = this.controls.target
    const off = new THREE.Vector3().subVectors(this.camera.position, t)
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle)
    this.camera.position.copy(t).add(off)
    this.followSun()
  }

  /** нахиляє камеру: менший кут — більше згори, більший — більше збоку; відстань лишається */
  private tilt(angle: number) {
    const t = this.controls.target
    const sph = new THREE.Spherical().setFromVector3(new THREE.Vector3().subVectors(this.camera.position, t))
    sph.phi = THREE.MathUtils.clamp(sph.phi + angle, this.controls.minPolarAngle, this.controls.maxPolarAngle)
    this.camera.position.copy(t).add(new THREE.Vector3().setFromSpherical(sph))
    this.followSun()
  }

  private shift(dx: number, dz: number, dy: number) {
    const t = this.controls.target
    const nx = THREE.MathUtils.clamp(t.x + dx, this.minX, this.maxX)
    const nz = THREE.MathUtils.clamp(t.z + dz, -3, 50)
    const ox = nx - t.x, oz = nz - t.z
    t.x += ox
    t.z += oz
    t.y += dy
    this.camera.position.x += ox
    this.camera.position.z += oz
    this.camera.position.y += dy
    this.followSun()
  }

  /** плавно перелетіти до клітки чи до точки в квартирі */
  flyTo(x: number, z = 0) {
    this.fly = { x: THREE.MathUtils.clamp(x, this.minX, this.maxX), z: THREE.MathUtils.clamp(z, -3, 50) }
  }

  /** кадр: камера не виходить за стіни квартири (бажана відстань зберігається) */
  render() {
    this.controls.update()
    const t = this.controls.target
    const v = this.view
    v.copy(this.camera)
    const M = 1.2
    const box = { minX: -24 + M, maxX: 114 - M, minZ: -12 + M, maxZ: 56 - M }
    // наскільки можна відсунутися від цілі вздовж променя до камери
    let k = 1
    const d = new THREE.Vector3().subVectors(this.camera.position, t)
    if (d.x > 0 && t.x + d.x > box.maxX) k = Math.min(k, (box.maxX - t.x) / d.x)
    if (d.x < 0 && t.x + d.x < box.minX) k = Math.min(k, (box.minX - t.x) / d.x)
    if (d.z > 0 && t.z + d.z > box.maxZ) k = Math.min(k, (box.maxZ - t.z) / d.z)
    if (d.z < 0 && t.z + d.z < box.minZ) k = Math.min(k, (box.minZ - t.z) / d.z)
    k = Math.max(k, 0.05)
    if (k < 1) v.position.copy(t).addScaledVector(d, k)
    v.updateMatrixWorld()
    // тіні — через кадр; одразу, якщо сонце (за камерою) зрушило
    const sp = this.sun.position
    const moved = sp.x !== this.shadowAt.x || sp.z !== this.shadowAt.z || sp.y !== this.shadowAt.y
    if (moved || (this.frameNo++ & 1) === 0) {
      this.renderer.shadowMap.needsUpdate = true
      this.shadowAt.copy(sp)
    }
    this.renderer.render(this.scene, v)
  }

  private frameNo = 0
  private shadowAt = new THREE.Vector3(NaN, NaN, NaN)

  /** тіні рахуються навколо того, на що дивимося */
  private followSun() {
    // крок прив'язки до текселя тіньової карти: тіні не «пливуть» і не мерехтять під час руху
    const t = this.controls.target
    const snap = 56 / 4096
    const x = Math.round(t.x / snap) * snap, z = Math.round(t.z / snap) * snap
    const y = t.y < -4 ? FLOOR_Y : 0
    this.sun.target.position.set(x, y, z)
    this.sun.position.set(x + 6, y + 16, z + 9)
  }

  updateLight(date = new Date()) {
    const h = date.getHours() + date.getMinutes() / 60
    const day = THREE.MathUtils.smoothstep(h, 6, 9) * (1 - THREE.MathUtils.smoothstep(h, 19, 22))
    this.sun.intensity = 0.7 + 1.7 * day
    this.hemi.intensity = 0.65 + 0.65 * day
    this.scene.background = new THREE.Color(0x2b2d42).lerp(new THREE.Color(0xf7ece1), day)
  }

  /** рівні якості: 0 — повна; 1 — менші пікселі й тіні; 2 — найлегша (для слабких компів) */
  private quality = 0
  get qualityLevel() {
    return this.quality
  }

  /** знижує навантаження на GPU на слабкому пристрої; вище за рівень не піднімається */
  lowerQuality(): boolean {
    if (this.quality >= 2) return false
    this.quality += 1
    const pr = [Math.min(devicePixelRatio, 2), Math.min(devicePixelRatio, 1.25), 1][this.quality]
    const shadow = [2048, 1024, 512][this.quality]
    this.renderer.setPixelRatio(pr)
    this.sun.shadow.mapSize.set(shadow, shadow)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.resize()
    return true
  }

  resize() {
    const w = innerWidth, h = innerHeight
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.fov = w / h < 1.3 ? 55 : 42
    this.camera.updateProjectionMatrix()
  }
}
