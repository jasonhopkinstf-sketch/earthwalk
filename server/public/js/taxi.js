// Taxis. `/taxi the beach` calls one: it comes along the road from a few streets away, waits beside
// you, and when you hop on (E) it drives you there, talking as it goes (docs/PROTOCOL.md, "Taxis").
//
// The server says where a taxi set off from and when, so every game draws it arriving in the same
// place. Once somebody is aboard it is a ridden thing like any other, and riding.js and orders.js
// take over: this only draws a taxi on its way to whoever called it.
//
// On its way it is a guided car (trafficmotion.js): it keeps to its lane, steers out round what stands at
// the kerb, and gives way to the other cars like any of them. Waiting for one, it falls behind the clock
// (each game works that out for itself, as for the cars on their timetables), and makes the time up after.

import { guidePose, guideTrip } from "./trafficmotion.js";

/** How fast a taxi comes for its fare, in metres a second. */
const PACE = 9;

export class Taxis {
  /**
   * @param {{ world: import("./world.js").World, meetup: import("./net.js").Meetup,
   *   riding: import("./riding.js").Riding, say: (text: string) => void }} parts
   */
  constructor(parts) {
    Object.assign(this, parts);
    this.ways = new Map(); // thing -> its road in scene metres, for the world as it is now: { generation, pts, upTo }
    this.used = new Set(); // taxis somebody has boarded: riding.js draws those
    this.told = new Set();
    this.states = new Map(); // thing -> what it keeps of giving way: { lag }
    this.meetup.addEventListener("taxi", (e) => this.onTaxi(e.detail));
    this.riding.extras.push((dt, t) => this.frame(dt, t));
  }

  onTaxi(msg) {
    if (msg.gone) {
      this.ways.delete(msg.thing);
      this.states.delete(msg.thing);
      if (msg.by === this.meetup.me?.id) this.say("Your taxi gave up waiting and drove off.");
      return;
    }
    if (msg.by === this.meetup.me?.id) this.say(`${msg.name} the taxi is on its way, to take you to ${msg.dest}. Hop on (E) when it gets here.`);
  }

  frame(dt, t) {
    const { world, meetup, riding } = this;
    const now = t * 1000;
    for (const [thing, taxi] of meetup.taxis) {
      if (riding.hidden.has(thing)) this.used.add(thing); // somebody is aboard, or it stands where they got off
      if (this.used.has(thing) || taxi.until <= now) {
        if (taxi.until <= now) { meetup.taxis.delete(thing); this.ways.delete(thing); this.states.delete(thing); }
        continue;
      }
      let way = this.ways.get(thing);
      if (!way || way.generation !== world.generation) {
        const pts = taxi.path.map(([lat, lon]) => world.geoToScene(lat, lon));
        this.ways.set(thing, (way = { generation: world.generation, trip: guideTrip(thing, !!taxi.left, pts.map((p) => ({ x: p.x, y: p.z })), taxi.w > 0 ? taxi.w : 0) }));
      }
      let st = this.states.get(thing);
      if (!st) this.states.set(thing, (st = { lag: 0 }));
      const traffic = riding.traffic;
      const total = way.trip.length;
      // As far as the clock has it, less the time it has stood waiting for other cars.
      const gone = Math.min(total, Math.max(0, ((now - taxi.at) / 1000 - st.lag) * PACE));
      const pose = guidePose(traffic.spotted(way.trip), gone, traffic.hold, st.tuck ?? 0, st.tight ?? 0);
      const x = pose.x, z = pose.y;
      // The road under it: over a bridge that is the deck, which it reaches by driving up on to it.
      const y = world.floorAt(x, z, way.y ?? NaN);
      if (y !== null) way.y = y;
      const arrived = gone >= total;
      if (!arrived) traffic.guide(thing, { trip: way.trip, along: gone, pace: PACE, st });
      if (arrived && taxi.by === meetup.me?.id && !this.told.has(thing)) {
        this.told.add(thing);
        this.say(`${taxi.name} the taxi is here. Press E beside it to hop on.`);
      }
      riding.hidden.add(thing);
      if (y === null) continue;
      riding.mounts.push({ key: "", thing, sp: "taxi", x, z, y, yaw: (-pose.yaw * Math.PI) / 180, gait: gone, moving: !arrived && !(st.rate > 0.9) });
    }
  }
}
