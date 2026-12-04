// Types for mapmarks.js, so the server's tests can check the little map's arithmetic.
export type MapSize = 0 | 1 | 2;
export interface MarkKind { colour: string; words: string; wide: number; shape: "disc" | "square" | "heart"; points: boolean; letter?: string; light?: boolean }
export const SIDE: Record<1 | 2, number>;
export const SPAN: Record<1 | 2, number>;
export const EDGE: number;
export const LEGEND_H: number;
export const DOOR_KINDS: string[];
export const LEGEND_ROWS: number;
export function doorKind(use: string | undefined): "door" | "shop" | "work" | "worship" | "school" | "health";
export const KINDS: Record<"friend" | "pal" | "door" | "shop" | "work" | "worship" | "school" | "health" | "station" | "parked" | "mycar" | "taxi" | "goal" | "gate", MarkKind>;
export function nextSize(size: number): MapSize;
export function sizeName(size: number): "off" | "big" | "small";
export function sizeNamed(name: string | undefined): MapSize;
export function sizeSaid(size: number): string;
export function far(metres: number): string;
export function place(kind: string, dx: number, dz: number, side: number, span: number, point?: boolean):
  { on: true; x: number; y: number } | { on: false; x: number; y: number; ax: number; ay: number } | null;
export function goingWords(name: string, metres: number, size: number): string;
export function raceMarks(gates: number, mine: { gate: number; time: number | null } | null): { k: number; label: string }[];
/** A heart about (x, y), `half` its half-width, as a path on a canvas: the mark of a friend talked to. */
export function heart(pen: { moveTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void; closePath(): void }, x: number, y: number, half: number): void;
