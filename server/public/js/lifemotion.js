// How animals move: the one rule every client follows (docs/PROTOCOL.md, "Life").
//
// The server says where a herd, a flock or a pet lives (a "home": identity, animal, head count,
// roam radius). Where each animal is at a moment is worked out from that and the shared clock
// alone, never by stepping a simulation forward, so two players always agree, whenever they arrived.
//
// No three.js here: this file is also run by the server's tests.

/** The same hash as server/src/geo.ts. */
export function hash32(a, b = 0) {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

/**
 * Per animal: seconds per step (stand, then walk), the share of a step spent walking, pace in
 * metres a second, and how often it calls (once in `call` slots of CALL_SLOT seconds on average;
 * 0 for an animal with no voice). Ducks follow the walking rule on water. `fly` marks the flock
 * that circles overhead, which has a rule of its own.
 */
export const SPECIES = {
  cow: { step: 24, walk: 0.35, pace: 0.8, call: 14 },
  sheep: { step: 18, walk: 0.35, pace: 0.9, call: 11 },
  horse: { step: 20, walk: 0.4, pace: 1.4, call: 30 },
  chicken: { step: 5, walk: 0.45, pace: 1.1, call: 5 },
  duck: { step: 9, walk: 0.6, pace: 0.45, call: 9 },
  pigeon: { step: 4, walk: 0.5, pace: 0.5, call: 8 },
  cat: { step: 30, walk: 0.2, pace: 0.9, call: 40 },
  dog: { step: 9, walk: 0.45, pace: 1.5, call: 25 },
  rabbit: { step: 7, walk: 0.3, pace: 1.6, call: 0 },
  deer: { step: 22, walk: 0.35, pace: 1.1, call: 0 },
  squirrel: { step: 4, walk: 0.45, pace: 1.5, call: 0 },
  kangaroo: { step: 16, walk: 0.3, pace: 2.0, call: 0 },
  llama: { step: 22, walk: 0.35, pace: 0.9, call: 0 },
  camel: { step: 26, walk: 0.35, pace: 0.9, call: 0 },
  penguin: { step: 8, walk: 0.5, pace: 0.5, call: 12 },
  // On the farm.
  pig: { step: 14, walk: 0.35, pace: 0.8, call: 16 },
  goat: { step: 12, walk: 0.4, pace: 1.0, call: 14 },
  donkey: { step: 20, walk: 0.35, pace: 1.0, call: 30 },
  goose: { step: 8, walk: 0.5, pace: 0.6, call: 9 },
  // Small things.
  mouse: { step: 3, walk: 0.5, pace: 1.2, call: 12 },
  hedgehog: { step: 10, walk: 0.4, pace: 0.4, call: 0 },
  fox: { step: 14, walk: 0.4, pace: 1.4, call: 0 },
  frog: { step: 6, walk: 0.25, pace: 1.2, call: 7 },
  snail: { step: 30, walk: 0.9, pace: 0.02, call: 0 },
  tortoise: { step: 20, walk: 0.6, pace: 0.12, call: 0 },
  crab: { step: 5, walk: 0.5, pace: 0.7, call: 0 },
  // By the water.
  beaver: { step: 12, walk: 0.4, pace: 0.6, call: 0 },
  otter: { step: 6, walk: 0.6, pace: 0.9, call: 0 },
  swan: { step: 12, walk: 0.6, pace: 0.4, call: 0 },
  heron: { step: 40, walk: 0.15, pace: 0.5, call: 0 },
  seagull: { step: 7, walk: 0.4, pace: 0.6, call: 12 },
  sparrow: { step: 3, walk: 0.4, pace: 0.6, call: 6 },
  flamingo: { step: 14, walk: 0.4, pace: 0.5, call: 0 },
  seal: { step: 20, walk: 0.3, pace: 0.4, call: 0 },
  // Insects.
  butterfly: { step: 4, walk: 0.8, pace: 1.2, call: 0 },
  bee: { step: 3, walk: 0.8, pace: 1.5, call: 6 },
  dragonfly: { step: 3, walk: 0.7, pace: 2.5, call: 0 },
  ladybird: { step: 8, walk: 0.5, pace: 0.12, call: 0 },
  ant: { step: 4, walk: 0.7, pace: 0.25, call: 0 },
  grasshopper: { step: 6, walk: 0.25, pace: 1.5, call: 0 },
  // Big animals of one part of the world or another.
  elephant: { step: 26, walk: 0.4, pace: 1.0, call: 40 },
  giraffe: { step: 24, walk: 0.4, pace: 1.1, call: 0 },
  zebra: { step: 18, walk: 0.4, pace: 1.3, call: 0 },
  lion: { step: 40, walk: 0.15, pace: 1.0, call: 0 },
  monkey: { step: 6, walk: 0.45, pace: 1.4, call: 0 },
  panda: { step: 30, walk: 0.25, pace: 0.6, call: 0 },
  koala: { step: 60, walk: 0.1, pace: 0.3, call: 0 },
  bear: { step: 24, walk: 0.35, pace: 1.0, call: 0 },
  moose: { step: 24, walk: 0.35, pace: 1.0, call: 0 },
  bison: { step: 24, walk: 0.35, pace: 0.9, call: 0 },
  reindeer: { step: 20, walk: 0.35, pace: 1.1, call: 0 },
  capybara: { step: 16, walk: 0.35, pace: 0.7, call: 0 },
  marmot: { step: 6, walk: 0.35, pace: 1.0, call: 0 },
  bird: { step: 1, walk: 1, pace: 9, call: 10, fly: true },
  // Machines go round and round a home of their own: `lap`.
  tractor: { step: 1, walk: 1, pace: 1.6, call: 2, lap: true },
  boat: { step: 1, walk: 1, pace: 0.5, call: 0, lap: true },
  sailboat: { step: 1, walk: 1, pace: 1.4, call: 0, lap: true },
};
/**
 * How an animal's legs go as it walks: the numbers that set the feel of it, for tuning by eye. Only how
 * it looks; where it is comes from creatureAt alone. The Windows game keeps the same numbers under the
 * same names (EarthLife::Legs, in EarthLifeMotion.h).
 *
 * Small animals used to take a stride for every `stride` metres of liferigs.js whatever their pace:
 * ten footfalls a second for a chicken, twenty-four for a mouse, all with the swing of a cow's legs.
 */
export const LEGS = {
  maxCadence: 2.5, // strides a second at most, at the quickest point of a walk (a mouse made 18)
  swing: 0.45, // how far a leg swings each way, radians, for an animal with room for its stride (was 0.55)
  minSwing: 0.12, // and the least, for one whose feet had to be slowed a great deal
  hold: 0.1, // 0 swings like a pendulum; up to 0.11 holds each end of a swing and hurries through the middle
  bounce: 0.03, // metres the body rises with each footfall (was 0.03)
};

/**
 * The stride and the swing of the legs for an animal whose rig strides `strideM` metres (liferigs.js)
 * and whose kind walks at `pace` metres a second (SPECIES): a longer stride than its own if its legs
 * would otherwise go faster than LEGS.maxCadence, and a smaller swing to go with it.
 * @returns {{ stride: number, swing: number }}
 */
export function legGait(strideM, pace) {
  const stride = Math.max(strideM, (1.5 * pace) / LEGS.maxCadence); // a walk peaks at 1.5 times its pace
  return { stride, swing: Math.max(LEGS.minSwing, LEGS.swing * Math.sqrt(strideM / stride)) };
}

/** A leg's swing at `phase` radians of its stride, from -1 to 1: held at each end, quick through the middle. */
export const legSwing = (phase) => (Math.sin(phase) + LEGS.hold * Math.sin(3 * phase)) / (1 - LEGS.hold);

/** Every this many steps the whole herd moves to another part of its circle. */
export const HERD_STEPS = 8;
export const CALL_SLOT = 3;

const SALT_FOCUS = 0x464f4355;
const SALT_SPOT = 0x53504f54;
const SALT_PHASE = 0x50484153;
const SALT_GRAZE = 0x47524153;
const SALT_CALL = 0x43414c4c;
const SALT_FLOCK = 0x464c4f43;
const SALT_LAP = 0x4c415053;
const WRAP = 0x40000000;
const TURN = Math.PI * 2;

const unit = (a, b) => hash32(a, b) / 4294967296;
/** A point spread evenly over the unit disc, picked by a seed and a counter. x is east, y is south. */
function disc(seed, n) {
  const k = ((n % WRAP) + WRAP) % WRAP;
  const rad = Math.sqrt(unit(seed, 2 * k));
  const ang = TURN * unit(seed, 2 * k + 1);
  return [rad * Math.cos(ang), rad * Math.sin(ang)];
}
/** A whole number of turns is dropped before taking the angle, so huge times lose no precision. */
const cycle = (t, seconds) => TURN * ((t / seconds) % 1);

/** The identity of animal number `k` (from 0) of a home. */
export const memberId = (homeId, k) => hash32(homeId, k + 1);

/**
 * Where animal `k` of a home is at shared time `t` (seconds since 1970 on the server's clock).
 *
 * @param {{ id: number, sp: string, n: number, r: number }} home
 * @returns {{ id: number, x: number, y: number, alt: number, yaw: number, moving: boolean, gait: number, pace: number, graze: boolean }}
 *   `x`, `y`: metres east and south of the home's centre, within `home.r` of it.
 *   `alt`: metres above the ground at the home's centre (0 except for flocks).
 *   `yaw`: compass heading in degrees. `gait`: metres moved so far in this step, for swinging legs.
 *   `pace`: metres a second right now. `graze`: head down while standing.
 */
export function creatureAt(home, k, t) {
  const sp = SPECIES[home.sp] ?? SPECIES.cow;
  if (sp.fly) return flyerAt(home, k, t, sp);
  if (sp.lap) return lapAt(home, k, t, sp);
  const id = memberId(home.id, k);
  // Each animal shuffles about its own small patch; the patches sit round a point the herd shares.
  const patch = Math.min((sp.pace * sp.walk * sp.step) / 2, home.r * 0.5);
  const room = Math.max(0, home.r - patch);
  // How far the shared point may be from the centre: small enough that moving with it is a trot, not a sprint.
  const drift = Math.min(room * 0.4, 0.75 * sp.pace * sp.walk * sp.step);
  const spread = room - drift;
  const focusSeed = hash32(home.id, SALT_FOCUS);
  const spot = disc(hash32(id, SALT_SPOT), 0);
  const at = (n) => {
    const focus = disc(focusSeed, Math.floor(n / HERD_STEPS));
    const own = disc(id, n);
    return [focus[0] * drift + spot[0] * spread + own[0] * patch, focus[1] * drift + spot[1] * spread + own[1] * patch];
  };

  const q = (t + unit(id, SALT_PHASE) * sp.step) / sp.step;
  const n = Math.floor(q);
  const f = q - n;
  const stand = 1 - sp.walk;
  const from = at(n);
  const to = at(n + 1);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (f < stand) {
    const before = at(n - 1);
    return {
      id, x: from[0], y: from[1], alt: 0, yaw: heading(from[0] - before[0], from[1] - before[1]),
      moving: false, gait: 0, pace: 0, graze: unit(id, (n % WRAP) ^ SALT_GRAZE) < 0.7,
    };
  }
  const g = (f - stand) / sp.walk;
  const s = g * g * (3 - 2 * g);
  return {
    id, x: from[0] + (to[0] - from[0]) * s, y: from[1] + (to[1] - from[1]) * s, alt: 0, yaw: heading(to[0] - from[0], to[1] - from[1]),
    moving: true, gait: length * s, pace: (length * 6 * g * (1 - g)) / (sp.walk * sp.step), graze: false,
  };
}

/**
 * A bird of the flock that circles over a home. The flock flies a ring round the home's centre,
 * about 0.7 of `home.r` across, that slowly breathes in and out; bird 0 leads and the rest trail
 * behind it in a V. `alt` is 32 to 50 m, rising and falling a little.
 */
function flyerAt(home, k, t, sp) {
  const id = memberId(home.id, k);
  const seed = hash32(home.id, SALT_FLOCK);
  const way = seed & 1 ? 1 : -1; // clockwise or not
  const lap = (TURN * home.r * 0.7) / sp.pace; // seconds for one turn of the ring
  const a = way * cycle(t, lap) + TURN * unit(seed, 1);
  const ring = home.r * (0.6 + 0.15 * Math.sin(cycle(t, 47) + TURN * unit(seed, 2)));
  const out = [Math.cos(a), Math.sin(a)];
  const ahead = [-way * out[1], way * out[0]];
  const row = Math.ceil(k / 2);
  const side = k === 0 ? 0 : k % 2 ? 1 : -1;
  const back = row * 2.4 + 0.5 * Math.sin(cycle(t, 3.1) + k);
  const across = side * row * 1.7;
  return {
    id, x: out[0] * (ring + across) - ahead[0] * back, y: out[1] * (ring + across) - ahead[1] * back,
    alt: 32 + 18 * unit(seed, 3) + 2.5 * Math.sin(cycle(t, 11) + k * 1.3),
    yaw: heading(ahead[0], ahead[1]), moving: true, gait: (t % 1000) * sp.pace, pace: sp.pace, graze: false,
  };
}

/**
 * A tractor or a boat going round its home: an oval 0.85 of `home.r` long and half of it wide,
 * turned to some angle, driven at a steady pace one way or the other.
 */
function lapAt(home, k, t, sp) {
  const id = memberId(home.id, k);
  const seed = hash32(home.id, SALT_LAP);
  const way = seed & 1 ? 1 : -1;
  const a = home.r * 0.85;
  const b = home.r * 0.5;
  const round = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); // the oval's length, near enough
  const th = way * cycle(t, round / sp.pace) + TURN * unit(seed, 1);
  const tilt = TURN * unit(seed, 2);
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const ex = a * Math.cos(th);
  const ey = b * Math.sin(th);
  const dx = -a * Math.sin(th) * way;
  const dy = b * Math.cos(th) * way;
  return {
    id, x: ex * c - ey * s, y: ex * s + ey * c, alt: 0, yaw: heading(dx * c - dy * s, dx * s + dy * c),
    moving: true, gait: (t % 1000) * sp.pace, pace: sp.pace, graze: false,
  };
}

/** Compass heading in degrees of a direction (x east, y south): 0 north, 90 east. */
function heading(dx, dy) {
  return dx === 0 && dy === 0 ? 0 : ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
}

/**
 * When animal `id` of kind `sp` calls (moos, quacks...) during call slot `slot` (= floor(t / CALL_SLOT)):
 * the shared time in seconds, or null when it stays quiet. Everyone hears the same animal at the same moment.
 */
export function callTime(id, sp, slot) {
  const every = (SPECIES[sp] ?? SPECIES.cow).call;
  if (!every) return null;
  const k = ((slot % WRAP) + WRAP) % WRAP;
  if (hash32(id, k ^ SALT_CALL) % every !== 0) return null;
  return (slot + unit(id, k + 1)) * CALL_SLOT;
}
