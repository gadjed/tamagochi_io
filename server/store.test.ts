import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAccountStore, isValidEmail, normalizeEmail } from './store'

const dirs: string[] = []
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'tamagochi-accounts-'))
  dirs.push(d)
  return d
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true })
})

describe('сховище акаунтів', () => {
  it('перше створення — нове, друге теж саме — наявне', () => {
    const store = createAccountStore(tempDir())
    const first = store.create('gavin@example.com')
    expect(first.created).toBe(true)
    expect(first.record.bonusGranted).toBe(true)
    expect(first.record.save).toBeNull()
    const second = store.create('GAVIN@example.com')
    expect(second.created).toBe(false)
    expect(second.record.createdAt).toBe(first.record.createdAt)
  })

  it('зберігається лише останній стан: новий перезаписує попередній', () => {
    const store = createAccountStore(tempDir())
    store.create('gavin@example.com')
    store.save('gavin@example.com', { coins: 10, pets: 1 })
    expect(store.load('gavin@example.com')!.save).toEqual({ coins: 10, pets: 1 })
    store.save('gavin@example.com', { coins: 42, pets: 3 })
    const rec = store.load('gavin@example.com')!
    expect(rec.save).toEqual({ coins: 42, pets: 3 })
  })

  it('пошта не чутлива до регістру і пробілів', () => {
    const store = createAccountStore(tempDir())
    store.create('  Gavin@Example.COM ')
    expect(store.load('gavin@example.com')).not.toBeNull()
    expect(normalizeEmail(' A@B ')).toBe('a@b')
  })

  it('дані переживають новий екземпляр сховища (той самий каталог)', () => {
    const dir = tempDir()
    createAccountStore(dir).save('gavin@example.com', { coins: 7 })
    expect(createAccountStore(dir).load('gavin@example.com')!.save).toEqual({ coins: 7 })
  })

  it('каталог створюється ліниво — лише коли щось записують', () => {
    const dir = join(tempDir(), 'nested', 'data')
    const store = createAccountStore(dir)
    expect(store.load('gavin@example.com')).toBeNull()
    expect(existsSync(dir)).toBe(false)
    store.create('gavin@example.com')
    expect(existsSync(dir)).toBe(true)
  })

  it('пошта перевіряється', () => {
    expect(isValidEmail('gavin@example.com')).toBe(true)
    expect(isValidEmail('')).toBe(false)
    expect(isValidEmail('a@b')).toBe(false)
    expect(isValidEmail('a b@c.com')).toBe(false)
  })
})