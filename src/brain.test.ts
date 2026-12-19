// Тривала симуляція ШІ без рендеру: клітки з поверхами, вигул квартирою, котик
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { Brain, inRect, zoneOf, type FoodDrop, type HandInfo, type Place } from './brain'
import { CatBrain, CAT_GENTLE_DIST } from './cat'
import { EGG_WARM, type PlaceId, type Species } from './config'
import { seeded } from './look'
import { Apartment, LOW_PERCH, UPHOLSTERED } from './scene/apartment'
import { CageView } from './scene/cageView'
import { autoPlace, moveItem, placeBlocker } from './layout'
import { growth, isNewborn, overcrowd, tickCage, tickNeeds } from './sim'
import { hatch, layEggs, meet, relKey, warmEggs, type Meeting } from './social'
import { cageBlocker, makeCage, makePet, makeRoom, newGame, type Save } from './state'
import { makeCat } from './cats'

/** у новій грі котика нема — у тестах беремо одного */
function catOf(s: Save) {
  if (!s.cats.length) s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
  return s.cats[0]
}

const idleHand: HandInfo = {
  x: 1e4, z: 1e4, speed: 0, inside: false, tool: 'hand', food: null, pressed: false, overPet: false, grab: false,
}

function withRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random
  Math.random = seeded(seed)
  try { return fn() } finally { Math.random = orig }
}

/** мозки для всіх тваринок у місці */
function brainsFor(s: Save, place: Place, ids: number[], meetings?: Record<Meeting, number>) {
  const foods: FoodDrop[] = []
  const brains: Brain[] = []
  const hooks = {
    ate() {}, poop() {}, say() {},
    takeFood(_b: Brain, drop: FoodDrop) { foods.splice(foods.indexOf(drop), 1) },
    meet(a: Brain, b: Brain) {
      const what = meet(s, a.p, b.p, place.roam ? 0 : overcrowd(s, place.cage))
      if (meetings) meetings[what]++
      return what
    },
    parted() {},
    dig() {},
  }
  for (const p of s.pets.filter((p) => ids.includes(p.id))) {
    brains.push(new Brain(p, {
      view: place, foods, ballPos: null,
      mates: () => brains.filter((b) => b.p !== p),
      crowd: () => (place.roam ? 0 : overcrowd(s, place.cage)),
    }, hooks))
  }
  return Object.assign(brains, { foods })
}

function tick(place: Place, brains: Brain[], dt: number) {
  if (!place.roam) tickCage(place.cage, dt)
  for (const b of brains) {
    tickNeeds(b.p, place.cage, dt, b.asleep, 0)
    b.p.stats.satiety = Math.max(b.p.stats.satiety, 50)
    b.p.stats.hydration = Math.max(b.p.stats.hydration, 50)
    b.update(dt, idleHand)
  }
}

describe('ШІ кількох тваринок', () => {
  it("багатоповерхова клітка: хом'яки лазять драбинками, не виходять за поверхи, зустрічаються", () => withRandom(4, () => {
    const s = newGame('hamster', 'А', Math.random, undefined, 'f')
    const cage = s.cages[0]
    expect(cage.tiers).toBe(1)
    cage.size = 1
    cage.owned = ['wheel', 'house', 'tunnel', 'ball']
    for (const sex of ['m', 'f', 'm'] as const) s.pets.push(makePet(s, 'hamster', `х${s.pets.length}`, Math.random, { sex, cage: cage.id }))
    s.relations[relKey(s.pets[0].id, s.pets[1].id)] = 90
    s.relations[relKey(s.pets[2].id, s.pets[3].id)] = -80
    const view = new CageView(cage)
    expect(view.levels.length).toBe(3)
    const meetings: Record<Meeting, number> = { sniff: 0, cuddle: 0, spar: 0, mate: 0, lick: 0 }
    const brains = brainsFor(s, view, s.pets.map((p) => p.id), meetings)
    const visited = new Set<number>()
    for (let i = 0; i < 36000; i++) {
      // хазяїн прибирає клітку — інакше бруд сам по собі виснажує тваринок
      cage.dirt = Math.min(cage.dirt, 20)
      tick(view, brains, 0.05)
      for (const b of brains) {
        expect(Number.isFinite(b.x) && Number.isFinite(b.z)).toBe(true)
        if (!b.climbing && b.act.kind !== 'held') {
          expect(inRect(view.levels[b.lvl], b.x, b.z, 1e-6)).toBe(true)
          visited.add(b.lvl)
        }
        if (b.partner) expect(b.partner.partner).toBe(b)
      }
    }
    expect([...visited].sort()).toEqual([0, 1, 2])
    expect(meetings.sniff + meetings.cuddle + meetings.spar + meetings.mate + meetings.lick).toBeGreaterThan(5)
    // спарювання перевіряє social.test.ts; тут — що тваринки зустрічаються в багатоповерховій клітці
  }))

  it('хатинка тверда: крізь стінки не проходять, заходять дверцятами', () => withRandom(5, () => {
    const s = newGame('guinea', 'Б', Math.random, undefined, 'f')
    const cage = s.cages[0]
    expect(cage.tiers).toBe(0)
    cage.owned = ['house', 'tunnel']
    s.pets.push(makePet(s, 'guinea', 'В', Math.random, { sex: 'f', cage: cage.id }))
    const view = new CageView(cage, 1.2)
    const brains = brainsFor(s, view, s.pets.map((p) => p.id))
    let slept = 0
    for (let i = 0; i < 36000; i++) {
      tick(view, brains, 0.05)
      for (const b of brains) {
        if (b.act.kind === 'tunnel') continue
        // центр тваринки ніколи не всередині стінки
        for (const w of view.boxes) expect(inRect(w, b.x, b.z, -0.02)).toBe(false)
        if (b.asleep && zoneOf(view, b.x, b.z) === 0) slept++
      }
    }
    expect(slept).toBeGreaterThan(0)
  }))

  it('вигул: тваринки ходять кімнатами крізь двері й не застрягають у стінах', () => withRandom(7, () => {
    const s = newGame('rabbit', 'К', Math.random, undefined, 'f')
    s.pets.push(makePet(s, 'hamster', 'Х', Math.random, { sex: 'm', cage: s.cages[0].id }))
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    for (const p of s.pets) p.roam = true
    const brains = brainsFor(s, apt, s.pets.map((p) => p.id))
    brains[0].x = 10; brains[0].z = 12
    brains[1].x = 60; brains[1].z = 14
    const rooms = new Set<number>()
    for (let i = 0; i < 24000; i++) {
      tick(apt, brains, 0.05)
      for (const b of brains) {
        expect(inRect(apt.levels[0], b.x, b.z, 1e-6)).toBe(true)
        // на меблях (диван, крісло) — законно над їхнім контуром; на підлозі — ніколи всередині
        if (b.lvl === 0 && !b.climbing) for (const w of apt.boxes) expect(inRect(w, b.x, b.z, -0.05)).toBe(false)
        rooms.add(zoneOf(apt, b.x, b.z))
      }
    }
    // побували щонайменше у двох кімнатах
    expect(rooms.size).toBeGreaterThanOrEqual(2)
    expect(brains.every((b) => b.roamT > 1000)).toBe(true)
  }))

  it('вигул: тваринки обходять меблі маршрутом, а не впираються в них', () => withRandom(7, () => {
    const s = newGame('rabbit', 'К', Math.random, undefined, 'f')
    s.pets.push(makePet(s, 'hamster', 'Х', Math.random, { sex: 'm', cage: s.cages[0].id }))
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    for (const p of s.pets) p.roam = true
    const brains = brainsFor(s, apt, s.pets.map((p) => p.id))
    brains[0].x = 10; brains[0].z = 12
    brains[1].x = 60; brains[1].z = 14
    let moving = 0, blocked = 0
    for (let i = 0; i < 24000; i++) {
      const before = brains.map((b) => ({ x: b.x, z: b.z, go: b.act.phase === 'go', far: Math.hypot(b.act.tx - b.x, b.act.tz - b.z) > 1.5 }))
      tick(apt, brains, 0.05)
      brains.forEach((b, k) => {
        const o = before[k]
        if (!o.go || !o.far || b.speed <= 0) return
        moving++
        // хоче йти, а майже не зрушила — уперлася
        if (Math.hypot(b.x - o.x, b.z - o.z) < 0.3 * b.speed * 0.05) blocked++
      })
    }
    expect(moving).toBeGreaterThan(10000)
    // без маршруту було ~1% кадрів «в упор»; з маршрутом — поодинокі
    expect(blocked / moving).toBeLessThan(0.002)
  }))

  it('котик лише грається: завжди тримає відстань, їсть зі своєї миски', () => withRandom(17, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    for (const sp of ['guinea', 'rabbit'] as Species[]) s.pets.push(makePet(s, sp, sp, Math.random, { cage: s.cages[0].id }))
    const apt = new Apartment()
    for (const p of s.pets) p.roam = true
    const brains = brainsFor(s, apt, s.pets.map((p) => p.id))
    brains.forEach((b, i) => { b.x = 20 + i * 6; b.z = 12 })
    catOf(s).stats.satiety = 40
    s.catBowls.bowl = 100
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls, place: apt, roamers: () => brains, cages: () => [{ x: 0, front: 7.6 }] })
    cat.x = 30
    cat.z = 16
    let played = 0
    for (let i = 0; i < 30000; i++) {
      tick(apt, brains, 0.05)
      for (const b of brains) b.fear = 0
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      for (const b of brains) {
        // на підлозі — не ближче лагідної відстані (нагорі, на меблях, він тваринкам не заважає)
        if (b.act.kind === 'held') continue
        expect(Math.hypot(cat.x - b.x, cat.y - b.base - b.y, cat.z - b.z)).toBeGreaterThanOrEqual(CAT_GENTLE_DIST * 0.8 - 1e-6)
      }
      if (cat.kind === 'play' && cat.phase === 'do') played++
    }
    expect(played).toBeGreaterThan(0)
    expect(s.catBowls.bowl).toBeLessThan(100)
    // тваринкам від котика лише весело: здоров'я не страждає
    expect(s.pets.every((p) => p.stats.health > 90)).toBe(true)
  }))
})

