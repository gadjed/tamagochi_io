// Суцільні м'які форми та шерсть з «оболонок» (shell fur)
import * as THREE from 'three'

export interface Bump {
  /** напрямок від центру (нормалізується) */
  d: THREE.Vector3
  /** наскільки роздути: 0.1 = +10% радіуса */
  a: number
  /** ширина горба: менше — гостріший */
  w: number
}

export type Shape = (dir: THREE.Vector3, target: THREE.Vector3) => THREE.Vector3

/** еліпсоїд із горбами; post докручує точку (напр. сплющує низ) */
export function shape(rx: number, ry: number, rz: number, bumps: Bump[], post?: (p: THREE.Vector3) => void): Shape {
  const bs = bumps.map((b) => ({ ...b, d: b.d.clone().normalize() }))
  return (dir, target) => {
    let m = 1
    for (const b of bs) m += b.a * Math.exp(-(1 - dir.dot(b.d)) / b.w)
    target.set(dir.x * rx * m, dir.y * ry * m, dir.z * rz * m)
    post?.(target)
    return target
  }
}

/** сфера з полюсами на носі й хвості (там шов UV не видно), деформована формою */
export function blob(f: Shape, wSeg = 64, hSeg = 40) {
  const g = new THREE.SphereGeometry(1, wSeg, hSeg)
  g.rotateX(Math.PI / 2)
  const pos = g.attributes.position as THREE.BufferAttribute
  const d = new THREE.Vector3(), p = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize()
    f(d, p)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  g.computeVertexNormals()
  smoothSeams(g)
  return g
}

/** вершини на шві UV дубльовані — усереднюємо їхні нормалі, щоб не було світлової «борозни» */
function smoothSeams(g: THREE.BufferGeometry) {
  const pos = g.attributes.position as THREE.BufferAttribute
  const nor = g.attributes.normal as THREE.BufferAttribute
  const groups = new Map<string, number[]>()
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`
    const arr = groups.get(k)
    if (arr) arr.push(i)
    else groups.set(k, [i])
  }
  const n = new THREE.Vector3(), t = new THREE.Vector3()
  for (const idx of groups.values()) {
    if (idx.length < 2) continue
    n.set(0, 0, 0)
    for (const i of idx) n.add(t.fromBufferAttribute(nor, i))
    n.normalize()
    for (const i of idx) nor.setXYZ(i, n.x, n.y, n.z)
  }
}

/** фарбує вершини: fn отримує позицію і нормаль у просторі геометрії */
export function colorize(g: THREE.BufferGeometry, fn: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color) {
  const pos = g.attributes.position as THREE.BufferAttribute
  const nor = g.attributes.normal as THREE.BufferAttribute
  const col = new Float32Array(pos.count * 3)
  const p = new THREE.Vector3(), n = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    const c = fn(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i))
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
}

/**
 * Матеріал одного шару шерсті. Шерстинки малюються процедурно: у кожній клітинці UV —
 * кружечок, що звужується до кінчика. Край згладжено через fwidth, тож здалеку шерсть
 * плавно зливається в оксамит, а не мерехтить, як при різкому alpha test.
 */
function shellMaterial(t: number, density: [number, number]) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, transparent: true, depthWrite: false,
  })
  // коріння темніше за кінчики: так шерсть отримує об'єм
  m.color.setScalar(0.8 + 0.22 * t)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = { value: t }
    sh.uniforms.uDensity = { value: new THREE.Vector2(density[0], density[1]) }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFurUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFurUv = uv;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vFurUv;
uniform float uT;
uniform vec2 uDensity;
float furHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <alphatest_fragment>', `
{
  vec2 g = vFurUv * uDensity;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float h = furHash(cell);
  vec2 center = 0.5 + (vec2(furHash(cell + 3.1), furHash(cell + 7.7)) - 0.5) * 0.45;
  float d = length(f - center);
  // довжина шерстинки 40…100% від повної; кінчик тонший
  float len = 0.4 + 0.6 * h;
  float r = 0.5 * (1.0 - uT / len);
  float aa = max(fwidth(g.x), fwidth(g.y)) * 0.8 + 0.02;
  float a = uT > len ? 0.0 : smoothstep(r + aa, r - aa, d);
  // здалеку (aa велике) шерстинки розчиняються в рівний напівпрозорий шар
  float far = clamp(aa * 1.4 - 0.25, 0.0, 1.0);
  a = mix(a, (1.0 - uT) * (1.0 - uT) * 0.6, far);
  diffuseColor.a *= a;
  diffuseColor.rgb *= 0.92 + 0.16 * furHash(cell + 17.0);
  if (diffuseColor.a < 0.004) discard;
}`)
      .replace('#include <dithering_fragment>', `
{
  // світлий ореол на контурі — як у справжньої пухнастої шерсті проти світла
  float rim = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.2);
  gl_FragColor.rgb += gl_FragColor.rgb * rim * (0.25 + 0.35 * uT);
}
#include <dithering_fragment>`)
  }
  m.customProgramCacheKey = () => 'fur-shell-v2'
  return m
}

