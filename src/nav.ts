// Пошук шляху по сітці квартири (A*): котик обходить меблі й стіни, а не впирається в них
import type { Place } from './brain'
import { inRect } from './brain'

export class NavGrid {
  readonly cell: number
  private nx: number
  private nz: number
  private x0: number
  private z0: number
  private blocked: Uint8Array
  private obsRef: unknown = null

  constructor(private pl: Place, private rad: number, cell = 0.8) {
    this.cell = cell
    const L = pl.levels[0]
    this.x0 = L.minX
    this.z0 = L.minZ
    this.nx = Math.ceil((L.maxX - L.minX) / cell)
    this.nz = Math.ceil((L.maxZ - L.minZ) / cell)
    this.blocked = new Uint8Array(this.nx * this.nz)
    this.build()
  }

  /** перебудувати, якщо змінилися перешкоди (нові столи з клітками) */
  private fresh() {
    if (this.obsRef !== this.pl.eq.obstacles) this.build()
  }

  private build() {
    this.obsRef = this.pl.eq.obstacles
    const L = this.pl.levels[0], r = this.rad
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < this.nx; ix++) {
        const x = this.cx(ix), z = this.cz(iz)
        let b = x < L.minX + r || x > L.maxX - r || z < L.minZ + r || z > L.maxZ - r
        if (!b) b = this.pl.boxes.some((w) => inRect(w, x, z, r))
        // предмет на столі чи дивані підлогу під ним не загороджує
        if (!b) b = this.pl.eq.obstacles.some((o) => !o.lvl && Math.hypot(o.x - x, o.z - z) < o.r + r)
        this.blocked[iz * this.nx + ix] = b ? 1 : 0
      }
    }
  }

  private cx(ix: number) { return this.x0 + (ix + 0.5) * this.cell }
  private cz(iz: number) { return this.z0 + (iz + 0.5) * this.cell }
  private ix(x: number) { return Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / this.cell))) }
  private iz(z: number) { return Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.z0) / this.cell))) }

  free(x: number, z: number) {
    this.fresh()
    return !this.blocked[this.iz(z) * this.nx + this.ix(x)]
  }

  /** найближча вільна клітинка (пошук ушир) */
  private nearest(i: number) {
    if (!this.blocked[i]) return i
    const seen = new Uint8Array(this.blocked.length)
    const q = [i]
    seen[i] = 1
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % this.nx, z = (c - x) / this.nx
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Z = z + dz
        if (X < 0 || Z < 0 || X >= this.nx || Z >= this.nz) continue
        const n = Z * this.nx + X
        if (seen[n]) continue
        if (!this.blocked[n]) return n
        seen[n] = 1
        q.push(n)
      }
    }
    return i
  }

  /** чи пряма між точками не перетинає перешкод */
  lineFree(ax: number, az: number, bx: number, bz: number) {
    const d = Math.hypot(bx - ax, bz - az)
    const n = Math.ceil(d / (this.cell * 0.4))
    for (let k = 1; k <= n; k++) {
      const t = k / n
      if (!this.free(ax + (bx - ax) * t, az + (bz - az) * t)) return false
    }
    return true
  }

  /** шлях точками-поворотами; остання точка — ціль (або найближче вільне місце біля неї) */
  path(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] {
    this.fresh()
    const start = this.nearest(this.iz(az) * this.nx + this.ix(ax))
    const goal = this.nearest(this.iz(bz) * this.nx + this.ix(bx))
    const goalFree = !this.blocked[this.iz(bz) * this.nx + this.ix(bx)]
    const end = goalFree ? { x: bx, z: bz } : { x: this.cx(goal % this.nx), z: this.cz(Math.floor(goal / this.nx)) }
    if (this.free(ax, az) && this.lineFree(ax, az, end.x, end.z)) return [end]

    const N = this.blocked.length
    const g = new Float32Array(N).fill(Infinity)
    const from = new Int32Array(N).fill(-1)
    const closed = new Uint8Array(N)
    const gx = goal % this.nx, gz = Math.floor(goal / this.nx)
    const hcost = (i: number) => {
      const x = i % this.nx, z = (i - x) / this.nx
      const dx = Math.abs(x - gx), dz = Math.abs(z - gz)
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz)
    }
    // проста двійкова купа
    const heap: number[] = [], fval: number[] = []
    const push = (i: number, f: number) => {
      heap.push(i); fval.push(f)
      let c = heap.length - 1
      while (c > 0) {
        const p = (c - 1) >> 1
        if (fval[p] <= fval[c]) break
        ;[heap[p], heap[c]] = [heap[c], heap[p]]
        ;[fval[p], fval[c]] = [fval[c], fval[p]]
        c = p
      }
    }
    const pop = () => {
      const top = heap[0]
      const li = heap.pop()!, lf = fval.pop()!
      if (heap.length) {
        heap[0] = li; fval[0] = lf
        let c = 0
        for (;;) {
          const l = c * 2 + 1, r = l + 1
          let m = c
          if (l < heap.length && fval[l] < fval[m]) m = l
          if (r < heap.length && fval[r] < fval[m]) m = r
          if (m === c) break
          ;[heap[m], heap[c]] = [heap[c], heap[m]]
          ;[fval[m], fval[c]] = [fval[c], fval[m]]
          c = m
        }
      }
      return top
    }
    g[start] = 0
    push(start, hcost(start))
    let found = false
    while (heap.length) {
      const c = pop()
      if (closed[c]) continue
      if (c === goal) { found = true; break }
      closed[c] = 1
      const x = c % this.nx, z = (c - x) / this.nx
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue
        const X = x + dx, Z = z + dz
        if (X < 0 || Z < 0 || X >= this.nx || Z >= this.nz) continue
        const n = Z * this.nx + X
        if (this.blocked[n] || closed[n]) continue
        // по діагоналі — лише якщо не зрізаємо кут
        if (dx && dz && (this.blocked[z * this.nx + X] || this.blocked[Z * this.nx + x])) continue
        const ng = g[c] + (dx && dz ? 1.414 : 1)
        if (ng < g[n]) {
          g[n] = ng
          from[n] = c
          push(n, ng + hcost(n))
        }
      }
    }
    if (!found) return [end]
    const cells: { x: number; z: number }[] = []
    for (let c = goal; c !== -1 && c !== start; c = from[c]) cells.push({ x: this.cx(c % this.nx), z: this.cz(Math.floor(c / this.nx)) })
    cells.reverse()
    cells[cells.length - 1] = end
    // спрямлюємо: від поточної точки — до найдальшої видимої
    const out: { x: number; z: number }[] = []
    let px = ax, pz = az, i = 0
    while (i < cells.length) {
      let j = cells.length - 1
      while (j > i && !this.lineFree(px, pz, cells[j].x, cells[j].z)) j--
      out.push(cells[j])
      px = cells[j].x
      pz = cells[j].z
      i = j + 1
    }
    return out
  }
}
