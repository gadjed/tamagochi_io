import * as THREE from 'three'
import './style.css'
import { digHole, levelHeaps } from './heaps'
import { Brain, separatePair, zoneOf, inRect, type Env, type FoodDrop, type HandInfo } from './brain'
import { CatBrain, type CatEvent } from './cat'
import {
  baseOf, BUILTINS, CAGE_PRICE, EXPAND_PRICE, FOODS, isBird, isBuiltin, isMulti, ITEMS, MAX_CAGES, placeDef, SLOT_STEP, SPECIES, TIER_PRICE,
  type FoodId, type PlaceId, type Placement, type Species,
} from './config'
import { autoPlace, copyLimit, freeCopy, moveItem, placeBlocker, resolve, snapWall } from './layout'
import { DECOR, decorBlocker, defaultDecor, freeFloorSpot, type DecorItem } from './decor'
import {
  FEEDER_REFILL, FEEDER_STOCK, GEAR_SPOT, CAT_CONCEIVE, canCourt, catFertility, catHomeBlocker, catLife, catPregnancy, catScale,
  conceiveCat, isKitten, makeCat, sexIcon, tickCatTech, type CatGear,
} from './cats'
import { NavGrid } from './nav'
import { checkAchievements, checkUrgent, describeNews, rollDay, track, type GoalEvent, type GoalNews } from './goals'
import type { Look } from './look'
import { CAT_BOWL, CAT_WATER, FLOOR_Y, TRASH, type Apartment } from './scene/apartment'
import { CageView } from './scene/cageView'
import { CatModel } from './scene/catModel'
import { Hand } from './scene/hand'
import { ballMesh, foodMesh, poopMesh, tubMesh } from './scene/items'
import { makeCreature, type Creature } from './scene/creature'
import { World } from './scene/world'
import {
  applyOffline, attemptTrick, clamp, eat, growth, homesick, isAdult, isSick, mixed, mood, overcrowd, pregnancyProgress,
  OFFLINE_CAP_SEC, OFFLINE_SCALE, stress, tickCage, tickNeeds, trickBlocker,
} from './sim'
import { cardText, dueCards, sendOff } from './rehome'
import { conceive, crowdDrift, dueNow, giveBirth, hatch, homeBlocker, layEggs, meet, relKey, warmEggs, type Meeting } from './social'
import { sound, type Voice } from './sound'
import {
  cageBlocker, cageById, canPay, load, makeCage, makePet, makeRoom, migrate, newGame, pay, persist, SCOOP_CAP, scoopLoad, wipe,
  type Cage, type Cat, type Pet, type Save,
} from './state'
import { petIcon, startScreen, UI } from './ui'
import { driveRobot, poopUnder, ROBOT_SCARE, startRobot, type RobotDrive } from './robot'
import { grantRestartBonus, markReleaseSeen, needsReleaseModal, promiseRestartBonus, releaseModal, watchServerVersion } from './release'
import {
  accountModal, createAccount, getAccount, grantAccountBonus, lastPrompted, loadAccount, markPrompted, setAccount,
  shouldPrompt, syncSave, SYNC_INTERVAL,
} from './account'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const world = new World(canvas)
/** деталізація шерсті за відстанню до камери: ближче 16 — уся, до 34 — половина шарів, далі — без шерсті */
const tmpLod = new THREE.Vector3()
function detailAt(p: THREE.Vector3) {
  const d = p.distanceTo(world.camera.position)
  return d < 16 ? 0 : d < 34 ? 1 : 2
}
// лише в розробці: сцена доступна з консолі (профілювання: __world.renderer.info, обʼєкти)
if (import.meta.env.DEV) (window as unknown as { __world: World }).__world = world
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
} else if (saved && needsReleaseModal(saved.ver)) {
  // велике оновлення: що нового — і почати спочатку з бонусом чи грати далі (вікно — лише раз)
  releaseModal(
    saved.ver,
    () => { wipe(); promiseRestartBonus(); location.reload() },
    () => run(saved),
  )
} else if (saved) run(saved)
else {
  const preview = startPreview()
  startScreen(
    (species, name, look, sex) => {
      preview.stop()
      // нова гра вже на новій версії: вікна «що нового» їй не треба
      markReleaseSeen()
      const s = newGame(species, name, Math.random, look, sex)
      const bonus = grantRestartBonus(s)
      run(s, true, bonus ? (g) => g.ui.toast(`🎁 Бонус за новий старт: +${bonus} 🪙. Загляни в магазин — там котики!`) : undefined)
    },
    (species, look) => preview.show(species, look),
    async (email) => {
      // вхід без пароля: шукаємо на сервері збереження гравця за цією поштою
      const loaded = await loadAccount(email)
      if (!loaded) throw new Error('За цією поштою ще немає збереженої гри')
      setAccount(email)
      preview.stop()
      const s = migrate(loaded)
      if (needsReleaseModal(s.ver)) {
        releaseModal(
          s.ver,
          () => { wipe(); promiseRestartBonus(); location.reload() },
          () => run(s),
        )
      } else {
        run(s)
      }
    },
  )
}
// гра зберігається сама при закритті сторінки (pagehide), тож оновлювати можна будь-коли
if (!q.has('gallery') && !q.has('quick')) watchServerVersion()

