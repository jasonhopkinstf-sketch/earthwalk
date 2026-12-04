// How cars move: the one rule every client follows (docs/PROTOCOL.md, "Traffic").
//
// The server works out each trip: the middle of the road the car follows and when it reaches each
// point. A car waits at one end, drives out, waits at the far end, and drives back, over and over.
// Where it is at a moment comes from the trip and the shared clock alone, so everyone agrees.
//
// No three.js here: this file is also run by the server's tests.

import { hash32 } from "./lifemotion.js";

const SALT_TRIP = 0x54524950;
const SALT_TRAIN = 0x54524149;
/** From the edge of the road to the middle of a parked car, in metres. */
export const KERB_IN = 0.95;
/** A car takes this many metres to pull out from the kerb into its lane, and to pull in again. */
export const EASE_M = 10;

/** A car, for keeping cars out of each other: how long and how wide, in metres. */
export const CAR_LONG = 4.3;
export const CAR_WIDE = 1.85;
/** The air a moving car leaves between itself and a car at the kerb. */
export const KERB_GAP = 0.4;
/** And how much of that it gives up to squeeze by a car that stands drawn in for it (`tight`, the way out of a jam). */
export const KERB_SQUEEZE = 0.25;
/** Two cars whose middles are this near along the road are side by side; a car steers out round one over SWERVE_M more. */
export const ABEAM_M = CAR_LONG + 0.2;
export const SWERVE_M = 10;
/** How much of the turn its path makes a car's body shows as it steers over. */
export const STEER = 0.5;
/** At an end of its trip a car is let in to the kerb, or out from it, over this many metres, whatever stands next door. */
export const END_FREE_M = 4.6;

/**
 * A one-way trip (`one`): along a carriageway where traffic goes one way only, a motorway's or a bridge's. The car
 * drives the length of its path, is away for `da` seconds, and comes in again at the start: it never turns round.
 * A carriageway this wide or wider has two lanes, and the car keeps to one of them (which, by its identity);
 * a narrower one it drives down the middle of. It comes in and goes out over FADE_M metres (`fade`, its size).
 */
export const ONE_TWO_LANES_M = 6;
export const FADE_M = 6;
/** Away, it makes up what it is behind until it is this many seconds from coming in again. */
export const ONE_SETTLE_S = 2;

/** The car's heading is taken across this many metres of road either side of it, so it rounds a corner. */
export const TURN_M = 3;

const smooth = (g) => g * g * (3 - 2 * g);

/** The point `d` metres along the middle of the road, or along the track. */
export function pointAt(trip, d) {
  const p = trip.path;
  let lo = 0;
  let hi = trip.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (trip.dist[mid] <= d) lo = mid; else hi = mid;
  }
  const run = trip.dist[hi] - trip.dist[lo];
  const f = run > 0 ? Math.min(1, Math.max(0, (d - trip.dist[lo]) / run)) : 0;
  return [p[lo * 3] + (p[hi * 3] - p[lo * 3]) * f, p[lo * 3 + 1] + (p[hi * 3 + 1] - p[lo * 3 + 1]) * f];
}

/**
 * How far above the ground (or below it, in a tunnel) the way is `d` metres along it: from the trip's
 * `lift`, a number for each point of its path, where the server sent one. 0 on the ground.
 */
export function liftAt(trip, d) {
  const lift = trip.lift;
  if (!lift) return 0;
  let lo = 0;
  let hi = trip.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (trip.dist[mid] <= d) lo = mid; else hi = mid;
  }
  const run = trip.dist[hi] - trip.dist[lo];
  const f = run > 0 ? Math.min(1, Math.max(0, (d - trip.dist[lo]) / run)) : 0;
  return lift[lo] + (lift[hi] - lift[lo]) * f;
}

/**
 * Makes a trip ready to replay.
 * @param {{ id: number, w: number, left: boolean, da: number, db: number, path: number[], lift?: number[] | null }} trip
 *   `path` is x, y, seconds, x, y, seconds...: metres east and south of any fixed point, and the
 *   seconds since setting off. `w` is the road's width, `da` and `db` the waits at each end. `lift`,
 *   when there is one, is how far above the ground each point of the path is. `one`: a one-way trip.
 */
export function prepare(trip) {
  const n = Math.floor(trip.path.length / 3);
  const dist = new Float64Array(n);
  for (let i = 1; i < n; i++) dist[i] = dist[i - 1] + Math.hypot(trip.path[i * 3] - trip.path[i * 3 - 3], trip.path[i * 3 + 1] - trip.path[i * 3 - 2]);
  const time = trip.path[(n - 1) * 3 + 2];
  // (`shift`: how far to the right of the path the line it keeps to is. Nothing, but in a lane of a one-way carriageway.)
  const shift = trip.one && trip.w >= ONE_TWO_LANES_M ? ((trip.id % 2 ? 1 : -1) * trip.w) / 4 : 0;
  return { ...trip, n, dist, time, length: dist[n - 1], period: trip.one ? trip.da + time : trip.da + trip.db + 2 * time, shift };
}

