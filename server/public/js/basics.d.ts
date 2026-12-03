export interface BasicsStep {
  id: string;
  text: string;
  web?: string;
}
export interface BasicsNow {
  yaw: number;
  x: number;
  z: number;
  dt: number;
  onFoot: boolean;
  flying: boolean;
  riding: boolean;
  chatting: boolean;
  menu: boolean;
}
export const BASICS: BasicsStep[];
export const BASICS_DONE: string;
export const BASICS_FOOT: string;
export const BASICS_NEEDS: { turnRad: number; walkM: number; flySeconds: number };
export class Basics {
  at: number;
  readonly on: boolean;
  readonly step: BasicsStep | null;
  begin(): void;
  next(): boolean;
  stop(): void;
  tick(now: BasicsNow): boolean;
}
