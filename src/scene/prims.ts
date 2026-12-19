import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function mat(color: number, roughness = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness })
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material | number) {
  const out = new THREE.Mesh(geo, typeof m === 'number' ? mat(m) : m)
  out.castShadow = true
  out.receiveShadow = true
  return out
}

/** однакові геометрії — спільні: менше пам'яті й завантажень у GPU */
const geoCache = new Map<string, THREE.BufferGeometry>()
function cached<G extends THREE.BufferGeometry>(key: string, make: () => G): G {
  let g = geoCache.get(key)
  if (!g) { g = make(); geoCache.set(key, g) }
  return g as G
}

/** скільки сегментів довкола: дрібним деталям (очі, носики, подушечки) вистачає й кількох */
function segs(r: number, max = 28) {
  return r < 0.03 ? 8 : r < 0.08 ? 12 : r < 0.2 ? 18 : r < 0.6 ? 24 : max
}

export function ball(m: THREE.Material | number, r: number, sx = 1, sy = 1, sz = 1) {
  const w = segs(r * Math.max(sx, sy, sz)), h = Math.max(6, Math.round(w * 0.7))
  const o = mesh(cached(`s${r}:${w}`, () => new THREE.SphereGeometry(r, w, h)), m)
  o.scale.set(sx, sy, sz)
  return o
}

export function box(m: THREE.Material | number, w: number, h: number, d: number) {
  return mesh(cached(`b${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d)), m)
}

export function cyl(m: THREE.Material | number, rTop: number, rBot: number, h: number, open = false) {
  const n = segs(Math.max(rTop, rBot))
  return mesh(cached(`c${rTop}:${rBot}:${h}:${n}:${open}`, () => new THREE.CylinderGeometry(rTop, rBot, h, n, 1, open)), m)
}

export function capsule(m: THREE.Material | number, r: number, len: number) {
  return mesh(cached(`k${r}:${len}`, () => new THREE.CapsuleGeometry(r, len, 6, 14)), m)
}

/** багато однакових деталей (перекладини, планки, соломинки) — в один меш: один виклик малювання замість десятків.
 * Деталі задані в осях спільного батька; матеріал — першої */
export function merged(parts: THREE.Mesh[], m?: THREE.Material): THREE.Mesh {
  const geos = parts.map((p) => {
    p.updateMatrix()
    const g = p.geometry.clone()
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    return (g.index ? g.toNonIndexed() : g).applyMatrix4(p.matrix)
  })
  const out = mesh(mergeGeometries(geos)!, m ?? (parts[0].material as THREE.Material))
  for (const g of geos) g.dispose()
  return out
}

export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z)
  return o
}
