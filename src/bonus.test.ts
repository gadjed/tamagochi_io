import { beforeEach, describe, expect, it } from 'vitest'
import { ACCOUNT_BONUS, grantAccountBonus } from './account'
import { newGame } from './state'
import { grantRestartBonus, promiseRestartBonus, RESTART_BONUS } from './release'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage

describe('бонуси справді поповнюють баланс', () => {
  beforeEach(() => store.clear())

  it('+500 за «початок знов»: 100 → 600, і лише раз', () => {
    const s = newGame('hamster', 'Тест')
    expect(s.coins).toBe(100)
    promiseRestartBonus()
    expect(grantRestartBonus(s)).toBe(RESTART_BONUS)
    expect(s.coins).toBe(600)
    // вдруге нічого: бонус забирають один раз
    expect(grantRestartBonus(s)).toBe(0)
    expect(s.coins).toBe(600)
  })

  it('+100 за створення акаунта: 100 → 200; наявний акаунт — без бонуса', () => {
    const s = newGame('hamster', 'Тест')
    expect(grantAccountBonus(s, true)).toBe(ACCOUNT_BONUS)
    expect(s.coins).toBe(200)
    expect(grantAccountBonus(s, false)).toBe(0)
    expect(s.coins).toBe(200)
  })

  it('без обіцянки бонусу «початок знов» нічого не нараховує', () => {
    const s = newGame('hamster', 'Тест')
    expect(grantRestartBonus(s)).toBe(0)
    expect(s.coins).toBe(100)
  })
})