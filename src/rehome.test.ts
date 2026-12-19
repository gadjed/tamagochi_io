import { describe, expect, it } from 'vitest'
import { makeCat } from './cats'
import { seeded } from './look'
import { CARD_EVERY, CARD_FIRST, CARD_MAX, cardText, catTraits, dueCards, FAMILIES, fit, offers, rehomeBlocker, sendOff } from './rehome'
import { conceive, relKey } from './social'
import { makePet, newGame } from './state'

const NOW = 1_700_000_000_000

describe('нова родина', () => {
  it('ласкавій тваринці найкраще пасує бабуся, грайливій — родина з дітьми, полохливій — тихий дім', () => {
    const base = { bravery: 50, curiosity: 50, gluttony: 50, playfulness: 50, affection: 50 }
    const best = (t: typeof base) => [...FAMILIES].sort((a, b) => fit(b, t) - fit(a, t))[0].id
    expect(best({ ...base, affection: 95, playfulness: 20 })).toBe('granny')
    expect(best({ ...base, playfulness: 95, bravery: 80 })).toBe('kids')
    expect(best({ ...base, bravery: 5 })).toBe('quiet')
  })

  it('три анкети, і серед них — найкраща', () => {
    const t = { bravery: 50, curiosity: 50, gluttony: 95, playfulness: 50, affection: 50 }
    const o = offers(t, seeded(3))
    expect(o.length).toBe(3)
    expect(new Set(o.map((x) => x.family.id)).size).toBe(3)
    expect(o.some((x) => x.family.id === 'cook')).toBe(true)
    expect(catTraits(makeCat(1, seeded(1), 'f', { age: 0 })).playfulness).toBe(85)
  })

  it('не можна: єдину тваринку, малюка, вагітну, на вигулі, маму з малими', () => {
    const s = newGame('hamster', 'А', seeded(1), undefined, 'f')
    const a = s.pets[0]
    expect(rehomeBlocker(s, { kind: 'pet', pet: a })).toMatch(/єдина/)
    const b = makePet(s, 'hamster', 'Б', seeded(2), { sex: 'm', cage: a.cage })
    s.pets.push(b)
    expect(rehomeBlocker(s, { kind: 'pet', pet: a })).toBeNull()
    conceive(a, b)
    expect(rehomeBlocker(s, { kind: 'pet', pet: a })).toMatch(/малюків/)
    a.pregnancy = null
    b.roam = true
    expect(rehomeBlocker(s, { kind: 'pet', pet: b })).toMatch(/вигулу/)
    const baby = makePet(s, 'hamster', 'В', seeded(3), { age: 0, cage: a.cage })
    baby.parents = [a.id, b.id]
    s.pets.push(baby)
    expect(rehomeBlocker(s, { kind: 'pet', pet: baby })).toMatch(/малюк/)
    expect(rehomeBlocker(s, { kind: 'pet', pet: a })).toMatch(/годує/)
  })

  it('поїхала — зникає з дому й стосунків, а листівки приходять із часом, не більше 4', () => {
    const s = newGame('hamster', 'А', seeded(1), undefined, 'f')
    const a = s.pets[0]
    const b = makePet(s, 'hamster', 'Б', seeded(2), { sex: 'm', cage: a.cage })
    s.pets.push(b)
    s.relations[relKey(a.id, b.id)] = 40
    s.selected = b.id
    sendOff(s, { kind: 'pet', pet: b }, FAMILIES[0], NOW)
    expect(s.pets.map((p) => p.id)).toEqual([a.id])
    expect(s.relations).toEqual({})
    expect(s.selected).toBe(a.id)
    expect(dueCards(s, NOW + CARD_FIRST - 1)).toEqual([])
    const first = dueCards(s, NOW + CARD_FIRST)
    expect(first.length).toBe(1)
    expect(cardText(first[0].r, first[0].joy)).toContain('Б')
    expect(dueCards(s, NOW + CARD_FIRST + 100 * CARD_EVERY).length).toBe(CARD_MAX - 1)
    expect(s.rehomed![0].cards.length).toBe(CARD_MAX)
  })

  it('котик теж може поїхати в нову родину', () => {
    const s = newGame('hamster', 'А', seeded(1), undefined, 'f')
    const c = makeCat(s.nextId++, seeded(1), 'f')
    s.cats.push(c)
    expect(rehomeBlocker(s, { kind: 'cat', cat: c })).toBeNull()
    sendOff(s, { kind: 'cat', cat: c }, FAMILIES[2], NOW)
    expect(s.cats).toEqual([])
    expect(s.rehomed![0].kind).toBe('cat')
  })
})
