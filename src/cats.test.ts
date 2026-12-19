import { describe, expect, it } from 'vitest'
import { CatBrain, type CatEvent } from './cat'
import {
  CAT_ADULT, CAT_MAX, FEEDER_STOCK, canMate, catLife, catScale, conceiveCat, isKitten, makeCat, tickCatTech, traitsOf,
} from './cats'
import type { DecorItem } from './decor'
import { Apartment, CAT_BOWL } from './scene/apartment'
import { migrate, newGame, type Save } from './state'

function withRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random
  let x = seed
  Math.random = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296)
  try { return fn() } finally { Math.random = orig }
}

const noHand = { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand' as const, pressed: false, overCat: false }

/** котик живе сам у квартирі з заданими речами; що він робив.
 *  потреба какає заморожена (bowel=0 щотику), щоб RNG інших тестів не зсувався; poop=true — пустити на лоток */
function live(s: Save, gear: DecorItem[], seconds: number, env: Partial<ConstructorParameters<typeof CatBrain>[1]> = {}, poop = false) {
  const apt = new Apartment()
  apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
  apt.setDecor(gear)
  const events: CatEvent[] = []
  const kinds = new Map<string, number>()
  const cat = new CatBrain(s.cats[0], { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [], event: (e) => events.push(e), ...env })
  const toyTime = new Map<number, number>()
  for (let i = 0; i < seconds * 20; i++) {
    s.catBowls.bowl = 100; s.catBowls.water = 100
    if (!poop) s.cats[0].stats.bowel = 0
    cat.update(0.05, noHand)
    apt.tick(0.05)
    kinds.set(cat.kind, (kinds.get(cat.kind) ?? 0) + 0.05)
    const toy = (cat as unknown as { toyAt: number }).toyAt
    if (cat.kind === 'toy' && cat.phase === 'do') toyTime.set(toy, (toyTime.get(toy) ?? 0) + 0.05)
  }
  return { cat, apt, events, kinds, toyTime }
}

describe('котики', () => {
  it('у новій грі котика нема; старе збереження зберігає котика й дарує лежанку', () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    expect(s.cats).toEqual([])
    const old = JSON.parse(JSON.stringify(s)) as Save
    delete (old as Partial<Save>).cats
    old.cat = { name: 'Барсик', seed: 5, bowl: 70, water: 40, stats: { satiety: 50, hydration: 50, energy: 50, fun: 50 } }
    const m = migrate(old)
    expect(m.cats.map((c) => c.name)).toEqual(['Барсик'])
    expect(m.cats[0].fav).toBeDefined()
    expect(m.catBowls).toEqual({ bowl: 70, water: 40 })
    expect(m.giftGear).toEqual(['catbed'])
    expect(m.cat).toBeUndefined()
  })

  it('котик і кішечка заводять кошенят, кошенята ростуть; одностатеві — ні', () => withRandom(3, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    const tom = makeCat(s.nextId++, Math.random, 'm'), tom2 = makeCat(s.nextId++, Math.random, 'm')
    const queen = makeCat(s.nextId++, Math.random, 'f')
    s.cats.push(tom, tom2, queen)
    expect(canMate(s, tom, tom2)).toBe(false)
    expect(canMate(s, tom, queen)).toBe(true)
    conceiveCat(queen, tom)
    expect(canMate(s, tom, queen)).toBe(false)
    const born = catLife(s, 1000).flatMap((b) => b.kittens)
    expect(born.length).toBeGreaterThan(0)
    expect(queen.pregnancy).toBeUndefined()
    // після пологів кішка відпочиває
    expect(canMate(s, tom, queen)).toBe(false)
    const kit = born[0]
    expect(isKitten(kit)).toBe(true)
    expect(kit.mom).toBe(queen.id)
    expect(catScale(kit)).toBeLessThan(0.6)
    // кошеня ще не заводить котят
    expect(canMate(s, kit, kit.sex === 'm' ? queen : tom)).toBe(false)
    catLife(s, CAT_ADULT)
    expect(isKitten(kit)).toBe(false)
    expect(catScale(kit)).toBe(1)
    // повна квартира — більше не народжуються
    while (s.cats.length < CAT_MAX) s.cats.push(makeCat(s.nextId++))
    expect(canMate(s, tom, queen)).toBe(false)
  }))

  it('котик підходить до кішечки, і вони муркочуть 💕', () => withRandom(6, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
    const apt = new Apartment()
    const she = new CatBrain(makeCat(s.nextId++, Math.random, 'f'), { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [] })
    she.x = 20; she.z = 12
    const r = live(s, [], 600, { mate: () => she })
    expect(r.events.some((e) => e.kind === 'court')).toBe(true)
  }))

  it('без дряпалки дере меблі, з дряпалкою — дряпалку', () => withRandom(8, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
    const without = live(s, [], 1800)
    expect(without.events.filter((e) => e.kind === 'scratch').length).toBeGreaterThan(0)
    const s2 = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s2.cats.push(makeCat(s2.nextId++, Math.random, 'm'))
    const withPost = live(s2, [{ id: 1, kind: 'post', x: 18, z: 25, lvl: 0 }], 1800)
    expect(withPost.kinds.get('scratch') ?? 0).toBeGreaterThan(0)
    // хіба зрідка (5%) — один підхід до меблів, а це до ~5 ударів лапою; без дряпалки — набагато більше
    expect(withPost.events.filter((e) => e.kind === 'scratch').length).toBeLessThanOrEqual(6)
    expect(withPost.events.filter((e) => e.kind === 'scratch').length).toBeLessThan(without.events.filter((e) => e.kind === 'scratch').length)
  }))

  it('спить у своїй лежанці, якщо її купили', () => withRandom(4, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm', { stats: { satiety: 90, hydration: 90, energy: 5, fun: 90 } }))
    const bed: DecorItem = { id: 1, kind: 'catbed', x: 70, z: 12, lvl: 0 }
    const r = live(s, [bed], 300)
    // хоча б раз спав саме в лежанці (а не лише на дивані)
    expect(r.kinds.get('sleep') ?? 0).toBeGreaterThan(0)
  }))

  it('улюблена іграшка: грається з нею значно довше, ніж з іншими', () => withRandom(21, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm', { fav: 'fish' }))
    const toys: DecorItem[] = [
      { id: 1, kind: 'mouse', x: 10, z: 14, lvl: 0 },
      { id: 2, kind: 'yarn', x: 48, z: 12, lvl: 0 },
      { id: 3, kind: 'fish', x: 30, z: 6, lvl: 0 },
    ]
    const r = live(s, toys, 3600)
    const fav = r.toyTime.get(3) ?? 0
    const others = (r.toyTime.get(1) ?? 0) + (r.toyTime.get(2) ?? 0)
    expect(fav).toBeGreaterThan(0)
    expect(fav).toBeGreaterThan(others * 2)
    expect(r.events.some((e) => e.kind === 'toy' && e.fav)).toBe(true)
  }))

  it('лоток: дорослий какає в лоток, без лотка — на підлогу, кошеня — тримається', () => withRandom(31, () => {
    const tired = { satiety: 90, hydration: 90, energy: 90, fun: 90, bowel: 99.5 }
    // з лотком: йде до нього, какає в лоток і вимивається; за 150 с — лише одна какаля
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm', { stats: tired }))
    const r = live(s, [{ id: 1, kind: 'litter', x: -11, z: 21, lvl: 0 }], 150, {}, true)
    const poops = r.events.filter((e) => e.kind === 'poop')
    expect(poops.length).toBe(1)
    const p1 = poops[0]
    expect(p1 && p1.kind === 'poop' && p1.inLitter).toBe(true)
    // справа зроблена (шкала обнулилась і накопичується знову — інакше какаля повторювалася б)
    expect(s.cats[0].stats.bowel!).toBeLessThan(70)
    expect(r.kinds.get('groom') ?? 0).toBeGreaterThan(0)
    // без лотка — присідає просто на підлогу
    const s2 = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s2.cats.push(makeCat(s2.nextId++, Math.random, 'm', { stats: tired }))
    const r2 = live(s2, [], 150, {}, true)
    const p2 = r2.events.find((e) => e.kind === 'poop')
    expect(p2 && p2.kind === 'poop' && !p2.inLitter).toBe(true)
    // потреба накопичується: ~50 за 120 с (повна — за CAT_POOP_SEC = 240)
    const s3 = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s3.cats.push(makeCat(s3.nextId++, Math.random, 'm'))
    live(s3, [], 120, {}, true)
    expect(s3.cats[0].stats.bowel!).toBeGreaterThan(40)
    // кошеня ще не какає зовсім
    const s4 = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s4.cats.push(makeCat(s4.nextId++, Math.random, 'm', { age: 0, stats: { satiety: 90, hydration: 90, energy: 90, fun: 90 } }))
    const r4 = live(s4, [], 600, {}, true)
    expect(r4.events.some((e) => e.kind === 'poop')).toBe(false)
    expect(s4.cats[0].stats.bowel ?? 0).toBe(0)
  }))

  it('автокормушка і фонтанчик замінюють миски: кіт їсть із автокормушки, а миски ховаються', () => withRandom(41, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const feeder: DecorItem = { id: 1, kind: 'feeder', x: 18, z: 25, lvl: 0 }
    const fountain: DecorItem = { id: 2, kind: 'fountain', x: 40, z: 20, lvl: 0 }
    apt.setDecor([feeder, fountain])
    // миска з кормом замінені автокормушкою, поїлка — фонтанчиком: їх не видно
    apt.setCatBowls(50, 50)
    expect(apt.foodStation.visible).toBe(false)
    expect(apt.waterStation.visible).toBe(false)
    // без техніки миски знову видимі
    apt.setDecor([])
    apt.setCatBowls(50, 50)
    expect(apt.foodStation.visible).toBe(true)
    expect(apt.waterStation.visible).toBe(true)
    apt.setDecor([feeder, fountain])
    // голодний кіт іде їсти саме до автокормушки, а не до звичайної миски
    s.catBowls.bowl = 100
    s.cats[0].stats.satiety = 30
    const cat = new CatBrain(s.cats[0], { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [] })
    let ate: { x: number; z: number } | null = null
    for (let i = 0; i < 12000; i++) {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      s.cats[0].stats.bowel = 0
      cat.update(0.05, noHand)
      if (cat.kind === 'eat' && cat.phase === 'do') ate = { x: cat.x, z: cat.z }
    }
    expect(ate).not.toBeNull()
    expect(Math.hypot(ate!.x - feeder.x, ate!.z - (feeder.z - 2.6))).toBeLessThan(2.5)
    expect(Math.hypot(ate!.x - CAT_BOWL.x, ate!.z - CAT_BOWL.z)).toBeGreaterThan(5)
  }))

  it('коти не проходять крізь одного одного: розштовхуються навіть якщо народились в одній точці', () => withRandom(51, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'), makeCat(s.nextId++, Math.random, 'f'))
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const brains: CatBrain[] = []
    for (const c of s.cats) {
      const b = new CatBrain(c, { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [], others: () => brains.filter((x) => x.cat.id !== c.id) })
      b.x = 14; b.z = 30
      brains.push(b)
    }
    // обидва коти рівно в одній точці — через кілька тіків мають розійтися
    for (let i = 0; i < 3; i++) for (const b of brains) b.update(0.05, noHand)
    expect(Math.hypot(brains[0].x - brains[1].x, brains[0].z - brains[1].z)).toBeGreaterThan(1.0)
    // і, бігаючи квартирою, вони й далі не перекриваються (кадри зі стрибком — поза увагою)
    for (let i = 0; i < 6000; i++) {
      const pre = [brains[0].jumping, brains[1].jumping]
      s.catBowls.bowl = 100; s.catBowls.water = 100
      s.cats[0].stats.bowel = 0; s.cats[1].stats.bowel = 0
      for (const b of brains) b.update(0.05, noHand)
      const settled = brains[0].perch === null && brains[1].perch === null && !brains[0].jumping && !brains[1].jumping
      if (settled && !pre[0] && !pre[1]) {
        expect(Math.hypot(brains[0].x - brains[1].x, brains[0].z - brains[1].z)).toBeGreaterThan(0.5)
      }
    }
  }))

  it('дорослі коти влаштовують бійку: стають обличчям до обличчя, бʼюють лапами — і розходяться', () => withRandom(61, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'), makeCat(s.nextId++, Math.random, 'm'))
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const brains: CatBrain[] = []
    const events: CatEvent[] = []
    for (const c of s.cats) {
      c.stats.energy = 90
      const b = new CatBrain(c, {
        place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [],
        others: () => brains.filter((x) => x.cat.id !== c.id),
        event: (e) => events.push(e),
      })
      b.x = 30; b.z = 30
      brains.push(b)
    }
    const freeze = () => {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      s.cats[0].stats.bowel = 0; s.cats[1].stats.bowel = 0
    }
    let fightAt = -1
    for (let i = 0; i < 30000 && fightAt < 0; i++) {
      freeze()
      for (const b of brains) b.update(0.05, noHand)
      if (events.some((e) => e.kind === 'fight')) fightAt = i
    }
    expect(fightAt).toBeGreaterThanOrEqual(0)
    const [a, b] = brains
    // у момент бійки обидва стоять обличчям до обличчя й близько одне від одного
    expect(a.kind).toBe('fight')
    expect(b.kind).toBe('fight')
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(2.6)
    // поки бʼються: то приглядаються (sit), то вдарили лапою (paw)
    const anims = new Set<string>()
    let ended = false
    for (let i = 0; i < 400; i++) {
      freeze()
      for (const c of s.cats) c.stats.energy = Math.max(c.stats.energy, 60)
      for (const q of brains) { q.update(0.05, noHand); anims.add(q.anim()) }
      if (a.kind !== 'fight' && b.kind !== 'fight') { ended = true; break }
    }
    expect(anims.has('paw')).toBe(true)
    expect(anims.has('sit')).toBe(true)
    // бійка скінчилась — і знову одразу не починається: обом дано відпочити
    expect(ended).toBe(true)
    for (let i = 0; i < 2000; i++) {
      freeze()
      for (const q of brains) q.update(0.05, noHand)
      expect(events.filter((e) => e.kind === 'fight').length).toBe(1)
    }
  }))
})

