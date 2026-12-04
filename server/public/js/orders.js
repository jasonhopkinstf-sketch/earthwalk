// Doing as asked. Talk to a thing (T) and tell it what to do: "follow me", "come here", "stay",
// "go home", "do a trick", "make your noise", or, to something you are riding, "take me to the
// beach". The server decides what was asked (docs/PROTOCOL.md, "Doing as asked") and this draws it:
//
// - A thing told to follow, come or stay leaves its timetable and is drawn here, like a thing left
//   standing by its rider. Every game works it out from the same order, so friends agree to within a
//   step or two.
// - A trick or a noise is done once, on the spot.
// - "Take me to" belongs to the rider: their own game drives them there, along the road when the
//   server found a way, straight across country on an animal, or in one jump when it is far.

import { MOUNTS } from "./riding.js";
import { AIM_MOST_M, alongOf, CREEP_PACE, guideAim, guidePose, guideTrip } from "./trafficmotion.js";
import { arrivePace, DRIVE_PACES, DRIVE_WAIT_S, EDGE_LOOK_S, EDGE_STOP_M, edgeSpeed, UNBUILT_LOOKS, drivePaceStep, drivePaceWords, easeSpeed, joinLegs, PASS_EASE, PASS_M, speedAt } from "./driveplan.js";
import { RIGS } from "./liferigs.js";

/** How fast a thing walks when told to come or follow, by kind; the rest amble. */
const PACE = { zebra: 7, reindeer: 7, fox: 6, donkey: 4, goat: 4, pig: 3, monkey: 5, elephant: 4, giraffe: 5, bison: 4, moose: 5, bear: 4, lion: 6, mouse: 3, frog: 3, snail: 0.1, tortoise: 0.4, horse: 7, deer: 7, kangaroo: 7, dog: 6, cat: 4.5, rabbit: 5, cow: 3, sheep: 3.5, camel: 4, llama: 4, chicken: 3, duck: 2.5, pigeon: 3, squirrel: 5, penguin: 2 };
const AMBLE = 3;
/** A follower stops this far short of whoever it follows, and gives up the chase for a jump beyond `LOST_M`. */
const HEEL_M = 2.4;
const LOST_M = 120;
const TRICK_S = 1.7;
/** Straight across country is for short trips; anything longer is one jump. */
const CROSS_COUNTRY_M = 1500;
const ARRIVED_M = 6;
/** A car driven along a road is there when it has this little of its way left. */
const DRIVEN_END_M = 1.5;
/** A frame of a drive is driven as no more than this long: what a slower frame is longer by, the car loses. */
const DRIVE_FRAME_S = 0.05;
/** Where the pace the player last had a drive at is kept, for the next. */
const KEPT_PACE = "earthwalk.drivePace";

export class Orders {
  /**
   * @param {{ world: import("./world.js").World, player: import("./player.js").Player, meetup: import("./net.js").Meetup,
   *   avatars: import("./avatars.js").Avatars, life: import("./life.js").Life, traffic: import("./traffic.js").Traffic,
   *   riding: import("./riding.js").Riding, say: (text: string) => void }} parts
   */
  constructor(parts) {
    Object.assign(this, parts);
    this.poses = new Map(); // thing -> where an ordered thing has got to: { x, z, yaw, d, at }
    this.tricks = new Map(); // thing -> { sp, kind, start, x, z, yaw } for the moment a trick lasts
    this.trip = null; // where I am being taken: { thing, sp, name, x, z, path, i }
    this.remount = null; // what to get back on after a jump
    /** How fast a drive goes: so many times the road's own speed (driveplan.js). The keys 1 and 2 change it as it drives. */
    this.pace = 1;
    try { const was = Number(localStorage.getItem(KEPT_PACE)); if (DRIVE_PACES.includes(was)) this.pace = was; } catch { /* no storage: the road's own speed */ }
    this.paceHeld = {};
    this.meetup.addEventListener("order", (e) => this.onOrder(e.detail));
    this.riding.extras.push((dt, t) => this.frame(dt, t));
  }

