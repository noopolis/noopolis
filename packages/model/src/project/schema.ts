// The project document's shape. The TypeScript types are inferred from these schemas.
// Objects stay loose: a design may carry fields this version does not read, and they survive a round trip.
// validateSociety enforces the finer rules with friendly messages and then checks this shape.
import { sceneDynamicsSchema } from "./scene-dynamics.ts";
import { z } from "zod";
import { mapAreaSchema, worldFocusSchema } from "./world-place-schema.ts";
import { NETWORK_RECIPES, attachedBundleSchema, itemSchema, sensesSchema } from "../bundles/bundle-schema.ts";
import { personBankSchema } from "../bundles/banking.ts";
import { behaviorRefSchema, behaviorSettingsSchema } from "../behavior/behavior.ts";
import { civicsSchema } from "../civics/civics-schema.ts";
import { bodyLookIdSchema, bodyLooksSchema } from "../skins/body-looks.ts";
import { populationRefSchema, populationSettingsSchema } from "../population/schema.ts";
import { personClothesSchema } from "./clothing.ts";
import { appearanceSchema } from "./appearance.ts";
import { groupMeetingSchema } from "./group-meeting-schema.ts";
import { homeDaySchema } from "./home-day-schema.ts";
import { personMindSchema, tripSchema } from "./person-fields.ts";

export { tripSchema };
import { placeAffordanceSchema } from "./place-kinds.ts";
import { transitLineSpecSchema } from "./transit-lines.ts";
import { cameraServiceSchema } from "./cameras.ts";
import { contagionSchema } from "./contagion-schema.ts";

const record = z.record(z.string(), z.unknown());

export const positionSchema = z.looseObject({ x: z.number(), y: z.number(), space: z.unknown().optional() });

export const connectionSchema = z.looseObject({
  name: z.string(),
  transport: z.string().optional(),
  url: z.string().optional(),
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  tools: z.array(z.string()).optional(),
  env: z.unknown().optional(),
  auth: z.looseObject({ secret: z.string().optional() }).optional(),
});

export const toolsetSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  kind: z.string().optional(),
  notes: z.string().optional(),
  connections: z.array(connectionSchema),
});

export const memoryBindingSchema = z.looseObject({ id: z.string(), store: z.looseObject({ kind: z.unknown() }) });

const roomSchema = z.looseObject({
  id: z.string().optional(),
  visibility: z.string().optional(),
  write_policy: z.string().optional(),
  members: z.array(z.string()).optional(),
});
const tokenSchema = z.looseObject({ agents: z.array(z.string()).optional() });

// validateSociety checks only that networks is a list; Spawnfile checks the declarations.
export const networkSchema = z.looseObject({
  id: z.string().optional(),
  provider: z.string().optional(),
  rooms: z.array(roomSchema).optional(),
  server: z.looseObject({
    mode: z.string().optional(),
    listen: z.looseObject({ port: z.number().optional() }).optional(),
    auth: z.looseObject({
      mode: z.string().optional(),
      public_read: z.boolean().optional(),
      tokens: z.array(tokenSchema).optional(),
    }).optional(),
  }).optional(),
});

export const runtimeSchema = z.union([
  z.string(),
  z.looseObject({ name: z.string(), options: z.looseObject({ lines: z.array(z.string()).optional() }).optional() }),
]);

export const surfacesSchema = z.looseObject({
  moltnet: z.array(z.looseObject({ network: z.string().optional(), rooms: record.optional() })).optional(),
});

export const repoHarnessSchema = z.looseObject({
  setup: z.string().optional(),
  test: z.string().optional(),
  lint: z.string().optional(),
  conventions: z.string().optional(),
  mcpTool: z.boolean().optional(),
});

export const gitResourceSchema = z.looseObject({
  id: z.string(),
  kind: z.literal("git").optional(),
  name: z.string().optional(),
  url: z.string(),
  branch: z.string().optional(),
  mount: z.string(),
  mode: z.enum(["mutable", "readonly"]),
  sharing: z.enum(["team", "per_agent"]).optional(),
  harness: repoHarnessSchema.optional(),
});

// Fields every node of the graph (the society, its teams and its people) may carry.
const nodeFields = {
  id: z.string(),
  name: z.string(),
  prompt: z.string().optional(),
  soul: z.string().optional(),
  seed: z.string().optional(),
  toolsets: z.array(toolsetSchema).optional(),
  resources: z.array(gitResourceSchema).optional(),
  memory: z.array(memoryBindingSchema).optional(),
  networks: z.array(networkSchema).optional(),
  position: positionSchema.optional(),
  overviewPosition: positionSchema.optional(),
  // The three independent world axes. A skin (registry skin id) is looks only; a layout (registry layout id) is the
  // physical morphology; a blueprint (registry blueprint id) records the one-click preset that set both.
  sceneRenderer: z.string().optional(),
  worldLayout: z.string().optional(),
  blueprint: z.string().optional(),
};