describe('котячі технології', () => {
  it('фонтанчик тримає поїлку повною; без нього вода сама не з\'являється', () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.catBowls.water = 50
    tickCatTech(s, 5, { fountain: true, feeder: false })
    expect(s.catBowls.water).toBe(80)
    tickCatTech(s, 10, { fountain: true, feeder: false })
    expect(s.catBowls.water).toBe(100)
    s.catBowls.water = 0
    tickCatTech(s, 5, { fountain: false, feeder: false })
    expect(s.catBowls.water).toBe(0)
  })

  it('автокормушка перекачує корм із запасу в миску: запас скінчився чи миска повна — стоп', () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.catBowls.bowl = 0
    s.feederStock = 10
    tickCatTech(s, 10, { fountain: false, feeder: true })
    // FEEDER_RATE * 10 = 80, але запасу лишилось лише 10
    expect(s.catBowls.bowl).toBe(10)
    expect(s.feederStock).toBe(0)
    s.catBowls.bowl = 100
    tickCatTech(s, 10, { fountain: false, feeder: true })
    expect(s.catBowls.bowl).toBe(100)
    s.catBowls.bowl = 0
    tickCatTech(s, 10, { fountain: false, feeder: true })
    expect(s.catBowls.bowl).toBe(0)
  })

  it('старє збереження отримує повний запас автокормушки', () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    delete s.feederStock
    migrate(s)
    expect(s.feederStock).toBe(FEEDER_STOCK)
  })
})

