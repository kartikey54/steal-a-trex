/**
 * The museum floor plan as plain data. No engine imports, so tests can load it.
 * Coordinates are metres on the ground plane: x is screen-right, z is screen-down
 * (the camera looks toward -z). The van waits in the yard south of the back door.
 */

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Vec2 { x: number; z: number }

export type BoneId = 'arms' | 'spine' | 'leftLeg' | 'ribs' | 'tail' | 'rightLeg' | 'skull';

export interface BoneSpec {
  id: BoneId;
  name: string;          // shown on the HUD and the placard
  placard: string;       // a one-line museum label, for fun
  pos: Vec2;             // where it rests on its pedestal
  speedFactor: number;   // carry speed multiplier (heavier is slower)
  heavy: boolean;        // heavy bones rattle when you walk
  value: number;         // $ added to the haul when banked
}

export interface GuardSpec {
  name: string;
  route: Vec2[];         // waypoints
  pingPong: boolean;     // walk the route back and forth instead of looping
}

export interface RoomSpec {
  name: string;
  rect: Rect;
  floor: number;         // floor colour
  floor2: number;        // checker colour
}

export const WALL_HEIGHT = 1.9;
export const WALL_THICK = 0.6;

/** Museum outer bounds. */
export const MUSEUM: Rect = { x0: -28, z0: -22, x1: 28, z1: 14 };
/** The yard with the van, outside the back door. */
export const YARD: Rect = { x0: -12, z0: 14, x1: 12, z1: 31 };
export const VAN_POS: Vec2 = { x: 0, z: 25.5 };
/** Solid footprint of the van and its trailer. */
export const VAN_BODY: Rect = { x0: -1.8, z0: 17.4, x1: 1.8, z1: 29.7 };
/** Standing inside this rectangle banks the carried bone. */
export const VAN_ZONE: Rect = { x0: -4.6, z0: 16.0, x1: 4.6, z1: 30 };
export const PLAYER_START: Vec2 = { x: 0, z: 15.0 };

export const ROOMS: RoomSpec[] = [
  { name: 'Grand Corridor', rect: { x0: -28, z0: 8, x1: 28, z1: 14 }, floor: 0x5a2230, floor2: 0x4a1b28 },
  { name: 'Aztec Gallery', rect: { x0: -28, z0: -22, x1: -10, z1: 8 }, floor: 0x8a4a30, floor2: 0x7a3f28 },
  { name: 'Hall of Giants', rect: { x0: -10, z0: -22, x1: 10, z1: 8 }, floor: 0x3a4256, floor2: 0x323a4c },
  { name: 'Storage', rect: { x0: 10, z0: -6, x1: 28, z1: 8 }, floor: 0x5d5a55, floor2: 0x55524d },
  { name: 'Gem Vault', rect: { x0: 10, z0: -22, x1: 28, z1: -6 }, floor: 0x1f4f55, floor2: 0x1a4449 },
];

/**
 * Wall segments as rectangles (already thick). Door gaps are the spaces between segments.
 * Built from centre lines with `hWall` / `vWall` so the gaps read clearly.
 */
function hWall(z: number, x0: number, x1: number): Rect {
  return { x0, z0: z - WALL_THICK / 2, x1, z1: z + WALL_THICK / 2 };
}
function vWall(x: number, z0: number, z1: number): Rect {
  return { x0: x - WALL_THICK / 2, z0, x1: x + WALL_THICK / 2, z1 };
}

export const WALLS: Rect[] = [
  // Outer shell. Back door gap at x -2..2 on the south wall.
  hWall(-22, -28.3, 28.3),
  hWall(14, -28.3, -2),
  hWall(14, 2, 28.3),
  vWall(-28, -22, 14),
  vWall(28, -22, 14),
  // Corridor wall with three doors: Aztec (-20..-17), Hall (-2..2), Storage (17..20).
  hWall(8, -28, -20),
  hWall(8, -17, -2),
  hWall(8, 2, 17),
  hWall(8, 20, 28),
  // Aztec | Hall wall, door at z -8..-5.
  vWall(-10, -22, -8),
  vWall(-10, -5, 8),
  // Hall | east wing wall, door into storage at z 1..4. No door into the vault.
  vWall(10, -22, 1),
  vWall(10, 4, 8),
  // Storage | vault wall, door at x 22..25.
  hWall(-6, 10, 22),
  hWall(-6, 25, 28),
  // Yard fence (low, but still blocks).
  vWall(-12, 14, 31),
  vWall(12, 14, 31),
  hWall(31, -12, 12),
];

/** The main hall door that the lockdown shutter closes. */
export const SHUTTER: Rect = { x0: -2, z0: 7.7, x1: 2, z1: 8.3 };

