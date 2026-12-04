// Types for trafficmotion.js, so the server's tests can check the rule the browser runs.
export interface TripInput { id: number; w: number; left: boolean; da: number; db: number; path: number[]; lift?: number[] | null; laned?: boolean; room?: number; one?: boolean }
export interface PreparedTrip extends TripInput { n: number; dist: Float64Array; time: number; length: number; period: number; shift: number }
export interface CarPose { x: number; y: number; yaw: number; moving: boolean; leg: number; pace: number; inLane: boolean; lift: number; rolled: number; out: boolean; over: boolean; gone: boolean; fade: number; until?: number }
export interface KerbSpot { x: number; y: number; key: string }
export interface CarState { lag: number; rate?: number; tuck?: number; tight?: number; from?: number; blocked?: boolean; byCar?: boolean; stuck?: number; ghost?: number; pass?: boolean }
export interface CarBox { x: number; y: number; fx: number; fy: number }
/** A guided car: how far down its way it is, how fast it goes when nothing holds it, and where it really is when that is not quite on its way. */
export interface Guided { along: number; pace: number; at?: { x: number; y: number; yaw: number }; passes?: boolean }
/** A car somebody drives with their own hands, or has left standing. */
export interface Loose { x: number; y: number; yaw: number; speed: number }
export interface GivingCar { trip: PreparedTrip; st: CarState; pose?: CarPose; box?: CarBox; guide?: Guided }
export interface LooseCar { trip: { id: number }; st: CarState; loose: Loose; box?: CarBox }
export const CAR_LONG: number;
export const PASS_AHEAD_S: number;
export const PASS_AHEAD_M: number;
export const PASS_LANE_M: number;
export const CAR_WIDE: number;
export const KERB_GAP: number;
export const KERB_SQUEEZE: number;
export const ABEAM_M: number;
export const SWERVE_M: number;
export const END_FREE_M: number;
export const AHEAD_S: number[];
export const FAR_S: number[];
export const STEER: number;
export const STUCK_S: number;
export const KERB_STUCK_S: number;
export const GHOST_S: number;
export const LAG_MOST_S: number;
export const AIM_MOST_M: number;
export const AIM_LEAST_M: number;
export function alongOf(trip: PreparedTrip, x: number, y: number, from?: number, to?: number): { along: number; aside: number; d: number };
export function setSpots(trip: PreparedTrip, spots: KerbSpot[]): PreparedTrip;
export function moreSpots(trip: PreparedTrip, spots: KerbSpot[]): PreparedTrip;
export function guideTrip(id: number, left: boolean, pts: { x: number; y: number }[], w?: number): PreparedTrip;
export function guidePose(trip: PreparedTrip, along: number, hold?: ((key: string) => number) | null, tuck?: number, tight?: number): CarPose;
export function guideAim(trip: PreparedTrip, along: number, x: number, y: number, step: number, hold?: ((key: string) => number) | null, tuck?: number, go?: number, tight?: number): { x: number; y: number; yaw: number; off: number; creep: boolean };
export const CREEP_BELOW: number;
export const CREEP_PACE: number;
export function restPose(trip: PreparedTrip, far: boolean): CarPose;
export function boxesMeet(a: CarBox, b: CarBox, long?: number, wide?: number): boolean;
export function giveWay(cars: (GivingCar | LooseCar)[], t: number, dt: number, how?: { gone?: (key: string) => boolean; also?: (car: GivingCar) => boolean }): { hold: (key: string) => number };
export const KERB_IN: number;
export const ONE_TWO_LANES_M: number;
export const FADE_M: number;
export const ONE_SETTLE_S: number;
export const EASE_M: number;
export const TURN_M: number;
export interface TrainPose { along: number; back: boolean; moving: boolean; leg: number; stood: number }
export const THROUGH_DWELL_S: number;
export const JOIN_M: number;
export function runPose(train: PreparedTrip, since: number, back: boolean): { along: number; moving: boolean; done: boolean };
export function joinOf(train: PreparedTrip, far: boolean, others: PreparedTrip[]): { train: PreparedTrip; back: boolean } | null;
export function prepare(trip: TripInput): PreparedTrip;
export function pointAt(trip: PreparedTrip, d: number): [number, number];
export function liftAt(trip: PreparedTrip, d: number): number;
export function headingAt(trip: PreparedTrip, d: number, reach?: number): number;
export function stopsAlong(train: PreparedTrip): number[];
export function trainPose(train: PreparedTrip, t: number): TrainPose;
export function tripPose(trip: PreparedTrip, t: number, hold?: ((key: string) => number) | null, tuck?: number, tight?: number): CarPose;
