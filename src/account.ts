// Акаунт для збереження прогресу на сервері: лише пошта, без пароля.
// Без акаунта раз на годину нагадуємо створити (бонус +100 монет). З акаунтом раз на хвилину шлемо стан.
import type { Save } from './state'

const ACCOUNT_KEY = 'tamagochi_io.account'
const PROMPT_KEY = 'tamagochi_io.accountPrompt'

/** бонус за створення акаунта */
export const ACCOUNT_BONUS = 100
/** як часто нагадувати створити акаунт тим, у кого його нема */
export const PROMPT_INTERVAL = 60 * 60 * 1000
/** як часто надсилати стан на сервер */
export const SYNC_INTERVAL = 60 * 1000

/** пошта акаунта, якщо гравець увімкнув збереження (інакше null) */
export function getAccount(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY)
  } catch {
    return null
  }
}

/** нараховує +100 на баланс за створення акаунта (лише раз — сервер повертає created=true лише вперше) */
export function grantAccountBonus(s: Save, created: boolean): number {
  if (!created) return 0
  s.coins += ACCOUNT_BONUS
  return ACCOUNT_BONUS
}

export function setAccount(email: string) {
  try {
    localStorage.setItem(ACCOUNT_KEY, email)
  } catch {
    /* без сховища — граємо без акаунта */
  }
}

export function clearAccount() {
  try {
    localStorage.removeItem(ACCOUNT_KEY)
    localStorage.removeItem(PROMPT_KEY)
  } catch {
    /* без сховища — нічого очищати */
  }
}

export const hasAccount = () => !!getAccount()

/**
 * Чи час нагадати створити акаунт: акаунта нема й минуло щонайменше interval від останнього нагадування
 * (або ще жодного не було). Чиста функція — легко тестувати.
 */
export function shouldPrompt(now: number, lastPrompt: number | null, hasAcct: boolean, interval = PROMPT_INTERVAL): boolean {
  if (hasAcct) return false
  if (lastPrompt === null) return true
  return now - lastPrompt >= interval
}

/** запам'ятати, що щойно нагадали (щоб не нагадувати надто часто) */
export function markPrompted(now = Date.now()) {
  try {
    localStorage.setItem(PROMPT_KEY, String(now))
  } catch {
    /* без сховища — нагадаємо знову наступного разу */
  }
}

/** останній час нагадування (для shouldPrompt) */
export function lastPrompted(): number | null {
  try {
    const v = localStorage.getItem(PROMPT_KEY)
    return v === null ? null : Number(v)
  } catch {
    return null
  }
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`сервер відповів ${r.status}`)
  return (await r.json()) as T
}

export interface AccountInfo {
  created: boolean
  bonusGranted: boolean
  updatedAt: number
  save: Save | null
}

/** створити акаунт (або знайти наявний). created=true — це новий акаунт, за нього даємо бонус */
export function createAccount(email: string): Promise<AccountInfo> {
  return postJson<AccountInfo>('/api/account', { email })
}

/** завантажити збережений стан акаунта (вхід без пароля); null — акаунта чи збереження ще нема */
export async function loadAccount(email: string): Promise<Save | null> {
  const r = await fetch(`/api/load?email=${encodeURIComponent(email)}`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`сервер відповів ${r.status}`)
  const info = (await r.json()) as { save?: Save | null } | null
  return info?.save ?? null
}

/** надіслати поточний стан на сервер (перезаписує єдиний збережений стан) */
export async function syncSave(email: string, save: Save): Promise<boolean> {
  try {
    await postJson('/api/save', { email, save })
    return true
  } catch {
    return false
  }
}

/** та ж перевірка пошти, що й на сервері — щоб одразу підказувати, а не чекати відповіді */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const isValidEmail = (email: string) => {
  const e = email.trim().toLowerCase()
  return e.length <= 254 && EMAIL_RE.test(e)
}

/** вікно «Створити акаунт»: хочеш зберегти прогрес? бонус +100 монет. Один інпут для пошти, без пароля */
export function accountModal(onCreate: (email: string) => Promise<void>, onSkip: () => void) {
  const root = document.createElement('div')
  root.className = 'overlay account'
  root.innerHTML = `
    <div class="card">
      <button class="x" data-skip title="Пізніше">✕</button>
      <h2>☁️ Зберегти прогрес</h2>
      <p>Хочеш зберегти прогрес? Створи акаунт! Бонус <b>+${ACCOUNT_BONUS} монет</b>.</p>
      <p class="muted">Потрібна лише пошта — без пароля. Гра зберігатиметься на сервері кожну хвилину, і за цією ж поштою її можна продовжити на іншому пристрої.</p>
      <input type="email" placeholder="твоя пошта" maxlength="254" aria-label="Пошта" />
      <p class="warn account-err" hidden></p>
      <button class="primary wide" data-create>Створити акаунт (+${ACCOUNT_BONUS} 🪙)</button>
      <button class="wide" data-skip>Пізніше</button>
    </div>`
  document.body.append(root)
  const input = root.querySelector<HTMLInputElement>('input')!
  const err = root.querySelector<HTMLParagraphElement>('.account-err')!
  const close = () => root.remove()
  const submit = async () => {
    const email = input.value.trim()
    if (!isValidEmail(email)) {
      err.textContent = 'Спершу введи пошту — куди зберігати прогрес'
      err.hidden = false
      return
    }
    err.hidden = true
    try {
      await onCreate(email)
      close()
    } catch (e) {
      err.textContent = e instanceof Error ? e.message : 'Не вийшло створити акаунт — спробуй пізніше'
      err.hidden = false
    }
  }
  root.querySelector<HTMLButtonElement>('[data-create]')!.onclick = () => void submit()
  input.onkeydown = (e) => { if (e.key === 'Enter') void submit() }
  root.querySelectorAll<HTMLButtonElement>('[data-skip]').forEach((b) => { b.onclick = () => { close(); onSkip() } })
  input.focus()
}