import * as THREE from 'three'
import './style.css'
import { Brain, zoneOf, type Env, type FoodDrop, type HandInfo } from './brain'
import { CatBrain, type CatEvent } from './cat'
import {
  CAGE_PRICE, EXPAND_PRICE, FOODS, MAX_CAGES, SLOT_STEP, SPECIES, TIER_PRICE, type FoodId, type Species,
} from './config'
import { checkAchievements, describeNews, rollDay, track, type GoalEvent, type GoalNews } from './goals'
import type { Look } from './look'
import { CAT_BOWL, CAT_WATER, FLOOR_Y, type Apartment } from './scene/apartment'
import { CageView } from './scene/cageView'
import { CatModel } from './scene/catModel'
import { Hand } from './scene/hand'
import { ballMesh, foodMesh, poopMesh, tubMesh } from './scene/items'
import { PetModel } from './scene/petModel'
import { World } from './scene/world'
import {
  applyOffline, attemptTrick, clamp, eat, growth, homesick, isAdult, isSick, mixed, mood, overcrowd, pregnancyProgress,
  stress, tickCage, tickNeeds, trickBlocker,
} from './sim'
import { conceive, crowdDrift, dueNow, giveBirth, meet, relKey, type Meeting } from './social'
import { sound, type Voice } from './sound'
import {
  cageBlocker, cageById, canPay, load, makeCage, makePet, newGame, pay, persist, wipe, type Cage, type Pet, type Save,
} from './state'
import { petIcon, startScreen, UI } from './ui'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const world = new World(canvas)
world.renderer.render(world.scene, world.camera)

const q = new URLSearchParams(location.search)
const saved = load()
if (import.meta.env.DEV && q.has('gallery')) {
  void import('./gallery').then((m) => m.gallery(world))
} else if (import.meta.env.DEV && q.has('quick')) {
  // лише для розробки: /?quick=guinea&seed=5 або /?quick=demo&force=spar — одразу в гру, без збереження
  void import('./devScenes').then((m) => {
    const { s, after } = m.devSave(q)
    world.updateLight(new Date(2026, 5, 1, 13))
    run(s, false, after)
  })
} else if (saved) run(saved)
else {
  const preview = startPreview()
  startScreen(
    (species, name, look, sex) => {
      preview.stop()
      run(newGame(species, name, Math.random, look, sex))
    },
    (species, look) => preview.show(species, look),
  )
}

