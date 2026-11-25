import { navigate } from "wouter/use-browser-location";
import { canonicalUrl, documentPage } from "./routes.js";

const titles = { home: "Welcome", map: "Workspace", agents: "Agents", marketplace: "Marketplace", bulletin: "Evening bulletin" };

export function openUrl(href, replace = false) {
  if (location.href === href) return;
  if (location.protocol === "file:") {
    if (replace) location.replace(href);
    else location.assign(href);
  } else {
    navigate(href, { replace });
  }
}

export function bindNavigation(app, changePage) {
  function readPage() {
    const here = new URL(location.href);
    const canonical = canonicalUrl(here);
    if (canonical !== here.href) history.replaceState(history.state, "", canonical);
    const page = documentPage(here);
    document.title = titles[page] + " | Noopolis";
    return page;
  }
  let current = readPage();
  function update() {
    current = documentPage(new URL(location.href));
    changePage(readPage());
  }
  window.addEventListener("replaceState", () => {
    if (documentPage(new URL(location.href)) !== current) update();
  });
  window.addEventListener("popstate", update);
  window.addEventListener("pushState", update);
  // Static canvas and inspector markup use the same history as React links.
  app.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-app-link]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (location.protocol === "file:") return;
    event.preventDefault();
    openUrl(link.href);
  });
  return current;
}
