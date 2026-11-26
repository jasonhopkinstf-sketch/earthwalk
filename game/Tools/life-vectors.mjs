// Prints test numbers from the browser's movement rules (lifemotion.js, trafficmotion.js), for
// checking the Windows game's C++ port against them:
//
//   node game/Tools/life-vectors.mjs <out.json>
//   UnrealEditor.exe <uproject> -game -EWLifeTest=<out.json>     (logs "EarthWalk: life test: ..." and quits)
//
// Fixed homes, trips and times go through hash32, creatureAt, callTime, tripPose, trainPose, pointAt
// and headingAt; the game runs the same inputs and reports the largest difference. And a made-up street
// with cars parked along it and four cars driving up and down it goes through setSpots, restPose and
// seven minutes of giveWay: the game must steer round the same cars and wait for the same ones.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const js = (name) => import(pathToFileURL(join(here, "../../server/public/js", name)).href);
const { hash32, creatureAt, callTime, memberId, SPECIES, CALL_SLOT } = await js("lifemotion.js");
const { prepare, tripPose, trainPose, pointAt, headingAt, setSpots, moreSpots, restPose, giveWay, guideTrip, guidePose, guideAim } = await js("trafficmotion.js");

const T0 = 1795262400; // late 2026, in seconds
const times = [];
for (let i = 0; i < 40; i++) times.push(T0 + i * 0.731 + (hash32(i, 77) / 4294967296) * 90000);
times.push(0, 1, 1e9 + 0.5, 4294967296.25, 2 ** 31 - 0.001, 2 ** 31 + 7.5);

const hashes = [];
for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 2], [2863311530, 5], [4294967295, 4294967295], [123456789, 0x464f4355], [7, 2147483648], [305419896, 1073741823]]) {
  hashes.push({ a, b, h: hash32(a, b) });
}

const homes = [];
let seed = 12345;
const next = () => (seed = hash32(seed, 99));
for (const sp of Object.keys(SPECIES)) {
  for (let i = 0; i < 3; i++) {
    const id = Math.max(1, next());
    const r = sp === "bird" ? 40 + (next() % 60) : 1 + (next() % 4000) / 100;
    homes.push({ id, sp, n: 1 + (next() % 12), r });
  }
}
homes.push({ id: 4294967295, sp: "cow", n: 3, r: 80 }, { id: 1, sp: "cat", n: 1, r: 1 });

const creatures = [];
for (const home of homes) {
  for (let k = 0; k < home.n; k += Math.max(1, Math.floor(home.n / 3))) {
    for (const t of times) {
      const c = creatureAt(home, k, t);
      creatures.push({ home, k, t, id: c.id, x: c.x, y: c.y, alt: c.alt, yaw: c.yaw, moving: c.moving, gait: c.gait, pace: c.pace, graze: c.graze });
    }
  }
}

const calls = [];
for (const home of homes) {
  const id = memberId(home.id, 0);
  let found = 0;
  for (let i = 0; i < 400; i++) {
    const slot = Math.floor(T0 / CALL_SLOT) + i;
    const at = callTime(id, home.sp, slot);
    if (at !== null) found++;
    if (i < 12 || (at !== null && found <= 6)) calls.push({ id, sp: home.sp, slot, at });
  }
}
calls.push({ id: 5, sp: "cow", slot: -7, at: callTime(5, "cow", -7) }, { id: 5, sp: "cow", slot: 2 ** 30 + 3, at: callTime(5, "cow", 2 ** 30 + 3) });

