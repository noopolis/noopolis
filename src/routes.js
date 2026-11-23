export const pageFiles = { home: "index.html", map: "canvas.html", people: "people.html", library: "library.html" };
const publicNames = { home: "home", map: "canvas", people: "people", library: "library" };
const byName = (value) => Object.keys(publicNames).find((key) => publicNames[key] === value);
export function documentPage(url, entry = "home") {
  if (url.hash === "#presets") return "library";
  if (url.protocol === "file:") return byName(url.searchParams.get("page")) || entry;
  return entry;
}
export function pageUrl(page, from = location.href) {
  const here = new URL(from);
  const local = here.protocol === "file:";
  const url = new URL(local ? "index.html" : pageFiles[page], here);
  if (here.searchParams.has("faces")) url.searchParams.set("faces", here.searchParams.get("faces"));
  if (local && page !== "home") url.searchParams.set("page", publicNames[page]);
  return url.href;
}
export function paletteUrl() {
  const url = new URL(pageUrl("map"));
  url.searchParams.set("add", "1");
  return url.href;
}
export function bulletinUrl() {
  const url = new URL(pageUrl("home"));
  url.searchParams.set("example", "bulletin");
  return url.href;
}

export function sceneUrl(place, scene = "city", from = location.href) {
  const url = new URL(from);
  url.hash = scene;
  if (place) url.searchParams.set("place", place);
  else url.searchParams.delete("place");
  return url.href;
}
