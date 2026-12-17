import { describe, expect, it } from 'vitest'
import { cookResult } from './config'
import { applyOffline, attemptTrick, eat, emotionOf, tickNeeds, trickBlocker, trickChance } from './sim'
import { migrate, newGame, type Save } from './state'

const make = () => newGame('hamster', 'Тест', () => 0.5)
const ctx = { fear: 0, asleep: false, petted: false }

describe('потреби', () => {
  it('з часом тваринка голодніє та хоче пити', () => {
    const s = make()
    tickNeeds(s, 120, false)
    expect(s.stats.satiety).toBeLessThan(55)
    expect(s.stats.hydration).toBeLessThan(70)
  })

  it('сон відновлює енергію', () => {
    const s = make()
    s.stats.energy = 10
    tickNeeds(s, 60, true)
    expect(s.stats.energy).toBeGreaterThan(10)
  })

  it('голод шкодить здоров’ю, але не нижче 5', () => {
    const s = make()
    s.stats.satiety = 0
    tickNeeds(s, 100000, false)
    expect(s.stats.health).toBe(5)
  })
})

describe('їжа', () => {
  it('улюблена їжа відкривається один раз', () => {
    const s = make()
    expect(eat(s, s.fav)).toBe('fav')
    expect(eat(s, s.fav)).toBeNull()
  })

  it('ненависна їжа зменшує веселощі', () => {
    const s = make()
    expect(s.hated).not.toBe(s.fav)
    eat(s, s.hated)
    expect(s.stats.fun).toBeLessThan(55)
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
    expect(b.stats).toEqual(a.stats)
  })

  it('здоров’я не падає нижче 35, довіра не змінюється', () => {
    const s = make()
    s.stats.satiety = 0
    s.stats.hydration = 0
    applyOffline(s, 12 * 3600)
    expect(s.stats.health).toBeGreaterThanOrEqual(35)
    expect(s.stats.trust).toBe(30)
  })

  it('за ніч з’являються какульки', () => {
    const s = make()
    applyOffline(s, 8 * 3600)
    expect(s.poops.length).toBeGreaterThan(0)
  })
})

describe('емоції', () => {
  it('хвороба важливіша за переляк', () => {
    const s = make()
    s.stats.health = 20
    expect(emotionOf(s, { ...ctx, fear: 100 })).toBe('sick')
  })

  it('переляк важливіший за сон', () => {
    expect(emotionOf(make(), { ...ctx, fear: 80, asleep: true })).toBe('scared')
  })
})

describe('трюки', () => {
  it('успіх дає монети і прогрес, провал — лише трохи прогресу', () => {
    const s = make()
    expect(attemptTrick(s, 'stand', 0)).toBe(true)
    expect(s.tricks.stand).toBe(9)
    expect(s.coins).toBe(104)
    expect(attemptTrick(s, 'stand', 0.999)).toBe(false)
    expect(s.tricks.stand).toBe(13)
    expect(s.coins).toBe(104)
  })

  it('з досвідом виходить частіше', () => {
    const s = make()
    const before = trickChance(s, 'jump')
    s.tricks.jump = 100
    expect(trickChance(s, 'jump')).toBeGreaterThan(before)
  })

  it('дика тваринка трюків не робить', () => {
    const s = make()
    s.stats.trust = 10
    expect(trickBlocker(s)).not.toBeNull()
  })
})

describe('міграція', () => {
  it('збереження v0.1 отримує шерсть і трюки, решта не змінюється', () => {
    const s = make()
    const old = JSON.parse(JSON.stringify(s)) as Omit<Partial<Save>, 'stats'> & { stats: Partial<Save['stats']> }
    delete old.tricks
    delete old.stats.fur
    const m = migrate(old as Save)
    expect(m.stats.fur).toBe(90)
    expect(m.tricks).toEqual({ stand: 0, spin: 0, jump: 0 })
    expect(m.name).toBe(s.name)
  })
})
