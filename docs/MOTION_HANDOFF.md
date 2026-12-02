# Earthwalk: slower, cuter character motion

Handoff for Claude Code. These changes are on the `cuter-motion` branch, made from commit `c89ae5f`.

## Why

Jason's feedback: the characters move too fast, their limbs swing too much, and the motion needs to be cuter and more natural.

Measured from the code before the change:

| Character | Speed | Footfalls per second | Limb swing each way |
|---|---|---|---|
| Player figure, walking | 4.5 m/s | 4.8 | arms 34°, feet 32° |
| Player figure, running | 11 m/s | 6.6 | arms 63°, feet 52° |
| Chicken | 1.1 m/s | 10 | 32° |
| Squirrel | 1.5 m/s | 15 | 32° |
| Mouse | 1.2 m/s | 24 | 32° |

A pleasant cartoon walk is about 2 footfalls a second and a run 3 to 4. The causes were: the feet were locked to ground speed, every limb was a pure sine wave with arms and legs in exact opposition, and every animal used the same leg swing whatever its size.

## What changed

**Player figures** (`server/public/js/figuremotion.js`, mirrored in `game/Source/EarthWalk/EarthAnimalFigure.cpp`)

- The pace of the feet is capped: 2.0 footfalls a second walking, 3.2 running. Hoppers: 1.5 hops a second walking, 2.2 running. Below the cap the feet still match the ground.
- Arm swing is 16° walking and 34° running. Foot swing is 24° and 36°.
- Arms, tail and head nod trail the feet by a fraction of the stride.
- Swings hold briefly at each end and move quickly through the middle.
- The body squashes 4% as a foot lands and stretches 4% at the top of the step. The bob at a walk is 4.5 cm (was 3 cm).
- The figure tips forward about 6° setting off and rocks back about 2° stopping. The walk fades in and out more slowly.

**Animals** (`server/public/js/lifemotion.js` and `life.js`, mirrored in `EarthLifeMotion.h` and `EarthLife.cpp`)

- New `legGait(strideM, pace)` and `legSwing(phase)`. An animal whose legs would go faster than 2.5 strides a second at the quickest point of its walk gets a longer stride and a smaller leg swing.
- Result: chicken, mouse, squirrel, dog, cat, rabbit and frog all average 3.3 footfalls a second. Swing is 10° for a mouse, 15° for a chicken, 26° for a cow. Cows, sheep and other large animals keep their own stride.
- `creatureAt` is untouched. Where an animal is at a given time has not changed, so players still agree and the life test vectors are unaffected.

## Tuning

All the numbers are in two tables. Change a value in the JavaScript and the matching constant in the C++.

| Table | JavaScript | C++ |
|---|---|---|
| Player figures | `GAIT` in `figuremotion.js` | `EarthGait` in `EarthAnimalFigure.cpp` |
| Animals | `LEGS` in `lifemotion.js` | `EarthLife::Legs` in `EarthLifeMotion.h` |

Each entry has a comment saying what it does and what the old value was. The ones most likely to need adjusting:

| Want | Change |
|---|---|
| Slower or faster steps | `walkCadence`, `runCadence` (strides a second; a stride is two footfalls) |
| Less or more arm swing | `armWalk`, `armRun` (radians) |
| Bouncier | `bobWalk`, `bobRun`, `squash` |
| More waddle | `waddle` |
| Small animals calmer | lower `LEGS.maxCadence`, lower `LEGS.minSwing` |
| Back to the old pendulum swing | `hold: 0` |

`/figures.html` on the server shows the six player animals doing each move. Use it to judge changes by eye.

## Not verified

- **Nobody has watched this.** The values were chosen from animation convention and checked numerically (step rate, swing angles, no NaN). They have not been seen in motion. Expect to adjust them.
- **The C++ has not been compiled.** It is a line-for-line port of the JavaScript, written without an Unreal build. Compile it and fix any errors.
- **Tests.** `npm run typecheck` passes. `npm test`: 340 pass, 0 fail, 16 cancelled. The 16 are map-download and guide tests that did not complete in the sandbox this was written in. Confirm they pass on a normal machine. One test was added to `life.test.ts` for the animal leg rule.

## Known trade-off

At a 4.5 m/s walk with 2 footfalls a second, each step covers more ground than a 1.4 m figure's legs could reach, so the feet glide slightly. The alternative is lowering `WALK` and `RUN` in `player.js`, which changes how the game plays. That is Jason's decision and this branch does not touch it.

## Left for Claude Code

- Compile the Unreal game and fix any errors in the three C++ files.
- Follow the repo's usual steps for a change like this (version, release notes) if it has them.
- Optional: a test that steps `stepFigure` at walk and run speed and asserts the footfall rate stays under the `GAIT` caps, so the rate cannot drift again without a test failing.
