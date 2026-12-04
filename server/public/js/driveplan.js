// Being driven somewhere (a taxi, your own car): how fast, and what the camera at the roadside sees.
// Sums only, with nothing of the scene in them, so the Windows game's EarthDrivePlan.h can keep to the same
// numbers and the tests can try them.

/**
 * The paces of a drive: so many times the road's own speed. The keys 1 and 2 step down and up them while
 * the car drives. (At the top ones the world is built as fast as the car arrives, and it waits when it is not.)
 */
export const DRIVE_PACES = [0.25, 0.5, 1, 2, 4, 8];
const PACE_WORDS = ["at a crawl", "slowly", "at the road's own speed", "fast", "very fast", "really fast"];

/** The pace a step slower (`by` -1) or faster (1) than `pace`, among DRIVE_PACES. */
export function drivePaceStep(pace, by) {
  let at = 2;
  for (let i = 0; i < DRIVE_PACES.length; i++) if (Math.abs(DRIVE_PACES[i] - pace) < Math.abs(DRIVE_PACES[at] - pace)) at = i;
  return DRIVE_PACES[Math.min(DRIVE_PACES.length - 1, Math.max(0, at + by))];
}

/** A pace in words: "fast". */
export const drivePaceWords = (pace) => PACE_WORDS[DRIVE_PACES.indexOf(drivePaceStep(pace, 0))];

/**
 * The road's speed `along` metres down a way, in metres a second: `dist` is how far along the way each of
 * its points is, and `kmh` the speed the server gave for each (docs/PROTOCOL.md, "Doing as asked": `v`).
 */
export function speedAt(dist, kmh, along) {
  const n = Math.min(dist.length, kmh.length);
  if (n === 0) return 0;
  if (along <= dist[0]) return kmh[0] / 3.6;
  if (along >= dist[n - 1]) return kmh[n - 1] / 3.6;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] <= along) lo = mid; else hi = mid;
  }
  const span = dist[hi] - dist[lo];
  const f = span > 0 ? (along - dist[lo]) / span : 0;
  return (kmh[lo] + (kmh[hi] - kmh[lo]) * f) / 3.6;
}

/** A car pulls away at this many metres a second squared and brakes at that many, times the pace it is driven at. */
export const DRIVE_PULL = 3;
export const DRIVE_BRAKE = 7;

/** The car's speed a moment (`dt` seconds) on: towards `want`, no quicker than a car gathers and sheds speed. */
export function easeSpeed(now, want, dt, pace = 1) {
  const quick = Math.max(1, pace);
  return want > now ? Math.min(want, now + DRIVE_PULL * quick * dt) : Math.max(want, now - DRIVE_BRAKE * quick * dt);
}

/** A drive faster than the road comes down to the road's own speed over its last so many metres, so that it arrives and does not shoot past. */
export const DRIVE_ARRIVE_M = 150;

/** The pace a drive goes at with `left` metres of its way to go: the pace chosen, less towards the end of the last leg (`more`: this is not the last). */
export const arrivePace = (pace, left, more) => (more || pace <= 1 || left >= DRIVE_ARRIVE_M ? pace : 1 + ((pace - 1) * Math.max(0, left)) / DRIVE_ARRIVE_M);

/** A driven car pulls out this far from its lane to go by a slower one, and is out or back in about a second. */
export const PASS_M = 2.9;
export const PASS_EASE = 2.5;

/** At the end of a leg, or where the world is not built yet, a driven car waits this long before it does the rest in one jump. */
export const DRIVE_WAIT_S = 45;

/** How many places of its way a driven car looks at, between itself and as far ahead as it looks, for world that is not built yet. */
export const UNBUILT_LOOKS = 6;
/** It looks as far ahead as it drives in so many seconds, and waits when the world is unbuilt within so many metres. */
export const EDGE_LOOK_S = 2;
export const EDGE_STOP_M = 12;
/**
 * How fast a driven car may go with `left` metres of built world ahead of it, in metres a second: no faster than
 * it can stop from before the edge. So it eases off as it catches the builders up, and does not stop dead and
 * shoot off again. (With all it looks at built, `left` is Infinity, and so is this.)
 */
export function edgeSpeed(left, pace = 1) {
  return Math.sqrt(2 * DRIVE_BRAKE * Math.max(1, pace) * Math.max(0, left - EDGE_STOP_M));
}

/** Of the leg a car is on, so many points behind the car are kept when the next leg is added to it. */
export const JOIN_BEHIND = 6;

/**
 * The way on, when the next leg of a long drive comes: what is left of the leg the car is on (`path`, points
 * { x, z }, with `kmh` for each when the server gave speeds) from a little behind where the car is (`at`), and
 * then the new leg (`next`, `nextKmh`). The new leg begins where the old one ends, and that point is not kept
 * twice. With no speeds for one of the two there are none for the whole.
 * @returns {{ path: { x: number, z: number }[], kmh: number[] | null }}
 */
