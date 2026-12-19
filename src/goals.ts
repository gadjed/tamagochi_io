// Щоденні завдання та досягнення. Чиста логіка без DOM і three.js
import { itemFits, ITEMS, RECIPES, type ItemId } from './config'
import type { Save } from './state'

/** що гравець зробив: лічильники ростуть на кількість (дії) або секунди (процеси) */
export type GoalEvent =
  | 'feed' | 'handfeed' | 'scoop' | 'pet' | 'play' | 'trick' | 'cook' | 'bath' | 'carry' | 'roam' | 'fix'

export interface DailyDef {
  event: GoalEvent
  target: number
  reward: number
  text: string
  /** чи можна виконати завдання з поточною довірою */
  can?: (s: Save) => boolean
}

export const DAILY: Record<string, DailyDef> = {
  pet: { event: 'pet', target: 30, reward: 15, text: 'Погладити 30 секунд' },
  feed: { event: 'feed', target: 5, reward: 12, text: 'Нагодувати 5 разів' },
  handfeed: { event: 'handfeed', target: 3, reward: 15, text: 'Погодувати з руки 3 рази', can: (s) => maxTrust(s) >= 35 },
  scoop: { event: 'scoop', target: 4, reward: 12, text: 'Прибрати 4 какульки' },
  play: { event: 'play', target: 20, reward: 15, text: "Гратися пір'їнкою 20 секунд" },
  trick: { event: 'trick', target: 3, reward: 20, text: 'Виконати 3 трюки', can: (s) => maxTrust(s) >= 40 },
  cook: { event: 'cook', target: 1, reward: 15, text: 'Приготувати страву' },
  bath: { event: 'bath', target: 10, reward: 12, text: 'Купати 10 секунд' },
  carry: { event: 'carry', target: 15, reward: 15, text: 'Потримати на руках 15 секунд', can: (s) => maxTrust(s) >= 60 },
  roam: { event: 'roam', target: 60, reward: 18, text: 'Вигуляти тваринку по квартирі 60 секунд', can: (s) => maxTrust(s) >= 60 },
}

export const DAILY_COUNT = 3
export const STREAK_BONUS = 25

/** прогрес до досягнення: скільки вже є з потрібного */
export interface AchievementProgress {
  value: number
  target: number
  /** значення в секундах — у вікні показуємо як хвилини */
  timed?: boolean
}

export interface AchievementDef {
  icon: string
  name: string
  desc: string
  reward: number
  progress: (s: Save) => AchievementProgress
  done: (s: Save) => boolean
}

/** найбільша довіра серед тваринок: завдання доступне, якщо його можна виконати хоч з кимось */
const maxTrust = (s: Save) => Math.max(0, ...s.pets.map((p) => p.stats.trust))

const c = (s: Save, e: GoalEvent) => s.goals.counters[e] ?? 0

/** лічильник дій або секунд процесу */
const count = (s: Save, e: GoalEvent, target: number, timed = false): AchievementProgress =>
  ({ value: c(s, e), target, timed })

/** клітка з найбільшою часткою обладнання, що підходить її мешканцям */
const bestFullCage = (s: Save): AchievementProgress => {
  let best: AchievementProgress = { value: 0, target: 1 }
  for (const cage of s.cages) {
    const species = new Set(s.pets.filter((p) => p.cage === cage.id).map((p) => p.species))
    if (!species.size) continue
    const need = (Object.keys(ITEMS) as ItemId[]).filter((id) => itemFits(id, species))
    const have = need.filter((id) => cage.owned.includes(id)).length
    if (have / need.length > best.value / best.target) best = { value: have, target: need.length }
  }
  return best
}

/** досягнення: умова виконання — це прогрес, що досяг цілі */
const entry = (d: Omit<AchievementDef, 'done'>): AchievementDef => ({
  ...d,
  done: (s) => {
    const p = d.progress(s)
    return p.value >= p.target
  },
})

