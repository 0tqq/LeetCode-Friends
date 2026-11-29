// Runs in the PAGE's JS world (document_start, every leetcode.com page) so it can:
//  1) read LeetCode's Monaco editor on request, and
//  2) watch LeetCode's own network calls to learn what you submitted and whether it was Accepted.
// The isolated content script talks to this file via window.postMessage.
//
// LeetCode's Submit flow (REST):
//   POST /problems/<slug>/submit/            body {lang, question_id, typed_code}  ->  {submission_id}
//   GET  /submissions/detail/<id>/check/     polled until state === "SUCCESS"      ->  {status_msg, ...}
// (Run Code uses non-numeric ids like "runcode_..." and is deliberately ignored.)
(() => {
  if (window.__lcfInject) return;
  window.__lcfInject = true;

  // ---------- 1) editor access ----------
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.type !== "LCF_GET_CODE") return;

    let code = "";
    let language = "";
    try {
      const models = window.monaco?.editor?.getModels?.() || [];
      const lang = (m) => (m.getLanguageId ? m.getLanguageId() : m.getModeId?.()) || "";
      const model = models.find((m) => lang(m) && lang(m) !== "plaintext") || models[0];
      if (model) {
        code = model.getValue();
        language = lang(model);
      }
    } catch (err) {
      /* fall through with empty code */
    }
    window.postMessage({ type: "LCF_CODE", code, language }, "*");
  });

  // ---------- 2) submission tracking ----------
  const SUBMIT_RE = /\/problems\/([^/?#]+)\/submit\/?(?:[?#]|$)/;
  const CHECK_RE = /\/submissions\/detail\/(\d+)\/check\/?/;

  const submissions = new Map(); // submissionId -> { slug, language, code }
  const announced = new Set(); // ids already reported as Accepted (a check can be re-read)

  const urlOf = (input) => {
    try {
      return typeof input === "string" ? input : input instanceof URL ? input.href : (input && input.url) || "";
    } catch (e) {
      return "";
    }
  };

  function rememberSubmit(url, bodyText, data) {
    try {
      const slug = (String(url).match(SUBMIT_RE) || [])[1];
      const id = data && (data.submission_id || data.submissionId);
      if (!slug || !id) return;
      let body = {};
      try {
        body = JSON.parse(bodyText || "{}");
      } catch (e) {
        /* body not JSON: keep slug only */
      }
      submissions.set(String(id), { slug, language: body.lang || "", code: body.typed_code || "" });
      if (submissions.size > 50) submissions.delete(submissions.keys().next().value);
    } catch (err) {
      /* ignore */
    }
  }

  const announcedRejected = new Set();

  function handleCheck(url, data) {
    try {
      const m = String(url).match(CHECK_RE);
      if (!m || !data) return;
      const id = m[1];
      if (data.state !== "SUCCESS") return; // Ignore pending/started/polling states

      const sub = submissions.get(id) || {};
      const accepted = data.status_msg === "Accepted" || data.status_code === 10;
      if (accepted) {
        if (announced.has(id)) return;
        announced.add(id);
        window.postMessage(
          {
            type: "LCF_ACCEPTED",
            submissionId: id,
            slug: sub.slug || "",
            language: sub.language || data.lang || "",
            code: sub.code || "",
          },
          "*"
        );
        return;
      }

      // Completed non-Accepted verdict (Wrong Answer, TLE, MLE, Runtime Error, Compile Error, etc.)
      if (announcedRejected.has(id)) return;
      announcedRejected.add(id);
      if (announcedRejected.size > 100) {
        announcedRejected.delete(announcedRejected.values().next().value);
      }
      window.postMessage(
        {
          type: "LCF_REJECTED",
          submissionId: id,
          slug: sub.slug || "",
          language: sub.language || data.lang || "",
          statusMsg: data.status_msg || "Not Accepted",
        },
        "*"
      );
    } catch (err) {
      /* ignore */
    }
  }

  // fetch
  const origFetch = window.fetch;
  window.fetch = function (...args) {
    const p = origFetch.apply(this, args);
    try {
      const url = urlOf(args[0]);
      const isSubmit = SUBMIT_RE.test(url);
      const isCheck = CHECK_RE.test(url);
      if (/submi/i.test(url)) console.debug("[LeetCode Friends] saw", url, isSubmit || isCheck ? "(tracked)" : "(not tracked)");
      if (isSubmit || isCheck) {
        const body = isSubmit ? (args[1] && typeof args[1].body === "string" ? args[1].body : "") : "";
        p.then((res) =>
          res
            .clone()
            .json()
            .then((d) => (isSubmit ? rememberSubmit(url, body, d) : handleCheck(url, d)))
            .catch(() => {})
        ).catch(() => {});
      }
    } catch (err) {
      /* never break LeetCode's own request */
    }
    return p;
  };

  // XMLHttpRequest (in case the site uses it instead of fetch)
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__lcfUrl = urlOf(url);
    return origOpen.call(this, method, url, ...rest);
  };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      const url = this.__lcfUrl || "";
      const isSubmit = SUBMIT_RE.test(url);
      const isCheck = CHECK_RE.test(url);
      if (/submi/i.test(url)) console.debug("[LeetCode Friends] saw", url, isSubmit || isCheck ? "(tracked)" : "(not tracked)");
      if (isSubmit || isCheck) {
        const bodyText = typeof body === "string" ? body : "";
        this.addEventListener("load", () => {
          try {
            const d = JSON.parse(this.responseText);
            if (isSubmit) rememberSubmit(url, bodyText, d);
            else handleCheck(url, d);
          } catch (err) {
            /* ignore */
          }
        });
      }
    } catch (err) {
      /* never break LeetCode's own request */
    }
    return origSend.call(this, body);
  };
})();