describe('правила кліток', () => {
  it('різні види — не в одну клітку; свинкам і кроликам — без поверхів', () => {
    const s = newGame('hamster', 'Х', seeded(1), undefined, 'f')
    const tiered = s.cages[0]
    const flat = makeCage(s, 1, 0, 0, 0)
    s.cages.push(flat)
    expect(cageBlocker(s, { species: 'hamster' }, tiered)).toBeNull()
    expect(cageBlocker(s, { species: 'chinchilla' }, tiered)).toMatch(/Різним видам/)
    expect(cageBlocker(s, { species: 'guinea' }, flat)).toBeNull()
    expect(cageBlocker(s, { species: 'rabbit' }, makeCage(s, 2, 0, 0, 1))).toMatch(/одноповерхова/)
    // хом'якові можна й у звичайну клітку
    expect(cageBlocker(s, { species: 'hamster' }, flat)).toBeNull()
  })
})

describe('котик не застрягає', () => {
  it('за 20 хв обходить усі кімнати й не стоїть на місці', () => withRandom(21, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    apt.setCages([0, 26, 52, 78].map((x) => ({ x, halfW: 6, halfD: 3.6 })))
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls, place: apt, roamers: () => [], cages: () => [0, 26, 52, 78].map((x) => ({ x, front: 7.6 })) })
    const rooms = new Set<number>()
    let goT = 0, stuck = 0, lastX = cat.x, lastZ = cat.z
    for (let i = 0; i < 24000; i++) {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      rooms.add(zoneOf(apt, cat.x, cat.z))
      if (cat.y < 0.01) for (const w of apt.boxes) expect(inRect(w, cat.x, cat.z, -0.05)).toBe(false)
      // йде, але не рухається
      if (cat.phase === 'go') {
        goT += 0.05
        if (Math.hypot(cat.x - lastX, cat.z - lastZ) < 0.001) stuck += 0.05
      }
      lastX = cat.x; lastZ = cat.z
    }
    expect(rooms.has(0) && rooms.has(1) && rooms.has(2)).toBe(true)
    expect(stuck / goT).toBeLessThan(0.05)
  }))
})

describe('тигидик', () => {
  it('котик раптово зловлює тигидика: шалено ганяє по квартирі, виснажується — і відпочиває', () => withRandom(91, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const events: string[] = []
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls, place: apt, roamers: () => [], cages: () => [], event: (e) => events.push(e.kind) })
    cat.cat.stats.energy = 100
    let zoomFrames = 0, fastFrames = 0, zoomDist = 0
    let px = cat.x, pz = cat.z
    for (let i = 0; i < 20000; i++) {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      if (cat.kind === 'zoom') {
        zoomFrames++
        if (cat.speed >= 7) fastFrames++
        zoomDist += Math.hypot(cat.x - px, cat.z - pz)
      }
      px = cat.x; pz = cat.z
      if (cat.y < 0.01) for (const w of apt.boxes) expect(inRect(w, cat.x, cat.z, -0.05)).toBe(false)
    }
    expect(events).toContain('zoom')
    expect(zoomFrames).toBeGreaterThan(0)
    expect(fastFrames).toBeGreaterThan(0)
    // справді «носився по квартирі»: набігав чимало метрів
    expect(zoomDist).toBeGreaterThan(50)
  }))
})

