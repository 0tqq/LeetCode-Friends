// Unit tests for background.js against a fake Supabase. Run:  node tests/background.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEY = "sb_publishable_TESTKEY";
let pass = 0;
const ok = (n) => { pass++; console.log("PASS:", n); };

function boot(opts = {}) {
  const st = {
    identity: opts.identity ?? null, rows: opts.rows ?? [], signups: 0, refreshes: 0, logins: 0, calls: [],
    signupStatus: 200, signupBody: null, loginStatus: 200, loginBody: "Invalid login credentials", refreshStatus: 200, restUnauthorized: 0, networkDown: false,
    validTokens: new Set(), friends: 1, relCalls: [], claimError: null, claimed: [], confirmEmail: false, loggedOut: 0,
  };
  const store = { sync: {}, local: {} };
  const area = (o) => ({
    get: async (k) => { if (typeof k === "string") return k in o ? { [k]: o[k] } : {}; const out = {}; for (const x of (Array.isArray(k) ? k : Object.keys(k || {}))) if (x in o) out[x] = o[x]; return out; },
    set: async (v) => Object.assign(o, v), remove: async (k) => { for (const x of [].concat(k)) delete o[x]; },
  });
  let handler;
  const fetch = async (url, init = {}) => {
    const u = new URL(url); const h = init.headers || {};
    st.calls.push({ path: u.pathname + u.search, method: init.method || "GET", headers: h, body: init.body });
    if (st.networkDown) throw new Error("offline");
    const J = (status, body) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
    if (u.pathname === "/auth/v1/signup") {
      const b = JSON.parse(init.body); st.signupSent = b;
      if (st.signupStatus !== 200) return J(st.signupStatus, st.signupBody || "error");
      st.signups++;
      if (st.confirmEmail) return J(200, { user: { id: "user-new" } });
      const t = "tok-" + st.signups; st.validTokens.add(t);
      return J(200, { access_token: t, refresh_token: "ref-" + st.signups, expires_in: 3600, user: { id: "user-" + st.signups } });
    }
    if (u.pathname === "/auth/v1/logout") { st.loggedOut++; return J(204, ""); }
    if (u.pathname === "/auth/v1/token" && u.searchParams.get("grant_type") === "password") {
      if (st.loginStatus !== 200) return J(st.loginStatus, st.loginBody);
      st.logins++; const t = "tok-l" + st.logins; st.validTokens.add(t);
      return J(200, { access_token: t, refresh_token: "ref-l" + st.logins, expires_in: 3600, user: { id: "user-1" } });
    }
    if (u.pathname === "/auth/v1/token") {
      if (st.refreshStatus !== 200) return J(st.refreshStatus, "invalid refresh token");
      st.refreshes++; const t = "tok-r" + st.refreshes; st.validTokens.add(t);
      return J(200, { access_token: t, refresh_token: "ref-r" + st.refreshes, expires_in: 3600, user: { id: "user-1" } });
    }
    const bearer = (h.Authorization || "").replace("Bearer ", "");
    if (!st.validTokens.has(bearer) || st.restUnauthorized > 0) { if (st.restUnauthorized > 0) st.restUnauthorized--; return J(401, { message: "JWT" }); }
    if (u.pathname === "/rest/v1/rpc/lcf_whoami") return J(200, st.identity ? { handle: st.identity, friends: st.friends, incoming: 2 } : { handle: null });
    if (u.pathname === "/rest/v1/rpc/lcf_claim_handle") {
      if (st.claimError) return J(400, { message: st.claimError });
      st.identity = JSON.parse(init.body).p_handle; st.claimed.push(st.identity); return J(200, { handle: st.identity });
    }
    if (/^\/rest\/v1\/rpc\/friend_/.test(u.pathname)) {
      const fn = u.pathname.split("/").pop(); st.relCalls.push({ fn, args: JSON.parse(init.body) });
      if (st.friendError) return J(400, { message: st.friendError });
      if (fn === "friend_list") return J(200, { friends: [{ username: "bob" }], incoming: [], outgoing: [] });
      return J(200, { status: "requested", removed: 1 });
    }
    if (u.pathname === "/rest/v1/solutions") return J(200, st.rows);
    return J(404, "nope");
  };
  const ctx = {
    console, URL, Date, Math, JSON, Promise, Response, setTimeout, clearTimeout, encodeURIComponent, fetch, Number, String, Array, Object, Error, RegExp, Set,
    importScripts: () => vm.runInContext(fs.readFileSync(path.join(root, "config.js"), "utf8").replace("const LCF_CONFIG", "var LCF_CONFIG"), ctx),
    chrome: {
      storage: { sync: area(store.sync), local: area(store.local) },
      runtime: { onMessage: { addListener: (f) => (handler = f) }, openOptionsPage() {} },
      action: { onClicked: { addListener() {} } },
    },
  };
  vm.createContext(ctx);
  // point the extension at a fake project + our test key
  const cfgSrc = fs.readFileSync(path.join(root, "config.js"), "utf8");
  assert.match(cfgSrc, /supabaseUrl/);
  ctx.importScripts = () => vm.runInContext(`var LCF_CONFIG = { supabaseUrl: "https://proj.supabase.co", supabaseKey: "${KEY}" };`, ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "background.js"), "utf8"), ctx);
  if (opts.signedIn !== false) { store.local.lcfSession = { url: "https://proj.supabase.co", access_token: "tok-pre", refresh_token: "ref-pre", expires_at: Math.floor(Date.now() / 1000) + 3000, user_id: "user-1" }; st.validTokens.add("tok-pre"); }
  const send = (msg) => new Promise((res) => { handler(msg, {}, res); });
  return { st, store, send, ctx };
}
const restCalls = (st) => st.calls.filter((c) => c.path.startsWith("/rest/"));

