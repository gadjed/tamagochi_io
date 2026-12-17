import { cookResult, FOODS, INGREDIENTS, ITEMS, RECIPES, SPECIES, type FoodId, type ItemId, type Species } from './config'
import type { Tool } from './scene/hand'
import { EMOTIONS, mood, TRICKS, trustLabel, type Emotion } from './sim'
import type { Save, TrickId } from './state'
import { sound } from './sound'

const TOOLS: { id: Tool; icon: string; name: string; hint: string }[] = [
  { id: 'hand', icon: '✋', name: 'Рука', hint: 'Затисни і повільно водь по тваринці, щоб погладити' },
  { id: 'food', icon: '🥕', name: 'Їжа', hint: 'Клік — покласти їжу. Затримай біля тваринки — погодувати з руки (треба довіра)' },
  { id: 'scoop', icon: '🧹', name: 'Совок', hint: 'Клік по какульці — прибрати. Затисни і водь — почистити підстилку' },
  { id: 'water', icon: '💧', name: 'Глечик', hint: 'Затисни над поїлкою, щоб налити води' },
  { id: 'feather', icon: '🪶', name: "Пір'їнка", hint: "Води пір'їнкою над підлогою — тваринка полюватиме" },
  { id: 'medicine', icon: '💊', name: 'Ліки', hint: 'Клік по хворій тваринці. Одна доза — 15 монет' },
  { id: 'carry', icon: '🫳', name: 'На руки', hint: 'Затисни на тваринці, щоб підняти, відпусти — щоб поставити (довіра від 60)' },
  { id: 'bath', icon: '🛁', name: 'Купання', hint: '' },
  { id: 'trick', icon: '🎓', name: 'Трюки', hint: 'Вибери команду. За вдалий трюк — ласощі та монети (довіра від 40)' },
]

const BARS = [
  ['satiety', '🍽️', 'Ситість'],
  ['hydration', '💧', 'Вода'],
  ['energy', '⚡', 'Енергія'],
  ['fun', '🎈', 'Веселощі'],
  ['clean', '✨', 'Чистота'],
  ['health', '❤️', "Здоров'я"],
  ['fur', '🫧', 'Шерсть'],
  ['trust', '🤝', 'Довіра'],
] as const

const TRAITS = [
  ['bravery', 'Сміливість'],
  ['curiosity', 'Цікавість'],
  ['gluttony', 'Ненажерливість'],
  ['playfulness', 'Грайливість'],
  ['affection', 'Ласкавість'],
] as const

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export function startScreen(onStart: (species: Species, name: string) => void) {
  const root = $('#start')
  root.hidden = false
  root.innerHTML = `
    <div class="card start">
      <h1>Tamagochi.io</h1>
      <p>Хто житиме у твоїй клітці?</p>
      <div class="species">
        ${(Object.keys(SPECIES) as Species[]).map((id, i) => `
          <button data-species="${id}" class="${i ? '' : 'on'}">
            <span class="big">${SPECIES[id].icon}</span>
            <b>${SPECIES[id].name}</b>
            <small>${SPECIES[id].blurb}</small>
          </button>`).join('')}
      </div>
      <input id="pet-name" maxlength="20" placeholder="Як назвемо?" />
      <button id="go" class="primary">Оселити</button>
    </div>`
  let species: Species = 'hamster'
  root.querySelectorAll<HTMLElement>('[data-species]').forEach((b) => {
    b.onclick = () => {
      species = b.dataset.species as Species
      root.querySelectorAll('[data-species]').forEach((x) => x.classList.toggle('on', x === b))
    }
  })
  const input = $<HTMLInputElement>('#pet-name')
  const go = () => {
    root.hidden = true
    onStart(species, input.value.trim() || (species === 'hamster' ? 'Бублик' : 'Пампушка'))
  }
  $('#go').onclick = go
  input.onkeydown = (e) => { if (e.key === 'Enter') go() }
}

export class UI {
  tool: Tool = 'hand'
  food: FoodId = 'pellets'
  private modal: 'shop' | 'kitchen' | 'traits' | null = null
  private pot: FoodId[] = []
  private confirmReset = false

