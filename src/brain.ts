import * as THREE from 'three'
import { CAGE, SPECIES, SPOTS, type FoodId, type ItemId } from './config'
import type { Equipment } from './scene/items'
import type { Tool } from './scene/hand'
import { clamp, emotionOf, isSick, MAX_POOPS } from './sim'
import type { Save, TrickId } from './state'

export interface FoodDrop { id: FoodId; x: number; z: number; mesh: THREE.Object3D }

export interface HandInfo {
  x: number
  z: number
  speed: number
  inside: boolean
  tool: Tool
  food: FoodId | null
  pressed: boolean
  overPet: boolean
  /** натискання почалося на тваринці */
  grab: boolean
}

export interface BrainHooks {
  ate(id: FoodId, fromHand: boolean): void
  takeFood(drop: FoodDrop): void
  poop(x: number, z: number): void
  say(msg: string): void
}

type Kind =
  | 'idle' | 'wander' | 'groom' | 'eat' | 'eatHand' | 'drink' | 'hay' | 'sleep'
  | 'poop' | 'wheel' | 'tunnel' | 'chew' | 'ball' | 'beg' | 'approach'
  | 'flee' | 'hide' | 'petted' | 'chase'
  | 'held' | 'fall' | 'bath' | 'trick'

interface Action {
  kind: Kind
  phase: 'go' | 'do'
  t: number
  tx: number
  tz: number
  dur: number
  drop?: FoodDrop
  show?: TrickId | 'confused'
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)

export class Brain {
  x = 0
  z = 0.8
  y = 0
  heading = 0
  speed = 0
  fear = 0
  act: Action = { kind: 'idle', phase: 'do', t: 0, tx: 0, tz: 0, dur: 1.5 }
  private trustPenaltyCd = 0
  private vy = 0

  constructor(
    private s: Save,
    private eq: Equipment,
    private foods: FoodDrop[],
    private ballPos: THREE.Vector3,
    private hooks: BrainHooks,
  ) {}

  private has(id: ItemId) {
    return this.s.owned.includes(id)
  }

  get asleep() {
    return this.act.kind === 'sleep' && this.act.phase === 'do'
  }

  emotion() {
    return emotionOf(this.s, { fear: this.fear, asleep: this.asleep, petted: this.act.kind === 'petted' })
  }

  /** назва анімації для моделі */
  anim() {
    const a = this.act
    if (a.phase === 'go') return 'walk'
    if (a.kind === 'hay') return 'eat'
    if (a.kind === 'trick') return a.show!
    if (a.kind === 'fall') return 'held'
    if (a.kind === 'hide' || a.kind === 'approach') return 'idle'
    return a.kind
  }

  private start(kind: Kind, o: Partial<Action> = {}) {
    if (this.act.kind === 'wheel' && this.act.phase === 'do') {
      this.z = SPOTS.wheel.z + 1.4
    }
    this.y = 0
    this.act = { kind, phase: 'go', t: 0, tx: this.x, tz: this.z, dur: 2, ...o }
  }

  /** чи вільна тваринка виконати команду */
  get free() {
    return ['idle', 'wander', 'groom', 'beg', 'approach'].includes(this.act.kind) && this.fear < 40
  }

  performTrick(show: TrickId | 'confused') {
    this.start('trick', { phase: 'do', dur: 1.6, show })
  }

  private nearestFood() {
    let best: FoodDrop | undefined
    let bd = Infinity
    for (const f of this.foods) {
      const d = Math.hypot(f.x - this.x, f.z - this.z)
      if (d < bd) { bd = d; best = f }
    }
    return best
  }

