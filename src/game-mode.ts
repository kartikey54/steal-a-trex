/**
 * Steal a T-Rex: the heist GameMode. Owns the run state machine (Title, Playing, Paused, Result),
 * the bones, the guards, the lasers, the chickens, the final lockdown and the HUD.
 */

import * as ENGINE from '@gnsx/genesys.js';
import * as THREE from 'three';

import { REX_SLOTS, buildBone, glowMat } from './art.js';
import { AUDIO } from './audio.js';
import { CHICKEN, GUARD, LASER, LOCKDOWN, PALETTE, PLAYER, RUN, SCORE, UPGRADES } from './const.js';
import { Guard, GuardState } from './guard.js';
import {
  BONES, BoneId, BoneSpec, GUARDS, LASER_FENCE, PLAYER_START, PLINTHS, SHUTTER, VAN_ZONE, Vec2, rectContains, roomAt,
} from './layout.js';
import { FloorGrid, formatMoney, museumClock, scoreRun } from './logic.js';
import { MuseumHandles, buildMuseum, shutterCollider } from './museum.js';
import { ThiefPawn } from './player.js';
import { loadSave, writeSave } from './save.js';
import { HeistUI, TouchAction } from './ui.js';

export enum RunState { Title, Playing, Paused, Result }

type BoneState = 'pedestal' | 'carried' | 'banked';

interface BoneRuntime {
  spec: BoneSpec;
  state: BoneState;
  pedestal: THREE.Group;    // the floating display on its stand
  beam: THREE.Mesh;         // light beam marker
  onTrailer: THREE.Group;   // the copy that appears on Rex when banked
  fly: { t: number; from: THREE.Vector3 } | null;
}

interface ChickenRuntime {
  mesh: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  landed: boolean;
  life: number;
}

const GUARD_TINTS = [0xe0ac69, 0xc68642, 0x8d5524, 0xf1c27d];

interface Spark { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }

/** Guards get a little quicker with every bone that leaves the building. */
const ESCALATION_PER_BONE = 0.025;
/** Seconds of the trophy shot after each bone is banked (the world holds still). */
const TROPHY_TIME = 2.0;
/** Seconds the world holds after a bust before the thief is walked out. */
const BUST_TIME = 1.0;

@ENGINE.GameClass()
export class HeistGameMode extends ENGINE.GameMode {
  private state = RunState.Title;
  private ui: HeistUI | null = null;
  private museum: MuseumHandles | null = null;
  private grid = new FloorGrid();
  private guards: Guard[] = [];
  private bones = new Map<BoneId, BoneRuntime>();
  private thief: ThiefPawn | null = null;
  private chickensLeft: number = RUN.startChickens;
  private chickens: ChickenRuntime[] = [];
  private elapsed = 0;
  private strikes = 0;
  private chases = 0;
  private busts = 0;
  private laserT = 0;
  private laserOn = true;
  private alarmT = 0;
  private lockdown = false;
  private lockdownT = 0;
  private shutterNode: ENGINE.MeshNode | null = null;
  private endT = -1;
  private endInfo: { escaped: boolean; reason: string } | null = null;
  private stepT = 0;
  private prevChasing = false;
  private roarT = -1;
  private vanDriveT = -1;
  private best = 0;
  private bestGrade = '';
  private plinthAt: number = -1;
  private time = 0;
  private lastRoom = '';
  private keyHandler = (e: KeyboardEvent): boolean => this.onKey(e);
  private arrow: THREE.Group | null = null;
  private arrowMat: THREE.MeshBasicMaterial | null = null;
  private arrowDir = new THREE.Vector3(0, 0, -1);
  private arrowT = 0;
  private sparks: Spark[] = [];
  private trophyT = 0;
  private bustT = 0;
  private bustBy: Guard | null = null;
  private night = 0;
  private bonePos = new Map<BoneId, Vec2>();
  private vanKey: THREE.PointLight | null = null;

  public override initialize(options?: ENGINE.GameModeOptions): void {
    super.initialize({
      ...options,
      pawnFactory: async () => ThiefPawn.create({ position: new THREE.Vector3(PLAYER_START.x, 0.9, PLAYER_START.z) }),
      playerControllerFactory: async () => ENGINE.DefaultPlayerController.create({ noPointerLock: true }),
    });
  }

  public override beginPlay(): boolean {
    if (!super.beginPlay()) return false;
    const world = this.getWorld();
    if (!world) return false;

    const save = loadSave();
    this.best = save.bestHaul;
    this.bestGrade = save.bestGrade;
    AUDIO.setMuted(save.muted);

    this.museum = buildMuseum(world);
    GUARDS.forEach((spec, i) => {
      const g = new Guard(spec, world, GUARD_TINTS[i % GUARD_TINTS.length]);
      g.onSpotted = () => {
        if (this.state !== RunState.Playing || this.lockdown) return;
        AUDIO.spotted();
        this.ui?.toast('SPOTTED!', `${g.spec.name} is after you. Break line of sight.`, true, 1.4);
        this.thief?.addShake(0.6);
      };
      g.onSuspicious = () => AUDIO.suspicious();
      this.guards.push(g);
    });
    this.buildBones();

    const container = world.gameContainer;
    if (!container) return true;
    this.ui = new HeistUI(container);
    this.ui.onStart = () => { AUDIO.unlock(); AUDIO.uiClick(); this.launchRun(); };
    this.ui.onRetry = () => { AUDIO.unlock(); AUDIO.uiClick(); this.launchRun(); };
    this.ui.onResume = () => this.transitionToState(RunState.Playing);
    this.ui.onMute = () => {
      AUDIO.setMuted(!AUDIO.muted);
      this.ui?.setMuteLabel(AUDIO.muted);
      writeSave({ bestHaul: this.best, bestGrade: this.bestGrade, muted: AUDIO.muted });
    };
    this.ui.onTouch = (a) => this.onTouch(a);
    this.ui.setMuteLabel(AUDIO.muted);
    this.refreshBest();
    this.buildArrow();
    this.resetWorld();
    this.transitionToState(RunState.Title);
    this.installTestHook();
    window.addEventListener('blur', this.blurHandler);
    return true;
  }

  private blurHandler = (): void => {
    if (this.thief) this.thief.sprinting = false;
    if (this.state === RunState.Playing) this.transitionToState(RunState.Paused);
  };

