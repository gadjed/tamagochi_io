import { describe, expect, it } from 'vitest'
import { describeLook, jitter, rollLook, seeded } from './look'
import { migrate, newGame, type Save } from './state'

describe('вигляд', () => {
  it('те саме зерно — та сама тваринка', () => {
    expect(rollLook('guinea', seeded(42))).toEqual(rollLook('guinea', seeded(42)))
  })

  it('різні зерна дають різноманіття окрасів і шерсті', () => {
    const looks = Array.from({ length: 200 }, (_, i) => rollLook(i % 2 ? 'guinea' : 'hamster', seeded(i)))
    expect(new Set(looks.map((l) => l.pattern)).size).toBeGreaterThanOrEqual(8)
    expect(new Set(looks.map((l) => l.hair)).size).toBe(3)
    expect(new Set(looks.map((l) => l.main)).size).toBeGreaterThan(150)
  })

  it('видоспецифічне: хом\u2019яку не випадає голландський окрас і розетки', () => {
    for (let i = 0; i < 300; i++) {
      const l = rollLook('hamster', seeded(i))
      expect(['dutch', 'tort', 'tricolor', 'himalayan']).not.toContain(l.pattern)
      expect(l.hair).not.toBe('rosette')
    }
  })

  it('гімалайські завжди з червоними очима', () => {
    for (let i = 0; i < 300; i++) {
      const l = rollLook('guinea', seeded(i))
      if (l.pattern === 'himalayan') expect(l.eye).toBe('red')
    }
  })

  it('пропорції в розумних межах', () => {
    for (let i = 0; i < 100; i++) {
      const l = rollLook('hamster', seeded(i))
      for (const k of ['size', 'chub', 'ears', 'eyeSize', 'whiskers'] as const) {
        expect(l[k]).toBeGreaterThan(0.75)
        expect(l[k]).toBeLessThan(1.3)
      }
    }
  })

  it('відхилення кольору не виходить за 0…255', () => {
    const r = seeded(1)
    for (let i = 0; i < 100; i++) {
      for (const c of [0xffffff, 0x000000, 0xfbf7f1]) {
        const j = jitter(c, r, 0.2)
        expect(j).toBeGreaterThanOrEqual(0)
        expect(j).toBeLessThanOrEqual(0xffffff)
      }
    }
  })

  it('опис читається українською', () => {
    expect(describeLook(rollLook('guinea', seeded(3)))).toMatch(/шерсть .* · очі /)
  })

  it('старе збереження отримує сталий вигляд із seed', () => {
    const s = newGame('guinea', 'Т', () => 0.3)
    const old = JSON.parse(JSON.stringify(s)) as Save
    delete (old.pets[0] as Partial<Save['pets'][0]>).look
    const a = migrate(JSON.parse(JSON.stringify(old)) as Save)
    const b = migrate(JSON.parse(JSON.stringify(old)) as Save)
    expect(a.pets[0].look).toEqual(b.pets[0].look)
  })
})
