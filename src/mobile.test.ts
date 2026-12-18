// Мобільна версія: у проєкті нема DOM-середовища для тестів, тож перевіряємо,
// що в стилях, розмітці й коді є потрібні правила для телефона й дотику.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// ?raw для CSS у тестах порожній, тож читаємо файли з диска
const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8')
const css = read('src/style.css')
const html = read('index.html')
const ui = read('src/ui.ts')
const world = read('src/scene/world.ts')

/** тіло @media-блоку з цією умовою (порожній рядок, якщо блоку нема) */
function mediaBody(query: string): string {
  const start = css.indexOf(`@media ${query}`)
  if (start < 0) return ''
  const open = css.indexOf('{', start)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i)
  }
  return ''
}

/** CSS без тіла @media-блоку з цією умовою */
function outside(query: string): string {
  const body = mediaBody(query)
  return body ? css.replace(body, '') : css
}

/** правило з цим селектором у тексті (без урахування пробілів навколо { }) */
const hasRule = (text: string, rule: RegExp) => rule.test(text)

describe('мобільна розмітка', () => {
  it('viewport дозволяє вихід у safe-area (виріз, індикатор дому)', () => {
    expect(html).toMatch(/name="viewport"[^>]*width=device-width/)
    expect(html).toMatch(/name="viewport"[^>]*viewport-fit=cover/)
  })
})

describe('мобільні стилі (телефон, ≤640px)', () => {
  const phone = mediaBody('(max-width: 640px)')

  it('є блок для телефона', () => {
    expect(phone.length).toBeGreaterThan(0)
  })

  it('нижній ряд інструментів прокручується вбік, а не переноситься на кілька рядків', () => {
    expect(hasRule(phone, /\.bottom \.row, \.bottom \.tools \{[^}]*flex-wrap: nowrap/)).toBe(true)
    expect(hasRule(phone, /\.bottom \.row, \.bottom \.tools \{[^}]*overflow-x: auto/)).toBe(true)
  })

  it('панель статистики має обмежену висоту й ширину, щоб не закривати сцену', () => {
    expect(hasRule(phone, /\.panel\.stats \{[^}]*width: 168px/)).toBe(true)
    expect(hasRule(phone, /\.panel\.stats \{[^}]*max-height: min\(52vh, 420px\)/)).toBe(true)
  })

  it('клавіші-підказки не займають місце на екрані', () => {
    expect(hasRule(phone, /\.side \.keys \{ display: none; \}/)).toBe(true)
  })

  it('поля вводу з шрифтом 16px — інакше iOS масштабує сторінку при фокусі', () => {
    expect(hasRule(phone, /input, #pet-name, #draft-name[^{]*\{ font-size: 16px; \}/)).toBe(true)
  })

  it('нижній відступ враховує safe-area', () => {
    expect(phone).toMatch(/env\(safe-area-inset-bottom\)/)
  })

  it('вікна не виходять за екран: картка з відступами й одна колонка досягнень', () => {
    expect(hasRule(phone, /\.card \{ padding: 16px;/)).toBe(true)
    expect(hasRule(phone, /\.achievements \{ grid-template-columns: 1fr; \}/)).toBe(true)
  })
})

describe('підсвітка кнопок', () => {
  it('ефект наведення — лише в блоці (hover: hover), тож на дотик він не «липне»', () => {
    const hover = mediaBody('(hover: hover)')
    expect(hover).toMatch(/button:hover:not\(:disabled\)/)
    expect(outside('(hover: hover)')).not.toMatch(/button:hover/)
  })
})

describe('кнопки ходьби', () => {
  it('за замовчуванням сховані, а на пристрої з дотиком (pointer: coarse) показуються', () => {
    expect(outside('(pointer: coarse)')).toMatch(/\.walk \{ display: none;/)
    expect(mediaBody('(pointer: coarse)')).toMatch(/\.walk \{ display: flex; \}/)
  })

  it('ui створює чотири кнопки з тими самими клавішами, які читає сцена (WASD)', () => {
    for (const code of ['KeyA', 'KeyW', 'KeyS', 'KeyD']) {
      expect(ui).toContain(`'${code}'`)
      expect(world).toContain(`'${code}'`)
    }
    expect(ui).toMatch(/data-walk="\$\{code\}"/)
  })

  it('утримання імітує клавішу: натиснули — keydown, відпустили чи вийшли — keyup', () => {
    expect(ui).toMatch(/addEventListener\('pointerdown'[\s\S]*sendKey\(code, true\)/)
    expect(ui).toMatch(/\['pointerup', 'pointercancel', 'pointerleave'\]/)
    expect(ui).toMatch(/sendKey\(code, false\)/)
  })
})

describe('дотик на сцені', () => {
  it('один палець не крутить камеру (рука й тваринки отримують жест), два — зум і поворот', () => {
    expect(world).toMatch(/matchMedia\('\(pointer: coarse\)'\)\.matches/)
    expect(world).toMatch(/touches = \{ ONE: null, TWO: THREE\.TOUCH\.DOLLY_ROTATE \}/)
  })

  it('тіні 2048 на всіх, а слабкий пристрій знижує якість адаптивно', () => {
    expect(world).toMatch(/mapSize\.set\(2048, 2048\)/)
    expect(world).toMatch(/lowerQuality\(\)/)
  })
})
