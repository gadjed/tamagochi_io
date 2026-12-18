// E2E через справжній HTTP-сервер: бонус +100 за акаунт справді опиняється на рахунку гравця
// і зберігається на сервері (його повертає при вході з іншого пристрою).
import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAccountStore } from './store'
import { createApi } from './api'
import { newGame } from '../src/state'
import { grantAccountBonus } from '../src/account'

let server: Server
let base = ''
const dirs: string[] = []

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tamagochi-e2e-'))
  dirs.push(dir)
  const api = createApi(createAccountStore(dir))
  server = createServer((req, res) => api(req, res, () => { res.statusCode = 404; res.end() }))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const addr = server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
})

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()))
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true })
})

const json = async (url: string, init?: RequestInit) => {
  const r = await fetch(url, init)
  expect(r.ok).toBe(true)
  return r.json() as Promise<Record<string, unknown>>
}

describe('акаунт і бонус +100', () => {
  it('створити акаунт → нарахувати бонус → синхронізувати → сервер зберігає баланс із бонусом', async () => {
    // 1. створення акаунта (як у модалці)
    const created = await json(`${base}/api/account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hamster@example.com' }),
    })
    expect(created.created).toBe(true)

    // 2. гра й бонус — ті самі функції, що й у грі
    const s = newGame('hamster', 'Тест')
    expect(s.coins).toBe(100)
    grantAccountBonus(s, created.created as boolean)
    expect(s.coins).toBe(200)

    // 3. синхронізація на сервер (як syncSave раз на хвилину)
    await json(`${base}/api/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hamster@example.com', save: s }),
    })

    // 4. вхід з іншого «пристрою»: на рахунку вже баланс із +100
    const loaded = await json(`${base}/api/load?email=hamster@example.com`)
    expect((loaded.save as { coins: number }).coins).toBe(200)
  })

  it('теж сама пошта вдруге — без повторного бонуса', async () => {
    const again = await json(`${base}/api/account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'HAMSTER@example.com' }),
    })
    expect(again.created).toBe(false)
    const s = newGame('hamster', 'Тест')
    expect(grantAccountBonus(s, again.created as boolean)).toBe(0)
    expect(s.coins).toBe(100)
  })
})