// Being driven somewhere: the road's own speed for every point of the way (route.ts, roadSpeeds), the pace the
// rider changes as it drives and the camera at the roadside (public/js/driveplan.js), and going by a slower car
// (trafficmotion.js, `passes`).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { latToY, lonToX, metersPerTile, xToLon, yToLat } from "../src/geo.ts";
import { limitOf, type Building, type Features, type Road } from "../src/osm.ts";
import { planRoute, roadKmh, roadSpeeds } from "../src/route.ts";
import {
  arrivePace, DRIVE_ARRIVE_M, DRIVE_BRAKE, DRIVE_PACES, DRIVE_PULL, DRIVE_WAIT_S, drivePaceStep, drivePaceWords, easeSpeed, FILM_DECK_M, FILM_LEAD_M, UNBUILT_LOOKS, EDGE_LOOK_S, EDGE_STOP_M, edgeSpeed, FILM_LONG_LENS, FILM_SHOTS,
  FILM_TUNNEL, PASS_EASE, PASS_M,
  filmLead, filmLens, filmOver, filmSpot, joinLegs, JOIN_BEHIND, speedAt,
} from "../public/js/driveplan.js";
import { giveWay, guideTrip, prepare, tripPose, type GivingCar } from "../public/js/trafficmotion.js";

test("a posted limit: plain numbers are kilometres an hour, miles are turned into them, and words are no limit", () => {
  assert.equal(limitOf("50"), 50);
  assert.equal(limitOf(" 100 "), 100);
  assert.equal(limitOf("30 mph"), 48);
  assert.equal(limitOf("80 km/h"), 80);
  for (const not of [undefined, "", "walk", "none", "signals", "NZ:urban", "3", "300", "50;80"]) assert.equal(limitOf(not), undefined, `${not} is no limit`);
});

test("a road with no limit posted: by its kind, and slower through a built-up place", () => {
  assert.deepEqual([roadKmh("motorway", true), roadKmh("motorway", false)], [100, 100]);
  assert.deepEqual([roadKmh("residential", true), roadKmh("residential", false)], [40, 60]);
  assert.ok(roadKmh("secondary", false) > roadKmh("secondary", true) && roadKmh("primary", false) >= roadKmh("secondary", false));
  assert.ok(roadKmh("service", true) <= 20 && roadKmh(undefined, true) <= 40, "a driveway, and a road of no known kind, are slow");
});

/** A way of points `step` metres apart: `north` of them northwards, then (after a square corner) `east` of them eastwards. */
function cornered(north: number, east: number, step = 8): [number, number][] {
  const lat0 = -36.9, lon0 = 174.6, mLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const path: [number, number][] = [];
  for (let i = 0; i <= north; i++) path.push([lat0 + (i * step) / 111_320, lon0]);
  for (let i = 1; i <= east; i++) path.push([lat0 + (north * step) / 111_320, lon0 + (i * step) / mLon]);
  return path;
}

