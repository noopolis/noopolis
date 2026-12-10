// Personal transport: the bicycles, cars and other vehicles residents own or share, as one world package.
// Each vehicle kind has a look (a skin: the model it is drawn as) and rules (how it moves through the world),
// set by a behavior preset and overridden field by field. Simfile never sees a kind: the builder lowers each
// one to a movement profile on a network of link classes.
import { z } from "zod";
import type { VehicleModel } from "../skins/skin-dressing.ts";

export const personalVehicleIds = ["bicycle", "e-bike", "scooter", "car"] as const;
export type PersonalVehicleId = (typeof personalVehicleIds)[number];
export const cycleVehicleIds = ["bicycle", "e-bike", "scooter"] as const;
export type CycleVehicleId = (typeof cycleVehicleIds)[number];

export const vehiclePaths = ["cycleways-first", "shortest", "avoid-streets", "any-road"] as const;
export const vehicleParking = ["racks-and-kerb", "racks-only", "kerb-and-lots", "lots-only"] as const;
export const vehicleSharing = ["private", "shared"] as const;

export const vehicleRulesSchema = z.strictObject({
  // Which links it prefers or keeps to.
  paths: z.enum(vehiclePaths).optional(),
  speedKmh: z.number().min(5).max(60).optional(),
  // Where it may be left at the end of a trip.
  parking: z.enum(vehicleParking).optional(),
  // The share of residents' trips taken on one of their own (or a shared one), 0 to 0.6.
  share: z.number().min(0).max(0.6).optional(),
  // Private vehicles wait wherever their owner parked; shared ones only at docks or bays, a limited fleet.
  sharing: z.enum(vehicleSharing).optional(),
});
export type VehicleRules = z.infer<typeof vehicleRulesSchema>;
// Every rule set, as a vehicle runs it once its preset and the project's choices are applied.
export type FullVehicleRules = { [K in keyof VehicleRules]-?: NonNullable<VehicleRules[K]> };

export const personalVehicleSchema = z.strictObject({
  look: z.string().min(1).optional(),
  preset: z.string().min(1).optional(),
  rules: vehicleRulesSchema.optional(),
});
export type PersonalVehicle = z.infer<typeof personalVehicleSchema>;

export const personalTransportSchema = z.strictObject({
  vehicles: z.partialRecord(z.enum(personalVehicleIds), personalVehicleSchema),
});
export type PersonalTransport = z.infer<typeof personalTransportSchema>;

export interface VehicleLook { id: string; name: string; model?: VehicleModel; carForm?: "kei" | "hatchback" | "compact-hatchback" | "sedan" }
export interface VehiclePreset { id: string; name: string; description: string; rules: VehicleRules }
export interface PersonalVehicleKind {
  id: PersonalVehicleId; name: string; network: "cycle" | "road";
  // The Simfile movement profile the kind lowers to.
  profile: string;
  looks: readonly VehicleLook[];
  presets: readonly VehiclePreset[];
  // Rules when neither the city nor a preset sets them.
  defaults: FullVehicleRules;
}

const cyclePaths = ["cycleways-first", "shortest", "avoid-streets"] as const;
// Cars keep to the city's baked road network: every road, no route choice.
const roadPaths = ["any-road"] as const;
export const pathChoices = { cycle: cyclePaths, road: roadPaths } as const;
export const parkingChoices = { cycle: ["racks-and-kerb", "racks-only"], road: ["kerb-and-lots", "lots-only"] } as const;
export const choiceLabels: Readonly<Record<string, string>> = {
  "cycleways-first": "Cycle paths first", shortest: "Shortest way", "avoid-streets": "Avoid streets with cars",
  "any-road": "Any road", "racks-and-kerb": "Racks and kerbside stands",
  "racks-only": "Bike racks only", "kerb-and-lots": "Home kerb and car parks", "lots-only": "Car parks only",
  private: "Owned", shared: "Shared fleet",
};

// "city" presets take what the city's travel survey says; other presets set their own rules.
const cityPreset = (what: string): VehiclePreset => ({ id: "city", name: "This city", description: "The city's surveyed " + what + " share and pace.", rules: {} });

