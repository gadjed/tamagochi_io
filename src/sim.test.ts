import { describe, expect, it } from 'vitest'
import { ADULT_AGE, cookResult } from './config'
import {
  applyOffline, attemptTrick, crowding, eat, emotionOf, growth, isAdult, overcrowd, tickNeeds, trickBlocker, trickChance,
} from './sim'
import { fromV1, makePet, migrate, newGame, type Save } from './state'

const make = () => newGame('hamster', 'Тест', () => 0.5)
const ctx = { fear: 0, asleep: false, petted: false }
const parts = (s: Save) => ({ p: s.pets[0], c: s.cages[0] })

describe('потреби', () => {
  it('з часом тваринка голодніє та хоче пити', () => {
    const { p, c } = parts(make())
    tickNeeds(p, c, 120, false)
    expect(p.stats.satiety).toBeLessThan(55)
    expect(p.stats.hydration).toBeLessThan(70)
  })

  it('сон відновлює енергію', () => {
    const { p, c } = parts(make())
    p.stats.energy = 10
    tickNeeds(p, c, 60, true)
    expect(p.stats.energy).toBeGreaterThan(10)
  })

  it('голод шкодить здоров’ю, але не нижче 5', () => {
    const { p, c } = parts(make())
    p.stats.satiety = 0
    tickNeeds(p, c, 100000, false)
    expect(p.stats.health).toBe(5)
  })

  it('у тісноті веселощі тануть швидше', () => {
    const a = make(), b = make()
    tickNeeds(a.pets[0], a.cages[0], 100, false, 0)
    tickNeeds(b.pets[0], b.cages[0], 100, false, 1)
    expect(b.pets[0].stats.fun).toBeLessThan(a.pets[0].stats.fun)
  })

  it('вагітна їсть більше', () => {
    const a = make(), b = make()
    b.pets[0].pregnancy = { t: 0, dur: 480, father: 99 }
    tickNeeds(a.pets[0], a.cages[0], 100, false)
    tickNeeds(b.pets[0], b.cages[0], 100, false)
    expect(b.pets[0].stats.satiety).toBeLessThan(a.pets[0].stats.satiety)
    expect(b.pets[0].pregnancy!.t).toBe(100)
  })
})

describe('ріст і тіснота', () => {
  it('малюк дорослішає з часом', () => {
    const s = make()
    const baby = makePet(s, 'hamster', 'Малюк', () => 0.3, { age: 0 })
    expect(isAdult(baby)).toBe(false)
    tickNeeds(baby, s.cages[0], ADULT_AGE / 2, false)
    expect(growth(baby)).toBeCloseTo(0.5)
    tickNeeds(baby, s.cages[0], ADULT_AGE, false)
    expect(isAdult(baby)).toBe(true)
  })

  it('свинка займає більше місця, малюк — менше; розширення дає місце', () => {
    const s = make()
    const c = s.cages[0]
    s.pets.push(makePet(s, 'guinea', 'Свинка', () => 0.3, { cage: c.id }))
    expect(crowding(s, c)).toBeCloseTo(2.5 / 2)
    expect(overcrowd(s, c)).toBeCloseTo(0.25)
    s.pets.push(makePet(s, 'hamster', 'Малюк', () => 0.3, { cage: c.id, age: 0 }))
    expect(crowding(s, c)).toBeCloseTo(3 / 2)
    c.size = 1
    expect(overcrowd(s, c)).toBe(0)
  })
})

describe('їжа', () => {
  it('улюблена їжа відкривається один раз', () => {
    const { p } = parts(make())
    expect(eat(p, p.fav)).toBe('fav')
    expect(eat(p, p.fav)).toBeNull()
  })

  it('ненависна їжа зменшує веселощі', () => {
    const { p } = parts(make())
    expect(p.hated).not.toBe(p.fav)
    eat(p, p.hated)
    expect(p.stats.fun).toBeLessThan(55)
  })
})

describe('готування', () => {
  it('рецепт не залежить від порядку', () => {
    expect(cookResult('carrot', 'cucumber')).toBe('salad')
    expect(cookResult('cucumber', 'carrot')).toBe('salad')
  })

  it('невідоме поєднання дає кашу', () => {
    expect(cookResult('hay', 'seeds')).toBe('mush')
  })
})

