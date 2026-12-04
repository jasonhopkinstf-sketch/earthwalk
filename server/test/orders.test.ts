import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import { latToY, lonToX, metersPerTile, xToLon, yToLat } from "../src/geo.ts";
import { MAIN_Z, mainsRound, parseMains, seedRead, WIDE_Z, type Features, type Mains, type OsmJson } from "../src/osm.ts";
import { GuestDirectory } from "../src/people.ts";
import { Rooms, type Way } from "../src/rooms.ts";
import { laned, planRoute, ROUTE_FAR_M, ROUTE_LONG_M } from "../src/route.ts";
import { deedsOf, persona, systemPrompt, Talker, wishFrom, type Ask, type Deed, type Wish } from "../src/talk.ts";

type Msg = Record<string, any>;

test("plain words are understood without any AI, by the things that can do them", () => {
  const asked: [string, string, Wish | null][] = [
    ["follow me", "dog", { deed: "follow" }], ["Come with me!", "horse", { deed: "follow" }], ["come here", "cat", { deed: "come" }],
    ["stay", "cow", { deed: "stay" }], ["Stop!", "car", { deed: "stay" }], ["wait here please", "sheep", { deed: "stay" }],
    ["go home now", "dog", { deed: "home" }], ["off you go", "chicken", { deed: "home" }],
    ["do a trick", "dog", { deed: "trick" }], ["can you jump?", "rabbit", { deed: "trick" }],
    ["toot your horn! honk!", "car", { deed: "noise" }], ["moo for me", "cow", { deed: "noise" }], ["whistle", "train", { deed: "noise" }],
    ["take me to the beach", "horse", { deed: "goto", place: "beach" }], ["Drive us to Eiffel Tower, Paris.", "car", { deed: "goto", place: "Eiffel Tower, Paris" }],
    ["let's go to the old mill", "tractor", { deed: "goto", place: "old mill" }],
    // Not asked, or not something this kind of thing does.
    ["what do you eat?", "cow", null], ["hello there", "dog", null], ["follow me", "tree", null], ["follow me", "car", null],
    ["do a trick", "car", null], ["take me to the beach", "dog", null], ["come here", "house", null], ["jump", "train", null],
  ];
  for (const [said, sp, want] of asked) assert.deepEqual(wishFrom(said, sp), want, `"${said}" to a ${sp}`);
  assert.deepEqual(deedsOf("tree"), []);
  assert.deepEqual(deedsOf("sailboat"), []);
  assert.ok(deedsOf("horse").includes("goto") && !deedsOf("dog").includes("goto"));

  const prompt = systemPrompt(persona(5, "horse"), null, "horse");
  for (const must of ["follow them wherever they walk", "`do` tool", "while they are riding you", "hop on first"]) assert.ok(prompt.includes(must), `a horse is told: ${must}`);
  assert.ok(!systemPrompt(persona(5, "tree"), null, "tree").includes("`do` tool"), "a tree is offered nothing to do");
});

/** A stand-in for the AI service that answers and, when told to, calls the tool. */
function fakeAsk(answer: () => { text: string | null; act?: Msg }) {
  const calls: { messages: Msg[]; deeds: Deed[] }[] = [];
  const ask: Ask = async (_model, _system, messages, deeds = []) => {
    calls.push({ messages: messages as Msg[], deeds });
    return { ...answer(), inputTokens: 900, outputTokens: 60 };
  };
  return { ask, calls };
}

test("a thing does what it agreed to, whether the AI or its own wits understood the asking", async () => {
  // Without the AI: its own wits, and a line to go with the deed.
  const plain = new Talker({ ask: null, spendFile: null });
  const stay = await plain.reply("family", 42, "cow", "stay there", "fox", null);
  assert.deepEqual([stay.wish, stay.ai], [{ deed: "stay" }, false]);
  assert.ok(stay.text.length > 3);
  assert.equal((await plain.reply("family", 42, "cow", "what do you eat?", "fox", null)).wish, undefined);
  // Nobody is carried who is not riding.
  const afoot = await plain.reply("family", 7, "horse", "take me to the beach", "fox", null, false);
  assert.equal(afoot.wish, undefined);
  assert.match(afoot.text, /Hop on first/);
  const riding = await plain.reply("family", 7, "horse", "take me to the beach", "fox", null, true);
  assert.deepEqual(riding.wish, { deed: "goto", place: "beach" });
  assert.match(riding.text, /beach/);

  // With the AI: it is offered the deeds this kind can do, told when it is being ridden, and its tool call is the wish.
  let reply: { text: string | null; act?: Msg } = { text: "Oh, very well. Lead on.", act: { action: "follow" } };
  const { ask, calls } = fakeAsk(() => reply);
  const talker = new Talker({ ask, monthlyUsd: 30, spendFile: null });
  const follow = await talker.reply("family", 9, "dog", "walk with me", "owl", null);
  assert.deepEqual([follow.text, follow.wish, follow.ai], ["Oh, very well. Lead on.", { deed: "follow" }, true]);
  assert.deepEqual(calls[0].deeds, deedsOf("dog"));
  assert.equal(calls[0].messages.at(-1)!.content, "An owl says: walk with me");

  reply = { text: "To the sea! Hold your hat.", act: { action: "goto", place: "  the beach,  Leigh " } };
  const carried = await talker.reply("family", 7, "horse", "to the beach", "owl", null, true);
  assert.deepEqual(carried.wish, { deed: "goto", place: "the beach, Leigh" });
  assert.equal(calls[1].messages.at(-1)!.content, "An owl, who is riding you, says: to the beach");
  assert.equal((await talker.reply("family", 8, "horse", "to the beach", "owl", null, false)).wish, undefined, "not from the ground, whatever the AI says");

  // Nonsense from the AI is not obeyed: a deed this kind cannot do, a goto with no place, no action at all.
  for (const [sp, act] of [["dog", { action: "goto", place: "the beach" }], ["car", { action: "follow" }], ["horse", { action: "goto" }], ["dog", { action: "explode" }], ["dog", {}]] as [string, Msg][]) {
    reply = { text: "Hmm.", act };
    assert.equal((await talker.reply("family", 11, sp, "do it", "owl", null, true)).wish, undefined, JSON.stringify(act));
  }
  // The tool with no words: it finds its own.
  reply = { text: null, act: { action: "trick" } };
  const trick = await talker.reply("family", 12, "dog", "do a trick", "owl", null);
  assert.deepEqual([trick.wish, trick.ai], [{ deed: "trick" }, true]);
  assert.ok(trick.text.length > 3);
});

