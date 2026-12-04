// Types for driveplan.js, so the server's tests can check the sums of a drive and of the camera at the roadside.
export const DRIVE_PACES: number[];
export function drivePaceStep(pace: number, by: number): number;
export function drivePaceWords(pace: number): string;
export function speedAt(dist: ArrayLike<number>, kmh: ArrayLike<number>, along: number): number;
export const DRIVE_PULL: number;
export const DRIVE_BRAKE: number;
export function easeSpeed(now: number, want: number, dt: number, pace?: number): number;
export const DRIVE_ARRIVE_M: number;
export function arrivePace(pace: number, left: number, more: boolean): number;
export const PASS_M: number;
export const PASS_EASE: number;
export const DRIVE_WAIT_S: number;
export const UNBUILT_LOOKS: number;
export const EDGE_LOOK_S: number;
export const EDGE_STOP_M: number;
export function edgeSpeed(left: number, pace?: number): number;
export const JOIN_BEHIND: number;
export interface Spot { x: number; z: number }
export function joinLegs(path: Spot[], kmh: number[] | null, next: Spot[], nextKmh: number[] | null, at: Spot): { path: Spot[]; kmh: number[] | null };
export interface FilmShot { kind: "stand" | "ride"; name: string; side: number; up: number; least: number; most: number; lead?: number; gone?: number; tall?: number; ahead?: number; lens?: number }
export const FILM_SHOTS: FilmShot[];
export const FILM_TUNNEL: FilmShot;
export const FILM_LONG_LENS: number;
export function filmLens(shot: FilmShot, far: number, most: number): number;
export const FILM_DECK_M: number;
export const FILM_LEAD_M: [number, number];
export function filmLead(shot: FilmShot, speed: number): number;
export function filmOver(shot: FilmShot, age: number, past: number, off: number, hidden: number, speed: number): boolean;
export function filmSpot(shot: FilmShot, at: Spot, yaw: number, flip?: boolean): Spot;