describe('офлайн', () => {
  it('обмежений 12 годинами', () => {
    const a = make()
    const b = make()
    applyOffline(a, 12 * 3600, () => 0.5)
    applyOffline(b, 30 * 24 * 3600, () => 0.5)
    expect(b.pets[0].stats).toEqual(a.pets[0].stats)
  })

  it('здоров’я не падає нижче 35, довіра не змінюється', () => {
    const s = make()
    s.pets[0].stats.satiety = 0
    s.pets[0].stats.hydration = 0
    applyOffline(s, 12 * 3600)
    expect(s.pets[0].stats.health).toBeGreaterThanOrEqual(35)
    expect(s.pets[0].stats.trust).toBe(30)
  })

  it('за ніч з’являються какульки', () => {
    const s = make()
    applyOffline(s, 8 * 3600)
    expect(s.cages[0].poops.length).toBeGreaterThan(0)
  })

  it('пологи не стаються без гравця, але й прогрес не відкочується', () => {
    const s = make()
    s.pets[0].pregnancy = { t: 0, dur: 30, father: 9 }
    applyOffline(s, 12 * 3600)
    expect(s.pets[0].pregnancy!.t).toBe(25)
    s.pets[0].pregnancy!.t = 29.5
    applyOffline(s, 60)
    expect(s.pets[0].pregnancy!.t).toBe(29.5)
  })
})

describe('емоції', () => {
  it('хвороба важливіша за переляк', () => {
    const { p, c } = parts(make())
    p.stats.health = 20
    expect(emotionOf(p, c, { ...ctx, fear: 100 })).toBe('sick')
  })

  it('переляк важливіший за сон', () => {
    const { p, c } = parts(make())
    expect(emotionOf(p, c, { ...ctx, fear: 80, asleep: true })).toBe('scared')
  })

  it('у тісноті тваринка це показує', () => {
    const { p, c } = parts(make())
    expect(emotionOf(p, c, { ...ctx, crowd: 0.5 })).toBe('cramped')
  })
})

describe('трюки', () => {
  it('успіх дає монети і прогрес, провал — лише трохи прогресу', () => {
    const s = make()
    const p = s.pets[0]
    expect(attemptTrick(s, p, 'stand', 0)).toBe(true)
    expect(p.tricks.stand).toBe(9)
    expect(s.coins).toBe(104)
    expect(attemptTrick(s, p, 'stand', 0.999)).toBe(false)
    expect(p.tricks.stand).toBe(13)
    expect(s.coins).toBe(104)
  })

  it('з досвідом виходить частіше', () => {
    const { p } = parts(make())
    const before = trickChance(p, 'jump')
    p.tricks.jump = 100
    expect(trickChance(p, 'jump')).toBeGreaterThan(before)
  })

  it('дика тваринка і малюк трюків не роблять', () => {
    const s = make()
    s.pets[0].stats.trust = 10
    expect(trickBlocker(s.pets[0])).not.toBeNull()
    const baby = makePet(s, 'hamster', 'М', () => 0.3, { age: 0 })
    baby.stats.trust = 90
    expect(trickBlocker(baby)).toMatch(/Малюк/)
  })
})

describe('міграція', () => {
  it('збереження v1 стає кліткою й тваринкою, нічого не губиться', () => {
    const v1 = {
      v: 1, species: 'guinea', name: 'Стара', seed: 777,
      traits: { bravery: 50, curiosity: 50, gluttony: 50, playfulness: 50, affection: 50 },
      fav: 'carrot', hated: 'hay', discovered: { fav: true, hated: false, recipes: ['salad'] },
      stats: { satiety: 40, hydration: 50, energy: 60, fun: 70, health: 80, trust: 66, bowel: 10 },
      dirt: 12, water: 55, hay: 44, coins: 321, inventory: { apple: 3 }, owned: ['house', 'hayrack'],
      poops: [{ x: 1, z: 1 }], lastSeen: 1, tricks: { stand: 20, spin: 0, jump: 0 },
    }
    const s = migrate(v1 as unknown as Save)
    expect(s.v).toBe(2)
    expect(s.coins).toBe(321)
    expect(s.recipes).toEqual(['salad'])
    expect(s.cages).toHaveLength(1)
    expect(s.cages[0]).toMatchObject({ dirt: 12, water: 55, hay: 44, owned: ['house', 'hayrack'], poops: [{ x: 1, z: 1 }] })
    const p = s.pets[0]
    expect(p).toMatchObject({ name: 'Стара', species: 'guinea', seed: 777, cage: s.cages[0].id, pregnancy: null })
    expect(p.stats.fur).toBe(90)
    expect(p.stats.trust).toBe(66)
    expect(p.tricks.stand).toBe(20)
    expect(isAdult(p)).toBe(true)
    expect(s.selected).toBe(p.id)
    // той самий seed — та сама стать і вигляд
    expect(fromV1(v1 as never).pets[0].sex).toBe(p.sex)
    expect(s.nextId).toBeGreaterThan(Math.max(p.id, s.cages[0].id))
  })
})