/** A grid of streets 100 m apart round a place, as one data tile would give them. */
function grid(lat: number, lon: number): { features: Features; at: (e: number, n: number) => [number, number] } {
  const x0 = lonToX(lon), y0 = latToY(lat);
  const S = metersPerTile(y0);
  const at = (e: number, n: number): [number, number] => [yToLat(y0 - n / S), xToLon(x0 + e / S)];
  const roads: Features["roads"] = [];
  let id = 1;
  for (let i = 0; i <= 5; i++) {
    // Streets running east, and streets running north, each a point every 100 m so that they meet.
    roads.push({ id: id++, cls: "road", width: 6, hw: "residential", pts: [0, 1, 2, 3, 4, 5].map((k) => [x0 + (k * 100) / S, y0 - (i * 100) / S] as [number, number]) });
    if (i !== 2) roads.push({ id: id++, cls: "road", width: 6, hw: "residential", pts: [0, 1, 2, 3, 4, 5].map((k) => [x0 + (i * 100) / S, y0 - (k * 100) / S] as [number, number]) });
  }
  roads.push({ id: id++, cls: "path", width: 2, pts: [[x0, y0], [x0 + 500 / S, y0 - 500 / S]] }); // a footpath straight across: not for cars
  return { features: { buildings: [], roads, areas: [], trees: [], addresses: [], coast: [] } as Features, at };
}

test("the way by road: along the streets, round the corners, and only where there are roads", async () => {
  const { features, at } = grid(52.01, 4.71);
  const load = async (): Promise<Features> => features;
  const [aLat, aLon] = at(5, 8), [bLat, bLon] = at(395, 305);
  const route = (await planRoute(aLat, aLon, bLat, bLon, load))!;
  assert.ok(route, "there is a way");
  assert.ok(Math.abs(route.metres - 700) < 5, `seven blocks by road, not ${route.metres} m (the footpath across would be shorter)`);
  assert.ok(route.path.length > 60 && route.path.length < 120, "a point every eight metres or so");
  // Every point is on a street: its distance east or north of the corner is a whole number of blocks.
  const x0 = lonToX(4.71), y0 = latToY(52.01), S = metersPerTile(y0);
  for (const [lat, lon] of route.path) {
    const e = (lonToX(lon) - x0) * S, n = (y0 - latToY(lat)) * S;
    const off = (v: number): number => Math.abs(v - Math.round(v / 100) * 100);
    assert.ok(off(e) < 1 || off(n) < 1, `(${e.toFixed(0)}, ${n.toFixed(0)}) is on a street`);
  }
  for (let i = 1; i < route.path.length; i++) {
    const step = Math.hypot((route.path[i][0] - route.path[i - 1][0]) * 111_320, (route.path[i][1] - route.path[i - 1][1]) * 111_320 * Math.cos((52.01 * Math.PI) / 180));
    assert.ok(step > 1 && step < 14, `steps of a few metres (${step.toFixed(1)})`);
  }
  assert.deepEqual(route.path.at(-1)!.map((v) => +v.toFixed(4)), at(400, 300).map((v) => +v.toFixed(4)), "it ends at the corner nearest the place");

  assert.equal(await planRoute(aLat, aLon, ...at(4000, 300), load), null, "too far to look for a way");
  assert.equal(await planRoute(aLat, aLon, ...at(250, 1200), load), null, "nowhere near a road");
  assert.equal(await planRoute(aLat, aLon, bLat, bLon, async () => ({ ...features, roads: [] })), null, "no roads, no way");
});