/** Compass heading in degrees of the path `d` metres along it, taken across `reach` metres either side. */
export function headingAt(trip, d, reach = TURN_M) {
  const a = pointAt(trip, Math.max(0, d - reach));
  const b = pointAt(trip, Math.min(trip.length, d + reach));
  return ((Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI + 360) % 360;
}

/**
 * Where a train stands to be boarded, as metres along its track: each end of its run, and every station
 * on it (where the timetable has two points in one place, eight seconds or more apart).
 */
export function stopsAlong(train) {
  const out = [0];
  for (let i = 0; i + 1 < train.n; i++) {
    if (train.dist[i + 1] - train.dist[i] <= 0 && train.path[(i + 1) * 3 + 2] - train.path[i * 3 + 2] >= 8) out.push(train.dist[i]);
  }
  out.push(train.length);
  return out;
}

/**
 * Where a train is at shared time `t`: it waits at the start, runs out along its track (standing a
 * while at each station, where the path has two points in one place), waits at the far end and
 * runs back. A train is the same at both ends, so it never turns round.
 * @returns {{ along: number, back: boolean, moving: boolean, leg: number, stood: number }}
 *   `along`: metres along the track, from 0 to `train.length`. `back`: heading for the start.
 *   `stood`: how many seconds it has been standing at the end of its run it is at (legs 0 and 2), else 0.
 */
export function trainPose(train, t) {
  const tau = (((t + (hash32(train.id, SALT_TRAIN) / 4294967296) * train.period) % train.period) + train.period) % train.period;
  let leg = 0;
  let at = 0;
  if (tau >= train.da + train.time + train.db) { leg = 3; at = train.time - (tau - train.da - train.time - train.db); }
  else if (tau >= train.da + train.time) { leg = 2; at = train.time; }
  else if (tau >= train.da) { leg = 1; at = tau - train.da; }
  const p = train.path;
  let lo = 0;
  let hi = train.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p[mid * 3 + 2] <= at) lo = mid; else hi = mid;
  }
  const span = p[hi * 3 + 2] - p[lo * 3 + 2];
  const f = span > 0 ? Math.min(1, Math.max(0, (at - p[lo * 3 + 2]) / span)) : 0;
  const run = train.dist[hi] - train.dist[lo];
  return { along: train.dist[lo] + run * f, back: leg === 0 || leg === 3, moving: (leg === 1 || leg === 3) && run > 0, leg, stood: leg === 0 ? tau : leg === 2 ? tau - train.da - train.time : 0 };
}

// ---------------------------------------------------------------- a train that carries on
//
// A train shuttles along its own run, which ends where its square of the map ends (about two kilometres), and
// there the track goes on as another train's run. Somebody riding does not want to be taken back: so where the
// track goes on, their train carries on along it, run after run, as far as the line does (traffic.js).

/** How long a train stands at the end of its run before it carries on down the line with whoever is aboard. */
export const THROUGH_DWELL_S = 6;
/** Two runs are the same track going on when an end of each is this near the other, and they point much the same way. */
export const JOIN_M = 12;

/**
 * A train run along once, by a clock of its own: `since` seconds after it set off from one end (the far end
 * when `back`), at the pace the timetable has, standing at each station as the timetable does.
 * @returns {{ along: number, moving: boolean, done: boolean }}  `done`: it has reached the other end.
 */
export function runPose(train, since, back) {
  const gone = Math.min(train.time, Math.max(0, since));
  const at = back ? train.time - gone : gone;
  const p = train.path;
  let lo = 0;
  let hi = train.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p[mid * 3 + 2] <= at) lo = mid; else hi = mid;
  }
  const span = p[hi * 3 + 2] - p[lo * 3 + 2];
  const f = span > 0 ? Math.min(1, Math.max(0, (at - p[lo * 3 + 2]) / span)) : 0;
  const run = train.dist[hi] - train.dist[lo];
  return { along: train.dist[lo] + run * f, moving: since > 0 && since < train.time && run > 0, done: since >= train.time };
}

/**
 * The run a train goes on along from one end of its own (`far`: its far end, else its start): of `others`, the
 * one with an end nearest that point, within JOIN_M, that leads on much the way the train was going.
 * @returns {{ train: object, back: boolean } | null}  `back`: it is entered at its far end, and so run backwards.
 */
export function joinOf(train, far, others) {
  const [x, y] = pointAt(train, far ? train.length : 0);
  const [bx, by] = pointAt(train, far ? train.length - 12 : 12);
  const going = [x - bx, y - by]; // the way it was going as it reached this end
  let best = null;
  let least = JOIN_M;
  for (const other of others) {
    if (other === train || other.id === train.id) continue;
    for (const back of [false, true]) {
      const [ox, oy] = pointAt(other, back ? other.length : 0);
      const d = Math.hypot(ox - x, oy - y);
      if (d >= least) continue;
      const [nx, ny] = pointAt(other, back ? other.length - 12 : 12);
      const on = [nx - ox, ny - oy]; // the way it leads on from that end
      const turn = Math.abs(Math.atan2(going[0] * on[1] - going[1] * on[0], going[0] * on[0] + going[1] * on[1]));
      if (turn > 1.2) continue;
      least = d;
      best = { train: other, back };
    }
  }
  return best;
}

/**
 * Where a point is against a trip's path: how many metres along the middle of the road the nearest point of it
 * is, how far to the side the point is of that (`aside`: positive to the right of the way out), and how far off.
 */
export function alongOf(trip, x, y, from = -Infinity, to = Infinity) {
  const p = trip.path;
  let best = { along: 0, aside: 0, d: Infinity };
  for (let i = 0; i + 1 < trip.n; i++) {
    // (`from`, `to`: only the stretch of the path between so many metres along it, for a way that comes back past itself.)
    if (trip.dist[i + 1] < from || trip.dist[i] > to) continue;
    const ax = p[i * 3], ay = p[i * 3 + 1];
    const dx = p[i * 3 + 3] - ax, dy = p[i * 3 + 4] - ay;
    const len = trip.dist[i + 1] - trip.dist[i];
    if (len <= 0) continue;
    const f = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (len * len)));
    const d = Math.hypot(x - ax - dx * f, y - ay - dy * f);
    if (d < best.d) best = { along: trip.dist[i] + len * f, aside: ((x - ax) * -dy + (y - ay) * dx) / len, d };
  }
  return best;
}