test("the speed of each point of a way: the road's own on the straight, less through a bend, and braked for in time", () => {
  const straight = cornered(60, 0);
  assert.deepEqual([...new Set(roadSpeeds(straight, straight.map(() => 100), false))], [100], "a straight road at its own speed all the way");

  const path = cornered(60, 60);
  const v = roadSpeeds(path, path.map(() => 100), false);
  assert.equal(v.length, path.length);
  assert.equal(v[0], 100);
  const corner = 60;
  assert.ok(v[corner] >= 12 && v[corner] <= 30, `a square corner is taken slowly (${v[corner]} km/h)`);
  assert.equal(Math.min(...v), Math.min(...v.slice(corner - 3, corner + 4)), "and nowhere slower than at the corner");
  // Braking before it, pulling away after it: never a jump in speed from one point to the next that a car could not make.
  // (Speeds are whole kilometres an hour, and at a hundred the rounding alone is worth 17 in these sums.)
  for (let i = 1; i < v.length; i++) {
    const a = v[i - 1] / 3.6, b = v[i] / 3.6;
    assert.ok(a * a - b * b <= 2 * 2.5 * 8 + 17, `braking no harder than a car does, at point ${i} (${v[i - 1]} to ${v[i]})`);
    assert.ok(b * b - a * a <= 2 * 1.5 * 8 + 17, `nor gathering speed faster, at point ${i} (${v[i - 1]} to ${v[i]})`);
  }
  assert.ok(v[corner - 15] < 100 && v[corner - 15] > v[corner - 5], "it is slowing a long way before the corner");
  assert.equal(v.at(-1), 100, "and back up to speed well after it");

  const stops = roadSpeeds(straight, straight.map(() => 100), true);
  assert.equal(stops.at(-1), 10, "where the drive ends it comes in slowly");
  assert.ok(stops.at(-10)! < 100 && stops[0] === 100);
  assert.deepEqual(roadSpeeds([], [], true), []);
});

/** One straight street, 1.2 km of it, with `houses` buildings beside it; `kmh` is the limit posted on it, if any. */
function street(houses: number, kmh?: number): { features: Features; at: (east: number) => [number, number] } {
  const x0 = lonToX(174.6), y0 = latToY(-36.9), S = metersPerTile(y0);
  const road: Road = { id: 1, cls: "road", width: 7, hw: "residential", pts: [[x0, y0], [x0 + 1200 / S, y0]], ...(kmh ? { kmh } : {}) };
  const buildings = Array.from({ length: houses }, (_, i) => ({ id: 100 + i }) as unknown as Building);
  return { features: { buildings, roads: [road], areas: [], trees: [], addresses: [], coast: [] } as Features, at: (east) => [yToLat(y0), xToLon(x0 + east / S)] };
}

test("the way by road comes with its speeds: the posted limit, or the kind of road in town and out of it", async () => {
  for (const [houses, kmh, want] of [[0, undefined, 60], [400, undefined, 40], [400, 30, 30], [0, 80, 80]] as const) {
    const { features, at } = street(houses, kmh);
    const route = (await planRoute(...at(10), ...at(1000), async () => features))!;
    assert.ok(route?.speeds, "a way, with speeds");
    assert.equal(route.speeds.length, route.path.length, "one for each point");
    assert.equal(route.speeds[0], want, `${houses} houses, ${kmh ?? "no"} limit posted`);
    assert.equal(route.speeds.at(-1), 10, "slowing to arrive");
  }
});

test("the server sends the speeds with the way, and the room passes them on", () => {
  const app = readFileSync(new URL("../src/app.ts", import.meta.url), "utf8");
  const rooms = readFileSync(new URL("../src/rooms.ts", import.meta.url), "utf8");
  assert.match(app, /driven\.speeds\?\.length === driven\.path\.length \? \{ v: driven\.speeds \}/);
  assert.match(rooms, /way\.path && way\.v \? \{ v: way\.v \}/);
});

test("the pace of a drive: six of them, from a crawl to really fast, a step at a time", () => {
  assert.deepEqual(DRIVE_PACES, [0.25, 0.5, 1, 2, 4, 8]);
  assert.equal(drivePaceStep(1, 1), 2);
  assert.equal(drivePaceStep(1, -1), 0.5);
  assert.equal(drivePaceStep(8, 1), 8, "no faster than the fastest");
  assert.equal(drivePaceStep(0.25, -1), 0.25, "nor slower than the slowest");
  assert.equal(drivePaceStep(3.1, 0), 4, "any number is the nearest of the six");
  assert.deepEqual(DRIVE_PACES.map(drivePaceWords), ["at a crawl", "slowly", "at the road's own speed", "fast", "very fast", "really fast"]);
});

