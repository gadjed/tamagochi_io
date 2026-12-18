// Витівки: тваринки й котики чухаються, витягуються, лежать на боці, перекидаються, стрибають,
// вилизують зад (з цензурою) і одне одного. Перевіряємо правила, а не точні пози (їх видно лише в грі).
import { describe, expect, it } from 'vitest'
import { Brain, antics, type FoodDrop, type HandInfo } from './brain'
import { CatBrain } from './cat'
import { Apartment } from './scene/apartment'
import { CageView } from './scene/cageView'
import { seeded } from './look'
import { meet, relKey, type Meeting } from './social'
import { makeCat } from './cats'
import { makePet, newGame, type Save } from './state'
import { overcrowd } from './sim'
import { SPECIES, type Species } from './config'

const idle: HandInfo = {
  x: 1e4, z: 1e4, speed: 0, inside: false, tool: 'hand', food: null, pressed: false, overPet: false, grab: false,
}

/** тваринки клітки з мозком, як у симуляції ШІ */
function petBrains(s: Save, view: CageView) {
  const foods: FoodDrop[] = []
  const brains: Brain[] = []
  const hooks = {
    ate() {}, poop() {}, say() {}, takeFood() {}, parted() {},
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
    for (const sp of Object.keys(SPECIES) as Species[]) {
      for (const k of common) expect(antics(sp)).toContain(k)
    }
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
    expect(b.censored).toBe(false)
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
