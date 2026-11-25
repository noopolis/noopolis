import { documentPage } from "./routes.js";
import { STORAGE } from "./model.js";
import { homeOrbit } from "./orbit-camera.js";
import { rendererRegistry } from "./renderers/index.js";
import { cityLayout } from "./city-layout.js";
import { focusSkin, skinCatalog } from "./scene-kind.js";
export const canvasViews = {
  "#world": "3d",
  "#canvas": "map",
  "#split": "split",
  "#2d": "map",
  "#3d": "3d",
  ...Object.fromEntries(skinCatalog.map((skin) => ["#" + skin.id, "3d"])),
};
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
  "cameraTool",
  "cityTourSeen",
  "orbitPage",
  "orbitMembers",
  "view",
  "cityFloor",
  "cityFloorPlace",
  "cityScope",
  "cityTarget",
  "cityAnchor",
  "buildingFloor",
  "buildingRoom",
  "summitCamera",
  "mountedSkin",
  "cityVersion",
  "cityPlan",
  "camera",
  "canvasZoom",
  "canvasSize",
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
export function newState(s, page = documentPage(new URL(location.href))) {
  if (page === "home" || page === "bulletin" || !s) {
    return { page, societyId: s?.id, start: "welcome", starterType: "society", navOpen: false, dirty: false };
  }
  const stored = read(prefix + s.id);
  const address = new URL(location.href).searchParams.get("place");
  const focus = address || stored?.focus,
    scene = focusSkin(s, focus),
    spatial = scene !== "hierarchy";
  const home = rendererRegistry.get(scene).camera(s);
  const state = {
    societyId: s.id,
    focus: s.id,
    selected: s.rootGroupId || s.id,
    tab: "about",
    query: "",
    zoom: 1,
    canvasZoom: 1,
    canvasSize: null,
    orthographic: false,
    ...home,
    orbitPan: { x: 0, y: 0 },
    cameraTool: "pan",
    cityTourSeen: false,
    orbitPage: 0,
    orbitMembers: false,
    view: "3d",
    cityFloor: 0,
    cityVersion: 2,
    cityScope: null,
    cityFloorPlace: null,
    cityTarget: null,
    cityAnchor: null,
    buildingFloor: null,
    buildingRoom: null,
    mountedSkin: null,
    summitCamera: null,
    cityPlan: false,
    camera: { x: 0, y: 0 },
    canvasLayout: 2,
    autoFit: true,
    tool: "select",
    inspectorOpen: false,
    presetTab: "organizations",
    presetParent: null,
    reveal: null,
  };
  if (stored) for (const k of fields) if (Object.hasOwn(stored, k)) state[k] = stored[k];
  if (stored?.view === "map" && !stored.canvasZoom) {
    state.canvasZoom = stored.zoom || 1;
    state.zoom = 1;
  }
  if (spatial && stored && stored.cityVersion !== 2) {
    state.cityVersion = 2;
    const oldCity = scene === "city" && stored.cityVersion === 1;
    if (oldCity) {
      // The old doorway had its own coordinate system. Reframe that address on the street.
      const places = cityLayout(s).places;
      if (
        stored.view === "3d" &&
        (places.has(stored.focus) || (stored.focus === s.id && places.has(s.rootGroupId)))
      )
        Object.assign(state, { zoom: 1, orbitPan: { x: 0, y: 0 } });
    } else if ((!location.hash && stored.view !== "map") || canvasViews[location.hash] === "3d") {
      Object.assign(state, {
        view: "3d",
        focus: s.id,
        selected: s.rootGroupId || s.id,
        inspectorOpen: false,
        zoom: 1,
        ...home,
        orbitPan: { x: 0, y: 0 },
      });
    }
  }
  if (home.orthographic && stored?.yaw === homeOrbit.yaw && stored.tilt === homeOrbit.tilt)
    Object.assign(state, home);
  if (stored && stored.canvasLayout !== 2) Object.assign(state, { canvasLayout: 2, autoFit: true });
  const openPalette = page === "map" && new URL(location.href).searchParams.get("add") === "1";
  const view = page === "map" && canvasViews[location.hash];
  const place = page === "map" && new URL(location.href).searchParams.get("place");
  const linkedPlace = place && (place === s.id || s.teams.some((t) => t.id === place)) && place !== state.focus;
  return {
    ...state,
    page,
    ...(view ? { view } : {}),
    ...(linkedPlace
      ? {
          focus: place,
          selected: place,
          cityFloor: 0,
          buildingRoom: null,
          buildingFloor: null,
          cityTarget: null,
          cityScope: null,
          cityAnchor: null,
          cityPlan: false,
          zoom: 1,
          ...home,
          orbitPan: { x: 0, y: 0 },
        }
      : {}),
    shelf: openPalette,
    inspectorOpen: page === "marketplace" ? false : state.inspectorOpen,
    mobileInspector: false,
    pendingPort: null,
    navOpen: false,
    dirty: false,
  };
}
export function saveView(u) {
  if (u.societyId && u.page !== "home" && u.page !== "bulletin")
    write(prefix + u.societyId, Object.fromEntries(fields.map((k) => [k, u[k]])));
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
