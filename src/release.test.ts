import { beforeEach, describe, expect, it } from 'vitest'
import { APP_VERSION, freshNotes, isNewer, majorOf, markReleaseSeen, needsReleaseModal, promiseRestartBonus, RELEASE_NOTES, RESTART_BONUS, takeRestartBonus } from './release'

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

describe('нотки «що нового» за версіями', () => {
  it('isNewer порівнює сегменти числами, а не рядки', () => {
    expect(isNewer('0.10.2', '0.9.0')).toBe(true)
    expect(isNewer('0.9.0', '0.10.2')).toBe(false)
    expect(isNewer('0.10.1', '0.10.1')).toBe(false)
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
    expect(isNewer('0.2.0', '0.10.0')).toBe(false)
  })

  it('у кожної нотки є справжня версія', () => {
    for (const n of RELEASE_NOTES) expect(n.ver).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('показуємо лише зміни, яких нема у збереженні', () => {
    // старе збереження без версії — бачить усе
    expect(freshNotes(undefined)).toHaveLength(RELEASE_NOTES.length)
    // збереження майже новіше за все — нічого показувати
    expect(freshNotes('99.0.0')).toHaveLength(0)
    // інакше — точно ті, що новіші за версію збереження, і ніяких інших
    for (const v of ['0.7.0', '0.9.0', '0.10.2', APP_VERSION]) {
      const fresh = freshNotes(v)
      for (const n of fresh) expect(isNewer(n.ver, v)).toBe(true)
      for (const n of RELEASE_NOTES) if (!isNewer(n.ver, v)) expect(fresh).not.toContain(n)
    }
  })
})
