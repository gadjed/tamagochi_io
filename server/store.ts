// Акаунти для збереження прогресу: лише пошта, без пароля.
// На сервері для кожного акаунта зберігається лише ОДНИЙ останній стан — кожна перезписує попередню.
// Сховище — файл на акаунт у каталозі data/ (один файл = один акаунт), щоб переживало перезапуск.
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export interface AccountRecord {
  email: string
  createdAt: number
  updatedAt: number
  /** бонус +100 вже нараховано при створенні — щоб не нарахувати вдруге */
  bonusGranted: boolean
  /** останній надісланий стан гри (або null, якщо ще не синхронізували) */
  save: unknown | null
}

export interface AccountStore {
  create(email: string): { created: boolean; record: AccountRecord }
  load(email: string): AccountRecord | null
  save(email: string, state: unknown): AccountRecord
  /** куди фізично лежать файли (для тестів) */
  dir: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** нормалізуємо пошту: обрізаємо, робимо маленькими літерами — щоб «A@B» і «a@b» були одним акаунтом */
export function normalizeEmail(email: string): string {
  return String(email ?? '').trim().toLowerCase()
}

export function isValidEmail(email: string): boolean {
  const e = normalizeEmail(email)
  return e.length <= 254 && EMAIL_RE.test(e)
}

/** ім'я файлу безпечне для ФС: прибираємо все крім літер, цифр, крапки, дефіса, @ */
function fileKey(email: string): string {
  return normalizeEmail(email).replace(/[^a-z0-9._@-]/g, '_')
}

/**
 * Створює сховище акаунтів у каталозі dir.
 * Кожен акаунт — окремий JSON-файл; запис атомарний (спочатку .tmp, потім rename).
 */
export function createAccountStore(dir: string): AccountStore {
  const pathOf = (email: string) => join(dir, `${fileKey(email)}.json`)

  const read = (email: string): AccountRecord | null => {
    const p = pathOf(email)
    if (!existsSync(p)) return null
    try {
      return JSON.parse(readFileSync(p, 'utf8')) as AccountRecord
    } catch {
      return null
    }
  }

  const write = (rec: AccountRecord) => {
    mkdirSync(dir, { recursive: true })
    const p = pathOf(rec.email)
    const tmp = `${p}.tmp`
    writeFileSync(tmp, JSON.stringify(rec), 'utf8')
    renameSync(tmp, p)
  }

  return {
    dir,
    create(email) {
      const e = normalizeEmail(email)
      const existing = read(e)
      if (existing) return { created: false, record: existing }
      const now = Date.now()
      const record: AccountRecord = { email: e, createdAt: now, updatedAt: now, bonusGranted: true, save: null }
      write(record)
      return { created: true, record }
    },
    load(email) {
      return read(normalizeEmail(email))
    },
    save(email, state) {
      const e = normalizeEmail(email)
      const existing = read(e)
      const now = Date.now()
      const record: AccountRecord = existing
        ? { ...existing, updatedAt: now, save: state }
        : { email: e, createdAt: now, updatedAt: now, bonusGranted: false, save: state }
      write(record)
      return record
    },
  }
}