// Версія гри: клієнт знає свою, сервер віддає /version.json. Різні — просимо оновити сторінку.
// Велике оновлення (інша «мажорна» версія) — один раз показуємо, що нового, і пропонуємо почати спочатку з бонусом
import type { Save } from './state'

declare const __APP_VERSION__: string

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0'

/** «мажорна» частина: для 0.x — це 0.x (кожна така версія ламає звичне), далі — перша цифра */
export function majorOf(v: string) {
  const [a, b] = v.split('.')
  return a === '0' ? `0.${b ?? 0}` : a
}

/** бонус за новий старт після великого оновлення */
export const RESTART_BONUS = 500

/** що нового — показуємо у вікні великого оновлення */
export const RELEASE_NOTES: { icon: string; text: string }[] = [
  { icon: '🪶', text: 'Патч: кіт ганяється лише за пірʼїнкою — на пусту руку більше не реагує' },
  { icon: '🤲', text: 'Патч: рука вміщає лише одну тваринку — поки перша на руках, другу не підняти (і кота, і тваринку)' },
  { icon: '🚽', text: 'Котячий лоток: потреба накопичується — кіт іде в лоток і вмивається, а без лотка какає просто на підлогу й «робить вигляд, що то не він». Какулі збирає совок, як і в клітці' },
  { icon: '⚙️', text: 'Налаштування: звідти можна створити акаунт (+100 🪙), а кнопку «Почати спочатку» перенесено туди з «Характера»' },
  { icon: '☁️', text: 'Акаунт для збереження прогресу: лише пошта, без пароля. Створи — отримай +100 🪙, і гра автоматично зберігається на сервері' },
  { icon: '📧', text: 'На стартовому екрані — «Вже маєте акаунт? Увійти»: за цією ж поштою можна продовжити з будь-якого пристрою' },
  { icon: '🐈', text: 'Котики тепер у магазині: котик чи кішечка, а пара заведе пухнастих кошенят, які ростуть на очах' },
  { icon: '🧶', text: 'Лежанка, дряпалка й іграшки — у кожного котика своя улюблена, за якою він ганяє найохочіше' },
  { icon: '😼', text: 'Котик-шкідник скидає чашки й тарілки зі столів — посуд можна переставляти рукою' },
  { icon: '🛋️', text: 'Меблі ожили: кролики застрибують на диван, хом\'як лізе на подушки й підлокітники по насіння' },
  { icon: '📦', text: 'Предмети переставляються й повертаються (R): між клітками, на полиці, меблі й підлогу. Нові — лежанка, хатка, гамак для свинок' },
  { icon: '🧹', text: 'Совок збирає какульки й залишки їжі, а висипати їх — у смітник за монетки' },
  { icon: '🌾', text: 'Сінниця висить на стінці клітки, а хом\'як дереться по прутах (і буває, гепається на спинку)' },
  { icon: '🎥', text: 'Камера: Q/E — повернути, Z/X — нахилити. Тваринок можна перейменовувати, а завдань стало більше' },
]

const SEEN_KEY = 'tamagochi_io.seenMajor'
const BONUS_KEY = 'tamagochi_io.restartBonus'

/** для збереження з іншої мажорної версії, яке ще не бачило вікна «що нового» */
export function needsReleaseModal(saveVersion: string | undefined) {
  const major = majorOf(APP_VERSION)
  try {
    if (localStorage.getItem(SEEN_KEY) === major) return false
  } catch {
    return false
  }
  return majorOf(saveVersion ?? '0.0.0') !== major
}

/** вікно показується лише раз — що б гравець не обрав */
export function markReleaseSeen() {
  try { localStorage.setItem(SEEN_KEY, majorOf(APP_VERSION)) } catch { /* без сховища — нічого */ }
}

/** почати спочатку: бонус чекає на нову гру */
export function promiseRestartBonus() {
  try { localStorage.setItem(BONUS_KEY, String(RESTART_BONUS)) } catch { /* без сховища — нічого */ }
}

/** забрати обіцяний бонус (раз) */
export function takeRestartBonus() {
  try {
    const n = Number(localStorage.getItem(BONUS_KEY) ?? 0)
    localStorage.removeItem(BONUS_KEY)
    return n > 0 ? n : 0
  } catch {
    return 0
  }
}

/** нараховує бонус за новий старт (+500, лише раз) на баланс нової гри; повертає скільки пораховано */
export function grantRestartBonus(s: Save): number {
  const bonus = takeRestartBonus()
  s.coins += bonus
  return bonus
}

/** вікно «велике оновлення»: що нового і вибір — почати спочатку з бонусом чи грати далі */
export function releaseModal(onRestart: () => void, onKeep: () => void) {
  const root = document.createElement('div')
  root.className = 'overlay release'
  root.innerHTML = `
    <div class="card">
      <h2>🎉 Велике оновлення <span>версія ${APP_VERSION}</span></h2>
      <p>Наявні великі зміни — почніть спочатку з бонусом <b>+${RESTART_BONUS} 🪙</b>, аби спробувати нові механіки.</p>
      <h3>Що нового</h3>
      <ul class="notes">${RELEASE_NOTES.map((n) => `<li><span>${n.icon}</span>${n.text}</li>`).join('')}</ul>
      <button class="primary wide" data-restart>✨ Почати спочатку (+${RESTART_BONUS} 🪙)</button>
      <button class="wide" data-keep>Продовжити зі старим збереженням</button>
    </div>`
  document.body.append(root)
  const done = (fn: () => void) => () => { markReleaseSeen(); root.remove(); fn() }
  root.querySelector<HTMLButtonElement>('[data-restart]')!.onclick = done(onRestart)
  root.querySelector<HTMLButtonElement>('[data-keep]')!.onclick = done(onKeep)
}

/** стежимо за сервером: вийшла нова версія — плашка «онови сторінку» */
export function watchServerVersion() {
  let shown = false
  const check = async () => {
    if (shown) return
    try {
      const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
      if (!r.ok) return
      const { version } = (await r.json()) as { version?: string }
      if (!version || version === APP_VERSION) return
      shown = true
      const big = majorOf(version) !== majorOf(APP_VERSION)
      const bar = document.createElement('div')
      bar.className = 'update-bar'
      bar.innerHTML = `<span>${big ? '🎉 Вийшло велике оновлення' : '✨ Вийшла нова версія'} гри (${version}) — онови сторінку</span>
        <button class="primary" data-reload>Оновити</button><button data-later title="Пізніше">✕</button>`
      document.body.append(bar)
      bar.querySelector<HTMLButtonElement>('[data-reload]')!.onclick = () => location.reload()
      bar.querySelector<HTMLButtonElement>('[data-later]')!.onclick = () => bar.remove()
    } catch {
      // сервер недоступний — спробуємо пізніше
    }
  }
  setInterval(check, 60_000)
  addEventListener('visibilitychange', () => { if (!document.hidden) void check() })
  setTimeout(check, 5000)
}
