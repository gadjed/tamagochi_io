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

/** замітка «що нового»: ver — версія гри, у якій ця зміна з'явилася */
export interface ReleaseNote { icon: string; text: string; ver: string }

/** що нового — показуємо у вікні великого оновлення */
export const RELEASE_NOTES: ReleaseNote[] = [
  { ver: '0.12.1', icon: '🏖️', text: 'Шиншили: стрибають між полицями клітки, як і належить, і купаються самі — у новій миски з піском, коли хутро тьмяніє' },
  { ver: '0.12.0', icon: '🐾', text: 'Тваринки й котики живуть повноцінніше: чухаються, потягуються, лежать на боці, перекидаються; хом’яки й шиншили кувыркаються, свинки й кролики підстрибують. Вилизують себе, а друзі одного виду вилизують одне одного. Котики вигинають спину — а вилизуючи зад, прикриваються розмиттям' },
  { ver: '0.11.10', icon: '🤖', text: 'Робот-пилосос їздить, як справжній: прямо, відскакує від меблів і стін, інколи крутиться на місці. Какулі прибирає, коли наїжджає на них, а котики від нього тікають' },
  { ver: '0.11.9', icon: '📱', text: 'Адаптив під телефон: панелі стискаються й не закривають сцену, інструменти внизу прокручуються вбік; на дотик один палець — рука й тваринки, два — зум і поворот; для ходьби з’явились кнопки ◀ ▲ ▼ ▶' },
  { ver: '0.11.8', icon: '💢', text: 'Бійки котів: дорослі котики, які виспалися й мають енергію, іноді стають обличчям до обличчя, приглядаються одне до одного й час від часу бʼюють лапою — а тоді розходяться. Кошенята не сваряться, а з тваринками котики лишаються добрі' },
  { ver: '0.11.7', icon: '🥫', text: 'Патч: автокормушка більше не стоїть задом додому — віконцем і мискою вона дивиться туди, звідки підходить кіт; і її можна повернути на килимок, де стояла миска (фонтанчик — так само на місце поїлки)' },
  { ver: '0.11.6', icon: '🐈', text: 'Котики більше не проходять крізь одного одного: мʼяко розштовхуються при зіткненні (вага і розмір враховуються) та не приземляються на іншого котика зі стрибка з меблів' },
  { ver: '0.11.5', icon: '🥣', text: 'Фонтанчик і автокормушка замінюють миски, а не стоять поруч: купив — техніка стає просто на місце миски, а миска зникає; кіт їсть і пʼє з неї, а переставиш — піде за нею' },
  { ver: '0.11.4', icon: '💨', text: 'Тигидики: котики раптово шалено ганяють по квартирі — ривок за ривком, нявкіт і 💨; веселяться, виснажуються і самі йдуть відпочивати. Кошенята ловлять тигидики частіше, іноді — одразу після лотка' },
  { ver: '0.11.3', icon: '🧭', text: 'Патч: свинка лежить у гамаку вздовж його довгої вісі, а не поперек — перед стрибком доворачується уздовж тканини' },
  { ver: '0.11.2', icon: '🐷', text: 'Патч: гамак став справжньою люлькою — свинка підбігає, застрибує в тканину і лежить у провисанні; від переляку ховається саме в ньому' },
  { ver: '0.11.1', icon: '🏕️', text: 'Патч: гамак більше не зламаний — тканина провисає між стійками, а не стоїть у клітці вертикальною стіною; свинка знову зручно ховається під ним' },
  { ver: '0.11.0', icon: '🛒', text: 'Магазин став зручнішим: фільтри по тваринках — обери хом\'яка, свинку, шиншилу, кролика чи «Котики», і бачиш лише потрібне' },
  { ver: '0.11.0', icon: '⛲', text: 'Котячі технології: водний фонтанчик тримає поїлку повною, автокормушка сама перекачує корм із великого запасу, а робот-пилосос їздить квартирою і збирає какулі на підлозі' },
  { ver: '0.10.3', icon: '📋', text: 'Вікно «що нового» тепер показує лише ті зміни, яких ще нема у твоєму збереженні — версії порівнюються' },
  { ver: '0.10.2', icon: '🪶', text: 'Патч: кіт ганяється лише за пірʼїнкою — на пусту руку більше не реагує' },
  { ver: '0.10.1', icon: '🤲', text: 'Патч: рука вміщає лише одну тваринку — поки перша на руках, другу не підняти (і кота, і тваринку)' },
  { ver: '0.10.0', icon: '🚽', text: 'Котячий лоток: потреба накопичується — кіт іде в лоток і вмивається, а без лотка какає просто на підлогу й «робить вигляд, що то не він». Какулі збирає совок, як і в клітці' },
  { ver: '0.9.0', icon: '⚙️', text: 'Налаштування: звідти можна створити акаунт (+100 🪙), а кнопку «Почати спочатку» перенесено туди з «Характера»' },
  { ver: '0.8.0', icon: '☁️', text: 'Акаунт для збереження прогресу: лише пошта, без пароля. Створи — отримай +100 🪙, і гра автоматично зберігається на сервері' },
  { ver: '0.8.0', icon: '📧', text: 'На стартовому екрані — «Вже маєте акаунт? Увійти»: за цією ж поштою можна продовжити з будь-якого пристрою' },
  { ver: '0.7.0', icon: '🐈', text: 'Котики тепер у магазині: котик чи кішечка, а пара заведе пухнастих кошенят, які ростуть на очах' },
  { ver: '0.7.0', icon: '🧶', text: 'Лежанка, дряпалка й іграшки — у кожного котика своя улюблена, за якою він ганяє найохочіше' },
  { ver: '0.7.0', icon: '😼', text: 'Котик-шкідник скидає чашки й тарілки зі столів — посуд можна переставляти рукою' },
  { ver: '0.7.0', icon: '🛋️', text: 'Меблі ожили: кролики застрибують на диван, хом\'як лізе на подушки й підлокітники по насіння' },
  { ver: '0.7.0', icon: '📦', text: 'Предмети переставляються й повертаються (R): між клітками, на полиці, меблі й підлогу. Нові — лежанка, хатка, гамак для свинок' },
  { ver: '0.7.0', icon: '🧹', text: 'Совок збирає какульки й залишки їжі, а висипати їх — у смітник за монетки' },
  { ver: '0.7.0', icon: '🌾', text: 'Сінниця висить на стінці клітки, а хом\'як дереться по прутах (і буває, гепається на спинку)' },
  { ver: '0.7.0', icon: '🎥', text: 'Камера: Q/E — повернути, Z/X — нахилити. Тваринок можна перейменовувати, а завдань стало більше' },
]