// 1 ---------------------------------------------------------------------------------------------------------
{ const { st, send } = boot({ identity: "alice", rows: [{ username: "alice", code: "x" }] });
  const r = await send({ type: "FETCH", slug: "two-sum" });
  assert.equal(r.me, "alice"); assert.equal(r.solutions.length, 1); assert.equal(st.signups, 0, "never creates accounts on its own");
  for (const c of restCalls(st)) {
    assert.equal(c.headers.apikey, KEY, "apikey header is the publishable key");
    assert.notEqual(c.headers.Authorization, `Bearer ${KEY}`, "the publishable key is never used as the bearer token");
    assert.match(c.headers.Authorization, /^Bearer tok-/);
  }
  ok("every REST call carries the signed-in user's token, never the publishable key as bearer"); }

// 2 ---------------------------------------------------------------------------------------------------------
const ALL = [{ type: "FETCH", slug: "a" }, { type: "RECENT" }, { type: "CODE", slug: "a", username: "bob" }, { type: "PS_MAP" }, { type: "BOARD" }, { type: "CONTEST" }, { type: "PRESENCE" }, { type: "MINE" }, { type: "AVATAR", username: "bob" }, { type: "SHARE", slug: "a", code: "c" }, { type: "BEAT", force: true }, { type: "FRIENDS" }, { type: "FRIEND_REQUEST", username: "bob" }];
{ const { st, send } = boot({ signedIn: false });
  for (const msg of ALL) assert.equal((await send(msg)).code, "NOT_SIGNED_IN", msg.type);
  assert.equal(st.calls.length, 0, "not even a network request was attempted");
  ok("signed out: every retrieval/write/friend path stops with NOT_SIGNED_IN and sends nothing (no anonymous fallback)"); }
{ const { st, send } = boot({ identity: null });
  for (const msg of ALL) assert.equal((await send(msg)).code, "NO_HANDLE", msg.type);
  assert.ok(!st.calls.some((c) => /\/rest\/v1\/(solutions|presence|contest_stats)/.test(c.path)), "no data table was touched");
  ok("signed in but without a username: every path stops with NO_HANDLE before touching any data table"); }

// 3 ---------------------------------------------------------------------------------------------------------
{ const { send } = boot({ identity: "alice", rows: [] });
  const r = await send({ type: "CODE", slug: "two-sum", username: "bob" });
  assert.equal(r.code, "NOT_AVAILABLE");
  ok("direct code request for a non-friend (database returns no row) -> clear error, not an empty solution"); }