export const personalVehicleKinds: Readonly<Record<PersonalVehicleId, PersonalVehicleKind>> = {
  bicycle: {
    id: "bicycle", name: "Bicycle", network: "cycle", profile: "bike",
    looks: [{ id: "classic", name: "City skin" }, { id: "omafiets", name: "Black upright", model: "omafiets" }, { id: "racer", name: "Racing bike", model: "racer-bike" }],
    presets: [cityPreset("cycling"),
      { id: "commuter", name: "Commuter", description: "Quick riders on the shortest way.", rules: { speedKmh: 19, paths: "shortest" } },
      { id: "relaxed", name: "Relaxed", description: "Slow riders who keep away from cars.", rules: { speedKmh: 12, paths: "avoid-streets" } },
      { id: "bike-share", name: "Bike share", description: "A shared fleet docked at the city's bike racks.", rules: { sharing: "shared", parking: "racks-only", share: 0.08 } }],
    defaults: { paths: "cycleways-first", speedKmh: 15, parking: "racks-and-kerb", share: 0.1, sharing: "private" },
  },
  "e-bike": {
    id: "e-bike", name: "E-bike", network: "cycle", profile: "ebike",
    looks: [{ id: "commuter", name: "Commuter e-bike", model: "e-bike" }, { id: "cargo", name: "Cargo bike", model: "cargo-bike" }],
    presets: [
      { id: "commuter", name: "Commuter", description: "Assisted riders at 22 km/h on the shortest way.", rules: {} },
      { id: "family", name: "Family", description: "Cargo trips at a gentle pace, away from cars.", rules: { speedKmh: 16, paths: "avoid-streets", share: 0.03 } }],
    defaults: { paths: "shortest", speedKmh: 22, parking: "racks-and-kerb", share: 0.05, sharing: "private" },
  },
  scooter: {
    id: "scooter", name: "Scooter", network: "cycle", profile: "scooter",
    looks: [{ id: "moped", name: "Moped", model: "moped" }, { id: "e-moped", name: "Shared e-moped", model: "e-moped" }],
    presets: [
      { id: "shared", name: "Shared fleet", description: "Rented e-mopeds picked up and left at racks.", rules: {} },
      { id: "owned", name: "Owned", description: "Private mopeds parked at the kerb.", rules: { sharing: "private", parking: "racks-and-kerb", speedKmh: 25 } }],
    defaults: { paths: "shortest", speedKmh: 20, parking: "racks-only", share: 0.03, sharing: "shared" },
  },
  car: {
    id: "car", name: "Car", network: "road", profile: "car",
    looks: [{ id: "city", name: "City skin" }, { id: "kei", name: "Kei car", carForm: "kei" }, { id: "hatchback", name: "Hatchback", carForm: "hatchback" }, { id: "sedan", name: "Sedan", carForm: "sedan" }],
    presets: [cityPreset("driving"),
      { id: "car-light", name: "Car-light", description: "Few drivers, who park only in car parks.", rules: { share: 0.05, parking: "lots-only" } },
      { id: "car-share", name: "Car share", description: "A shared fleet parked in the city's car parks.", rules: { sharing: "shared", parking: "lots-only", share: 0.04 } }],
    defaults: { paths: "any-road", speedKmh: 24, parking: "kerb-and-lots", share: 0.12, sharing: "private" },
  },
};

export const personalTransportPackage = {
  id: "personal-transport", name: "Personal transport",
  description: "Bicycles, e-bikes, scooters and cars residents own or share. Pick each vehicle's look and how it moves, parks and is shared.",
  icon: "car",
} as const;

/** The project's saved personal transport, checked; undefined when the project never chose one. */
export function readPersonalTransport(project: { liveSession?: { personalTransport?: unknown } | undefined } | null | undefined): PersonalTransport | undefined {
  const input = project?.liveSession?.personalTransport;
  if (input === undefined) return undefined;
  const parsed = personalTransportSchema.safeParse(input);
  if (!parsed.success) throw Error("Choose supported personal vehicles, looks and rules.");
  for (const id of personalVehicleIds) {
    const vehicle = parsed.data.vehicles[id];
    if (vehicle) checkVehicle(personalVehicleKinds[id], vehicle);
  }
  return parsed.data;
}

