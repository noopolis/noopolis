// Amsterdam as the city tour's moment finder sees it: its design and its transit lines, stops (where the map puts them,
// before the layout settles them on their kerbs) and hubs as the layout lowers them (street-transit-world.ts), with no
// layout or drawing.
import { validateSociety, type Society } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { resolveCityTransit } from "../layout/city-transit-hubs.ts";
import { loadStreetData } from "../layout/street-paths-context.ts";
import { momentWorld, type MomentTransit } from "./city-moment-world.ts";
import type { MomentWorld } from "./city-moments.ts";

function transitOf(project: Society): MomentTransit {
  const network = resolveCityTransit(project);
  if (!network) throw new Error("No transit for " + project.id);
  const names = new Map<string, Map<string, string>>(), edgeStops = new Map<string, Set<string>>();
  const stopPoses: NonNullable<MomentTransit["stopPoses"]> = new Map();
  const lines: NonNullable<MomentTransit["lines"]> = new Map(), hubs: NonNullable<MomentTransit["hubs"]> = new Map();
  for (const hub of network.hubs) hubs.set(hub.id, { name: hub.name, at: [hub.at[0], 0, hub.at[1]] });
  for (const line of network.lines) {
    const service = "line-" + line.id, labels = new Map<string, string>(), edges = new Set<string>(), poses = new Map<string, [number, number, number]>();
    lines.set(service, { id: line.id, ref: line.ref, name: line.name, mode: line.mode, colour: line.colour, vehicleModel: line.vehicleModel, capacity: line.capacity });
    line.stops.forEach((stop, i) => {
      const ids = i > 0 && i < line.stops.length - 1 ? [stop.id, stop.id + "-r"] : [stop.id];
      for (const id of ids) { labels.set(id, stop.name); poses.set(id, [stop.at[0], 0, stop.at[1]]); if (stop.edge) edges.add(id); }
    });
    names.set(service, labels);
    stopPoses.set(service, poses);
    if (edges.size) edgeStops.set(service, edges);
  }
  return { names, lines, hubs, edgeStops, stopPoses };
}

/** The Amsterdam design and the moment world built on it. */
export async function amsterdamMoments(): Promise<{ project: Society; world: MomentWorld; transit: MomentTransit }> {
  const project = validateSociety(amsterdamSociety());
  await loadStreetData(project);
  const transit = transitOf(project);
  return { project, world: momentWorld(project, transit), transit };
}
