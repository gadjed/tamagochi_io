// Витівки: тваринки й котики чухаються, витягуються, лежать на боці, перекидаються, стрибають,
// вилизують зад (з цензурою) і одне одного. Перевіряємо правила, а не точні пози (їх видно лише в грі).
import { describe, expect, it } from 'vitest'
import { Brain, DIG_REACH, antics, pushApart, separatePair, zoneOf, type FoodDrop, type HandInfo } from './brain'
import { CatBrain } from './cat'
import { Apartment } from './scene/apartment'
import { CageView } from './scene/cageView'
import { seeded } from './look'
import { meet, relKey, type Meeting } from './social'
import { makeCat } from './cats'
import { makePet, newGame, type Save } from './state'
import { overcrowd } from './sim'
import { isBird, SPECIES, type Species } from './config'

const idle: HandInfo = {
  x: 1e4, z: 1e4, speed: 0, inside: false, tool: 'hand', food: null, pressed: false, overPet: false, grab: false,
}

/** тваринки клітки з мозком, як у симуляції ШІ */
function petBrains(s: Save, view: CageView, onDig: (b: Brain, x: number, z: number, dt: number) => void = () => {}) {
  const foods: FoodDrop[] = []
  const brains: Brain[] = []
  const hooks = {
    ate() {}, poop() {}, say() {}, takeFood() {}, parted() {}, dig: onDig,
    meet: (a: Brain, b: Brain): Meeting => meet(s, a.p, b.p, overcrowd(s, view.cage)),
  }
  for (const p of s.pets) {
    brains.push(new Brain(p, {
      view, foods, ballPos: null,
      mates: () => brains.filter((b) => b.p !== p),
      crowd: () => overcrowd(s, view.cage),
    }, hooks))
  }
  return brains
}

describe('витівки за видом', () => {
  it('кувырки — лише хом’яки й шиншили, стрибки — лише свинки й кролики', () => {
    expect(antics('hamster')).toContain('somersault')
    expect(antics('chinchilla')).toContain('somersault')
    expect(antics('hamster')).not.toContain('hop')
    expect(antics('guinea')).toContain('hop')
    expect(antics('rabbit')).toContain('hop')
    expect(antics('guinea')).not.toContain('somersault')
  })

  it('чухатися, вилизувати зад, потягуватися й лежати на боці може кожен вид', () => {
    const common = ['itch', 'rearLick', 'stretch', 'lieSide', 'roll']
    for (const sp of (Object.keys(SPECIES) as Species[]).filter((x) => !isBird(x))) {
      for (const k of common) expect(antics(sp)).toContain(k)
    }
  })

  it('птахи не валяються: чухаються, перебирають хвіст і потягують крило', () => {
    expect(antics('budgie')).toEqual(['itch', 'rearLick', 'stretch'])
  })
})

describe('тваринка показує витівку', () => {
  it('цензура — лише коли вилизує зад; після витівки — знову без неї', () => {
    const s = newGame('hamster', 'Х', seeded(3), undefined, 'f')
    const view = new CageView(s.cages[0])
    const [b] = petBrains(s, view)
    b.force('rearLick')
    expect(b.censored).toBe(true)
    for (let i = 0; i < 200; i++) b.update(0.05, idle)
    // цензура — рівно тоді, коли зараз вилизує зад (після витівки може початися інша)
    expect(b.censored).toBe(b.act.kind === 'rearLick')
  })

  it('кожна витівка для свого виду тримає тваринку в клітці й не піднімає її вище 0,5', () => {
    for (const sp of Object.keys(SPECIES) as Species[]) {
      const s = newGame(sp, 'Х', seeded(9), undefined, 'f')
      const view = new CageView(s.cages[0])
      const [b] = petBrains(s, view)
      const rect = view.levels[0]
      for (const k of antics(sp)) {
        b.force(k)
        for (let i = 0; i < 60; i++) {
          b.update(0.05, idle)
          // висота — про саму витівку; коли вона скінчилась, мозок може обрати й лізіння по ґратах
          if (b.act.kind !== k) break
          expect(b.y).toBeLessThanOrEqual(0.5)
          expect(Number.isFinite(b.x) && Number.isFinite(b.z)).toBe(true)
          expect(rect.minX - 1e-6 <= b.x && b.x <= rect.maxX + 1e-6).toBe(true)
        }
      }
    }
  })
})

