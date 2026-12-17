// Resolves population rail portal edge stops to scene poses from the city's baked transit network.
import { resolvePopulationGroups, type CompilePopulationOptions, type PopulationSettings, type RailConnection, type RailOrigin } from "@noopolis/model";
import { mergedPopulationSettings } from "./rail-origin-routes.ts";
import type { ResolvedTransitNetwork } from "../../worlds/contract/index.ts";

type RailBoardPlace = NonNullable<CompilePopulationOptions["railBoardPlaces"]>[number];

function stopPose(network: ResolvedTransitNetwork, stopId: string): [number, number, number] | undefined {
  for (const line of network.lines) {
    const stop = line.stops.find((item) => item.id === stopId);
    if (stop) return [stop.at[0], 0.33, stop.at[1]];
  }
  return undefined;
}

function collectPortalBoards(settings: PopulationSettings | undefined): RailOrigin[] {
  if (!settings?.groups?.length) return [];
  const byPortal = new Map<string, RailOrigin>();
  for (const leaf of resolvePopulationGroups(settings)) {
    if (leaf.railOrigin) {
      const origin = leaf.railOrigin;
      if (!byPortal.has(origin.portal)) byPortal.set(origin.portal, origin);
    }
    if (leaf.railDepart) {
      const depart = leaf.railDepart;
      if (!byPortal.has(depart.portal)) {
        byPortal.set(depart.portal, {
          hub: depart.hub,
          board: depart.alight,
          portal: depart.portal,
          lines: depart.lines,
        });
      }
    }
  }
  return [...byPortal.values()];
}

export function railBoardPlaces(
  projectPopulationSlug: string | undefined,
  projectSettings: PopulationSettings | undefined,
  network: ResolvedTransitNetwork | undefined,
  connections: ReadonlyMap<string, RailConnection>,
): RailBoardPlace[] {
  if (!network?.lines.length) return [];
  const merged = mergedPopulationSettings(projectPopulationSlug, projectSettings);
  const origins = collectPortalBoards(merged);
  const places: RailBoardPlace[] = [];
  for (const origin of origins) {
    const at = stopPose(network, origin.board);
    if (!at) continue;
    const connection = connections.get(origin.portal);
    places.push({ origin, at, ...(connection && { connection }) });
  }
  return places;
}