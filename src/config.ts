export type Species = 'hamster' | 'guinea' | 'chinchilla' | 'rabbit' | 'budgie'
/** звірята з шерстю (не птахи) */
export type Rodent = Exclude<Species, 'budgie'>
export const RODENTS: Rodent[] = ['hamster', 'guinea', 'chinchilla', 'rabbit']

export type FoodId =
  | 'pellets' | 'carrot' | 'apple' | 'cucumber' | 'seeds' | 'hay' | 'pepper'
  | 'salad' | 'granola' | 'vitamin' | 'haycake' | 'fruitmix' | 'mush'

export interface FoodDef {
  name: string
  icon: string
  color: number
  satiety: number
  fun: number
  health: number
  price: number // 0 — не продається
  dish?: boolean
}

export const FOODS: Record<FoodId, FoodDef> = {
  pellets: { name: 'Корм', icon: '🟤', color: 0x9a6b3f, satiety: 22, fun: 0, health: 0, price: 0 },
  carrot: { name: 'Морква', icon: '🥕', color: 0xf5821f, satiety: 26, fun: 6, health: 3, price: 6 },
  apple: { name: 'Яблуко', icon: '🍎', color: 0xe03131, satiety: 24, fun: 9, health: 2, price: 8 },
  cucumber: { name: 'Огірок', icon: '🥒', color: 0x51a351, satiety: 18, fun: 5, health: 4, price: 5 },
  seeds: { name: 'Насіння', icon: '🌻', color: 0xf0c040, satiety: 30, fun: 8, health: -1, price: 7 },
  hay: { name: 'Сіно', icon: '🌾', color: 0xc9b458, satiety: 20, fun: 3, health: 3, price: 4 },
  pepper: { name: 'Перець', icon: '🫑', color: 0x2f9e44, satiety: 20, fun: 4, health: 8, price: 10 },
  salad: { name: 'Хрумкий салат', icon: '🥗', color: 0x82c91e, satiety: 55, fun: 20, health: 10, price: 0, dish: true },
  granola: { name: 'Гранола', icon: '🥣', color: 0xd9a05b, satiety: 65, fun: 28, health: 4, price: 0, dish: true },
  vitamin: { name: 'Вітамінна миска', icon: '🥙', color: 0x40c057, satiety: 50, fun: 15, health: 28, price: 0, dish: true },
  haycake: { name: 'Сінний пиріжок', icon: '🥧', color: 0xe8b04a, satiety: 60, fun: 24, health: 12, price: 0, dish: true },
  fruitmix: { name: 'Фруктовий мікс', icon: '🍱', color: 0xff8787, satiety: 58, fun: 32, health: 9, price: 0, dish: true },
  mush: { name: 'Каша-малаша', icon: '🫕', color: 0x8d8566, satiety: 30, fun: -5, health: 0, price: 0, dish: true },
}

export const INGREDIENTS: FoodId[] = ['carrot', 'apple', 'cucumber', 'seeds', 'hay', 'pepper']

export const RECIPES: { a: FoodId; b: FoodId; out: FoodId }[] = [
  { a: 'carrot', b: 'cucumber', out: 'salad' },
  { a: 'apple', b: 'seeds', out: 'granola' },
  { a: 'pepper', b: 'cucumber', out: 'vitamin' },
  { a: 'carrot', b: 'hay', out: 'haycake' },
  { a: 'apple', b: 'carrot', out: 'fruitmix' },
]

export function cookResult(a: FoodId, b: FoodId): FoodId {
  const r = RECIPES.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))
  return r ? r.out : 'mush'
}

export type ItemId =
  | 'house' | 'bottle' | 'wheel' | 'hayrack' | 'ball' | 'chew' | 'tunnel' | 'litter' | 'bed' | 'hut' | 'hammock' | 'sand'
  /** пташине: гніздо (туди несуться яйця), гойдалка, дзеркальце */
  | 'nest' | 'swing' | 'mirror'