describe('друзі одного виду вилизують одне одного', () => {
  it('зустріч може бути «вилизуванням», лише якщо обоє одного виду і дружні', () => {
    const s = newGame('hamster', 'А', seeded(5), undefined, 'f')
    const a = s.pets[0]
    const b = makePet(s, 'hamster', 'Б', seeded(6), { sex: 'f', cage: a.cage })
    s.pets.push(b)
    s.relations[relKey(a.id, b.id)] = 20
    const always0 = () => 0
    expect(meet(s, a, b, 0, always0)).toBe('lick')
    expect(s.relations[relKey(a.id, b.id)]).toBeGreaterThan(20)
  })
})

describe('котики вилизують одне одного й цензуру', () => {
  it('котик підходить, сусід відповідає — обоє в «вилизуванні» з одним партнером', () => {
    const s = newGame('hamster', 'К', seeded(2), undefined, 'f')
    s.cats.push(makeCat(s.nextId++, seeded(4), 'm'), makeCat(s.nextId++, seeded(8), 'f'))
    const apt = new Apartment()
    apt.setCages([{ x: 0, halfW: 6, halfD: 3.6 }])
    const env = { bowls: s.catBowls, place: apt, roamers: () => [], cages: () => [] }
    const a = new CatBrain(s.cats[0], env)
    const b = new CatBrain(s.cats[1], env)
    b.x = a.x + 1.0
    b.z = a.z
    a.answerLick(b)
    expect(a.kind).toBe('lick')
    expect(b.kind).not.toBe('lick')
    expect(a.censored).toBe(false)
    a.kind = 'rearLick'
    expect(a.censored).toBe(true)
  })
})

describe('шиншила: стрибки між поверхами й миска з піском', () => {
  it('на драбинках клітки шиншила перестрибує дугою, хом’як — лізе', () => {
    const ramp = { lo: { x: 0, z: 0, lvl: 0 }, hi: { x: 0, z: 1, lvl: 1 } }
    const chin = petBrains(newGame('chinchilla', 'Ш', seeded(1), undefined, 'f'), new CageView(newGame('chinchilla', 'Ш', seeded(1), undefined, 'f').cages[0]))[0]
    const ham = petBrains(newGame('hamster', 'Х', seeded(1), undefined, 'f'), new CageView(newGame('hamster', 'Х', seeded(1), undefined, 'f').cages[0]))[0]
    expect(chin.jumpsOn(ramp)).toBe(true)
    expect(ham.jumpsOn(ramp)).toBe(false)
  })

  it('миска з піском — лише для шиншил: хом’як її не використовує', () => {
    const s = newGame('hamster', 'Х', seeded(2), undefined, 'f')
    s.cages[0].owned.push('sand')
    const [b] = petBrains(s, new CageView(s.cages[0]))
    b.p.stats.fur = 10
    for (let i = 0; i < 4000; i++) {
      b.update(0.05, idle)
      expect(b.act.kind).not.toBe('dustbath')
    }
  })

  it('шиншила з тьмяним хутром іде до миски з піском і купається — хутро відновлюється', () => {
    const s = newGame('chinchilla', 'Ш', seeded(4), undefined, 'f')
    s.cages[0].owned.push('sand')
    const view = new CageView(s.cages[0])
    const [b] = petBrains(s, view)
    b.p.stats.fur = 20
    let bathed = false
    for (let i = 0; i < 6000 && !bathed; i++) {
      b.update(0.05, idle)
      if (b.act.kind === 'dustbath' && b.act.phase === 'do') bathed = true
    }
    expect(bathed).toBe(true)
    // купається й хутро відновлюється
    const before = b.p.stats.fur
    for (let i = 0; i < 40; i++) b.update(0.05, idle)
    expect(b.p.stats.fur).toBeGreaterThan(before)
  })
})

