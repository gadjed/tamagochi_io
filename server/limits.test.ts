// Ліміти API: боти не засмічують сервер акаунтами й запитами з однієї адреси.
import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAccountStore } from './store'
import { createApi, createLimiter } from './api'

describe('лічильник подій', () => {
  it('пропускає до max подій у вікні, далі — ні', () => {
    let t = 0
    const lim = createLimiter(3, 1000, () => t)
    expect([lim('a'), lim('a'), lim('a'), lim('a')]).toEqual([true, true, true, false])
    // інша адреса — окремий лічильник
    expect(lim('b')).toBe(true)
  })

  it('відновлюється, коли вікно минуло', () => {
    let t = 0
    const lim = createLimiter(1, 1000, () => t)
    expect(lim('a')).toBe(true)
    expect(lim('a')).toBe(false)
    t = 999
    expect(lim('a')).toBe(false)
    t = 1000
    expect(lim('a')).toBe(true)
  })
})

describe('ліміти HTTP-шару', () => {
  let server: Server
  let base = ''
  let dir = ''

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'tamagochi-limits-'))
    const api = createApi(createAccountStore(dir), { requestsPerMinute: 100, accountsPerHour: 2 })
    server = createServer((req, res) => api(req, res, () => { res.statusCode = 404; res.end() }))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const addr = server.address()
    base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
  })

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()))
    rmSync(dir, { recursive: true, force: true })
  })

  const create = (email: string) =>
    fetch(`${base}/api/account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })

  it('після ліміту створень акаунтів з адреси — 429, існуючі акаунти ще доступні', async () => {
    expect((await create('one@example.com')).status).toBe(200)
    expect((await create('two@example.com')).status).toBe(200)
    const third = await create('three@example.com')
    expect(third.status).toBe(429)
    // вхід за вже створеною поштою не рахується як створення
    const load = await fetch(`${base}/api/load?email=one@example.com`)
    expect(load.status).toBe(200)
  })
})
