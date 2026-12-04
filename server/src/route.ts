// The way along the roads from one place to another nearby: for a car that has been asked to take
// its rider somewhere. The roads are the same map data the world is built from, so a route only
// reaches as far as a few data tiles; beyond that the caller does without one.

import { CHUNK_Z, latToY, lonToX, metersPerTile, xToLon, yToLat } from "./geo.ts";
import { DATA_Z, loadFeatures, mainsRound, type Features, type Mains } from "./osm.ts";

/** As the crow flies, the furthest a route is looked for in one go; and the most data tiles it may need. */
export const ROUTE_MAX_M = 2500;
/**
 * A drive to somewhere farther off than that is made in legs, as far as this. A leg is the way by road
 * to the point nearest the place that the roads round the car reach: the map for the whole way is never
 * wanted at once, only what the world is about to show anyway. Beyond this nobody is driven.
 */
export const ROUTE_FAR_M = 150_000;
/**
 * Farther off than this, a drive is made only along a plan of the main roads (`alongMains`): legs that
 * each make for the nearest road to the place get nowhere in a hundred kilometres. The car must then be
 * within LONG_SNAP_M of one of the bigger roads, and each leg makes for that road first.
 */
export const ROUTE_LONG_M = 10_000;
const LONG_SNAP_M = 2500;
/** A plan of a long drive is kept this long for the legs that follow, and is the same drive while the car is this near it. */
const PLAN_KEEP_MS = 30 * 60_000;
const PLAN_NEAR_M = 600;
const PLANS_KEPT = 8;
/** How far towards the place a leg looks for roads; and how much nearer the place it must end to be worth driving. */
const LEG_M = 2200;
const LEG_GAIN_M = 400;
/**
 * A long drive is first planned along the main roads of the country round it, and each leg then makes for
 * the point so far along that plan. Without it a leg makes for the road nearest the place as the crow
 * flies, and across a harbour that is a wharf: the car drove to the water's edge and stopped there, with
 * the bridge a few kilometres behind it. The main roads are looked at this far out from both ends, each
 * end must be this near one, and a leg must end this near the point it made for.
 */
const MAINS_PAD_M = 5500;
const MAINS_SNAP_M = 1500;
const VIA_NEAR_M = 120;
/** Gives the main roads round a box (west, south, east, north), or null when they are not to be had. */
export type MainsLoader = (west: number, south: number, east: number, north: number) => Promise<Mains | null>;
/** A leg would sooner end on a main road than up a side street this much nearer the place. */
const MAIN_PULL_M = 250;
const isMain = (hw: string | undefined): boolean => /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/.test(hw ?? "");
const TILE_CAP = 12;
/** A start or an end must be this near a road. */
const SNAP_M = 200;
const POINT_CAP = 500;
/**
 * Driveways, car park aisles and pedestrian streets are lanes: a car uses one when it must, but a
 * route starts and ends on a proper street when there is one this much farther off, and a metre of
 * lane counts as this many of street. A driveway ends beside a house, often under its carport, and a
 * car that starts there meets the wall.
 */
const LANE_SHY_M = 80;
const LANE_COST = 2.5;
const isLane = (hw: string | undefined): boolean => hw === "service" || hw === "pedestrian";

/**
 * `widths`: how wide the road is at each point of `path`, in metres (for keeping to a lane; not sent to anybody).
 * `speeds`: how fast a car takes each point of `path`, in kilometres an hour (roadSpeeds).
 * `more`: this is a leg of a long drive: it ends on the way to the place, not at it.
 */
export interface Route { path: [number, number][]; metres: number; widths?: number[]; speeds?: number[]; more?: boolean }

/**
 * How fast a road is driven where the map posts no limit, in kilometres an hour: in a built-up place, and
 * out in the country. (The limits of New Zealand, near enough, which are much like anybody's.)
 */
