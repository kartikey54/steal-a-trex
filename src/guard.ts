/**
 * A night guard: walks a beat, sweeps a flashlight, grows suspicious, investigates noises and
 * chickens, chases, searches, then returns to the beat. Moves on the museum grid (no physics),
 * so it never pushes the player and never clips a wall.
 */

import * as ENGINE from '@gnsx/genesys.js';
import * as THREE from 'three';

import { GuardRig, buildGuard, coneMesh, iconTexture, spriteOf } from './art.js';
import { GUARD, PALETTE } from './const.js';
import { GuardSpec, Vec2 } from './layout.js';
import { FloorGrid, angleDelta, inCone, suspicionRate, yawTo } from './logic.js';

export enum GuardState { Patrol, Investigate, Chase, Search, Return }

const CONE_RAYS = 25;

const ICON_Q = iconTexture('?', '#ffc94a', '#1b1b2a');
const ICON_X = iconTexture('!', '#ff3b3b', '#ffffff');
const ICON_Z = iconTexture('…', '#7d95ff', '#ffffff');

export interface SenseInput {
  thief: Vec2;
  hidden: boolean;        // posing on a plinth
  noiseRadius: number;    // how far the thief can be heard right now
  lockdown: boolean;      // final alarm: always chase
}

export class Guard {
  public readonly spec: GuardSpec;
  public readonly node: ENGINE.SceneNode;
  public state = GuardState.Patrol;
  public suspicion = 0;
  public pos: Vec2;
  public yaw = 0;
  private rig: GuardRig;
  private cone: THREE.Mesh;
  private coneMat: THREE.MeshBasicMaterial;
  private spot: THREE.SpotLight;
  private icon: THREE.Sprite;
  private meter: THREE.Mesh;
  private routeIdx = 1;
  private routeDir = 1;
  private waitT = 0;
  private path: Vec2[] = [];
  private repathT = 0;
  private stateT = 0;
  private lastSeen: Vec2 | null = null;
  private sinceSeen = 0;
  private walkT = 0;
  private lookBase = 0;
  private iconT = 0;
  private distractT = 0;
  private coneT = 0;
  private coneGeo: THREE.BufferGeometry;
  public onSpotted: (() => void) | null = null;
  public onSuspicious: (() => void) | null = null;

