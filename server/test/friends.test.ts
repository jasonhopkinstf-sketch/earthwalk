import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import { FRIENDS_SHOWN, Journals } from "../src/journal.ts";
import { GuestDirectory } from "../src/people.ts";
import { Rooms } from "../src/rooms.ts";

type Msg = Record<string, any>;
const HERE = { lat: 48.85, lon: 2.35 };
const north = (metres: number): number => HERE.lat + metres / 111_320;

function keeper() {
  const clock = { now: Date.UTC(2026, 11, 5, 9) };
  const journals = new Journals({ now: () => clock.now, placeDetail: async () => ({ name: "Somewhere", country: "France" }) });
  return { journals, clock };
}

test("a thing talked to is a friend with a place: where it was talked to, for the maps", async () => {
  const { journals, clock } = keeper();
  await journals.joined("a", null, "family");
  assert.deepEqual(journals.friendsNear("a"), [], "nobody yet");
  journals.moved("a", HERE.lat, HERE.lon);
  // The game says where the thing stands; without that, it is where the player stands.
  journals.talked("a", 7, "cow", "Daisy", "", "Moo.", { lat: north(12), lon: HERE.lon });
  clock.now += 5000;
  journals.talked("a", 9, "tree", "Old Barkley", "", "Rustle.");
  assert.deepEqual(journals.friendsNear("a"), [
    { thing: 9, sp: "tree", name: "Old Barkley", lat: HERE.lat, lon: HERE.lon },
    { thing: 7, sp: "cow", name: "Daisy", lat: +north(12).toFixed(5), lon: HERE.lon },
  ], "the nearest first");
  // Talked to again somewhere else (it had wandered): it is marked there.
  journals.moved("a", north(20), HERE.lon); // (a short step: a long one is a journey, and is not walked)
  journals.talked("a", 7, "cow", "Daisy", "hello again", "Moo!", { lat: north(40), lon: HERE.lon });
  const daisy = journals.friendsNear("a").find((f) => f.thing === 7)!;
  assert.equal(daisy.lat, +north(40).toFixed(5));
  assert.equal(journals.friendsNear("a").length, 2, "still one Daisy");
  // A taxi, a car or a train drives off: where it was talked to says nothing, so it is not marked.
  for (const [thing, sp] of [[21, "taxi"], [22, "car"], [23, "train"]] as const) journals.talked("a", thing, sp, "Speedy", "", "Beep.");
  assert.equal(journals.friendsNear("a").length, 2);
  assert.deepEqual(journals.friendsNear("nobody"), []);
});

test("the nearest friends are sent, and anybody with a favour out however far away", async () => {
  const { journals, clock } = keeper();
  await journals.joined("a", null, "family");
  journals.moved("a", HERE.lat, HERE.lon);
  for (let i = 1; i <= FRIENDS_SHOWN + 15; i++) {
    clock.now += 1000;
    journals.talked("a", 1000 + i, "sheep", `Sheep ${i}`, "", "Baa.", { lat: north(i * 10), lon: HERE.lon });
  }
  const near = journals.friendsNear("a");
  assert.equal(near.length, FRIENDS_SHOWN);
  assert.deepEqual(near.slice(0, 3).map((f) => f.name), ["Sheep 1", "Sheep 2", "Sheep 3"]);
  assert.ok(!near.some((f) => f.name === `Sheep ${FRIENDS_SHOWN + 1}`), "the farthest are left out");
  assert.equal(journals.friendsNear("a", 5).length, 5);

  // A thing that asks a favour is somebody to go back to: it is sent first, and marked so.
  let cat = 1, asked = journals.beforeTalk("a", cat, "cat", "Tom", true);
  while (!asked?.offer && cat < 400) asked = journals.beforeTalk("a", ++cat, "cat", "Tom", true);
  assert.ok(asked?.offer, "a cat asked a favour");
  journals.talked("a", cat, "cat", "Tom", "Can I help?", "Would you do me a favour?", { lat: north(3), lon: HERE.lon });
  const withFavour = journals.friendsNear("a", 5);
  assert.deepEqual(withFavour[0], { thing: cat, sp: "cat", name: "Tom", lat: +north(3).toFixed(5), lon: HERE.lon, favour: true });
  assert.equal(withFavour.length, 6, "and the five nearest of the rest");
  assert.equal(withFavour.filter((f) => f.thing === cat).length, 1, "once");
  // Given up, it is a friend like any other.
  assert.ok(journals.dropFavour("a", `cat:${cat}`));
  assert.ok(!journals.friendsNear("a").some((f) => f.favour));
});

