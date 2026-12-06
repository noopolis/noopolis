// Installs compact Simfile 0.2 `movement_profiles` (`rest_classes`) and `places.<id>.classes` for
// mixed-solo linked groups (such as couples who commute to different workplaces then share an
// evening outing) so companions split cleanly (`no_route`) on solo commutes and rejoin automatically
// (`at_destination`) when back together at home.
import type { SimWorld } from "@noopolis/model";
import { presenceIntervals, type PlannedGroupTrip, type ResolvedNamedGroups } from "./live-groups.ts";

// Below every indoor `foot_clearance` so Simfile's `Math.max(nodeSize, diameter)` preserves tight rooms.
const FOOT_PROFILE_SIZE: [number, number, number] = [0.01, 0.01, 1.7];

function addClass(place: Record<string, unknown>, cls: string): void {
  const existing = Array.isArray(place.classes) ? (place.classes as string[]) : [];
  if (!existing.includes(cls)) place.classes = [...existing, cls];
}

function actorOwnPlaces(
  world: SimWorld,
  plannedByPerson: ReadonlyMap<string, readonly PlannedGroupTrip[]>,
  actorId: string,
): Set<string> {
  const out = new Set<string>();
  const start = world.presence?.[actorId];
  if (start) out.add(start);
  for (const trip of plannedByPerson.get(actorId) ?? []) {
    out.add(trip.from);
    out.add(trip.to);
  }
  return out;
}

/**
 * Installs minimal `rest_classes` profiles for mixed-solo linked groups. Only members who are
 * actually co-located with a partner departing on a solo trip receive a guard profile, and only
 * places visited by guarded members (plus transit hubs for goal-driven worlds) receive classes.
 */
export function installGroupRestGuards(
  world: SimWorld,
  plannedByPerson: ReadonlyMap<string, readonly PlannedGroupTrip[]>,
  resolved: ResolvedNamedGroups,
  startMinute: number,
  walkSpeed: number,
  ruleDriven: boolean,
): void {
  if (!resolved.mixedSoloGroups.size || !world.places) return;

  const memberOwn = new Map<string, Set<string>>();
  const conflictsByMember = new Map<string, Set<string>>();
  const restrictedPlaces = new Set<string>();
  const arrivalMembers = new Set<string>();

  for (const groupId of resolved.mixedSoloGroups) {
    const members = resolved.groups[groupId]?.members ?? [];
    const timelines = new Map(
      members.map((id) => {
        memberOwn.set(id, actorOwnPlaces(world, plannedByPerson, id));
        arrivalMembers.add(id);
        const start = world.presence?.[id] ?? plannedByPerson.get(id)?.[0]?.from ?? "";
        return [id, presenceIntervals(start, plannedByPerson.get(id) ?? [], startMinute, resolved.alignedTrips.get(id))] as const;
      }),
    );
    for (const mover of members) {
      for (const seg of timelines.get(mover) ?? []) {
        if (!seg.departTo) continue;
        for (const other of members) {
          if (other === mover) continue;
          for (const oSeg of timelines.get(other) ?? []) {
            if (oSeg.place !== seg.place) continue;
            const colocated = oSeg.fromMin <= seg.toMin && seg.toMin <= oSeg.toMin;
            if (!colocated) continue;
            const sameDeparture = oSeg.departTo === seg.departTo && Math.abs(oSeg.toMin - seg.toMin) <= 2;
            // A companion leaving for a place this member also plans to visit is no conflict: blocking it would
            // forbid the member's own goal there.
            if (sameDeparture || memberOwn.get(other)?.has(seg.departTo)) continue;
            let set = conflictsByMember.get(other);
            if (!set) {
              set = new Set<string>();
              conflictsByMember.set(other, set);
            }
            set.add(seg.departTo);
            restrictedPlaces.add(seg.departTo);
          }
        }
      }
    }
  }
  if (!restrictedPlaces.size) return;

  const guardedMembers = new Set(conflictsByMember.keys());
  const allowedByGuarded = new Set<string>();
  for (const member of guardedMembers) {
    for (const place of memberOwn.get(member) ?? []) allowedByGuarded.add(place);
  }
  if (!ruleDriven) {
    for (const service of Object.values(world.services ?? {})) {
      for (const stop of service.stops ?? []) {
        if (typeof stop.id === "string" && Object.hasOwn(world.places, stop.id)) allowedByGuarded.add(stop.id);
      }
    }
  }

  // Restricted places visited by some OTHER guarded member get a short per-place class ("r0", ...).
  // Restricted places visited by NO guarded member need no class at all (unclassed places forbid rest).
  const restrictedClass = new Map<string, string>();
  let nextClass = 0;
  for (const place of [...restrictedPlaces].sort()) {
    const neededByOther = [...guardedMembers].some((id) => memberOwn.get(id)?.has(place) && !conflictsByMember.get(id)?.has(place));
    if (neededByOther) restrictedClass.set(place, `r${nextClass++}`);
  }

  for (const placeId of [...allowedByGuarded].sort()) {
    const placeSpec = world.places[placeId];
    if (!placeSpec) continue;
    if (!restrictedPlaces.has(placeId)) {
      addClass(placeSpec, "c");
    } else {
      const cls = restrictedClass.get(placeId);
      if (cls) addClass(placeSpec, cls);
    }
  }

  const profiles = (world.movement_profiles as Record<string, Record<string, unknown>> | undefined) ?? {};
  world.movement_profiles = profiles;
  profiles.walk ??= { speed: walkSpeed, size: FOOT_PROFILE_SIZE };
  world.actors ??= {};

  const profileByKey = new Map<string, string>();
  let nextProfile = 0;
  for (const member of [...arrivalMembers].sort()) {
    let profileId: string | undefined;
    if (guardedMembers.has(member)) {
      const mine = memberOwn.get(member)!;
      const blocked = conflictsByMember.get(member)!;
      const classes = ["c"];
      for (const [place, cls] of restrictedClass) {
        if (mine.has(place) && !blocked.has(place)) classes.push(cls);
      }
      const key = classes.join(",");
      profileId = profileByKey.get(key);
      if (!profileId) {
        profileId = `gp${nextProfile++}`;
        while (Object.hasOwn(profiles, profileId)) profileId = `gp${nextProfile++}`;
        profiles[profileId] = { speed: walkSpeed, size: FOOT_PROFILE_SIZE, rest_classes: classes };
        profileByKey.set(key, profileId);
      }
    }
    const existing = world.actors[member] ?? {};
    if (ruleDriven) {
      // Passive agent actor ensures Simfile's GoalEngine.settle runs LinkedGroups.onArrival for rule moves.
      world.actors[member] = { ...existing, policy: existing.policy ?? "agent", profile: profileId ?? existing.profile ?? "walk" };
    } else if (profileId) {
      world.actors[member] = { ...existing, profile: profileId };
    }
  }
}