const ROAD_KMH: Record<string, [number, number]> = {
  motorway: [100, 100], motorway_link: [70, 80], trunk: [70, 100], trunk_link: [50, 70], primary: [60, 100], primary_link: [50, 60],
  secondary: [50, 90], secondary_link: [40, 60], tertiary: [50, 80], tertiary_link: [40, 50], unclassified: [50, 70], residential: [40, 60],
  road: [40, 60], busway: [40, 60], living_street: [15, 15], service: [15, 20], pedestrian: [10, 10],
};
/** A data tile with this many buildings in it is a built-up place. */
const TOWN_BUILDINGS = 150;
/** The speed of a road with no limit posted on it: by its kind, and by whether it runs through a built-up place. */
export const roadKmh = (hw: string | undefined, town: boolean): number => (ROAD_KMH[hw ?? ""] ?? [30, 40])[town ? 0 : 1];
/**
 * A bend is measured between the stretch this long before a point and the stretch as long after it, and is
 * taken no faster than a passenger would thank the driver for (so many metres a second squared sideways), and
 * never slower than BEND_LEAST. A car brakes and pulls away at so many metres a second squared, and comes to
 * the end of its drive at END_KMH.
 */
const BEND_M = 24;
const BEND_GRIP = 2.5;
const BEND_LEAST = 12 / 3.6;
const BRAKE = 2.5;
const PULL = 1.5;
const END_KMH = 10;

/**
 * How fast a car takes each point of a way, in whole kilometres an hour: the road's own speed there
 * (`limits`), less through a bend, and less again before a bend or a slower road, since a car brakes in time
 * and takes a while to get back up to speed. `stops`: the way ends where the car is going (not at the end of
 * a leg, where it drives straight on), so it slows down to arrive.
 */
export function roadSpeeds(path: [number, number][], limits: number[], stops: boolean): number[] {
  const n = path.length;
  if (n === 0) return [];
  const mLon = 111_320 * Math.cos((path[0][0] * Math.PI) / 180);
  const x = path.map(([, lon]) => (lon - path[0][1]) * mLon), y = path.map(([lat]) => (lat - path[0][0]) * 111_320);
  const d = [0];
  for (let i = 1; i < n; i++) d.push(d[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  const v = path.map((_, i) => (limits[i] ?? 40) / 3.6);
  for (let i = 1; i < n - 1; i++) {
    let a = i - 1, b = i + 1;
    while (a > 0 && d[i] - d[a] < BEND_M) a--;
    while (b < n - 1 && d[b] - d[i] < BEND_M) b++;
    const ax = x[i] - x[a], ay = y[i] - y[a], bx = x[b] - x[i], by = y[b] - y[i];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la < 1 || lb < 1) continue;
    const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    if (turn < 0.02) continue;
    v[i] = Math.min(v[i], Math.max(BEND_LEAST, Math.sqrt((BEND_GRIP * (la + lb)) / 2 / turn)));
  }
  if (stops) v[n - 1] = Math.min(v[n - 1], END_KMH / 3.6);
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * BRAKE * (d[i + 1] - d[i])));
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * PULL * (d[i] - d[i - 1])));
  return v.map((s) => Math.max(5, Math.round(s * 3.6)));
}

/** A car keeps this far from the kerb at the least, and a lane is never wider than this from the middle of the road. */
const KERB_CLEAR_M = 0.95;
const LANE_MOST_M = 2.4;

/**
 * The way a car drives a route: not down the middle of the road, which is what a route is, but on its
 * own side of it, the left where the country drives on the left. Each point moves sideways by a quarter
 * of the road's width (less on a road too narrow for two cars to pass), eased where the width changes.
 */
