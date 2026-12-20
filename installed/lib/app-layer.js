// A temporary history entry lets Back dismiss the top layer without losing the page.
// Wait for that entry to unwind before following a link or replacing a tab.
export function showLayer(dialog, dismissed) {
  const trigger = document.activeElement;
  document.body.append(dialog);
  dialog.showModal();
  const token = crypto.randomUUID?.() ?? String(Date.now());
  history.pushState({ ...history.state, appLayer: token }, "");
  let after, closing = false;
  function finish() {
    removeEventListener("popstate", finish);
    removeEventListener("app-routing", leaving);
    dialog.close();
    dialog.remove();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    dismissed?.();
    if (after) queueMicrotask(after);
  }
  function leaving() { after = null; finish(); }
  function close(callback) {
    if (closing) return;
    closing = true;
    if (typeof callback === "function") after = callback;
    if (history.state?.appLayer === token) history.back();
    else finish();
  }
  dialog.oncancel = (e) => { e.preventDefault(); close(); };
  addEventListener("popstate", finish);
  addEventListener("app-routing", leaving);
  return close;
}
