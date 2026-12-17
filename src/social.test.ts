import { describe, expect, it } from 'vitest'
import { ADULT_AGE, MAX_PETS, PREGNANCY } from './config'
import { seeded } from './look'
import {
  addRel, compat, crowdDrift, dueNow, getRel, giveBirth, inheritLook, isFamily, MATE_REL, mateBlocker, meet, relKey,
} from './social'
import { makePet, newGame, type Pet, type Save, type Sex } from './state'

function setup(sexA: Sex = 'f', sexB: Sex = 'm', species: Pet['species'] = 'hamster') {
  const s = newGame(species, 'А', seeded(5), undefined, sexA)
  const a = s.pets[0]
  const b = makePet(s, species, 'Б', seeded(6), { sex: sexB, cage: a.cage })
  s.pets.push(b)
  for (const p of [a, b]) p.stats.health = 100
  return { s, a, b }
}

const always = () => 0
const never = () => 0.999

describe('стосунки', () => {
  it('ключ пари не залежить від порядку', () => {
    expect(relKey(3, 7)).toBe(relKey(7, 3))
  })

  it('перше знайомство зважає на сумісність характерів', () => {
    const { s, a, b } = setup()
    expect(getRel(s, a, b)).toBe(Math.round(compat(a, b) * 0.4))
  })

  it('схожі ласкаві тваринки сумісніші за полохливого й безстрашного', () => {
    const { a, b } = setup()
    a.traits = { bravery: 70, curiosity: 50, gluttony: 50, playfulness: 60, affection: 90 }
    b.traits = { ...a.traits }
    const good = compat(a, b)
    b.traits = { bravery: 10, curiosity: 50, gluttony: 50, playfulness: 5, affection: 10 }
    expect(compat(a, b)).toBeLessThan(good - 30)
  })

  it('стосунки обмежені −100…100', () => {
    const { s, a, b } = setup()
    expect(addRel(s, a, b, 500)).toBe(100)
    expect(addRel(s, a, b, -500)).toBe(-100)
  })

  it('у тісноті стосунки гіршають, у просторі — ні', () => {
    const { s, a, b } = setup()
    s.relations[relKey(a.id, b.id)] = 10
    crowdDrift(s, [a, b], 0, 100)
    expect(getRel(s, a, b)).toBe(10)
    crowdDrift(s, [a, b], 1, 100)
    expect(getRel(s, a, b)).toBeLessThan(10)
  })
})

describe('зустрічі', () => {
  it('ті, хто не ладнає, влаштовують спаринг', () => {
    const { s, a, b } = setup('m', 'm')
    s.relations[relKey(a.id, b.id)] = -60
    const fun = a.stats.fun
    expect(meet(s, a, b, 0, always)).toBe('spar')
    expect(getRel(s, a, b)).toBe(-62)
    expect(a.stats.fun).toBe(fun - 6)
  })

  it('друзі обіймаються і зближуються', () => {
    const { s, a, b } = setup('f', 'f')
    s.relations[relKey(a.id, b.id)] = 40
    expect(meet(s, a, b, 0, always)).toBe('cuddle')
    expect(getRel(s, a, b)).toBe(44)
  })

  it('нейтральні обнюхуються, і стосунки тягнуться до сумісності', () => {
    const { s, a, b } = setup('f', 'f')
    s.relations[relKey(a.id, b.id)] = 0
    expect(meet(s, a, b, 0, never)).toBe('sniff')
    const c = compat(a, b)
    expect(Math.sign(getRel(s, a, b) - 1.5)).toBe(Math.sign(c) || 1)
  })

  it('закохана пара різної статі заводить малюків', () => {
    const { s, a, b } = setup('f', 'm')
    s.relations[relKey(a.id, b.id)] = MATE_REL + 5
    expect(mateBlocker(s, a, b)).toBeNull()
    expect(meet(s, a, b, 0, always)).toBe('mate')
    expect(a.pregnancy).toMatchObject({ t: 0, dur: PREGNANCY.hamster.dur, father: b.id })
    expect(b.pregnancy).toBeNull()
    expect(mateBlocker(s, a, b)).toBe('вже вагітна')
  })

  it('не можна: одна стать, різні види, малі, родичі, мало симпатії', () => {
    const r = (s: Save, a: Pet, b: Pet) => { s.relations[relKey(a.id, b.id)] = 90; return mateBlocker(s, a, b) }
    let t = setup('f', 'f')
    expect(r(t.s, t.a, t.b)).toBe('одна стать')
    t = setup('f', 'm')
    t.b.species = 'guinea'
    expect(r(t.s, t.a, t.b)).toBe('різні види')
    t = setup('f', 'm')
    t.b.age = ADULT_AGE / 2
    expect(r(t.s, t.a, t.b)).toBe('ще малі')
    t = setup('f', 'm')
    t.b.parents = [t.a.id, 99]
    expect(isFamily(t.a, t.b)).toBe(true)
    expect(r(t.s, t.a, t.b)).toBe('родичі')
    t = setup('f', 'm')
    t.s.relations[relKey(t.a.id, t.b.id)] = 20
    expect(mateBlocker(t.s, t.a, t.b)).toBe('замало симпатії')
  })
})

describe('пологи', () => {
  it('малюки з’являються в клітці мами, схожі на батьків', () => {
    const { s, a, b } = setup('f', 'm')
    a.pregnancy = { t: PREGNANCY.hamster.dur, dur: PREGNANCY.hamster.dur, father: b.id }
    expect(dueNow(a)).toBe(true)
    const babies = giveBirth(s, a, seeded(11))
    const [lo, hi] = PREGNANCY.hamster.litter
    expect(babies.length).toBeGreaterThanOrEqual(lo)
    expect(babies.length).toBeLessThanOrEqual(hi)
    for (const k of babies) {
      expect(k).toMatchObject({ species: 'hamster', cage: a.cage, age: 0, parents: [a.id, b.id] })
      expect([a.look.pattern, b.look.pattern, ...['self', 'agouti', 'banded', 'spot', 'roan']]).toContain(k.look.pattern)
      expect(getRel(s, a, k)).toBe(70)
    }
    expect(new Set(s.pets.map((p) => p.name)).size).toBe(s.pets.length)
    expect(a.pregnancy).toBeNull()
    expect(a.rest).toBeGreaterThan(0)
    expect(mateBlocker(s, a, b)).toBe('мама відпочиває після пологів')
  })

  it('не більше ліміту тваринок', () => {
    const { s, a, b } = setup('f', 'm')
    while (s.pets.length < MAX_PETS - 1) s.pets.push(makePet(s, 'hamster', `x${s.pets.length}`, seeded(s.pets.length)))
    a.pregnancy = { t: 999, dur: 1, father: b.id }
    expect(giveBirth(s, a, seeded(1)).length).toBeLessThanOrEqual(1)
    expect(s.pets.length).toBeLessThanOrEqual(MAX_PETS)
  })

  it('спадковість: шерсть і окрас від батьків, пропорції — між ними', () => {
    const { a, b } = setup('f', 'm', 'guinea')
    a.look.hair = 'rosette'
    b.look.hair = 'rosette'
    a.look.size = 0.92
    b.look.size = 1.08
    let rosettes = 0
    for (let i = 0; i < 100; i++) {
      const l = inheritLook(a.look, b.look, 'guinea', seeded(i))
      if (l.hair === 'rosette') rosettes++
      expect(l.size).toBeGreaterThan(0.9)
      expect(l.size).toBeLessThan(1.1)
    }
    expect(rosettes).toBeGreaterThan(80)
  })
})
