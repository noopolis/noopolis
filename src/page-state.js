import { documentPage } from "./routes.js";
export const page = documentPage(new URL(location.href), document.body.dataset.page);
const prefix = "noopolis.view.v2.";
const fields = [
  "focus",
  "selected",
  "tab",
  "query",
  "zoom",
  "yaw",
  "tilt",
  "view",
  "camera",
  "autoFit",
  "tool",
  "inspectorOpen",
  "presetTab",
  "presetParent",
  "reveal",
];
const read = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
export function newState(s) {
  const state = {
    societyId: s.id,
    focus: s.id,
    selected: s.rootGroupId || s.people[0]?.id || s.teams[0]?.id || s.id,
    tab: "about",
    query: "",
    zoom: 1,
    yaw: -0.56,
    tilt: 0.28,
    view: "map",
    camera: { x: 0, y: 0 },
    autoFit: true,
    tool: "select",
    inspectorOpen: true,
    presetTab: "organizations",
    presetParent: null,
    reveal: null,
  };
  const stored = read(prefix + s.id);
  if (stored) for (const k of fields) if (Object.hasOwn(stored, k)) state[k] = stored[k];
  const openPalette = page === "map" && new URL(location.href).searchParams.get("add") === "1";
  return {
    ...state,
    page,
    ...(page === "home" ? { view: "map", focus: s.id, autoFit: true, camera: { x: 0, y: 0 }, reveal: null } : {}),
    start: "welcome",
    starterType: "society",
    ...(openPalette ? { view: "map", autoFit: true } : {}),
    shelf: openPalette,
    mobileInspector: false,
    pendingPort: null,
    navOpen: false,
    dirty: false,
  };
}
export function saveView(u) {
  if (u.societyId && u.page !== "home") write(prefix + u.societyId, Object.fromEntries(fields.map((k) => [k, u[k]])));
}
export function memoryPackets() {
  return new Map(read(prefix + "packets") || []);
}
export function savePackets(packets) {
  write(prefix + "packets", [...packets]);
}
export function firstFolderVisit(key) {
  try {
    const previous = localStorage.getItem(prefix + "folder");
    localStorage.setItem(prefix + "folder", key);
    return previous !== key;
  } catch {
    if (read(prefix + "folder") === key) return false;
    write(prefix + "folder", key);
    return true;
  }
}