  constructor(spec: GuardSpec, world: ENGINE.World, tint: number) {
    this.spec = spec;
    this.pos = { ...spec.route[0] };
    this.node = ENGINE.SceneNode.create({ name: `Guard ${spec.name}` });
    world.add(this.node);
    this.rig = buildGuard(tint);
    this.node.add(this.rig.root);
    this.cone = coneMesh(GUARD.visionRange, GUARD.visionHalfAngle, 0xfff2b0, 0.16);
    this.coneMat = this.cone.material as THREE.MeshBasicMaterial;
    // The drawn cone is rebuilt from rays so it stops at walls, matching what the guard can see.
    this.coneGeo = new THREE.BufferGeometry();
    this.coneGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((CONE_RAYS + 1) * 3), 3));
    const idx: number[] = [];
    for (let i = 1; i < CONE_RAYS; i++) idx.push(0, i + 1, i);
    this.coneGeo.setIndex(idx);
    this.cone.geometry = this.coneGeo;
    this.node.add(this.cone);
    this.spot = new THREE.SpotLight(0xfff0c0, 40, GUARD.visionRange + 2, GUARD.visionHalfAngle * 1.05, 0.45, 1.6);
    this.spot.position.set(0.45, 1.3, -0.4);
    this.spot.target.position.set(0, 0, -GUARD.visionRange * 0.75);
    this.node.add(this.spot);
    this.node.add(this.spot.target);
    this.icon = spriteOf(ICON_Q, 1.1);
    this.icon.position.set(0, 3.0, 0);
    this.icon.visible = false;
    this.node.add(this.icon);
    const ringGeo = new THREE.RingGeometry(0.75, 0.95, 32, 1, 0, Math.PI * 2);
    ringGeo.rotateX(-Math.PI / 2);
    this.meter = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, opacity: 0.8, depthWrite: false }));
    this.meter.position.y = 0.06;
    this.node.add(this.meter);
    this.reset();
  }

  /** Back to the beat. `startAt` picks the waypoint the guard starts from, so nights can differ. */
  public reset(startAt = 0): void {
    const n = this.spec.route.length;
    const k = ((startAt % n) + n) % n;
    this.state = GuardState.Patrol;
    this.suspicion = 0;
    this.pos = { ...this.spec.route[k] };
    if (this.spec.pingPong && k === n - 1) { this.routeIdx = k - 1; this.routeDir = -1; }
    else { this.routeIdx = (k + 1) % n; this.routeDir = 1; }
    this.waitT = 0;
    this.path = [];
    this.lastSeen = null;
    this.distractT = 0;
    this.yaw = yawTo(this.pos, this.spec.route[this.routeIdx]);
    this.place();
  }

  public setVisible(v: boolean): void {
    this.node.visible = v;
  }

  private place(): void {
    this.node.position.set(this.pos.x, 0, this.pos.z);
    // Our yaw convention: 0 looks toward -z. three's rotation.y = -yaw makes -z turn toward +x for positive yaw.
    this.node.rotation.set(0, -this.yaw, 0);
  }

  /** Hear a chicken (or the laser alarm) at a point. */
  public hear(at: Vec2, grid: FloorGrid, radius: number, evenChasing = false): boolean {
    if (this.state === GuardState.Chase && !evenChasing) return false;
    if (evenChasing) this.distractT = GUARD.investigateTime + 1.5;
    if (Math.hypot(at.x - this.pos.x, at.z - this.pos.z) > radius) return false;
    this.state = GuardState.Investigate;
    this.stateT = 0;
    this.lastSeen = { ...at };
    this.path = grid.findPath(this.pos, at);
    this.showIcon(ICON_Q);
    return true;
  }

  /** Called on a bust or at lockdown end so the guard goes back to work. */
  public calmDown(grid: FloorGrid): void {
    this.suspicion = 0;
    this.goReturn(grid);
  }

  public startLockdownChase(): void {
    this.state = GuardState.Chase;
    this.suspicion = 1;
    this.sinceSeen = 0;
    this.repathT = 0;
    this.showIcon(ICON_X);
  }

  private showIcon(t: THREE.Texture): void {
    (this.icon.material as THREE.SpriteMaterial).map = t;
    (this.icon.material as THREE.SpriteMaterial).needsUpdate = true;
    this.icon.visible = true;
    this.iconT = 0;
  }

  private goReturn(grid: FloorGrid): void {
    this.state = GuardState.Return;
    // Head back to the nearest waypoint on the beat.
    let best = 0;
    let bestD = Infinity;
    this.spec.route.forEach((p, i) => {
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (d < bestD) { bestD = d; best = i; }
    });
    this.routeIdx = best;
    this.path = grid.findPath(this.pos, this.spec.route[best]);
    this.icon.visible = false;
  }

  /** Can this guard see the thief right now (cone + walls + not hidden)? */
  public sees(s: SenseInput, grid: FloorGrid): boolean {
    if (s.hidden && this.state !== GuardState.Chase) return false;
    const d = Math.hypot(s.thief.x - this.pos.x, s.thief.z - this.pos.z);
    const close = d < GUARD.nearSenseRadius;
    const range = this.state === GuardState.Chase ? GUARD.visionRange * 1.4 : GUARD.visionRange;
    const half = this.state === GuardState.Chase ? GUARD.visionHalfAngle * 2.2 : GUARD.visionHalfAngle;
    if (!close && !inCone(this.pos, this.yaw, s.thief, range, half)) return false;
    return grid.lineOfSight({ x: this.pos.x, z: this.pos.z }, s.thief);
  }

  public tick(dt: number, s: SenseInput, grid: FloorGrid, timeMul: number): void {
    this.stateT += dt;
    this.iconT += dt;
    const seen = this.sees(s, grid);
    const d = Math.hypot(s.thief.x - this.pos.x, s.thief.z - this.pos.z);

    // ---------------------------------------------------- Perception
    this.distractT = Math.max(0, this.distractT - dt);
    if (s.lockdown && this.state !== GuardState.Chase && this.distractT <= 0 && !s.hidden) this.startLockdownChase();
    if (this.state !== GuardState.Chase) {
      const heard = !s.hidden && s.noiseRadius > 0 && d < s.noiseRadius && grid.lineOfSight(this.pos, s.thief);
      if (seen) {
        const before = this.suspicion;
        this.suspicion = Math.min(1, this.suspicion + suspicionRate(d, GUARD.visionRange, GUARD.suspicionFar, GUARD.suspicionNear) * dt);
        if (before < 0.05 && this.suspicion >= 0.05) {
          this.onSuspicious?.();
          this.showIcon(ICON_Q);
        }
        // Turn toward what caught the eye.
        this.lookBase = yawTo(this.pos, s.thief);
        if (this.state === GuardState.Patrol || this.state === GuardState.Return) {
          this.turnToward(this.lookBase, dt * 0.5);
        }
      } else if (heard && this.state !== GuardState.Investigate) {
        this.hear(s.thief, grid, s.noiseRadius + 1);
      } else {
        this.suspicion = Math.max(0, this.suspicion - GUARD.suspicionDecay * dt);
      }
      if (this.suspicion >= 1) {
        this.state = GuardState.Chase;
        this.sinceSeen = 0;
        this.repathT = 0;
        this.showIcon(ICON_X);
        this.onSpotted?.();
      }
    }

    // ---------------------------------------------------- Behaviour
    switch (this.state) {
      case GuardState.Patrol: {
        if (this.waitT > 0) {
          this.waitT -= dt;
          // Sweep the torch while waiting at a corner.
          this.yaw = this.lookBase + Math.sin(this.stateT * 2.2) * 0.6;
          break;
        }
        const target = this.spec.route[this.routeIdx];
        if (this.moveTo(target, GUARD.patrolSpeed * timeMul, dt)) {
          this.advanceRoute();
          this.waitT = GUARD.pauseAtWaypoint;
          this.lookBase = this.yaw;
        }
        break;
      }
      case GuardState.Return: {
        if (this.followPath(GUARD.patrolSpeed * 1.2 * timeMul, dt)) {
          this.state = GuardState.Patrol;
          this.advanceRoute();
        }
        break;
      }
      case GuardState.Investigate: {
        const arrived = this.followPath(GUARD.investigateSpeed * timeMul, dt);
        if (arrived) {
          if (this.stateT > 0 && this.path.length === 0) {
            this.state = GuardState.Search;
            this.stateT = 0;
            this.lookBase = this.yaw;
          }
        }
        break;
      }
      case GuardState.Search: {
        this.yaw = this.lookBase + Math.sin(this.stateT * 2.6) * 1.2;
        if (this.stateT > GUARD.searchTime) this.calmDown(grid);
        break;
      }
      case GuardState.Chase: {
        if (seen || (s.lockdown && !s.hidden)) {
          // In a lockdown the cameras tell every guard where the thief is (statues fool cameras too).
          this.lastSeen = { ...s.thief };
          this.sinceSeen = 0;
        } else {
          this.sinceSeen += dt;
        }
        this.repathT -= dt;
        if (this.repathT <= 0 && this.lastSeen) {
          this.path = seen && grid.lineOfSight(this.pos, s.thief) ? [{ ...s.thief }] : grid.findPath(this.pos, this.lastSeen);
          this.repathT = seen ? 0.1 : 0.5;
        }
        const speed = (s.lockdown ? GUARD.alarmChaseSpeed : GUARD.chaseSpeed) * timeMul;
        const arrived = this.followPath(speed, dt);
        if ((!s.lockdown && (this.sinceSeen > GUARD.loseSightTime || (arrived && !seen))) || (s.lockdown && s.hidden && arrived && !seen)) {
          if (s.lockdown) this.distractT = GUARD.searchTime;
          this.state = GuardState.Search;
          this.stateT = 0;
          this.suspicion = 0.6;
          this.lookBase = this.yaw;
          this.showIcon(ICON_Z);
        }
        break;
      }
    }

    this.coneT -= dt;
    if (this.coneT <= 0) {
      this.coneT = 0.06;
      this.updateCone(grid);
    }
    this.animate(dt);
    this.place();
  }

  private advanceRoute(): void {
    const n = this.spec.route.length;
    if (this.spec.pingPong) {
      if (this.routeIdx + this.routeDir >= n || this.routeIdx + this.routeDir < 0) this.routeDir *= -1;
      this.routeIdx += this.routeDir;
    } else {
      this.routeIdx = (this.routeIdx + 1) % n;
    }
  }

  private turnToward(target: number, dt: number): void {
    const delta = angleDelta(this.yaw, target);
    const step = GUARD.turnRate * dt;
    this.yaw += Math.abs(delta) < step ? delta : Math.sign(delta) * step;
  }

  /** Walk straight toward a point. Returns true on arrival. */
  private moveTo(target: Vec2, speed: number, dt: number): boolean {
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) return true;
    this.turnToward(yawTo(this.pos, target), dt);
    const step = Math.min(dist, speed * dt);
    this.pos.x += (dx / dist) * step;
    this.pos.z += (dz / dist) * step;
    this.walkT += step;
    return dist - step < 0.08;
  }

  private followPath(speed: number, dt: number): boolean {
    if (this.path.length === 0) return true;
    if (this.moveTo(this.path[0], speed, dt)) this.path.shift();
    return this.path.length === 0;
  }

  /** Rebuild the drawn flashlight fan so each ray stops at the first wall or exhibit. */
  private updateCone(grid: FloorGrid): void {
    const pos = this.coneGeo.getAttribute('position') as THREE.BufferAttribute;
    const range = this.state === GuardState.Chase ? GUARD.visionRange * 1.4 : GUARD.visionRange;
    const half = this.state === GuardState.Chase ? GUARD.visionHalfAngle * 1.6 : GUARD.visionHalfAngle;
    pos.setXYZ(0, 0, 0, 0);
    for (let i = 0; i < CONE_RAYS; i++) {
      const a = -half + (2 * half * i) / (CONE_RAYS - 1);
      const wx = Math.sin(this.yaw + a);
      const wz = -Math.cos(this.yaw + a);
      let d = 0.3;
      while (d < range && !grid.blocksSight(this.pos.x + wx * d, this.pos.z + wz * d)) d += 0.25;
      d = Math.min(d, range);
      pos.setXYZ(i + 1, Math.sin(a) * d, 0, -Math.cos(a) * d);
    }
    pos.needsUpdate = true;
    this.coneGeo.computeBoundingSphere();
  }

  private animate(dt: number): void {
    const swing = Math.sin(this.walkT * 3.2);
    const moving = this.state !== GuardState.Search && this.waitT <= 0;
    const amp = moving ? (this.state === GuardState.Chase ? 0.8 : 0.45) : 0;
    this.rig.legL.rotation.x = swing * amp;
    this.rig.legR.rotation.x = -swing * amp;
    this.rig.armL.rotation.x = -swing * amp * 0.8;
    this.rig.body.position.y = moving ? Math.abs(Math.cos(this.walkT * 3.2)) * 0.06 : 0;
    // Cone colour: calm gold, suspicious amber, chasing red.
    const c = this.state === GuardState.Chase ? PALETTE.alarm : this.suspicion > 0.05 ? 0xffa53a : 0xfff2b0;
    this.coneMat.color.setHex(c);
    this.coneMat.opacity = this.state === GuardState.Chase ? 0.26 : 0.14 + this.suspicion * 0.14;
    this.spot.color.setHex(this.state === GuardState.Chase ? 0xff8080 : 0xfff0c0);
    // Suspicion meter around the feet.
    this.meter.visible = this.suspicion > 0.02 && this.state !== GuardState.Chase;
    this.meter.scale.setScalar(0.6 + this.suspicion * 0.6);
    (this.meter.material as THREE.MeshBasicMaterial).color.setHex(this.suspicion > 0.6 ? PALETTE.alarm : PALETTE.gold);
    // Icon bob; it fades after a while unless chasing.
    this.icon.position.y = 3.0 + Math.sin(this.iconT * 6) * 0.08;
    const s = Math.min(1, this.iconT * 6);
    this.icon.scale.setScalar(1.1 * (0.6 + 0.4 * s));
    if (this.state === GuardState.Patrol && this.iconT > 1.6 && this.suspicion < 0.05) this.icon.visible = false;
  }
}
