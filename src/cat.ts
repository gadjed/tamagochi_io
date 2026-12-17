// Котик: вільно гуляє квартирою, має свої миски. Добрий: з тваринками лише грається, НІКОЛИ не полює
import * as THREE from 'three'
import { inRect, pushOut, randomPoint, type Brain, type Place, type Rect } from './brain'
import { NavGrid } from './nav'
import { Apartment, CAT_BED, CAT_BOWL, CAT_WATER, edgeOf, type Perch } from './scene/apartment'
import { clamp } from './sim'
import type { Cat } from './state'

export type CatKind = 'idle' | 'walk' | 'sit' | 'groom' | 'sleep' | 'eat' | 'drink' | 'watch' | 'play' | 'petted' | 'beg' | 'feather'
  | 'perch' | 'down' | 'scratch' | 'knock'

/** пустощі котика — для підказок і звуків */
export type CatEvent =
  | { kind: 'perch'; name: string }
  | { kind: 'scratch'; spot: number; name: string }
  | { kind: 'knock'; plant: number }
  | { kind: 'scolded' }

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
}

export interface CatEnv {
  place: Place
  /** тваринки на вигулі */
  roamers(): Brain[]
  /** клітки: x центру, передній край столу */
  cages(): { x: number; front: number }[]
  /** пустощі сталися */
  event?(e: CatEvent): void
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)
/** котик тримається на такій відстані від тваринок, щоб нікого не налякати */
export const CAT_GENTLE_DIST = 2.6

export class CatBrain {
  x = CAT_BED.x
  z = CAT_BED.z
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

  /** з краю — униз, до точки біля меблів */
  private jumpDown(p: Perch, to: { x: number; z: number }, then: () => void) {
    this.leap(to.x, to.z, 0, () => { this.perch = null; then() }, { top: p.top, y: p.y })
  }

