// The join page (join.html): how to make a login, play in a browser, and get the Windows game. It is the page
// to hand to somebody new. An invite link is this page's address with the server's access code on it
// (`/join?code=...&room=...`): the code is what lets a new Google account make its login (docs/PROTOCOL.md,
// "Accounts"), the room is where the person who sent it plays, and `by` is who that was (the newcomer appears beside them).
//
// The code is taken off the address as soon as the page has it, so that it does not sit in the address bar or
// get copied on by accident, and is kept for this tab only.

const KEPT = "earthwalk.join";
const $ = (id) => document.getElementById(id);
const show = (id, on = true) => { $(id).hidden = !on; };

// ---- what the link carried
const params = new URLSearchParams(location.search);
let kept = {};
try { kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "{}") ?? {}; } catch { kept = {}; }
const code = (params.get("code") ?? kept.code ?? "").trim().slice(0, 128);
const room = (params.get("room") ?? kept.room ?? "").trim().slice(0, 32);
const by = (params.get("by") ?? kept.by ?? "").trim().slice(0, 64);
const refused = params.get("signin") === "not-invited";
try { sessionStorage.setItem(KEPT, JSON.stringify({ code, room, by })); } catch { /* a browser that keeps nothing: the link still works once */ }
if (location.search) history.replaceState(null, "", location.pathname);

/** Off to Google, and back to this page afterwards. `withCode`: the access code that lets a new account in. */
function signIn(withCode) {
  try { sessionStorage.setItem(KEPT + ".went", "1"); } catch { /* as above */ }
  const to = new URL("/auth/google", location.origin);
  to.searchParams.set("next", "/join");
  if (withCode) to.searchParams.set("code", withCode);
  location.href = to.pathname + to.search;
}
$("google").addEventListener("click", () => signIn(code));
$("google-again").addEventListener("click", () => signIn(""));
$("google-code").addEventListener("click", () => signIn($("code").value.trim()));
$("signout").addEventListener("click", async (e) => {
  e.preventDefault();
  await fetch("/auth/logout", { method: "POST" }).catch(() => null);
  location.reload();
});

// The game needs a keyboard and a mouse; an invite link is as likely as not opened on a phone.
const onPhone = matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
show("on-phone", onPhone);
for (const el of document.querySelectorAll(".site")) el.textContent = location.host;

// ---- where "Play now" goes: the room of whoever sent the link, and (for a guest) the code with it, as an invite link always has
const play = new URL("/", location.origin);
if (room) play.searchParams.set("room", room);
if (by) play.searchParams.set("by", by);

const [health, me, installer] = await Promise.all([
  fetch("/health").then((r) => r.json()).catch(() => ({})),
  fetch("/v1/me").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  fetch("/v1/installer").then((r) => (r.ok ? r.json() : null)).catch(() => null),
]);

if (health.version) $("version").textContent = ` ${health.version}`;
show("login-wait", false);
if (me) {
  $("me-name").textContent = me.name ?? "";
  $("me-email").textContent = me.email ? `(${me.email})` : "";
  show("login-done");
  $("step-login").classList.add("done");
  // Just back from signing in, on a computer: the next thing is to play, so that is put in front of them.
  let went = false;
  try { went = sessionStorage.getItem(KEPT + ".went") === "1"; sessionStorage.removeItem(KEPT + ".went"); } catch { /* as above */ }
  if (!onPhone) {
    show("ready");
    if (went) { $("step-browser").scrollIntoView({ block: "center" }); $("play").focus(); }
  }
} else if (!health.googleSignIn) {
  show("login-none");
} else {
  show("login-refused", refused);
  // A new account needs the code its invite link carries; a server with no code lets anybody make one.
  if (code || !health.codeRequired) show("login-new");
  else show("login-need-link");
  show("play-first");
  if (code) play.searchParams.set("code", code);
}
$("play").href = play.pathname + play.search;

if (installer?.name) $("installer").textContent = `${installer.name}${installer.mb ? `, ${installer.mb} MB` : ""}. It is a big file, so it takes a few minutes.`;