/**
 * Tells a trip what stands at the kerbs of its road: `spots` are cars at rest, each { x, y, key }, in the path's
 * own metres. Those beside the road the trip follows are kept with it (`trip.spots`), and tripPose steers the
 * car out round them. `key` says whose spot it is, for asking each moment whether anything stands there.
 */
export function setSpots(trip, spots) {
  trip.base = besideOf(trip, spots);
  trip.spots = trip.more && trip.more.length > 0 ? trip.base.concat(trip.more) : trip.base;
  return trip;
}

/**
 * And what else stands beside it for the time being, over and above setSpots: the cars people have left
 * standing, and a taxi waiting for its fare. These come and go, so they are told apart from the rest.
 */
export function moreSpots(trip, spots) {
  trip.more = besideOf(trip, spots);
  trip.spots = trip.more.length > 0 ? (trip.base ?? []).concat(trip.more) : trip.base ?? [];
  return trip;
}

function besideOf(trip, spots) {
  const kept = [];
  for (const s of spots) {
    if (Math.abs(s.x - trip.path[0]) > trip.length + 20 || Math.abs(s.y - trip.path[1]) > trip.length + 20) continue;
    const at = alongOf(trip, s.x, s.y);
    // Beside the road, not past an end of it, and not in the middle of it either. (A guided car's path is its
    // lane, not the middle of the road: a car standing right on that is one to go round like any other.)
    if ((!trip.laned && !trip.one && Math.abs(at.aside) < 0.6) || Math.abs(at.aside) > 7 || at.d > Math.abs(at.aside) + 0.5) continue;
    kept.push({ along: at.along, aside: at.aside, key: s.key });
  }
  return kept;
}

const phaseOf = (trip) => (hash32(trip.id, SALT_TRIP) / 4294967296) * trip.period;

/** Where a trip's car stands while it waits: at the start of its trip, or (`far`) at the far end. */
export function restPose(trip, far) {
  return tripPose(trip, (far ? trip.da + trip.time + 0.5 : 0.5) - phaseOf(trip), () => 0);
}

/**
 * Where a car is at shared time `t` (seconds since 1970 on the server's clock).
 * `hold`, where the trip knows what stands at its kerbs (setSpots), says how much each spot counts just now:
 * 1 a car at rest there, 0 nothing, and between the two while one pulls in or out. Left out, they all count.
 * @returns {{ x: number, y: number, yaw: number, moving: boolean, leg: number, pace: number, inLane: boolean, lift: number }}
 *   `x`, `y` in the path's own metres, on the car's side of the road. `lift` is how far above the
 *   ground the road is there (on a bridge). `yaw` is the compass heading
 *   of the way it is going. `leg`: 0 waiting at the start, 1 driving out, 2 waiting at the far end,
 *   3 driving back. `inLane` is false while it is pulling out from a kerb or in to one. `out` is true
 *   while it has steered out of its lane round a car at the kerb (`over`: it is that far over, moving or not). `tight` (0 to 1) has it pass closer to what stands at the kerbs. `tuck` (0 to 1) draws it in to its own kerb,
 *   as far as there is room: a car standing to let another by. On a one-way trip, `gone` is true while the car is
 *   away between two runs (it is not drawn, and stands for nothing), and `fade` (0 to 1) is its size as it comes in and goes;
 *   and `until`, while it is away, is how many seconds of its timetable it has still to be away.
 */
export function tripPose(trip, t, hold = null, tuck = 0, tight = 0) {
  const tau = (((t + (hash32(trip.id, SALT_TRIP) / 4294967296) * trip.period) % trip.period) + trip.period) % trip.period;
  if (trip.one) {
    if (tau < trip.time) return poseOf(trip, 1, tau, hold, 0, tight);
    return { ...poseOf(trip, 1, 0, hold, 0, tight), moving: false, leg: 0, pace: 0, inLane: false, out: false, gone: true, fade: 0, until: trip.period - tau };
  }
  let leg = 0;
  let at = 0; // seconds along the path
  if (tau >= trip.da + trip.time + trip.db) { leg = 3; at = trip.time - (tau - trip.da - trip.time - trip.db); }
  else if (tau >= trip.da + trip.time) { leg = 2; at = trip.time; }
  else if (tau >= trip.da) { leg = 1; at = tau - trip.da; }
  return poseOf(trip, leg, at, hold, tuck, tight);
}

