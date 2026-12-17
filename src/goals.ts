// Щоденні завдання та досягнення. Чиста логіка без DOM і three.js
import { itemFits, ITEMS, RECIPES, type ItemId } from './config'
import type { Save } from './state'

/** що гравець зробив: лічильники ростуть на кількість (дії) або секунди (процеси) */
export type GoalEvent =
  | 'feed' | 'handfeed' | 'scoop' | 'pet' | 'play' | 'trick' | 'cook' | 'bath' | 'carry' | 'roam'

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

export interface AchievementDef {
  icon: string
  name: string
  desc: string
  reward: number
  done: (s: Save) => boolean
}

/** найбільша довіра серед тваринок: завдання доступне, якщо його можна виконати хоч з кимось */
const maxTrust = (s: Save) => Math.max(0, ...s.pets.map((p) => p.stats.trust))

/** у клітці є все обладнання, що підходить її мешканцям */
const fullCage = (s: Save) => s.cages.some((c) => {
  const species = new Set(s.pets.filter((p) => p.cage === c.id).map((p) => p.species))
  if (!species.size) return false
  return (Object.keys(ITEMS) as ItemId[])
    .filter((id) => itemFits(id, species))
    .every((id) => c.owned.includes(id))
})

const c = (s: Save, e: GoalEvent) => s.goals.counters[e] ?? 0

export const ACHIEVEMENTS: Record<string, AchievementDef> = {
  feed100: { icon: '🍽️', name: 'Годувальник', desc: 'Нагодувати 100 разів', reward: 40, done: (s) => c(s, 'feed') >= 100 },
  handfeed20: { icon: '🤲', name: 'З долоні', desc: 'Погодувати з руки 20 разів', reward: 30, done: (s) => c(s, 'handfeed') >= 20 },
  scoop50: { icon: '🧹', name: 'Чистюля', desc: 'Прибрати 50 какульок', reward: 30, done: (s) => c(s, 'scoop') >= 50 },
  pet600: { icon: '💞', name: 'Майстер ласки', desc: 'Гладити загалом 10 хвилин', reward: 40, done: (s) => c(s, 'pet') >= 600 },
  play300: { icon: '🪶', name: "Пір'яний мисливець", desc: "Гратися пір'їнкою 5 хвилин", reward: 30, done: (s) => c(s, 'play') >= 300 },
  trick30: { icon: '🎪', name: 'Цирк приїхав', desc: 'Виконати 30 трюків', reward: 50, done: (s) => c(s, 'trick') >= 30 },
  chef: { icon: '👨‍🍳', name: 'Шеф-кухар', desc: 'Відкрити всі рецепти', reward: 50, done: (s) => s.recipes.length >= RECIPES.length },
  taste: { icon: '🔍', name: 'Знавець смаків', desc: 'Дізнатися улюблену і ненависну їжу', reward: 25, done: (s) => s.pets.some((p) => p.discovered.fav && p.discovered.hated) },
  tame: { icon: '🤝', name: 'Ручна', desc: 'Підняти довіру до 75', reward: 40, done: (s) => maxTrust(s) >= 75 },
  full: { icon: '🏡', name: 'Повна клітка', desc: 'Купити все обладнання в одну клітку', reward: 60, done: fullCage },
  family: { icon: '🍼', name: 'Поповнення', desc: 'Дочекатися перших малюків', reward: 50, done: (s) => s.pets.some((p) => p.parents) },
  zoo: { icon: '🎪', name: 'Цілий звіринець', desc: 'Мати 5 тваринок', reward: 40, done: (s) => s.pets.length >= 5 },
  explorer: { icon: '🧭', name: 'Мандрівник', desc: 'Вигулювати тваринок загалом 10 хвилин', reward: 40, done: (s) => c(s, 'roam') >= 600 },
  species4: { icon: '🌈', name: 'Усі види', desc: "Хом'як, свинка, шиншила й кролик водночас", reward: 80, done: (s) => new Set(s.pets.map((p) => p.species)).size >= 4 },
  week: { icon: '📅', name: 'Тиждень турботи', desc: 'Виконати всі щоденні завдання 7 днів', reward: 60, done: (s) => s.goals.daysDone >= 7 },
  streak3: { icon: '🔥', name: 'Без пропусків', desc: 'Виконувати щоденні завдання 3 дні поспіль', reward: 40, done: (s) => s.goals.streak >= 3 },
  rich: { icon: '💰', name: 'Скарбничка', desc: 'Накопичити 500 монет', reward: 30, done: (s) => s.coins >= 500 },
}

export interface DailyTask { id: string; progress: number; done: boolean }

export interface Goals {
  day: string
  tasks: DailyTask[]
  /** нагорода за повний день уже видана */
  dayDone: boolean
  streak: number
  daysDone: number
  counters: Partial<Record<GoalEvent, number>>
  achievements: string[]
}

export function emptyGoals(): Goals {
  return { day: '', tasks: [], dayDone: false, streak: 0, daysDone: 0, counters: {}, achievements: [] }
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

/** той самий день і та сама тваринка — ті самі завдання */
export function pickDaily(s: Save, day: string) {
  const pool = Object.keys(DAILY).filter((id) => DAILY[id].can?.(s) ?? true)
  let h = hash(day + ':' + s.seed)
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
  g.tasks = pickDaily(s, today).map((id) => ({ id, progress: 0, done: false }))
  return true
}

export type GoalNews =
  | { type: 'task'; text: string; reward: number }
  | { type: 'day'; reward: number; streak: number }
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
  if (!g.dayDone && g.tasks.length && g.tasks.every((t) => t.done)) {
    g.dayDone = true
    g.streak += 1
    g.daysDone += 1
    const reward = STREAK_BONUS + Math.min(g.streak - 1, 5) * 5
    s.coins += reward
    news.push({ type: 'day', reward, streak: g.streak })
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
  if (n.type === 'task') return `✅ ${n.text}! +${n.reward} 🪙`
  if (n.type === 'day') return `🌟 Усі завдання дня! +${n.reward} 🪙${n.streak > 1 ? ` · серія ${n.streak} дн.` : ''}`
  const a = ACHIEVEMENTS[n.id]
  return `🏆 ${a.icon} ${a.name}! +${n.reward} 🪙`
}