describe('хом’як копає підстилку', () => {
  it('хом’як час від часу копає, шиншила — ні', () => {
    const hs = newGame('hamster', 'Х', seeded(9), undefined, 'f')
    hs.cages[0].owned.push('wheel')
    let digs = 0
    const [h] = petBrains(hs, new CageView(hs.cages[0]), (b, x, z) => {
      digs++
      // нора риється перед мордою, не під тваринкою
      expect(Math.hypot(x - b.x, z - b.z)).toBeCloseTo(DIG_REACH, 5)
    })
    h.force('dig')
    // спершу дійти до місця копання, потім риє
    for (let i = 0; i < 2000 && digs === 0; i++) h.update(0.05, idle)
    expect(digs).toBeGreaterThan(0)

    const cs = newGame('chinchilla', 'Ш', seeded(9), undefined, 'f')
    let chinDigs = 0
    const [c] = petBrains(cs, new CageView(cs.cages[0]), () => chinDigs++)
    for (let i = 0; i < 36000; i++) c.update(0.05, idle)
    expect(chinDigs).toBe(0)
  })
})

describe('падіння з стінки', () => {
  it('падає з прискоренням, ударяється, і лише після приземлення перекидається на спинку', () => {
    const s = newGame('hamster', 'Х', seeded(6), undefined, 'f')
    const view = new CageView(s.cages[0])
    const [b] = petBrains(s, view)
    b.y = 1.5
    b.fallV = 0
    b.fallRoll = 0
    b.fallFrom = 1.5
    ;(b as unknown as { act: object }).act = { kind: 'flop', phase: 'do', t: 0, dur: 9, tx: b.x, tz: b.z, fx: b.x - 0.5, fz: b.z }
    const ys: number[] = []
    for (let i = 0; i < 20; i++) { b.update(0.01, idle); ys.push(b.y) }
    // перші 0,1 с падає повільніше, ніж 0,1–0,2 с — гравітація
    const drop1 = ys[0] - ys[9], drop2 = ys[9] - ys[19]
    expect(drop2).toBeGreaterThan(drop1)
    // поки в повітрі — не перекинута
    expect(b.fallRoll).toBe(0)
    // приземлилась і перекинулась
    for (let i = 0; i < 300; i++) b.update(0.01, idle)
    expect(b.y).toBe(0)
    expect(b.fallRoll).toBeGreaterThan(0.9)
  })
})

describe('перекидання залежить від висоти', () => {
  it('з низької висоти приземляється на лапки, з великої — перекидається на спинку', () => {
    const one = () => {
      const s = newGame('hamster', 'Х', seeded(7), undefined, 'f')
      return petBrains(s, new CageView(s.cages[0]))[0]
    }
    const low = one(), high = one()
    for (const [b, h] of [[low, 0.6], [high, 1.8]] as const) {
      b.y = h
      b.fallV = 0
      b.fallRoll = 0
      b.fallFrom = h
      ;(b as unknown as { act: object }).act = { kind: 'flop', phase: 'do', t: 0, dur: h > 1.2 ? 9 : 0.6, tx: b.x, tz: b.z, fx: b.x - 0.5, fz: b.z }
    }
    for (let i = 0; i < 300; i++) { low.update(0.01, idle); high.update(0.01, idle) }
    expect(low.fallFlip).toBe(false)
    expect(low.fallRoll).toBe(0)
    expect(low.act.kind).not.toBe('flop')
    expect(high.fallFlip).toBe(true)
    expect(high.fallRoll).toBeGreaterThan(0.9)
  })
})

describe('тваринки обходять одна одну', () => {
  it('стояча тваринка не зрушує з місця — відсувається той, хто рухається', () => {
    const s = newGame('hamster', 'А', seeded(1), undefined, 'f')
    s.pets.push(makePet(s, 'hamster', 'Б', seeded(2), { sex: 'm' }))
    const [a, b] = petBrains(s, new CageView(s.cages[0]))
    a.x = 0; a.z = 0; a.speed = 0
    b.x = 0.2; b.z = 0; b.speed = 2
    pushApart(a, b)
    expect(a.x).toBe(0)
    expect(b.x).toBeGreaterThan(0.2)
  })

  it('тваринка, що йде, обходить сусідку на шляху збоку', () => {
    const s = newGame('hamster', 'А', seeded(3), undefined, 'f')
    s.pets.push(makePet(s, 'hamster', 'Б', seeded(4), { sex: 'm' }))
    const [a, b] = petBrains(s, new CageView(s.cages[0]))
    a.x = -0.6; a.z = 0
    b.x = 0; b.z = 0
    const p = (a as unknown as { sideStep(x: number, z: number): { x: number; z: number } }).sideStep(3, 0)
    expect(Math.abs(p.z)).toBeGreaterThan(0.3)
  })
})

