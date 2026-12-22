# Steal a T-Rex

A museum at midnight. A T-Rex in pieces. One very bad idea.

You sneak into the Natural History Museum and steal a dinosaur, one bone at a time. Each bone goes out the back door and onto your trailer, where Rex slowly comes back together. Take the skull last. That sets off every alarm in the building.

Made with The Sandbox Studio for the "Steal a..." game jam.

**Play it:** https://studio.sandbox.game/play/4f80a96b-42d2-41d1-8841-51dbbdbec574

![Title screen](docs/title.jpg)

## How to play

| Key | Does |
| --- | --- |
| WASD | sneak |
| Shift | sprint (guards hear it) |
| E | grab a bone |
| F | strike a pose on an empty plinth |
| Q | throw a squeaky rubber chicken |
| Esc or P | pause |

On a phone or tablet: drag anywhere on the left half to move, and use the GRAB, POSE, CHICKEN and RUN buttons on the right.

1. Follow the gold arrow at your feet. It always points to the nearest bone, and turns green when it is time to head for the trailer.
2. Stay out of the flashlight cones. Walls block a guard's view.
3. Carry each bone out the back door to the trailer. Heavy ones slow you down and rattle.
4. Each bone you bank gives you another rubber chicken, and the camera stops to show Rex growing on the trailer. The guards walk a little faster each time.
5. When six bones are on the trailer, steal the skull. The main door shuts. Find another way out.

You have three lives and until 6 AM.

![The gold arrow points to the next bone](docs/arrow.png)

![Rex leaves on the trailer](docs/getaway.png)

## The tricks

- **Pose.** Stand on an empty plinth and press F. You are now art. Guards walk right past.
- **Chicken.** Throw it and it squeaks. Nearby guards go and look.
- **Lasers.** The vault fence runs on a timer. Cross when it flickers off.
- **Upgrades.** Bank two bones for Quiet Sneakers (sprinting is half as loud). Bank four for the Bone Trolley (heavy bones slow you less).
- **Lockdown.** Chickens still work on guards in a chase, and a statue fools the cameras too.
- **New nights.** From the second night the curators move the bones and the guards start from different corners.
- **Ghost.** Finish without a single chase for a big bonus and an S grade.

## How it is built

The whole museum is described as data in `src/layout.ts`: rooms, walls, blocks, bones, plinths and guard beats. The game builds the level from that data when it starts, so the same file drives the art, the colliders, the guards' sight lines and the tests.

```mermaid
flowchart LR
  L[layout.ts\nfloor plan] --> M[museum.ts\nfloors, walls, props, lights]
  L --> G[logic.ts\nwalk grid, sight, paths, score]
  G --> Gu[guard.ts\npatrol, suspect, chase, search]
  M --> GM[game-mode.ts\nrun state, bones, lasers, lockdown]
  Gu --> GM
  P[player.ts\navatar thief, camera] --> GM
  GM --> UI[ui.ts\ntitle, HUD, map, result]
  GM --> A[audio.ts\nsynth music and sounds]
```

- Guards walk a beat, sweep their torch at corners, fill a suspicion meter when they see you, chase, then search where they lost you. Each torch cone is rebuilt from rays several times a second, so the light you see stops at walls exactly where the guard's sight does.
- Paths use a half-metre grid with line-of-sight smoothing, so guards take sensible routes around exhibits.
- All sound is made live with Web Audio: a sneaky pizzicato bed that speeds up in a chase, a siren for the lockdown, and a rubber chicken.
- Models are built in code from simple blocks, to match The Sandbox's voxel look. Room dressing comes from the engine's Sandbox asset library.

## Run it

Open the project in The Sandbox Studio and press Play. Or from a terminal:

```
pnpm install
pnpm test      # vision, level reachability, scoring and save tests
pnpm build
```