/** Where a trip's car is on leg `leg` of its trip, `at` seconds along its path. */
function poseOf(trip, leg, at, hold, tuck, tight) {
  const air = KERB_GAP - KERB_SQUEEZE * tight; // what it leaves between itself and a car at the kerb
  const back = leg === 0 || leg === 3; // facing back towards the start

  // The stretch of path the car is on.
  const p = trip.path;
  let lo = 0;
  let hi = trip.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p[mid * 3 + 2] <= at) lo = mid; else hi = mid;
  }
  const span = p[hi * 3 + 2] - p[lo * 3 + 2];
  const f = span > 0 ? Math.min(1, Math.max(0, (at - p[lo * 3 + 2]) / span)) : 0;
  const run = trip.dist[hi] - trip.dist[lo];
  const along = trip.dist[lo] + run * f;
  // The way it faces: along the road from a little behind it to a little ahead.
  const behind = pointAt(trip, Math.max(0, along - TURN_M));
  const ahead = pointAt(trip, Math.min(trip.length, along + TURN_M));
  const reach = Math.hypot(ahead[0] - behind[0], ahead[1] - behind[1]) * (back ? -1 : 1);
  const dx = reach ? (ahead[0] - behind[0]) / reach : 0;
  const dy = reach ? (ahead[1] - behind[1]) / reach : 0;

  // How far over from the middle of the road: it sets off from the far kerb (it was facing the other
  // way), settles into its lane, and pulls in to the kerb on its own side at the end.
  const driven = back ? trip.length - along : along;
  // (A guided car's path is its lane already: it keeps to the path itself, from one end to the other, and its
  // kerb is as far beyond that as the road has room.)
  // A one-way trip keeps to one line too, the middle of its carriageway or of a lane of it (`shift`).
  const fixed = !!trip.laned || !!trip.one;
  const kerb = trip.laned ? trip.room : trip.one ? 0 : Math.max(0.6, trip.w / 2 - KERB_IN);
  const lane = fixed ? 0 : Math.min(trip.w / 4, kerb);
  const shift = trip.shift;
  const hand = shift > 0 ? 1 : shift < 0 ? -1 : trip.left ? -1 : 1;
  const g0 = smooth(Math.min(1, driven / EASE_M));
  const g1 = smooth(Math.min(1, (trip.length - driven) / EASE_M));
  // Its own side of the road, as the path sees it: to the right of the way out, or to the left.
  const mine = hand * (back ? -1 : 1);
  const spots = trip.spots && trip.spots.length > 0 ? trip.spots : null;
  /** How far over from the middle it is, towards its own kerb, once it has driven `dr` metres of this leg. */
  const ownAt = (dr) => {
    const d = Math.min(trip.length, Math.max(0, dr));
    const e0 = smooth(Math.min(1, d / EASE_M));
    const e1 = smooth(Math.min(1, (trip.length - d) / EASE_M));
    const eased = fixed ? 0 : (lane * e0 - kerb * (1 - e0)) * e1 + kerb * (1 - e1);
    const own = tuck > 0 ? eased + (kerb - eased) * tuck * e0 : eased;
    if (!spots) return own;
    // Cars at the kerb: it keeps clear of each one it is beside, steering out before it and back in after.
    const at = back ? trip.length - d : d;
    const free = fixed ? 1 : smooth(Math.min(1, Math.min(d, trip.length - d) / END_FREE_M));
    let most = Infinity; // the furthest towards its own kerb it may be
    let least = -Infinity; // and the furthest towards the other
    for (const s of spots) {
      const gap = Math.abs(s.along - at);
      if (gap >= ABEAM_M + SWERVE_M) continue;
      const counts = hold ? hold(s.key) : 1;
      if (!(counts > 0)) continue;
      const weight = (gap <= ABEAM_M ? 1 : 1 - smooth((gap - ABEAM_M) / SWERVE_M)) * Math.min(1, counts) * free;
      // (It moves over from where it would have been, no further than it must: so it steers gently.)
      const k = (s.aside - shift) * mine; // how far towards the car's own kerb it stands, from the line the car keeps to
      if (k > (fixed ? -0.6 : 0)) {
        const clear = k - CAR_WIDE - air;
        if (clear < own) most = Math.min(most, own + (clear - own) * weight);
      } else {
        const clear = -k - CAR_WIDE - air;
        if (-clear > own) least = Math.max(least, own + (-clear - own) * weight);
      }
    }
    // (Cars at both kerbs with too little room between them: down the middle of what room there is.)
    return most < least ? (most + least) / 2 : Math.min(most, Math.max(least, own));
  };
  const own = ownAt(driven);
  const over = own * hand + shift;
  // It points a little the way it is steering, as it pulls out, pulls in and goes round a car at the kerb:
  // half the turn its path makes, so that its corners do not swing into what it is passing.
  const steer = spots || g0 < 1 || g1 < 1 ? Math.max(-0.3, Math.min(0.3, Math.atan((ownAt(driven + 0.6) - ownAt(driven - 0.6)) / 1.2) * STEER)) * hand : 0;

  const moving = leg === 1 || leg === 3;
  return {
    x: p[lo * 3] + (p[hi * 3] - p[lo * 3]) * f - dy * over, // to the right of the way it faces is (-dy, dx)
    y: p[lo * 3 + 1] + (p[hi * 3 + 1] - p[lo * 3 + 1]) * f + dx * over,
    yaw: (((Math.atan2(dx, -dy) + (moving ? steer : 0)) * 180) / Math.PI + 360) % 360,
    moving, leg, pace: moving && span > 0 ? run / span : 0, inLane: moving && g0 === 1 && g1 === 1,
    lift: trip.lift ? trip.lift[lo] + (trip.lift[hi] - trip.lift[lo]) * f : 0,
    rolled: driven, // metres since it last set off: what its wheels have turned through
    over: lane - own > 0.3, // it is further towards the middle of the road than its lane: round something at its kerb
    out: moving && g0 === 1 && g1 === 1 && lane - own > 0.3 && !(tuck > 0),
    gone: false,
    fade: trip.one ? smooth(Math.min(1, driven / FADE_M, (trip.length - driven) / FADE_M)) : 1,
  };
}