// 4 sign up / sign in / out ---------------------------------------------------------------------------------------
{ const { st, send, store } = boot({ signedIn: false });
  const r = await send({ type: "AUTH_SIGNUP", email: "a@b.co", password: "longenough1", handle: "alice_lc" });
  assert.equal(r.signedIn, true); assert.equal(r.handle, "alice_lc");
  assert.deepEqual(JSON.parse(JSON.stringify(st.signupSent)), { email: "a@b.co", password: "longenough1" }, "the signup request carries no 'anonymous' data");
  assert.deepEqual(st.claimed, ["alice_lc"]); assert.match(store.local.lcfSession.access_token, /^tok-/);
  ok("sign up creates the account, stores the session and claims the username"); }
{ const { st, send } = boot({ signedIn: false });
  for (const [m, code] of [[{ email: "nope", password: "longenough1", handle: "alice" }, "INVALID_EMAIL"], [{ email: "a@b.co", password: "short", handle: "alice" }, "WEAK_PASSWORD"], [{ email: "a@b.co", password: "longenough1", handle: "a" }, "INVALID"], [{ email: "a@b.co", password: "longenough1", handle: "bad name" }, "INVALID"]]) {
    assert.equal((await send({ type: "AUTH_SIGNUP", ...m })).code, code);
  }
  assert.equal(st.calls.length, 0); ok("bad email / short password / bad username are rejected before anything is sent"); }
{ const { st, send } = boot({ signedIn: false });
  st.confirmEmail = true;
  const r = await send({ type: "AUTH_SIGNUP", email: "a@b.co", password: "longenough1", handle: "alice" });
  assert.equal(r.code, "CONFIRM_EMAIL"); assert.match(r.error, /Confirm email/); assert.equal(restCalls(st).length, 0);
  ok("Supabase still requiring email confirmation -> actionable message, no session"); }
{ const { st, send } = boot({ signedIn: false });
  st.signupStatus = 422; st.signupBody = "User already registered";
  assert.equal((await send({ type: "AUTH_SIGNUP", email: "a@b.co", password: "longenough1", handle: "alice" })).code, "EXISTS");
  st.signupBody = "Password should be at least 6 characters"; assert.equal((await send({ type: "AUTH_SIGNUP", email: "a@b.co", password: "longenough1", handle: "alice" })).code, "WEAK_PASSWORD");
  ok("signup failures map to clear messages"); }
{ const { st, send } = boot({ signedIn: false });
  st.claimError = "handle_taken";
  const r = await send({ type: "AUTH_SIGNUP", email: "a@b.co", password: "longenough1", handle: "alice" });
  assert.equal(r.code, "HANDLE_TAKEN"); assert.equal(r.accountCreated, true);
  let s = await send({ type: "STATUS" }); assert.equal(s.signedIn, true); assert.equal(s.handle, null);
  st.claimError = null; s = await send({ type: "CLAIM_HANDLE", handle: "alice2" }); assert.equal(s.handle, "alice2");
  const map = { name_reserved: "NAME_RESERVED", already_has_handle: "HAS_HANDLE", account_required: "NOT_SIGNED_IN", invalid_handle: "INVALID" };
  for (const [e, c] of Object.entries(map)) { st.claimError = e; assert.equal((await send({ type: "CLAIM_HANDLE", handle: "alice3" })).code, c, e); }
  ok("username already taken: account stays signed in, the panel can ask for another name"); }
{ const { st, send, store } = boot({ signedIn: false, identity: "alice" });
  st.loginStatus = 400;
  let r = await send({ type: "AUTH_SIGNIN", email: "a@b.co", password: "wrong" });
  assert.equal(r.code, "INVALID_LOGIN"); assert.ok(!store.local.lcfSession);
  assert.equal((await send({ type: "FETCH", slug: "a" })).code, "NOT_SIGNED_IN");
  st.loginStatus = 200; r = await send({ type: "AUTH_SIGNIN", email: "a@b.co", password: "right-password" });
  assert.equal(r.handle, "alice"); assert.equal(st.logins, 1); assert.equal((await send({ type: "FETCH", slug: "a" })).me, "alice");
  ok("sign in: wrong password gives no session; right password signs in"); }
{ const { st, send } = boot({ signedIn: false });
  st.loginStatus = 400; st.loginBody = "Email not confirmed"; assert.equal((await send({ type: "AUTH_SIGNIN", email: "a@b.co", password: "x" })).code, "CONFIRM_EMAIL");
  st.networkDown = true; assert.equal((await send({ type: "AUTH_SIGNIN", email: "a@b.co", password: "x" })).code, "AUTH_UNAVAILABLE");
  ok("sign in: unconfirmed email and offline are reported clearly"); }
{ const { st, send, store } = boot({ identity: "alice", rows: [] });
  await send({ type: "BEAT", force: true });
  const r = await send({ type: "AUTH_SIGNOUT" });
  assert.equal(r.ok, true); assert.equal(st.loggedOut, 1); assert.ok(!store.local.lcfSession); assert.ok(!("lastBeatAt" in store.local));
  const n = st.calls.length;
  assert.equal((await send({ type: "FETCH", slug: "a" })).code, "NOT_SIGNED_IN"); assert.equal(st.calls.length, n, "nothing sent after sign-out");
  const s = await send({ type: "STATUS" }); assert.equal(s.signedIn, false);
  ok("sign out removes the session; afterwards every request is refused locally"); }
{ const { send } = boot({ signedIn: false });
  assert.equal(JSON.stringify(await send({ type: "STATUS" })), JSON.stringify({ signedIn: false, handle: null, friends: 0, incoming: 0 }));
  ok("status when signed out reports signedIn:false (no error)"); }