export function laned(route: Route, left: boolean): [number, number][] {
  const n = route.path.length;
  if (n < 2) return route.path;
  const [lat0, lon0] = route.path[0];
  const mLat = 111_320, mLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const east = route.path.map(([, lon]) => (lon - lon0) * mLon), north = route.path.map(([lat]) => (lat - lat0) * mLat);
  const lane = (i: number): number => {
    const w = route.widths?.[i] ?? 6;
    return Math.max(0, Math.min(w / 4, w / 2 - KERB_CLEAR_M, LANE_MOST_M));
  };
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const de = east[b] - east[a], dn = north[b] - north[a];
    const len = Math.hypot(de, dn);
    if (len < 1e-6) { out.push(route.path[i]); continue; }
    let over = 0, count = 0;
    for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) { over += lane(k); count++; }
    over = (over / count) * (left ? -1 : 1);
    // To the right of the way it is going: east of a car heading north.
    out.push([+(lat0 + (north[i] - (de / len) * over) / mLat).toFixed(6), +(lon0 + (east[i] + (dn / len) * over) / mLon).toFixed(6)]);
  }
  return out;
}

/** A small binary heap of [cost, node]. */
class Heap {
  private readonly a: [number, number][] = [];
  get size(): number { return this.a.length; }
  push(v: [number, number]): void {
    const a = this.a;
    a.push(v);
    for (let i = a.length - 1; i > 0; ) {
      const up = (i - 1) >> 1;
      if (a[up][0] <= a[i][0]) break;
      [a[up], a[i]] = [a[i], a[up]];
      i = up;
    }
  }
  pop(): [number, number] {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let least = i;
        if (l < a.length && a[l][0] < a[least][0]) least = l;
        if (r < a.length && a[r][0] < a[least][0]) least = r;
        if (least === i) break;
        [a[least], a[i]] = [a[i], a[least]];
        i = least;
      }
    }
    return top;
  }
}

/**
 * The shortest way by road between two positions, as latitude and longitude points a few metres
 * apart, or null when they are too far apart, not near roads, or not joined by roads this server
 * can see. One-way streets are driven either way: nobody is hurt and the car gets there.
 *
 * `far`: a place farther off than ROUTE_MAX_M (and no farther than ROUTE_FAR_M) is not given up on:
 * the answer is then the first leg of the drive (`more`), and the next is asked for from where it ends.
 */