test("the way by road: a car keeps to its own side of it, the left where the country drives on the left", async () => {
  const { features, at } = grid(52.01, 4.71);
  const x0 = lonToX(4.71), y0 = latToY(52.01), S = metersPerTile(y0);
  // East along a street six metres wide, then north up another: a quarter of the width from the middle.
  const route = (await planRoute(...at(5, 2), ...at(300, 200), async () => features))!;
  const east = (p: number[]): number => (lonToX(p[1]) - x0) * S, north = (p: number[]): number => (y0 - latToY(p[0])) * S;
  for (const [left, hand] of [[false, 1], [true, -1]] as const) {
    const path = laned(route, left);
    assert.equal(path.length, route.path.length, "a point for a point");
    let along = 0, up = 0;
    for (let i = 4; i < path.length - 4; i++) {
      const mid = route.path[i], p = path[i];
      const before = route.path[i - 4], after = route.path[i + 4];
      const side = Math.hypot(east(p) - east(mid), north(p) - north(mid));
      if (Math.abs(north(before) - north(after)) < 0.3) {
        // Heading east: its right is the south.
        assert.ok(Math.abs(north(p) - north(mid) + 1.5 * hand) < 0.25 && Math.abs(east(p) - east(mid)) < 0.25, `heading east, 1.5 m to the ${left ? "left" : "right"} (${(north(p) - north(mid)).toFixed(2)})`);
        along++;
      } else if (Math.abs(east(before) - east(after)) < 0.3) {
        // Heading north: its right is the east.
        assert.ok(Math.abs(east(p) - east(mid) - 1.5 * hand) < 0.25 && Math.abs(north(p) - north(mid)) < 0.25, `heading north, 1.5 m to the ${left ? "left" : "right"} (${(east(p) - east(mid)).toFixed(2)})`);
        up++;
      } else assert.ok(side > 1 && side < 1.7, `round a corner it stays on its side (${side.toFixed(2)} m)`);
    }
    assert.ok(along > 5 && up > 5, `both streets were driven (${along} points east, ${up} north, of ${path.length})`);
  }
  // A lane too narrow for two cars: it keeps clear of the kerb, which leaves it near the middle.
  const narrow = laned({ path: route.path, metres: route.metres, widths: route.path.map(() => 3) }, false);
  const off = Math.hypot(east(narrow[10]) - east(route.path[10]), north(narrow[10]) - north(route.path[10]));
  assert.ok(off > 0.4 && off < 0.7, `on a narrow lane, ${off.toFixed(2)} m from the middle`);
});

test("the way by road: a long drive comes a leg at a time, each ending nearer the place", async () => {
  const x0 = lonToX(4.71), y0 = latToY(52.01), S = metersPerTile(y0);
  const at = (e: number, n: number): [number, number] => [yToLat(y0 - n / S), xToLon(x0 + e / S)];
  // A main road six kilometres east, in pieces 100 m long, and a side street off its start that runs the other way.
  const roads: Features["roads"] = [];
  for (let k = 0; k < 60; k++) roads.push({ id: k + 1, cls: "road", width: 8, hw: "primary", pts: [[x0 + (k * 100) / S, y0], [x0 + ((k + 1) * 100) / S, y0]] });
  const side = { id: 900, cls: "road" as const, width: 6, hw: "residential", pts: [[x0, y0], [x0 - 300 / S, y0]] as [number, number][] };
  roads.push(side);
  // Each data tile holds only the pieces that start in it, as the map does: a leg never sees the whole road.
  const asked = new Set<string>();
  const tiles = (all: Features["roads"]) => async (dx: number, dy: number): Promise<Features> => {
    asked.add(`${dx}/${dy}`);
    return { buildings: [], roads: all.filter((r) => Math.floor(r.pts[0][0]) >> 1 === dx && Math.floor(r.pts[0][1]) >> 1 === dy), areas: [], trees: [], addresses: [], coast: [] } as Features;
  };
  const load = tiles(roads);
  const to = at(6000, 0);
  const left = (p: number[]): number => Math.hypot((p[0] - to[0]) * 111_320, (p[1] - to[1]) * 111_320 * Math.cos((52.01 * Math.PI) / 180));
  assert.equal(await planRoute(...at(5, 0), ...to, load), null, "not unless a long drive is asked for");
  let from = at(5, 0), legs = 0, driven = 0;
  for (;;) {
    const leg = await planRoute(from[0], from[1], to[0], to[1], load, true);
    assert.ok(leg, `leg ${legs + 1} was found`);
    legs++;
    driven += leg.metres;
    const end = leg.path.at(-1)!;
    if (!leg.more) { assert.ok(left(end) < 10, `the last leg ends at the place (${left(end).toFixed(0)} m off)`); break; }
    assert.ok(left(from) - left(end) >= 400, `leg ${legs} ends ${(left(from) - left(end)).toFixed(0)} m nearer`);
    assert.ok(leg.metres < 4000, `a leg is a few kilometres at most (${leg.metres} m)`);
    assert.ok(legs < 8, "it gets there in a few legs");
    from = end as [number, number];
  }
  assert.ok(legs >= 2 && legs <= 5, `two to five legs (${legs})`);
  assert.ok(Math.abs(driven - 6000) < 60, `six kilometres driven in all (${driven} m)`);
  assert.ok(asked.size < 30, `only the map along the way was wanted (${asked.size} tiles)`);
  assert.equal(await planRoute(...at(5, 0), ...at(12_000, 0), load, true), null, "beyond ten kilometres nobody is driven");
  assert.equal(await planRoute(...at(5, 0), ...to, tiles([side]), true), null, "roads that lead no nearer are no leg");
});