describe('котик-бешкетник', () => {
  it('за пів години стрибає на меблі, дере диван, скидає вазон — і нікого не кривдить', () => withRandom(33, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    s.pets.push(makePet(s, 'rabbit', 'З', Math.random, { cage: s.cages[0].id }))
    const apt = new Apartment()
    apt.setCages([0, 26].map((x) => ({ x, halfW: 6, halfD: 3.6 })))
    for (const p of s.pets) p.roam = true
    const brains = brainsFor(s, apt, s.pets.map((p) => p.id))
    brains.forEach((b, i) => { b.x = 20 + i * 30; b.z = 10 })
    const events: string[] = []
    const perchedOn = new Set<string>()
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls,
      place: apt, roamers: () => brains, cages: () => [0, 26].map((x) => ({ x, front: 7.6 })),
      event: (e) => { events.push(e.kind); if (e.kind === 'perch') perchedOn.add(e.name) },
    })
    let maxY = 0
    for (let i = 0; i < 36000; i++) {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      tick(apt, brains, 0.05)
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      apt.tick(0.05)
      maxY = Math.max(maxY, cat.y)
      expect(Number.isFinite(cat.x) && Number.isFinite(cat.y) && Number.isFinite(cat.z)).toBe(true)
      expect(cat.y).toBeGreaterThanOrEqual(0)
      if (cat.y < 0.01 && !cat.perch) {
        for (const b of brains) expect(Math.hypot(cat.x - b.x, cat.y - b.base - b.y, cat.z - b.z)).toBeGreaterThanOrEqual(CAT_GENTLE_DIST * 0.8 - 1e-6)
      }
    }
    expect(perchedOn.size).toBeGreaterThanOrEqual(2)
    expect(maxY).toBeGreaterThan(3)
    expect(events).toContain('scratch')
    expect(events).toContain('knock')
    expect(apt.plants.some((p) => p.down)).toBe(true)
    expect(apt.scratchSpots.some((sp) => sp.n > 0)).toBe(true)
    expect(s.pets.every((p) => p.stats.health > 90)).toBe(true)
    // вазон можна підняти
    const i = apt.plants.findIndex((p) => p.down)
    apt.raise(i)
    expect(apt.plants[i].down).toBe(false)
  }))
})

describe('режим «Без грошей»', () => {
  it('усе по кишені, монети не витрачаються', async () => {
    const { canPay, pay, migrate } = await import('./state')
    const s = migrate(newGame('hamster', 'Х', seeded(2), undefined, 'f'))
    s.coins = 10
    expect(canPay(s, 300)).toBe(false)
    s.settings = { free: true }
    expect(canPay(s, 300)).toBe(true)
    pay(s, 300)
    expect(s.coins).toBe(10)
    s.settings.free = false
    pay(s, 4)
    expect(s.coins).toBe(6)
  })
})

describe("котик і пір'їнка", () => {
  it('за пірʼїнкою застрибує на диван, ліжко, стіл і зістрибує назад', () => withRandom(41, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    apt.setCages([0, 26].map((x) => ({ x, halfW: 6, halfD: 3.6 })))
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls, place: apt, roamers: () => [], cages: () => [] })
    cat.x = 30; cat.z = 12
    catOf(s).stats.energy = 100
    const lure = (x: number, z: number, y: number, secs: number) => {
      for (let i = 0; i < secs * 20; i++) {
        s.catBowls.bowl = 100; s.catBowls.water = 100; catOf(s).stats.energy = 100
        // пір'їнка смикається туди-сюди біля точки
        const w = Math.sin(i * 0.3) * 0.8
        cat.update(0.05, { x: x + w, z, y, speed: 3, inRoom: true, tool: 'feather', pressed: false, overCat: false })
      }
    }
    lure(33, 21, 3.75, 15)
    expect(cat.perch?.name).toBe('диван')
    expect(cat.y).toBeCloseTo(3.75, 1)
    lure(33, 10, 0, 10)
    expect(cat.perch).toBeNull()
    expect(cat.y).toBe(0)
    lure(98, 41, 6.6, 40)
    expect(cat.perch?.name).toBe('ліжко')
    lure(12, 40, 7.75, 60)
    expect(cat.perch?.name).toBe('обідній стіл')
    expect(cat.y).toBeCloseTo(7.75, 1)
  }))

  it('на пусту руку не реагує: ганяється лише за пірʼїнкою', () => withRandom(23, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls, place: apt, roamers: () => [], cages: () => [] })
    cat.x = 30; cat.z = 12
    // швидко водимо курсором поряд із котиком — рахуємо, чи назвався він «ганяти»
    const wave = (tool: string) => {
      for (let i = 0; i < 200; i++) {
        s.catBowls.bowl = 100; s.catBowls.water = 100; catOf(s).stats.energy = 100
        const w = Math.sin(i * 0.3) * 1.5
        cat.update(0.05, { x: cat.x + w, z: cat.z + w, y: 0, speed: 3, inRoom: true, tool, pressed: false, overCat: false })
        if (cat.kind === 'feather') return true
      }
      return false
    }
    expect(wave('hand')).toBe(false)
    expect(wave('feather')).toBe(true)
  }))
})

describe('котик стрибає з розумом', () => {
  it('ніколи не пролітає крізь стільницю, диван чи ліжко', () => withRandom(57, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    apt.setCages([0, 26, 52, 78].map((x) => ({ x, halfW: 6, halfD: 3.6 })))
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls, place: apt, roamers: () => [], cages: () => [] })
    const tops = apt.allPerches().flatMap((p) => [{ r: p.top, y: p.y }, ...(p.steps ?? []).map((st) => ({ r: st.top, y: st.y }))])
    let jumps = 0, steps = 0, was = false
    for (let i = 0; i < 60000; i++) {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      if (cat.jumping) {
        if (!was) jumps++
        for (const t of tops) {
          // усередині поверхні (не на самому краю) котик або над нею, або під нею, але не в ній
          if (inRect(t.r, cat.x, cat.z, -0.3)) expect(cat.y < t.y - 1.4 || cat.y > t.y - 0.05).toBe(true)
        }
      }
      if (Math.abs(cat.y - 4.6) < 0.01 && !cat.perch) steps++
      was = cat.jumping
    }
    expect(jumps).toBeGreaterThan(10)
    expect(steps).toBeGreaterThan(0)
  }))
})

describe("хом'як гризе клітку", () => {
  it('нудьгуючий хом’як підходить до ґрат і гризе, а свинка — ні', () => withRandom(61, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    const cage = s.cages[0]
    cage.owned = ['house']
    const view = new CageView(cage)
    const brains = brainsFor(s, view, s.pets.map((p) => p.id))
    const b = brains[0]
    let gnawT = 0
    for (let i = 0; i < 12000; i++) {
      b.p.stats.fun = 10
      tick(view, brains, 0.05)
      b.p.stats.fun = 10
      // перший кадр «do» буває далеко від ґрат, якщо шлях загородили, — тоді хом'як одразу передумує
      if (b.act.kind === 'gnaw' && b.act.phase === 'do' && b.act.t > 0.1) {
        gnawT += 0.05
        // біля стінки клітки
        const L = view.levels[0]
        expect(Math.min(b.x - L.minX, L.maxX - b.x, L.maxZ - b.z)).toBeLessThan(0.6)
      }
    }
    expect(gnawT).toBeGreaterThan(10)

    const g = newGame('guinea', 'С', Math.random, undefined, 'f')
    const gv = new CageView(g.cages[0])
    const gb = brainsFor(g, gv, g.pets.map((p) => p.id))
    for (let i = 0; i < 6000; i++) {
      gb[0].p.stats.fun = 10
      tick(gv, gb, 0.05)
      expect(gb[0].act.kind).not.toBe('gnaw')
    }
  }))
})

describe('взяття на руки без довіри', () => {
  it('перша спроба — тваринка втікає, друга — дається на руки (софтлоку немає)', () => withRandom(71, () => {
    const s = newGame('hamster', 'Т', Math.random, undefined, 'f')
    const cage = s.cages[0]
    cage.owned = ['wheel', 'house', 'tunnel', 'ball']
    s.pets[0].stats.trust = 0
    const view = new CageView(cage)
    const [b] = brainsFor(s, view, [s.pets[0].id])
    const grab = (): HandInfo => ({ ...idleHand, x: b.x, z: b.z, inside: true, tool: 'carry', pressed: true, grab: true })

    b.update(0.05, grab())
    expect(b.act.kind).not.toBe('held')
    expect(s.pets[0].grabTries).toBe(1)

    // тваринка втекла: чекаємо, поки перестане тікати й заспокоїться
    for (let i = 0; i < 4000 && (['flee', 'hide'].includes(b.act.kind) || b.fear > 40); i++) tick(view, [b], 0.05)
    expect(['flee', 'hide']).not.toContain(b.act.kind)

    b.update(0.05, grab())
    expect(b.act.kind).toBe('held')
    expect(s.pets[0].grabTries).toBe(1)
  }))
})

