/**
 * Builds the museum at runtime from the floor plan in `layout.ts`: floors, walls with colliders,
 * exhibit blocks, dressing from the engine's Sandbox asset library, lights, lasers and the van.
 */

import * as ENGINE from '@gnsx/genesys.js';
import * as THREE from 'three';

import { boxMesh, buildVan, checkerTexture, glowMat, mat, signTexture } from './art.js';
import { PALETTE } from './const.js';
import {
  BLOCKS, LASER_FENCE, MUSEUM, PLINTHS, ROOMS, Rect, SHUTTER, VAN_BODY, VAN_POS, Vec2, WALLS, WALL_HEIGHT, YARD,
} from './layout.js';

export interface MuseumHandles {
  root: ENGINE.SceneNode;
  laserBeams: THREE.Mesh[];
  laserGlow: THREE.PointLight | null;
  shutterVisual: THREE.Mesh;
  van: THREE.Group;
  plinthRings: THREE.Mesh[];
  alarmLights: THREE.PointLight[];
  skullDome: THREE.Mesh;
}

/** A static box collider + mesh. Everything solid in the museum goes through here. */
function solidBox(r: Rect, height: number, material: THREE.Material, y0 = 0): ENGINE.MeshNode {
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  const node = ENGINE.MeshNode.create({
    name: 'Solid',
    geometry: new THREE.BoxGeometry(w, height, d),
    material,
    position: new THREE.Vector3((r.x0 + r.x1) / 2, y0 + height / 2, (r.z0 + r.z1) / 2),
    physicsOptions: {
      enabled: true,
      motionType: ENGINE.PhysicsMotionType.Static,
      collisionProfile: ENGINE.DefaultCollisionProfile.BlockAll,
    },
  });
  node.castShadow = true;
  node.receiveShadow = true;
  return node;
}

function model(url: string, x: number, y: number, z: number, scale = 1, rotY = 0): ENGINE.ModelMeshNode {
  const node = ENGINE.ModelMeshNode.create({
    name: 'Prop',
    modelUrl: url,
    position: new THREE.Vector3(x, y, z),
    rotation: new THREE.Euler(0, rotY, 0),
    scale: new THREE.Vector3(scale, scale, scale),
  });
  return node;
}

function floorPlane(r: Rect, texture: THREE.Texture, y: number): THREE.Mesh {
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.35, metalness: 0.05 }));
  m.rotation.x = -Math.PI / 2;
  m.position.set((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2);
  m.receiveShadow = true;
  return m;
}

function placard(lines: string[], x: number, z: number, rotY = 0, w = 1.4): THREE.Group {
  const g = new THREE.Group();
  const stand = boxMesh(0.08, 0.9, 0.08, mat(0x30303a), 0, 0.45, 0);
  g.add(stand);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5), new THREE.MeshStandardMaterial({
    map: signTexture(lines, { border: '#8a6a2a' }), roughness: 0.6,
  }));
  face.position.set(0, 1.05, 0.05);
  face.rotation.x = -0.5;
  g.add(face);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

