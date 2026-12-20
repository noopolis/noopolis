// The police station's camera pages as data: which page opens from which, and what one feed shows a viewer.
// A feed shows only what the run really holds: the people the live frame puts at the camera's place. Nothing is
// invented; with no frame yet the feed says it is waiting for the run.
import { cameraCanView, cameraRoleOf, type Camera, type CameraRoleId, type CameraService } from "@noopolis/model";
import type { ReadingFrame } from "./instrument-readings.ts";

export type CameraPage = "station" | "feeds" | "placement" | "access" | "feed";

export const CAMERA_TITLES: Record<CameraPage, [string, string]> = {
  station: ["Organization services", "Police station"],
  feeds: ["Camera wall", "Simulated cameras"],
  placement: ["Camera locations", "Station · Select a simulated camera"],
  access: ["Feed access", "Simulated cameras"],
  feed: ["Camera feed", "Simulated camera"],
};
/** The page a back chevron returns to; the station returns to the Services page. */
export const CAMERA_PARENT: Record<CameraPage, CameraPage | "services"> = {
  station: "services", feeds: "station", placement: "station", access: "station", feed: "feeds",
};
export const isCameraPage = (page: string): page is CameraPage => page in CAMERA_TITLES;

export type FeedView =
  | { kind: "denied" }
  | { kind: "offline" }
  | { kind: "waiting" }
  | { kind: "live"; here: string[]; arriving: number; tick: number; time: string };

/** What a viewer in `role` sees of one camera: nothing when the role cannot watch, a stopped feed when it is off. */
export function feedView(service: CameraService, camera: Camera, role: CameraRoleId, frame: ReadingFrame | null): FeedView {
  if (!cameraCanView(service, role)) return { kind: "denied" };
  if (!camera.active) return { kind: "offline" };
  if (!frame) return { kind: "waiting" };
  const here = frame.agents.filter((agent) => !agent.moving && agent.place === camera.placeId).map((agent) => agent.id);
  const arriving = frame.agents.filter((agent) => agent.moving && agent.to === camera.placeId).length;
  return { kind: "live", here, arriving, tick: frame.tick, time: frame.time };
}

/** A stable spot for one person in a feed's 100 by 60 picture, from their id alone, so a person keeps their place between frames. */
export function feedSpot(id: string, index: number): { x: number; y: number } {
  let hash = 2166136261;
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  const h = (hash >>> 0) % 997;
  const columns = 6;
  const col = index % columns, row = Math.floor(index / columns);
  return { x: 10 + col * 15 + (h % 5), y: 14 + row * 14 + ((h >> 3) % 4) };
}

/** Who is watching the wall. The designer edits the station and watches nothing; a role preview is the designer
 *  trying a role out; a resident is a person of the simulated world, whose duty alone decides what they may do. */
export type Watching =
  | { kind: "designer" }
  | { kind: "preview"; role: CameraRoleId }
  | { kind: "resident"; personId: string | null };

export const DESIGNER: Watching = { kind: "designer" };

/** The role a watcher holds: residents hold their duty role, unassigned ones and the designer hold none (public). */
export function watchRole(service: CameraService, watching: Watching): CameraRoleId {
  if (watching.kind === "preview") return watching.role;
  if (watching.kind === "resident" && watching.personId) return cameraRoleOf(service, watching.personId);
  return "public";
}

/** Only the designer, alone or previewing a role, edits the station: a resident cannot grant themselves anything. */
export const mayEditStation = (watching: Watching): boolean => watching.kind !== "resident";