describe('верхні поверхні в квартирі', () => {
  for (const [name, species] of [['диван', 'guinea'], ['обідній стіл', 'hamster']] as const) {
    it(`тваринку можна посадити на ${name}: лишається нагорі й гуляє по ньому`, () => withRandom(81, () => {
      const s = newGame(species, 'Т', Math.random, undefined, 'f')
      const p = s.pets[0]
      p.roam = true
      p.stats.trust = 80
      const apt = new Apartment()
      apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
      const perch = apt.perches.find((q) => q.name === name)!
      const lvl = apt.levels.findIndex((L) => L.y === perch.y && L.minX === perch.top.minX)
      expect(lvl).toBeGreaterThan(0)
      const [b] = brainsFor(s, apt, [p.id])
      const cx = (perch.area.minX + perch.area.maxX) / 2, cz = (perch.area.minZ + perch.area.maxZ) / 2
      // стоїть на підлозі поруч, беремо на руки й несемо над меблі
      b.x = perch.from.x; b.z = perch.from.z
      const hand = (pressed: boolean, grab = false): HandInfo =>
        ({ ...idleHand, x: cx, z: cz, inside: true, tool: 'carry', pressed, grab })
      b.update(0.05, hand(true, true))
      expect(b.act.kind).toBe('held')
      for (let i = 0; i < 60; i++) b.update(0.05, hand(true))
      // відпустили — падає на поверхню меблів, а не на підлогу
      for (let i = 0; i < 60; i++) b.update(0.05, idleHand)
      expect(b.lvl).toBe(lvl)
      expect(b.base).toBeCloseTo(perch.y)
      const spots = new Set<string>()
      for (let i = 0; i < 6000; i++) {
        tick(apt, [b], 0.05)
        expect(b.lvl).toBe(lvl)
        expect(inRect(apt.levels[lvl], b.x, b.z, 1e-6)).toBe(true)
        spots.add(`${Math.round(b.x)},${Math.round(b.z)}`)
      }
      // не завмерла на місці: ходить поверхнею
      expect(spots.size).toBeGreaterThan(3)
    }))
  }
})

describe('на меблі — за вдачею виду', () => {
  /** 30 хв самостійного вигулу: на які поверхи квартири вид вибирається сам і чи злазить */
  function roamAlone(species: Species, seed: number) {
    return withRandom(seed, () => {
      const s = newGame(species, 'Т', Math.random, undefined, 'f')
      s.pets[0].roam = true
      const apt = new Apartment()
      apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
      const [b] = brainsFor(s, apt, [s.pets[0].id])
      b.x = 30; b.z = 12
      const visited = new Set<number>()
      let downs = 0, prev = 0
      for (let i = 0; i < 36000; i++) {
        tick(apt, [b], 0.05)
        if (b.climbing) continue
        if (b.lvl > 0) expect(inRect(apt.levels[b.lvl], b.x, b.z, 1e-6)).toBe(true)
        if (prev > 0 && b.lvl === 0) downs++
        visited.add(b.lvl)
        prev = b.lvl
      }
      const names = [...visited].filter((l) => l > 0).map((l) => apt.levelNames[l])
      const heights = [...visited].filter((l) => l > 0).map((l) => apt.levels[l].y)
      return { names, heights, downs }
    })
  }

  for (const species of ['rabbit', 'chinchilla'] as Species[]) {
    it(`${species}: сам застрибує на низькі меблі й зістрибує, на високі — ні`, () => {
      const r = roamAlone(species, 94)
      expect(r.names.length).toBeGreaterThan(0)
      expect(r.heights.every((y) => y <= LOW_PERCH)).toBe(true)
      expect(r.downs).toBeGreaterThan(0)
    })
  }

  it("хом'як видирається лише по оббивці (диван, крісло, ліжко, їхні підлокітники, спинки, подушки) і злазить", () => {
    const r = roamAlone('hamster', 92)
    expect(r.names.length).toBeGreaterThan(0)
    expect(r.names.every((n) => UPHOLSTERED.includes(n) || /дивана|крісла|подушка/.test(n))).toBe(true)
    expect(r.downs).toBeGreaterThan(0)
  })

  it('свинка бігає лише підлогою', () => {
    const r = roamAlone('guinea', 93)
    expect(r.names).toEqual([])
  })
})

