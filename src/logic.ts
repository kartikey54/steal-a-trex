/**
 * Pure game rules: the walk grid, line of sight, guard paths, the vision test and scoring.
 * No engine imports, so `test/*.test.ts` can check them without a world.
 */

import { BLOCKS, MUSEUM, Rect, WALLS, YARD, rectContains, Vec2 } from './layout.js';

export const CELL = 0.5; // m per grid cell
const MIN_X = MUSEUM.x0 - 1;
const MIN_Z = MUSEUM.z0 - 1;
const MAX_X = MUSEUM.x1 + 1;
const MAX_Z = YARD.z1 + 1;
export const GRID_W = Math.ceil((MAX_X - MIN_X) / CELL);
export const GRID_H = Math.ceil((MAX_Z - MIN_Z) / CELL);

/** A blocked-cell grid. `sight` blocks line of sight, `walk` blocks guard paths (padded). */
export class FloorGrid {
  public readonly sight: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  public readonly walk: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  private readonly extra: Rect[] = [];

  constructor(solids: Rect[] = [...WALLS, ...BLOCKS]) {
    this.rebuild(solids);
  }

  public rebuild(solids: Rect[]): void {
    this.sight.fill(0);
    this.walk.fill(0);
    const all = [...solids, ...this.extra];
    for (let gz = 0; gz < GRID_H; gz++) {
      for (let gx = 0; gx < GRID_W; gx++) {
        const x = MIN_X + (gx + 0.5) * CELL;
        const z = MIN_Z + (gz + 0.5) * CELL;
        let s = 0;
        let w = 0;
        for (const r of all) {
          if (rectContains(r, x, z)) s = 1;
          if (rectContains(r, x, z, 0.45)) w = 1;
        }
        // Outside the museum and the yard is solid.
        const inside = rectContains(MUSEUM, x, z) || rectContains(YARD, x, z);
        if (!inside) { s = 1; w = 1; }
        this.sight[gz * GRID_W + gx] = s;
        this.walk[gz * GRID_W + gx] = w;
      }
    }
  }

  /** Adds a solid (the lockdown shutter) and rebuilds. */
  public addSolid(r: Rect): void {
    this.extra.push(r);
    this.rebuild([...WALLS, ...BLOCKS]);
  }

  public clearExtra(): void {
    if (this.extra.length === 0) return;
    this.extra.length = 0;
    this.rebuild([...WALLS, ...BLOCKS]);
  }

  public cellOf(x: number, z: number): [number, number] {
    return [Math.floor((x - MIN_X) / CELL), Math.floor((z - MIN_Z) / CELL)];
  }

  public centerOf(gx: number, gz: number): Vec2 {
    return { x: MIN_X + (gx + 0.5) * CELL, z: MIN_Z + (gz + 0.5) * CELL };
  }

  public inBounds(gx: number, gz: number): boolean {
    return gx >= 0 && gz >= 0 && gx < GRID_W && gz < GRID_H;
  }

  public blocksSight(x: number, z: number): boolean {
    const [gx, gz] = this.cellOf(x, z);
    if (!this.inBounds(gx, gz)) return true;
    return this.sight[gz * GRID_W + gx] === 1;
  }

  public walkable(gx: number, gz: number): boolean {
    return this.inBounds(gx, gz) && this.walk[gz * GRID_W + gx] === 0;
  }

