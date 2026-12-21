import { lookModel, lookWhole } from "./body-look-models.ts";
import type { BodyPart, BodyTraffic, SeatedRider } from "./body-parts.ts";
import { robotSeatHeight } from "../layout/index.ts";
import type { CityMesh } from "./city-mesh.ts";

// Behind glazing the small details of moving hands and faces vanish first.
// Keep the rider's own assembled model until a head is only a few pixels wide.
const sharedHeight = 58;
export const cabinDetailHeight = 100;

const spans = new WeakMap<CityMesh, readonly [number, number]>();
export function riderSpan(mesh: CityMesh): readonly [number, number] {
  let span = spans.get(mesh);
  if (!span) {
    let low = Infinity, high = -Infinity;
    for (let index = 1; index < mesh.vertices.length; index += 6) {
      low = Math.min(low,mesh.vertices[index]!);
      high = Math.max(high,mesh.vertices[index]!);
    }
    span = [low,high];
    spans.set(mesh,span);
  }
  return span;
}

// Keep the contact with the seat unchanged and fit the shared mesh inside
// the same vertical clearance as the original seated model.
function sharedPlace(rider: SeatedRider, mesh: CityMesh, scale: number): Pick<BodyPart, "mesh" | "at" | "scale"> {
  const [low, high] = riderSpan(rider.fallbackMesh), [base, top] = riderSpan(mesh);
  const seat = robotSeatHeight / rider.look!.scale, contact = robotSeatHeight / scale;
  const fit = Math.min((seat-low)/(contact-base), (high-seat)/(top-contact));
  const [x = 0,y = 0,z = 0] = rider.at;
  return { mesh, at: [x,y+rider.scale*(seat-contact*fit),z], scale: rider.scale*fit };
}

export function appendPassengers(out: (BodyPart | BodyTraffic)[], item: BodyTraffic, detailed: Map<SeatedRider, BodyPart[]> | undefined,
  unitAt: (at: SeatedRider["at"]) => number, selected?: string | null): void {
  let focused = !!selected && (item.id === selected || item.driver === selected);
  const cabin = !!item.canopy?.mesh.surfaceData;
  for (const rider of item.riders ?? []) {
    if (selected && rider.id === selected) focused = true;
    const parts = detailed?.get(rider);
    if (parts) {
      // The vehicle's roof already casts the shadow. Don't repeat its passengers
      // in the depth pass. Riders on a bicycle or open boat still cast shadows.
      if (cabin) for (const part of parts) part.cabin = true;
      out.push(...parts);
      continue;
    }
    const { look, id, at, heading } = rider;
    const shared = cabin && rider.rest?.kind !== "transit" && id !== selected && look?.look === "person" && unitAt(at)*rider.scale*1.2 < sharedHeight
      ? lookModel("person", "", "seated", look.child) : undefined;
    out.push({
      ...(shared ? sharedPlace(rider,lookWhole(shared),shared.scale) : { mesh: rider.fallbackMesh, at, scale: rider.scale }), id, cabin,
      turn: heading === undefined ? item.turn : [Math.cos(heading), Math.sin(heading)],
      step: 0, ink: rider.ink, rig: rider.posture === "riding" ? item.riderRig : undefined, ...(look && { palette: look.palette }), ...(item.alpha !== undefined && { alpha: item.alpha }),
    });
  }
  if (item.canopy) {
    const alpha = (focused ? Math.min(item.canopy.alpha, .14) : item.canopy.alpha) * (item.alpha ?? 1);
    out.push({ mesh: item.canopy.mesh, id: (item.id ?? "vehicle") + "/canopy", at: item.at, scale: item.scale,
      turn: item.turn, step: 0, ink: item.ink, alpha, rig: item.rig });
  }
}
