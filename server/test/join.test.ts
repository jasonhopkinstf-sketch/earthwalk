// The join page: the page to hand to somebody new. It says how to make a login (a Google account, let in by the
// access code its invite link carries), how to play in a browser, and where the Windows game is. Here: the page
// is there for anybody, a login made from it brings the person back to it, the newest installer is found, and
// both games' invite links lead to it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { createApp, type AppOptions } from "../src/app.ts";
import { Installers, RELEASES_PAGE } from "../src/download.ts";
import type { GoogleIdentity } from "../src/people.ts";

const identities: Record<string, GoogleIdentity> = {
  nan: { sub: "g-11", email: "nan@example.com", name: "Nan" },
  stranger: { sub: "g-12", email: "stranger@example.com", name: "Stranger" },
};
const noFollow = { redirect: "manual" as const };

/** What GitHub says of the latest release: an installer among other files. */
const release = (assets: { name: string; browser_download_url: string; size: number }[]) => ({ tag_name: "v0.2.53", assets });
const INSTALLER_URL = "https://github.com/jasonhopkinstf-sketch/earthwalk/releases/download/v0.2.53/EarthWalk-Setup-0.2.53.exe";

async function start(options: AppOptions = {}) {
  const app = createApp({
    accessCode: "otter-42",
    google: { clientId: "app-1", clientSecret: "shh" },
    signIn: async (code) => {
      if (!identities[code]) throw new Error("bad code");
      return identities[code];
    },
    buildChunk: async () => Buffer.from("chunk"),
    buildLabels: async () => Buffer.from("{}"),
    readCache: async () => null,
    writeCache: async () => undefined,
    installers: new Installers({ fetch: async () => new Response(JSON.stringify(release([{ name: "notes.txt", browser_download_url: "https://example.com/notes.txt", size: 10 }, { name: "EarthWalk-Setup-0.2.53.exe", browser_download_url: INSTALLER_URL, size: 292_867_130 }]))) }),
    ...options,
  });
  await new Promise<void>((r) => app.server.listen(0, r));
  return { base: `http://localhost:${(app.server.address() as AddressInfo).port}`, app };
}

async function signInFromJoin(base: string, who: string, code: string) {
  const go = await fetch(`${base}/auth/google?next=/join${code ? `&code=${code}` : ""}`, noFollow);
  assert.equal(go.status, 302);
  const state = new URL(go.headers.get("location")!).searchParams.get("state")!;
  return fetch(`${base}/auth/google/callback?state=${encodeURIComponent(state)}&code=${who}`, noFollow);
}

test("the join page is there for anybody, and a login made from it comes back to it", async () => {
  const s = await start();
  try {
    // Anybody may read the page: it holds no secret, and says nothing of the access code.
    const page = await fetch(`${s.base}/join`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type")!, /text\/html/);
    const text = await page.text();
    for (const words of ["Make your login", "Play in your web browser", "get the game for Windows", "Sign in with Google", 'href="/download"']) assert.ok(text.includes(words), words);
    assert.ok(!text.includes("otter-42"));
    // A messaging app that is sent the link makes a card of it: a title, a line and a picture, at whole addresses.
    assert.ok(text.includes(`<meta property="og:image" content="${s.base}/img/welcome/city.jpg">`) && text.includes('<meta property="og:title" content="Join EarthWalk">') && !text.includes("{{base}}"));
    assert.equal((await fetch(`${s.base}/img/welcome/city.jpg`)).status, 200);
    assert.equal((await fetch(`${s.base}/js/join.js`)).status, 200);
    // And the page that says what is kept about a person, which the join page and Google's sign-in screen point to.
    const privacy = await fetch(`${s.base}/privacy.html`);
    assert.equal(privacy.status, 200);
    const said = await privacy.text();
    for (const words of ["your email address", "Anthropic", "Having it removed"]) assert.ok(said.includes(words), words);
    assert.ok(text.includes('href="/privacy.html"'));

    // Somebody with the invite link (it carries the code) makes their login, and is brought back to the page signed in.
    const back = await signInFromJoin(s.base, "nan", "otter-42");
    assert.equal(back.status, 302);
    assert.equal(back.headers.get("location"), "/join");
    const cookie = back.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await (await fetch(`${s.base}/v1/me`, { headers: { cookie } })).json()).email, "nan@example.com");
    // And afterwards signs in from anywhere without the link: the login is theirs.
    assert.equal((await signInFromJoin(s.base, "nan", "")).headers.get("location"), "/join");

    // Somebody without the link is turned away, back to the page, which says why.
    const refused = await signInFromJoin(s.base, "stranger", "");
    assert.equal(refused.status, 302);
    assert.equal(refused.headers.get("location"), "/join?signin=not-invited");
    assert.equal(refused.headers.get("set-cookie"), null);
    assert.equal((await signInFromJoin(s.base, "stranger", "wrong-code")).headers.get("location"), "/join?signin=not-invited");
    assert.equal(s.app.accounts.list().length, 1);
  } finally {
    await s.app.close();
  }
});