  /** True when nothing solid lies between the two points (sampled every quarter cell). */
  public lineOfSight(a: Vec2, b: Vec2): boolean {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / (CELL * 0.25)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.blocksSight(a.x + dx * t, a.z + dz * t)) return false;
    }
    return true;
  }

  /** Furthest open point along a throw, stopping short of a wall. */
  public clampThrow(from: Vec2, to: Vec2): Vec2 {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / (CELL * 0.25)));
    let last = { ...from };
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = { x: from.x + dx * t, z: from.z + dz * t };
      if (this.blocksSight(p.x, p.z)) break;
      last = p;
    }
    // Step back a little so it does not sit in the wall.
    const back = Math.hypot(last.x - from.x, last.z - from.z);
    if (back > 0.4) {
      const k = (back - 0.35) / back;
      last = { x: from.x + (last.x - from.x) * k, z: from.z + (last.z - from.z) * k };
    }
    return last;
  }

  /** Nearest walkable cell to a point (guards target the thief even beside a wall). */
  private nearestWalkable(gx: number, gz: number): [number, number] | null {
    if (this.walkable(gx, gz)) return [gx, gz];
    for (let r = 1; r < 6; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (this.walkable(gx + dx, gz + dz)) return [gx + dx, gz + dz];
        }
      }
    }
    return null;
  }

  /**
   * Breadth-first path on the walk grid (8-way, no corner cutting), then string-pulled with
   * line-of-sight checks so guards walk straight lines. Returns waypoints after `from`.
   */
  public findPath(from: Vec2, to: Vec2): Vec2[] {
    const s0 = this.cellOf(from.x, from.z);
    const g0 = this.cellOf(to.x, to.z);
    const start = this.nearestWalkable(s0[0], s0[1]);
    const goal = this.nearestWalkable(g0[0], g0[1]);
    if (!start || !goal) return [];
    const startIdx = start[1] * GRID_W + start[0];
    const goalIdx = goal[1] * GRID_W + goal[0];
    const prev = new Int32Array(GRID_W * GRID_H).fill(-1);
    prev[startIdx] = startIdx;
    const queue = new Int32Array(GRID_W * GRID_H);
    let head = 0;
    let tail = 0;
    queue[tail++] = startIdx;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (head < tail) {
      const cur = queue[head++];
      if (cur === goalIdx) break;
      const cx = cur % GRID_W;
      const cz = (cur - cx) / GRID_W;
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!this.walkable(nx, nz)) continue;
        if (dx !== 0 && dz !== 0 && (!this.walkable(cx + dx, cz) || !this.walkable(cx, cz + dz))) continue;
        const ni = nz * GRID_W + nx;
        if (prev[ni] !== -1) continue;
        prev[ni] = cur;
        queue[tail++] = ni;
      }
    }
    if (prev[goalIdx] === -1) return [];
    const cells: number[] = [];
    for (let c = goalIdx; c !== startIdx; c = prev[c]) cells.push(c);
    cells.reverse();
    const points = cells.map((c) => {
      const gx = c % GRID_W;
      return this.centerOf(gx, (c - gx) / GRID_W);
    });
    if (points.length > 0) points[points.length - 1] = { ...to };
    return this.smooth(from, points);
  }

  private walkLine(a: Vec2, b: Vec2): boolean {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / (CELL * 0.25)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const [gx, gz] = this.cellOf(a.x + dx * t, a.z + dz * t);
      if (!this.walkable(gx, gz)) return false;
    }
    return true;
  }

  private smooth(from: Vec2, points: Vec2[]): Vec2[] {
    if (points.length <= 1) return points;
    const out: Vec2[] = [];
    let anchor = from;
    let i = 0;
    while (i < points.length) {
      let j = points.length - 1;
      while (j > i && !this.walkLine(anchor, points[j])) j--;
      out.push(points[j]);
      anchor = points[j];
      i = j + 1;
    }
    return out;
  }
}

/** Is the target inside a guard's flashlight cone (range and angle only, no walls)? */
export function inCone(guard: Vec2, facing: number, target: Vec2, range: number, halfAngle: number): boolean {
  const dx = target.x - guard.x;
  const dz = target.z - guard.z;
  const dist = Math.hypot(dx, dz);
  if (dist > range) return false;
  if (dist < 1e-3) return true;
  // facing is a yaw where 0 looks toward -z (screen-up) and positive turns toward +x.
  const fx = Math.sin(facing);
  const fz = -Math.cos(facing);
  const cos = (dx * fx + dz * fz) / dist;
  return cos >= Math.cos(halfAngle);
}

/** Yaw (same convention as `inCone`) that looks from a to b. */
export function yawTo(a: Vec2, b: Vec2): number {
  return Math.atan2(b.x - a.x, -(b.z - a.z));
}

/** Shortest signed angle from a to b. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Suspicion gained per second: faster the closer the thief stands to the lamp. */
export function suspicionRate(dist: number, range: number, far: number, near: number): number {
  const t = Math.min(1, Math.max(0, dist / range));
  return near + (far - near) * t;
}

export interface RunStats {
  bonesValue: number;  // $ of banked bones
  timeLeft: number;    // s before dawn at the getaway
  busts: number;
  chases: number;
  escaped: boolean;
}

export interface ScoreConfig { ghostBonus: number; timeBonusPerSecond: number; bustPenalty: number }

export function scoreRun(stats: RunStats, cfg: ScoreConfig): { total: number; ghost: boolean; grade: string } {
  const ghost = stats.escaped && stats.chases === 0 && stats.busts === 0;
  let total = stats.bonesValue;
  if (stats.escaped) total += Math.round(stats.timeLeft) * cfg.timeBonusPerSecond;
  if (ghost) total += cfg.ghostBonus;
  total -= stats.busts * cfg.bustPenalty;
  total = Math.max(0, total);
  let grade = 'D';
  if (!stats.escaped) grade = stats.bonesValue > 0 ? 'D' : 'F';
  else if (ghost && stats.timeLeft > 150) grade = 'S';
  else if (stats.busts === 0 && stats.timeLeft > 90) grade = 'A';
  else if (stats.busts <= 1) grade = 'B';
  else grade = 'C';
  return { total, ghost, grade };
}

export function formatMoney(n: number): string {
  return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

/** The museum clock reads 12:00 AM at the start and 6:00 AM at dawn. */
export function museumClock(elapsed: number, nightLength: number): string {
  const minutes = Math.floor((Math.min(elapsed, nightLength) / nightLength) * 360);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h === 0 ? 12 : h}:${m.toString().padStart(2, '0')} AM`;
}