export function joinLegs(path, kmh, next, nextKmh, at) {
  if (path.length < 2) return { path: next, kmh: nextKmh };
  let near = 0;
  for (let i = 1; i < path.length; i++) if (Math.hypot(path[i].x - at.x, path[i].z - at.z) < Math.hypot(path[near].x - at.x, path[near].z - at.z)) near = i;
  const from = Math.max(0, near - JOIN_BEHIND);
  let to = path.length;
  while (to > from && Math.hypot(path[to - 1].x - next[0].x, path[to - 1].z - next[0].z) < 1.5) to--;
  const speeds = kmh && nextKmh && kmh.length === path.length ? kmh.slice(from, to).concat(nextKmh) : null;
  return { path: path.slice(from, to).concat(next), kmh: speeds };
}

// ---------------------------------------------------------------- the camera at the roadside
//
// A view of the ride as a film would show it: the camera is somewhere beside the road ahead, and watches the
// car come, go by and drive off; then the next shot. Some shots stand still and some go along with the car.

/**
 * The shots, in the order they come round. `kind`:
 * - "stand": the camera stands `side` metres from the road and `up` over the ground, at the spot the car
 *   reaches in `lead` seconds, and turns to watch it.
 * - "ride": the camera goes with the car: `ahead` metres in front of it (behind, when negative), `side` to
 *   its side and `up` over the ground, looking at it.
 * `least`, `most`: a shot lasts so many seconds at least, and no longer. A standing shot is over as well
 * once the car is `gone` metres past it (more, the faster the car), or cannot be seen for a moment.
 */
export const FILM_SHOTS = [
  { kind: "stand", name: "kerb", lead: 3.2, side: 5.5, up: 1.1, least: 2.5, most: 9, gone: 45, tall: 8 },
  { kind: "ride", name: "beside", ahead: 5, side: 6.5, up: 1.0, least: 5, most: 7, lens: 46 },
  { kind: "stand", name: "crane", lead: 4, side: 12, up: 14, least: 3, most: 10, gone: 70, tall: 14 },
  { kind: "ride", name: "leading", ahead: 11, side: 1.6, up: 0.8, least: 5, most: 7, lens: 40 },
  { kind: "stand", name: "far side", lead: 3.6, side: -8, up: 2.2, least: 2.5, most: 9, gone: 55, tall: 9 },
  { kind: "ride", name: "over", ahead: -14, side: 0, up: 16, least: 5, most: 8, lens: 50 },
];
/** In a tunnel there is nowhere to stand but in it: the camera follows close behind, until the daylight. */
export const FILM_TUNNEL = { kind: "ride", name: "tunnel", ahead: -7.5, side: 0, up: 1.7, least: 1, most: 1e9, lens: 60 };

/** The longest lens a standing shot uses, as the angle it sees from top to bottom, in degrees. */
export const FILM_LONG_LENS = 11;

/**
 * The lens of a shot, as the angle it sees from top to bottom in degrees. A shot that goes along has its own
 * (`lens`). A standing shot's is as long as it takes for `tall` metres to fill the picture where the ride is,
 * `far` metres off: long while the ride is a way off, wider as it comes near. Never wider than `most`, the
 * lens of the game's other views.
 */
export function filmLens(shot, far, most) {
  if (shot.kind === "ride") return Math.min(most, shot.lens);
  return Math.min(most, Math.max(FILM_LONG_LENS, (2 * Math.atan(shot.tall / 2 / Math.max(far, 0.5)) * 180) / Math.PI));
}

/** A ride this far above the ground under it is on a bridge: a standing shot's camera is then as high as the ride, beside the deck. */
export const FILM_DECK_M = 3;

/** A standing shot looks no further ahead along the road than this, and no nearer. */
export const FILM_LEAD_M = [18, 160];

/** How far ahead of the car a standing shot's camera is put, going at `speed` metres a second. */
export const filmLead = (shot, speed) => Math.min(FILM_LEAD_M[1], Math.max(FILM_LEAD_M[0], speed * shot.lead));

/**
 * Whether a shot is over. `age`: seconds it has lasted; `past`: how far the car is beyond the camera along
 * its way (negative while it is still coming); `off`: how far the car is from the camera; `hidden`: for how
 * many seconds the camera has not been able to see the car; `speed`: how fast the car goes.
 */
export function filmOver(shot, age, past, off, hidden, speed) {
  if (age < 0.4) return false;
  if (hidden > 0.6) return true; // behind a house: cut
  if (age < shot.least) return false;
  if (age >= shot.most) return true;
  if (shot.kind === "ride") return false;
  return past > shot.gone + speed * 1.2 || off > 260;
}

/**
 * Where the camera of a shot stands or rides, on the ground plan: `at` is the point of the road it is set
 * against ({ x, z }) and `yaw` the way the road runs there (radians, 0 north, clockwise). `side` metres to
 * the right of the way the car goes; a shot is mirrored (`flip`) every other time round so the car is not
 * always seen from the same side.
 */
export function filmSpot(shot, at, yaw, flip = false) {
  const side = shot.side * (flip ? -1 : 1);
  const ahead = shot.kind === "ride" ? shot.ahead : 0;
  return { x: at.x + Math.cos(yaw) * side + Math.sin(yaw) * ahead, z: at.z + Math.sin(yaw) * side - Math.cos(yaw) * ahead };
}
