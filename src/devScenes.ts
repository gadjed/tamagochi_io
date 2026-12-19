import * as THREE from 'three'
// Лише для розробки: готові ситуації, щоб швидко перевіряти гру й робити скріншоти
//   /?quick=hamster&seed=3       — одна тваринка (hamster, guinea, chinchilla, rabbit)
//   /?quick=demo                 — чотири клітки з усіма видами, пари, вагітна свинка, малюк
//   /?quick=demo&force=spar      — одразу спаринг (або mate, cuddle)
//   /?quick=demo&cam=room        — огляд квартири згори
//   /?quick=demo&cam=N           — клітка №N (1…4)
//   /?quick=demo&roam=1          — кролик і хом'як на вигулі, поруч котик
//   /?quick=demo&open=traits     — одразу відкрите вікно (traits, shop)
import { ADULT_AGE, SPECIES, type Species } from './config'
import type { Game } from './main'
import { seeded } from './look'
import { relKey, type Meeting } from './social'
import { makeCage, makePet, newGame, type Save } from './state'

export function devSave(q: URLSearchParams): { s: Save; after?: (g: Game) => void } {
  const rnd = seeded(Number(q.get('seed') ?? 1))
  const kind = q.get('quick')
  if (kind !== 'demo') {
    const sp = (kind && kind in SPECIES ? kind : 'hamster') as Species
    const s = newGame(sp, 'Тест', rnd)
    s.pets[0].stats.trust = 70
    s.cages[0].owned = (SPECIES[sp].bird ? ['nest', 'swing', 'mirror', 'bottle'] : ['house', 'wheel', 'bottle'].filter((id) => id !== 'wheel' || SPECIES[sp].climber)) as Save['cages'][0]['owned']
    // ?roam — тваринка (і ще одна, того ж виду) одразу на вигулі; камера — на вітальню
    if (!q.has('roam')) return { s }
    s.pets.push(makePet(s, sp, 'Друга', rnd, { sex: 'm', cage: s.cages[0].id }))
    for (const p of s.pets) { p.roam = true; p.stats.trust = 70 }
    return {
      s,
      after: (g) => {
        g.world.controls.target.set(22, 2, 22)
        g.world.camera.position.set(22, 22, 44)
        g.world.flyTo(22, 22)
      },
    }
  }
  const s = newGame('hamster', 'Буся', rnd, undefined, 'f')
  s.coins = 900
  if (q.has('creative')) s.settings = { free: true }
  const a = s.cages[0]
  a.size = 1
  a.tiers = 1
  const b = makeCage(s, 1, 2, 1, 0)
  b.size = 1
  const c = makeCage(s, 2, 3, 2, 1)
  c.size = 1
  const d = makeCage(s, 3, 1, 3, 0)
  d.size = 1
  s.cages.push(b, c, d)
  const busya = s.pets[0]
  const bublyk = makePet(s, 'hamster', 'Бублик', rnd, { sex: 'm', cage: a.id })
  const zlyuka = makePet(s, 'hamster', 'Злюка', rnd, { sex: 'm', cage: a.id })
  const burchun = makePet(s, 'hamster', 'Бурчун', rnd, { sex: 'm', cage: a.id })
  const pampushka = makePet(s, 'guinea', 'Пампушка', rnd, { sex: 'f', cage: b.id })
  const kokos = makePet(s, 'guinea', 'Кокос', rnd, { sex: 'm', cage: b.id })
  const baby = makePet(s, 'guinea', 'Ірис', rnd, { sex: 'f', cage: b.id, age: ADULT_AGE * 0.15 })
  baby.parents = [pampushka.id, kokos.id]
  const snizhka = makePet(s, 'chinchilla', 'Сніжка', rnd, { sex: 'f', cage: c.id })
  const popel = makePet(s, 'chinchilla', 'Попелюх', rnd, { sex: 'm', cage: c.id })
  const zayka = makePet(s, 'rabbit', 'Зайка', rnd, { sex: 'f', cage: d.id })
  const vukh = makePet(s, 'rabbit', 'Вуханчик', rnd, { sex: 'm', cage: d.id })
  s.pets.push(bublyk, zlyuka, burchun, pampushka, kokos, baby, snizhka, popel, zayka, vukh)
  for (const p of s.pets) {
    p.stats.trust = 70
    p.stats.satiety = 80
    p.stats.hydration = 85
    p.stats.energy = 90
  }
  s.relations[relKey(busya.id, bublyk.id)] = 80
  s.relations[relKey(pampushka.id, kokos.id)] = 70
  s.relations[relKey(zlyuka.id, burchun.id)] = -70
  s.relations[relKey(snizhka.id, popel.id)] = 50
  // вагітність майже завершена: пологи за кілька секунд
  pampushka.pregnancy = { t: 720, dur: 720, father: kokos.id }
  a.owned = ['house', 'bottle', 'wheel', 'ball']
  b.owned = ['house', 'hayrack', 'tunnel']
  c.owned = ['house', 'bottle', 'wheel']
  d.owned = ['house', 'hayrack', 'ball']
  const force = q.get('force') as Meeting | null
  const cam = q.get('cam')
  const open = q.get('open') as 'traits' | 'shop' | 'settings' | null
  const roam = q.has('roam')
  if (roam) {
    zayka.roam = true
    bublyk.roam = true
  }
  const ptr = q.get('ptr')
  const yaw = Number(q.get('yaw') ?? 0)
  return {
    s,
    after: (g) => {
      if (yaw) {
        // оглянутися: повертаємо камеру довкола цілі
        const c = g.world.camera.position, tg = g.world.controls.target
        const d = c.clone().sub(tg).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        c.copy(tg).add(d)
      }
      if (ptr) {
        // курсор у точці екрана (для скріншотів руки)
        const [px, py] = ptr.split(',').map(Number)
        const fire = () => document.querySelector('canvas')!.dispatchEvent(new PointerEvent('pointermove', { clientX: px, clientY: py, bubbles: true }))
        setInterval(fire, 100)
      }
      if (q.has('gnaw')) for (const id of [busya.id, bublyk.id]) g.pets.get(id)!.brain.force('gnaw')
      const perchAt = q.get('perch')
      const cat = g.cats()[0]
      if (perchAt !== null && cat) {
        // котик нагорі: на дивані, ліжку, столі…
        const apt = g.world.apartment
        const p = apt.allPerches()[Number(perchAt)]
        cat.perch = p
        cat.x = (p.area.minX + p.area.maxX) / 2
        cat.z = (p.area.minZ + p.area.maxZ) / 2
        cat.y = p.y
        cat.decide()
        g.world.controls.target.set(cat.x, 0.8, cat.z - 4)
        g.world.camera.position.set(cat.x + 6, 10, cat.z + 12)
        g.world.flyTo(cat.x, cat.z - 4)
      }
      if (roam) {
        g.pets.get(zayka.id)!.brain.x = 74
        g.pets.get(zayka.id)!.brain.z = 12
        g.pets.get(bublyk.id)!.brain.x = 80
        g.pets.get(bublyk.id)!.brain.z = 11
        cat.x = 77
        cat.z = 16
        cat.playCd = 0
        cat.decide()
        s.selected = zayka.id
        g.world.controls.target.set(77, 0.8, 8)
        g.world.camera.position.set(77, 12, 26)
        g.world.flyTo(77, 8)
      }
      if (open) {
        g.ui.focusCage = s.cages[0].id
        g.ui.open(open)
      }
      if (cam === 'room') {
        // огляд усієї квартири згори
        g.world.controls.maxDistance = 200
        g.world.controls.maxPolarAngle = 1.5
        g.world.controls.target.set(45, -9, 22)
        g.world.camera.position.set(45, 95, 60)
        g.world.flyTo(45, 22)
      } else if (cam) {
        const x = (Number(cam) - 1) * 30
        g.world.controls.target.x = x
        g.world.camera.position.x = x
      }
      if (force) {
        const [x, y] = force === 'spar' ? [zlyuka.id, burchun.id] : [busya.id, bublyk.id]
        const cage = g.pets.get(x)!.ce
        g.world.controls.target.x = cage.view.centerX
        g.world.camera.position.x = cage.view.centerX
        g.forceMeet(x, y, force)
      }
    },
  }
}
