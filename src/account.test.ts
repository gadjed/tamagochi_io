import { beforeEach, describe, expect, it } from 'vitest'
import {
  ACCOUNT_BONUS, clearAccount, getAccount, isValidEmail, lastPrompted, markPrompted, PROMPT_INTERVAL, setAccount,
  shouldPrompt, SYNC_INTERVAL,
} from './account'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage

describe('акаунт', () => {
  beforeEach(() => store.clear())

  it('пошта зберігається, читається і очищається', () => {
    expect(getAccount()).toBeNull()
    setAccount('gavin@example.com')
    expect(getAccount()).toBe('gavin@example.com')
    clearAccount()
    expect(getAccount()).toBeNull()
  })

  it('пошта перевіряється так само, як на сервері', () => {
    expect(isValidEmail('gavin@example.com')).toBe(true)
    expect(isValidEmail('  A@B.CO  ')).toBe(true)
    expect(isValidEmail('')).toBe(false)
    expect(isValidEmail('не пошта')).toBe(false)
    expect(isValidEmail('a@b')).toBe(false)
    expect(isValidEmail('a b@c.com')).toBe(false)
  })

  it('нагадування: без акаунта — одразу, потім не раніше ніж година', () => {
    const now = Date.UTC(2026, 11, 18, 12)
    expect(shouldPrompt(now, null, false)).toBe(true)
    expect(shouldPrompt(now, now - 30 * 60 * 1000, false)).toBe(false)
    expect(shouldPrompt(now, now - PROMPT_INTERVAL, false)).toBe(true)
    expect(shouldPrompt(now, now - 10 * 60 * 1000, true)).toBe(false)
  })

  it('час нагадування запам\'ятовується', () => {
    expect(lastPrompted()).toBeNull()
    const now = Date.UTC(2026, 11, 18, 12)
    markPrompted(now)
    expect(lastPrompted()).toBe(now)
    expect(shouldPrompt(now + 30 * 60 * 1000, lastPrompted(), false)).toBe(false)
  })

  it('бонус за акаунт — 100 монет, синхронізація — раз на хвилину', () => {
    expect(ACCOUNT_BONUS).toBe(100)
    expect(SYNC_INTERVAL).toBe(60_000)
    expect(PROMPT_INTERVAL).toBe(60 * 60 * 1000)
  })
})