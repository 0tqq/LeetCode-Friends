importScripts("config.js");

// Becomes false (until the worker restarts) if the database has no submission_id column yet.
let hasSubmissionIdColumn = true;

// Profile pictures are stored as small embedded images. Anything else (or oversized) is ignored.
const AVATAR_MAX_CHARS = 200000; // ~150 KB of image; the options page produces ~10-40 KB
const AVATAR_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const cleanAvatar = (u) => (typeof u === "string" && u.length <= AVATAR_MAX_CHARS && AVATAR_RE.test(u) ? u : "");

async function getConfig() {
  // V1.4: the picture now lives in storage.local (storage.sync caps each item at ~8 KB). A picture saved by an
  // older version is still in storage.sync, so fall back to it: existing pictures keep working.
  const [stored, local] = await Promise.all([
    chrome.storage.sync.get(["avatarUrl", "supabaseUrl", "supabaseKey", "autoShare", "shareActivity", "shareContest"]),
    chrome.storage.local.get("avatarUrl"),
  ]);
  const rawUrl = (LCF_CONFIG.supabaseUrl || stored.supabaseUrl || "").trim();
  const key = (LCF_CONFIG.supabaseKey || stored.supabaseKey || "").trim();

  if (!rawUrl || !key) throw coded("CONFIG", "Supabase isn't configured. Fill in config.js (or the settings page).");

  let origin;
  try {
    origin = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`).origin;
  } catch (e) {
    throw coded("CONFIG", "The Supabase URL looks invalid.");
  }
  return {
    avatarUrl: cleanAvatar(local.avatarUrl) || cleanAvatar(stored.avatarUrl),
    supabaseUrl: origin,
    supabaseKey: key,
    autoShare: stored.autoShare !== false,
    shareActivity: stored.shareActivity !== false,
    shareContest: stored.shareContest !== false,
  };
}

// An Error that carries a machine-readable `code` back to the page (NOT_SIGNED_IN, NO_HANDLE, AUTH_UNAVAILABLE, ...).
function coded(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

// ---------- V1.8.1: accounts (Supabase Auth, email + password) ----------
// You create an account inside the extension (email, password, username). Every database request is sent with the
// USER's access token; the publishable key is only ever the `apikey` header and is never used as the bearer token.
// There is no code path that falls back to anonymous (anon-role) access: with no signed-in session a request fails
// with NOT_SIGNED_IN, and without a username the database refuses it (NO_HANDLE).
const SESSION_KEY = "lcfSession";
let sessionLock = Promise.resolve();
const withSessionLock = (fn) => {
  const run = sessionLock.then(fn, fn);
  sessionLock = run.catch(() => {});
  return run;
};

const NOT_SIGNED_IN = () => coded("NOT_SIGNED_IN", "Sign in to the extension first: open the 👥 panel and sign in or create an account.");

async function authCall(cfg, path, body) {
  let res;
  try {
    res = await fetch(`${cfg.supabaseUrl}/auth/v1/${path}`, {
      method: "POST",
      headers: { apikey: cfg.supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw coded("AUTH_UNAVAILABLE", "Couldn't reach Supabase to sign in. Your friends' solutions stay hidden until it works.");
  }
  return res;
}

async function saveSession(cfg, j) {
  if (!j || !j.access_token || !j.refresh_token || !j.user || !j.user.id) throw coded("AUTH_UNAVAILABLE", "Unexpected sign-in response from Supabase.");
  const expiresAt = Number(j.expires_at) || Math.floor(Date.now() / 1000) + (Number(j.expires_in) || 3600);
  const sess = { url: cfg.supabaseUrl, access_token: j.access_token, refresh_token: j.refresh_token, expires_at: expiresAt, user_id: j.user.id };
  await chrome.storage.local.set({ [SESSION_KEY]: sess });
  return sess;
}

async function dropSession() {
  await chrome.storage.local.remove(SESSION_KEY);
  clearCaches();
}

// Returns a valid session or throws NOT_SIGNED_IN. Never creates an account or session by itself.
async function ensureSession(cfg, force) {
  let sess = (await chrome.storage.local.get(SESSION_KEY))[SESSION_KEY] || null;
  if (sess && sess.url !== cfg.supabaseUrl) sess = null; // a different Supabase project
  if (!sess) throw NOT_SIGNED_IN();
  const fresh = sess.expires_at - 60 > Date.now() / 1000;
  if (fresh && !force) return sess;

  const res = await authCall(cfg, "token?grant_type=refresh_token", { refresh_token: sess.refresh_token });
  if (res.ok) return saveSession(cfg, await res.json());
  if (res.status >= 500 || res.status === 429) throw coded("AUTH_UNAVAILABLE", `Supabase sign-in is unavailable (${res.status}). Try again shortly.`);
  await dropSession(); // refresh token rejected (signed out elsewhere, account deleted): sign in again
  throw NOT_SIGNED_IN();
}

const accessToken = (cfg, force = false) => withSessionLock(() => ensureSession(cfg, force)).then((s) => s.access_token);

// The ONLY way this file talks to Supabase REST.
async function api(cfg, path, init = {}, retry = true) {
  const token = await accessToken(cfg);
  let res;
  try {
    res = await fetch(`${cfg.supabaseUrl}${path}`, {
      ...init,
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
    });
  } catch (e) {
    throw coded("NETWORK", "Couldn't reach Supabase. Your friends' solutions stay hidden until it works.");
  }
  if (res.status === 401 && retry) {
    await accessToken(cfg, true);
    return api(cfg, path, init, false);
  }
  return res;
}

const rpc = (cfg, name, args) => api(cfg, `/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(args || {}) });

