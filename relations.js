// Reads the logged-in user's LeetCode Following and Followers lists (content script, same-origin as leetcode.com).
//
// IMPORTANT: LeetCode has no documented API for this. The default requests below are a best guess at the public GraphQL
// `following(userSlug)` / `followers(userSlug)` queries and are UNVERIFIED. This file is deliberately strict:
//   * a list is accepted only when LeetCode reports how many entries exist AND we collected every one of them
//     (LeetCode may return only the most recent entries, so "the page was short" is NOT treated as proof);
//   * any error, odd shape or shortfall throws, and the caller then changes NOTHING (access stays denied);
//   * the exact request can be replaced from the extension's settings page ("Advanced: LeetCode friend-list request")
//     without editing code, so a correct request copied from your browser's Network tab can be dropped in.
//
// Config shape (JSON), one entry each for "following" and "followers":
//   { "query": "<GraphQL text using $userSlug, and optionally $skip/$limit>",
//     "listPath": "data.following.users",      // where the array of people is
//     "totalPath": "data.following.totalNum",  // where the total count is (REQUIRED for completeness)
//     "userField": "userSlug",                 // field of each person that holds the LeetCode username
//     "pageSize": 100, "paged": true }         // paged: send $skip/$limit and keep fetching until total is reached
(() => {
  const DEFAULTS = {
    following: {
      query:
        "query lcfFollowing($userSlug: String!, $skip: Int!, $limit: Int!) { following(userSlug: $userSlug, skip: $skip, limit: $limit) { totalNum users { userSlug } } }",
      listPath: "data.following.users",
      totalPath: "data.following.totalNum",
      userField: "userSlug",
      pageSize: 100,
      paged: true,
    },
    followers: {
      query:
        "query lcfFollowers($userSlug: String!, $skip: Int!, $limit: Int!) { followers(userSlug: $userSlug, skip: $skip, limit: $limit) { totalNum users { userSlug } } }",
      listPath: "data.followers.users",
      totalPath: "data.followers.totalNum",
      userField: "userSlug",
      pageSize: 100,
      paged: true,
    },
  };
  const NAME_RE = /^[A-Za-z0-9_.-]{1,40}$/;
  const MAX_PEOPLE = 5000;
  const MAX_PAGES = 60;

  const at = (obj, path) => String(path || "").split(".").filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), obj);

  // Validate one list request's response. Returns { names, total } or throws.
  function parsePage(resp, cfg) {
    const list = at(resp, cfg.listPath);
    if (!Array.isArray(list)) throw new Error(`unexpected response shape (no array at ${cfg.listPath})`);
    const total = Number(at(resp, cfg.totalPath));
    if (!Number.isFinite(total) || total < 0) throw new Error(`the response has no usable total at ${cfg.totalPath}`);
    const names = [];
    for (const p of list) {
      const n = p && typeof p === "object" ? p[cfg.userField] : null;
      if (typeof n !== "string" || !NAME_RE.test(n)) throw new Error(`a person without a valid "${cfg.userField}" was returned`);
      names.push(n);
    }
    return { names, total };
  }

  // Read one whole list. gql(query, variables) must resolve to the parsed JSON body ({data, errors}).
  async function readList(gql, cfg, username) {
    if (!cfg || typeof cfg.query !== "string" || !cfg.query.trim()) throw new Error("no request configured");
    const size = Math.min(Math.max(Number(cfg.pageSize) || 100, 1), 200);
    const seen = new Set();
    let total = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const vars = { userSlug: username, username };
      if (cfg.paged) Object.assign(vars, { skip: page * size, offset: page * size, limit: size });
      const resp = await gql(cfg.query, vars);
      if (resp && Array.isArray(resp.errors) && resp.errors.length) {
        throw new Error(`LeetCode rejected the request: ${String(resp.errors[0] && resp.errors[0].message).slice(0, 160)}`);
      }
      const p = parsePage(resp, cfg);
      if (total !== null && p.total !== total) throw new Error("the total changed while reading; try again");
      total = p.total;
      if (total > MAX_PEOPLE) throw new Error(`more than ${MAX_PEOPLE} people; not supported`);
      for (const n of p.names) seen.add(n);
      if (seen.size >= total) return [...seen];                 // proven complete
      if (!cfg.paged) break;                                     // one shot and still short: LeetCode truncated the list
      if (!p.names.length) break;                                // no progress
    }
    throw new Error(`couldn't read the complete list (got ${seen.size} of ${total})`);
  }

  async function loadConfig() {
    let override = null;
    try {
      const raw = (await chrome.storage.local.get("lcfRelConfig")).lcfRelConfig;
      if (raw) override = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (e) {
      throw new Error("the saved friend-list request in settings is not valid JSON");
    }
    return { following: (override && override.following) || DEFAULTS.following, followers: (override && override.followers) || DEFAULTS.followers };
  }

  // gql(query, variables) -> parsed JSON body (never throws away `errors`).
  async function readAll(gql, username) {
    const cfg = await loadConfig();
    const out = {};
    for (const kind of ["following", "followers"]) {
      try {
        out[kind] = await readList(gql, cfg[kind], username);
      } catch (e) {
        throw new Error(`Couldn't read your LeetCode ${kind} list: ${e.message}`);
      }
    }
    return { following: out.following, followers: out.followers, complete: true };
  }

  const api = { readAll, readList, parsePage, DEFAULTS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.__lcfRel = api;
})();