export interface ItemDef {
  name: string
  icon: string
  price: number
  desc: string
  /** цікаве лише цим видам: інші його просто не помічають */
  species?: Species[]
  /** скільки місця займає: радіус */
  r: number
  /** велике чи важке — лише на дно клітки або на підлогу, не на полицю */
  floor?: boolean
  /** не переставляється: кріпиться до стінки чи котиться саме */
  fixed?: boolean
  /** висить на стінці клітки: притягується до найближчої стінки, сіном досередини */
  wall?: boolean
}

export const ITEMS: Record<ItemId, ItemDef> = {
  chew: { name: 'Гризак', icon: '🪵', price: 40, desc: 'Можна гризти, коли нудно', species: RODENTS, r: 0.7 },
  ball: { name: "М'ячик", icon: '⚽', price: 50, desc: 'Можна штовхати по клітці', species: RODENTS, r: 0.4, fixed: true },
  bed: { name: 'Лежанка', icon: '🛏️', price: 50, desc: "М'яке місце для сну. Можна поставити на полицю", species: ['hamster', 'chinchilla'], r: 0.8 },
  house: { name: 'Хатинка', icon: '🏠', price: 60, desc: 'Швидший сон і сховок, коли страшно', species: RODENTS, r: 1.5, floor: true },
  hut: { name: 'Маленька хатка', icon: '🛖', price: 70, desc: 'Затишна схованка для сну. Можна поставити на полицю', species: ['hamster', 'chinchilla'], r: 0.9 },
  bottle: { name: 'Поїлка-пляшечка', icon: '🍼', price: 80, desc: 'Вода витрачається втричі повільніше', r: 0.5, fixed: true },
  hammock: { name: 'Гамак', icon: '🏕️', price: 80, desc: 'Гамак-навіс: свинки обожнюють спати під ним', species: ['guinea'], r: 1.3, floor: true },
  litter: { name: 'Лоток', icon: '🚽', price: 90, desc: 'Більшість какульок — в одному місці', species: RODENTS, r: 1.2, floor: true },
  hayrack: { name: 'Сінниця', icon: '🌾', price: 100, desc: 'Висить на стінці клітки: травоїдні самі їдять сіно, коли голодні', species: ['guinea', 'rabbit', 'chinchilla'], r: 1.1, floor: true, wall: true },
  wheel: { name: 'Колесо', icon: '🎡', price: 120, desc: 'Бігати в колесі й веселитися', species: ['hamster', 'chinchilla'], r: 1.3, floor: true },
  tunnel: { name: 'Тунель', icon: '🌈', price: 140, desc: 'Пробіжки крізь тунель', species: RODENTS, r: 1.6, floor: true },
  sand: { name: 'Миска з піском', icon: '🏖️', price: 60, desc: 'Шиншила сама купається в піску, коли хутро тьмяніє', species: ['chinchilla'], r: 0.8, floor: true },
  nest: { name: 'Гніздо', icon: '🪺', price: 90, desc: 'Пташки несуть сюди яйця й висиджують їх у теплі', species: ['budgie'], r: 1.0, floor: true },
  swing: { name: 'Гойдалка', icon: '🎠', price: 70, desc: 'Висить під дахом клітки: папужки обожнюють гойдатися', species: ['budgie'], r: 0.8, fixed: true },
  mirror: { name: 'Дзеркальце', icon: '🪞', price: 50, desc: 'Папужка щебече до «сусіда» в дзеркалі, коли самотньо', species: ['budgie'], r: 0.6, floor: true },
}

/** де стоїть предмет: x, z у клітці (чи квартирі), поверх і поворот чвертями оберту (0…3) */
export interface Placement { x: number; z: number; lvl: number; rot?: number }

/** предмети, яких у клітці може бути кілька: у малій клітці — 1, у середній — 2, у великій — 3 */
export const MULTI = ['hammock', 'chew', 'bed', 'hut'] as const
export type MultiItem = typeof MULTI[number]
/** друга й третя копія предмета: «hammock~2», «chew~3» */
export type CopyId = `${MultiItem}~${2 | 3}`
/** що лежить у клітці: предмет або його копія */
export type OwnedId = ItemId | CopyId