/** тваринка крупним планом у порожній клітці, поки гравець обирає вигляд */
function startPreview() {
  let pet: Creature | null = null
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
      pet = makeCreature(species, look)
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
  model: Creature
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
  cats: () => CatBrain[]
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
  // підлога квартири зберігається: предмети, які туди винесли, і какульки з вигулу
  apt.cage = s.room ??= makeRoom()
  apt.syncItems()
  // посуд на меблях: у новій грі (і в старому збереженні) — звична розстановка
  apt.setDecor(s.decor ??= defaultDecor(apt.surfaces))
  apt.onDecorChange = () => save()
  /** поставити котячу річ на вільне місце підлоги */
  function addGear(id: CatGear) {
    const it: DecorItem = { id: Math.max(0, ...apt.decor.map((d) => d.id)) + 1, kind: id, x: 0, z: 0, lvl: 0 }
    const A = apt.area
    // фонтанчик і автокормушка ЗАМІНЮЮТЬ миски: стають просто на їхнє місце (якщо воно вільне)
    const bowl = id === 'fountain' ? CAT_WATER : id === 'feeder' ? CAT_BOWL : null
    const bowlFree = !bowl || !apt.decor.some((d) => Math.hypot(d.x - bowl.x, d.z - bowl.z) < 1.2)
    const at = bowl && bowlFree
      ? { x: bowl.x, z: bowl.z, lvl: 0 }
      : freeFloorSpot(apt.surfaces, apt.decor, it, GEAR_SPOT[id], (x, z, r) => !!A.blocked?.(x, z, r, 0))
    if (!at) return false
    Object.assign(it, at)
    apt.addDecor(it)
    return true
  }
  // старе збереження: котик жив тут із лежанкою — вона лишається
  for (const g of s.giftGear ?? []) addGear(g)
  delete s.giftGear
  const cages = new Map<number, CageEnt>()
  const pets = new Map<number, PetEnt>()
  const room: CageEnt = {
    cage: apt.cage, view: apt, foods: [], toy: new THREE.Group(), toyVel: new THREE.Vector3(),
    label: null, crowdWarned: false, mixWarned: false,
  }
  const areas = () => [...cages.values(), room]
  room.cage.poops.forEach((p) => addPoopMesh(apt, p))
  /** куди можна ставити предмети в цьому місці */
  const areaOf = (ce: CageEnt) => (ce === room ? apt.area : viewOf(ce).area)
  /** перебудувати предмети місця */
  const syncArea = (ce: CageEnt) => (ce === room ? apt.syncItems() : viewOf(ce).sync())
  /** корінь мешів предметів місця */
  const itemsRoot = (ce: CageEnt) => (ce === room ? apt.items.root : viewOf(ce).eq.root)
  const petsOf = (ce: CageEnt) => [...pets.values()].filter((pe) => pe.ce === ce)
  const crowdOf = (ce: CageEnt) => (ce === room ? 0 : overcrowd(s, ce.cage))
  const stressOf = (ce: CageEnt) => (ce === room ? 0 : stress(s, ce.cage))
  const viewOf = (ce: CageEnt) => ce.view as CageView

  const ui = new UI(s, {
    reset() { resetting = true; wipe(); location.reload() },
    account() {
      const email = getAccount()
      if (email) return ui.toast(`☁️ Акаунт уже створено: ${email}. Прогрес зберігається на сервері`)
      openAccountModal()
    },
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
    buyCage(style, table, kind) {
      const tiers = kind === 'bird' ? 0 : kind
      if (s.cages.length >= MAX_CAGES || !canPay(s, CAGE_PRICE)) return
      const used = new Set(s.cages.map((c) => c.slot))
      let slot = 0
      while (used.has(slot)) slot++
      pay(s, CAGE_PRICE)
      const c = makeCage(s, slot, style, table, tiers)
      if (kind === 'bird') c.bird = true
      s.cages.push(c)
      const ce = addCage(c)
      world.flyTo(viewOf(ce).centerX)
      ui.focusCage = c.id
      ui.toast(`🪑 Новий стіл і ${kind === 'bird' ? 'пташина' : tiers ? 'багатоповерхова' : 'одноповерхова'} клітка №${slot + 1}!`)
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
    placeNew(cageId, id) {
      const ce = cages.get(cageId)
      // м'ячик і пляшечка місця не мають
      if (!ce || ITEMS[baseOf(id)].fixed) return null
      const at = autoPlace(areaOf(ce), ce.cage, id)
      if (!at) return `У клітці №${ce.cage.slot + 1} немає вільного місця для «${ITEMS[baseOf(id)].name}». Переставь щось рукою 🫳`
      ce.cage.place = { ...ce.cage.place, [id]: at }
      return null
    },
    buyCat(sex) {
      const c = makeCat(s.nextId++, Math.random, sex)
      s.cats.push(c)
      // заходить з передпокою
      addCat(c, { x: 4, z: 14 })
      sound.catVoice('meow', 1, 1)
      ui.toast(`🐈 ${sex === 'f' ? 'Кішечка' : 'Котик'} ${c.name} ${sexIcon(c)} тепер живе з вами! Не забудь насипати корму в миску на кухні`)
      save()
    },
    buyGear(id) {
      return addGear(id) ? null : 'На підлозі немає вільного місця — переставь щось'
    },
    rehome(who, id, family) {
      // прощальні сердечка над тим, хто їде
      const el = document.createElement('div')
      el.className = 'sims-blur farewell'
      el.innerHTML = '<i>🧺</i><i>💕</i><i>👋</i><i>💖</i><i>🏡</i>'
      document.body.append(el)
      setTimeout(() => el.remove(), 2600)
      sound.play('love', 0, 1)
      if (who === 'pet') {
        const pe = pets.get(id)
        if (!pe) return
        for (const o of pets.values()) if (o !== pe && o.brain.partner?.p.id === id) o.brain.decide()
        for (const [k, bl] of blurs) if (bl.a === pe || bl.b === pe) { bl.el.remove(); blurs.delete(k) }
        pe.model.root.removeFromParent()
        pe.tub.removeFromParent()
        pe.model.dispose()
        pets.delete(id)
        sendOff(s, { kind: 'pet', pet: pe.pet }, family)
        houseFor(pe.ce === room ? cages.get(pe.pet.cage)! : pe.ce)
        if (!pets.has(s.selected)) s.selected = s.pets[0]?.id ?? 0
        ui.renderPets(true)
      } else {
        const ce = catEnts.get(id)
        if (!ce) return
        ce.model.root.removeFromParent()
        catEnts.delete(id)
        sendOff(s, { kind: 'cat', cat: ce.cat }, family)
        if (catHover === ce) catHover = null
        for (const o of catEnts.values()) o.brain.decide()
      }
      ui.renderCards()
      save()
    },
    rename(petId, name) {
      const p = s.pets.find((x) => x.id === petId)
      if (!p) return
      p.name = name.slice(0, 20)
      ui.renderPets(true)
      save()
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
  function addPoopMesh(view: AreaView, p: { x: number; z: number; y?: number }) {
    const m = poopMesh()
    m.position.set(p.x, p.y ?? 0, p.z)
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
    toy.userData.item = 'ball'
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
    const model = makeCreature(p.species, p.look, p.sex)
    model.dropFineShadows()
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
  /** про відмову від нелюбої їжі кажемо раз за сесію на тваринку й страву */
  const refusedSaid = new Set<string>()
  /** про молоко й нагляд мами кажемо раз на маму за сесію */
  const milkSaid = new Set<number>()
  const fetchSaid = new Set<number>()
  /** хто вже відсував предмети — кажемо раз */
  const nudgeSaid = new Set<number>()
  /** кому вже казали, що сховалась у хатці */
  const hidSaid = new Set<number>()
  /** клітки, де вже підказали, що сінниця порожня */
  const hayWarned = new Set<number>()
  const noBabyWarned = new Set<string>()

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
    nudge(b: Brain, id: PlaceId, dx: number, dz: number) {
      const pe = pets.get(b.p.id)
      if (!pe) return false
      const ce = pe.ce
      const area = areaOf(ce)
      const cur = ce.cage.place?.[id] ?? resolve(area, ce.cage)[id]
      if (!cur) return false
      const at = { ...cur, x: cur.x + dx, z: cur.z + dz }
      if (placeBlocker(area, ce.cage, id, at)) return false
      ce.cage.place = { ...ce.cage.place, [id]: at }
      syncArea(ce)
      sound.play('plop')
      if (!nudgeSaid.has(b.p.id)) {
        nudgeSaid.add(b.p.id)
        ui.toast(`👃 ${b.p.name} відсунула носом ${placeDef(id).name.toLowerCase()}, щоб пройти`)
      }
      return true
    },
    climbedOver() {},
    milk(baby: Brain, mom: Brain) {
      if (milkSaid.has(mom.p.id)) return
      milkSaid.add(mom.p.id)
      ui.toast(`🍼 ${baby.p.name} п'є мамине молоко — ${mom.p.name} лягла й годує малюків. Корм їм поки не потрібен`)
    },
    fetched(mom: Brain, baby: Brain) {
      if (fetchSaid.has(mom.p.id)) return
      fetchSaid.add(mom.p.id)
      ui.toast(`👀 ${mom.p.name} наглядає: ${baby.p.name} відбився — мама прибігла й кличе до себе`)
    },
    refused(b: Brain, id: FoodId, fromHand: boolean) {
      const p = b.p
      const first = !p.discovered.hated
      p.discovered.hated = true
      p.stats.fun = clamp(p.stats.fun - 3)
      if (fromHand) p.stats.trust = clamp(p.stats.trust - 1)
      const key = `yuck:${p.id}:${id}`
      if (first || !refusedSaid.has(key)) {
        refusedSaid.add(key)
        ui.toast(first
          ? `🤢 ${p.name}: фу! ${FOODS[id].name} — нелюба їжа. Понюхала й відвернулась`
          : `🤢 ${p.name} не їсть: ${FOODS[id].name.toLowerCase()} — нелюба їжа${fromHand ? '. Запропонуй щось інше' : ''}`)
      }
      save()
    },
    petEnough(b: Brain, stage: 'enough' | 'bite') {
      const p = b.p
      if (stage === 'enough') return ui.toast(`😒 ${p.name}: вже досить гладити — набридає`)
      const bites = p.species === 'hamster' || p.species === 'chinchilla'
      ui.toast(bites ? `😾 Кусь! ${p.name} набридло, що її весь час гладять. Дай їй спокій` : `😾 ${p.name} набридло — відійшла. Дай їй трохи спокою`)
    },
    takeFood(b: Brain, drop: FoodDrop) {
      const list = b.env.foods
      const i = list.indexOf(drop)
      if (i >= 0) list.splice(i, 1)
      drop.mesh.removeFromParent()
    },
    dig(b: Brain, x: number, z: number, dt: number) {
      const ce = pets.get(b.p.id)!.ce
      // копають лише в клітці; у квартирі підлога — не підстилка
      if (ce === room || !ce.cage) return
      const c = ce.cage
      c.heaps ??= []
      const L = ce.view.levels[0]
      digHole(c.heaps, THREE.MathUtils.clamp(x, L.minX, L.maxX), THREE.MathUtils.clamp(z, L.minZ, L.maxZ), 0.15 * dt)
    },
    poop(b: Brain, x: number, z: number) {
      const ce = pets.get(b.p.id)!.ce
      const L = ce.view.levels[0]
      // з полиці какулька падає на підлогу клітки; на меблях у квартирі — лишається на них
      const top = ce === room && b.lvl > 0 ? ce.view.levels[b.lvl] : null
      const p: { x: number; z: number; y?: number } = top ? { x, z, y: top.y } : {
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
    if (what === 'cuddle') {
      sound.play('happy', 2, loudness(pa.ce, a.x, a.z))
      // закохана пара, але малюків не буде через дім: пояснюємо раз на пару й причину
      const why = homeBlocker(s, a.p, b.p)
      const wk = key + ':' + why?.slice(0, 12)
      if (why && !noBabyWarned.has(wk)) {
        noBabyWarned.add(wk)
        ui.toast(`💞 ${a.p.name} і ${b.p.name} хотіли б малюків, але ${why}`)
      }
    }
    return what
  }

  for (const c of s.cages) addCage(c)
  ui.scoopLoad(scoopLoad(s), SCOOP_CAP)
  for (const p of s.pets) addPet(p)
  for (const ce of cages.values()) houseFor(ce)
  if (away > 1800) ui.toast(`З поверненням! Тваринки чекають на тебе`)
  const lost = s.pets.filter((p) => p.roam)
  if (lost.length && away > 600) {
    ui.toast(`😟 ${lost.map((p) => p.name).join(', ')} весь цей час ${lost.length > 1 ? 'блукали' : 'блукала'} квартирою. Поверни в клітку!`)
  }

  // ---- котики: купують у магазині; котик і кішечка заводять кошенят
  interface CatEnt { cat: Cat; brain: CatBrain; model: CatModel; kind: string; playWith: number | null }
  const catEnts = new Map<number, CatEnt>()
  /** котик під курсором */
  let catHover: CatEnt | null = null
  /** котик, по якому натиснули: короткий тиць — відкрити його «Характер» */
  function addCat(c: Cat, at?: { x: number; z: number }) {
    const model = new CatModel(c.seed)
    model.dropFineShadows()
    apt.inner.add(model.root)
    const brain: CatBrain = new CatBrain(c, {
      place: apt,
      bowls: s.catBowls,
      roamers: () => petsOf(room).map((pe) => pe.brain),
      cages: () => [...cages.values()].map((ce) => ({ x: viewOf(ce).centerX, front: viewOf(ce).dims.halfD + 4 })),
      event: (e) => catEvent(e, ent),
      others: () => [...catEnts.values()].filter((o) => o !== ent).map((o) => o.brain),
      litterLoad: (x, z) => room.cage.poops.filter((p) => p.y !== undefined && Math.hypot(p.x - x, p.z - z) < 1.2).length,
      // котик іде до кішечки, яка поруч на підлозі й не зайнята
      mate: () => {
        if (c.sex !== 'm') return undefined
        // залицяються й тоді, коли кошенят не буде (таблетки, налаштування, тіснота) — просто муркочуть
        const f = [...catEnts.values()].find((o) => o.cat.sex === 'f' && canCourt(c, o.cat) &&
          !o.brain.perch && !o.brain.jumping && o.brain.kind !== 'held' && o.brain.kind !== 'sleep')
        return f?.brain
      },
    })
    if (at) { brain.x = at.x; brain.z = at.z }
    const ent: CatEnt = { cat: c, brain, model, kind: '', playWith: null }
    catEnts.set(c.id, ent)
    return ent
  }
  for (const c of s.cats) addCat(c)
  // поки нас не було, кошенята підросли, а котята могли й народитися
  for (const b of catLife(s, Math.min(away, OFFLINE_CAP_SEC) * OFFLINE_SCALE)) {
    for (const k of b.kittens) addCat(k, { x: catEnts.get(b.mom.id)!.brain.x, z: catEnts.get(b.mom.id)!.brain.z })
    if (b.kittens.length) ui.toast(`🐱 Поки тебе не було, ${b.mom.name} привела кошенят: ${b.kittens.map((k) => k.name).join(', ')}!`)
  }

  const catSaid = new Set<string>()
  /** пустощі котика: підказки (по разу) і звуки */
  function catEvent(e: CatEvent, ce: CatEnt) {
    const cat = ce.brain
    const v = loudness(room, cat.x, cat.z)
    const once = (key: string, text: string) => {
      if (catSaid.has(key)) return
      catSaid.add(key)
      ui.toast(text)
    }
    const n = ce.cat.name
    switch (e.kind) {
      case 'toy':
        sound.catVoice('meow', v * 0.6, 8)
        once(`toy:${ce.cat.id}:${e.fav}`, e.fav
          ? `😻 ${n} обожнює свою улюблену іграшку — ${e.name.toLowerCase()}!`
          : `😺 ${n} ганяє: ${e.name.toLowerCase()}`)
        if (e.fav) sound.play('purr', 1, v * 0.5)
        break
      case 'zoom':
        sound.catVoice('meow', v * 0.7, 8)
        once('zoom:' + ce.cat.id, `💨 ${n} зловив тигидика — шалено ганяє по квартирі!`)
        break
      case 'fight': {
        const f = catEnts.get(e.with)
        sound.catVoice('meow', v, 2)
        sound.play('bonk', 0, v * 0.7)
        once('fight', `💢 ${n}${f ? ` і ${f.cat.name}` : ''} влаштували бійку!`)
        break
      }
      case 'court': {
        const f = catEnts.get(e.with)
        if (!f) break
        if (!sound.catVoice('purr', v, 2)) sound.play('purr', 1, v)
        // не щоразу: іноді просто помуркотіли
        const why = canCourt(ce.cat, f.cat) ? catHomeBlocker(s, Date.now(), f.cat) : null
        if (canCourt(ce.cat, f.cat) && !why && Math.random() < CAT_CONCEIVE * catFertility(s)) {
          conceiveCat(f.cat, ce.cat)
          ui.toast(`💕 ${n} і ${f.cat.name} помуркотіли одне до одного — скоро будуть кошенята!`)
          save()
        } else if (why) once('nokit:' + why.slice(0, 12), `💕 ${n} залицяється до ${f.cat.name}, але кошенят не буде: ${why}`)
        else once('court', `💕 ${n} залицяється до ${f.cat.name}`)
        break
      }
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
      case 'swipe':
        sound.play('bonk', 0, v * 0.8)
        once('swipe', `😼 Дзень! ${n} зіштовхнув зі столу: ${e.name.toLowerCase()}. Візьми рукою й постав назад — або тицьни по котику, поки цілиться`)
        break
      case 'poop': {
        sound.play('plop', 0, v)
        const p = { x: e.x, z: e.z, ...(e.inLitter ? { y: 0.3 } : {}) }
        room.cage.poops.push(p)
        addPoopMesh(apt, p)
        if (!e.inLitter) once('poop-floor', `💩 ${n} зробив справи просто на підлогу! Купи лоток 🚽 у магазині — і буде чистота`)
        save()
        break
      }
      case 'milk': {
        const m = catEnts.get(e.mom)
        once('milk:' + e.mom, `🍼 ${n} п'є мамине молоко${m ? ` — ${m.cat.name} лягла й годує кошенят` : ''}. Корм кошенятам поки не потрібен`)
        break
      }
      case 'fetched': {
        const k = catEnts.get(e.kitten)
        once('fetched:' + ce.cat.id, `👀 ${n} наглядає: ${k ? k.cat.name : 'кошеня'} відбилося — мама прибігла й кличе до себе`)
        break
      }
      case 'petEnough':
        if (e.stage === 'enough') ui.toast(`😒 ${n} б'є хвостом — вже досить гладити`)
        else {
          sound.catVoice('meow', v, 2)
          ui.toast(`😾 Кусь! ${n} набридло, що весь час гладять. Дай котику спокій`)
        }
        break
      case 'scolded':
        sound.catVoice('meow', v, 2)
        ui.toast(`🙀 ${n}, не можна!`)
        break
      case 'shooed':
        sound.catVoice('meow', v, 2)
        ui.toast(`🧹 ${n} втік від совка. Совком не граються!`)
        break
      case 'held':
        once('held', `🐈 ${n} у тебе на руках — муркоче. Відпусти, де хочеш: на підлогу, диван чи стіл`)
        break
      case 'dropped':
        if (e.name) once('dropped:' + e.name, `🐈 ${n} тепер на: ${e.name}`)
        break
      case 'wriggled':
        sound.catVoice('meow', v, 1)
        ui.toast(`😾 ${n} набридло на руках — вирвався і зістрибнув`)
        break
    }
  }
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
    // у хатці сховалась — рукою не дістати
    const boxes = [...pets.values()].filter((pe) => !pe.brain.hidden).map((pe) => pe.model.hitbox)
    const petHit = ray.intersectObjects(boxes, false)[0]
    const catHit = ray.intersectObjects([...catEnts.values()].map((c) => c.model.hitbox), false)[0]
    overCat = !!catHit && (!petHit || catHit.distance < petHit.distance)
    catHover = overCat ? [...catEnts.values()].find((c) => c.model.hitbox === catHit.object) ?? null : null
    hover = petHit && !overCat ? [...pets.values()].find((pe) => pe.model.hitbox === petHit.object) ?? null : null
    const tool = ui.tool
    if (hover && petHit && (tool === 'hand' || tool === 'bath' || tool === 'medicine')) {
      // рука ковзає по шерсті: швидкість цього руху і є ласка
      curCe = hover.ce
      hover.ce.view.local(petHit.point, local)
      cursor.copy(petHit.point)
      return
    }
    if (overCat && catHit && (tool === 'hand' || tool === 'scoop')) {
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

  // ---- переставити предмет: затиснути рукою, перенести (R — повернути) і відпустити — у клітці, в іншу клітку чи на підлогу
  /** що в руці: предмет з місцем, миска або м'ячик (він котиться, тож місця не має) */
  type Held = PlaceId | 'ball' | 'decor'
  interface Drag {
    from: CageEnt; id: Held; rot: number; src: THREE.Object3D; ghost: THREE.Object3D; mats: THREE.MeshStandardMaterial[]
    /** тарілка, чашка, книжка з квартири */
    decor?: DecorItem
  }
  let drag: Drag | null = null
  const dragTmp = new THREE.Vector3()
  const dragPlane = new THREE.Plane()
  const heldDef = (id: Held, dec?: DecorItem): { name: string; r: number; fixed?: boolean } =>
    id === 'decor' ? { ...DECOR[dec?.kind ?? 'cup'], fixed: false } : id === 'ball' ? { ...ITEMS.ball, fixed: false } : placeDef(id)
  const heldIcon = (id: PlaceId | 'ball') => (isBuiltin(id) ? BUILTINS[id].icon : ITEMS[baseOf(id)].icon)
  const decorOf = (o: THREE.Object3D) => apt.decor.find((d) => d.id === o.userData.decor)

  /** предмет під курсором: обладнання, миски, м'ячик */
  function itemUnderCursor() {
    let best: { ce: CageEnt; obj: THREE.Object3D; d: number } | null = null
    for (const ce of areas()) {
      const targets = ce.toy.visible && ce !== room ? [itemsRoot(ce), ce.toy] : ce === room ? [itemsRoot(ce), apt.decorRoot] : [itemsRoot(ce)]
      const hit = ray.intersectObjects(targets, true).find((h) => h.object.visible)
      if (!hit || (best && best.d < hit.distance)) continue
      let o: THREE.Object3D | null = hit.object
      while (o && o.userData.item === undefined) o = o.parent
      if (o) best = { ce, obj: o, d: hit.distance }
    }
    return best
  }

  function startDrag() {
    const got = itemUnderCursor()
    if (!got) return false
    const id = got.obj.userData.item as Held
    const dec = id === 'decor' ? decorOf(got.obj) : undefined
    if (id === 'decor' && (!dec || apt.falling(dec.id))) return true
    const def = heldDef(id, dec)
    if (def.fixed) { ui.toast(`${def.name} не переставляється`); return true }
    got.obj.scale.setScalar(1)
    lifted = null
    const ghost = got.obj.clone(true)
    const mats: THREE.MeshStandardMaterial[] = []
    ghost.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const mat = (m.material as THREE.MeshStandardMaterial).clone()
      mat.transparent = true
      mat.opacity = 0.8
      m.material = mat
      mats.push(mat)
    })
    // у квартирі все трохи більше: тримаємо предмет у масштабі того місця, звідки взяли
    got.obj.getWorldScale(ghost.scale)
    world.scene.add(ghost)
    got.obj.visible = false
    const rot = id === 'ball' ? 0 : id === 'decor' ? dec!.rot ?? 0 : got.ce.cage.place?.[id]?.rot ?? 0
    // упала чашка — у руці знову стоїть рівно
    if (dec) ghost.rotation.set(0, 0, 0)
    drag = { from: got.ce, id, rot, src: got.obj, ghost, mats, decor: dec }
    sound.play('creak', 0, 0.5)
    return true
  }

  // R — повернути предмет у руці на чверть оберту
  addEventListener('keydown', (e) => {
    if (!drag || e.code !== 'KeyR' || e.repeat) return
    drag.rot = (drag.rot + 1) % 4
    sound.play('creak', 0, 0.3)
  })

  /** куди зараз упаде предмет: найближча до камери поверхня (полиця, дно клітки, підлога) */
  function dropTarget(): { ce: CageEnt; at: Placement; y: number } | null {
    if (!drag) return null
    const m = heldDef(drag.id, drag.decor).r * 0.7, rot = drag.rot
    const wall = !drag.decor && drag.id !== 'ball' && drag.id !== 'decor' && !!placeDef(drag.id).wall
    let best: { ce: CageEnt; at: Placement; y: number; d: number } | null = null
    // посуд — лише по квартирі: підлога й поверхні меблів
    for (const ce of drag.decor ? [room] : areas()) {
      const v = ce.view
      v.levels.forEach((L, lvl) => {
        dragTmp.set(0, L.y, 0)
        v.root.localToWorld(dragTmp)
        dragPlane.set(new THREE.Vector3(0, 1, 0), -dragTmp.y)
        if (!ray.ray.intersectPlane(dragPlane, hitW)) return
        const d = ray.ray.origin.distanceTo(hitW)
        if (best && best.d < d) return
        const p = v.root.worldToLocal(hitW.clone())
        // біля краю полиці — притягуємо всередину
        if (!inRect(L, p.x, p.z, ce === room ? 0 : 0.8)) return
        const x = Math.max(L.minX + m, Math.min(L.maxX - m, p.x))
        const z = Math.max(L.minZ + m, Math.min(L.maxZ - m, p.z))
        // сінниця — до найближчої стінки дна, сама повертається сіном досередини
        if (wall) {
          if (lvl > 0 || ce === room) return
          best = { ce, at: snapWall(L, { x: p.x, z: p.z, lvl }), y: L.y, d }
          return
        }
        best = { ce, at: { x, z, lvl, ...(rot ? { rot } : {}) }, y: L.y, d }
      })
    }
    return best
  }

  /** чому сюди не можна; null — можна */
  function dropBlocker(t: { ce: CageEnt; at: Placement }) {
    if (!drag) return 'Нічого не тримаєш'
    if (drag.decor) {
      const A = areaOf(room)
      const kind = drag.decor.kind
      return decorBlocker(apt.surfaces, apt.decor, drag.decor, t.at, (x, z, r) => !!A.blocked?.(x, z, r, 0, kind))
    }
    const id = drag.id as PlaceId | 'ball'
    const def = heldDef(id)
    if (isBuiltin(id) && t.ce !== drag.from) return `${def.name} лишається у своїй клітці`
    if (id === 'ball') {
      if (t.ce === room) return "М'ячик — лише в клітку: у квартирі закотиться під диван"
      if (t.at.lvl > 0) return "М'ячик котиться лише по дну"
    }
    if (t.ce !== drag.from && !isBuiltin(id) && (id === 'ball' ? t.ce.cage.owned.includes(id) : !freeCopy(t.ce.cage, baseOf(id)))) {
      const where = t.ce === room ? 'На підлозі' : `У клітці №${t.ce.cage.slot + 1}`
      return isMulti(baseOf(id)) && id !== 'ball'
        ? `${where} уже досить: ${def.name.toLowerCase()} — ${copyLimit(t.ce.cage)} шт. (у більшій клітці вміститься більше)`
        : `${where} уже є ${def.name.toLowerCase()}`
    }
    if (id === 'ball') return null
    return placeBlocker(areaOf(t.ce), t.ce.cage, id, t.at)
  }

  /** чи можна зараз узяти предмет: рукою, не по тваринці й не по котику */
  const canTakeItem = () => (ui.tool === 'carry' || ui.tool === 'hand') && !hover && !overCat

  /** предмет під курсором ледь збільшується: видно, що його можна взяти */
  let lifted: THREE.Object3D | null = null
  function highlightItem() {
    const got = !drag && !pressed && canTakeItem() ? itemUnderCursor() : null
    const o = got && !heldDef(got.obj.userData.item as Held, decorOf(got.obj)).fixed ? got.obj : null
    if (o === lifted) return
    lifted?.scale.setScalar(1)
    lifted = o
    lifted?.scale.setScalar(1.08)
  }

  function dragTick() {
    highlightItem()
    if (!drag) return
    const t = dropTarget()
    const ok = !!t && !dropBlocker(t)
    if (t) {
      dragTmp.set(t.at.x, t.y + 0.35, t.at.z)
      t.ce.view.root.localToWorld(dragTmp)
      drag.ghost.position.copy(dragTmp)
      t.ce.view.root.getWorldScale(drag.ghost.scale)
    } else {
      drag.ghost.position.copy(cursor)
    }
    // настінна сінниця повертається сама, за стінкою
    if (t && drag.id !== 'ball' && drag.id !== 'decor' && placeDef(drag.id).wall) drag.rot = t.at.rot ?? 0
    if (drag.id !== 'ball') drag.ghost.rotation.set(0, (drag.rot * Math.PI) / 2, 0)
    for (const m of drag.mats) m.emissive.setHex(ok ? 0x000000 : 0x7a1010)
  }

  /** які заняття тримаються за цей предмет */
  const USES: Partial<Record<Held, string[]>> = {
    wheel: ['wheel'], tunnel: ['tunnel'], chew: ['chew'], hayrack: ['hay'], water: ['drink'], ball: ['ball'],
    house: ['sleep'], bed: ['sleep'], hut: ['sleep'], hammock: ['sleep'],
  }

  function endDrag() {
    if (!drag) return
    const d = drag
    const t = dropTarget()
    const no = t ? dropBlocker(t) : d.decor ? 'Постав на меблі чи на підлогу' : 'Постав у клітку чи на підлогу'
    drag = null
    world.scene.remove(d.ghost)
    d.mats.forEach((m) => m.dispose())
    d.src.visible = true
    if (!t || no) {
      // не вийшло: предмет лишається, де стояв
      if (no) ui.toast(`↩️ ${no}`)
      return
    }
    if (d.decor) {
      // переставили посуд: стоїть рівно там, куди поставили
      Object.assign(d.decor, { x: t.at.x, z: t.at.z, lvl: t.at.lvl, rot: d.rot, down: false })
      apt.placeDecor(d.decor)
      sound.play('plop')
      save()
      return
    }
    const id = d.id as PlaceId | 'ball'
    const def = heldDef(id)
    if (id === 'ball') {
      // м'ячик місця не має: просто кладемо його й переносимо «власність» між клітками
      if (t.ce !== d.from) {
        d.from.cage.owned.splice(d.from.cage.owned.indexOf('ball'), 1)
        t.ce.cage.owned.push('ball')
      }
      t.ce.toy.position.set(t.at.x, 0.34, t.at.z)
      t.ce.toyVel.set(0, 0, 0)
      t.ce.toy.visible = true
    } else {
      moveItem(d.from.cage, t.ce.cage, id, t.at)
      syncArea(d.from)
      if (t.ce !== d.from) syncArea(t.ce)
    }
    // хто бігав у колесі чи спав у хатці, яку забрали, — шукає собі інше заняття
    const kinds = USES[id === 'ball' ? id : baseOf(id)] ?? []
    for (const pe of pets.values()) {
      if ((pe.ce === d.from || pe.ce === t.ce) && kinds.includes(pe.brain.act.kind)) pe.brain.decide()
    }
    sound.play('plop')
    if (t.ce !== d.from) {
      ui.toast(t.ce === room ? `${heldIcon(id)} ${def.name} — на підлозі квартири, для тих, хто на вигулі`
        : `${heldIcon(id)} ${def.name} — у клітці №${t.ce.cage.slot + 1}`)
      ui.refresh()
    }
    save()
  }

  /** меблі й підлога квартири та столи з клітками (без тваринок, котика і їжі) */
  function aptSolids() {
    const list = apt.root.children.filter((c) => c !== apt.inner && c !== apt.poops)
    for (const ce of cages.values()) list.push(viewOf(ce).shell)
    return list
  }

  /** котячі миски: їжа — клік поруч, вода — глечиком */
  const nearCatBowl = (p: { x: number; z: number }) => Math.hypot(local.x - p.x, local.z - p.z) < 2.2

  /** куди лягає їжа: полиця клітки, диван, ліжко, стіл — те, що під курсором і найближче до камери */
  const fp = new THREE.Plane(), fv = new THREE.Vector3(), fw = new THREE.Vector3()
  function foodSpot(): { ce: CageEnt; x: number; z: number; lvl: number; y: number } | null {
    let best: { ce: CageEnt; x: number; z: number; lvl: number; y: number; d: number } | null = null
    // полиці кліток: промінь до площини кожної полиці
    for (const ce of cages.values()) {
      const v = viewOf(ce)
      v.levels.forEach((L, lvl) => {
        if (lvl === 0) return
        fv.set(0, L.y, 0)
        v.root.localToWorld(fv)
        fp.set(new THREE.Vector3(0, 1, 0), -fv.y)
        if (!ray.ray.intersectPlane(fp, fw)) return
        const d = ray.ray.origin.distanceTo(fw)
        const q = v.root.worldToLocal(fw.clone())
        if (!inRect(L, q.x, q.z) || (best && best.d < d)) return
        best = { ce, x: q.x, z: q.z, lvl, y: L.y, d }
      })
    }
    if (!curCe) return best
    // дно клітки чи підлога квартири під курсором — якщо полиця його не затуляє
    const d0 = ray.ray.origin.distanceTo(cursor)
    if (best && (best as { d: number }).d < d0) return best
    if (curCe === room) {
      // меблі в квартирі: поверхня, на яку показує курсор
      const i = apt.levels.findIndex((L, k) => k > 0 && inRect(L, local.x, local.z) && Math.abs(L.y - local.y) < 1.2)
      if (i > 0) return { ce: room, x: local.x, z: local.z, lvl: i, y: apt.levels[i].y }
    }
    return { ce: curCe, x: local.x, z: local.z, lvl: 0, y: 0 }
  }

  function dropFood() {
    const id = ui.food
    if (!curCe || ui.count(id) <= 0) return
    // автокормушка замінила миску — тоді клік їжею біля неї поповнює запас (нижче), а не миску
    if (curCe === room && nearCatBowl(CAT_BOWL) && !apt.decor.some((d) => d.kind === 'feeder')) {
      if (s.catBowls.bowl > 90) return ui.toast('Котяча миска й так повна')
      s.catBowls.bowl = 100
      sound.play('crunch')
      return ui.toast(s.cats.length ? `🐟 Насипала котячого корму. ${s.cats.map((c) => c.name).join(', ')} задоволені` : '🐟 Насипала котячого корму — котика ще нема, купи в магазині')
    }
    // автокормушка: клік їжею біля неї поповнює запас (без спожиття — як миска)
    if (curCe === room) {
      const f = apt.decor.find((d) => d.kind === 'feeder')
      if (f && Math.hypot(local.x - f.x, local.z - f.z) < 2.2) {
        const stock = s.feederStock ?? FEEDER_STOCK
        s.feederStock = Math.min(FEEDER_STOCK, stock + FEEDER_REFILL)
        sound.play('crunch')
        return ui.toast(s.feederStock >= FEEDER_STOCK ? '🥫 Автокормушка повна — миска наповнюватиметься сама' : `🥫 Поповнила запас автокормушки на ${FEEDER_REFILL}`)
      }
    }
    // клік їжею просто по сінниці чи мисці (промінь влучив у предмет) — наповнити її
    const hit = itemUnderCursor()
    const hitId = hit && hit.ce !== room ? hit.obj.userData.item as PlaceId : null
    if (hit && hitId === 'hayrack') {
      const hc = hit.ce.cage
      if (id !== 'hay') return ui.toast(ui.count('hay') > 0 ? '🌾 Сінницю наповнюють сіном: вибери 🌾 серед їжі' : '🌾 Сінницю наповнюють сіном — купи 🌾 у магазині (розділ «Продукти»)')
      if (hc.hay >= 95) return ui.toast('🌾 Сінниця й так повна')
      useFood(id)
      hc.hay = clamp(hc.hay + 50)
      hayWarned.delete(hc.id)
      return ui.toast(hc.hay >= 95 ? '🌾 Сінниця повна' : '🌾 Сінницю поповнено — ще жменька, і буде повна')
    }
    if (hit && hitId === 'food' && id === 'pellets') {
      const hc = hit.ce.cage
      if ((hc.food ?? 0) >= 95) return ui.toast('🥣 Миска й так повна корму')
      hc.food = 100
      sound.play('crunch')
      return ui.toast('🥣 Насипала корму в миску — тваринки їстимуть самі, коли зголодніють')
    }
    const at = foodSpot()
    if (!at) return
    if (at.ce.foods.length >= 8) return ui.toast('Тут уже забагато їжі')
    useFood(id)
    const mesh = foodMesh(id)
    mesh.position.set(at.x, at.y, at.z)
    mesh.rotation.y = Math.random() * Math.PI
    at.ce.view.inner.add(mesh)
    at.ce.foods.push({ id, x: at.x, z: at.z, mesh, ...(at.lvl ? { lvl: at.lvl } : {}) })
  }

  // ---- совок: збирає какульки й залишки їжі в себе, а висипають його в смітник (або, якщо промахнулися, — на підлогу)
  let fullWarned = 0
  let lastScoopDown = 0
  let lastScoopAt = { x: 1e4, z: 1e4 }
  let lastScoopGot = false
  const nearBin = () => curCe === room && Math.hypot(local.x - TRASH.x, local.z - TRASH.z) < 2.6

  function scoopAt() {
    if (!curCe) return
    if (nearBin()) return emptyScoop()
    const c = curCe.cage, bag = s.scoop!
    const full = () => scoopLoad(s) >= SCOOP_CAP
    let warn = false
    for (let i = c.poops.length - 1; i >= 0; i--) {
      const p = c.poops[i]
      if (Math.hypot(p.x - local.x, p.z - local.z) >= 0.6) continue
      if (full()) { warn = true; break }
      c.poops.splice(i, 1)
      curCe.view.poops.remove(curCe.view.poops.children[i])
      bag.poops++
      c.dirt = clamp(c.dirt - 2)
    }
    // залишки їжі, яку ніхто не їсть (каша-малаша), — теж у совок
    for (let i = curCe.foods.length - 1; i >= 0; i--) {
      const f = curCe.foods[i]
      if (Math.hypot(f.x - local.x, f.z - local.z) >= 0.7) continue
      if (full()) { warn = true; break }
      curCe.foods.splice(i, 1)
      curCe.view.inner.remove(f.mesh)
      bag.food.push(f.id)
    }
    if (warn && performance.now() - fullWarned > 4000) {
      fullWarned = performance.now()
      ui.toast('🧹 Совок повний! Висип його в смітник 🗑️ у кутку вітальні біля кліток')
    }
    ui.scoopLoad(scoopLoad(s), SCOOP_CAP)
  }

  /** висипати в смітник: за какульки — монети й завдання */
  function emptyScoop() {
    const bag = s.scoop!
    if (!scoopLoad(s)) return
    const n = bag.poops
    if (n) {
      s.coins += 2 * n
      goal('scoop', n)
    }
    const food = bag.food.length
    s.scoop = { poops: 0, food: [] }
    apt.openBin()
    sound.play('plop')
    ui.toast(`🗑️ Висипано${n ? `: какульок ${n} (+${2 * n} 🪙)` : ''}${food ? `${n ? ',' : ':'} залишків їжі ${food}` : ''}`)
    ui.scoopLoad(0, SCOOP_CAP)
    save()
  }

  /** подвійний клік совком не над смітником — усе висипається на підлогу. Доведеться прибирати знову */
  function spillScoop() {
    if (!curCe || !scoopLoad(s)) return
    const bag = s.scoop!, ce = curCe
    // лягає на ту поверхню, куди клікнули: дно клітки (не за ґратами) або стіл, меблі, підлога квартири
    const L = ce === room ? null : ce.view.levels[0]
    const y = ce === room && local.y > 0.3 ? local.y : 0
    const spot = () => {
      let x = local.x + (Math.random() - 0.5) * 1.6, z = local.z + (Math.random() - 0.5) * 1.6
      if (L) {
        x = THREE.MathUtils.clamp(x, L.minX + 0.3, L.maxX - 0.3)
        z = THREE.MathUtils.clamp(z, L.minZ + 0.3, L.maxZ - 0.3)
      }
      return y ? { x, z, y } : { x, z }
    }
    for (let i = 0; i < bag.poops; i++) {
      const p = spot()
      ce.cage.poops.push(p)
      addPoopMesh(ce.view, p)
    }
    // на меблях квартири — їжа на їхньому «поверсі»: дістане той, хто туди залазить
    const lvl = y ? apt.levels.findIndex((L, k) => k > 0 && inRect(L, local.x, local.z) && Math.abs(L.y - y) < 1.2) : -1
    for (const id of bag.food) {
      const p = spot()
      const mesh = foodMesh(id)
      mesh.position.set(p.x, y, p.z)
      ce.view.inner.add(mesh)
      ce.foods.push({ id, x: p.x, z: p.z, mesh, ...(lvl > 0 ? { lvl } : {}) })
    }
    s.scoop = { poops: 0, food: [] }
    sound.play('plop')
    ui.toast('🙈 Ой, висипалось! Збери знову й неси в смітник 🗑️')
    ui.scoopLoad(0, SCOOP_CAP)
    save()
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
    if (ui.tool === 'scoop') {
      // висипати — подвійний клік у те саме порожнє місце (швидко збирати какульки одну за одною можна спокійно)
      const now = performance.now(), before = scoopLoad(s)
      const same = Math.hypot(local.x - lastScoopAt.x, local.z - lastScoopAt.z) < 0.6
      if (now - lastScoopDown < 350 && same && !lastScoopGot && !nearBin()) spillScoop()
      else scoopAt()
      lastScoopGot = scoopLoad(s) !== before
      lastScoopDown = now
      lastScoopAt = { x: local.x, z: local.z }
    }
    // рукою ✋ чи 🫳 повз тваринку — взяти предмет, щоб переставити
    const took = canTakeItem() && startDrag()
    if (took) grabPet = null
    // перекинутий вазон — підняти
    if (!took && ui.tool === 'hand' && !hover && !overCat) {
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
    if (drag) {
      if (e.type === 'pointerup') endDrag()
      else { const d = drag; drag = null; world.scene.remove(d.ghost); d.src.visible = true }
    }
    if (e.type === 'pointerup' && ui.tool === 'food' && performance.now() - pressAt < 300) dropFood()
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)

  /** тваринка, яка зараз у руці: рука вміщає лише одну — іншу не піднімеш, доки не відпустиш */
  const inHand = (): PetEnt | CatEnt | null =>
    [...pets.values()].find((pe) => pe.brain.act.kind === 'held') ??
    [...catEnts.values()].find((ce) => ce.brain.kind === 'held') ?? null

  function infoFor(pe: PetEnt): HandInfo {
    const held = pe.brain.act.kind === 'held'
    if (held && curCe) pe.brain.heldOver = curCe.view
    const here = curCe === pe.ce || held
    const grab = grabPet === pe && !inHand()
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
    // м'ячик у руці не котиться і не видно його на старому місці
    toy.visible = ce.cage.owned.includes('ball') && drag?.src !== toy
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
        separatePair(a, b, ce.view)
      }
    }
  }

  /** пташина клітка: гойдалка, яйця, вилуплення */
  function birdCage(ce: CageEnt, v: CageView, dt: number) {
    const here = [...pets.values()].filter((pe) => pe.ce === ce)
    v.tickSwing(dt, here.some((pe) => pe.brain.act.kind === 'swing' && pe.brain.act.phase === 'do'))
    const c = ce.cage
    if (c.eggs?.length && here.some((pe) => pe.brain.brooding)) {
      for (const egg of warmEggs(c, dt)) {
        const baby = hatch(s, c, egg)
        if (!baby) continue
        const be = addPet(baby, { x: egg.x, z: egg.z })
        be.brain.lvl = 0
        be.brain.clampIn()
        sound.voice(baby.species, 'baby', 0.8 * loudness(ce, egg.x, egg.z))
        ui.toast(`🐣 Вилупилося пташеня: ${baby.name}!`)
        ui.renderPets(true)
        announce(checkAchievements(s))
        save()
      }
    }
    v.syncEggs(c.eggs, t)
  }

  function births() {
    for (const pe of [...pets.values()]) {
      if (!dueNow(pe.pet) || pe.brain.act.kind === 'held') continue
      const mom = pe.pet
      if (isBird(mom.species)) {
        // птаха спершу сідає в гніздо, а тоді несеться
        if (mom.roam) continue
        if (!pe.brain.brooding) {
          if (pe.brain.act.kind !== 'brood') pe.brain.brood(40)
          continue
        }
        const eggs = layEggs(s, mom, pe.brain.x, pe.brain.z)
        sound.play('birth', 0, Math.max(0.5, loudness(pe.ce, pe.brain.x, pe.brain.z)))
        ui.toast(`🥚 ${mom.name} знесла ${eggs.length} ${eggs.length === 1 ? 'яйце' : eggs.length < 5 ? 'яйця' : 'яєць'}! Тепер їх треба висидіти`)
        save()
        continue
      }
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

  /** цензура: розмиття над задом, поки тваринка чи котик його вилизує (як у The Sims) */
  const censors = new Map<object, HTMLDivElement>()
  function syncCensor(who: { censored: boolean }, root: THREE.Object3D) {
    let el = censors.get(who)
    if (!who.censored) {
      if (el) { el.remove(); censors.delete(who) }
      return
    }
    if (!el) {
      el = document.createElement('div')
      el.className = 'sims-blur censor'
      document.body.append(el)
      censors.set(who, el)
    }
    // зад — це дві третини тіла назад від центра; розмиття центроване на ньому
    tmpV.set(0, 0.3, -0.45)
    root.localToWorld(tmpV).project(world.view)
    el.hidden = tmpV.z > 1
    const r = Math.max(26, innerHeight * 0.045)
    el.style.left = `${(tmpV.x * 0.5 + 0.5) * innerWidth}px`
    el.style.top = `${(-tmpV.y * 0.5 + 0.5) * innerHeight}px`
    el.style.width = el.style.height = `${r * 2}px`
  }

  function syncCensors() {
    for (const pe of pets.values()) syncCensor(pe.brain, pe.model.root)
    for (const ce of catEnts.values()) syncCensor(ce.brain, ce.model.root)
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
      // зірвалася зі стінки — гуп і писк
      if (kind === 'flop') { sound.play('bonk', 0, vol * 0.5); say(baby ? 'baby' : 'squeak', 1, () => sound.play('squeak', 1, vol)) }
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
    // папужка щебече: сам собі, до дзеркальця, на гойдалці
    if (kind === 'sing' || kind === 'mirror') say('talk', 1.1)
    if (kind === 'swing') say('talk', 4)
    if (kind === 'eat' || kind === 'eatHand' || kind === 'chew' || kind === 'bowl') say('eat', 2.6, () => sound.play('crunch', 0.55, vol))
    if (kind === 'hay') say('hay', 3, () => sound.play('crunch', 0.55, vol))
    if (kind === 'gnaw') say('gnaw', 3, () => sound.play('crunch', 0.3, vol))
    if (kind === 'drink') sound.play('slurp', 0.35, vol)
    if (kind === 'wheel') say('wheel', 4, () => sound.play('creak', 0.6, vol))
    if (kind === 'petted' && speed > 0.3) sound.play('purr', 0.9, vol)
    // шиншила качається в піску: шелест із паузами
    if (kind === 'dustbath') sound.play('sand', 0.9, vol * 0.7)
    if (kind === 'dig') sound.play('sand', 0.6, vol * 0.5)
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
  // нори перераховують сітку підлоги — не щокадру, а раз на чверть секунди
  let heapsIn = 0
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

  const catCarry = new THREE.Vector3()
  function updateCats(dt: number) {
    const inRoom = curCe === room
    // точка під курсором у квартирі — і над кліткою теж (туди несуть котика на руках)
    const carry = inside && apt.local(cursor, catCarry) ? { x: catCarry.x, z: catCarry.z, y: catCarry.y } : undefined
    // час іде: кошенята ростуть, кішечка виношує котят
    for (const b of catLife(s, dt)) {
      const mom = catEnts.get(b.mom.id)!.brain
      for (const k of b.kittens) addCat(k, { x: mom.x + Math.random() * 2 - 1, z: mom.z + Math.random() * 2 - 1 })
      if (b.kittens.length) {
        sound.catVoice('meow', 1, 1)
        ui.toast(`🐱 ${b.mom.name} привела кошенят: ${b.kittens.map((k) => `${k.name} ${sexIcon(k)}`).join(', ')}!`)
        ui.refresh()
        save()
      }
    }
    for (const ce of catEnts.values()) {
      const { cat: c, brain: cat, model } = ce
      const mine = catHover === ce
      // рука вже несе іншу тваринку — цю не піднімаємо (та, що на руках, — тримаємо далі)
      const hand = inHand()
      const free = !hand || hand === ce
      cat.update(dt, {
        x: inRoom ? local.x : 1e4, z: inRoom ? local.z : 1e4, y: inRoom ? local.y : 0, speed, inRoom,
        // з предметом у руці котика не дражнимо
        tool: drag ? 'carry' : ui.tool, pressed: pressed && free && (mine || cat.kind === 'held' || !overCat), overCat: mine, carry,
      })
      if (cat.kind === 'held' && !sound.catVoice('purr', 1, 2.5)) sound.play('purr', 1.2, 0.7)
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
      if (cat.kind !== ce.kind) {
        if (cat.kind === 'play' || (cat.kind === 'idle' && Math.random() < 0.15)) sound.catVoice('meow', catVol * (isKitten(c) ? 0.5 : 0.8), 6)
        if (cat.kind === 'sit' && Math.random() < 0.2) sound.catVoice('scratch', catVol, 20)
        if (cat.kind === 'beg') {
          if (!sound.catVoice('meow', catVol, 2)) sound.play('meow', 2, catVol)
          ui.toast(`🐱 ${c.name} нявчить біля мисок: ${s.catBowls.bowl <= 3 ? 'насип корму (клік їжею біля миски)' : 'налий води глечиком'}`)
        }
        ce.kind = cat.kind
      }
      // гра з малечею: котик у «поклоні», тваринка з цікавістю дивиться на нього
      let buddy = cat.kind === 'play' && cat.phase === 'do' ? cat.buddy : null
      // котик пристав: несмілива тваринка може злякатися й тікати від нього
      if (buddy && ce.playWith !== buddy.p.id) {
        ce.playWith = buddy.p.id
        if (buddy.catScare(cat.x, cat.z)) {
          ui.toast(`😱 ${buddy.p.name} злякалась котика ${c.name} і тікає! ${c.name} не наздоганяє — відійде`)
          sound.play('squeak', 1, catVol)
          cat.backOff()
          buddy = null
        }
      }
      if (!buddy && cat.kind !== 'play') ce.playWith = null
      if (buddy) {
        if (buddy.free) buddy.face(cat.x, cat.z, dt)
        buddy.p.stats.fun = clamp(buddy.p.stats.fun + 2.5 * dt)
        buddy.fear = 0
        if (!playWarned.has(buddy.p.id)) {
          playWarned.add(buddy.p.id)
          ui.toast(`😺 ${c.name} грається з ${buddy.p.name}. Котики добрі — нікого не скривдять`)
          if (!sound.catVoice('meow', catVol)) sound.play('meow', 0, catVol)
        }
      }
      model.root.position.set(cat.x, cat.y, cat.z)
      model.root.rotation.y = cat.heading
      model.root.scale.setScalar(catScale(c))
      model.setBubble(cat.icon() ?? (c.pregnancy && catPregnancy(c) > 0.6 ? '🤰' : null))
      model.setDetail(detailAt(model.root.getWorldPosition(tmpLod)))
      model.animate(dt, { action: cat.anim(), speed: cat.speed, t, pitch: cat.pitch })
    }
    apt.tick(dt)
    apt.setCatBowls(s.catBowls.bowl, s.catBowls.water)
  }

  // ---- робот-пилосос: їздить квартирою, як справжній — відскакує від перешкод, збирає какулі, які наїхав, і лякає котиків
  interface RobotEnt { drive: RobotDrive; home: { x: number; z: number } }
  const robots = new Map<number, RobotEnt>()
  const robotNav = new NavGrid(apt, 0.6)
  const robotSaid = new Set<string>()
  let feederWarned = false

  function tickRobots(dt: number) {
    const list = apt.decor.filter((d) => d.kind === 'robot')
    for (const id of [...robots.keys()]) if (!list.some((d) => d.id === id)) robots.delete(id)
    const poops = room.cage.poops
    for (const d of list) {
      let r = robots.get(d.id)
      if (!r) {
        r = { drive: startRobot(d.x, d.z), home: { x: d.x, z: d.z } }
        robots.set(d.id, r)
      }
      // річ переставили (перетягнули чи котик штовхнув): робот опинився на новому місці й продовжує звідти
      if (d.x !== r.home.x || d.z !== r.home.z) {
        r.drive = { ...r.drive, x: d.x, z: d.z, spin: null }
        r.home = { x: d.x, z: d.z }
      }
      // під час перетягування робот «у повітрі» — стоїть
      if (drag?.decor?.id === d.id) continue
      r.drive = driveRobot(r.drive, dt, (x, z) => robotNav.free(x, z))
      const { x, z, heading } = r.drive
      // какуля під колесами — прибрано
      const i = poopUnder(poops, x, z)
      if (i >= 0) {
        room.view.poops.remove(room.view.poops.children[i])
        poops.splice(i, 1)
        sound.play('plop', 0, 0.35)
        if (!robotSaid.has('robot')) {
          robotSaid.add('robot')
          ui.toast('🤖 Робот-пилосос зібрав какулю з підлоги! Їздить квартирою сам — совок знадобиться лише для лотка')
        }
        save()
      }
      // котики на підлозі поруч тікають від робота
      for (const ce of catEnts.values()) {
        if (Math.hypot(ce.brain.x - x, ce.brain.z - z) > ROBOT_SCARE || !ce.brain.shoo(x, z)) continue
        if (!robotSaid.has('scare')) {
          robotSaid.add('scare')
          ui.toast(`🤖 Робот-пилосос налякав котика ${ce.cat.name}! Котики тікають від нього`)
        }
        sound.play('squeak', 1, 0.5)
      }
      apt.poseDecor(d.id, x, z, heading)
    }
  }

  function step(dt: number) {
    t += dt
    world.moveTick(dt)
    updateCursor()
    dragTick()
    const raw = prev.distanceTo(cursor) / dt
    speed += (Math.min(raw, 40) - speed) * (1 - Math.exp(-10 * dt))
    if (pressed && ui.tool === 'scoop' && curCe) {
      curCe.cage.dirt = clamp(curCe.cage.dirt - prev.distanceTo(cursor) * 0.9)
      // совок розрівнює підстилку, по якій водять
      if (curCe.cage.heaps?.length) levelHeaps(curCe.cage.heaps, local.x, local.z, prev.distanceTo(cursor) * 0.5)
      scoopAt()
    }
    if (pressed && ui.tool === 'water' && curCe) {
      if (curCe === room) {
        // фонтанчик замінив поїлку і тримає воду сам — глечик тут непотрібний
        if (!apt.decor.some((d) => d.kind === 'fountain') && nearCatBowl(CAT_WATER)) s.catBowls.water = clamp(s.catBowls.water + 40 * dt)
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
    syncCensors()
    updateCats(dt)

    // котячі технології: фонтанчик і автокормушка тримають миски, робот прибирає підлогу
    const hasFountain = apt.decor.some((d) => d.kind === 'fountain')
    const hasFeeder = apt.decor.some((d) => d.kind === 'feeder')
    tickCatTech(s, dt, { fountain: hasFountain, feeder: hasFeeder })
    if (hasFeeder) {
      const stock = s.feederStock ?? FEEDER_STOCK
      if (stock <= 0 && !feederWarned) {
        feederWarned = true
        ui.toast('🥫 Автокормушка спорожніла — поповни, клікаючи їжею біля неї')
      } else if (stock > 0) feederWarned = false
    }
    tickRobots(dt)

    const sel = pets.get(s.selected) ?? pets.values().next().value!
    let selEmotion = sel.brain.emotion()
    for (const pe of pets.values()) {
      const b = pe.brain
      soundFor(pe)
      pe.tub.visible = b.act.kind === 'bath'
      pe.tub.position.set(b.x, b.base, b.z)
      pe.model.root.position.set(b.x, b.base + b.y, b.z)
      // залізла в маленьку хатку — не видно (не стирчить крізь дах)
      pe.model.root.visible = !b.hidden
      if (!b.hidden) pe.model.setDetail(detailAt(pe.model.root.getWorldPosition(tmpLod)))
      if (b.hidden && !hidSaid.has(pe.pet.id)) {
        hidSaid.add(pe.pet.id)
        ui.toast(`🛖 ${pe.pet.name} ${pe.pet.sex === 'f' ? 'сховалась' : 'сховався'} у хатці${b.act.kind === 'sleep' ? ' й спить' : ''}. Вилізе сама — коли захоче`)
      }
      pe.model.root.rotation.set(-b.pitch, b.heading, 0)
      pe.model.setGrowth(growth(pe.pet))
      const inWheel = b.act.kind === 'wheel' && b.act.phase === 'do'
      const emotion = pe === sel ? selEmotion : b.emotion()
      pe.model.animate(dt, {
        speed: inWheel ? 3 : b.speed, emotion, action: b.anim(), t, actT: b.act.t,
        air: b.y > 0.02, roll: b.fallRoll, flip: b.fallFlip,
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
      const v = viewOf(ce)
      if (v instanceof CageView && ce.cage.bird) birdCage(ce, v, dt)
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
    if (drag) handAt.copy(drag.ghost.position).setY(drag.ghost.position.y + 0.6)
    // котик на руках — рука тримає його
    const heldCat = [...catEnts.values()].find((c) => c.brain.kind === 'held')?.brain
    if (heldCat) handAt.set(heldCat.x, heldCat.y + 0.6, heldCat.z).add(apt.root.position)
    hand.scoopFill(scoopLoad(s) / SCOOP_CAP)
    hand.update(dt, handAt, ui.tool, ui.tool === 'food' && ui.count(ui.food) > 0 ? ui.food : null, pressed, t, world.view)

    if ((slowIn -= dt) <= 0) {
      slowIn = 1
      // листівки від тих, хто поїхав у нові родини
      const cards = dueCards(s)
      if (cards.length) {
        ui.unread += cards.length
        ui.renderCards()
        for (const c of cards) ui.toast(`📮 Листівка! ${cardText(c.r, c.joy)}`)
        sound.play('success')
        save()
      }
      for (const ce of cages.values()) {
        const crowd = crowdOf(ce)
        crowdDrift(s, petsOf(ce).map((pe) => pe.pet), crowd + (mixed(s, ce.cage) ? 0.5 : 0), 1)
        if (ce.cage.owned.includes('hayrack') && ce.cage.hay <= 3 && !hayWarned.has(ce.cage.id) && petsOf(ce).length) {
          hayWarned.add(ce.cage.id)
          ui.toast(`🌾 Сінниця в клітці №${ce.cage.slot + 1} порожня. Вибери 🌾 сіно серед їжі й клацни ним по сінниці`)
        }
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
    if ((heapsIn -= dt) <= 0) {
      heapsIn = 0.25
      for (const ce of cages.values()) viewOf(ce).setHeaps(ce.cage.heaps ?? [])
    }
    if ((saveIn -= dt) <= 0) { saveIn = 5; save() }
    if ((lightIn -= dt) <= 0) { lightIn = 60; if (persistent) world.updateLight() }
    if ((goalsIn -= dt) <= 0) {
      goalsIn = 1
      if (rollDay(s, new Date())) {
        ui.toast('☀️ Новий день — нові завдання!')
        ui.renderGoals(true)
      }
      announce([...checkUrgent(s), ...checkAchievements(s)])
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

  // адаптивна якість: якщо кадри довго довгі (слабкий комп), знижуємо пікселі й тіні; після зниження — пауза
  let frameMs = 16
  let qualityCooldown = 6000
  function frame(now: number) {
    const raw = Math.min(250, Math.max(0, now - last))
    const dt = Math.min(0.05, Math.max(0.001, raw / 1000))
    last = now
    frameMs += (raw - frameMs) * 0.01
    qualityCooldown -= raw
    if (qualityCooldown <= 0 && frameMs > 33 && world.lowerQuality()) {
      frameMs = 16
      qualityCooldown = 6000
    }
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

  // акаунт: є — раз на хвилину шлемо стан на сервер; нема — раз на годину нагадуємо створити (бонус +100 🪙)
  if (persistent) {
    setInterval(() => {
      if (resetting) return
      const email = getAccount()
      if (email) {
        void syncSave(email, s)
        return
      }
      if (!shouldPrompt(Date.now(), lastPrompted(), false)) return
      markPrompted()
      openAccountModal()
    }, SYNC_INTERVAL)
  }

  /** вікно «Створити акаунт»: +100 🪙 за новий акаунт, стан — одразу на сервер */
  function openAccountModal() {
    accountModal(async (em) => {
      const info = await createAccount(em)
      setAccount(em)
      const granted = grantAccountBonus(s, info.created)
      ui.toast(granted
        ? `☁️ Акаунт створено: +${granted} 🪙. Прогрес тепер зберігається на сервері`
        : '☁️ Акаунт підключено: прогрес зберігається на сервері')
      save()
      ui.refresh()
      void syncSave(em, s)
    }, () => {})
  }

  const game: Game = {
    s, pets, cages, world, ui, cats: () => [...catEnts.values()].map((c) => c.brain),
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
