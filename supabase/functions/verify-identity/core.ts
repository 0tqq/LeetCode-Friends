// Pure request handler for the verify-identity Edge Function. No Deno APIs here, so it is unit-tested under Node.
//
// What it proves: "the person holding this Supabase session controls the LeetCode account <name>".
//   1. The extension first called the RPC lcf_new_challenge(name) with the user's own token -> a random code was stored
//      for that user id + name, and the user pasted the code into their LeetCode profile (About me / Summary).
//   2. This function reads the code back from the user's session (RPC lcf_my_challenge, user's token, so the user id
//      can't be forged), fetches the PUBLIC LeetCode profile itself, and only if the code is there calls the
//      service-role-only RPC lcf_bind_identity. The browser never gets to say "trust me".
// The service-role key exists only in this function's environment.

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const PROFILE_QUERY = "query lcfProfile($username: String!) { matchedUser(username: $username) { username profile { aboutMe } } }";

export async function fetchLeetCodeProfile(
  fetchFn: typeof fetch,
  username: string
): Promise<{ username: string; aboutMe: string } | null> {
  const res = await fetchFn("https://leetcode.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Referer: "https://leetcode.com", "User-Agent": "Mozilla/5.0 (LeetCodeFriends verifier)" },
    body: JSON.stringify({ query: PROFILE_QUERY, variables: { username } }),
  });
  if (!res.ok) throw new Error(`leetcode_${res.status}`);
  const j = await res.json();
  const u = j && j.data && j.data.matchedUser;
  if (!u || typeof u.username !== "string") return null; // no such LeetCode user
  return { username: u.username, aboutMe: String((u.profile && u.profile.aboutMe) || "") };
}

export async function handle(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return json(401, { error: "not_authenticated" });

  // 1) Who is calling, and which code did they get? (runs AS the user, so auth.uid() is their real id)
  const mine = await fetchFn(`${env.SUPABASE_URL}/rest/v1/rpc/lcf_my_challenge`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: auth, "Content-Type": "application/json" },
    body: "{}",
  });
  if (mine.status === 401 || mine.status === 403) return json(401, { error: "not_authenticated" });
  if (!mine.ok) {
    const t = await mine.text();
    return json(/too_many_attempts/.test(t) ? 429 : 502, { error: /too_many_attempts/.test(t) ? "too_many_attempts" : "challenge_lookup_failed" });
  }
  const ch = await mine.json();
  if (!ch || !ch.user_id || !ch.nonce || !ch.lc_username) return json(409, { error: "no_active_challenge" });

  // 2) Read the public profile from LeetCode (server side)
  let profile;
  try {
    profile = await fetchLeetCodeProfile(fetchFn, ch.lc_username);
  } catch (e) {
    return json(502, { error: "leetcode_unreachable" }); // fail closed: never verify on an error
  }
  if (!profile) return json(404, { error: "leetcode_user_not_found" });
  if (profile.username.toLowerCase() !== String(ch.lc_username).toLowerCase()) return json(422, { error: "username_mismatch" });
  if (!profile.aboutMe.includes(ch.nonce)) return json(422, { error: "code_not_found_in_profile" });

  // 3) Bind (service role, server side only)
  const bind = await fetchFn(`${env.SUPABASE_URL}/rest/v1/rpc/lcf_bind_identity`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_user: ch.user_id, p_lc: profile.username, p_nonce: ch.nonce }),
  });
  if (!bind.ok) return json(409, { error: "bind_failed" });
  return json(200, { ok: true, lc_username: profile.username });
}