export async function planRoute(
  fromLat: number, fromLon: number, toLat: number, toLon: number, load: (dx: number, dy: number) => Promise<Features> = loadFeatures, far = false,
  mains: MainsLoader | null = load === loadFeatures ? mainsRound : null, byMains = false,
): Promise<Route | null> {
  const fx = lonToX(fromLon), fy = latToY(fromLat), tx = lonToX(toLon), ty = latToY(toLat);
  const S = metersPerTile((fy + ty) / 2, CHUNK_Z);
  const crow = Math.hypot(tx - fx, ty - fy) * S;
  // (`byMains`: the place is near, but no way to it was found among the roads between: across the water, it may be.)
  const leg = crow > ROUTE_MAX_M || byMains;
  if (leg && (!far || crow > ROUTE_FAR_M)) return null;
  const shift = CHUNK_Z - DATA_Z;
  const pad = 250 / S;
  const tilesOf = (x0: number, y0: number, x1: number, y1: number): [number, number, number, number] =>
    [Math.floor(x0 - pad) >> shift, Math.floor(y0 - pad) >> shift, Math.floor(x1 + pad) >> shift, Math.floor(y1 + pad) >> shift];
  const fits = (t: [number, number, number, number]): boolean => (t[2] - t[0] + 1) * (t[3] - t[1] + 1) <= TILE_CAP;
  // The plan along the main roads, and the point of it this leg makes for.
  let via: [number, number] | null = null;
  let box: [number, number, number, number] | null = null;
  const long = crow > ROUTE_LONG_M;
  if (leg && mains) {
    // (Near the place the close squares of main roads are asked for. When they do not come, a long drive still
    // has the plan it was following: without it the last kilometres make straight for the place, and end at
    // the water's edge where the road goes round a harbour.)
    const plan = await (long
      ? planKept(fx, fy, tx, ty, S, mains)
      : alongMains(fx, fy, tx, ty, S, mains).catch(() => null).then((near) => near ?? planKept(fx, fy, tx, ty, S, mains, true))).catch(() => null);
    // (A car some way from the plan's first road makes for that road first: `off` is how far it is.)
    const off = plan ? Math.hypot(plan[0][0] - fx, plan[0][1] - fy) * S : 0;
    for (let reach = LEG_M; plan && !via && reach >= LEG_M / 4; reach /= 2) {
      let x0 = fx, y0 = fy, x1 = fx, y1 = fy, n = 0;
      for (; n < plan.length; n++) {
        x0 = Math.min(x0, plan[n][0]); x1 = Math.max(x1, plan[n][0]); y0 = Math.min(y0, plan[n][1]); y1 = Math.max(y1, plan[n][1]);
        if (off + plan[n][2] >= reach) break;
      }
      const t = tilesOf(x0, y0, x1, y1);
      if (fits(t)) { via = [plan[Math.min(n, plan.length - 1)][0], plan[Math.min(n, plan.length - 1)][1]]; box = t; }
    }
  }
  if ((byMains || long) && !via) return null;
  // A leg looks for roads only as far as a point on the way to the place.
  const ax = via ? via[0] : leg ? fx + ((tx - fx) * LEG_M) / crow : tx, ay = via ? via[1] : leg ? fy + ((ty - fy) * LEG_M) / crow : ty;
  const [dx0, dy0, dx1, dy1] = box ?? tilesOf(Math.min(fx, ax), Math.min(fy, ay), Math.max(fx, ax), Math.max(fy, ay));
  if (!fits([dx0, dy0, dx1, dy1])) return null;
  /** The same drive planned the old way, when the plan along the main roads comes to nothing here. */
  const plainly = (): Promise<Route | null> => (byMains ? Promise.resolve(null) : planRoute(fromLat, fromLon, toLat, toLon, load, far, null));
  /** A place near by that the roads between do not reach: by the main roads, then, if that is allowed. */
  const round = (): Promise<Route | null> => (far && mains && !leg ? planRoute(fromLat, fromLon, toLat, toLon, load, far, mains, true) : Promise.resolve(null));
  const tiles: Promise<Features>[] = [];
  for (let dy = dy0; dy <= dy1; dy++) for (let dx = dx0; dx <= dx1; dx++) tiles.push(load(dx, dy));

  // Roads meet where they share a point, and a road that crosses two tiles is in both: points are
  // told apart by where they are, so the pieces join up.
  const ids = new Map<string, number>();
  const xs: number[] = [], ys: number[] = [];
  const next: [number, number, number, number][][] = []; // node -> [neighbour, metres as the route counts them, the road's width, its speed in km/h]
  const street: boolean[] = []; // node -> a proper street runs through it
  const main: boolean[] = []; // node -> a main road does
  const node = (x: number, y: number): number => {
    const key = `${x},${y}`;
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = xs.length)); xs.push(x); ys.push(y); next.push([]); street.push(false); main.push(false); }
    return id;
  };
  const seen = new Set<number>();
  for (const f of await Promise.all(tiles)) {
    const town = (f.buildings?.length ?? 0) >= TOWN_BUILDINGS;
    // (Tunnels are kept apart from the other roads, and are roads like any other to a car.)
    for (const road of [...f.roads, ...(f.tunnels ?? [])]) {
      // Every street counts, pedestrian ones too: an old town centre is otherwise cut off from the rest.
      if (road.cls !== "road" || seen.has(road.id)) continue;
      seen.add(road.id);
      const lane = isLane(road.hw);
      for (let i = 0; i + 1 < road.pts.length; i++) {
        const a = node(road.pts[i][0], road.pts[i][1]), b = node(road.pts[i + 1][0], road.pts[i + 1][1]);
        if (!lane) street[a] = street[b] = true;
        if (isMain(road.hw)) main[a] = main[b] = true;
        const m = Math.hypot(xs[b] - xs[a], ys[b] - ys[a]) * S * (lane ? LANE_COST : 1);
        if (a === b || m === 0) continue;
        const kmh = road.kmh ?? roadKmh(road.hw, town);
        next[a].push([b, m, road.width, kmh]);
        next[b].push([a, m, road.width, kmh]);
      }
    }
  }
  // Streets that join up form a network, and a map has many: the town's, a car park's, a bus bay's.
  // The route runs in whichever network comes nearest to both ends, not simply from the nearest
  // point to the nearest point, which are often on a scrap that leads nowhere.
  const network = new Int32Array(xs.length).fill(-1);
  let networks = 0;
  for (let i = 0; i < xs.length; i++) {
    if (network[i] >= 0) continue;
    const stack = [i];
    network[i] = networks;
    while (stack.length) {
      const n = stack.pop()!;
      for (const [m] of next[n]) if (network[m] < 0) { network[m] = networks; stack.push(m); }
    }
    networks++;
  }
  /**
   * For each network, its point nearest a position (and how far, in tile units), when within reach.
   * A point on a lane counts as farther off than it is, so that a street nearby is chosen first.
   */
  const nearestIn = (x: number, y: number): Map<number, [number, number]> => {
    const out = new Map<number, [number, number]>();
    for (let i = 0; i < xs.length; i++) {
      const near = Math.hypot(xs[i] - x, ys[i] - y);
      if (near > SNAP_M / S) continue;
      const d = near + (street[i] ? 0 : LANE_SHY_M / S);
      const had = out.get(network[i]);
      if (!had || d < had[1]) out.set(network[i], [i, d]);
    }
    return out;
  };
  const starts = nearestIn(fx, fy);
  const cost = new Float64Array(xs.length);
  const from = new Int32Array(xs.length);
  /** The cheapest way from a point to every other it reaches, or only as far as `end`. */
  const spread = (start: number, end: number): void => {
    cost.fill(Infinity);
    from.fill(-1);
    const heap = new Heap();
    cost[start] = 0;
    heap.push([0, start]);
    while (heap.size) {
      const [c, n] = heap.pop();
      if (c > cost[n]) continue;
      if (n === end) break;
      for (const [m, len] of next[n]) {
        if (c + len < cost[m]) { cost[m] = c + len; from[m] = n; heap.push([c + len, m]); }
      }
    }
  };
  let start = -1, end = -1;
  if (via) {
    // Whichever street point comes nearest the point made for, of those the roads beside the car reach.
    let best = Infinity;
    for (const [node0, d0] of [...starts.values()].sort((a, b) => a[1] - b[1]).slice(0, 4)) {
      spread(node0, -1);
      for (let i = 0; i < xs.length; i++) {
        if (!street[i] || !Number.isFinite(cost[i]) || i === node0) continue;
        const off = Math.hypot(via[0] - xs[i], via[1] - ys[i]) * S;
        if (off <= VIA_NEAR_M && off + d0 * S < best) { best = off + d0 * S; start = node0; end = i; }
      }
    }
    if (end < 0) return plainly();
    spread(start, end);
  } else if (leg) {
    // Whichever of the networks beside the car gets nearest the place: the roads of a car park get nowhere.
    let best = Infinity;
    for (const [node0, d0] of [...starts.values()].sort((a, b) => a[1] - b[1]).slice(0, 4)) {
      spread(node0, -1);
      for (let i = 0; i < xs.length; i++) {
        if (!street[i] || !Number.isFinite(cost[i])) continue;
        const left = Math.hypot(tx - xs[i], ty - ys[i]) * S;
        const score = left - (main[i] ? MAIN_PULL_M : 0) + d0 * S;
        if (score < best && crow - left >= LEG_GAIN_M) { best = score; start = node0; end = i; }
      }
    }
    if (end < 0) return null;
    spread(start, end);
  } else {
    const ends = nearestIn(tx, ty);
    let least = Infinity;
    for (const [net, [node0, d0]] of starts) {
      const there = ends.get(net);
      if (there && d0 + there[1] < least) { least = d0 + there[1]; start = node0; end = there[0]; }
    }
    if (start < 0 || end < 0) return round();
    if (start === end) return null;
    spread(start, end);
  }
  if (!Number.isFinite(cost[end])) return leg ? null : round();
  const nodes: number[] = [];
  for (let n = end; n >= 0; n = from[n]) nodes.push(n);
  nodes.reverse();

  // A point every 8 m or so along the way, so a client can follow it without knowing the roads.
  const path: [number, number][] = [];
  const widths: number[] = [];
  const limits: number[] = [];
  /** The road between two neighbours on the way: the one the route counted, the cheapest. Its width, and its speed. */
  const roadOf = (a: number, b: number): [number, number] => {
    let best: [number, number] = [6, 40], least = Infinity;
    for (const [m, len, w, kmh] of next[a]) if (m === b && len < least) { least = len; best = [w, kmh]; }
    return best;
  };
  let [wide, fast] = nodes.length > 1 ? roadOf(nodes[0], nodes[1]) : [6, 40];
  const add = (x: number, y: number): void => { path.push([+yToLat(y).toFixed(6), +xToLon(x).toFixed(6)]); widths.push(wide); limits.push(fast); };
  add(xs[nodes[0]], ys[nodes[0]]);
  let metres = 0;
  for (let i = 1; i < nodes.length; i++) metres += Math.hypot(xs[nodes[i]] - xs[nodes[i - 1]], ys[nodes[i]] - ys[nodes[i - 1]]) * S;
  const spacing = Math.max(8, metres / POINT_CAP);
  for (let i = 1; i < nodes.length; i++) {
    const ax = xs[nodes[i - 1]], ay = ys[nodes[i - 1]], bx = xs[nodes[i]], by = ys[nodes[i]];
    const steps = Math.max(1, Math.round((Math.hypot(bx - ax, by - ay) * S) / spacing));
    [wide, fast] = roadOf(nodes[i - 1], nodes[i]);
    for (let k = 1; k <= steps; k++) add(ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps);
  }
  return { path, metres: Math.round(metres), widths, speeds: roadSpeeds(path, limits, !leg), ...(leg ? { more: true } : {}) };
}

