// @ts-nocheck
import { agentPose, liveNoise, mix } from "../../../contract/live-frame.ts";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import { indoorTripFraction } from "../../../shared/layout/street-clearance-path.ts";
import { busFootPose, observedFoot } from "../../../shared/layout/street-bus-walk.ts";

function transitPassenger(agent, a, b, router, child, scale, stops, recordedPlaces) {
  const base = { id: agent.id, moving: true, child, scale, stage: agent.stage };
  const mode = agent.vehicleMode || String(agent.mode || "bus").toLowerCase();
  if (agent.stage === "riding") {
    const at = agent.vehicleAt;
    return { ...base, mode, onboard: true, vehicleId: agent.vehicleId, rideId: agent.vehicleId,
      ...(at ? { at: at.slice(0, 3), heading: at[3] } : { offstage: true }) };
  }
  const requested = { line: agent.service, board: agent.board, alight: agent.alight };
  const trip = router.transitJourney(mode, a.siteId, b.siteId, requested) ||
    (stops?.has(agent.board) && stops.has(agent.alight) &&
      router.transitJourney(mode, a.siteId, b.siteId, { ...requested, board: stops.get(agent.board), alight: stops.get(agent.alight) }));
  if (!trip) return agent.at ? observedFoot(base,agent.at) : { ...base, offstage: true, unrouted: true, from: agent.from, to: agent.to, mode };
  const slot = agent.stage === "egress" || agent.physicalWalk ? null :
    recordedPlaces?.(mode, trip.board, agent.id) || router.transitQueue(mode, trip.board, agent.queueIndex);
  if (agent.stage === "waiting") {
    const { walk, ride } = trip.board;
    const at = (agent.physicalWalk && agent.at?.slice(0, 3)) || slot?.at || walk;
    return { ...base, mode: "walk", at, heading: Math.atan2(ride[2] - walk[2], ride[0] - walk[0]),
      surface: mode === "bus" ? "bus-stop" : "platform", stride: 0 };
  }
  const leaving = agent.stage === "access";
  const place = leaving ? a : b;
  if (agent.physicalWalk && agent.at) {
    const inside = place.indoor?.(leaving ? place : undefined, leaving ? undefined : place).observed?.(agent.at, scale);
    if (inside) return { ...base, ...inside };
    return observedFoot({ ...base, stride: agent.stageProgress * (leaving ? trip.access.length : trip.egress.length) }, agent.at);
  }
  const pose = busFootPose(leaving ? a : b, leaving ? trip.access : trip.egress, leaving, agent.stageProgress, scale, slot, agent.at);
  return { ...base, ...pose };
}