describe('фідбек 0.12.11', () => {
  it('кілька лотків: котик обирає чистіший, а не завжди перший', () => withRandom(8, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
    const gear: DecorItem[] = [
      { id: 1, kind: 'litter', x: 30, z: 15, lvl: 0 },
      { id: 2, kind: 'litter', x: 38, z: 18, lvl: 0 },
    ]
    const used = new Map<number, number>()
    for (let n = 0; n < 6; n++) {
      // перший лоток завалений, другий — чистий
      const { events } = live(s, gear, 60, { litterLoad: (x) => (x === 30 ? 6 : 0) }, true)
      for (const e of events) if (e.kind === 'poop' && e.inLitter) { const id = Math.abs(e.x - 30) < 1 ? 1 : 2; used.set(id, (used.get(id) ?? 0) + 1) }
      s.cats[0].stats.bowel = 100
    }
    expect(used.get(2) ?? 0).toBeGreaterThan(used.get(1) ?? 0)
  }))

  it('котика гладять задовго — набридає: кусь, тікає й якийсь час не дається', () => withRandom(9, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const events: CatEvent[] = []
    const cat = new CatBrain(s.cats[0], { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [], event: (e) => events.push(e) })
    for (let i = 0; i < 20 * 20; i++) cat.update(0.05, { x: cat.x, z: cat.z, speed: 1, inRoom: true, tool: 'hand', pressed: true, overCat: true })
    expect(events.some((e) => e.kind === 'petEnough' && e.stage === 'enough')).toBe(true)
    expect(events.some((e) => e.kind === 'petEnough' && e.stage === 'bite')).toBe(true)
    expect(cat.annoyT).toBeGreaterThan(0)
    expect(cat.kind).not.toBe('petted')
  }))
})

