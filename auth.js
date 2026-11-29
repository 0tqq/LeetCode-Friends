// Sign-in / create-account / choose-username, rendered in an extension-origin page.
// It is embedded by content.js as an <iframe> inside the leetcode.com panel (and also works as a standalone tab).
// Because this document is a different origin AND a different browsing context, LeetCode's window/document key,
// focus and pointer listeners never see events that happen in here.
(() => {
  const PAGE_ORIGIN = "https://leetcode.com"; // the only page allowed to embed us (see web_accessible_resources)
  const embedded = window.top !== window;
  if (!embedded) document.body.classList.add("tab");

  const card = document.getElementById("card");
  let mode = "signin"; // signin | signup | handle | done
  let busy = false;
  let me = null;

  const send = (msg) =>
    new Promise((resolve) =>
      chrome.runtime.sendMessage(msg, (r) => resolve(chrome.runtime.lastError ? { error: chrome.runtime.lastError.message } : r || { error: "No response" }))
    );

  // Tell the host page (content.js) something happened. Never carries credentials.
  const tell = (type, extra = {}) => {
    if (embedded) window.parent.postMessage({ lcf: "auth", type, ...extra }, PAGE_ORIGIN);
  };
  const reportHeight = () => tell("resize", { height: Math.ceil(card.getBoundingClientRect().height) + 20 });
  new ResizeObserver(reportHeight).observe(card);

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.assign(n, props);
    n.append(...kids);
    return n;
  };
  const input = (type, placeholder, autocomplete, name) =>
    el("input", { type, placeholder, autocomplete, name, spellcheck: false, required: true });

  function render(note) {
    card.textContent = "";
    const msg = el("div", { className: "msg" }, note || "");
    const setMsg = (text, isErr) => {
      msg.className = "msg" + (isErr ? " err" : "");
      msg.textContent = text;
    };
    const swap = (m) => () => {
      mode = m;
      render();
    };

    // Runs one auth request; on success tells the panel to reload everything.
    const run = (btn, request, okNote) => async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      btn.disabled = true;
      setMsg("Working…");
      try {
        const r = await send(request());
        if (r.error) {
          if (r.accountCreated) {
            mode = "handle"; // the account exists; only the username needs another try
            tell("refresh");
            render(r.error);
            return;
          }
          setMsg(r.error, true);
          return;
        }
        await afterAuth(okNote);
      } finally {
        busy = false;
        btn.disabled = false;
      }
    };

    if (mode === "done") {
      card.append(el("b", {}, "You're signed in"), el("p", {}, me && me.handle ? `Signed in as ${me.handle}.` : "Signed in."));
      return;
    }

    const form = el("form", { autocomplete: "on" });
    form.noValidate = false;
    if (mode === "handle") {
      const name = input("text", "Choose a username (shown to friends)", "username", "username");
      name.maxLength = 30;
      const go = el("button", { className: "primary", type: "submit" }, "Save username");
      const out = el("button", { className: "link", type: "button" }, "Sign out");
      out.onclick = async () => {
        await send({ type: "AUTH_SIGNOUT" });
        tell("refresh");
        mode = "signin";
        render();
      };
      form.onsubmit = run(go, () => ({ type: "CLAIM_HANDLE", handle: name.value.trim() }), "Username saved ✓");
      form.append(
        el("b", {}, "Choose your username"),
        el("p", {}, "Friends find you by this name. 3–30 letters, numbers, _ . - and it can't be changed later. Use the same name you use on LeetCode so your friends recognise you."),
        name,
        el("div", { className: "row" }, go, out),
        msg
      );
    } else if (mode === "signup") {
      const email = input("email", "Email", "email", "email");
      const pass = input("password", "Password (8+ characters)", "new-password", "password");
      pass.maxLength = 72;
      const name = input("text", "Username (shown to friends)", "username", "username");
      name.maxLength = 30;
      const go = el("button", { className: "primary", type: "submit" }, "Create account");
      const other = el("button", { className: "link", type: "button" }, "I already have an account");
      other.onclick = swap("signin");
      form.onsubmit = run(go, () => ({ type: "AUTH_SIGNUP", email: email.value, password: pass.value, handle: name.value.trim() }), "Account created ✓");
      form.append(
        el("b", {}, "Create your account"),
        el("p", {}, "Solutions are private to friends you add. Your username must be new; 3–30 letters, numbers, _ . - and permanent. Pick the name you use on LeetCode so friends recognise you."),
        email, pass, name,
        el("div", { className: "row" }, go, other),
        msg
      );
    } else {
      const email = input("email", "Email", "email", "email");
      const pass = input("password", "Password", "current-password", "password");
      pass.maxLength = 72;
      const go = el("button", { className: "primary", type: "submit" }, "Sign in");
      const other = el("button", { className: "link", type: "button" }, "Create an account");
      other.onclick = swap("signup");
      form.onsubmit = run(go, () => ({ type: "AUTH_SIGNIN", email: email.value, password: pass.value }), "Signed in ✓");
      form.append(
        el("b", {}, "Sign in to LeetCode Friends"),
        el("p", {}, "Sign in to see your friends' solutions."),
        email, pass,
        el("div", { className: "row" }, go, other),
        msg
      );
    }
    card.append(form);
  }

  async function afterAuth(note) {
    const r = await send({ type: "STATUS" });
    if (!r.error && r.signedIn && !r.handle) {
      mode = "handle"; // signed in, username still missing
      tell("refresh");
      render();
      return;
    }
    me = r;
    mode = "done";
    render();
    tell("authChanged", { note }); // content.js: drop caches, reload friends/board, toast
  }

  // First paint: decide which step to show from the real state.
  (async () => {
    const r = await send({ type: "STATUS" });
    if (r.error) {
      mode = "signin";
      render(r.error);
    } else if (r.signedIn && !r.handle) {
      mode = "handle";
      render();
    } else if (r.signedIn) {
      me = r;
      mode = "done";
      render();
    } else {
      render();
    }
    reportHeight();
  })();
})();
