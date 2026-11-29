// The "Friend's username" box, rendered in an extension-origin iframe so leetcode.com's own key/focus listeners
// can't interfere with typing. It sends the request itself, then tells the panel (content.js) what happened.
(() => {
  const PAGE_ORIGIN = "https://leetcode.com";
  const embedded = window.top !== window;
  const form = document.getElementById("f");
  const name = document.getElementById("name");
  const go = document.getElementById("go");
  let busy = false;

  const tell = (type, extra = {}) => {
    if (embedded) window.parent.postMessage({ lcf: "friend", type, ...extra }, PAGE_ORIGIN);
  };
  const reportHeight = () => tell("resize", { height: Math.ceil(form.getBoundingClientRect().height) });
  new ResizeObserver(reportHeight).observe(form);
  reportHeight();

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const user = name.value.trim();
    if (!user || busy) return;
    busy = true;
    go.disabled = true;
    tell("working");
    chrome.runtime.sendMessage({ type: "FRIEND_REQUEST", username: user }, (r) => {
      busy = false;
      go.disabled = false;
      if (chrome.runtime.lastError) r = { error: chrome.runtime.lastError.message };
      r = r || { error: "No response" };
      if (r.error) tell("result", { err: true, text: r.error });
      else {
        name.value = "";
        tell("result", { err: false, status: r.status, user });
      }
    });
  });
})();