export const teamSchema = z.looseObject({
  ...nodeFields,
  parentId: z.string().nullable(),
  color: z.string(),
  description: z.string(),
  mode: z.string(),
  leadId: z.string().nullable().optional(),
  dynamics: z.string(),
  meets: groupMeetingSchema.optional(), // Its weekly meeting, which every member's day keeps (group-meetings.ts).
  homeDay: homeDaySchema.optional(), // A household's own meal times and window moments (home-day-schema.ts).
  groupType: z.string().optional(),
  mapSymbol: z.string().optional(),
  buildingUse: z.string().optional(),
  // Street frontage. A window is staff standing in a lit street window. A terrace is outdoor seats for visitors.
  frontage: z.object({
    window: z.object({ tone: z.enum(["red-light"]), from: z.string(), to: z.string(), slots: z.number().int().positive().max(12).optional() }).optional(),
    terrace: z.object({ seats: z.number().int().positive().max(24), from: z.string(), to: z.string() }).optional(),
  }).optional(),
  // Explicit multi-function place affordances; an explicit [] is authoritative and suppresses defaults.
  affordances: z.array(placeAffordanceSchema).optional(),
  cityDistrict: z.string().optional(),
  // The real building of the city map this place stands in, by its index in the baked map, chosen in the add form.
  // A place without one (or whose building is gone or taken) takes a free building of its kind near its district.
  mapBuilding: z.number().int().nonnegative().optional(),
  // Stable geographic coordinate [lat, lon] of the real parcel this place occupies on a city map.
  mapAt: z.tuple([z.number(), z.number()]).optional(),
  summitRole: z.string().optional(),
  localRoomServers: z.boolean().optional(),
  // How this group's world runs when it is not the project's behavior.
  behavior: behaviorRefSchema.optional(),
  // The bundles this place carries, in order (bundles/, TOOLS_DESIGN.md section 2).
  bundles: z.array(attachedBundleSchema).optional(),
  // Read only to migrate: a network-access bundle replaces it (bundles/bundle-migration.ts).
  placeNetworks: z.array(z.enum(NETWORK_RECIPES)).optional(),
});

export const personSchema = z.looseObject({
  ...nodeFields,
  role: z.string(),
  story: z.string(),
  goal: z.string(),
  instructions: z.string(),
  teamIds: z.array(z.string()),
  tools: z.array(connectionSchema),
  mnemeId: z.string().nullable().optional(),
  portrait: z.number().optional(),
  traits: z.array(z.string()).optional(),
  travelPreferences: z.record(z.string(), z.number().nonnegative()).optional(),
  trips: z.array(tripSchema).optional(),
  // Where the person lives and works or studies: place (group) ids. Unset, its household and first workplace stand
  // in; work null means no job or school (whereabouts.ts). Its day follows from them unless it has trips of its own.
  home: z.string().optional(),
  work: z.string().nullable().optional(),
  // The hours it keeps at work or school, "HH:MM" to "HH:MM"; unset, the place's own hours.
  hours: z.tuple([z.string(), z.string()]).optional(),
  toolContext: z.string().optional(),
  disabledTools: z.record(z.string(), z.array(z.string())).optional(),
  householdRole: z.string().optional(),
  // Its age in years, which sets its age group over householdRole ("adult", "teen", "child"; age.ts).
  age: z.number().int().min(0).max(120).optional(),
  // What the agent holds when a run starts (bundles/items.ts).
  items: z.array(itemSchema).optional(),
  // Its body's hearing (bundles/hearing.ts); a human when unset.
  senses: sensesSchema.optional(),
  // Its own bank account settings over the Banking package's defaults (bundles/banking.ts).
  bank: personBankSchema.optional(),
  // What it wears while the Clothing package is installed: a preset or every slot by hand (clothing.ts). Unset
  // means the population's pick.
  clothes: personClothesSchema.optional(),
  // Read only to migrate: a phone item with network-access replaces it (bundles/bundle-migration.ts).
  phone: z.boolean().optional(),
  // The role the agent holds in the project's role catalog (civics.roles, or the default catalog). The role sets
  // its rank, reporting line and permissions and how a skin dresses it. A costume id saved before the catalog
  // (civilian, police, government, judge) still dresses the agent and grants nothing.
  civicRole: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).optional(),
  // The body this person wears in the world, over the world's mix (skins/body-looks.ts). Looks only.
  bodyLook: bodyLookIdSchema.optional(),
  // The authored character a person body wears, by its id in the builder's character catalog ("almagro/mara": a
  // noopolis.person-glb.v1 model). Drawn once it loads; the person look stands in until then and wherever it is
  // missing. Looks only.
  character: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/).optional(),
  // How a person body looks: hair, skin, glasses and clothes colours, picked or described (appearance.ts). Looks only.
  appearance: appearanceSchema.optional(),
  // Who decides: a mechanical body by default; an LLM agent only when promoted (project/agent-body.ts).
  mind: personMindSchema.optional(),
  // Stays at its post: a body fixed where it works (a counter machine, a kiosk, a desk) that never walks (whereabouts.ts).
  stationary: z.boolean().optional(),
  runtime: runtimeSchema.optional(),
  execution: z.unknown().optional(),
  schedule: z.unknown().optional(),
  surfaces: surfacesSchema.optional(),
  nativePrompt: z.boolean().optional(),
  toolNotes: z.string().optional(),
});