  /** нагорі: сидить, вмивається, дрімає, дивиться на клітку — а потім зістрибує */
  private decideUp() {
    const st = this.cat.stats, p = this.perch!
    if (st.satiety < 35 || st.hydration < 35 || this.perchT > this.perchFor) {
      this.start('down', { dur: 9 })
      // спершу підходить до краю, потім стрибає
      const e = edgeOf(p.top, p.from)
      this.topGoal = { x: e.x, z: e.z, wait: 0.25, then: () => this.jumpDown(p, p.from, () => {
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
    const list = this.env.roamers().filter((b) => b.act.kind !== 'held' && b.act.kind !== 'fall' && b.fear < 30 && !b.asleep)
    return list.sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))[0]
  }

  decide() {
    if (this.perch) return this.decideUp()
    const st = this.cat.stats
    const opts: [CatKind, number][] = [['idle', 12], ['walk', 30], ['sit', 12], ['groom', 30]]
    const home = this.home
    if (home) {
      // котик — не ангел: стрибає на меблі, дере диван, скидає вазони
      if (this.perchCd <= 0) opts.push(['perch', 26])
      if (this.scratchCd <= 0) opts.push(['scratch', 12])
      if (this.knockCd <= 0 && home.plants.some((p) => !p.down)) opts.push(['knock', 9])
    }
    if (st.satiety < 60) opts.push(this.cat.bowl > 3 ? ['eat', 90 - st.satiety] : ['beg', (60 - st.satiety) * 0.8])
    if (st.hydration < 60) opts.push(this.cat.water > 3 ? ['drink', 90 - st.hydration] : ['beg', (60 - st.hydration) * 0.8])
    if (st.energy < 50) opts.push(['sleep', (60 - st.energy) * 2])
    if (this.cageCd <= 0 && this.env.cages().length) opts.push(['watch', 20])
    const buddy = this.playCd <= 0 ? this.playmate() : undefined
    if (buddy && st.energy > 25) opts.push(['play', 70])
    let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
    let kind: CatKind = 'idle'
    for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }

    switch (kind) {
      case 'idle': return this.start('idle', { dur: rand(2, 5) })
      case 'sit': return this.start('sit', { dur: rand(4, 9) })
      case 'groom':
        this.groomVar = Math.random() < 0.5 ? 0 : 1
        return this.start('groom', { dur: rand(5, 9) })
      case 'perch': {
        const list = home!.allPerches().filter((p) => this.nav.free(p.from.x, p.from.z))
        const p = list[Math.floor(Math.random() * list.length)]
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
        const sps = home!.scratchSpots
        this.spot = Math.floor(Math.random() * sps.length)
        this.scratchCd = rand(50, 100)
        const sp = sps[this.spot]
        return this.start('scratch', { tx: sp.from.x, tz: sp.from.z, dur: rand(3.5, 6) })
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
      case 'eat': return this.start('eat', { tx: CAT_BOWL.x, tz: CAT_BOWL.z - 2.6, dur: 5 })
      case 'drink': return this.start('drink', { tx: CAT_WATER.x, tz: CAT_WATER.z - 2.6, dur: 4 })
      case 'beg': return this.start('beg', { tx: (CAT_BOWL.x + CAT_WATER.x) / 2, tz: CAT_BOWL.z - 3, dur: 8 })
      case 'sleep': {
        // найчастіше — на дивані, ліжку чи кріслі, а не в лежанці
        const soft = home ? home.allPerches().filter((p) => /диван|ліжко|крісло/.test(p.name) && this.nav.free(p.from.x, p.from.z)) : []
        if (soft.length && Math.random() < 0.75) {
          const p = soft[Math.floor(Math.random() * soft.length)]
          this.viaStep = null
          this.wantSleep = true
          this.start('perch', { tx: p.from.x, tz: p.from.z })
          this.goal = p
          return
        }
        return this.start('sleep', { tx: CAT_BED.x, tz: CAT_BED.z, dur: rand(25, 50) })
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

  update(dt: number, h: CatHand) {
    const st = this.cat.stats
    this.t += dt
    this.playCd -= dt
    this.cageCd -= dt
    this.perchCd -= dt
    this.scratchCd -= dt
    this.knockCd -= dt
    if (this.perch) this.perchT += dt
    st.satiety = clamp(st.satiety - 0.045 * dt)
    st.hydration = clamp(st.hydration - 0.055 * dt)
    st.fun = clamp(st.fun - 0.04 * dt)
    st.energy = clamp(st.energy + (this.kind === 'sleep' && this.phase === 'do' ? 0.6 : -0.06) * dt)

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
    // гладять — муркоче і нікуди не йде
    if (h.tool === 'hand' && h.pressed && h.overCat && this.perch && h.speed > 2.5 && !this.topGoal) {
      // різкий змах рукою — зганяє з меблів (повільно — це погладити)
      const p = this.perch
      this.wantSleep = false
      this.start('down', { dur: 9 })
      this.jumpDown(p, p.from, () => { this.perchCd = rand(60, 120); this.decide() })
      return
    }
    if (h.tool === 'hand' && h.pressed && h.overCat) {
      if (this.kind === 'scratch' || this.kind === 'knock') this.env.event?.({ kind: 'scolded' })
      if (this.kind !== 'petted') this.start('petted', { dur: 999 })
      if (h.speed > 0.3) st.fun = clamp(st.fun + 5 * dt)
    } else if (this.kind === 'petted') this.decide()
    else if (h.tool === 'feather' && h.inRoom && h.speed > 0.8 && st.energy > 20 &&
        Math.hypot(h.x - this.x, h.z - this.z) < 14 && this.kind !== 'feather' && this.kind !== 'sleep') {
      // ганяється за пір'їнкою в руці гравця
      this.start('feather', { tx: h.x, tz: h.z, dur: 2, phase: 'go' })
    }

    switch (this.kind) {
      case 'feather': {
        if (h.tool === 'feather' && h.speed > 0.8) this.dur = this.t + 1.5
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
          this.face(CAT_BOWL.x, CAT_BOWL.z, dt)
          const k = Math.min(this.cat.bowl, 14 * dt)
          this.cat.bowl -= k
          st.satiety = clamp(st.satiety + k * 1.2)
          if (this.t > this.dur || this.cat.bowl <= 0) {
            // поїв — умивається
            this.groomVar = 0
            this.start('groom', { dur: rand(5, 8) })
          }
        }
        break
      case 'drink':
        if (this.phase === 'do') {
          this.face(CAT_WATER.x, CAT_WATER.z, dt)
          const k = Math.min(this.cat.water, 12 * dt)
          this.cat.water -= k
          st.hydration = clamp(st.hydration + k * 1.5)
          if (this.t > this.dur || this.cat.water <= 0) this.decide()
        }
        break
      case 'beg':
        if (this.phase === 'do') {
          this.face(CAT_BOWL.x, CAT_BOWL.z, dt)
          if (this.cat.bowl > 3 || this.cat.water > 3 || this.t > this.dur) this.decide()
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
      case 'walk':
        break
      case 'petted':
        break
      default:
        if (this.phase === 'do' && this.t > this.dur) this.decide()
    }
    this.move(dt)
    this.keepGentle()
  }

  /** на яку поверхню над підлогою вказує курсор */
  private perchAt(x: number, z: number, y: number) {
    if (!this.home || y < 0.8) return null
    return this.home.allPerches().find((p) => Math.abs(y - p.y) < 1.6 && inRect(p.area, x, z, 2.6)) ?? null
  }

  /** за пір'їнкою — хоч на диван, хоч на стіл, хоч на ліжко */
  private chaseFeather(h: CatHand, dt: number) {
    const want = this.perchAt(h.x, h.z, h.y ?? 0)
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
      if (this.kind !== 'play') this.t = 0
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
    const pace = this.kind === 'feather' ? 7 : this.kind === 'play' ? 3.2 : 3.6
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
    if (this.y > 0.5 || this.jump) return
    for (const b of this.env.roamers()) {
      if (b.act.kind === 'held') continue
      const dx = this.x - b.x, dz = this.z - b.z
      const d = Math.hypot(dx, dz)
      const min = CAT_GENTLE_DIST * 0.8
      if (d < min && d > 0.001) {
        this.x = b.x + (dx / d) * min
        this.z = b.z + (dz / d) * min
      }
    }
  }

  /** значок над котиком */
  icon() {
    const st = this.cat.stats
    if (this.kind === 'play') return this.phase === 'do' ? '🧶' : null
    if (this.kind === 'petted') return '😻'
    if (this.kind === 'knock' && this.phase === 'do') return '😼'
    if (this.kind === 'sleep' && this.phase === 'do') return '💤'
    if (this.kind === 'beg') return this.cat.bowl <= 3 ? '🍽️' : '💧'
    if (this.kind === 'watch' && this.phase === 'do') return '💭'
    if (st.satiety < 25) return '🍽️'
    if (st.hydration < 25) return '💧'
    return null
  }

  anim() {
    if (this.jump) return 'jump'
    if (this.phase === 'go') return 'walk'
    if (this.kind === 'groom' && this.groomVar === 1) return 'groomFlank'
    if (this.kind === 'knock') return 'paw'
    if (this.kind === 'perch' || this.kind === 'down') return 'sit'
    return this.kind === 'feather' ? 'play' : this.kind
  }

  inside(r: { minX: number; maxX: number; minZ: number; maxZ: number }) {
    return inRect(r, this.x, this.z)
  }
}
