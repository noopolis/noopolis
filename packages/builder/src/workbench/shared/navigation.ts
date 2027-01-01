// Page navigation: opening builder URLs, the skin preview route and the page the history shows.
import { navigate } from "wouter/use-browser-location";
import { canonicalUrl, documentPage, skinPreviewUrl, type BuilderPage } from "./routes.ts";

const titles: Record<BuilderPage, string> = {
  home: "Projects", map: "Workspace", agents: "Agents", library: "Library", about: "About",
};

/** Whether `href` is the offline file that is open, with another query or hash. */
function sameFile(href: string): boolean {
  const { protocol, host, pathname } = new URL(href, location.href);
  return protocol === location.protocol && host === location.host && pathname === location.pathname;
}

/** Pages of the offline file open inside its document: a new one may start with an empty localStorage, and the project
 *  just made would be gone. */
export function openUrl(href: string, replace = false): void {
  if (location.href === href) return;
  if (location.protocol === "file:") {
    if (sameFile(href)) {
      try { navigate(href, { replace }); return; } catch { /* The browser refuses the history of a file: load it anew. */ }
    }
    if (replace) location.replace(href);
    else location.assign(href);
  } else {
    navigate(href, { replace });
  }
}

function libraryAddress(): string {
  const url = new URL(location.href);
  url.searchParams.delete("skin");
  url.searchParams.delete("layout");
  return url.href;
}

const historyState = (): Record<string, unknown> =>
  typeof history.state === "object" && history.state !== null ? { ...history.state } : {};

export function openSkinPreview(id: string): void {
  navigate(skinPreviewUrl(id), { state: { ...historyState(), previewFrom: libraryAddress() } });
}

export function closeSkinPreview(): void {
  const base = libraryAddress();
  if (historyState()["previewFrom"] === base) history.back();
  else navigate(base, { replace: true, state: history.state });
}

export function bindNavigation(app: HTMLElement, changePage: (page: BuilderPage) => void): BuilderPage {
  function readPage(): BuilderPage {
    const here = new URL(location.href);
    const canonical = canonicalUrl(here);
    if (canonical !== here.href) history.replaceState(history.state, "", canonical);
    const page = documentPage(here);
    document.title = titles[page] + " | Noopolis";
    return page;
  }
  let current = readPage();
  let library = current === "library" && libraryAddress();
  function update(): void {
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
  // Links rendered outside React's router share the same history as React links.
  app.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-app-link]") : null;
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (location.protocol === "file:" && !sameFile(link.href)) return;
    event.preventDefault();
    openUrl(link.href);
  });
  return current;
}
