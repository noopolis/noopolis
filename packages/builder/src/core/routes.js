export const pagePaths = { home: "", map: "canvas", agents: "agents", library: "library", bulletin: "bulletin", about: "about" };
export const legacyPages = {
  "index.html": "home", "canvas.html": "map", "agents.html": "agents", "people.html": "agents",
  "marketplace.html": "library", "library.html": "library", people: "agents", marketplace: "library",
};
export const isLibraryFile = (name) => name === "library.json" || /^library-data\/[a-z0-9-]+\.json$/.test(name);

const byName = new Map([...Object.entries(legacyPages), ...Object.entries(pagePaths).map(([page, path]) => [path, page])]);

function routeParts(url) {
  const path = url.pathname.replace(/\/index\.html$/, "/").replace(/\/$/, "");
  const slash = path.lastIndexOf("/");
  const page = byName.get(path.slice(slash + 1));
  return { page: page || "home", base: page ? path.slice(0, slash + 1) : path + "/" };
}

export function documentPage(url) {
  if (url.hash === "#presets") return "library";
  if (url.searchParams.get("example") === "bulletin") return "bulletin";
  if (url.protocol === "file:") return byName.get(url.searchParams.get("page")) || "home";
  return routeParts(url).page;
}

// A legacy place link can identify a project only when that place is unambiguous.
export function projectForUrl(projects, url) {
  const page = documentPage(url);
  if (page === "home" || page === "bulletin") return;
  if (url.searchParams.has("project"))
    return projects.find((project) => project.id === url.searchParams.get("project"));
  const place = url.searchParams.get("place");
  if (page !== "map" || !place) return;
  const matches = projects.filter((project) => project.id === place || project.teams.some((team) => team.id === place));
  if (matches.length === 1) return matches[0];
}

export function pageUrl(page, from = location.href, projectId) {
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
  if (here.searchParams.has("faces")) url.searchParams.set("faces", here.searchParams.get("faces"));
  return url.href;
}

export function canonicalUrl(here) {
  if (here.protocol === "file:") return here.href;
  const url = new URL(pageUrl(documentPage(here), here));
  url.search = here.search;
  if (documentPage(here) === "home") url.searchParams.delete("project");
  if (url.searchParams.get("example") === "bulletin") url.searchParams.delete("example");
  if (here.hash !== "#presets") url.hash = here.hash;
  return url.href;
}

export function bulletinUrl() {
  return pageUrl("bulletin");
}

export function skinPreviewUrl(id, from = location.href, architecture) {
  const here = new URL(from);
  const url = documentPage(here) === "library" ? here : new URL(pageUrl("library", from, null));
  url.searchParams.set("skin", id);
  if (architecture) url.searchParams.set("architecture", architecture);
  else url.searchParams.delete("architecture");
  return url.href;
}

export function sceneUrl(place, scene = "city", from = location.href) {
  const url = new URL(from);
  if (!["#split", "#world"].includes(url.hash)) url.hash = scene;
  if (place) url.searchParams.set("place", place);
  else url.searchParams.delete("place");
  return url.href;
}

// On first mount a compatible view link already points at the right scene.
export function visitScene(place, scene, onlyIfStale = false) {
  const hash = location.hash;
  if (onlyIfStale && (!hash || ["#world", "#split", "#2d", "#3d", "#" + scene].includes(hash))) return;
  history.replaceState(history.state, "", sceneUrl(place, scene));
}

export function syncPlace(project, focus) {
  const url = new URL(location.href);
  url.searchParams.set("project", project.id);
  if (focus && focus !== project.id) url.searchParams.set("place", focus);
  else url.searchParams.delete("place");
  if (url.href !== location.href) history.replaceState(null, "", url);
}
