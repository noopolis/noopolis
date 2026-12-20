// The police station camera service (Design-Board v33 station, feeds, placement, access): simulated cameras at
// places, who may watch and who may switch them, and the pure edits and permission checks over them. A feed is a
// read only view of the live frame; nothing here changes the run or the engine.
import { z } from "zod";

export const cameraRoleIds = ["operator", "dispatcher", "reporter", "public"] as const;
export type CameraRoleId = (typeof cameraRoleIds)[number];
export const cameraRoleNames: Record<CameraRoleId, string> = { operator: "Operator", dispatcher: "Dispatcher", reporter: "Reporter", public: "Public" };

export const cameraSchema = z.object({ id: z.string().min(1).max(64), name: z.string().min(1).max(80), placeId: z.string().min(1), active: z.boolean(),
  /** What the feed shows: the place from above (default), or its front desk and a plant at eye level, where the place has them. */
  view: z.enum(["overhead", "desk"]).optional() });
export const cameraRoleSchema = z.object({ id: z.enum(cameraRoleIds), view: z.boolean(), control: z.boolean() });
export const cameraServiceSchema = z.object({
  /** The place that runs the service: the police station. */
  stationId: z.string().min(1),
  cameras: z.array(cameraSchema).max(64),
  roles: z.array(cameraRoleSchema).max(4),
  /** Who holds a station role, by person id. Anyone not listed is Public. */
  duty: z.record(z.string(), z.enum(cameraRoleIds)),
  /** Which feeds show full local detail to a viewer: only the active cameras, or every camera. */
  detail: z.enum(["active", "all"]),
});
export type Camera = z.infer<typeof cameraSchema>;
export type CameraRole = z.infer<typeof cameraRoleSchema>;
export type CameraService = z.infer<typeof cameraServiceSchema>;

/** A project that may hold the service. Structural, so the schema file need not import the whole society. */
export interface CameraHost { teams: readonly { id: string; name: string }[]; people: readonly { id: string; name: string }[]; cameras?: CameraService | undefined }

/** The board's permission matrix: operators view and control, dispatchers only view, reporters and the public neither. */
export const defaultCameraRoles = (): CameraRole[] => [
  { id: "operator", view: true, control: true }, { id: "dispatcher", view: true, control: false },
  { id: "reporter", view: false, control: false }, { id: "public", view: false, control: false },
];

/** A fresh service at `stationId`, with no cameras yet. */
export function newCameraService(stationId: string): CameraService {
  return { stationId, cameras: [], roles: defaultCameraRoles(), duty: {}, detail: "active" };
}

const rolePermission = (service: CameraService, role: CameraRoleId): CameraRole =>
  service.roles.find((entry) => entry.id === role) ?? { id: role, view: false, control: false };
export const cameraCanView = (service: CameraService, role: CameraRoleId): boolean => rolePermission(service, role).view;
/** Control means switching a camera on and off. Only a role that may view can control. */
export const cameraCanControl = (service: CameraService, role: CameraRoleId): boolean => rolePermission(service, role).control && rolePermission(service, role).view;
export const cameraRoleOf = (service: CameraService, personId: string): CameraRoleId => service.duty[personId] ?? "public";

export const activeCameras = (service: CameraService): Camera[] => service.cameras.filter((camera) => camera.active);

/** The cameras a role sees on its wall: none without view access; a role that controls cameras sees all of them,
 *  so it can switch one back on; the others see the active ones, plus the rest when detail is all. */
export function visibleCameras(service: CameraService, role: CameraRoleId): Camera[] {
  if (!cameraCanView(service, role)) return [];
  return service.detail === "all" || cameraCanControl(service, role) ? [...service.cameras] : activeCameras(service);
}

const slug = (text: string): string => text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "camera";