/**
 * The plan of a long drive, which is made once and kept for the legs that follow: each leg asks from where
 * the last ended, which is on the plan, and is given the rest of it from there. A car that has left the
 * plan (its driver took the wheel) has a new one made. (`onlyKept`: none is made, and nothing is asked for.)
 */
const plans = new WeakMap<MainsLoader, Map<string, { plan: [number, number, number][]; at: number }>>();
async function planKept(fx: number, fy: number, tx: number, ty: number, S: number, mains: MainsLoader, onlyKept = false): Promise<[number, number, number][] | null> {
  let kept = plans.get(mains);
  if (!kept) plans.set(mains, (kept = new Map()));
  const key = `${tx.toFixed(3)},${ty.toFixed(3)}`;
  const had = kept.get(key);
  if (had && Date.now() - had.at < PLAN_KEEP_MS) {
    let nearest = -1, least = PLAN_NEAR_M;
    for (let i = 0; i < had.plan.length; i++) {
      const d = Math.hypot(had.plan[i][0] - fx, had.plan[i][1] - fy) * S;
      if (d < least) { least = d; nearest = i; }
    }
    // (Not its very end: from there the place itself is made for, by a plan of the roads close by.)
    if (nearest >= 0 && nearest < had.plan.length - 1) {
      had.at = Date.now();
      const m0 = had.plan[nearest][2];
      return had.plan.slice(nearest).map(([x, y, m]) => [x, y, m - m0]);
    }
  }
  if (onlyKept) return null;
  const plan = await alongMains(fx, fy, tx, ty, S, mains, LONG_SNAP_M);
  if (plan) {
    kept.delete(key);
    kept.set(key, { plan, at: Date.now() });
    if (kept.size > PLANS_KEPT) kept.delete(kept.keys().next().value!);
  }
  return plan;
}

