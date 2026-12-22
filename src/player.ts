/**
 * The thief: the player's own avatar on a top-down follow camera.
 * Carries one bone at a time above their head, can sprint, throw chickens and pose on plinths.
 */

import * as ENGINE from '@gnsx/genesys.js';
import * as THREE from 'three';

import { buildBone, signTexture } from './art.js';
import { CAMERA, PLAYER } from './const.js';
import { BoneId } from './layout.js';

@ENGINE.GameClass()
export class ThiefPawn extends ENGINE.DefaultCharacterPawn {
  public carried: BoneId | null = null;
  public posing = false;
  public sprinting = false;
  public controlEnabled = false;
  public facing = new THREE.Vector3(0, 0, -1);
  private carryNode: THREE.Group | null = null;
  private poseSign: THREE.Sprite | null = null;
  private cam: THREE.PerspectiveCamera | null = null;
  private camOffset = new THREE.Vector3(0, CAMERA.height, CAMERA.back);
  private shake = 0;
  private bobT = 0;

  public override initialize(options?: ENGINE.CharacterPawnOptions): void {
    super.initialize({ useAvatarAppearance: true, ...options });
    // A soft cyan ring under the thief so they always read against dark floors.
    const ringGeo = new THREE.RingGeometry(0.55, 0.8, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color: 0x5ff2ff, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    ring.name = 'ThiefMarker';
    ring.position.y = -0.86;
    ring.renderOrder = 6;
    this.add(ring);
    this.marker = ring;
    // A small fill light that follows the thief so the avatar is never a silhouette.
    const fill = new THREE.PointLight(0x9fd8ff, 6, 6, 2);
    fill.name = 'ThiefFill';
    fill.position.set(0, 2.2, 1.2);
    this.add(fill);
  }

  private marker: THREE.Mesh | null = null;

  protected override createMovementNode(): ENGINE.BasePawnMovementNode {
    return ENGINE.CharacterMovementNode.create({
      name: 'MovementNode',
      maxSpeed: PLAYER.walkSpeed,
      decelerationLambda: PLAYER.decelerationLambda,
      jumpSpeed: 9,
      lookRightSpeed: 0,
      lookUpSpeed: 0,
    });
  }

  protected override setupCamera(): THREE.Camera {
    const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, ENGINE.CAMERA_NEAR, ENGINE.CAMERA_FAR);
    camera.name = 'Camera';
    camera.position.copy(this.camOffset);
    camera.lookAt(0, 0, CAMERA.lookAheadZ);
    this.baseQuat = camera.quaternion.clone();
    this.add(camera);
    this.cam = camera;
    return camera;
  }

  /** Turn the visual (never the root) to face a world direction. */
  public faceDirection(dir: THREE.Vector3): void {
    if (dir.x * dir.x + dir.z * dir.z < 1e-4) return;
    this.facing.set(dir.x, 0, dir.z).normalize();
    this.visualNode?.rotation.set(0, Math.atan2(dir.x, dir.z) - this.rotation.y, 0);
  }

  public get moveNode(): ENGINE.CharacterMovementNode | null {
    const mn = this.movementNode;
    return mn instanceof ENGINE.CharacterMovementNode ? mn : null;
  }

  public speed(): number {
    const mn = this.moveNode;
    if (!mn) return 0;
    const { forward, right } = mn.getVelocities();
    return Math.hypot(forward, right);
  }

  /** Recompute the speed multipliers from state (carry weight, sprint, pose, control). */
  public applySpeed(carryFactor: number): void {
    const mn = this.moveNode;
    if (!mn) return;
    mn.speedMultipliers.set('carry', carryFactor);
    mn.speedMultipliers.set('sprint', this.sprinting && !this.posing ? PLAYER.sprintMultiplier : 1);
    mn.speedMultipliers.set('lock', this.controlEnabled && !this.posing ? 1 : 0);
  }

  public setCarry(id: BoneId | null): void {
    if (this.carryNode) {
      this.remove(this.carryNode);
      this.carryNode = null;
    }
    this.carried = id;
    if (!id) return;
    const g = buildBone(id);
    const holder = new THREE.Group();
    holder.add(g);
    const big = id === 'skull' || id === 'ribs';
    g.scale.setScalar(big ? 0.7 : 0.8);
    g.position.set(id === 'skull' ? -0.4 : 0, 0, 0);
    holder.position.set(0, 2.15, 0);
    this.add(holder);
    this.carryNode = holder;
  }