test("the way by road: a long drive across a harbour goes round by the main road, not to the water's edge", async () => {
  const x0 = lonToX(174.75), y0 = latToY(-36.82), S = metersPerTile(y0);
  const at = (e: number, n: number): [number, number] => [yToLat(y0 - n / S), xToLon(x0 + e / S)];
  const pt = (e: number, n: number): [number, number] => [x0 + e / S, y0 - n / S];
  // The place is three kilometres south, over the water. A street runs a kilometre towards it and ends at a wharf.
  // The main road goes east a kilometre and a half, south over a bridge, and back west to the place.
  const roads: Features["roads"] = [];
  let id = 1;
  for (let k = 0; k < 10; k++) roads.push({ id: id++, cls: "road", width: 6, hw: "residential", pts: [pt(0, -k * 100), pt(0, -(k + 1) * 100)] });
  const main: [number, number][] = [];
  for (let k = 0; k <= 15; k++) main.push([k * 100, 0]);
  for (let k = 1; k <= 30; k++) main.push([1500, -k * 100]);
  for (let k = 14; k >= 0; k--) main.push([k * 100, -3000]);
  for (let k = 0; k + 1 < main.length; k++) roads.push({ id: id++, cls: "road", width: 8, hw: "primary", pts: [pt(...main[k]), pt(...main[k + 1])] });
  const load = async (dx: number, dy: number): Promise<Features> =>
    ({ buildings: [], roads: roads.filter((r) => Math.floor(r.pts[0][0]) >> 1 === dx && Math.floor(r.pts[0][1]) >> 1 === dy), areas: [], trees: [], addresses: [], coast: [] }) as Features;
  const lonLat = (p: [number, number]): number[] => { const [lat, lon] = at(...p); return [+lon.toFixed(6), +lat.toFixed(6)]; };
  const mains = async (): Promise<number[][]> => main.slice(0, -1).map((p, k) => [...lonLat(p), ...lonLat(main[k + 1])]);
  const to = at(0, -3000);
  const left = (p: number[]): number => Math.hypot((p[0] - to[0]) * 111_320, (p[1] - to[1]) * 111_320 * Math.cos((36.82 * Math.PI) / 180));
  const drive = async (roadsFirst: (() => Promise<number[][] | null>) | null): Promise<{ legs: number; driven: number; end: number[]; stuck: boolean }> => {
    let from = at(0, 0) as number[], legs = 0, driven = 0;
    for (; legs < 8; legs++) {
      const leg = await planRoute(from[0], from[1], to[0], to[1], load, true, roadsFirst);
      if (!leg) return { legs, driven, end: from, stuck: true };
      driven += leg.metres;
      from = leg.path.at(-1)!;
      if (!leg.more) return { legs: legs + 1, driven, end: from, stuck: false };
    }
    return { legs, driven, end: from, stuck: true };
  };
  const blind = await drive(null);
  assert.ok(blind.stuck && Math.abs(left(blind.end) - 2000) < 20, `without the main roads the car ends at the wharf (${left(blind.end).toFixed(0)} m short)`);
  const round = await drive(mains);
  assert.ok(!round.stuck && left(round.end) < 10, `with them it arrives (${left(round.end).toFixed(0)} m off after ${round.legs} legs)`);
  assert.ok(Math.abs(round.driven - 6000) < 80, `six kilometres round by the bridge (${round.driven} m)`);
  assert.ok(round.legs >= 2 && round.legs <= 5, `in a few legs (${round.legs})`);
  // No main roads to be had: the old way, as before.
  const none = await drive(async () => null);
  assert.ok(none.stuck && Math.abs(left(none.end) - 2000) < 20, "main roads that do not come change nothing");
});

test("the way by road: a drive of tens of kilometres follows a plan of the main roads, made once and kept for its legs", async () => {
  const x0 = lonToX(174.65), y0 = latToY(-36.94), S = metersPerTile(y0);
  const at = (e: number, n: number): [number, number] => [yToLat(y0 - n / S), xToLon(x0 + e / S)];
  const pt = (e: number, n: number): [number, number] => [x0 + e / S, y0 - n / S];
  // A street runs 800 m north to a main road, which goes east twelve kilometres and then north fourteen;
  // the place is 500 m down a street off its far end. Twenty-seven kilometres by road, eighteen as the crow flies.
  const main: [number, number][] = [];
  for (let k = 0; k <= 120; k++) main.push([k * 100, 0]);
  for (let k = 1; k <= 140; k++) main.push([12_000, k * 100]);
  const roads: Features["roads"] = [];
  let id = 1;
  for (let k = 0; k < 8; k++) roads.push({ id: id++, cls: "road", width: 6, hw: "residential", pts: [pt(0, -800 + k * 100), pt(0, -700 + k * 100)] });
  for (let k = 0; k + 1 < main.length; k++) roads.push({ id: id++, cls: "road", width: 8, hw: "primary", pts: [pt(...main[k]), pt(...main[k + 1])] });
  for (let k = 0; k < 5; k++) roads.push({ id: id++, cls: "road", width: 6, hw: "residential", pts: [pt(12_000 - k * 100, 14_000), pt(11_900 - k * 100, 14_000)] });
  const load = async (dx: number, dy: number): Promise<Features> =>
    ({ buildings: [], roads: roads.filter((r) => Math.floor(r.pts[0][0]) >> 1 === dx && Math.floor(r.pts[0][1]) >> 1 === dy), areas: [], trees: [], addresses: [], coast: [] }) as Features;
  const lonLat = (p: [number, number]): number[] => { const [lat, lon] = at(...p); return [+lon.toFixed(6), +lat.toFixed(6)]; };
  let asked = 0;
  const mains = async (): Promise<number[][]> => { asked++; return [main.flatMap(lonLat)]; };
  const from = at(0, -800), to = at(11_500, 14_000);
  const left = (p: number[]): number => Math.hypot((p[0] - to[0]) * 111_320, (p[1] - to[1]) * 111_320 * Math.cos((36.9 * Math.PI) / 180));
  assert.ok(left(from) > ROUTE_LONG_M && left(from) < ROUTE_FAR_M, `a long drive, and not too long (${left(from).toFixed(0)} m)`);

  // Without the main roads nobody is driven so far: legs that each make for the nearest road to the place get nowhere.
  assert.equal(await planRoute(from[0], from[1], to[0], to[1], load, true, null), null);
  assert.equal(await planRoute(from[0], from[1], to[0], to[1], load, true, async () => null), null);

  let here = from as number[], legs = 0, driven = 0, askedFarOff = 0;
  for (; legs < 40; legs++) {
    const farOff = left(here) > ROUTE_LONG_M;
    const before = asked;
    const leg = await planRoute(here[0], here[1], to[0], to[1], load, true, mains);
    assert.ok(leg, `leg ${legs + 1} from ${left(here).toFixed(0)} m off`);
    if (farOff) askedFarOff += asked - before;
    assert.ok(leg.metres <= 3500, `a leg is a few kilometres at most (${leg.metres} m)`);
    driven += leg.metres;
    here = leg.path.at(-1)!;
    if (!leg.more) { legs++; break; }
  }
  assert.ok(left(here) < 10, `it arrives (${left(here).toFixed(0)} m off after ${legs} legs)`);
  assert.ok(Math.abs(driven - 27_300) < 300, `twenty-seven kilometres by the main road (${driven} m)`);
  assert.ok(legs >= 10 && legs <= 30, `a leg every couple of kilometres (${legs})`);
  assert.equal(askedFarOff, 1, "the plan is made once, and its legs follow it");

  // Farther than anybody is driven.
  const away = at(0, ROUTE_FAR_M + 5000);
  assert.equal(await planRoute(from[0], from[1], away[0], away[1], load, true, mains), null);
});