export function streetPose(agent, locate, router, person, scale = 1, stops, recordedPlaces) {
  if (agent.offstage) return { id: agent.id, offstage: true };
  if (!agent.moving) {
    const place = locate(agent.place, agent.id);
    return { ...place, id: agent.id, mode: "walk", child: person?.householdRole === "child",
      scale: Math.min(scale, place.interiorScale ?? scale) };
  }
  const a = locate(agent.from, agent.id), b = locate(agent.to, agent.id);
  const child = person?.householdRole === "child";
  if (agent.awaitingEntry && !agent.at && agent.stage !== "riding") {
    if (agent.stage === "egress" || agent.footStage === "egress") {
      // The rider has not obtained a position on the pavement yet.
      return { id: agent.id, offstage: true, onboard: true, vehicleId: agent.vehicleId };
    }
    return { ...a, id: agent.id, child, mode: "walk", scale: Math.min(scale, a.interiorScale ?? scale), moving: false };
  }
  if (agent.service && agent.stage) return transitPassenger(agent, a, b, router, child, scale, stops, recordedPlaces);
  if (a.inside && a.inside.id === b.inside?.id) {
    const course = a.indoor?.(a, b);
    const observed = agent.physicalWalk && agent.at && course?.observed?.(agent.at, scale, true);
    const here = observed || (course ? course(agent.progress, scale) : agentPose(agent, locate));
    return { ...here, id: agent.id, moving: true, mode: "walk", scale: here.scale ?? scale, child: person?.householdRole === "child" };
  }
  const path = router(a.siteId, b.siteId, agent.mode, agent.vehicleId ? agent : undefined);
  if (!path) return agent.at ? observedFoot({ id: agent.id, moving: true, scale, child }, agent.at)
    : { id: agent.id, offstage: true, unrouted: true, moving: true, from: agent.from, to: agent.to, mode: agent.mode };
  const t = agent.progress, lead = a.door ? indoorTripFraction : 0, tail = b.door ? indoorTripFraction : 0;
  let step;
  if (agent.physicalWalk && agent.at) {
    const interior = a.indoor?.(a).observed?.(agent.at, scale) || b.indoor?.(undefined, b).observed?.(agent.at, scale);
    step = interior || observedFoot({ stride: path.length * t }, agent.at);
  } else if (t < lead || t > 1 - tail) {
    const leaving = t < lead, end = leaving ? a : b;
    const from = leaving ? end.at : end.door, to = leaving ? end.door : end.at;
    const part = leaving ? t / lead : (t - 1 + tail) / tail;
    step = end.indoor ? end.indoor(leaving ? end : undefined, leaving ? undefined : end)(part, scale) :
      { at: mix(from, to, part), inside: end.inside, mode: "walk",
      heading: Math.atan2(to[2] - from[2], to[0] - from[0]), stride: part * Math.hypot(to[0] - from[0], to[2] - from[2]) };
    if (agent.at && !end.inside) step = observedFoot(step, agent.at);
  } else {
    const progress = (t - lead) / (1 - lead - tail);
    const offset = (child ? .64 : liveNoise(agent.id, "spacing") * .16) * scale;
    const fraction = agent.mode === "walk" ? progress - Math.sin(Math.PI * progress) * Math.min(.05, offset / path.length) : progress;
    step = path.at(fraction);
    step.stride = fraction * path.length;
    if (agent.at && (step.mode === "walk" || agent.footStage)) {
      // Leave room for a child beside their escort on the same physical sidewalk.
      const spread = child ? .24 * scale * Math.sin(Math.PI * progress) : 0;
      step = observedFoot(step, agent.at, spread);
    }
    if (step.mode !== "walk" && agent.route) step.rideId = agent.route + "/" + (agent.departedAt ?? "") + "/" + (step.rideId || step.mode);
  }
  const distance = (t - lead) / (1 - lead - tail) * path.length;
  const bay = agent.footStage ? (agent.footStage === "access" ? agent.from : agent.to) : path.driveRange && (distance < path.driveRange.start ? agent.from :
    distance > path.driveRange.end ? agent.to : undefined);
  return { ...step, id: agent.id, moving: true, child, scale: step.scale ?? scale,
    ...(agent.vehicleId && { vehicleId: agent.vehicleId, parkingPlace: bay }) };
}

export function streetServices(router, distance, scale) {
  if (!Number.isFinite(distance)) return [];
  return router.services.map(({ id, mode, path }) => {
    const phase = distance / path.length + liveNoise(id);
    return { ...path.at(phase - Math.floor(phase)), id, mode, scale };
  });
}

// The optional overlay draws the same edges the path finder traverses, with scene depth.
export function walkwayMesh(router) {
  const mesh = cityMesh();
  for (const { from, to, surface } of router.walkways) {
    const dx = to[0] - from[0], dz = to[2] - from[2], length = Math.hypot(dx, dz);
    if (!length) continue;
    const x = -.10 * dz / length, z = .10 * dx / length;
    const corner = (at, k) => [at[0] + k * x, at[1] + .045, at[2] + k * z];
    mesh.face([corner(from, 1), corner(to, 1), corner(to, -1), corner(from, -1)], surface === "crossing" ? "#e5aa60" : "#78c9a5");
  }
  return mesh;
}