describe('предмети до вподоби', () => {
  /** скільки часу тваринка провела за кожним заняттям і де спала */
  function live(species: Species, setup: (view: CageView) => void, seed: number) {
    return withRandom(seed, () => {
      const s = newGame(species, 'П', Math.random, undefined, 'f')
      const cage = s.cages[0]
      const view = new CageView(cage)
      setup(view)
      view.sync()
      const brains = brainsFor(s, view, [s.pets[0].id])
      const kinds: Record<string, number> = {}
      const sleeps: { x: number; z: number; lvl: number; y: number; h: number }[] = []
      for (let i = 0; i < 24000; i++) {
        tick(view, brains, 0.05)
        const b = brains[0]
        kinds[b.act.kind] = (kinds[b.act.kind] ?? 0) + 1
        if (b.act.kind === 'sleep' && b.act.phase === 'do' && i % 20 === 0) sleeps.push({ x: b.x, z: b.z, lvl: b.lvl, y: b.y, h: b.heading })
        // у другій половині — втомлюється: побачимо, де спить
        if (i === 12000 || i === 18000) b.p.stats.energy = Math.min(b.p.stats.energy, 25)
      }
      return { kinds, sleeps, view }
    })
  }
  const add = (view: CageView, id: Parameters<typeof autoPlace>[2]) => {
    view.cage.place = { ...view.cage.place, [id]: autoPlace(view.area, view.cage, id)! }
    view.cage.owned.push(id)
  }

  it('свинка не помічає колеса, а застрибує в гамак і спить у тканині', () => {
    const r = live('guinea', (v) => { add(v, 'wheel'); add(v, 'hammock') }, 61)
    expect(r.kinds.wheel ?? 0).toBe(0)
    const h = r.view.spots.hammock
    expect(r.sleeps.length).toBeGreaterThan(0)
    const inH = r.sleeps.filter((p) => Math.hypot(p.x - h.x, p.z - h.z) < 1)
    expect(inH.length / r.sleeps.length).toBeGreaterThan(0.5)
    // лежить саме в гамаку: піднята над підлогою на висоту тканини (~0.45)
    expect(inH.filter((p) => p.y > 0.3).length / inH.length).toBeGreaterThan(0.7)
    // і лежить уздовж довгої вісі гамака, а не поперек (|| — обидві півосі)
    const axis = Math.PI / 2 + ((h.rot ?? 0) * Math.PI) / 2
    expect(inH.filter((p) => Math.abs(Math.sin(p.h - axis)) < 0.3).length / inH.length).toBeGreaterThan(0.7)
  })

  it("хом'як бігає в колесі й спить на лежанці на полиці", () => {
    const r = live('hamster', (v) => { add(v, 'wheel'); add(v, 'bed') }, 62)
    expect(r.kinds.wheel ?? 0).toBeGreaterThan(0)
    const bed = r.view.spots.bed
    expect(bed.lvl).toBeGreaterThan(0)
    const onBed = r.sleeps.filter((p) => p.lvl === bed.lvl && Math.hypot(p.x - bed.x, p.z - bed.z) < 1)
    // лежанка — улюблене, але не єдине місце: хом'як іще любить спати високо
    expect(onBed.length / r.sleeps.length).toBeGreaterThan(0.3)
  })

  it("повернуте колесо й тунель: хом'як підходить з нового боку і бігає", () => {
    const r = live('hamster', (v) => {
      add(v, 'wheel'); add(v, 'tunnel')
      for (const id of ['wheel', 'tunnel'] as const) {
        const L = v.levels[0]
        // шукаємо місце, де повернутий предмет стоїть правильно
        outer: for (let x = L.minX + 1; x < L.maxX - 1; x += 0.5) for (let z = L.minZ + 1; z < L.maxZ - 1; z += 0.5) {
          const at = { x, z, lvl: 0, rot: 1 }
          if (!placeBlocker(v.area, v.cage, id, at)) { moveItem(v.cage, v.cage, id, at); v.sync(); break outer }
        }
        expect(v.cage.place?.[id]?.rot).toBe(1)
      }
    }, 64)
    expect(r.kinds.wheel ?? 0).toBeGreaterThan(0)
    expect(r.kinds.tunnel ?? 0).toBeGreaterThan(0)
  })

  it('на вигулі гризе гризак, який винесли на підлогу квартири', () => withRandom(63, () => {
    const s = newGame('rabbit', 'К', Math.random, undefined, 'f')
    s.pets[0].roam = true
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    apt.cage = s.room = makeRoom()
    s.cages[0].owned = ['chew']
    moveItem(s.cages[0], apt.cage, 'chew', autoPlace(apt.area, apt.cage, 'chew')!)
    apt.syncItems()
    const [b] = brainsFor(s, apt, [s.pets[0].id])
    b.x = 30; b.z = 12
    let chewing = 0
    for (let i = 0; i < 36000; i++) {
      tick(apt, [b], 0.05)
      if (b.act.kind === 'chew' && b.act.phase === 'do') chewing++
    }
    expect(chewing).toBeGreaterThan(0)
  }))
})

describe('котик на руках', () => {
  it('бере рукою 🫳, несе і відпускає: на диван — сидить на дивані, на підлогу — на підлозі; довго тримати — вирветься', () => withRandom(71, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const events: string[] = []
    const cat = new CatBrain(catOf(s), { bowls: s.catBowls, place: apt, roamers: () => [], cages: () => [], event: (e) => events.push(e.kind) })
    const hand = (o: Partial<Parameters<CatBrain['update']>[1]>) =>
      ({ x: 1e4, z: 1e4, speed: 0, inRoom: true, tool: 'carry', pressed: false, overCat: false, ...o })
    const run = (sec: number, h: ReturnType<typeof hand>) => { for (let i = 0; i < sec / 0.05; i++) cat.update(0.05, h) }
    const sofa = apt.perches.find((p) => p.name === 'диван')!
    const mid = { x: (sofa.top.minX + sofa.top.maxX) / 2, z: (sofa.top.minZ + sofa.top.maxZ) / 2 }

    run(0.05, hand({ pressed: true, overCat: true }))
    expect(cat.kind).toBe('held')
    run(2, hand({ pressed: true, carry: { ...mid, y: sofa.y } }))
    expect(Math.hypot(cat.x - mid.x, cat.z - mid.z)).toBeLessThan(0.3)
    expect(cat.y).toBeGreaterThan(sofa.y)
    run(2, hand({}))
    expect(cat.perch?.name).toBe('диван')
    expect(cat.y).toBeCloseTo(sofa.y)

    // знову на руки — і на підлогу посеред вітальні
    run(0.05, hand({ pressed: true, overCat: true }))
    expect(cat.kind).toBe('held')
    expect(cat.perch).toBeNull()
    run(2, hand({ pressed: true, carry: { x: 10, z: 14, y: 0 } }))
    run(2, hand({}))
    expect(cat.kind).not.toBe('held')
    expect(cat.y).toBe(0)
    expect(Math.hypot(cat.x - 10, cat.z - 14)).toBeLessThan(1.5)

    // тримати довго — сам вирветься
    run(0.05, hand({ pressed: true, overCat: true }))
    run(25, hand({ pressed: true, carry: { x: 10, z: 14, y: 0 } }))
    expect(cat.kind).not.toBe('held')
    expect(events).toContain('wriggled')
  }))
})

describe('їжа на полицях і меблях', () => {
  const food = (x: number, z: number, lvl: number): FoodDrop => ({ id: 'carrot', x, z, lvl, mesh: new THREE.Group() })

  it("хом'як вилазить по їжу на полицю клітки", () => withRandom(81, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    const view = new CageView(s.cages[0])
    const brains = brainsFor(s, view, [s.pets[0].id])
    const L = view.levels[2]
    brains.foods.push(food((L.minX + L.maxX) / 2, (L.minZ + L.maxZ) / 2, 2))
    s.pets[0].stats.satiety = 30
    for (let i = 0; i < 6000 && brains.foods.length; i++) tick(view, brains, 0.05)
    expect(brains.foods.length).toBe(0)
  }))

  for (const [where, x, z] of [['подушка', 108, 41], ['підлокітник дивана', 33, 12], ['спинка крісла', 56, 12]] as const) {
    it(`хом'як залазить по їжу: ${where}`, () => withRandom(83, () => {
      const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
      s.pets[0].roam = true
      const apt = new Apartment()
      apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
      const brains = brainsFor(s, apt, [s.pets[0].id])
      brains[0].x = x - 20; brains[0].z = z
      const i = apt.levelNames.indexOf(where)
      const L = apt.levels[i]
      brains.foods.push(food((L.minX + L.maxX) / 2, (L.minZ + L.maxZ) / 2, i))
      for (let k = 0; k < 9000 && brains.foods.length; k++) {
        s.pets[0].stats.satiety = 30
        tick(apt, brains, 0.05)
        if (!brains[0].climbing && brains[0].lvl > 0) expect(inRect(apt.levels[brains[0].lvl], brains[0].x, brains[0].z, 1e-6)).toBe(true)
      }
      expect(brains.foods.length).toBe(0)
    }))
  }

  for (const [species, reaches] of [['rabbit', true], ['guinea', false]] as const) {
    it(`${species}: їжа на дивані — ${reaches ? 'застрибує й з\'їдає' : 'з підлоги не дістає'}`, () => withRandom(82, () => {
      const s = newGame(species, 'Т', Math.random, undefined, 'f')
      s.pets[0].roam = true
      const apt = new Apartment()
      apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
      const brains = brainsFor(s, apt, [s.pets[0].id])
      brains[0].x = 33; brains[0].z = 12
      const i = apt.perches.findIndex((p) => p.name === 'диван') + 1
      const L = apt.levels[i]
      brains.foods.push(food((L.minX + L.maxX) / 2, (L.minZ + L.maxZ) / 2, i))
      for (let k = 0; k < 6000 && brains.foods.length; k++) {
        s.pets[0].stats.satiety = 30
        tick(apt, brains, 0.05)
      }
      expect(brains.foods.length).toBe(reaches ? 0 : 1)
    }))
  }
})

