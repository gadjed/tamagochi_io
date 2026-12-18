import { beforeEach, describe, expect, it } from 'vitest'
import { APP_VERSION, majorOf, markReleaseSeen, needsReleaseModal, promiseRestartBonus, RESTART_BONUS, takeRestartBonus } from './release'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage

describe('версії', () => {
  beforeEach(() => store.clear())

  it('версія клієнта береться з package.json', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('мажорна частина: 0.x — кожен мінор, далі — перша цифра', () => {
    expect(majorOf('0.6.3')).toBe('0.6')
    expect(majorOf('0.7.0')).toBe('0.7')
    expect(majorOf('1.4.2')).toBe('1')
  })

  it('вікно «що нового» — для старого збереження й лише раз', () => {
    expect(needsReleaseModal(undefined)).toBe(true)
    expect(needsReleaseModal('0.0.1')).toBe(majorOf(APP_VERSION) !== '0.0')
    expect(needsReleaseModal(APP_VERSION)).toBe(false)
    markReleaseSeen()
    expect(needsReleaseModal(undefined)).toBe(false)
  })

  it('бонус за новий старт видається один раз', () => {
    promiseRestartBonus()
    expect(takeRestartBonus()).toBe(RESTART_BONUS)
    expect(takeRestartBonus()).toBe(0)
  })
})
