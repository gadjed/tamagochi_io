import { describe, expect, it } from 'vitest'
import {
  catCrowding, catSpace, FERTILE_UNTIL, fedLitter, fertility, fixBlocker, homeBlock, leftText, litterFit, PILL_MS,
  pillLeft, takePill,
} from './breeding'
import { canCourt, canMate, catHomeBlocker, catLife, conceiveCat, isKitten, makeCat } from './cats'
import { seeded } from './look'
import { bioBlocker, conceive, giveBirth, homeBlocker, MATE_REL, mateBlocker, meet, relKey } from './social'
import { makePet, newGame, type Pet, type Sex } from './state'

function pair(species: Pet['species'] = 'hamster', sexA: Sex = 'f') {
  const s = newGame(species, 'А', seeded(5), undefined, sexA)
  const a = s.pets[0]
  const b = makePet(s, species, 'Б', seeded(6), { sex: sexA === 'f' ? 'm' : 'f', cage: a.cage })
  s.pets.push(b)
  for (const p of [a, b]) p.stats.health = 100
  s.relations[relKey(a.id, b.id)] = MATE_REL + 10
  return { s, a, b }
}

const NOW = 1_700_000_000_000

describe('плідність і тіснота', () => {
  it('до повної клітки — повна, далі згасає й зникає', () => {
    expect(fertility(0.5)).toBe(1)
    expect(fertility(1)).toBe(1)
    expect(fertility((1 + FERTILE_UNTIL) / 2)).toBeCloseTo(0.5)
    expect(fertility(FERTILE_UNTIL)).toBe(0)
    expect(fertility(3)).toBe(0)
  })

  it('приплід — скільки вміститься, але хоч один', () => {
    expect(litterFit(4, 2, 2, 0.5)).toBe(3)
    expect(litterFit(2, 2, 2, 0.5)).toBe(2)
    expect(litterFit(4, 10, 2, 0.5)).toBe(1)
    expect(fedLitter(3, 30)).toBe(2)
    expect(fedLitter(1, 10)).toBe(1)
    expect(fedLitter(3, 80)).toBe(3)
  })

  it('пара хом’яків у тісній клітці не заводить малюків — пояснюємо чому', () => {
    const { s, a, b } = pair()
    expect(mateBlocker(s, a, b, NOW)).toBeNull()
    for (let i = 0; i < 2; i++) s.pets.push(makePet(s, 'hamster', 'Т' + i, seeded(10 + i), { cage: a.cage }))
    expect(bioBlocker(s, a, b)).toBeNull()
    expect(homeBlocker(s, a, b, NOW)).toMatch(/тісно/)
    expect(meet(s, a, b, 0, () => 0)).not.toBe('mate')
    // розширили клітку — знову можна
    s.cages[0].size = 2
    expect(mateBlocker(s, a, b, NOW)).toBeNull()
  })

  it('після пологів тіснота не перевищує межі, а вагітність не зникає навіть при ліміті', () => {
    const { s, a, b } = pair()
    conceive(a, b)
    const born = giveBirth(s, a, () => 0.999)
    // клітка на 2 місця, дорослих 2, малюк — пів місця: вміщається 3 до межі 1.75
    expect(born.length).toBe(3)
    for (let i = 0; i < 20; i++) s.pets.push(makePet(s, 'hamster', 'Т' + i, seeded(20 + i), { cage: a.cage }))
    a.rest = 0
    conceive(a, b)
    expect(giveBirth(s, a).length).toBe(1)
  })
})

describe('стерилізація', () => {
  it('стерилізовані не заводять малюків і сваряться рідше', () => {
    const { s, a, b } = pair()
    b.fixed = true
    expect(bioBlocker(s, a, b)).toBe('стерилізовані')
    expect(homeBlocker(s, a, b, NOW)).toBeNull()
    s.relations[relKey(a.id, b.id)] = -50
    // шанс сварки 0.55 → 0.275: 0.4 вже не сварка
    expect(meet(s, a, b, 0, () => 0.4)).not.toBe('spar')
  })

  it('вагітну не стерилізують', () => {
    const { a, b } = pair()
    expect(fixBlocker(a)).toBeNull()
    conceive(a, b)
    expect(fixBlocker(a)).toMatch(/вагітна/)
    b.fixed = true
    expect(fixBlocker(b)).toMatch(/вже/)
  })

  it('стерилізований котик не залицяється', () => {
    const tom = makeCat(1, seeded(1), 'm'), queen = makeCat(2, seeded(2), 'f')
    expect(canCourt(tom, queen)).toBe(true)
    tom.fixed = true
    expect(canCourt(tom, queen)).toBe(false)
  })
})