export const isMulti = (id: string): id is MultiItem => (MULTI as readonly string[]).includes(id)
/** скільки однакових предметів уміщає клітка цього розміру */
export const maxCopies = (size: number) => size + 1
/** id k-ї копії (k від 1) */
export const copyId = (id: MultiItem, k: number): OwnedId => (k <= 1 ? id : `${id}~${k}` as CopyId)
/** сам предмет, без номера копії */
export function baseOf(id: OwnedId): ItemId
export function baseOf(id: PlaceId): ItemId | 'food' | 'water'
export function baseOf(id: PlaceId) {
  const i = id.indexOf('~')
  return (i < 0 ? id : id.slice(0, i)) as ItemId | 'food' | 'water'
}

/** що можна переставляти: куплене (і копії) та миски, які є в кожній клітці */
export type PlaceId = OwnedId | 'food' | 'water'

/** миски: не продаються, але переставляються в межах своєї клітки */
export const BUILTINS: Record<'food' | 'water', { name: string; icon: string; r: number }> = {
  food: { name: 'Миска для корму', icon: '🥣', r: 0.75 },
  water: { name: 'Миска з водою', icon: '💧', r: 0.7 },
}

export const isBuiltin = (id: PlaceId): id is 'food' | 'water' => id === 'food' || id === 'water'

/** розмір, назва і чи лише на дно — для будь-якого переставного */
export function placeDef(id: PlaceId): { name: string; r: number; floor?: boolean; fixed?: boolean; wall?: boolean } {
  return isBuiltin(id) ? { ...BUILTINS[id], floor: true } : ITEMS[baseOf(id)]
}

/** точка поруч із предметом у його власних осях (dx — праворуч, dz — уперед), з урахуванням повороту.
 * Той самий поворот, що й rotation.y у three.js */
export function turn(p: { x: number; z: number; rot?: number }, dx: number, dz: number) {
  const a = ((p.rot ?? 0) * Math.PI) / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a))
  return { x: p.x + dx * c + dz * s, z: p.z - dx * s + dz * c }
}

/** прямокутник у власних осях предмета → у осях клітки (поворот чвертями лишає його прямим) */
export function turnRect(p: { x: number; z: number; rot?: number }, r: { minX: number; maxX: number; minZ: number; maxZ: number }) {
  const a = turn(p, r.minX, r.minZ), b = turn(p, r.maxX, r.maxZ)
  return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) }
}

/** куди тваринка підходить до предмета (у його осях): ці місця мають лишатися всередині клітки */
export const APPROACH: Partial<Record<ItemId, [number, number][]>> = {
  house: [[0, 1.5]], wheel: [[0, 1.4]], hayrack: [[0, 1.4]], chew: [[0, 1.2]], tunnel: [[-2.2, 0], [2.2, 0]],
}
/** чи цікавий предмет цьому виду */
export const interests = (id: ItemId, sp: Species) => !ITEMS[id].species || ITEMS[id].species!.includes(sp)

export interface SpeciesDef {
  name: string
  /** родовий відмінок множини: «хом'яків» */
  many: string
  icon: string
  blurb: string
  speed: number
  price: number
  /** місць у клітці, які займає дорослий */
  room: number
  /** лазить по поверхах — живе в багатоповерховій клітці */
  climber: boolean
  /** як потрапляє на меблі на вигулі: застрибує на низькі чи видирається по оббивці; без цього — лише по підлозі.
   * fly — птах: перелітає між жердинками */
  perch?: 'jump' | 'climb' | 'fly'
  /** птах: живе в пташиній клітці, несе яйця замість малюків */
  bird?: boolean
  /** чим купати: пісок, вода або щітка */
  bath: 'sand' | 'water' | 'brush'
  /** від центру до носа і радіус тіла (для зустрічей і розштовхування) */
  reach: number
  radius: number
  /** у скільки разів більша хатинка */
  house: number
  names: { f: string; m: string }
}

/** чи підходить обладнання комусь із мешканців (порожній клітці — усе) */
export function itemFits(id: ItemId, residents: Set<Species>) {
  const only = ITEMS[id].species
  return !only || !residents.size || only.some((sp) => residents.has(sp))
}

/** фільтр магазину: null — все, конкретний вид — його товари, 'cat' — лише котячі речі */
export type ShopFilter = Species | 'cat' | null

