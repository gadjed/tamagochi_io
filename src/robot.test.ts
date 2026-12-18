import { describe, expect, it } from 'vitest'
import { ROBOT_SPEED } from './cats'
import { driveRobot, poopUnder, ROBOT_REACH, startRobot, type RobotDrive } from './robot'

/** детермінований генератор випадкових чисел: тести не мигають */
function lcg(seed: number) {
  let x = seed
  return () => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296
}

const still = (over: Partial<RobotDrive> = {}): RobotDrive => ({
  x: 0, z: 0, heading: 0, spin: null, straight: 100, ...over,
})

describe('старт робота', () => {
  it('їде прямо, з випадковим курсом і без спіралі', () => {
    const r = startRobot(1, 2, lcg(7))
    expect(r.x).toBe(1)
    expect(r.z).toBe(2)
    expect(r.spin).toBeNull()
    expect(r.straight).toBeGreaterThanOrEqual(15)
    expect(r.straight).toBeLessThanOrEqual(40)
  })
})

describe('рух', () => {
  it('на вільній підлозі їде по курсу зі швидкістю робота', () => {
    const r = driveRobot(still({ heading: 0 }), 0.2, () => true, lcg(1))
    // курс 0 — це вздовж +z (dz = cos 0)
    expect(r.x).toBeCloseTo(0, 6)
    expect(r.z).toBeCloseTo(ROBOT_SPEED * 0.2, 6)
  })

  it('вперся в перешкоду — стоїть на місці й відскакує під великим кутом', () => {
    const free = (x: number) => x < 0
    // курс π/2 — це вздовж +x, у стіну
    const r = driveRobot(still({ x: -0.05, heading: Math.PI / 2 }), 0.1, free, lcg(3))
    expect(r.x).toBe(-0.05)
    expect(r.z).toBe(0)
    const turn = Math.abs(r.heading - Math.PI / 2)
    expect(turn).toBeGreaterThanOrEqual(Math.PI * 0.45 - 1e-9)
    expect(turn).toBeLessThanOrEqual(Math.PI * 0.95 + 1e-9)
  })

  it('ніколи не заїжджає в перешкоду, навіть після тисяч кроків', () => {
    const blocked = (x: number, z: number) => Math.abs(x) > 3 || Math.abs(z) > 3 || (Math.abs(x - 1) < 0.8 && Math.abs(z + 1) < 0.8)
    const rnd = lcg(11)
    let r = startRobot(0, 0, rnd)
    for (let i = 0; i < 20000; i++) {
      r = driveRobot(r, 0.05, (x, z) => !blocked(x, z), rnd)
      expect(blocked(r.x, r.z)).toBe(false)
    }
  })

  it('роз’їжджає всю кімнату, а не кружляє в одному куті', () => {
    const rnd = lcg(5)
    const free = (x: number, z: number) => Math.abs(x) < 3 && Math.abs(z) < 3
    let r = startRobot(0, 0, rnd)
    const seen = new Set<string>()
    // ~50 хв руху: 60000 кроків по 0.05 с
    for (let i = 0; i < 60000; i++) {
      r = driveRobot(r, 0.05, free, rnd)
      seen.add(`${Math.floor(r.x + 3)},${Math.floor(r.z + 3)}`)
    }
    // кімната 6×6 м — клітинок 1×1 м: майже всі мають бути відвідані
    expect(seen.size).toBeGreaterThanOrEqual(30)
  })

  it('інколи крутиться спіраллю, а потім повертається до прямого руху', () => {
    const rnd = lcg(21)
    const free = () => true
    let r = startRobot(0, 0, rnd)
    let spun = false
    let back = false
    for (let i = 0; i < 40000; i++) {
      r = driveRobot(r, 0.05, free, rnd)
      if (r.spin) spun = true
      else if (spun) back = true
    }
    expect(spun).toBe(true)
    expect(back).toBe(true)
  })
})

describe('какулі під роботом', () => {
  it('прибирає найближчу на підлозі в радіусі, а піднятий на лотку чи меблях — ні', () => {
    const poops = [
      { x: 0.2, z: 0 },
      { x: 0.1, z: 0.1, y: 0.5 },
      { x: 9, z: 9 },
    ]
    expect(poopUnder(poops, 0, 0)).toBe(0)
    expect(poopUnder([{ x: 0.1, z: 0.1, y: 0.5 }], 0, 0)).toBe(-1)
    expect(poopUnder(poops, 0, 0.5 + ROBOT_REACH)).toBe(-1)
  })
})