/** Why the project cannot hold this service, or an empty list. Used by validateSociety. */
export function cameraProblems(host: CameraHost): string[] {
  const service = host.cameras;
  if (!service) return [];
  const places = new Set(host.teams.map((team) => team.id)), people = new Set(host.people.map((person) => person.id)), ids = new Set<string>();
  const problems: string[] = [];
  if (!places.has(service.stationId)) problems.push("The camera station is not a place of this project.");
  for (const camera of service.cameras) {
    if (!places.has(camera.placeId)) problems.push(`Camera ${camera.name} watches a place that does not exist.`);
    if (ids.has(camera.id)) problems.push(`Camera id ${camera.id} is used twice.`);
    ids.add(camera.id);
  }
  for (const person of Object.keys(service.duty)) if (!people.has(person)) problems.push(`Duty role held by ${person}, who is not in the project.`);
  return problems;
}

function need(host: CameraHost): CameraService {
  if (!host.cameras) throw Error("Set up a police station first.");
  return host.cameras;
}

export function installCameraService(host: CameraHost, stationId: string): void {
  if (!host.teams.some((team) => team.id === stationId)) throw Error("Choose a place of this project for the police station.");
  host.cameras = host.cameras ? { ...host.cameras, stationId } : newCameraService(stationId);
}

/** Adds a camera at a place and returns it. One camera per place keeps the wall readable. */
export function addCamera(host: CameraHost, placeId: string, name?: string): Camera {
  const service = need(host), place = host.teams.find((team) => team.id === placeId);
  if (!place) throw Error("Choose a place of this project for the camera.");
  if (service.cameras.some((camera) => camera.placeId === placeId)) throw Error(`${place.name} already has a camera.`);
  if (service.cameras.length >= 64) throw Error("A station runs at most 64 cameras.");
  let id = slug(name ?? place.name);
  for (let n = 2; service.cameras.some((camera) => camera.id === id); n++) id = `${slug(name ?? place.name)}-${n}`;
  const camera: Camera = { id, name: name?.trim() || place.name, placeId, active: true };
  service.cameras.push(camera);
  return camera;
}

export function removeCamera(host: CameraHost, cameraId: string): void {
  const service = need(host);
  service.cameras = service.cameras.filter((camera) => camera.id !== cameraId);
}

/** Switches a camera. `by` must be a role that controls cameras, else it throws and nothing changes. */
export function setCameraActive(host: CameraHost, cameraId: string, active: boolean, by: CameraRoleId): void {
  const service = need(host);
  if (!cameraCanControl(service, by)) throw Error(`${cameraRoleNames[by]} cannot switch cameras.`);
  const camera = service.cameras.find((entry) => entry.id === cameraId);
  if (!camera) throw Error("That camera does not exist.");
  camera.active = active;
}

export function setRolePermission(host: CameraHost, role: CameraRoleId, key: "view" | "control", on: boolean): void {
  const service = need(host);
  service.roles = cameraRoleIds.map((id) => {
    const current = rolePermission(service, id);
    if (id !== role) return current;
    const next = { ...current, [key]: on };
    // Control needs view, and removing view removes control.
    return { ...next, control: next.view && next.control };
  });
}

export function setDuty(host: CameraHost, personId: string, role: CameraRoleId | null): void {
  const service = need(host);
  if (!host.people.some((person) => person.id === personId)) throw Error("Choose a person of this project.");
  if (role === null || role === "public") delete service.duty[personId];
  else service.duty[personId] = role;
}

/** How a camera's picture is taken. Overhead is the default and is saved as no `view` at all, so an old save stays as it was. */
export function setCameraView(host: CameraHost, cameraId: string, view: NonNullable<Camera["view"]>): void {
  const camera = need(host).cameras.find((entry) => entry.id === cameraId);
  if (!camera) throw Error("That camera does not exist.");
  if (view === "overhead") delete camera.view;
  else camera.view = view;
}

export function setDetail(host: CameraHost, detail: CameraService["detail"]): void {
  need(host).detail = detail;
}

/** Forgets what a removed place or person held. */
export function pruneCameras(host: CameraHost): void {
  const service = host.cameras;
  if (!service) return;
  const places = new Set(host.teams.map((team) => team.id)), people = new Set(host.people.map((person) => person.id));
  if (!places.has(service.stationId)) { delete host.cameras; return; }
  service.cameras = service.cameras.filter((camera) => places.has(camera.placeId));
  for (const person of Object.keys(service.duty)) if (!people.has(person)) delete service.duty[person];
}