/**
 * The way along the main roads from near one position to near another: its points in turn, each with how
 * far along the way it is ([x, y, metres], in the tile units of a chunk). Null when the main roads are not
 * to be had, or neither end is near one, or they do not join the two.
 */
async function alongMains(fx: number, fy: number, tx: number, ty: number, S: number, mains: MainsLoader, snapM = MAINS_SNAP_M): Promise<[number, number, number][] | null> {
  const padLon = MAINS_PAD_M / S, x0 = Math.min(fx, tx) - padLon, x1 = Math.max(fx, tx) + padLon, y0 = Math.min(fy, ty) - padLon, y1 = Math.max(fy, ty) + padLon;
  const roads = await mains(xToLon(x0), yToLat(y1), xToLon(x1), yToLat(y0));
  if (!roads) return null;
  const ids = new Map<string, number>();
  const xs: number[] = [], ys: number[] = [];
  const next: [number, number][][] = [];
  const node = (lon: number, lat: number): number => {
    const key = `${lon},${lat}`;
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = xs.length)); xs.push(lonToX(lon)); ys.push(latToY(lat)); next.push([]); }
    return id;
  };
  for (const road of roads) {
    let a = -1;
    for (let i = 0; i + 1 < road.length; i += 2) {
      const x = lonToX(road[i]), y = latToY(road[i + 1]);
      if (x < x0 || x > x1 || y < y0 || y > y1) { a = -1; continue; }
      const b = node(road[i], road[i + 1]);
      if (a >= 0 && a !== b) {
        const m = Math.hypot(xs[b] - xs[a], ys[b] - ys[a]) * S;
        next[a].push([b, m]);
        next[b].push([a, m]);
      }
      a = b;
    }
  }
  const network = new Int32Array(xs.length).fill(-1);
  let networks = 0;
  for (let i = 0; i < xs.length; i++) {
    if (network[i] >= 0) continue;
    const stack = [i];
    network[i] = networks;
    while (stack.length) {
      const n = stack.pop()!;
      for (const [m] of next[n]) if (network[m] < 0) { network[m] = networks; stack.push(m); }
    }
    networks++;
  }
  const nearestIn = (x: number, y: number): Map<number, [number, number]> => {
    const out = new Map<number, [number, number]>();
    for (let i = 0; i < xs.length; i++) {
      const d = Math.hypot(xs[i] - x, ys[i] - y) * S;
      if (d > snapM) continue;
      const had = out.get(network[i]);
      if (!had || d < had[1]) out.set(network[i], [i, d]);
    }
    return out;
  };
  const starts = nearestIn(fx, fy), ends = nearestIn(tx, ty);
  let start = -1, end = -1, least = Infinity;
  for (const [net, [n0, d0]] of starts) {
    const there = ends.get(net);
    if (there && d0 + there[1] < least) { least = d0 + there[1]; start = n0; end = there[0]; }
  }
  if (start < 0 || start === end) return null;
  const cost = new Float64Array(xs.length).fill(Infinity);
  const from = new Int32Array(xs.length).fill(-1);
  const heap = new Heap();
  cost[start] = 0;
  heap.push([0, start]);
  while (heap.size) {
    const [c, n] = heap.pop();
    if (c > cost[n]) continue;
    if (n === end) break;
    for (const [m, len] of next[n]) {
      if (c + len < cost[m]) { cost[m] = c + len; from[m] = n; heap.push([c + len, m]); }
    }
  }
  if (!Number.isFinite(cost[end])) return null;
  const out: [number, number, number][] = [];
  for (let n = end; n >= 0; n = from[n]) out.push([xs[n], ys[n], cost[n]]);
  return out.reverse();
}