/**
 * Ensures every access set and every tight-clearance named resident uses the `walk` profile once
 * `movement_profiles` is active, so Simfile preserves indoor `foot_clearance` instead of widening
 * unprofiled walkers to `foot_spacing`.
 */
export function finalizeGroupProfiles(world: SimWorld): void {
  const profiles = world.movement_profiles as Record<string, unknown> | undefined;
  if (!profiles?.walk) return;
  for (const spec of Object.values(world.access ?? {})) {
    if (spec && !spec.profile) spec.profile = "walk";
  }
  const nav = world.navigation as {
    foot_spacing?: number;
    foot_clearance?: Record<string, number>;
    foot_starts?: Record<string, number>;
    foot_places?: Record<string, Record<string, number>>;
  } | undefined;
  const clearance = nav?.foot_clearance;
  const spacing = typeof nav?.foot_spacing === "number" ? nav.foot_spacing : 0;
  if (!clearance || !spacing) return;
  const tightNode = (node: number | undefined): boolean => {
    if (node === undefined) return false;
    const width = clearance[String(node)];
    return typeof width === "number" && width < spacing;
  };
  world.actors ??= {};
  for (const actorId of Object.keys(world.presence ?? {}).sort()) {
    const existing = world.actors[actorId];
    const hasProfile = existing?.profile !== undefined ||
      (existing?.access !== undefined && world.access?.[existing.access]?.profile !== undefined);
    if (hasProfile) continue;
    const startNode = nav?.foot_starts?.[actorId];
    const placeNodes = Object.values(nav?.foot_places?.[actorId] ?? {});
    if (tightNode(startNode) || placeNodes.some(tightNode)) {
      world.actors[actorId] = { ...existing, profile: "walk" };
    }
  }
}