test("the way by road: a long drive keeps to its plan over the last kilometres when the close main roads do not come", async () => {
  const x0 = lonToX(174.75), y0 = latToY(-36.32), S = metersPerTile(y0);
  const at = (e: number, n: number): [number, number] => [yToLat(y0 - n / S), xToLon(x0 + e / S)];
  const pt = (e: number, n: number): [number, number] => [x0 + e / S, y0 - n / S];
  // The main road comes fourteen kilometres from the west, goes on east a kilometre and a half, south over a
  // bridge and back west to the place, which is three kilometres south of where a street leaves the main road
  // for a wharf. Twenty kilometres by road.
  const main: [number, number][] = [];
  for (let k = -140; k <= 15; k++) main.push([k * 100, 0]);
  for (let k = 1; k <= 30; k++) main.push([1500, -k * 100]);
  for (let k = 14; k >= 0; k--) main.push([k * 100, -3000]);
  const roads: Features["roads"] = [];
  let id = 1;
  for (let k = 0; k < 10; k++) roads.push({ id: id++, cls: "road", width: 6, hw: "residential", pts: [pt(0, -k * 100), pt(0, -(k + 1) * 100)] });
  for (let k = 0; k + 1 < main.length; k++) roads.push({ id: id++, cls: "road", width: 8, hw: "primary", pts: [pt(...main[k]), pt(...main[k + 1])] });
  const load = async (dx: number, dy: number): Promise<Features> =>
    ({ buildings: [], roads: roads.filter((r) => Math.floor(r.pts[0][0]) >> 1 === dx && Math.floor(r.pts[0][1]) >> 1 === dy), areas: [], trees: [], addresses: [], coast: [] }) as Features;
  const lonLat = (p: [number, number]): number[] => { const [lat, lon] = at(...p); return [+lon.toFixed(6), +lat.toFixed(6)]; };
  const from = at(-14_000, 0), to = at(0, -3000);
  const left = (p: number[]): number => Math.hypot((p[0] - to[0]) * 111_320, (p[1] - to[1]) * 111_320 * Math.cos((36.32 * Math.PI) / 180));
  assert.ok(left(from) > ROUTE_LONG_M, `a long drive (${left(from).toFixed(0)} m)`);
  const drive = async (mains: () => Promise<number[][] | null>): Promise<{ legs: number; driven: number; end: number[]; stuck: boolean }> => {
    let here = from as number[], legs = 0, driven = 0;
    for (; legs < 30; legs++) {
      const leg = await planRoute(here[0], here[1], to[0], to[1], load, true, mains);
      if (!leg) return { legs, driven, end: here, stuck: true };
      driven += leg.metres;
      here = leg.path.at(-1)!;
      if (!leg.more) return { legs: legs + 1, driven, end: here, stuck: false };
    }
    return { legs, driven, end: here, stuck: true };
  };
  // The map servers answer once, for the plan of the whole drive, and then no more.
  let asked = 0;
  const once = await drive(async () => (asked++ ? null : [main.flatMap(lonLat)]));
  assert.ok(asked > 1, "the close main roads were asked for, and did not come");
  assert.ok(!once.stuck && left(once.end) < 10, `it arrives all the same (${left(once.end).toFixed(0)} m off after ${once.legs} legs)`);
  assert.ok(Math.abs(once.driven - 20_000) < 200, `twenty kilometres, round by the bridge (${once.driven} m)`);
});

test("the main roads of a wide area: the close squares for a few kilometres, wide squares of the bigger roads for a long drive", async () => {
  const levels: number[] = [];
  const fetchOne = (async (_x: number, _y: number, _ask: unknown, _wait: unknown, z: number = MAIN_Z): Promise<Mains | null> => { levels.push(z); return [[174.6, -36.9, 174.7, -36.9]]; }) as unknown as Parameters<typeof mainsRound>[4];
  // Across the Waitemata: a handful of the close squares.
  assert.ok(await mainsRound(174.72, -36.87, 174.82, -36.80, fetchOne));
  assert.ok(levels.length >= 1 && levels.length <= 6 && !levels.some((z) => z !== MAIN_Z));
  // Titirangi to Leigh: too many of those, so the wide ones.
  levels.length = 0;
  assert.ok(await mainsRound(174.59, -36.99, 174.87, -36.24, fetchOne));
  assert.ok(levels.length > 1 && levels.length <= 15 && !levels.some((z) => z !== WIDE_Z), `${levels.length} wide squares`);
  // Auckland to Wellington: nobody is driven that far.
  levels.length = 0;
  assert.equal(await mainsRound(174.7, -41.3, 174.8, -36.8, fetchOne), null);
  assert.equal(levels.length, 0);

  // The wide squares are thinned: a point every thirty metres or so, but never an end of a road nor a point two roads share.
  const geometry = (pts: [number, number][]) => pts.map(([lon, lat]) => ({ lat, lon }));
  const long: [number, number][] = [];
  for (let k = 0; k <= 100; k++) long.push([174.7 + k * 0.00005, -36.9]); // a point every four and a half metres
  const side: [number, number][] = [[174.7 + 37 * 0.00005, -36.9], [174.7 + 37 * 0.00005, -36.899]];
  const json = { elements: [{ type: "way", id: 1, geometry: geometry(long) }, { type: "way", id: 2, geometry: geometry(side) }] } as unknown as OsmJson;
  const whole = parseMains(json), thin = parseMains(json, 30);
  assert.equal(whole[0].length, 202);
  assert.ok(thin[0].length < 40 && thin[0].length > 20, `thinned from 101 points to ${thin[0].length / 2}`);
  assert.deepEqual([thin[0][0], thin[0].at(-2)], [whole[0][0], whole[0].at(-2)], "its ends are kept");
  const joint = +side[0][0].toFixed(6);
  assert.ok(thin[0].includes(joint), "and so is where the side road joins it");
  assert.deepEqual(thin[1], whole[1]);
});

