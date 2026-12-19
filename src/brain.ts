import * as THREE from 'three'
import { baseOf, HAMMOCK_REST_Y, interests, isBird, SPECIES, turn, type FoodId, type ItemId, type MultiItem, type PlaceId, type Spot, type Spots, type Species } from './config'
import type { Tool } from './scene/hand'
import type { Obstacle } from './scene/items'
import { clamp, emotionOf, growth, homesick, isAdult, isNewborn, isSick, MAX_POOPS } from './sim'
import { suitors, type Meeting } from './social'
import type { Cage, Pet, TrickId } from './state'
import { NavGrid } from './nav'

/** їжа: lvl — на якому поверсі (полиця клітки, диван, стіл); без нього — на дні чи підлозі */
export interface FoodDrop {
  id: FoodId; x: number; z: number; mesh: THREE.Object3D; lvl?: number
  /** хто вже понюхав і відмовився (нелюба їжа) */
  snub?: number[]
}

export interface HandInfo {
  x: number
  z: number
  speed: number
  /** рука над клітекою цієї тваринки */
  inside: boolean
  tool: Tool
  food: FoodId | null
  pressed: boolean
  /** курсор саме над цією тваринкою */
  overPet: boolean
  /** натискання почалося на цій тваринці */
  grab: boolean
  /** можна взяти на руки й без довіри 60 (на вигулі) */
  easyGrab?: boolean
}

export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }
/** поверх: прямокутник, по якому можна ходити, на висоті y */
export interface Level extends Rect { y: number }
export interface RampEnd { x: number; z: number; lvl: number }
/** драбинка між поверхами; у квартирі — стрибок на меблі чи лазіння по оббивці (лише для тих, хто вміє) */
export interface Ramp { lo: RampEnd; hi: RampEnd; kind?: 'jump' | 'climb' | 'fly' }
/** прохід із зони: точка з цього боку й точка з того */
export interface Door { x: number; z: number; ox: number; oz: number; to: number }
/** частина нижнього поверху зі стінами: хатинка, кімната */
export interface Zone extends Rect { doors: Door[] }

/** місце, де ходить тваринка: клітка або квартира */
export interface Place {
  cage: Cage
  spots: Spots
  levels: Level[]
  ramps: Ramp[]
  /** тверді прямокутники на підлозі: стінки хатинки, меблі, стіни */
  boxes: Rect[]
  zones: Zone[]
  eq: { obstacles: Obstacle[]; wheelRotor?: THREE.Object3D }
  /** квартира, а не клітка */
  roam: boolean
  /** цікаві місця для вигулу; hide — схованка, щоб поспати */
  pois: { x: number; z: number; hide?: boolean; table?: boolean }[]
  /** пташина клітка: поверх-гойдалка (якщо є) */
  swingLvl?: number
}

export const inRect = (r: Rect, x: number, z: number, m = 0) =>
  x >= r.minX - m && x <= r.maxX + m && z >= r.minZ - m && z <= r.maxZ + m

/** найвищий поверх над точкою (для того, кого відпустили з руки) */
export function levelAt(pl: Place, x: number, z: number) {
  for (let i = pl.levels.length - 1; i > 0; i--) if (inRect(pl.levels[i], x, z)) return i
  return 0
}

export function zoneOf(pl: Place, x: number, z: number) {
  return pl.zones.findIndex((r) => inRect(r, x, z))
}

/** куди йти спершу, щоб потрапити в іншу зону: до дверей, потім крізь них */
export function via(pl: Place, x: number, z: number, tx: number, tz: number) {
  const a = zoneOf(pl, x, z), b = zoneOf(pl, tx, tz)
  if (a === b) return null
  if (a >= 0) {
    const d = pl.zones[a].doors.find((d) => d.to === b) ?? pl.zones[a].doors[0]
    return d ? { x: d.x, z: d.z, ox: d.ox, oz: d.oz } : null
  }
  // з відкритого простору — у зону через її двері назовні
  const d = pl.zones[b].doors.find((d) => d.to === -1)
  return d ? { x: d.ox, z: d.oz, ox: d.x, oz: d.z } : null
}

/** виштовхує коло з прямокутника */
/** пара тваринок на одному поверсі: розсуваємо, крім випадку, коли хтось у зоні (хатинка, двері) — там тісно, розштовхувати нічим */
export function separatePair(a: Brain, b: Brain, pl: Place) {
  if (zoneOf(pl, a.x, a.z) >= 0 || zoneOf(pl, b.x, b.z) >= 0) return
  pushApart(a, b)
}

/** дві тваринки накладаються: відсуваємо, але нерухому майже не чіпаємо — пересувається той, хто рухається */
export function pushApart(a: Brain, b: Brain) {
  const dx = b.x - a.x, dz = b.z - a.z
  const d = Math.hypot(dx, dz) || 0.001
  const min = a.radius + b.radius
  if (d >= min) return
  const overlap = min - d
  const wa = a.speed > 0.3 ? 1 : 0, wb = b.speed > 0.3 ? 1 : 0
  // рухається лише одна — її обходить сама (sideStep), тож легке накладання не розштовхуємо:
  // інакше відштовхування тягне назад уздовж лінії між центрами і тварина застрягає біля сусідки
  if (wa !== wb && overlap < min * 0.4) return
  // якщо обоє стоять — ділимо порівну; якщо рухається лише один — відсуває його
  const sa = wa + wb === 0 ? 0.5 : wa / (wa + wb)
  const sb = 1 - sa
  a.x -= (dx / d) * overlap * sa
  a.z -= (dz / d) * overlap * sa
  b.x += (dx / d) * overlap * sb
  b.z += (dz / d) * overlap * sb
  a.clampIn()
  b.clampIn()
}

export function pushOut(r: Rect, x: number, z: number, rad: number) {
  const cx = THREE.MathUtils.clamp(x, r.minX, r.maxX), cz = THREE.MathUtils.clamp(z, r.minZ, r.maxZ)
  const dx = x - cx, dz = z - cz
  const d = Math.hypot(dx, dz)
  if (d >= rad) return null
  if (d > 1e-4) return { x: cx + (dx / d) * rad, z: cz + (dz / d) * rad }
  // центр усередині: до найближчої грані
  const opts = [
    { x: r.minX - rad, z, k: x - r.minX }, { x: r.maxX + rad, z, k: r.maxX - x },
    { x, z: r.minZ - rad, k: z - r.minZ }, { x, z: r.maxZ + rad, k: r.maxZ - z },
  ]
  return opts.sort((p, q) => p.k - q.k)[0]
}

/** випадкова вільна точка на поверсі */
/** з якої висоти (у світових одиницях) хом'як перекидається, падаючи зі стінки */
export const FLIP_HEIGHT = 1.2
/** на скільки перед мордою хом'як риє (м) */
export const DIG_REACH = 0.6

export function randomPoint(pl: Place, lvl: number, m = 0.9) {
  const L = pl.levels[lvl] ?? pl.levels[0]
  let x = 0, z = 0
  for (let i = 0; i < 12; i++) {
    x = L.minX + m + Math.random() * Math.max(0, L.maxX - L.minX - 2 * m)
    z = L.minZ + m + Math.random() * Math.max(0, L.maxZ - L.minZ - 2 * m)
    if (lvl > 0 || !pl.boxes.some((b) => inRect(b, x, z, 0.5))) break
  }
  return { x, z }
}

/** усе, що тваринка знає про своє місце; підмінюється при переселенні */
export interface Env {
  view: Place
  foods: FoodDrop[]
  ballPos: THREE.Vector3 | null
  /** інші тваринки в цій клітці */
  mates: () => Brain[]
  /** тіснота клітки: 0 — нормально */
  crowd: () => number
  /** у клітці чужий вид */
  mixed?: () => boolean
}

export interface BrainHooks {
  ate(b: Brain, id: FoodId, fromHand: boolean): void
  takeFood(b: Brain, drop: FoodDrop): void
  poop(b: Brain, x: number, z: number): void
  say(msg: string): void
  /** двоє зустрілися: що з цього вийде (стосунки вже змінено) */
  meet(a: Brain, b: Brain): Meeting
  /** зустріч скінчилася */
  parted(a: Brain, b: Brain, kind: Meeting): void
  /** застрягла біля легкого предмета — відсунути носом на (dx, dz); false — не вийшло (тоді перелізе) */
  nudge?(b: Brain, id: PlaceId, dx: number, dz: number): boolean
  /** перелізла через предмет, що заважав */
  climbedOver?(b: Brain, id: PlaceId | undefined): void
  /** малюк уперше п'є мамине молоко */
  milk?(baby: Brain, mom: Brain): void
  /** мама привела малюка, що відбився */
  fetched?(mom: Brain, baby: Brain): void
  /** відмовилась від нелюбої їжі (fromHand — з руки) */
  refused?(b: Brain, id: FoodId, fromHand: boolean): void
  /** гладили задовго: 'enough' — уже досить, 'bite' — набридло, відходить (і може куснути) */
  petEnough?(b: Brain, stage: 'enough' | 'bite'): void
  /** хом'як копає підстилку в (x, z) — шар росте */
  dig(b: Brain, x: number, z: number, dt: number): void
}

type Kind =
  | 'idle' | 'wander' | 'groom' | 'eat' | 'eatHand' | 'drink' | 'hay' | 'bowl' | 'sleep' | 'yuck'
  /** малюк п'є мамине молоко; мама лежить на боці й годує; мама йде по малюка, що відбіг */
  | 'nurse' | 'nursing' | 'fetch'
  | 'poop' | 'wheel' | 'tunnel' | 'chew' | 'gnaw' | 'ball' | 'beg' | 'approach'
  /** хом'як дереться по ґратах; зірвався — лежить на спинці; перевертається назад */
  | 'scale' | 'flop' | 'rollover'
  | 'flee' | 'hide' | 'petted' | 'chase'
  /** витівки: чухається, витягується, лежить на боці, перекидається; кувырок і стрибки — за видом */
  | 'itch' | 'rearLick' | 'stretch' | 'lieSide' | 'roll' | 'somersault' | 'hop'
  /** шиншила сама купається в піску з миски */
  | 'dustbath'
  /** хом'як розриває підстилку: шар росте */
  | 'dig'
  | 'held' | 'fall' | 'bath' | 'trick'
  /** птахи: висиджує яйця; щебече; балакає з дзеркальцем; гойдається */
  | 'brood' | 'sing' | 'mirror' | 'swing'
  | 'meet' | 'await' | 'follow' | Meeting

interface Action {
  kind: Kind
  phase: 'go' | 'do'
  t: number
  tx: number
  tz: number
  dur: number
  drop?: FoodDrop
  show?: TrickId | 'confused'
  partner?: Brain
  /** на який поверх іти */
  lvl?: number
  /** висота поверхні предмета, у який застрибувати й лежати (гамак) */
  lift?: number
  /** куди дивитися на місці (ґрати клітки) */
  fx?: number
  fz?: number
  /** маленька хатка, у яку залазить і ховається: усередині її не видно */
  den?: PlaceId
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)

/** стрибок на меблі чи з них: тривалість, с, і висота дуги над вищою точкою */
const JUMP_TIME = 0.5
/** висота дуги, коли тваринка перелазить через предмет */
const OVER_ARC = 0.9
/** які предмети тваринка може відсунути носом (решту — перелізти) */
const NUDGE = new Set(['chew', 'sand', 'water'])
/** дії, де ціль — інша тваринка чи м'ячик, що рухаються */
const CHASING = new Set<string>(['meet', 'await', 'follow', 'chase', 'nurse', 'fetch', 'eatHand', 'ball', 'approach', 'beg'])

/** наскільки близько треба підійти, щоб дія почалась */
const arriveOf = (kind: string) => ['ball', 'eatHand', 'chase', 'meet', 'follow'].includes(kind) ? 0.05 : kind === 'eat' ? 0.75 : 0.2
const JUMP_ARC = 1.0

/** радіус тваринки для сітки руху: з відступом від стінок і меблів */
const PET_NAV_RAD = 0.5
/** точка як ціль дії */
const txz = (p: { x: number; z: number }) => ({ tx: p.x, tz: p.z })

/** сітка A* на кожне місце (квартира): меблі не змінюються між кадрами */
const navs = new WeakMap<Place, NavGrid>()
const navFor = (pl: Place) => {
  let nav = navs.get(pl)
  if (!nav) { nav = new NavGrid(pl, PET_NAV_RAD); navs.set(pl, nav) }
  return nav
}
const SOCIAL: Kind[] = ['meet', 'await', 'sniff', 'cuddle', 'spar', 'mate', 'lick']
/** неспішні справи: від них можна відволіктися на зустріч із «своїм» */
const LAZY = new Set<string>(['dig', 'gnaw', 'lieSide', 'rearLick', 'stretch', 'itch', 'flop', 'roll', 'somersault', 'rollover'])
const MEET_DUR: Record<Meeting, number> = { sniff: 1.8, cuddle: 6, spar: 4.5, mate: 4.5, lick: 5 }

/** витівки, які може показати тваринка цього виду: кувырки — хом'як і шиншила, стрибки — свинка й кролик */
export function antics(species: Species): Kind[] {
  // птахи не валяються: лише чухаються, перебирають хвіст і потягують крило
  if (isBird(species)) return ['itch', 'rearLick', 'stretch']
  const common: Kind[] = ['itch', 'rearLick', 'stretch', 'lieSide', 'roll']
  return species === 'hamster' || species === 'chinchilla' ? [...common, 'somersault'] : [...common, 'hop']
}