  /** Where a member of the room is in the scene: me, or a friend this game can see. */
  whereIs(id) {
    if (id === this.meetup.me?.id) return this.player.position;
    return this.avatars.shown.get(id)?.group.position ?? null;
  }

  /** Where a thing is right now, as this game has it: ordered about, ridden or left, or on its timetable. */
  find(thing, sp) {
    const pose = this.poses.get(thing);
    if (pose) return pose;
    for (const m of this.riding.mounts) if (m.thing === thing) return m;
    for (const c of [...this.life.nearby, ...this.traffic.rideable]) if (c.thing === thing && c.sp === sp) return c;
    return null;
  }

  onOrder(o) {
    if (typeof o?.thing !== "number" || typeof o.sp !== "string") return;
    if (o.act === "trick" || o.act === "noise") {
      const at = this.find(o.thing, o.sp);
      if (!at) return; // too far off to see or hear
      this.life.speak(o.sp, o.thing, at.x, at.z);
      if (o.act === "trick" && RIGS[o.sp]) this.tricks.set(o.thing, { sp: o.sp, start: performance.now() / 1000, x: at.x, z: at.z, yaw: at.yaw ?? 0 });
    } else if (o.act === "goto") this.setOff(o);
    else if (o.act === "home") this.poses.delete(o.thing);
  }

  /** The thing I am riding has agreed to take me somewhere. */
  setOff(o) {
    const mine = this.riding.mine;
    if (!mine || mine.thing !== o.thing || mine.seat !== 0 || typeof o.lat !== "number") return;
    const p = this.player;
    const target = this.world.geoToScene(o.lat, o.lon);
    const far = Math.hypot(target.x - p.position.x, target.z - p.position.z);
    const path = Array.isArray(o.path) && o.path.length > 1 ? o.path.map(([lat, lon]) => this.world.geoToScene(lat, lon)) : null;
    const nearest = (pts) => {
      let i = 0;
      for (let k = 1; k < pts.length; k++) if (Math.hypot(pts[k].x - p.position.x, pts[k].z - p.position.z) < Math.hypot(pts[i].x - p.position.x, pts[i].z - p.position.z)) i = k;
      return i;
    };
    if (o.onward) {
      // The next leg of a long drive: it carries on from the last, for whoever is still being driven (not for
      // somebody who has taken the wheel since).
      const trip = this.trip;
      if (!trip || trip.thing !== o.thing || !trip.more || !path) return;
      // It comes while the car is still some way from the end of the leg it is on (the server sends it from 400 m
      // off): so it is added to what is left of that one, and the car drives to the end of its road and on. Taken
      // by itself, the car would make straight for where the new leg begins, across whatever lies between.
      const joined = joinLegs(trip.guide ? trip.path : [], trip.kmh, path, Array.isArray(o.v) && o.v.length === path.length ? o.v : null, p.position);
      Object.assign(trip, { path: joined.path, i: nearest(joined.path), more: !!o.more, best: undefined, held: 0, waited: 0 });
      if (trip.guide) this.driven(trip, { ...o, v: joined.kmh });
      return;
    }
    // A car keeps to roads, so without a way by road it jumps; an animal or a tractor can cut across country.
    if (path || (far <= CROSS_COUNTRY_M && !mine.mount.afloat && mine.sp !== "car" && mine.sp !== "taxi")) {
      // Join the way at its nearest point: whoever boards a taxi before it has pulled up is not driven back to where they called it.
      // (`more`: a long drive, of which this is the first leg; the server sends the next as its end comes near.)
      this.trip = { thing: o.thing, sp: o.sp, name: o.name, path: path ?? [target], i: path ? nearest(path) : 0, end: { lat: o.lat, lon: o.lon }, more: !!(path && o.more) };
      if (path && MOUNTS[o.sp]?.drive) this.driven(this.trip, o);
      this.say(this.trip.guide
        ? `Driving to ${o.name}${this.pace !== 1 ? `, ${drivePaceWords(this.pace)}` : ""}. 1 and 2 make it slower and faster, V changes the view (the mouse looks round), and W, A, S or D takes the wheel.`
        : `${path ? "Driving" : "Riding"} to ${o.name}. Steer (WASD) to take over.`);
    } else {
      // Too far to go by road in this lifetime: one jump, and back on at the other end.
      this.say(`Off to ${o.name}!`);
      // (A taxi's ride is over once its fare gets out, and it is gone: there is nothing to get back on at the other end.)
      this.remount = o.sp === "taxi" ? null : { thing: o.thing, sp: o.sp };
      this.riding.off();
      p.travelTo(o.lat, o.lon);
    }
  }