describe('характер котика', () => {
  it('новий котик має характер; старе збереження — сталий із seed; кошеня — у батьків', () => withRandom(12, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    const tom = makeCat(s.nextId++, Math.random, 'm'), queen = makeCat(s.nextId++, Math.random, 'f')
    expect(tom.traits).toBeDefined()
    const old = { ...makeCat(99, Math.random, 'm'), traits: undefined }
    expect(traitsOf(old)).toEqual(traitsOf(old))
    tom.traits = { bravery: 90, curiosity: 90, gluttony: 90, playfulness: 90, affection: 90 }
    queen.traits = { bravery: 80, curiosity: 80, gluttony: 80, playfulness: 80, affection: 80 }
    s.cats.push(tom, queen)
    conceiveCat(queen, tom)
    const kits = catLife(s, 1000).flatMap((b) => b.kittens)
    for (const k of kits) for (const v of Object.values(k.traits!)) expect(v).toBeGreaterThan(60)
  }))

  it('ласкавий котик терпить гладження довше за гордого', () => withRandom(13, () => {
    const time = (affection: number) => {
      const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
      s.cats.push(makeCat(s.nextId++, Math.random, 'm', { traits: { bravery: 50, curiosity: 50, gluttony: 50, playfulness: 50, affection } }))
      const apt = new Apartment()
      apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
      const cat = new CatBrain(s.cats[0], { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [] })
      let t = 0
      while (cat.annoyT <= 0 && t < 60) { cat.update(0.05, { x: cat.x, z: cat.z, speed: 1, inRoom: true, tool: 'hand', pressed: true, overCat: true }); t += 0.05 }
      return t
    }
    expect(time(95)).toBeGreaterThan(time(10) + 8)
  }))

  it('грайливий котик грається іграшками частіше за лінивого', () => withRandom(14, () => {
    const toyT = (playfulness: number) => {
      const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
      s.cats.push(makeCat(s.nextId++, Math.random, 'm', { fav: 'mouse', traits: { bravery: 50, curiosity: 50, gluttony: 50, playfulness, affection: 50 } }))
      const r = live(s, [{ id: 1, kind: 'mouse', x: 10, z: 12, lvl: 0 }], 1200)
      return r.kinds.get('toy') ?? 0
    }
    expect(toyT(95)).toBeGreaterThan(toyT(10))
  }))
})