  public setPose(on: boolean): void {
    this.posing = on;
    if (on && !this.poseSign) {
      const sign = new THREE.Sprite(new THREE.SpriteMaterial({
        map: signTexture(['"Untitled (Burglar)"', 'Mixed media, tonight'], { w: 512, h: 176, border: '#8a6a2a' }),
        depthTest: false,
      }));
      sign.name = 'PosePlacard';
      sign.scale.set(2.2, 0.76, 1);
      sign.position.set(0, -0.2, 1.3);
      sign.renderOrder = 25;
      this.add(sign);
      this.poseSign = sign;
    }
    if (this.poseSign) this.poseSign.visible = on;
    if (this.visualNode) this.visualNode.scale.setScalar(on ? 1.06 : 1);
  }

  /** Point the camera at a world position (the departing van) instead of the thief; null to return. */
  public setCinematicTarget(target: THREE.Vector3 | null): void {
    this.cinematic = target ? target.clone() : null;
  }

  private cinematic: THREE.Vector3 | null = null;
  private cinTarget = new THREE.Vector3(0, CAMERA.height, CAMERA.back);
  private baseQuat: THREE.Quaternion | null = null;

  public addShake(amount: number): void {
    this.shake = Math.min(1, this.shake + amount);
  }

  public override tickPrePhysics(dt: number): void {
    super.tickPrePhysics(dt);
    const mn = this.moveNode;
    if (!mn) return;
    const { forward, right } = mn.getVelocities();
    if (Math.hypot(forward, right) > 0.2) {
      this.faceDirection(new THREE.Vector3(right, 0, -forward).applyQuaternion(this.quaternion));
    }
    if (this.marker) {
      const m = this.marker.material as THREE.MeshBasicMaterial;
      m.color.setHex(this.posing ? 0xffc94a : this.sprinting ? 0xff8a5f : 0x5ff2ff);
      this.marker.scale.setScalar(1 + Math.sin(performance.now() * 0.006) * 0.06);
    }
    // Carried bone sways with the stride.
    if (this.carryNode) {
      this.bobT += dt * (2 + this.speed() * 1.5);
      this.carryNode.position.y = 2.15 + Math.abs(Math.sin(this.bobT)) * 0.12;
      this.carryNode.rotation.z = Math.sin(this.bobT * 0.5) * 0.08;
      this.carryNode.rotation.y = Math.atan2(this.facing.x, this.facing.z) - Math.PI / 2;
    }
    // Camera: fixed angle above, with a little shake.
    if (this.cam) {
      this.shake = Math.max(0, this.shake - dt * 2.2);
      const s = this.shake * this.shake * 0.5;
      const base = this.camOffset.clone();
      if (this.cinematic) {
        // Swing to a low three-quarter view so Rex reads in profile on the trailer.
        const here = this.getWorldPosition(new THREE.Vector3());
        const local = this.cinematic.clone().sub(here);
        this.cinTarget.lerp(local.clone().add(new THREE.Vector3(-10, 6.5, -3)), 1 - Math.exp(-dt * 2.5));
        base.copy(this.cinTarget);
      } else {
        this.cinTarget.copy(this.camOffset);
      }
      this.cam.position.set(
        base.x + (Math.random() - 0.5) * s,
        base.y + (Math.random() - 0.5) * s,
        base.z + (Math.random() - 0.5) * s,
      );
      if (this.cinematic) {
        const look = this.cinematic.clone();
        look.y = 2.2;
        this.cam.lookAt(look);
      } else if (this.baseQuat) {
        this.cam.quaternion.copy(this.baseQuat);
      }
    }
  }

  protected override getAnimationParameters(): Record<string, unknown> {
    const params = super.getAnimationParameters() as Record<string, unknown>;
    const mn = this.moveNode;
    if (!mn) return params;
    const speed = this.posing ? 0 : this.speed();
    return { ...params, forward: speed > 0.01 ? speed : 0, back: 0, left: 0, right: 0 };
  }
}
