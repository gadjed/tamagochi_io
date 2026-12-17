// Тривала симуляція ШІ без рендеру: клітки з поверхами, вигул квартирою, котик
import { describe, expect, it } from 'vitest'
import { Brain, inRect, zoneOf, type FoodDrop, type HandInfo, type Place } from './brain'
import { CatBrain, CAT_GENTLE_DIST } from './cat'
import type { Species } from './config'
import { seeded } from './look'
import { Apartment } from './scene/apartment'
import { CageView } from './scene/cageView'
import { overcrowd, tickCage, tickNeeds } from './sim'
import { meet, relKey, type Meeting } from './social'
import { cageBlocker, makeCage, makePet, newGame, type Save } from './state'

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
    ate() {}, takeFood() {}, poop() {}, say() {},
    meet(a: Brain, b: Brain) {
      const what = meet(s, a.p, b.p, place.roam ? 0 : overcrowd(s, place.cage))
      if (meetings) meetings[what]++
      return what
    },
    parted() {},
  }
  for (const p of s.pets.filter((p) => ids.includes(p.id))) {
    brains.push(new Brain(p, {
      view: place, foods, ballPos: null,
      mates: () => brains.filter((b) => b.p !== p),
      crowd: () => (place.roam ? 0 : overcrowd(s, place.cage)),
    }, hooks))
  }
  return brains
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
  it("багатоповерхова клітка: хом'яки лазять драбинками, не виходять за поверхи, зустрічаються", () => withRandom(3, () => {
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
    const meetings: Record<Meeting, number> = { sniff: 0, cuddle: 0, spar: 0, mate: 0 }
    const brains = brainsFor(s, view, s.pets.map((p) => p.id), meetings)
    const visited = new Set<number>()
    for (let i = 0; i < 36000; i++) {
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
    expect(meetings.sniff + meetings.cuddle + meetings.spar + meetings.mate).toBeGreaterThan(10)
    expect(s.pets[0].pregnancy ?? s.pets[1].pregnancy).not.toBeNull()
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
        for (const w of apt.boxes) expect(inRect(w, b.x, b.z, -0.05)).toBe(false)
        rooms.add(zoneOf(apt, b.x, b.z))
      }
    }
    // побували щонайменше у двох кімнатах
    expect(rooms.size).toBeGreaterThanOrEqual(2)
    expect(brains.every((b) => b.roamT > 1000)).toBe(true)
  }))

  it('котик лише грається: завжди тримає відстань, їсть зі своєї миски', () => withRandom(11, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    for (const sp of ['guinea', 'rabbit'] as Species[]) s.pets.push(makePet(s, sp, sp, Math.random, { cage: s.cages[0].id }))
    const apt = new Apartment()
    for (const p of s.pets) p.roam = true
    const brains = brainsFor(s, apt, s.pets.map((p) => p.id))
    brains.forEach((b, i) => { b.x = 20 + i * 6; b.z = 12 })
    s.cat.stats.satiety = 40
    s.cat.bowl = 100
    const cat = new CatBrain(s.cat, { place: apt, roamers: () => brains, cages: () => [{ x: 0, front: 7.6 }] })
    cat.x = 30
    cat.z = 16
    let played = 0
    for (let i = 0; i < 30000; i++) {
      tick(apt, brains, 0.05)
      for (const b of brains) b.fear = 0
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      for (const b of brains) {
        // на підлозі — не ближче лагідної відстані (нагорі, на меблях, він тваринкам не заважає)
        expect(Math.hypot(cat.x - b.x, cat.y, cat.z - b.z)).toBeGreaterThanOrEqual(CAT_GENTLE_DIST * 0.8 - 1e-6)
      }
      if (cat.kind === 'play' && cat.phase === 'do') played++
    }
    expect(played).toBeGreaterThan(0)
    expect(s.cat.bowl).toBeLessThan(100)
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
    const cat = new CatBrain(s.cat, { place: apt, roamers: () => [], cages: () => [0, 26, 52, 78].map((x) => ({ x, front: 7.6 })) })
    const rooms = new Set<number>()
    let goT = 0, stuck = 0, lastX = cat.x, lastZ = cat.z
    for (let i = 0; i < 24000; i++) {
      s.cat.bowl = 100; s.cat.water = 100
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
    const cat = new CatBrain(s.cat, {
      place: apt, roamers: () => brains, cages: () => [0, 26].map((x) => ({ x, front: 7.6 })),
      event: (e) => { events.push(e.kind); if (e.kind === 'perch') perchedOn.add(e.name) },
    })
    let maxY = 0
    for (let i = 0; i < 36000; i++) {
      s.cat.bowl = 100; s.cat.water = 100
      tick(apt, brains, 0.05)
      cat.update(0.05, { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand', pressed: false, overCat: false })
      apt.tick(0.05)
      maxY = Math.max(maxY, cat.y)
      expect(Number.isFinite(cat.x) && Number.isFinite(cat.y) && Number.isFinite(cat.z)).toBe(true)
      expect(cat.y).toBeGreaterThanOrEqual(0)
      if (cat.y < 0.01 && !cat.perch) {
        for (const b of brains) expect(Math.hypot(cat.x - b.x, cat.z - b.z)).toBeGreaterThanOrEqual(CAT_GENTLE_DIST * 0.8 - 1e-6)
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
    const cat = new CatBrain(s.cat, { place: apt, roamers: () => [], cages: () => [] })
    cat.x = 30; cat.z = 12
    s.cat.stats.energy = 100
    const lure = (x: number, z: number, y: number, secs: number) => {
      for (let i = 0; i < secs * 20; i++) {
        s.cat.bowl = 100; s.cat.water = 100; s.cat.stats.energy = 100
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
})

describe('котик стрибає з розумом', () => {
  it('ніколи не пролітає крізь стільницю, диван чи ліжко', () => withRandom(57, () => {
    const s = newGame('hamster', 'К', Math.random, undefined, 'f')
    const apt = new Apartment()
    apt.setCages([0, 26, 52, 78].map((x) => ({ x, halfW: 6, halfD: 3.6 })))
    const cat = new CatBrain(s.cat, { place: apt, roamers: () => [], cages: () => [] })
    const tops = apt.allPerches().flatMap((p) => [{ r: p.top, y: p.y }, ...(p.steps ?? []).map((st) => ({ r: st.top, y: st.y }))])
    let jumps = 0, steps = 0, was = false
    for (let i = 0; i < 60000; i++) {
      s.cat.bowl = 100; s.cat.water = 100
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
      if (b.act.kind === 'gnaw' && b.act.phase === 'do') {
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
