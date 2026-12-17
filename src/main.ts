import * as THREE from 'three'
import './style.css'
import { Brain, type FoodDrop, type HandInfo } from './brain'
import { CAGE, FOODS, SPOTS, type FoodId } from './config'
import { Hand } from './scene/hand'
import { ballMesh, Equipment, foodMesh, poopMesh, tubMesh } from './scene/items'
import { sound } from './sound'
import { PetModel } from './scene/petModel'
import { World } from './scene/world'
import { applyOffline, attemptTrick, clamp, eat, isSick, mood, tickNeeds, trickBlocker } from './sim'
import { load, newGame, persist, wipe, type Save } from './state'
import { startScreen, UI } from './ui'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const world = new World(canvas)
world.renderer.render(world.scene, world.camera)

const saved = load()
if (saved) run(saved)
else startScreen((species, name) => run(newGame(species, name)))

function run(s: Save) {
  let resetting = false
  const save = () => { if (!resetting) persist(s) }

  const away = (Date.now() - s.lastSeen) / 1000
  applyOffline(s, away)
  save()

  const eq = new Equipment()
  eq.sync(s)
  world.scene.add(eq.root)

  const hand = new Hand()
  world.scene.add(hand.root)

  const pet = new PetModel(s.species, s.seed)
  world.scene.add(pet.root)

  const tub = tubMesh(s.species)
  world.scene.add(tub)

  const toy = ballMesh()
  const toyVel = new THREE.Vector3()
  toy.position.set(0, 0.34, 1.6)
  world.scene.add(toy)

  const foods: FoodDrop[] = []
  const poopRoot = new THREE.Group()
  world.scene.add(poopRoot)
  const addPoopMesh = (p: { x: number; z: number }) => {
    const m = poopMesh()
    m.position.set(p.x, 0, p.z)
    poopRoot.add(m)
  }
  s.poops.forEach(addPoopMesh)

  const ui = new UI(
    s,
    () => { resetting = true; wipe(); location.reload() },
    () => { eq.sync(s); save() },
    (id) => {
      const no = trickBlocker(s)
      if (no) return ui.toast(no)
      if (!brain.free) return ui.toast(`${s.name} зараз зайнята, зачекай`)
      const ok = attemptTrick(s, id, Math.random())
      brain.performTrick(ok ? id : 'confused')
      sound.play(ok ? 'success' : 'fail')
      ui.toast(ok ? '🎉 Вийшло! +4 🪙' : `${s.name} не зрозуміла. Спробуй ще`)
      ui.renderTricks()
      save()
    },
  )
  if (away > 1800) ui.toast(`З поверненням! ${s.name} чекає на тебе`)

  const useFood = (id: FoodId) => {
    if (id !== 'pellets') s.inventory[id] = Math.max(0, (s.inventory[id] ?? 0) - 1)
    ui.renderFoods()
  }

  const brain = new Brain(s, eq, foods, toy.position, {
    ate(id, fromHand) {
      const hungry = s.stats.satiety < 40
      if (fromHand) useFood(id)
      const found = eat(s, id)
      s.stats.trust = clamp(s.stats.trust + (id === s.hated ? 0 : fromHand ? 6 : 1.5))
      if (hungry) s.coins += 5
      if (fromHand) s.coins += 3
      if (found === 'fav') ui.toast(`💛 ${FOODS[id].name} — улюблена їжа!`)
      else if (found === 'hated') ui.toast(`🤢 Фу! ${FOODS[id].name} — ненависна їжа`)
      else if (hungry) ui.toast(`${FOODS[id].icon} Смакота! +5 🪙`)
      save()
    },
    takeFood(drop) {
      foods.splice(foods.indexOf(drop), 1)
      world.scene.remove(drop.mesh)
    },
    poop(x, z) {
      const p = {
        x: THREE.MathUtils.clamp(x, -CAGE.halfW + 0.3, CAGE.halfW - 0.3),
        z: THREE.MathUtils.clamp(z, -CAGE.halfD + 0.3, CAGE.halfD - 0.3),
      }
      s.poops.push(p)
      addPoopMesh(p)
    },
    say: (msg) => ui.toast(msg),
  })

  // ---- курсор → точка в клітці
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  const cursor = new THREE.Vector3(0, 0, 2)
  const prev = cursor.clone()
  let inside = false
  let pressed = false
  let pressAt = 0
  let overPet = false
  let grab = false
  let speed = 0

  const locate = (e: PointerEvent) => {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
    inside = true
  }

  const dropFood = () => {
    const id = ui.food
    if (ui.count(id) <= 0) return
    if (s.owned.includes('hayrack') && id === 'hay' && s.hay < 95 &&
        Math.hypot(cursor.x - SPOTS.hayrack.x, cursor.z - SPOTS.hayrack.z) < 1.5) {
      useFood(id)
      s.hay = clamp(s.hay + 50)
      return ui.toast('🌾 Сінницю поповнено')
    }
    if (foods.length >= 6) return ui.toast('На підлозі вже забагато їжі')
    useFood(id)
    const mesh = foodMesh(id)
    mesh.position.set(cursor.x, 0, cursor.z)
    mesh.rotation.y = Math.random() * Math.PI
    world.scene.add(mesh)
    foods.push({ id, x: cursor.x, z: cursor.z, mesh })
  }

  const scoopAt = () => {
    for (let i = s.poops.length - 1; i >= 0; i--) {
      const p = s.poops[i]
      if (Math.hypot(p.x - cursor.x, p.z - cursor.z) < 0.6) {
        s.poops.splice(i, 1)
        poopRoot.remove(poopRoot.children[i])
        s.coins += 2
        s.dirt = clamp(s.dirt - 2)
      }
    }
  }

  canvas.addEventListener('pointermove', locate)
  canvas.addEventListener('pointerleave', () => { inside = false })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    locate(e)
    updateCursor()
    canvas.setPointerCapture(e.pointerId)
    pressed = true
    pressAt = performance.now()
    grab = overPet
    if (ui.tool === 'scoop') scoopAt()
    if (ui.tool === 'medicine' && overPet) {
      if (!isSick(s)) ui.toast(`${s.name} не хворіє, ліки не потрібні`)
      else if (s.coins < 15) ui.toast('Бракує монет на ліки. Годуй, напувай і прибирай — одужає й так')
      else {
        s.coins -= 15
        s.stats.health = clamp(s.stats.health + 35)
        s.stats.trust = clamp(s.stats.trust - 3)
        ui.toast('💊 Гірко, але корисно')
        save()
      }
    }
  })
  const release = (e: PointerEvent) => {
    if (!pressed || e.button > 0) return
    pressed = false
    if (e.type === 'pointerup' && ui.tool === 'food' && performance.now() - pressAt < 300) dropFood()
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)

  function updateCursor() {
    ray.setFromCamera(ndc, world.camera)
    const petHit = ray.intersectObject(pet.hitbox)[0]
    overPet = !!petHit
    if (petHit && (ui.tool === 'hand' || ui.tool === 'bath' || ui.tool === 'medicine')) {
      // рука ковзає по шерсті: швидкість цього руху і є ласка
      cursor.set(petHit.point.x, 0.95, petHit.point.z)
      return
    }
    if (ui.tool === 'water' && ray.intersectObject(eq.drinker, true).length > 0) {
      cursor.set(eq.drinker.position.x + 0.3, s.owned.includes('bottle') ? 2.4 : 0.2, eq.drinker.position.z)
      return
    }
    if (ray.ray.intersectPlane(floorPlane, hit)) {
      cursor.set(
        THREE.MathUtils.clamp(hit.x, -CAGE.halfW + 0.2, CAGE.halfW - 0.2), 0,
        THREE.MathUtils.clamp(hit.z, -CAGE.halfD + 0.2, CAGE.halfD - 0.2),
      )
    }
  }

  function updateBall(dt: number) {
    toy.visible = s.owned.includes('ball')
    if (!toy.visible) return
    const p = toy.position
    const dx = p.x - brain.x, dz = p.z - brain.z
    const d = Math.hypot(dx, dz)
    if (d < 0.95 && brain.speed > 0 && toyVel.length() < 1.5) {
      toyVel.set(dx / (d || 1), 0, dz / (d || 1)).multiplyScalar(5.5)
    }
    p.addScaledVector(toyVel, dt)
    toyVel.multiplyScalar(Math.exp(-1.6 * dt))
    for (const [axis, lim] of [['x', CAGE.halfW - 0.4], ['z', CAGE.halfD - 0.4]] as const) {
      if (Math.abs(p[axis]) > lim) {
        p[axis] = Math.sign(p[axis]) * lim
        toyVel[axis] *= -0.7
      }
    }
    toy.rotation.x += toyVel.z * dt / 0.34
    toy.rotation.z -= toyVel.x * dt / 0.34
  }

  let last = performance.now()
  let t = 0
  let saveIn = 5
  let incomeIn = 20
  let lightIn = 60

  const handAt = new THREE.Vector3()
  let lastKind = brain.act.kind
  function soundFor() {
    const { kind, phase } = brain.act
    if (kind !== lastKind) {
      if (kind === 'flee' || kind === 'held') sound.play('squeak', 1)
      if (kind === 'beg') sound.play('happy', 3)
      if (lastKind === 'poop') sound.play('plop')
      lastKind = kind
    }
    if (phase !== 'do') return
    if (kind === 'eat' || kind === 'eatHand' || kind === 'hay' || kind === 'chew') sound.play('crunch', 0.55)
    if (kind === 'drink') sound.play('slurp', 0.35)
    if (kind === 'wheel') sound.play('creak', 0.6)
    if (kind === 'petted' && speed > 0.3) sound.play('purr', 0.9)
    if (kind === 'bath' && speed > 0.3) sound.play(s.species === 'hamster' ? 'sand' : 'splash', 0.45)
  }
  addEventListener('pointerdown', () => sound.unlock(), true)
  addEventListener('keydown', () => sound.unlock(), true)

  function step(dt: number) {
    t += dt
    updateCursor()
    const raw = prev.distanceTo(cursor) / dt
    speed += (Math.min(raw, 40) - speed) * (1 - Math.exp(-10 * dt))
    if (pressed && ui.tool === 'scoop') {
      s.dirt = clamp(s.dirt - prev.distanceTo(cursor) * 0.9)
      scoopAt()
    }
    if (pressed && ui.tool === 'water' &&
        Math.hypot(cursor.x - eq.drinker.position.x, cursor.z - eq.drinker.position.z) < 1.2) {
      s.water = clamp(s.water + 40 * dt)
    }
    prev.copy(cursor)

    const info: HandInfo = {
      x: cursor.x, z: cursor.z, speed, inside, pressed, overPet, grab,
      tool: ui.tool, food: ui.tool === 'food' && ui.count(ui.food) > 0 ? ui.food : null,
    }
    tickNeeds(s, dt, brain.asleep)
    brain.update(dt, info)
    grab = false
    soundFor()
    tub.visible = brain.act.kind === 'bath'
    tub.position.set(brain.x, 0, brain.z)
    updateBall(dt)
    eq.update(s)
    world.setDirt(s.dirt)

    pet.root.position.set(brain.x, brain.y, brain.z)
    pet.root.rotation.y = brain.heading
    const inWheel = brain.act.kind === 'wheel' && brain.act.phase === 'do'
    const emotion = brain.emotion()
    pet.animate(dt, { speed: inWheel ? 3 : brain.speed, emotion, action: brain.anim(), t, actT: brain.act.t, fur: s.stats.fur })

    hand.root.visible = inside
    handAt.copy(cursor)
    if (brain.act.kind === 'held') handAt.set(brain.x, brain.y, brain.z)
    hand.update(dt, handAt, ui.tool, info.food, pressed, t)

    if ((incomeIn -= dt) <= 0) {
      incomeIn = 20
      if (mood(s) > 70) s.coins += 3
    }
    if ((saveIn -= dt) <= 0) { saveIn = 5; save() }
    if ((lightIn -= dt) <= 0) { lightIn = 60; world.updateLight() }
    ui.update(emotion)
  }

  function frame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    step(dt)
    world.controls.update()
    world.renderer.render(world.scene, world.camera)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)

  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now()
      save()
    } else if (hiddenAt) {
      const before = s.poops.length
      applyOffline(s, (Date.now() - hiddenAt) / 1000)
      s.poops.slice(before).forEach(addPoopMesh)
      hiddenAt = 0
    }
  })
  addEventListener('pagehide', save)

  if (import.meta.env.DEV) {
    Object.assign(window, { __game: { s, brain, ui, eq, world, foods, step, sound } })
  }
}
