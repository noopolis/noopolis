export const pageFiles = { home: "index.html", map: "canvas.html", agents: "agents.html", marketplace: "marketplace.html" };
const publicNames = { home: "home", map: "canvas", agents: "agents", marketplace: "marketplace" };
const byName = (value) => value === "library" ? "marketplace" : value === "people" ? "agents" : Object.keys(publicNames).find((key) => publicNames[key] === value);
export function documentPage(url, entry = "home") {
  if (entry === "library") entry = "marketplace";
  if (entry === "people") entry = "agents";
  if (url.hash === "#presets") return "marketplace";
  if (url.protocol === "file:") return byName(url.searchParams.get("page")) || entry;
  return entry;
}
export function pageUrl(page, from = location.href) {
  if (page === "library") page = "marketplace";
  if (page === "people") page = "agents";
  const here = new URL(from);
  const local = here.protocol === "file:";
  const url = new URL(local ? "index.html" : pageFiles[page], here);
  if (here.searchParams.has("faces")) url.searchParams.set("faces", here.searchParams.get("faces"));
  if (local && page !== "home") url.searchParams.set("page", publicNames[page]);
  return url.href;
}
export function bulletinUrl() {
  const url = new URL(pageUrl("home"));
  url.searchParams.set("example", "bulletin");
  return url.href;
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