  private decide() {
    const st = this.s.stats
    const tr = this.s.traits
    const sick = isSick(this.s)
    const active = sick ? 0.1 : 1
    const vig = st.energy / 100
    const opts: [Kind, number][] = [
      ['idle', 40],
      ['wander', (30 + tr.curiosity * 0.7) * active],
      ['groom', 15],
    ]
    const food = this.nearestFood()
    if (food && st.satiety < 92) opts.push(['eat', (105 - st.satiety) * (1.5 + tr.gluttony / 50)])
    if (!food && st.satiety < 40) opts.push(['beg', 25 + tr.gluttony])
    if (this.has('hayrack') && this.s.hay > 5 && st.satiety < 75) opts.push(['hay', (85 - st.satiety) * 2])
    if (this.s.water > 2 && st.hydration < 70) opts.push(['drink', (80 - st.hydration) * 3])
    if (st.energy < 55) opts.push(['sleep', (60 - st.energy) * 4])
    if (this.has('wheel')) opts.push(['wheel', tr.playfulness * 1.6 * vig * active])
    if (this.has('tunnel')) opts.push(['tunnel', (tr.curiosity + tr.playfulness) * 0.55 * vig * active])
    if (this.has('ball')) opts.push(['ball', tr.playfulness * 0.9 * vig * active])
    if (this.has('chew')) opts.push(['chew', 30 * active])
    if (st.trust > 55) opts.push(['approach', tr.curiosity * 0.6 * active])

    let kind: Kind = 'idle'
    if (st.energy < 10) kind = 'sleep'
    else {
      let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
      for (const [k, w] of opts) {
        r -= w
        if (r <= 0) { kind = k; break }
      }
    }
    this.begin(kind, food)
  }

  private begin(kind: Kind, food?: FoodDrop) {
    const W = CAGE.halfW - 1, D = CAGE.halfD - 0.9
    switch (kind) {
      case 'idle': return this.start('idle', { phase: 'do', dur: rand(1.5, 4.5) })
      case 'groom': return this.start('groom', { phase: 'do', dur: rand(2, 4) })
      case 'wander': return this.start('wander', { tx: rand(-W, W), tz: rand(-D + 0.8, D) })
      case 'eat': return this.start('eat', { drop: food, tx: food!.x, tz: food!.z, dur: 2.4 })
      case 'beg': return this.start('beg', { tx: rand(-2, 2), tz: D, dur: rand(3, 5) })
      case 'hay': return this.start('hay', { tx: SPOTS.hayrack.x, tz: SPOTS.hayrack.z + 1.35, dur: 4 })
      case 'drink': {
        const x = this.has('bottle') ? -4.6 : SPOTS.water.x + 1.1
        return this.start('drink', { tx: x, tz: SPOTS.water.z, dur: 3 })
      }
      case 'sleep':
        return this.has('house')
          ? this.start('sleep', { tx: SPOTS.house.x, tz: SPOTS.house.z + 0.1 })
          : this.start('sleep', { tx: W, tz: -D + 0.5 })
      case 'wheel': return this.start('wheel', { tx: SPOTS.wheel.x, tz: SPOTS.wheel.z + 1.35, dur: rand(6, 14) })
      case 'tunnel': {
        const side = this.x < SPOTS.tunnel.x ? -1 : 1
        return this.start('tunnel', { tx: SPOTS.tunnel.x + side * 2, tz: SPOTS.tunnel.z })
      }
      case 'chew': return this.start('chew', { tx: SPOTS.chew.x, tz: SPOTS.chew.z + 1.15, dur: rand(3, 6) })
      case 'ball': return this.start('ball', { dur: rand(5, 9) })
      case 'approach': return this.start('approach', { tx: rand(-2, 2), tz: D, dur: rand(2, 4) })
    }
  }

  private flee(h: HandInfo) {
    if (this.trustPenaltyCd <= 0) {
      this.s.stats.trust = clamp(this.s.stats.trust - 3)
      this.trustPenaltyCd = 8
      this.hooks.say(`${this.s.name}: переляк! Рухай рукою повільніше.`)
    }
    if (this.has('house')) return this.start('flee', { tx: SPOTS.house.x, tz: SPOTS.house.z + 0.1 })
    this.start('flee', {
      tx: (h.x > 0 ? -1 : 1) * (CAGE.halfW - 0.8),
      tz: (h.z > 0 ? -1 : 1) * (CAGE.halfD - 0.8),
    })
  }