describe('хатинка: тікають усі, а не лише одна', () => {
  it('троє налякані тікають у хатинку — кожна заходить (із розштовхуванням, як у грі)', () => {
    const s = newGame('hamster', 'А', seeded(11), undefined, 'f')
    s.cages[0].size = 1
    s.cages[0].owned = ['house', 'wheel', 'tunnel', 'ball']
    for (let i = 0; i < 2; i++) s.pets.push(makePet(s, 'hamster', 'Х' + i, seeded(20 + i), { sex: i ? 'm' : 'f', cage: s.cages[0].id }))
    const view = new CageView(s.cages[0])
    const hooks = { ate() {}, poop() {}, say() {}, takeFood() {}, parted() {}, dig() {}, meet: () => 'sniff' as Meeting }
    const brains: Brain[] = []
    for (const p of s.pets) brains.push(new Brain(p, { view, foods: [], ballPos: null, mates: () => brains.filter((b) => b.p !== p), crowd: () => 0 }, hooks))
    for (let trial = 0; trial < 3; trial++) {
      const inside = brains.map(() => false)
      brains.forEach((b, k) => { b.x = -3 + k * 0.6; b.z = 0; (b as unknown as { flee(h: HandInfo): void }).flee(idle) })
      for (let i = 0; i < 2400; i++) {
        for (const b of brains) b.update(0.05, idle)
        for (let x = 0; x < brains.length; x++) for (let y = x + 1; y < brains.length; y++) {
          if (brains[x].lvl === brains[y].lvl) separatePair(brains[x], brains[y], view)
        }
        brains.forEach((b, k) => { if (zoneOf(view, b.x, b.z) >= 0) inside[k] = true })
      }
      expect(inside.every(Boolean)).toBe(true)
    }
  })
})

describe('тваринка, що йде, не застрягає біля стоячої сусідки', () => {
  it('проходить повз стоячу, не торкаючись її, і стояча не зрушує', () => {
    const s = newGame('hamster', 'А', seeded(11), undefined, 'f')
    s.cages[0].size = 1
    s.cages[0].owned = ['wheel', 'tunnel', 'ball']
    s.pets.push(makePet(s, 'hamster', 'Б', seeded(21), { sex: 'm', cage: s.cages[0].id }))
    const view = new CageView(s.cages[0])
    const hooks = { ate() {}, poop() {}, say() {}, takeFood() {}, parted() {}, dig() {}, meet: () => 'sniff' as Meeting }
    const brains: Brain[] = []
    for (const p of s.pets) brains.push(new Brain(p, { view, foods: [], ballPos: null, mates: () => brains.filter((b) => b.p !== p), crowd: () => 0 }, hooks))
    const [A, B] = brains
    A.x = -3; A.z = 0; B.x = 0; B.z = 0; B.speed = 0; A.speed = 0
    A.act = { kind: 'wander', phase: 'go', t: 0, dur: 1e9, tx: 3, tz: 0, lvl: 0 } as Brain['act']
    let steps = 0, minD = 9
    for (; steps < 300 && A.x < 2.9; steps++) {
      A.update(0.05, idle)
      separatePair(A, B, view)
      minD = Math.min(minD, Math.hypot(A.x - B.x, A.z - B.z))
    }
    expect(A.x).toBeGreaterThanOrEqual(2.9)
    expect(steps).toBeLessThan(150)
    expect(minD).toBeGreaterThan(0.6)
    expect(Math.hypot(B.x, B.z)).toBeLessThan(0.01)
  })
})
