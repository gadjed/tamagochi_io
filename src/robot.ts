// Робот-пилосос їздить, як справжній: прямо, поки не вперся; вперся — відскакує під випадковим кутом;
// часом крутиться спіраллю на місці або трохи збивається з курсу. Шляху до какулі він не знає:
// що наїхав, те й прибрав. Котики поруч від нього тікають.
import { ROBOT_SPEED } from './cats'

/** стан руху робота: heading — курс, dx = sin(heading), dz = cos(heading) */
export interface RobotDrive {
  x: number
  z: number
  heading: number
  /** спіраль: скільки ще крутитися (с) і з якою швидкістю (рад/с); null — їде прямо */
  spin: { left: number; rate: number } | null
  /** скільки ще їхати прямо до наступної зміни курсу (с) */
  straight: number
}

/** крок руху, м: дрібний, щоб робот не проскочив тонку перешкоду */
export const ROBOT_STEP = 0.1
/** відстань, з якої котик помічає робота і тікає, м */
export const ROBOT_SCARE = 1.6
/** скільки какулі під роботом «з’їдається»: від центра, м */
export const ROBOT_REACH = 0.5

type Rnd = () => number

/** новий робот: випадковий курс, поїде прямо */
export function startRobot(x: number, z: number, rnd: Rnd = Math.random): RobotDrive {
  return { x, z, heading: rnd() * Math.PI * 2, spin: null, straight: 15 + rnd() * 25 }
}

/** один крок руху за dt секунд; free(x, z) — чи можна туди заїхати */
export function driveRobot(r: RobotDrive, dt: number, free: (x: number, z: number) => boolean, rnd: Rnd = Math.random): RobotDrive {
  const next: RobotDrive = { ...r }
  // курс: прямо, спіраль або невеликий збіг із курсу
  if (next.spin) {
    next.heading += next.spin.rate * dt
    const left = next.spin.left - dt
    next.spin = left > 0 ? { left, rate: next.spin.rate } : null
  } else {
    next.straight -= dt
    if (next.straight <= 0) {
      if (rnd() < 0.25) next.spin = { left: 6 + rnd() * 4, rate: (rnd() < 0.5 ? -1 : 1) * (0.9 + rnd() * 0.3) }
      else next.heading += (rnd() - 0.5) * 0.6
      next.straight = 15 + rnd() * 25
    }
  }
  // рух дрібними кроками; вперся — відскок під кутом 80–170° у випадковий бік
  let dist = ROBOT_SPEED * dt
  while (dist > 1e-9) {
    const s = Math.min(ROBOT_STEP, dist)
    dist -= s
    const nx = next.x + Math.sin(next.heading) * s
    const nz = next.z + Math.cos(next.heading) * s
    if (free(nx, nz)) {
      next.x = nx
      next.z = nz
      continue
    }
    next.heading += (rnd() < 0.5 ? -1 : 1) * Math.PI * (0.45 + rnd() * 0.5)
    next.spin = null
    next.straight = 15 + rnd() * 25
    break
  }
  return next
}

/** індекс какулі на підлозі під роботом або -1; на лотку й меблях робот не прибирає — те чистять совком */
export function poopUnder(poops: { x: number; z: number; y?: number }[], x: number, z: number): number {
  return poops.findIndex((p) => (p.y ?? 0) <= 0.15 && Math.hypot(p.x - x, p.z - z) < ROBOT_REACH)
}
