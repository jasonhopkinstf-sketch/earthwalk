// A newer version of the Windows game is out: the game finds out from the server (GET /v1/installer, the newest
// installer published: download.ts), says so on a small card, and offers what is in it and the download
// (game/Source/EarthWalk/EarthWalkHUD.cpp, EarthMenu.cpp). Here: the server's answer has what the game reads, and
// the game compares the installer's version, not the news's, since the server is updated before the installer is.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Installers } from "../src/download.ts";

const HUD = new URL("../../game/Source/EarthWalk/EarthWalkHUD.cpp", import.meta.url);
const MENU = new URL("../../game/Source/EarthWalk/EarthMenu.cpp", import.meta.url);

test("the newest installer is told with its version, its name and its size, which is what the game reads", async () => {
  const release = {
    tag_name: "v0.2.57",
    assets: [{ name: "EarthWalk-Setup-0.2.57.exe", size: 279 * 1_048_576, browser_download_url: "https://github.com/jasonhopkinstf-sketch/earthwalk/releases/download/v0.2.57/EarthWalk-Setup-0.2.57.exe" }],
  };
  const installers = new Installers({ fetch: (async () => new Response(JSON.stringify(release), { status: 200 })) as typeof fetch });
  const found = await installers.latest();
  assert.deepEqual([found?.version, found?.name, found?.mb], ["0.2.57", "EarthWalk-Setup-0.2.57.exe", 279]);
});

test("the Windows game says when a newer installer is out, with what is in it and the download", { skip: !existsSync(HUD) && "the Windows game's files are not here" }, () => {
  const hud = readFileSync(HUD, "utf8");
  // It asks the server which installer is the newest, soon after starting and every half hour.
  assert.match(hud, /%s\/v1\/installer/);
  assert.match(hud, /UpdateAskedAt > 1800\.0/);
  // Newer means newer than this game, by the installer's own version.
  assert.match(hud, /Mine != TEXT\("dev"\) && CompareVersions\(Mine, Version\) < 0/);
  // The card, and its three buttons: what is in it, the download (the server's /download), and later.
  assert.match(hud, /Menu->ShowUpdate\(bWanted, FString::Printf\(TEXT\("EarthWalk %s is out"\)/);
  assert.match(hud, /Which == TEXT\("news"\)\)\s*\{\s*OpenNews\(false\);/);
  assert.match(hud, /Page \+= TEXT\("\/download"\);/);
  assert.match(hud, /Which == TEXT\("later"\)\)\s*\{\s*bUpdateLater = true;/);
  // The news card carries the download too, when there is one.
  assert.match(hud, /Menu->ShowNews\(true, Entries, Foot, UpdateVersion\.IsEmpty\(\) \? FString\(\) : FString::Printf\(TEXT\("Download %s"\), \*UpdateVersion\)\)/);
  const menu = readFileSync(MENU, "utf8");
  assert.match(menu, /TEXT\("update"\), TEXT\("The game"\), TEXT\("Get the newest version"\)/);
  for (const label of ["What's in it", "Download", "Later"]) assert.ok(menu.includes(`Button(TEXT("${label}")`), `a button that says ${label}`);
});
