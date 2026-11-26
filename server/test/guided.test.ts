// Guided cars: a taxi on its way to its fare, and a taxi or a car driving somebody to a place. They keep no
// timetable, but they steer round what stands at the kerbs and give way to the other cars as those do
// (trafficmotion.js, "a guided car"). Here they are driven round a village among its own traffic.

import { test } from "node:test";
import assert from "node:assert/strict";
import { latToY, lonToX, metersPerTile } from "../src/geo.ts";
import type { Features, Pt } from "../src/osm.ts";
import { placeTraffic } from "../src/traffic.ts";
import {
  alongOf, boxesMeet, CREEP_PACE, giveWay, guideAim, guidePose, guideTrip, moreSpots, prepare, restPose, setSpots, tripPose,
  type CarBox, type CarState, type GivingCar, type LooseCar, type PreparedTrip,
} from "../public/js/trafficmotion.js";

const PARIS: [number, number] = [33185, 22545];
const LONDON: [number, number] = [Math.floor(lonToX(-0.12)), Math.floor(latToY(51.5))];
const toRad = (deg: number): number => (deg * Math.PI) / 180;
const boxOf = (c: { x: number; y: number; yaw: number }): CarBox => ({ x: c.x, y: c.y, fx: Math.sin(toRad(c.yaw)), fy: -Math.cos(toRad(c.yaw)) });
/** A car as it is drawn: inside that is through it. */
const [LONG, WIDE] = [4.2, 1.8];

/** The village of traffic.test.ts: three streets each way, all for two-way traffic here, and a house every 40 m. */
function village(cx: number, cy: number): Features {
  const f: Features = { buildings: [], roads: [], areas: [], trees: [], addresses: [], coast: [], fields: [] };
  const S = metersPerTile(cy + 0.5);
  const stops = [-0.2, 0.2, 0.5, 0.8, 1.2];
  [0.2, 0.5, 0.8].forEach((v, n) => {
    f.roads.push({ id: 100 + n, cls: "road", width: 6, hw: "residential", pts: stops.map((u): Pt => [cx + u, cy + v]) });
    f.roads.push({ id: 200 + n, cls: "road", width: n === 1 ? 8 : 6, hw: n === 1 ? "tertiary" : "residential", pts: stops.map((u): Pt => [cx + v, cy + u]) });
  });
  const side = 8 / S;
  let id = 1000;
  for (const v of [0.15, 0.25, 0.45, 0.55, 0.75, 0.85]) {
    for (let u = 0.05; u < 1; u += 0.1) {
      if ([0.2, 0.5, 0.8].some((x) => Math.abs(u - x) < 0.04)) continue;
      f.buildings.push({ id: id++, ring: [[cx + u, cy + v], [cx + u + side, cy + v], [cx + u + side, cy + v + side], [cx + u, cy + v + side]], height: 6, kind: "house" });
    }
  }
  return f;
}

/**
 * The lane of a way along the middles of roads, as the server sends a taxi's or a driven car's: a point every 8 m,
 * each a quarter of the road's width over to the car's own side (route.ts, `laned`).
 */