/** версія a новіша за b: сегменти порівнюємо числами (0.10.2 > 0.9.0, а не «як рядок») */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d > 0
  }
  return false
}

/** лише ті нотки, яких ще нема у збереженні: ті, що новіші за його версію (без версії — показувати все) */
export function freshNotes(saveVersion: string | undefined): ReleaseNote[] {
  const v = saveVersion ?? '0.0.0'
  return RELEASE_NOTES.filter((n) => isNewer(n.ver, v))
}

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

/** вікно «велике оновлення»: що нового і вибір — почати спочатку з бонусом чи грати далі.
 *  Що нового — лише ті нотки, яких ще нема у збереженні (новіші за його версію) */
export function releaseModal(saveVersion: string | undefined, onRestart: () => void, onKeep: () => void) {
  const notes = freshNotes(saveVersion)
  const root = document.createElement('div')
  root.className = 'overlay release'
  root.innerHTML = `
    <div class="card">
      <h2>🎉 Велике оновлення <span>версія ${APP_VERSION}</span></h2>
      <p>Наявні великі зміни — почніть спочатку з бонусом <b>+${RESTART_BONUS} 🪙</b>, аби спробувати нові механіки.</p>
      ${notes.length ? `<h3>Що нового</h3><ul class="notes">${notes.map((n) => `<li><span>${n.icon}</span>${n.text}</li>`).join('')}</ul>` : ''}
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