  /**
   * A drive along a road is a guided car's (trafficmotion.js): it steers out round what stands at the kerb and
   * gives way to the other cars. Its way is the lane the server sent; `st` is what it keeps of giving way.
   */
  driven(trip, o) {
    const p = this.player;
    trip.guide = guideTrip(o.thing, !!o.left, trip.path.map((q) => ({ x: q.x, y: q.z })), o.w > 0 ? o.w : 0);
    trip.along = alongOf(trip.guide, p.position.x, p.position.z).along;
    trip.st ??= { lag: 0 };
    // (`v`: how fast the road is driven at each point of the way, in km/h, when the server says.)
    trip.kmh = Array.isArray(o.v) && o.v.length === trip.guide.n ? o.v : null;
    trip.speed ??= p.car ? Math.abs(p.car.speed) : 0;
    trip.side ??= 0;
  }

  /** A drive goes a step slower or faster (the keys 1 and 2, while it drives), and the next drive as this one. */
  setPace(pace) {
    const was = this.pace;
    this.pace = drivePaceStep(pace, 0);
    if (this.pace !== was) { try { localStorage.setItem(KEPT_PACE, String(this.pace)); } catch { /* no storage: this drive only */ } }
  }

  /** A step slower (-1) or faster (1), and it says so: the keys 1 and 2 while a drive is under way, and the menu. */
  stepPace(by) {
    const was = this.pace;
    this.setPace(drivePaceStep(this.pace, by));
    this.say(this.pace === was ? `The drive already goes ${drivePaceWords(this.pace)}.` : `Driving ${drivePaceWords(this.pace)}${this.trip?.guide ? "" : ", the next time something drives you"}.`);
  }