export const relationSchema = z.looseObject({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  type: z.string(),
  note: z.string(),
  // How strong the tie is, from 1 (faint) to 5 (strong). Omitted means unrated.
  strength: z.number().int().min(1).max(5).optional(),
});

export const roadChangeSchema = z.object({ tick: z.number(), section: z.string(), closed: z.boolean() });

// A saved forecast may omit fields; normalizeForecast fills them from the default forecast.
export const forecastSchema = z.looseObject({
  mode: z.string().optional(),
  pattern: z.array(z.string()).optional(),
  interval: z.number().optional(),
  chance: z.number().optional(),
});

export const publicTransportSchema = z.looseObject({
  lines: z.array(transitLineSpecSchema).optional(),
  buses: z.looseObject({ count: z.number().optional() }).optional(),
  rail: z.looseObject({ mode: z.string() }).optional(),
});

export const liveSessionSchema = z.looseObject({
  mode: z.string().optional(),
  streetTraffic: z.boolean().optional(),
  weather: z.boolean().optional(),
  daylight: z.boolean().optional(),
  roadChanges: z.array(roadChangeSchema).optional(),
  chance: z.number().optional(),
  ticks: z.number().optional(),
  simSecondsPerTick: z.number().int().positive().optional(),
  speed: z.number().positive().optional(),
  startMinute: z.number().optional(),
  // The calendar date of the run's first day (2020-03-25), for what happens on given dates (public-applause.ts).
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "Use a date such as 2020-03-25.").optional(),
  anchors: z.record(z.string(), z.string()).optional(),
  travelModes: z.array(z.string()).optional(),
  publicTransport: publicTransportSchema.optional(),
  // Which private vehicles residents own or share, their looks and rules (personal-transport.ts).
  personalTransport: z.unknown().optional(),
  // The Banking package's defaults; set while it is installed (bundles/banking.ts).
  banking: z.unknown().optional(),
  // The Clothing package's settings, present only while installed (clothing.ts).
  clothing: z.unknown().optional(),
  parking: z.record(z.string(), record).optional(),
  checks: z.array(z.unknown()).optional(),
  // Residents a mind steers: Simfile agents moved only by their own go acts, not the resident planner.
  agents: z.array(z.string()).optional(),
});

export const outdoorPlaceSchema = z.looseObject({
  id: z.string(),
  kind: z.string(),
  name: z.string(),
  district: z.string(),
  affordances: z.array(placeAffordanceSchema).optional(),
});

// Minimal v0.1 ontology seams: realms, polities and top-level place-to-place corridors.
export const realmStubSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.string().min(1),
});

export const polityStubSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  realmId: z.string().min(1).optional(),
});

// A district: a part of the world in one realm (default "primary") and optionally one polity, with optional
// per-district overrides of the three axes. A district whose id is a group's id overrides that group's branch.
export const districtSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  realmId: z.string().min(1).optional(),
  polityId: z.string().min(1).optional(),
  layout: z.string().min(1).optional(),
  skin: z.string().min(1).optional(),
  behavior: behaviorRefSchema.optional(),
});

// A place: a stable id in one district, its kind and use, and explicit affordances. An explicit [] is
// authoritative: the place offers nothing, and no default is inferred from its kind or use.
export const placeSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  districtId: z.string().min(1),
  kind: z.string().min(1),
  use: z.string().min(1).optional(),
  affordances: z.array(placeAffordanceSchema).optional(),
});

