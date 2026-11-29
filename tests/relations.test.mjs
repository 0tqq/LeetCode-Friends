// Tests for relations.js (strict completeness rules). Run:  node tests/relations.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const rel = createRequire(import.meta.url)("../relations.js");
let pass = 0; const ok = (n) => { pass++; console.log("PASS:", n); };
const cfg = { query: "q", listPath: "data.following.users", totalPath: "data.following.totalNum", userField: "userSlug", pageSize: 2, paged: true };
const people = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ userSlug: "u" + (from + i) }));
// a fake LeetCode with `total` people that serves pages by skip/limit; `cap` simulates "only the most recent N are returned"
const fake = (total, { cap = Infinity, totalOverride } = {}) => async (_q, v) => {
  const all = people(Math.min(total, cap));
  return { data: { following: { totalNum: totalOverride ?? total, users: all.slice(v.skip, v.skip + v.limit) } } };
};

assert.deepEqual((await rel.readList(fake(5), cfg, "me")).sort(), ["u0", "u1", "u2", "u3", "u4"]); ok("multi-page list read in full (5 people, pages of 2)");
assert.deepEqual(await rel.readList(fake(0), cfg, "me"), []); ok("an empty list is a valid, complete list (user follows nobody)");
await assert.rejects(rel.readList(fake(10, { cap: 4 }), cfg, "me"), /complete list \(got 4 of 10\)/); ok("LeetCode truncating to the most recent N is detected and REFUSED (4 of 10)");
await assert.rejects(rel.readList(async () => ({ errors: [{ message: "Cannot query field following" }] }), cfg, "me"), /rejected the request: Cannot query field/); ok("GraphQL errors fail closed and surface LeetCode's message");
await assert.rejects(rel.readList(async () => ({ data: { following: { users: [{ userSlug: "a" }] } } }), cfg, "me"), /no usable total/); ok("a response without a total can't prove completeness -> refused");
await assert.rejects(rel.readList(async () => ({ data: { other: 1 } }), cfg, "me"), /no array at/); ok("unexpected shape -> refused");
await assert.rejects(rel.readList(async () => ({ data: { following: { totalNum: 1, users: [{ userSlug: "bad name!" }] } } }), cfg, "me"), /valid "userSlug"/); ok("invalid usernames -> refused (no silent dropping)");
await assert.rejects(rel.readList(async () => { throw new Error("network"); }, cfg, "me"), /network/); ok("network error propagates");
await assert.rejects(rel.readList(async () => ({ data: { following: { totalNum: 99999, users: [] } } }), cfg, "me"), /not supported/); ok("absurd totals refused");
await assert.rejects(rel.readList(fake(3), { ...cfg, paged: false }, "me"), /complete list/); ok("unpaged request that returns fewer than the total is refused");
assert.deepEqual(await rel.readList(async () => ({ data: { following: { totalNum: 2, users: people(2) } } }), { ...cfg, paged: false }, "me"), ["u0", "u1"]); ok("unpaged request that returns everything is accepted");

// readAll: both lists required; either failing aborts the whole thing
globalThis.chrome = { storage: { local: { get: async () => ({}) } } };
const gql = async (q, v) => q.includes("lcfFollowing") ? { data: { following: { totalNum: 1, users: [{ userSlug: "bob" }] } } } : { data: { followers: { totalNum: 1, users: [{ userSlug: "carol" }] } } };
const all = await rel.readAll(gql, "me");
assert.deepEqual(all, { following: ["bob"], followers: ["carol"], complete: true }); ok("readAll returns both lists marked complete");
await assert.rejects(rel.readAll(async (q) => q.includes("lcfFollowers") ? { errors: [{ message: "boom" }] } : gql(q, {}), "me"), /followers list: LeetCode rejected/); ok("if either list fails, nothing is returned (all-or-nothing)");
console.log(`\n${pass} relations tests passed`);
