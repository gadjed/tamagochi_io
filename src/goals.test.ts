import { describe, expect, it } from 'vitest'
import { DAILY, DAILY_COUNT, dayKey, pickDaily, rollDay, STREAK_BONUS, track } from './goals'
import { migrate, newGame, type Save } from './state'

const make = () => newGame('hamster', 'Тест', () => 0.5)
const day = (d: number) => new Date(2026, 11, d, 12)

/** виконує всі завдання поточного дня */
function finishDay(s: Save) {
  for (const t of s.goals.tasks) track(s, DAILY[t.id].event, DAILY[t.id].target)
}

describe('щоденні завдання', () => {
  it('новий день дає різні завдання, доступні за довірою', () => {
    const s = make()
    s.pets[0].stats.trust = 30
    expect(rollDay(s, day(17))).toBe(true)
    const ids = s.goals.tasks.map((t) => t.id)
    expect(ids).toHaveLength(DAILY_COUNT)
    expect(new Set(ids).size).toBe(DAILY_COUNT)
    expect(ids).not.toContain('trick')
    expect(ids).not.toContain('carry')
  })

  it('у межах дня завдання не змінюються', () => {
    const s = make()
    rollDay(s, day(17))
    const before = JSON.stringify(s.goals.tasks)
    expect(rollDay(s, new Date(2026, 11, 17, 23, 59))).toBe(false)
    expect(JSON.stringify(s.goals.tasks)).toBe(before)
  })

  it('вибір детермінований для дня і тваринки', () => {
    expect(pickDaily(make(), '2026-12-17')).toEqual(pickDaily(make(), '2026-12-17'))
  })

  it('прогрес не перевищує мети, нагорода видається раз', () => {
    const s = make()
    rollDay(s, day(17))
    const t = s.goals.tasks[0]
    const def = DAILY[t.id]
    const coins = s.coins
    const news = track(s, def.event, def.target * 5)
    expect(t.progress).toBe(def.target)
    expect(t.done).toBe(true)
    expect(news.some((n) => n.type === 'task')).toBe(true)
    track(s, def.event, def.target)
    expect(s.coins).toBe(coins + def.reward)
  })

  it('повний день дає бонус і продовжує серію лише на наступний день', () => {
    const s = make()
    rollDay(s, day(17))
    finishDay(s)
    expect(s.goals.dayDone).toBe(true)
    expect(s.goals.streak).toBe(1)

    rollDay(s, day(18))
    expect(s.goals.dayDone).toBe(false)
    finishDay(s)
    expect(s.goals.streak).toBe(2)

    rollDay(s, day(20)) // пропустили 19-те
    expect(s.goals.streak).toBe(0)
    expect(s.goals.daysDone).toBe(2)
  })

  it('бонус за день росте із серією', () => {
    const s = make()
    rollDay(s, day(17))
    const news = track(s, 'feed', 0)
    expect(news).toEqual([])
    finishDay(s)
    rollDay(s, day(18))
    const before = s.coins
    for (const t of s.goals.tasks.slice(0, -1)) track(s, DAILY[t.id].event, DAILY[t.id].target)
    const last = s.goals.tasks.at(-1)!
    const out = track(s, DAILY[last.id].event, DAILY[last.id].target)
    const bonus = out.find((n) => n.type === 'day')
    expect(bonus).toEqual({ type: 'day', reward: STREAK_BONUS + 5, streak: 2 })
    expect(s.coins).toBeGreaterThan(before)
  })

  it('дата береться за місцевим часом', () => {
    expect(dayKey(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05')
  })
})

describe('досягнення', () => {
  it('відкриваються один раз і дають монети', () => {
    const s = make()
    const coins = s.coins
    const news = track(s, 'scoop', 50)
    expect(news.filter((n) => n.type === 'achievement').map((n) => n.type === 'achievement' && n.id)).toEqual(['scoop50'])
    expect(s.coins).toBe(coins + 30)
    expect(track(s, 'scoop', 1).filter((n) => n.type === 'achievement')).toEqual([])
  })

  it('стан теж зараховується: довіра', () => {
    const s = make()
    s.pets[0].stats.trust = 80
    expect(track(s, 'pet', 1).some((n) => n.type === 'achievement' && n.id === 'tame')).toBe(true)
  })
})

describe('міграція', () => {
  it('збереження v0.2 отримує порожні завдання', () => {
    const old = JSON.parse(JSON.stringify(make())) as Partial<Save>
    delete old.goals
    const m = migrate(old as Save)
    expect(m.goals.counters).toEqual({})
    expect(m.goals.achievements).toEqual([])
    expect(m.goals.streak).toBe(0)
  })
})

describe('прогрес досягнень', () => {
  it('лічильник показує поточне й ціль, а виконання йде від нього', async () => {
    const { ACHIEVEMENTS } = await import('./goals')
    const s = make()
    expect(ACHIEVEMENTS.feed100.progress(s)).toEqual({ value: 0, target: 100, timed: false })
    track(s, 'feed', 40)
    expect(ACHIEVEMENTS.feed100.progress(s).value).toBe(40)
    expect(ACHIEVEMENTS.feed100.done(s)).toBe(false)
    track(s, 'feed', 60)
    expect(ACHIEVEMENTS.feed100.done(s)).toBe(true)
    expect(ACHIEVEMENTS.pet600.progress(s).timed).toBe(true)
  })
})

describe('нові завдання після виконання поточних', () => {
  /** виконує поточну партію, щоб не покладатися на порядок циклу */
  const doBatch = (s: Save) => {
    const batch = s.goals.tasks.map((t) => t.id)
    const news = batch.flatMap((id) => track(s, DAILY[id].event, DAILY[id].target))
    return { batch, news }
  }

  it('одразу видає нову партію без повторів, бонус за день — лише раз', () => {
    const s = make()
    rollDay(s, day(17))
    const { batch: first, news: firstNews } = doBatch(s)
    expect(firstNews.some((n) => n.type === 'day')).toBe(true)
    expect(firstNews.some((n) => n.type === 'batch')).toBe(true)
    expect(s.goals.round).toBe(1)
    const second = s.goals.tasks.map((t) => t.id)
    expect(second.length).toBeGreaterThan(0)
    expect(second.some((id) => first.includes(id))).toBe(false)
    expect(s.goals.tasks.every((t) => !t.done && t.progress === 0)).toBe(true)
    expect(s.goals.streak).toBe(1)
    expect(s.goals.daysDone).toBe(1)

    const coins = s.coins
    const { news } = doBatch(s)
    expect(news.some((n) => n.type === 'day')).toBe(false)
    expect(news.filter((n) => n.type === 'task')).toHaveLength(3)
    expect(s.goals.round).toBe(2)
    expect(s.goals.streak).toBe(1)
    expect(s.goals.daysDone).toBe(1)
    expect(s.coins).toBeGreaterThan(coins)
  })

  it('новий день скидає партію до першої', () => {
    const s = make()
    rollDay(s, day(17))
    doBatch(s)
    doBatch(s)
    rollDay(s, day(18))
    expect(s.goals.round).toBe(0)
    expect(s.goals.tasks.map((t) => t.id)).toEqual(pickDaily(s, '2026-12-18'))
  })
})
