export const pagePaths = { home: "", map: "canvas", agents: "agents", marketplace: "marketplace", bulletin: "bulletin" };
export const legacyPages = {
  "index.html": "home", "canvas.html": "map", "agents.html": "agents", "people.html": "agents",
  "marketplace.html": "marketplace", "library.html": "marketplace", people: "agents", library: "marketplace",
};
const byName = new Map([...Object.entries(legacyPages), ...Object.entries(pagePaths).map(([page, path]) => [path, page])]);

function routeParts(url) {
  const path = url.pathname.replace(/\/index\.html$/, "/").replace(/\/$/, "");
  const slash = path.lastIndexOf("/");
  const page = byName.get(path.slice(slash + 1));
  return { page: page || "home", base: page ? path.slice(0, slash + 1) : path + "/" };
}

export function documentPage(url) {
  if (url.hash === "#presets") return "marketplace";
  if (url.searchParams.get("example") === "bulletin") return "bulletin";
  if (url.protocol === "file:") return byName.get(url.searchParams.get("page")) || "home";
  return routeParts(url).page;
}

export function pageUrl(page, from = location.href) {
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
  if (here.searchParams.has("faces")) url.searchParams.set("faces", here.searchParams.get("faces"));
  return url.href;
}

export function canonicalUrl(here) {
  if (here.protocol === "file:") return here.href;
  const url = new URL(pageUrl(documentPage(here), here));
  url.search = here.search;
  if (url.searchParams.get("example") === "bulletin") url.searchParams.delete("example");
  if (here.hash !== "#presets") url.hash = here.hash;
  return url.href;
}

export function bulletinUrl() {
  return pageUrl("bulletin");
}

export function sceneUrl(place, scene = "city", from = location.href) {
  const url = new URL(from);
  if (!["#split", "#world"].includes(url.hash)) url.hash = scene;
  if (place) url.searchParams.set("place", place);
  else url.searchParams.delete("place");
  return url.href;
}

export function syncPlace(project, focus) {
  const url = new URL(location.href);
  if (focus && focus !== project.id) url.searchParams.set("place", focus);
  else url.searchParams.delete("place");
  if (url.href !== location.href) history.replaceState(null, "", url);
}