/** які секції магазину показувати за фільтром */
export function shopSections(f: ShopFilter) {
  return {
    pets: f !== 'cat',
    cats: f === null || f === 'cat',
    cages: f !== 'cat',
    equip: f !== 'cat',
    food: f !== 'cat',
    /** ветеринар і аптека: таблетки й стерилізація — для всіх */
    vet: true,
  }
}

/** чи цікавий предмет клітки за фільтром: null — усе; 'cat' — нічого; вид — лише те, що йому цікаве */
export const itemInShop = (id: ItemId, f: ShopFilter) => f === null || (f !== 'cat' && interests(id, f))

export const SPECIES: Record<Species, SpeciesDef> = {
  hamster: {
    name: "Хом'як", many: "хом'яків", icon: '🐹', blurb: 'Маленький, швидкий, щокатий. Обожнює колесо й драбинки.',
    speed: 2.7, price: 120, room: 1, climber: true, perch: 'climb', bath: 'sand', reach: 0.87, radius: 0.55, house: 1,
    names: { f: 'Хрумка', m: 'Хрумчик' },
  },
  guinea: {
    name: 'Морська свинка', many: 'свинок', icon: '🐷', blurb: 'Поважна, балакуча, від радості підстрибує. Жить не може без сіна.',
    speed: 2.2, price: 160, room: 1.5, climber: false, bath: 'water', reach: 1.2, radius: 0.75, house: 1.2,
    names: { f: 'Пушинка', m: 'Пушок' },
  },
  chinchilla: {
    name: 'Шиншила', many: 'шиншил', icon: '🐭', blurb: 'Найм\'якше хутро на світі. Стрибає по полицях і купається в піску.',
    speed: 3.1, price: 220, room: 1.5, climber: true, perch: 'jump', bath: 'sand', reach: 1.05, radius: 0.7, house: 1.25,
    names: { f: 'Сніжка', m: 'Попелюх' },
  },
  rabbit: {
    name: 'Кролик', many: 'кроликів', icon: '🐰', blurb: 'Довгі вуха, пухнастий хвостик. Любить простір і не любить драбин.',
    speed: 2.9, price: 200, room: 2, climber: false, perch: 'jump', bath: 'brush', reach: 1.35, radius: 0.85, house: 1.45,
    names: { f: 'Зайка', m: 'Вуханчик' },
  },
  budgie: {
    name: 'Хвилястий папужка', many: 'папужок', icon: '🦜', blurb: 'Щебече, перелітає з жердинки на жердинку, гойдається. Несе яйця й висиджує пташенят.',
    speed: 2.0, price: 180, room: 1, climber: true, perch: 'fly', bird: true, bath: 'water', reach: 0.6, radius: 0.45, house: 1,
    names: { f: 'Кікі', m: 'Кеша' },
  },
}

/** птах? */
export const isBird = (sp: Species) => !!SPECIES[sp].bird

/** чи можна цим видам жити в одній клітці: лише однаковим */
export const sameKind = (a: Species, b: Species) => a === b

export const CAGE_H = 4.2
export const CAGE_D = 3.6
/** напівширина клітки за рівнем розширення */
export const CAGE_W = [6, 8.5, 11] as const
/** скільки «місць» у клітці: дорослий хом'як — 1, свинка — 1.5, малюк — половина */
export const CAPACITY = [2, 4, 6] as const
export const EXPAND_PRICE = [150, 300] as const
export const CAGE_PRICE = 250
export const MAX_CAGES = 4
export const MAX_PETS = 12
/** добудувати поверхи з драбинками */
export const TIER_PRICE = 120
/** відстань між столами в кімнаті */
export const SLOT_STEP = 30

/** висота поверхів багатоповерхової клітки */
export const TIER_Y = [0, 2.9, 5.6] as const
export const CAGE_H_TIERED = 7.7

export interface Dims { halfW: number; halfD: number; height: number }

export function cageDims(size: number, tiered = false): Dims {
  return { halfW: CAGE_W[Math.max(0, Math.min(2, size))], halfD: CAGE_D, height: tiered ? CAGE_H_TIERED : CAGE_H }
}

