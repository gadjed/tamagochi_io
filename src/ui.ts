import {
  CAGE_PRICE, CAGE_STYLES, CAPACITY, cookResult, EXPAND_PRICE, FOODS, INGREDIENTS, isBird, itemFits, itemInShop, ITEMS,
  isMulti, MAX_CAGES, MAX_PETS, RECIPES, shopSections, SPECIES, TABLE_STYLES, TIER_PRICE,
  type FoodId, type ItemId, type OwnedId, type ShopFilter, type Species,
} from './config'
import { getAccount, isValidEmail } from './account'
import type { Tool } from './scene/hand'
import { ACHIEVEMENTS, activeUrgent, type AchievementProgress, DAILY, type GoalEvent } from './goals'
import { describeLook, rollLook, type Look } from './look'
import {
  crowding, EMOTIONS, growth, isAdult, isNewborn, mood, pregnancyProgress, TRICKS, trustLabel, type Emotion,
} from './sim'
import { bioBlocker, getRel, homeBlocker, relKey, relLabel } from './social'
import { catSpace, FIX_PRICE, UNFIX_PRICE, fixBlocker, homeBlock, leftText, PILL_PRICE, pillLeft, takePill } from './breeding'
import { cageBlocker, cageById, canPay, pay, petById, type Pet, type Save, type Sex, type TrickId } from './state'
import { sound } from './sound'
import { CAT_ADULT, CAT_GEAR, CAT_MAX, CAT_PRICE, catPregnancy, catScale, isKitten, isNewbornCat, traitsOf, type CatGear, type CatSex } from './cats'
import { Preview } from './scene/preview'
import { copyLimit, countOf, freeCopy } from './layout'
import { cardText, familyOf, offers, rehomeBlocker, type Family } from './rehome'

const TOOLS: { id: Tool; icon: string; name: string; hint: string }[] = [
  { id: 'hand', icon: '✋', name: 'Рука', hint: 'Затисни і повільно водь по тваринці чи котику, щоб погладити. Клік — вибрати тваринку. «Характер» котика — у панелі вгорі праворуч, у групі 🐱. Затисни на предметі (миска, м\'ячик, будиночок, тарілка чи чашка в квартирі…) — переставиш, R — повернути' },
  { id: 'food', icon: '🥕', name: 'Їжа', hint: 'Клік — покласти їжу. Корм 🟤 кліком по мисці — насипати повну миску (тваринки їдять самі), сіно 🌾 по сінниці — наповнити її. Затримай біля тваринки — погодувати з руки (треба довіра)' },
  { id: 'scoop', icon: '🧹', name: 'Совок', hint: 'Клік по какульці чи залишках їжі — у совок (вміщає 10). Повний совок висип у смітник 🗑️ у кутку вітальні, подвійний клік деінде — висипле на підлогу. Затисни і водь — почистити підстилку. Клік по котику — ругати, водь поруч — прогнати' },
  { id: 'water', icon: '💧', name: 'Глечик', hint: 'Затисни над поїлкою, щоб налити води' },
  { id: 'feather', icon: '🪶', name: "Пір'їнка", hint: "Води пір'їнкою над підлогою — тваринки полюватимуть" },
  { id: 'medicine', icon: '💊', name: 'Ліки', hint: 'Клік по хворій тваринці. Одна доза — 15 монет' },
  { id: 'carry', icon: '🫳', name: 'На руки', hint: 'Затисни на тваринці чи котику, щоб підняти (довіра від 60; без довіри перший раз втече, далі дасться). Відпусти над іншою кліткою — переселиш, над підлогою — випустиш на вигул. Затисни на предметі (будиночок, колесо, миска, м\'ячик…) — переставиш: на полицю, в іншу клітку чи на підлогу. R — повернути' },
  { id: 'bath', icon: '🛁', name: 'Купання', hint: '' },
  { id: 'trick', icon: '🎓', name: 'Трюки', hint: 'Вибери команду для вибраної тваринки. За вдалий трюк — ласощі та монети (довіра від 40)' },
]

/** кнопки ходьби на телефоні: ті самі клавіші, що WASD (тримаєш — іде) */
const WALK: [string, string, string][] = [
  ['KeyA', '◀', 'Ліворуч'],
  ['KeyW', '▲', 'Вперед'],
  ['KeyS', '▼', 'Назад'],
  ['KeyD', '▶', 'Праворуч'],
]

