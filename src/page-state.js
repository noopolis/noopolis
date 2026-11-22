import { documentPage } from "./routes.js";
import { STORAGE } from "./model.js";
import { homeOrbit, projectCamera } from "./orbit-camera.js";
import { hasCity } from "./city-layout.js";
export const page = documentPage(new URL(location.href), document.body.dataset.page);
export const canvasViews = { "#2d": "map", "#3d": "3d", "#city": "3d" };
const prefix = "noopolis.view.v2.";
const fields = [
  "focus",
  "selected",
  "tab",
  "query",
  "zoom",
  "yaw",
  "tilt",
  "orbitPan",
  "orbitTool",
  "orbitPage",
  "orbitMembers",
  "view",
  "cityFloor",
  "cityVersion",
  "cityPlan",
  "cityPreviousTool",
  "camera",
  "canvasLayout",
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
  if (page === "home" || !s) {
    return { page, societyId: s?.id, start: "welcome", starterType: "society", navOpen: false, dirty: false };
  }
  const city = hasCity(s);
  const home = city ? { yaw: -.65, tilt: .64 } : projectCamera(s);
  const state = {
    societyId: s.id,
    focus: s.id,
    selected: s.rootGroupId || (city ? s.id : s.people[0]?.id || s.teams[0]?.id || s.id),
    tab: "about",
    query: "",
    zoom: 1,
    orthographic: false,
    ...home,
    orbitPan: { x: 0, y: 0 },
    orbitTool: "orbit",
    orbitPage: 0,
    orbitMembers: false,
    view: city ? "3d" : "map",
    cityFloor: 0,
    cityVersion: 1,
    cityPlan: false,
    cityPreviousTool: null,
    camera: { x: 0, y: 0 },
    canvasLayout: 2,
    autoFit: true,
    tool: "select",
    inspectorOpen: !city,
    presetTab: "organizations",
    presetParent: null,
    reveal: null,
  };
  const stored = read(prefix + s.id);
  if (stored) for (const k of fields) if (Object.hasOwn(stored, k)) state[k] = stored[k];
  if (city && stored && !stored.cityVersion && (!location.hash || location.hash === "#city"))
    Object.assign(state, { view: "3d", focus: s.id, selected: s.id, inspectorOpen: false, zoom: 1, ...home, orbitPan: {x: 0, y: 0} });
  if (home.orthographic && stored?.yaw === homeOrbit.yaw && stored.tilt === homeOrbit.tilt) Object.assign(state, home);
  if (stored && stored.canvasLayout !== 2) Object.assign(state, { canvasLayout: 2, autoFit: true });
  const openPalette = page === "map" && new URL(location.href).searchParams.get("add") === "1";
  const view = page === "map" && canvasViews[location.hash];
  const place = city && location.hash === "#city" && new URL(location.href).searchParams.get("place");
  const linkedPlace = place && (place === s.id || s.teams.some((t) => t.id === place)) && place !== state.focus;
  return {
    ...state,
    page,
    ...(view === "3d" && state.view !== view ? { view, zoom: 1, ...home, orbitPan: { x: 0, y: 0 } } : {}),
    ...(view === "map" && state.view !== view ? { view, autoFit: true } : {}),
    ...(linkedPlace ? { view: "3d", focus: place, selected: place, cityFloor: 0, cityPlan: false, orbitTool: "orbit", zoom: 1, ...home, orbitPan: {x: 0, y: 0} } : {}),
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
export function forgetProjectView(ui, id) {
  if (ui.societyId === id) ui.societyId = null;
  try {
    sessionStorage.removeItem(prefix + id);
  } catch {}
  for (const key of ui.memories.keys()) if (key.startsWith(id + "/")) ui.memories.delete(key);
  savePackets(ui.memories);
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

export function bindWorkspaceSession(dialog, ui, reload, society) {
  let pending = false;
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE) return;
    if (dialog.open) pending = true;
    else reload();
  });
  dialog.addEventListener("close", () => {
    if (pending && !dialog.open) {
      pending = false;
      reload();
    }
  });
  window.addEventListener("pagehide", () => saveView(ui));
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    Object.assign(ui, newState(society()), { memories: memoryPackets() });
    reload();
  });
}