test("the main roads of the Auckland region come with the server, so a long drive there needs no map server", async () => {
  // Only what comes with the server, and no map server asked: a drive from Leigh to the Waitakere Ranges is planned.
  let missing = 0;
  const seededOnly = (async (x: number, y: number, _ask: unknown, _wait: unknown, z: number = MAIN_Z): Promise<Mains | null> => {
    const file = z === WIDE_Z ? await seedRead(`osm/main/wide/v1/${z}/${x}/${y}.json`) : null;
    if (!file) { missing++; return null; }
    return JSON.parse(file.toString("utf8")) as Mains;
  }) as Parameters<typeof mainsRound>[4];
  const mains = (west: number, south: number, east: number, north: number): Promise<Mains | null> => mainsRound(west, south, east, north, seededOnly);
  const roads = await mains(174.60, -36.98, 174.83, -36.27);
  assert.ok(roads && roads.length > 500, `the bigger roads between the two (${roads?.length})`);
  for (const road of roads) assert.ok(road.length >= 4 && road.length % 2 === 0 && road.every((n) => Number.isFinite(n)));
  assert.equal(missing, 0, "every square of the way is there");
  // They join up: from the main road nearest Leigh, the one nearest Titirangi is reached.
  const ids = new Map<string, number>(), next: number[][] = [], at: [number, number][] = [];
  const node = (lon: number, lat: number): number => {
    const key = `${lon},${lat}`;
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = at.length)); at.push([lon, lat]); next.push([]); }
    return id;
  };
  for (const road of roads) for (let i = 0; i + 3 < road.length; i += 2) { const a = node(road[i], road[i + 1]), b = node(road[i + 2], road[i + 3]); next[a].push(b); next[b].push(a); }
  const nearest = (lon: number, lat: number): [number, number] => {
    let best = -1, least = Infinity;
    at.forEach(([x, y], i) => { const d = Math.hypot((x - lon) * 89_500, (y - lat) * 111_320); if (d < least) { least = d; best = i; } });
    return [best, least];
  };
  const [leigh, leighOff] = nearest(174.7987, -36.2997), [titirangi, titirangiOff] = nearest(174.6299, -36.9505);
  assert.ok(leighOff < 2500 && titirangiOff < 2500, `a main road near each end (${leighOff.toFixed(0)} m, ${titirangiOff.toFixed(0)} m)`);
  const seen = new Set([leigh]), queue = [leigh];
  while (queue.length) for (const n of next[queue.pop()!]) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  assert.ok(seen.has(titirangi), "the main roads join Leigh to Titirangi");
  assert.equal(await seedRead("osm/main/wide/v1/10/1/1.json"), null, "a square that does not come with the server");
  assert.match(readFileSync(new URL("../src/osm.ts", import.meta.url), "utf8"), /const seeded = wide \? await seedRead\(rel\) : null;\s+if \(seeded\) return keep/, "asked for before any map server");
  assert.match(readFileSync(new URL("../Dockerfile", import.meta.url), "utf8"), /COPY seed \.\/seed/,"and it goes into the server's image");
});

