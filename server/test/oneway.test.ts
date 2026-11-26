// One-way trips: cars along the carriageways where traffic goes one way only (a motorway's, a harbour bridge's,
// a tunnel's). A car drives along with the traffic, is gone, and comes in again where it started: it never turns
// round, so nobody meets it head on (traffic.ts for the trips; trafficmotion.js, "a one-way trip", for the replay).

import { test } from "node:test";
import assert from "node:assert/strict";
import { latToY, lonToX, metersPerTile } from "../src/geo.ts";
import type { Features, Pt } from "../src/osm.ts";
import { ONE_CAP, placeTraffic } from "../src/traffic.ts";
import { hash32 } from "../public/js/lifemotion.js";
import { boxesMeet, FADE_M, giveWay, prepare, tripPose, type CarBox, type GivingCar } from "../public/js/trafficmotion.js";

const AUCKLAND: [number, number] = [Math.floor(lonToX(174.75)), Math.floor(latToY(-36.83))];
const toRad = (deg: number): number => (deg * Math.PI) / 180;
const boxOf = (c: { x: number; y: number; yaw: number }): CarBox => ({ x: c.x, y: c.y, fx: Math.sin(toRad(c.yaw)), fy: -Math.cos(toRad(c.yaw)) });

/**
 * A motorway across three chunks and more: two carriageways 14 m apart, each 7 m wide and one way, the northern
 * one drawn (and driven) eastwards and the southern one westwards, with a gentle bend, a point every 40 m or so.
 * The middle of it is a bridge. And a two-way street beside it, which is nothing to do with them.
 */
function motorway(cx: number, cy: number): Features {
  const S = metersPerTile(cy + 0.5);
  const line = (v0: number): Pt[] => {
    const pts: Pt[] = [];
    for (let u = -1.6; u <= 2.6001; u += 40 / S) pts.push([cx + u, cy + v0 + 0.03 * Math.sin(u * 1.3)]);
    return pts;
  };
  const east = line(0.4);
  const west = line(0.4 + 14 / S).reverse();
  const cut = (pts: Pt[], a: number, b: number): Pt[] => pts.slice(Math.floor(pts.length * a), Math.floor(pts.length * b) + 1);
  return {
    buildings: [], areas: [], trees: [], addresses: [], coast: [], fields: [],
    roads: [
      // (Each carriageway in three pieces, the middle one a bridge: a trip goes on from one piece to the next.)
      { id: 300, cls: "road", width: 7, hw: "motorway", oneway: true, pts: cut(east, 0, 0.4) },
      { id: 301, cls: "road", width: 7, hw: "motorway", oneway: true, bridge: true, layer: 1, pts: cut(east, 0.4, 0.6) },
      { id: 302, cls: "road", width: 7, hw: "motorway", oneway: true, pts: cut(east, 0.6, 1) },
      { id: 310, cls: "road", width: 7, hw: "motorway", oneway: true, pts: cut(west, 0, 0.4) },
      { id: 311, cls: "road", width: 7, hw: "motorway", oneway: true, bridge: true, layer: 1, pts: cut(west, 0.4, 0.6) },
      { id: 312, cls: "road", width: 7, hw: "motorway", oneway: true, pts: cut(west, 0.6, 1) },
      { id: 320, cls: "road", width: 6, hw: "residential", pts: [[cx - 0.5, cy + 0.8], [cx + 1.5, cy + 0.8]] },
    ],
  };
}

test("one-way carriageways have cars, all going the way of the traffic, at the road's pace from end to end", () => {
  const [cx, cy] = AUCKLAND;
  const S = metersPerTile(cy + 0.5);
  const f = motorway(cx, cy);
  let all = 0;
  for (const dx of [-1, 0, 1]) {
    const { trips, parked } = placeTraffic(cx + dx, cy, f);
    const ones = trips.filter((t) => t.one);
    assert.equal(parked.length, 0, "nobody parks on a motorway");
    assert.ok(ones.length >= 2 && ones.length <= ONE_CAP, `some one-way trips from each chunk it crosses, and not too many (${ones.length})`);
    assert.equal(trips.length, ones.length, "and no out-and-back trip along a one-way carriageway");
    all += ones.length;
    for (const trip of ones) {
      const [x0, y0] = trip.path[0];
      assert.ok(x0 >= cx + dx && x0 < cx + dx + 1 && y0 >= cy && y0 < cy + 1, "it sets off in the chunk that sends it");
      const east = trip.path[1][0] > x0;
      // (The northern carriageway is the eastbound one.)
      assert.equal(east, (y0 - cy) * S < (0.4 + 7 / S + 0.03 * Math.sin((x0 - cx) * 1.3)) * S, "on the carriageway that goes its way");
      let length = 0;
      for (let i = 1; i < trip.path.length; i++) {
        const [px, py, pt] = trip.path[i - 1];
        const [x, y, t] = trip.path[i];
        assert.ok(east ? x > px : x < px, "always the way the road goes, never back");
        const step = Math.hypot(x - px, y - py) * S;
        length += step;
        const pace = step / (t - pt);
        assert.ok(pace > 14 && pace < 16.5, `a motorway's pace from the first metre to the last, a little less round a bend (${pace.toFixed(1)} m/s)`);
      }
      assert.ok(length >= 300 && length <= 1210, `${length.toFixed(0)} m`);
      assert.ok(trip.dwellA >= 8 && trip.dwellA < 32 && trip.dwellB === 0);
      assert.equal(trip.cars, 3, "three cars make each run of a carriageway with two lanes");
    }
  }
  assert.ok(all >= 7, `cars enough for a road of this length (${all})`);
  // The same again is the same: everybody is sent the same trips.
  assert.deepEqual(placeTraffic(cx, cy, f).trips, placeTraffic(cx, cy, motorway(cx, cy)).trips);
});