// Turn a failed response into an Error (with a code when the database told us why).
async function httpError(res, what) {
  const text = await res.text();
  if (/no_handle/.test(text)) return coded("NO_HANDLE", "Choose a username first: open the 👥 panel.");
  if (/PGRST202|Could not find the function/.test(text)) return coded("MIGRATION", "The V1.8.1 database migration hasn't been run yet. Run supabase.sql in the Supabase SQL editor.");
  if (res.status === 401 || res.status === 403) return coded("DENIED", `${what}: access denied (${res.status}). Sign in and add friends.`);
  return new Error(`${what} (${res.status}): ${text}`);
}

// ---------- V1.8.1: who am I (the username of the signed-in account) ----------
let idCache = null; // { at, data: { handle, friends, incoming } }
async function whoami(cfg, force = false) {
  if (!force && idCache && Date.now() - idCache.at < 60000) return idCache.data;
  const res = await rpc(cfg, "lcf_whoami");
  if (!res.ok) throw await httpError(res, "Identity check failed");
  const data = await res.json();
  idCache = { at: Date.now(), data };
  return data;
}

async function requireIdentity(cfg) {
  const d = await whoami(cfg);
  if (!d || !d.handle) throw coded("NO_HANDLE", "Choose a username first: open the 👥 panel.");
  return d.handle;
}

// Anything that changes who can see what must drop every cached answer.
function clearCaches() {
  psCache = null;
  contestCache = null;
  presCache = null;
  idCache = null;
}

// Every read below is filtered by the DATABASE (row level security): you only ever receive your own rows and those of
// friends you've accepted in the extension. Nothing is filtered in the browser.
async function fetchSolutions(slug) {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  const path =
    `/rest/v1/solutions` +
    `?slug=eq.${encodeURIComponent(slug)}&select=username,language,code,avatar_url,updated_at&order=updated_at.desc`;
  const res = await api(cfg, path);
  if (!res.ok) throw await httpError(res, "Fetch failed");
  return { solutions: await res.json(), me };
}

// Newest solutions from everyone. Deliberately excludes `code` (loaded on demand by solutionCode).
async function recentSolutions(limit = 40) {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  const path = `/rest/v1/solutions?select=id,slug,username,language,avatar_url,updated_at&order=updated_at.desc,id.desc&limit=${limit}`;
  const res = await api(cfg, path);
  if (!res.ok) throw await httpError(res, "Fetch failed");
  return { items: await res.json(), me };
}

// Direct code request: same row level security. For someone who isn't (or is no longer) your friend the
// database returns no row, and we say so rather than showing an empty solution.
async function solutionCode(slug, username) {
  const cfg = await getConfig();
  await requireIdentity(cfg);
  const path =
    `/rest/v1/solutions?slug=eq.${encodeURIComponent(slug)}` +
    `&username=eq.${encodeURIComponent(username)}&select=code&limit=1`;
  const res = await api(cfg, path);
  if (!res.ok) throw await httpError(res, "Fetch failed");
  const [row] = await res.json();
  if (!row) throw coded("NOT_AVAILABLE", "This solution isn't available to you (it may have been removed, or you're no longer friends).");
  return { code: row.code };
}

