// Котик: вільно гуляє квартирою, має свої миски. Добрий: з тваринками лише грається, НІКОЛИ не полює
import * as THREE from 'three'
import { inRect, pushOut, randomPoint, type Brain, type Place, type Rect } from './brain'
import { NavGrid } from './nav'
import { Apartment, CAT_BOWL, CAT_WATER, edgeOf, type Perch } from './scene/apartment'
import { DECOR, DISHES, type DecorKind } from './decor'
import { CAT_POOP_SEC, CAT_TOYS, GEAR_SPOT, catScale, isKitten, isNewbornCat, toyLove, traitsOf } from './cats'
import { clamp } from './sim'
import type { Cat } from './state'

export type CatKind = 'idle' | 'walk' | 'sit' | 'groom' | 'sleep' | 'eat' | 'drink' | 'watch' | 'play' | 'petted' | 'beg' | 'feather'
  /** кошеня п'є молоко; мама лежить на боці й годує; мама йде по кошеня, що відбилося */
  | 'nurse' | 'nursing' | 'fetch'
  /** витівки: чухається, вилизує зад (з цензурою), витягується, вигинає спину, перекидається, лежить на боці; лиже іншого котика */
  | 'itch' | 'rearLick' | 'stretch' | 'arch' | 'roll' | 'lieSide' | 'lick'
  | 'perch' | 'down' | 'scratch' | 'knock' | 'flee' | 'held' | 'swipe' | 'toy' | 'court' | 'poop' | 'zoom' | 'fight'

/** пустощі котика — для підказок і звуків */
export type CatEvent =
  | { kind: 'perch'; name: string }
  | { kind: 'scratch'; spot: number; name: string }
  | { kind: 'knock'; plant: number }
  /** зіштовхнув лапкою чашку, тарілку чи книжку з меблів */
  | { kind: 'swipe'; item: number; name: string }
  | { kind: 'scolded' }
  /** погрався іграшкою (мишка, клубок) */
  | { kind: 'toy'; name: string; fav: boolean }
  /** зловив тигидика: шалено ганяє по квартирі */
  | { kind: 'zoom' }
  /** котик і кішечка муркочуть одне до одного 💕 */
  | { kind: 'court'; with: number }
  /** два коти влаштували бійку обличчям до обличчя 💢 */
  | { kind: 'fight'; with: number }
  /** справив потреби: у лотку чи просто на підлозі */
  | { kind: 'poop'; inLitter: boolean; x: number; z: number }
  | { kind: 'shooed' }
  /** узяли на руки / відпустили / сам вирвався */
  | { kind: 'held' }
  | { kind: 'dropped'; name?: string }
  | { kind: 'wriggled' }
  /** кошеня вперше п'є молоко / мама привела кошеня, що відбилося */
  | { kind: 'milk'; mom: number }
  | { kind: 'fetched'; kitten: number }
  /** гладили задовго: 'enough' — б'є хвостом, 'bite' — кусь і тікає */
  | { kind: 'petEnough'; stage: 'enough' | 'bite' }

export interface CatHand {
  x: number
  z: number
  /** висота курсора над підлогою (пір'їнка на дивані, столі…) */
  y?: number
  speed: number
  /** курсор над підлогою квартири */
  inRoom: boolean
  tool: string
  pressed: boolean
  overCat: boolean
  /** де курсор у квартирі, навіть над кліткою: туди несуть котика на руках */
  carry?: { x: number; z: number; y: number }
}

/** скільки котик терпить на руках, поки не почне вириватися, с */
const HOLD_PATIENCE = 12

export interface CatEnv {
  place: Place
  /** тваринки на вигулі */
  roamers(): Brain[]
  /** клітки: x центру, передній край столу */
  cages(): { x: number; front: number }[]
  /** пустощі сталися */
  event?(e: CatEvent): void
  /** спільні котячі миски (заповненість 0…100) */
  bowls: { bowl: number; water: number }
  /** інші котики квартири */
  others?(): CatBrain[]
  /** з ким зараз можна завести котят (лише котик іде до кішечки) */
  mate?(): CatBrain | undefined
  /** скільки какульок уже в лотку біля (x, z): котики обирають чистіший */
  litterLoad?(x: number, z: number): number
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)
/** котик тримається на такій відстані від тваринок, щоб нікого не налякати */
export const CAT_GENTLE_DIST = 2.6

export class CatBrain {
  x = GEAR_SPOT.catbed.x
  z = GEAR_SPOT.catbed.z
  heading = 0
  speed = 0
  kind: CatKind = 'sleep'
  phase: 'go' | 'do' = 'do'
  t = 0
  dur = 20
  tx = this.x
  tz = this.z
  /** з ким грається */
  buddy: Brain | null = null
  /** маршрут до цілі в обхід меблів */
  private route: { x: number; z: number }[] = []
  private routeFor = { x: NaN, z: NaN }
  private routeAge = 0
  /** перевірка «застряг»: де був кілька секунд тому */
  private stuckAt = { x: 0, z: 0, t: 0 }
  private nav: NavGrid
  playCd = 8
  private cageCd = 0

  /** висота над підлогою (на дивані, ліжку, столі) і нахил тулуба в стрибку */
  y = 0
  pitch = 0
  perch: Perch | null = null
  private perchT = 0
  private perchFor = 0
  private goal: Perch | null = null
  private jump: { x0: number; z0: number; y0: number; x1: number; z1: number; y1: number; H: number; t: number; dur: number; then: () => void } | null = null
  /** якою сходинкою (табуреткою) йти на стіл */
  private viaStep: NonNullable<Perch['steps']>[number] | null = null
  /** вилизує лапку (0) чи бочок (1) */
  groomVar = 0
  private perchCd = 12
  private scratchCd = 30
  private knockCd = 45
  private spot = -1
  private scratchTick = 0
  private knocked = false
  private home: Apartment | null
  /** іде на диван/ліжко/крісло, щоб там поспати */
  private wantSleep = false

  constructor(public cat: Cat, private env: CatEnv) {
    this.nav = new NavGrid(env.place, 1.0)
    this.home = env.place instanceof Apartment ? env.place : null
  }

  /**
   * стрибок дугою. clear — поверхня, над якою треба пролетіти, не зачепивши краю:
   * висоту дуги підбираємо так, щоб над нею лишався запас (і на злеті, і на приземленні)
   */
  private leap(x1: number, z1: number, y1: number, then: () => void, clear?: { top: Rect; y: number }) {
    const x0 = this.x, z0 = this.z, y0 = this.y
    const L = Math.hypot(x1 - x0, z1 - z0)
    let H = 1.2 + Math.max(0, y1 - y0) * 0.12
    if (clear) {
      for (let i = 1; i < 60; i++) {
        const k = i / 60
        const x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k
        if (!inRect(clear.top, x, z, 1.0)) continue
        // біля самої точки злету чи приземлення котик і так на поверхні
        const edge = Math.min(k, 1 - k) * L
        if (edge < 0.45) continue
        const margin = 0.45 * Math.min(1, edge / 1.2)
        const need = clear.y + margin - (y0 + (y1 - y0) * k)
        if (need > 0) H = Math.max(H, need / (4 * k * (1 - k)))
      }
    }
    H = Math.min(H, 9)
    this.jump = { x0, z0, y0, x1, z1, y1, H, t: 0, dur: 0.4 + Math.sqrt(H) * 0.17 + L * 0.025, then }
    this.face(x1, z1, 1)
  }

  get jumping() {
    return !!this.jump
  }

  /** нагорі: пройтися до точки, почекати й тоді щось зробити */
  private topGoal: { x: number; z: number; wait: number; then: () => void } | null = null

  /** приземлився на меблі: проходить на улюблене місце */
  private landOn(p: Perch, settle = true) {
    this.perch = p
    this.perchT = 0
    this.perchFor = rand(20, 55)
    this.env.event?.({ kind: 'perch', name: p.name })
    if (settle) {
      const a = p.area
      this.topGoal = { x: rand(a.minX, a.maxX), z: rand(a.minZ, a.maxZ), wait: 0, then: () => this.decide() }
    }
  }

