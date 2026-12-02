export const GAIT: Record<
  | "walkCadence" | "runCadence" | "hopWalk" | "hopRun" | "footWalk" | "footRun" | "armWalk" | "armRun" | "armLag" | "hold"
  | "bobWalk" | "bobRun" | "squash" | "waddle" | "twist" | "headNod" | "headLag" | "lean" | "settle",
  number
>;
export interface FigurePose {
  lift: number; pitch: number; roll: number; squash: number; twist: number; breathe: number;
  headPitch: number; headYaw: number; headRoll: number; blink: number; earBack: number; earTwitch: number;
  twitchSide: number; armSwing: [number, number]; armOut: [number, number]; footSwing: [number, number];
  footLift: [number, number]; footSpread: number; footArc: number; tailYaw: number; tailUp: number;
}
export interface FigureState { phase: number; move: number; run: number; time: number; [more: string]: unknown }
export interface FigureMotion { speed: number; turn: number; inAir: boolean; flying: boolean; seated: boolean; hopper?: boolean }
export function restPose(): FigurePose;
export function newFigureState(seed?: number): FigureState;
export function stepFigure(s: FigureState, dt: number, m: FigureMotion, pose: FigurePose): FigurePose;
