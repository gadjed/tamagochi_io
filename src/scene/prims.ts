import * as THREE from 'three'

export function mat(color: number, roughness = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness })
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material | number) {
  const out = new THREE.Mesh(geo, typeof m === 'number' ? mat(m) : m)
  out.castShadow = true
  out.receiveShadow = true
  return out
}

export function ball(m: THREE.Material | number, r: number, sx = 1, sy = 1, sz = 1) {
  const o = mesh(new THREE.SphereGeometry(r, 28, 20), m)
  o.scale.set(sx, sy, sz)
  return o
}

export function box(m: THREE.Material | number, w: number, h: number, d: number) {
  return mesh(new THREE.BoxGeometry(w, h, d), m)
}

export function cyl(m: THREE.Material | number, rTop: number, rBot: number, h: number, open = false) {
  return mesh(new THREE.CylinderGeometry(rTop, rBot, h, 28, 1, open), m)
}

export function capsule(m: THREE.Material | number, r: number, len: number) {
  return mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m)
}

export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z)
  return o
}
