// HTTP-шар акаунтів: обробляє /api/* як middleware (vite dev/preview).
// Без пароля: акаунт = пошта. Клієнт раз на хвилину шле стан — перезаписуємо єдиний збережений стан.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isValidEmail, normalizeEmail, type AccountRecord, type AccountStore } from './store.ts'

/** максимальний розмір тіла запиту — стан гри може бути досить великим */
const MAX_BODY = 8 * 1024 * 1024

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('too large'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {})
      } catch {
        reject(new Error('bad json'))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res: ServerResponse, code: number, obj: unknown) {
  const body = JSON.stringify(obj)
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(body)
}

/** публічна частина запису акаунта — без службових полів */
function publicRecord(rec: AccountRecord | null) {
  if (!rec) return null
  return { email: rec.email, updatedAt: rec.updatedAt, bonusGranted: rec.bonusGranted, save: rec.save }
}

/** ліміти з однієї адреси: проти ботів, що засмічують сервер акаунтами й запитами */
export interface ApiLimits {
  /** запитів до /api/* з однієї адреси за хвилину */
  requestsPerMinute: number
  /** створень акаунтів з однієї адреси за годину */
  accountsPerHour: number
}

export const DEFAULT_LIMITS: ApiLimits = { requestsPerMinute: 120, accountsPerHour: 5 }

/**
 * Лічильник подій з ключем (адреса): дозволяє не більше max подій за windowMs.
 * Пам'ять не росте безкінечно: далеко не активні адреси прибираються.
 */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>()
  return (key: string): boolean => {
    const t = now()
    const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs)
    const ok = recent.length < max
    if (ok) recent.push(t)
    hits.set(key, recent)
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (!v.length || t - v[v.length - 1] >= windowMs) hits.delete(k)
    }
    return ok
  }
}

/**
 * Створює middleware для /api/*.
 *  POST /api/account {email}        → створити акаунт (або знайти наявний)
 *  GET  /api/load?email=            → завантажити збережений стан (вхід)
 *  POST /api/save {email, save}     → перезаписати останній стан
 */
export function createApi(store: AccountStore, limits: ApiLimits = DEFAULT_LIMITS) {
  const allRequests = createLimiter(limits.requestsPerMinute, 60_000)
  const newAccounts = createLimiter(limits.accountsPerHour, 3_600_000)
  return async function api(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = req.url ?? ''
    if (!url.startsWith('/api/')) return next()
    const ip = req.socket.remoteAddress ?? 'unknown'
    if (!allRequests(ip)) return sendJson(res, 429, { error: 'забагато запитів, почекай хвилинку' })
    try {
      if (req.method === 'POST' && url.split('?')[0] === '/api/account') {
        if (!newAccounts(ip)) return sendJson(res, 429, { error: 'забагато нових акаунтів з цієї адреси, спробуй пізніше' })
        const { email } = (await readBody(req)) as { email?: string }
        if (!isValidEmail(email ?? '')) return sendJson(res, 400, { error: 'невірна пошта' })
        const { created, record } = store.create(normalizeEmail(email!))
        return sendJson(res, 200, { created, ...publicRecord(record) })
      }
      if (req.method === 'GET' && url.split('?')[0] === '/api/load') {
        const email = new URL(url, 'http://localhost').searchParams.get('email') ?? ''
        if (!isValidEmail(email)) return sendJson(res, 400, { error: 'невірна пошта' })
        return sendJson(res, 200, publicRecord(store.load(email)))
      }
      if (req.method === 'POST' && url.split('?')[0] === '/api/save') {
        const { email, save } = (await readBody(req)) as { email?: string; save?: unknown }
        if (!isValidEmail(email ?? '')) return sendJson(res, 400, { error: 'невірна пошта' })
        if (save === undefined) return sendJson(res, 400, { error: 'немає стану' })
        const rec = store.save(normalizeEmail(email!), save)
        return sendJson(res, 200, { ok: true, updatedAt: rec.updatedAt })
      }
      return sendJson(res, 404, { error: 'немає такого ендпоїнту' })
    } catch (e) {
      return sendJson(res, 400, { error: e instanceof Error ? e.message : 'помилка' })
    }
  }
}