  /** куди зістрибнути з меблів: до from, а якщо там тваринка — у вільне місце поруч; і не на іншого котика */
  private landing(p: Perch) {
    const clear = CAT_GENTLE_DIST * 0.8 + 2.5
    const floor = this.env.roamers().filter((b) => b.lvl === 0)
    const cats = (this.env.others?.() ?? []).filter((o) => !o.jumping && o.perch === null && o.kind !== 'held')
    const ok = (x: number, z: number) => this.nav.free(x, z) &&
      floor.every((b) => Math.hypot(b.x - x, b.z - z) >= clear) &&
      cats.every((o) => Math.hypot(o.x - x, o.z - z) >= 1.4)
    if (ok(p.from.x, p.from.z)) return p.from
    for (const r of [2, 3.5, 5, 6.5]) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2
        const x = p.from.x + Math.cos(a) * r, z = p.from.z + Math.sin(a) * r
        if (ok(x, z)) return { x, z }
      }
    }
    return p.from
  }

  /** з краю — униз, до точки біля меблів */
  private jumpDown(p: Perch, to: { x: number; z: number }, then: () => void) {
    this.leap(to.x, to.z, 0, () => { this.perch = null; then() }, { top: p.top, y: p.y })
  }

  /** нагорі: сидить, вмивається, дрімає, дивиться на клітку — а потім зістрибує */
  /** що стоїть на тих самих меблях, де котик, і ще не падає */
  private decorHere() {
    const home = this.home, p = this.perch
    if (!home || !p) return []
    const lvl = home.perches.indexOf(p) + 1
    if (lvl <= 0) return []
    return home.decor.filter((d) => d.lvl === lvl && !home.falling(d.id) && DISHES.includes(d.kind))
  }

  /** котик-шкідник: підходить до дрібнички й зіштовхує її лапкою з краю */
  private trySwipe() {
    const items = this.decorHere()
    if (!items.length || this.knockCd > 0) return false
    const p = this.perch!, home = this.home!
    const item = items[Math.floor(Math.random() * items.length)]
    const cx = (p.top.minX + p.top.maxX) / 2, cz = (p.top.minZ + p.top.maxZ) / 2
    // стає з боку центру: штовхне — і воно поїде до краю
    let dx = item.x - cx, dz = item.z - cz
    const d = Math.hypot(dx, dz) || 1
    dx /= d; dz /= d
    const T = p.top
    const sx = THREE.MathUtils.clamp(item.x - dx * 1.0, T.minX + 0.3, T.maxX - 0.3)
    const sz = THREE.MathUtils.clamp(item.z - dz * 1.0, T.minZ + 0.3, T.maxZ - 0.3)
    this.knockCd = rand(40, 90)
    this.swipeAt = item.id
    this.swiped = false
    this.start('swipe', { dur: 9 })
    this.topGoal = { x: sx, z: sz, wait: 0.2, then: () => {
      if (!home.decor.some((q) => q.id === item.id && q.lvl === home.perches.indexOf(p) + 1)) return this.decideUp()
      this.start('swipe', { dur: 1.6 })
    } }
    return true
  }

  private swipeAt = -1
  private swiped = false
  private postAt = -1
  /** ідентифікатор лотка, до якого котик зараз прямує (або −1 — какає просто неба) */
  private litterAt = -1
  private toyAt = -1
  private toyCd = 10
  private toyTick = 0
  private toyHits = 0
  private toyBored = false
  private courtCd = 120
  private milkSaid = false
  /** скільки поспіль гладять (с): котик терпить недовго, далі — кусь */
  private petT = 0
  /** ще стільки секунд сердиться й не дається гладити */
  annoyT = 0
  private petWarned = false
  private lickCd = 30
  private zoomCd = 30
  private partner: CatBrain | null = null
  private fightCd = 120
  /** з ким зараз бʼється */
  private rival: CatBrain | null = null
  /** бійка: коли черговий удар лапою і скільки він ще триває */
  private swatIn = 1
  private swatT = 0

  /** тваринка злякалась: котик облишає гру й не пристає до неї якийсь час */
  backOff() {
    this.buddy = null
    this.playCd = rand(40, 80)
    if (this.perch) this.decideUp()
    else this.decide()
  }

  /** кошеня: дрібне, грайливе, тримається біля мами */
  get kitten() {
    return isKitten(this.cat)
  }

  /** куплені речі певного виду, що стоять на підлозі */
  private gear(kind: DecorKind) {
    return this.home ? this.home.decor.filter((d) => d.kind === kind && d.lvl === 0) : []
  }

  /** де кіт їсть: автокормушка замінила миску — іде до неї (переставив — піде за нею) */
  private foodSpot() {
    return this.gear('feeder')[0] ?? CAT_BOWL
  }

  /** де кіт пʼє: фонтанчик замінив поїлку — пʼє з нього */
  private waterSpot() {
    return this.gear('fountain')[0] ?? CAT_WATER
  }

  private toys() {
    return CAT_TOYS.flatMap((k) => this.gear(k))
  }

  private momBrain() {
    return this.cat.mom !== undefined ? this.env.others?.().find((b) => b.cat.id === this.cat.mom) : undefined
  }

  /** котик підійшов і вилизує: сусід відповідає — теж лиже його */
  answerLick(from: CatBrain) {
    if (this.kind === 'held' || this.perch || this.jump) return
    this.start('lick', { dur: from.dur, phase: 'do' })
    this.partner = from
    this.face(from.x, from.z, 1)
  }

  /** цензура: зад прикрито розмиттям, поки котик його вилизує */
  get censored() {
    return this.kind === 'rearLick'
  }

  /** котик підійшов і муркоче: кішечка відповідає — дивиться на нього */
  answerCourt(from: CatBrain) {
    if (this.kind === 'held' || this.perch || this.jump) return
    this.start('court', { dur: from.dur + 0.5 })
    this.partner = null
    this.face(from.x, from.z, 1)
  }

  /** на котика нарвались: відповідає — теж стає у бійку (лише на підлозі, не на руках і не на меблях) */
  answerFight(from: CatBrain) {
    if (this.kind === 'held' || this.perch || this.jump) return
    this.swatIn = 1
    this.swatT = 0
    this.start('fight', { dur: rand(4, 7), phase: 'do' })
    this.rival = from
    this.face(from.x, from.z, 1)
  }

  private decideUp() {
    const st = this.cat.stats, p = this.perch!
    if (!this.kitten && this.knockCd <= 0 && this.decorHere().length && Math.random() < 0.45 && this.trySwipe()) return
    if (st.satiety < 35 || st.hydration < 35 || this.perchT > this.perchFor) {
      this.start('down', { dur: 9 })
      // спершу підходить до краю, потім стрибає
      const e = edgeOf(p.top, p.from)
      this.topGoal = { x: e.x, z: e.z, wait: 0.25, then: () => this.jumpDown(p, this.landing(p), () => {
        this.perchCd = rand(25, 60)
        this.decide()
      }) }
      return
    }
    if (this.wantSleep) {
      this.wantSleep = false
      const dur = rand(40, 80)
      this.perchFor = this.perchT + dur + rand(3, 8)
      return this.start('sleep', { dur })
    }
    const opts: [CatKind, number][] = [['sit', 20], ['groom', 30]]
    if (st.energy < 70) opts.push(['sleep', 30])
    if (p.look) opts.push(['watch', 45])
    let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
    let kind: CatKind = 'sit'
    for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }
    if (kind === 'groom') this.groomVar = Math.random() < 0.5 ? 0 : 1
    this.start(kind, { dur: kind === 'sleep' ? rand(20, 40) : kind === 'watch' ? rand(8, 14) : rand(5, 9) })
  }

  private start(kind: CatKind, o: { tx?: number; tz?: number; dur?: number; phase?: 'go' | 'do' } = {}) {
    this.kind = kind
    this.t = 0
    this.tx = o.tx ?? this.x
    this.tz = o.tz ?? this.z
    this.dur = o.dur ?? 3
    this.phase = o.phase ?? (o.tx !== undefined ? 'go' : 'do')
    this.route = []
    this.routeFor = { x: NaN, z: NaN }
    this.scratchTick = 0.6
    this.topGoal = null
    this.stuckAt = { x: this.x, z: this.z, t: 0 }
    if (kind !== 'play') this.buddy = null
  }

  /** з ким можна погратися: тваринка на вигулі, не на руках і не налякана */
  private playmate() {
    const list = this.env.roamers().filter((b) => b.act.kind !== 'held' && b.act.kind !== 'fall' && b.fear < 30 && !b.asleep && b.lvl === 0)
    return list.sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))[0]
  }

  /** чи можна влаштувати бійку з цим котом: дорослий, на підлозі, не спить, не тікає й не зайнятий */
  private fightReady(r: CatBrain) {
    return !r.kitten && !this.kitten && !r.perch && !r.jumping &&
      r.kind !== 'held' && r.kind !== 'sleep' && r.kind !== 'flee' && r.kind !== 'petted' &&
      r.kind !== 'zoom' && r.kind !== 'play' && r.kind !== 'court' &&
      !(r.kind === 'fight' && r.phase === 'do')
  }

  /** котик на підлозі поруч, якого можна вилизати: не спить, не на руках, не біжить, не б'ється */
  private lickPartner() {
    const busy: string[] = ['held', 'flee', 'sleep', 'court', 'fight', 'zoom', 'play', 'poop', 'lick']
    return (this.env.others?.() ?? [])
      .filter((o) => o !== this && !o.perch && !o.jumping && !busy.includes(o.kind) && Math.hypot(o.x - this.x, o.z - this.z) < 4)
      .sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))[0]
  }

  /** дорослий кіт поруч, з яким можна влаштувати бійки — найближчий */
  private rivalNear() {
    const list = (this.env.others?.() ?? []).filter((o) => o !== this && this.fightReady(o) &&
      Math.hypot(o.x - this.x, o.z - this.z) < 12)
    return list.sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))[0]
  }

  get newborn() {
    return isNewbornCat(this.cat)
  }

  /** мої кошенята-немовлята */
  private newborns() {
    return (this.env.others?.() ?? []).filter((b) => b.cat.mom === this.cat.id && b.newborn)
  }

  /** кошеня, що відбилося від мами далі ніж на 5 */
  private strayKitten() {
    return this.newborns().find((b) => !b.perch && Math.hypot(b.x - this.x, b.z - this.z) > 5)
  }

  /** мама може погодувати: на підлозі, не тікає, не на руках */
  canNurse() {
    return !this.perch && !this.jump && ['idle', 'walk', 'sit', 'groom', 'sleep', 'nursing', 'lieSide', 'fetch', 'watch'].includes(this.kind)
  }

  nurseStart() {
    if (this.kind === 'nursing' || (this.kind === 'sleep' && this.phase === 'do')) return
    this.start('nursing', { dur: 14 })
  }

  /** етап «малюк»: молоко, сон біля мами, тупцяння поруч. Без мами — як звичайне кошеня */
  private decideNewborn(): boolean {
    const mom = this.momBrain()
    if (!mom || mom.perch) return false
    const st = this.cat.stats
    const opts: [string, number][] = [['sit', 15], ['groom', 5], ['near', 40]]
    if (st.satiety < 80 || st.hydration < 60) opts.push(['nurse', (105 - Math.min(st.satiety, st.hydration)) * 4])
    if (st.energy < 85) opts.push(['sleep', (90 - st.energy) * 4])
    let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
    let kind = 'sit'
    for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }
    const around = (d: number) => {
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2
        const p = { x: mom.x + Math.cos(a) * d, z: mom.z + Math.sin(a) * d }
        if (this.nav.free(p.x, p.z)) return p
      }
      return { x: mom.x, z: mom.z }
    }
    if (kind === 'nurse') return (this.start('nurse', { tx: mom.x, tz: mom.z, dur: 25, phase: 'go' }), true)
    if (kind === 'sleep') { const p = around(1.1); return (this.start('sleep', { tx: p.x, tz: p.z, dur: rand(20, 40), phase: 'go' }), true) }
    if (kind === 'near') { const p = around(rand(1, 2.2)); return (this.start('walk', { tx: p.x, tz: p.z }), true) }
    this.start(kind as CatKind, { dur: rand(3, 6) })
    return true
  }

  decide() {
    if (this.perch) return this.decideUp()
    if (this.newborn && this.decideNewborn()) return
    const st = this.cat.stats
    // характер: 0.5…1.5 — наскільки риса підсилює звичку
    const T = traitsOf(this.cat)
    const k = (v: number) => 0.5 + v / 100
    const opts: [CatKind, number][] = [['idle', 12], ['walk', 30 * k(T.curiosity)], ['sit', 12], ['groom', 30]]
    const home = this.home
    if (home) {
      // котик — не ангел: стрибає на меблі, дере диван, скидає вазони; цікавий — частіше, ласкавий — менше шкодить
      if (this.perchCd <= 0) opts.push(['perch', 26 * k(T.curiosity)])
      if (this.scratchCd <= 0) opts.push(['scratch', 12 * k(100 - T.affection)])
      if (this.knockCd <= 0 && home.plants.some((p) => !p.down)) opts.push(['knock', 9 * k(T.curiosity) * k(100 - T.affection)])
    }
    // ненажера хоче їсти раніше й випрошує наполегливіше
    const hungryAt = 50 + T.gluttony * 0.25
    if (st.satiety < hungryAt) opts.push(this.env.bowls.bowl > 3 ? ['eat', 30 + hungryAt - st.satiety] : ['beg', (hungryAt - st.satiety) * 0.8 * k(T.gluttony)])
    if (st.hydration < 60) opts.push(this.env.bowls.water > 3 ? ['drink', 90 - st.hydration] : ['beg', (60 - st.hydration) * 0.8])
    // іграшки: кошенята граються весь час, дорослі — коли нудно
    const toys = this.toys()
    // є улюблена — грається охочіше; лише чужі — не дуже
    const love = Math.max(0, ...toys.map((d) => toyLove(this.cat, d.kind)))
    if (toys.length && this.toyCd <= 0 && st.energy > 20) {
      opts.push(['toy', ((this.kitten ? 45 : 12) + (100 - st.fun) * 0.3) * (love > 1 ? 1.4 : 0.6) * k(T.playfulness)])
    }
    // тигидик: коли є енергія — раптове шалене ганяння по квартирі; від нудьги частіше
    if (this.zoomCd <= 0 && st.energy > 45) opts.push(['zoom', ((this.kitten ? 18 : 10) + (st.fun < 40 ? 8 : 0)) * k(T.playfulness)])
    // кошеня тримається біля мами
    if (this.kitten && this.momBrain()) opts.push(['walk', 25])
    const mate = this.courtCd <= 0 ? this.env.mate?.() : undefined
    if (mate) opts.push(['court', 18])
    // витівки: почухатися, витягнутися, вигнути спину, перекинутися, полежати на боці
    opts.push(['itch', 3], ['rearLick', 2], ['stretch', 2], ['arch', 2], ['roll', 1])
    if (st.energy > 30) opts.push(['lieSide', 2])
    if (this.lickCd <= 0 && this.lickPartner()) opts.push(['lick', 3 * k(T.affection)])
    // бійка: дорослі коти іноді сваряться — якщо поруч є з ким посваритися; стерилізовані — втричі рідше
    if (this.fightCd <= 0 && !this.kitten && st.energy > 40 && this.rivalNear()) opts.push(['fight', (this.cat.fixed ? 3 : 10) * k(T.bravery) * k(100 - T.affection)])
    if (st.energy < 50) opts.push(['sleep', (60 - st.energy) * 2])
    if (this.cageCd <= 0 && this.env.cages().length) opts.push(['watch', 20 * k(T.curiosity)])
    const buddy = this.playCd <= 0 ? this.playmate() : undefined
    if (buddy && st.energy > 25) opts.push(['play', 70 * k(T.playfulness)])
    // мама з немовлятами: нікуди не стрибає, не бʼється, не шкодить — наглядає й годує
    const babies = this.newborns()
    if (babies.length) {
      const calm = new Set<CatKind>(['perch', 'zoom', 'fight', 'court', 'scratch', 'knock', 'watch', 'play', 'toy'])
      for (let i = opts.length - 1; i >= 0; i--) if (calm.has(opts[i][0])) opts.splice(i, 1)
      if (this.strayKitten()) opts.push(['fetch', 120])
      opts.push(['sit', 25])
    }
    let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
    let kind: CatKind = 'idle'
    for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }

    switch (kind) {
      case 'fetch': {
        const b = this.strayKitten()
        if (!b) return this.start('sit', { dur: rand(3, 6) })
        return this.start('fetch', { tx: b.x, tz: b.z, dur: 20, phase: 'go' })
      }
      case 'idle': return this.start('idle', { dur: rand(2, 5) })
      case 'sit': return this.start('sit', { dur: rand(4, 9) })
      case 'groom':
        this.groomVar = Math.random() < 0.5 ? 0 : 1
        return this.start('groom', { dur: rand(5, 9) })
      case 'perch': {
        const list = home!.allPerches().filter((p) => this.nav.free(p.from.x, p.from.z) && !this.occupied(p))
        // шкідник: частіше туди, де є що скинути
        const tempting = this.knockCd <= 0
          ? list.filter((p) => home!.decor.some((d) => d.lvl === home!.perches.indexOf(p) + 1))
          : []
        const pool = tempting.length && Math.random() < 0.6 ? tempting : list
        const p = pool[Math.floor(Math.random() * pool.length)]
        this.perchCd = 15
        if (!p) return this.start('idle', { dur: 2 })
        // на високий стіл — часто через табуретку
        const steps = (p.steps ?? []).filter((s) => this.nav.free(s.from.x, s.from.z))
        this.viaStep = steps.length && Math.random() < 0.65 ? steps[Math.floor(Math.random() * steps.length)] : null
        const f = this.viaStep?.from ?? p.from
        this.start('perch', { tx: f.x, tz: f.z })
        this.goal = p
        return
      }
      case 'scratch': {
        this.scratchCd = rand(50, 100)
        // є дряпалка — дере її, а меблі лишає в спокої (хіба зрідка)
        const post = this.gear('post')[0]
        if (post && Math.random() < 0.95) {
          this.spot = -1
          this.postAt = post.id
          const a = Math.atan2(this.z - post.z, this.x - post.x)
          let best = { x: post.x + Math.cos(a) * 1.5, z: post.z + Math.sin(a) * 1.5 }
          for (let k = 0; k < 12 && !this.nav.free(best.x, best.z); k++) {
            const b = a + (k / 12) * Math.PI * 2
            best = { x: post.x + Math.cos(b) * 1.5, z: post.z + Math.sin(b) * 1.5 }
          }
          return this.start('scratch', { tx: best.x, tz: best.z, dur: rand(3.5, 6) })
        }
        const sps = home!.scratchSpots
        this.spot = Math.floor(Math.random() * sps.length)
        const sp = sps[this.spot]
        return this.start('scratch', { tx: sp.from.x, tz: sp.from.z, dur: rand(3.5, 6) })
      }
      case 'toy': {
        // улюблену обирає в рази частіше
        const toys = this.toys()
        let r = Math.random() * toys.reduce((n, d) => n + toyLove(this.cat, d.kind), 0)
        const toy = toys.find((d) => (r -= toyLove(this.cat, d.kind)) <= 0) ?? toys[0]
        const fav = toy.kind === this.cat.fav
        this.toyAt = toy.id
        this.toyCd = rand(8, 20)
        this.toyHits = 0
        // нелюбима: грається недовго, а то й лише понюхає й піде
        this.toyBored = !fav && Math.random() < 0.35
        return this.start('toy', { tx: toy.x, tz: toy.z, dur: fav ? rand(10, 16) : this.toyBored ? 1.5 : rand(3, 6), phase: 'go' })
      }
      case 'zoom': return this.startZoom()
      case 'itch': return this.start('itch', { dur: rand(3, 5) })
      case 'rearLick': return this.start('rearLick', { dur: rand(3, 5) })
      case 'stretch': return this.start('stretch', { dur: rand(2, 3) })
      case 'arch': return this.start('arch', { dur: rand(2, 3) })
      case 'roll': return this.start('roll', { dur: rand(2.5, 3.5) })
      case 'lieSide': return this.start('lieSide', { dur: rand(6, 12) })
      case 'lick': {
        const m = this.lickPartner()
        if (!m) return this.start('idle', { dur: 2 })
        this.lickCd = rand(50, 100)
        this.partner = m
        return this.start('lick', { tx: m.x, tz: m.z, dur: 5, phase: 'go' })
      }
      case 'court': {
        const m = this.env.mate?.()
        if (!m) return this.start('idle', { dur: 2 })
        this.courtCd = rand(180, 360)
        this.partner = m
        return this.start('court', { tx: m.x, tz: m.z, dur: 4, phase: 'go' })
      }
      case 'fight': {
        const r = this.rivalNear()
        if (!r) return this.start('idle', { dur: 2 })
        this.rival = r
        this.swatIn = 1
        this.swatT = 0
        return this.start('fight', { tx: r.x, tz: r.z, dur: 4, phase: 'go' })
      }
      case 'knock': {
        const ps = home!.plants.map((p, i) => ({ p, i })).filter((o) => !o.p.down)
        const { p, i } = ps[Math.floor(Math.random() * ps.length)]
        this.knockCd = rand(90, 160)
        this.spot = i
        this.knocked = false
        // підходить до вазона з вільного боку
        let best = { x: p.x + 2.7, z: p.z, d: Infinity }
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2
          const x = p.x + Math.cos(a) * 2.7, z = p.z + Math.sin(a) * 2.7
          if (!this.nav.free(x, z)) continue
          const d = Math.hypot(x - this.x, z - this.z)
          if (d < best.d) best = { x, z, d }
        }
        return this.start('knock', { tx: best.x, tz: best.z, dur: 2.6 })
      }
      case 'walk': {
        const mom = this.kitten ? this.momBrain() : undefined
        if (mom && !mom.perch && Math.random() < 0.6) {
          const a = Math.random() * Math.PI * 2
          const tx = mom.x + Math.cos(a) * 2, tz = mom.z + Math.sin(a) * 2
          if (this.nav.free(tx, tz)) return this.start('walk', { tx, tz })
        }
        const p = Math.random() < 0.5 && this.env.place.pois.length
          ? this.env.place.pois[Math.floor(Math.random() * this.env.place.pois.length)]
          : randomPoint(this.env.place, 0, 3)
        let tx = p.x + rand(-2, 2), tz = p.z + rand(-2, 2)
        for (let i = 0; i < 10 && !this.nav.free(tx, tz); i++) {
          const q = randomPoint(this.env.place, 0, 3)
          tx = q.x; tz = q.z
        }
        return this.start('walk', { tx, tz })
      }
      case 'eat': { const f = this.foodSpot(); return this.start('eat', { tx: f.x, tz: f.z - 2.6, dur: 5 }) }
      case 'drink': { const w = this.waterSpot(); return this.start('drink', { tx: w.x, tz: w.z - 2.6, dur: 4 }) }
      case 'beg': { const f = this.foodSpot(), w = this.waterSpot(); return this.start('beg', { tx: (f.x + w.x) / 2, tz: f.z - 3, dur: 8 }) }
      case 'sleep': {
        // найчастіше — на дивані, ліжку чи кріслі, а не в лежанці
        const soft = home ? home.allPerches().filter((p) => /диван|ліжко|крісло/.test(p.name) && this.nav.free(p.from.x, p.from.z) && !this.occupied(p)) : []
        if (soft.length && Math.random() < 0.75) {
          const p = soft[Math.floor(Math.random() * soft.length)]
          this.viaStep = null
          this.wantSleep = true
          this.start('perch', { tx: p.from.x, tz: p.from.z })
          this.goal = p
          return
        }
        // своя лежанка, якщо купили; інакше — клубочком у затишному куточку
        const beds = this.gear('catbed')
        const b = beds.length ? beds[Math.floor(Math.random() * beds.length)] : null
        if (b) return this.start('sleep', { tx: b.x, tz: b.z, dur: rand(25, 50) })
        // без лежанки — клубочком у тихому куточку вітальні
        const q = GEAR_SPOT.catbed
        return this.start('sleep', { tx: q.x + rand(-1, 1), tz: q.z + rand(-1, 1), dur: rand(25, 50) })
      }
      case 'watch': {
        // сидить перед столом і з цікавістю дивиться на клітку
        const cs = this.env.cages()
        const c = cs[Math.floor(Math.random() * cs.length)]
        this.cageCd = 40
        return this.start('watch', { tx: c.x + rand(-4, 4), tz: c.front + 2.5, dur: rand(6, 12) })
      }
      case 'play':
        this.start('play', { tx: buddy!.x, tz: buddy!.z, dur: rand(5, 8), phase: 'go' })
        this.buddy = buddy!
        this.playCd = rand(15, 30)
        return
    }
  }

  /** пора на лоток: є лоток — іде до нього, нема — присадає просто де стоїть */
  private goPoop() {
    // кілька лотків: обирає чистіший і ближчий (і трохи навмання), а не завжди перший
    const box = this.gear('litter')
      .map((d) => ({ d, score: Math.hypot(d.x - this.x, d.z - this.z) * 0.15 + (this.env.litterLoad?.(d.x, d.z) ?? 0) * 2 + rand(0, 2) }))
      .sort((a, b) => a.score - b.score)[0]?.d
    if (box) {
      // стає з боку, обличчям до лотка
      const a = Math.atan2(this.z - box.z, this.x - box.x)
      let best = { x: box.x + Math.cos(a) * 1.5, z: box.z + Math.sin(a) * 1.5 }
      for (let k = 0; k < 12 && !this.nav.free(best.x, best.z); k++) {
        const b = a + (k / 12) * Math.PI * 2
        best = { x: box.x + Math.cos(b) * 1.5, z: box.z + Math.sin(b) * 1.5 }
      }
      this.litterAt = box.id
      return this.start('poop', { tx: best.x, tz: best.z, dur: 2.6 })
    }
    this.litterAt = -1
    return this.start('poop', { dur: 2.6 })
  }

  /** наступний ривок тигидика: ціль подалі, щоб саме «носився по квартирі» */
  private zoomLeg() {
    let tx = this.tx, tz = this.tz
    for (let i = 0; i < 12; i++) {
      const p = randomPoint(this.env.place, 0, 3)
      tx = p.x + rand(-2, 2); tz = p.z + rand(-2, 2)
      if (this.nav.free(tx, tz) && Math.hypot(tx - this.x, tz - this.z) > 3) break
    }
    this.tx = tx; this.tz = tz
    this.phase = 'go'
    this.route = []
    this.routeFor = { x: NaN, z: NaN }
    this.stuckAt = { x: this.x, z: this.z, t: 0 }
  }

  /** тигидик — раптове шалене ганяння: ривок за ривком по всій квартирі */
  private startZoom() {
    this.zoomCd = rand(120, 240)
    this.env.event?.({ kind: 'zoom' })
    this.start('zoom', { dur: rand(5, 9), phase: 'go' })
    this.zoomLeg()
  }

  update(dt: number, h: CatHand) {
    const st = this.cat.stats
    this.t += dt
    if (this.kind === 'held') return this.holdTick(dt, h)
    this.annoyT = Math.max(0, this.annoyT - dt)
    if (this.kind !== 'petted') {
      this.petT = Math.max(0, this.petT - dt * 0.5)
      if (this.petT < 4) this.petWarned = false
    }
    // рукою 🫳 по котику — на руки (навіть у стрибку чи на меблях)
    if (h.tool === 'carry' && h.pressed && h.overCat && this.kind !== 'flee') return this.pickUp()
    this.playCd -= dt
    this.cageCd -= dt
    this.perchCd -= dt
    this.scratchCd -= dt
    this.knockCd -= dt
    this.toyCd -= dt
    this.courtCd -= dt
    this.lickCd -= dt
    this.zoomCd -= dt
    this.fightCd -= dt
    if (this.perch) this.perchT += dt
    st.satiety = clamp(st.satiety - 0.045 * dt)
    st.hydration = clamp(st.hydration - 0.055 * dt)
    st.fun = clamp(st.fun - 0.04 * dt)
    st.energy = clamp(st.energy + (this.kind === 'sleep' && this.phase === 'do' ? 0.6 : -0.06) * dt)
    // дорослому котику треба на лоток раз на CAT_POOP_SEC; кошенята ще тримаються
    if (!this.kitten) st.bowel = clamp((st.bowel ?? 0) + (100 / CAT_POOP_SEC) * dt)

    if (this.jump) {
      // стрибок дугою
      const j = this.jump
      j.t += dt
      const k = Math.min(1, j.t / j.dur)
      const H = j.H
      this.x = THREE.MathUtils.lerp(j.x0, j.x1, k)
      this.z = THREE.MathUtils.lerp(j.z0, j.z1, k)
      this.y = THREE.MathUtils.lerp(j.y0, j.y1, k) + 4 * H * k * (1 - k)
      const vy = (j.y1 - j.y0) + 4 * H * (1 - 2 * k)
      this.pitch = Math.atan2(vy, Math.hypot(j.x1 - j.x0, j.z1 - j.z0) + 0.5) * 0.7
      this.speed = 0
      if (k >= 1) {
        this.jump = null
        this.y = j.y1
        this.pitch = 0
        j.then()
      }
      return
    }
    if (this.topGoal) {
      // ходить по меблях до точки
      const g = this.topGoal
      const dx = g.x - this.x, dz = g.z - this.z, d = Math.hypot(dx, dz)
      this.speed = 0
      if (d > 0.15) {
        const step = Math.min(d, 3 * dt)
        this.face(g.x, g.z, dt)
        this.x += (dx / d) * step
        this.z += (dz / d) * step
        this.speed = 3
      } else if ((g.wait -= dt) <= 0) {
        this.topGoal = null
        g.then()
      }
      return
    }
    // совок: тицьнув по котику — ругає й тікає; повів совком поруч — ганяє
    if (h.tool === 'scoop' && h.pressed && h.inRoom && this.kind !== 'flee') {
      if (h.overCat) {
        this.env.event?.({ kind: 'scolded' })
        this.flee(h)
      } else if (h.speed > 2.5 && Math.hypot(h.x - this.x, h.z - this.z) < 2.5) {
        this.env.event?.({ kind: 'shooed' })
        this.flee(h)
      }
    }
    // рука: гладити — муркоче і нікуди не йде
    // терпіння: котик любить ласку, але не безкінечно — кошеня й сите котяче «досить» швидше
    // ласкавий терпить довго (до ~22 с), відлюдькуватий — недовго (~8 с)
    const petLimit = this.petLimit
    if (h.tool === 'hand' && h.pressed && h.overCat && this.annoyT > 0) {
      // ще сердиться — не дається, відходить
      if (this.kind !== 'flee') this.flee(h)
    } else if (h.tool === 'hand' && h.pressed && h.overCat) {
      if (this.kind === 'scratch' || this.kind === 'knock' || this.kind === 'swipe') this.env.event?.({ kind: 'scolded' })
      if (this.kind !== 'petted') this.start('petted', { dur: 999 })
      this.petT += dt
      if (this.petT > petLimit) {
        this.annoyT = 20
        this.petT = petLimit * 0.5
        st.fun = clamp(st.fun - 8)
        this.env.event?.({ kind: 'petEnough', stage: 'bite' })
        this.flee(h)
      } else if (this.petT > petLimit * 0.7) {
        if (!this.petWarned) { this.petWarned = true; this.env.event?.({ kind: 'petEnough', stage: 'enough' }) }
      } else if (h.speed > 0.3) st.fun = clamp(st.fun + 5 * dt)
    } else if (this.kind === 'petted') this.decide()
    else if (h.tool === 'feather' && h.inRoom && !h.overCat && !this.newborn &&
        h.speed > 0.8 && st.energy > 20 &&
        Math.hypot(h.x - this.x, h.z - this.z) < 14 && this.kind !== 'feather' && this.kind !== 'sleep' && this.kind !== 'flee') {
      // ганяється лише за пір'їнкою — на пусту руку не реагує
      this.start('feather', { tx: h.x, tz: h.z, dur: 2, phase: 'go' })
    }

    // пора на лоток: перебиває все, крім сну, ласки, втечі та вже розпочатої справи
    // (на руках котика тут уже нема — update() для цього робить ранній return)
    if (!this.kitten && !this.perch && !this.jump && (st.bowel ?? 0) >= 100 &&
        this.kind !== 'poop' && this.kind !== 'sleep' &&
        this.kind !== 'petted' && this.kind !== 'flee') {
      this.goPoop()
    }

    switch (this.kind) {
      case 'feather': {
        if (h.tool === 'feather' && !h.overCat && h.speed > 0.8) this.dur = this.t + 1.5
        st.fun = clamp(st.fun + 4 * dt)
        this.chaseFeather(h, dt)
        if (this.t > this.dur) this.decide()
        break
      }
      case 'play': {
        const b = this.buddy
        if (!b || b.act.kind === 'held' || !this.env.roamers().includes(b) || b.fear > 40) { this.decide(); break }
        // підходить, але не впритул: лягає в «поклін» за кілька кроків
        const dx = this.x - b.x, dz = this.z - b.z
        const d = Math.hypot(dx, dz) || 1
        this.tx = b.x + (dx / d) * CAT_GENTLE_DIST
        this.tz = b.z + (dz / d) * CAT_GENTLE_DIST
        if (this.phase === 'go' && Math.hypot(this.tx - this.x, this.tz - this.z) < 0.4) { this.phase = 'do'; this.t = 0 }
        if (this.phase === 'do') {
          this.face(b.x, b.z, dt)
          st.fun = clamp(st.fun + 3 * dt)
          st.energy = clamp(st.energy - 0.3 * dt)
          if (this.t > this.dur) this.decide()
        } else if (this.t > 12) this.decide()
        break
      }
      case 'eat':
        if (this.phase === 'do') {
          const f = this.foodSpot()
          this.face(f.x, f.z, dt)
          const k = Math.min(this.env.bowls.bowl, 14 * dt)
          this.env.bowls.bowl -= k
          st.satiety = clamp(st.satiety + k * 1.2)
          if (this.t > this.dur || this.env.bowls.bowl <= 0) {
            // поїв — умивається
            this.groomVar = 0
            this.start('groom', { dur: rand(5, 8) })
          }
        }
        break
      case 'drink':
        if (this.phase === 'do') {
          const w = this.waterSpot()
          this.face(w.x, w.z, dt)
          const k = Math.min(this.env.bowls.water, 12 * dt)
          this.env.bowls.water -= k
          st.hydration = clamp(st.hydration + k * 1.5)
          if (this.t > this.dur || this.env.bowls.water <= 0) this.decide()
        }
        break
      case 'poop': {
        if (this.phase !== 'do') break
        const box = this.home?.decor.find((d) => d.id === this.litterAt && d.lvl === 0)
        if (box) this.face(box.x, box.z, dt)
        if (this.t > this.dur) {
          st.bowel = 0
          const x = box ? box.x + rand(-0.3, 0.3) : this.x
          const z = box ? box.z + rand(-0.2, 0.2) : this.z
          this.env.event?.({ kind: 'poop', inLitter: !!box, x, z })
          if (box) {
            // у лоток — а потім вмивається, як справжній котик; іноді — одразу тигидик
            if (this.zoomCd <= 0 && st.energy > 45 && Math.random() < 0.3) return this.startZoom()
            this.groomVar = 0
            this.start('groom', { dur: rand(4, 7) })
          } else {
            // на підлогу — і швиденько тікає, ніби то не він
            const q = randomPoint(this.env.place, 0, 3)
            this.start('walk', { tx: q.x, tz: q.z })
          }
        }
        break
      }
      case 'beg':
        if (this.phase === 'do') {
          const f = this.foodSpot()
          this.face(f.x, f.z, dt)
          if (this.env.bowls.bowl > 3 || this.env.bowls.water > 3 || this.t > this.dur) this.decide()
        }
        break
      case 'watch':
        if (this.phase === 'do') {
          const look = this.perch?.look
          this.face(look ? look.x : this.x, look ? look.z : this.z - 10, dt)
          if (this.t > this.dur) this.decide()
        }
        break
      case 'perch':
        if (this.phase === 'do') {
          // стрибок на край меблів (а на високий стіл — спершу на табуретку)
          const p = this.goal!
          const up = () => {
            const e = edgeOf(p.top, this)
            this.leap(e.x, e.z, p.y, () => this.landOn(p), { top: p.top, y: p.y })
          }
          const s = this.viaStep
          this.viaStep = null
          if (s) {
            const e = edgeOf(s.top, this, 1.1)
            this.leap(e.x, e.z, s.y, () => {
              this.topGoal = { x: this.x, z: this.z, wait: 0.4, then: up }
            }, { top: s.top, y: s.y })
          } else up()
        }
        break
      case 'down':
        break
      case 'scratch': {
        if (this.phase !== 'do' || !this.home) break
        if (this.spot === -1) {
          // дряпалка: дере на здоров'я, нікого не сварять
          const post = this.home.decor.find((d) => d.id === this.postAt)
          if (post) this.face(post.x, post.z, dt)
          st.fun = clamp(st.fun + 3 * dt)
          if (this.t > this.dur || !post) this.decide()
          break
        }
        const sp = this.home.scratchSpots[this.spot]
        this.face(sp.face.x, sp.face.z, dt)
        this.scratchTick -= dt
        if (this.scratchTick <= 0) {
          this.scratchTick = 1.1
          this.home.scratch(this.spot)
          this.env.event?.({ kind: 'scratch', spot: this.spot, name: sp.name })
        }
        st.fun = clamp(st.fun + 3 * dt)
        if (this.t > this.dur) this.decide()
        break
      }
      case 'toy': {
        const home = this.home
        const toy = home?.decor.find((d) => d.id === this.toyAt && d.lvl === 0)
        if (!home || !toy) { this.decide(); break }
        // мишка відкотилась — женеться слідом
        if (this.phase === 'do' && Math.hypot(toy.x - this.x, toy.z - this.z) > 1.6) {
          this.phase = 'go'
          this.tx = toy.x; this.tz = toy.z
          this.route = []
        }
        if (this.phase === 'go') { this.tx = toy.x; this.tz = toy.z }
        if (this.phase === 'do') {
          this.face(toy.x, toy.z, dt)
          this.toyTick -= dt
          if (this.toyBored) {
            // понюхав — не те
            if (this.t > this.dur) this.decide()
            break
          }
          if (this.toyTick <= 0) {
            // бац лапкою — котиться
            this.toyTick = rand(0.7, 1.4)
            const a = Math.atan2(toy.z - this.z, toy.x - this.x) + rand(-0.9, 0.9)
            home.nudgeDecor(toy.id, Math.cos(a) * rand(1.5, 3.5), Math.sin(a) * rand(1.5, 3.5), (x, z) => this.nav.free(x, z))
            if (this.toyHits++ === 0) this.env.event?.({ kind: 'toy', name: DECOR[toy.kind].name, fav: toy.kind === this.cat.fav })
          }
          st.fun = clamp(st.fun + (toy.kind === this.cat.fav ? 8 : 3) * dt)
          st.energy = clamp(st.energy - 0.4 * dt)
        }
        if (this.t > this.dur + 6) this.decide()
        else if (this.t > this.dur && this.phase === 'do') this.decide()
        break
      }
      case 'zoom': {
        st.fun = clamp(st.fun + 6 * dt)
        st.energy = clamp(st.energy - 1.2 * dt)
        // виснажився — піти відпочине; добіг до точки — одразу наступний ривок
        if (st.energy < 20 || this.t > this.dur) { this.decide(); break }
        if (this.phase === 'do') this.zoomLeg()
        break
      }
      case 'court': {
        const m = this.partner
        if (!m) { this.decide(); break }
        if (this.phase === 'go') {
          // підходить збоку від неї
          this.tx = m.x + 1.6; this.tz = m.z
          if (this.t > 20) this.decide()
          break
        }
        this.face(m.x, m.z, dt)
        if (m.kind !== 'court') m.answerCourt(this)
        if (this.t > this.dur) {
          this.env.event?.({ kind: 'court', with: m.cat.id })
          this.partner = null
          this.decide()
        }
        break
      }
      case 'lick': {
        const m = this.partner
        if (!m) { this.decide(); break }
        if (this.phase === 'go') {
          // підходить збоку, не впритул
          const dx = this.x - m.x, dz = this.z - m.z, d = Math.hypot(dx, dz) || 1
          this.tx = m.x + (dx / d) * 0.9
          this.tz = m.z + (dz / d) * 0.9
          if (this.t > 20) this.decide()
          break
        }
        this.face(m.x, m.z, dt)
        if (m.kind !== 'lick') m.answerLick(this)
        if (this.t > this.dur) { this.partner = null; this.decide() }
        break
      }
      case 'fight': {
        const r = this.rival
        if (!r) { this.decide(); break }
        if (this.phase === 'go') {
          // підходимо обличчям до обличчя, зберігаючи відстань
          const dx = this.x - r.x, dz = this.z - r.z
          const d = Math.hypot(dx, dz) || 1
          this.tx = r.x + (dx / d) * 1.4
          this.tz = r.z + (dz / d) * 1.4
          if (d < 1.9 && this.fightReady(r)) {
            r.answerFight(this)
            this.phase = 'do'
            this.t = 0
            this.dur = rand(4, 7)
            // обом — відпочити від сварки: нові бійки не раніше, ніж за кілька хвилин
            this.fightCd = rand(240, 480)
            r.fightCd = rand(240, 480)
            this.face(r.x, r.z, 1)
            this.env.event?.({ kind: 'fight', with: r.cat.id })
          } else if (this.t > 25) { this.rival = null; this.decide() }
          break
        }
        if (r.kind !== 'fight') { this.rival = null; this.decide(); break }
        // обличчям до обличчя: приглядаємось одне до одного й час від часу бʼємо лапою
        this.face(r.x, r.z, dt)
        st.fun = clamp(st.fun + 2 * dt)
        st.energy = clamp(st.energy - 0.8 * dt)
        this.swatT = Math.max(0, this.swatT - dt)
        this.swatIn -= dt
        if (this.swatIn <= 0) { this.swatIn = rand(0.7, 1.3); this.swatT = 0.35 }
        if (this.t > this.dur) {
          this.rival = null
          this.decide()
        }
        break
      }
      case 'swipe': {
        const home = this.home
        const item = home?.decor.find((q) => q.id === this.swipeAt)
        if (!home || !item) { if (this.perch) this.decideUp(); else this.decide(); break }
        this.face(item.x, item.z, dt)
        // мить приглядається — і бац лапкою
        if (!this.swiped && this.t > 0.8) {
          this.swiped = true
          home.knockDecor(item.id, item.x - this.x, item.z - this.z)
          this.env.event?.({ kind: 'swipe', item: item.id, name: DECOR[item.kind].name })
        }
        if (this.t > this.dur) { if (this.perch) this.decideUp(); else this.decide() }
        break
      }
      case 'knock': {
        if (this.phase !== 'do' || !this.home) break
        const pl = this.home.plants[this.spot]
        this.face(pl.x, pl.z, dt)
        if (!this.knocked && this.t > 1.5) {
          this.knocked = true
          if (!pl.down) {
            this.home.knock(this.spot, this.x, this.z)
            this.env.event?.({ kind: 'knock', plant: this.spot })
          }
        }
        if (this.t > this.dur) {
          // і швиденько тікає, ніби то не він
          const q = randomPoint(this.env.place, 0, 3)
          this.start('walk', { tx: q.x, tz: q.z })
        }
        break
      }
      case 'sleep':
        if (this.phase === 'do' && (this.t > this.dur || st.energy >= 99)) this.decide()
        break
      case 'nurse': {
        // кошеня п'є молоко: підходить до маминого боку, мама лягає
        const mom = this.momBrain()
        if (!mom || mom.perch || this.t > this.dur) { this.decide(); break }
        const a = Math.atan2(this.z - mom.z, this.x - mom.x)
        this.tx = mom.x + Math.cos(a) * 1.0
        this.tz = mom.z + Math.sin(a) * 1.0
        if (Math.hypot(this.tx - this.x, this.tz - this.z) > 0.5) { this.phase = 'go'; break }
        this.phase = 'do'
        this.face(mom.x, mom.z, dt)
        if (mom.canNurse()) mom.nurseStart()
        if (mom.kind === 'nursing' || (mom.kind === 'sleep' && mom.phase === 'do')) {
          st.satiety = clamp(st.satiety + 7 * dt)
          st.hydration = clamp(st.hydration + 6 * dt)
          st.fun = clamp(st.fun + 1 * dt)
          mom.cat.stats.satiety = clamp(mom.cat.stats.satiety - 0.8 * dt)
          mom.cat.stats.hydration = clamp(mom.cat.stats.hydration - 0.5 * dt)
          if (!this.milkSaid) { this.milkSaid = true; this.env.event?.({ kind: 'milk', mom: mom.cat.id }) }
        }
        // наїлося — засинає біля мами
        if (st.satiety >= 97 && st.hydration >= 80) this.start('sleep', { dur: rand(20, 40) })
        break
      }
      case 'nursing': {
        const sucking = this.newborns().some((b) => b.kind === 'nurse' && b.phase === 'do')
        if (this.t > this.dur || (this.t > 2 && !sucking)) this.decide()
        else if (sucking) this.dur = Math.max(this.dur, this.t + 1)
        break
      }
      case 'fetch': {
        const b = this.strayKitten() ?? this.newborns()[0]
        if (!b || this.t > this.dur) { this.decide(); break }
        this.tx = b.x
        this.tz = b.z
        if (Math.hypot(b.x - this.x, b.z - this.z) < 1.6) {
          // покликала — кошеня йде слідом до мами
          b.start('walk', { tx: this.x, tz: this.z })
          this.env.event?.({ kind: 'fetched', kitten: b.cat.id })
          this.decide()
        } else this.phase = 'go'
        break
      }
      case 'walk':
        break
      case 'petted':
        break
      default:
        if (this.phase === 'do' && this.t > this.dur) this.decide()
    }
    this.move(dt)
    this.keepGentle()
    this.separateCats()
  }

  /** коти не проходять крізь одного одного: на одній поверхні мʼяко розштовхуються */
  private separateCats() {
    if (this.jump || this.kind === 'held') return
    const others = this.env.others?.()
    if (!others?.length) return
    const mine = catScale(this.cat)
    for (let it = 0; it < 3; it++) {
      let mx = 0, mz = 0
      for (const o of others) {
        // лише на тій самій поверхні (обидва на підлозі чи обидва на тих самих меблях); на руках — не заважає
        if (o === this || o.kind === 'held' || this.perch !== o.perch || Math.abs(o.y - this.y) > 1) continue
        const dx = this.x - o.x, dz = this.z - o.z
        const d = Math.hypot(dx, dz)
        const min = 0.6 * (mine + catScale(o.cat))
        if (d >= min) continue
        if (d <= 0.001) {
          // точне накладання (щойно народились чи всі на лежанці) — кожна пара розходиться у свій бік
          const a = ((this.cat.id * 7 + o.cat.id * 13) % 16) * Math.PI / 8
          mx += Math.cos(a) * min
          mz += Math.sin(a) * min
          continue
        }
        mx += (dx / d) * (min - d)
        mz += (dz / d) * (min - d)
      }
      if (Math.abs(mx) < 1e-6 && Math.abs(mz) < 1e-6) break
      this.x += mx
      this.z += mz
    }
  }

  /** на яку поверхню над підлогою вказує курсор */
  private perchAt(x: number, z: number, y: number) {
    if (!this.home || y < 0.8) return null
    return this.home.allPerches().find((p) => Math.abs(y - p.y) < 1.6 && inRect(p.area, x, z, 2.6)) ?? null
  }

  /** тікає від совка: подалі від нього; з меблів спершу зістрибує */
  /** на руки: усе, що робив, — облишає */
  private pickUp() {
    this.jump = null
    this.topGoal = null
    this.goal = null
    this.viaStep = null
    this.perch = null
    this.buddy = null
    this.pitch = 0
    this.speed = 0
    this.overY = this.y
    this.start('held', { dur: HOLD_PATIENCE * (0.7 + Math.random() * 0.6) })
    this.env.event?.({ kind: 'held' })
  }

  /** на руках: висить під рукою, муркоче; відпустили — м'яко зістрибує туди, куди донесли */
  private holdTick(dt: number, h: CatHand) {
    const st = this.cat.stats
    const c = h.carry
    if (c) {
      this.overY = Math.max(0, c.y)
      const k = 1 - Math.exp(-14 * dt)
      const L = this.env.place.levels[0]
      this.x += (THREE.MathUtils.clamp(c.x, L.minX + 0.6, L.maxX - 0.6) - this.x) * k
      this.z += (THREE.MathUtils.clamp(c.z, L.minZ + 0.6, L.maxZ - 0.6) - this.z) * k
      this.y += (Math.max(0, c.y) + 1.6 - this.y) * k
    }
    st.fun = clamp(st.fun + 1.5 * dt)
    const tired = this.t > this.dur
    if (h.tool === 'carry' && h.pressed && !tired) return
    // відпустили — або набридло й вирвався
    if (tired) this.env.event?.({ kind: 'wriggled' })
    this.dropAt(this.x, this.z, this.overY)
  }

  /** над якою поверхнею зараз несуть (висота) */
  private overY = 0

  /** приземлитися: на меблі, якщо під ним меблі, інакше — на вільне місце підлоги */
  private dropAt(x: number, z: number, surfaceY: number) {
    const perch = surfaceY > 1 && this.home
      ? this.home.allPerches().find((p) => Math.abs(p.y - surfaceY) < 1.2 && inRect(p.top, x, z, 0.5)) ?? null
      : null
    if (perch) {
      // на стіл із кліткою — не на саму клітку, а поруч на стільницю
      // на меблях — не на самому краю (не на підлокітнику чи спинці), а з відступом на половину котика
      const T = perch.top, m = Math.min(1, (T.maxX - T.minX) / 2 - 0.05, (T.maxZ - T.minZ) / 2 - 0.05)
      const a = perch.name === 'стіл із кліткою' ? perch.area : { minX: T.minX + m, maxX: T.maxX - m, minZ: T.minZ + m, maxZ: T.maxZ - m }
      const tx = THREE.MathUtils.clamp(x, a.minX, a.maxX), tz = THREE.MathUtils.clamp(z, a.minZ, a.maxZ)
      this.start('perch', { dur: 2 })
      this.leap(tx, tz, perch.y, () => {
        this.landOn(perch, false)
        this.env.event?.({ kind: 'dropped', name: perch.name })
        this.decide()
      })
      return
    }
    let tx = x, tz = z
    if (!this.nav.free(tx, tz)) {
      found: for (const r of [1, 2, 3, 4.5, 6]) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2
          if (this.nav.free(x + Math.cos(a) * r, z + Math.sin(a) * r)) { tx = x + Math.cos(a) * r; tz = z + Math.sin(a) * r; break found }
        }
      }
    }
    this.start('idle', { dur: 1 })
    this.leap(tx, tz, 0, () => {
      this.env.event?.({ kind: 'dropped' })
      this.decide()
    })
  }

  /** робот-пилосос поруч: котик на підлозі тікає від нього, як від совка; true — тікає */
  shoo(x: number, z: number): boolean {
    if (this.perch || this.jumping || ['held', 'flee', 'sleep'].includes(this.kind)) return false
    this.flee({ x, z, speed: 0, inRoom: true, tool: 'robot', pressed: false, overCat: false })
    return true
  }

  private flee(h: CatHand) {
    const hx = h.x, hz = h.z
    const run = () => {
      const dx = this.x - hx, dz = this.z - hz
      const d = Math.hypot(dx, dz) || 1
      let tx = this.x + (dx / d) * 7, tz = this.z + (dz / d) * 7
      if (!this.nav.free(tx, tz)) ({ x: tx, z: tz } = randomPoint(this.env.place, 0))
      this.start('flee', { tx, tz, dur: 5 })
    }
    if (this.perch) {
      this.start('down', { dur: 9 })
      this.jumpDown(this.perch, this.landing(this.perch), run)
      return
    }
    run()
  }

  /** за пір'їнкою — хоч на диван, хоч на стіл, хоч на ліжко */
  private chaseFeather(h: CatHand, dt: number) {
    const at = this.perchAt(h.x, h.z, h.y ?? 0)
    // на меблі, де сидить тваринка, за пір'їнкою не стрибає
    const want = at && at !== this.perch && this.occupied(at) ? null : at
    const M = THREE.MathUtils
    const onTop = (p: Perch) => ({ x: M.clamp(h.x, p.top.minX + 0.9, p.top.maxX - 0.9), z: M.clamp(h.z, p.top.minZ + 0.9, p.top.maxZ - 0.9) })
    if (want !== this.perch) {
      if (this.perch) {
        // пір'їнка внизу чи деінде — зістрибує (просто до неї, якщо близько)
        const near = !want && this.nav.free(h.x, h.z) && Math.hypot(h.x - this.x, h.z - this.z) < 7 &&
          !this.home!.allPerches().some((q) => inRect(q.top, h.x, h.z, 1))
        const to = near ? { x: h.x, z: h.z } : this.perch.from
        this.jumpDown(this.perch, to, () => { this.perchCd = 20 })
        return
      }
      const p = want!
      // підбігає до меблів і стрибає нагору
      this.tx = p.from.x
      this.tz = p.from.z
      this.phase = 'go'
      if (Math.hypot(p.from.x - this.x, p.from.z - this.z) < 0.7) {
        // на край, а далі пішки за пір'їнкою
        const e = edgeOf(p.top, this)
        this.leap(e.x, e.z, p.y, () => this.landOn(p, false), { top: p.top, y: p.y })
      }
      return
    }
    if (this.perch) {
      // ходить по меблях за пір'їнкою
      const to = onTop(this.perch)
      const dx = to.x - this.x, dz = to.z - this.z, d = Math.hypot(dx, dz)
      if (d < 0.5) { this.phase = 'do'; this.face(h.x, h.z, dt); return }
      this.phase = 'go'
      const step = Math.min(d, 4 * dt)
      this.face(to.x, to.z, dt)
      this.x += (dx / d) * step
      this.z += (dz / d) * step
      this.speed = 4
      return
    }
    this.tx = h.x
    this.tz = h.z
    this.phase = Math.hypot(h.x - this.x, h.z - this.z) < 1.6 ? 'do' : 'go'
  }

  face(x: number, z: number, dt: number) {
    const want = Math.atan2(x - this.x, z - this.z)
    let diff = want - this.heading
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    this.heading += diff * (1 - Math.exp(-6 * dt))
  }

  private move(dt: number) {
    if (this.perch && this.kind === 'feather') return
    this.speed = 0
    if (this.phase !== 'go' || this.perch || this.jump) return
    const pl = this.env.place
    // маршрут: перераховуємо, коли ціль помітно зрушила (пір'їнка, тваринка) або зрідка — про всяк випадок
    this.routeAge += dt
    if (Number.isNaN(this.routeFor.x) || this.routeAge > 4 ||
        Math.hypot(this.tx - this.routeFor.x, this.tz - this.routeFor.z) > 1.5) {
      this.route = this.nav.path(this.x, this.z, this.tx, this.tz)
      this.routeFor = { x: this.tx, z: this.tz }
      this.routeAge = 0
    }
    while (this.route.length > 1 && Math.hypot(this.route[0].x - this.x, this.route[0].z - this.z) < 0.5) this.route.shift()
    const wp = this.route[0]
    const arrived = () => {
      this.route = []
      if (this.kind === 'walk') return this.decide()
      this.phase = 'do'
      // у тигидика t — на всю ганяню, а не на кожен ривок
      if (this.kind !== 'play' && this.kind !== 'zoom') this.t = 0
    }
    if (!wp) return arrived()
    const dx = wp.x - this.x, dz = wp.z - this.z
    const d = Math.hypot(dx, dz)
    if ((this.route.length === 1 && d < 0.3) || this.t > 35) return arrived()
    // застряг: за 3 с майже не зрушив — новий маршрут, а вдруге — кидає задум
    this.stuckAt.t += dt
    if (this.stuckAt.t > 3) {
      if (Math.hypot(this.x - this.stuckAt.x, this.z - this.stuckAt.z) < 0.6) {
        if (this.routeAge < 3.5) return arrived()
        this.routeAge = 99
      }
      this.stuckAt = { x: this.x, z: this.z, t: 0 }
    }
    const pace = this.newborn ? 1.6 : this.kind === 'zoom' ? 8.5 : this.kind === 'feather' ? 7 : this.kind === 'flee' ? 6.5 : this.kind === 'play' ? 3.2 : this.kind === 'fetch' ? 4.6 : 3.6
    const step = Math.min(d, pace * dt)
    this.face(wp.x, wp.z, dt)
    this.x += (dx / d) * step
    this.z += (dz / d) * step
    this.speed = pace
    // запобіжник: не залазити в меблі (маршрут і так їх обходить)
    for (const o of pl.eq.obstacles) {
      const ox = this.x - o.x, oz = this.z - o.z
      const od = Math.hypot(ox, oz), min = o.r + 0.7
      if (od < min && od > 0.001) {
        this.x = o.x + (ox / od) * min
        this.z = o.z + (oz / od) * min
      }
    }
    for (const b of pl.boxes) {
      const out = pushOut(b, this.x, this.z, 0.7)
      if (out) { this.x = out.x; this.z = out.z }
    }
    const L = pl.levels[0]
    this.x = THREE.MathUtils.clamp(this.x, L.minX + 0.6, L.maxX - 0.6)
    this.z = THREE.MathUtils.clamp(this.z, L.minZ + 0.6, L.maxZ - 0.6)
  }

  /** котик сам відступає, якщо підійшов до малечі надто близько */
  private keepGentle() {
    if (this.jump) return
    const min = CAT_GENTLE_DIST * 0.8
    // на різній висоті (тваринка на дивані, котик на підлозі) — одне одному не заважають
    const near = this.env.roamers().filter((b) => b.act.kind !== 'held' && Math.abs(b.base + b.y - this.y) <= 1.5)
    const p = this.perch
    if (p && this.kind !== 'down' && near.some((b) => Math.hypot(this.x - b.x, this.z - b.z) < min * 2)) {
      // тваринка вилізла на ті самі меблі — котик поступається місцем
      this.start('down', { dur: 9 })
      this.jumpDown(p, this.landing(p), () => { this.perchCd = rand(20, 40); this.decide() })
      return
    }
    // відходить від усіх одразу: затиснутий між двома тваринками — виходить убік, а не до однієї з них
    for (let it = 0; it < 8; it++) {
      let mx = 0, mz = 0, hit: { x: number; z: number } | null = null
      for (const b of near) {
        const dx = this.x - b.x, dz = this.z - b.z
        const d = Math.hypot(dx, dz)
        if (d >= min || d <= 0.001) continue
        mx += (dx / d) * (min - d)
        mz += (dz / d) * (min - d)
        hit ??= { x: dx / d, z: dz / d }
      }
      if (!hit) break
      // рівно посередині поштовхи гасяться — тоді вбік
      if (Math.hypot(mx, mz) < 0.05) { mx = -hit.z * min * 0.5; mz = hit.x * min * 0.5 }
      this.x += mx
      this.z += mz
    }
  }

  /** на меблях уже сидить тваринка */
  private occupied(p: Perch) {
    return this.env.roamers().some((b) => b.lvl > 0 && Math.abs(b.base - p.y) < 0.5 && inRect(p.top, b.x, b.z, 1))
  }

  /** скільки секунд поспіль терпить ласку */
  get petLimit() {
    return 8 + traitsOf(this.cat).affection * 0.14 - (this.kitten ? 2 : 0)
  }

  /** значок над котиком */
  icon() {
    const st = this.cat.stats
    if (this.kind === 'play') return this.phase === 'do' ? '🧶' : null
    if (this.annoyT > 0) return '😾'
    if (this.kind === 'petted') return this.petT > this.petLimit * 0.7 ? '😒' : '😻'
    if (this.kind === 'flee') return '😾'
    if (this.kind === 'zoom') return '💨'
    if ((this.kind === 'knock' || this.kind === 'swipe') && this.phase === 'do') return '😼'
    if (this.kind === 'sleep' && this.phase === 'do') return '💤'
    if (this.kind === 'beg') return this.env.bowls.bowl <= 3 ? '🍽️' : '💧'
    if (this.kind === 'court' && this.phase === 'do') return '💕'
    if (this.kind === 'fight' && this.phase === 'do') return '💢'
    if (this.kind === 'watch' && this.phase === 'do') return '💭'
    if (this.kind === 'poop' && this.phase === 'do') return '💩'
    if (st.satiety < 25) return '🍽️'
    if (st.hydration < 25) return '💧'
    if (!this.kitten && (st.bowel ?? 0) >= 70) return '💩'
    return null
  }

  anim() {
    if (this.jump) return 'jump'
    if (this.phase === 'go' || (this.topGoal && this.speed > 0)) return 'walk'
    if (this.kind === 'groom' && this.groomVar === 1) return 'groomFlank'
    if (this.kind === 'knock' || (this.kind === 'swipe' && !this.swiped && this.t > 0.4) || (this.kind === 'toy' && this.toyTick > 0.5)) return 'paw'
    if (this.kind === 'toy') return this.toyBored ? 'sit' : 'play'
    if (this.kind === 'court') return 'sit'
    if (this.kind === 'nurse') return 'eat'
    if (this.kind === 'nursing') return 'lieSide'
    if (this.kind === 'fetch') return 'sit'
    if (this.kind === 'fight') return this.swatT > 0 ? 'paw' : 'sit'
    if (this.kind === 'poop') return 'poop'
    if (this.kind === 'scratch' && this.spot === -1) return 'scratch'
    if (this.kind === 'swipe') return 'sit'
    if (this.kind === 'perch' || this.kind === 'down') return 'sit'
    if (this.kind === 'flee' || this.kind === 'zoom') return 'walk'
    if (this.kind === 'held') return 'held'
    return this.kind === 'feather' ? 'play' : this.kind
  }

  inside(r: { minX: number; maxX: number; minZ: number; maxZ: number }) {
    return inRect(r, this.x, this.z)
  }
}
