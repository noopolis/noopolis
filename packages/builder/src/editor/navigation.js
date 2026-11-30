import { navigate } from "wouter/use-browser-location";
import { canonicalUrl, documentPage, skinPreviewUrl } from "../workbench/shared/index.ts";

const titles = { home: "Projects", map: "Workspace", agents: "Agents", library: "Library", bulletin: "Evening bulletin", about: "About" };

export function openUrl(href, replace = false) {
  if (location.href === href) return;
  if (location.protocol === "file:") {
    if (replace) location.replace(href);
    else location.assign(href);
  } else {
    navigate(href, { replace });
  }
}

function libraryAddress() {
  const url = new URL(location.href);
  url.searchParams.delete("skin");
  url.searchParams.delete("architecture");
  return url.href;
}

export function openSkinPreview(id) {
  navigate(skinPreviewUrl(id), { state: { ...history.state, previewFrom: libraryAddress() } });
}

export function closeSkinPreview() {
  const base = libraryAddress();
  if (history.state?.previewFrom === base) history.back();
  else navigate(base, { replace: true, state: history.state });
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
  let library = current === "library" && libraryAddress();
  function update() {
    current = documentPage(new URL(location.href));
    const next = readPage();
    const nextLibrary = next === "library" && libraryAddress();
    if (nextLibrary && nextLibrary === library) return;
    library = nextLibrary;
    changePage(next);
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