// ---------------------------------------------------------------- a guided car
//
// A taxi on its way to its fare, and a taxi or a car driving somebody to a place, follow a way the server
// found for that one drive: the car's own lane along it, not the middle of the road (docs/PROTOCOL.md,
// "Taxis" and "Doing as asked"). Such a car has no timetable, but it steers round what stands at the kerbs
// and gives way like any other, so it is made a trip of a kind: one way, and measured in metres, not seconds.

/**
 * The way of a guided car, ready for guidePose and giveWay. `pts` are the points of its lane, each { x, y } in
 * the same metres as everything else; `left`: the country drives on the left. `w`, when the server says, is the
 * width of the narrowest road on the way: from it comes how far the car can draw in to its kerb from its lane,
 * to let another by (the lane is where route.ts of the server puts it: a quarter of the road over).
 */
export function guideTrip(id, left, pts, w = 0) {
  const path = [];
  let d = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    path.push(pts[i].x, pts[i].y, d);
  }
  const room = w > 0 ? Math.max(0, w / 2 - KERB_IN - Math.max(0, Math.min(w / 4, w / 2 - KERB_IN, 2.4))) : 0;
  return prepare({ id, w, left, da: 0, db: 0, laned: true, room, path });
}

/**
 * Where a guided car is, `along` metres down its way: on its lane, or out round what stands beside it. Standing,
 * at the end. `tuck` (0 to 1) draws it in to its kerb, as far as there is room: a car standing to let another by.
 */
export function guidePose(trip, along, hold = null, tuck = 0, tight = 0) {
  return poseOf(trip, along >= trip.length ? 2 : 1, Math.min(trip.time, Math.max(0, along)), hold, tuck, tight);
}

/** A guided car that somebody's game moves steers for a point of its way this far ahead at the most, and nearer the nearer it is to the line. */
export const AIM_MOST_M = 7;
export const AIM_LEAST_M = 0.3;

/**
 * Where a guided car steers for, when it is moved a step at a time by whoever drives it (and so may be off its
 * way: just setting off, or pushed aside by a wall): a point of its way a little ahead of it. Well off the line
 * that is some way ahead, so it joins the line gently; on the line it is where the next step takes it, so the
 * car keeps to its line exactly, round a car at the kerb as anywhere. `along`: how far down its way it has got; `x`, `y`: where it is; `step`: how far it goes in a moment.
 * `go` (1 free, 0 held back for another car): standing, it has only to draw in to its kerb, and so it makes for
 * the point of its line beside it, slowly (`creep`: a metre a second is plenty).
 * @returns {{ x: number, y: number, yaw: number, off: number, creep: boolean }}  `yaw`: the way the line runs there. `off`: how far from the line the car is now.
 */
export const CREEP_BELOW = 0.15;
export const CREEP_PACE = 1;
export function guideAim(trip, along, x, y, step, hold = null, tuck = 0, go = 1, tight = 0) {
  const on = guidePose(trip, along, hold, tuck, tight);
  const off = Math.hypot(x - on.x, y - on.y);
  if (go < CREEP_BELOW) return { x: on.x, y: on.y, yaw: on.yaw, off, creep: true };
  const aim = guidePose(trip, Math.min(trip.length, along + Math.min(AIM_MOST_M, Math.max(AIM_LEAST_M, step, off * 2))), hold, tuck, tight);
  return { x: aim.x, y: aim.y, yaw: aim.yaw, off, creep: false };
}

// ---------------------------------------------------------------- giving way
//
// A trip is a timetable, and every car keeps its own with no thought for the others. So that they do not
// drive through each other, each game holds a car back when it would run into another: the car falls behind
// its timetable (its `lag`, in seconds) while it waits, and makes the time up afterwards. Cars at the kerb are
// not waited for: tripPose steers round them. What is worked out here is who waits for whom.

/** How far ahead a car looks, in seconds of its own timetable, for anything it would run into. */
export const AHEAD_S = [0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2];
/**
 * And further ahead than that, for one thing only: a car coming the other way where there is room for one,
 * between cars parked at both kerbs. It is waited for before the narrow stretch, not in it.
 */
export const FAR_S = [5.4, 6.6, 7.8, 9.0, 10.2, 11.4, 12.6];
const LOOKS = [...AHEAD_S, ...FAR_S];
/**
 * Two cars that have waited for each other this long are let through each other, so nothing stands for ever.
 * The one that is out round a car at the kerb goes first, and for GHOST_S it waits for no car; the one drawn in
 * at its own kerb stays there KERB_STUCK_S longer, so that where there is just room the first squeezes by it.
 */
export const STUCK_S = 8;
/**
 * A driven car that passes goes by a slower car in its lane from this many seconds (and metres) behind it, and
 * a car is in its lane when it is no further to the side of it than this.
 */
export const PASS_AHEAD_S = 2.5;
export const PASS_AHEAD_M = 10;
export const PASS_LANE_M = 2.4;
export const KERB_STUCK_S = 7;
export const GHOST_S = 8;
/** The longest a car falls behind its timetable before it stops waiting for anything. */
export const LAG_MOST_S = 90;

/** A car's box on the ground, a little larger than the car. */
function boxOf(pose) {
  const a = (pose.yaw * Math.PI) / 180;
  return { x: pose.x, y: pose.y, fx: Math.sin(a), fy: -Math.cos(a) };
}
/**
 * Whether two cars' boxes are inside each other. For giving way a car counts as a little larger than it is, so
 * that cars keep some air between them; `long` and `wide` say another size (the car's own, for a test).
 */