function lane(corners: [number, number][], width: number, left: boolean): { x: number; y: number }[] {
  const mid: [number, number][] = [];
  for (let i = 0; i + 1 < corners.length; i++) {
    const [a, b] = [corners[i], corners[i + 1]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) mid.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  const over = Math.min(width / 4, width / 2 - 0.95, 2.4) * (left ? -1 : 1);
  return mid.map((p, i) => {
    const a = mid[Math.max(0, i - 1)], b = mid[Math.min(mid.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // To the right of the way it is going: x east and y south, so that is (-dy, dx).
    return { x: p[0] - ((b[1] - a[1]) / len) * over, y: p[1] + ((b[0] - a[0]) / len) * over };
  });
}

for (const [name, [cx, cy], left] of [["Paris", PARIS, false], ["London", LONDON, true]] as const) {
  test(`${name}: a taxi on its way, and a car driving somebody, go round the parked cars and give way like the rest`, () => {
    const S = metersPerTile(cy + 0.5);
    const { parked, trips } = placeTraffic(cx, cy, village(cx, cy));
    assert.ok(parked.length > 10 && trips.length > 3, "there is traffic to drive among");
    assert.equal(trips[0].left, left);
    const kerb = parked.map((p) => ({ id: p.id, x: (p.wx - cx) * S, y: (p.wy - cy) * S, yaw: p.yaw }));
    const cars: GivingCar[] = trips.map((trip) => ({
      trip: prepare({ id: trip.id, w: trip.w, left: trip.left, da: trip.dwellA, db: trip.dwellB, path: trip.path.flatMap(([x, y, t]) => [(x - cx) * S, (y - cy) * S, t]) }),
      st: { lag: 0 },
    }));
    const rests = cars.flatMap(({ trip }) => [false, true].map((far) => ({ id: trip.id, far, ...restPose(trip, far) })));
    const spots = [...kerb.map((p) => ({ x: p.x, y: p.y, key: `p${p.id}` })), ...rests.map((r) => ({ x: r.x, y: r.y, key: `${r.far ? "b" : "a"}${r.id}` }))];
    for (const { trip } of cars) setSpots(trip, spots.filter((s) => s.key !== `a${trip.id}` && s.key !== `b${trip.id}`));

    // ---- the ways driven: along each street both ways, and two that turn a corner
    const at = (u: number, v: number): [number, number] => [u * S, v * S];
    const ways: { pts: { x: number; y: number }[]; w: number }[] = [];
    const way = (corners: [number, number][], w: number): void => { ways.push({ pts: lane(corners, w, left), w }); };
    for (const v of [0.2, 0.5, 0.8]) {
      way([at(0.03, v), at(0.97, v)], 6);
      way([at(0.97, v), at(0.03, v)], 6);
      const w = v === 0.5 ? 8 : 6;
      way([at(v, 0.03), at(v, 0.97)], w);
      way([at(v, 0.97), at(v, 0.03)], w);
    }
    way([at(0.03, 0.2), at(0.8, 0.2), at(0.8, 0.97)], 6);
    way([at(0.2, 0.97), at(0.2, 0.5), at(0.97, 0.5)], 6);

    // ---- left to the lane alone, as it was: a guided car goes through the parked cars. Something to mend.
    let through = 0;
    for (const [k, { pts }] of ways.entries()) {
      const plain = guideTrip(9000 + k, left, pts);
      for (let d = 0; d < plain.length; d += 1) if (kerb.some((p) => boxesMeet(boxOf(guidePose(plain, d)), boxOf(p), LONG, WIDE))) through++;
    }
    assert.ok(through > 100, `on its lane alone a guided car drives through the parked cars (${through} metres of it)`);

    const count = { parked: 0, cars: 0, taxiWaits: 0, driveWaits: 0, behind: 0, runs: 0, offLine: 0, intoStanding: 0 };
    const t0 = 1_795_000_000;
    const DT = 0.1;
    let t = t0;
    const tick = (extra: (GivingCar | LooseCar)[], gone: (key: string) => boolean): ((key: string) => number) => {
      const { hold } = giveWay([...cars, ...extra], t, DT, { gone });
      t += DT;
      return hold;
    };
    /** A guided car, where it is: is it inside a parked car, or a car on its trip? (EW_SAY=1 says where.) */
    const tally = (box: CarBox, what: string): void => {
      const hit = kerb.find((p) => boxesMeet(box, boxOf(p), LONG, WIDE));
      if (hit) { count.parked++; if (process.env.EW_SAY) console.log("in a parked car:", what, hit.id); }
      for (const c of cars) if (boxesMeet(box, c.box!, LONG, WIDE)) { count.cars++; if (process.env.EW_SAY) console.log("in a car on its trip:", what, c.trip.id); }
    };

    // ---- a taxi on its way to its fare: by the clock, less the time it has stood waiting (taxi.js)
    for (const [k, { pts, w }] of ways.entries()) {
      const taxi = setSpots(guideTrip(9000 + k, left, pts, w), spots);
      const st: CarState = { lag: 0 };
      const began = t;
      let hold: (key: string) => number = () => 1;
      for (;;) {
        const along = Math.max(0, (t - began - st.lag) * 9);
        if (along >= taxi.length) break;
        assert.ok(t - began < 600, "it gets there");
        const car: GivingCar = { trip: taxi, st, guide: { along, pace: 9 } };
        hold = tick([car], () => false);
        tally(car.box!, `taxi ${k}, ${along.toFixed(0)} m of ${taxi.length.toFixed(0)}`);
        if (st.rate! > 0.9) count.taxiWaits++;
      }
      count.behind = Math.max(count.behind, st.lag);
      count.runs++;
      // And then it stands where it stopped, waiting for its fare: the others go round it, as round a car at the kerb.
      const end = guidePose(taxi, taxi.length, hold);
      const standing = { x: end.x, y: end.y, key: `m${taxi.id}` };
      for (const { trip } of cars) moreSpots(trip, [standing]);
      const stood: LooseCar = { trip: { id: taxi.id }, st: { lag: 0 }, loose: { x: end.x, y: end.y, yaw: end.yaw, speed: 0 } };
      for (let i = 0; i < 300; i++) {
        tick([stood], () => false);
        for (const c of cars) if (c.pose!.moving && boxesMeet(boxOf(end), c.box!, LONG, WIDE)) count.intoStanding++;
      }
      for (const { trip } of cars) moreSpots(trip, []);
    }

    // ---- a car driving somebody: moved a step at a time by their own game, which steers it for its way (orders.js)
    for (const [k, { pts, w }] of ways.entries()) {
      const way = setSpots(guideTrip(9100 + k, left, pts, w), spots);
      const st: CarState = { lag: 0 };
      const began = t;
      // It sets off from beside the road, as a car does that was standing at the kerb: three metres off its lane.
      const start = guidePose(way, 0);
      const side = left ? -1 : 1;
      let x = start.x + Math.cos(toRad(start.yaw)) * 3 * side; // (to the right of the way it faces is (cos, sin))
      let y = start.y + Math.sin(toRad(start.yaw)) * 3 * side;
      let along = 0;
      let yaw = start.yaw;
      let hold: (key: string) => number = () => 1;
      for (;;) {
        const here = alongOf(way, x, y, along - 5, along + 40);
        along = Math.max(along, Math.min(way.length, here.along));
        const left_ = way.length - along;
        if (left_ < 1.5) break;
        assert.ok(t - began < 600, "it gets there");
        const base = left_ < 20 ? 0.4 : 0.8;
        const pace = 13 * base;
        const go = Math.max(0, Math.min(1, 1 - (st.rate ?? 0)));
        const aim = guideAim(way, along, x, y, pace * DT, hold, st.tuck ?? 0, go, st.tight ?? 0);
        const car: GivingCar = { trip: way, st, guide: { along, pace, at: { x, y, yaw } } };
        hold = tick([car], () => false);
        const far = Math.hypot(aim.x - x, aim.y - y);
        if (far > 0.05) {
          const step = Math.min(far, (aim.creep ? CREEP_PACE : pace * go) * DT);
          if (!aim.creep) yaw = aim.off < 1.5 ? aim.yaw : ((Math.atan2(aim.x - x, -(aim.y - y)) * 180) / Math.PI + 360) % 360;
          x += ((aim.x - x) / far) * step;
          y += ((aim.y - y) / far) * step;
        }
        // (Once it has joined its line it is judged: where it starts from is wherever it was left.)
        if (along > 12) {
          tally(boxOf({ x, y, yaw }), `drive ${k}, ${along.toFixed(0)} m of ${way.length.toFixed(0)}`);
          if (go === 1 && !(st.tuck! > 0) && !(st.tight! > 0)) count.offLine = Math.max(count.offLine, aim.off);
        }
        if (st.rate! > 0.9) count.driveWaits++;
      }
      count.behind = Math.max(count.behind, st.lag);
      count.runs++;
    }

    if (process.env.EW_SAY) console.log(name, count);
    assert.equal(count.runs, ways.length * 2);
    assert.equal(count.parked, 0, "never through a parked car");
    assert.equal(count.cars, 0, "nor through a car on its trip");
    assert.equal(count.intoStanding, 0, "and no car drives into a taxi that stands waiting");
    assert.ok(count.offLine < 0.2, `a driven car keeps to its line (${count.offLine.toFixed(2)} m off it at the most)`);
    assert.ok(count.taxiWaits + count.driveWaits > 20, "and they did wait for other cars, now and then");
    assert.ok(count.behind < 60, `nobody is kept waiting long (${count.behind.toFixed(0)} s at most)`);
    // (The cars on their trips went on as they do, among all this.)
    for (const c of cars) assert.ok(c.st.lag < 90 && Number.isFinite(tripPose(c.trip as PreparedTrip, t).x));
  });
}
