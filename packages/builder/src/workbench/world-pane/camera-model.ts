// The police station's camera pages as data: which page opens from which, and what one feed shows a viewer.
// A feed shows only what the run really holds: the people the live frame puts at the camera's place. Nothing is
// invented; with no frame yet the feed says it is waiting for the run.
import { cameraCanView, cameraRoleOf, type Camera, type CameraRoleId, type CameraService, type Society } from "@noopolis/model";
import type { ReadingFrame } from "../shared/index.ts";

export type CameraPage = "station" | "feeds" | "placement" | "access" | "feed";

/** The heading and subheading of a camera page, as the board words them. `who` names the watcher ("Operator"). */
export function cameraTitles(page: CameraPage, project: Society, cameraId: string | null, who: string): [string, string] {
  const service = project.cameras;
  const place = project.teams.find((team) => team.id === service?.stationId)?.name ?? "Station";
  const camera = service?.cameras.find((entry) => entry.id === cameraId);
  if (page === "station") return ["Police station", `${place} · Organization services`];
  if (page === "feeds") return ["Camera wall", `${who} · Simulated scenes`];
  if (page === "placement") return ["Camera locations", "Station · Select a simulated camera"];
  if (page === "access") return ["Feed access", "Police station · Simulated cameras"];
  return [camera ? (camera.active ? `${camera.name} camera` : "Inactive camera") : "Camera", `${who} · Simulated scene`];
}
/** The page a back chevron returns to; the station returns to the Services page. */
export const CAMERA_PARENT: Record<CameraPage, CameraPage | "services"> = {
  station: "services", feeds: "station", placement: "station", access: "station", feed: "feeds",
};
export const isCameraPage = (page: string): page is CameraPage => page in CAMERA_PARENT;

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

/** Who is watching, in a word for the panel's subheading. */
export function watcherLabel(project: Society, watching: Watching, roleNames: Record<CameraRoleId, string>): string {
  if (watching.kind === "designer") return "Designer";
  if (watching.kind === "preview") return roleNames[watching.role];
  const person = project.people.find((entry) => entry.id === watching.personId);
  return person && project.cameras ? roleNames[watchRole(project.cameras, watching)] : "Resident";
}

/** The clockwise turn from "up" on screen of a plan direction, on a map w by h metres drawn in a box of `size` pixels. */
export function turn([fx, fz]: readonly [number, number], size: { w: number; h: number } | null, w: number, h: number): number {
  return size && size.w > 0 && size.h > 0 ? Math.atan2(fx * size.w / w, fz * size.h / h) : Math.atan2(fx, fz);
}

/** How long the world's camera has stood still and free, counted in drawn frames. */
export interface FreeStill { camera: string; frames: number }
/** The next count, from the pane's own data attributes. An open building, an eye in a room or a flight under way is not
 *  the city view the viewer left, however still it stands, so it starts the count over. */
export function freeStill(last: FreeStill, pane: Readonly<DOMStringMap> | undefined): FreeStill {
  const free = !!pane && !pane["cutaway"] && pane["cameraLow"] === undefined && !pane["cameraTransition"];
  const camera = free ? pane["camera"] ?? "" : "";
  return { camera, frames: camera && camera === last.camera ? last.frames + 1 : 0 };
}
