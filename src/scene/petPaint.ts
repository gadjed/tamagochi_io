// Розфарбування шерсті: окрас обчислюється для кожної вершини за її місцем на тілі
import * as THREE from 'three'
import type { Species } from '../config'
import type { Look } from '../look'

/** 3D value noise з власним зерном: −1…1 */
export function makeNoise(seed: number) {
  const perm = new Uint8Array(512)
  let a = seed >>> 0
  const r = () => ((a = (Math.imul(a ^ (a >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296)
  const p = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]
  const h = (x: number, y: number, z: number) => perm[perm[perm[x & 255] + (y & 255)] + (z & 255)] / 127.5 - 1
  const s = (t: number) => t * t * (3 - 2 * t)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const n = (x: number, y: number, z: number) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z)
    const fx = s(x - X), fy = s(y - Y), fz = s(z - Z)
    return lerp(
      lerp(lerp(h(X, Y, Z), h(X + 1, Y, Z), fx), lerp(h(X, Y + 1, Z), h(X + 1, Y + 1, Z), fx), fy),
      lerp(lerp(h(X, Y, Z + 1), h(X + 1, Y, Z + 1), fx), lerp(h(X, Y + 1, Z + 1), h(X + 1, Y + 1, Z + 1), fx), fy),
      fz,
    )
  }
  /** два октави — плями з нерівними краями */
  return (x: number, y: number, z: number) => n(x, y, z) * 0.7 + n(x * 2.3 + 7, y * 2.3, z * 2.3) * 0.3
}

export type Part = 'body' | 'head' | 'ear' | 'leg' | 'tail'

/**
 * Координати точки для окрасу.
 * u: −1 хвіст … +1 ніс (для голови — потилиця … ніс), v: −1 низ … +1 верх, x: −1 ліво … +1 право.
 * p — точка в просторі тіла (спільному для тулуба й голови), щоб плями переходили з тулуба на голову.
 */
export interface Spot { u: number; v: number; x: number; p: THREE.Vector3 }

const sm = THREE.MathUtils.smoothstep

export function makePainter(look: Look, species: Species) {
  const noise = makeNoise(look.noise)
  const main = new THREE.Color(look.main)
  const light = new THREE.Color(look.light)
  const second = new THREE.Color(look.second)
  const white = new THREE.Color(look.white)
  const out = new THREE.Color()
  const tmp = new THREE.Color()
  const bellyAmt = species === 'guinea' ? (look.pattern === 'agouti' ? 0.75 : 0.35)
    : species === 'rabbit' ? (look.pattern === 'agouti' ? 0.9 : 0.45)
    : 1
  // зсуви, щоб у кожної тваринки плями лежали по-своєму
  const o = (look.noise % 1000) / 37

  const nz = (p: THREE.Vector3, f: number, off = 0) => noise(p.x * f + o + off, p.y * f + off, p.z * f - o)
  /** м'який поріг: плями з розмитим краєм у кілька відсотків */
  const edge = (v: number, at: number, soft = 0.06) => sm(v, at - soft, at + soft)

  function base(s: Spot) {
    const belly = sm(-s.v, 0.05, 0.6) * bellyAmt
    return out.copy(main).lerp(light, belly)
  }

  function agouti(s: Spot, part: Part) {
    base(s)
    out.lerp(second, sm(s.v, 0.15, 0.95) * 0.5)
    // кожна шерстинка з темним кінчиком — дрібне «перчення»
    const tick = edge(nz(s.p, 22), 0.25, 0.15)
    out.lerp(second, tick * 0.35 * sm(s.v, -0.4, 0.3))
    if (species === 'chinchilla') {
      // шиншила: м'який перехід від темної спини до білого черевця, без «перчення» на морді
      return out.lerp(light, sm(-s.v, -0.1, 0.4) * 0.9)
    }
    if (species === 'hamster' && part === 'head') {
      // темні «мітки» на щоках золотистого хом'яка
      const cheek = sm(Math.abs(s.x), 0.45, 0.75) * sm(-s.v, -0.15, 0.15) * sm(s.u, -0.2, 0.2)
      out.lerp(second, cheek * 0.65)
      out.lerp(light, sm(-s.v, 0.3, 0.7) * 0.8)
    }
    return out
  }

  function paint(part: Part, s: Spot): THREE.Color {
    const L = look
    switch (L.pattern) {
      case 'self':
        return base(s)
      case 'agouti':
        return agouti(s, part)
      case 'banded': {
        base(s)
        if (part === 'body') {
          const band = 0.32 + nz(s.p, 3) * 0.12
          const w = 1 - edge(Math.abs(s.u - 0.1), band, 0.05)
          out.lerp(white, w)
        }
        return out.lerp(white, sm(-s.v, 0.3, 0.75))
      }
      case 'spot': {
        const n = nz(s.p, 2.2)
        const colored = edge(n, part === 'head' ? -0.35 : 0.05, 0.04)
        out.copy(white).lerp(tmp.copy(main), colored)
        if (part === 'head') out.lerp(white, (1 - sm(Math.abs(s.x), 0.06, 0.16)) * sm(s.v, -0.2, 0.2) * sm(s.u, 0.2, 0.5))
        return out
      }
      case 'roan': {
        base(s)
        if (part === 'head' || part === 'ear') return out
        const speck = edge(nz(s.p, 30), -0.15, 0.1)
        return out.lerp(white, speck * 0.85 * (0.4 + 0.6 * sm(s.u, 0.7, -0.3)))
      }
      case 'dutch': {
        if (part === 'ear') return out.copy(main)
        if (part === 'leg') return out.copy(s.u > 0 ? white : main)
        if (part === 'head') {
          // біла проточина по центру морди, кольорові «окуляри» на щоках
          const blaze = (1 - edge(Math.abs(s.x), 0.17 + s.u * 0.08, 0.04)) * sm(s.u, -0.3, 0.2)
          const chin = sm(-s.v, 0.25, 0.45) * sm(s.u, 0, 0.4)
          out.copy(main).lerp(white, Math.max(blaze, chin))
          return out
        }
        const cut = -0.05 + nz(s.p, 2.5) * 0.06
        return out.copy(main).lerp(white, edge(s.u, cut, 0.03))
      }
      case 'tort': {
        base(s)
        const n = nz(s.p, 2.6)
        out.lerp(tmp.copy(second), edge(n, 0, 0.04))
        return out
      }
      case 'tricolor': {
        const n1 = nz(s.p, 2.1), n2 = nz(s.p, 2.8, 31)
        out.copy(main).lerp(tmp.copy(second), edge(n2, 0, 0.04))
        const wt = edge(n1, 0.12, 0.04)
        out.lerp(white, wt)
        if (part === 'ear') out.copy(second)
        return out
      }
      case 'himalayan': {
        out.copy(white).lerp(tmp.copy(light), 0.25)
        if (part === 'ear') return out.copy(second)
        if (part === 'leg') return out.lerp(second, 0.8)
        // темна «маска» на носі розмита до очей
        if (part === 'head') out.lerp(second, sm(s.u, 0.55, 0.92) * sm(-Math.abs(s.x), -0.75, -0.2) * 0.95)
        return out
      }
    }
  }

  /** колір лапок, носа, вух зсередини */
  const skinFor = (part: 'nose' | 'pad' | 'inner') => {
    const c = new THREE.Color(look.skin)
    if (look.pattern === 'himalayan' && part !== 'inner') return c.lerp(second, 0.75)
    if (part === 'nose') c.multiplyScalar(0.92)
    return c
  }

  return { paint, skinFor }
}