// 5 failures never downgrade ------------------------------------------------------------------------------------
{ const { st, send } = boot({ identity: "alice" });
  st.networkDown = true;
  const r = await send({ type: "RECENT" });
  assert.ok(r.error); assert.ok(!st.calls.some((c) => c.headers.Authorization === `Bearer ${KEY}`));
  ok("offline -> error; nothing is ever sent with the publishable key as bearer"); }
{ const { st, send, store } = boot({ identity: "alice", rows: [] });
  store.local.lcfSession.expires_at = Math.floor(Date.now() / 1000) + 5;         // about to expire
  await send({ type: "FETCH", slug: "b" });
  assert.equal(st.refreshes, 1); assert.equal(st.signups, 0);
  ok("near-expiry session is refreshed with the refresh token");
  st.refreshStatus = 400; store.local.lcfSession.expires_at = 1;
  const r = await send({ type: "FETCH", slug: "c" });
  assert.equal(r.code, "NOT_SIGNED_IN"); assert.ok(!store.local.lcfSession); assert.equal(st.signups, 0);
  ok("refresh token rejected -> signed out (must sign in again); no account or anonymous session is created"); }
{ const { st, send, store } = boot({ identity: "alice" });
  store.local.lcfSession.expires_at = 1; st.refreshStatus = 503;
  const r = await send({ type: "FETCH", slug: "b" });
  assert.equal(r.code, "AUTH_UNAVAILABLE"); assert.ok(store.local.lcfSession, "a temporary outage keeps the session");
  ok("temporary auth outage keeps the session and fails the request"); }
{ const { st, send, store } = boot({ identity: "alice" });
  store.local.lcfSession.url = "https://other.supabase.co";
  assert.equal((await send({ type: "FETCH", slug: "a" })).code, "NOT_SIGNED_IN");
  ok("a session from a different Supabase project is not used"); }

// 6 ---------------------------------------------------------------------------------------------------------
{ const { st, send, store } = boot({ identity: "alice" });
  store.local.lcfSession.expires_at = 1;
  await Promise.all([1, 2, 3, 4, 5].map((i) => send({ type: "FETCH", slug: "s" + i })));
  assert.equal(st.refreshes, 1); ok("five parallel requests share one token refresh (single flight)"); }
{ const { st, send } = boot({ identity: "alice" });
  st.restUnauthorized = 99;
  const r = await send({ type: "FETCH", slug: "b" });
  assert.ok(r.error); assert.ok(!st.calls.some((c) => c.headers.Authorization === `Bearer ${KEY}`));
  ok("persistent 401 -> error after one retry, never downgraded to anon access"); }