test("how fast a driven car goes: the road's speed where it is, gathered and shed as a car does, and gently in at the end", () => {
  const dist = [0, 10, 20, 30], kmh = [36, 72, 72, 18];
  assert.equal(speedAt(dist, kmh, -5), 10);
  assert.equal(speedAt(dist, kmh, 5), 15, "half way between two points, half way between their speeds");
  assert.equal(speedAt(dist, kmh, 15), 20);
  assert.equal(speedAt(dist, kmh, 99), 5);
  assert.equal(speedAt([], [], 3), 0);

  assert.equal(easeSpeed(0, 20, 1), 3, "from rest, three metres a second in the first second");
  assert.equal(easeSpeed(19, 20, 1), 20);
  assert.equal(easeSpeed(20, 0, 1), 13, "braking is quicker");
  assert.equal(easeSpeed(0, 200, 1, 8), 24, "and all of it quicker at a faster pace");
  assert.equal(easeSpeed(10, 10, 1), 10);

  assert.equal(arrivePace(8, 2000, false), 8);
  assert.equal(arrivePace(8, 10, true), 8, "the end of a leg is not the end of the drive");
  assert.equal(arrivePace(8, 0, false), 1, "at the door it is at the road's own speed");
  assert.equal(arrivePace(8, DRIVE_ARRIVE_M / 2, false), 4.5);
  assert.equal(arrivePace(0.5, 3, false), 0.5, "a slow drive stays slow");
});

test("a driven car eases off as it nears the edge of the world built so far, and can stop before it", () => {
  assert.equal(edgeSpeed(Infinity), Infinity, "all built: as fast as the road and the pace say");
  assert.equal(edgeSpeed(EDGE_STOP_M), 0, "at the edge it stands");
  assert.equal(edgeSpeed(5), 0);
  for (const pace of [1, 4, 8]) {
    for (const left of [20, 80, 300]) {
      const v = edgeSpeed(left, pace);
      // Braking as hard as easeSpeed lets it, it stops EDGE_STOP_M short of the edge.
      assert.ok(Math.abs((v * v) / (2 * DRIVE_BRAKE * pace) - (left - EDGE_STOP_M)) < 1e-6, `${left} m at ${pace} times`);
    }
    assert.ok(edgeSpeed(300, pace) > edgeSpeed(80, pace));
  }
  const read = (name: string): string => readFileSync(new URL(`../public/js/${name}`, import.meta.url), "utf8");
  assert.match(read("orders.js"), /edgeSpeed\(edge, this\.pace\)/);
  assert.match(read("orders.js"), /through: !aim\.creep && aim\.off < 3/, "on its road it is not stopped by a pier in the median");
  assert.match(read("orders.js"), /Math\.min\(dt, DRIVE_FRAME_S\)/, "a slow frame is not driven in one piece");
});

test("the next leg of a long drive is added to what is left of this one", () => {
  const leg = Array.from({ length: 50 }, (_, i) => ({ x: i * 8, z: 0 }));
  const next = Array.from({ length: 30 }, (_, i) => ({ x: 392, z: -i * 8 }));
  const kmh = leg.map(() => 50), nextKmh = next.map(() => 80);
  // The car is at the thirtieth point, some way short of the end, when the next leg comes.
  const joined = joinLegs(leg, kmh, next, nextKmh, { x: 240.5, z: 1 });
  assert.deepEqual(joined.path[0], leg[30 - JOIN_BEHIND], "kept from a little behind the car");
  assert.equal(joined.path.length, 50 - (30 - JOIN_BEHIND) - 1 + 30, "the point where the two meet is there once");
  assert.equal(joined.kmh!.length, joined.path.length);
  assert.deepEqual([joined.kmh![0], joined.kmh!.at(-1)], [50, 80]);
  for (let i = 1; i < joined.path.length; i++) {
    const step = Math.hypot(joined.path[i].x - joined.path[i - 1].x, joined.path[i].z - joined.path[i - 1].z);
    assert.ok(step > 7 && step < 9, "one road, with no gap and no doubling back");
  }
  assert.equal(joinLegs(leg, null, next, nextKmh, { x: 0, z: 0 }).kmh, null, "speeds for the whole way, or for none of it");
  assert.deepEqual(joinLegs([], null, next, nextKmh, { x: 0, z: 0 }), { path: next, kmh: nextKmh });
});