export class Brain {
  x = 0
  z = 0.8
  y = 0
  heading = 0
  speed = 0
  fear = 0
  act: Action = { kind: 'idle', phase: 'do', t: 0, tx: 0, tz: 0, dur: 1.5 }
  /** коли тримають у руці — над яким місцем зараз */
  heldOver: Place | null = null
  /** поточний поверх */
  lvl = 0
  /** нахил тіла на драбинці */
  pitch = 0
  /** секунди на вигулі */
  roamT = 0
  /** коли знову можна підказати, що гризе клітку */
  private gnawSaid = 0
  /** скільки часу поспіль майже не просувається вперед (уперлась у предмет) */
  private stuckT = 0
  private stuckAt: { x: number; z: number } | null = null
  /** задум, у якому вже застрягала */
  private stuckAct: unknown = null
  /** перелізає через предмет: перешкоди не діють, тіло дугою вгору */
  private over: { t: number; dur: number } | null = null

  /** уже казали, що малюк п'є молоко */
  private milkSaid = false

  /** малюк при мамі: їсть лише молоко, корму й з руки не бере */
  get suckling(): boolean {
    return isNewborn(this.p) && !!this.mom()
  }

  /** скільки поспіль гладять (с) — терпіння не безмежне */
  petT = 0
  /** ще стільки секунд дратується й не дається гладити */
  annoyT = 0
  private petWarned = false
  /** підказка «шиншила купається» — раз на кілька хвилин */
  private dustSaid = 0
  private climb: { r: Ramp; up: boolean; k: number } | null = null
  /** прохід крізь двері: куди йти після дверей */
  private passTo: { x: number; z: number } | null = null
  /** маршрут по квартирі (точки обходу меблів), перераховується рідко */
  private route: { x: number; z: number }[] = []
  private routeFor = { x: NaN, z: NaN }
  private routeAge = 0
  private trustPenaltyCd = 0
  private vy = 0
  /** щоб не чіплятися до сусідів щосекунди */
  private socialCd = rand(4, 10)

  constructor(
    public p: Pet,
    public env: Env,
    private hooks: BrainHooks,
  ) {
    const pt = randomPoint(env.view, 0, 1.2)
    this.x = pt.x
    this.z = pt.z
  }

  private get place() {
    return this.env.view
  }

  /** висота поверхні під лапами */
  get base() {
    const L = this.place.levels
    if (this.climb) {
      const { r, up, k } = this.climb
      const a = up ? r.lo : r.hi, b = up ? r.hi : r.lo
      // переліт — пологою дугою, стрибок — високою
      const arc = r.kind === 'fly' ? 4 * 0.45 * k * (1 - k) : this.jumpsOn(r) ? 4 * JUMP_ARC * k * (1 - k) : 0
      return THREE.MathUtils.lerp(L[a.lvl].y, L[b.lvl].y, k) + arc
    }
    const o = this.over
    const hop = o ? 4 * OVER_ARC * this.p.look.size * (o.t / o.dur) * (1 - o.t / o.dur) : 0
    return (L[this.lvl]?.y ?? 0) + hop
  }

  get climbing() {
    return !!this.climb
  }

  private get rect(): Rect {
    return this.levelRect(this.place.levels[this.lvl] ? this.lvl : 0)
  }

  /** де можна стояти на поверсі. На меблях у квартирі — з відступом від краю на свій радіус:
   * тіло не налазить на підлокітники й спинку дивана чи крісла і не звисає з краю */
  private levelRect(lvl: number): Rect {
    const L = this.place.levels[lvl]
    if (!this.place.roam || lvl === 0) return L
    const m = Math.min(this.radius * 0.9, (L.maxX - L.minX) / 2 - 0.05, (L.maxZ - L.minZ) / 2 - 0.05)
    return { minX: L.minX + m, maxX: L.maxX - m, minZ: L.minZ + m, maxZ: L.maxZ - m }
  }

  private get c() {
    return this.env.view.cage
  }

  private get spots() {
    return this.env.view.spots
  }

  private has(id: ItemId) {
    return this.c.owned.some((o) => baseOf(o) === id)
  }

  /** місце предмета чи його копії («hammock~2») */
  private spot(id: PlaceId): Spot {
    return (this.spots as Record<string, Spot>)[id] ?? this.spots[baseOf(id) as keyof Spots]
  }

  /** сховалась у маленькій хатці: модельки не видно */
  get hidden() {
    return !!this.act.den && this.act.phase === 'do' && !this.climb && this.act.kind !== 'held'
  }

  /** дверцята хатки: перед входом, у її осях +z */
  private denDoor(id: PlaceId) {
    const s = this.spot(id)
    return turn(s, 0, 1.25)
  }

  /** вільна маленька хатка (у кожній — лише одна тваринка), найближча; на досяжному поверсі */
  private freeDen(): PlaceId | undefined {
    if (!this.uses('hut')) return undefined
    const taken = new Set(this.env.mates().map((m) => m.act.den).filter(Boolean))
    const list = this.copies('hut').filter((id) => !taken.has(id) && this.canReach(this.spot(id).lvl ?? 0))
    if (!list.length) return undefined
    return list.reduce((a, b) => {
      const A = this.spot(a), B = this.spot(b)
      return Math.hypot(A.x - this.x, A.z - this.z) <= Math.hypot(B.x - this.x, B.z - this.z) ? a : b
    })
  }

  /** іти ховатися в хатку: до дверцят, а там — усередину */
  private goDen(kind: Kind, den: PlaceId, o: Partial<Action> = {}) {
    // уже сидить у цій хатці — лишається всередині
    if (this.hidden && this.act.den === den) return this.start(kind, { tx: this.x, tz: this.z, lvl: this.lvl, den, ...o, phase: 'do' })
    const door = this.denDoor(den)
    return this.start(kind, { tx: door.x, tz: door.z, lvl: this.spot(den).lvl ?? 0, den, ...o })
  }

  /** усі копії предмета в клітці: кілька гамаків, гризаків, лежанок */
  private copies(id: MultiItem): PlaceId[] {
    return this.c.owned.filter((o) => baseOf(o) === id)
  }

  /** найближчий гамак — у нього стрибають і в ньому лежать уздовж */
  private nearHammock(): Spot {
    let best = this.spots.hammock, bd = Infinity
    for (const id of this.copies('hammock')) {
      const s = this.spot(id), d = Math.hypot(s.x - this.x, s.z - this.z)
      if (d < bd) { bd = d; best = s }
    }
    return best
  }

  private pick<T>(list: T[]) {
    return list[Math.floor(Math.random() * list.length)]
  }

  /** предмет є і він цікавий цьому виду (свинці колесо — ні) */
  private uses(id: ItemId) {
    return this.has(id) && interests(id, this.p.species)
  }

  /** де спати: лежанка, хатка, гамак — що є і що до вподоби */
  private beds() {
    return (['bed', 'hut', 'hammock'] as const).filter((id) => this.uses(id)).flatMap((id) => this.copies(id))
  }

  get asleep() {
    return this.act.kind === 'sleep' && this.act.phase === 'do'
  }

  /** від центру до кінчика носа: для зустрічей ніс до носа */
  get reach() {
    return SPECIES[this.p.species].reach * (0.4 + 0.6 * growth(this.p)) * this.p.look.size
  }

  /** радіус для розштовхування */
  get radius() {
    return SPECIES[this.p.species].radius * (0.4 + 0.6 * growth(this.p)) * this.p.look.size
  }

  emotion() {
    return emotionOf(this.p, this.c, {
      fear: this.fear, asleep: this.asleep, petted: this.act.kind === 'petted' && this.petT < this.petLimit * 0.7, crowd: this.env.crowd(),
      yuck: this.act.kind === 'yuck', annoyed: this.annoyT > 0,
      mixed: this.env.mixed?.(), roamT: this.place.roam ? this.roamT : undefined,
    })
  }

  /** назва анімації для моделі */
  anim() {
    const a = this.act
    if (this.climb?.r.kind === 'fly') return 'fly'
    if (a.phase === 'go') return 'walk'
    if (a.kind === 'swing') return 'sing'
    if (a.kind === 'hay' || a.kind === 'bowl') return 'eat'
    if (a.kind === 'yuck') return 'idle'
    if (a.kind === 'nurse') return 'eatHand'
    if (a.kind === 'nursing') return 'lieSide'
    if (a.kind === 'fetch') return 'idle'
    if (a.kind === 'trick') return a.show!
    if (a.kind === 'fall') return 'held'
    if (a.kind === 'hide' || a.kind === 'approach' || a.kind === 'await' || a.kind === 'follow' || a.kind === 'meet') return 'idle'
    if (a.kind === 'sniff') return 'eatHand'
    return a.kind
  }

  /** партнер по зустрічі, якщо вона ще триває з обох боків */
  get partner(): Brain | undefined {
    const p = this.act.partner
    return p && p.act.partner === this ? p : undefined
  }

  private start(kind: Kind, o: Partial<Action> = {}) {
    if (this.act.kind === 'wheel' && this.act.phase === 'do') {
      const out = turn(this.spots.wheel, 0, 1.4)
      this.x = out.x
      this.z = out.z
    }
    const was = this.act
    // вилазить із хатки — через дверцята
    if (was.den && was.phase === 'do' && !this.climb && (o.den !== was.den || o.phase !== 'do')) {
      const door = this.denDoor(was.den)
      this.x = door.x
      this.z = door.z
    }
    // з гамака злітає плавно (лерп у update); з ґрат — одразу на підлогу, як і було
    if (!(was.lift !== undefined && this.y > 0)) this.y = 0
    this.passTo = null
    this.route = []
    this.act = { kind, phase: 'go', t: 0, tx: this.x, tz: this.z, dur: 2, lvl: this.climb ? undefined : this.lvl, ...o }
    if (o.lvl === undefined && (o.tx !== undefined || kind === 'wander')) this.act.lvl = 0
    // ціль — у межах свого поверху (предмет біля краю полиці)
    const TL = this.place.levels[this.act.lvl ?? this.lvl] && this.levelRect(this.act.lvl ?? this.lvl)
    if (TL && o.tx !== undefined) {
      this.act.tx = THREE.MathUtils.clamp(this.act.tx, TL.minX, TL.maxX)
      this.act.tz = THREE.MathUtils.clamp(this.act.tz, TL.minZ, TL.maxZ)
    }
    // кинули зустріч на півдорозі — партнер теж її кидає
    if (was.partner && was.partner !== this.act.partner && was.partner.act.partner === this) {
      was.partner.decide()
    }
  }

  /** чи вільна тваринка виконати команду */
  get free() {
    return ['idle', 'wander', 'groom', 'beg', 'approach', 'follow'].includes(this.act.kind) && this.fear < 40
  }

  performTrick(show: TrickId | 'confused') {
    this.start('trick', { phase: 'do', dur: 1.6, show })
  }