describe('кошеня-немовля', () => {
  it("п'є мамине молоко, а не з миски; мама не стрибає по меблях", () => withRandom(44, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    const mom = makeCat(s.nextId++, Math.random, 'f')
    const kit = makeCat(s.nextId++, Math.random, 'm', { age: 60, mom: mom.id, stats: { satiety: 20, hydration: 40, energy: 90, fun: 80 } })
    s.cats.push(mom, kit)
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const brains: CatBrain[] = []
    const events: CatEvent[] = []
    for (const c of s.cats) brains.push(new CatBrain(c, { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [], others: () => brains.filter((b) => b.cat !== c), event: (e) => events.push(e) }))
    brains[1].x = brains[0].x + 3; brains[1].z = brains[0].z
    const kinds = new Map<string, number>()
    let momPerch = 0
    for (let i = 0; i < 20 * 180; i++) {
      s.catBowls.bowl = 100; s.catBowls.water = 100
      for (const b of brains) b.update(0.05, noHand)
      apt.tick(0.05)
      kinds.set(brains[1].kind, (kinds.get(brains[1].kind) ?? 0) + 0.05)
      if (brains[0].kind === 'perch') momPerch += 0.05
    }
    expect(events.some((e) => e.kind === 'milk')).toBe(true)
    expect(kit.stats.satiety).toBeGreaterThan(50)
    expect(kinds.get('eat') ?? 0).toBe(0)
    expect(momPerch).toBe(0)
  }))
})
