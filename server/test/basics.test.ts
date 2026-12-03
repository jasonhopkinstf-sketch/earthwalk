// The first steps: six short things for somebody new to try, each ticked off by doing it (public/js/basics.js,
// and the same in the Windows game: game/Source/EarthWalk/EarthBasics.h). Here: each step is finished by doing
// its own thing and by nothing else, Backspace's "next" skips one, both games say the same words and ask for
// the same amount, and both games offer them in the menu and walk on while a line of chat is typed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { BASICS, BASICS_DONE, BASICS_FOOT, BASICS_NEEDS, Basics, type BasicsNow } from "../public/js/basics.js";
import { findAction } from "../public/js/actions.js";

const WINDOWS = new URL("../../game/Source/EarthWalk/EarthBasics.h", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const still: BasicsNow = { yaw: 0, x: 0, z: 0, dt: 0.1, onFoot: true, flying: false, riding: false, chatting: false, menu: false };
/** Ticks until the step is done, at most `ticks` times; how many it took, or -1. */
function until(basics: Basics, now: (i: number) => Partial<BasicsNow>, ticks = 200): number {
  for (let i = 0; i < ticks; i++) if (basics.tick({ ...still, ...now(i) })) return i + 1;
  return -1;
}

test("the six steps come in order, and each is finished by doing its own thing", () => {
  assert.deepEqual(BASICS.map((s) => s.id), ["look", "walk", "fly", "ride", "chat", "menu"]);
  const basics = new Basics();
  assert.equal(basics.on, false);
  assert.equal(basics.tick(still), false, "nothing is ticked off before it begins");
  basics.begin();
  assert.equal(basics.step?.id, "look");

  // Standing still finishes nothing, however long.
  assert.equal(until(basics, () => ({})), -1);
  // Looking round: a good turn of the head, a little at a time, either way.
  assert.ok(until(basics, (i) => ({ yaw: -0.05 * i })) > 0);
  basics.next();
  assert.equal(basics.step?.id, "walk");

  // Walking: five metres on foot. Being put somewhere else in one jump is not walking, and nor is flying.
  assert.equal(until(basics, (i) => ({ x: i * 50 })), -1, "a jump is not a walk");
  assert.equal(until(basics, (i) => ({ x: 10_000 + i * 0.3, flying: true })), -1, "flying is not walking");
  const steps = until(basics, (i) => ({ x: 10_060 + i * 0.3 }));
  assert.ok(steps > 0 && Math.abs(steps * 0.3 - BASICS_NEEDS.walkM) < 1, `about five metres: ${steps} steps of 0.3 m`);
  basics.next();
  assert.equal(basics.step?.id, "fly");

  // Flying: up for a second or two, and down again. Still in the air is not finished.
  assert.equal(until(basics, () => ({ flying: true }), 60), -1, "still flying");
  assert.equal(basics.tick(still), true, "landed");
  basics.next();
  assert.equal(basics.step?.id, "ride");
  assert.equal(until(basics, (i) => ({ x: i * 0.3, chatting: true, menu: true })), -1, "walking, chatting and the menu are not a ride");
  assert.equal(basics.tick({ ...still, riding: true, onFoot: false }), true);
  basics.next();
  assert.equal(basics.step?.id, "chat");
  assert.equal(basics.tick({ ...still, menu: true }), false);
  assert.equal(basics.tick({ ...still, chatting: true }), true);
  basics.next();
  assert.equal(basics.step?.id, "menu");
  assert.equal(basics.tick({ ...still, chatting: true }), false);
  assert.equal(basics.tick({ ...still, menu: true }), true);
  assert.equal(basics.next(), true, "that was the last");
  assert.equal(basics.on, false);
  assert.equal(basics.step, null);
  assert.equal(basics.next(), false);
});

test("a step can be skipped, what was done towards one does not count towards the next, and they can be begun again", () => {
  const basics = new Basics();
  basics.begin();
  for (let i = 0; i < BASICS.length - 1; i++) assert.equal(basics.next(), false);
  assert.equal(basics.step?.id, "menu");
  basics.begin();
  assert.equal(basics.step?.id, "look");
  // A long flight during the first step is not kept for the third.
  until(basics, () => ({ flying: true }), 50);
  basics.next();
  basics.next();
  assert.equal(basics.step?.id, "fly");
  assert.equal(basics.tick(still), false);
  basics.stop();
  assert.equal(basics.on, false);
});

test("the words fit on the card", () => {
  for (const s of BASICS) for (const words of [s.text, s.web ?? s.text]) assert.ok(words.length <= 100 && words.endsWith("."), `${s.id}: one or two short sentences: ${words}`);
  assert.ok(BASICS_DONE && BASICS_FOOT.includes("Backspace"));
});

test("the Windows game has the same steps in the same words, and asks for the same amount", { skip: !existsSync(WINDOWS) && "the Windows game's files are not here" }, () => {
  const header = readFileSync(WINDOWS, "utf8");
  const text = (m: RegExpMatchArray) => m[1].replace(/\\"/g, "\"");
  const rows = header.split("\n").filter((line) => /^\s*\{ TEXT\("/.test(line)).map((line) => [...line.matchAll(/TEXT\("((?:[^"\\]|\\.)*)"\)/g)].map(text));
  assert.deepEqual(rows, BASICS.map((s) => [s.id, s.text]));
  assert.equal(text(header.match(/Done = TEXT\("((?:[^"\\]|\\.)*)"\)/)!), BASICS_DONE);
  assert.equal(text(header.match(/Foot = TEXT\("((?:[^"\\]|\\.)*)"\)/)!), BASICS_FOOT);
  const number = (name: string) => Number(header.match(new RegExp(`${name} = ([0-9.]+);`))![1]);
  assert.deepEqual({ turnRad: number("TurnRad"), walkM: number("WalkM"), flySeconds: number("FlySeconds") }, BASICS_NEEDS);
  // Only the first differs between the games, and only in how the mouse looks round.
  assert.deepEqual(BASICS.filter((s) => s.web).map((s) => s.id), ["look"]);
});

test("both games show the steps to somebody new, once, and again from the menu", () => {
  const row = findAction("basics")!;
  assert.deepEqual([row.group, row.title, row.key, row.command], ["The game", "The basics, step by step", "", "basics"]);
  const main = read("../public/js/main.js");
  assert.match(main, /fresh && saved\.basics === undefined/, "the browser: somebody with no home and nowhere left off, who has not seen them");
  assert.match(main, /save\(\{ basics: "seen" \}\)/);
  assert.match(main, /Backspace: nextBasics/);
  if (!existsSync(WINDOWS)) return;
  const hud = read("../../game/Source/EarthWalk/EarthWalkHUD.cpp");
  assert.match(hud, /StartedAsNewcomer\(\) && !FEarthWalkConfig::HasOverride\(TEXT\("Basics"\), Seen\)/);
  assert.match(hud, /FEarthWalkConfig::Save\(TEXT\("Basics"\), TEXT\("seen"\)\)/);
  assert.match(hud, /WasInputKeyJustPressed\(EKeys::BackSpace\)/);
});

test("a line of chat begun while walking does not stop the walk, in either game", () => {
  // The browser: the walk carries on (cruise), the arrows in the chat box stop, start and turn it, and a hand on the keys takes over.
  const player = read("../public/js/player.js");
  assert.match(player, /const forward = this\.typing \? this\.cruise :/);
  assert.match(player, /this\.cruise = e\.code === "ArrowUp" \? 1 : 0/);
  assert.match(player, /e\.code === "KeyW" \|\| e\.code === "KeyA" \|\| e\.code === "KeyS" \|\| e\.code === "KeyD"\) this\.cruise = 0/);
  assert.match(player, /if \(chatTurn && !atWheel\) this\.turn\(chatTurn/);
  assert.match(read("../public/js/main.js"), /player\.keys\.has\("KeyW"\) && !player\.keys\.has\("KeyS"\) && !player\.cruise/);
  if (!existsSync(WINDOWS)) return;
  const character = read("../../game/Source/EarthWalk/EarthWalkCharacter.cpp");
  assert.match(character, /if \(bCruise\)\s*\{\s*const FRotator Look = PC->GetControlRotation\(\);\s*AddMovementInput/);
  assert.match(character, /Look\.Yaw \+= TypingTurn \* TurnDegreesPerSecond \* DeltaSeconds/);
  const hud = read("../../game/Source/EarthWalk/EarthWalkHUD.cpp");
  assert.match(hud, /Character->SetCruise\(Key == EKeys::Up\)/);
  assert.match(hud, /\.OnKeyDownHandler\(this, &SEarthWalkOverlay::HandleChatKey\)/);
});
