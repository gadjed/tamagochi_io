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

/**
 * Створює middleware для /api/*.
 *  POST /api/account {email}        → створити акаунт (або знайти наявний)
 *  GET  /api/load?email=            → завантажити збережений стан (вхід)
 *  POST /api/save {email, save}     → перезаписати останній стан
 */
export function createApi(store: AccountStore) {
  return async function api(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = req.url ?? ''
    if (!url.startsWith('/api/')) return next()
    try {
      if (req.method === 'POST' && url.split('?')[0] === '/api/account') {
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