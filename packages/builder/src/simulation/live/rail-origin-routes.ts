// Planner routes from map-edge rail portals onto declared train services (population `railOrigin` / `railDepart`).
import { resolvePopulationGroups, type PopulationSettings, type RailDepart, type RailOrigin } from "@noopolis/model";
import type { ResolvedTransitNetwork } from "../../worlds/engines/street/layout/city-transit-hubs.ts";
import { populations } from "../../worlds/contract/index.ts";
import type { LiveWorld } from "./live-routines.ts";

interface PortalRail {
  portal: string;
  hub: string;
  edge: string;
  lines: readonly string[];
}

function hubForStop(network: ResolvedTransitNetwork, stopId: string): string | undefined {
  for (const line of network.lines) {
    const idx = line.stops.findIndex((stop) => stop.id === stopId);
    if (idx >= 0 && line.hubIds[idx]) return line.hubIds[idx];
  }
  return undefined;
}

function collectPortalRails(settings: PopulationSettings | undefined): PortalRail[] {
  if (!settings?.groups?.length) return [];
  const byPortal = new Map<string, PortalRail>();
  for (const leaf of resolvePopulationGroups(settings)) {
    if (leaf.railOrigin) {
      const origin = leaf.railOrigin;
      const existing = byPortal.get(origin.portal);
      if (existing) {
        const lines = new Set([...existing.lines, ...origin.lines]);
        existing.lines = [...lines];
      } else {
        byPortal.set(origin.portal, { portal: origin.portal, hub: origin.hub, edge: origin.board, lines: origin.lines });
      }
    }
    if (leaf.railDepart) {
      const depart = leaf.railDepart;
      const existing = byPortal.get(depart.portal);
      if (existing) {
        const lines = new Set([...existing.lines, ...depart.lines]);
        existing.lines = [...lines];
      } else {
        byPortal.set(depart.portal, { portal: depart.portal, hub: depart.hub, edge: depart.alight, lines: depart.lines });
      }
    }
  }
  return [...byPortal.values()];
}

export function installRailOriginRoutes(
  world: LiveWorld,
  settings: PopulationSettings | undefined,
  network: ResolvedTransitNetwork | undefined,
): void {
  if (!network?.lines.length || !settings) return;
  const portals = collectPortalRails(settings);
  if (!portals.length) return;
  world.routes ??= {};
  for (const portalRail of portals) {
    const hubId = hubForStop(network, portalRail.hub);
    const portalPlace = `map-portal-${portalRail.portal}`;
    if (!hubId) continue;
    for (const lineId of portalRail.lines) {
      const line = network.lines.find((item) => item.id === lineId);
      if (!line || line.mode !== "train") continue;
      const board = line.stops.some((s) => s.id === portalRail.edge);
      const alight = line.stops.some((s) => s.id === portalRail.hub);
      if (!board || !alight) continue;
      const serviceId = `line-${lineId}`;
      const baseTicks = Math.max(6, Math.round((line.headway.peak * 60) / 4 / 15));
      world.routes[`rail-in-${portalRail.portal}-${lineId}`] = {
        from: portalPlace,
        to: hubId,
        mode: "train",
        direction: "one_way",
        travel_ticks: baseTicks,
        ride: { line: serviceId, board: portalRail.edge, alight: portalRail.hub, access_ticks: 0, exit_ticks: 2 },
      };
      world.routes[`rail-out-${portalRail.portal}-${lineId}`] = {
        from: hubId,
        to: portalPlace,
        mode: "train",
        direction: "one_way",
        travel_ticks: baseTicks,
        ride: { line: serviceId, board: portalRail.hub, alight: portalRail.edge, access_ticks: 2, exit_ticks: 0 },
      };
    }
  }
}

export function mergedPopulationSettings(
  projectPopulationSlug: string | undefined,
  projectSettings: PopulationSettings | undefined,
): PopulationSettings | undefined {
  const preset = projectPopulationSlug ? populations.preset(projectPopulationSlug.replace(/^population\//, "")) : undefined;
  if (!preset && !projectSettings) return undefined;
  return { ...preset, ...projectSettings, groups: projectSettings?.groups ?? preset?.groups };
}

export type { RailOrigin, RailDepart };