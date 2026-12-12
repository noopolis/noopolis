// One reading of the page for the debug panel: the project, the dock, the camera, the cursor and the selection, with
// the pointer that opens it again. The design hash and preset cost a pass over the design, so only Copy asks for them.
import type { WorldCamera, WorldPoint, WorldPose, WorldProbe } from "../../worlds/contract/index.ts";
import { readDock, worldSpace, type DebugHost } from "./debug-host.ts";
import { designHash, POINTER_VERSION, pointerUrl, type DebugPointer } from "./pointer.ts";
import type { DebugReading } from "./pointer-text.ts";
import { presetOf } from "./restore.ts";

export interface Picked { probe: WorldProbe; point?: readonly [number, number] | undefined }

const poseOf = (c: WorldCamera): WorldPose => ({
  focus: c.focus, yaw: c.yaw, tilt: c.tilt, zoom: c.zoom, pan: c.pan, anchor: c.anchor, plan: c.plan,
  cutaway: c.cutaway, floorPlace: c.floorPlace, floor: c.floor, room: c.room,
});

export function takeReading(host: DebugHost, picked: Picked | null, cursor: WorldPoint | null, full = false): DebugReading | null {
  const project = host.project();
  if (!project) return null;
  const world = host.world(), camera = world?.camera() ?? null, dock = readDock(), space = worldSpace();
  const ground = cursor && world?.ground(cursor);
  const pointer: DebugPointer = {
    version: POINTER_VERSION, project: project.id, name: project.name, city: world?.city ?? undefined, tick: dock.tick,
    blend: !dock.running && dock.blend !== undefined && dock.blend < 1 ? dock.blend : undefined,
    pose: camera ? poseOf(camera) : undefined, viewport: [innerWidth, innerHeight],
    canvas: space ? [space.clientWidth, space.clientHeight] : undefined,
    selection: picked ? { kind: picked.probe.kind, id: picked.probe.id, point: picked.point, at: picked.probe.at } : undefined,
    ...(full && { template: presetOf(host, project), design: designHash(project) }),
  };
  return {
    pointer, projectName: project.name, dock, camera, selection: picked?.probe ?? null, url: pointerUrl(location.href, pointer),
    cursor: ground ? { at: ground, geo: world?.geo(ground[0], ground[2]) ?? null } : null,
  };
}
