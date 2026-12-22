/**
 * Every tunable number for Steal a T-Rex lives here, grouped by system.
 * Units: metres, seconds, metres per second unless noted.
 */

// ============================================================================
// Run
// ============================================================================
export const RUN = {
  nightLength: 360,        // s until dawn ends the run
  maxStrikes: 3,           // busts allowed; the third ends the run
  startChickens: 2,        // rubber chickens at the start of a night
  chickensPerBone: 1,      // extra chickens granted for each bone banked
  resultDelay: 1.6,        // s between the end moment and the result card
} as const;

// ============================================================================
// Player
// ============================================================================
export const PLAYER = {
  walkSpeed: 5.6,          // m/s with empty hands
  sprintMultiplier: 1.45,  // Shift
  decelerationLambda: 22,  // crisp stop
  sprintNoiseRadius: 6.5,  // m: guards inside this hear a sprinting thief
  carryNoiseRadius: 3.5,   // m: a heavy bone rattles even at a walk
  interactRadius: 1.8,     // m to grab a bone or climb a plinth
  catchRadius: 1.05,       // m: a chasing guard this close makes the bust
} as const;

// ============================================================================
// Camera (top-down follow)
// ============================================================================
export const CAMERA = {
  height: 17,              // m above the thief
  back: 10.5,              // m behind (toward the screen bottom)
  fov: 50,                 // degrees
  lookAheadZ: -2.0,        // m: frame a little more of what is ahead (screen-up)
} as const;

// ============================================================================
// Guards
// ============================================================================
export const GUARD = {
  patrolSpeed: 2.4,        // m/s walking a beat
  investigateSpeed: 3.6,   // m/s going to a noise or a chicken
  chaseSpeed: 5.7,         // m/s chasing
  alarmChaseSpeed: 5.0,    // m/s during the final lockdown (so the getaway is winnable)
  turnRate: 7,             // rad/s body turn
  visionRange: 8.5,        // m flashlight reach
  visionHalfAngle: 0.56,   // rad (about 32 degrees)
  nearSenseRadius: 1.6,    // m: a guard notices anything this close, cone or not
  suspicionFar: 0.9,       // per s filled at the edge of the cone
  suspicionNear: 3.2,      // per s filled right in front of the lamp
  suspicionDecay: 0.45,    // per s drained when the thief is out of sight
  loseSightTime: 3.2,      // s without sight before a chase gives up
  searchTime: 3.0,         // s spent looking around at the last seen spot
  investigateTime: 3.2,    // s spent at a chicken or a noise
  chickenHearRadius: 12,   // m
  pauseAtWaypoint: 0.9,    // s a patrolling guard stands at each corner
} as const;

// ============================================================================
// Lasers in the gem vault
// ============================================================================
export const LASER = {
  onTime: 2.0,             // s beams are live
  offTime: 1.7,            // s beams are off
  warnTime: 0.45,          // s of flicker before they come back
  alarmTime: 7,            // s before the lasers can raise another alarm
  alarmRadius: 16,         // m: guards this close to a tripped laser come to look
} as const;

// ============================================================================
// Chicken (distraction)
// ============================================================================
export const CHICKEN = {
  throwDistance: 7,        // m ahead of the thief
  flightTime: 0.55,        // s in the air
  squeakTime: 3.5,         // s the chicken keeps squeaking where it lands
} as const;

// ============================================================================
// Final lockdown (after the skull is taken)
// ============================================================================
export const LOCKDOWN = {
  shutterDelay: 0.6,       // s before the main hall shutter starts to fall
  shutterTime: 2.4,        // s for the shutter to close
} as const;

// ============================================================================
// Upgrades earned by banking bones
// ============================================================================
export const UPGRADES = {
  sneakersAt: 2,           // bones banked to unlock Quiet Sneakers
  sneakersNoise: 0.5,      // sprint noise radius multiplier with sneakers
  trolleyAt: 4,            // bones banked to unlock the Bone Trolley
  trolleyBonus: 0.12,      // added to a heavy bone's carry speed factor
  adrenalineFactor: 0.86,  // carry speed factor floor during the lockdown
} as const;

// ============================================================================
// Scoring
// ============================================================================
export const SCORE = {
  ghostBonus: 25000,       // $ for a night with no chase at all
  timeBonusPerSecond: 120, // $ per second left before dawn
  bustPenalty: 15000,      // $ lost per bust
} as const;

// ============================================================================
// Colours (art direction palette)
// ============================================================================
export const PALETTE = {
  midnight: 0x0e1430,
  moon: 0x7d95ff,
  bone: 0xf2e6c9,
  boneShadow: 0xc9b58f,
  alarm: 0xff3b3b,
  gold: 0xffc94a,
  terracotta: 0xc4623a,
  jade: 0x2fb39a,
  guardNavy: 0x2f4aa0,
  wall: 0xe9e1d0,
  wallCap: 0xfff7e6,
} as const;