/** тваринка крупним планом у порожній клітці, поки гравець обирає вигляд */
function startPreview() {
  let pet: PetModel | null = null
  let alive = true
  let t = 0
  let last = performance.now()
  const cam = world.camera
  const stage = new CageView({ id: 0, slot: 0, size: 0, tiers: 0, style: 0, table: 0, owned: [], poops: [], dirt: 0, water: 100, hay: 100 })
  world.scene.add(stage.root)
  cam.position.set(-1.4, 2.5, 6.6)
  cam.lookAt(-1.4, 0.75, 1)
  const loop = (now: number) => {
    if (!alive) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    t += dt
    if (pet) {
      pet.root.rotation.y = Math.sin(t * 0.5) * 0.9
      pet.animate(dt, { speed: 0, emotion: 'calm', action: 'idle', t, actT: t, fur: 100 })
    }
    world.renderer.render(world.scene, cam)
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  const drop = () => {
    if (!pet) return
    stage.inner.remove(pet.root)
    pet.dispose()
  }
  return {
    show(species: Species, look: Look) {
      drop()
      pet = new PetModel(species, look)
      pet.root.position.set(0, 0, 1.2)
      stage.inner.add(pet.root)
    },
    stop() {
      alive = false
      drop()
      world.scene.remove(stage.root)
      cam.position.set(0, 8, 14.5)
      world.controls.update()
    },
  }
}

/** клітка або квартира (для вигулу) */
type AreaView = CageView | Apartment

interface CageEnt {
  cage: Cage
  view: AreaView
  foods: FoodDrop[]
  toy: THREE.Object3D
  toyVel: THREE.Vector3
  label: HTMLDivElement | null
  crowdWarned: boolean
  mixWarned: boolean
}

interface PetEnt {
  pet: Pet
  brain: Brain
  model: PetModel
  tub: THREE.Object3D
  ce: CageEnt
  lastKind: string
  wasHeld: boolean
  homeWarned: boolean
}

export interface Game {
  s: Save
  pets: Map<number, PetEnt>
  cages: Map<number, CageEnt>
  world: World
  ui: UI
  cat: CatBrain
  /** лише для розробки: одразу почати зустріч потрібного виду */
  forceMeet(a: number, b: number, what: Meeting): void
  /** лише для розробки: випустити на вигул */
  release(petId: number, x: number, z: number): void
}

function run(s: Save, persistent = true, after?: (g: Game) => void) {
  let resetting = !persistent
  const save = () => { if (!resetting) persist(s) }

  const away = (Date.now() - s.lastSeen) / 1000
  applyOffline(s, away)
  rollDay(s, new Date())
  save()

  const apt = world.apartment
  const cages = new Map<number, CageEnt>()
  const pets = new Map<number, PetEnt>()
  const room: CageEnt = {
    cage: apt.cage, view: apt, foods: [], toy: new THREE.Group(), toyVel: new THREE.Vector3(),
    label: null, crowdWarned: false, mixWarned: false,
  }
  const areas = () => [...cages.values(), room]
  const petsOf = (ce: CageEnt) => [...pets.values()].filter((pe) => pe.ce === ce)
  const crowdOf = (ce: CageEnt) => (ce === room ? 0 : overcrowd(s, ce.cage))
  const stressOf = (ce: CageEnt) => (ce === room ? 0 : stress(s, ce.cage))
  const viewOf = (ce: CageEnt) => ce.view as CageView

  const ui = new UI(s, {
    reset() { resetting = true; wipe(); location.reload() },
    change() { cages.forEach((ce) => viewOf(ce).sync()); save() },
    trick(id) {
      const pe = pets.get(s.selected)
      if (!pe) return
      const no = trickBlocker(pe.pet)
      if (no) return ui.toast(no)
      if (!pe.brain.free) return ui.toast(`${pe.pet.name} зараз зайнята, зачекай`)
      const ok = attemptTrick(s, pe.pet, id, Math.random())
      pe.brain.performTrick(ok ? id : 'confused')
      sound.play(ok ? 'success' : 'fail')
      ui.toast(ok ? '🎉 Вийшло! +4 🪙' : `${pe.pet.name} не зрозуміла. Спробуй ще`)
      if (ok) goal('trick')
      ui.renderTricks()
      save()
    },
    goal: (e) => goal(e),
    select(id) {
      s.selected = id
      const pe = pets.get(id)
      if (pe) flyToPet(pe)
      ui.renderPets(true)
    },
    adopt(species, sex, look, name) {
      if (!canPay(s, SPECIES[species].price)) return
      // у клітку, на яку дивимося, а якщо там не можна — у першу, де можна
      const fit = [cageById(s, ui.focusCage), ...s.cages].find((c) => !cageBlocker(s, { species }, c))
      if (!fit) return ui.toast(`Немає клітки, де можна жити: ${SPECIES[species].name}. Купи нову`)
      pay(s, SPECIES[species].price)
      const p = makePet(s, species, name, Math.random, { sex, look, cage: fit.id })
      s.pets.push(p)
      const pe = addPet(p)
      s.selected = p.id
      ui.renderPets(true)
      flyToPet(pe)
      ui.toast(`${petIcon(p)} ${name} оселилась у клітці №${fit.slot + 1}!`)
      sound.play('happy')
      save()
    },
    buyCage(style, table, tiers) {
      if (s.cages.length >= MAX_CAGES || !canPay(s, CAGE_PRICE)) return
      const used = new Set(s.cages.map((c) => c.slot))
      let slot = 0
      while (used.has(slot)) slot++
      pay(s, CAGE_PRICE)
      const c = makeCage(s, slot, style, table, tiers)
      s.cages.push(c)
      const ce = addCage(c)
      world.flyTo(viewOf(ce).centerX)
      ui.focusCage = c.id
      ui.toast(`🪑 Новий стіл і ${tiers ? 'багатоповерхова' : 'одноповерхова'} клітка №${slot + 1}!`)
      save()
    },
    expand(id) {
      const c = cageById(s, id)
      if (c.size >= 2 || !canPay(s, EXPAND_PRICE[c.size])) return
      pay(s, EXPAND_PRICE[c.size])
      c.size++
      const ce = cages.get(id)!
      viewOf(ce).sync()
      petsOf(ce).forEach((pe) => pe.brain.clampIn())
      ce.crowdWarned = false
      syncSpans()
      ui.toast(`↔️ Клітка №${c.slot + 1} стала просторішою`)
      save()
    },
    addTiers(id) {
      const c = cageById(s, id)
      if (c.tiers || !canPay(s, TIER_PRICE)) return
      const no = s.pets.find((p) => p.cage === id && !SPECIES[p.species].climber)
      if (no) return ui.toast(`${SPECIES[no.species].name} не лазить по драбинках — поверхи тут небезпечні`)
      pay(s, TIER_PRICE)
      c.tiers = 1
      viewOf(cages.get(id)!).sync()
      ui.toast(`🪜 У клітці №${c.slot + 1} тепер полиці й драбинки!`)
      save()
    },
    movePet(petId, cageId) {
      const pe = pets.get(petId), ce = cages.get(cageId)
      if (!pe || !ce || pe.ce === ce) return
      if (movePet(pe, ce, (Math.random() - 0.5) * 3, 1)) world.flyTo(viewOf(ce).centerX)
    },
    goHome(petId) {
      const pe = pets.get(petId)
      if (!pe || pe.ce !== room) return
      movePet(pe, cages.get(pe.pet.cage)!, 0, 1)
    },
  })

  function announce(news: GoalNews[]) {
    if (!news.length) return
    for (const n of news) ui.toast(describeNews(n))
    sound.play('success')
    ui.renderGoals(true)
    save()
  }
  function goal(e: GoalEvent, amount = 1) { announce(track(s, e, amount)) }

  function flyToPet(pe: PetEnt) {
    if (pe.ce === room) world.flyTo(pe.brain.x, pe.brain.z - 2)
    else world.flyTo(viewOf(pe.ce).centerX)
  }

  // ---- клітки
  function addPoopMesh(view: AreaView, p: { x: number; z: number }) {
    const m = poopMesh()
    m.position.set(p.x, 0, p.z)
    view.poops.add(m)
  }

  /** камера тримається на висоті столу біля кліток; гуляльники обходять ніжки столів */
  function syncSpans() {
    const list = [...cages.values()].map((ce) => ({ x: viewOf(ce).centerX, halfW: viewOf(ce).dims.halfW, halfD: viewOf(ce).dims.halfD }))
    world.cageSpans = list
    apt.setCages(list)
  }

  /** хатинка під найбільшого мешканця */
  function houseFor(ce: CageEnt) {
    if (ce === room) return
    const k = Math.max(1, ...s.pets.filter((p) => p.cage === ce.cage.id).map((p) => SPECIES[p.species].house))
    const v = viewOf(ce)
    if (v.houseScale !== k) {
      v.houseScale = k
      v.sync()
    }
  }

  function addCage(c: Cage) {
    const view = new CageView(c)
    world.scene.add(view.root)
    const toy = ballMesh()
    toy.position.set(0, 0.34, 1.6)
    view.inner.add(toy)
    c.poops.forEach((p) => addPoopMesh(view, p))
    const label = document.createElement('div')
    label.className = 'cage-label'
    document.body.append(label)
    const ce: CageEnt = { cage: c, view, foods: [], toy, toyVel: new THREE.Vector3(), label, crowdWarned: false, mixWarned: false }
    cages.set(c.id, ce)
    syncSpans()
    return ce
  }

  // ---- тваринки
  function envFor(ce: CageEnt, id: number): Env {
    return {
      view: ce.view,
      foods: ce.foods,
      get ballPos() { return ce.cage.owned.includes('ball') ? ce.toy.position : null },
      mates: () => petsOf(ce).filter((pe) => pe.pet.id !== id).map((pe) => pe.brain),
      crowd: () => crowdOf(ce),
      mixed: () => ce !== room && mixed(s, ce.cage),
    }
  }

  /** точка перед столом клітки — туди «висаджуємо» на вигул */
  const frontOf = (c: Cage) => ({ x: c.slot * SLOT_STEP + (Math.random() - 0.5) * 4, z: 10.5 })

  function addPet(p: Pet, at?: { x: number; z: number }) {
    const home = cages.get(p.cage) ?? cages.values().next().value!
    p.cage = home.cage.id
    const ce = p.roam ? room : home
    const model = new PetModel(p.species, p.look)
    const tub = tubMesh(p.species)
    ce.view.inner.add(model.root, tub)
    const brain = new Brain(p, envFor(ce, p.id), hooks)
    const spot = at ?? (p.roam ? frontOf(home.cage) : undefined)
    if (spot) { brain.x = spot.x; brain.z = spot.z; brain.clampIn() }
    const pe: PetEnt = { pet: p, brain, model, tub, ce, lastKind: '', wasHeld: false, homeWarned: false }
    pets.set(p.id, pe)
    houseFor(home)
    return pe
  }

  /** переселити (у клітку або на вигул); false — туди не можна */
  function movePet(pe: PetEnt, ce: CageEnt, x: number, z: number) {
    const p = pe.pet
    if (ce !== room) {
      const no = cageBlocker(s, p, ce.cage)
      if (no) {
        ui.toast(`🚫 ${no}`)
        return false
      }
    }
    const from = pe.ce
    pe.ce = ce
    ce.view.inner.add(pe.model.root, pe.tub)
    pe.brain.moveTo(envFor(ce, p.id), x, z)
    pe.brain.clampIn()
    if (ce === room) {
      p.roam = true
      pe.homeWarned = false
      ui.toast(`🐾 ${p.name} на вигулі! Нагуляється — обов'язково поверни в клітку`)
    } else {
      const back = p.roam && p.cage === ce.cage.id
      p.roam = false
      p.cage = ce.cage.id
      ce.crowdWarned = false
      ce.mixWarned = false
      if (from === room && back) ui.toast(`🏠 ${p.name} вдома, у своїй клітці`)
      else ui.toast(`🏠 ${p.name} тепер живе в клітці №${ce.cage.slot + 1}`)
      houseFor(ce)
      if (from !== room) houseFor(from)
    }
    ui.renderPets(true)
    ui.refresh()
    save()
    return true
  }

  /** розмиття «як у Sims» над парочкою + сердечка */
  const blurs = new Map<string, { el: HTMLDivElement; a: PetEnt; b: PetEnt }>()
  const sparWarned = new Set<string>()

  const hooks = {
    ate(b: Brain, id: FoodId, fromHand: boolean) {
      const p = b.p
      const hungry = p.stats.satiety < 40
      if (fromHand) useFood(id)
      const found = eat(p, id)
      p.stats.trust = clamp(p.stats.trust + (id === p.hated ? 0 : fromHand ? 6 : 1.5))
      if (hungry) s.coins += 5
      if (fromHand) s.coins += 3
      goal('feed')
      if (fromHand) goal('handfeed')
      if (found === 'fav') ui.toast(`💛 ${p.name}: ${FOODS[id].name} — улюблена їжа!`)
      else if (found === 'hated') ui.toast(`🤢 ${p.name}: фу! ${FOODS[id].name} — ненависна їжа`)
      else if (hungry) ui.toast(`${FOODS[id].icon} ${p.name}: смакота! +5 🪙`)
      save()
    },
    takeFood(b: Brain, drop: FoodDrop) {
      const list = b.env.foods
      const i = list.indexOf(drop)
      if (i >= 0) list.splice(i, 1)
      drop.mesh.removeFromParent()
    },
    poop(b: Brain, x: number, z: number) {
      const ce = pets.get(b.p.id)!.ce
      const L = ce.view.levels[0]
      // з полиці какулька падає на підлогу клітки
      const p = {
        x: THREE.MathUtils.clamp(x, L.minX - 0.3, L.maxX + 0.3),
        z: THREE.MathUtils.clamp(z, L.minZ - 0.2, L.maxZ + 0.2),
      }
      ce.cage.poops.push(p)
      addPoopMesh(ce.view, p)
    },
    say: (msg: string) => ui.toast(msg),
    meet(a: Brain, b: Brain): Meeting {
      const pa = pets.get(a.p.id)!
      return onMeet(a, b, meet(s, a.p, b.p, crowdOf(pa.ce)))
    },
    parted(a: Brain, b: Brain, kind: Meeting) {
      const key = relKey(a.p.id, b.p.id)
      if (kind === 'mate') {
        const mom = a.p.sex === 'f' ? a.p : b.p
        ui.toast(`💕 ${mom.name} чекає малюків! Стеж за шкалою вагітності`)
        save()
      }
      const bl = blurs.get(key)
      if (bl) { bl.el.remove(); blurs.delete(key) }
    },
  }

  /** звуки, підказки й розмиття для зустрічі, що почалася */
  function onMeet(a: Brain, b: Brain, what: Meeting): Meeting {
    const pa = pets.get(a.p.id)!, pb = pets.get(b.p.id)!
    const key = relKey(a.p.id, b.p.id)
    if (what === 'spar' && !sparWarned.has(key)) {
      sparWarned.add(key)
      ui.toast(`🥊 ${a.p.name} і ${b.p.name} не ладнають! Розсели їх у різні клітки`)
    }
    if (what === 'mate') {
      const el = document.createElement('div')
      el.className = 'sims-blur'
      el.innerHTML = '<i>💗</i><i>💕</i><i>💖</i><i>❤️</i><i>💞</i>'
      document.body.append(el)
      blurs.set(key, { el, a: pa, b: pb })
      sound.play('love', 0, loudness(pa.ce, a.x, a.z))
    }
    if (what === 'cuddle') sound.play('happy', 2, loudness(pa.ce, a.x, a.z))
    return what
  }

  for (const c of s.cages) addCage(c)
  for (const p of s.pets) addPet(p)
  for (const ce of cages.values()) houseFor(ce)
  if (away > 1800) ui.toast(`З поверненням! Тваринки чекають на тебе`)
  const lost = s.pets.filter((p) => p.roam)
  if (lost.length && away > 600) {
    ui.toast(`😟 ${lost.map((p) => p.name).join(', ')} весь цей час ${lost.length > 1 ? 'блукали' : 'блукала'} квартирою. Поверни в клітку!`)
  }

  // ---- котик
  const catModel = new CatModel(s.cat.seed)
  apt.inner.add(catModel.root)
  const cat = new CatBrain(s.cat, {
    place: apt,
    roamers: () => petsOf(room).map((pe) => pe.brain),
    cages: () => [...cages.values()].map((ce) => ({ x: viewOf(ce).centerX, front: viewOf(ce).dims.halfD + 4 })),
    event: (e) => catEvent(e),
  })
  const catSaid = new Set<string>()
  /** пустощі котика: підказки (по разу) і звуки */
  function catEvent(e: CatEvent) {
    const v = loudness(room, cat.x, cat.z)
    const once = (key: string, text: string) => {
      if (catSaid.has(key)) return
      catSaid.add(key)
      ui.toast(text)
    }
    const n = s.cat.name
    switch (e.kind) {
      case 'perch':
        once('perch:' + e.name, `🐈 ${n} застрибнув на ${e.name}`)
        break
      case 'scratch':
        sound.catVoice('scratch', v, 2.2)
        once('scratch', `😼 ${n} дере ${e.name === 'диван' ? 'диван' : e.name === 'крісло' ? 'крісло' : 'ліжко'}! Натисни на котика рукою — перестане`)
        break
      case 'knock':
        sound.play('bonk', 0, v)
        sound.play('plop', 0, v)
        ui.toast(`🪴 Бах! ${n} перекинув вазон. Клацни по ньому рукою, щоб підняти`)
        break
      case 'scolded':
        ui.toast(`🙀 ${n}, не можна! …Він зробив вигляд, що нічого не було`)
        break
    }
  }
  let catKind = ''
  const playWarned = new Set<number>()

  const hand = new Hand()
  world.scene.add(hand.root)

  function useFood(id: FoodId) {
    if (id !== 'pellets') s.inventory[id] = Math.max(0, (s.inventory[id] ?? 0) - 1)
    ui.renderFoods()
  }

  // ---- курсор → місце під ним (клітка чи підлога квартири) і точка в ньому
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_Y)
  const hitW = new THREE.Vector3()
  const cursor = new THREE.Vector3(0, 0, 2)
  const prev = cursor.clone()
  const local = new THREE.Vector3()
  let curCe: CageEnt | null = null
  let inside = false
  let pressed = false
  let pressAt = 0
  let hover: PetEnt | null = null
  let overCat = false
  let grabPet: PetEnt | null = null
  let speed = 0

  const locate = (e: PointerEvent) => {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
    inside = true
  }

  function cageAt(w: THREE.Vector3) {
    for (const ce of cages.values()) if (viewOf(ce).local(w, local)) return ce
    return null
  }

  function updateCursor() {
    ray.setFromCamera(ndc, world.view)
    const boxes = [...pets.values()].map((pe) => pe.model.hitbox)
    const petHit = ray.intersectObjects(boxes, false)[0]
    const catHit = ray.intersectObject(catModel.hitbox, false)[0]
    overCat = !!catHit && (!petHit || catHit.distance < petHit.distance)
    hover = petHit && !overCat ? [...pets.values()].find((pe) => pe.model.hitbox === petHit.object) ?? null : null
    const tool = ui.tool
    if (hover && petHit && (tool === 'hand' || tool === 'bath' || tool === 'medicine')) {
      // рука ковзає по шерсті: швидкість цього руху і є ласка
      curCe = hover.ce
      hover.ce.view.local(petHit.point, local)
      cursor.copy(petHit.point)
      return
    }
    if (overCat && catHit && tool === 'hand') {
      curCe = room
      apt.local(catHit.point, local)
      cursor.copy(catHit.point)
      return
    }
    if (tool === 'water') {
      for (const ce of cages.values()) {
        const v = viewOf(ce)
        if (ray.intersectObject(v.eq.drinker, true).length) {
          curCe = ce
          const dr = v.eq.drinker.position
          local.set(dr.x + 0.3, 0, dr.z)
          cursor.set(v.centerX + local.x, ce.cage.owned.includes('bottle') ? 2.4 : 0.2, local.z)
          return
        }
      }
    }
    // клітки стоять на столах: спершу площина столу, потім підлога
    curCe = ray.ray.intersectPlane(tablePlane, hitW) ? cageAt(hitW) : null
    if (curCe) {
      const L = curCe.view.levels[0]
      local.x = THREE.MathUtils.clamp(local.x, L.minX - 0.4, L.maxX + 0.4)
      local.z = THREE.MathUtils.clamp(local.z, L.minZ - 0.3, L.maxZ + 0.3)
      cursor.set(viewOf(curCe).centerX + local.x, 0, local.z)
      return
    }
    // квартира: рука лягає на те, що під курсором — диван, стіл, ліжко, вазон, — а не крізь нього
    const solid = ray.intersectObjects(aptSolids(), true).find((h) => h.object.visible)
    if (solid && apt.local(solid.point, local)) {
      curCe = room
      cursor.copy(solid.point)
      return
    }
    if (ray.ray.intersectPlane(floorPlane, hitW) && apt.local(hitW, local)) {
      curCe = room
      cursor.copy(hitW)
      return
    }
    curCe = null
  }

  /** меблі й підлога квартири та столи з клітками (без тваринок, котика і їжі) */
  function aptSolids() {
    const list = apt.root.children.filter((c) => c !== apt.inner && c !== apt.poops)
    for (const ce of cages.values()) list.push(viewOf(ce).shell)
    return list
  }

  /** котячі миски: їжа — клік поруч, вода — глечиком */
  const nearCatBowl = (p: { x: number; z: number }) => Math.hypot(local.x - p.x, local.z - p.z) < 2.2

  function dropFood() {
    const id = ui.food
    if (!curCe || ui.count(id) <= 0) return
    if (curCe === room && nearCatBowl(CAT_BOWL)) {
      if (s.cat.bowl > 90) return ui.toast('Миска котика й так повна')
      s.cat.bowl = 100
      sound.play('crunch')
      return ui.toast(`🐟 Насипала котячого корму. ${s.cat.name} задоволений`)
    }
    const c = curCe.cage
    if (curCe !== room) {
      const sp = viewOf(curCe).spots
      if (c.owned.includes('hayrack') && id === 'hay' && c.hay < 95 &&
          Math.hypot(local.x - sp.hayrack.x, local.z - sp.hayrack.z) < 1.5) {
        useFood(id)
        c.hay = clamp(c.hay + 50)
        return ui.toast('🌾 Сінницю поповнено')
      }
    }
    if (curCe.foods.length >= 8) return ui.toast('На підлозі вже забагато їжі')
    useFood(id)
    const mesh = foodMesh(id)
    mesh.position.set(local.x, 0, local.z)
    mesh.rotation.y = Math.random() * Math.PI
    curCe.view.inner.add(mesh)
    curCe.foods.push({ id, x: local.x, z: local.z, mesh })
  }

  function scoopAt() {
    if (!curCe) return
    const c = curCe.cage
    for (let i = c.poops.length - 1; i >= 0; i--) {
      const p = c.poops[i]
      if (Math.hypot(p.x - local.x, p.z - local.z) < 0.6) {
        c.poops.splice(i, 1)
        curCe.view.poops.remove(curCe.view.poops.children[i])
        s.coins += 2
        c.dirt = clamp(c.dirt - 2)
        goal('scoop')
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
    grabPet = hover
    if (hover && hover.pet.id !== s.selected) {
      s.selected = hover.pet.id
      ui.renderPets(true)
      ui.refresh()
    }
    if (ui.tool === 'scoop') scoopAt()
    // перекинутий вазон — підняти
    if (ui.tool === 'hand' && !hover && !overCat) {
      const i = apt.plants.findIndex((pl) => pl.down && ray.intersectObject(pl.pivot, true).length > 0)
      if (i >= 0) {
        apt.raise(i)
        sound.play('success')
        ui.toast('🪴 Вазон знову стоїть, землю заметено')
      }
    }
    if (ui.tool === 'medicine' && hover) {
      const p = hover.pet
      if (!isSick(p)) ui.toast(`${p.name} не хворіє, ліки не потрібні`)
      else if (!canPay(s, 15)) ui.toast('Бракує монет на ліки. Годуй, напувай і прибирай — одужає й так')
      else {
        pay(s, 15)
        p.stats.health = clamp(p.stats.health + 35)
        p.stats.trust = clamp(p.stats.trust - 3)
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

  function infoFor(pe: PetEnt): HandInfo {
    const held = pe.brain.act.kind === 'held'
    if (held && curCe) pe.brain.heldOver = curCe.view
    const here = curCe === pe.ce || held
    const grab = grabPet === pe
    return {
      x: held ? (curCe ? local.x : pe.brain.x) : here ? local.x : 1e4,
      z: held ? (curCe ? local.z : pe.brain.z) : here ? local.z : 1e4,
      speed,
      inside: inside && !!curCe && here,
      pressed,
      overPet: hover === pe,
      grab,
      // на вигулі зловити легше: досить трохи довіри або щоб тваринка скучила за домом
      easyGrab: pe.ce === room && (pe.pet.stats.trust >= 25 || homesick(pe.pet, pe.brain.roamT)),
      tool: ui.tool,
      food: ui.tool === 'food' && ui.count(ui.food) > 0 ? ui.food : null,
    }
  }

  function updateBall(ce: CageEnt, dt: number) {
    const toy = ce.toy
    toy.visible = ce.cage.owned.includes('ball')
    if (!toy.visible) return
    const p = toy.position
    for (const pe of petsOf(ce)) {
      const b = pe.brain
      if (b.lvl !== 0) continue
      const dx = p.x - b.x, dz = p.z - b.z
      const d = Math.hypot(dx, dz)
      if (d < 0.95 && b.speed > 0 && ce.toyVel.length() < 1.5) {
        ce.toyVel.set(dx / (d || 1), 0, dz / (d || 1)).multiplyScalar(5.5)
      }
    }
    p.addScaledVector(ce.toyVel, dt)
    ce.toyVel.multiplyScalar(Math.exp(-1.6 * dt))
    const dm = viewOf(ce).dims
    for (const [axis, lim] of [['x', dm.halfW - 0.4], ['z', dm.halfD - 0.4]] as const) {
      if (Math.abs(p[axis]) > lim) {
        p[axis] = Math.sign(p[axis]) * lim
        ce.toyVel[axis] *= -0.7
      }
    }
    toy.rotation.x += ce.toyVel.z * dt / 0.34
    toy.rotation.z -= ce.toyVel.x * dt / 0.34
  }

  /** тваринки не проходять одна крізь одну (лише на одному поверсі) */
  function separate(ce: CageEnt) {
    const list = petsOf(ce).filter((pe) => {
      const k = pe.brain.act.kind
      return pe.brain.y === 0 && !pe.brain.climbing && k !== 'wheel' && k !== 'tunnel' && k !== 'held'
    })
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i].brain, b = list[j].brain
        if (a.partner === b || a.lvl !== b.lvl) continue
        const dx = b.x - a.x, dz = b.z - a.z
        const d = Math.hypot(dx, dz) || 0.001
        const min = a.radius + b.radius
        if (d >= min) continue
        const push = (min - d) / 2
        a.x -= (dx / d) * push
        a.z -= (dz / d) * push
        b.x += (dx / d) * push
        b.z += (dz / d) * push
        a.clampIn()
        b.clampIn()
      }
    }
  }

  function births() {
    for (const pe of [...pets.values()]) {
      if (!dueNow(pe.pet) || pe.brain.act.kind === 'held') continue
      const mom = pe.pet
      const babies = giveBirth(s, mom)
      babies.forEach((b, i) => {
        if (mom.roam) b.roam = true
        const a = (i / babies.length) * Math.PI * 2
        const be = addPet(b, { x: pe.brain.x + Math.cos(a) * 0.9, z: pe.brain.z + Math.sin(a) * 0.9 })
        be.brain.lvl = pe.brain.lvl
        be.brain.clampIn()
      })
      const bv = loudness(pe.ce, pe.brain.x, pe.brain.z)
      sound.play('birth', 0, Math.max(0.5, bv))
      sound.voice(mom.species, 'baby', 0.8 * bv)
      ui.toast(babies.length
        ? `🍼 У ${mom.name} ${babies.length === 1 ? 'народився малюк' : `народилося ${babies.length} малюків`}: ${babies.map((b) => b.name).join(', ')}!`
        : `${mom.name} відпочиває`)
      ui.renderPets(true)
      announce(checkAchievements(s))
      save()
    }
  }

  const tmpV = new THREE.Vector3()
  const tmpV2 = new THREE.Vector3()
  /** точка в місці → світ */
  const worldOf = (ce: CageEnt, x: number, y: number, z: number, out: THREE.Vector3) =>
    out.set(x, y, z).add(ce.view.root.position)

  function placeBlurs() {
    for (const [key, bl] of blurs) {
      if (bl.a.brain.act.kind !== 'mate' || bl.b.brain.act.kind !== 'mate') {
        bl.el.remove()
        blurs.delete(key)
        continue
      }
      worldOf(bl.a.ce, (bl.a.brain.x + bl.b.brain.x) / 2, bl.a.brain.base + 0.7, (bl.a.brain.z + bl.b.brain.z) / 2, tmpV)
      tmpV2.copy(tmpV).add(new THREE.Vector3(1.6, 0, 0)).project(world.view)
      tmpV.project(world.view)
      const r = Math.max(40, Math.abs(tmpV2.x - tmpV.x) * innerWidth * 0.5)
      bl.el.style.left = `${(tmpV.x * 0.5 + 0.5) * innerWidth}px`
      bl.el.style.top = `${(-tmpV.y * 0.5 + 0.5) * innerHeight}px`
      bl.el.style.width = bl.el.style.height = `${r * 2}px`
    }
  }

  function placeLabels() {
    for (const ce of cages.values()) {
      const v = viewOf(ce)
      const d = v.dims
      tmpV.set(v.centerX, d.height + 0.5, -d.halfD).project(world.view)
      const off = tmpV.z > 1 || Math.abs(tmpV.x) > 1.2
      const label = ce.label!
      label.hidden = off
      if (off) continue
      label.style.left = `${(tmpV.x * 0.5 + 0.5) * innerWidth}px`
      label.style.top = `${(-tmpV.y * 0.5 + 0.5) * innerHeight}px`
      const list = petsOf(ce)
      const crowd = crowdOf(ce)
      const mix = mixed(s, ce.cage)
      const out = s.pets.filter((p) => p.cage === ce.cage.id && p.roam).length
      label.className = 'cage-label' + (crowd > 0 || mix ? ' warn' : '') + (ce.cage.id === ui.focusCage ? ' focus' : '')
      label.textContent = `№${ce.cage.slot + 1}${ce.cage.tiers ? ' 🪜' : ''} ${list.map((pe) => petIcon(pe.pet)).join('')}` +
        `${out ? ` · 🐾${out} гуляє` : ''}${mix ? ' · різні види!' : crowd > 0 ? ' · тісно!' : ''}`
    }
  }

  /** гучність: як далеко від «вух» (камери); крізь стіни іншої кімнати — ще тихіше */
  function loudness(ce: CageEnt, x: number, z: number) {
    worldOf(ce, x, 0, z, tmpV2)
    const d = tmpV2.distanceTo(world.view.position)
    const REF = 12
    let v = d <= REF ? 1 : (REF / d) ** 2
    if (ce === room) {
      const t = world.controls.target
      const mine = zoneOf(room.view, t.x, t.z)
      if (mine >= 0 && zoneOf(room.view, x, z) !== mine) v *= 0.4
    }
    return v < 0.03 ? 0 : v
  }

  function soundFor(pe: PetEnt) {
    const { kind, phase } = pe.brain.act
    const sp = pe.pet.species
    const vol = loudness(pe.ce, pe.brain.x, pe.brain.z)
    // справжній запис, а якщо його нема — синтез
    const say = (v: Voice, every: number, synth?: () => void) => {
      if (vol <= 0.02) return
      if (!sound.voice(sp, v, vol * (isAdult(pe.pet) ? 1 : 0.8), every)) synth?.()
    }
    const baby = !isAdult(pe.pet)
    if (kind !== pe.lastKind) {
      if (kind === 'flee' || kind === 'held') say(baby ? 'baby' : 'squeak', 1, () => sound.play('squeak', 1, vol))
      if (kind === 'beg' || kind === 'approach') say('call', 4, () => sound.play('happy', 3, vol))
      if (kind === 'cuddle' || kind === 'sniff') say(baby ? 'baby' : 'talk', 3)
      if (kind === 'spar') say('spar', 2)
      if (kind === 'ball') say('toy', 3)
      if (pe.lastKind === 'poop') sound.play('plop', 0, vol)
      pe.lastKind = kind
    }
    if (kind === 'spar') sound.play('bonk', 0.42, vol)
    // зрідка тваринки самі собі щось бурмочуть
    if ((kind === 'idle' || kind === 'wander' || kind === 'groom') && Math.random() < 0.0015) say(baby ? 'baby' : 'talk', 12)
    if (phase !== 'do') {
      if (pe.brain.speed > 2 && Math.random() < 0.01) say('run', 4)
      return
    }
    if (kind === 'eat' || kind === 'eatHand' || kind === 'chew') say('eat', 2.6, () => sound.play('crunch', 0.55, vol))
    if (kind === 'hay') say('hay', 3, () => sound.play('crunch', 0.55, vol))
    if (kind === 'gnaw') say('gnaw', 3, () => sound.play('crunch', 0.3, vol))
    if (kind === 'drink') sound.play('slurp', 0.35, vol)
    if (kind === 'wheel') say('wheel', 4, () => sound.play('creak', 0.6, vol))
    if (kind === 'petted' && speed > 0.3) sound.play('purr', 0.9, vol)
    if (kind === 'bath' && speed > 0.3) {
      const b = SPECIES[pe.pet.species].bath
      sound.play(b === 'sand' ? 'sand' : b === 'water' ? 'splash' : 'brush', 0.45, vol)
    }
  }
  addEventListener('pointerdown', () => sound.unlock(), true)
  addEventListener('keydown', () => sound.unlock(), true)

  let last = performance.now()
  let t = 0
  let saveIn = 5
  let incomeIn = 20
  let lightIn = 60
  let goalsIn = 1
  let slowIn = 1

  /** секунди, що йдуть у завдання: гладити, гратися, купати, тримати */
  function trackTime(pe: PetEnt, dt: number) {
    const { kind, phase } = pe.brain.act
    if (kind === 'petted' && speed > 0.3 && speed < 7) goal('pet', dt)
    else if (kind === 'chase' && phase === 'do') goal('play', dt)
    else if (kind === 'chase') goal('play', dt * 0.5)
    else if (kind === 'bath' && speed > 0.3) goal('bath', dt)
    else if (kind === 'held') goal('carry', dt)
    if (pe.ce === room && kind !== 'held') goal('roam', dt)
  }

  function updateCat(dt: number) {
    const inRoom = curCe === room
    cat.update(dt, {
      x: inRoom ? local.x : 1e4, z: inRoom ? local.z : 1e4, y: inRoom ? local.y : 0, speed, inRoom,
      tool: ui.tool, pressed, overCat,
    })
    const catVol = loudness(room, cat.x, cat.z)
    if (cat.kind === 'petted' && speed > 0.3 && speed < 7) {
      goal('pet', dt)
      if (!sound.catVoice('purr', catVol, 1.8)) sound.play('purr', 0.9, catVol)
    }
    if (cat.phase === 'do' && catVol > 0.05) {
      if (cat.kind === 'eat') sound.catVoice('eat', catVol, 3)
      if (cat.kind === 'drink') sound.catVoice('drink', catVol, 3)
      if (cat.kind === 'beg') sound.catVoice('meow', catVol, 4)
    }
    if (cat.kind !== catKind) {
      if (cat.kind === 'play' || (cat.kind === 'idle' && Math.random() < 0.15)) sound.catVoice('meow', catVol * 0.8, 6)
      if (cat.kind === 'sit' && Math.random() < 0.2) sound.catVoice('scratch', catVol, 20)
      if (cat.kind === 'beg') {
        if (!sound.catVoice('meow', catVol, 2)) sound.play('meow', 2, catVol)
        ui.toast(`🐱 ${s.cat.name} нявчить біля мисок: ${s.cat.bowl <= 3 ? 'насип корму (клік їжею біля миски)' : 'налий води глечиком'}`)
      }
      catKind = cat.kind
    }
    // гра з малечею: котик у «поклоні», тваринка з цікавістю дивиться на нього
    const buddy = cat.kind === 'play' && cat.phase === 'do' ? cat.buddy : null
    if (buddy) {
      if (buddy.free) buddy.face(cat.x, cat.z, dt)
      buddy.p.stats.fun = clamp(buddy.p.stats.fun + 2.5 * dt)
      buddy.fear = 0
      if (!playWarned.has(buddy.p.id)) {
        playWarned.add(buddy.p.id)
        ui.toast(`😺 ${s.cat.name} грається з ${buddy.p.name}. Котик добрий — він нікого не скривдить`)
        if (!sound.catVoice('meow', catVol)) sound.play('meow', 0, catVol)
      }
    }
    apt.tick(dt)
    catModel.root.position.set(cat.x, cat.y, cat.z)
    catModel.root.rotation.y = cat.heading
    catModel.setBubble(cat.icon())
    catModel.animate(dt, { action: cat.anim(), speed: cat.speed, t, pitch: cat.pitch })
    apt.setCatBowls(s.cat.bowl, s.cat.water)
  }

  function step(dt: number) {
    t += dt
    world.moveTick(dt)
    updateCursor()
    const raw = prev.distanceTo(cursor) / dt
    speed += (Math.min(raw, 40) - speed) * (1 - Math.exp(-10 * dt))
    if (pressed && ui.tool === 'scoop' && curCe) {
      curCe.cage.dirt = clamp(curCe.cage.dirt - prev.distanceTo(cursor) * 0.9)
      scoopAt()
    }
    if (pressed && ui.tool === 'water' && curCe) {
      if (curCe === room) {
        if (nearCatBowl(CAT_WATER)) s.cat.water = clamp(s.cat.water + 40 * dt)
      } else {
        const dr = viewOf(curCe).eq.drinker.position
        if (Math.hypot(local.x - dr.x, local.z - dr.z) < 1.2) curCe.cage.water = clamp(curCe.cage.water + 40 * dt)
      }
    }
    prev.copy(cursor)

    for (const ce of cages.values()) tickCage(ce.cage, dt)
    for (const pe of pets.values()) {
      tickNeeds(pe.pet, pe.ce.cage, dt, pe.brain.asleep, stressOf(pe.ce))
      pe.brain.update(dt, infoFor(pe))
      trackTime(pe, dt)
    }
    room.cage.dirt = 0
    grabPet = null

    // відпустили з руки: у клітку, на підлогу квартири — або назад, якщо туди не можна
    for (const pe of pets.values()) {
      const held = pe.brain.act.kind === 'held'
      const host = held ? (pe.brain.heldOver ?? pe.ce.view) : pe.ce.view
      const hostView = host as AreaView
      if (pe.model.root.parent !== hostView.inner) hostView.inner.add(pe.model.root)
      if (pe.wasHeld && !held) {
        const over = pe.brain.heldOver
        pe.brain.heldOver = null
        const target = over && areas().find((ce) => ce.view === over)
        if (target && target !== pe.ce) {
          const x = pe.brain.x, z = pe.brain.z
          if (!movePet(pe, target, x, z)) {
            // туди не можна — повертаємо, звідки взяли
            const back = pe.ce === room ? frontOf(cages.get(pe.pet.cage)!.cage) : { x: 0, z: 1 }
            pe.ce.view.inner.add(pe.model.root)
            pe.brain.moveTo(envFor(pe.ce, pe.pet.id), back.x, back.z)
            pe.brain.clampIn()
          }
        }
      }
      pe.wasHeld = held
    }
    for (const ce of areas()) separate(ce)
    births()
    placeBlurs()
    updateCat(dt)

    const sel = pets.get(s.selected) ?? pets.values().next().value!
    let selEmotion = sel.brain.emotion()
    for (const pe of pets.values()) {
      const b = pe.brain
      soundFor(pe)
      pe.tub.visible = b.act.kind === 'bath'
      pe.tub.position.set(b.x, b.base, b.z)
      pe.model.root.position.set(b.x, b.base + b.y, b.z)
      pe.model.root.rotation.set(-b.pitch, b.heading, 0)
      pe.model.setGrowth(growth(pe.pet))
      const inWheel = b.act.kind === 'wheel' && b.act.phase === 'do'
      const emotion = pe === sel ? selEmotion : b.emotion()
      pe.model.animate(dt, {
        speed: inWheel ? 3 : b.speed, emotion, action: b.anim(), t, actT: b.act.t,
        fur: pe.pet.stats.fur, belly: pregnancyProgress(pe.pet),
      })
      if (pe.ce === room && !pe.homeWarned && homesick(pe.pet, b.roamT)) {
        pe.homeWarned = true
        ui.toast(`🏠 ${pe.pet.name} нагулялась і хоче додому. Візьми на руки (🫳) і віднеси в клітку`)
      }
    }
    for (const ce of cages.values()) {
      updateBall(ce, dt)
      viewOf(ce).eq.update(ce.cage)
      viewOf(ce).setDirt(ce.cage.dirt)
    }
    placeLabels()

    // фокус магазину — клітка, на яку дивиться камера
    const tx = world.controls.target.x
    let best: CageEnt | null = null
    for (const ce of cages.values()) {
      if (!best || Math.abs(viewOf(ce).centerX - tx) < Math.abs(viewOf(best).centerX - tx)) best = ce
    }
    if (best && ui.focusCage !== best.cage.id) {
      ui.focusCage = best.cage.id
      ui.refresh()
    }

    hand.root.visible = inside
    const handAt = tmpV.copy(cursor)
    const heldPe = [...pets.values()].find((pe) => pe.brain.act.kind === 'held')
    if (heldPe) {
      const host = (heldPe.brain.heldOver ?? heldPe.ce.view) as AreaView
      handAt.set(heldPe.brain.x, heldPe.brain.y, heldPe.brain.z).add(host.root.position)
    }
    hand.update(dt, handAt, ui.tool, ui.tool === 'food' && ui.count(ui.food) > 0 ? ui.food : null, pressed, t, world.view)

    if ((slowIn -= dt) <= 0) {
      slowIn = 1
      for (const ce of cages.values()) {
        const crowd = crowdOf(ce)
        crowdDrift(s, petsOf(ce).map((pe) => pe.pet), crowd + (mixed(s, ce.cage) ? 0.5 : 0), 1)
        if (crowd > 0 && !ce.crowdWarned) {
          ce.crowdWarned = true
          ui.toast(`📦 У клітці №${ce.cage.slot + 1} тісно! Розшир її або розсели тваринок`)
        }
        if (mixed(s, ce.cage) && !ce.mixWarned) {
          ce.mixWarned = true
          ui.toast(`😣 У клітці №${ce.cage.slot + 1} живуть різні види — їм погано разом. Розсели!`)
        }
      }
    }
    if ((incomeIn -= dt) <= 0) {
      incomeIn = 20
      for (const pe of pets.values()) if (mood(pe.pet, pe.ce.cage) > 70) s.coins += 2
    }
    if ((saveIn -= dt) <= 0) { saveIn = 5; save() }
    if ((lightIn -= dt) <= 0) { lightIn = 60; if (persistent) world.updateLight() }
    if ((goalsIn -= dt) <= 0) {
      goalsIn = 1
      if (rollDay(s, new Date())) {
        ui.toast('☀️ Новий день — нові завдання!')
        ui.renderGoals(true)
      }
      announce(checkAchievements(s))
      ui.renderGoals()
    }
    selEmotion = sel.brain.emotion()
    ui.update(selEmotion)
  }

  // камера — до вибраної тваринки
  const first = pets.get(s.selected)
  if (first) {
    const x = first.ce === room ? first.brain.x : viewOf(first.ce).centerX
    world.controls.target.x = x
    world.camera.position.x = x
    if (first.ce === room) flyToPet(first)
  }

  function frame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    step(dt)
    world.render()
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)

  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now()
      save()
    } else if (hiddenAt) {
      const before = new Map(s.cages.map((c) => [c.id, c.poops.length]))
      applyOffline(s, (Date.now() - hiddenAt) / 1000)
      for (const ce of cages.values()) ce.cage.poops.slice(before.get(ce.cage.id)).forEach((p) => addPoopMesh(ce.view, p))
      hiddenAt = 0
      if (rollDay(s, new Date())) ui.renderGoals(true)
    }
  })
  addEventListener('pagehide', save)

  const game: Game = {
    s, pets, cages, world, ui, cat,
    forceMeet(aId, bId, what) {
      const a = pets.get(aId)!, b = pets.get(bId)!
      if (what === 'mate') conceive(a.pet.sex === 'f' ? a.pet : b.pet, a.pet.sex === 'f' ? b.pet : a.pet)
      b.brain.lvl = a.brain.lvl
      b.brain.x = a.brain.x + a.brain.reach + b.brain.reach - 0.15
      b.brain.z = a.brain.z
      a.brain.heading = Math.PI / 2
      b.brain.heading = -Math.PI / 2
      a.brain.startMeeting(b.brain, onMeet(a.brain, b.brain, what))
    },
    release(id, x, z) {
      const pe = pets.get(id)!
      movePet(pe, room, x, z)
    },
  }
  if (import.meta.env.DEV) Object.assign(window, { __game: { ...game, step, sound } })
  after?.(game)
}