function checkVehicle(kind: PersonalVehicleKind, vehicle: PersonalVehicle): void {
  if (vehicle.look && !kind.looks.some((look) => look.id === vehicle.look)) throw Error("Choose a look a " + kind.name.toLowerCase() + " has.");
  if (vehicle.preset && !kind.presets.some((preset) => preset.id === vehicle.preset)) throw Error("Choose a preset for " + kind.name.toLowerCase() + "s.");
  const rules = vehicle.rules ?? {};
  if (rules.paths && !(pathChoices[kind.network] as readonly string[]).includes(rules.paths)) throw Error(kind.name + "s cannot use that route choice.");
  if (rules.parking && !(parkingChoices[kind.network] as readonly string[]).includes(rules.parking)) throw Error(kind.name + "s cannot park there.");
}

/** The vehicles a fresh install adds: bicycles and cars as the city has them. */
export function defaultPersonalTransport(options: { bicycle?: boolean; car?: boolean } = {}): PersonalTransport {
  const vehicles: PersonalTransport["vehicles"] = {};
  if (options.bicycle ?? true) vehicles.bicycle = { look: "classic", preset: "city" };
  if (options.car ?? true) vehicles.car = { look: "city", preset: "city" };
  return { vehicles };
}

/** Saves a project's personal transport after checking it. An empty vehicle list removes every private vehicle. */
export function configurePersonalTransport(project: { liveSession?: Record<string, unknown> | undefined }, input: PersonalTransport): void {
  const checked = readPersonalTransport({ liveSession: { personalTransport: input } });
  if (!checked) throw Error("Choose the personal vehicles to install.");
  project.liveSession = { ...project.liveSession, personalTransport: checked };
}

// What the city's travel survey says, for the presets named "city".
export type CityVehicleDefaults = Partial<Record<PersonalVehicleId, VehicleRules>>;
export type ResolvedVehicle = FullVehicleRules & { id: PersonalVehicleId; profile: string; look: VehicleLook };

/** Each installed vehicle's rules: its defaults, then the city's survey (city preset) or its preset, then its own. */
export function resolvePersonalVehicles(transport: PersonalTransport, city: CityVehicleDefaults = {}): ResolvedVehicle[] {
  return personalVehicleIds.flatMap((id): ResolvedVehicle[] => {
    const vehicle = transport.vehicles[id];
    if (!vehicle) return [];
    const kind = personalVehicleKinds[id];
    const preset = kind.presets.find((each) => each.id === vehicle.preset) ?? kind.presets[0];
    const base = preset?.id === "city" ? city[id] : preset?.rules;
    const rules = { ...kind.defaults, ...defined(base), ...defined(vehicle.rules) };
    const look = kind.looks.find((each) => each.id === vehicle.look) ?? kind.looks[0]!;
    return [{ ...rules, id, profile: kind.profile, look }];
  });
}

function defined(rules: VehicleRules | undefined): Partial<FullVehicleRules> {
  const out: Partial<FullVehicleRules> = {};
  if (rules?.paths !== undefined) out.paths = rules.paths;
  if (rules?.speedKmh !== undefined) out.speedKmh = rules.speedKmh;
  if (rules?.parking !== undefined) out.parking = rules.parking;
  if (rules?.share !== undefined) out.share = rules.share;
  if (rules?.sharing !== undefined) out.sharing = rules.sharing;
  return out;
}

/** The look of each installed vehicle kind, for the view: undefined kinds draw the skin's own model. */
export function personalVehicleLooks(transport: PersonalTransport | undefined): Partial<Record<PersonalVehicleId, VehicleLook>> {
  const looks: Partial<Record<PersonalVehicleId, VehicleLook>> = {};
  for (const id of personalVehicleIds) {
    const chosen = transport?.vehicles[id]?.look;
    const look = chosen ? personalVehicleKinds[id].looks.find((each) => each.id === chosen) : undefined;
    if (look) looks[id] = look;
  }
  return looks;
}