  private updateFear(dt: number, h: HandInfo) {
    const st = this.s.stats
    const d = Math.hypot(h.x - this.x, h.z - this.z)
    let gain = 0
    const handled = this.act.kind === 'held' || this.act.kind === 'fall' || this.act.kind === 'bath'
    if (h.inside && h.tool !== 'feather' && !handled && d < 3.2) {
      const shy = (1.15 - this.s.traits.bravery / 100) * (1.1 - st.trust / 100)
      const near = 1 - d / 3.2
      gain = Math.min(Math.max(0, h.speed - 3.5), 25) * 9 * near * shy
      if (st.trust < 25 && d < 1.8 && !this.asleep) gain += 30 * shy
    }
    this.fear = clamp(this.fear + (gain - 16) * dt)
    this.trustPenaltyCd -= dt
  }

  update(dt: number, h: HandInfo) {
    const s = this.s, st = s.stats
    this.updateFear(dt, h)
    let a = this.act
    a.t += dt
    const k = a.kind
    const handDist = Math.hypot(h.x - this.x, h.z - this.z)
    const busy = k === 'poop' || k === 'flee' || k === 'hide' ||
      k === 'held' || k === 'fall' || k === 'bath' || k === 'trick'

    if (h.grab && h.tool === 'carry' && !['held', 'fall', 'flee', 'hide'].includes(k)) {
      if (st.trust >= 60 && !isSick(s)) {
        this.start('held', { phase: 'do' })
        this.fear = 0
        this.move(dt, 0)
        return
      }
      if (isSick(s)) this.hooks.say(`${s.name} хворіє, краще не чіпати`)
      else {
        this.hooks.say(`${s.name} ще не дається на руки. Потрібна довіра від 60`)
        this.fear = 75
      }
    }
    const washing = h.tool === 'bath' && h.pressed && h.overPet && this.fear < 40
    if (washing && !busy && !['wheel', 'tunnel', 'sleep'].includes(k)) {
      this.start('bath', { phase: 'do' })
      return
    }

    // реакції, що перебивають поточну дію
    if (this.fear > 60 && !['flee', 'hide', 'held', 'fall'].includes(k)) {
      this.flee(h)
    } else if (!busy && st.bowel >= 100 && k !== 'sleep' && k !== 'petted') {
      if (this.has('litter') && Math.random() < 0.8) {
        this.start('poop', { tx: SPOTS.litter.x + rand(-0.4, 0.5), tz: SPOTS.litter.z + rand(-0.1, 0.5), dur: 1.8 })
      } else {
        this.start('poop', { phase: 'do', dur: 1.8 })
      }
    } else if (!busy) {
      const petting = h.tool === 'hand' && h.pressed && h.overPet && this.fear < 40
      const offering = h.tool === 'food' && h.pressed && h.food && h.inside && handDist < 3.6 &&
        (st.trust >= 40 || (st.trust >= 20 && st.satiety < 25)) && st.satiety < 97 && this.fear < 40
      const hunting = h.tool === 'feather' && h.inside && h.speed > 0.8 && handDist < 6 &&
        !isSick(s) && st.energy > 15 && this.fear < 40 && k !== 'sleep'
      if (petting && k !== 'petted' && k !== 'wheel' && k !== 'tunnel') {
        this.start('petted', { phase: 'do', dur: 999 })
      } else if (offering && k !== 'eatHand' && k !== 'wheel' && k !== 'sleep') {
        this.start('eatHand', { dur: 2 })
      } else if (hunting && k !== 'chase' && k !== 'wheel') {
        this.start('chase', { dur: 1.5 })
      } else if ((k === 'idle' || k === 'wander' || k === 'beg') && st.satiety < 85 && this.foods.length) {
        this.begin('eat', this.nearestFood())
      }
    }

    a = this.act
    let pace = SPECIES[s.species].speed * (isSick(s) ? 0.5 : 1)

    switch (a.kind) {
      case 'flee':
        pace *= 2
        break
      case 'held': {
        if (!(h.tool === 'carry' && h.pressed)) {
          this.vy = 0
          this.act = { ...a, kind: 'fall', t: 0 }
          break
        }
        const f = 1 - Math.exp(-10 * dt)
        this.x += (THREE.MathUtils.clamp(h.x, -CAGE.halfW + 0.7, CAGE.halfW - 0.7) - this.x) * f
        this.z += (THREE.MathUtils.clamp(h.z, -CAGE.halfD + 0.6, CAGE.halfD - 0.6) - this.z) * f
        this.y += (1.7 - this.y) * f
        st.fun = clamp(st.fun + 2.5 * dt)
        st.trust = clamp(st.trust + 0.25 * dt)
        break
      }
      case 'fall':
        this.vy -= 14 * dt
        this.y = Math.max(0, this.y + this.vy * dt)
        if (this.y === 0) this.decide()
        break
      case 'bath': {
        if (!(h.tool === 'bath' && h.pressed && h.overPet)) { this.decide(); break }
        if (h.speed > 0.3) {
          st.fur = clamp(st.fur + 14 * dt)
          st.trust = clamp(st.trust + 0.2 * dt)
        }
        break
      }
      case 'chase':
        pace *= 1.6
        if (h.tool === 'feather' && h.inside && h.speed > 0.8) a.dur = a.t + 1.2
        a.tx = h.x
        a.tz = h.z
        a.phase = handDist < 0.9 ? 'do' : 'go'
        st.fun = clamp(st.fun + 4 * dt)
        st.energy = clamp(st.energy - 0.8 * dt)
        st.trust = clamp(st.trust + 0.15 * dt)
        if (a.t > a.dur || st.energy < 8) this.decide()
        break
      case 'ball':
        a.tx = this.ballPos.x
        a.tz = this.ballPos.z
        st.fun = clamp(st.fun + 2.5 * dt)
        st.energy = clamp(st.energy - 0.4 * dt)
        if (a.t > a.dur) this.decide()
        break
      case 'eatHand': {
        if (!(h.tool === 'food' && h.pressed && h.food)) { this.decide(); break }
        a.tx = h.x
        a.tz = h.z
        if (handDist < 1.05) {
          if (a.phase === 'go') { a.phase = 'do'; a.t = 0 }
          this.face(h.x, h.z, dt)
          if (a.t > a.dur) {
            this.hooks.ate(h.food, true)
            this.decide()
          }
        } else a.phase = 'go'
        break
      }
      case 'petted': {
        if (!(h.tool === 'hand' && h.pressed && h.overPet)) { this.decide(); break }
        const aff = 0.4 + s.traits.affection / 100
        if (h.speed > 0.3 && h.speed < 7) {
          st.fun = clamp(st.fun + 4 * aff * dt)
          st.trust = clamp(st.trust + 0.7 * aff * dt)
        }
        break
      }
      case 'sleep':
        if (a.phase === 'do' && st.energy >= 98) this.decide()
        break
      case 'eat':
        if (a.drop && !this.foods.includes(a.drop)) { this.decide(); break }
        if (a.phase === 'do' && a.t > a.dur) {
          const d = a.drop!
          this.hooks.takeFood(d)
          this.hooks.ate(d.id, false)
          this.decide()
        }
        break
      case 'drink':
        if (a.phase === 'do') {
          if (s.water > 0) {
            st.hydration = clamp(st.hydration + 24 * dt)
            s.water = clamp(s.water - (this.has('bottle') ? 4 : 12) * dt)
          }
          if (a.t > a.dur || s.water <= 0) this.decide()
        }
        break
      case 'hay':
        if (a.phase === 'do') {
          st.satiety = clamp(st.satiety + 7 * dt)
          st.bowel = clamp(st.bowel + 4 * dt)
          s.hay = clamp(s.hay - 5 * dt)
          if (a.t > a.dur || s.hay <= 0) this.decide()
        }
        break
      case 'wheel':
        if (a.phase === 'do') {
          this.x = SPOTS.wheel.x
          this.z = SPOTS.wheel.z
          this.y = 0.22
          this.heading = Math.PI / 2
          if (this.eq.wheelRotor) this.eq.wheelRotor.rotation.z -= 5 * dt
          st.fun = clamp(st.fun + 4.5 * dt)
          st.energy = clamp(st.energy - 1.2 * dt)
          if (a.t > a.dur || st.energy < 10) this.decide()
        }
        break
      case 'tunnel':
        if (a.phase === 'do') {
          if (a.dur !== -1) {
            // дійшли до входу — тепер біжимо наскрізь
            const out = this.x < SPOTS.tunnel.x ? 2.3 : -2.3
            this.act = { ...a, phase: 'go', t: 0, dur: -1, tx: SPOTS.tunnel.x + out }
          } else {
            st.fun = clamp(st.fun + 16)
            this.decide()
          }
        }
        break
      case 'poop':
        if (a.phase === 'do' && a.t > a.dur) {
          st.bowel = 0
          if (s.poops.length < MAX_POOPS) {
            this.hooks.poop(this.x - Math.sin(this.heading) * 0.95, this.z - Math.cos(this.heading) * 0.95)
          }
          this.decide()
        }
        break
      case 'chew':
        if (a.phase === 'do') {
          st.fun = clamp(st.fun + 3 * dt)
          if (a.t > a.dur) this.decide()
        }
        break
      case 'hide':
        if (a.t > a.dur && this.fear < 25) this.decide()
        break
      default:
        if (a.phase === 'do' && a.t > a.dur) this.decide()
    }

    this.move(dt, pace)
  }