export interface FurOpts {
  /** довжина шерсті */
  len: number
  layers: number
  /** густота шерсті: ×64 шерстинок уздовж обхвату та довжини */
  repeat: [number, number]
  /** куди зачесана шерсть (кінчики зміщуються квадратично) */
  comb: THREE.Vector3
  /** множник довжини в точці — для розеток, «спідниці» довгошерстих */
  lenAt?: (p: THREE.Vector3, n: THREE.Vector3) => number
  /** власний напрямок зачісування в точці */
  combAt?: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Vector3) => void
}

/** основа + шари-оболонки; кожен наступний шар пропускає лише довші шерстинки */
export function furry(g: THREE.BufferGeometry, o: FurOpts) {
  const group = new THREE.Group()
  const baseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  baseMat.color.setScalar(0.8)
  const base = new THREE.Mesh(g, baseMat)
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  // скільки шерстинок уздовж обхвату та довжини
  const density: [number, number] = [o.repeat[0] * 64, o.repeat[1] * 64]

  const pos = g.attributes.position as THREE.BufferAttribute
  const nor = g.attributes.normal as THREE.BufferAttribute
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3()
  const lens = new Float32Array(pos.count)
  const combs = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    n.fromBufferAttribute(nor, i)
    lens[i] = o.len * (o.lenAt ? o.lenAt(p, n) : 1)
    c.copy(o.comb)
    o.combAt?.(p, n, c)
    // зачісування не повинно заганяти кінчики всередину тіла
    const into = c.dot(n)
    if (into < 0) c.addScaledVector(n, -into * 0.8)
    combs.set([c.x, c.y, c.z], i * 3)
  }

  for (let l = 1; l <= o.layers; l++) {
    const t = l / o.layers
    const arr = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const L = lens[i]
      arr[i * 3] = pos.getX(i) + nor.getX(i) * L * t + combs[i * 3] * L * t * t
      arr[i * 3 + 1] = pos.getY(i) + nor.getY(i) * L * t + combs[i * 3 + 1] * L * t * t
      arr[i * 3 + 2] = pos.getZ(i) + nor.getZ(i) * L * t + combs[i * 3 + 2] * L * t * t
    }
    const sg = new THREE.BufferGeometry()
    sg.setIndex(g.index)
    sg.setAttribute('position', new THREE.BufferAttribute(arr, 3))
    sg.setAttribute('normal', g.attributes.normal)
    sg.setAttribute('uv', g.attributes.uv)
    sg.setAttribute('color', g.attributes.color)
    const shell = new THREE.Mesh(sg, shellMaterial(t, density))
    // прозорі шари — від коріння до кінчиків; самозатінення вимкнене (воно теж мерехтіло)
    shell.renderOrder = l
    shell.receiveShadow = false
    group.add(shell)
  }
  return group
}
