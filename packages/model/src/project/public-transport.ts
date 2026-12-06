import { parse } from "yaml";
import { layoutFamily } from "../world/axes.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import type { PublicTransport, Society } from "./schema.ts";
import type { SimWorld } from "./simfile.ts";
import { transitLineSpecSchema } from "./transit-lines.ts";

// The transport parts of an authored Simfile.
interface TransportWorld extends SimWorld {
  services?: Record<string, { mode?: string; [key: string]: unknown }>;
  bodies?: Record<string, { service?: { line?: string }; [key: string]: unknown }>;
  variables?: Record<string, { [key: string]: unknown }>;
  routes?: Record<string, { from: string; to: string; mode?: string; [key: string]: unknown }>;
}
export interface TransitCapacity { maxBuses: number; defaultBuses: number; rail: boolean }
type ProjectInput = Pick<Society, "liveSession"> & Partial<Society>;

const map = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const known = (value: unknown, keys: string[]): value is Record<string, unknown> => map(value) && Object.keys(value).every(key => keys.includes(key));
const railMode = (mode: string | undefined): "train" | "tram" | undefined => mode === undefined ? undefined : /^(train|rail)$/i.test(mode) ? "train" : /^tram$/i.test(mode) ? "tram" : undefined;
const nativeSources = new WeakMap<object, { source: string; world: TransportWorld | undefined }>();

export function readPublicTransport(project: Partial<ProjectInput> | null | undefined): PublicTransport | undefined {
  const input: unknown = project?.liveSession?.publicTransport;
  if (input === undefined) return;
  if (!known(input, ["lines", "buses", "rail"])) throw Error("Choose bus or rail service for this city.");
  const result: PublicTransport = {};
  if (Object.hasOwn(input, "lines")) {
    const rawLines = input.lines;
    if (!Array.isArray(rawLines)) throw Error("Public transport lines must be a list of line definitions.");
    result.lines = rawLines.map((line) => transitLineSpecSchema.parse(line));
  }
  if (Object.hasOwn(input, "buses")) {
    const buses = input.buses;
    if (!known(buses, ["count"]) || (buses.count !== undefined && (!Number.isSafeInteger(buses.count) || Number(buses.count) < 1)))
      throw Error("The bus fleet needs a positive whole number of buses.");
    result.buses = buses.count === undefined ? {} : { count: Number(buses.count) };
  }
  if (Object.hasOwn(input, "rail")) {
    const rail = input.rail;
    if (!known(rail, ["mode"]) || typeof rail.mode !== "string" || !["train", "tram"].includes(rail.mode))
      throw Error("Choose train or tram service.");
    result.rail = { mode: rail.mode };
  }
  return result;
}

export function transportCity(project: Society | null | undefined): boolean {
  if (!Array.isArray(project?.teams) || !Array.isArray(project.people) || !!project.rootGroupId ||
      (!!project.projectType && project.projectType !== "society")) return false;
  return rendererRegistry.resolve(project).engine === "street";
}

export function modernTransitCity(project: Society): boolean {
  return transportCity(project) && layoutFamily(project) === "modern";
}

export function nativeWorld(project: Partial<Society> | null | undefined): TransportWorld | undefined {
  const source = project?.worldFiles?.Simfile;
  if (!project || typeof source !== "string") return;
  const cached = nativeSources.get(project);
  if (cached?.source === source) return cached.world;
  let world: TransportWorld | undefined;
  try { world = parse(source) as TransportWorld; } catch { /* The Session reports source validation errors. */ }
  nativeSources.set(project, { source, world });
  return world;
}

export function authoredStreetTraffic(project: Society): boolean {
  return Boolean(nativeWorld(project)?.variables?.street_traffic_distance);
}

export function authoredTransportBodies(project: Society): NonNullable<TransportWorld["bodies"]>[string][] {
  return Object.values(nativeWorld(project)?.bodies || {});
}

export function authoredPublicServices(project: Society): TransportWorld["services"] {
  const world = nativeWorld(project);
  if (world?.services) return world.services;
  // Older street sources request implicit buses by declaring trips without a timetable.
  if ((world?.places || world?.presence || world?.routes) && !Object.values(world?.routes || {}).some(route =>
    /^bus$/i.test(route.mode || ""))) return {};
}

export function authoredTransportModes(project: Society): PublicTransport {
  const world = nativeWorld(project);
  const result: PublicTransport = {};
  for (const [id, line] of Object.entries(world?.services || {})) {
    if (/^bus$/i.test(line.mode ?? "")) {
      const count = Object.values(world?.bodies || {}).filter(body => body.service?.line === id).length;
      const total = (result.buses?.count || 0) + count;
      result.buses = total ? { count: total } : {};
    }
    const mode = railMode(line.mode);
    if (mode && !result.rail) result.rail = { mode };
  }
  return result;
}

export function effectivePublicTransport(project: Society): PublicTransport {
  const explicit = readPublicTransport(project);
  const native = authoredTransportModes(project);
  if (explicit || !modernTransitCity(project)) return { ...explicit, ...native };
  const world = nativeWorld(project);
  const trips: { mode?: string }[] = world?.places || world?.presence || world?.routes
    ? Object.values(world.routes || {}) : project.people.flatMap(p => p.trips || []);
  const requested = trips.map(trip => railMode(trip.mode)).find(Boolean);
  const mode = requested || ((project.liveSession?.streetTraffic || world?.variables?.street_traffic_distance) && "train");
  return { ...(authoredPublicServices(project) === undefined && { buses: {} }), ...(mode && { rail: { mode } }), ...native };
}

export function configurePublicTransport(project: Society, input: PublicTransport, capacity: TransitCapacity): void {
  const selected = readPublicTransport({ liveSession: { publicTransport: input } });
  if (!selected) throw Error("Choose the public transport to install.");
  const native = authoredTransportModes(project);
  if (native.buses && (!selected.buses || (selected.buses.count !== undefined && selected.buses.count !== native.buses.count)))
    throw Error("The bus timetable and fleet are defined in your Simfile.");
  if (native.rail && selected.rail?.mode !== native.rail.mode)
    throw Error("The rail timetable is defined in your Simfile.");
  if (selected.buses && !native.buses && (!capacity.maxBuses || (selected.buses.count ?? 1) > capacity.maxBuses)) {
    throw Error(capacity.maxBuses ? "This street layout has space for up to " + capacity.maxBuses + " buses."
      : "This layout needs a connected bus route before adding buses.");
  }
  if (selected.rail && !native.rail && !capacity.rail) throw Error("This layout needs two connected rail stops.");
  if (native.buses) delete selected.buses;
  if (native.rail) delete selected.rail;
  project.liveSession = { ...project.liveSession, publicTransport: selected };
}

export const transportPackages = [
  { id: "bus-service", name: "City buses", description: "Place a bus station and signed stops on the street network. Set the fleet size in Session.", icon: "bus" },
  { id: "rail-service", name: "Train or tram", description: "Add platforms and a rail terminal. Choose trains or trams to carry residents between stations.", icon: "train" },
];

export const transportPackageKind = (id: string): "buses" | "rail" | undefined => id === "bus-service" ? "buses" : id === "rail-service" ? "rail" : undefined;