test("a one-way trip's car drives its run, is gone, and comes in again at the start; and they keep out of each other", () => {
  const [cx, cy] = AUCKLAND;
  const S = metersPerTile(cy + 0.5);
  const f = motorway(cx, cy);
  // (Each run is made by several cars, each in its own time: a client gives the others identities made from the first's.)
  const cars: GivingCar[] = [-1, 0, 1].flatMap((dx) => placeTraffic(cx + dx, cy, f).trips).flatMap((trip) => Array.from({ length: trip.cars ?? 1 }, (_, j) => ({
    trip: prepare({ id: j === 0 ? trip.id : hash32(trip.id, j), w: trip.w, left: trip.left, da: trip.dwellA, db: trip.dwellB, one: true, path: trip.path.flatMap(([x, y, t]) => [(x - cx) * S, (y - cy) * S, t]) }),
    st: { lag: 0 },
  })));
  assert.equal(new Set(cars.map((c) => c.trip.id)).size, cars.length, "each its own car");

  // ---- one car by itself, through a run and a half
  const car = cars[0].trip;
  assert.ok(Math.abs(car.period - (car.da + car.time)) < 1e-9, "a run, and the while it is away: no way back");
  assert.equal(Math.abs(car.shift), 7 / 4, "in one lane of the two");
  const t0 = 1_795_000_000;
  let last = tripPose(car, t0);
  let runs = 0, goneFor = 0, shown = 0;
  for (let i = 1; i <= car.period * 15; i++) {
    const now = tripPose(car, t0 + i * 0.1);
    if (now.gone) { goneFor++; assert.ok(!now.moving && now.fade === 0); } else shown++;
    if (!now.gone && !last.gone) {
      const moved = Math.hypot(now.x - last.x, now.y - last.y);
      assert.ok(moved > 1.5 && moved < 1.7, `it goes at its pace all the way (${moved.toFixed(2)} m in a tenth of a second)`);
      assert.ok(now.rolled > last.rolled, "and only forwards");
    }
    if (!now.gone && last.gone) {
      runs++;
      assert.ok(now.rolled < 1.7 && now.fade < 0.2, "it comes in at the start of its run, small");
    }
    if (!now.gone) {
      // In its lane: so far from the middle of the carriageway, and it grows to its size over the first metres.
      const want = Math.min(1, now.rolled / FADE_M, (car.length - now.rolled) / FADE_M);
      assert.ok(Math.abs(now.fade - want * want * (3 - 2 * want)) < 1e-9);
      assert.ok(now.inLane || now.rolled < 10.01 || car.length - now.rolled < 10.01);
    }
    last = now;
  }
  assert.ok(runs >= 1 && goneFor > 60 && shown > goneFor, "it is on the road most of the time, and away between runs");

  // ---- forty minutes of all of them, giving way: never inside each other, and there are always cars about
  const [LONG, WIDE] = [4.2, 1.8];
  let inside = 0, behind = 0, about = 0, least = Infinity;
  const steps = 40 * 60 * 5;
  for (let i = 0; i < steps; i++) {
    giveWay(cars, t0 + i * 0.2, 0.2);
    const there = cars.filter((c) => !c.pose!.gone);
    about += there.length;
    least = Math.min(least, there.length);
    for (const a of there) {
      behind = Math.max(behind, a.st.lag - (a.st.from ?? 0)); // (what it has waited on the road, this run)
      for (const b of there) if (a !== b && a.trip.id < b.trip.id && boxesMeet(a.box!, b.box!, LONG, WIDE)) { inside++; if (process.env.EW_SAY) console.log(`inside at ${(i * 0.2).toFixed(1)} s:`, [a, b].map((c) => `${c.trip.id % 1000} shift ${c.trip.shift} rolled ${c.pose!.rolled.toFixed(1)} of ${c.trip.length.toFixed(0)} pace ${c.pose!.pace.toFixed(1)} lag ${c.st.lag.toFixed(2)} rate ${(c.st.rate ?? 0).toFixed(2)} ${c.st.blocked ? "blocked" : ""} x ${c.pose!.x.toFixed(1)}`).join(" | ")); }
    }
  }
  if (process.env.EW_SAY) console.log(`cars ${cars.length}, on the road on average ${(about / steps).toFixed(1)}, least ${least}, most behind ${behind.toFixed(0)} s, behind now: ${cars.map((c) => c.st.lag.toFixed(0)).join(" ")}`);
  assert.equal(inside, 0, "never inside each other");
  assert.ok(behind < 30, `nobody is kept waiting long on the road (${behind.toFixed(0)} s at most in one run)`);
  assert.ok(about / steps > cars.length * 0.55 && least >= 2, `most of them are on the road at any moment (${(about / steps).toFixed(1)} of ${cars.length} on average, ${least} at the least)`);
});