async function shareSolutions(rows) {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  const now = new Date().toISOString();
  const build = (includeId) =>
    rows.map((r) => {
      const row = {
        slug: r.slug,
        username: me, // informational only: the database stamps owner and username from your account
        language: r.language || "",
        code: r.code,
        avatar_url: cfg.avatarUrl,
        updated_at: r.updated_at || now,
      };
      if (includeId && r.submissionId) row.submission_id = Number(r.submissionId);
      return row;
    });

  // Duplicate guard: the same LeetCode submission is never stored twice for a problem.
  if (rows.length === 1 && rows[0].submissionId && hasSubmissionIdColumn) {
    const chk = await api(
      cfg,
      `/rest/v1/solutions?slug=eq.${encodeURIComponent(rows[0].slug)}` +
        `&username=eq.${encodeURIComponent(me)}&select=submission_id`
    );
    if (chk.ok) {
      const [existing] = await chk.json();
      if (existing && String(existing.submission_id) === String(rows[0].submissionId)) {
        return { ok: true, duplicate: true, count: 0 };
      }
    } else if (chk.status === 400 && /submission_id/.test(await chk.text())) {
      hasSubmissionIdColumn = false; // database not migrated yet: carry on without it
    }
  }

  const post = (includeId) =>
    api(cfg, `/rest/v1/solutions?on_conflict=slug,username`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(build(includeId)),
    });

  let res = await post(hasSubmissionIdColumn);
  if (!res.ok && hasSubmissionIdColumn && res.status === 400) {
    const text = await res.text();
    if (/submission_id/.test(text)) {
      hasSubmissionIdColumn = false;
      res = await post(false);
    } else {
      throw new Error(`Share failed (400): ${text}`);
    }
  }
  if (!res.ok) throw await httpError(res, "Share failed");
  psCache = null; // the problemset badges must pick up this new solution
  return { ok: true, count: rows.length, legacy: !hasSubmissionIdColumn };
}

// ---------- V1.3: who solved what, for the /problemset/ badges (and, since V1.6, the leaderboard) ----------
// Deliberately light: only slug+username+updated_at per row (never `code` or `avatar_url`), newest solver first.
// Result is kept for 60s so several open tabs / quick navigations share one set of requests.
// `stamps` (username -> [one timestamp per unique problem]) feeds the leaderboard; PS_MAP strips it before replying.
let psCache = null;
async function problemsetMap(force = false) {
  if (!force && psCache && Date.now() - psCache.at < 60000) return psCache.data;
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  const map = {};
  const byUser = {};
  const page = 1000;
  for (let offset = 0; ; offset += page) {
    const path =
      `/rest/v1/solutions?select=slug,username,updated_at` +
      `&order=updated_at.desc,id.desc&limit=${page}&offset=${offset}`;
    const res = await api(cfg, path);
    if (!res.ok) throw await httpError(res, "Fetch failed");
    const rows = await res.json();
    for (const r of rows) {
      const list = map[r.slug] || (map[r.slug] = []);
      if (!list.includes(r.username)) list.push(r.username);
      const mine = byUser[r.username] || (byUser[r.username] = {});
      if (!(r.slug in mine)) mine[r.slug] = Date.parse(r.updated_at) || 0; // unique problems only (paging can repeat rows)
    }
    if (rows.length < page) break;
  }
  const stamps = {};
  for (const [u, per] of Object.entries(byUser)) stamps[u] = Object.values(per);
  const data = { map, me, stamps };
  psCache = { at: Date.now(), data };
  return data;
}

// ---------- V1.6: friend leaderboard ----------
// Overall / weekly numbers are counted from the solutions table (unique problems per friend), reusing the cached
// problemsetMap() read above, so a share or sync (which clears psCache) shows up on the next board refresh.
// Rolling past 7 days window (last 7 * 864e5 ms); days[0..6] buckets oldest-to-newest across the 7-day window.
async function leaderboard(_weekStart, force = false) {
  const { stamps, me } = await problemsetMap(force);
  const DAY = 864e5;
  const now = Date.now();
  const windowStart = now - 7 * DAY;
  const rows = Object.entries(stamps).map(([username, list]) => {
    const days = [0, 0, 0, 0, 0, 0, 0];
    let week = 0;
    let lastAt = 0;
    for (const t of list) {
      if (t > lastAt) lastAt = t;
      if (t >= windowStart && t <= now + 300000) {
        const i = Math.min(6, Math.max(0, Math.floor((t - windowStart) / DAY)));
        days[i]++;
        week++;
      }
    }
    return { username, total: list.length, week, days, lastAt };
  });
  if (me && !rows.some((r) => r.username === me)) {
    rows.push({ username: me, total: 0, week: 0, days: [0, 0, 0, 0, 0, 0, 0], lastAt: 0 });
  }
  return { rows, me };
}