export const ACHIEVEMENTS: Record<string, AchievementDef> = {
  feed100: entry({ icon: '🍽️', name: 'Годувальник', desc: 'Нагодувати 100 разів', reward: 40, progress: (s) => count(s, 'feed', 100) }),
  handfeed20: entry({ icon: '🤲', name: 'З долоні', desc: 'Погодувати з руки 20 разів', reward: 30, progress: (s) => count(s, 'handfeed', 20) }),
  scoop50: entry({ icon: '🧹', name: 'Чистюля', desc: 'Прибрати 50 какульок', reward: 30, progress: (s) => count(s, 'scoop', 50) }),
  pet600: entry({ icon: '💞', name: 'Майстер ласки', desc: 'Гладити загалом 10 хвилин', reward: 40, progress: (s) => count(s, 'pet', 600, true) }),
  play300: entry({ icon: '🪶', name: "Пір'яний мисливець", desc: "Гратися пір'їнкою 5 хвилин", reward: 30, progress: (s) => count(s, 'play', 300, true) }),
  trick30: entry({ icon: '🎪', name: 'Цирк приїхав', desc: 'Виконати 30 трюків', reward: 50, progress: (s) => count(s, 'trick', 30) }),
  chef: entry({ icon: '👨‍🍳', name: 'Шеф-кухар', desc: 'Відкрити всі рецепти', reward: 50, progress: (s) => ({ value: s.recipes.length, target: RECIPES.length }) }),
  taste: entry({
    icon: '🔍', name: 'Знавець смаків', desc: 'Дізнатися улюблену і ненависну їжу', reward: 25,
    progress: (s) => ({ value: Math.max(0, ...s.pets.map((p) => (p.discovered.fav ? 1 : 0) + (p.discovered.hated ? 1 : 0))), target: 2 }),
  }),
  tame: entry({ icon: '🤝', name: 'Ручна', desc: 'Підняти довіру до 75', reward: 40, progress: (s) => ({ value: maxTrust(s), target: 75 }) }),
  full: entry({ icon: '🏡', name: 'Повна клітка', desc: 'Купити все обладнання в одну клітку', reward: 60, progress: bestFullCage }),
  family: entry({ icon: '🍼', name: 'Поповнення', desc: 'Дочекатися перших малюків', reward: 50, progress: (s) => ({ value: s.pets.some((p) => p.parents) ? 1 : 0, target: 1 }) }),
  vet: entry({
    icon: '🩺', name: 'Відповідальний господар', desc: 'Стерилізувати тваринку чи котика у ветеринара', reward: 40,
    progress: (s) => ({ value: s.pets.some((p) => p.fixed) || s.cats.some((c) => c.fixed) ? 1 : 0, target: 1 }),
  }),
  kind: entry({
    icon: '🏡', name: 'Добрі руки', desc: 'Знайти тваринці чи котику нову люблячу родину', reward: 40,
    progress: (s) => ({ value: s.rehomed?.length ? 1 : 0, target: 1 }),
  }),
  zoo: entry({ icon: '🎪', name: 'Цілий звіринець', desc: 'Мати 5 тваринок', reward: 40, progress: (s) => ({ value: s.pets.length, target: 5 }) }),
  explorer: entry({ icon: '🧭', name: 'Мандрівник', desc: 'Вигулювати тваринок загалом 10 хвилин', reward: 40, progress: (s) => count(s, 'roam', 600, true) }),
  species4: entry({
    icon: '🌈', name: 'Усі види', desc: "Хом'як, свинка, шиншила й кролик водночас", reward: 80,
    progress: (s) => ({ value: new Set(s.pets.map((p) => p.species)).size, target: 4 }),
  }),
  week: entry({ icon: '📅', name: 'Тиждень турботи', desc: 'Виконати всі щоденні завдання 7 днів', reward: 60, progress: (s) => ({ value: s.goals.daysDone, target: 7 }) }),
  streak3: entry({ icon: '🔥', name: 'Без пропусків', desc: 'Виконувати щоденні завдання 3 дні поспіль', reward: 40, progress: (s) => ({ value: s.goals.streak, target: 3 }) }),
  rich: entry({ icon: '💰', name: 'Скарбничка', desc: 'Накопичити 500 монет', reward: 30, progress: (s) => ({ value: s.coins, target: 500 }) }),
}

export interface DailyTask { id: string; progress: number; done: boolean }

