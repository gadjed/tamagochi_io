// Лише для розробки: /?gallery — сітка випадкових тваринок, щоб оцінювати модель
// Параметри: seed=N (перша тваринка), rot=радіани (поворот), close=1 (крупніше), n=кількість
import * as THREE from 'three'
import { SPECIES, type Species } from './config'
import { describeLook, rollLook, seeded } from './look'
import { CageView } from './scene/cageView'
import { CatModel } from './scene/catModel'
import { makeCreature, type Creature } from './scene/creature'
import type { World } from './scene/world'

export function gallery(world: World) {
  const q = new URLSearchParams(location.search)
  const seed = Number(q.get('seed') ?? 1)
  const rot = Number(q.get('rot') ?? 0.5)
  const close = q.has('close')
  const n = Number(q.get('n') ?? (close ? 2 : 10))
  const species = q.get('species') as Species | null
  world.updateLight(new Date(2026, 5, 1, 13))
  const stage = new CageView({ id: 0, slot: 0, size: 2, style: 0, table: 0, tiers: 0, owned: [], poops: [], dirt: 0, water: 100, hay: 100 })
  world.scene.add(stage.root)

  if (q.has('cat')) {
    // котики різних окрасів у різних позах
    const poses = (q.get('poses') ?? 'walk,sit,play,sleep').split(',')
    const gap = Number(q.get('gap') ?? 5.5)
    const cats = poses.map((pose, i) => {
      const c = new CatModel(seed + i)
      c.root.position.set((i - (poses.length - 1) / 2) * gap, 0, 0)
      c.root.rotation.y = rot
      c.root.scale.setScalar(0.9)
      world.scene.add(c.root)
      return { c, pose }
    })
    const zoom = Number(q.get('zoom') ?? 1)
    world.camera.position.set(0, 6 / zoom, 14 / zoom)
    world.camera.lookAt(0, 1.2, 0)
    let tt = 0
    const loop = () => {
      tt += 0.016
      cats.forEach(({ c, pose }) => c.animate(0.016, { action: pose, speed: pose === 'walk' ? 2 : 0, t: tt + 0.3, pitch: 0.4 }))
      world.renderer.render(world.scene, world.camera)
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
    return
  }
  const pets: Creature[] = []
  const pose = q.get('pose') ?? 'idle'
  const labels: { el: HTMLDivElement; at: THREE.Vector3 }[] = []
  const cols = close ? n : 4
  for (let i = 0; i < n; i++) {
    const all = Object.keys(SPECIES) as Species[]
    const sp: Species = species ?? all[i % all.length]
    const look = rollLook(sp, seeded(seed + i))
    const pet = makeCreature(sp, look, i % 2 ? 'f' : 'm')
    const c = i % cols, r = Math.floor(i / cols)
    const x = (c - (cols - 1) / 2) * (close ? 2.6 : 2.3)
    const z = close ? 1 : 1.6 - r * 2.6
    pet.root.position.set(x, 0, z)
    pet.root.rotation.y = rot
    world.scene.add(pet.root)
    pets.push(pet)
    const el = document.createElement('div')
    el.className = 'gallery-label'
    el.textContent = `#${seed + i} ${describeLook(look)}`
    document.body.append(el)
    labels.push({ el, at: new THREE.Vector3(x, -0.25, z + 0.9) })
  }
  const cam = world.camera
  if (close) {
    cam.position.set(0, 2.2, 5.2)
    cam.lookAt(0, 0.7, 1)
  } else {
    cam.position.set(0, 7, 10.5)
    cam.lookAt(0, 0.4, 0.3)
  }
  const style = document.createElement('style')
  style.textContent = '.gallery-label{position:fixed;transform:translateX(-50%);font:11px system-ui;background:#fffd;padding:2px 6px;border-radius:6px;max-width:220px;text-align:center}'
  document.head.append(style)

  let t = 0
  let last = performance.now()
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    t += dt
    pets.forEach((p) => p.animate(dt, { speed: 0, emotion: 'calm', action: pose, t, actT: t, fur: 100 }))
    world.renderer.render(world.scene, cam)
    for (const l of labels) {
      const v = l.at.clone().project(cam)
      l.el.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`
      l.el.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