// ---------- V1.6: contest ratings ----------
// Table public.contest_stats, one row per friend, written by that friend's own extension from their own LeetCode
// account. Missing table (supabase.sql not re-run) => { unavailable: true } and we stay quiet for 10 minutes.
let contestMissingAt = 0;
let contestCache = null;
const contestOff = () => contestMissingAt && Date.now() - contestMissingAt < 600000;

async function contestFailure(res) {
  const text = await res.text();
  if (res.status === 404 || /PGRST205|42P01/.test(text)) {
    contestMissingAt = Date.now();
    return { unavailable: true };
  }
  if (/no_handle/.test(text)) throw coded("NO_HANDLE", "Choose a username first.");
  throw new Error(`Contest request failed (${res.status}): ${text}`);
}

async function contestList() {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  if (contestOff()) return { unavailable: true };
  if (contestCache && Date.now() - contestCache.at < 60000) return contestCache.data;
  const res = await api(cfg, `/rest/v1/contest_stats?select=username,rating,attended,global_ranking,top_percentage,updated_at&limit=1000`);
  if (!res.ok) return contestFailure(res);
  const data = { rows: await res.json(), me };
  contestCache = { at: Date.now(), data };
  return data;
}

const finiteOrNull = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

async function contestSave(stat) {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  if (!cfg.shareContest) return { skipped: "off" };
  if (contestOff()) return { unavailable: true };
  const rating = finiteOrNull(stat && stat.rating);
  if (rating === null || rating <= 0) return { skipped: "no-data" }; // never write a made-up or empty rating
  const row = {
    username: me,
    rating,
    attended: finiteOrNull(stat.attended),
    global_ranking: finiteOrNull(stat.globalRanking),
    top_percentage: finiteOrNull(stat.topPercentage),
  };
  const res = await api(cfg, `/rest/v1/contest_stats?on_conflict=username`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([row]),
  });
  if (!res.ok) return contestFailure(res);
  contestCache = null;
  return { ok: true };
}