describe("хом'як дереться по стінках", () => {
  it('лізе вгору біля ґрат, інколи падає на спинку, перевертається — і живе далі', () => withRandom(91, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cages[0].tiers = 0
    const view = new CageView(s.cages[0])
    const brains = brainsFor(s, view, [s.pets[0].id])
    const b = brains[0]
    const L = view.levels[0]
    const seen = { scale: 0, flop: 0, rollover: 0 }
    let maxY = 0
    for (let i = 0; i < 36000; i++) {
      s.pets[0].stats.fun = Math.min(s.pets[0].stats.fun, 30)
      tick(view, brains, 0.05)
      const k = b.act.kind
      if (k === 'scale' || k === 'flop' || k === 'rollover') {
        if (b.act.phase === 'do') seen[k]++
        maxY = Math.max(maxY, b.y)
        // біля ґрат і в межах клітки
        expect(inRect(L, b.x, b.z, 0.5)).toBe(true)
      }
      expect(b.y).toBeGreaterThanOrEqual(0)
      // після падіння завжди перевертається на лапки
      if (k !== 'flop' && k !== 'rollover' && k !== 'scale' && k !== 'wheel') expect(b.y).toBeLessThan(0.5)
    }
    expect(seen.scale).toBeGreaterThan(0)
    expect(seen.flop).toBeGreaterThan(0)
    expect(seen.rollover).toBeGreaterThan(0)
    expect(maxY).toBeGreaterThan(0.7)
  }))

  it('свинки по стінках не деруться', () => withRandom(92, () => {
    const s = newGame('guinea', 'С', Math.random, undefined, 'f')
    const view = new CageView(s.cages[0])
    const brains = brainsFor(s, view, [s.pets[0].id])
    for (let i = 0; i < 12000; i++) {
      tick(view, brains, 0.05)
      expect(brains[0].act.kind).not.toBe('scale')
    }
  }))
})

describe('котик лякає', () => {
  it('боязка тваринка тікає від котика — подалі від нього; смілива здебільшого ні', () => withRandom(41, () => {
    const s = newGame('guinea', 'Б', Math.random, undefined, 'f')
    const p = s.pets[0]
    p.roam = true
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const [b] = brainsFor(s, apt, [p.id])
    const cat = { x: 22, z: 12 }
    const tries = (bravery: number) => {
      p.traits.bravery = bravery; p.traits.playfulness = 20; p.stats.trust = 30
      let n = 0
      for (let i = 0; i < 200; i++) {
        b.x = 25; b.z = 12; b.decide()
        if (b.catScare(cat.x, cat.z)) n++
      }
      return n
    }
    const shy = tries(5), brave = tries(95)
    expect(shy).toBeGreaterThan(brave * 2)
    p.traits.bravery = 0; p.stats.trust = 0
    b.x = 25; b.z = 12; b.decide()
    let scared = false
    for (let i = 0; i < 50 && !scared; i++) { b.decide(); scared = b.catScare(cat.x, cat.z) }
    expect(scared).toBe(true)
    expect(b.act.kind).toBe('flee')
    for (let i = 0; i < 200; i++) tick(apt, [b], 0.05)
    expect(Math.hypot(b.x - cat.x, b.z - cat.z)).toBeGreaterThan(5)
  }))
})

describe('пари заводять малюків', () => {
  // фідбек: хом'яки не плодилися — симпатія хлопчика й дівчинки застрягала біля сумісності характерів
  for (const seed of [1, 2, 3]) {
    it(`хом'як і хом'ячиха з випадковими характерами за годину гри стають парою й чекають малюків (${seed})`, () => withRandom(seed, () => {
      const s = newGame('hamster', 'А', Math.random, undefined, 'f')
      const cage = s.cages[0]
      s.pets.push(makePet(s, 'hamster', 'Б', Math.random, { sex: 'm', cage: cage.id }))
      const [a] = s.pets
      const view = new CageView(cage)
      const brains = brainsFor(s, view, s.pets.map((p) => p.id))
      for (let i = 0; i < 60 * 60 * 20 && !a.pregnancy; i++) {
        cage.dirt = Math.min(cage.dirt, 20)
        tick(view, brains, 0.05)
      }
      expect(a.pregnancy).toBeTruthy()
    }))
  }
})

describe('фідбек 0.12.11: їжа й ласка', () => {
  function one(seed: number) {
    const s = newGame('guinea', 'А', Math.random, undefined, 'f')
    const cage = s.cages[0]
    const view = new CageView(cage)
    const calls: string[] = []
    const brains = brainsFor(s, view, s.pets.map((p) => p.id))
    const b = brains[0]
    Object.assign((b as unknown as { hooks: object }).hooks, {
      refused: () => calls.push('refused'),
      petEnough: (_b: Brain, st: string) => calls.push(st),
    })
    return { s, cage, view, brains, b, calls, seed }
  }

  it('нелюбу їжу понюхає й відвернеться — їжа лишається, удруге до неї не йде', () => withRandom(31, () => {
    const { view, brains, b, calls } = one(31)
    b.p.stats.satiety = 50
    const L = view.levels[0]
    brains.foods.push({ id: b.p.hated, x: (L.minX + L.maxX) / 2, z: 0, mesh: new THREE.Object3D() })
    for (let i = 0; i < 20 * 60; i++) { tick(view, brains, 0.05); b.p.stats.satiety = Math.min(b.p.stats.satiety, 60) }
    expect(calls).toContain('refused')
    expect(calls.filter((c) => c === 'refused').length).toBe(1)
    expect(brains.foods.length).toBe(1)
  }))

  it('гладять задовго — «досить», потім набридає: відходить і якийсь час не дається', () => withRandom(32, () => {
    const { view, brains, b, calls } = one(32)
    b.p.stats.trust = 80
    for (let i = 0; i < 20 * 60 && b.annoyT <= 0; i++) {
      tick(view, brains, 0.05)
      b.update(0.05, { ...idleHand, x: b.x, z: b.z, speed: 1, inside: true, pressed: true, overPet: true })
    }
    expect(calls).toEqual(['enough', 'bite'])
    expect(b.annoyT).toBeGreaterThan(0)
    expect(b.act.kind).not.toBe('petted')
  }))

  it('корм у мисці: голодна тваринка їсть сама, миска меншає', () => withRandom(33, () => {
    const s = newGame('hamster', 'А', Math.random, undefined, 'f')
    const cage = s.cages[0]
    expect(cage.food).toBe(100)
    const view = new CageView(cage)
    const brains = brainsFor(s, view, s.pets.map((p) => p.id))
    const p = brains[0].p
    p.stats.satiety = 30
    for (let i = 0; i < 20 * 120; i++) {
      tickCage(cage, 0.05)
      for (const b of brains) { tickNeeds(b.p, cage, 0.05, b.asleep, 0); b.update(0.05, idleHand) }
    }
    expect(p.stats.satiety).toBeGreaterThan(60)
    expect(cage.food!).toBeLessThan(100)
  }))
})

