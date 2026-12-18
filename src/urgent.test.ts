import { describe, expect, it } from 'vitest'
import { activeUrgent, checkUrgent } from './goals'
import { seeded } from './look'
import { makeCat } from './cats'
import { newGame } from './state'

describe('термінові завдання', () => {
  it('пуста миска котів з’являється один раз і зникає після наливання', () => {
    const s = newGame('hamster', 'Х', seeded(1), undefined, 'f')
    s.cats.push(makeCat(s.nextId++, seeded(4), 'm'))
    s.catBowls.water = 0
    const first = checkUrgent(s)
    expect(first.some((n) => n.type === 'urgentNew' && n.text.includes('воду котикам'))).toBe(true)
    // повторний виклик не повторює попередження
    expect(checkUrgent(s).filter((n) => n.type === 'urgentNew')).toHaveLength(0)
    expect(activeUrgent(s).map((u) => u.id)).toContain('cat-water')
    // між порогами (10…60) термінове висить — без миготіння
    s.catBowls.water = 30
    checkUrgent(s)
    expect(activeUrgent(s).map((u) => u.id)).toContain('cat-water')
    // налили: нагорода один раз
    const coins = s.coins
    s.catBowls.water = 80
    const done = checkUrgent(s)
    expect(done.some((n) => n.type === 'urgentDone')).toBe(true)
    expect(s.coins).toBeGreaterThan(coins)
    expect(activeUrgent(s).map((u) => u.id)).not.toContain('cat-water')
    const again = s.coins
    checkUrgent(s)
    expect(s.coins).toBe(again)
  })

  it('миски котів не рахуються, коли котів нема', () => {
    const s = newGame('hamster', 'Х', seeded(2), undefined, 'f')
    s.cats = []
    s.catBowls.water = 0
    checkUrgent(s)
    expect(activeUrgent(s).map((u) => u.id)).not.toContain('cat-water')
  })

  it('сумна тваринка і брудна клітка — теж термінові', () => {
    const s = newGame('hamster', 'Х', seeded(3), undefined, 'f')
    const pet = s.pets[0]
    pet.stats.fun = 5
    s.cages[0].dirt = 90
    checkUrgent(s)
    const ids = activeUrgent(s).map((u) => u.id)
    expect(ids).toContain(`sad:${pet.id}`)
    expect(ids).toContain(`dirty:${s.cages[0].id}`)
    pet.stats.fun = 80
    s.cages[0].dirt = 10
    checkUrgent(s)
    expect(activeUrgent(s).map((u) => u.id)).not.toContain(`sad:${pet.id}`)
  })
})
