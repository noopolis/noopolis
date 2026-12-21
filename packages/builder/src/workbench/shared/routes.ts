// Page links: which builder page a URL shows, the URL of a page, and scene links inside a page.
import { legacyPages, pagePaths } from "@noopolis/model";

export type BuilderPage = "home" | "map" | "agents" | "library" | "about";

const byName = new Map<string, string>([
  ...Object.entries(legacyPages),
  ...Object.entries(pagePaths).map(([page, path]): [string, string] => [path, page]),
]);
const pageNamed = (name: string | null | undefined): BuilderPage | undefined => {
  const page = name == null ? undefined : byName.get(name);
  return page === "home" || page === "map" || page === "agents" || page === "library" || page === "about"
    ? page : undefined;
};

function routeParts(url: URL): { page: BuilderPage; base: string; sub?: string } {
  const path = url.pathname.replace(/\/index\.html$/, "/").replace(/\/$/, "");
  const slash = path.lastIndexOf("/");
  const last = path.slice(slash + 1);
  if (slash > 0 && last) {
    const parent = path.slice(0, slash);
    const prevSlash = parent.lastIndexOf("/");
    const parentPage = pageNamed(parent.slice(prevSlash + 1));
    if (parentPage === "library") {
      return { page: "library", base: parent.slice(0, prevSlash + 1), sub: last };
    }
  }
  const direct = pageNamed(last);
  if (direct) return { page: direct, base: path.slice(0, slash + 1) };
  return { page: "home", base: path + "/" };
}

export function libraryTabForUrl(url: URL): string | undefined {
  if (url.protocol === "file:") return url.searchParams.get("tab") || undefined;
  return routeParts(url).sub;
}

export function libraryTabUrl(tab: string, from: string = location.href): string {
  const here = new URL(from);
  const url = new URL(pageUrl("library", from));
  if (here.protocol === "file:") {
    url.searchParams.set("tab", tab);
  } else {
    url.pathname = url.pathname.replace(/\/$/, "") + "/" + encodeURIComponent(tab);
  }
  return url.href;
}

export function documentPage(url: URL): BuilderPage {
  if (url.hash === "#presets") return "library";
  if (url.protocol === "file:") return pageNamed(url.searchParams.get("page")) || "home";
  return routeParts(url).page;
}

// A legacy place link can identify a project only when that place is unambiguous.
export function projectForUrl<P extends { id: string; teams: { id: string }[] }>(projects: P[], url: URL): P | undefined {
  const page = documentPage(url);
  if (page === "home") return;
  if (url.searchParams.has("project"))
    return projects.find((project) => project.id === url.searchParams.get("project"));
  const place = url.searchParams.get("place");
  if (page !== "map" || !place) return;
  const matches = projects.filter((project) => project.id === place || project.teams.some((team) => team.id === place));
  if (matches.length === 1) return matches[0];
}

export function pageUrl(page: string, from: string = location.href, projectId?: string | null): string {
  const here = new URL(from);
  const key = legacyPages[page] || page;
  const path = pagePaths[key];
  if (path === undefined) throw Error("Unknown builder page: " + page);
  const url = new URL(here);
  url.search = "";
  url.hash = "";
  if (here.protocol === "file:") {
    if (path) url.searchParams.set("page", path);
  } else {
    url.pathname = routeParts(here).base + path;
  }
  const selected = projectId === undefined ? here.searchParams.get("project") : projectId;
  if (selected && key !== "home") url.searchParams.set("project", selected);
  for (const kept of ["faces", "debug"]) {
    const value = here.searchParams.get(kept);
    if (value !== null) url.searchParams.set(kept, value);
  }
  return url.href;
}

export function canonicalUrl(here: URL): string {
  if (here.protocol === "file:") return here.href;
  const sub = libraryTabForUrl(here);
  const url = new URL(sub ? libraryTabUrl(sub, here.href) : pageUrl(documentPage(here), here.href));
  url.search = here.search;
  if (documentPage(here) === "home") url.searchParams.delete("project");
  if (here.hash !== "#presets") url.hash = here.hash;
  return url.href;
}

/** The lazily served static URL of a captured preset cover image. */
export function coverUrl(coverId: string, from: string = location.href): string {
  return new URL("covers/" + encodeURIComponent(coverId) + ".avif", pageUrl("home", from)).href;
}

/** The lazily served static URL of a file of the home page's backdrop (its scene loop and poster). */
export function homeMediaUrl(file: string, from: string = location.href): string {
  return new URL("home/" + encodeURIComponent(file), pageUrl("home", from)).href;
}

// The Library's full-screen preview of a skin, optionally on a chosen layout.
export function skinPreviewUrl(id: string, from: string = location.href, layout?: string | null): string {
  const here = new URL(from);
  const url = documentPage(here) === "library" ? here : new URL(pageUrl("library", from, null));
  url.searchParams.set("skin", id);
  if (layout) url.searchParams.set("layout", layout);
  else url.searchParams.delete("layout");
  return url.href;
}

export function sceneUrl(place: string | null | undefined, scene = "city", from: string = location.href): string {
  const url = new URL(from);
  if (!["#split", "#world"].includes(url.hash)) url.hash = scene;
  if (place) url.searchParams.set("place", place);
  else url.searchParams.delete("place");
  return url.href;
}

// On first mount a compatible view link already points at the right scene.
export function visitScene(place: string | null | undefined, scene: string, onlyIfStale = false): void {
  const hash = location.hash;
  if (onlyIfStale && (!hash || ["#world", "#split", "#2d", "#3d", "#" + scene].includes(hash))) return;
  history.replaceState(history.state, "", sceneUrl(place, scene));
}

export function syncPlace(project: { id: string }, focus: string | null | undefined): void {
  const url = new URL(location.href);
  url.searchParams.set("project", project.id);
  if (focus && focus !== project.id) url.searchParams.set("place", focus);
  else url.searchParams.delete("place");
  if (url.href !== location.href) history.replaceState(null, "", url);
}

// The debug pointer is on: `?debug` or `?debug=1`, and kept across in-app links (pageUrl).
export function debugRequested(href: string = location.href): boolean {
  const flag = new URL(href).searchParams.get("debug");
  return flag !== null && flag !== "0" && flag !== "false";
}
