// The page's view state across visits: what a page opens with, and the camera, focus and panels each
// project keeps in session storage.
import { STORAGE, homeOrbit, focusSkin, type Society } from "@noopolis/model";
import { cityLayout, skins } from "../worlds/contract/index.ts";
import {
  documentPage, initialView, readMoment, type BuilderPage, type CanvasView, type MemoryPacket, type ProjectView, type ViewState,
} from "../workbench/shared/index.ts";

export const canvasViews: Record<string, CanvasView> = {
  "#world": "3d",
  "#canvas": "map",
  "#split": "split",
  "#2d": "map",
  "#3d": "3d",
  ...Object.fromEntries(skins.all.map((skin): [string, CanvasView] => ["#" + skin.id, "3d"])),
};
const prefix = "noopolis.view.v2.";
const NEW_OFFER = "noopolis.new-offer";

/** Marks a freshly created project so its optional start choice card offers once across SPA or file:// page loads. */
export function markNewOffer(id: string): void {
  try { sessionStorage.setItem(NEW_OFFER, id); } catch { /* session storage is optional */ }
}

function takeNewOffer(id: string): boolean {
  try {
    if (sessionStorage.getItem(NEW_OFFER) !== id) return false;
    sessionStorage.removeItem(NEW_OFFER);
    return true;
  } catch { return false; }
}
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
  "hideDistrictTitles",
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
  "outline",
  "presetTab",
  "presetParent",
  "reveal",
] as const;

// The view fields saved for one project, as saveView wrote them.
type StoredView = Partial<Pick<ProjectView, (typeof fields)[number]>>;

// The view a page opens with. Home and About carry no project fields.
export type PageView = Partial<ViewState> & Pick<ViewState, "page">;

const read = (key: string): unknown => {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown): void => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch { /* session storage is optional */ }
};
// This page wrote the saved view; anything else under the key reads as none.
const readView = (id: string): StoredView | null => {
  const stored = read(prefix + id);
  return stored && typeof stored === "object" ? (stored as StoredView) : null;
};

const HOME_STARTS = new Set(["new", "society", "organization", "team", "society-review", "organization-review", "team-review", "presets", "folder", "saved", "projects"]);

export function newState(s: Society | null | undefined, page: BuilderPage = documentPage(new URL(location.href))): PageView {
  if (page === "home" || page === "about" || !s) {
    const requested = page === "home" ? new URL(location.href).searchParams.get("start") : null;
    const start = requested && HOME_STARTS.has(requested)
      ? (requested === "projects" ? "saved" : requested)
      : page === "home" && location.hash === "#saved-projects"
        ? "saved"
        : "welcome";
    return { page, societyId: s?.id, start, starterType: "picks", navOpen: false, dirty: false };
  }
  const stored = readView(s.id);
  const address = new URL(location.href).searchParams.get("place");
  const focus = address || stored?.focus,
    scene = focusSkin(s, focus),
    spatial = scene !== "hierarchy";
  const home = skins.get(scene)?.camera(s) ?? skins.resolve(s).camera(s);
  const state: ProjectView = initialView(s, home);
  if (stored) for (const k of fields) if (Object.hasOwn(stored, k)) Object.assign(state, { [k]: stored[k] });
  if (stored?.view === "map" && !stored.canvasZoom) {
    state.canvasZoom = stored.zoom || 1;
    state.zoom = 1;
  }
  if (spatial && stored && stored.cityVersion !== 2) {
    state["cityVersion"] = 2;
    const oldCity = scene === "city" && stored.cityVersion === 1;
    if (oldCity) {
      // The old doorway had its own coordinate system. Reframe that address on the street.
      const places = cityLayout(s).places;
      const place = places.get((stored.focus === s.id ? s.rootGroupId : stored.focus) ?? "");
      if (stored.view === "3d" && place)
        Object.assign(state, { cityFloorPlace: place.id, zoom: 1, orbitPan: { x: 0, y: 0 } });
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
  const openWorldBuilder = page === "map" && new URL(location.href).searchParams.get("builder") === "world";
  const openPalette = !openWorldBuilder && page === "map" && new URL(location.href).searchParams.get("add") === "1";
  // The home's World settings and Session settings links open the project with its outline or its run setup.
  const panel = page === "map" ? new URL(location.href).searchParams.get("panel") : null;
  const view = page === "map" && canvasViews[location.hash];
  const place = page === "map" && new URL(location.href).searchParams.get("place");
  const linkedPlace = place && (place === s.id || s.teams.some((t) => t.id === place)) && place !== state.focus;
  // A saved What changed? moment opens with its person selected; the person sheet opens their evidence.
  const moment = page === "map" ? readMoment(location.href) : null;
  const momentPerson = moment && s.people.some((p) => p.id === moment.person) ? moment.person : null;
  return {
    ...state,
    page,
    ...(page === "map" && takeNewOffer(s.id) ? { cityTourOffer: true } : {}),
    ...(view ? { view } : {}),
    ...(linkedPlace
      ? {
          focus: place,
          selected: place,
          cityFloor: 0,
          cityFloorPlace: null,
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
    ...(panel === "outline" ? { outline: true } : {}),
    sessionSettingsOpen: panel === "session",
    shelf: openPalette,
    ...(momentPerson ? { selected: momentPerson } : {}),
    inspectorOpen: page === "library" || openWorldBuilder ? false : !!momentPerson || !!state.inspectorOpen,
    sessionActivityOpen: false,
    worldBuilderOpen: openWorldBuilder,
    liveRunOpen: false,
    chatOpen: null,
    // Narrow screens show the sheet only when asked; a saved moment asks.
    mobileInspector: !!momentPerson,
    pendingPort: null,
    navOpen: false,
    dirty: false,
  };
}

export function saveView(u: ViewState): void {
  if (u.societyId && !["home", "about"].includes(u.page))
    write(prefix + u.societyId, Object.fromEntries(fields.map((k) => [k, u[k]])));
}

export function memoryPackets(): Map<string, MemoryPacket> {
  const saved = read(prefix + "packets");
  // This page wrote the packets as [key, packet] pairs.
  return new Map(Array.isArray(saved) ? (saved as [string, MemoryPacket][]) : []);
}

export function savePackets(packets: Map<string, MemoryPacket>): void {
  write(prefix + "packets", [...packets]);
}

export function forgetProjectView(ui: ViewState, id: string): void {
  if (ui.societyId === id) ui.societyId = null;
  try {
    sessionStorage.removeItem(prefix + id);
  } catch { /* session storage is optional */ }
  for (const key of ui.memories.keys()) if (key.startsWith(id + "/")) ui.memories.delete(key);
  savePackets(ui.memories);
}

export function bindWorkspaceSession(
  dialog: HTMLDialogElement, ui: ViewState, reload: () => void, society: () => Society | null | undefined,
): void {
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