// Paths: a made-up street with bends and a pause, in metres and seconds.
function makePath(id, points, pause) {
  const path = [];
  let x = (next() % 2000) / 10 - 100;
  let y = (next() % 2000) / 10 - 100;
  let ang = (next() % 628) / 100;
  let t = 0;
  for (let i = 0; i < points; i++) {
    path.push(x, y, t);
    if (pause && i === Math.floor(points / 2)) { t += 14; path.push(x, y, t); }
    const step = pause ? 12 : 4;
    ang += ((next() % 100) - 50) / 300;
    x += Math.cos(ang) * step;
    y += Math.sin(ang) * step;
    t += step / (3 + (next() % 80) / 10);
  }
  return path;
}
const trips = [];
for (let i = 0; i < 6; i++) {
  const id = Math.max(1, next());
  trips.push({ id, w: 3 + (next() % 90) / 10, left: i % 2 === 1, da: 5 + (next() % 90), db: 5 + (next() % 60), path: makePath(id, 20 + (next() % 60), false) });
}
trips.push({ id: 77, w: 2.5, left: false, da: 1, db: 1, path: [0, 0, 0, 4, 0, 1.5] });
const trains = [];
for (let i = 0; i < 4; i++) {
  const id = Math.max(1, next());
  trains.push({ id, w: 0, left: false, da: 10 + (next() % 40), db: 10 + (next() % 40), path: makePath(id, 30 + (next() % 80), true) });
}

const tripPoses = [];
for (const trip of trips) {
  const p = prepare(trip);
  for (const t of times) {
    for (const dt of [0, p.period * 0.13, p.period * 0.37, p.period * 0.61, p.period * 0.88]) {
      const pose = tripPose(p, t + dt);
      tripPoses.push({ trip: trips.indexOf(trip), t: t + dt, ...pose });
    }
  }
}
const trainPoses = [];
for (const train of trains) {
  const p = prepare(train);
  for (const t of times) {
    for (const dt of [0, p.period * 0.21, p.period * 0.47, p.period * 0.77]) {
      const pose = trainPose(p, t + dt);
      const at = pointAt(p, pose.along);
      trainPoses.push({ train: trains.indexOf(train), t: t + dt, ...pose, x: at[0], y: at[1], heading: headingAt(p, pose.along, 6), length: p.length, period: p.period });
    }
  }
}

// ---- a street for giving way: 240 m with a slow bend, four cars (two from each end), and cars parked at both kerbs
function streetPath(reversed) {
  const pts = [];
  let x = 30, y = -40, ang = 0.2;
  for (let i = 0; i <= 60; i++) { pts.push([x, y]); ang += 0.004; x += Math.cos(ang) * 4; y += Math.sin(ang) * 4; }
  if (reversed) pts.reverse();
  const path = [];
  let t = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) t += 4 / (i < 3 || i > pts.length - 4 ? 1.5 : 5.5);
    path.push(pts[i][0], pts[i][1], Math.round(t * 100) / 100);
  }
  return path;
}
const kerbTrips = [
  { id: 1001, w: 6, left: false, da: 7, db: 9, path: streetPath(false) },
  { id: 2002, w: 6, left: false, da: 21, db: 5, path: streetPath(false) },
  { id: 3003, w: 6, left: false, da: 11, db: 6, path: streetPath(true) },
  { id: 4004, w: 6, left: false, da: 4, db: 15, path: streetPath(true) },
];
const kerbReady = kerbTrips.map((trip) => prepare(trip));
// (Not level with a point of the path: there two stretches of it are equally near, and which is taken hangs on the last digit.)
const kerbParked = [];
for (const [id, along, side] of [[11, 45.3, 1], [12, 83.2, -1], [13, 118.6, 1], [14, 121.9, -1], [15, 166.7, 1], [16, 201.4, -1], [17, 150.9, -1]]) {
  const a = pointAt(kerbReady[0], along - 1);
  const b = pointAt(kerbReady[0], along + 1);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const at = pointAt(kerbReady[0], along);
  kerbParked.push({ id, x: at[0] - ((b[1] - a[1]) / len) * 2.05 * side, y: at[1] + ((b[0] - a[0]) / len) * 2.05 * side });
}
const kerbRests = [];
const kerbSpots = kerbParked.map((p) => ({ x: p.x, y: p.y, key: `p${p.id}` }));
kerbReady.forEach((trip, n) => {
  for (const far of [false, true]) {
    const at = restPose(trip, far);
    kerbRests.push({ trip: n, far, x: at.x, y: at.y, yaw: at.yaw });
    kerbSpots.push({ x: at.x, y: at.y, key: `${far ? "b" : "a"}${trip.id}` });
  }
});
for (const trip of kerbReady) setSpots(trip, kerbSpots.filter((s) => s.key !== `a${trip.id}` && s.key !== `b${trip.id}`));
// A pose with every spot taken; and one with some half taken or empty, and the car drawn in to its kerb a little.
const kerbHold = (key) => (key[0] === "p" ? (Number(key.slice(1)) % 3) / 2 : 0.5);
const kerbPoses = [];
kerbReady.forEach((trip, n) => {
  for (let t = T0; t < T0 + trip.period; t += 0.83) {
    const all = tripPose(trip, t);
    const some = tripPose(trip, t, kerbHold, 0.4);
    kerbPoses.push({ trip: n, t, x: all.x, y: all.y, yaw: all.yaw, out: all.out, sx: some.x, sy: some.y, syaw: some.yaw, sout: some.out });
  }
});
// Seven minutes of the four of them giving way, a tenth of a second at a time; parked car 15 has been driven off.
const giving = kerbReady.map((trip) => ({ trip, st: { lag: 0 } }));
const give = { t0: T0 + 3, dt: 0.1, steps: 4200, every: 150, rows: [], waited: 0, behind: 0 };
for (let i = 1; i <= give.steps; i++) {
  giveWay(giving, give.t0 + i * give.dt, give.dt, { gone: (key) => Number(key.slice(1)) === 15 });
  for (const c of giving) { if (c.st.byCar) give.waited++; give.behind = Math.max(give.behind, c.st.lag); }
  if (i % give.every === 0) giving.forEach((c, n) => give.rows.push({ step: i, car: n, x: c.pose.x, y: c.pose.y, yaw: c.pose.yaw, lag: c.st.lag, tuck: c.st.tuck, blocked: !!c.st.blocked }));
}