const BARS = [
  ['satiety', '🍽️', 'Ситість'],
  ['hydration', '💧', 'Вода'],
  ['energy', '⚡', 'Енергія'],
  ['fun', '🎈', 'Веселощі'],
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

/** що характер означає для котика — одним реченням */
function catTraitNote(t: Record<(typeof TRAITS)[number][0], number>) {
  const out: string[] = []
  if (t.affection >= 65) out.push('ласкавий — довго муркоче на руках')
  else if (t.affection <= 35) out.push('гордий — гладити недовго, і шкодить частіше')
  if (t.playfulness >= 65) out.push('грайливий — ганяє іграшки й тигидиків')
  if (t.curiosity >= 65) out.push('цікавий — лазить по меблях і зазирає в клітки')
  if (t.gluttony >= 65) out.push('ненажера — рано йде до миски й випрошує')
  if (t.bravery >= 70 && t.affection < 50) out.push('задирака — частіше бʼється')
  return out.length ? `Характер: ${out.join('; ')}.` : 'Характер урівноважений: усього потроху.'
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`

export const sexIcon = (s: Sex) => (s === 'f' ? '♀' : '♂')
export const petIcon = (p: Pet) => (isAdult(p) ? SPECIES[p.species].icon : isBird(p.species) ? '🐣' : '🍼')

const BATH_HINT = {
  sand: 'Затисни і три тваринку — піщана ванна (водою їх мити не можна)',
  water: 'Затисни і три тваринку — тепла водяна ванна',
  brush: 'Затисни і розчісуй кролика щіткою (кроликів не купають)',
}

/** прогрес досягнення: «34/100» або «2:30 / 10:00» для часових */
const achieveProgressText = (p: AchievementProgress) => {
  if (!p.timed) return `${Math.min(Math.floor(p.value), p.target)}/${p.target}`
  const clock = (sec: number) => {
    const t = Math.floor(sec)
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
  }
  return `${clock(Math.min(p.value, p.target))} / ${clock(p.target)}`
}

/** кольорові кружечки окрасу */
const swatches = (l: Look) =>
  `<span class="swatches">${[l.main, l.second, l.light].map((c) => `<i style="background:${hex(c)}"></i>`).join('')}</span>`

export function startScreen(
  onStart: (species: Species, name: string, look: Look, sex: Sex) => void,
  onPreview: (species: Species, look: Look) => void,
  /** вхід за акаунтом (лише пошта, без пароля): кидає помилку, якщо збереження не знайдено */
  onLogin?: (email: string) => Promise<void>,
) {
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
      <div class="look-row">
        <small id="look-desc"></small>
        <button id="reroll" title="Інший окрас і шерсть">🎲 Інший вигляд</button>
      </div>
      <div class="sex-row">
        <button data-sex="f" class="on">♀ Дівчинка</button>
        <button data-sex="m">♂ Хлопчик</button>
      </div>
      <input id="pet-name" maxlength="20" placeholder="Як назвемо?" />
      <button id="go" class="primary">Оселити</button>
      ${onLogin ? `
      <div class="account-row">
        <button id="login-toggle" class="link">📧 Вже маєте акаунт? Увійти</button>
        <div id="login-form" class="login" hidden>
          <input id="login-email" type="email" placeholder="ваша пошта" maxlength="254" aria-label="Пошта" />
          <button id="login-go" class="primary">Увійти</button>
        </div>
        <small id="login-err" class="warn" hidden></small>
      </div>` : ''}
    </div>`
  let species: Species = 'hamster'
  let sex: Sex = 'f'
  let look = rollLook(species)
  const reroll = () => {
    look = rollLook(species)
    $('#look-desc').textContent = describeLook(look)
    onPreview(species, look)
  }
  root.querySelectorAll<HTMLElement>('[data-species]').forEach((b) => {
    b.onclick = () => {
      species = b.dataset.species as Species
      root.querySelectorAll('[data-species]').forEach((x) => x.classList.toggle('on', x === b))
      reroll()
    }
  })
  root.querySelectorAll<HTMLElement>('[data-sex]').forEach((b) => {
    b.onclick = () => {
      sex = b.dataset.sex as Sex
      root.querySelectorAll('[data-sex]').forEach((x) => x.classList.toggle('on', x === b))
    }
  })
  $('#reroll').onclick = reroll
  const input = $<HTMLInputElement>('#pet-name')
  const go = () => {
    root.hidden = true
    onStart(species, input.value.trim() || SPECIES[species].names[sex], look, sex)
  }
  $('#go').onclick = go
  input.onkeydown = (e) => { if (e.key === 'Enter') go() }
  if (onLogin) {
    const form = $('#login-form')
    const errEl = $('#login-err')
    const mail = $<HTMLInputElement>('#login-email')
    $('#login-toggle').onclick = () => {
      form.hidden = !form.hidden
      errEl.hidden = true
      if (!form.hidden) mail.focus()
    }
    const enter = async () => {
      const email = mail.value.trim()
      if (!isValidEmail(email)) {
        errEl.textContent = 'Введи пошту, з якою грав'
        errEl.hidden = false
        return
      }
      errEl.hidden = true
      const btn = $<HTMLButtonElement>('#login-go')
      btn.disabled = true
      try {
        await onLogin(email)
        root.hidden = true
      } catch (e) {
        errEl.textContent = e instanceof Error ? e.message : 'Не вийшло увійти — спробуй пізніше'
        errEl.hidden = false
      } finally {
        btn.disabled = false
      }
    }
    $('#login-go').onclick = () => void enter()
    mail.onkeydown = (e) => { if (e.key === 'Enter') void enter() }
  }
  $('#look-desc').textContent = describeLook(look)
  onPreview(species, look)
}

export interface UIHooks {
  reset(): void
  change(): void
  trick(id: TrickId): void
  goal(e: GoalEvent): void
  select(id: number): void
  adopt(species: Species, sex: Sex, look: Look, name: string): void
  /** kind: число поверхів (0 чи 1) або 'bird' — висока пташина клітка з жердинками */
  buyCage(style: number, table: number, kind: number | 'bird'): void
  expand(cageId: number): void
  addTiers(cageId: number): void
  movePet(petId: number, cageId: number): void
  goHome(petId: number): void
  rename(petId: number, name: string): void
  /** знайти місце новому предмету в клітці; рядок — чому не вийшло */
  placeNew(cageId: number, id: OwnedId): string | null
  /** новий котик у квартирі */
  buyCat(sex: CatSex): void
  /** поставити котячу річ на підлогу; рядок — чому не вийшло */
  buyGear(id: CatGear): string | null
  /** «Створити акаунт» у налаштуваннях: відкрити вікно створення акаунта */
  account(): void
  /** тваринка чи котик їде в нову родину: прибрати зі сцени */
  rehome(who: 'pet' | 'cat', id: number, family: Family): void
}

type Modal = 'shop' | 'kitchen' | 'traits' | 'goals' | 'adopt' | 'settings' | 'cat' | 'rehome' | 'farewell' | 'cards'

export class UI {
  tool: Tool = 'hand'
  food: FoodId = 'pellets'
  /** клітка, на яку дивиться камера: туди йдуть покупки */
  focusCage: number
  /** фільтр магазину: null — все, вид — його товари, 'cat' — лише котячі речі */
  private shopFilter: ShopFilter = null
  private modal: Modal | null = null
  private pot: FoodId[] = []
  private confirmReset = false
  private relT = 0
  /** яке вікно зараз на екрані: щоб знати, чи зберігати прокрутку */
  private shownModal: Modal | null = null
  private adoptDraft: { species: Species; sex: Sex; look: Look; name: string } | null = null
  private petsKey = ''
  /** котик, чий «Характер» відкрито */
  private catId = 0
  /** кому шукаємо родину: анкети (щоб не мінялися при перемальовуванні) і обрана */
  private rehome: { who: 'pet' | 'cat'; id: number; offers: { family: Family; fit: number }[]; pick?: Family } | null = null
  /** скільки листівок ще не прочитано */
  unread = 0
  /** тваринка чи котик крупним планом у «Характері» */
  private preview = new Preview()

  constructor(private s: Save, private h: UIHooks) {
    this.focusCage = s.cages[0].id
    const hud = $('#hud')
    hud.hidden = false
    hud.innerHTML = `
      <div class="panel stats">
        <div id="pet-tabs"></div>
        <div class="head"><b id="pet-title"></b><span id="coins"></span></div>
        <div id="emotion"></div>
        <div id="age-line"></div>
        ${BARS.map(([id, icon, name]) => `
          <div class="bar" title="${name}"><i>${icon}</i><span>${name}</span><div><em data-bar="${id}"></em></div></div>`).join('')}
        <div class="bar" id="preg-bar" title="Вагітність"><i>🤰</i><span>Вагітність</span><div><em data-bar="preg"></em></div></div>
        <div id="trust-label"></div>
        <div class="cage-box">
          <div id="cage-title"></div>
          <div class="bar" title="Чистота клітки"><i>✨</i><span>Чистота</span><div><em data-bar="clean"></em></div></div>
          <div class="bar" title="Тіснота: скільки місць зайнято"><i>📦</i><span>Тіснота</span><div><em data-bar="crowd"></em></div></div>
        </div>
      </div>
      <div class="side">
        <button data-modal="shop">🛒 Магазин</button>
        <button data-modal="kitchen">🍳 Кухня</button>
        <button data-modal="goals">🏆 Завдання <span id="goals-badge"></span></button>
        <button data-modal="traits">📖 Характер</button>
        <button data-mute>${sound.muted ? '🔇 Без звуку' : '🔊 Звук'}</button>
        <button data-modal="cards" id="cards-btn" hidden>📮 Листівки <span id="cards-badge"></span></button>
        <button data-modal="settings">⚙️ Налаштування</button>
        <small class="keys">WASD — ходити · C — присісти<br>Q / E — повернути погляд<br>Z / X — нахилити (згори / збоку)<br>R — повернути предмет у руці<br>ПКМ — обертати · коліщатко — зум</small>
      </div>
      <div class="bottom">
        <div id="hint"></div>
        <div class="row walk">
          ${WALK.map(([code, icon, name]) => `<button data-walk="${code}" aria-label="${name}" title="${name}">${icon}</button>`).join('')}
        </div>
        <div id="foods" class="row"></div>
        <div id="tricks" class="row"></div>
        <div class="row tools">
          ${TOOLS.map((t, i) => `
            <button data-tool="${t.id}"><span>${t.icon}</span><small>${i + 1} · ${t.name}</small>${t.id === 'scoop' ? '<b class="load" id="scoop-load"></b>' : ''}</button>`).join('')}
        </div>
      </div>
      <div id="toasts"></div>`

    hud.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button')
      if (!b) return
      if (b.dataset.tool) this.setTool(b.dataset.tool as Tool)
      if (b.dataset.food) { this.food = b.dataset.food as FoodId; this.renderFoods() }
      if (b.dataset.modal) this.open(b.dataset.modal as Modal)
      if (b.dataset.trick) this.h.trick(b.dataset.trick as TrickId)
      if (b.dataset.pet) this.h.select(Number(b.dataset.pet))
      if (b.dataset.catTab) this.openCat(Number(b.dataset.catTab))
      if (b.dataset.mute !== undefined) b.textContent = sound.toggle() ? '🔇 Без звуку' : '🔊 Звук'
      b.blur()
    })

    // утримання кнопки ходьби — те саме, що утримання клавіші: сцена сама читає клавіатуру
    const sendKey = (code: string, down: boolean) =>
      dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    hud.querySelectorAll<HTMLElement>('[data-walk]').forEach((b) => {
      const code = b.dataset.walk!
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); sendKey(code, true) })
      for (const end of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(end, () => sendKey(code, false))
    })

    const dlg = $('#modal')
    // повзунки творчого режиму: значення — одразу, збереження — коли відпустили
    dlg.oninput = (e) => {
      const el = e.target as HTMLInputElement
      if (el.type !== 'range') return
      const v = Number(el.value)
      const p = this.pet
      if (el.dataset.stat) (p.stats as unknown as Record<string, number>)[el.dataset.stat] = v
      if (el.dataset.trait) (p.traits as unknown as Record<string, number>)[el.dataset.trait] = v
      if (el.dataset.clean) cageById(this.s, p.cage).dirt = 100 - v
      if (el.dataset.relv) {
        const o = petById(this.s, Number(el.dataset.relv))
        if (o) {
          this.s.relations[relKey(p.id, o.id)] = v
          this.liveRels()
        }
        return
      }
      const out = el.nextElementSibling
      if (out) out.textContent = String(v)
    }
    dlg.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.target as HTMLElement).id === 'rename-pet') this.rename()
      if (e.key === 'Enter' && (e.target as HTMLElement).id === 'rename-cat') this.renameCat()
    }
    dlg.onchange = (e) => {
      if ((e.target as HTMLInputElement).type === 'range') this.h.change()
    }
    dlg.onclick = (e) => {
      if (e.target === dlg) return this.close()
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
      if (!b || b.disabled) return
      const d = b.dataset
      if (d.close !== undefined) return this.close()
      if (d.filter !== undefined) {
        this.shopFilter = d.filter === 'all' ? null : d.filter === 'cat' ? 'cat' : (d.filter as Species)
        this.render()
      }
      if (d.buyItem) this.buyItem(d.buyItem as ItemId)
      if (d.buyFood) this.buyFood(d.buyFood as FoodId)
      if (d.buyCat) this.buyCat(d.buyCat as CatSex)
      if (d.buyGear) this.buyGear(d.buyGear as CatGear)
      if (d.pot) { this.pot.push(d.pot as FoodId); this.render() }
      if (d.unpot !== undefined) { this.pot.splice(Number(d.unpot), 1); this.render() }
      if (d.cook !== undefined) this.cook()
      if (d.free !== undefined) {
        this.s.settings = { ...this.s.settings, free: !this.s.settings?.free }
        this.toast(this.s.settings.free ? '🎨 Творчий режим: усе безкоштовне, показники — повзунками в «Характері»' : '🪙 Звичайна гра: покупки знову за монети')
        this.h.change()
        this.render()
      }
      if (d.noBreed !== undefined) {
        const off = !this.s.settings?.noBreed
        this.s.settings = { ...this.s.settings, noBreed: off }
        this.toast(off
          ? '🚫 Малюків більше не буде: пари обіймаються й муркочуть, але не заводять малюків. Хто вже вагітна — народить'
          : '🍼 Малюки знову можливі: закохані пари заводять малюків і кошенят')
        this.h.change()
        this.render()
      }
      if (d.buyPill !== undefined) this.buyPill()
      if (d.fixPet) this.fix('pet', Number(d.fixPet))
      if (d.fixCat) this.fix('cat', Number(d.fixCat))
      if (d.unfixPet) this.unfix('pet', Number(d.unfixPet))
      if (d.unfixCat) this.unfix('cat', Number(d.unfixCat))
      if (d.muteSet !== undefined) {
        sound.toggle()
        const mb = document.querySelector<HTMLElement>('[data-mute]')
        if (mb) mb.textContent = sound.muted ? '🔇 Без звуку' : '🔊 Звук'
        this.render()
      }
      if (d.expand !== undefined) { this.h.expand(this.focusCage); this.render() }
      if (d.buyCage !== undefined) { this.h.buyCage(Math.floor(Math.random() * CAGE_STYLES.length), Math.floor(Math.random() * TABLE_STYLES.length), d.buyCage === 'bird' ? 'bird' : Number(d.buyCage)); this.close() }
      if (d.tiers !== undefined) { this.h.addTiers(this.focusCage); this.render() }
      if (d.home !== undefined) { this.h.goHome(this.s.selected); this.render() }
      if (d.adopt) this.startAdopt(d.adopt as Species)
      if (d.draftSex) { this.adoptDraft!.sex = d.draftSex as Sex; this.render() }
      if (d.draftReroll !== undefined) { this.adoptDraft!.look = rollLook(this.adoptDraft!.species); this.render() }
      if (d.draftGo !== undefined) this.finishAdopt()
      if (d.move) { this.h.movePet(this.s.selected, Number(d.move)); this.render() }
      if (d.selectPet) { this.h.select(Number(d.selectPet)); this.render() }
      if (d.rename !== undefined) this.rename()
      if (d.renameCat !== undefined) this.renameCat()
      if (d.openCat) this.openCat(Number(d.openCat))
      if (d.findHome) this.startRehome(d.findHome as 'pet' | 'cat', Number(d.homeId))
      if (d.pickFamily && this.rehome) {
        this.rehome.pick = this.rehome.offers.find((o) => o.family.id === d.pickFamily)?.family
        this.modal = 'farewell'
        this.render()
      }
      if (d.rehomeBack !== undefined && this.rehome) { this.rehome.pick = undefined; this.modal = 'rehome'; this.render() }
      if (d.farewell !== undefined) this.farewell()
      if (d.account !== undefined) this.h.account()
      if (d.reset !== undefined) {
        if (this.confirmReset) return this.h.reset()
        this.confirmReset = true
        this.render()
      }
    }
    dlg.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement
      if (el.id === 'draft-name' && this.adoptDraft) this.adoptDraft.name = el.value
    })

    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest?.('input')) return
      if (e.key === 'Escape') this.close()
      const t = TOOLS[Number(e.key) - 1]
      if (t && !this.modal) this.setTool(t.id)
    })

    this.setTool('hand')
    this.renderGoals()
    this.renderPets()
    this.renderCards()
  }

  get pet() {
    return petById(this.s, this.s.selected) ?? this.s.pets[0]
  }

  setTool(t: Tool) {
    this.tool = t
    document.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t))
    $('#hint').textContent = t === 'bath' ? BATH_HINT[SPECIES[this.pet.species].bath] : TOOLS.find((x) => x.id === t)!.hint
    this.renderFoods()
    this.renderTricks()
  }

  /** вкладки тваринок; перемальовуються лише коли щось змінилось */
  renderPets(force = false) {
    const s = this.s
    const key = s.selected + '|' + s.pets.map((p) => `${p.id}${p.name}${isAdult(p)}${!!p.pregnancy}${p.cage}${!!p.roam}`).join() +
      '|' + (s.cats ?? []).map((c) => `${c.id}${c.name}${isKitten(c)}${!!c.pregnancy}`).join()
    if (!force && key === this.petsKey) return
    this.petsKey = key
    const byCage = s.cages.map((c) => s.pets.filter((p) => p.cage === c.id))
    $('#pet-tabs').innerHTML = byCage.map((list, i) => list.length
      ? `<div class="tab-group"><small>№${s.cages[i].slot + 1}</small>${list.map((p) => `
          <button data-pet="${p.id}" class="${p.id === s.selected ? 'on' : ''}" title="${esc(p.name)}">
            ${petIcon(p)}<span>${esc(p.name)}</span><em class="sex-${p.sex}">${sexIcon(p.sex)}</em>${p.pregnancy ? '🤰' : ''}${p.roam ? '🐾' : ''}
          </button>`).join('')}</div>`
      : '').join('') + (s.cats?.length
      ? `<div class="tab-group cats"><small title="Котики — тицьни, щоб відкрити характер">🐱</small>${s.cats.map((c) => `
          <button data-cat-tab="${c.id}" title="${esc(c.name)} — характер">
            ${isKitten(c) ? '🐈' : '🐱'}<span>${esc(c.name)}</span><em class="sex-${c.sex}">${sexIcon(c.sex)}</em>${c.pregnancy ? '🤰' : ''}
          </button>`).join('')}</div>`
      : '')
    const p = this.pet
    $('#pet-title').textContent = `${SPECIES[p.species].icon} ${p.name} ${sexIcon(p.sex)}`
    this.setTool(this.tool)
  }

  renderTricks() {
    const el = $('#tricks')
    el.hidden = this.tool !== 'trick'
    const p = this.pet
    el.innerHTML = (Object.keys(TRICKS) as TrickId[]).map((id) => `
      <button data-trick="${id}">
        <span>${TRICKS[id].icon}</span><small>${TRICKS[id].name} · ${Math.round(p.tricks[id])}%</small>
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

  private setBar(id: string, v: number, invert = false) {
    const el = $(`[data-bar="${id}"]`)
    el.style.width = `${Math.min(100, v)}%`
    const good = invert ? 100 - v : v
    el.style.background = good < 25 ? '#fa5252' : good < 55 ? '#fab005' : '#40c057'
  }

  /** розділ «Стосунки» у відкритому «Характері» — наживо, без перемальовування всього вікна */
  liveRels() {
    if (this.modal !== 'traits') return
    const s = this.s, p = this.pet
    document.querySelectorAll<HTMLElement>('#modal [data-rel]').forEach((row) => {
      const o = petById(s, Number(row.dataset.rel))
      if (!o) return
      const v = getRel(s, p, o)
      const l = relLabel(v)
      const em = row.querySelector<HTMLElement>('.relbar em')
      if (em) em.style.left = `${(v + 100) / 2}%`
      const range = row.querySelector<HTMLInputElement>('input[type=range]')
      if (range && document.activeElement !== range) range.value = String(Math.round(v))
      const lab = row.querySelector<HTMLElement>('.rel-l')
      if (lab) {
        lab.textContent = `${l.icon} ${l.text}${s.settings?.free ? ` · ${Math.round(v)}` : ''}`
        lab.title = String(Math.round(v))
      }
      const n = row.querySelector<HTMLElement>('.rel-n')
      if (n) n.innerHTML = this.relNote(p, o, v)
    })
  }

  private relNote(p: Pet, o: Pet, v: number) {
    const s = this.s
    const same = o.cage === p.cage
    const bio = bioBlocker(s, p, o)
    const home = homeBlocker(s, p, o)
    if (same && o.species !== p.species) return '<small class="warn">Різні види — розсели!</small>'
    if (same && v <= -25) return '<small class="warn">Сваряться! Розсели в різні клітки</small>'
    if (!bio && home) return `<small>💞 Малюків не буде: ${home}</small>`
    if (!bio) return '<small class="love">💕 Можуть мати малюків</small>'
    if (!same) return `<small>живе в клітці №${cageById(s, o.cage).slot + 1}</small>`
    return ''
  }

  update(emotion: Emotion) {
    if ((this.relT = (this.relT ?? 0) + 1) % 30 === 0) this.liveRels()
    const p = this.pet
    const st = p.stats
    for (const [id] of BARS) this.setBar(id, st[id])
    const c = cageById(this.s, p.cage)
    this.setBar('clean', 100 - c.dirt)
    const crowd = crowding(this.s, c)
    this.setBar('crowd', crowd * 75, true)
    const used = Math.round(crowd * CAPACITY[c.size] * 10) / 10
    $('#cage-title').innerHTML = p.roam
      ? `🐾 На вигулі · дім — клітка №${c.slot + 1}`
      : `Клітка №${c.slot + 1}${c.tiers ? ' 🪜' : ''} · місць ${used}/${CAPACITY[c.size]}${crowd > 1 ? ' · <b class="warn">тісно!</b>' : ''}`
    $('#preg-bar').hidden = !p.pregnancy
    if (p.pregnancy) {
      const el = $('[data-bar="preg"]')
      el.style.width = `${pregnancyProgress(p) * 100}%`
      el.style.background = '#f783ac'
    }
    $('#age-line').textContent = isAdult(p)
      ? `${p.sex === 'f' ? 'Доросла' : 'Дорослий'}${p.pregnancy ? (isBird(p.species) ? ' · скоро знесе яйця' : ' · чекає малюків') : ''}`
      : isBird(p.species)
        ? `🐣 Пташеня · підросло на ${Math.round(growth(p) * 100)}%`
        : isNewborn(p)
        ? `🍼 Малюк · п'є мамине молоко · підріс на ${Math.round(growth(p) * 100)}%`
        : `Підліток · їсть корм · підріс на ${Math.round(growth(p) * 100)}%`
    $('#coins').textContent = this.s.settings?.free ? '🪙 ∞' : `🪙 ${Math.floor(this.s.coins)}`
    $('#emotion').textContent = `${EMOTIONS[emotion].icon} ${EMOTIONS[emotion].label}`
    $('#trust-label').textContent = `${trustLabel(st.trust)} · настрій ${Math.round(mood(p, c))}%`
    this.renderPets()
  }

  /** значок на кнопці; у відкритому вікні — лише смужки прогресу, щоб не збивати прокрутку */
  renderGoals(full = false) {
    const g = this.s.goals
    const done = g.tasks.filter((t) => t.done).length
    const badge = $('#goals-badge')
    const urgent = activeUrgent(this.s).length
    // термінові — червоним лічильником, поки висять; інакше — денні
    if (urgent) {
      badge.textContent = `⚠️ ${urgent}`
      badge.className = 'badge warn'
    } else {
      badge.textContent = `${done}/${g.tasks.length}`
      badge.className = done === g.tasks.length ? 'badge ok' : 'badge'
    }
    if (this.modal !== 'goals') return
    if (full) return this.render()
    g.tasks.forEach((t, i) => {
      const el = document.querySelector<HTMLElement>(`[data-task="${i}"]`)
      if (!el) return
      const def = DAILY[t.id]
      el.querySelector<HTMLElement>('em')!.style.width = `${(t.progress / def.target) * 100}%`
      el.querySelector('small')!.textContent = this.progressText(t.progress, def.target, def.event)
    })
  }

  private progressText(p: number, target: number, e: GoalEvent) {
    const timed = e === 'pet' || e === 'play' || e === 'bath' || e === 'carry' || e === 'roam'
    return `${Math.floor(p)}/${target}${timed ? ' с' : ''}`
  }

  /** скільки назбирано в совку: значок на кнопці */
  scoopLoad(n: number, cap: number) {
    const el = document.getElementById('scoop-load')
    if (!el) return
    el.textContent = n ? `${n}/${cap}` : ''
    el.classList.toggle('full', n >= cap)
  }

  toast(msg: string) {
    const t = document.createElement('div')
    t.textContent = msg
    const box = $('#toasts')
    box.append(t)
    while (box.children.length > 4) box.firstElementChild!.remove()
    setTimeout(() => t.remove(), 4000)
  }

  open(m: Modal) {
    this.modal = m
    this.pot = []
    this.confirmReset = false
    this.render()
  }

  private close() {
    this.modal = null
    this.shownModal = null
    this.adoptDraft = null
    $('#modal').hidden = true
  }

  /** перемалювати відкрите вікно, якщо воно залежить від стану */
  refresh() {
    const active = document.activeElement as HTMLInputElement | null
    if (active?.type === 'range' || active?.id === 'rename-pet' || active?.id === 'rename-cat') return
    if (this.modal === 'traits' || this.modal === 'shop' || this.modal === 'settings' || this.modal === 'cat') this.render()
  }

  private get cage() {
    return cageById(this.s, this.focusCage)
  }

  private buyItem(id: ItemId) {
    const it = ITEMS[id]
    const c = this.cage
    // гамаків, гризаків, лежанок і хаток може бути кілька — скільки вміщає клітка
    const slot = freeCopy(c, id)
    if (!slot || !canPay(this.s, it.price)) return
    const no = this.h.placeNew(c.id, slot)
    if (no) return this.toast(no)
    pay(this.s, it.price)
    c.owned.push(slot)
    const n = countOf(c, id)
    this.toast(`${it.icon} ${it.name}${n > 1 ? ` (${n}-й)` : ''} — у клітці №${c.slot + 1}! Переставити можна рукою 🫳`)
    this.h.change()
    this.render()
  }

  private buyCat(sex: CatSex) {
    if (this.s.cats.length >= CAT_MAX || !canPay(this.s, CAT_PRICE)) return
    pay(this.s, CAT_PRICE)
    this.h.buyCat(sex)
    this.h.change()
    this.render()
  }

  private buyGear(id: CatGear) {
    const g = CAT_GEAR[id]
    if (!canPay(this.s, g.price)) return
    const no = this.h.buyGear(id)
    if (no) return this.toast(no)
    pay(this.s, g.price)
    this.toast(`${g.icon} ${g.name} — у квартирі! Переставити можна рукою ✋`)
    this.h.change()
    this.render()
  }

  private buyPill() {
    if (!canPay(this.s, PILL_PRICE)) return
    pay(this.s, PILL_PRICE)
    takePill(this.s)
    this.toast(`💊 Антизаплідні таблетки діють ще ${leftText(pillLeft(this.s))} — для всіх тваринок і котиків. Вагітність, що вже почалась, не перериває`)
    this.h.change()
    this.render()
  }

  /** стерилізація у ветеринара: назавжди, малюків від неї вже не буде */
  private fix(kind: 'pet' | 'cat', id: number) {
    const a = kind === 'pet' ? petById(this.s, id) : this.s.cats.find((c) => c.id === id)
    if (!a || fixBlocker(a) || !canPay(this.s, FIX_PRICE[kind])) return
    pay(this.s, FIX_PRICE[kind])
    a.fixed = true
    this.toast(`🩺 ${a.name} — стерилізовано. Малюків не буде, а ${kind === 'cat' ? 'бійок стане менше' : 'сварок стане менше'}`)
    this.h.goal('fix')
    this.h.change()
    this.render()
  }

  /** скасувати стерилізацію у ветеринара: малюки знову можливі */
  private unfix(kind: 'pet' | 'cat', id: number) {
    const a = kind === 'pet' ? petById(this.s, id) : this.s.cats.find((c) => c.id === id)
    if (!a?.fixed || !canPay(this.s, UNFIX_PRICE[kind])) return
    pay(this.s, UNFIX_PRICE[kind])
    a.fixed = false
    this.toast(`🩺 ${a.name}: стерилізацію скасовано — малюки знову можливі`)
    this.h.change()
    this.render()
  }

  private buyFood(id: FoodId) {
    if (!canPay(this.s, FOODS[id].price)) return
    pay(this.s, FOODS[id].price)
    this.s.inventory[id] = this.count(id) + 1
    this.renderFoods()
    this.h.change()
    this.render()
  }

  private startAdopt(species: Species) {
    this.adoptDraft = { species, sex: Math.random() < 0.5 ? 'f' : 'm', look: rollLook(species), name: '' }
    this.modal = 'adopt'
    this.render()
  }

  private finishAdopt() {
    const d = this.adoptDraft
    if (!d) return
    const name = d.name.trim() || SPECIES[d.species].names[d.sex]
    this.h.adopt(d.species, d.sex, d.look, name)
    this.close()
  }

  private cook() {
    if (this.pot.length !== 2) return
    const [a, b] = this.pot
    const out = cookResult(a, b)
    this.s.inventory[a] = this.count(a) - 1
    this.s.inventory[b] = this.count(b) - 1
    this.s.inventory[out] = this.count(out) + 1
    const fresh = out !== 'mush' && !this.s.recipes.includes(out)
    if (fresh) this.s.recipes.push(out)
    if (out !== 'mush') this.h.goal('cook')
    this.toast(out === 'mush'
      ? '🫕 Вийшла каша-малаша… Спробуй інше поєднання'
      : `${FOODS[out].icon} ${fresh ? 'Новий рецепт: ' : 'Готово: '}${FOODS[out].name}`)
    this.pot = []
    this.renderFoods()
    this.h.change()
    this.render()
  }

  private render() {
    const dlg = $('#modal')
    if (!this.modal) return
    dlg.hidden = false
    const s = this.s
    let body = ''
    if (this.modal === 'shop') body = this.shopBody()
    else if (this.modal === 'adopt') body = this.adoptBody()
    else if (this.modal === 'kitchen') {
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
        <h3>Книга рецептів ${s.recipes.length}/${RECIPES.length}</h3>
        <ul>${RECIPES.map((r) => s.recipes.includes(r.out)
          ? `<li>${FOODS[r.a].icon} + ${FOODS[r.b].icon} = ${FOODS[r.out].icon} ${FOODS[r.out].name}</li>`
          : '<li class="locked">❔ + ❔ = ще не відкрито</li>').join('')}</ul>`
    } else if (this.modal === 'settings') {
      const free = !!s.settings?.free
      const email = getAccount()
      body = `
        <h2>⚙️ Налаштування</h2>
        <div class="list">
          <div class="row-item"><span class="ic">🎨</span>
            <div><b>Творчий режим</b><small>Усе в магазині безкоштовне, а в «Характері» повзунками можна змінювати показники тваринки й чистоту клітки</small></div>
            <button data-free>${free ? '✅ Увімкнено' : 'Вимкнено'}</button></div>
          <div class="row-item"><span class="ic">${s.settings?.noBreed ? '🚫' : '🍼'}</span>
            <div><b>Малюки й кошенята</b><small>${s.settings?.noBreed
              ? '<span class="warn">Вимкнено: пари обіймаються й муркочуть, але малюків не заводять — ні тваринки, ні котики.</span> Хто вже вагітна — народить'
              : 'Закохані пари заводять малюків і кошенят. Вимкни, якщо тваринок уже досить. Замість цього можна стерилізувати окремих чи дати таблетки в магазині'}</small></div>
            <button data-no-breed>${s.settings?.noBreed ? '🚫 Вимкнено' : '✅ Увімкнено'}</button></div>
          <div class="row-item"><span class="ic">☁️</span>
            <div><b>Акаунт</b><small>${email
              ? `Прогрес зберігається на сервері · ${esc(email)}`
              : 'Прогрес зберігається на сервері — і за тією ж поштою можна грати з будь-якого пристрою. Бонус за створення: 100 монет'}</small></div>
            <button data-account>Створити акаунт</button></div>
          <div class="row-item"><span class="ic">${sound.muted ? '🔇' : '🔊'}</span>
            <div><b>Звук</b><small>Голоси тваринок і котика</small></div>
            <button data-mute-set>${sound.muted ? 'Вимкнено' : '✅ Увімкнено'}</button></div>
        </div>
        <button data-reset class="danger">${this.confirmReset
          ? 'Точно? Усі тваринки і весь прогрес зникнуть. Натисни ще раз'
          : 'Почати спочатку'}</button>`
    } else if (this.modal === 'goals') {
      const g = s.goals
      const got = g.achievements.length, all = Object.keys(ACHIEVEMENTS).length
      body = `
        <h2>🏆 Завдання</h2>
        ${activeUrgent(s).length ? `<h3>⚠️ Термінове</h3><div class="list">${activeUrgent(s).map((u) => `<div class="row-item task urgent">
            <span class="ic">⚠️</span><div><b>${u.text}</b></div>
            <span class="reward">🪙 ${u.reward}</span></div>`).join('')}</div>` : ''}
        <h3>Сьогодні${g.streak ? ` · 🔥 серія ${g.streak} дн.` : ''}</h3>
        <div class="list">${g.tasks.map((t, i) => {
          const def = DAILY[t.id]
          return `<div class="row-item task ${t.done ? 'done' : ''}" data-task="${i}">
            <span class="ic">${t.done ? '✅' : '🎯'}</span>
            <div><b>${def.text}</b><div class="bar-mini"><em style="width:${(t.progress / def.target) * 100}%"></em></div>
              <small>${this.progressText(t.progress, def.target, def.event)}</small></div>
            <span class="reward">🪙 ${def.reward}</span></div>`
        }).join('')}</div>
        <p>${g.dayDone
          ? '🌟 Серію продовжено! Виконані завдання замінюються новими — виконуй, скільки хочеш, за монети.'
          : 'Виконай усі завдання — отримаєш бонус за день і одразу нові завдання.'}</p>
        <h3>Досягнення ${got}/${all}</h3>
        <div class="achievements">${Object.entries(ACHIEVEMENTS).map(([id, a]) => {
          const has = g.achievements.includes(id)
          const p = a.progress(s)
          const pct = Math.min(100, (p.value / p.target) * 100)
          return `<div class="ach ${has ? 'got' : ''}" title="${a.desc} · 🪙 ${a.reward}">
            <span>${has ? a.icon : '🔒'}</span>
            <div class="ach-body"><b>${a.name}</b><small>${a.desc}</small>
              <div class="bar-mini"><em style="width:${pct}%"></em></div>
              <small class="ach-count">${has ? '✅ Виконано' : achieveProgressText(p)}</small></div></div>`
        }).join('')}</div>`
    } else if (this.modal === 'cat') body = this.catBody()
    else if (this.modal === 'rehome') body = this.rehomeBody()
    else if (this.modal === 'farewell') body = this.farewellBody()
    else if (this.modal === 'cards') body = this.cardsBody()
    else body = this.traitsBody()
    // те саме вікно перемальовується (купівля, повзунки) — прокрутка лишається, де була
    const old = dlg.querySelector<HTMLElement>('.card')
    const keep = old && this.shownModal === this.modal ? old.scrollTop : 0
    dlg.innerHTML = `<div class="card"><button class="x" data-close>✕</button>${body}</div>`
    dlg.querySelector<HTMLElement>('.card')!.scrollTop = keep
    this.shownModal = this.modal
    this.mountPreview()
  }

  /** «Характер» котика: кнопка котика в панелі вгорі (група 🐱) */
  openCat(id: number) {
    if (!this.s.cats.some((c) => c.id === id)) return
    this.catId = id
    this.open('cat')
  }

  /** полотно прев'ю — у слот щойно намальованого вікна */
  private mountPreview() {
    const slot = document.querySelector<HTMLElement>('#modal .preview-slot')
    if (!slot) return
    const r = this.rehome
    const asPet = this.modal === 'traits' || ((this.modal === 'rehome' || this.modal === 'farewell') && r?.who === 'pet')
    const asCat = this.modal === 'cat' || ((this.modal === 'rehome' || this.modal === 'farewell') && r?.who === 'cat')
    if (asPet) {
      const p = this.modal === 'traits' ? this.pet : petById(this.s, r!.id)
      if (!p) return
      this.preview.show({
        kind: 'pet', key: `p${p.id}:${isAdult(p) ? 1 : Math.round(growth(p) * 10)}`, species: p.species, look: p.look,
        growth: growth(p), fur: p.stats.fur, belly: pregnancyProgress(p),
      })
    } else if (asCat) {
      const c = this.s.cats.find((x) => x.id === (this.modal === 'cat' ? this.catId : r!.id))
      if (!c) return
      this.preview.show({ kind: 'cat', key: `c${c.id}:${Math.round(catScale(c) * 10)}`, seed: c.seed, scale: catScale(c) })
    }
    slot.append(this.preview.canvas)
  }

  /** почати пошук родини: три анкети */
  private startRehome(who: 'pet' | 'cat', id: number) {
    const p = who === 'pet' ? petById(this.s, id) : undefined
    const c = who === 'cat' ? this.s.cats.find((x) => x.id === id) : undefined
    const w = p ? { kind: 'pet' as const, pet: p } : c ? { kind: 'cat' as const, cat: c } : null
    if (!w) return
    const no = rehomeBlocker(this.s, w)
    if (no) return this.toast(`🏡 Поки не можна: ${no}`)
    this.rehome = { who, id, offers: offers(p ? p.traits : traitsOf(c!)) }
    this.modal = 'rehome'
    this.render()
  }

  private rehomeName() {
    const r = this.rehome
    if (!r) return ''
    return (r.who === 'pet' ? petById(this.s, r.id)?.name : this.s.cats.find((c) => c.id === r.id)?.name) ?? ''
  }

  private rehomeBody() {
    const r = this.rehome
    if (!r) return ''
    const name = esc(this.rehomeName())
    const best = Math.max(...r.offers.map((o) => o.fit))
    return `
      <div class="preview-slot"></div>
      <h2>🏡 Нова родина для ${name}</h2>
      <p class="muted">Ці родини написали листи — мріють забрати ${name} до себе. Обери, кому довіриш. Монет за це не буде: головне, щоб там було добре. А звідти писатимуть листівки 📮</p>
      <div class="list families">${r.offers.map((o) => `
        <div class="row-item family">
          <span class="ic">${o.family.icon}</span>
          <div><b>${o.family.name}</b><small>${o.family.about}</small>
            <div class="bar-mini"><em style="width:${o.fit}%"></em></div>
            <small>${o.fit === best ? '💚 Найкраще пасує характеру' : o.fit >= 60 ? '🙂 Пасує' : '🤔 Пасує не дуже'} · ${o.fit}%</small></div>
          <button data-pick-family="${o.family.id}">Обрати</button>
        </div>`).join('')}
      </div>`
  }

  private farewellBody() {
    const r = this.rehome
    const f = r?.pick
    if (!r || !f) return ''
    const name = esc(this.rehomeName())
    return `
      <div class="preview-slot"></div>
      <h2>👋 ${name} їде до: ${f.icon} ${f.name}</h2>
      <p>${f.about}.</p>
      <p class="muted">Наостанок можна погладити й сказати «бувай». Перша листівка прийде вже скоро — подивишся, як ${name} живеться.</p>
      <div class="row">
        <button class="primary" data-farewell>🧺💕 Попрощатися</button>
        <button data-rehome-back>Інша родина</button>
        <button data-close>Передумати</button>
      </div>`
  }

  private farewell() {
    const r = this.rehome
    if (!r?.pick) return
    const name = this.rehomeName()
    this.h.rehome(r.who, r.id, r.pick)
    this.toast(`🧺💕 ${name} поїхала до: ${r.pick.icon} ${r.pick.name}. Чекай листівку 📮`)
    this.rehome = null
    this.close()
  }

  /** альбом листівок від тих, хто поїхав у нові родини */
  private cardsBody() {
    const list = [...(this.s.rehomed ?? [])].reverse()
    this.unread = 0
    this.renderCards()
    const date = (ms: number) => new Date(ms).toLocaleString('uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    return `
      <h2>📮 Листівки</h2>
      ${list.length ? list.map((r) => {
        const f = familyOf(r.family)
        return `<div class="postcard">
          <b>${f.icon} ${esc(r.name)} — у ${f.name}</b>
          ${r.cards.length
            ? [...r.cards].reverse().map((c) => `<p>💌 ${esc(cardText(r, c.joy))}<br><small class="muted">${date(c.at)}</small></p>`).join('')
            : '<p class="muted">Листівка вже в дорозі…</p>'}
        </div>`
      }).join('') : '<p class="muted">Поки порожньо. Коли знайдеш комусь нову родину, звідти писатимуть сюди.</p>'}`
  }

  /** кнопка «Листівки»: видно, коли хтось уже поїхав; значок — скільки нових */
  renderCards() {
    const b = document.querySelector<HTMLElement>('#cards-btn')
    if (!b) return
    b.hidden = !this.s.rehomed?.length
    const badge = document.querySelector<HTMLElement>('#cards-badge')
    if (badge) badge.textContent = this.unread ? String(this.unread) : ''
  }

  private catBody() {
    const s = this.s
    const c = s.cats.find((x) => x.id === this.catId)
    if (!c) return '<p>Котика вже нема</p>'
    const mom = c.mom ? s.cats.find((x) => x.id === c.mom) : undefined
    const kids = s.cats.filter((k) => k.mom === c.id)
    const st = c.stats
    const T = traitsOf(c)
    const bar = (icon: string, name: string, v: number) =>
      `<div class="bar wide"><span>${icon} ${name}</span><div><em style="width:${Math.round(v)}%"></em></div><b>${Math.round(v)}</b></div>`
    const age = isKitten(c)
      ? `${isNewbornCat(c) ? '🍼 малюк — п\'є мамине молоко, від мами ні на крок' : 'кошеня — уже їсть корм'}, підросло на ${Math.round(((c.age ?? CAT_ADULT) / CAT_ADULT) * 100)}%`
      : 'дорослий вік'
    return `
      <div class="preview-slot"></div>
      <h2>🐈 ${esc(c.name)} ${sexIcon(c.sex)}</h2>
      <div class="rename">
        <input id="rename-cat" maxlength="20" value="${esc(c.name)}" placeholder="Нове ім'я" aria-label="Нове ім'я" />
        <button data-rename-cat>✏️ Перейменувати</button>
      </div>
      <p class="muted">${c.sex === 'f' ? 'Кішечка' : 'Котик'} · ${age}${mom ? ` · мама: ${esc(mom.name)}` : ''}</p>
      ${c.pregnancy ? `<p>🤰 Чекає кошенят: ${Math.round(catPregnancy(c) * 100)}%</p>` : ''}
      ${kids.length ? `<p>Кошенята: ${kids.map((k) => `<button class="link" data-open-cat="${k.id}">${esc(k.name)} ${sexIcon(k.sex)}</button>`).join(', ')}</p>` : ''}
      ${TRAITS.map(([id, name]) => `
        <div class="bar wide"><span>${name}</span><div><em style="width:${T[id]}%"></em></div><b>${T[id]}</b></div>`).join('')}
      <p class="muted">${catTraitNote(T)}</p>
      <h3>Зараз</h3>
      ${bar('🍽️', 'Ситість', st.satiety)}
      ${bar('💧', 'Вода', st.hydration)}
      ${bar('⚡', 'Енергія', st.energy)}
      ${bar('🎾', 'Веселощі', st.fun)}
      ${c.fav ? `<p>Улюблена іграшка: <b>${CAT_GEAR[c.fav].icon} ${CAT_GEAR[c.fav].name}</b></p>` : ''}
      <p>Кошенята: ${c.fixed
        ? `<b>✂️ ${c.sex === 'f' ? 'стерилізована' : 'кастрований'}</b> — кошенят не буде
          <button data-unfix-cat="${c.id}" ${!canPay(s, UNFIX_PRICE.cat) ? 'disabled' : ''}>🩺 Скасувати · 🪙 ${UNFIX_PRICE.cat}</button>`
        : `${s.settings?.noBreed ? '<b>🚫 вимкнено в налаштуваннях</b>' : pillLeft(s) ? `<b>💊 таблетки ще ${leftText(pillLeft(s))}</b>` : 'можливі'}
          <button data-fix-cat="${c.id}" ${fixBlocker(c) || !canPay(s, FIX_PRICE.cat) ? 'disabled' : ''} title="${fixBlocker(c) ?? 'Кошенят не буде, а бійок — менше. Скасувати можна, але дорожче'}">🩺 Стерилізувати · 🪙 ${FIX_PRICE.cat}</button>`}</p>
      <p class="muted">Погладь рукою ✋ — муркоче, але довго не терпить. Пір'їнкою 🪶 — гратиметься.</p>
      ${this.homeButton('cat', c.id, rehomeBlocker(s, { kind: 'cat', cat: c }))}`
  }

  /** куди оселиться тваринка цього виду, або причина, чому нікуди */
  private homeFor(sp: Species) {
    const s = this.s
    const fit = [this.cage, ...s.cages].find((c) => !cageBlocker(s, { species: sp }, c))
    return fit ? { cage: fit } : { no: cageBlocker(s, { species: sp }, this.cage)! }
  }

  private shopBody() {
    const s = this.s, c = this.cage
    const f = this.shopFilter
    const sec = shopSections(f)
    const residents = new Set(s.pets.filter((p) => p.cage === c.id).map((p) => p.species))
    // спершу те, що цікаве мешканцям цієї клітки
    const items = (Object.keys(ITEMS) as ItemId[]).filter((id) => itemInShop(id, f))
      .sort((a, b) => Number(!itemFits(a, residents)) - Number(!itemFits(b, residents)))
    const fans = (id: ItemId) => ITEMS[id].species!.map((sp) => SPECIES[sp].icon).join('')
    const next = c.size < 2 ? EXPAND_PRICE[c.size] : 0
    const full = s.pets.length >= MAX_PETS
    const climbersOnly = [...residents].every((sp) => SPECIES[sp].climber)
    const cagesFull = s.cages.length >= MAX_CAGES
    const chips: [ShopFilter, string][] = [
      [null, 'Усе'],
      ...(Object.keys(SPECIES) as Species[]).filter((sp) => f === null || sp === f).map((sp) => [sp, `${SPECIES[sp].icon} ${SPECIES[sp].name}`] as [ShopFilter, string]),
      ['cat', '🐈 Котики'],
    ]
    return `
      <h2>🛒 Магазин <span>🪙 ${s.settings?.free ? '∞' : Math.floor(s.coins)}</span></h2>
      <p class="muted">Покупки — для клітки №${c.slot + 1}, на яку ти дивишся. Ходи квартирою клавішами WASD.</p>
      <div class="chips">${chips.map(([v, label]) => `<button data-filter="${v ?? 'all'}" class="${f === v ? 'on' : ''}">${label}</button>`).join('')}</div>
      ${sec.pets ? `<h3>Тваринки</h3>
      <div class="list">${(Object.keys(SPECIES) as Species[]).filter((sp) => f === null || sp === f).map((sp) => {
        const home = this.homeFor(sp)
        const note = full ? `Максимум ${MAX_PETS} тваринок`
          : home.cage ? `Оселиться в клітці №${home.cage.slot + 1}${SPECIES[sp].climber ? ' · любить поверхи' : ' · лише одноповерхова клітка'}`
          : `<span class="warn">${home.no}. Купи нову клітку</span>`
        return `<div class="row-item"><span class="ic">${SPECIES[sp].icon}</span>
          <div><b>${SPECIES[sp].name}</b><small>${note}</small></div>
          <button data-adopt="${sp}" ${full || !home.cage || !canPay(s, SPECIES[sp].price) ? 'disabled' : ''}>🪙 ${SPECIES[sp].price}</button></div>`
      }).join('')}</div>` : ''}
      ${sec.cats ? `<h3>Котики</h3>
      <p class="muted">${s.cats.length
        ? `Уже живуть: ${s.cats.map((k) => `${k.name} ${sexIcon(k.sex)}${isKitten(k) ? ' (кошеня)' : ''}${k.pregnancy ? ' 🤰' : ''}${k.fav ? ` (улюблена: ${CAT_GEAR[k.fav].icon})` : ''}`).join(', ')}. Котик і кішечка заведуть кошенят.`
        : 'Котика ще нема. Котик і кішечка разом заведуть кошенят.'} Місць для котиків: ${catSpace(s)} (кожна лежанка — ще одне; кошеня — пів місця).</p>
      <div class="list">${(['m', 'f'] as CatSex[]).map((sex) => {
        const catsFull = s.cats.length >= CAT_MAX
        return `<div class="row-item"><span class="ic">🐈</span>
          <div><b>${sex === 'm' ? '♂ Котик' : '♀ Кішечка'}</b><small>${catsFull ? `Більше ${CAT_MAX} котиків квартира не вмістить` : 'Живе на волі в квартирі, їсть зі спільних мисок на кухні'}</small></div>
          <button data-buy-cat="${sex}" ${catsFull || !canPay(s, CAT_PRICE) ? 'disabled' : ''}>🪙 ${CAT_PRICE}</button></div>`
      }).join('')}
      ${(Object.keys(CAT_GEAR) as CatGear[]).map((id) => {
        const g = CAT_GEAR[id], n = (s.decor ?? []).filter((d) => d.kind === id).length
        return `<div class="row-item"><span class="ic">${g.icon}</span>
          <div><b>${g.name}</b><small>${g.desc}${n ? ` · у квартирі: ${n}` : ''}</small></div>
          <button data-buy-gear="${id}" ${!canPay(s, g.price) ? 'disabled' : ''}>🪙 ${g.price}</button></div>`
      }).join('')}</div>` : ''}
      ${sec.cages ? `<h3>Клітки</h3>
      <div class="list">
        <div class="row-item"><span class="ic">↔️</span>
          <div><b>Розширити клітку №${c.slot + 1}</b><small>${c.size < 2
            ? `Місць: ${CAPACITY[c.size]} → ${CAPACITY[c.size + 1]}. Менше тісноти й сварок`
            : `Уже найбільша: ${CAPACITY[c.size]} місць`}</small></div>
          <button data-expand ${!next || !canPay(s, next) ? 'disabled' : ''}>${next ? `🪙 ${next}` : 'Макс.'}</button></div>
        <div class="row-item"><span class="ic">🪜</span>
          <div><b>Поверхи з драбинками в №${c.slot + 1}</b><small>${c.tiers ? 'Уже є'
            : c.bird ? 'У пташиній клітці замість поверхів — жердинки'
            : climbersOnly ? "Дві полиці й драбинки — для хом'яків і шиншил"
            : 'Свинкам і кроликам поверхи небезпечні'}</small></div>
          <button data-tiers ${c.tiers || c.bird || !climbersOnly || !canPay(s, TIER_PRICE) ? 'disabled' : ''}>${c.tiers ? 'Є' : `🪙 ${TIER_PRICE}`}</button></div>
        <div class="row-item"><span class="ic">🏢</span>
          <div><b>Нова багатоповерхова клітка</b><small>${cagesFull ? 'Більше столів у вітальні не вміститься' : "Для хом'яків і шиншил: полиці й драбинки"}</small></div>
          <button data-buy-cage="1" ${cagesFull || !canPay(s, CAGE_PRICE) ? 'disabled' : ''}>🪙 ${CAGE_PRICE}</button></div>
        <div class="row-item"><span class="ic">🏠</span>
          <div><b>Нова одноповерхова клітка</b><small>${cagesFull ? 'Більше столів у вітальні не вміститься' : 'Для свинок і кроликів, або щоб розселити тих, хто не ладнає'}</small></div>
          <button data-buy-cage="0" ${cagesFull || !canPay(s, CAGE_PRICE) ? 'disabled' : ''}>🪙 ${CAGE_PRICE}</button></div>
        <div class="row-item"><span class="ic">🦜</span>
          <div><b>Нова пташина клітка</b><small>${cagesFull ? 'Більше столів у вітальні не вміститься' : 'Висока, з жердинками й ґратками на даху — для папужок'}</small></div>
          <button data-buy-cage="bird" ${cagesFull || !canPay(s, CAGE_PRICE) ? 'disabled' : ''}>🪙 ${CAGE_PRICE}</button></div>
      </div>` : ''}
      ${sec.equip ? `<h3>Обладнання для клітки №${c.slot + 1}</h3>
      <div class="list">${items.filter((id) => !ITEMS[id].species || ITEMS[id].species!.some((sp) => isBird(sp) === !!c.bird)).map((id) => {
        const it = ITEMS[id], n = countOf(c, id), lim = isMulti(id) ? copyLimit(c) : 1
        const own = n >= lim
        const many = isMulti(id)
          ? ` · <b>є ${n}/${lim}</b>${c.size < 2 ? ' (у більшій клітці — більше)' : ''}`
          : ''
        return `<div class="row-item"><span class="ic">${it.icon}</span>
          <div><b>${it.name}</b><small>${it.desc}${it.species ? ` · ${fans(id)}` : ''}${many}${!itemFits(id, residents)
            ? ` · <span class="warn">мешканцям №${c.slot + 1} нецікаво</span>` : ''}</small></div>
          <button data-buy-item="${id}" ${own || !canPay(s, it.price) ? 'disabled' : ''}>${own ? (many ? 'Досить' : 'Є') : `🪙 ${it.price}`}</button></div>`
      }).join('')}</div>` : ''}
      ${sec.food ? `<h3>Продукти</h3>
      <div class="list">${INGREDIENTS.map((id) => `
        <div class="row-item"><span class="ic">${FOODS[id].icon}</span>
          <div><b>${FOODS[id].name}</b><small>у запасі: ${this.count(id)}</small></div>
          <button data-buy-food="${id}" ${!canPay(s, FOODS[id].price) ? 'disabled' : ''}>🪙 ${FOODS[id].price}</button></div>`).join('')}</div>` : ''}
      ${sec.vet ? this.vetBody(f) : ''}`
  }

  /** ветеринар і аптека: таблетки для всіх і стерилізація окремих */
  private vetBody(f: ShopFilter) {
    const s = this.s
    const left = pillLeft(s)
    const home = homeBlock(s)
    const pets = s.pets.filter((p) => f === null || f === p.species)
    const cats = f === null || f === 'cat' ? s.cats : []
    const row = (kind: 'pet' | 'cat', id: number, icon: string, name: string, preg: boolean, fixed?: boolean) => fixed ? `
      <div class="row-item"><span class="ic">${icon}</span>
        <div><b>Скасувати стерилізацію: ${esc(name)}</b><small>Малюки знову можливі</small></div>
        <button data-unfix-${kind}="${id}" ${!canPay(s, UNFIX_PRICE[kind]) ? 'disabled' : ''}>🪙 ${UNFIX_PRICE[kind]}</button></div>` : `
      <div class="row-item"><span class="ic">${icon}</span>
        <div><b>Стерилізувати: ${esc(name)}</b><small>${preg ? '<span class="warn">Вагітна — спершу пологи</span>' : 'Малюків не буде, а сварок — менше. Скасувати можна, але дорожче'}</small></div>
        <button data-fix-${kind}="${id}" ${preg || !canPay(s, FIX_PRICE[kind]) ? 'disabled' : ''}>🪙 ${FIX_PRICE[kind]}</button></div>`
    return `<h3>🩺 Ветеринар і аптека</h3>
      <p class="muted">Забагато малюків? Їх можна не заводити: дати таблетки всім, стерилізувати окремих або вимкнути малюків у ⚙️ Налаштуваннях.${home ? ` Зараз: <b>${home}</b>.` : ''}</p>
      <div class="list">
        <div class="row-item"><span class="ic">💊</span>
          <div><b>Антизаплідні таблетки</b><small>${left
            ? `Діють ще <b>${leftText(left)}</b>. Ще курс — +2 доби`
            : 'Дві доби малюків не буде — ні в тваринок, ні в котиків. Вагітність, що вже почалась, не перериває'}</small></div>
          <button data-buy-pill ${!canPay(s, PILL_PRICE) ? 'disabled' : ''}>🪙 ${PILL_PRICE}</button></div>
        ${pets.map((p) => row('pet', p.id, SPECIES[p.species].icon, `${p.name} ${sexIcon(p.sex)}`, !!p.pregnancy, p.fixed)).join('')}
        ${cats.map((c) => row('cat', c.id, '🐈', `${c.name} ${c.sex === 'f' ? '♀' : '♂'}`, !!c.pregnancy, c.fixed)).join('')}
      </div>`
  }

  private adoptBody() {
    const d = this.adoptDraft!
    return `
      <h2>${SPECIES[d.species].icon} Нова тваринка <span>🪙 ${SPECIES[d.species].price}</span></h2>
      <p>${SPECIES[d.species].name} оселиться в клітці №${(this.homeFor(d.species).cage ?? this.cage).slot + 1}.</p>
      <div class="sex-row">
        <button data-draft-sex="f" class="${d.sex === 'f' ? 'on' : ''}">♀ Дівчинка</button>
        <button data-draft-sex="m" class="${d.sex === 'm' ? 'on' : ''}">♂ Хлопчик</button>
      </div>
      <div class="look-row">
        <small>${swatches(d.look)} ${describeLook(d.look)}</small>
        <button data-draft-reroll>🎲 Інший</button>
      </div>
      <input id="draft-name" maxlength="20" placeholder="Як назвемо?" value="${esc(d.name)}" />
      <button class="primary wide" data-draft-go>Взяти додому</button>`
  }

  /** творчий режим: повзунки замість шкал */
  private creativeBody(p: Pet) {
    const c = cageById(this.s, p.cage)
    const row = (kind: string, id: string, icon: string, name: string, v: number) => `
      <label class="slider"><span>${icon} ${name}</span>
        <input type="range" min="0" max="100" step="1" value="${Math.round(v)}" data-${kind}="${id}">
        <b>${Math.round(v)}</b></label>`
    return `
      <h3>🎨 Показники</h3>
      ${BARS.map(([id, icon, name]) => row('stat', id, icon, name, p.stats[id] ?? 0)).join('')}
      ${row('clean', 'clean', '✨', `Чистота клітки №${c.slot + 1}`, 100 - c.dirt)}
      <h3>🎨 Характер</h3>
      ${TRAITS.map(([id, name]) => row('trait', id, '', name, p.traits[id])).join('')}`
  }

  private renameCat() {
    const c = this.s.cats.find((x) => x.id === this.catId)
    const name = document.querySelector<HTMLInputElement>('#rename-cat')?.value.trim() ?? ''
    if (!c) return
    if (!name) return this.toast('Ім\'я не може бути порожнім')
    if (name === c.name) return
    c.name = name.slice(0, 20)
    this.toast(`✏️ Тепер це ${c.name}`)
    this.h.change()
    this.render()
  }

  /** перейменувати вибрану тваринку з поля у вікні характеру */
  private rename() {
    const input = document.querySelector<HTMLInputElement>('#rename-pet')
    const name = input?.value.trim() ?? ''
    if (!name) return this.toast('Ім\'я не може бути порожнім')
    if (name === this.pet.name) return
    this.h.rename(this.s.selected, name)
    this.toast(`✏️ Тепер це ${name}`)
    this.render()
  }

  private traitsBody() {
    const s = this.s, p = this.pet
    const food = (known: boolean, id: FoodId) => (known ? `${FOODS[id].icon} ${FOODS[id].name}` : '❔ ще не відомо')
    const others = s.pets.filter((o) => o.id !== p.id)
    const rels = others.map((o) => {
      const v = getRel(s, p, o)
      const l = relLabel(v)
      const note = this.relNote(p, o, v)
      const creative = !!s.settings?.free
      return `<div class="rel" data-rel="${o.id}">
        <button data-select-pet="${o.id}" class="link">${petIcon(o)} ${esc(o.name)} ${sexIcon(o.sex)}</button>
        ${creative
          ? `<input type="range" min="-100" max="100" step="1" value="${Math.round(v)}" data-relv="${o.id}">`
          : `<div class="relbar"><em style="left:${(v + 100) / 2}%"></em></div>`}
        <span class="rel-l" title="${Math.round(v)}">${l.icon} ${l.text}${creative ? ` · ${Math.round(v)}` : ''}</span><span class="rel-n">${note}</span></div>`
    }).join('')
    const parents = p.parents?.map((id) => petById(s, id)?.name).filter(Boolean)
    return `
      <div class="preview-slot"></div>
      <h2>📖 ${esc(p.name)} ${sexIcon(p.sex)}</h2>
      <div class="rename">
        <input id="rename-pet" maxlength="20" value="${esc(p.name)}" placeholder="Нове ім'я" aria-label="Нове ім'я" />
        <button data-rename>✏️ Перейменувати</button>
      </div>
      <p class="muted">${SPECIES[p.species].name} · ${isAdult(p) ? 'дорослий вік' : `малюк, підріс на ${Math.round(growth(p) * 100)}%`}${parents?.length ? ` · батьки: ${parents.map((n) => esc(n!)).join(' і ')}` : ''}</p>
      <p>Окрас: ${swatches(p.look)} <b>${describeLook(p.look)}</b></p>
      ${s.settings?.free ? this.creativeBody(p) : TRAITS.map(([id, name]) => `
        <div class="bar wide"><span>${name}</span><div><em style="width:${p.traits[id]}%"></em></div><b>${p.traits[id]}</b></div>`).join('')}
      <p>Малюки: ${p.fixed ? `<b>✂️ стерилізовано</b> — малюків не буде
          <button data-unfix-pet="${p.id}" ${!canPay(s, UNFIX_PRICE.pet) ? 'disabled' : ''}>🩺 Скасувати · 🪙 ${UNFIX_PRICE.pet}</button>`
        : `${s.settings?.noBreed ? '<b>🚫 вимкнено в налаштуваннях</b>' : pillLeft(s) ? `<b>💊 таблетки ще ${leftText(pillLeft(s))}</b>` : 'можливі'}
          <button data-fix-pet="${p.id}" ${fixBlocker(p) || !canPay(s, FIX_PRICE.pet) ? 'disabled' : ''} title="${fixBlocker(p) ?? 'Малюків не буде, а сварок — менше. Скасувати можна, але дорожче'}">🩺 Стерилізувати · 🪙 ${FIX_PRICE.pet}</button>`}</p>
      <p>Улюблена їжа: <b>${food(p.discovered.fav, p.fav)}</b></p>
      <p>Ненависна їжа: <b>${food(p.discovered.hated, p.hated)}</b></p>
      ${others.length ? `<h3>Стосунки</h3><div class="rels">${rels}</div>` : ''}
      ${p.roam ? `<h3>🐾 На вигулі</h3><p class="muted">Найкраще — взяти на руки (🫳) і віднести в клітку. Якщо не виходить:</p>
        <button data-home>🏠 Повернути в клітку №${cageById(s, p.cage).slot + 1}</button>` : ''}
      ${s.cages.length > 1 ? `<h3>Переселити</h3><div class="row">${s.cages.map((c) => {
        const no = c.id === p.cage ? null : cageBlocker(s, p, c)
        return `<button data-move="${c.id}" ${c.id === p.cage || no ? 'disabled' : ''} title="${no ? esc(no) : ''}">${c.tiers ? '🪜' : '🏠'} №${c.slot + 1} · ${CAGE_STYLES[c.style].name}${no ? ' 🚫' : ''}</button>`
      }).join('')}</div>` : ''}
      ${this.homeButton('pet', p.id, rehomeBlocker(s, { kind: 'pet', pet: p }))}`
  }

  /** «Знайти нову родину» — внизу «Характеру»; якщо не можна — пояснюємо чому */
  private homeButton(who: 'pet' | 'cat', id: number, no: string | null) {
    return `<h3>🏡 Нова родина</h3>
      <p class="muted">Забагато друзів у домі? Можна знайти комусь добру родину — без продажу, вони самі напишуть. Звідти приходитимуть листівки.</p>
      <button data-find-home="${who}" data-home-id="${id}" ${no ? 'disabled' : ''} title="${no ? esc(no) : ''}">🏡 Знайти нову родину</button>
      ${no ? `<small class="muted"> — ${esc(no)}</small>` : ''}`
  }
}