export function buildMuseum(world: ENGINE.World): MuseumHandles {
  const root = ENGINE.SceneNode.create({ name: 'Museum' });
  world.add(root);
  const deco = new THREE.Group();
  deco.name = 'Dressing';
  root.add(deco);

  // ---------------------------------------------------------------- Night sky (dome + stars + moon)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(220, 24, 12), new THREE.MeshBasicMaterial({ color: 0x0b1024, side: THREE.BackSide, fog: false }));
  deco.add(dome);
  const starPos: number[] = [];
  for (let i = 0; i < 600; i++) {
    const u = Math.random() * Math.PI * 2;
    const v = Math.random() * 0.45 + 0.05;
    const r = 200;
    starPos.push(Math.cos(u) * Math.cos(v * Math.PI) * r * 0 + Math.cos(u) * r * Math.cos(v), Math.sin(v) * r, Math.sin(u) * r * Math.cos(v));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  deco.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false })));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 12), new THREE.MeshBasicMaterial({ color: 0xf4f1df }));
  moon.position.set(-90, 120, -150);
  deco.add(moon);

  // ---------------------------------------------------------------- Floors
  // Night lawn around everything, then the yard asphalt and each room's tiles.
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), mat(0x1c2b22, { rough: 1 }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.02;
  lawn.receiveShadow = true;
  deco.add(lawn);
  deco.add(floorPlane(YARD, checkerTexture(0x4a4c55, 0x464851, 6, false), 0.0));
  for (const room of ROOMS) {
    const tiles = Math.max(2, Math.round((room.rect.x1 - room.rect.x0) / 4));
    deco.add(floorPlane(room.rect, checkerTexture(room.floor, room.floor2, tiles), 0.01));
  }
  // Yard markings: a painted arrow and bay lines toward the van.
  for (let i = 0; i < 4; i++) {
    deco.add(boxMesh(0.25, 0.02, 1.2, mat(0xe8d24a, { emissive: 0x3a3510 }), 0, 0.02, 15.5 + i * 0.0 - 0.0 + i * 0.0));
  }
  const bayL = boxMesh(0.15, 0.02, 13, mat(0xdddddd), -3.6, 0.02, 23.5);
  const bayR = boxMesh(0.15, 0.02, 13, mat(0xdddddd), 3.6, 0.02, 23.5);
  deco.add(bayL, bayR);

  // ---------------------------------------------------------------- Walls
  const wallMat = mat(PALETTE.wall, { rough: 0.85 });
  const capMat = mat(PALETTE.wallCap, { rough: 0.6, emissive: 0x2a2620 });
  for (const r of WALLS) {
    const isFence = r.z0 >= 14 && (r.x1 - r.x0 < 1 || r.z0 > 30);
    const h = isFence ? 1.1 : WALL_HEIGHT;
    const node = solidBox(r, h, isFence ? mat(0x45464f, { rough: 0.6, metal: 0.4 }) : wallMat);
    root.add(node);
    if (!isFence) {
      const cap = boxMesh(r.x1 - r.x0 + 0.06, 0.08, r.z1 - r.z0 + 0.06, capMat, (r.x0 + r.x1) / 2, h + 0.04, (r.z0 + r.z1) / 2);
      cap.castShadow = false;
      deco.add(cap);
    }
  }
  // Door frames (gold trim) on the three corridor doors and the back door.
  const trim = mat(PALETTE.gold, { rough: 0.35, metal: 0.7 });
  for (const [x0, x1, z] of [[-20, -17, 8], [-2, 2, 8], [17, 20, 8], [-2, 2, 14]] as const) {
    deco.add(boxMesh(0.2, 2.3, 0.7, trim, x0, 1.15, z));
    deco.add(boxMesh(0.2, 2.3, 0.7, trim, x1, 1.15, z));
    deco.add(boxMesh(x1 - x0 + 0.2, 0.2, 0.7, trim, (x0 + x1) / 2, 2.3, z));
  }

  // ---------------------------------------------------------------- Exhibit blocks
  const plinthMat = mat(0xd9d2c2, { rough: 0.5 });
  const caseMat = mat(0x9fd8ff, { rough: 0.05, metal: 0.2, transparent: true, opacity: 0.35 });
  const crateMat = mat(0x9a6b3c, { rough: 0.9 });
  for (const r of BLOCKS) {
    if (r === VAN_BODY) {
      // The van has its own model; give it an invisible collider.
      const node = solidBox(r, 2.5, new THREE.MeshBasicMaterial({ visible: false }));
      node.castShadow = false;
      root.add(node);
      continue;
    }
    const inStorage = r.x0 >= 10 && r.z0 >= -6;
    const node = solidBox(r, inStorage ? 1.4 : 0.9, inStorage ? crateMat : plinthMat);
    root.add(node);
  }
  // Storage crates get a second, smaller crate on top and stencils.
  for (const r of BLOCKS) {
    if (r.x0 >= 10 && r.z0 >= -6 && r !== VAN_BODY) {
      deco.add(boxMesh(1.3, 0.9, 1.3, crateMat, (r.x0 + r.x1) / 2 + 0.3, 1.85, (r.z0 + r.z1) / 2 - 0.2));
    }
  }

  // Hall of Giants: the empty T-Rex mount with its sign and the skull under a glass dome.
  const mountTop = boxMesh(6.6, 0.12, 4.6, mat(0x2b2b36, { rough: 0.4, metal: 0.3 }), 0, 0.96, -10);
  deco.add(mountTop);
  const mountSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.1), new THREE.MeshStandardMaterial({
    map: signTexture(['TYRANNOSAURUS REX', 'Temporarily away for cleaning'], { w: 768, h: 200, border: '#8a6a2a' }),
    roughness: 0.6,
  }));
  mountSign.position.set(0, 0.5, -7.74);
  deco.add(mountSign);
  // Steel posts where the skeleton used to stand.
  for (const [x, z] of [[-2, -10], [0.5, -10], [2.2, -9.4]]) {
    deco.add(boxMesh(0.1, 2.4, 0.1, mat(0x777788, { metal: 0.8, rough: 0.3 }), x, 2.2, z));
  }
  const skullDome = new THREE.Mesh(new THREE.SphereGeometry(1.25, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), caseMat);
  skullDome.position.set(0, 1.02, -10);
  deco.add(skullDome);

  // Side display cases in the hall with crystal skulls (a joke: the wrong skull).
  for (const x of [-7.5, 7.5]) {
    const glass = boxMesh(2.0, 1.1, 1.8, caseMat, x, 1.45, 1.5);
    glass.castShadow = false;
    deco.add(glass);
    root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Crystal_Skull.glb', x, 0.95, 1.5, 0.6));
  }
  deco.add(placard(['Crystal Skull', 'Not the skull you want.'], -7.5, 3.4, 0));

  // ---------------------------------------------------------------- Dressing from the Sandbox library
  // Aztec gallery.
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_AztecStatue.glb', -20.2, 0.9, -8.7, 0.9));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_AztecStatue.glb', -15.8, 0.9, -8.7, 0.9));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Crystal_Calendar_01.glb', -27.4, 0, -12, 1.0, Math.PI / 2));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Claypot_01.glb', -27, 0, 5.5, 1.0));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Claypot_02.glb', -27, 0, 6.8, 1.0));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Claypot_03.glb', -11, 0, -21, 1.0));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Wall_Deco_01.glb', -19, 0, -21.4, 1.0));
  deco.add(placard(['Aztec Gallery', 'Please do not touch the gods.'], -18.5, 6.4, 0));
  // Hall of Giants.
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Rubble_Skeleton_01.glb', -8.6, 0, -20.5, 1.0));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Dungeon/SM_SB_Pillar.glb', -9.2, 0, 7.2, 1.0));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Dungeon/SM_SB_Pillar.glb', 9.2, 0, 7.2, 1.0));
  // Storage.
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_TreasureChest.glb', 26.6, 0, -4.6, 1.0, -Math.PI / 2));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Dungeon/SM_SB_IronBucket.glb', 11, 0, 7.2, 1.0));
  // Gem vault: gold piles and gem cases.
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Goldpile_01.glb', 14.2, 0.9, -18.8, 0.7));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_Goldpile_02.glb', 24.2, 0.9, -18.8, 0.7));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Decorations/SM_SB_TreasureChestSmall.glb', 27.2, 0, -21.2, 1.0, -Math.PI / 2));
  deco.add(placard(['Gem Vault', 'Lasers on a timer. Watch them.'], 23.5, -7.2, 0));
  // Corridor: benches and potted plants.
  for (const x of [-22, -8, 8]) {
    deco.add(boxMesh(2.2, 0.45, 0.6, mat(0x5b3b28, { rough: 0.6 }), x, 0.25, 13.1));
  }
  root.add(model('@engine/assets/models/demo/SandboxAsset/Foliage/SM_SB_ElephantEar01.glb', -26.8, 0, 13, 0.8));
  root.add(model('@engine/assets/models/demo/SandboxAsset/Foliage/SM_SB_ElephantEar01.glb', 26.8, 0, 9, 0.8));
  deco.add(placard(['Lost & Found', 'Unclaimed since 1998.'], 25.6, 10.0, 0, 1.2));

  // Yard: trees and a lamp-post.
  for (const [x, z] of [[-9, 18], [9, 19], [-9, 28], [9.5, 28.5]]) {
    root.add(model('@engine/assets/models/demo/SandboxAsset/Trees/SM_SB_CaribbeanPine_01.glb', x, 0, z, 0.8));
  }
  for (const [x, z] of [[-40, -10], [40, 0], [-36, 22], [36, 24], [0, -32], [-20, -34], [22, -33]]) {
    root.add(model('@engine/assets/models/demo/SandboxAsset/Trees/SM_SB_KapokTree_01.glb', x, 0, z, 1.2));
  }

  // ---------------------------------------------------------------- Pose plinths
  const plinthRings: THREE.Mesh[] = [];
  const ringGeo = new THREE.RingGeometry(0.55, 0.75, 32);
  ringGeo.rotateX(-Math.PI / 2);
  for (const p of PLINTHS) {
    const base = boxMesh(1.2, 0.3, 1.2, mat(0xf0ead8, { rough: 0.4 }), p.x, 0.15, p.z);
    deco.add(base);
    const ring = new THREE.Mesh(ringGeo, glowMat(PALETTE.moon, 0.5));
    ring.position.set(p.x, 0.32, p.z);
    deco.add(ring);
    plinthRings.push(ring);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3), new THREE.MeshStandardMaterial({
      map: signTexture(['EMPTY PLINTH', 'pose here [F]'], { w: 384, h: 128 }), roughness: 0.6,
    }));
    sign.position.set(p.x, 0.16, p.z + 0.61);
    deco.add(sign);
  }

  // ---------------------------------------------------------------- Lasers
  const laserBeams: THREE.Mesh[] = [];
  const beamMat = glowMat(PALETTE.alarm, 0.9);
  for (const y of [0.35, 0.8, 1.25, 1.7]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(LASER_FENCE.x1 - LASER_FENCE.x0, 0.05, 0.05), beamMat);
    beam.position.set((LASER_FENCE.x0 + LASER_FENCE.x1) / 2, y, (LASER_FENCE.z0 + LASER_FENCE.z1) / 2);
    deco.add(beam);
    laserBeams.push(beam);
  }
  for (const x of [LASER_FENCE.x0 - 0.05, LASER_FENCE.x1 + 0.05]) {
    deco.add(boxMesh(0.25, 2.0, 0.25, mat(0x2a2a33, { metal: 0.6, rough: 0.3 }), x, 1.0, -12));
  }
  const laserGlow = new THREE.PointLight(PALETTE.alarm, 6, 9, 2);
  laserGlow.position.set(19, 1.2, -12);
  deco.add(laserGlow);

  // ---------------------------------------------------------------- Shutter (visual; collider added at lockdown)
  const shutterVisual = boxMesh(SHUTTER.x1 - SHUTTER.x0, 2.2, 0.25, mat(0x5a5f6b, { metal: 0.7, rough: 0.35 }), 0, 4.6, 8);
  for (let i = 0; i < 6; i++) {
    shutterVisual.add(boxMesh(1.0, 0.02, 1.2, mat(0x3c4048), 0, -0.45 + i * 0.18, 0));
  }
  deco.add(shutterVisual);
  shutterVisual.visible = false;

  // ---------------------------------------------------------------- Van
  const van = buildVan();
  van.position.set(VAN_POS.x, 0, VAN_POS.z);
  deco.add(van);
  const vanLight = new THREE.PointLight(0xffd27a, 120, 20, 1.5);
  vanLight.position.set(0, 5, 20.5);
  const yardLamp = new THREE.PointLight(0xffe2b0, 60, 16, 1.5);
  yardLamp.position.set(-7, 5, 26);
  deco.add(yardLamp);
  root.add(model('@engine/assets/models/demo/SandboxAsset/Dungeon/SM_SB_Pillar.glb', -7, 0, 26.6, 0.6));
  deco.add(vanLight);

  // ---------------------------------------------------------------- Lighting
  // Moonlight comes from the scene's directional light (tinted in the scene file). Add a cool sky
  // fill and a few warm exhibit lamps so each room reads as a place.
  const hemi = new THREE.HemisphereLight(0x6a7ed8, 0x241a2a, 1.6);
  deco.add(hemi);
  const lamp = (x: number, z: number, color: number, intensity: number, dist: number): void => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, 4.2, z);
    deco.add(l);
  };
  lamp(0, -10, 0xffd9a0, 30, 16);   // over the mount
  lamp(-19, -6, 0xffb27a, 22, 16);  // Aztec
  lamp(19, 1, 0xd8e4ff, 14, 13);    // storage
  lamp(19, -18, 0x7affe0, 34, 16);  // vault
  lamp(19, -9, 0x9fe8ff, 14, 10);   // vault, by the lasers
  lamp(-14, 11, 0xffc890, 10, 14);  // corridor west
  lamp(14, 11, 0xffc890, 10, 14);   // corridor east

  // Alarm lights: dark until the lockdown, then they pulse red.
  const alarmLights: THREE.PointLight[] = [];
  for (const [x, z] of [[0, 9], [-3, -6]] as const) {
    const l = new THREE.PointLight(PALETTE.alarm, 0, 30, 1.6);
    l.position.set(x, 3.5, z);
    deco.add(l);
    alarmLights.push(l);
  }

  // A soft outline of the museum roof edge for scale (thin dark band on the outer walls).
  const outline = boxMesh(MUSEUM.x1 - MUSEUM.x0 + 1.2, 0.04, 0.3, mat(0x151520), 0, WALL_HEIGHT + 0.1, MUSEUM.z0);
  deco.add(outline);

  return { root, laserBeams, laserGlow, shutterVisual, van, plinthRings, alarmLights, skullDome };
}

/** Collider for the closed shutter (added once it lands). */
export function shutterCollider(): ENGINE.MeshNode {
  return solidBox(SHUTTER, 2.2, new THREE.MeshBasicMaterial({ visible: false }));
}

export function vec(p: Vec2, y = 0): THREE.Vector3 {
  return new THREE.Vector3(p.x, y, p.z);
}