export function boxesMeet(a, b, long = CAR_LONG + 0.5, wide = CAR_WIDE + 0.1) {
  const HALF_LONG = long / 2;
  const HALF_WIDE = wide / 2;
  const rx = b.x - a.x, ry = b.y - a.y;
  if (rx * rx + ry * ry > 36) return false;
  // Along each box's two axes in turn: apart along any one of them is apart.
  const dot = Math.abs(a.fx * b.fx + a.fy * b.fy), cross = Math.abs(a.fx * b.fy - a.fy * b.fx);
  if (Math.abs(rx * a.fx + ry * a.fy) > HALF_LONG + HALF_LONG * dot + HALF_WIDE * cross) return false;
  if (Math.abs(-rx * a.fy + ry * a.fx) > HALF_WIDE + HALF_LONG * cross + HALF_WIDE * dot) return false;
  if (Math.abs(rx * b.fx + ry * b.fy) > HALF_LONG + HALF_LONG * dot + HALF_WIDE * cross) return false;
  if (Math.abs(-rx * b.fy + ry * b.fx) > HALF_WIDE + HALF_LONG * cross + HALF_WIDE * dot) return false;
  return true;
}

/** How much a trip's car counts as standing at each end of its trip: 1 at rest there, less as it pulls out or in. */
function restsAt(trip, pose) {
  const gone = 1 - smooth(Math.min(1, pose.rolled / EASE_M));
  const come = 1 - smooth(Math.min(1, (trip.length - pose.rolled) / EASE_M));
  if (pose.leg === 0) return [1, 0];
  if (pose.leg === 2) return [0, 1];
  return pose.leg === 1 ? [gone, come] : [come, gone];
}

/**
 * One moment of giving way, for the cars a game has. Each of `cars` is { trip, st }: `st` is the car's own
 * and is kept from one moment to the next ({ lag: 0 } to begin with). Afterwards each has its `pose`: where
 * it is now, lag and all.
 *
 * Two other kinds of car take part beside those on their timetables:
 * - a guided car, { trip, st, guide: { along, pace, at?, passes? } }: `trip` from guideTrip, `along` how many
 *   metres down its way it is, `pace` how fast it goes when nothing holds it (metres a second), and `at`,
 *   { x, y, yaw }, where it really is when that is not quite where its way has it. It waits as the others do: its
 *   `st.lag` and `st.rate` say so, and whoever moves it holds it back by them. `passes`: it does not wait behind
 *   a slower car going its way; it goes by it, and `st.pass` tells whoever moves it to steer it out meanwhile.
 * - a loose car, { trip: { id }, st, loose: { x, y, yaw, speed } }: one somebody drives with their own hands, or
 *   has left standing. Nobody here can make it wait, so the others wait for it.
 * @param {{ trip: object, st: object, pose?: object }[]} cars
 * @param {number} t   the shared clock
 * @param {number} dt  seconds since the last moment
 * @param {{ gone?: (key: string) => boolean, also?: (car: object) => boolean }} [how]
 *   `gone`: whether a parked car's spot is empty just now (somebody drove it off). `also`: whether something
 *   else is in a car's way (a player), which holds it back the same.
 * @returns {{ hold: (key: string) => number }}  `hold`: how much stands at each kerb spot just now, for tripPose and guidePose.
 */
