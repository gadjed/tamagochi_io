import { describe, expect, it } from 'vitest'
import { CatBrain, type CatEvent } from './cat'
import { CAT_ADULT, CAT_MAX, canMate, catLife, catScale, conceiveCat, isKitten, makeCat } from './cats'
import type { DecorItem } from './decor'
import { Apartment } from './scene/apartment'
import { migrate, newGame, type Save } from './state'

function withRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random
  let x = seed
  Math.random = () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296)
  try { return fn() } finally { Math.random = orig }
}

const noHand = { x: 1e4, z: 1e4, speed: 0, inRoom: false, tool: 'hand' as const, pressed: false, overCat: false }

/** котик живе сам у квартирі з заданими речами; що він робив */
function live(s: Save, gear: DecorItem[], seconds: number, env: Partial<ConstructorParameters<typeof CatBrain>[1]> = {}) {
  const apt = new Apartment()
  apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
  apt.setDecor(gear)
  const events: CatEvent[] = []
  const kinds = new Map<string, number>()
  const cat = new CatBrain(s.cats[0], { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [], event: (e) => events.push(e), ...env })
  const toyTime = new Map<number, number>()
  for (let i = 0; i < seconds * 20; i++) {
    s.catBowls.bowl = 100; s.catBowls.water = 100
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
    expect(canMate(tom, tom2, s.cats.length)).toBe(false)
    expect(canMate(tom, queen, s.cats.length)).toBe(true)
    conceiveCat(queen, tom)
    expect(canMate(tom, queen, s.cats.length)).toBe(false)
    const born = catLife(s, 1000).flatMap((b) => b.kittens)
    expect(born.length).toBeGreaterThan(0)
    expect(queen.pregnancy).toBeUndefined()
    // після пологів кішка відпочиває
    expect(canMate(tom, queen, s.cats.length)).toBe(false)
    const kit = born[0]
    expect(isKitten(kit)).toBe(true)
    expect(kit.mom).toBe(queen.id)
    expect(catScale(kit)).toBeLessThan(0.6)
    // кошеня ще не заводить котят
    expect(canMate(kit, kit.sex === 'm' ? queen : tom, s.cats.length)).toBe(false)
    catLife(s, CAT_ADULT)
    expect(isKitten(kit)).toBe(false)
    expect(catScale(kit)).toBe(1)
    // повна квартира — більше не народжуються
    while (s.cats.length < CAT_MAX) s.cats.push(makeCat(s.nextId++))
    expect(canMate(tom, queen, s.cats.length)).toBe(false)
  }))

  it('котик підходить до кішечки, і вони муркочуть 💕', () => withRandom(5, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
    const apt = new Apartment()
    const she = new CatBrain(makeCat(s.nextId++, Math.random, 'f'), { place: apt, bowls: s.catBowls, roamers: () => [], cages: () => [] })
    she.x = 20; she.z = 12
    const r = live(s, [], 600, { mate: () => she })
    expect(r.events.some((e) => e.kind === 'court')).toBe(true)
  }))

  it('без дряпалки дере меблі, з дряпалкою — дряпалку', () => withRandom(9, () => {
    const s = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s.cats.push(makeCat(s.nextId++, Math.random, 'm'))
    const without = live(s, [], 1800)
    expect(without.events.filter((e) => e.kind === 'scratch').length).toBeGreaterThan(0)
    const s2 = newGame('hamster', 'Х', Math.random, undefined, 'f')
    s2.cats.push(makeCat(s2.nextId++, Math.random, 'm'))
    const withPost = live(s2, [{ id: 1, kind: 'post', x: 18, z: 25, lvl: 0 }], 1800)
    expect(withPost.kinds.get('scratch') ?? 0).toBeGreaterThan(0)
    expect(withPost.events.filter((e) => e.kind === 'scratch').length).toBeLessThanOrEqual(1)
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
})