// Turning "share my contest rating" off removes your row.
async function contestClear() {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  if (contestOff()) return { ok: true };
  const res = await api(cfg, `/rest/v1/contest_stats?username=eq.${encodeURIComponent(me)}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
  if (!res.ok) return contestFailure(res);
  contestCache = null;
  return { ok: true };
}

// One friend's newest embedded profile picture (the content script shrinks and caches it).
async function userAvatar(username) {
  const cfg = await getConfig();
  await requireIdentity(cfg);
  const path =
    `/rest/v1/solutions?username=eq.${encodeURIComponent(username)}` +
    `&avatar_url=like.${encodeURIComponent("data:image*")}&select=avatar_url&order=updated_at.desc&limit=1`;
  const res = await api(cfg, path);
  if (!res.ok) throw await httpError(res, "Fetch failed");
  const [row] = await res.json();
  return { avatar_url: row ? row.avatar_url : "" };
}

// ---------- V1.8.1: account actions ----------
const HANDLE_RE = /^[A-Za-z0-9_.-]{3,30}$/;
const AUTH_MESSAGES = [
  [/invalid login credentials|invalid_credentials/i, "INVALID_LOGIN", "Wrong email or password."],
  [/already registered|already been registered|user_already_exists/i, "EXISTS", "An account with that email already exists. Sign in instead."],
  [/password.*(at least|short|weak)|weak_password/i, "WEAK_PASSWORD", "Choose a longer password (at least 8 characters)."],
  [/email.*(invalid|valid)|validate email/i, "INVALID_EMAIL", "That doesn't look like a valid email address."],
  [/rate limit|over_email_send_rate_limit|too many/i, "RATE_LIMITED", "Too many attempts. Wait a minute and try again."],
  [/email.*not confirmed|email_not_confirmed/i, "CONFIRM_EMAIL", "Supabase still requires email confirmation. In your project: Authentication → Sign In / Providers → Email → turn off “Confirm email”."],
];
async function authFailure(res, fallback) {
  const t = await res.text();
  for (const [re, code, msg] of AUTH_MESSAGES) if (re.test(t)) return coded(code, msg);
  if (res.status >= 500) return coded("AUTH_UNAVAILABLE", `Supabase sign-in is unavailable (${res.status}).`);
  return coded("AUTH_FAILED", `${fallback} (${res.status}).`);
}
const cleanEmail = (e) => {
  const v = String(e || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 254) throw coded("INVALID_EMAIL", "That doesn't look like a valid email address.");
  return v;
};
const cleanPassword = (p) => {
  const v = String(p || "");
  if (v.length < 8) throw coded("WEAK_PASSWORD", "Choose a longer password (at least 8 characters).");
  if (v.length > 72) throw coded("WEAK_PASSWORD", "That password is too long (72 characters at most).");
  return v;
};
const cleanHandle = (h) => {
  const v = String(h || "").trim();
  if (!HANDLE_RE.test(v)) throw coded("INVALID", "Usernames are 3–30 characters: letters, numbers, _ . -");
  return v;
};

// Claims the username for the signed-in account. Permanent: usernames can't be changed afterwards.
async function claimHandle(handle) {
  const cfg = await getConfig();
  const h = cleanHandle(handle);
  const res = await rpc(cfg, "lcf_claim_handle", { p_handle: h });
  if (!res.ok) {
    const t = await res.clone().text(); // clone: httpError() below reads the body again
    if (/handle_taken/.test(t)) throw coded("HANDLE_TAKEN", "That username is already taken.");
    if (/name_reserved/.test(t)) throw coded("NAME_RESERVED", "That name has solutions from an earlier version waiting for its owner. Ask the admin to attach them, or pick another name.");
    if (/already_has_handle/.test(t)) throw coded("HAS_HANDLE", "This account already has a username.");
    if (/account_required/.test(t)) throw coded("NOT_SIGNED_IN", "Create an account or sign in first.");
    if (/invalid_handle/.test(t)) throw coded("INVALID", "Usernames are 3–30 characters: letters, numbers, _ . -");
    throw await httpError(res, "Couldn't save the username");
  }
  clearCaches();
  return status();
}

async function signUp(email, password, handle) {
  const cfg = await getConfig();
  const e = cleanEmail(email), p = cleanPassword(password);
  const h = handle ? cleanHandle(handle) : "";
  const res = await authCall(cfg, "signup", { email: e, password: p });
  if (!res.ok) throw await authFailure(res, "Couldn't create the account");
  const j = await res.json();
  if (!j.access_token) throw coded("CONFIRM_EMAIL", "Supabase still requires email confirmation. In your project: Authentication → Sign In / Providers → Email → turn off “Confirm email”.");
  await withSessionLock(() => saveSession(cfg, j));
  clearCaches();
  if (h) {
    try {
      return await claimHandle(h);
    } catch (err) {
      // The account exists and is signed in; only the username failed. The panel asks for another one.
      err.accountCreated = true;
      throw err;
    }
  }
  return status();
}

async function signIn(email, password) {
  const cfg = await getConfig();
  const res = await authCall(cfg, "token?grant_type=password", { email: cleanEmail(email), password: String(password || "") });
  if (!res.ok) throw await authFailure(res, "Couldn't sign in");
  await withSessionLock(async () => saveSession(cfg, await res.json()));
  clearCaches();
  return status();
}

// Signing out only removes this browser's session; nothing is deleted from the account.
async function signOut() {
  const cfg = await getConfig();
  const sess = (await chrome.storage.local.get(SESSION_KEY))[SESSION_KEY];
  if (sess && sess.access_token) {
    try {
      await fetch(`${cfg.supabaseUrl}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${sess.access_token}` } });
    } catch (e) {
      /* offline: the local session is removed below anyway */
    }
  }
  await dropSession();
  await chrome.storage.local.remove("lastBeatAt");
  return { ok: true };
}

// ---------- V1.8.1: friends (requests inside the extension) ----------
// Friendship is made here, not read from LeetCode: you send a request to a username, and only that person
// (once THEY have an account) can accept it. The database enforces this (friend_* functions in supabase.sql);
// nothing the page sends can create access on its own.
const FRIEND_ERRORS = [
  [/invalid_username/, "INVALID", "That doesn't look like a valid username."],
  [/user_not_found/, "NOT_FOUND", "No one has that username yet. Ask your friend to create an account first."],
  [/no_handle/, "NO_HANDLE", "Choose a username first."],
  [/cannot_add_self/, "INVALID", "You can't add yourself."],
  [/too_many_pending/, "LIMIT", "You have too many waiting requests. Cancel some first."],
  [/rate_limited/, "RATE_LIMITED", "You're sending requests too fast. Try again in a bit."],
  [/no_such_request/, "NO_REQUEST", "That request no longer exists (it may have been cancelled)."],
];
async function friendCall(fn, args, { changes = true } = {}) {
  const cfg = await getConfig();
  await requireIdentity(cfg);
  const res = await rpc(cfg, fn, args);
  if (!res.ok) {
    const t = await res.text();
    for (const [re, code, msg] of FRIEND_ERRORS) if (re.test(t)) throw coded(code, msg);
    throw await httpError(new Response(t, { status: res.status }), "Friends request failed");
  }
  if (changes) clearCaches(); // who may see what just changed: drop every cached answer
  return res.json();
}
const cleanName = (n) => {
  const v = String(n || "").trim();
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(v)) throw coded("INVALID", "That doesn't look like a valid username.");
  return v;
};
const friendList = async () => friendCall("friend_list", {}, { changes: false });
const friendRequest = async (u) => friendCall("friend_request", { p_username: cleanName(u) });
const friendRespond = async (u, accept) => friendCall("friend_respond", { p_username: cleanName(u), p_accept: accept === true });
const friendRemove = async (u) => friendCall("friend_remove", { p_username: cleanName(u) });

// Never throws for "not signed in": the panel needs to know which screen to show.
async function status() {
  const cfg = await getConfig();
  const sess = (await chrome.storage.local.get(SESSION_KEY))[SESSION_KEY];
  if (!sess || sess.url !== cfg.supabaseUrl) return { signedIn: false, handle: null, friends: 0, incoming: 0 };
  try {
    const d = await whoami(cfg, true);
    return { signedIn: true, handle: d.handle || null, friends: Number(d.friends) || 0, incoming: Number(d.incoming) || 0 };
  } catch (e) {
    if (e.code === "NOT_SIGNED_IN") return { signedIn: false, handle: null, friends: 0, incoming: 0 };
    throw e;
  }
}

// ---------- V1.4: push a new profile picture to every solution you've already shared ----------
// One PATCH updates all your rows, so friends see the new (much smaller) picture straight away.
async function setAvatar(avatar) {
  const cfg = await getConfig();
  const clean = cleanAvatar(avatar);
  if (avatar && !clean) throw new Error("That picture is too large or in an unsupported format.");
  const me = await requireIdentity(cfg);
  const res = await api(cfg, `/rest/v1/solutions?username=eq.${encodeURIComponent(me)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal,count=exact" },
    body: JSON.stringify({ avatar_url: clean }),
  });
  if (!res.ok) throw await httpError(res, "Picture update failed");
  const total = Number((res.headers.get("content-range") || "").split("/")[1]);
  return { ok: true, updated: Number.isFinite(total) ? total : 0 };
}