test("in a room: talking to something sends my friends for the map, and the rooms with people in them are listed", async () => {
  const { journals } = keeper();
  const rooms = new Rooms(new GuestDirectory(""), { journal: journals });
  const server = createServer();
  server.on("upgrade", (req, socket, head) => rooms.wss.handleUpgrade(req, socket, head, (ws) => rooms.wss.emit("connection", ws, req)));
  await new Promise<void>((r) => server.listen(0, r));
  const open = async (): Promise<{ ws: WebSocket; next: (t: string, ok?: (m: Msg) => boolean) => Promise<Msg> }> => {
    const ws = new WebSocket(`ws://localhost:${(server.address() as AddressInfo).port}/v1/ws`);
    const inbox: Msg[] = [];
    ws.on("message", (d) => inbox.push(JSON.parse(d.toString())));
    await new Promise<void>((r) => ws.on("open", () => r()));
    const next = async (t: string, ok: (m: Msg) => boolean = () => true): Promise<Msg> => {
      for (let i = 0; i < 300; i++) {
        const at = inbox.findIndex((m) => m.t === t && ok(m));
        if (at >= 0) return inbox.splice(at, 1)[0];
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`timed out waiting for "${t}"`);
    };
    return { ws, next };
  };
  const kid = await open(), gran = await open(), pat = await open();
  try {
    kid.ws.send(JSON.stringify({ t: "hello", name: "Kid", room: "Family", avatar: "fox" }));
    await kid.next("welcome");
    // Everybody is told which rooms have people in them when somebody comes or goes.
    assert.deepEqual((await kid.next("rooms")).r, [{ room: "family", n: 1, names: ["Kid"] }]);
    gran.ws.send(JSON.stringify({ t: "hello", name: "Gran", room: "family", avatar: "owl" }));
    await gran.next("welcome");
    pat.ws.send(JSON.stringify({ t: "hello", name: "Pat", room: "garden", avatar: "cat" }));
    await pat.next("welcome");
    const both = (await kid.next("rooms", (m) => m.r.length === 2)).r;
    assert.deepEqual(both, [{ room: "family", n: 2, names: ["Kid", "Gran"] }, { room: "garden", n: 1, names: ["Pat"] }], "the fullest first");
    assert.deepEqual(rooms.roomList(), both);
    // Asked for, it comes at once.
    pat.ws.send(JSON.stringify({ t: "rooms" }));
    assert.deepEqual((await pat.next("rooms", (m) => m.r.length === 2)).r, both);
    // A room everybody has left is not there to go into.
    pat.ws.close();
    assert.deepEqual((await kid.next("rooms", (m) => m.r.length === 1)).r, [{ room: "family", n: 2, names: ["Kid", "Gran"] }]);

    kid.ws.send(JSON.stringify({ t: "pos", lat: HERE.lat, lon: HERE.lon, alt: 0, yaw: 0 }));
    await new Promise((r) => setTimeout(r, 50));
    kid.ws.send(JSON.stringify({ t: "friends" }));
    assert.deepEqual((await kid.next("friends")).f, []);
    // A hello carries no place for the thing: it is marked where Kid stands.
    kid.ws.send(JSON.stringify({ t: "talk", thing: 31, sp: "sheep" }));
    const mine = await kid.next("friends");
    assert.equal(mine.f.length, 1);
    assert.deepEqual([mine.f[0].thing, mine.f[0].sp, mine.f[0].lat, mine.f[0].lon], [31, "sheep", HERE.lat, HERE.lon]);
    assert.equal(typeof mine.f[0].name, "string");
    // Said something, with where the thing stands: it is marked there. Gran hears the sheep, and gets no friend of it.
    await new Promise((r) => setTimeout(r, 1300));
    kid.ws.send(JSON.stringify({ t: "talk", thing: 31, sp: "sheep", text: "Nice wool", lat: north(8), lon: HERE.lon }));
    assert.equal((await kid.next("friends")).f[0].lat, +north(8).toFixed(5));
    await new Promise((r) => setTimeout(r, 100));
    gran.ws.send(JSON.stringify({ t: "friends" }));
    assert.deepEqual((await gran.next("friends")).f, [], "my friends are mine");
  } finally {
    for (const c of [kid, gran, pat]) c.ws.close();
    rooms.close();
    await new Promise<void>((r) => server.close(() => r()));
  }
});