export const corridorEdgeSchema = z.looseObject({
  id: z.string().min(1),
  fromPlaceId: z.string().min(1),
  toPlaceId: z.string().min(1),
  kind: z.string().min(1),
  allowedModes: z.array(z.string().min(1)).readonly().optional(),
});

export const newsReplaySchema = z.looseObject({
  edition: z.string(),
  cutoff: z.string(),
  leaders: z.array(z.string()),
  interests: z.record(z.string(), z.array(z.string())),
  forecasts: record,
  archive: z.array(record),
});

export const societySchema = z.looseObject({
  ...nodeFields,
  description: z.string(),
  teams: z.array(teamSchema),
  people: z.array(personSchema),
  relations: z.array(relationSchema),
  projectType: z.string().optional(),
  rootGroupId: z.string().optional(),
  liveSession: liveSessionSchema.optional(),
  dynamics: sceneDynamicsSchema.optional(),
  liveWeather: forecastSchema.optional(),
  liveDecisions: z.array(record).optional(),
  worldFiles: z.record(z.string(), z.string()).optional(),
  newsReplay: newsReplaySchema.optional(),
  outdoorPlaces: z.array(outdoorPlaceSchema).optional(),
  cameras: cameraServiceSchema.optional(),
  follows: z.array(z.unknown()).optional(),
  sourceNotes: z.array(z.string()).optional(),
  cityLandscape: z.string().optional(),
  // How the world runs: a registry preset (behavior/<slug>), then the project's own settings over it.
  behavior: behaviorRefSchema.optional(),
  behaviorSettings: behaviorSettingsSchema.optional(),
  // Population by rules: a registry preset (population/<slug>), then the project's own overrides over it.
  population: populationRefSchema.optional(),
  populationSettings: populationSettingsSchema.optional(),
  // Roles, government and the versioned rulebook. checkCivics gives the friendly messages.
  civics: civicsSchema.optional(),
  // The looks the world's bodies wear, as shares (skins/body-mix.ts). Unset, everyone is today's robot. Looks only.
  bodyLooks: bodyLooksSchema.optional(),
  // Optional v0.1 world ontology seams: realms, polities (may be empty) and place-to-place corridors.
  realms: z.array(realmStubSchema).optional(),
  polities: z.array(polityStubSchema).optional(),
  districts: z.array(districtSchema).optional(),
  places: z.array(placeSchema).optional(),
  corridors: z.array(corridorEdgeSchema).optional(),
  // Where on a real city's map the society is laid out (docs/cities.md): an area of the city's areas.geo.json, or a
  // drawn polygon of latitude, longitude points. Without it, places take their real addresses across the whole map.
  mapArea: mapAreaSchema.optional(),
  // Optional stochastic contagion and paramedic response configuration (contagion-schema.ts).
  contagion: contagionSchema.optional(),
  // The place the world opens framed on, at a floor (its guests' floor when unset). With `lock` the view stays there,
  // that floor and no other, until the viewer chooses to see the city.
  worldFocus: worldFocusSchema.optional(),
});

export type Position = z.infer<typeof positionSchema>;
export type Connection = z.infer<typeof connectionSchema>;
export type Toolset = z.infer<typeof toolsetSchema>;
export type RepoHarness = z.infer<typeof repoHarnessSchema>;
export type GitResource = z.infer<typeof gitResourceSchema>;
export type MemoryBinding = z.infer<typeof memoryBindingSchema>;
export type Network = z.infer<typeof networkSchema>;
export type Trip = z.infer<typeof tripSchema>;
export type Runtime = z.infer<typeof runtimeSchema>;
export type Team = z.infer<typeof teamSchema>;
export type Person = z.infer<typeof personSchema>;
export type Relation = z.infer<typeof relationSchema>;
export type RoadChange = z.infer<typeof roadChangeSchema>;
export type Forecast = z.infer<typeof forecastSchema>;
export type PublicTransport = z.infer<typeof publicTransportSchema>;
export type LiveSession = z.infer<typeof liveSessionSchema>;
export type OutdoorPlace = z.infer<typeof outdoorPlaceSchema>;
export type RealmStub = z.infer<typeof realmStubSchema>;
export type PolityStub = z.infer<typeof polityStubSchema>;
export type CorridorEdge = z.infer<typeof corridorEdgeSchema>;
export type District = z.infer<typeof districtSchema>;
export type Place = z.infer<typeof placeSchema>;
export type NewsReplay = z.infer<typeof newsReplaySchema>;
export type Society = z.infer<typeof societySchema>;
// Any node of the graph: the society itself, a team or a person.
export type GraphNode = Society | Team | Person;
// Generated project files: text, plus the binary tool filter archive.
export type ProjectFiles = Record<string, string | Uint8Array>;