// 7 friends -----------------------------------------------------------------------------------------------------
{ const { st, send } = boot({ identity: "alice" });
  let r = await send({ type: "FRIEND_REQUEST", username: "bob" });
  assert.equal(r.status, "requested"); assert.deepEqual(st.relCalls.at(-1), { fn: "friend_request", args: { p_username: "bob" } });
  r = await send({ type: "FRIEND_RESPOND", username: "carol", accept: true });
  assert.deepEqual(st.relCalls.at(-1), { fn: "friend_respond", args: { p_username: "carol", p_accept: true } });
  r = await send({ type: "FRIEND_RESPOND", username: "carol", accept: "yes" });
  assert.equal(st.relCalls.at(-1).args.p_accept, false, "only a real boolean true accepts");
  r = await send({ type: "FRIEND_REMOVE", username: "bob" });
  assert.equal(st.relCalls.at(-1).fn, "friend_remove");
  r = await send({ type: "FRIENDS" }); assert.equal(r.friends[0].username, "bob");
  r = await send({ type: "STATUS" }); assert.equal(JSON.stringify(r), JSON.stringify({ signedIn: true, handle: "alice", friends: 1, incoming: 2 }));
  ok("friend request / accept / decline / remove / list go through the database functions with the user's token"); }
{ const { st, send } = boot({ identity: "alice" });
  for (const bad of ["", "bad name!", "x".repeat(41), "a/b", null]) {
    const r = await send({ type: "FRIEND_REQUEST", username: bad }); assert.equal(r.code, "INVALID", String(bad));
  }
  assert.equal(st.relCalls.length, 0); ok("invalid usernames never reach the database"); }
{ const { st, send } = boot({ identity: "alice" });
  const map = { invalid_username: "INVALID", cannot_add_self: "INVALID", user_not_found: "NOT_FOUND", too_many_pending: "LIMIT", rate_limited: "RATE_LIMITED", no_such_request: "NO_REQUEST" };
  for (const [e, code] of Object.entries(map)) { st.friendError = e; const r = await send({ type: "FRIEND_REQUEST", username: "bob" }); assert.equal(r.code, code, e); }
  ok("database refusals map to clear messages"); }
{ const { st, send } = boot({ identity: "alice", rows: [{ slug: "a", username: "bob", updated_at: "2026-01-01" }] });
  await send({ type: "PS_MAP" }); const n = () => st.calls.filter((c) => c.path.startsWith("/rest/v1/solutions")).length;
  const before = n(); await send({ type: "PS_MAP" }); assert.equal(n(), before, "cached");
  await send({ type: "FRIENDS" }); await send({ type: "PS_MAP" }); assert.equal(n(), before, "listing friends keeps the cache");
  await send({ type: "FRIEND_REMOVE", username: "bob" }); await send({ type: "PS_MAP" }); assert.ok(n() > before);
  ok("changing friendships drops the cached solved-by map (a removal takes effect immediately)"); }
{ const { st, send, store } = boot({ identity: "alice", rows: [{ slug: "a", username: "bob", updated_at: "2026-01-01" }] });
  await send({ type: "PS_MAP" }); await send({ type: "AUTH_SIGNOUT" });
  st.loginStatus = 200; await send({ type: "AUTH_SIGNIN", email: "a@b.co", password: "right-password" });
  const n = () => st.calls.filter((c) => c.path.startsWith("/rest/v1/solutions")).length; const before = n();
  await send({ type: "PS_MAP" }); assert.ok(n() > before, "after a sign-out and sign-in the cache is not reused");
  ok("sign-out clears cached data, so the next account never sees the previous one's cache"); }

// 8 sharing ---------------------------------------------------------------------------------------------------
{ const { st, send } = boot({ identity: "Alice_LC" });
  const r = await send({ type: "SHARE", slug: "two-sum", language: "py", code: "print(1)", submissionId: "12" });
  assert.equal(r.ok, true);
  const post = st.calls.find((c) => c.method === "POST" && c.path.startsWith("/rest/v1/solutions"));
  assert.equal(JSON.parse(post.body)[0].username, "Alice_LC"); assert.match(post.headers.Authorization, /^Bearer tok-/);
  ok("sharing uses the account's username and the user's token"); }
console.log(`\n${pass} background tests passed`);
