import { smooth } from "../../../core/index.ts";
import { eyeCamera, unlitFloorInWorld, type MeshFace, type WorldFloor } from "../../../shared/layout/index.ts";
import { shotSolids, type ShotSolids } from "../layout/street-shot-solids.ts";
import { roomLevels, type ShotRoom } from "../layout/street-shot-world.ts";
import { followPose, poseAngles, shotPose, shotSees, type ShotMode, type ShotOffset, type ShotPick, type ShotPose, type ShotSubject, type ShotWorld, type Vec3 } from "../layout/street-shot.ts";

// Gather a floor once, then reuse the nearby faces until the subject walks three body heights.
export function cameraSolids(scale: number, prepared?: (room: ShotRoom) => WorldFloor | undefined) {
  let nearby: { key: string; at: Vec3; solids: ShotSolids } | undefined;
  let floor: WorldFloor | undefined;
  return (key: string, at: Vec3, room?: ShotRoom, platform?: { faces: readonly MeshFace[]; y: number }): ShotSolids | undefined => {
    if (!room && !platform) return;
    if (room) key = room.building.id + "/" + room.floor;
    if (nearby?.key === key && Math.hypot(at[0] - nearby.at[0], at[2] - nearby.at[2]) < 3 * scale) return nearby.solids;
    if (room && (floor?.id !== room.building.id || floor.index !== room.floor)) {
      const ready = room.building.kind === "house" ? prepared?.(room) : undefined;
      floor = ready?.id === room.building.id && ready.index === room.floor ? ready : unlitFloorInWorld(room.building, room.floor);
    }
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

// Keep the checked eye. On a phone the vertical lens can crop even a small
// reach sideways. Fit the head and the sweep of both hands above playback.
function phoneFrame(pose: ShotPose, subject: ShotSubject, w: number, h: number): void {
  const { at, height, sit, homePosture } = subject;
  const sleep = homePosture === "sleeping", seated = homePosture === "seated";
  // During a turn the anchor is still the seat, even as the reader stands.
  const up = sit ? 1 - smooth(.02, .98, sit.settled) : 0;
  const shift: Vec3 = sit ? [(sit.stand[0] - at[0]) * up, height * .18 * up, (sit.stand[2] - at[2]) * up] : [0, 0, 0];
  const centre = plus(at, shift);
  pose.look = plus(pose.look, shift);
  const { yaw, tilt } = poseAngles(pose);
  const camera = eyeCamera(pose.eye, yaw, tilt, pose.fov, w, h);
  const facing = Math.PI / 2 - subject.heading, turn = (sit?.facing ?? facing) - facing;
  const angle = facing + up * Math.atan2(Math.sin(turn), Math.cos(turn));
  const c = Math.cos(angle), s = Math.sin(angle);
  let expand = 1;
  function fit(front: number, back: number, side: number, bottom: number, top: number) {
    for (const f of [front, back]) for (const r of [-side, side]) for (const y of [bottom, top]) {
      const p = camera.project([centre[0] + height * (f * c - r * s), centre[1] + height * y, centre[2] + height * (f * s + r * c)]);
      expand = Math.max(expand, Math.abs(p.x - w / 2) / (w / 2 - 12),
        (h / 2 - p.y) / (h / 2 - 80), (p.y - h / 2) / (h / 2 - 166));
    }
  }
  if (sleep) fit(.5, -.24, .21, .05, .38);
  else {
    fit(.14, -.14, .13, seated ? .48 : .9, seated ? .85 : 1.26);
    fit(.38, -.08, .26, seated ? .16 : .49, seated ? .5 : .88);
  }
  if (Number.isFinite(expand) && expand > 1) pose.fov = Math.atan(expand * Math.tan(pose.fov * Math.PI / 360)) * 360 / Math.PI;
}

export function cameraShots() {
  let rel: ShotPose | undefined, prefer: ShotPick | undefined;
  let fitted: number | undefined;
  let previousEye: Vec3 | undefined;
  let still: { subject: ShotSubject; offset: ShotOffset; goal: ShotPose; room: ShotRoom; w: number; h: number } | undefined;
  return {
    reset() { rel = prefer = still = previousEye = fitted = undefined; },
    aim(mode: ShotMode, subject: ShotSubject, room: ShotRoom | undefined, offset: ShotOffset, dt: number,
      worldFor: () => ShotWorld, tick: () => void, guided: boolean, w = 0, h = 0): ShotPose | undefined {
      const { at } = subject;
      if (still && room && still.w === w && still.h === h && !subject.sit && still.room.building === room.building && still.room.floor === room.floor &&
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
      const phone = subject.homePosture && w > 0 && w <= 480 && h > 350;
      // A blend across opposite angles can take the lens through the head.
      if (phone && offset.zoom === 1 && Math.hypot(...minus(rel.eye, rel.look)) < subject.height) rel = aim;
      const goal = { eye: plus(rel.eye, at), look: plus(rel.look, at), fov: rel.fov };
      if (phone && offset.zoom === 1) {
        phoneFrame(goal, subject, w, h);
        fitted = goal.fov;
      } else if (phone && fitted) goal.fov = fitted;
      if (Math.hypot(...minus(rel.eye, aim.eye)) > 1e-3 || Math.hypot(...minus(rel.look, aim.look)) > 1e-3) tick();
      else if (subject.homePosture && room && !subject.sit) still = { subject, offset, goal, room, w, h };
      previousEye = goal.eye;
      return goal;
    },
  };
}