// ---- a guided car on the same street (a taxi on its way, or a car driving somebody): its lane a metre and a half
// to the right of the middle, a point every four metres; and a car somebody has left standing in the other lane.
const lanePts = [];
{
  const mid = [];
  for (let i = 0; i <= 60; i++) mid.push(pointAt(kerbReady[0], Math.min(kerbReady[0].length, i * 4 + 0.37)));
  for (let i = 0; i < mid.length; i++) {
    const a = mid[Math.max(0, i - 1)], b = mid[Math.min(mid.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    lanePts.push({ x: mid[i][0] - ((b[1] - a[1]) / len) * 1.5, y: mid[i][1] + ((b[0] - a[0]) / len) * 1.5 });
  }
}
const guided = { id: 5005, w: 6, pts: lanePts, poses: [], aims: [] };
const way = setSpots(guideTrip(guided.id, false, lanePts, guided.w), kerbSpots);
guided.spots = way.spots.map((s) => ({ along: s.along, aside: s.aside }));
for (let along = -2; along < way.length + 5; along += 3.7) {
  const all = guidePose(way, along);
  const some = guidePose(way, along, kerbHold, 0.4, 0.5);
  guided.poses.push({ along, x: all.x, y: all.y, yaw: all.yaw, over: all.over, moving: all.moving, sx: some.x, sy: some.y, syaw: some.yaw, sover: some.over });
}
for (let along = 3; along < way.length; along += 11.3) {
  const on = guidePose(way, along);
  // From a little off the line, and from well off it; free, and held back.
  for (const [off, go] of [[0.05, 1], [0.8, 1], [4, 1], [0.6, 0.1]]) {
    const aim = guideAim(way, along, on.x + off * 0.6, on.y - off * 0.8, 0.17, kerbHold, 0.2, go, 0.3);
    guided.aims.push({ along, x: on.x + off * 0.6, y: on.y - off * 0.8, go, ax: aim.x, ay: aim.y, ayaw: aim.yaw, off: aim.off, creep: aim.creep });
  }
}
// Seven minutes more of giving way: the four cars again, the guided car going down the street over and over by the
// clock (less what it has waited), and the standing car, which they all go round or wait for.
const stoodAt = guidePose(guideTrip(1, false, lanePts.slice().reverse().map((p, i, all) => {
  // (The other lane: three metres across the street from this one, driven the other way.)
  const a = all[Math.max(0, i - 1)], b = all[Math.min(all.length - 1, i + 1)];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: p.x - ((b.y - a.y) / len) * 3, y: p.y + ((b.x - a.x) / len) * 3 };
})), 97.3);
guided.stood = { id: 6006, x: stoodAt.x, y: stoodAt.y, yaw: stoodAt.yaw };
const stoodSpot = [{ x: guided.stood.x, y: guided.stood.y, key: `m${guided.stood.id}` }];
const street2 = kerbTrips.map((trip) => prepare(trip));
for (const trip of street2) moreSpots(setSpots(trip, kerbSpots.filter((s) => s.key !== `a${trip.id}` && s.key !== `b${trip.id}`)), stoodSpot);
moreSpots(way, stoodSpot);
const giving2 = street2.map((trip) => ({ trip, st: { lag: 0 } }));
const guideSt = { lag: 0 };
const looseSt = { lag: 0 };
const give2 = { t0: T0 + 3, dt: 0.1, steps: 4200, every: 150, pace: 9, rows: [], waited: 0, behind: 0 };
for (let i = 1; i <= give2.steps; i++) {
  const along = (((i * give2.dt - guideSt.lag) * give2.pace) % way.length + way.length) % way.length;
  const car = { trip: way, st: guideSt, guide: { along, pace: give2.pace } };
  const loose = { trip: { id: guided.stood.id }, st: looseSt, loose: { x: guided.stood.x, y: guided.stood.y, yaw: guided.stood.yaw, speed: 0 } };
  const all = [...giving2, car, loose];
  giveWay(all, give2.t0 + i * give2.dt, give2.dt, { gone: (key) => key[0] === "p" && Number(key.slice(1)) === 15 });
  if (guideSt.byCar) give2.waited++;
  give2.behind = Math.max(give2.behind, guideSt.lag);
  if (i % give2.every === 0) [...giving2, car].forEach((c, n) => give2.rows.push({ step: i, car: n, x: c.pose.x, y: c.pose.y, yaw: c.pose.yaw, lag: c.st.lag, tuck: c.st.tuck, tight: c.st.tight, blocked: !!c.st.blocked }));
}
guided.give = give2;

// ---- a one-way carriageway: the same line of road, seven metres wide (two lanes), with six cars on one-way trips
// that begin at different points of it and run for different lengths. They drive along, are gone, and come in again;
// two parked cars stand at its edge; and a street car's trip crosses it (so that somebody waits for somebody).
// (Two pairs of them make the same run, as the cars of one run do: they come in at the same spot, and take turns.)
const oneTrips = [[6101, 0, 61, 12], [6102, 5, 61, 9], [6103, 14, 52, 21], [6104, 20, 61, 8], [6105, 27, 58, 15], [6106, 33, 61, 30], [6107, 0, 61, 12], [6109, 20, 61, 8], [6111, 20, 61, 8]].map(([id, from, to, da]) => {
  const path = [];
  let t = 0;
  for (let i = from; i < to; i++) {
    const at = pointAt(kerbReady[0], Math.min(kerbReady[0].length, i * 4 + 0.21));
    if (i > from) t += Math.hypot(at[0] - path[path.length - 3], at[1] - path[path.length - 2]) / (i % 9 === 0 ? 14.5 : 16);
    path.push(at[0], at[1], Math.round(t * 100) / 100);
  }
  return { id, w: 7, left: false, da, db: 0, one: true, path };
});
const oneReady = oneTrips.map((trip) => prepare(trip));
const oneSpots = [[21, 61.3, 1], [22, 140.7, -1]].map(([id, along, side]) => {
  const a = pointAt(kerbReady[0], along - 1), b = pointAt(kerbReady[0], along + 1), at = pointAt(kerbReady[0], along);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { id, x: at[0] - ((b[1] - a[1]) / len) * 3.4 * side, y: at[1] + ((b[0] - a[0]) / len) * 3.4 * side };
});
for (const trip of oneReady) setSpots(trip, oneSpots.map((p) => ({ x: p.x, y: p.y, key: `p${p.id}` })));
const onePoses = [];
oneReady.forEach((trip, n) => {
  for (let t = T0; t < T0 + trip.period * 1.3; t += 0.37) {
    const p = tripPose(trip, t);
    onePoses.push({ trip: n, t, x: p.x, y: p.y, yaw: p.yaw, moving: p.moving, gone: p.gone, fade: p.fade, until: p.until ?? 0, over: p.over, rolled: p.rolled });
  }
});
// A street car that crosses the carriageway, out and back, at right angles half way along it.
const crossAt = pointAt(kerbReady[0], 120), crossTo = pointAt(kerbReady[0], 122);
const crossLen = Math.hypot(crossTo[0] - crossAt[0], crossTo[1] - crossAt[1]);
const crossDir = [-(crossTo[1] - crossAt[1]) / crossLen, (crossTo[0] - crossAt[0]) / crossLen];
const crossPath = [];
for (let i = 0; i <= 20; i++) crossPath.push(crossAt[0] + crossDir[0] * (i * 4 - 40.3), crossAt[1] + crossDir[1] * (i * 4 - 40.3), Math.round(((i * 4) / 5.5) * 100) / 100);
const crossTrip = { id: 7007, w: 6, left: false, da: 9, db: 13, path: crossPath };
const crossing = prepare(crossTrip);
setSpots(crossing, []);
const givingOne = [...oneReady.map((trip) => ({ trip, st: { lag: 0 } })), { trip: crossing, st: { lag: 0 } }];
const giveOne = { t0: T0 + 3, dt: 0.1, steps: 4200, every: 150, rows: [], waited: 0, behind: 0, shown: 0 };
for (let i = 1; i <= giveOne.steps; i++) {
  giveWay(givingOne, giveOne.t0 + i * giveOne.dt, giveOne.dt, { gone: (key) => Number(key.slice(1)) === 22 });
  for (const c of givingOne) { if (c.st.byCar) giveOne.waited++; giveOne.behind = Math.max(giveOne.behind, c.st.lag); if (!c.pose.gone) giveOne.shown++; }
  if (i % giveOne.every === 0) givingOne.forEach((c, n) => giveOne.rows.push({ step: i, car: n, x: c.pose.x, y: c.pose.y, yaw: c.pose.yaw, lag: c.st.lag, rate: c.st.rate, gone: !!c.pose.gone, blocked: !!c.st.blocked }));
}
const oneway = { trips: oneTrips, parked: oneSpots, spots: oneReady.map((trip) => trip.spots.map((s) => ({ along: s.along, aside: s.aside }))), poses: onePoses, cross: crossTrip, give: giveOne };
const kerb = { trips: kerbTrips, parked: kerbParked, rests: kerbRests, spots: kerbReady.map((trip) => trip.spots.map((s) => ({ along: s.along, aside: s.aside }))), poses: kerbPoses, give, guided, oneway };

const file = process.argv[2];
if (!file) throw new Error("usage: node life-vectors.mjs <out.json>");
writeFileSync(file, JSON.stringify({ hashes, creatures, calls, trips, trains, tripPoses, trainPoses, kerb }));
console.log(`wrote ${file}: ${hashes.length} hashes, ${creatures.length} creatures, ${calls.length} calls, ${tripPoses.length} car poses, ${trainPoses.length} train poses, ${kerbPoses.length} poses beside parked cars, ${give.rows.length} of giving way (cars waited ${give.waited} tenths of a second for each other, ${give.behind.toFixed(1)} s behind at most); one-way trips: ${onePoses.length} poses, ${giveOne.rows.length} of giving way (waited ${giveOne.waited} tenths of a second, ${giveOne.behind.toFixed(1)} s behind at most, ${(giveOne.shown / giveOne.steps).toFixed(1)} of ${givingOne.length} cars on the road on average); a guided car: ${guided.poses.length} poses, ${guided.aims.length} aims, ${give2.rows.length} of giving way (it waited ${give2.waited} tenths of a second, ${give2.behind.toFixed(1)} s behind at most)`);