describe('таблетки й налаштування', () => {
  it('таблетки діють дві доби, ще курс — додає', () => {
    const { s, a, b } = pair()
    takePill(s, NOW)
    expect(pillLeft(s, NOW)).toBe(PILL_MS)
    expect(homeBlocker(s, a, b, NOW)).toMatch(/таблетки/)
    // meet дивиться на справжній годинник
    const saved = s.pill
    takePill(s)
    expect(meet(s, a, b, 0, () => 0)).not.toBe('mate')
    s.pill = saved
    takePill(s, NOW + 3600_000)
    expect(pillLeft(s, NOW)).toBe(2 * PILL_MS)
    expect(homeBlock(s, NOW + 2 * PILL_MS + 1)).toBeNull()
    expect(leftText(PILL_MS)).toBe('2 д')
    expect(leftText(5 * 3600_000 + 10 * 60_000)).toBe('5 год 10 хв')
  })

  it('вимкнені в налаштуваннях малюки — ні в тваринок, ні в котиків', () => {
    const { s, a, b } = pair()
    s.settings = { noBreed: true }
    expect(homeBlocker(s, a, b, NOW)).toMatch(/налаштуван/)
    expect(meet(s, a, b, 0, () => 0)).not.toBe('mate')
    const tom = makeCat(s.nextId++, seeded(1), 'm'), queen = makeCat(s.nextId++, seeded(2), 'f')
    s.cats.push(tom, queen)
    expect(canCourt(tom, queen)).toBe(true)
    expect(canMate(s, tom, queen, NOW)).toBe(false)
    expect(catHomeBlocker(s, NOW)).toMatch(/налаштуван/)
    // уже вагітна — народить
    conceiveCat(queen, tom)
    expect(catLife(s, 1000).flatMap((x) => x.kittens).length).toBeGreaterThan(0)
  })
})

describe('місце для котиків', () => {
  it('кожна лежанка — ще одне місце; у тісноті кошенят не буде', () => {
    const s = newGame('hamster', 'Х', seeded(1))
    expect(catSpace(s)).toBe(2)
    s.cats.push(makeCat(s.nextId++, seeded(1), 'm'), makeCat(s.nextId++, seeded(2), 'f'))
    expect(catCrowding(s, isKitten)).toBe(1)
    expect(catHomeBlocker(s, NOW)).toBeNull()
    s.cats.push(makeCat(s.nextId++, seeded(3), 'm'), makeCat(s.nextId++, seeded(4), 'f'))
    expect(catHomeBlocker(s, NOW)).toMatch(/тісно/)
    s.decor = [{ id: 1, kind: 'catbed', x: 0, z: 0, lvl: 0 }, { id: 2, kind: 'catbed', x: 5, z: 0, lvl: 0 }]
    expect(catSpace(s)).toBe(4)
    expect(catHomeBlocker(s, NOW)).toBeNull()
  })
})

describe('фідбек 0.12.11: котики плодилися забагато', () => {
  it('поки кошенята малі, мама нових не заводить', () => {
    const s = newGame('hamster', 'Х', seeded(1))
    s.decor = [1, 2, 3].map((id) => ({ id, kind: 'catbed' as const, x: id * 5, z: 0, lvl: 0 }))
    const tom = makeCat(s.nextId++, seeded(1), 'm'), queen = makeCat(s.nextId++, seeded(2), 'f')
    s.cats.push(tom, queen)
    expect(canMate(s, tom, queen, NOW)).toBe(true)
    s.cats.push(makeCat(s.nextId++, seeded(3), 'f', { age: 0, mom: queen.id }))
    expect(catHomeBlocker(s, NOW, queen)).toMatch(/няньчить/)
    expect(canMate(s, tom, queen, NOW)).toBe(false)
  })
})
