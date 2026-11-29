// Unit tests for the verify-identity core. Run:  node tests/edge_function.test.mjs
import assert from "node:assert/strict";
import { handle } from "../supabase/functions/verify-identity/core.ts";

const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "SERVICE" };
let pass = 0;
const ok = (name) => { pass++; console.log("PASS:", name); };

function world({ challenge, rpcStatus = 200, lc, lcStatus = 200, lcThrows = false, bindStatus = 200 }) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u.endsWith("/rpc/lcf_my_challenge")) {
      if (rpcStatus !== 200) return new Response(rpcStatus === 429 ? "too_many_attempts" : "x", { status: rpcStatus });
      return new Response(JSON.stringify(challenge ?? null), { status: 200 });
    }
    if (u === "https://leetcode.com/graphql") {
      if (lcThrows) throw new Error("network");
      return new Response(JSON.stringify({ data: { matchedUser: lc ?? null } }), { status: lcStatus });
    }
    if (u.endsWith("/rpc/lcf_bind_identity")) return new Response("{}", { status: bindStatus });
    throw new Error("unexpected " + u);
  };
  return { fetchFn, calls, bound: () => calls.find((c) => c.url.endsWith("lcf_bind_identity")) };
}
const req = (headers = { authorization: "Bearer user-jwt" }, body = "{}") =>
  new Request("https://f/verify-identity", { method: "POST", headers, body });
const CH = { user_id: "11111111-1111-1111-1111-111111111111", lc_username: "Alice", nonce: "lcf-abc123" };

{ const w = world({}); const r = await handle(req({}), env, w.fetchFn);
  assert.equal(r.status, 401); assert.equal(w.calls.length, 0); ok("no bearer token -> 401, nothing called"); }
{ const w = world({ challenge: null }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 409); assert.ok(!w.bound()); ok("no active challenge -> 409, no bind"); }
{ const w = world({ rpcStatus: 401 }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 401); ok("invalid user token -> 401"); }
{ const w = world({ rpcStatus: 429 }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 429); ok("attempt limit surfaces as 429"); }
{ const w = world({ challenge: CH, lcThrows: true }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 502); assert.ok(!w.bound()); ok("LeetCode unreachable -> 502 and NO bind (fail closed)"); }
{ const w = world({ challenge: CH, lcStatus: 403 }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 502); assert.ok(!w.bound()); ok("LeetCode blocks the request (403) -> 502 and NO bind"); }
{ const w = world({ challenge: CH, lc: null }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 404); assert.ok(!w.bound()); ok("unknown LeetCode user -> 404"); }
{ const w = world({ challenge: CH, lc: { username: "Alice", profile: { aboutMe: "hello there" } } }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 422); assert.ok(!w.bound()); ok("code not in the profile -> 422, no bind"); }
{ const w = world({ challenge: CH, lc: { username: "Alice", profile: { aboutMe: null } } }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 422); assert.ok(!w.bound()); ok("empty profile text -> 422, no bind"); }
{ const w = world({ challenge: CH, lc: { username: "SomebodyElse", profile: { aboutMe: "lcf-abc123" } } }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 422); assert.ok(!w.bound()); ok("profile returned for a different username -> 422"); }
{ const w = world({ challenge: CH, lc: { username: "alice", profile: { aboutMe: "my bio  lcf-abc123  thanks" } } });
  const r = await handle(req({ authorization: "Bearer user-jwt", "content-type": "application/json" }, JSON.stringify({ user_id: "99999999-9999-9999-9999-999999999999", lc_username: "bob", nonce: "x" })), env, w.fetchFn);
  assert.equal(r.status, 200);
  const b = w.bound(); const body = JSON.parse(b.init.body);
  assert.equal(body.p_user, CH.user_id, "user id comes from the user's session, not from the request body");
  assert.equal(body.p_lc, "alice"); assert.equal(body.p_nonce, "lcf-abc123");
  assert.equal(b.init.headers.apikey, "SERVICE"); assert.equal(b.init.headers.Authorization, "Bearer SERVICE");
  ok("valid code -> bind with ids from the session (request-body spoofing ignored); service key used server-side only"); }
{ const w = world({ challenge: CH, lc: { username: "Alice", profile: { aboutMe: "lcf-abc123" } }, bindStatus: 409 }); const r = await handle(req(), env, w.fetchFn);
  assert.equal(r.status, 409); ok("database refuses the bind -> 409"); }
{ const w = world({ challenge: CH, lc: { username: "Alice", profile: { aboutMe: "lcf-abc123" } } });
  await handle(req(), env, w.fetchFn);
  const mine = w.calls[0]; assert.equal(mine.init.headers.Authorization, "Bearer user-jwt"); assert.equal(mine.init.headers.apikey, "anon");
  ok("challenge lookup runs with the USER's token and the anon key (never the service key)"); }
{ const r = await handle(new Request("https://f", { method: "GET" }), env, async () => { throw new Error("no"); });
  assert.equal(r.status, 405); ok("GET -> 405"); }
console.log(`\n${pass} edge-function tests passed`);