test("the download goes to the newest installer, and to the releases page when that cannot be found", async () => {
  const s = await start();
  try {
    assert.deepEqual(await (await fetch(`${s.base}/v1/installer`)).json(), { name: "EarthWalk-Setup-0.2.53.exe", version: "0.2.53", mb: 279 });
    const go = await fetch(`${s.base}/download`, noFollow);
    assert.equal(go.status, 302);
    assert.equal(go.headers.get("location"), INSTALLER_URL);
  } finally {
    await s.app.close();
  }

  // GitHub does not answer, or its release has no installer of ours: the person is sent to pick it themselves.
  for (const answer of [
    async () => new Response("no", { status: 503 }),
    async () => { throw new Error("offline"); },
    async () => new Response(JSON.stringify(release([{ name: "EarthWalk-Setup-0.2.53.exe", browser_download_url: "https://example.com/EarthWalk-Setup-0.2.53.exe", size: 5 }]))),
    async () => new Response(JSON.stringify(release([{ name: "Something-Else.exe", browser_download_url: INSTALLER_URL, size: 5 }]))),
  ]) {
    const t = await start({ installers: new Installers({ fetch: answer as typeof fetch }) });
    try {
      assert.deepEqual(await (await fetch(`${t.base}/v1/installer`)).json(), { name: null });
      assert.equal((await fetch(`${t.base}/download`, noFollow)).headers.get("location"), RELEASES_PAGE);
    } finally {
      await t.app.close();
    }
  }

  // It is asked for once and kept: a page that many people open does not ask GitHub each time. A failure after
  // a good answer keeps the good answer.
  let asked = 0, now = 1_000_000, broken = false;
  const kept = new Installers({
    now: () => now,
    fetch: (async () => {
      asked++;
      if (broken) throw new Error("offline");
      return new Response(JSON.stringify(release([{ name: "EarthWalk-Setup-0.2.53.exe", browser_download_url: INSTALLER_URL, size: 1_048_576 * 12 }])));
    }) as typeof fetch,
  });
  assert.equal((await kept.latest())?.mb, 12);
  await Promise.all([kept.latest(), kept.latest(), kept.latest()]);
  assert.equal(asked, 1);
  now += 31 * 60_000;
  broken = true;
  assert.equal((await kept.latest())?.name, "EarthWalk-Setup-0.2.53.exe");
  assert.equal(asked, 2);
});

test("an invite link from either game is the join page, with the room and the access code on it", async () => {
  const main = await readFile(new URL("../public/js/main.js", import.meta.url), "utf8");
  assert.match(main, /new URL\("\/join", location\.origin\)/);
  const hud = await readFile(new URL("../../game/Source/EarthWalk/EarthWalkHUD.cpp", import.meta.url), "utf8");
  assert.match(hud, /TEXT\("\/join\?room=%s"\)/);
  // Both say who sent it, and the page hands that on to the game: somebody new appears beside them.
  assert.match(main, /link\.searchParams\.set\("by", by\)/);
  assert.match(hud, /TEXT\("&by=%s"\)/);
  assert.match(await readFile(new URL("../public/js/join.js", import.meta.url), "utf8"), /play\.searchParams\.set\("by", by\)/);
  // The page takes the code off its address as soon as it has it, and hands it on only to the sign-in.
  const join = await readFile(new URL("../public/js/join.js", import.meta.url), "utf8");
  assert.match(join, /history\.replaceState\(null, "", location\.pathname\)/);
  assert.match(join, /to\.searchParams\.set\("next", "\/join"\)/);
});