  /** `?test=1` exposes a tiny hook for automated playtests (teleport, read state). Absent otherwise. */
  private installTestHook(): void {
    if (typeof window === 'undefined' || !/[?&]test=1/.test(window.location.search) || !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) return;
    (window as unknown as Record<string, unknown>).__heist = {
      teleport: (x: number, z: number) => this.thief?.teleport({ position: new THREE.Vector3(x, 0.95, z) }),
      state: () => ({
        run: RunState[this.state],
        pos: this.thiefPos(),
        carried: this.thief?.carried ?? null,
        banked: this.bankedCount(),
        strikes: this.strikes,
        lockdown: this.lockdown,
        elapsed: Math.round(this.elapsed),
        guards: this.guards.map((g) => ({ n: g.spec.name, s: GuardState[g.state], sus: +g.suspicion.toFixed(2), x: +g.pos.x.toFixed(1), z: +g.pos.z.toFixed(1) })),
      }),
      bankAllButSkull: () => {
        for (const b of this.bones.values()) {
          if (b.spec.id !== 'skull') { b.state = 'banked'; b.pedestal.visible = false; b.beam.visible = false; b.onTrailer.visible = true; }
        }
        this.updateHud();
      },
    };
  }

  public override endPlay(): boolean {
    this.thief?.onKeyDown.remove(this.keyHandler);
    window.removeEventListener('blur', this.blurHandler);
    AUDIO.stopMusic();
    this.ui?.dispose();
    return super.endPlay();
  }

  // ======================================================================
  // State machine
  // ======================================================================

  private transitionToState(next: RunState): void {
    const world = this.getWorld();
    this.state = next;
    if (world) world.paused = next === RunState.Paused;
    AUDIO.setPaused(next === RunState.Paused);
    if (this.thief) {
      this.thief.controlEnabled = next === RunState.Playing;
      this.thief.applySpeed(this.carryFactor());
    }
    switch (next) {
      case RunState.Title: this.ui?.show('title'); break;
      case RunState.Playing: this.ui?.show('play'); break;
      case RunState.Paused: this.ui?.show('pause'); break;
      case RunState.Result: this.ui?.show('result'); break;
    }
  }

  /** Start and Retry both come through here. Resets everything a night touches. */
  private launchRun(): void {
    this.night++;
    this.resetWorld();
    AUDIO.stopMusic();
    AUDIO.startMusic();
    AUDIO.setTension(0);
    this.transitionToState(RunState.Playing);
    if (this.night > 1) this.ui?.toast(`Night ${this.night}.`, 'The curators moved the bones. The guards changed shifts.', false, 2.6);
    else this.ui?.toast('Midnight.', 'The T-Rex is in pieces. Follow the gold arrow to the first bone.', false, 2.6);
    this.hintT = 2.8; // let the opening banner speak first
  }

  private resetWorld(): void {
    this.elapsed = 0;
    this.strikes = 0;
    this.chases = 0;
    this.busts = 0;
    this.chickensLeft = RUN.startChickens;
    this.laserT = 0;
    this.laserOn = true;
    this.alarmT = 0;
    this.lockdown = false;
    this.lockdownT = 0;
    this.endT = -1;
    this.endInfo = null;
    this.roarT = -1;
    this.vanDriveT = -1;
    this.prevChasing = false;
    this.lastRoom = '';
    this.grid.clearExtra();
    if (this.shutterNode) {
      this.shutterNode.destroy();
      this.shutterNode = null;
    }
    if (this.museum) {
      this.museum.shutterVisual.visible = false;
      this.museum.shutterVisual.position.y = 4.6;
      this.museum.van.position.z = 25.5;
      this.museum.skullDome.visible = true;
      for (const l of this.museum.alarmLights) l.intensity = 0;
    }
    for (const c of this.chickens) c.mesh.removeFromParent();
    this.chickens = [];
    // Night 1 is the designed layout. From night 2 the curators move the loose bones around
    // (the skull stays on its mount) and the guards start their beats from different corners.
    const shuffle = this.night > 1;
    const spots = BONES.filter((s) => s.id !== 'skull').map((s) => s.pos);
    if (shuffle) {
      for (let i = spots.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [spots[i], spots[j]] = [spots[j], spots[i]];
      }
    }
    let si = 0;
    for (const spec of BONES) this.bonePos.set(spec.id, spec.id === 'skull' ? spec.pos : spots[si++]);
    for (const g of this.guards) {
      g.reset(shuffle ? Math.floor(Math.random() * g.spec.route.length) : 0);
      g.setVisible(true);
    }
    for (const b of this.bones.values()) {
      const at = this.bonePos.get(b.spec.id)!;
      b.spec = { ...b.spec, pos: at };
      b.pedestal.position.x = at.x;
      b.pedestal.position.z = at.z;
      b.beam.position.x = at.x;
      b.beam.position.z = at.z;
      b.state = 'pedestal';
      b.pedestal.visible = true;
      b.beam.visible = true;
      b.onTrailer.visible = false;
      b.fly = null;
    }
    this.ui?.setAlarm(false);
    this.ui?.setPrompt(null);
    this.ui?.setCinematic(false);
    this.ui?.clearHint();
    if (this.vanKey) this.vanKey.intensity = 0;
    this.hintsShown.clear();
    this.hintT = 0;
    this.trophyT = 0;
    this.bustT = 0;
    this.bustBy = null;
    for (const sp of this.sparks) sp.mesh.removeFromParent();
    this.sparks = [];
    this.upgrades.clear();
    if (this.thief) {
      this.thief.visible = true;
      this.thief.setCinematicTarget(null);
      this.thief.setCarry(null);
      this.thief.setPose(false);
      this.thief.sprinting = false;
      this.thief.teleport({ position: new THREE.Vector3(PLAYER_START.x, 0.95, PLAYER_START.z) });
      this.thief.faceDirection(new THREE.Vector3(0, 0, -1));
    }
    this.updateHud();
  }

  private refreshBest(): void {
    this.ui?.setBest(this.best > 0 ? `Best haul ${formatMoney(this.best)}${this.bestGrade ? `  (grade ${this.bestGrade})` : ''}` : '');
  }

  // ======================================================================
  // Bones, the trailer and Rex
  // ======================================================================