/** Solid exhibit blocks (pedestal bases, crates, display cases) that block movement and sight. */
export const BLOCKS: Rect[] = [
  // The van and trailer in the yard.
  VAN_BODY,
  // Hall of Giants: the empty T-Rex mount in the middle.
  { x0: -3.2, z0: -12.2, x1: 3.2, z1: -7.8 },
  // Hall of Giants: two side display cases.
  { x0: -8.6, z0: 0.5, x1: -6.4, z1: 2.5 },
  { x0: 6.4, z0: 0.5, x1: 8.6, z1: 2.5 },
  // Aztec gallery: statue plinths in a row (sight blockers).
  { x0: -21, z0: -9.5, x1: -19.4, z1: -7.9 },
  { x0: -16.6, z0: -9.5, x1: -15, z1: -7.9 },
  // Storage: crate stacks.
  { x0: 13, z0: -3.5, x1: 15.4, z1: -1.1 },
  { x0: 18.2, z0: -1.2, x1: 20.6, z1: 1.2 },
  { x0: 13, z0: 4.4, x1: 15.4, z1: 6.8 },
  // Gem vault: gem cases.
  { x0: 13.4, z0: -19.6, x1: 15.0, z1: -18.0 },
  { x0: 23.4, z0: -19.6, x1: 25.0, z1: -18.0 },
];

/** The laser fence across the gem vault (thin, does not block movement). */
export const LASER_FENCE: Rect = { x0: 10.3, z0: -12.25, x1: 27.7, z1: -11.75 };

export const BONES: BoneSpec[] = [
  { id: 'arms', name: 'Tiny Arms', placard: 'Left in the corridor. Nobody asked for them back.',
    pos: { x: 7, z: 12.4 }, speedFactor: 1.0, heavy: false, value: 8000 },
  { id: 'spine', name: 'Spine', placard: 'Seventy million years old. Still has good posture.',
    pos: { x: -24, z: -18.5 }, speedFactor: 0.86, heavy: false, value: 12000 },
  { id: 'leftLeg', name: 'Left Leg', placard: 'On loan to the Aztec wing. For some reason.',
    pos: { x: -14, z: 3.5 }, speedFactor: 0.82, heavy: false, value: 12000 },
  { id: 'ribs', name: 'Ribcage', placard: 'Heavy. Loud. Worth it.',
    pos: { x: 6.5, z: -18.5 }, speedFactor: 0.72, heavy: true, value: 16000 },
  { id: 'tail', name: 'Tail', placard: 'In storage after it knocked over a vase. Twice.',
    pos: { x: 25, z: 5.2 }, speedFactor: 0.86, heavy: false, value: 10000 },
  { id: 'rightLeg', name: 'Right Leg', placard: 'Kept in the vault. Behind lasers. Fancy.',
    pos: { x: 19.2, z: -18.8 }, speedFactor: 0.82, heavy: false, value: 14000 },
  { id: 'skull', name: 'Skull', placard: 'The crown jewel. Taking it sets off every alarm.',
    pos: { x: 0, z: -10 }, speedFactor: 0.72, heavy: true, value: 40000 },
];

/** Exhibit plinths where the thief can strike a pose and pass for art. */
export const PLINTHS: Vec2[] = [
  { x: -6.5, z: 5.5 },   // Hall, near the door
  { x: 8.4, z: -14.5 },  // Hall, by the ribcage
  { x: -8.4, z: -14.5 }, // Hall, west side
  { x: -26.4, z: -4 },   // Aztec, west wall
  { x: -13, z: -18 },    // Aztec, north
  { x: 21, z: -2.5 },    // Storage
  { x: 13, z: 12.8 },    // Corridor, east
  { x: -13, z: 12.8 },   // Corridor, west
  { x: 17, z: -20.4 },   // Vault, inside the lasers
];

export const GUARDS: GuardSpec[] = [
  { name: 'Gus', pingPong: true, route: [{ x: -24, z: 10.6 }, { x: 22, z: 10.6 }] },
  { name: 'Marta', pingPong: false, route: [
    { x: -24.5, z: -15 }, { x: -13.5, z: -15 }, { x: -13.5, z: 0 }, { x: -24.5, z: 0 },
  ] },
  { name: 'Otto', pingPong: false, route: [
    { x: -6, z: -16.5 }, { x: 6, z: -16.5 }, { x: 6, z: -4 }, { x: -6, z: -4 },
  ] },
  { name: 'Bea', pingPong: true, route: [
    { x: 16.5, z: 3 }, { x: 23.5, z: 3 }, { x: 23.5, z: -15.5 }, { x: 16.5, z: -15.5 },
  ] },
];

export function rectContains(r: Rect, x: number, z: number, pad = 0): boolean {
  return x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
}

export function rectCenter(r: Rect): Vec2 {
  return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
}

export function roomAt(x: number, z: number): RoomSpec | null {
  for (const room of ROOMS) {
    if (rectContains(room.rect, x, z)) return room;
  }
  return null;
}