  constructor(
    private s: Save,
    private onReset: () => void,
    private onChange: () => void,
    private onTrick: (id: TrickId) => void,
  ) {
    const hud = $('#hud')
    hud.hidden = false
    hud.innerHTML = `
      <div class="panel stats">
        <div class="head"><b>${SPECIES[s.species].icon} ${esc(s.name)}</b><span id="coins"></span></div>
        <div id="emotion"></div>
        ${BARS.map(([id, icon, name]) => `
          <div class="bar" title="${name}"><i>${icon}</i><span>${name}</span><div><em data-bar="${id}"></em></div></div>`).join('')}
        <div id="trust-label"></div>
      </div>
      <div class="side">
        <button data-modal="shop">🛒 Магазин</button>
        <button data-modal="kitchen">🍳 Кухня</button>
        <button data-modal="traits">📖 Характер</button>
        <button data-mute>${sound.muted ? '🔇 Без звуку' : '🔊 Звук'}</button>
      </div>
      <div class="bottom">
        <div id="hint"></div>
        <div id="foods" class="row"></div>
        <div id="tricks" class="row"></div>
        <div class="row tools">
          ${TOOLS.map((t, i) => `
            <button data-tool="${t.id}"><span>${t.icon}</span><small>${i + 1} · ${t.name}</small></button>`).join('')}
        </div>
      </div>
      <div id="toasts"></div>`

    hud.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button')
      if (!b) return
      if (b.dataset.tool) this.setTool(b.dataset.tool as Tool)
      if (b.dataset.food) { this.food = b.dataset.food as FoodId; this.renderFoods() }
      if (b.dataset.modal) this.open(b.dataset.modal as 'shop')
      if (b.dataset.trick) this.onTrick(b.dataset.trick as TrickId)
      if (b.dataset.mute !== undefined) b.textContent = sound.toggle() ? '🔇 Без звуку' : '🔊 Звук'
      b.blur()
    })

    const dlg = $('#modal')
    dlg.onclick = (e) => {
      if (e.target === dlg) return this.close()
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
      if (!b || b.disabled) return
      const d = b.dataset
      if (d.close !== undefined) return this.close()
      if (d.buyItem) this.buyItem(d.buyItem as ItemId)
      if (d.buyFood) this.buyFood(d.buyFood as FoodId)
      if (d.pot) { this.pot.push(d.pot as FoodId); this.render() }
      if (d.unpot !== undefined) { this.pot.splice(Number(d.unpot), 1); this.render() }
      if (d.cook !== undefined) this.cook()
      if (d.reset !== undefined) {
        if (this.confirmReset) return this.onReset()
        this.confirmReset = true
        this.render()
      }
    }

    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close()
      const t = TOOLS[Number(e.key) - 1]
      if (t && !this.modal) this.setTool(t.id)
    })

    this.setTool('hand')
  }

  setTool(t: Tool) {
    this.tool = t
    document.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t))
    $('#hint').textContent = t === 'bath'
      ? this.s.species === 'hamster'
        ? "Затисни і три тваринку — піщана ванна (хом'яків водою мити не можна)"
        : 'Затисни і три тваринку — тепла водяна ванна'
      : TOOLS.find((x) => x.id === t)!.hint
    this.renderFoods()
    this.renderTricks()
  }

  renderTricks() {
    const el = $('#tricks')
    el.hidden = this.tool !== 'trick'
    el.innerHTML = (Object.keys(TRICKS) as TrickId[]).map((id) => `
      <button data-trick="${id}">
        <span>${TRICKS[id].icon}</span><small>${TRICKS[id].name} · ${Math.round(this.s.tricks[id])}%</small>
      </button>`).join('')
  }

  count(id: FoodId) {
    return id === 'pellets' ? Infinity : (this.s.inventory[id] ?? 0)
  }

  renderFoods() {
    const el = $('#foods')
    el.hidden = this.tool !== 'food'
    if (this.count(this.food) <= 0) this.food = 'pellets'
    const ids = (Object.keys(FOODS) as FoodId[]).filter((id) => this.count(id) > 0)
    el.innerHTML = ids.map((id) => `
      <button data-food="${id}" class="${id === this.food ? 'on' : ''}" title="${FOODS[id].name}">
        <span>${FOODS[id].icon}</span><small>${id === 'pellets' ? '∞' : this.count(id)}</small>
      </button>`).join('')
  }

  update(emotion: Emotion) {
    const st = this.s.stats
    for (const [id] of BARS) {
      const v = id === 'clean' ? 100 - this.s.dirt : st[id]
      const el = $(`[data-bar="${id}"]`)
      el.style.width = `${v}%`
      el.style.background = v < 25 ? '#fa5252' : v < 55 ? '#fab005' : '#40c057'
    }
    $('#coins').textContent = `🪙 ${Math.floor(this.s.coins)}`
    $('#emotion').textContent = `${EMOTIONS[emotion].icon} ${EMOTIONS[emotion].label}`
    $('#trust-label').textContent = `${trustLabel(st.trust)} · настрій ${Math.round(mood(this.s))}%`
  }

  toast(msg: string) {
    const t = document.createElement('div')
    t.textContent = msg
    const box = $('#toasts')
    box.append(t)
    while (box.children.length > 4) box.firstElementChild!.remove()
    setTimeout(() => t.remove(), 3500)
  }

  private open(m: 'shop' | 'kitchen' | 'traits') {
    this.modal = m
    this.pot = []
    this.confirmReset = false
    this.render()
  }

  private close() {
    this.modal = null
    $('#modal').hidden = true
  }

  private buyItem(id: ItemId) {
    const it = ITEMS[id]
    if (this.s.owned.includes(id) || this.s.coins < it.price) return
    this.s.coins -= it.price
    this.s.owned.push(id)
    this.toast(`${it.icon} ${it.name} — у клітці!`)
    this.onChange()
    this.render()
  }

  private buyFood(id: FoodId) {
    if (this.s.coins < FOODS[id].price) return
    this.s.coins -= FOODS[id].price
    this.s.inventory[id] = this.count(id) + 1
    this.renderFoods()
    this.onChange()
    this.render()
  }

  private cook() {
    if (this.pot.length !== 2) return
    const [a, b] = this.pot
    const out = cookResult(a, b)
    this.s.inventory[a] = this.count(a) - 1
    this.s.inventory[b] = this.count(b) - 1
    this.s.inventory[out] = this.count(out) + 1
    const fresh = out !== 'mush' && !this.s.discovered.recipes.includes(out)
    if (fresh) this.s.discovered.recipes.push(out)
    this.toast(out === 'mush'
      ? '🫕 Вийшла каша-малаша… Спробуй інше поєднання'
      : `${FOODS[out].icon} ${fresh ? 'Новий рецепт: ' : 'Готово: '}${FOODS[out].name}`)
    this.pot = []
    this.renderFoods()
    this.onChange()
    this.render()
  }

  private render() {
    const dlg = $('#modal')
    if (!this.modal) return
    dlg.hidden = false
    const s = this.s
    let body = ''
    if (this.modal === 'shop') {
      const items = (Object.keys(ITEMS) as ItemId[]).filter((id) => !ITEMS[id].species || ITEMS[id].species === s.species)
      body = `
        <h2>🛒 Магазин <span>🪙 ${Math.floor(s.coins)}</span></h2>
        <h3>Обладнання</h3>
        <div class="list">${items.map((id) => {
          const it = ITEMS[id], own = s.owned.includes(id)
          return `<div class="row-item"><span class="ic">${it.icon}</span>
            <div><b>${it.name}</b><small>${it.desc}</small></div>
            <button data-buy-item="${id}" ${own || s.coins < it.price ? 'disabled' : ''}>${own ? 'Є' : `🪙 ${it.price}`}</button></div>`
        }).join('')}</div>
        <h3>Продукти</h3>
        <div class="list">${INGREDIENTS.map((id) => `
          <div class="row-item"><span class="ic">${FOODS[id].icon}</span>
            <div><b>${FOODS[id].name}</b><small>у запасі: ${this.count(id)}</small></div>
            <button data-buy-food="${id}" ${s.coins < FOODS[id].price ? 'disabled' : ''}>🪙 ${FOODS[id].price}</button></div>`).join('')}</div>`
    } else if (this.modal === 'kitchen') {
      const left = (id: FoodId) => this.count(id) - this.pot.filter((p) => p === id).length
      body = `
        <h2>🍳 Кухня</h2>
        <p>Поклади два продукти в каструлю.</p>
        <div class="pot">
          ${[0, 1].map((i) => this.pot[i]
            ? `<button data-unpot="${i}" title="Прибрати">${FOODS[this.pot[i]].icon}</button>`
            : '<span>?</span>').join('<i>+</i>')}
          <button class="primary" data-cook ${this.pot.length === 2 ? '' : 'disabled'}>Готувати</button>
        </div>
        <div class="grid">${INGREDIENTS.map((id) => `
          <button data-pot="${id}" ${left(id) <= 0 || this.pot.length >= 2 ? 'disabled' : ''}>
            <span>${FOODS[id].icon}</span><small>${FOODS[id].name} · ${left(id)}</small></button>`).join('')}</div>
        <h3>Книга рецептів ${s.discovered.recipes.length}/${RECIPES.length}</h3>
        <ul>${RECIPES.map((r) => s.discovered.recipes.includes(r.out)
          ? `<li>${FOODS[r.a].icon} + ${FOODS[r.b].icon} = ${FOODS[r.out].icon} ${FOODS[r.out].name}</li>`
          : '<li class="locked">❔ + ❔ = ще не відкрито</li>').join('')}</ul>`
    } else {
      const food = (known: boolean, id: FoodId) => (known ? `${FOODS[id].icon} ${FOODS[id].name}` : '❔ ще не відомо')
      body = `
        <h2>📖 ${esc(s.name)}</h2>
        ${TRAITS.map(([id, name]) => `
          <div class="bar wide"><span>${name}</span><div><em style="width:${s.traits[id]}%"></em></div><b>${s.traits[id]}</b></div>`).join('')}
        <p>Улюблена їжа: <b>${food(s.discovered.fav, s.fav)}</b></p>
        <p>Ненависна їжа: <b>${food(s.discovered.hated, s.hated)}</b></p>
        <button data-reset class="danger">${this.confirmReset
          ? `Точно? ${esc(s.name)} і весь прогрес зникнуть. Натисни ще раз`
          : 'Почати спочатку'}</button>`
    }
    dlg.innerHTML = `<div class="card"><button class="x" data-close>✕</button>${body}</div>`
  }
}