/** висота тканини гамака в провисанні: туди застрибує свинка і лежить у ньому */
export const HAMMOCK_REST_Y = 0.45
/** як далеко від краю дна висить настінна річ (сінниця) */
export const WALL_GAP = 0.35
/** півширини сінниці вздовж стінки */
export const WALL_HALF = 1.05

export interface Spot { x: number; z: number; lvl?: number; rot?: number }
export type Spots = Record<'food' | 'water' | 'house' | 'wheel' | 'hayrack' | 'litter' | 'tunnel' | 'chew' | 'bed' | 'hut' | 'hammock' | 'sand' | 'nest' | 'mirror', Spot>

/** місця обладнання прив'язані до стінок, тож у ширшій клітці воно розходиться */
export function spots(d: Dims): Spots {
  const W = d.halfW, D = d.halfD
  return {
    food: { x: -W + 1.6, z: D - 1.6 },
    water: { x: -W + 1.3, z: 0.1 },
    house: { x: W - 1.8, z: -D + 1.6 },
    wheel: { x: 0.2, z: -D + 1.0 },
    hayrack: { x: 0.2, z: -D + WALL_GAP },
    litter: { x: -W + 1.4, z: -D + 1.2 },
    tunnel: { x: W - 2.9, z: D - 1.5 },
    chew: { x: -2.0, z: -D + 0.7 },
    // нові меблі здебільшого ставляться самі туди, де вільно (див. layout)
    bed: { x: 2.6, z: D - 1.3 },
    hut: { x: -0.6, z: D - 1.4 },
    hammock: { x: -W + 2.4, z: -D + 1.6 },
    sand: { x: W - 2.2, z: 0.4 },
    // пташине: гніздо в кутку, дзеркальце — біля задньої стінки
    nest: { x: W - 1.6, z: -D + 1.4 },
    mirror: { x: -0.4, z: -D + 0.9 },
  }
}

/** кольори піддону й прутів */
export const CAGE_STYLES = [
  { name: 'Небесна', tray: 0x4dabf7, bars: 0xc7ced6 },
  { name: 'Рожева', tray: 0xf783ac, bars: 0xe9ecef },
  { name: "М'ятна", tray: 0x38d9a9, bars: 0xadb5bd },
  { name: 'Бузкова', tray: 0x9775fa, bars: 0xdee2e6 },
  { name: 'Сонячна', tray: 0xffa94d, bars: 0xced4da },
]

/** столи: стільниця, ніжки, форма */
export const TABLE_STYLES = [
  { name: 'Дубовий', top: 0xa9744f, legs: 0x7a4f32, metal: false },
  { name: 'Білий', top: 0xf1f3f5, legs: 0x868e96, metal: true },
  { name: 'Горіховий', top: 0x6f4a33, legs: 0x4a3122, metal: false },
  { name: 'Сосновий', top: 0xd9b382, legs: 0xb08960, metal: false },
]

/** вік дорослішання, ігрові секунди */
export const ADULT_AGE = 1500
export const PREGNANCY: Record<Species, { dur: number; litter: [number, number] }> = {
  hamster: { dur: 480, litter: [2, 4] },
  guinea: { dur: 720, litter: [1, 3] },
  chinchilla: { dur: 840, litter: [1, 2] },
  rabbit: { dur: 600, litter: [2, 4] },
  // у птахів «вагітність» — до кладки; litter — скільки яєць
  budgie: { dur: 360, litter: [3, 5] },
}
/** скільки секунд висиджувати яйце, поки вилупиться пташеня (лише поки гріють) */
export const EGG_WARM = 540
/** відпочинок мами після пологів, перш ніж знову можна */
export const REST_AFTER_BIRTH = 600

export const BABY_NAMES = {
  f: ['Ромашка', 'Ірис', 'Булочка', 'Кнопка', 'Вишенька', 'Зефірка', 'Плюшка', 'Ягідка', 'Сонечко', 'Пушинка', 'Квасолька', 'Лиска'],
  m: ['Горішок', 'Пиріжок', 'Бобик', 'Кекс', 'Сухарик', 'Тофі', 'Мармелад', 'Шкварчик', 'Фундук', 'Пряник', 'Кексик', 'Каштан'],
}
