import { test } from "node:test";
import assert from "node:assert/strict";
import { GAIT, newFigureState, restPose, stepFigure } from "../public/js/figuremotion.js";

/** Runs a figure at one speed for ten seconds, once it has settled: strides a second, and its limbs at their fastest and widest. */
function watch(speed: number, hopper: boolean) {
  const s = newFigureState(7), pose = restPose();
  const m = { speed, turn: 0, inAir: false, flying: false, seated: false, hopper };
  const dt = 1 / 240;
  for (let t = 0; t < 3; t += dt) stepFigure(s, dt, m, pose);
  let strides = 0, last = s.phase, foot = pose.footSwing[0], arm = pose.armSwing[0];
  let footFast = 0, armFast = 0, footWide = 0, armWide = 0;
  for (let t = 0; t < 10; t += dt) {
    stepFigure(s, dt, m, pose);
    if (s.phase < last) strides++;
    last = s.phase;
    footFast = Math.max(footFast, Math.abs(pose.footSwing[0] - foot) / dt);
    armFast = Math.max(armFast, Math.abs(pose.armSwing[0] - arm) / dt);
    footWide = Math.max(footWide, Math.abs(pose.footSwing[0]));
    armWide = Math.max(armWide, Math.abs(pose.armSwing[0]));
    foot = pose.footSwing[0];
    arm = pose.armSwing[0];
    for (const v of [pose.lift, pose.pitch, pose.roll, pose.squash, pose.twist, pose.headPitch, pose.tailYaw]) assert.ok(Number.isFinite(v));
  }
  return { strides: strides / 10, footFast, armFast, footWide, armWide };
}

test("a figure's feet never go faster than GAIT allows, however fast it covers the ground", () => {
  for (const speed of [0.5, 2, 4.5, 8, 11, 15, 40]) {
    const walker = watch(speed, false), hopper = watch(speed, true);
    assert.ok(walker.strides <= GAIT.runCadence + 0.11, `walking at ${speed}: ${walker.strides} strides a second`);
    assert.ok(hopper.strides <= GAIT.hopRun + 0.11, `hopping at ${speed}: ${hopper.strides} hops a second`);
    if (speed <= 5.5) {
      assert.ok(walker.strides <= GAIT.walkCadence + 0.11, `walking at ${speed}: ${walker.strides} strides a second`);
      assert.ok(hopper.strides <= GAIT.hopWalk + 0.11, `hopping at ${speed}: ${hopper.strides} hops a second`);
    }
    // The widest a limb swings is what GAIT says, and no swing is a blur: under a turn and a half a second.
    assert.ok(walker.footWide <= GAIT.footRun + 1e-9 && walker.armWide <= GAIT.armRun + 1e-9);
    assert.ok(walker.footFast < 10 && walker.armFast < 10, `at ${speed}: foot ${walker.footFast}, arm ${walker.armFast} radians a second`);
  }
});

test("a walking figure takes about two steps a second and a running one about three", () => {
  const walk = watch(4.5, false), run = watch(11, false);
  assert.ok(Math.abs(walk.strides * 2 - GAIT.walkCadence * 2) < 0.25, `${walk.strides * 2} steps a second walking`);
  assert.ok(Math.abs(run.strides * 2 - GAIT.runCadence * 2) < 0.25, `${run.strides * 2} steps a second running`);
  assert.ok(walk.armWide < walk.footWide, "arms swing less than legs at a walk");
});

test("a figure standing still does not step, and one setting off leans into it", () => {
  const still = watch(0, false);
  assert.equal(still.strides, 0);
  assert.ok(still.footWide < 1e-6);
  const s = newFigureState(3), pose = restPose();
  stepFigure(s, 1 / 60, { speed: 4.5, turn: 0, inAir: false, flying: false, seated: false }, pose);
  assert.ok(pose.pitch > 0.05, "tips forward on the first step");
});