test("in a room: a long drive is sent a leg at a time, the next as the rider nears the end of each", async () => {
  const talker = {
    greet: () => ({ name: "Dot", text: "Toot.", ai: false }),
    reply: async () => ({ name: "Dot", text: "Right you are.", ai: false, wish: { deed: "goto", place: "the lake" } as Wish }),
  };
  const lake = { lat: -36.25, lon: 174.8 };
  const asked: string[] = [];
  const wayTo = async (lat: number, lon: number, place: string, sp: string, at?: { lat: number; lon: number }): Promise<Way | null> => {
    asked.push(`${lat.toFixed(3)},${lon.toFixed(3)}|${place}|${sp}|${at ? "known" : "looked up"}`);
    if (!at) return { name: "The Lake", ...lake, path: [[-36.3, 174.8], [-36.285, 174.8]], more: true };
    if (lat > -36.27) return null; // from the end of the second leg, no road goes on
    // (The map for the second leg is slow to come: the first asking gets nothing.)
    if (asked.filter((a) => a.startsWith("-36.285")).length < 2) return null;
    return lat > -36.29 ? { name: place, ...lake, path: [[-36.285, 174.8], [-36.268, 174.8]], more: true } : null;
  };
  const rooms = new Rooms(new GuestDirectory(""), { talker, wayTo, placeName: async () => "Leigh", onwardAgainMs: 150 });
  const server = createServer();
  server.on("upgrade", (req, socket, head) => rooms.wss.handleUpgrade(req, socket, head, (ws) => rooms.wss.emit("connection", ws, req)));
  await new Promise<void>((r) => server.listen(0, r));
  const ws = new WebSocket(`ws://localhost:${(server.address() as AddressInfo).port}/v1/ws`);
  const inbox: Msg[] = [];
  ws.on("message", (d) => inbox.push(JSON.parse(d.toString())));
  await new Promise<void>((r) => ws.on("open", () => r()));
  const next = async (t: string, wait = 300): Promise<Msg | null> => {
    for (let i = 0; i < wait; i++) {
      const at = inbox.findIndex((m) => m.t === t);
      if (at >= 0) return inbox.splice(at, 1)[0];
      await new Promise((r) => setTimeout(r, 10));
    }
    return null;
  };
  const pos = (lat: number): void => ws.send(JSON.stringify({ t: "pos", lat, lon: 174.8, alt: 0, yaw: 0 }));
  try {
    ws.send(JSON.stringify({ t: "hello", name: "Mum", room: "family", avatar: "fox" }));
    await next("welcome");
    pos(-36.3);
    ws.send(JSON.stringify({ t: "ride", thing: 77, sp: "car" }));
    assert.ok(await next("ride"), "aboard");
    ws.send(JSON.stringify({ t: "talk", thing: 77, sp: "car", text: "to the lake", lat: -36.3, lon: 174.8 }));
    const first = (await next("order"))!;
    assert.deepEqual([first.act, first.name, first.lat, first.more, first.onward, first.path.at(-1)], ["goto", "The Lake", -36.25, true, undefined, [-36.285, 174.8]], "the first leg, and word that there is more");

    // Half way along the leg: nothing yet, though the next leg has been worked out ahead (at the second asking).
    // Nearly at its end: the next leg, from where the first ends.
    pos(-36.293);
    assert.equal(await next("order", 40), null, "not before the end of the leg is near");
    assert.deepEqual(asked.slice(1), ["-36.285,174.800|The Lake|car|known", "-36.285,174.800|The Lake|car|known"], "worked out ahead of time, and asked again when nothing came");
    pos(-36.2875);
    const second = (await next("order"))!;
    assert.deepEqual([second.thing, second.name, second.lat, second.more, second.onward, second.path[0], second.path.at(-1)], [77, "The Lake", -36.25, true, true, [-36.285, 174.8], [-36.268, 174.8]], "the next leg, marked as carrying on");
    pos(-36.2874);
    assert.equal(await next("order", 40), null, "one leg at a time");

    // The end of the second leg: no road goes on, so nothing is sent; it was asked for five times and no more.
    pos(-36.2685);
    assert.equal(await next("order", 60), null, "no road, no leg: the game does the rest itself");
    await new Promise((r) => setTimeout(r, 900));
    pos(-36.2684);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(asked.filter((a) => a.startsWith("-36.268")).length, 5, "and the way is not asked for for ever");
  } finally {
    ws.close();
    rooms.close();
    await new Promise((r) => server.close(r));
  }
});

test("the way by road: it starts and ends on a street, not up a driveway, and a driveway is no short cut", async () => {
  const { features, at } = grid(52.01, 4.71);
  const x0 = lonToX(4.71), y0 = latToY(52.01), S = metersPerTile(y0);
  const pt = (e: number, n: number): [number, number] => [x0 + e / S, y0 - n / S];
  const near = (got: number[], want: number[], what: string): void => assert.deepEqual(got.map((v) => +v.toFixed(4)), want.map((v) => +v.toFixed(4)), what);
  // A driveway from a street corner up to a house, and a car park aisle cutting a block corner to corner.
  const drive = { id: 900, cls: "road" as const, width: 3.5, hw: "service", pts: [pt(200, 100), pt(230, 130)] };
  const aisle = { id: 901, cls: "road" as const, width: 3.5, hw: "service", pts: [pt(300, 300), pt(400, 400)] };
  const withLanes: Features = { ...features, roads: [...features.roads, drive, aisle] };
  const load = async (): Promise<Features> => withLanes;

  // Called from the house at the top of the driveway: the car waits at the corner, on the street.
  const fromHouse = (await planRoute(...at(232, 132), ...at(500, 100), load))!;
  near(fromHouse.path[0], at(200, 100), "it starts at the street corner, not at the top of the driveway");
  const toHouse = (await planRoute(...at(500, 100), ...at(232, 132), load))!;
  near(toHouse.path.at(-1)!, at(200, 100), "and it ends there, too");

  // Corner to corner of a block: 200 m round by the streets, not 141 m through the car park.
  const round = (await planRoute(...at(300, 300), ...at(400, 400), load))!;
  assert.ok(Math.abs(round.metres - 200) < 3, `round by the streets (${round.metres} m)`);

  // Where there are only lanes, a lane is the way, and its length is its real length.
  const only = (await planRoute(...at(302, 302), ...at(398, 398), async () => ({ ...features, roads: [aisle] })))!;
  assert.ok(only && Math.abs(only.metres - 141) < 3, `through the car park when that is all there is (${only?.metres} m)`);
});