describe('кілька гамаків (фідбек)', () => {
  it('дві свинки й два гамаки — лежать у різних, а не лише в першому', () => withRandom(41, () => {
    const s = newGame('guinea', 'А', Math.random, undefined, 'f')
    const cage = s.cages[0]
    cage.size = 1
    s.pets.push(makePet(s, 'guinea', 'Б', Math.random, { sex: 'f', cage: cage.id }))
    let view = new CageView(cage)
    for (const id of ['hammock', 'hammock~2'] as const) {
      const at = autoPlace(view.area, cage, id)!
      cage.place = { ...cage.place, [id]: at }
      cage.owned.push(id)
    }
    view = new CageView(cage)
    const S = view.spots as Record<string, { x: number; z: number }>
    const brains = brainsFor(s, view, s.pets.map((p) => p.id))
    const used = new Set<string>()
    for (let i = 0; i < 20 * 60 * 15; i++) {
      cage.dirt = Math.min(cage.dirt, 20)
      tick(view, brains, 0.05)
      for (const b of brains) {
        if (b.act.phase !== 'do' || b.act.lift === undefined) continue
        for (const id of ['hammock', 'hammock~2']) if (Math.hypot(b.x - S[id].x, b.z - S[id].z) < 1.2) used.add(id)
      }
    }
    expect([...used].sort()).toEqual(['hammock', 'hammock~2'])
  }))
})

describe('етап «малюк»', () => {
  function family(species: Species = 'guinea') {
    const s = newGame(species, 'Мама', Math.random, undefined, 'f')
    const cage = s.cages[0]
    cage.size = 2
    cage.food = 100
    const mom = s.pets[0]
    const baby = makePet(s, species, 'Крихта', Math.random, { cage: cage.id })
    baby.age = 30
    baby.parents = [mom.id, mom.id]
    s.pets.push(baby)
    const place = new CageView(cage)
    const brains = brainsFor(s, place, [mom.id, baby.id])
    return { s, cage, mom, baby, place, brains }
  }

  it("немовля п'є мамине молоко, а не корм із миски; мама при цьому лягає годувати", () => withRandom(41, () => {
    const { cage, baby, place, brains } = family()
    const [momB, babyB] = brains
    baby.stats.satiety = 20
    const kinds = new Map<string, number>()
    let fed = false
    for (let i = 0; i < 20 * 120; i++) {
      tickCage(cage, 0.05)
      for (const b of brains) { tickNeeds(b.p, cage, 0.05, b.asleep, 0); b.update(0.05, idleHand) }
      kinds.set(babyB.act.kind, (kinds.get(babyB.act.kind) ?? 0) + 0.05)
      if (babyB.act.kind === 'nurse' && momB.act.kind === 'nursing') fed = true
    }
    expect(fed).toBe(true)
    expect(baby.stats.satiety).toBeGreaterThan(50)
    expect(kinds.get('bowl') ?? 0).toBe(0)
    expect(kinds.get('eat') ?? 0).toBe(0)
    void place
  }))

  it('мама наглядає: малюк, що відбився, — мама йде по нього', () => withRandom(42, () => {
    const { cage, baby, brains } = family()
    const [momB, babyB] = brains
    const r = new CageView(cage).levels[0]
    momB.x = r.minX + 0.5; momB.z = r.minZ + 0.5
    babyB.x = r.maxX - 0.5; babyB.z = r.maxZ - 0.5
    baby.stats.satiety = 95
    let fetched = false
    for (let i = 0; i < 20 * 90 && !fetched; i++) {
      for (const b of brains) { b.p.stats.satiety = Math.max(b.p.stats.satiety, 90); b.update(0.05, idleHand) }
      if (momB.act.kind === 'fetch') fetched = true
    }
    expect(fetched).toBe(true)
  }))

  it('немовля повільніше й підростає в підлітка, що їсть корм сам', () => withRandom(43, () => {
    const { baby, brains } = family()
    expect(brains[1].suckling).toBe(true)
    baby.age = 10_000
    expect(brains[1].suckling).toBe(false)
  }))
})

describe('шиншила-стрибунка', () => {
  it('у великій заставленій клітці обходить речі на полиці й стрибає на верхній поверх', () => withRandom(5, () => {
    const s = newGame('chinchilla', 'Ш', Math.random, undefined, 'f')
    const cage = s.cages[0]
    cage.size = 2
    cage.tiers = 2
    for (const id of ['house', 'sand', 'hayrack', 'hammock', 'chew', 'bed', 'hut', 'tunnel', 'wheel'] as const) {
      const at = autoPlace(new CageView(cage).area, cage, id)
      if (at) { cage.place = { ...cage.place, [id]: at }; cage.owned.push(id) }
    }
    const view = new CageView(cage)
    // гризак на полиці стоїть між полицею і стрибком нагору
    expect(view.eq.obstacles.some((o) => o.lvl === 1)).toBe(true)
    const brains = brainsFor(s, view, s.pets.map((p) => p.id))
    const b = brains[0]
    let top = 0, jumps = 0, was = false
    for (let i = 0; i < 20 * 600; i++) {
      tick(view, brains, 0.05)
      if (b.lvl === 2) top += 0.05
      if (b.climbing && !was) jumps++
      was = b.climbing
    }
    expect(jumps).toBeGreaterThan(20)
    expect(top).toBeGreaterThan(15)
  }))
})

describe('не застрягають біля предметів', () => {
  for (const sp of ['hamster', 'rabbit'] as Species[]) {
    it(`${sp}: у тісно заставленій клітці відсуває легкі речі або перелазить, а не стоїть упершись`, () => withRandom(3, () => {
      const s = newGame(sp, 'Ш', Math.random, undefined, 'f')
      const cage = s.cages[0]
      for (const id of ['house', 'sand', 'hayrack', 'chew', 'chew~2', 'tunnel', 'wheel', 'hammock'] as const) {
        const at = autoPlace(new CageView(cage).area, cage, id)
        if (at) { cage.place = { ...cage.place, [id]: at }; cage.owned.push(id) }
      }
      for (let k = 0; k < 2; k++) s.pets.push(makePet(s, sp, 'Б' + k, Math.random, { cage: cage.id }))
      const view = new CageView(cage)
      const brains = brainsFor(s, view, s.pets.map((p) => p.id))
      let nudged = 0, over = 0
      for (const b of brains) {
        const h = (b as unknown as { hooks: Record<string, unknown> }).hooks
        h.nudge = (_b: Brain, id: PlaceId, dx: number, dz: number) => {
          const p = cage.place?.[id]
          if (!p) return false
          cage.place = { ...cage.place, [id]: { ...p, x: p.x + dx, z: p.z + dz } }
          view.sync()
          nudged++
          return true
        }
        h.climbedOver = () => { over++ }
      }
      let worst = 0, worstKind = ''
      const still = new Map<Brain, number>()
      for (let i = 0; i < 20 * 600; i++) {
        const before = brains.map((b) => [b.x, b.z])
        tick(view, brains, 0.05)
        brains.forEach((b, k) => {
          const t = b.act.phase === 'go' && !b.climbing && Math.hypot(b.x - before[k][0], b.z - before[k][1]) < 0.01 ? (still.get(b) ?? 0) + 0.05 : 0
          still.set(b, t)
          if (t > worst) { worst = t; worstKind = b.act.kind }
        })
      }
      expect(nudged + over).toBeGreaterThan(0)
      expect(worst, worstKind).toBeLessThan(4)
    }))
  }
})