// ---------- V1.5: friend activity (presence) ----------
// One tiny row per friend in public.presence; last_seen is stamped by the DATABASE (trigger), so it never depends
// on anyone's clock. We only write on a real interaction / accepted submission, at most once per ~2 minutes
// across all tabs. Reads are one small request, cached 20s.
const BEAT_MIN_GAP = 100000;
let presenceMissingAt = 0; // table not created yet: stay quiet and retry every 10 min
let presCache = null;
const presenceOff = () => presenceMissingAt && Date.now() - presenceMissingAt < 600000;

async function presenceFailure(res) {
  const text = await res.text();
  if (res.status === 404 || /PGRST205|42P01/.test(text)) {
    presenceMissingAt = Date.now();
    return { unavailable: true };
  }
  if (/no_handle/.test(text)) throw coded("NO_HANDLE", "Choose a username first.");
  throw new Error(`Activity request failed (${res.status}): ${text}`);
}

async function beat(force = false) {
  const cfg = await getConfig();
  if (!cfg.shareActivity) return { skipped: "off" };
  const me = await requireIdentity(cfg);
  if (presenceOff()) return { unavailable: true };
  const last = (await chrome.storage.local.get("lastBeatAt")).lastBeatAt || 0;
  if (!force && Date.now() - last < BEAT_MIN_GAP) return { skipped: "recent" };
  await chrome.storage.local.set({ lastBeatAt: Date.now() }); // claimed first so other tabs don't double-write
  const res = await api(cfg, `/rest/v1/presence?on_conflict=username`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ username: me }]),
  });
  if (!res.ok) {
    await chrome.storage.local.set({ lastBeatAt: 0 });
    return presenceFailure(res);
  }
  presCache = null;
  return { ok: true };
}