test("the camera at the roadside: where it stands, how long a shot lasts, and its lens", () => {
  assert.ok(FILM_SHOTS.length >= 4 && FILM_SHOTS.some((s) => s.kind === "stand") && FILM_SHOTS.some((s) => s.kind === "ride"));
  for (const shot of FILM_SHOTS) assert.ok(shot.least < shot.most && shot.up > 0, `${shot.name} is a shot`);
  const kerb = FILM_SHOTS.find((s) => s.kind === "stand")!;
  // Standing still the camera is put a little way ahead; fast, further, but never out of sight.
  assert.equal(filmLead(kerb, 0), FILM_LEAD_M[0]);
  assert.equal(filmLead(kerb, 14), 14 * kerb.lead!);
  assert.equal(filmLead(kerb, 300), FILM_LEAD_M[1]);
  // Heading north, a positive `side` is to the east; heading east, to the south; and mirrored the other way.
  const near = (a: { x: number; z: number }, b: { x: number; z: number }): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 1e-9;
  assert.ok(near(filmSpot(kerb, { x: 10, z: 20 }, 0), { x: 10 + kerb.side, z: 20 }));
  assert.ok(near(filmSpot(kerb, { x: 10, z: 20 }, Math.PI / 2), { x: 10, z: 20 + kerb.side }));
  assert.ok(near(filmSpot(kerb, { x: 10, z: 20 }, 0, true), { x: 10 - kerb.side, z: 20 }));
  const leading = FILM_SHOTS.find((s) => s.kind === "ride" && s.ahead! > 0)!;
  assert.ok(filmSpot(leading, { x: 0, z: 0 }, 0).z < -leading.ahead! + 0.01, "a camera that goes along in front is to the north of a car heading north");
  // A shot is not cut in its first moments; a standing one ends when the car has gone by, or cannot be seen; all end in time.
  assert.equal(filmOver(kerb, 0.2, 500, 500, 9, 14), false);
  assert.equal(filmOver(kerb, 1, -20, 20, 0.7, 14), true, "a house in the way");
  assert.equal(filmOver(kerb, kerb.least + 0.1, -5, 6, 0, 14), false, "the car is still coming");
  assert.equal(filmOver(kerb, kerb.least + 0.1, kerb.gone! + 14 * 1.2 + 1, 80, 0, 14), true, "gone by");
  assert.equal(filmOver(kerb, kerb.most, 0, 5, 0, 14), true);
  assert.equal(filmOver(leading, leading.least + 0.1, 900, 0, 0, 14), false, "one that goes along is not left behind");
  assert.equal(filmOver(leading, leading.most, 0, 0, 0, 14), true);
  assert.equal(filmOver(FILM_TUNNEL, 500, 0, 0, 0, 14), false, "in a tunnel the one shot lasts until the daylight");
  // The lens is long while the car is far off, widens as it comes, and is never wider than the game's own.
  assert.equal(filmLens(kerb, 400, 70), FILM_LONG_LENS);
  assert.ok(filmLens(kerb, 30, 70) > filmLens(kerb, 60, 70));
  assert.equal(filmLens(kerb, 1, 70), 70);
  assert.equal(filmLens(leading, 5, 70), leading.lens);
  assert.equal(filmLens(leading, 5, 30), 30);
});

