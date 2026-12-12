// Drawn instances of the street's still props (the applause's lit rooms and window leaves), kept from frame to frame:
// a prop is built once per model and size, and only moved or turned after (a window leaf swinging), so a block of open
// windows costs next to nothing to hold.
import type { TrafficInstance } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";

interface Built { pose: StreetPose; seen: number; items: TrafficInstance[] }

const still = (a: StreetPose, b: StreetPose): boolean => a === b || (a.heading === b.heading &&
  a.at?.[0] === b.at?.[0] && a.at?.[1] === b.at?.[1] && a.at?.[2] === b.at?.[2]);

// The same prop's instances moved to `pose`: its place and heading, the rest (its mesh above all) as built.
const moved = (items: readonly TrafficInstance[], pose: StreetPose): TrafficInstance[] => items.map((item) => {
  const heading = pose.heading ?? 0;
  return { ...item, at: pose.at ?? item.at, heading, turn: [Math.cos(heading), Math.sin(heading)], ...(item.fleet && { fleet: { ...item.fleet, pose } }) };
});

/** Turns a frame's props into drawn instances with `build`, reusing each one's instances while it holds still. */
export function propInstances(): (props: readonly StreetPose[], build: (poses: readonly StreetPose[]) => TrafficInstance[]) => TrafficInstance[] {
  const built = new Map<string, Built>();
  let frame = 0;
  return (props, build) => {
    const out: TrafficInstance[] = [];
    frame++;
    for (const pose of props) {
      let kept = built.get(pose.id);
      if (!kept || kept.pose.vehicleModel !== pose.vehicleModel || kept.pose.scale !== pose.scale) built.set(pose.id, kept = { pose, seen: frame, items: build([pose]) });
      else if (!still(kept.pose, pose)) [kept.pose, kept.items] = [pose, moved(kept.items, pose)];
      kept.seen = frame;
      for (const item of kept.items) out.push(item);
    }
    if (built.size > props.length) for (const [id, kept] of built) if (kept.seen !== frame) built.delete(id);
    return out;
  };
}