describe('заховатися в маленькій хатці', () => {
  it('шиншила залазить у хатку й не стирчить; у хатці — лише одна; вилазить через дверцята', () => withRandom(7, () => {
    const s = newGame('chinchilla', 'Ш', Math.random, undefined, 'f')
    const cage = s.cages[0]
    cage.size = 1
    for (const id of ['hut'] as const) {
      const at = autoPlace(new CageView(cage).area, cage, id)!
      cage.place = { ...cage.place, [id]: at }
      cage.owned.push(id)
    }
    s.pets.push(makePet(s, 'chinchilla', 'Б', Math.random, { sex: 'm', cage: cage.id }))
    for (const p of s.pets) p.traits.bravery = 10
    const view = new CageView(cage)
    const brains = brainsFor(s, view, s.pets.map((p) => p.id))
    const hut = view.spots.hut
    let hidden = 0, both = 0, exits = 0
    const was = brains.map(() => false)
    for (let i = 0; i < 20 * 900; i++) {
      tick(view, brains, 0.05)
      const h = brains.map((b) => b.hidden)
      if (h[0] || h[1]) hidden += 0.05
      if (h[0] && h[1]) both++
      brains.forEach((b, k) => {
        if (h[k]) expect(Math.hypot(b.x - hut.x, b.z - hut.z)).toBeLessThan(0.05)
        // вилізла — біля дверцят, а не крізь стінку
        if (was[k] && !h[k] && !b.climbing) { exits++; expect(Math.hypot(b.x - hut.x, b.z - hut.z)).toBeGreaterThan(0.9) }
      })
      h.forEach((v, k) => { was[k] = v })
    }
    expect(hidden).toBeGreaterThan(60)
    expect(both).toBe(0)
    expect(exits).toBeGreaterThan(0)
  }))
})

describe('птахи', () => {
  it('пташина клітка: жердинки на різній висоті, між будь-якими двома (і дном) — переліт', () => {
    const s = newGame('budgie', 'К', seeded(1), undefined, 'f')
    const cage = s.cages[0]
    expect(cage.bird).toBe(true)
    const view = new CageView(cage)
    const n = view.levels.length
    expect(n).toBeGreaterThanOrEqual(4)
    expect(new Set(view.levels.map((l) => l.y)).size).toBe(n)
    expect(view.ramps.length).toBe((n * (n - 1)) / 2)
    expect(view.ramps.every((r) => r.kind === 'fly' && view.levels[r.lo.lvl].y < view.levels[r.hi.lvl].y)).toBe(true)
    // гойдалка — ще одна жердинка під дахом
    cage.owned.push('swing')
    view.sync()
    expect(view.swingLvl).toBe(view.levels.length - 1)
  })

  it('папужка більше сидить на жердинках, ніж на дні, і перелітає між ними', () => withRandom(4, () => {
    const s = newGame('budgie', 'К', Math.random, undefined, 'f')
    const view = new CageView(s.cages[0])
    const [b] = brainsFor(s, view, [s.pets[0].id])
    let up = 0, flew = 0, total = 0
    const seen = new Set<number>()
    for (let i = 0; i < 20 * 300; i++) {
      tick(view, [b], 0.05)
      total++
      if (b.lvl > 0 && !b.climbing) { up++; seen.add(b.lvl) }
      if (b.anim() === 'fly') flew++
    }
    expect(up / total).toBeGreaterThan(0.5)
    expect(flew).toBeGreaterThan(20)
    expect(seen.size).toBeGreaterThanOrEqual(2)
  }))

  it('кладка: мама несеться в гнізді, висиджує, із теплих яєць вилуплюються пташенята — уже не немовлята', () => withRandom(5, () => {
    const s = newGame('budgie', 'К', Math.random, undefined, 'f')
    const cage = s.cages[0]
    cage.owned.push('nest')
    const mom = s.pets[0]
    const dad = makePet(s, 'budgie', 'Кеша', Math.random, { cage: cage.id, sex: 'm' })
    s.pets.push(dad)
    mom.pregnancy = { t: 360, dur: 360, father: dad.id }
    const view = new CageView(cage)
    const eggs = layEggs(s, mom, view.spots.nest.x, view.spots.nest.z)
    expect(eggs.length).toBeGreaterThanOrEqual(1)
    expect(cage.eggs!.length).toBe(eggs.length)
    expect(mom.pregnancy).toBeNull()

    // мама сидить на яйцях більшу частину часу
    const brains = brainsFor(s, view, [mom.id, dad.id])
    const mb = brains.find((b) => b.p === mom)!
    let brooding = 0, steps = 0
    for (let i = 0; i < 20 * 240; i++) {
      tick(view, brains, 0.05)
      steps++
      if (mb.brooding) brooding++
    }
    expect(brooding / steps).toBeGreaterThan(0.4)
    expect(mb.anim()).toBeDefined()

    // гріли досить — вилуплюються
    const ready = warmEggs(cage, EGG_WARM)
    expect(ready.length).toBe(eggs.length)
    const chicks = ready.map((e) => hatch(s, cage, e)!)
    expect(cage.eggs!.length).toBe(0)
    for (const c of chicks) {
      expect(c.species).toBe('budgie')
      expect(c.parents).toEqual([mom.id, dad.id])
      expect(isNewborn(c)).toBe(false)
      expect(growth(c)).toBeLessThan(0.5)
    }
  }))

  it('на вигулі папужка літає: здебільшого сидить на меблях, перелітає між ними, а звірятка цими перельотами не користуються', () => withRandom(8, () => {
    const s = newGame('budgie', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    expect(apt.ramps.some((r) => r.kind === 'fly' && r.lo.lvl > 0)).toBe(true)
    const p = s.pets[0]
    p.roam = true
    const [b] = brainsFor(s, apt, [p.id])
    b.x = 20
    b.z = 12
    let up = 0, flew = 0, total = 0
    const tops = new Set<number>()
    for (let i = 0; i < 20 * 600; i++) {
      tick(apt, [b], 0.05)
      p.stats.energy = Math.max(p.stats.energy, 60)
      total++
      if (b.lvl > 0 && !b.climbing) { up++; tops.add(b.lvl) }
      if (b.anim() === 'fly') flew++
      // по-звірячому не лізе й не стрибає
      if (b.climbing) expect(b.anim()).toBe('fly')
    }
    // і сидить, і літає; на підлозі — менша частина часу
    expect(up / total).toBeGreaterThan(0.45)
    expect((up + flew) / total).toBeGreaterThan(0.6)
    expect(flew).toBeGreaterThan(40)
    expect(tops.size).toBeGreaterThanOrEqual(3)
  }))

  it('звірятко не оселиться в пташиній клітці, а папужка — у звичайній', () => {
    const s = newGame('hamster', 'Х', seeded(2), undefined, 'f')
    const bird = makeCage(s, 1)
    bird.bird = true
    expect(cageBlocker(s, { species: 'hamster' }, bird)).toBeTruthy()
    expect(cageBlocker(s, { species: 'budgie' }, s.cages[0])).toBeTruthy()
    expect(cageBlocker(s, { species: 'budgie' }, bird)).toBeNull()
  })
})