test("a driven car that passes goes by a slower car in its lane, and one that does not waits behind it", () => {
  // A car on its timetable, driving east along a long street at 6 m/s, and a driven car coming up behind it at 20.
  const slow = prepare({ id: 7, w: 8, left: true, da: 0, db: 0, one: true, path: [0, 0, 0, 900, 0, 150] });
  const drive = (passes: boolean): { passed: boolean; stood: number; pulledOut: boolean } => {
    const t0 = 40;
    const lane = tripPose(slow, t0);
    const way = guideTrip(99, true, [{ x: lane.x - 80, y: lane.y }, { x: lane.x + 700, y: lane.y }], 8);
    const st = { lag: 0 } as GivingCar["st"];
    const other: GivingCar = { trip: slow, st: { lag: 0 } };
    let along = 30, stood = 0, pulledOut = false, side = 0;
    const DT = 0.1;
    for (let t = t0; t < t0 + 20; t += DT) {
      const guide = { along, pace: 20, passes, at: { x: lane.x - 80 + along, y: lane.y - side * 2.9, yaw: 90 } };
      giveWay([other, { trip: way, st, guide }], t, DT);
      const go = Math.max(0, Math.min(1, 1 - (st.rate ?? 0)));
      if (go < 0.5) stood += DT;
      if (st.pass) pulledOut = true;
      side += ((st.pass ? 1 : 0) - side) * (1 - Math.exp(-2.5 * DT));
      along += 20 * go * DT;
    }
    const there = tripPose(slow, t0 + 20 - (other.st.lag ?? 0));
    return { passed: lane.x - 80 + along > there.x + 6, stood, pulledOut };
  };
  const passing = drive(true);
  assert.ok(passing.pulledOut, "it is told to pull out");
  assert.ok(passing.passed, "and is in front by the end");
  assert.ok(passing.stood < 0.5, `without standing behind the slower car (${passing.stood.toFixed(1)} s)`);
  const waiting = drive(false);
  assert.equal(waiting.pulledOut, false);
  assert.equal(waiting.passed, false, "a car that does not pass stays behind");
  assert.ok(waiting.stood > 3, `held back (${waiting.stood.toFixed(1)} s)`);
});

