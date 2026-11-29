(() => {
  if (window.__lcfLoaded) return;
  window.__lcfLoaded = true;

  const getSlug = () => {
    const m = location.pathname.match(/^\/problems\/([^/]+)/);
    return m ? m[1] : null;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const root = document.createElement("div");
  root.id = "lcf-root";
  root.innerHTML = `
    <div id="lcf-toast" hidden></div>
    <button id="lcf-toggle" title="Friends who solved this">👥 <span id="lcf-count">…</span></button>
    <div id="lcf-panel" hidden>
      <div id="lcf-head">
        <strong>Friends' solutions</strong>
        <span>
          <button id="lcf-refresh" title="Refresh">↻</button>
          <button id="lcf-close" title="Close">✕</button>
        </span>
      </div>
      <div id="lcf-tabs">
        <button class="lcf-tab" id="lcf-tab-problem">This problem</button>
        <button class="lcf-tab" id="lcf-tab-recent">Recent</button>
        <button class="lcf-tab" id="lcf-tab-board">🏆 Leaderboard</button>
      </div>
      <div id="lcf-auth" hidden></div>
      <div id="lcf-relbar" hidden></div>
      <div id="lcf-friends" hidden></div>
      <div id="lcf-people" hidden></div>
      <div id="lcf-status"></div>
      <div id="lcf-list"></div>
      <div id="lcf-feed" hidden>
        <div id="lcf-feed-status"></div>
        <div id="lcf-feed-list"></div>
      </div>
      <div id="lcf-board" hidden>
        <div id="lcf-board-modes">
          <button class="lcf-mode active" data-mode="overall">Overall</button>
          <button class="lcf-mode" data-mode="weekly">This week</button>
          <button class="lcf-mode" data-mode="contest">Contest</button>
        </div>
        <div id="lcf-board-status"></div>
        <div id="lcf-board-list"></div>
      </div>
      <div id="lcf-foot">
        <button id="lcf-share">Share my solution</button>
        <button id="lcf-sync">Sync past solutions</button>
      </div>
    </div>`;
  document.documentElement.appendChild(root);

  // LeetCode has its own keyboard shortcuts and focus handling; keystrokes typed into OUR text fields must stay ours,
  // otherwise username / password boxes can't be typed into.
  for (const ev of ["keydown", "keyup", "keypress", "beforeinput", "input"]) {
    root.addEventListener(ev, (e) => { if (e.target && e.target.tagName === "INPUT") e.stopPropagation(); });
  }
  const $ = (id) => root.querySelector(id);
  const panel = $("#lcf-panel");
  const countEl = $("#lcf-count");
  const statusEl = $("#lcf-status");
  const listEl = $("#lcf-list");
  const toastEl = $("#lcf-toast");
  const syncBtn = $("#lcf-sync");

  const petController = window.__lcfPet ? window.__lcfPet.attach(root, panel) : null;

  $("#lcf-toggle").onclick = () => {
    if (petController && petController.consumeDragClick()) return;
    if (petController) petController.wakeUp(false);
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      refreshPresence(true);
      renderPeople();
      refreshIdentity();
    }
    if (!panel.hidden && activeTab === "recent") loadFeed();
    if (!panel.hidden && activeTab === "board") loadBoard();
  };
  $("#lcf-close").onclick = () => (panel.hidden = true);
  // Click anywhere outside the extension UI (pet, panel, popover, toast) closes the panel.
  // Clicks inside the sign-in iframe never reach this document, so they can't trigger it.
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (panel.hidden) return;
      const path = typeof e.composedPath === "function" ? e.composedPath() : [];
      if (path.includes(root) || (e.target && root.contains(e.target))) return;
      panel.hidden = true;
    },
    { capture: true, passive: true }
  );
  $("#lcf-refresh").onclick = () =>
    activeTab === "recent" ? loadFeed() : activeTab === "board" ? loadBoard(false, true) : load();

  const setStatus = (text, isError = false) => {
    statusEl.textContent = text || "";
    statusEl.className = isError ? "lcf-error" : "";
  };

  let toastTimer;
  const toast = (text, isError = false) => {
    toastEl.textContent = text;
    toastEl.className = isError ? "lcf-error" : "";
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), 3500);
  };

  const send = (msg) =>
    new Promise((resolve) =>
      chrome.runtime.sendMessage(msg, (r) => {
        const res = r || { error: "No response" };
        if ((res.code === "NOT_SIGNED_IN" || res.code === "NO_HANDLE") && typeof refreshIdentity === "function") refreshIdentity(); // show the sign-in card
        resolve(res);
      })
    );

  function render(solutions, me) {
    listEl.textContent = "";
    countEl.textContent = String(solutions.length);
    if (!solutions.length) {
      setStatus("None of your friends have shared this one yet.");
      return;
    }
    setStatus(`${solutions.length} friend${solutions.length > 1 ? "s" : ""} solved this`);

    for (const s of solutions) {
      const card = document.createElement("details");
      card.className = "lcf-card";

      const sum = document.createElement("summary");
      sum.style.display = "flex";
      sum.style.alignItems = "center";
      sum.style.gap = "8px";

      const avatar = avatarWithPresence(s.avatar_url, 20, s.username);

      const who = document.createElement("b");
      who.textContent = s.username + (s.username === me ? " (you)" : "");

      const meta = document.createElement("span");
      meta.className = "lcf-meta";
      const when = s.updated_at ? new Date(s.updated_at).toLocaleDateString() : "";
      meta.textContent = ` · ${s.language || "?"} · ${when}`;

      sum.append(avatar, who, meta);

      const pre = document.createElement("pre");
      pre.className = "lcf-code lcf-blur";
      const code = document.createElement("code");
      code.textContent = s.code;
      pre.appendChild(code);
      pre.title = "Click to reveal";
      pre.onclick = () => pre.classList.remove("lcf-blur");

      const copy = document.createElement("button");
      copy.className = "lcf-copy";
      copy.textContent = "Copy";
      copy.onclick = () => {
        navigator.clipboard.writeText(s.code);
        copy.textContent = "Copied!";
        setTimeout(() => (copy.textContent = "Copy"), 1200);
      };

      card.append(sum, pre, copy);
      listEl.appendChild(card);
    }
  }

  // Round profile picture; only embedded images are accepted (no remote URLs), else a neutral silhouette.
  const AVATAR_FALLBACK =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2'></path><circle cx='12' cy='7' r='4'></circle></svg>";
  function makeAvatar(url, size) {
    const img = document.createElement("img");
    const ok = typeof url === "string" && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(url);
    img.src = ok ? url : AVATAR_FALLBACK;
    img.onerror = () => {
      img.onerror = null;
      img.src = AVATAR_FALLBACK;
    };
    img.className = "lcf-avatar";
    img.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;flex:none`;
    return img;
  }

  // ---------- Recent solutions feed ----------
  const tabProblem = $("#lcf-tab-problem");
  const tabRecent = $("#lcf-tab-recent");
  const feedEl = $("#lcf-feed");
  const feedStatus = $("#lcf-feed-status");
  const feedList = $("#lcf-feed-list");
  const footEl = $("#lcf-foot");
  const tabBoard = $("#lcf-tab-board");
  const boardEl = $("#lcf-board");
  const boardStatus = $("#lcf-board-status");
  const boardList = $("#lcf-board-list");
  let boardMode = "overall"; // overall | weekly | contest
  let activeTab = getSlug() ? "problem" : "recent";
  let userPickedTab = false;

  function showTab(tab) {
    activeTab = tab;
    tabProblem.classList.toggle("active", tab === "problem");
    tabRecent.classList.toggle("active", tab === "recent");
    tabBoard.classList.toggle("active", tab === "board");
    statusEl.hidden = listEl.hidden = footEl.hidden = tab !== "problem";
    feedEl.hidden = tab !== "recent";
    boardEl.hidden = tab !== "board";
    if (tab === "recent" && !panel.hidden) loadFeed();
    if (tab === "board" && !panel.hidden) loadBoard();
  }
  tabProblem.onclick = () => {
    userPickedTab = true;
    showTab("problem");
  };
  tabRecent.onclick = () => {
    userPickedTab = true;
    showTab("recent");
  };
  tabBoard.onclick = () => {
    userPickedTab = true;
    showTab("board");
  };

  // Problem titles + difficulty come from LeetCode's own problem list (cached a week); if it can't be
  // read we show the title derived from the slug and no difficulty, never a guess.
  const META_KEY = "problemMeta";
  let metaMap = null; // slug -> { t: title, l: 1|2|3 }
  async function getProblemMeta() {
    if (metaMap) return metaMap;
    try {
      const c = (await chrome.storage.local.get(META_KEY))[META_KEY];
      if (c && c.map && Date.now() - c.at < 7 * 864e5) return (metaMap = c.map);
    } catch (e) {
      /* no cache */
    }
    try {
      const d = await lcGet("/api/problems/all/");
      const map = {};
      for (const p of d.stat_status_pairs || []) {
        map[p.stat.question__title_slug] = { t: p.stat.question__title, l: p.difficulty && p.difficulty.level };
      }
      metaMap = map;
      try {
        await chrome.storage.local.set({ [META_KEY]: { at: Date.now(), map } });
      } catch (e) {
        /* cache is optional */
      }
      return map;
    } catch (e) {
      return {}; // not cached: the next refresh tries again
    }
  }

  const prettySlug = (s) => s.replace(/-+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const DIFF = { 1: ["Easy", "easy"], 2: ["Medium", "medium"], 3: ["Hard", "hard"] };
  const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function ago(d) {
    const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    return Math.floor(s / 86400) + "d ago";
  }
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function renderFeed(items, me, meta) {
    feedList.textContent = "";
    if (!items.length) {
      feedStatus.className = "";
      feedStatus.textContent = "Nobody has shared a solution yet.";
      return;
    }
    feedStatus.className = "";
    feedStatus.textContent = items.length === 1 ? "Latest solution" : `Latest ${items.length} solutions`;

    for (const it of items) {
      const info = meta[it.slug];
      const item = el("div", "lcf-feed-item");

      const main = el("div", "lcf-feed-main");
      const top = el("div", "lcf-feed-top");
      top.append(el("b", "", it.username + (it.username === me ? " (you)" : "")));
      const when = it.updated_at ? new Date(it.updated_at) : null;
      if (when && !isNaN(when)) {
        const t = el("span", "lcf-meta", `· ${ago(when)}`);
        t.title = dateFmt.format(when);
        top.append(t);
      }

      const line = el("div", "lcf-feed-line");
      const title = el("a", "lcf-feed-title", (info && info.t) || prettySlug(it.slug));
      title.href = `/problems/${encodeURIComponent(it.slug)}/`;
      line.append(title);
      const d = info && DIFF[info.l];
      if (d) line.append(el("span", `lcf-diff lcf-diff-${d[1]}`, d[0]));
      if (it.language) line.append(el("span", "lcf-meta", `· ${it.language}`));
      if (when && !isNaN(when)) line.append(el("span", "lcf-meta lcf-when", dateFmt.format(when)));

      const btn = el("button", "lcf-viewcode", "View code");
      const pre = el("pre", "lcf-code lcf-feed-code");
      pre.hidden = true;
      const copy = el("button", "lcf-copy", "Copy");
      copy.hidden = true;
      let code = null;
      btn.onclick = async () => {
        if (!pre.hidden) {
          pre.hidden = copy.hidden = true;
          btn.textContent = "View code";
          return;
        }
        if (code === null) {
          btn.textContent = "Loading…";
          const r = await send({ type: "CODE", slug: it.slug, username: it.username });
          if (r.error) {
            btn.textContent = "View code";
            return toast(r.error, true);
          }
          code = r.code || "";
          pre.textContent = code;
        }
        pre.hidden = copy.hidden = false;
        btn.textContent = "Hide code";
      };
      copy.onclick = () => {
        navigator.clipboard.writeText(code || "");
        copy.textContent = "Copied!";
        setTimeout(() => (copy.textContent = "Copy"), 1200);
      };

      main.append(top, line, btn, pre, copy);
      item.append(avatarWithPresence(it.avatar_url, 30, it.username), main);
      feedList.append(item);
    }
  }

  async function loadFeed(quiet = false) {
    if (quiet && feedList.querySelector(".lcf-feed-code:not([hidden])")) return; // don't close code being read
    if (!quiet) {
      feedStatus.className = "";
      feedStatus.textContent = "Loading…";
    }
    const [res, meta] = await Promise.all([send({ type: "RECENT" }), getProblemMeta()]);
    if (res.error) {
      feedList.textContent = "";
      feedStatus.className = "lcf-error";
      feedStatus.textContent = res.error;
      return;
    }
    renderFeed(res.items, res.me, meta);
  }

  const NO_PROBLEM_MSG = "Open a problem to see who solved it.";
  showTab(activeTab);
  if (!getSlug()) {
    countEl.textContent = "";
    setStatus(NO_PROBLEM_MSG);
  }

  let currentSlug = null;

  async function load(quiet = false) {
    const slug = getSlug();
    if (!slug) return;
    if (!quiet) setStatus("Loading…");
    const res = await send({ type: "FETCH", slug });
    if (slug !== getSlug()) return;
    if (res.error) {
      countEl.textContent = "!";
      listEl.textContent = "";
      setStatus(res.error, true);
      return;
    }
    if (quiet && listEl.querySelector("details[open]")) {
      countEl.textContent = String(res.solutions.length);
      return;
    }
    render(res.solutions, res.me);
  }

  function getEditorCode() {
    return new Promise((resolve) => {
      const onMsg = (e) => {
        if (e.source !== window || !e.data || e.data.type !== "LCF_CODE") return;
        window.removeEventListener("message", onMsg);
        resolve(e.data);
      };
      window.addEventListener("message", onMsg);
      window.postMessage({ type: "LCF_GET_CODE" }, "*");
      setTimeout(() => {
        window.removeEventListener("message", onMsg);
        resolve({ code: "", language: "", timedOut: true }); // nobody answered: page helper not loaded
      }, 2000);
    });
  }

  async function lcGet(path) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(path, { credentials: "include" });
      if (res.status === 429) {
        await sleep(4000 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`LeetCode returned ${res.status} for ${path}`);
      try {
        return await res.json();
      } catch (e) {
        throw new Error("LeetCode returned an unexpected response. Are you logged in?");
      }
    }
    throw new Error("LeetCode is rate-limiting requests. Try again in a few minutes.");
  }

  const toRow = (slug, sub) => {
    const ts = Number(sub.timestamp);
    return {
      slug,
      language: sub.lang_name || sub.lang || "",
      code: sub.code,
      submissionId: sub.id,
      updated_at: ts > 1e9 ? new Date(ts * 1000).toISOString() : undefined,
    };
  };

  async function latestAccepted(slug) {
    for (let offset = 0; offset < 60; offset += 20) {
      const d = await lcGet(`/api/submissions/${slug}/?offset=${offset}&limit=20`);
      const list = d.submissions_dump || [];
      const hit = list.find((s) => s.status_display === "Accepted" && s.code);
      if (hit) return hit;
      if (!d.has_next) break;
      await sleep(300);
    }
    return null;
  }

  async function solvedSlugs() {
    const d = await lcGet("/api/problems/all/");
    if (!d.user_name) throw new Error("You don't seem to be logged in to LeetCode.");
    return (d.stat_status_pairs || [])
      .filter((p) => p.status === "ac")
      .map((p) => p.stat.question__title_slug);
  }

  $("#lcf-share").onclick = async () => {
    const slug = getSlug();
    if (!slug) return setStatus("Open a problem first.", true);
    setStatus("Reading your editor…");
    const ed = await getEditorCode();

    let row = null;
    let note = "";
    let declined = false;
    if (ed.code.trim()) {
      if (!confirm("Share your current editor code for this problem with your friends?")) return setStatus("");
      row = { slug, language: ed.language, code: ed.code };
    } else {
      // Editor unreadable: offer your newest accepted submission for this problem instead.
      try {
        const sub = await latestAccepted(slug);
        if (sub) {
          if (confirm("Couldn't read the editor. Share your latest accepted submission for this problem instead?")) {
            row = toRow(slug, sub);
            note = " (latest accepted submission)";
          } else {
            declined = true;
          }
        }
      } catch (e) {
        /* fall through to the error below */
      }
      if (!row) {
        if (declined) return setStatus("");
        return setStatus(
          ed.timedOut
            ? "Couldn't read the editor. Reload this LeetCode tab (needed after updating the extension) and try again."
            : "The editor looks empty, so there's nothing to share.",
          true
        );
      }
    }

    setStatus("Sharing…");
    const res = await send({
      type: "SHARE",
      slug: row.slug,
      language: row.language,
      code: row.code,
      submissionId: row.submissionId,
    });
    if (res.error) return setStatus(res.error, true);
    invalidateProblemset();
    sendBeat(true);
    await load();
    setStatus("Shared ✓" + note);
  };

  let syncing = false;
  let stopSync = false;

  syncBtn.onclick = async () => {
    if (syncing) {
      stopSync = true;
      syncBtn.textContent = "Stopping…";
      return;
    }
    syncing = true;
    stopSync = false;
    syncBtn.textContent = "Stop sync";
    let summary = "";
    try {
      setStatus("Checking what you've solved…");
      const notReady = accountNotReady();
      if (notReady) throw new Error(notReady);
      const [solved, mine] = await Promise.all([solvedSlugs(), send({ type: "MINE" })]);
      if (mine.error) throw new Error(mine.error);
      const have = new Set(mine.slugs);
      const todo = solved.filter((s) => !have.has(s));
      if (!todo.length) {
        setStatus(`Already in sync (${solved.length} solved, all shared).`);
        return;
      }
      const mins = Math.max(1, Math.ceil((todo.length * 0.8) / 60));
      if (
        !confirm(
          `You've solved ${solved.length} problems; ${todo.length} aren't shared yet.\n\n` +
            `Upload their accepted solutions now? This takes about ${mins} min. ` +
            `You can click "Stop sync" at any time and re-run later.`
        )
      ) {
        setStatus("");
        return;
      }

      let batch = [];
      let done = 0;
      let uploaded = 0;
      let skipped = 0;
      const flush = async () => {
        if (!batch.length) return;
        const r = await send({ type: "SHARE_MANY", rows: batch });
        if (r.error) throw new Error(r.error);
        uploaded += batch.length;
        invalidateProblemset();
        batch = [];
      };

      for (const slug of todo) {
        if (stopSync) break;
        try {
          const sub = await latestAccepted(slug);
          if (sub) batch.push(toRow(slug, sub));
          else skipped++;
        } catch (e) {
          if (/rate-limiting/.test(e.message)) {
            await flush();
            throw e;
          }
          skipped++;
        }
        done++;
        if (batch.length >= 20) await flush();
        setStatus(`Syncing… ${done}/${todo.length}`);
        await sleep(600);
      }
      await flush();
      summary = `${stopSync ? "Stopped" : "Done"}: uploaded ${uploaded}, skipped ${skipped}.`;
    } catch (e) {
      summary = e.message;
      await load();
      setStatus(summary, true);
      summary = "";
    } finally {
      syncing = false;
      stopSync = false;
      syncBtn.textContent = "Sync past solutions";
    }
    if (summary) {
      await load();
      setStatus(summary);
    }
  };

  // ---------- auto-share: Submit click + Accepted verdict ----------
  // Accepted submission IDs are remembered across reloads/tabs so one submission is never shared twice.
  const SHARED_KEY = "sharedSubmissionIds";
  const getSharedIds = async () => {
    try {
      return (await chrome.storage.local.get(SHARED_KEY))[SHARED_KEY] || [];
    } catch (e) {
      return [];
    }
  };
  const markShared = async (id) => {
    try {
      const ids = await getSharedIds();
      if (!ids.includes(id)) await chrome.storage.local.set({ [SHARED_KEY]: [...ids, id].slice(-300) });
    } catch (e) {
      /* best effort: the database also rejects duplicates by submission ID */
    }
  };

  // Two independent detectors feed one shared path, autoShare(), which makes sure a submission is saved once:
  //  A) inject.js watches LeetCode's own network calls (exact code/language/problem, instant).
  //  B) watchForVerdict() polls your submission list after you press Submit. It uses the same endpoint
  //     "Sync past solutions" uses, so it keeps working even if LeetCode changes how it reports verdicts.
  const handled = new Set();

  async function autoShare(id, getRow) {
    if (handled.has(id)) return;
    handled.add(id);
    if ((await getSharedIds()).includes(id)) return;

    const cfg = await send({ type: "CONFIG" });
    if (cfg.error) return toast(cfg.error, true);
    if (cfg.autoShare === false) return;

    try {
      const row = await getRow();
      if (!row) return toast("Accepted, but couldn't read your code. Use “Share my solution”.", true);

      const r = await send({
        type: "SHARE",
        slug: row.slug,
        language: row.language,
        code: row.code,
        submissionId: row.submissionId || id,
      });
      if (r.error) return toast(r.error, true);
      await markShared(id);
      invalidateProblemset();
      sendBeat(true); // an Accepted submission is real activity: show it now
      toast(
        r.duplicate
          ? "Already shared ✓"
          : r.legacy
          ? "Accepted! Shared ✓ (run the new supabase.sql for duplicate protection)"
          : "Accepted! Shared with your friends ✓"
      );
      if (row.slug === getSlug()) load(true);
    } catch (err) {
      toast(err.message, true);
    }
  }

  // When Submit is clicked, remember what the editor held (last-resort fallback for detector A)
  // and start detector B.
  let lastSubmit = null;
  async function onSubmitPressed() {
    const slug = getSlug();
    if (!slug) return;
    watchForVerdict(slug, Date.now());
    const ed = await getEditorCode();
    lastSubmit = { slug, at: Date.now(), code: ed.code, language: ed.language };
  }
  document.addEventListener(
    "click",
    (e) => {
      const btn = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!btn || btn.closest("#lcf-root")) return;
      const isSubmit =
        btn.matches('[data-e2e-locator="console-submit-button"]') || /^submit$/i.test((btn.textContent || "").trim());
      if (isSubmit) onSubmitPressed();
    },
    true
  );
  // LeetCode's keyboard shortcut for Submit is Ctrl/Cmd + '
  document.addEventListener(
    "keydown",
    (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "'") onSubmitPressed();
    },
    true
  );

  // ---- Detector A: verdict seen on LeetCode's network calls ----
  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.type === "LCF_REJECTED") {
      if (petController) petController.onSubmissionRejected(e.data);
      return;
    }
    if (e.data.type !== "LCF_ACCEPTED") return;
    if (petController) {
      const meta = await getProblemMeta();
      await petController.onSubmissionAccepted(e.data, meta && e.data.slug ? meta[e.data.slug] : null);
    }
    const id = String(e.data.submissionId);
    autoShare(id, async () => {
      // 1) Best source: details captured from the submit request itself (exact code, language, problem).
      let slug = e.data.slug || "";
      if (slug && e.data.code) return { slug, language: e.data.language, code: e.data.code, submissionId: id };

      // 2) LeetCode's own submission list.
      slug = slug || getSlug();
      if (!slug) return null;
      try {
        await sleep(1200); // give LeetCode a moment to record the submission
        const d = await lcGet(`/api/submissions/${slug}/?offset=0&limit=10`);
        const sub = (d.submissions_dump || []).find((s) => String(s.id) === id && s.code);
        if (sub) return toRow(slug, sub);
      } catch (err) {
        /* fall through */
      }

      // 3) Editor contents captured when Submit was clicked, then the live editor as a last resort.
      const snap =
        lastSubmit && lastSubmit.slug === slug && Date.now() - lastSubmit.at < 120000 && lastSubmit.code.trim()
          ? lastSubmit
          : await getEditorCode();
      return snap.code && snap.code.trim() ? { slug, language: snap.language, code: snap.code, submissionId: id } : null;
    });
  });

  // ---- Detector B: new Accepted entry in your submission list after pressing Submit ----
  const baseline = new Map(); // slug -> highest submission id that existed before this Submit
  const REJECTED = /wrong|limit|error|fail/i; // final verdicts that must never be saved
  const maxId = (list) => list.reduce((m, s) => Math.max(m, Number(s.id) || 0), 0);
  const recentSubs = async (slug) => (await lcGet(`/api/submissions/${slug}/?offset=0&limit=5`)).submissions_dump || [];

  async function ensureBaseline(slug) {
    if (baseline.has(slug)) return;
    try {
      baseline.set(slug, maxId(await recentSubs(slug)));
    } catch (e) {
      /* try again next time */
    }
  }

  let watching = false;
  async function watchForVerdict(slug, clickedAt) {
    if (watching) return; // a running watch already sees every newer submission
    watching = true;
    try {
      const known = baseline.has(slug);
      const base = known ? baseline.get(slug) : 0;
      const sinceSec = Math.floor(clickedAt / 1000) - 30; // no baseline yet: fall back to timestamps
      for (let i = 0; i < 30; i++) {
        await sleep(2000);
        const list = await recentSubs(slug);
        const fresh = list.filter((s) => (known ? Number(s.id) > base : Number(s.timestamp) >= sinceSec));
        if (!fresh.length) continue;
        for (const s of fresh.slice().sort((a, b) => Number(a.id) - Number(b.id))) {
          if (s.status_display === "Accepted" && s.code) await autoShare(String(s.id), async () => toRow(slug, s));
        }
        const stillJudging = fresh.some((s) => s.status_display !== "Accepted" && !REJECTED.test(s.status_display || ""));
        if (!stillJudging) {
          baseline.set(slug, Math.max(baseline.get(slug) || 0, maxId(list)));
          return;
        }
      }
    } catch (e) {
      /* rate limited or logged out: detector A and the manual Share button still work */
    } finally {
      watching = false;
    }
  }

  // ---------- V1.3: friends' profile pictures on /problemset/ ----------
  // For each problem row we append a small badge (up to 4 pictures, or 3 + "+N"). Design notes:
  //  - One request for the whole "who solved what" map (background.js PS_MAP), cached; refreshed at most every 2 min.
  //  - Pictures are fetched once per friend, shrunk to a 48px thumbnail and cached for hours, so 100 rows
  //    never decode multi-MB images.
  //  - The badge is absolutely positioned inside the row and the row gets a fixed right gutter, so LeetCode's
  //    own columns are never reflowed row-by-row.
  //  - One debounced MutationObserver, active only while you're on /problemset/; scans are idempotent.
  const PS_INLINE = 4; // most pictures shown before collapsing to "+N"
  const PS_TTL = 2 * 60 * 1000;
  const THUMB_KEY = "avatarThumbs";
  const THUMB_TTL = 6 * 3600 * 1000;
  const PROBLEM_LINK = 'a[href^="/problems/"]';
  const onProblemset = () => /^\/problemset(\/|$)/.test(location.pathname);

  const ps = { map: null, me: "", at: 0, loading: null, observer: null, timer: 0, warned: false };
  const thumbs = new Map(); // username -> small data URL, or "" when that friend has no picture
  const thumbPending = new Set();
  let thumbStore = {};
  let thumbsLoaded = false;

  const slugOf = (a) => {
    const m = (a.getAttribute("href") || "").match(/^\/problems\/([^/?#]+)/);
    try {
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) {
      return null;
    }
  };

  // The row is LeetCode's `role="row"` element; failing that, the closest ancestor whose parent holds
  // several sibling blocks that each link to a different problem.
  function rowOf(a) {
    const r = a.closest('[role="row"]');
    if (r) return r;
    let node = a;
    while (node.parentElement && node.parentElement !== document.body) {
      const parent = node.parentElement;
      const slugs = new Set();
      for (const c of parent.children) {
        const link = c.matches(PROBLEM_LINK) ? c : c.querySelector(PROBLEM_LINK);
        const sl = link && slugOf(link);
        if (sl) slugs.add(sl);
      }
      if (slugs.size >= 2) return node;
      node = parent;
    }
    return null;
  }

  const hue = (name) => {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return h;
  };

  function paintAvatar(node) {
    const user = node.dataset.user;
    const t = thumbs.get(user);
    if (t) {
      node.style.backgroundImage = `url("${t}")`;
      node.textContent = "";
    } else {
      node.style.backgroundImage = "";
      node.textContent = (user || "?").trim().charAt(0).toUpperCase();
    }
  }
  const paintAll = () => document.querySelectorAll(".lcf-ps-av").forEach(paintAvatar);

  function psAvatar(user, size) {
    const n = el("span", "lcf-ps-av");
    n.dataset.user = user;
    n.style.backgroundColor = `hsl(${hue(user)} 45% 38%)`;
    if (size) n.style.cssText += `;width:${size}px;height:${size}px;font-size:${Math.round(size / 2)}px`;
    paintAvatar(n);
    markPresence(n);
    return n;
  }

  async function makeThumb(dataUrl) {
    if (typeof dataUrl !== "string" || !/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(dataUrl)) return "";
    try {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) return "";
      const c = document.createElement("canvas");
      c.width = c.height = 48;
      c.getContext("2d").drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        48,
        48
      );
      return c.toDataURL("image/webp", 0.85);
    } catch (e) {
      return ""; // undecodable picture: show the initial instead
    }
  }

  async function ensureThumbs(users) {
    if (!thumbsLoaded) {
      thumbsLoaded = true;
      try {
        thumbStore = (await chrome.storage.local.get(THUMB_KEY))[THUMB_KEY] || {};
        for (const [u, v] of Object.entries(thumbStore)) if (v && Date.now() - v.at < THUMB_TTL) thumbs.set(u, v.t || "");
      } catch (e) {
        /* no persistent cache */
      }
      paintAll();
    }
    const need = users.filter((u) => !thumbs.has(u) && !thumbPending.has(u));
    let dirty = false;
    const worker = async () => {
      while (need.length) {
        const u = need.shift();
        thumbPending.add(u);
        try {
          const r = await send({ type: "AVATAR", username: u });
          if (r.error) continue; // not cached, so a later refresh retries
          const t = r.avatar_url ? await makeThumb(r.avatar_url) : "";
          thumbs.set(u, t);
          thumbStore[u] = { at: Date.now(), t };
          dirty = true;
          document.querySelectorAll(".lcf-ps-av").forEach((n) => n.dataset.user === u && paintAvatar(n));
        } finally {
          thumbPending.delete(u);
        }
      }
    };
    await Promise.all([worker(), worker()]);
    if (dirty) {
      try {
        await chrome.storage.local.set({ [THUMB_KEY]: thumbStore });
      } catch (e) {
        /* cache is optional */
      }
    }
  }

  // ---- "who solved it" popover ----
  const pop = el("div");
  pop.id = "lcf-ps-pop";
  pop.hidden = true;
  root.appendChild(pop);

  function hidePop() {
    pop.hidden = true;
  }

  function showPop(anchor, slug, users) {
    const info = metaMap && metaMap[slug];
    pop.textContent = "";
    pop.append(
      el("div", "lcf-ps-pop-head", `${(info && info.t) || prettySlug(slug)} · ${users.length} friend${users.length > 1 ? "s" : ""}`)
    );
    for (const u of users) {
      const rowEl = el("div", "lcf-ps-pop-row");
      const info = presenceInfo(u);
      const name = el("span", "lcf-ps-pop-name", u + (u === ps.me ? " (you)" : ""));
      rowEl.append(psAvatar(u, 24), name);
      if (info && info.state !== "none") rowEl.append(el("span", `lcf-meta lcf-ps-pop-when lcf-when-${info.state}`, info.label));
      pop.append(rowEl);
    }
    pop.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8));
    const below = r.bottom + 6 + h <= innerHeight - 8;
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(8, below ? r.bottom + 6 : r.top - h - 6)}px`;
  }

  document.addEventListener(
    "mousedown",
    (e) => {
      if (!pop.hidden && !pop.contains(e.target) && !(e.target.closest && e.target.closest(".lcf-ps"))) hidePop();
    },
    true
  );
  document.addEventListener("keydown", (e) => e.key === "Escape" && hidePop(), true);
  window.addEventListener("scroll", hidePop, { capture: true, passive: true });

  function decorateRow(row, slug) {
    const users = ps.map[slug] || [];
    const sig = `${slug}|${ps.me}|${users.join("\u0001")}`;
    const existing = row.querySelector(":scope > .lcf-ps");
    if (row.__lcfSig === sig && (existing || !users.length)) return;
    row.__lcfSig = sig;
    if (existing) existing.remove();
    if (!row.dataset.lcfRow) {
      row.dataset.lcfRow = "1";
      if (getComputedStyle(row).position === "static") row.style.position = "relative"; // anchor for the badge
    }
    if (!users.length) return;

    const box = el("div", "lcf-ps");
    box.setAttribute("role", "button");
    box.tabIndex = 0;
    box.setAttribute("aria-label", `${users.length} friend${users.length > 1 ? "s" : ""} solved this. Show the list`);
    const shown = users.length > PS_INLINE ? PS_INLINE - 1 : users.length;
    for (const u of users.slice(0, shown)) {
      box.append(psAvatar(u));
    }
    if (users.length > shown) {
      const more = el("span", "lcf-ps-more", `+${users.length - shown}`);
      more.title = users.slice(shown).join(", ");
      box.append(more);
    }
    const open = (e) => {
      e.preventDefault(); // the row may itself be a link
      e.stopPropagation();
      showPop(box, slug, users);
    };
    box.addEventListener("click", open);
    box.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && open(e));
    row.appendChild(box);
  }

  // A real problem-list row links to exactly ONE problem and is wide. The daily-challenge calendar is a grid of small
  // cells (or week rows) that each link to a different daily problem, so it fails these checks and stays untouched.
  const CALENDAR_SEL = '[role="grid"], [role="gridcell"], [class*="calendar" i], [class*="datepicker" i], [class*="day-picker" i]';
  function isProblemRow(row, anchor) {
    if (anchor.closest(CALENDAR_SEL)) return false;
    if (row.getBoundingClientRect().width < 240) return false;
    const slugs = new Set();
    for (const l of row.querySelectorAll(PROBLEM_LINK)) {
      const sl = slugOf(l);
      if (sl) slugs.add(sl);
      if (slugs.size > 1) return false;
    }
    return true;
  }

  const rowCache = new WeakMap(); // anchor -> its row
  function scanProblemset() {
    if (!onProblemset() || !ps.map) return;
    const seen = new Set();
    let table = null;
    for (const a of document.querySelectorAll(PROBLEM_LINK)) {
      if (a.closest("#lcf-root")) continue;
      const slug = slugOf(a);
      if (!slug) continue;
      let row = rowCache.get(a);
      if (!row || !row.isConnected || !row.contains(a)) {
        row = rowOf(a);
        if (row) rowCache.set(a, row);
      }
      if (!row || seen.has(row)) continue;
      seen.add(row);
      if (!isProblemRow(row, a)) {
        // not a problem-list row (daily-challenge calendar, banner...): make sure no badge is left on it
        const stale = row.querySelector(":scope > .lcf-ps");
        if (stale) stale.remove();
        delete row.__lcfSig;
        continue;
      }
      table = table || row.closest('[role="table"], table');
      decorateRow(row, slug);
    }
    // Give the header row the same gutter so LeetCode's column headers stay aligned with the rows.
    if (table) {
      for (const h of table.querySelectorAll('[role="columnheader"], th')) {
        const hr = h.closest('[role="row"], tr');
        if (hr && !hr.dataset.lcfHead) hr.dataset.lcfHead = "1";
      }
    }
  }

  function scheduleScan() {
    if (ps.timer) return;
    ps.timer = setTimeout(() => {
      ps.timer = 0;
      scanProblemset();
    }, 150);
  }

  async function refreshProblemset(force = false) {
    if (!onProblemset()) return;
    if (ps.loading) return ps.loading;
    if (ps.map) {
      document.documentElement.classList.add("lcf-ps-on"); // cached data: show it straight away
      scanProblemset();
    }
    if (!force && ps.map && Date.now() - ps.at < PS_TTL) return;
    ps.loading = (async () => {
      try {
        const r = await send({ type: "PS_MAP", force });
        if (r.error) {
          console.debug("[LeetCode Friends] problemset:", r.error);
          if (!ps.warned && !ps.map) {
            ps.warned = true;
            toast(r.error, true);
          }
          return;
        }
        ps.map = r.map;
        ps.me = r.me;
        ps.at = Date.now();
        document.documentElement.classList.add("lcf-ps-on");
        scanProblemset();
        const users = [...new Set(Object.values(r.map).flat())];
        ensureThumbs(users);
      } finally {
        ps.loading = null;
      }
    })();
    return ps.loading;
  }

  // Called from the SPA watcher: start/stop with the URL.
  function syncProblemset() {
    if (onProblemset()) {
      if (ps.observer) return;
      ps.observer = new MutationObserver((muts) => {
        // ignore our own DOM changes
        if (muts.some((m) => !(m.target.closest && m.target.closest("#lcf-root, .lcf-ps")))) scheduleScan();
      });
      // childList: rows added/removed. href: React re-using a row for a different problem.
      ps.observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
      refreshProblemset();
      refreshPresence();
      scheduleScan();
    } else if (ps.observer) {
      ps.observer.disconnect();
      ps.observer = null;
      document.documentElement.classList.remove("lcf-ps-on");
      hidePop();
    }
  }
  // A new accepted/shared solution must show up next time the problemset is viewed.
  const invalidateProblemset = () => {
    ps.at = 0;
    if (!panel.hidden && activeTab === "board") loadBoard(true); // V1.6: rankings follow new shares / syncs
  };
  document.addEventListener("visibilitychange", () => !document.hidden && refreshProblemset());

  // ---------- V1.5: friend activity (online / recently active) ----------
  // Source of truth: public.presence, stamped by the database. A row is written only when YOU really interact with
  // leetcode.com (click, key, scroll, touch) or have a submission Accepted, at most once every 2 minutes (and the
  // background worker also de-duplicates across tabs). Reading is one tiny request every 30s, only while something
  // that shows activity is on screen (the panel, or the problemset badges) and the tab is visible.
  const PRES_ONLINE = 5 * 60 * 1000; // active within 5 min  -> green "online"
  const PRES_RECENT = 3 * 3600 * 1000; // within 3 hours      -> amber "recently active"; older: no dot, text only
  const BEAT_GAP = 120 * 1000;
  const PRES_POLL = 30 * 1000;

  const pres = { map: null, skew: 0, me: "", at: 0, loading: null, unavailable: false };
  const peopleEl = $("#lcf-people");

  function presenceInfo(user) {
    if (!pres.map) return null;
    const ts = pres.map[user];
    if (!ts) return { state: "none", label: "No activity yet" };
    const age = Date.now() + pres.skew - ts; // skew = server clock minus ours, from the response's Date header
    const when = ago(new Date(ts - pres.skew));
    if (age < PRES_ONLINE) return { state: "online", label: "Online now" };
    if (age < PRES_RECENT) return { state: "recent", label: `Active ${when}` };
    return { state: "away", label: `Last active ${when}` };
  }

  // Dot colour comes from data-lcf-pres (CSS ::after); the tooltip always says who, and when they were last active.
  function markPresence(node) {
    const u = node.dataset.user;
    if (!u) return;
    const info = presenceInfo(u);
    if (info && (info.state === "online" || info.state === "recent")) node.dataset.lcfPres = info.state;
    else delete node.dataset.lcfPres;
    const you = u === (pres.me || ps.me) ? " (you)" : "";
    node.title = u + you + (info && info.state !== "none" ? ` · ${info.label}` : "");
  }
  const applyPresence = () => document.querySelectorAll(".lcf-ps-av, .lcf-av-wrap").forEach(markPresence);

  // Panel avatars are <img>, which can't carry a dot, so they get a small wrapper.
  function avatarWithPresence(url, size, user) {
    const w = document.createElement("span");
    w.className = "lcf-av-wrap";
    w.dataset.user = user;
    w.style.cssText = `width:${size}px;height:${size}px`;
    w.append(makeAvatar(url, size));
    markPresence(w);
    return w;
  }

  // "Friends" strip at the top of the panel: everyone with recorded activity, most recent first.
  function renderPeople() {
    if (panel.hidden) return;
    const others = pres.map ? Object.entries(pres.map).filter(([u]) => u !== pres.me).sort((a, b) => b[1] - a[1]) : [];
    if (!others.length) {
      peopleEl.hidden = true;
      return;
    }
    const online = others.filter(([u]) => presenceInfo(u).state === "online").length;
    peopleEl.textContent = "";
    const head = el("div", "lcf-people-head");
    if (online) {
      head.append(el("span", "lcf-when-online", "●"), ` ${online} online now`);
    } else {
      head.textContent = "Nobody online right now";
    }
    peopleEl.append(head);
    const list = el("div", "lcf-people-list");
    for (const [u] of others.slice(0, 24)) {
      const info = presenceInfo(u);
      const chip = el("div", "lcf-chip");
      chip.append(psAvatar(u, 22), el("span", "lcf-chip-name", u), el("span", `lcf-meta lcf-when-${info.state}`, info.label));
      list.append(chip);
    }
    peopleEl.append(list);
    peopleEl.hidden = false;
  }

  async function refreshPresence(force = false) {
    if (pres.loading || pres.unavailable) return pres.loading;
    if (!force && pres.map && Date.now() - pres.at < PRES_POLL - 5000) return;
    pres.loading = (async () => {
      try {
        const r = await send({ type: "PRESENCE" });
        if (r.error) return console.debug("[LeetCode Friends] activity:", r.error);
        if (r.unavailable) {
          pres.unavailable = true; // presence table not created yet (run supabase.sql): show nothing, ask nothing
          return;
        }
        const map = {};
        for (const row of r.rows || []) {
          const t = Date.parse(row.last_seen);
          if (Number.isFinite(t)) map[row.username] = t;
        }
        pres.map = map;
        pres.me = r.me;
        pres.skew = r.now ? r.now - Date.now() : 0;
        pres.at = Date.now();
        applyPresence();
        renderPeople();
        ensureThumbs(Object.keys(map)); // pictures for the strip (cached; no-op once known)
      } finally {
        pres.loading = null;
      }
    })();
    return pres.loading;
  }

  // ---- heartbeat: only real interactions count ----
  let lastBeatTry = 0;
  function sendBeat(force = false) {
    lastBeatTry = Date.now();
    send({ type: "BEAT", force }); // fire and forget; failures just mean "not active" for a while
  }
  const onInteract = () => {
    if (!document.hidden && Date.now() - lastBeatTry >= BEAT_GAP) sendBeat();
  };
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) {
    document.addEventListener(ev, onInteract, { capture: true, passive: true });
  }
  window.addEventListener("scroll", onInteract, { capture: true, passive: true });

  setInterval(() => {
    if (document.hidden) return;
    if (!panel.hidden || onProblemset()) refreshPresence();
    applyPresence(); // keep "5m ago" labels and the online -> recent change fresh without any request
    renderPeople();
  }, PRES_POLL);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (!panel.hidden || onProblemset())) refreshPresence();
  });

  // ---------- V1.6: friend leaderboard ----------
  // Overall + weekly come from the solutions table (unique problems per friend; background.js BOARD). Contest comes from
  // public.contest_stats: every friend's own extension publishes THEIR OWN LeetCode rating, so nothing is guessed, and a
  // friend with no row shows "no contest data". Switching tabs re-renders cached data; data refreshes when the tab opens,
  // every minute while visible, and right after you share / sync a solution.
  const board = { rows: null, contest: null, me: "", loading: false, again: false };
  const MEDAL = ["🥇", "🥈", "🥉"];
  const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

  function weekStartMs() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday 00:00, local time
    return d.getTime();
  }

  // Competition ranking: equal scores share a rank (1, 2, 2, 4). `zeroUnranked` leaves a 0 score without a rank.
  function rankRows(rows, score, tie, zeroUnranked) {
    const sorted = rows.slice().sort((a, b) => score(b) - score(a) || tie(b) - tie(a) || a.username.localeCompare(b.username));
    let rank = 0;
    sorted.forEach((r, i) => {
      if (i === 0 || score(r) !== score(sorted[i - 1])) rank = i + 1;
      r.rank = zeroUnranked && score(r) <= 0 ? 0 : rank;
    });
    return sorted;
  }

  function boardPerson(r, me, big, small) {
    const item = el("div", "lcf-board-item" + (r.username === me ? " lcf-board-me" : ""));
    item.append(el("span", "lcf-board-rank", !r.rank ? "–" : r.rank <= 3 ? MEDAL[r.rank - 1] : `#${r.rank}`));
    item.append(psAvatar(r.username, 30));
    const mid = el("div", "lcf-board-mid");
    mid.append(el("b", "lcf-board-name", r.username + (r.username === me ? " (you)" : "")), small);
    item.append(mid, big);
    return item;
  }

  function renderBoard() {
    boardList.textContent = "";
    for (const b of boardEl.querySelectorAll(".lcf-mode")) b.classList.toggle("active", b.dataset.mode === boardMode);
    if (!board.rows) return;
    const me = board.me;
    const people = new Set(board.rows.map((r) => r.username));

    if (boardMode === "contest") {
      if (board.contest === "unavailable") {
        boardStatus.className = "lcf-error";
        boardStatus.textContent = "Contest data isn't set up yet. Re-run supabase.sql in Supabase (V1.6 section).";
        return;
      }
      if (board.contest === "error") {
        boardStatus.className = "lcf-error";
        boardStatus.textContent = "Couldn't load contest ratings. Try ↻.";
        return;
      }
      const have = (board.contest || []).filter((c) => Number(c.rating) > 0).map((c) => ({ ...c, rating: Number(c.rating) }));
      const ranked = rankRows(have, (r) => r.rating, () => 0, false);
      boardStatus.className = "";
      boardStatus.textContent = ranked.length
        ? "Ranked by LeetCode contest rating, published by each friend's own extension."
        : "Nobody has a contest rating here yet. A rating appears once a friend has taken part in a LeetCode contest.";
      for (const r of ranked) {
        const stats = el("div", "lcf-board-sub lcf-meta");
        const bits = [];
        if (r.attended != null) bits.push(`${r.attended} contest${r.attended === 1 ? "" : "s"}`);
        if (r.global_ranking != null) bits.push(`global #${Number(r.global_ranking).toLocaleString()}`);
        if (r.top_percentage != null) bits.push(`top ${Number(r.top_percentage).toFixed(2).replace(/\.?0+$/, "")}%`);
        stats.textContent = bits.join(" · ");
        const when = r.updated_at ? new Date(r.updated_at) : null;
        if (when && !isNaN(when)) stats.title = `Rating updated ${dateFmt.format(when)}`;
        const big = el("div", "lcf-board-score");
        big.append(el("span", "lcf-board-num", String(Math.round(r.rating))), el("span", "lcf-meta", "rating"));
        boardList.append(boardPerson(r, me, big, stats));
      }
      const without = [...people].filter((u) => !have.some((c) => c.username === u));
      if (without.length) {
        boardList.append(el("div", "lcf-board-note lcf-meta", `No contest data: ${without.join(", ")}`));
      }
      const mine = ranked.find((r) => r.username === me);
      if (mine) boardStatus.textContent = `You're #${mine.rank} of ${ranked.length} by contest rating.`;
      return;
    }

    const weekly = boardMode === "weekly";
    const rows = board.rows.map((r) => ({ ...r }));
    const ranked = weekly
      ? rankRows(rows, (r) => r.week, (r) => r.lastAt, true)
      : rankRows(rows, (r) => r.total, (r) => r.lastAt, false);
    const max = Math.max(1, ...ranked.map((r) => (weekly ? r.week : r.total)));

    boardStatus.className = "";
    if (!ranked.length) {
      boardStatus.textContent = "Nobody has shared a solution yet.";
      return;
    }
    const mine = ranked.find((r) => r.username === me);
    const head = weekly ? "Past 7 days (rolling)" : "Unique problems shared";
    boardStatus.textContent = mine && mine.rank ? `${head} · you're #${mine.rank} of ${ranked.length}` : head;

    for (const r of ranked) {
      const score = weekly ? r.week : r.total;
      const sub = el("div", "lcf-board-sub");
      const bar = el("div", "lcf-board-bar");
      const fill = el("i", "");
      fill.style.width = `${Math.round((score / max) * 100)}%`;
      bar.append(fill);
      sub.append(bar);
      if (weekly) {
        const spark = el("div", "lcf-spark");
        const peak = Math.max(1, ...r.days);
        r.days.forEach((n, i) => {
          const d = el("i", n ? "on" : "");
          d.style.height = `${n ? 3 + Math.round((n / peak) * 11) : 2}px`;
          const daysAgo = 6 - i;
          const dayLabel = daysAgo === 0 ? "Today" : `${daysAgo}d ago`;
          d.title = `${dayLabel}: ${n}`;
          spark.append(d);
        });
        sub.append(spark);
      }
      const last = r.lastAt ? el("div", "lcf-meta lcf-board-last", `Last solved ${ago(new Date(r.lastAt))}`) : el("div", "lcf-meta lcf-board-last", "Nothing shared yet");
      const mid = el("div", "");
      mid.append(sub, last);
      const big = el("div", "lcf-board-score");
      big.append(el("span", "lcf-board-num", String(score)), el("span", "lcf-meta", weekly ? "past 7d" : "solved"));
      boardList.append(boardPerson(r, me, big, mid));
    }
  }

  async function loadBoard(quiet = false, force = false) {
    if (board.loading) {
      board.again = true; // something changed mid-load (e.g. a new share): reload once more afterwards
      return;
    }
    board.loading = true;
    if (!quiet && !board.rows) {
      boardStatus.className = "";
      boardStatus.textContent = "Loading…";
    }
    try {
      const [r, c] = await Promise.all([send({ type: "BOARD", weekStart: weekStartMs(), force }), send({ type: "CONTEST" })]);
      if (r.error) {
        boardList.textContent = "";
        board.rows = null;
        boardStatus.className = "lcf-error";
        boardStatus.textContent = r.error;
        return;
      }
      board.rows = r.rows;
      board.me = r.me;
      board.contest = c.unavailable ? "unavailable" : c.error ? "error" : c.rows || [];
      renderBoard();
      ensureThumbs([...new Set([...r.rows.map((x) => x.username), ...(Array.isArray(board.contest) ? board.contest.map((x) => x.username) : [])])]);
    } finally {
      board.loading = false;
      if (board.again) {
        board.again = false;
        loadBoard(true);
      }
    }
  }

  for (const b of boardEl.querySelectorAll(".lcf-mode")) {
    b.onclick = () => {
      boardMode = b.dataset.mode;
      renderBoard();
    };
  }

  // ---------- V1.8.1: accounts + friends-only access ----------
  // The database decides what you may see (row level security). This section only (1) signs you in to your extension
  // account, (2) lets you manage friends (request / accept / decline / remove) and (3) shows the state.
  const authEl = $("#lcf-auth");
  const relbarEl = $("#lcf-relbar");
  const friendsEl = $("#lcf-friends");
  let identity = null; // { signedIn, handle, friends, incoming } | { error }
  let friendsOpen = false;
  let friendsMsg = { text: "", err: false };

  // Past solutions are uploaded under your extension username, so you need to be signed in with one.
  function accountNotReady() {
    if (!identity || !identity.signedIn) return "Sign in first (open the 👥 panel).";
    if (!identity.handle) return "Choose a username first (open the 👥 panel).";
    return "";
  }

  // Pictures of former friends must not linger: drop every cached picture and the cached solved-by map.
  async function dropFriendCaches() {
    try {
      thumbs.clear();
      thumbStore = {};
      await chrome.storage.local.remove(THUMB_KEY);
    } catch (e) {
      /* best effort */
    }
    invalidateProblemset();
  }

  function reloadViews() {
    refreshPresence(true);
    if (activeTab === "recent") loadFeed(true);
    else if (activeTab === "board") loadBoard(true);
    else if (getSlug()) load(true);
  }

  function renderIdentity() {
    authEl.hidden = true;
    relbarEl.hidden = true;
    friendsEl.hidden = true;
    const toggle = $("#lcf-toggle");
    delete toggle.dataset.req;
    if (!identity) return;
    if (identity.error) {
      relbarEl.hidden = false;
      relbarEl.className = "lcf-error";
      relbarEl.textContent = identity.error + " Friends' solutions stay hidden until this works.";
      return;
    }
    if (!identity.signedIn || !identity.handle) {
      showAuthFrame(); // idempotent: an existing frame is never rebuilt, so a refresh can't wipe what you're typing
      authEl.hidden = false;
      return;
    }
    authEl.textContent = ""; // signed in: drop the frame so the next sign-out starts from a clean sign-in form
    authFrame = null;
    if (identity.incoming > 0) toggle.dataset.req = String(identity.incoming);
    relbarEl.hidden = false;
    relbarEl.className = "";
    relbarEl.textContent = "";
    const n = identity.friends;
    const t = el("span", "", `${identity.handle} · ${n} friend${n === 1 ? "" : "s"}` + (identity.incoming ? ` · ${identity.incoming} request${identity.incoming === 1 ? "" : "s"}` : ""));
    const b = el("button", "lcf-link", friendsOpen ? "Hide friends" : "Manage friends");
    b.onclick = () => {
      friendsOpen = !friendsOpen;
      renderIdentity();
    };
    const out = el("button", "lcf-link", "Sign out");
    out.onclick = async () => {
      await send({ type: "AUTH_SIGNOUT" });
      friendsOpen = false;
      await dropFriendCaches();
      await refreshIdentity();
      reloadViews();
    };
    relbarEl.append(t, " ", b, " ", out);
    friendsEl.hidden = !friendsOpen;
    if (friendsOpen) renderFriends();
  }

  let identityInflight = null;
  function refreshIdentity() {
    if (identityInflight) return identityInflight; // several failed requests at once share one status check
    identityInflight = (async () => {
      const r = await new Promise((resolve) => chrome.runtime.sendMessage({ type: "STATUS" }, (x) => resolve(x || { error: "No response" })));
      identity = r.error ? { error: r.error } : r;
      renderIdentity();
      return identity;
    })().finally(() => (identityInflight = null));
    return identityInflight;
  }

  // ---- friend manager ----
  async function friendAction(msg, okText) {
    friendsMsg = { text: "Working…", err: false };
    renderFriends(null, true);
    const r = await send(msg);
    if (r.error) friendsMsg = { text: r.error, err: true };
    else friendsMsg = { text: typeof okText === "function" ? okText(r) : okText, err: false };
    await dropFriendCaches(); // anything that changes who sees what must not be served from cache
    await refreshIdentity();
    reloadViews();
  }

  const REQUEST_TEXT = {
    requested: (n) => `Request sent to ${n}. They'll see it in their 👥 panel (they need the extension and an account).`,
    already_requested: (n) => `You already asked ${n}. Waiting for them.`,
    already_friends: (n) => `You're already friends with ${n}.`,
    accepted: (n) => `You and ${n} are now friends 🎉`,
  };

  // The add-friend box is an iframe that is created ONCE and never rebuilt, so periodic refreshes can't wipe what you
  // are typing. Everything below it (message + lists) is redrawn into friendsList.
  const FRIEND_URL = chrome.runtime.getURL("friend-add.html");
  let friendFrame = null;
  const friendsList = el("div");
  function ensureFriendFrame() {
    if (friendFrame && friendFrame.isConnected) return;
    friendsEl.textContent = "";
    friendFrame = document.createElement("iframe");
    friendFrame.src = FRIEND_URL;
    friendFrame.title = "Add a friend";
    friendsEl.append(friendFrame, friendsList);
  }

  window.addEventListener("message", async (e) => {
    if (e.origin !== AUTH_ORIGIN || !friendFrame || e.source !== friendFrame.contentWindow) return;
    const d = e.data;
    if (!d || d.lcf !== "friend") return;
    if (d.type === "resize") {
      friendFrame.style.height = Math.min(Math.max(Number(d.height) || 0, 28), 80) + "px";
    } else if (d.type === "working") {
      friendsMsg = { text: "Working…", err: false };
      renderFriends(null, true);
    } else if (d.type === "result") {
      if (d.err) friendsMsg = { text: String(d.text || "Couldn't send the request.").slice(0, 300), err: true };
      else friendsMsg = { text: (REQUEST_TEXT[d.status] || (() => "Done."))(String(d.user || "").slice(0, 40)), err: false };
      await dropFriendCaches(); // anything that changes who sees what must not be served from cache
      await refreshIdentity();
      reloadViews();
    }
  });

  async function renderFriends(data, busy) {
    ensureFriendFrame();
    friendsList.textContent = "";
    const msg = el("div", friendsMsg.err ? "lcf-error" : "lcf-friend-msg", friendsMsg.text);
    friendsList.append(msg);
    if (busy) return;
    if (!data) {
      const r = await send({ type: "FRIENDS" });
      if (r.error) {
        msg.className = "lcf-error";
        msg.textContent = r.error;
        return;
      }
      data = r;
    }
    const section = (title, items, buttons) => {
      if (!items.length) return;
      friendsList.append(el("div", "lcf-friend-head", title));
      for (const it of items) {
        const line = el("div", "lcf-friend-row");
        line.append(el("span", "lcf-friend-name", it.username));
        for (const [label, cls, fn] of buttons) {
          const bt = el("button", cls, label);
          bt.onclick = () => fn(it.username);
          line.append(bt);
        }
        friendsList.append(line);
      }
    };
    section("Requests for you", data.incoming, [
      ["Accept", "lcf-mini lcf-ok", (u) => friendAction({ type: "FRIEND_RESPOND", username: u, accept: true }, `You and ${u} are now friends 🎉`)],
      ["Decline", "lcf-mini", (u) => friendAction({ type: "FRIEND_RESPOND", username: u, accept: false }, "Request declined.")],
    ]);
    section("Friends", data.friends, [
      ["Remove", "lcf-mini", (u) => confirm(`Remove ${u}? You'll stop seeing each other's solutions.`) && friendAction({ type: "FRIEND_REMOVE", username: u }, `${u} removed.`)],
    ]);
    section("Waiting for them to accept", data.outgoing, [["Cancel", "lcf-mini", (u) => friendAction({ type: "FRIEND_REMOVE", username: u }, "Request cancelled.")]]);
    if (!data.incoming.length && !data.friends.length && !data.outgoing.length) {
      friendsList.append(el("div", "lcf-friend-msg", "No friends yet. Send a request using a friend's extension username. They must have created an account first."));
    }
  }

  // ---- account card: sign in / create account / choose username ----
  // Lives in an iframe on an extension page (auth.html). LeetCode's key/focus/pointer listeners can't reach into it.
  const AUTH_URL = chrome.runtime.getURL("auth.html");
  const AUTH_ORIGIN = new URL(AUTH_URL).origin; // chrome-extension://<id>
  let authFrame = null;

  function showAuthFrame() {
    if (authFrame && authFrame.isConnected) return;
    authEl.textContent = "";
    authEl.classList.add("lcf-auth-frame");
    authFrame = document.createElement("iframe");
    authFrame.src = AUTH_URL;
    authFrame.title = "LeetCode Friends sign-in";
    const tab = el("button", "lcf-link", "Trouble typing here? Open sign-in in a new tab");
    tab.onclick = () => window.open(AUTH_URL, "_blank");
    authEl.append(authFrame, tab);
  }

  window.addEventListener("message", async (e) => {
    // Only our own frame, only from our own origin. (Page scripts can postMessage here too; they fail both checks.)
    if (e.origin !== AUTH_ORIGIN || !authFrame || e.source !== authFrame.contentWindow) return;
    const d = e.data;
    if (!d || d.lcf !== "auth") return;
    if (d.type === "resize") {
      authFrame.style.height = Math.min(Math.max(Number(d.height) || 0, 120), 460) + "px";
    } else if (d.type === "refresh") {
      await refreshIdentity();
    } else if (d.type === "authChanged") {
      await dropFriendCaches();
      friendsOpen = true;
      await refreshIdentity();
      reloadViews();
      toast(String(d.note || "Signed in ✓").slice(0, 60));
    }
  });

  // Signed in / out from the standalone tab or another leetcode.com tab: pick it up immediately.
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local" || !ch.lcfSession) return;
    if (!!ch.lcfSession.oldValue !== !!ch.lcfSession.newValue) refreshIdentity(); // ignore hourly token refreshes
  });

  setTimeout(refreshIdentity, 3000);
  setInterval(() => !document.hidden && refreshIdentity(), 2 * 60 * 1000); // picks up new friend requests

  // ---- publish MY OWN contest rating (about every 6 hours, from my own LeetCode login) ----
  // Reads LeetCode's own GraphQL endpoint as the signed-in user. If anything is missing (not logged in, no contests
  // attended, endpoint changed) nothing is written, so the board shows "no contest data" instead of a made-up number.
  const CONTEST_EVERY = 6 * 3600 * 1000;
  let contestBusy = false;
  let contestFailedAt = 0;
  async function lcGraphql(query, variables) {
    const csrf = (document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/) || [])[1];
    const res = await fetch("/graphql/", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrftoken": csrf } : {}) },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`LeetCode GraphQL returned ${res.status}`);
    const j = await res.json();
    if (j.errors && !j.data) throw new Error("LeetCode GraphQL error");
    return j.data || {};
  }

  async function publishMyContest() {
    if (contestBusy || Date.now() - contestFailedAt < 10 * 60 * 1000) return;
    contestBusy = true;
    try {
      const last = (await chrome.storage.local.get("contestCheckedAt")).contestCheckedAt || 0;
      if (Date.now() - last < CONTEST_EVERY) return;
      const cfg = await send({ type: "CONFIG" });
      if (cfg.error || cfg.shareContest === false) return;
      await chrome.storage.local.set({ contestCheckedAt: Date.now() }); // claimed first so other tabs don't repeat it
      try {
        const who = await lcGraphql("query globalData { userStatus { isSignedIn username } }", {});
        const st = who.userStatus;
        if (!st || !st.isSignedIn || !st.username) throw new Error("not signed in");
        const d = await lcGraphql(
          "query userContestRankingInfo($username: String!) { userContestRanking(username: $username) { attendedContestsCount rating globalRanking topPercentage } }",
          { username: st.username }
        );
        const c = d.userContestRanking;
        if (!c || !(Number(c.rating) > 0)) return; // never attended a contest: nothing to publish (checked again in 6 h)
        const r = await send({
          type: "CONTEST_SAVE",
          stat: { rating: c.rating, attended: c.attendedContestsCount, globalRanking: c.globalRanking, topPercentage: c.topPercentage },
        });
        if (r && r.ok && board.rows) loadBoard(true);
      } catch (e) {
        contestFailedAt = Date.now();
        await chrome.storage.local.set({ contestCheckedAt: 0 }); // failed: allow a retry (after the 10 min pause)
      }
    } catch (e) {
      /* best effort */
    } finally {
      contestBusy = false;
    }
  }
  setTimeout(publishMyContest, 8000);
  setInterval(() => !document.hidden && publishMyContest(), 30 * 60 * 1000);

  // LeetCode is a single-page app: the URL changes without a page load, so watch it.
  setInterval(() => {
    syncProblemset();
    const slug = getSlug();
    if (!slug) {
      currentSlug = null;
      if (!syncing && statusEl.textContent !== NO_PROBLEM_MSG) {
        countEl.textContent = "";
        listEl.textContent = "";
        setStatus(NO_PROBLEM_MSG);
      }
      return;
    }
    if (slug !== currentSlug) {
      if (!currentSlug && !userPickedTab && activeTab !== "problem") showTab("problem"); // arrived on a problem
      currentSlug = slug;
      load();
      ensureBaseline(slug);
      if (petController) {
        getProblemMeta().then((meta) => petController.onRouteChange(slug, meta && meta[slug] ? meta[slug] : null));
      }
    }
  }, 800);

  // While the panel is open, pick up friends' new solutions every minute.
  setInterval(() => {
    if (onProblemset() && !document.hidden) refreshProblemset();
    if (panel.hidden || syncing || document.hidden) return;
    if (activeTab === "recent") loadFeed(true);
    else if (activeTab === "board") loadBoard(true);
    else if (getSlug()) load(true);
  }, 60000);
})();