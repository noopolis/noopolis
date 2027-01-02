import { unlitFloorInWorld, type MeshFace, type WorldFloor } from "../../../shared/layout/index.ts";
import { shotSolids, type ShotSolids } from "../layout/street-shot-solids.ts";
import { roomLevels, type ShotRoom } from "../layout/street-shot-world.ts";
import { followPose, shotPose, shotSees, type ShotMode, type ShotOffset, type ShotPick, type ShotPose, type ShotSubject, type ShotWorld, type Vec3 } from "../layout/street-shot.ts";

// Gather a floor once, then reuse the nearby faces until the subject walks three body heights.
export function cameraSolids(scale: number) {
  let nearby: { key: string; at: Vec3; solids: ShotSolids } | undefined;
  let floor: WorldFloor | undefined;
  return (key: string, at: Vec3, room?: ShotRoom, platform?: { faces: readonly MeshFace[]; y: number }): ShotSolids | undefined => {
    if (!room && !platform) return;
    if (room) key = room.building.id + "/" + room.floor;
    if (nearby?.key === key && Math.hypot(at[0] - nearby.at[0], at[2] - nearby.at[2]) < 3 * scale) return nearby.solids;
    if (room && (floor?.id !== room.building.id || floor.index !== room.floor)) floor = unlitFloorInWorld(room.building, room.floor);
    const faces = room ? floor!.faces : platform!.faces;
    const below = room ? roomLevels(room).base + .06 * scale : platform!.y + .1 * scale;
    const solids = shotSolids(faces, at, 9 * scale, below, room?.building.kind === "house" ? floor : undefined);
    nearby = { key, at, solids };
    return solids;
  };
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

function samePoint(a?: Vec3, b?: Vec3): boolean {
  return a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
}

export function cameraShots() {
  let rel: ShotPose | undefined, prefer: ShotPick | undefined;
  let previousEye: Vec3 | undefined;
  let still: { subject: ShotSubject; offset: ShotOffset; goal: ShotPose; room: ShotRoom } | undefined;
  return {
    reset() { rel = prefer = still = previousEye = undefined; },
    aim(mode: ShotMode, subject: ShotSubject, room: ShotRoom | undefined, offset: ShotOffset, dt: number,
      worldFor: () => ShotWorld, tick: () => void, guided: boolean): ShotPose | undefined {
      const { at } = subject;
      if (still && room && still.room.building === room.building && still.room.floor === room.floor &&
        subject.homePosture === still.subject.homePosture && subject.height === still.subject.height &&
        subject.heading === still.subject.heading && samePoint(at, still.subject.at) && samePoint(subject.partner, still.subject.partner) &&
        offset.yaw === still.offset.yaw && offset.tilt === still.offset.tilt && offset.zoom === still.offset.zoom) return still.goal;
      still = undefined;
      const world = worldFor();
      // A room change is a cut. Never blend across a partition or drag the last room's
      // shortened reach through the doorway.
      if (subject.homePosture && previousEye && (!world.open(...previousEye) || world.separates?.(previousEye, at))) {
        rel = prefer = undefined;
      }
      const shot = shotPose(mode, subject, world, offset, prefer);
      if (guided && !shot.reach) return;
      prefer = shot.reach ? { turn: shot.turn, reach: shot.reach, ...(shot.level && { level: true }) } : undefined;
      const aim = { eye: minus(shot.eye, at), look: minus(shot.look, at), fov: shot.fov };
      rel = rel ? followPose(rel, aim, at, dt, .35, shotSees(mode, subject, world)) : aim;
      const goal = { eye: plus(rel.eye, at), look: plus(rel.look, at), fov: rel.fov };
      if (Math.hypot(...minus(rel.eye, aim.eye)) > 1e-3 || Math.hypot(...minus(rel.look, aim.look)) > 1e-3) tick();
      else if (subject.homePosture && room) still = { subject, offset, goal, room };
      previousEye = goal.eye;
      return goal;
    },
  };
}