test("in a room: orders reach everyone, newcomers learn of them, and only a rider is taken anywhere", async () => {
  const wishes: Record<string, Wish> = {
    "follow me": { deed: "follow" }, "come here": { deed: "come" }, "stay": { deed: "stay" }, "go home": { deed: "home" },
    "do a trick": { deed: "trick" }, "to the beach": { deed: "goto", place: "the beach" }, "to nowhere": { deed: "goto", place: "nowhere" },
  };
  const talker = {
    greet: () => ({ name: "Biscuit", text: "Woof.", ai: false }),
    reply: async (_room: string, _thing: number, _sp: string, said: string, _speaker: string, _place: string | null, riding?: boolean) =>
      ({ name: "Biscuit", text: "Right you are.", ai: false, ...(wishes[said] && (wishes[said].deed !== "goto" || riding) ? { wish: wishes[said] } : {}) }),
  };
  const asked: string[] = [];
  const wayTo = async (lat: number, lon: number, place: string, sp: string): Promise<Way | null> => {
    asked.push(`${lat.toFixed(2)},${lon.toFixed(2)}|${place}|${sp}`);
    return place === "nowhere" ? null : { name: "Goat Island Beach", lat: -36.27, lon: 174.8, path: [[-36.298, 174.798], [-36.27, 174.8]] };
  };
  const rooms = new Rooms(new GuestDirectory(""), { talker, wayTo, placeName: async () => "Leigh" });
  const server = createServer();
  server.on("upgrade", (req, socket, head) => rooms.wss.handleUpgrade(req, socket, head, (ws) => rooms.wss.emit("connection", ws, req)));
  await new Promise<void>((r) => server.listen(0, r));
  const url = `ws://localhost:${(server.address() as AddressInfo).port}/v1/ws`;
  const join = async (name: string) => {
    const ws = new WebSocket(url);
    const inbox: Msg[] = [];
    ws.on("message", (d) => inbox.push(JSON.parse(d.toString())));
    await new Promise<void>((r) => ws.on("open", () => r()));
    ws.send(JSON.stringify({ t: "hello", name, room: "family", avatar: "fox" }));
    const next = async (t: string): Promise<Msg> => {
      for (let i = 0; i < 300; i++) {
        const at = inbox.findIndex((m) => m.t === t);
        if (at >= 0) return inbox.splice(at, 1)[0];
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`timed out waiting for "${t}"`);
    };
    const welcome = await next("welcome");
    return { ws, inbox, next, id: welcome.id as string, welcome };
  };
  const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 1250)); // things are not talked to faster than this
  try {
    const mum = await join("Mum");
    const kid = await join("Kid");
    mum.ws.send(JSON.stringify({ t: "pos", lat: -36.2989, lon: 174.7985, alt: 0, yaw: 0 }));
    await new Promise((r) => setTimeout(r, 50));
    const say = (c: typeof mum, thing: number, sp: string, text: string): void => c.ws.send(JSON.stringify({ t: "talk", thing, sp, text, lat: -36.2988, lon: 174.7986 }));

    say(mum, 42, "dog", "follow me");
    const follow = await kid.next("order");
    assert.deepEqual([follow.thing, follow.sp, follow.act, follow.by, follow.lat, follow.lon], [42, "dog", "follow", mum.id, -36.2988, 174.7986]);
    assert.ok(follow.until > follow.at + 60_000);
    assert.equal((await mum.next("order")).act, "follow");

    await pause();
    say(mum, 43, "cat", "come here");
    const come = await kid.next("order");
    assert.deepEqual([come.act, come.to], ["come", [-36.2989, 174.7985]], "to where the asker stood");
    await mum.next("order");

    const late = await join("Grandad");
    assert.deepEqual(late.welcome.orders.map((o: Msg) => [o.thing, o.act]).sort(), [[42, "follow"], [43, "come"]], "a newcomer is told what is afoot");

    await pause();
    say(mum, 42, "dog", "do a trick");
    assert.deepEqual([(await kid.next("order")).act, (await late.next("order")).act], ["trick", "trick"]);
    await mum.next("order");
    await pause();
    say(mum, 42, "dog", "go home");
    assert.deepEqual([(await kid.next("order")).act, (await mum.next("order")).act], ["home", "home"]);

    // Take me to: nothing from the ground; riding, the rider alone is sent the way.
    await pause();
    say(mum, 77, "car", "to the beach");
    await mum.next("say");
    mum.ws.send(JSON.stringify({ t: "ride", thing: 77, sp: "car" }));
    await mum.next("ride");
    await pause();
    say(mum, 77, "car", "to the beach");
    const go = await mum.next("order");
    assert.deepEqual([go.act, go.thing, go.name, go.lat, go.lon, go.path.length], ["goto", 77, "Goat Island Beach", -36.27, 174.8, 2]);
    assert.deepEqual(asked, ["-36.30,174.80|the beach|car"], "asked once, from where the rider is");
    await pause();
    say(mum, 77, "car", "to nowhere");
    assert.equal((await mum.next("error")).code, "nowhere");
    // Hello and where to in the same breath, as "Go to..." in a car does: both are answered, and off it goes.
    await pause();
    mum.inbox.length = 0;
    mum.ws.send(JSON.stringify({ t: "talk", thing: 77, sp: "car" }));
    say(mum, 77, "car", "to the beach");
    assert.equal((await mum.next("order")).act, "goto");
    assert.deepEqual(mum.inbox.filter((m) => m.t === "error"), [], "the telling is not refused for coming straight after the hello");
    // Two things said in the same breath are still one too many.
    say(mum, 77, "car", "stay");
    assert.equal((await mum.next("error")).code, "slow");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(kid.inbox.filter((m) => m.t === "order").length, 0, "nobody else is sent a rider's journey");

    // Whoever gave an order leaves: what they were leading goes home.
    mum.ws.close();
    const freed = await kid.next("order");
    assert.deepEqual([freed.thing, freed.act], [43, "home"]);
    kid.ws.close();
    late.ws.close();
  } finally {
    rooms.close();
    server.close();
  }
});