  private buildBones(): void {
    const world = this.getWorld();
    if (!world || !this.museum) return;
    const holder = ENGINE.SceneNode.create({ name: 'Bones' });
    world.add(holder);
    const beamGeo = new THREE.CylinderGeometry(0.5, 0.9, 6, 16, 1, true);
    for (const spec of BONES) {
      const pedestal = new THREE.Group();
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.5, 20), new THREE.MeshStandardMaterial({ color: 0x2b2b36, roughness: 0.35, metalness: 0.4 }));
      stand.position.y = 0.25;
      stand.receiveShadow = true;
      pedestal.add(stand);
      const bone = buildBone(spec.id);
      bone.name = 'BoneModel';
      bone.position.y = 0.75;
      bone.scale.setScalar(spec.id === 'arms' ? 2.0 : 1.05);
      pedestal.add(bone);
      pedestal.position.set(spec.pos.x, spec.id === 'skull' ? 0.55 : 0, spec.pos.z);
      holder.add(pedestal);
      const beam = new THREE.Mesh(beamGeo, glowMat(spec.id === 'skull' ? PALETTE.alarm : PALETTE.gold, 0.12));
      beam.position.set(spec.pos.x, 3, spec.pos.z);
      holder.add(beam);
      const slot = REX_SLOTS[spec.id];
      const onTrailer = buildBone(spec.id);
      onTrailer.position.set(...slot.pos);
      onTrailer.rotation.y = slot.rotY;
      onTrailer.scale.setScalar(slot.scale);
      onTrailer.visible = false;
      this.museum.van.add(onTrailer);
      this.bones.set(spec.id, { spec, state: 'pedestal', pedestal, beam, onTrailer, fly: null });
    }
    // A warm key light on Rex for the trophy shots and the getaway; off while sneaking.
    const key = new THREE.PointLight(0xffe2b0, 0, 16, 1.6);
    key.name = 'RexKeyLight';
    key.position.set(-4.5, 6, -5);
    this.museum.van.add(key);
    this.vanKey = key;
  }

  private bankedCount(): number {
    let n = 0;
    for (const b of this.bones.values()) if (b.state === 'banked') n++;
    return n;
  }

  private skullLocked(): boolean {
    return this.bankedCount() < BONES.length - 1;
  }

  private carryFactor(): number {
    const id = this.thief?.carried;
    if (!id) return 1;
    const spec = this.bones.get(id)?.spec;
    if (!spec) return 1;
    let f = spec.speedFactor;
    if (this.upgrades.has('trolley') && spec.heavy) f += UPGRADES.trolleyBonus;
    if (this.lockdown) f = Math.max(f, UPGRADES.adrenalineFactor);
    return Math.min(1, f);
  }

  // Upgrades unlocked by banking bones (Scout, Grab, Escape, Bank, Upgrade, Repeat).
  private upgrades = new Set<'sneakers' | 'trolley'>();

  private haulValue(): number {
    let v = 0;
    for (const b of this.bones.values()) if (b.state === 'banked') v += b.spec.value;
    return v;
  }

  // ======================================================================
  // Input
  // ======================================================================

  private hookThief(): void {
    const world = this.getWorld();
    const pawn = world?.getFirstPlayerPawn();
    if (pawn instanceof ThiefPawn && pawn !== this.thief) {
      this.thief?.onKeyDown.remove(this.keyHandler);
      this.thief = pawn;
      pawn.onKeyDown.add(this.keyHandler);
      pawn.onKeyUp.add((e: KeyboardEvent) => {
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') pawn.sprinting = false;
        return false;
      });
      pawn.teleport({ position: new THREE.Vector3(PLAYER_START.x, 0.95, PLAYER_START.z) });
      pawn.controlEnabled = this.state === RunState.Playing;
      pawn.applySpeed(1);
    }
  }

  private onKey(e: KeyboardEvent): boolean {
    const code = e.code;
    if (code === 'Escape' || code === 'KeyP') {
      if (this.state === RunState.Playing) { this.transitionToState(RunState.Paused); return true; }
      if (this.state === RunState.Paused) { this.transitionToState(RunState.Playing); return true; }
      return code === 'Escape';
    }
    if (this.state === RunState.Title && (code === 'Enter' || code === 'Space')) {
      AUDIO.unlock();
      this.launchRun();
      return true;
    }
    if (this.state === RunState.Result && (code === 'Enter' || code === 'KeyR')) {
      if (this.endT < 0) { AUDIO.unlock(); this.launchRun(); }
      return true;
    }
    if (this.state !== RunState.Playing || !this.thief || this.endInfo) return code === 'Space';
    if (e.repeat) return true;
    switch (code) {
      case 'ShiftLeft':
      case 'ShiftRight':
        this.thief.sprinting = true;
        return true;
      case 'KeyE':
        this.tryGrab();
        return true;
      case 'KeyF':
        this.togglePose();
        return true;
      case 'KeyQ':
        this.throwChicken();
        return true;
      case 'Space':
        return true; // no jumping in a museum
      case 'KeyW': case 'KeyA': case 'KeyS': case 'KeyD':
      case 'ArrowUp': case 'ArrowDown': case 'ArrowLeft': case 'ArrowRight':
        if (this.thief.posing) this.setPose(false);
        return false;
    }
    return false;
  }

  private onTouch(a: TouchAction): void {
    AUDIO.unlock();
    if (a === 'pause') {
      if (this.state === RunState.Playing) this.transitionToState(RunState.Paused);
      return;
    }
    if (this.state !== RunState.Playing || !this.thief || this.endInfo) return;
    switch (a) {
      case 'grab': this.tryGrab(); break;
      case 'pose': this.togglePose(); break;
      case 'chicken': this.throwChicken(); break;
      case 'sprintOn': this.thief.sprinting = true; break;
      case 'sprintOff': this.thief.sprinting = false; break;
    }
  }

  /** Key name on desktop, button name on a phone. */
  private k(key: string, touch: string): string {
    return this.ui?.touch ? touch : key;
  }

  // ======================================================================
  // Guide arrow: always points along the walking path to the next job
  // ======================================================================

  private buildArrow(): void {
    const world = this.getWorld();
    if (!world) return;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.75);
    shape.lineTo(0.55, -0.15);
    shape.lineTo(0.2, -0.05);
    shape.lineTo(0.2, -0.55);
    shape.lineTo(-0.2, -0.55);
    shape.lineTo(-0.2, -0.05);
    shape.lineTo(-0.55, -0.15);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2); // lie flat, tip toward -z
    const mat = new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = -1.7;
    mesh.renderOrder = 30;
    const g = new THREE.Group();
    g.name = 'GuideArrow';
    g.add(mesh);
    g.visible = false;
    const holder = ENGINE.SceneNode.create({ name: 'GuideArrowRoot' });
    world.add(holder);
    holder.add(g);
    this.arrow = g;
    this.arrowMat = mat;
  }

  /** Where the player should go next: nearest available bone, or the trailer while carrying. */
  private arrowGoal(p: Vec2): { at: Vec2; color: number } | null {
    if (this.thief?.carried) {
      const id = this.thief.carried;
      return { at: { x: 0, z: 18.5 }, color: id === 'skull' ? PALETTE.alarm : 0x7dffb0 };
    }
    if (this.thief?.posing) return null;
    let best: Vec2 | null = null;
    let bestD = Infinity;
    const locked = this.skullLocked();
    for (const b of this.bones.values()) {
      if (b.state !== 'pedestal' || (b.spec.id === 'skull' && locked)) continue;
      const d = Math.hypot(b.spec.pos.x - p.x, b.spec.pos.z - p.z);
      if (d < bestD) { bestD = d; best = b.spec.pos; }
    }
    if (!best || bestD < 2.2) return null;
    return { at: best, color: locked ? PALETTE.gold : PALETTE.alarm };
  }

  private tickArrow(dt: number, p: Vec2): void {
    if (!this.arrow || !this.arrowMat) return;
    const goal = this.state === RunState.Playing && !this.endInfo ? this.arrowGoal(p) : null;
    this.arrow.visible = !!goal;
    if (!goal) return;
    this.arrowT -= dt;
    if (this.arrowT <= 0) {
      this.arrowT = 0.25;
      const path = this.grid.findPath(p, goal.at);
      let next = goal.at;
      for (const w of path) {
        if (Math.hypot(w.x - p.x, w.z - p.z) > 1.2) { next = w; break; }
      }
      const d = new THREE.Vector3(next.x - p.x, 0, next.z - p.z);
      if (d.lengthSq() > 1e-4) this.arrowDir.copy(d.normalize());
    }
    this.arrowMat.color.setHex(goal.color);
    this.arrowMat.opacity = 0.55 + (Math.sin(this.time * 6) + 1) * 0.2;
    this.arrow.position.set(p.x, 0.12, p.z);
    const want = Math.atan2(-this.arrowDir.x, -this.arrowDir.z);
    let dy = want - this.arrow.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.arrow.rotation.y += dy * Math.min(1, dt * 10);
  }

  // ======================================================================
  // Sparks: a small burst of glowing cubes for grabs and banks
  // ======================================================================

  private burst(at: THREE.Vector3, color: number, n: number, power = 5): void {
    if (!this.museum) return;
    const geo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const mat = glowMat(color, 0.95);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(at);
      m.renderOrder = 20;
      this.museum.root.add(m);
      const a = Math.random() * Math.PI * 2;
      const r = power * (0.4 + Math.random() * 0.6);
      this.sparks.push({ mesh: m, vel: new THREE.Vector3(Math.cos(a) * r, power * (0.8 + Math.random()), Math.sin(a) * r), life: 0.7 + Math.random() * 0.4 });
    }
  }

  private tickSparks(dt: number): void {
    if (!this.sparks.length) return;
    for (const sp of this.sparks) {
      sp.life -= dt;
      sp.vel.y -= 14 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      if (sp.mesh.position.y < 0.1) { sp.mesh.position.y = 0.1; sp.vel.y *= -0.4; sp.vel.x *= 0.6; sp.vel.z *= 0.6; }
      sp.mesh.scale.setScalar(Math.max(0.01, Math.min(1, sp.life * 2)));
      sp.mesh.rotation.x += dt * 8;
    }
    const dead = this.sparks.filter((sp) => sp.life <= 0);
    for (const sp of dead) sp.mesh.removeFromParent();
    if (dead.length) this.sparks = this.sparks.filter((sp) => sp.life > 0);
  }

  private thiefPos(): Vec2 {
    const p = this.thief?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(PLAYER_START.x, 0, PLAYER_START.z);
    return { x: p.x, z: p.z };
  }

  private nearestBone(): BoneRuntime | null {
    const p = this.thiefPos();
    let best: BoneRuntime | null = null;
    let bestD = PLAYER.interactRadius + 0.6;
    for (const b of this.bones.values()) {
      if (b.state !== 'pedestal') continue;
      // The skull sits in the middle of the mount, so it can be reached from the mount's edge.
      const d = Math.hypot(b.spec.pos.x - p.x, b.spec.pos.z - p.z) - (b.spec.id === 'skull' ? 1.6 : 0);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  private nearestPlinth(): number {
    const p = this.thiefPos();
    let best = -1;
    let bestD = PLAYER.interactRadius * 0.7;
    PLINTHS.forEach((pl, i) => {
      const d = Math.hypot(pl.x - p.x, pl.z - p.z);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  private tryGrab(): void {
    if (!this.thief) return;
    const b = this.nearestBone();
    if (!b) return;
    if (this.thief.carried) {
      this.ui?.toast('Hands full!', 'One bone at a time. Take it to the trailer first.', false, 1.4);
      return;
    }
    if (b.spec.id === 'skull' && this.skullLocked()) {
      this.ui?.toast('Not yet.', 'Rebuild the rest of Rex before you take the skull.', false, 1.6);
      return;
    }
    if (this.thief.posing) this.setPose(false);
    b.state = 'carried';
    b.pedestal.visible = false;
    b.beam.visible = false;
    this.thief.setCarry(b.spec.id);
    this.thief.applySpeed(this.carryFactor());
    AUDIO.grab();
    this.thief.addShake(0.25);
    this.burst(new THREE.Vector3(b.spec.pos.x, 1.2, b.spec.pos.z), b.spec.id === 'skull' ? PALETTE.alarm : PALETTE.gold, 14, 4);
    this.ui?.bumpBone(b.spec.id);
    this.hintT = 0;
    if (b.spec.id === 'skull') {
      this.chickensLeft += 1;
      this.startLockdown();
    } else {
      this.ui?.toast(`${b.spec.name}!`, b.spec.placard, false, 1.8);
    }
    this.updateHud();
  }

  private togglePose(): void {
    if (!this.thief) return;
    if (this.thief.posing) { this.setPose(false); return; }
    const i = this.nearestPlinth();
    if (i < 0) {
      this.ui?.toast('No plinth here.', 'Find a glowing empty plinth to pose on.', false, 1.2);
      return;
    }
    const carried = this.thief.carried ? this.bones.get(this.thief.carried) : null;
    if (carried?.spec.heavy) {
      this.ui?.toast('Too big to be art.', `Nobody believes a statue holding a ${carried.spec.name.toLowerCase()}.`, false, 1.4);
      return;
    }
    const sense = { thief: this.thiefPos(), hidden: false, noiseRadius: 0, lockdown: this.lockdown };
    if (this.guards.some((g) => g.sees(sense, this.grid))) {
      this.ui?.toast('Not while they watch!', 'Break line of sight first, then pose.', true, 1.2);
      return;
    }
    const pl = PLINTHS[i];
    this.thief.teleport({ position: new THREE.Vector3(pl.x, 1.25, pl.z) });
    this.setPose(true);
    this.plinthAt = i;
    AUDIO.pose();
  }

  private setPose(on: boolean): void {
    if (!this.thief) return;
    this.thief.setPose(on);
    this.thief.applySpeed(this.carryFactor());
    if (!on) this.plinthAt = -1;
  }

  private throwChicken(): void {
    if (!this.thief || !this.museum) return;
    if (this.chickensLeft <= 0) {
      this.ui?.toast('Out of chickens.', 'Bank a bone for another one.', false, 1.2);
      return;
    }
    if (this.thief.posing) this.setPose(false);
    this.chickensLeft--;
    const p = this.thiefPos();
    const f = this.thief.facing;
    const to = this.grid.clampThrow(p, { x: p.x + f.x * CHICKEN.throwDistance, z: p.z + f.z * CHICKEN.throwDistance });
    const mesh = this.makeChicken();
    this.museum.root.add(mesh);
    mesh.position.set(p.x, 1.6, p.z);
    this.chickens.push({ mesh, from: new THREE.Vector3(p.x, 1.6, p.z), to: new THREE.Vector3(to.x, 0.15, to.z), t: 0, landed: false, life: CHICKEN.squeakTime });
    AUDIO.whoosh();
    this.updateHud();
  }

  private makeChicken(): THREE.Group {
    const g = new THREE.Group();
    const yellow = new THREE.MeshStandardMaterial({ color: 0xffe04a, roughness: 0.5 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xff8a1f, roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.55), yellow);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.16), yellow);
    neck.position.set(0, 0.25, -0.25);
    const beak = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.16), orange);
    beak.position.set(0, 0.4, -0.38);
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.14), new THREE.MeshStandardMaterial({ color: 0xff3b3b }));
    comb.position.set(0, 0.5, -0.26);
    g.add(body, neck, beak, comb);
    g.scale.setScalar(1.4);
    return g;
  }

  // ======================================================================
  // Lockdown (after the skull)
  // ======================================================================

  private startLockdown(): void {
    this.lockdown = true;
    this.lockdownT = 0;
    if (this.museum) this.museum.skullDome.visible = false;
    AUDIO.setTension(2);
    this.ui?.setAlarm(true);
    this.ui?.toast('LOCKDOWN!', 'The main door is closing. Chickens still work. Run!', true, 2.4);
    this.thief?.addShake(0.8);
    for (const g of this.guards) g.startLockdownChase();
  }

  private tickLockdown(dt: number): void {
    if (!this.lockdown || !this.museum) return;
    this.lockdownT += dt;
    const sv = this.museum.shutterVisual;
    const t = (this.lockdownT - LOCKDOWN.shutterDelay) / LOCKDOWN.shutterTime;
    if (t > 0) {
      if (!sv.visible) AUDIO.shutter();
      sv.visible = true;
      sv.position.y = 4.6 - Math.min(1, t) * 3.5;
      if (t >= 1 && !this.shutterNode) {
        // If the thief is standing under it, they slip through just in time.
        const p = this.thiefPos();
        if (!rectContains(SHUTTER, p.x, p.z, 0.6)) {
          this.shutterNode = shutterCollider();
          this.museum.root.add(this.shutterNode);
          this.grid.addSolid(SHUTTER);
        }
      }
    }
    const pulse = (Math.sin(this.time * 7) + 1) * 0.5;
    for (const l of this.museum.alarmLights) l.intensity = 10 + pulse * 30;
  }

  // ======================================================================
  // Busts, banking and the end of the night
  // ======================================================================

  /** Caught: the world freezes for a beat with the guard's hand on your shoulder, then you are walked out. */
  private bust(by: Guard): void {
    if (!this.thief) return;
    this.busts++;
    this.strikes++;
    AUDIO.busted();
    this.thief.addShake(1);
    this.bustT = BUST_TIME;
    this.bustBy = by;
    const left = RUN.maxStrikes - this.strikes;
    if (left > 0) this.ui?.toast('BUSTED!', `${by.spec.name} grabs your collar. ${left} ${left === 1 ? 'life' : 'lives'} left.`, true, 2.2);
    this.thief.controlEnabled = false;
    this.thief.applySpeed(1);
    if (this.thief.carried) {
      const p = this.thiefPos();
      this.burst(new THREE.Vector3(p.x, 2.2, p.z), PALETTE.bone, 16, 4);
    }
  }

  private finishBust(): void {
    const by = this.bustBy;
    this.bustBy = null;
    if (!this.thief || !by) return;
    const carried = this.thief.carried;
    if (carried) {
      const b = this.bones.get(carried)!;
      b.state = 'pedestal';
      b.pedestal.visible = true;
      b.beam.visible = true;
      this.thief.setCarry(null);
    }
    this.setPose(false);
    if (this.lockdown) {
      // The skull goes back under glass and the museum calms down.
      this.lockdown = false;
      this.ui?.setAlarm(false);
      if (this.museum) {
        this.museum.skullDome.visible = true;
        for (const l of this.museum.alarmLights) l.intensity = 0;
        this.museum.shutterVisual.visible = false;
      }
      if (this.shutterNode) {
        this.shutterNode.destroy();
        this.shutterNode = null;
      }
      this.grid.clearExtra();
    }
    for (const g of this.guards) g.calmDown(this.grid);
    AUDIO.setTension(0);
    if (this.strikes >= RUN.maxStrikes) {
      this.finish(false, `${by.spec.name} caught you for the last time.`);
      return;
    }
    this.ui?.clearHint();
    this.thief.teleport({ position: new THREE.Vector3(PLAYER_START.x, 0.95, PLAYER_START.z) });
    this.thief.controlEnabled = true;
    this.thief.applySpeed(1);
    this.updateHud();
  }

  private bank(): void {
    if (!this.thief || !this.museum) return;
    const id = this.thief.carried;
    if (!id) return;
    const b = this.bones.get(id)!;
    b.state = 'banked';
    const from = this.thief.getWorldPosition(new THREE.Vector3());
    from.y = 2.2;
    this.museum.van.worldToLocal(from);
    b.onTrailer.visible = true;
    b.fly = { t: 0, from };
    this.thief.setCarry(null);
    this.thief.applySpeed(1);
    this.chickensLeft += RUN.chickensPerBone;
    const n = this.bankedCount();
    AUDIO.bank(n);
    this.thief.addShake(0.45);
    const vp = this.museum.van.position;
    this.burst(new THREE.Vector3(vp.x, 2.6, vp.z - 4.6), PALETTE.gold, 26, 6);
    this.ui?.bumpBone(id);
    this.ui?.pop(`+${formatMoney(b.spec.value)}`, 50, 40);
    this.ui?.clearHint();
    if (this.vanKey) this.vanKey.intensity = 40;
    if (id !== 'skull') {
      // Trophy shot: the world holds still while the camera admires Rex on the trailer.
      this.trophyT = TROPHY_TIME;
      this.thief.setCinematicTarget(new THREE.Vector3(vp.x, 0, vp.z - 4.5));
    }
    if (id === 'skull') {
      this.roarT = 0;
      this.finish(true, 'Rex is complete. Time to leave.');
    } else if (n === UPGRADES.sneakersAt && !this.upgrades.has('sneakers')) {
      this.upgrades.add('sneakers');
      this.ui?.toast('UPGRADE: Quiet Sneakers', 'Sprinting is now half as loud. The guards are getting twitchy.', false, 2.6);
    } else if (n === UPGRADES.trolleyAt && !this.upgrades.has('trolley')) {
      this.upgrades.add('trolley');
      this.ui?.toast('UPGRADE: Bone Trolley', 'Heavy bones slow you less. The guards walk faster now.', false, 2.6);
    } else if (n === BONES.length - 1) {
      this.ui?.toast('Only the skull left!', 'It is in the Hall of Giants. Taking it trips every alarm.', false, 2.6);
    } else {
      this.ui?.toast(`${n} / ${BONES.length} bones`, 'Rex is coming together. +1 rubber chicken.', false, 2.0);
    }
    this.updateHud();
  }

  private finish(escaped: boolean, reason: string): void {
    if (this.endInfo) return;
    this.endInfo = { escaped, reason };
    this.endT = RUN.resultDelay + (escaped ? 3.6 : 0);
    if (this.thief) { this.thief.controlEnabled = false; this.thief.applySpeed(1); }
    AUDIO.setTension(0);
    this.ui?.setAlarm(false);
    this.ui?.setDanger(0);
    this.ui?.setPrompt(null);
    if (this.museum) for (const l of this.museum.alarmLights) l.intensity = 0;
    if (escaped) {
      this.vanDriveT = 0;
      this.ui?.setCinematic(true);
      this.ui?.clearHint();
      if (this.vanKey) this.vanKey.intensity = 60;
      this.ui?.toast('GOT HIM!', 'Rex rides again.', false, 2.6);
      this.updateHud();
      for (const g of this.guards) g.calmDown(this.grid);
    } else {
      this.ui?.toast(reason.startsWith('Dawn') ? 'SUNRISE.' : 'CAUGHT.', reason, true, 2.4);
    }
  }

  private showResult(): void {
    if (!this.endInfo) return;
    const escaped = this.endInfo.escaped;
    const timeLeft = Math.max(0, RUN.nightLength - this.elapsed);
    const stats = { bonesValue: this.haulValue(), timeLeft, busts: this.busts, chases: this.chases, escaped };
    const s = scoreRun(stats, SCORE);
    const newBest = s.total > this.best;
    if (newBest) {
      this.best = s.total;
      this.bestGrade = s.grade;
      writeSave({ bestHaul: this.best, bestGrade: this.bestGrade, muted: AUDIO.muted });
      this.refreshBest();
    }
    const rows: [string, string][] = [
      ['Bones on the trailer', `${this.bankedCount()} / ${BONES.length}`],
      ['Bone value', formatMoney(stats.bonesValue)],
    ];
    if (escaped) rows.push(['Time left before dawn', `${Math.round(timeLeft)} s  (+${formatMoney(Math.round(timeLeft) * SCORE.timeBonusPerSecond)})`]);
    rows.push(['Times chased', String(this.chases)]);
    rows.push(['Busts', `${this.busts}${this.busts ? `  (-${formatMoney(this.busts * SCORE.bustPenalty)})` : ''}`]);
    if (s.ghost) rows.push(['Ghost bonus (never chased)', `+${formatMoney(SCORE.ghostBonus)}`]);
    rows.push(['Total haul', formatMoney(s.total)]);
    this.ui?.showResult({
      escaped,
      headline: escaped ? 'Rex has left the building.' : 'The heist is off.',
      sub: escaped ? (s.ghost ? 'Not one guard saw a thing. Smooth.' : 'Messy, loud and successful.') : this.endInfo.reason,
      grade: s.grade,
      rows,
      newBest,
    });
    AUDIO.stopMusic();
    this.transitionToState(RunState.Result);
  }

  // ======================================================================
  // Tick
  // ======================================================================

  public override tickPrePhysics(dt: number): void {
    super.tickPrePhysics(dt);
    this.time += dt;
    this.hookThief();
    this.animateProps(dt);
    this.tickSparks(dt);
    this.ui?.tickHaul(dt);
    if (this.state !== RunState.Playing || !this.thief) {
      if (this.arrow) this.arrow.visible = false;
      return;
    }

    if (this.bustT > 0) {
      this.bustT -= dt;
      if (this.arrow) this.arrow.visible = false;
      if (this.bustT <= 0) this.finishBust();
      return;
    }

    if (this.trophyT > 0) {
      this.trophyT -= dt;
      this.thief.controlEnabled = false;
      this.thief.applySpeed(this.carryFactor());
      if (this.arrow) this.arrow.visible = false;
      if (this.trophyT <= 0) {
        this.thief.setCinematicTarget(null);
        if (this.vanKey) this.vanKey.intensity = 0;
        this.thief.controlEnabled = true;
        this.thief.applySpeed(1);
      }
      return;
    }

    if (this.endInfo) {
      this.tickEnding(dt);
      return;
    }

    this.elapsed += dt;
    if (this.elapsed >= RUN.nightLength) {
      this.finish(false, 'Dawn broke. The cleaners found you asleep in the gift shop.');
      return;
    }

    const thief = this.thief;
    thief.applySpeed(this.carryFactor());
    const p = this.thiefPos();

    // If they stepped off the plinth (moved), drop the pose.
    if (thief.posing && this.plinthAt >= 0) {
      const pl = PLINTHS[this.plinthAt];
      if (Math.hypot(pl.x - p.x, pl.z - p.z) > 0.9) this.setPose(false);
    }

    // Footsteps and noise.
    const speed = thief.speed();
    const heavy = !!thief.carried && !!this.bones.get(thief.carried)?.spec.heavy;
    let noise = 0;
    if (speed > 0.5) {
      if (thief.sprinting) noise = PLAYER.sprintNoiseRadius * (this.upgrades.has('sneakers') ? UPGRADES.sneakersNoise : 1);
      else if (heavy) noise = PLAYER.carryNoiseRadius;
      this.stepT -= dt * speed;
      if (this.stepT <= 0) {
        this.stepT = 2.2;
        AUDIO.footstep(heavy || thief.sprinting);
      }
    }

    // Lasers.
    this.tickLasers(dt, p);

    // Guards.
    const sense = { thief: p, hidden: thief.posing, noiseRadius: noise, lockdown: this.lockdown };
    let danger = 0;
    let chasing = false;
    for (const g of this.guards) {
      g.tick(dt, sense, this.grid, this.lockdown ? 1 : 1 + ESCALATION_PER_BONE * this.bankedCount());
      danger = Math.max(danger, g.suspicion);
      if (g.state === GuardState.Chase) {
        chasing = true;
        const d = Math.hypot(g.pos.x - p.x, g.pos.z - p.z);
        if (d < PLAYER.catchRadius) {
          this.bust(g);
          return;
        }
      }
    }
    if (chasing && !this.prevChasing && !this.lockdown) this.chases++;
    if (!this.lockdown) AUDIO.setTension(chasing ? 1 : 0);
    this.prevChasing = chasing;
    this.ui?.setDanger(chasing ? 1 : danger);

    // Lockdown.
    this.tickLockdown(dt);

    // Chickens.
    this.tickChickens(dt);

    // Banking.
    if (thief.carried && rectContains(VAN_ZONE, p.x, p.z)) this.bank();

    // Room name toast when entering a new room.
    const room = roomAt(p.x, p.z);
    const name = room?.name ?? 'Loading Yard';
    if (name !== this.lastRoom) {
      if (this.lastRoom !== '' && name !== 'Loading Yard' && this.elapsed > 1) AUDIO.tick();
      this.lastRoom = name;
    }

    // Prompts, hints and the map.
    this.updatePrompt();
    this.tickArrow(dt, p);
    this.tickHints(dt, p);
    this.updateHud();
    this.updateMap();
  }

  private updateMap(): void {
    if (!this.ui) return;
    const locked = this.skullLocked();
    const bones = [...this.bones.values()].filter((b) => b.state === 'pedestal')
      .map((b) => ({ x: b.spec.pos.x, z: b.spec.pos.z, skull: b.spec.id === 'skull', locked: b.spec.id === 'skull' && locked }));
    const guards = this.guards.map((g) => ({ x: g.pos.x, z: g.pos.z, yaw: g.yaw, chasing: g.state === GuardState.Chase, suspicious: g.suspicion > 0.05 }));
    this.ui.drawMap(this.thiefPos(), bones, guards, !!this.thief?.carried, this.time);
  }

  // One-time hints that teach the game as the player meets each idea.
  private hintsShown = new Set<string>();
  private hintT = 0;

  private hint(key: string, title: string, sub: string, seconds = 2.8): void {
    if (this.hintsShown.has(key) || this.hintT > 0) return;
    this.hintsShown.add(key);
    this.hintT = seconds + 0.6;
    this.ui?.hint(title, sub, seconds);
  }

  private tickHints(dt: number, p: Vec2): void {
    this.hintT = Math.max(0, this.hintT - dt);
    if (this.elapsed > 2.8) this.hint('move', this.k('WASD to sneak.', 'Drag the left side to sneak.'), 'The arrow at your feet points to the nearest bone.');
    if (this.elapsed > 4) this.hint('cones', 'Stay out of the light.', 'Guards see inside their flashlight cones. Walls block their view.');
    if (this.elapsed > 14) this.hint('map', 'Gold dots = bones.', 'The map (top right) shows every bone, guard and torch.');
    if (this.thief?.carried && this.thief.carried !== 'skull') this.hint('carry', 'Now get it out.', 'The green arrow leads to the trailer. Heavy bones slow you and rattle.');
    if (this.nearestPlinth() >= 0 && !this.thief?.posing) this.hint('plinth', 'Empty plinth!', `${this.k('Press F', 'Tap POSE')} to strike a pose. Guards walk right past art.`);
    if (this.guards.some((g) => g.suspicion > 0.3 && g.state !== GuardState.Chase)) this.hint('sus', 'They noticed something...', `Get out of the cone before the meter fills. ${this.k('Q', 'CHICKEN')} throws a squeaky chicken.`);
    if (rectContains(LASER_FENCE, p.x, p.z, 5)) this.hint('laser', 'Lasers on a timer.', 'Cross when the beams switch off. Watch the flicker.');
  }

  private tickLasers(dt: number, p: Vec2): void {
    if (!this.museum) return;
    this.laserT += dt;
    const cycle = LASER.onTime + LASER.offTime;
    const phase = this.laserT % cycle;
    this.laserOn = phase < LASER.onTime;
    const warning = !this.laserOn && phase > cycle - LASER.warnTime;
    const visible = this.laserOn || (warning && Math.floor(this.laserT * 16) % 2 === 0);
    for (const b of this.museum.laserBeams) b.visible = visible;
    if (this.museum.laserGlow) this.museum.laserGlow.intensity = this.laserOn ? 6 : warning ? 3 : 0;
    if (this.alarmT > 0) this.alarmT -= dt;
    if (this.laserOn && this.alarmT <= 0 && !this.lockdown && rectContains(LASER_FENCE, p.x, p.z, 0.25)) {
      this.alarmT = LASER.alarmTime;
      AUDIO.laserTrip();
      this.thief?.addShake(0.5);
      this.ui?.toast('LASER TRIPPED!', 'The nearest guards are coming to look.', true, 1.6);
      for (const g of this.guards) g.hear(p, this.grid, LASER.alarmRadius);
    }
  }

  private tickChickens(dt: number): void {
    for (const c of this.chickens) {
      if (!c.landed) {
        c.t += dt / CHICKEN.flightTime;
        const t = Math.min(1, c.t);
        c.mesh.position.lerpVectors(c.from, c.to, t);
        c.mesh.position.y += Math.sin(t * Math.PI) * 2.2;
        c.mesh.rotation.x += dt * 14;
        if (t >= 1) {
          c.landed = true;
          c.mesh.rotation.set(0, Math.random() * 6, Math.PI / 2);
          AUDIO.squeakFor(CHICKEN.squeakTime);
          const at = { x: c.to.x, z: c.to.z };
          let lured = 0;
          for (const g of this.guards) if (g.hear(at, this.grid, GUARD.chickenHearRadius, this.lockdown)) lured++;
          if (lured > 0) this.ui?.toast('SQUEAK!', lured === 1 ? 'A guard goes to check it out.' : `${lured} guards go to check it out.`, false, 1.2);
        }
      } else {
        c.life -= dt;
        c.mesh.scale.setScalar(1.4 + Math.max(0, Math.sin(c.life * 18)) * 0.25);
        if (c.life < -12) c.mesh.visible = false;
      }
    }
  }

  private tickEnding(dt: number): void {
    // Rex roars, the van drives off, then the result card.
    if (this.vanDriveT >= 0 && this.museum) {
      this.vanDriveT += dt;
      if (this.vanDriveT > 0.9 && this.roarT >= 0) {
        AUDIO.roar();
        this.thief?.addShake(0.9);
        this.roarT = -1;
      }
      if (this.vanDriveT > 1.4) {
        this.museum.van.position.z += dt * Math.min(16, (this.vanDriveT - 1.4) * 9);
      }
      // The thief rides along: hide them and let the camera follow the van out of the yard.
      if (this.thief) {
        if (this.vanDriveT > 0.5 && this.thief.visible) this.thief.visible = false;
        const v = this.museum.van.position;
        this.thief.setCinematicTarget(new THREE.Vector3(v.x, 0, v.z - 4.5));
      }
    }
    for (const g of this.guards) {
      g.tick(dt, { thief: { x: 999, z: 999 }, hidden: true, noiseRadius: 0, lockdown: false }, this.grid, 1);
    }
    this.endT -= dt;
    if (this.endT <= 0) {
      this.endT = -1;
      this.showResult();
    }
  }

  private animateProps(dt: number): void {
    for (const b of this.bones.values()) {
      if (b.state === 'pedestal') {
        const m = b.pedestal.getObjectByName('BoneModel');
        if (m) {
          m.rotation.y += dt * 0.6;
          m.position.y = 0.75 + Math.sin(this.time * 2 + b.spec.pos.x) * 0.08;
        }
        (b.beam.material as THREE.MeshBasicMaterial).opacity = 0.08 + (Math.sin(this.time * 3) + 1) * 0.04;
      }
      if (b.fly) {
        b.fly.t += dt / 0.7;
        const slot = REX_SLOTS[b.spec.id];
        const to = new THREE.Vector3(...slot.pos);
        const t = Math.min(1, b.fly.t);
        b.onTrailer.position.lerpVectors(b.fly.from, to, t);
        b.onTrailer.position.y += Math.sin(t * Math.PI) * 2.5;
        b.onTrailer.rotation.y = slot.rotY + (1 - t) * 6;
        if (t >= 1) {
          b.onTrailer.position.copy(to);
          b.onTrailer.rotation.y = slot.rotY;
          b.fly = null;
        }
      }
    }
    if (this.museum) {
      const pulse = 0.35 + (Math.sin(this.time * 3) + 1) * 0.15;
      for (const r of this.museum.plinthRings) (r.material as THREE.MeshBasicMaterial).opacity = pulse;
      // Rex wobbles on the trailer once complete.
      if (this.bankedCount() === BONES.length) {
        const skull = this.bones.get('skull')!.onTrailer;
        skull.rotation.z = Math.sin(this.time * 10) * 0.15;
      }
    }
  }

  private updatePrompt(): void {
    if (!this.thief || !this.ui) return;
    const t = this.thief;
    const p = this.thiefPos();
    const nb = this.nearestBone();
    this.ui.setTouchHot(nb && !t.carried ? 'grab' : !nb && !t.posing && this.nearestPlinth() >= 0 ? 'pose' : null);
    if (t.carried && rectContains(VAN_ZONE, p.x, p.z, 4)) {
      this.ui.setPrompt('\u2193', 'Bring it to the trailer');
      return;
    }
    const b = this.nearestBone();
    if (b) {
      if (t.carried) this.ui.setPrompt('E', 'Hands full: bank your bone first');
      else if (b.spec.id === 'skull' && this.skullLocked()) this.ui.setPrompt('E', `Skull locked: ${BONES.length - 1 - this.bankedCount()} bones still missing`);
      else this.ui.setPrompt('E', `Grab the ${b.spec.name}${b.spec.id === 'skull' ? ' (sets off the alarm!)' : ''}`);
      return;
    }
    if (t.posing) {
      this.ui.setPrompt('F', 'Hold still... you are art now. Move to leave.');
      return;
    }
    if (this.nearestPlinth() >= 0) {
      this.ui.setPrompt('F', 'Strike a pose (guards ignore statues)');
      return;
    }
    this.ui.setPrompt(null);
  }

  private updateHud(): void {
    if (!this.ui) return;
    const banked = new Set<BoneId>();
    for (const b of this.bones.values()) if (b.state === 'banked') banked.add(b.spec.id);
    this.ui.setBones(banked, this.thief?.carried ?? null, this.skullLocked());
    const lateNight = this.elapsed > RUN.nightLength - 60;
    this.ui.setStats(museumClock(this.elapsed, RUN.nightLength), this.haulValue(), this.chickensLeft, RUN.maxStrikes - this.strikes, lateNight);
    let goal: string;
    if (this.endInfo?.escaped) goal = 'Rex rides again. Nobody saw a thing. Probably.';
    else if (this.lockdown) goal = 'RUN! The main door is shutting. Follow the red arrow to the trailer.';
    else if (this.thief?.carried) goal = `Carry the ${this.bones.get(this.thief.carried)!.spec.name} out the back door to the trailer.`;
    else if (!this.skullLocked()) goal = 'Last piece: steal the skull from the Hall of Giants.';
    else goal = `Bones home: ${this.bankedCount()} / ${BONES.length}. Follow the gold arrow. The skull comes last.`;
    this.ui.setGoal(goal);
  }
}