export function giveWay(cars, t, dt, how = {}) {
  // What stands at each trip's two ends just now, for the cars that steer round them.
  const rests = new Map();
  for (const c of cars) {
    const st = c.st;
    if (!(st.lag >= 0)) st.lag = 0;
    if (!Number.isFinite(st.rate)) st.rate = 0;
    if (!(st.tuck >= 0)) st.tuck = 0;
    if (!(st.tight >= 0)) st.tight = 0;
    if (c.guide || c.loose || c.trip.one) continue; // (a one-way trip has no kerb to rest at)
    const [a, b] = restsAt(c.trip, tripPose(c.trip, t - st.lag, () => 0));
    rests.set(`a${c.trip.id}`, a);
    rests.set(`b${c.trip.id}`, b);
  }
  // (97, 98: "a" and "b", the two ends of a trip. Anything else is a car standing there until somebody drives it off.)
  const hold = (key) => {
    const kind = key.charCodeAt(0);
    return kind === 97 || kind === 98 ? rests.get(key) ?? 0 : how.gone?.(key) ? 0 : 1;
  };
  for (const c of cars) {
    c.waits = 0; // 2: for something it is about to run into; 1: for a car coming the other way through a narrow stretch ahead
    c.jam = false;
    c.hidden = false;
    c.passing = false;
    if (c.loose) {
      // Where it is, and where it will be if it keeps straight on as it is going.
      const l = c.loose;
      const fast = l.speed > 1;
      c.pose = { x: l.x, y: l.y, yaw: l.yaw, moving: fast, leg: 1, rolled: 0, out: false, over: false };
      c.box = boxOf(c.pose);
      c.ahead = LOOKS.map((s, i) => (fast && i < AHEAD_S.length ? { x: c.box.x + c.box.fx * l.speed * s, y: c.box.y + c.box.fy * l.speed * s, fx: c.box.fx, fy: c.box.fy } : null));
      c.going = true;
      c.rank = 3;
      c.st.blocked = !fast; // (standing: the others reckon with where it is, not with where it is going)
      continue;
    }
    if (c.guide) {
      const g = c.guide;
      c.pose = guidePose(c.trip, g.along, hold, c.st.tuck, c.st.tight);
      c.box = boxOf(g.at ?? c.pose);
      c.ahead = LOOKS.map((s) => {
        const pose = guidePose(c.trip, g.along + g.pace * s, hold, 0, c.st.tight);
        return pose.moving ? boxOf(pose) : null;
      });
    } else {
      const tau = t - c.st.lag;
      c.pose = tripPose(c.trip, tau, hold, c.st.tuck, c.st.tight);
      c.box = boxOf(c.pose);
      c.ahead = LOOKS.map((s) => {
        const pose = tripPose(c.trip, tau + s, hold, 0, c.st.tight);
        return pose.moving ? boxOf(pose) : null;
      });
    }
    c.going = c.pose.moving || c.ahead.some((box) => box);
    // A one-way trip's car that is away between runs: nobody waits for it, but it waits where it is, out of
    // sight, until there is room for it to come in.
    c.hidden = !!c.pose.gone;
    // Who gives way to whom when two would meet: a car pulling out waits for one in its lane, and a car in its
    // lane for one that is already out round a parked car or pulling in.
    const left = c.trip.length - c.pose.rolled;
    c.rank = !c.pose.moving || c.pose.rolled < EASE_M ? 0 : c.pose.out || left < EASE_M ? 2 : 1;
  }
  /**
   * Whether `a`, going on as its timetable has it, would run into `b`: where b will be, or where b stands if it
   * is waiting. 2: within the next few seconds. 1: later than that, head on. 0: no.
   */
  const wouldHit = (a, b) => {
    const still = !!b.st.blocked;
    // A car in front going the same way, holding back for a moment, is followed: it is waited for when a is close
    // upon it (the first look), not from as far off as a looks. Else every such moment runs back down a line of
    // cars, each stopping for the one in front.
    const follows = still && a.box.fx * b.box.fx + a.box.fy * b.box.fy > 0.7 && (b.box.x - a.box.x) * a.box.fx + (b.box.y - a.box.y) * a.box.fy > 0;
    for (let i = 0; i < LOOKS.length; i++) {
      const mine = a.ahead[i];
      if (!mine) continue;
      const far = i >= AHEAD_S.length;
      if (still) {
        if (!far && (!follows || i === 0) && boxesMeet(mine, b.box)) return 2;
        continue;
      }
      for (let j = i - 1; j <= i + 1; j++) {
        // (The looks either side are 0.6 s off, which covers what falls between two looks. But past the last near
        // look the next is 1.2 s on: against that one a car would seem to run into whoever follows it 20 m behind.)
        if (!far && j >= AHEAD_S.length) continue;
        // (Where b will be then; or, if its timetable has it at rest by then, where it was last on the move. But a
        // one-way trip's car is not at rest at the end of its run: it is gone, and stands in nobody's way.)
        const theirs = j < 0 ? b.box : j < LOOKS.length ? b.ahead[j] ?? (b.trip.one ? null : b.ahead.findLast((box, k) => box && k < j) ?? b.box) : null;
        if (!theirs || (far && mine.fx * theirs.fx + mine.fy * theirs.fy > -0.7)) continue;
        if (boxesMeet(mine, theirs)) return far ? 1 : 2;
      }
    }
    return 0;
  };
  /**
   * Whether `a`, a driven car that passes, is going by `b` just now: b is in a's lane, going the same way and
   * slower, and is beside a or no further ahead than a goes in PASS_AHEAD_S (and a few metres).
   */
  const overtakes = (a, b) => {
    const g = a.guide;
    if (!g?.passes || !(g.pace > 0) || b.hidden || a.box.fx * b.box.fx + a.box.fy * b.box.fy <= 0.7) return false;
    const on = (b.box.x - a.box.x) * a.box.fx + (b.box.y - a.box.y) * a.box.fy;
    if (on < -(CAR_LONG + 1.5) || on > g.pace * PASS_AHEAD_S + PASS_AHEAD_M) return false;
    if (Math.abs((b.box.x - a.pose.x) * -a.box.fy + (b.box.y - a.pose.y) * a.box.fx) > PASS_LANE_M) return false;
    const next = b.ahead[0];
    return (next ? Math.hypot(next.x - b.box.x, next.y - b.box.y) / LOOKS[0] : 0) < g.pace * 0.9;
  };
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      // (A car a driven one is going by is not waited for, standing or moving; nor does it wait for the one going by.)
      if (!a.hidden && !b.hidden && (a.guide?.passes || b.guide?.passes)) {
        const rx = b.box.x - a.box.x, ry = b.box.y - a.box.y;
        if (rx * rx + ry * ry <= 150 * 150) {
          if (overtakes(a, b)) { a.passing = true; continue; }
          if (overtakes(b, a)) { b.passing = true; continue; }
        }
      }
      if (!a.going || !b.going) continue; // (a car at rest at the kerb is steered round, not waited for)
      if (a.loose && b.loose) continue;
      if (a.hidden && b.hidden) {
        // Both away, and due in at much the same place and moment (two cars of one run): they take turns, the one
        // with the larger number waiting where it is.
        if (wouldHit(a, b) || wouldHit(b, a)) (a.trip.id > b.trip.id ? a : b).waits = 2;
        continue;
      }
      const rx = b.box.x - a.box.x, ry = b.box.y - a.box.y;
      if (rx * rx + ry * ry > 150 * 150) continue;
      if (boxesMeet(a.box, b.box) && (a.hidden || b.hidden)) {
        (a.hidden ? a : b).waits = 2; // (something is where it would come in)
        continue;
      }
      if (boxesMeet(a.box, b.box) && a.box.fx * b.box.fx + a.box.fy * b.box.fy > 0.7) {
        // Too near each other, or inside each other, and going the same way (two that began the moment this game
        // came to look, or one that pulled out beside the other): the one behind holds back until they are apart.
        const rear = rx * a.box.fx + ry * a.box.fy > 0 || (rx * a.box.fx + ry * a.box.fy === 0 && a.trip.id > b.trip.id) ? a : b;
        if (!rear.loose) rear.waits = 2;
        continue;
      }
      if (boxesMeet(a.box, b.box)) {
        // Side by side already, or inside each other: nothing is gained by holding them there. But one that
        // stands drawn in to let the other squeeze by stays as it is until the other has gone by.
        const aStands = !a.loose && !!a.st.blocked && a.st.rate > 0.8;
        const bStands = !b.loose && !!b.st.blocked && b.st.rate > 0.8;
        if (aStands && !bStands) a.waits = 2;
        else if (bStands && !aStands) b.waits = 2;
        continue;
      }
      const ab = a.loose || b.hidden || t < a.st.ghost ? 0 : wouldHit(a, b);
      const ba = b.loose || a.hidden || t < b.st.ghost ? 0 : wouldHit(b, a);
      if (!ab && !ba) continue;
      const aBehind = rx * a.box.fx + ry * a.box.fy > 0 && -(rx * b.box.fx + ry * b.box.fy) <= 0;
      const bBehind = -(rx * b.box.fx + ry * b.box.fy) > 0 && rx * a.box.fx + ry * a.box.fy <= 0;
      // (A car is not stopped for one that somebody is driving up behind it: that is for them to see to.)
      if ((a.loose && aBehind) || (b.loose && bBehind)) continue;
      if (ab && ba) {
        // Each would run into the other. One behind the other, going the same way: the one behind waits, and the
        // one in front goes on (in a line of cars each is where the one in front was a moment ago, which is no
        // reason for the front one to stop). Else, if one is standing already, the other cannot go through it,
        // so both stand: a jam, once both have. Otherwise, of two that face each other, the one of lower rank.
        if (aBehind || bBehind) {
          if (aBehind) a.waits = Math.max(a.waits, ab); else b.waits = Math.max(b.waits, ba);
          continue;
        }
        if (a.st.blocked || b.st.blocked) {
          if (a.st.blocked && b.st.blocked && ab === 2 && ba === 2) a.jam = b.jam = true;
          a.waits = Math.max(a.waits, ab);
          b.waits = Math.max(b.waits, ba);
          continue;
        }
        const aWaits = a.rank !== b.rank ? a.rank < b.rank : a.trip.id > b.trip.id;
        if (aWaits) a.waits = Math.max(a.waits, ab); else b.waits = Math.max(b.waits, ba);
      } else if (ab) a.waits = Math.max(a.waits, ab);
      else b.waits = Math.max(b.waits, ba);
    }
  }
  const ease = 1 - Math.exp(-5 * dt);
  for (const c of cars) {
    if (c.loose) continue;
    const st = c.st;
    // Two that wait for each other: after a while the one with the smaller number goes, through the other if need be.
    st.stuck = c.jam ? (st.stuck ?? 0) + dt : 0;
    if (st.stuck > STUCK_S + (c.trip.id % 7) + (c.pose.over ? 0 : KERB_STUCK_S)) { st.ghost = t + GHOST_S; st.stuck = 0; c.waits = 0; }
    // For a car coming through a narrow stretch it waits where there is room: so, out round a parked car
    // itself, it goes on until it is back in its lane, and waits there.
    const byCar = c.waits === 2 || (c.waits === 1 && !c.pose.out);
    // (A car that has fallen as far behind as it may stops waiting, and drives on.)
    // (A one-way trip's car may wait as long as it must while it is away, out of sight; and what it was behind as
    // it came in does not count against what it may wait on the road.)
    const most = c.trip.one ? (c.hidden ? Infinity : LAG_MOST_S + (st.from ?? 0)) : LAG_MOST_S;
    const blocked = (byCar || (how.also ? !!how.also(c) : false)) && st.lag < most;
    // Held back, its clock stops; free again, it makes the time up: gently on the road, at once while it stands at a kerb.
    // (A one-way trip has no timetable anybody else keeps: on the road it does not hurry to make time up, which
    // would only run it into the car in front again; it sheds what it is behind while it is away between runs.)
    const want = blocked ? 1 : byCar || st.lag <= 0 || c.trip.one ? 0 : c.pose.moving ? -0.3 : -1;
    st.rate += (want - st.rate) * ease;
    // Away between runs there is nothing to slow down gently: a car that must wait to come in waits at once. And
    // there it sheds what it is behind, three seconds in each: but not in its last moments away, when the others
    // (and it) reckon with when it will come in.
    if (c.hidden) st.rate = blocked ? 1 : st.lag > 0 && c.pose.until > ONE_SETTLE_S ? -3 : 0;
    st.lag = Math.min(most, Math.max(0, st.lag + st.rate * dt));
    if (c.hidden) st.from = st.lag;
    if (st.lag === 0 && st.rate < 0) st.rate = 0;
    // Standing for another car, it draws in to its kerb as far as there is room, to let the other by.
    st.tuck = Math.min(1, Math.max(0, st.tuck + (blocked && byCar && st.rate > 0.8 ? dt : -dt) * 1.2));
    // Let out of a jam, it squeezes by: closer than it would choose to what stands at the kerbs, for as long as that lasts.
    st.tight = Math.min(1, Math.max(0, st.tight + (t < st.ghost ? dt : -dt) * 1.2));
    st.blocked = blocked;
    st.byCar = byCar;
    st.pass = c.passing;
  }
  return { hold };
}