async function presenceList() {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  if (presenceOff()) return { unavailable: true };
  if (presCache && Date.now() - presCache.at < 20000) return presCache.data;
  const res = await api(cfg, `/rest/v1/presence?select=username,last_seen&limit=1000`);
  if (!res.ok) return presenceFailure(res);
  const serverNow = Date.parse(res.headers.get("date") || "");
  const data = { rows: await res.json(), now: Number.isFinite(serverNow) ? serverNow : 0, me };
  presCache = { at: Date.now(), data };
  return data;
}

// Turning "share my activity" off removes your row, so you stop appearing as active.
async function presenceClear() {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  if (presenceOff()) return { ok: true };
  const res = await api(cfg, `/rest/v1/presence?username=eq.${encodeURIComponent(me)}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
  if (!res.ok) return presenceFailure(res);
  presCache = null;
  return { ok: true };
}

async function mySlugs() {
  const cfg = await getConfig();
  const me = await requireIdentity(cfg);
  const out = [];
  const page = 1000;
  for (let offset = 0; ; offset += page) {
    const path =
      `/rest/v1/solutions?username=eq.${encodeURIComponent(me)}` +
      `&select=slug&order=slug&limit=${page}&offset=${offset}`;
    const res = await api(cfg, path);
    if (!res.ok) throw await httpError(res, "Fetch failed");
    const rows = await res.json();
    out.push(...rows.map((r) => r.slug));
    if (rows.length < page) break;
  }
  return { slugs: out };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const task =
    msg.type === "FETCH" ? fetchSolutions(msg.slug)
    : msg.type === "RECENT" ? recentSolutions()
    : msg.type === "CODE" ? solutionCode(msg.slug, msg.username)
    : msg.type === "SHARE" ? shareSolutions([{ slug: msg.slug, language: msg.language, code: msg.code, submissionId: msg.submissionId }])
    : msg.type === "SHARE_MANY" ? shareSolutions(msg.rows)
    : msg.type === "MINE" ? mySlugs()
    : msg.type === "PS_MAP" ? problemsetMap(!!msg.force).then((d) => ({ map: d.map, me: d.me }))
    : msg.type === "BOARD" ? leaderboard(msg.weekStart, !!msg.force)
    : msg.type === "CONTEST" ? contestList()
    : msg.type === "CONTEST_SAVE" ? contestSave(msg.stat)
    : msg.type === "CONTEST_CLEAR" ? contestClear()
    : msg.type === "AVATAR" ? userAvatar(msg.username)
    : msg.type === "AVATAR_SET" ? setAvatar(msg.avatar)
    : msg.type === "BEAT" ? beat(!!msg.force)
    : msg.type === "PRESENCE" ? presenceList()
    : msg.type === "PRESENCE_CLEAR" ? presenceClear()
    : msg.type === "CONFIG" ? getConfig().then((c) => ({ avatarUrl: c.avatarUrl, autoShare: c.autoShare, shareContest: c.shareContest }))
    : msg.type === "STATUS" ? status()
    : msg.type === "AUTH_SIGNUP" ? signUp(msg.email, msg.password, msg.handle)
    : msg.type === "AUTH_SIGNIN" ? signIn(msg.email, msg.password)
    : msg.type === "AUTH_SIGNOUT" ? signOut()
    : msg.type === "CLAIM_HANDLE" ? claimHandle(msg.handle)
    : msg.type === "FRIENDS" ? friendList()
    : msg.type === "FRIEND_REQUEST" ? friendRequest(msg.username)
    : msg.type === "FRIEND_RESPOND" ? friendRespond(msg.username, msg.accept)
    : msg.type === "FRIEND_REMOVE" ? friendRemove(msg.username)
    : null;
  if (!task) return false;
  task.then(sendResponse).catch((e) => sendResponse({ error: e.message, code: e.code || "ERROR", accountCreated: !!e.accountCreated }));
  return true;
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());