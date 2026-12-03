// The first steps: six short things for somebody new to try, one at a time, each ticked off by doing it.
// Look round, walk, fly, ride, write to the room, and find the menu. A small card at the top of the screen says
// the step; nothing is stopped while it is up, and Backspace skips a step. It comes up by itself for somebody who
// has never played (main.js), and "The basics, step by step" in the menu shows it again.
//
// The Windows game has the same steps in the same words (game/Source/EarthWalk/EarthBasics.h);
// test/basics.test.ts fails when they drift apart. No three.js and no page here: the tests read this file.

/** @type {{ id: string, text: string, web?: string }[]} `web` is said in place of `text` in a browser, where the mouse looks round once the world has been clicked (in the Windows game it looks round while its button is held). */
export const BASICS = [
  { id: "look", text: "Hold the left mouse button and drag to look around. The arrow keys turn you too.", web: "Click on the world, then move the mouse to look around. The arrow keys turn you too." },
  { id: "walk", text: "Walk with the W, A, S and D keys. Hold Shift to run." },
  { id: "fly", text: "Press F to fly. Space goes up and C comes down. Press F again to land." },
  { id: "ride", text: "Press C and your car comes to you. Walk up to it and press E to get in." },
  { id: "chat", text: "Press Enter to write to the people in your room, and Enter again to send it." },
  { id: "menu", text: "Press Tab to see everything you can do. \"Go to...\" takes you anywhere on Earth." },
];
export const BASICS_DONE = "Those are the basics. Have fun exploring!";
export const BASICS_FOOT = "Backspace skips this step";

/** How much of each thing counts as having done it. */
export const BASICS_NEEDS = { turnRad: 0.6, walkM: 5, flySeconds: 1.5 };

const turnBetween = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export class Basics {
  constructor() {
    this.at = -1; // which step is up; -1 before, BASICS.length after
    this.fresh();
  }

  /** A step is up. */
  get on() {
    return this.at >= 0 && this.at < BASICS.length;
  }

  get step() {
    return this.on ? BASICS[this.at] : null;
  }

  fresh() {
    this.did = { turned: 0, walked: 0, flew: 0 };
    this.was = null;
  }

  begin() {
    this.at = 0;
    this.fresh();
  }

  /** On to the next step, done or skipped. True when that was the last. */
  next() {
    if (!this.on) return false;
    this.at++;
    this.fresh();
    return !this.on;
  }

  stop() {
    this.at = -1;
  }

  /**
   * What the player is doing now; true when that finishes the step that is up (the caller then calls `next`).
   * @param {{ yaw: number, x: number, z: number, dt: number, onFoot: boolean, flying: boolean, riding: boolean, chatting: boolean, menu: boolean }} now
   *   `yaw` in radians, `x` and `z` in metres, `dt` in seconds since the last call.
   */
  tick(now) {
    if (!this.on) return false;
    const did = this.did;
    if (this.was) {
      did.turned += turnBetween(now.yaw, this.was.yaw);
      const moved = Math.hypot(now.x - this.was.x, now.z - this.was.z);
      if (now.onFoot && !now.flying && moved < 4) did.walked += moved; // (a jump of more is being taken somewhere, not walking)
    }
    if (now.flying) did.flew += now.dt;
    this.was = { yaw: now.yaw, x: now.x, z: now.z };
    switch (this.step.id) {
      case "look": return did.turned >= BASICS_NEEDS.turnRad;
      case "walk": return did.walked >= BASICS_NEEDS.walkM;
      case "fly": return did.flew >= BASICS_NEEDS.flySeconds && !now.flying;
      case "ride": return now.riding;
      case "chat": return now.chatting;
      default: return now.menu;
    }
  }
}