  private face(x: number, z: number, dt: number) {
    const want = Math.atan2(x - this.x, z - this.z)
    let diff = want - this.heading
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    this.heading += diff * (1 - Math.exp(-10 * dt))
  }

  private move(dt: number, pace: number) {
    const a = this.act
    this.speed = 0
    if (a.phase !== 'go') return
    const dx = a.tx - this.x, dz = a.tz - this.z
    const d = Math.hypot(dx, dz)
    const arrive = a.kind === 'ball' || a.kind === 'eatHand' || a.kind === 'chase' ? 0 : a.kind === 'eat' ? 0.75 : 0.2
    // таймаут — на випадок, якщо ціль недосяжна
    if (d <= arrive || a.t > 9) {
      if (a.kind === 'wander') return this.decide()
      if (a.kind === 'flee') return this.start('hide', { phase: 'do', dur: rand(3, 6) })
      a.phase = 'do'
      a.t = 0
      return
    }
    if (d < 0.01) return
    const step = Math.min(d, pace * dt)
    this.face(a.tx, a.tz, dt)
    this.x += (dx / d) * step
    this.z += (dz / d) * step
    this.speed = pace

    const inProp = a.kind === 'wheel' || a.kind === 'tunnel'
    if (!inProp) {
      for (const o of this.eq.obstacles) {
        const ox = this.x - o.x, oz = this.z - o.z
        const od = Math.hypot(ox, oz), min = o.r + 0.35
        if (od < min && od > 0.001) {
          // виштовхуємо і трохи ведемо по дотичній, щоб обійти
          this.x = o.x + (ox / od) * min
          this.z = o.z + (oz / od) * min
          const sign = ox * dz - oz * dx > 0 ? -1 : 1
          this.x += (-oz / od) * step * 0.7 * sign
          this.z += (ox / od) * step * 0.7 * sign
        }
      }
    }
    this.x = THREE.MathUtils.clamp(this.x, -CAGE.halfW + 0.6, CAGE.halfW - 0.6)
    this.z = THREE.MathUtils.clamp(this.z, -CAGE.halfD + 0.5, CAGE.halfD - 0.5)
  }
}