test("the browser game drives at the road's speed, changes pace on 1 and 2, and has the roadside view", () => {
  const read = (name: string): string => readFileSync(new URL(`../public/js/${name}`, import.meta.url), "utf8");
  const orders = read("orders.js"), player = read("player.js");
  assert.match(orders, /speedAt\(g\.dist, trip\.kmh, trip\.along\)/, "the speed the server gave for where the car is");
  assert.match(orders, /\["Digit1", -1\], \["Digit2", 1\]/, "1 slower, 2 faster");
  assert.match(orders, /joinLegs\(/, "the next leg is joined to this one");
  assert.match(orders, /trip\.waited > DRIVE_WAIT_S/, "waiting for the road or the world is not being held up");
  assert.match(player, /name: "from the roadside", film: true/);
  assert.match(player, /filmOver\(s\.shot/);
});

test("the camera at the roadside stands beside a bridge and cuts away from behind a car", () => {
  const read = (name: string): string => readFileSync(new URL(`../public/js/${name}`, import.meta.url), "utf8");
  const player = read("player.js"), traffic = read("traffic.js");
  assert.match(player, /feet - under > FILM_DECK_M \? feet \+ shot\.up/, "on a bridge, as high as the ride");
  // (Found at 400 km/h on the bridge at Ash Street: a slow frame took the car past the ramp and on under the deck, into a pier.)
  assert.match(player, /Math\.ceil\(gone \/ FLOOR_STEP_M\)/, "a fast car finds its floor a little at a time, and so drives up on to a bridge");
  assert.match(player, /this\.carBetween\?\.\(s\.at, p\)/, "a car in the way hides the ride as a house does");
  assert.match(traffic, /between\(a, b, clear = 1\.3\)/);
  assert.match(read("main.js"), /player\.carBetween = \(a, b\) => traffic\.between\(a, b\)/);
});

test("the Windows game drives by the same numbers", () => {
  const game = (name: string): string => readFileSync(new URL(`../../game/Source/EarthWalk/${name}`, import.meta.url), "utf8");
  const h = game("EarthDrivePlan.h");
  const num = (text: string, name: string): number => {
    const m = new RegExp(`\\b${name} = ([-\\d.e_]+)`).exec(text);
    assert.ok(m, `${name} is there`);
    return Number(m[1].replace(/_/g, ""));
  };
  assert.deepEqual(/Paces\[\] = \{ ([^}]+) \}/.exec(h)![1].split(",").map(Number), DRIVE_PACES);
  assert.equal(num(h, "Pull"), DRIVE_PULL);
  assert.equal(num(h, "Brake"), DRIVE_BRAKE);
  assert.equal(num(h, "ArriveM"), DRIVE_ARRIVE_M);
  assert.equal(num(h, "PassM"), PASS_M);
  assert.equal(num(h, "PassEase"), PASS_EASE);
  assert.equal(num(h, "WaitS"), DRIVE_WAIT_S);
  assert.equal(num(h, "JoinBehind"), JOIN_BEHIND);
  assert.equal(num(h, "UnbuiltLooks"), UNBUILT_LOOKS);
  assert.deepEqual([num(h, "EdgeLookS"), num(h, "EdgeStopM")], [EDGE_LOOK_S, EDGE_STOP_M]);
  assert.match(h, /Sqrt\(2\.0 \* Brake \* FMath::Max\(1\.0, Pace\) \* FMath::Max\(0\.0, Left - EdgeStopM\)\)/, "the same sum for the speed near the edge of the built world");
  assert.equal(num(h, "FilmLongLens"), FILM_LONG_LENS);
  assert.equal(num(h, "FilmDeckM"), FILM_DECK_M);
  assert.deepEqual([num(h, "FilmLeadLeastM"), num(h, "FilmLeadMostM")], FILM_LEAD_M);
  // The shots: standing or going along, its name, then lead, ahead, side, up, least, most, gone, tall, lens.
  const rows = [...h.matchAll(/\{ (true|false), TEXT\("([a-z ]+)"\), ([^}]+) \}/g)];
  const shots = [...FILM_SHOTS, FILM_TUNNEL];
  assert.equal(rows.length, shots.length);
  shots.forEach((s, i) => {
    assert.equal(rows[i][1] === "true", s.kind === "ride", s.name);
    assert.equal(rows[i][2], s.name);
    assert.deepEqual(rows[i][3].split(",").map(Number), [s.lead ?? 0, s.ahead ?? 0, s.side, s.up, s.least, s.most, s.gone ?? 0, s.tall ?? 0, s.lens ?? 0], s.name);
  });
  // Passing, in the traffic's own sums.
  const js = readFileSync(new URL("../public/js/trafficmotion.js", import.meta.url), "utf8"), motion = game("EarthLifeMotion.h");
  assert.equal(num(motion, "PassAheadS"), num(js, "PASS_AHEAD_S"));
  assert.equal(num(motion, "PassAheadM"), num(js, "PASS_AHEAD_M"));
  assert.equal(num(motion, "PassLaneM"), num(js, "PASS_LANE_M"));
  // And the drive itself.
  const company = game("EarthCompany.cpp"), character = game("EarthWalkCharacter.cpp");
  assert.match(company, /EarthDrive::SpeedAt\(Way\.Dist, Trip\.Kmh, Trip\.Along\)/);
  assert.match(company, /EarthDrive::JoinLegs\(Trip\.Path, Kmh, Next/);
  assert.match(company, /WasInputKeyJustPressed\(EKeys::Two\) \? 1 : 0\) - \(PC->WasInputKeyJustPressed\(EKeys::One\)/);
  assert.match(company, /Trip\.Waited > EarthDrive::WaitS/);
  assert.match(character, /TEXT\("from the roadside"\)/);
  assert.match(game("EarthWalkNet.cpp"), /TryGetArrayField\(TEXT\("v"\), Speeds\)/);
});