export interface Goals {
  day: string
  tasks: DailyTask[]
  /** нагорода за перші завдання дня уже видана (серія рахується один раз на день) */
  dayDone: boolean
  /** номер поточної партії завдань за день: після виконання — нова партія */
  round: number
  streak: number
  daysDone: number
  counters: Partial<Record<GoalEvent, number>>
  achievements: string[]
  /** термінові завдання, що зараз висять (id) */
  urgent?: string[]
}

export function emptyGoals(): Goals {
  return { day: '', tasks: [], dayDone: false, round: 0, streak: 0, daysDone: 0, counters: {}, achievements: [] }
}

/** локальна дата РРРР-ММ-ДД: день змінюється опівночі у гравця */
export function dayKey(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function prevDay(key: string) {
  const [y, m, d] = key.split('-').map(Number)
  return dayKey(new Date(y, m - 1, d - 1))
}

function hash(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return h >>> 0
}

/** той самий день, партія і тваринка — ті самі завдання; exclude — щойно виконані */
export function pickDaily(s: Save, day: string, round = 0, exclude: string[] = []) {
  const pool = Object.keys(DAILY).filter((id) => (DAILY[id].can?.(s) ?? true) && !exclude.includes(id))
  let h = hash(day + ':' + s.seed + (round ? ':' + round : ''))
  const out: string[] = []
  while (out.length < DAILY_COUNT && pool.length) {
    out.push(pool.splice(h % pool.length, 1)[0])
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0
  }
  return out
}

/** на новий день видає нові завдання; серія триває, лише якщо вчора все виконано */
export function rollDay(s: Save, now: Date) {
  const g = s.goals
  const today = dayKey(now)
  if (g.day === today) return false
  if (!(g.dayDone && g.day === prevDay(today))) g.streak = 0
  g.day = today
  g.dayDone = false
  g.round = 0
  g.tasks = pickDaily(s, today).map((id) => ({ id, progress: 0, done: false }))
  return true
}

/** наступна партія завдань того ж дня (без повтору щойно виконаних, якщо можна) */
function nextBatch(s: Save) {
  const g = s.goals
  const prev = g.tasks.map((t) => t.id)
  g.round += 1
  let ids = pickDaily(s, g.day, g.round, prev)
  if (!ids.length) ids = pickDaily(s, g.day, g.round)
  g.tasks = ids.map((id) => ({ id, progress: 0, done: false }))
}

/** термінове: з'являється, коли стан світу погіршився, і зникає, коли його виправили — окремо від денних */
export interface Urgent {
  id: string
  text: string
  reward: number
  value: number
  /** низьке значення — погано (миска, сила) або високе (бруд) */
  dir: 'low' | 'high'
  /** з'являється на warn, зникає лише на ok — без миготіння на межі */
  warn: number
  ok: number
}

const isActive = (u: Urgent, was: boolean) =>
  u.dir === 'low' ? (was ? u.value < u.ok : u.value <= u.warn) : (was ? u.value > u.ok : u.value >= u.warn)

/** усі можливі термінові зараз (без урахування, які вже висять) */
export function urgentCandidates(s: Save): Urgent[] {
  const out: Urgent[] = []
  if (s.cats.length) {
    out.push({ id: 'cat-water', text: 'Налий воду котикам: миска порожня', reward: 20, value: s.catBowls.water, dir: 'low', warn: 10, ok: 60 })
    out.push({ id: 'cat-food', text: 'Насип їжу котикам: миска порожня', reward: 20, value: s.catBowls.bowl, dir: 'low', warn: 10, ok: 60 })
  }
  for (const p of s.pets) {
    out.push({ id: `hungry:${p.id}`, text: `${p.name} голодна: нагодуй`, reward: 15, value: p.stats.satiety, dir: 'low', warn: 15, ok: 50 })
    out.push({ id: `thirsty:${p.id}`, text: `${p.name} хоче пити: налий води`, reward: 15, value: p.stats.hydration, dir: 'low', warn: 15, ok: 50 })
    out.push({ id: `sad:${p.id}`, text: `${p.name} сумує: розваж її`, reward: 20, value: p.stats.fun, dir: 'low', warn: 20, ok: 50 })
  }
  for (const c of s.cages) {
    if (c.id < 0) continue
    out.push({ id: `dirty:${c.id}`, text: `Брудна клітка №${c.slot + 1}: прибери`, reward: 20, value: c.dirt, dir: 'high', warn: 75, ok: 40 })
  }
  return out
}

/** термінові, що зараз висять */
export function activeUrgent(s: Save): Urgent[] {
  const ids = s.goals.urgent ?? []
  return urgentCandidates(s).filter((u) => ids.includes(u.id) && isActive(u, true))
}

/** оновлює висячі термінові: нові — попередження; виправлені — нагорода один раз; зниклі (тваринку продали тощо) — тихо */
export function checkUrgent(s: Save): GoalNews[] {
  const g = s.goals
  const prev = g.urgent ?? []
  const cands = urgentCandidates(s)
  const news: GoalNews[] = []
  const now: string[] = []
  for (const u of cands) {
    const was = prev.includes(u.id)
    if (!isActive(u, was)) continue
    now.push(u.id)
    if (!was) news.push({ type: 'urgentNew', text: u.text })
  }
  for (const id of prev) {
    if (now.includes(id)) continue
    const u = cands.find((c) => c.id === id)
    if (!u) continue
    s.coins += u.reward
    news.push({ type: 'urgentDone', text: u.text, reward: u.reward })
  }
  g.urgent = now
  return news
}

export type GoalNews =
  | { type: 'urgentNew'; text: string }
  | { type: 'urgentDone'; text: string; reward: number }
  | { type: 'task'; text: string; reward: number }
  | { type: 'day'; reward: number; streak: number }
  | { type: 'batch' }
  | { type: 'achievement'; id: string; reward: number }

/** зараховує подію; повертає те, що щойно виконано (нагороди вже нараховано) */
export function track(s: Save, e: GoalEvent, amount = 1): GoalNews[] {
  const g = s.goals
  g.counters[e] = (g.counters[e] ?? 0) + amount
  const news: GoalNews[] = []
  for (const t of g.tasks) {
    const def = DAILY[t.id]
    if (t.done || !def || def.event !== e) continue
    t.progress = Math.min(def.target, t.progress + amount)
    if (t.progress >= def.target) {
      t.done = true
      s.coins += def.reward
      news.push({ type: 'task', text: def.text, reward: def.reward })
    }
  }
  if (g.tasks.length && g.tasks.every((t) => t.done)) {
    if (!g.dayDone) {
      g.dayDone = true
      g.streak += 1
      g.daysDone += 1
      const reward = STREAK_BONUS + Math.min(g.streak - 1, 5) * 5
      s.coins += reward
      news.push({ type: 'day', reward, streak: g.streak })
    }
    // поточні виконано — одразу нові завдання (далі теж за монети)
    nextBatch(s)
    news.push({ type: 'batch' })
  }
  return news.concat(checkAchievements(s))
}

/** досягнення, що залежать від стану (довіра, монети), перевіряються й без подій */
export function checkAchievements(s: Save): GoalNews[] {
  const news: GoalNews[] = []
  for (const [id, a] of Object.entries(ACHIEVEMENTS)) {
    if (s.goals.achievements.includes(id) || !a.done(s)) continue
    s.goals.achievements.push(id)
    s.coins += a.reward
    news.push({ type: 'achievement', id, reward: a.reward })
  }
  return news
}

export function describeNews(n: GoalNews) {
  if (n.type === 'urgentNew') return `⚠️ Термінове: ${n.text}`
  if (n.type === 'urgentDone') return `✅ Виправлено: ${n.text}! +${n.reward} 🪙`
  if (n.type === 'task') return `✅ ${n.text}! +${n.reward} 🪙`
  if (n.type === 'day') return `🌟 Усі завдання дня! +${n.reward} 🪙${n.streak > 1 ? ` · серія ${n.streak} дн.` : ''}`
  if (n.type === 'batch') return '🎯 Нові завдання!'
  const a = ACHIEVEMENTS[n.id]
  return `🏆 ${a.icon} ${a.name}! +${n.reward} 🪙`
}