  /** Before the player moves each frame: steers them along the way when they are being taken somewhere. */
  steer(dt) {
    const p = this.player;
    if (!(dt > 0)) dt = 0; // (a clock that stood still, or went back: nothing moves)
    p.autopilot = null;
    p.roadAhead = null;
    this.riding.driveHint = "";
    if (this.remount && !p.waitingForGround) {
      // Arrived by jump: get back on, here.
      const { thing, sp } = this.remount;
      this.remount = null;
      this.riding.wanted = { thing, sp, x: p.position.x, z: p.position.z, yaw: -p.yaw, k: 0 };
      this.riding.wantedAt = performance.now();
      this.meetup.sendRide(thing, sp);
    }
    const trip = this.trip;
    if (!trip) return;
    const mine = this.riding.mine;
    const k = p.keys;
    if (!mine || mine.thing !== trip.thing || p.waitingForGround) { this.trip = null; return; }
    if (!p.typing && (k.has("KeyW") || k.has("KeyS") || k.has("KeyA") || k.has("KeyD"))) {
      this.trip = null;
      this.say("You have the reins again.");
      return;
    }
    // Getting no nearer for five seconds (a wall in the way, a part of the world that will not load):
    // do the rest in one jump. Getting nearer means passing a point of the way, or closing on the next.
    // (Standing to let another car by is not being held up.)
    const g = trip.guide;
    const traffic = this.traffic;
    let here = null;
    if (g) {
      // Where along its way the car is: the nearest point of the stretch it was last on, never one behind that.
      here = alongOf(traffic.spotted(g), p.position.x, p.position.z, trip.along - 5, trip.along + 40);
      trip.along = Math.max(trip.along, Math.min(g.length, here.along));
    }
    const ahead = trip.path[trip.i];
    const short = g ? g.length - trip.along + here.d : (trip.path.length - trip.i) * 1000 + Math.hypot(ahead.x - p.position.x, ahead.z - p.position.z);
    // Standing at the end of a leg for the next, or where the world ahead is not built yet (a fast drive outruns
    // them both): that is waiting, not being held up, and it may go on a good while longer.
    const legEnd = !!g && trip.more && g.length - trip.along < DRIVEN_END_M;
    // (Looked at all the way from the car to as far as it looks: the pieces of the world do not come in the order
    // of the road, and a corner of one not yet built stops the car as surely as the edge of them all.)
    // `edge` is how far ahead the world is known to be built: the car eases off as that shrinks (edgeSpeed), and
    // within EDGE_STOP_M of it, waits.
    let edge = Infinity;
    if (g) {
      const reach = Math.max(EDGE_STOP_M, (trip.speed ?? 0) * EDGE_LOOK_S);
      for (let k = 1; k <= UNBUILT_LOOKS && edge === Infinity; k++) {
        const on = guidePose(g, Math.min(g.length, trip.along + (reach * k) / UNBUILT_LOOKS), traffic.hold);
        if (this.world.groundHeight(on.x, on.y) === null) edge = (reach * (k - 1)) / UNBUILT_LOOKS;
      }
    }
    const unbuilt = edge <= EDGE_STOP_M;
    trip.waited = legEnd || unbuilt ? (trip.waited ?? 0) + dt : 0;
    const waiting = (!!g && trip.st.rate > 0.3) || legEnd || unbuilt;
    if (trip.best === undefined || short < trip.best - 1.5 || waiting) { trip.best = Math.min(short, trip.best ?? short); trip.held = 0; } else trip.held = (trip.held ?? 0) + dt;
    if ((trip.held > 5 || trip.waited > DRIVE_WAIT_S) && trip.end) {
      this.trip = null;
      this.say(`The road gave out. Off to ${trip.name} the quick way!`);
      this.remount = trip.sp === "taxi" ? null : { thing: trip.thing, sp: trip.sp };
      this.riding.off();
      p.travelTo(trip.end.lat, trip.end.lon);
      return;
    }
    if (g) {
      const left = g.length - trip.along;
      // The keys 1 and 2: a step slower, a step faster.
      for (const [code, by] of [["Digit1", -1], ["Digit2", 1]]) {
        const down = !p.typing && k.has(code);
        if (down && !this.paceHeld[code]) this.stepPace(by);
        this.paceHeld[code] = down;
      }
      // (For the camera at the roadside: where the road goes from here.)
      p.roadAhead = (m) => {
        const on = guidePose(g, Math.min(g.length, trip.along + m), traffic.hold);
        return { x: on.x, z: on.y, yaw: (on.yaw * Math.PI) / 180 };
      };
      // (The end of a leg of a long drive, and the next has not come; or the world ahead is not built yet: it
      // waits here, and after DRIVE_WAIT_S goes the quick way.)
      if (legEnd || unbuilt) {
        trip.speed = 0;
        this.riding.driveHint = legEnd ? "looking up the road ahead" : "the world ahead is still being built";
        return;
      }
      if (left < DRIVEN_END_M) {
        this.trip = null;
        this.say(`Here we are: ${trip.name}.`);
        return;
      }
      // How fast: the road's own speed here (the server's `v`: its limit, less through and before a bend) times the
      // pace the rider has chosen; with no speeds from the server, the pace it always went at. It gathers and
      // sheds speed as a car does.
      const base = left < 20 && !trip.more ? 0.4 : 0.8;
      const road = trip.kmh ? speedAt(g.dist, trip.kmh, trip.along) : mine.mount.speed * base;
      trip.speed = easeSpeed(trip.speed ?? 0, Math.min(road * arrivePace(this.pace, left, trip.more), edgeSpeed(edge, this.pace)), dt, this.pace);
      // Held back for another car it slows and stands (`rate` goes to 1), and sets off again when the way is clear.
      // Standing, it draws in to its kerb where there is room, to let the other by.
      // (Driven faster than the road goes, it waits for nobody: it would stand more than it drove.)
      const go = this.pace > 1 ? 1 : Math.max(0, Math.min(1, 1 - (trip.st.rate ?? 0)));
      // A slower car in front going its way it goes by (`st.pass`): out to the side its kerb is not, and in again.
      trip.side += ((trip.st.pass ? 1 : 0) - trip.side) * (1 - Math.exp(-PASS_EASE * dt));
      // It steers for a point of its way a little ahead: its lane, or out round a car at the kerb.
      // (A slow frame is not driven in one piece: a quarter of a second at eight times a motorway's speed is fifty
      // metres in a straight line, off the bend and off the bridge. The car loses that time, and no more.)
      const tick = Math.min(dt, DRIVE_FRAME_S), part = tick / Math.max(dt, 0.001);
      const step = trip.speed * go * tick;
      let aim = guideAim(g, trip.along, p.position.x, p.position.z, step, traffic.hold, trip.st.tuck ?? 0, go, trip.st.tight ?? 0);
      // (So fast that a frame takes it past the point it would steer for: the point a frame's drive on, then.)
      const leap = !aim.creep && step > AIM_MOST_M && aim.off < 3;
      if (leap) {
        const on = guidePose(g, Math.min(g.length, trip.along + step), traffic.hold, trip.st.tuck ?? 0, trip.st.tight ?? 0);
        aim = { ...aim, x: on.x, y: on.y, yaw: on.yaw };
      }
      const lane = (aim.yaw * Math.PI) / 180, out = trip.side * PASS_M * (g.left ? 1 : -1);
      const dx = aim.x + Math.cos(lane) * out - p.position.x, dz = aim.y + Math.sin(lane) * out - p.position.z;
      const far = Math.hypot(dx, dz);
      // (To the other cars it goes no faster than the road does: a drive at four times that would else wait for
      // everything within a quarter of a kilometre, and stand more than it drove.)
      traffic.guide(trip.thing, { trip: g, along: trip.along, pace: Math.min(trip.speed, road), passes: true, st: trip.st, at: { x: p.position.x, y: p.position.z, yaw: (p.yaw * 180) / Math.PI } });
      this.riding.driveHint = `1 / 2: slower, faster · ${Math.round(trip.speed * go * 3.6)} km/h${this.pace !== 1 ? `, ${drivePaceWords(this.pace)}` : ""}`;
      if (far < 0.05) return;
      const most = far / Math.max(dt, 0.001);
      const pace = aim.creep ? Math.min(CREEP_PACE, most) : leap ? Math.min(trip.speed * go * part, most) : trip.speed * go * part;
      // (On its road it is not stopped by what stands beside it or in the middle of it, the pier of a bridge that a
      // car out overtaking on a motorway would else drive into: player.js. Joining its road it minds the walls.)
      p.autopilot = { dx: dx / far, dz: dz / far, pace: pace / mine.mount.speed, through: !aim.creep && aim.off < 3 };
      // The view follows the road: the way the lane runs here, or towards the line while the car is still joining it.
      const want = aim.off > 1.5 ? Math.atan2(dx, -dz) : lane;
      const turn = ((want - p.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const quick = 2.2 * Math.max(1, this.pace) * dt;
      if (!aim.creep) p.yaw += Math.max(-quick, Math.min(quick, turn));
      return;
    }
    // Aim a little way ahead along the path, so corners are rounded and not jerked through.
    while (trip.i < trip.path.length - 1 && Math.hypot(trip.path[trip.i].x - p.position.x, trip.path[trip.i].z - p.position.z) < 7) trip.i++;
    const aim = trip.path[trip.i];
    const dx = aim.x - p.position.x, dz = aim.z - p.position.z;
    const left = Math.hypot(dx, dz);
    // (The end of a leg of a long drive, and the next has not come: it waits here, and after five seconds goes the quick way.)
    if (trip.more && trip.i === trip.path.length - 1 && left < ARRIVED_M) return;
    if (trip.i === trip.path.length - 1 && left < ARRIVED_M) {
      this.trip = null;
      this.say(`Here we are: ${trip.name}.`);
      return;
    }
    p.autopilot = { dx: dx / left, dz: dz / left, pace: left < 20 && trip.i === trip.path.length - 1 && !trip.more ? 0.4 : 0.8 };
    // Turn to face the way we are going, a little each frame, so the view follows the road.
    const want = Math.atan2(dx, -dz);
    const turn = ((want - p.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    p.yaw += Math.max(-2.2 * dt, Math.min(2.2 * dt, turn));
  }

  /** From Riding.frame, once it knows what is ridden: adds everything doing as it was told to what is drawn in place of the timetable. */
  frame(dt, t) {
    const { world, meetup, riding } = this;
    const now = t * 1000;
    const stand = (thing, sp, pose, moving, lift = 0, spin = 0) => {
      const y = world.groundHeight(pose.x, pose.z);
      riding.hidden.add(thing);
      if (y !== null) riding.mounts.push({ key: "", thing, sp, x: pose.x, z: pose.z, y: y + lift, yaw: pose.yaw + spin, gait: pose.d ?? 0, moving });
    };

    for (const [thing, o] of meetup.orders) {
      if (o.until <= now) { meetup.orders.delete(thing); this.poses.delete(thing); continue; }
      if (riding.hidden.has(thing)) { this.poses.delete(thing); continue; } // somebody is riding it
      if (!RIGS[o.sp] && !MOUNTS[o.sp]) continue;
      let pose = this.poses.get(thing);
      if (!pose || pose.at !== o.at) {
        // A new order: carry on from where it stands if this game has been drawing it, else from where it was when told.
        const from = pose ?? world.geoToScene(o.lat, o.lon);
        this.poses.set(thing, (pose = { x: from.x, z: from.z, yaw: pose?.yaw ?? 0, d: pose?.d ?? 0, at: o.at }));
      }
      let goal = null;
      let stopAt = 0.3;
      if (o.act === "follow") { goal = this.whereIs(o.by); stopAt = HEEL_M; }
      else if (o.act === "come" && Array.isArray(o.to)) { goal = world.geoToScene(o.to[0], o.to[1]); stopAt = 1.6; }
      let moving = false;
      if (goal) {
        const dx = goal.x - pose.x, dz = goal.z - pose.z;
        const left = Math.hypot(dx, dz);
        if (left > LOST_M) { pose.x = goal.x - (dx / left) * HEEL_M; pose.z = goal.z - (dz / left) * HEEL_M; } // left far behind: catch up in one go
        else if (left > stopAt) {
          const pace = (PACE[o.sp] ?? AMBLE) * (left > 12 ? 1.6 : 1); // hurry when left behind
          const step = Math.min(left - stopAt, pace * dt);
          pose.x += (dx / left) * step;
          pose.z += (dz / left) * step;
          pose.d += step;
          pose.yaw = Math.atan2(-dx, -dz); // facing the way it walks
          moving = step > 0.001;
        }
      }
      const trick = this.tricks.get(thing);
      const u = trick ? (performance.now() / 1000 - trick.start) / TRICK_S : 2;
      if (trick && u >= 1) this.tricks.delete(thing);
      stand(thing, o.sp, pose, moving, u < 1 ? Math.sin(u * Math.PI) * 1.1 : 0, u < 1 ? u * Math.PI * 2 : 0);
    }
    for (const thing of this.poses.keys()) if (!meetup.orders.has(thing)) this.poses.delete(thing);

    // Tricks by things that are otherwise going about their business: up, round, and back to it.
    for (const [thing, trick] of this.tricks) {
      if (meetup.orders.has(thing)) continue;
      const u = (performance.now() / 1000 - trick.start) / TRICK_S;
      if (u >= 1 || riding.hidden.has(thing)) { this.tricks.delete(thing); continue; }
      stand(thing, trick.sp, { x: trick.x, z: trick.z, yaw: trick.yaw, d: 0 }, false, Math.sin(u * Math.PI) * 1.1, u * Math.PI * 2);
    }
  }
}