  /** куди дертися чи що гризти: місце біля ґрат (спереду чи збоку), вільне від хатинки й мисок */
  private wallSpot() {
    if (this.place.roam) return null
    const L0 = this.place.levels[0]
    const free = (x: number, z: number) => !this.place.boxes.some((b) => inRect(b, x, z, 0.9)) &&
      !this.place.eq.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.9)
    for (let i = 0; i < 12; i++) {
      const side = Math.floor(Math.random() * 3)
      const x = side === 0 ? rand(L0.minX + 1, L0.maxX - 1) : side === 1 ? L0.minX : L0.maxX
      const z = side === 0 ? L0.maxZ : rand(L0.minZ + 1, L0.maxZ - 1)
      if (!free(x, z)) continue
      const fx = side === 0 ? x : x + (side === 1 ? -5 : 5), fz = side === 0 ? z + 5 : z
      return { tx: x, tz: z, fx, fz }
    }
    return null
  }

  /** дереться по стінці: до якої висоти і чи зірветься */
  private scaleTo = 1
  private scaleFall = false
  /** падіння з стінки: швидкість по висоті і ступінь перекидання на спинку (0…1) */
  fallV = 0
  fallRoll = 0
  /** з якої висоти зірвалась зі стінки */
  fallFrom = 0
  /** з такої висоти (і вище) падає на спину й перекидається; нижче — приземляється на лапки */
  get fallFlip() {
    return this.fallFrom >= FLIP_HEIGHT
  }
  /** по разу на кілька хвилин — підказка, що хом'як дереться */
  private scaleSaid = 0

  /** чи дістанеться до поверху: у клітці — драбинками куди завгодно;
   * у квартирі — з підлоги на ті меблі, куди вміє, і з меблів на підлогу, якщо вміє злізти */
  private canReach(lvl: number) {
    if (lvl === this.lvl || !this.place.roam) return true
    return this.connected(this.lvl, lvl)
  }

  private nearestFood() {
    let best: FoodDrop | undefined
    let bd = Infinity
    for (const f of this.env.foods) {
      if (f.snub?.includes(this.p.id)) continue
      const fl = f.lvl ?? 0
      if (!this.canReach(fl)) continue
      // на своєму поверсі — ближче, ніж здається
      const d = Math.hypot(f.x - this.x, f.z - this.z) + (fl === this.lvl ? 0 : 6)
      if (d < bd) { bd = d; best = f }
    }
    return best
  }

  /** колесо й тунель — по одному */
  private taken(kind: Kind) {
    return this.env.mates().some((m) => m.act.kind === kind)
  }

  private mom(): Brain | undefined {
    return this.p.parents ? this.env.mates().find((m) => m.p.id === this.p.parents![0]) : undefined
  }

  /** мої малюки-немовлята в цій клітці */
  private newborns() {
    return this.env.mates().filter((m) => m.p.parents?.[0] === this.p.id && isNewborn(m.p))
  }

  /** мама може зараз погодувати: не бігає в колесі, не на драбинці, не тікає */
  canNurse() {
    const k = this.act.kind
    return !this.climb && this.y === 0 && this.fear < 40 &&
      (['idle', 'wander', 'groom', 'follow', 'nursing', 'sleep', 'fetch'].includes(k) || LAZY.has(k))
  }

  /** немовля, що відбилося від мами (далі ніж на 3 чи на іншому поверсі) */
  private strayBaby() {
    return this.newborns().find((b) => b.lvl !== this.lvl || Math.hypot(b.x - this.x, b.z - this.z) > 3.2)
  }

  /** малюк прийшов смоктати — мама лягає на бік */
  nurseStart() {
    if (this.act.kind === 'nursing' || this.asleep) return
    this.start('nursing', { phase: 'do', dur: 14 })
  }

  /** етап «малюк»: п'є молоко, багато спить, тупцяє біля мами. Без мами (сирітка) — як підліток */
  private decideNewborn(): boolean {
    const mom = this.mom()
    if (!mom) return false
    const st = this.p.stats
    const opts: [string, number][] = [['idle', 18], ['groom', 5], ['follow', 55]]
    if (st.satiety < 80 || st.hydration < 60) opts.push(['nurse', (105 - Math.min(st.satiety, st.hydration)) * 4])
    if (st.energy < 85) opts.push(['sleep', (90 - st.energy) * 4])
    if (st.fun < 75) opts.push(['toddle', 12])
    let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
    let kind = 'idle'
    for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }
    const L = this.place.levels[mom.lvl] ?? this.rect
    const near = (spread: number) => ({
      x: THREE.MathUtils.clamp(mom.x + rand(-spread, spread), L.minX, L.maxX),
      z: THREE.MathUtils.clamp(mom.z + rand(-spread, spread), L.minZ, L.maxZ),
    })
    switch (kind) {
      case 'nurse': this.start('nurse', { dur: 12 }); break
      case 'sleep': {
        // спить, притулившись до мами
        const pt = this.meetPoint(mom, 0.05)
        this.start('sleep', { tx: pt.x, tz: pt.z, lvl: mom.lvl })
        break
      }
      case 'toddle': {
        // тупцяє зовсім поруч — далеко не відходить
        const pt = near(1.6)
        this.start('wander', { tx: pt.x, tz: pt.z, lvl: mom.lvl })
        break
      }
      case 'follow': this.start('follow', { dur: rand(4, 8) }); break
      default: this.begin(kind as Kind)
    }
    return true
  }

  /** сусід, до якого можна підійти познайомитися */
  private sociable() {
    // «свого» хлопчика чи дівчинку відволікають і від неспішних справ: копання, гризіння, потягувань
    return this.env.mates().filter((m) => (m.free || (suitors(this.p, m.p) && LAZY.has(m.act.kind) && m.fear < 40)) &&
      m.act.kind !== 'follow' && m.y === 0 && !m.climb && m.lvl === this.lvl && !this.climb)
  }

  decide() {
    const st = this.p.stats
    const tr = this.p.traits
    const sick = isSick(this.p)
    const active = sick ? 0.1 : 1
    const vig = st.energy / 100
    if (this.place.roam) return this.decideRoam()
    if (isNewborn(this.p) && this.decideNewborn()) return
    if (isBird(this.p.species)) return this.decideBird()
    const opts: [Kind, number][] = [
      ['idle', 40],
      // шиншилі в багатоповерховій клітці — стрибати поверхами вдвічі цікавіше
      ['wander', (30 + tr.curiosity * 0.7) * active * (this.place.levels.length > 1 && !this.place.roam && SPECIES[this.p.species].perch === 'jump' ? 2 : 1)],
      ['groom', 15],
    ]
    const food = this.nearestFood()
    if (food && st.satiety < 92) opts.push(['eat', (105 - st.satiety) * (1.5 + tr.gluttony / 50)])
    if (!food && st.satiety < 40) opts.push(['beg', 25 + tr.gluttony])
    if (this.uses('hayrack') && this.c.hay > 5 && st.satiety < 75) opts.push(['hay', (85 - st.satiety) * 2])
    // корм у мисці: їдять самі, коли зголодніють (свіже, що поклали, — смачніше, тож спершу його)
    if (!food && (this.c.food ?? 0) > 3 && st.satiety < 70) opts.push(['bowl', (85 - st.satiety) * 3])
    if (this.c.water > 2 && st.hydration < 70) opts.push(['drink', (80 - st.hydration) * 3])
    if (st.energy < 55) opts.push(['sleep', (60 - st.energy) * 4])
    if (this.uses('wheel') && !this.taken('wheel')) opts.push(['wheel', tr.playfulness * 1.6 * vig * active])
    if (this.uses('tunnel') && !this.taken('tunnel')) opts.push(['tunnel', (tr.curiosity + tr.playfulness) * 0.55 * vig * active])
    if (this.has('ball')) opts.push(['ball', tr.playfulness * 0.9 * vig * active])
    if (this.uses('chew')) opts.push(['chew', 30 * active])
    // хом'як гризе ґрати, коли нудно, тісно чи нема на чому вибігатися
    if (this.p.species === 'hamster') {
      const bored = Math.max(0, 50 - st.fun) * 1.2
      const cramped = this.env.crowd() * 35
      const noWheel = this.uses('wheel') ? 0 : 10
      opts.push(['gnaw', (3 + bored + cramped + noWheel) * active * (0.4 + vig)])
      // і пробує видертися по стінці — непосида чи знуджений частіше
      opts.push(['scale', (4 + bored * 0.5 + noWheel * 0.5 + tr.playfulness * 0.08) * active * (0.4 + vig)])
    }
    if (st.trust > 55) opts.push(['approach', tr.curiosity * 0.6 * active])
    opts.push(...this.anticOpts(active))
    // хом'як копає норку в підстилці — частіше, коли ситий і цікавий
    if (this.p.species === 'hamster' && this.c.id >= 0) opts.push(['dig', (tr.curiosity * 0.5 + 0.3) * active * (0.4 + vig)])
    // шиншила сама купається в піску, коли хутро тьмяніє
    if (this.uses('sand') && st.fur < 80) opts.push(['dustbath', (80 - st.fur) * 0.6 * active])
    if (this.socialCd <= 0 && this.sociable().length) {
      // поруч дорослий хлопчик чи дівчинка свого виду — шукає зустрічі частіше
      const suitor = this.sociable().some((m) => suitors(this.p, m.p))
      opts.push(['meet', (25 + tr.curiosity * 0.3 + tr.affection * 0.3) * active * (0.5 + vig) * (suitor ? 2.5 : 1)])
    }
    // малюк тримається мами
    if (this.mom() && growth(this.p) < 0.6) opts.push(['follow', 70 * (1 - growth(this.p))])
    // заховатися в хатку: боязкі — частіше; тісно, чужі поруч чи хворіє — теж
    if (this.uses('hut')) {
      const shy = (100 - tr.bravery) * 0.22 + this.env.crowd() * 15 + (sick ? 25 : 0) + (this.fear > 20 ? 20 : 0)
      opts.push(['hide', shy])
    }
    // мама наглядає: немовля відбилося — іде по нього
    if (this.strayBaby()) opts.push(['fetch', 90])

    // свинки обожнюють гамак: часто просто лежать під ним
    if (st.energy >= 10 && this.uses('hammock') && Math.random() < 0.22) return this.lounge()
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

  /** яйця в цій клітці */
  private get eggs() {
    return this.c.eggs ?? []
  }

  /** чи сидить зараз на яйцях */
  get brooding() {
    return this.act.kind === 'brood' && this.act.phase === 'do'
  }

  /** де висиджувати: на кладці; а як яєць ще нема — у гнізді чи в затишному кутку */
  private broodSpot() {
    const E = this.eggs
    if (E.length) return { x: E.reduce((n, e) => n + e.x, 0) / E.length, z: E.reduce((n, e) => n + e.z, 0) / E.length }
    return this.has('nest') ? this.spot('nest') : this.spots.nest
  }

  /** сісти на яйця (чи в гніздо, щоб знестися) */
  brood(dur = rand(25, 45)) {
    const p = this.broodSpot()
    this.start('brood', { tx: p.x, tz: p.z, lvl: 0, dur })
  }

  /** птахи: більше на жердинках, ніж на дні; щебечуть, гойдаються, висиджують яйця */
  private decideBird() {
    const st = this.p.stats, tr = this.p.traits
    const sick = isSick(this.p)
    const active = sick ? 0.1 : 1
    const vig = st.energy / 100
    const opts: [Kind, number][] = [['idle', 30], ['wander', (40 + tr.curiosity * 0.5) * active], ['groom', 22]]
    const food = this.nearestFood()
    if (food && st.satiety < 92) opts.push(['eat', (105 - st.satiety) * (1.5 + tr.gluttony / 50)])
    if (!food && (this.c.food ?? 0) > 3 && st.satiety < 70) opts.push(['bowl', (85 - st.satiety) * 3])
    if (this.c.water > 2 && st.hydration < 70) opts.push(['drink', (80 - st.hydration) * 3])
    if (st.energy < 55) opts.push(['sleep', (60 - st.energy) * 4])
    opts.push(['sing', (8 + tr.playfulness * 0.2) * active * (0.5 + vig)])
    if (this.has('mirror') && !this.taken('mirror')) opts.push(['mirror', (6 + tr.playfulness * 0.35) * active])
    if (this.place.swingLvl !== undefined && !this.taken('swing')) opts.push(['swing', (8 + tr.playfulness * 0.25) * active])
    if (st.trust > 55) opts.push(['approach', tr.curiosity * 0.6 * active])
    opts.push(...this.anticOpts(active))
    if (this.socialCd <= 0 && this.sociable().length) {
      const suitor = this.sociable().some((m) => suitors(this.p, m.p))
      opts.push(['meet', (25 + tr.curiosity * 0.3 + tr.affection * 0.3) * active * (0.5 + vig) * (suitor ? 2.5 : 1)])
    }
    // пташеня тримається мами
    if (this.mom() && growth(this.p) < 0.6) opts.push(['follow', 50 * (1 - growth(this.p))])
    // яйця: мама сидить на них майже весь час, тато — підміняє; кладку без нагляду гріють охочіше
    const mine = this.eggs.filter((e) => e.mom === this.p.id || e.dad === this.p.id)
    if (mine.length && isAdult(this.p) && !this.taken('brood')) {
      const mom = mine.some((e) => e.mom === this.p.id)
      opts.push(['brood', (mom ? 260 : 45) * (st.satiety > 25 && st.hydration > 25 ? 1 : 0.2)])
    }
    let kind: Kind = 'idle'
    if (st.energy < 10) kind = 'sleep'
    else {
      let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
      for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }
    }
    const L = this.place.levels
    const perches = L.map((_, i) => i).filter((i) => i > 0 && i !== this.place.swingLvl)
    const onPerch = (lvl: number) => {
      const R = L[lvl]
      return { tx: rand(R.minX, R.maxX), tz: (R.minZ + R.maxZ) / 2, lvl }
    }
    switch (kind) {
      case 'wander': {
        // перелітає на іншу жердинку; зрідка — спускається на дно погуляти
        if (perches.length && Math.random() < 0.8) {
          const others = perches.filter((i) => i !== this.lvl)
          return this.start('wander', onPerch(others[Math.floor(Math.random() * others.length)] ?? perches[0]))
        }
        const pt = randomPoint(this.place, 0)
        return this.start('wander', { tx: pt.x, tz: pt.z, lvl: 0 })
      }
      case 'sleep': {
        // спить на найвищій жердинці
        const top = perches.reduce((b, i) => (L[i].y > L[b]?.y ? i : b), perches[0])
        if (top !== undefined) return this.start('sleep', onPerch(top))
        return this.start('sleep', { phase: 'do', dur: 12 })
      }
      case 'idle': case 'groom': case 'sing': {
        // на жердинці — сидить там, де є; на дні — частіше злітає нагору
        if (this.lvl === 0 && perches.length && Math.random() < 0.6) {
          return this.start(kind, { ...onPerch(perches[Math.floor(Math.random() * perches.length)]), dur: rand(3, 7) })
        }
        return this.start(kind, { phase: 'do', dur: kind === 'sing' ? rand(3, 6) : rand(2, 5) })
      }
      case 'mirror': {
        const m = this.spot('mirror')
        return this.start('mirror', { tx: m.x, tz: m.z + 0.75, lvl: 0, dur: rand(5, 10), fx: m.x, fz: m.z })
      }
      case 'swing': {
        const R = L[this.place.swingLvl!]
        return this.start('swing', { tx: (R.minX + R.maxX) / 2, tz: (R.minZ + R.maxZ) / 2, lvl: this.place.swingLvl, dur: rand(6, 12) })
      }
      case 'brood': return this.brood()
    }
    this.begin(kind, food)
  }

  /** витівки з вагами: лежати на боці — коли є сили, кувырки й стрибки — коли бадьоро */
  private anticOpts(active: number): [Kind, number][] {
    const energy = this.p.stats.energy
    const W: Partial<Record<Kind, number>> = {
      itch: 5, rearLick: 4, stretch: 4, lieSide: energy > 30 ? 4 : 0, roll: 2, somersault: energy > 50 ? 3 : 0, hop: energy > 50 ? 3 : 0,
    }
    return antics(this.p.species)
      .filter((k) => (W[k] ?? 0) > 0)
      .map((k) => [k, (W[k] ?? 0) * active * (0.5 + energy / 100)] as [Kind, number])
  }

  /** цензура: зад прикрито розмиттям, поки тваринка вилизує його */
  get censored() {
    return this.act.kind === 'rearLick'
  }

  /** на вигулі: досліджує кімнати, ховається, щоб поспати */
  private decideRoam() {
    if (this.lvl > 0) return this.decideOnTop()
    const st = this.p.stats, tr = this.p.traits
    const food = this.nearestFood()
    const tired = homesick(this.p, this.roamT)
    // птах на підлозі лише трохи потупцяє — і злітає
    const floorK = isBird(this.p.species) ? 0.25 : 1
    const opts: [string, number][] = [
      ['idle', (tired ? 50 : 20) * floorK],
      ['wander', (35 + tr.curiosity * 0.4) * floorK],
      ['poi', (tired ? 10 : 40 + tr.curiosity * 0.4) * floorK],
      ['groom', 10 * floorK],
    ]
    if (food && st.satiety < 92) opts.push(['eat', 200])
    if (st.energy < 40) opts.push(['sleep', (50 - st.energy) * 4])
    if (this.socialCd <= 0 && this.sociable().length) opts.push(['meet', 25])
    // стрибуни й хом'як самі вилазять на меблі, до яких дістають
    const tops = this.reachableTops()
    const bird = isBird(this.p.species)
    // птах на підлозі — ненадовго: здебільшого злітає на меблі
    if (tops.length && !tired) opts.push(['perch', bird ? 90 + tr.curiosity * 0.4 : 15 + tr.curiosity * 0.2])
    // втомлений чи скучив за кліткою птах не тупцяє підлогою, а чекає нагорі
    if (tops.length && bird && tired) opts.push(['perch', 120])
    // предмети, які винесли на підлогу квартири
    const active = tired ? 0.3 : 1
    if (this.uses('wheel') && !this.taken('wheel')) opts.push(['wheel', tr.playfulness * 0.8 * active])
    if (this.uses('tunnel') && !this.taken('tunnel')) opts.push(['tunnel', (tr.curiosity + tr.playfulness) * 0.3 * active])
    if (this.uses('chew') && this.copies('chew').some((id) => this.canReach(this.spot(id).lvl ?? 0))) opts.push(['chew', 15 * active])
    if (this.uses('hammock') && Math.random() < 0.15) return this.lounge()
    let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
    let kind = 'idle'
    for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }
    if (kind === 'perch') {
      // птах злітає на меблі поблизу (у тій самій кімнаті), а не йде пішки через усю квартиру
      const takeoff = (i: number) => Math.min(...this.place.ramps
        .filter((r) => r.kind === 'fly' && r.lo.lvl === 0 && r.hi.lvl === i).map((r) => Math.hypot(r.lo.x - this.x, r.lo.z - this.z)))
      const close = bird ? [...tops].sort((a, b) => takeoff(a) - takeoff(b)).slice(0, 4) : []
      const pool = close.length ? close : tops
      const lvl = pool[Math.floor(Math.random() * pool.length)]
      const L = this.levelRect(lvl), m = 0.3
      return this.start('wander', {
        tx: rand(L.minX + m, Math.max(L.minX + m, L.maxX - m)),
        tz: rand(L.minZ + m, Math.max(L.minZ + m, L.maxZ - m)),
        lvl,
      })
    }
    const pois = this.place.pois
    if (kind === 'poi' && pois.length) {
      const p = pois[Math.floor(Math.random() * pois.length)]
      return this.start('wander', { tx: p.x + rand(-1, 1), tz: p.z + rand(-1, 1) })
    }
    if (kind === 'sleep') {
      // лежанка на дивані чи хатка на подушці — якщо туди дістане
      const beds = this.beds().filter((id) => this.canReach(this.spot(id).lvl ?? 0))
      if (beds.length && Math.random() < 0.7) {
        const id = beds[Math.floor(Math.random() * beds.length)]
        const den = baseOf(id) === 'hut' ? this.freeDen() : undefined
        if (den) return this.goDen('sleep', den)
        const b = this.spot(id)
        return this.start('sleep', { tx: b.x, tz: b.z, lvl: b.lvl ?? 0 })
      }
      const hides = pois.filter((p) => p.hide)
      const p = hides[Math.floor(Math.random() * hides.length)]
      if (p) return this.start('sleep', { tx: p.x, tz: p.z })
    }
    // птах по підлозі далеко не ходить: кілька кроків поруч, а далі — злітає
    if (bird && kind === 'poi') kind = 'wander'
    if (kind === 'wander') {
      // переважно — недалеко, іноді — в іншу кімнату
      if (bird || Math.random() < 0.7) {
        const a = Math.random() * Math.PI * 2, d = bird ? rand(1.5, 4) : rand(3, 9)
        const L = this.place.levels[0]
        return this.start('wander', {
          tx: THREE.MathUtils.clamp(this.x + Math.cos(a) * d, L.minX + 1, L.maxX - 1),
          tz: THREE.MathUtils.clamp(this.z + Math.sin(a) * d, L.minZ + 1, L.maxZ - 1),
        })
      }
    }
    this.begin(kind as Kind, food)
  }

  /** полежати в гамаку: застрибнути в тканину й лежати в провисанні */
  private lounge() {
    const h = this.spot(this.pick(this.copies('hammock')))
    return this.start('idle', { tx: h.x + rand(-0.5, 0.5), tz: h.z + rand(-0.2, 0.2), dur: rand(8, 18), lvl: 0, lift: HAMMOCK_REST_Y })
  }

  /** на меблях (диван, ліжко, стіл): гуляє нагорі; хто вміє — сам злазить, а хто ні — чекає на руки */
  private decideOnTop() {
    const st = this.p.stats
    const L = this.rect
    const down = this.canGetDown()
    const food = this.nearestFood()
    const opts: [string, number][] = [['idle', 30], ['wander', 40], ['groom', 15]]
    if (st.energy < 40) opts.push(['sleep', (50 - st.energy) * 4])
    const bird = isBird(this.p.species)
    if (down) opts.push(['down', bird ? 10 : homesick(this.p, this.roamT) ? 60 : 25])
    // птах перелітає з меблів на меблі
    const others = bird ? this.reachableTops().filter((i) => i !== this.lvl && this.connected(this.lvl, i)) : []
    if (others.length) opts.push(['fly', 15 + this.p.traits.curiosity * 0.15])
    if (food && st.satiety < 92) opts.push(['eat', 200])
    let r = Math.random() * opts.reduce((n, o) => n + o[1], 0)
    let kind = 'idle'
    for (const [k, w] of opts) if ((r -= w) <= 0) { kind = k; break }
    if (kind === 'eat') return this.begin('eat', food)
    if (kind === 'down') {
      // останній перехід на підлогу (з підлокітника чи подушки — через сидіння чи ліжко)
      let ways = this.place.ramps.filter((q) => this.canUse(q) && q.lo.lvl === 0 && this.connected(this.lvl, q.hi.lvl))
      // птах злітає просто вниз — біля тих меблів, де сидить, а не біля будь-яких у квартирі
      if (bird) ways = [...ways].sort((a, b) => Math.hypot(a.hi.x - this.x, a.hi.z - this.z) - Math.hypot(b.hi.x - this.x, b.hi.z - this.z)).slice(0, 2)
      const w = ways[Math.floor(Math.random() * ways.length)]
      // злізла — відходить на кілька кроків, а не стовбичить біля меблів
      const dx = w.lo.x - w.hi.x, dz = w.lo.z - w.hi.z, d = Math.hypot(dx, dz) || 1
      const ax = w.lo.x + (dx / d) * 3, az = w.lo.z + (dz / d) * 3
      const away = navFor(this.place).free(ax, az)
      return this.start('wander', { tx: away ? ax : w.lo.x, tz: away ? az : w.lo.z, lvl: 0 })
    }
    const m = 0.6
    if (kind === 'fly') {
      // частіше — на сусідні меблі, куди долетить одним махом
      const d = this.hopsTo(this.lvl)
      const near = others.filter((i) => d[i] === 1)
      const pool = near.length && Math.random() < 0.75 ? near : others
      const lvl = pool[Math.floor(Math.random() * pool.length)]
      const T = this.levelRect(lvl), mm = Math.min(m, (T.maxX - T.minX) / 2, (T.maxZ - T.minZ) / 2)
      return this.start('wander', { tx: rand(T.minX + mm, T.maxX - mm), tz: rand(T.minZ + mm, T.maxZ - mm), lvl })
    }
    if (kind === 'wander') {
      return this.start('wander', {
        tx: rand(L.minX + m, Math.max(L.minX + m, L.maxX - m)),
        tz: rand(L.minZ + m, Math.max(L.minZ + m, L.maxZ - m)),
        lvl: this.lvl,
      })
    }
    if (kind === 'sleep') return this.start('sleep', { phase: 'do', dur: 999 })
    // птах нагорі сидить довго: роздивляється, чистить пір'я, щебече
    if (bird && kind === 'idle') return this.start(Math.random() < 0.3 ? 'sing' : 'idle', { phase: 'do', dur: rand(4, 10) })
    this.begin(kind as Kind)
  }

  /** для сцен розробки: одразу почати дію */
  force(kind: string) {
    this.begin(kind as Kind)
  }

  private begin(kind: Kind, food?: FoodDrop): void {
    const L0 = this.place.levels[0]
    const S = this.spots
    const front = L0.maxZ - 0.4
    // у квартирі верхні поверхи — це меблі без драбинок: самі туди не вилазять
    const top = this.place.roam ? 0 : this.place.levels.length - 1
    switch (kind) {
      case 'idle': return this.start('idle', { phase: 'do', dur: rand(1.5, 4.5) })
      case 'groom': return this.start('groom', { phase: 'do', dur: rand(2, 4) })
      case 'wander': {
        // лазуни частенько вибираються нагору; шиншила — стрибунка: найчастіше скаче з поверху на поверх
        const jumper = SPECIES[this.p.species].perch === 'jump'
        const up = top && SPECIES[this.p.species].climber && Math.random() < (jumper ? 0.75 : 0.45)
        let lvl = up ? 1 + Math.floor(Math.random() * top) : 0
        // стрибунка вже нагорі — частіше перескакує на інший поверх, ніж блукає тим самим
        if (jumper && top && lvl === this.lvl && Math.random() < 0.6) lvl = this.lvl === top ? Math.floor(Math.random() * top) : top
        const pt = randomPoint(this.place, lvl)
        return this.start('wander', { tx: pt.x, tz: pt.z, lvl })
      }
      case 'eat': return this.start('eat', { drop: food, tx: food!.x, tz: food!.z, dur: 2.4, lvl: food!.lvl ?? 0 })
      case 'beg': return this.start('beg', { tx: rand(-2, 2), tz: front, dur: rand(3, 5) })
      case 'bowl': {
        const p = turn(S.food, rand(-0.5, 0.5), 0.95)
        return this.start('bowl', { tx: p.x, tz: p.z, dur: rand(3, 5), lvl: S.food.lvl ?? 0 })
      }
      case 'hay': {
        const p = turn(S.hayrack, rand(-0.6, 0.6), 1.35)
        return this.start('hay', { tx: p.x, tz: p.z, dur: 4, lvl: S.hayrack.lvl ?? 0 })
      }
      case 'drink': {
        const x = this.has('bottle') ? L0.minX + 0.8 : S.water.x + 1.1
        return this.start('drink', { tx: x, tz: S.water.z + rand(-0.3, 0.3), dur: 3 })
      }
      case 'sleep': {
        // лежанка, хатка, гамак — найулюбленіше місце для сну; у гамак застрибують
        const beds = this.beds()
        if (beds.length && Math.random() < (beds.some((b) => baseOf(b) === 'hammock') ? 0.95 : 0.8)) {
          const bed = beds[Math.floor(Math.random() * beds.length)]
          const b = this.spot(bed)
          // у хатці спить усередині; зайнята — шукає іншу
          if (baseOf(bed) === 'hut') {
            const den = this.freeDen()
            if (den) return this.goDen('sleep', den)
          }
          return this.start('sleep', {
            tx: b.x + rand(-0.15, 0.15), tz: b.z + rand(-0.1, 0.1), lvl: b.lvl ?? 0,
            ...(baseOf(bed) === 'hammock' ? { lift: HAMMOCK_REST_Y } : {}),
          })
        }
        // шиншили й хом'яки люблять спати високо
        if (top && SPECIES[this.p.species].climber && Math.random() < 0.35) {
          const L = this.place.levels[top]
          return this.start('sleep', { tx: rand(L.minX + 0.6, L.maxX - 0.6), tz: L.minZ + 0.6, lvl: top })
        }
        return this.uses('house')
          ? this.start('sleep', { ...txz(turn(S.house, rand(-0.2, 0.2), -0.1)) })
          : this.start('sleep', { tx: L0.maxX - rand(0.5, 2), tz: L0.minZ + 0.2 })
      }
      case 'wheel': return this.start('wheel', { ...txz(turn(S.wheel, 0, 1.35)), dur: rand(6, 14) })
      case 'tunnel': {
        // до ближчого входу
        const a = turn(S.tunnel, -2, 0), b = turn(S.tunnel, 2, 0)
        const near = Math.hypot(a.x - this.x, a.z - this.z) < Math.hypot(b.x - this.x, b.z - this.z) ? a : b
        return this.start('tunnel', { ...txz(near) })
      }
      case 'chew': {
        // кілька гризаків — бере той, до якого дістає (навмання)
        const ids = this.copies('chew').filter((id) => this.canReach(this.spot(id).lvl ?? 0))
        const C = ids.length ? this.spot(this.pick(ids)) : S.chew
        return this.start('chew', { ...txz(turn(C, 0, 1.15)), dur: rand(3, 6), lvl: C.lvl ?? 0 })
      }
      case 'gnaw':
      case 'scale': {
        // до ґрат: спереду чи збоку, обличчям назовні; місце не загороджене хатинкою чи мисками
        const w = this.wallSpot()
        if (!w) return this.begin('idle')
        if (kind === 'gnaw') return this.start('gnaw', { ...w, dur: rand(3, 6) })
        // скільки видереться і чи зірветься — вирішується одразу
        this.scaleTo = rand(0.8, 2.0)
        this.scaleFall = Math.random() < 0.4
        return this.start('scale', { ...w, dur: this.scaleTo / 0.9 })
      }
      case 'ball': return this.start('ball', { dur: rand(5, 9) })
      case 'itch': return this.start('itch', { phase: 'do', dur: rand(2, 3.5) })
      case 'rearLick': return this.start('rearLick', { phase: 'do', dur: rand(3, 5) })
      case 'stretch': return this.start('stretch', { phase: 'do', dur: rand(2, 3) })
      case 'lieSide': return this.start('lieSide', { phase: 'do', dur: rand(6, 12) })
      case 'roll': return this.start('roll', { phase: 'do', dur: 1.4 })
      case 'somersault': return this.start('somersault', { phase: 'do', dur: 1.0 })
      case 'hop': return this.start('hop', { phase: 'do', dur: 1.6 })
      case 'dig': {
        // копає в будь-якому місці клітки, біля ґрат не обов'язково
        const pt = randomPoint(this.place, 0, 1.2)
        return this.start('dig', { ...txz(pt), dur: rand(4, 7) })
      }
      case 'dustbath': {
        // підходить до миски спереду — самої миски (перешкоди) не торкається
        const S = this.spots.sand
        return this.start('dustbath', { ...txz(turn(S, 0, 1.0)), dur: rand(6, 9), lvl: S.lvl ?? 0 })
      }
      case 'approach': return this.start('approach', { tx: rand(-2, 2), tz: front, dur: rand(2, 4) })
      case 'follow': return this.start('follow', { dur: rand(4, 8) })
      case 'hide': {
        const den = this.freeDen()
        if (!den) return this.begin('idle')
        return this.goDen('hide', den, { dur: rand(10, 25) })
      }
      case 'fetch': {
        const b = this.strayBaby()
        if (!b) return this.begin('idle')
        return this.start('fetch', { tx: b.x, tz: b.z, lvl: b.lvl, dur: 15 })
      }
      case 'meet': {
        const all = this.sociable()
        // охочіше йде до «свого» хлопчика чи дівчинки
        const keen = all.filter((m) => suitors(this.p, m.p))
        const cands = keen.length && Math.random() < 0.7 ? keen : all
        const other = cands[Math.floor(Math.random() * cands.length)]
        this.socialCd = rand(12, 25)
        if (!other) return this.begin('idle')
        other.socialCd = rand(8, 16)
        other.start('await', { phase: 'do', dur: 10, partner: this })
        return this.start('meet', { partner: other, dur: 10 })
      }
    }
  }

  /** скільки секунд поспіль терпить, коли гладять: ласкава — довше */
  get petLimit() {
    return 10 + this.p.traits.affection * 0.2
  }

  /** спокійно відходить від руки (не переляк — просто «дай спокій») */
  private walkAway(h: HandInfo) {
    let best = randomPoint(this.place, this.lvl), bd = -1
    for (let i = 0; i < 6; i++) {
      const q = randomPoint(this.place, this.lvl)
      const d = Math.hypot(q.x - h.x, q.z - h.z)
      if (d > bd) { bd = d; best = q }
    }
    this.start('wander', { tx: best.x, tz: best.z, lvl: this.lvl })
  }

  private flee(h: HandInfo) {
    if (this.trustPenaltyCd <= 0) {
      this.p.stats.trust = clamp(this.p.stats.trust - 3)
      this.trustPenaltyCd = 8
      this.hooks.say(`${this.p.name}: переляк! Рухай рукою повільніше.`)
    }
    // на меблях у квартирі тікати нікуди, крім краю поверхні
    const onTop = this.place.roam && this.lvl > 0
    // маленька хатка — найкраща схованка: залазить усередину, і її не видно
    const den = onTop ? undefined : this.freeDen()
    if (den) return this.goDen('flee', den)
    // у гамак — найрідніше місце, щоб перечекати переляк: застрибує в тканину
    if (!onTop && this.uses('hammock')) { const h = this.nearHammock(); return this.start('flee', { tx: h.x, tz: h.z, lvl: 0, lift: HAMMOCK_REST_Y }) }
    if (!onTop && this.uses('house') && !this.place.roam) {
      // у хатинку тікають усі: кожна — на вільне місце всередині, а не в одну точку біля дверей
      const inside = this.freeHutSpot()
      return this.start('flee', inside ? txz(inside) : { ...txz(turn(this.spots.house, 0, -0.1)) })
    }
    const hides = onTop ? [] : this.place.pois.filter((p) => p.hide)
    if (hides.length) {
      const p = hides.reduce((a, b) => (Math.hypot(a.x - this.x, a.z - this.z) < Math.hypot(b.x - this.x, b.z - this.z) ? a : b))
      return this.start('flee', { tx: p.x, tz: p.z })
    }
    const r = this.rect
    this.start('flee', {
      tx: h.x > this.x ? r.minX + 0.3 : r.maxX - 0.3,
      tz: h.z > this.z ? r.minZ + 0.3 : r.maxZ - 0.3,
      lvl: this.lvl,
    })
  }

  /**
   * котик пристає погратися: несмілива тваринка може злякатися й тікати від нього —
   * у схованку, що не ближче до котика, або просто геть від нього. true — злякалась
   */
  catScare(cx: number, cz: number, rnd: () => number = Math.random) {
    const k = this.act.kind
    if (['held', 'fall', 'flee', 'hide', 'sleep'].includes(k) || this.climb) return false
    const tr = this.p.traits, st = this.p.stats
    // смілива й грайлива — радіє котику; боязка — лякається
    const chance = 0.45 * (1.2 - tr.bravery / 100) * (1.15 - tr.playfulness / 200) * (1.1 - st.trust / 200)
    if (rnd() >= chance) return false
    this.fear = 90
    const dCat = (x: number, z: number) => Math.hypot(x - cx, z - cz)
    const onTop = this.place.roam && this.lvl > 0
    const hides = onTop ? [] : this.place.pois.filter((p) => p.hide && dCat(p.x, p.z) > Math.hypot(p.x - this.x, p.z - this.z) + 2)
    if (hides.length) {
      const p = hides.reduce((a, b) => (Math.hypot(a.x - this.x, a.z - this.z) < Math.hypot(b.x - this.x, b.z - this.z) ? a : b))
      this.start('flee', { tx: p.x, tz: p.z })
      return true
    }
    const d = dCat(this.x, this.z) || 1
    const r = this.rect
    this.start('flee', {
      tx: THREE.MathUtils.clamp(this.x + ((this.x - cx) / d) * 8, r.minX + 0.3, r.maxX - 0.3),
      tz: THREE.MathUtils.clamp(this.z + ((this.z - cz) / d) * 8, r.minZ + 0.3, r.maxZ - 0.3),
      lvl: this.lvl,
    })
    return true
  }

  private updateFear(dt: number, h: HandInfo) {
    const st = this.p.stats
    const d = Math.hypot(h.x - this.x, h.z - this.z)
    let gain = 0
    const handled = this.act.kind === 'held' || this.act.kind === 'fall' || this.act.kind === 'bath'
    if (h.inside && h.tool !== 'feather' && !handled && d < 3.2) {
      const shy = (1.15 - this.p.traits.bravery / 100) * (1.1 - st.trust / 100)
      const near = 1 - d / 3.2
      gain = Math.min(Math.max(0, h.speed - 3.5), 25) * 9 * near * shy
      if (st.trust < 25 && d < 1.8 && !this.asleep) gain += 30 * shy
    }
    this.fear = clamp(this.fear + (gain - 16) * dt)
    this.trustPenaltyCd -= dt
    this.gnawSaid -= dt
    this.dustSaid -= dt
    this.scaleSaid -= dt
  }

  /** точка поруч із партнером, ніс до носа */
  private meetPoint(o: Brain, extra = 0) {
    let dx = this.x - o.x, dz = this.z - o.z
    const d = Math.hypot(dx, dz) || 1
    dx /= d
    dz /= d
    const sep = this.reach + o.reach - 0.15 + extra
    const r = this.place.levels[o.lvl] ?? this.rect
    return {
      x: THREE.MathUtils.clamp(o.x + dx * sep, r.minX, r.maxX),
      z: THREE.MathUtils.clamp(o.z + dz * sep, r.minZ, r.maxZ),
    }
  }

  update(dt: number, h: HandInfo) {
    const p = this.p, st = p.stats
    this.socialCd -= dt
    this.annoyT = Math.max(0, this.annoyT - dt)
    // терпіння відновлюється, коли не гладять
    if (this.act.kind !== 'petted') {
      this.petT = Math.max(0, this.petT - dt * 0.5)
      if (this.petT < this.petLimit * 0.3) this.petWarned = false
    }
    this.updateFear(dt, h)
    if (this.place.roam) {
      this.roamT += dt
      // нове місце — цікаво, але без води й нірки довго не нагуляєшся
      st.fun = clamp(st.fun + (homesick(p, this.roamT) ? -0.3 : 1.2) * dt)
    }
    let a = this.act
    a.t += dt
    const k = a.kind
    const handDist = Math.hypot(h.x - this.x, h.z - this.z)
    const busy = k === 'poop' || k === 'flee' || k === 'hide' ||
      k === 'held' || k === 'fall' || k === 'bath' || k === 'trick' || k === 'mate' || k === 'spar'

    if (h.grab && h.tool === 'carry' && !['held', 'fall', 'flee', 'hide'].includes(k)) {
      // без довіри перша спроба — втеча; далі тваринка звикає і дається на руки
      const tries = p.grabTries ?? 0
      if ((st.trust >= 60 || h.easyGrab || tries >= 1) && !isSick(p)) {
        this.start('held', { phase: 'do' })
        this.fear = 0
        return
      }
      if (isSick(p)) this.hooks.say(`${p.name} хворіє, краще не чіпати`)
      else {
        p.grabTries = tries + 1
        this.hooks.say(tries === 0
          ? `${p.name} злякалась і втекла. Спробуй ще раз, вона звикатиме до рук`
          : `${p.name} ще не дається на руки. Погладь її, щоб довіра росла`)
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
    } else if (!busy && st.bowel >= 100 && k !== 'sleep' && k !== 'petted' && k !== 'cuddle') {
      if (this.uses('litter') && this.lvl === 0 && !this.climb && Math.random() < 0.8) {
        const S = this.spots
        this.start('poop', { tx: S.litter.x + rand(-0.4, 0.5), tz: S.litter.z + rand(-0.1, 0.5), dur: 1.8 })
      } else {
        this.start('poop', { phase: 'do', dur: 1.8 })
      }
    } else if (!busy) {
      const petting = h.tool === 'hand' && h.pressed && h.overPet && this.fear < 40
      const offering = h.tool === 'food' && h.pressed && h.food && h.inside && handDist < 3.6 && !this.suckling &&
        (st.trust >= 40 || (st.trust >= 20 && st.satiety < 25)) && st.satiety < 97 && this.fear < 40
      const hunting = h.tool === 'feather' && h.inside && h.speed > 0.8 && handDist < 6 &&
        !isSick(p) && st.energy > 15 && this.fear < 40 && k !== 'sleep'
      if (petting && this.annoyT > 0 && k !== 'petted' && k !== 'wander') {
        // ще сердиться — відходить від руки
        this.walkAway(h)
      } else if (petting && this.annoyT <= 0 && k !== 'petted' && k !== 'wheel' && k !== 'tunnel') {
        this.start('petted', { phase: 'do', dur: 999 })
      } else if (offering && k !== 'eatHand' && k !== 'wheel' && k !== 'sleep') {
        this.start('eatHand', { dur: 2 })
      } else if (hunting && k !== 'chase' && k !== 'wheel') {
        this.start('chase', { dur: 1.5 })
      } else if ((k === 'idle' || k === 'wander' || k === 'beg' || k === 'follow') && st.satiety < 85 && this.nearestFood() && !this.suckling) {
        this.begin('eat', this.nearestFood())
      }
    }

    a = this.act
    const baby = 0.55 + 0.45 * growth(p)
    // немовля ледь тупцяє
    let pace = SPECIES[p.species].speed * (isSick(p) ? 0.5 : 1) * baby * (p.pregnancy ? 0.8 : 1) * (isNewborn(p) ? 0.65 : 1)
    const R = this.rect

    // застрибує в гамак: піднімається, коли наближається до цілі, і плавно злітає, лишаючи дію.
    // ґратську фізику (scale/flop/rollover) не чіпаємо — у них зі своя висота
    const bar = a.kind === 'scale' || a.kind === 'flop' || a.kind === 'rollover'
    if (!bar && a.kind !== 'fall' && a.kind !== 'held') {
      const to = a.lift !== undefined && (a.phase === 'do' || Math.hypot(a.tx - this.x, a.tz - this.z) < 0.9) ? a.lift : 0
      this.y += (to - this.y) * (1 - Math.exp(-9 * dt))
      if (Math.abs(to - this.y) < 0.004) this.y = to
    }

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
        // рука може перенести тваринку деінде: координати руки — у місці під курсором
        const f = 1 - Math.exp(-10 * dt)
        const over = this.heldOver ?? this.place
        const L0 = over.levels[0]
        this.climb = null
        this.lvl = 0
        this.pitch = 0
        this.x += (THREE.MathUtils.clamp(h.x, L0.minX, L0.maxX) - this.x) * f
        this.z += (THREE.MathUtils.clamp(h.z, L0.minZ, L0.maxZ) - this.z) * f
        // над полицею тримаємо вище
        const under = over.levels[levelAt(over, this.x, this.z)].y
        this.y += (under + 1.7 - this.y) * f
        st.fun = clamp(st.fun + 2.5 * dt)
        st.trust = clamp(st.trust + 0.25 * dt)
        break
      }
      case 'fall':
        if (a.t === dt && this.y > 0 && this.lvl === 0) {
          // відпустили: падає на найвищу поверхню під собою
          this.lvl = levelAt(this.place, this.x, this.z)
          this.y = Math.max(0, this.y - this.place.levels[this.lvl].y)
        }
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
        a.lvl = 0
        a.phase = handDist < 0.9 && this.lvl === 0 ? 'do' : 'go'
        st.fun = clamp(st.fun + 4 * dt)
        st.energy = clamp(st.energy - 0.8 * dt)
        st.trust = clamp(st.trust + 0.15 * dt)
        if (a.t > a.dur || st.energy < 8) this.decide()
        break
      case 'ball':
        if (!this.env.ballPos) { this.decide(); break }
        a.tx = this.env.ballPos.x
        a.tz = this.env.ballPos.z
        a.lvl = 0
        st.fun = clamp(st.fun + 2.5 * dt)
        st.energy = clamp(st.energy - 0.4 * dt)
        if (a.t > a.dur) this.decide()
        break
      case 'follow': {
        const mom = this.mom()
        if (!mom || a.t > a.dur) { this.decide(); break }
        const pt = this.meetPoint(mom, 0.3)
        a.tx = pt.x
        a.tz = pt.z
        a.lvl = mom.climb ? this.lvl : mom.lvl
        if (Math.hypot(pt.x - this.x, pt.z - this.z) < 0.4 && this.lvl === mom.lvl) { a.phase = 'do'; this.face(mom.x, mom.z, dt) } else a.phase = 'go'
        st.fun = clamp(st.fun + 1 * dt)
        break
      }
      case 'meet': {
        const o = this.partner
        if (!o) { this.decide(); break }
        const pt = this.meetPoint(o)
        a.tx = pt.x
        a.tz = pt.z
        a.lvl = o.lvl
        o.face(this.x, this.z, dt)
        if (a.phase === 'do' || a.t > 8) {
          if (Math.hypot(pt.x - this.x, pt.z - this.z) > 1 || this.lvl !== o.lvl) { this.decide(); break }
          this.startMeeting(o, this.hooks.meet(this, o))
        }
        break
      }
      case 'await':
        if (!this.partner || a.t > a.dur) this.decide()
        break
      case 'sniff':
      case 'cuddle':
      case 'spar':
      case 'mate':
      case 'lick': {
        const o = this.partner
        if (!o) { this.decide(); break }
        this.face(o.x, o.z, dt)
        if (a.kind === 'cuddle') {
          st.fun = clamp(st.fun + 3 * dt)
        } else if (a.kind === 'lick') {
          st.fun = clamp(st.fun + 2 * dt)
        } else if (a.kind === 'spar') {
          st.energy = clamp(st.energy - 1.5 * dt)
          // підстрибує, як боксер на рингу
          const side = Math.sin(a.t * 9 + (p.id % 2) * Math.PI) * 0.6 * dt
          this.x = THREE.MathUtils.clamp(this.x + Math.cos(this.heading) * side, R.minX, R.maxX)
          this.z = THREE.MathUtils.clamp(this.z - Math.sin(this.heading) * side, R.minZ, R.maxZ)
        } else if (a.kind === 'mate') {
          st.fun = clamp(st.fun + 2 * dt)
        }
        if (a.t > a.dur) {
          // хто першим дочекався кінця, той і завершує зустріч за обох
          this.hooks.parted(this, o, a.kind)
          this.act.partner = undefined
          o.act.partner = undefined
          this.decide()
          o.decide()
        }
        break
      }
      case 'eatHand': {
        if (!(h.tool === 'food' && h.pressed && h.food)) { this.decide(); break }
        a.tx = h.x
        a.tz = h.z
        a.lvl = 0
        if (handDist < 1.05 && this.lvl === 0 && !this.climb) {
          if (a.phase === 'go') { a.phase = 'do'; a.t = 0 }
          this.face(h.x, h.z, dt)
          if (a.t > a.dur) {
            if (h.food === p.hated && st.satiety > 15) {
              this.hooks.refused?.(this, h.food, true)
              this.walkAway(h)
              break
            }
            this.hooks.ate(this, h.food, true)
            this.decide()
          }
        } else a.phase = 'go'
        break
      }
      case 'petted': {
        if (!(h.tool === 'hand' && h.pressed && h.overPet)) { this.decide(); break }
        const aff = 0.4 + p.traits.affection / 100
        this.petT += dt
        const lim = this.petLimit
        if (this.petT > lim) {
          // набридло: сердиться, відходить і якийсь час не дається
          this.annoyT = 15 + (100 - p.traits.affection) * 0.15
          this.petT = lim * 0.6
          st.fun = clamp(st.fun - 8)
          st.trust = clamp(st.trust - 3)
          this.hooks.petEnough?.(this, 'bite')
          this.walkAway(h)
          break
        }
        if (this.petT > lim * 0.7) {
          if (!this.petWarned) { this.petWarned = true; this.hooks.petEnough?.(this, 'enough') }
          break
        }
        if (h.speed > 0.3 && h.speed < 7) {
          st.fun = clamp(st.fun + 4 * aff * dt)
          st.trust = clamp(st.trust + 0.7 * aff * dt)
        }
        break
      }
      case 'yuck':
        if (a.t > a.dur) this.decide()
        break
      case 'nurse': {
        // малюк іде до мами й п'є молоко, поки мама лежить (чи спить)
        const mom = this.mom()
        if (!mom || a.t > 25) { this.decide(); break }
        const pt = this.meetPoint(mom, -0.1)
        a.tx = pt.x
        a.tz = pt.z
        a.lvl = mom.lvl
        if (Math.hypot(pt.x - this.x, pt.z - this.z) > 0.5 || this.lvl !== mom.lvl) { a.phase = 'go'; break }
        a.phase = 'do'
        this.face(mom.x, mom.z, dt)
        if (mom.canNurse()) mom.nurseStart()
        if (mom.act.kind === 'nursing' || mom.asleep) {
          st.satiety = clamp(st.satiety + 7 * dt)
          st.hydration = clamp(st.hydration + 6 * dt)
          st.fun = clamp(st.fun + 1 * dt)
          // мама годує — сама голоднішає
          mom.p.stats.satiety = clamp(mom.p.stats.satiety - 0.8 * dt)
          mom.p.stats.hydration = clamp(mom.p.stats.hydration - 0.5 * dt)
          if (!this.milkSaid) { this.milkSaid = true; this.hooks.milk?.(this, mom) }
        }
        if (st.satiety >= 97 && st.hydration >= 80) {
          // наївся — засинає просто біля мами
          this.start('sleep', { phase: 'do', tx: this.x, tz: this.z, lvl: this.lvl })
        }
        break
      }
      case 'nursing': {
        // годує, поки хтось смокче; ніхто — встає
        const sucking = this.newborns().some((b) => b.act.kind === 'nurse' && b.act.phase === 'do')
        if (a.t > a.dur || (a.t > 2 && !sucking)) this.decide()
        else if (sucking) a.dur = Math.max(a.dur, a.t + 1)
        break
      }
      case 'fetch': {
        // мама біжить до малюка, що відбіг, і кличе за собою
        const b = this.strayBaby() ?? this.newborns()[0]
        if (!b || a.t > a.dur) { this.decide(); break }
        a.tx = b.x
        a.tz = b.z
        a.lvl = b.lvl
        if (Math.hypot(b.x - this.x, b.z - this.z) < 1.3 && this.lvl === b.lvl) {
          b.start('follow', { dur: rand(6, 10) })
          this.hooks.fetched?.(this, b)
          this.decide()
        } else a.phase = 'go'
        break
      }
      case 'sleep':
        if (a.phase === 'do' && st.energy >= 98) this.decide()
        break
      case 'eat':
        if (a.drop && !this.env.foods.includes(a.drop)) { this.decide(); break }
        if (a.phase === 'do' && a.t > a.dur) {
          const drop = a.drop!
          // нелюбу їжу понюхає й відвернеться — хіба що зовсім голодна
          if (drop.id === p.hated && st.satiety > 15) {
            drop.snub = [...(drop.snub ?? []), p.id]
            this.hooks.refused?.(this, drop.id, false)
            this.start('yuck', { phase: 'do', dur: 2.2 })
            break
          }
          this.hooks.takeFood(this, drop)
          this.hooks.ate(this, drop.id, false)
          this.decide()
        }
        break
      case 'drink':
        if (a.phase === 'do') {
          if (this.c.water > 0) {
            st.hydration = clamp(st.hydration + 24 * dt)
            this.c.water = clamp(this.c.water - (this.has('bottle') ? 4 : 12) * dt * baby)
          }
          if (a.t > a.dur || this.c.water <= 0) this.decide()
        }
        break
      case 'bowl':
        if (a.phase === 'do') {
          this.face(this.spots.food.x, this.spots.food.z, dt)
          st.satiety = clamp(st.satiety + 9 * dt)
          st.bowel = clamp(st.bowel + 3 * dt)
          this.c.food = clamp((this.c.food ?? 0) - 3 * dt * baby)
          if (a.t > a.dur || (this.c.food ?? 0) <= 0 || st.satiety >= 98) this.decide()
        }
        break
      case 'hay':
        if (a.phase === 'do') {
          st.satiety = clamp(st.satiety + 7 * dt)
          st.bowel = clamp(st.bowel + 4 * dt)
          this.c.hay = clamp(this.c.hay - 5 * dt * baby)
          if (a.t > a.dur || this.c.hay <= 0) this.decide()
        }
        break
      case 'wheel':
        if (a.phase === 'do') {
          this.x = this.spots.wheel.x
          this.z = this.spots.wheel.z
          this.y = 0.22
          this.heading = Math.PI / 2 + ((this.spots.wheel.rot ?? 0) * Math.PI) / 2
          if (this.env.view.eq.wheelRotor) this.env.view.eq.wheelRotor.rotation.z -= 5 * dt
          st.fun = clamp(st.fun + 4.5 * dt)
          st.energy = clamp(st.energy - 1.2 * dt)
          if (a.t > a.dur || st.energy < 10) this.decide()
        }
        break
      case 'tunnel':
        if (a.phase === 'do') {
          if (a.dur !== -1) {
            // дійшли до входу — тепер біжимо наскрізь
            // до дальнього кінця
            const T = this.spots.tunnel, e1 = turn(T, -2.3, 0), e2 = turn(T, 2.3, 0)
            const far = Math.hypot(e1.x - this.x, e1.z - this.z) > Math.hypot(e2.x - this.x, e2.z - this.z) ? e1 : e2
            this.act = { ...a, phase: 'go', t: 0, dur: -1, tx: far.x, tz: far.z }
          } else {
            st.fun = clamp(st.fun + 16)
            this.decide()
          }
        }
        break
      case 'poop':
        if (a.phase === 'do' && a.t > a.dur) {
          st.bowel = 0
          if (this.c.poops.length < MAX_POOPS) {
            const s = isAdult(p) ? 0.95 : 0.55
            this.hooks.poop(this, this.x - Math.sin(this.heading) * s, this.z - Math.cos(this.heading) * s)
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
      case 'gnaw':
        if (a.phase === 'do') {
          // не дійшов до ґрат — передумав
          if (Math.hypot(a.tx - this.x, a.tz - this.z) > 1) { this.decide(); break }
          this.face(a.fx ?? this.x, a.fz ?? this.z, dt)
          st.fun = clamp(st.fun + 0.8 * dt)
          if (this.gnawSaid <= 0) {
            this.gnawSaid = 150
            this.hooks.say(`🐹 ${this.p.name} гризе клітку — їй нудно або тісно. Допоможуть колесо, гризак, іграшки, вигул чи більша клітка`)
          }
          if (a.t > a.dur) this.decide()
        }
        break
      case 'scale':
        if (a.phase === 'do') {
          if (Math.hypot(a.tx - this.x, a.tz - this.z) > 1) { this.decide(); break }
          this.face(a.fx ?? this.x, a.fz ?? this.z, dt)
          st.fun = clamp(st.fun + 1.2 * dt)
          st.energy = clamp(st.energy - 0.8 * dt)
          const up = a.dur
          if (a.t < up) {
            // лізе вгору ривками: лапка — підтягнулась — лапка
            const k = a.t / up
            this.y = this.scaleTo * (k - Math.sin(k * Math.PI * 6) * 0.03)
          } else if (this.scaleFall) {
            // лапки зісковзнули — полетіла вниз: гравітація з місця, де була
            this.fallV = 0
            this.fallRoll = 0
            this.fallFrom = this.y
            // з низу — приземляється на лапки і одразу далі; з висоти — гепається на спинку
            this.act = { ...a, kind: 'flop', t: 0, dur: this.fallFlip ? rand(1.6, 2.8) : 0.6 }
            if (this.scaleSaid <= 0) {
              this.scaleSaid = 240
              this.hooks.say(`🐹 ${this.p.name} хотіла видертися по стінці клітки — і гепнулась на спинку 😅`)
            }
          } else {
            // передумала: обережно спускається
            this.y = Math.max(0, this.scaleTo * (1 - (a.t - up) / 0.9))
            if (this.y <= 0) this.decide()
          }
        }
        break
      case 'flop': {
        // падіння з стінки: гравітація розганяє, удар об підлогу, легенький відскок; потім перекидається на спинку
        this.fallV -= 24 * dt
        this.y += this.fallV * dt
        if (this.y <= 0) {
          this.y = 0
          // м’який удар — лапки гасять швидкість; сильний — відскакує трохи
          this.fallV = this.fallV < -3 ? -this.fallV * 0.2 : 0
          if (this.fallV === 0 && this.fallFlip) this.fallRoll = Math.min(1, this.fallRoll + 3 * dt)
        }
        if (this.y > 0 && a.fx !== undefined && a.fz !== undefined) {
          // у повітрі відлітає від стінки і гальмує
          const dx = this.x - a.fx, dz = this.z - a.fz, d = Math.hypot(dx, dz) || 1
          const push = Math.max(0, 1.1 - a.t)
          this.x += (dx / d) * push * dt
          this.z += (dz / d) * push * dt
        }
        if (a.t > a.dur) {
          if (this.fallFlip) this.act = { ...a, kind: 'rollover', t: 0, dur: 0.5 }
          else this.decide()
        }
        break
      }
      case 'rollover':
        if (a.t > a.dur) this.decide()
        break
      case 'hide':
        if (a.t > a.dur && this.fear < 25) this.decide()
        break
      case 'dig':
        // лапками рве підстилку: шар росте, поки є куди
        if (a.phase === 'do') {
          // копає перед мордою, а не під собою: нора не з'являється під тваринкою
          this.hooks.dig(this, this.x + Math.sin(this.heading) * DIG_REACH, this.z + Math.cos(this.heading) * DIG_REACH, dt)
          if (a.t > a.dur) this.decide()
        }
        break
      case 'dustbath':
        // качається в піску: хутро відновлюється
        if (a.phase === 'do') {
          st.fur = clamp(st.fur + 9 * dt)
          if (this.dustSaid <= 0) {
            this.dustSaid = 240
            this.hooks.say(`🐭 ${this.p.name} купається в піску — хутро знову пухнасте!`)
          }
          if (a.t > a.dur) this.decide()
        }
        break
      case 'hop':
        // три скоки на місці
        this.y = Math.abs(Math.sin((a.t / 0.5) * Math.PI)) * 0.3
        if (a.t > a.dur) { this.y = 0; this.decide() }
        break
      case 'somersault':
        // кувырок у повітрі
        this.y = Math.sin(Math.min(1, a.t / a.dur) * Math.PI) * 0.45
        if (a.t > a.dur) { this.y = 0; this.decide() }
        break
      case 'mirror':
        if (a.phase === 'do') {
          // щебече до «сусіда» в дзеркальці
          this.face(a.fx ?? this.x, a.fz ?? this.z, dt)
          st.fun = clamp(st.fun + 2.5 * dt)
          if (a.t > a.dur) this.decide()
        }
        break
      case 'sing': case 'swing':
        if (a.phase === 'do') {
          st.fun = clamp(st.fun + (a.kind === 'swing' ? 2.5 : 1.2) * dt)
          if (a.t > a.dur) this.decide()
        }
        break
      case 'brood':
        if (a.phase === 'do') {
          // яйця вилупилися (чи їх нема й нестися не час) — встає
          if (a.t > a.dur || (!this.eggs.length && !this.p.pregnancy)) this.decide()
        }
        break
      default:
        if (a.phase === 'do' && a.t > a.dur) this.decide()
    }

    if (this.act.kind !== 'held') this.move(dt, pace)
  }

  /** обоє починають зустріч одночасно й однаково довго */
  startMeeting(o: Brain, what: Meeting) {
    const dur = MEET_DUR[what] * rand(0.85, 1.2)
    this.start(what, { phase: 'do', dur, partner: o })
    o.start(what, { phase: 'do', dur, partner: this })
  }

  /** чи бере участь у зустрічі (для розштовхування й ефектів) */
  get social() {
    return SOCIAL.includes(this.act.kind) || this.act.kind === 'follow'
  }

  face(x: number, z: number, dt: number) {
    const want = Math.atan2(x - this.x, z - this.z)
    let diff = want - this.heading
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    this.heading += diff * (1 - Math.exp(-10 * dt))
  }

  /** довга вісь гамака (у меші це X, з урахуванням повороту): півосі, ближча до поточної орієнтації — щоб не крутитися на 180° */
  private hammockAxis() {
    const axis = Math.PI / 2 + ((this.nearHammock().rot ?? 0) * Math.PI) / 2
    const diff = (a: number) => Math.abs(Math.atan2(Math.sin(a - this.heading), Math.cos(a - this.heading)))
    return diff(axis) <= diff(axis + Math.PI) ? axis : axis + Math.PI
  }

  /** переселили в іншу клітку: забути все, що стосувалося старої */
  moveTo(env: Env, x: number, z: number) {
    if (this.act.partner) this.act.partner.decide()
    this.env = env
    this.x = x
    this.z = z
    this.climb = null
    this.passTo = null
    this.pitch = 0
    if (!env.view.roam) this.roamT = 0
    this.lvl = 0
    this.act = { kind: 'fall', phase: 'do', t: 0, tx: x, tz: z, dur: 1 }
    this.vy = 0
    this.route = []
  }

  /** чи вміє цей вид так перебратися: драбинки клітки — всі; стрибок чи оббивка в квартирі — за видом */
  private canUse(r: Ramp) {
    return !r.kind || r.kind === SPECIES[this.p.species].perch
  }

  /** чи перескакує тваринка цей перехід стрибком (дугою), а не лізе: стрибкові переходи — за видом,
   * а драбинки клітки стрибуча тваринка (шиншила) теж перестрибує дугою */
  jumpsOn(r: Ramp) {
    return r.kind === 'jump' || (!r.kind && SPECIES[this.p.species].perch === 'jump')
  }

  /** скільки переходів (драбинок, стрибків, підйомів по оббивці) від кожного поверху до tl; недосяжні — Infinity */
  private hopsTo(tl: number) {
    const n = this.place.levels.length
    const d = new Array<number>(n).fill(Infinity)
    d[tl] = 0
    const queue = [tl]
    const ramps = this.place.ramps.filter((r) => this.canUse(r))
    while (queue.length) {
      const v = queue.shift()!
      for (const r of ramps) {
        const other = r.lo.lvl === v ? r.hi.lvl : r.hi.lvl === v ? r.lo.lvl : -1
        if (other >= 0 && d[other] === Infinity) { d[other] = d[v] + 1; queue.push(other) }
      }
    }
    return d
  }

  /** наступний перехід із поточного поверху в бік цільового (найкоротшим шляхом, із ближчих — найближчий) */
  private rampToward(tl: number): { r: Ramp; up: boolean } | undefined {
    const d = this.hopsTo(tl)
    if (d[this.lvl] === Infinity) return undefined
    let best: { r: Ramp; up: boolean; dist: number } | undefined
    for (const r of this.place.ramps) {
      if (!this.canUse(r)) continue
      for (const up of [true, false]) {
        const from = up ? r.lo : r.hi, to = up ? r.hi : r.lo
        if (from.lvl !== this.lvl || d[to.lvl] !== d[this.lvl] - 1) continue
        const dist = Math.hypot(from.x - this.x, from.z - this.z)
        if (!best || dist < best.dist) best = { r, up, dist }
      }
    }
    return best
  }

  /** чи дістанеться з поверху a на поверх b */
  private connected(a: number, b: number) {
    return a === b || this.hopsTo(b)[a] !== Infinity
  }

  /** на які меблі може сама потрапити з підлоги */
  private reachableTops() {
    const d = this.hopsTo(0)
    return d.map((_, i) => i).filter((i) => i > 0 && d[i] !== Infinity)
  }

  /** чи може сама злізти з меблів, на яких сидить */
  private canGetDown() {
    return this.connected(this.lvl, 0)
  }

  /** наступна точка маршруту по квартирі (A*): обходить меблі й стіни, а не впирається в них */
  private routeStep(dt: number, gx: number, gz: number) {
    this.routeAge += dt
    const moved = Math.hypot(this.routeFor.x - gx, this.routeFor.z - gz) > 0.5
    if (moved || this.routeAge > 3 || !this.route.length) {
      this.route = navFor(this.place).path(this.x, this.z, gx, gz)
      this.routeFor = { x: gx, z: gz }
      this.routeAge = 0
    }
    while (this.route.length > 1 && Math.hypot(this.route[0].x - this.x, this.route[0].z - this.z) < 0.4) this.route.shift()
    const wp = this.route[0]
    if (!wp) return null
    return { x: wp.x, z: wp.z, last: this.route.length === 1 }
  }

  private move(dt: number, pace: number) {
    const a = this.act
    this.speed = 0
    if (a.phase !== 'go') { this.over = null; this.stuckT = 0; this.stuckAt = null; return }
    if (this.climb) return this.stepClimb(dt, pace)
    const pl = this.place
    const tl = Math.min(a.lvl ?? this.lvl, pl.levels.length - 1)
    let gx = a.tx, gz = a.tz
    let final = true
    if (this.lvl !== tl) {
      // спершу до драбинки
      const way = this.rampToward(tl)
      if (!way) { a.lvl = this.lvl; return }
      const { r, up } = way
      const end = up ? r.lo : r.hi
      // птах у квартирі злітає просто звідси, де стоїть, — якщо це та сама кімната (крізь стіни не літає)
      if (r.kind === 'fly' && pl.roam) {
        const to = up ? r.hi : r.lo
        const here = zoneOf(pl, this.x, this.z)
        if (here >= 0 && here === zoneOf(pl, to.x, to.z) && Math.hypot(to.x - this.x, to.z - this.z) < 22) {
          const me = { x: this.x, z: this.z, lvl: this.lvl }
          this.climb = { r: up ? { lo: me, hi: to, kind: 'fly' } : { lo: to, hi: me, kind: 'fly' }, up, k: 0 }
          return
        }
      }
      if (Math.hypot(end.x - this.x, end.z - this.z) < 0.25) {
        this.climb = { r, up, k: 0 }
        return
      }
      gx = end.x
      gz = end.z
      final = false
    }
    // крізь тунель біжимо напряму: його стінки — перешкода лише для маршруту довкола
    const through = this.act.kind === 'tunnel' && this.act.dur === -1
    if (this.lvl === 0 && pl.roam && !through) {
      // квартира: ідемо по маршруту сітки — меблі, стіни й двері обходяться самі
      const w = this.routeStep(dt, gx, gz)
      if (w) { gx = w.x; gz = w.z; if (!w.last) final = false }
    } else if (this.lvl === 0 && pl.zones.length) {
      // двері хатинки чи кімнати
      if (this.passTo) {
        if (Math.hypot(this.passTo.x - this.x, this.passTo.z - this.z) < 0.3) this.passTo = null
      }
      if (!this.passTo) {
        const w = via(pl, this.x, this.z, gx, gz)
        if (w) {
          if (Math.hypot(w.x - this.x, w.z - this.z) < 0.3) this.passTo = { x: w.ox, z: w.oz }
          else { gx = w.x; gz = w.z; final = false }
        }
      }
      if (this.passTo) { gx = this.passTo.x; gz = this.passTo.z; final = false }
    }
    // річ у клітці (особливо на тісній полиці) перекриває пряму дорогу — йдемо в обхід через вільну точку
    const inProp0 = a.kind === 'wheel' || a.kind === 'tunnel'
    if (!pl.roam && !inProp0) {
      const w = this.detour(gx, gz, final ? arriveOf(a.kind) : 0.25)
      if (w) { gx = w.x; gz = w.z; final = false }
    }
    // сусідка стоїть на шляху — обходимо збоку, а не проштовхуємось крізь неї
    const side = this.sideStep(gx, gz)
    gx = side.x
    gz = side.z
    const dx = gx - this.x, dz = gz - this.z
    const d = Math.hypot(dx, dz)
    const arrive = arriveOf(a.kind)
    // таймаут — на випадок, якщо ціль недосяжна
    if ((final && d <= arrive) || a.t > (pl.roam ? 40 : 16)) {
      if (a.kind === 'wander') return this.decide()
      if (a.den && d <= arrive + 0.6) {
        // залазить у хатку: зайнята — шукає іншу чи лишається біля
        if (this.env.mates().some((m) => m.act.den === a.den && m.hidden)) return this.decide()
        const c = this.spot(a.den)
        this.x = c.x
        this.z = c.z
        // мордочкою до дверцят
        const door = this.denDoor(a.den)
        this.heading = Math.atan2(door.x - c.x, door.z - c.z)
        if (a.kind === 'flee') return this.start('hide', { phase: 'do', dur: rand(5, 9), den: a.den })
        a.phase = 'do'
        a.t = 0
        return
      }
      if (a.kind === 'flee') {
        // переховалась у гамаку — лишається в тканині
        const hm = this.nearHammock()
        const inH = this.uses('hammock') && Math.hypot(this.x - hm.x, this.z - hm.z) < 1.2
        return this.start('hide', { phase: 'do', dur: rand(3, 6), ...(inH ? { lift: HAMMOCK_REST_Y } : {}) })
      }
      a.phase = 'do'
      if (a.kind !== 'meet') a.t = 0
      return
    }
    if (d < 0.01) return
    const step = Math.min(d, pace * dt)
    // підходять до гамака: повертаються лежати вздовж його довгої вісі, а не поперек
    if (a.lift !== undefined && d < 1.2) {
      const want = this.hammockAxis()
      const df = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading))
      this.heading += df * (1 - Math.exp(-10 * dt))
    } else this.face(gx, gz, dt)
    this.x += (dx / d) * step
    this.z += (dz / d) * step
    this.speed = pace

    const inProp = a.kind === 'wheel' || a.kind === 'tunnel'
    const x0 = this.x - (dx / d) * step, z0 = this.z - (dz / d) * step
    if (this.over) {
      // перелазить: перешкоди-предмети не діють, лише стінки
      this.over.t += dt
      if (this.over.t >= this.over.dur) this.over = null
    } else if (!inProp) {
      for (const o of pl.eq.obstacles) {
        // перешкода діє лише на своєму поверсі: гризак на полиці внизу не заважає
        if ((o.lvl ?? 0) !== this.lvl) continue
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
    if (!inProp && this.lvl === 0) this.collideBoxes(step, dx / d, dz / d)
    this.clampIn()
    this.unstick(dt, step, x0, z0, dx / d, dz / d)
  }

  /** уперлась у предмет і стоїть: легкий — відсуває носом, решту — перелазить */
  private unstick(dt: number, step: number, x0: number, z0: number, ux: number, uz: number) {
    void x0; void z0
    // іде до сусідки, мами чи м'ячика: впритул до них — це не «застрягла» (а здалеку, через предмет, — так)
    const close = CHASING.has(this.act.kind) && Math.hypot(this.act.tx - this.x, this.act.tz - this.z) < 0.5
    if (this.over || this.climb || step < 0.001 || close) { this.stuckAt = null; this.stuckT = 0; return }
    // за 1.2 с майже не зрушила з місця (тремтить, упершись) — застрягла
    if (!this.stuckAt) { this.stuckAt = { x: this.x, z: this.z }; this.stuckT = 0; return }
    this.stuckT += dt
    if (this.stuckT < 1.2) return
    const moved = Math.hypot(this.x - this.stuckAt.x, this.z - this.stuckAt.z)
    this.stuckAt = { x: this.x, z: this.z }
    this.stuckT = 0
    if (moved > 0.35) return
    // у цьому ж задумі вже застрягала — і відсувала, й перелазила: передумує, займається іншим
    if (this.stuckAct === this.act) { this.decide(); return }
    this.stuckAct = this.act
    // який предмет заважає: найближчий попереду
    let o: Obstacle | undefined, best = Infinity
    for (const q of this.place.eq.obstacles) {
      // у квартирі ніжки меблів не перелазимо — лише предмети
      if ((q.lvl ?? 0) !== this.lvl || (this.place.roam && !q.id)) continue
      const ox = q.x - this.x, oz = q.z - this.z
      const dist = Math.hypot(ox, oz) - q.r
      if (dist < 0.8 && ox * ux + oz * uz > -0.2 && dist < best) { best = dist; o = q }
    }
    // уперлась у стінку хатинки чи тунелю — нема що відсувати: передумує й займається іншим
    if (!o) { this.decide(); return }
    // відсунути легкий предмет носом — у бік руху
    if (o.id && NUDGE.has(baseOf(o.id)) && Math.random() < 0.6 && this.hooks.nudge?.(this, o.id, ux * 0.7, uz * 0.7)) return
    // перелізти: невелика дуга через предмет
    this.over = { t: 0, dur: 0.7 + o.r * 0.6 }
    this.hooks.climbedOver?.(this, o.id)
  }

  /** перша річ на цьому поверсі, що стоїть на прямій до (gx, gz); обхідна точка біля неї — або null.
   * Ціль біля самої речі (миска, гризак) — не перешкода: до неї й ідемо */
  private detour(gx: number, gz: number, arrive: number): { x: number; z: number } | null {
    const obs = this.place.eq.obstacles.filter((o) => (o.lvl ?? 0) === this.lvl)
    if (!obs.length) return null
    const dx = gx - this.x, dz = gz - this.z
    const len = Math.hypot(dx, dz)
    if (len < 0.3) return null
    const ux = dx / len, uz = dz / len
    const pad = 0.35
    let block: (typeof obs)[number] | null = null, bestT = Infinity
    for (const o of obs) {
      const min = o.r + pad
      // ціль — біля цієї речі (підходимо до неї саме), або ми вже впритул: тоді штовхання розбереться
      if (Math.hypot(gx - o.x, gz - o.z) < min + arrive + 0.1) continue
      const t = (o.x - this.x) * ux + (o.z - this.z) * uz
      if (t <= 0 || t >= len) continue
      const px = this.x + ux * t - o.x, pz = this.z + uz * t - o.z
      if (Math.hypot(px, pz) < min - 0.05 && t < bestT) { bestT = t; block = o }
    }
    if (!block) return null
    const r = this.rect
    const free = (x: number, z: number) =>
      x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ &&
      obs.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + pad - 0.02)
    // до обхідної точки — прямо, не крізь річ
    const clear = (x: number, z: number) => {
      const sx = x - this.x, sz = z - this.z
      const sl = Math.hypot(sx, sz) || 1
      return obs.every((o) => {
        const t = THREE.MathUtils.clamp(((o.x - this.x) * sx + (o.z - this.z) * sz) / (sl * sl), 0, 1)
        return Math.hypot(this.x + sx * t - o.x, this.z + sz * t - o.z) >= o.r + pad - 0.08
      })
    }
    let best: { x: number; z: number } | null = null, cost = Infinity
    for (const ring of [0.45, 0.9, 1.5]) {
      for (let k = 0; k < 16; k++) {
        const ang = (k / 16) * Math.PI * 2
        const x = block.x + Math.cos(ang) * (block.r + pad + ring), z = block.z + Math.sin(ang) * (block.r + pad + ring)
        if (!free(x, z) || !clear(x, z)) continue
        const c = Math.hypot(x - this.x, z - this.z) + Math.hypot(gx - x, gz - z)
        if (c < cost) { cost = c; best = { x, z } }
      }
      if (best) break
    }
    // уже біля обхідної точки — далі прямо (наступна перешкода знайде свою)
    if (best && Math.hypot(best.x - this.x, best.z - this.z) < 0.2) return null
    return best
  }

  /** вільне місце всередині хатинки («house») — не на тваринці, що вже там; null — якщо не знайшлось */
  private freeHutSpot(): { x: number; z: number } | null {
    const zone = this.place.zones.length === 1 ? this.place.zones[0] : null
    if (!zone) return null
    const m = 0.3
    for (let i = 0; i < 8; i++) {
      const x = rand(zone.minX + m, zone.maxX - m), z = rand(zone.minZ + m, zone.maxZ - m)
      const taken = this.env.mates().some((o) => Math.hypot(o.x - x, o.z - z) < 0.5)
      if (!taken) return { x, z }
    }
    return null
  }

  /** сторона, з якої тварина зараз обходить сусідку (0 — нема) */
  private dodgeSide: -1 | 0 | 1 = 0

  /** точка, куди зайти, щоб обійти тваринку, що стоїть на шляху (на тому ж поверсі); інакше — сама ціль */
  private sideStep(gx: number, gz: number): { x: number; z: number } {
    const dx = gx - this.x, dz = gz - this.z
    const d = Math.hypot(dx, dz)
    if (d < 0.01) return { x: gx, z: gz }
    // у хатинці й у дверях тісно: обійти нема де, тож тут тварини не розходяться (інакше в дверях глухий кут)
    if (zoneOf(this.place, this.x, this.z) >= 0 || zoneOf(this.place, gx, gz) >= 0) return { x: gx, z: gz }
    const ux = dx / d, uz = dz / d
    for (const m of this.env.mates()) {
      if (m === this.partner || m.lvl !== this.lvl || m.y > 0 || m.climb) continue
      const ox = m.x - this.x, oz = m.z - this.z
      const ahead = ox * ux + oz * uz
      if (ahead <= 0 || ahead > 1.4) continue
      const lateral = ox * uz - oz * ux
      const gap = this.radius + m.radius + 0.2
      if (Math.abs(lateral) > gap) continue
      // сторону обходу вибираємо один раз і тримаємо — інакше біля сусідки, що прямо навпроти, тварина крутиться
      if (this.dodgeSide === 0) this.dodgeSide = lateral >= 0 ? -1 : 1
      const px = -uz * this.dodgeSide, pz = ux * this.dodgeSide
      return { x: this.x + ux * 1.0 + px * gap, z: this.z + uz * 1.0 + pz * gap }
    }
    this.dodgeSide = 0
    return { x: gx, z: gz }
  }

  /** тверді стінки: виштовхують і ведуть уздовж, щоб обійти кут */
  private collideBoxes(step: number, ux: number, uz: number) {
    const rad = Math.min(0.45, this.radius * 0.6)
    for (const b of this.place.boxes) {
      const out = pushOut(b, this.x, this.z, rad)
      if (!out) continue
      const nx = out.x - this.x, nz = out.z - this.z
      this.x = out.x
      this.z = out.z
      const nl = Math.hypot(nx, nz) || 1
      // ковзання вздовж стінки в бік руху
      const tx = -nz / nl, tz = nx / nl
      const s = tx * ux + tz * uz >= 0 ? 1 : -1
      this.x += tx * s * step * 0.6
      this.z += tz * s * step * 0.6
    }
  }

  /** лізе драбинкою: повільніше, тіло нахилене */
  private stepClimb(dt: number, pace: number) {
    const c = this.climb!
    const L = this.place.levels
    const a = c.up ? c.r.lo : c.r.hi, b = c.up ? c.r.hi : c.r.lo
    const horiz = Math.hypot(b.x - a.x, b.z - a.z)
    const rise = L[b.lvl].y - L[a.lvl].y
    const len = Math.hypot(horiz, rise) || 1
    const jump = this.jumpsOn(c.r)
    // стрибок — швидкий, дугою (див. base); лізти — повільно, тіло вздовж стінки
    const fly = c.r.kind === 'fly'
    c.k = Math.min(1, c.k + (fly ? dt / Math.max(0.55, len / 5.5) : jump ? dt / JUMP_TIME : (pace * 0.55 * dt) / len))
    this.x = THREE.MathUtils.lerp(a.x, b.x, c.k)
    this.z = THREE.MathUtils.lerp(a.z, b.z, c.k)
    this.face(b.x, b.z, dt * 3)
    this.pitch = fly ? Math.atan2(rise, horiz) * 0.3 : Math.atan2(rise, horiz) * (jump ? 0.4 : 1)
    this.speed = fly || jump ? pace : pace * 0.55
    if (c.k >= 1) {
      this.lvl = b.lvl
      this.climb = null
      this.pitch = 0
    }
  }

  clampIn() {
    if (this.climb || this.act.kind === 'held') return
    if (!this.place.levels[this.lvl]) this.lvl = 0
    const r = this.rect
    this.x = THREE.MathUtils.clamp(this.x, r.minX, r.maxX)
    this.z = THREE.MathUtils.clamp(this.z, r.minZ, r.maxZ)
  }
}
