// Planner routes from map-edge rail portals onto declared train services (population `railOrigin` / `railDepart`).
import { resolvePopulationGroups, type PopulationSettings, type RailConnection, type RailDepart, type RailOrigin } from "@noopolis/model";
import { populations, type ResolvedTransitNetwork } from "../../worlds/contract/index.ts";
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

// Where a portal's named edge stop lies, so each line can leave the map through its own edge stop nearest it.
function stopAt(network: ResolvedTransitNetwork, stopId: string): readonly number[] | undefined {
  for (const line of network.lines) {
    const stop = line.stops.find((item) => item.id === stopId);
    if (stop) return stop.at;
  }
  return undefined;
}

function lineEdge(line: ResolvedTransitNetwork["lines"][number], named: string, at: readonly number[] | undefined): string | undefined {
  if (line.stops.some((stop) => stop.id === named)) return named;
  if (!at) return undefined;
  let best: string | undefined, gap = Infinity;
  for (const stop of line.stops) {
    if (!stop.edge) continue;
    const d = Math.hypot(stop.at[0] - (at[0] ?? 0), stop.at[1] - (at[1] ?? 0));
    if (d < gap) { gap = d; best = stop.id; }
  }
  return best;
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
): Map<string, RailConnection> {
  const connections = new Map<string, RailConnection>();
  if (!network?.lines.length || !settings) return connections;
  const portals = collectPortalRails(settings);
  if (!portals.length) return connections;
  world.routes ??= {};
  for (const portalRail of portals) {
    const hubId = hubForStop(network, portalRail.hub);
    const portalPlace = `map-portal-${portalRail.portal}`;
    if (!hubId) continue;
    for (const lineId of portalRail.lines) {
      const line = network.lines.find((item) => item.id === lineId);
      if (!line || line.mode !== "train") continue;
      const edge = lineEdge(line, portalRail.edge, stopAt(network, portalRail.edge));
      if (!edge || !line.stops.some((s) => s.id === portalRail.hub)) continue;
      if (!connections.has(portalRail.portal))
        connections.set(portalRail.portal, { place: hubId, headwayMinutes: line.headway.peak });
      const serviceId = `line-${lineId}`;
      const baseTicks = Math.max(6, Math.round((line.headway.peak * 60) / 4 / 15));
      world.routes[`rail-in-${portalRail.portal}-${lineId}`] = {
        from: portalPlace,
        to: hubId,
        mode: "train",
        direction: "one_way",
        travel_ticks: baseTicks,
        ride: { line: serviceId, board: edge, alight: portalRail.hub, access_ticks: 0, exit_ticks: 2 },
      };
      world.routes[`rail-out-${portalRail.portal}-${lineId}`] = {
        from: hubId,
        to: portalPlace,
        mode: "train",
        direction: "one_way",
        travel_ticks: baseTicks,
        ride: { line: serviceId, board: portalRail.hub, alight: edge, access_ticks: 2, exit_ticks: 0 },
      };
    }
  }
  return connections;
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