// How a skin dresses what moves and what it moves on. Looks only: a dressed bus keeps the bus line's path,
// timing and stops, it is just drawn as a carriage. Engines keep one model per id below and choose by id,
// never by skin, so a new costume is a registry entry.
import { z } from "zod";
import { transportNetworks } from "./transport-kinds.ts";
import { civicPlaceKindIds } from "../project/place-kinds.ts";
import { corridorClassIds } from "../world/corridors.ts";

// The vehicle models an engine can draw. A transport kind names one; without one it draws its own.
export const vehicleModels = [
  "car", "bus", "tram", "train", "bicycle", "horse", "cart", "boat",
  // A covered four-wheeled coach behind a pair of horses (a raeda).
  "carriage",
  // A heavy solid-wheeled wagon behind a yoke of oxen (a plaustrum).
  "ox-wagon",
  // A wooden boat with a mast and a square sail.
  "sailboat",
  // A harbour passenger ferry: a double-ended hull with an open deck and the wheelhouse raised over the middle.
  "ferry",
  // A Florence Autolinee Toscane urban bus (white lower body, cobalt-blue roofline, dark glass band).
  "at-bus",
  // A Florence GEST AnsaldoBreda Sirio articulated tram (metallic silver body, Florentine crimson nose and roof stripe).
  "sirio-tram",
  // A Berlin BVG yellow double-decker bus (Enviro500).
  "double-decker-bus",
  // A Berlin BVG yellow low-floor articulated tram (Flexity Berlin).
  "yellow-tram",
  // A New York low-floor city bus (dark blue and light blue with yellow wave and yellow rear).
  "nyc-bus",
  // Personal vehicles: a black Dutch upright bike, a drop-bar racing bike, an e-bike with its battery on the down
  // tube, a front-box cargo bike, a round-bodied moped and a boxy shared e-moped.
  "omafiets", "racer-bike", "e-bike", "cargo-bike", "moped", "e-moped",
] as const;
export type VehicleModel = (typeof vehicleModels)[number];

// The surfaces an engine can paint a network in. Paint only: every face keeps its corners.
export const networkSurfaces = [
  // Roads.
  "asphalt", "stone-paving",
  // Footways.
  "concrete", "packed-earth",
  // Track beds.
  "ballast", "cart-ruts", "canal",
] as const;
export type NetworkSurface = (typeof networkSurfaces)[number];

// How a skin draws a network: rail dressed as water is a canal along the same track, and a road can be laid
// in stone. `drawAs` says what the network passes for, `surface` what it is painted in.
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/, "Write a colour as #rrggbb.");

export const networkDressingSchema = z.strictObject({
  drawAs: z.enum(transportNetworks).optional(),
  surface: z.enum(networkSurfaces).optional(),
  color: hexColor.optional(),
});
export type NetworkDressing = z.infer<typeof networkDressingSchema>;

// Generic grid-lot architectural house styles a skin can select without naming a city in shared engine code.
export const houseTypes = ["classical-courtyard"] as const;
export type HouseType = (typeof houseTypes)[number];

// How a skin paints one corridor class: a paving colour and optionally a network surface. Looks only: routing and
// behavior never read it, so the same quay is cobbles in one skin and asphalt in another with identical trips.
export const corridorArtSchema = z.partialRecord(z.enum(corridorClassIds), z.strictObject({
  color: z.string().regex(/^#[0-9a-f]{6}$/, "Write a corridor colour as #rrggbb.").optional(),
  surface: z.enum(networkSurfaces).optional(),
}));
export type CorridorArt = z.infer<typeof corridorArtSchema>;

// The street furniture an engine can draw, by kind. A skin picks one style per kind.
export const furnitureStyles = {
  // The light along a footway: modern lamp-post, timber torch, or fluted stone classical brazier.
  lamp: ["lamp-post", "torch", "brazier"],
  // A signed stop beside a road or track.
  stop: ["sign-post", "milestone"],
  // A line's terminal: a canopy with a name board.
  station: ["shelter", "portico"],
  // Where a footway crosses a road.
  crossing: ["zebra", "stepping-stones"],
} as const;
export type FurnitureKind = keyof typeof furnitureStyles;
export type FurnitureStyle<K extends FurnitureKind = FurnitureKind> = (typeof furnitureStyles)[K][number];

export const furnitureDressingSchema = z.strictObject({
  lamp: z.enum(furnitureStyles.lamp).optional(),
  stop: z.enum(furnitureStyles.stop).optional(),
  station: z.enum(furnitureStyles.station).optional(),
  crossing: z.enum(furnitureStyles.crossing).optional(),
});
export type FurnitureDressing = z.infer<typeof furnitureDressingSchema>;

// The building models an engine can draw for a civic place kind, in three art sets: a modern town, a dense
// modern city and Rome. A skin names one per kind; the engine keeps one builder per id.
export const placeModels = [
  // A modern town.
  "clock-tower-hall", "columned-courthouse", "police-station", "bay-door-firehouse", "glass-hospital", "post-office",
  "spire-temple", "playhouse", "stadium-bowl", "bathhouse", "bank-hall", "gallery-museum", "reading-library",
  "records-hall", "town-square",
  // A dense modern city: taller and wider.
  "civic-center-tower", "justice-tower", "precinct-tower", "hose-tower-firehouse", "medical-tower", "mail-center",
  "cathedral", "opera-house", "arena-dome", "spa-tower", "bank-tower", "museum-atrium", "library-tower",
  "archive-vault", "civic-plaza",
  // Rome.
  "curia", "basilica", "statio-urbana", "vigiles-station", "valetudinarium", "cursus-statio", "pediment-temple",
  "theatrum", "amphitheatrum", "thermae", "argentaria", "pinacotheca", "bibliotheca", "tabularium", "forum",
  // Classical Greece.
  "bouleuterion", "dikasterion", "toxotai-post", "krene-station", "asklepieion", "kerykeion", "doric-temple",
  "theatron", "stadion", "palaistra", "argyrokopeion", "pinakotheke", "gymnasion-hall", "metroon", "agora",
] as const;
export type PlaceModel = (typeof placeModels)[number];

// How one civic place kind is dressed: its display name in the skin and the model its building is drawn as.
export const placeDressingSchema = z.strictObject({
  name: z.string().min(1),
  model: z.enum(placeModels),
});
export type PlaceDressing = z.infer<typeof placeDressingSchema>;
export const placeDressingsSchema = z.partialRecord(z.enum(civicPlaceKindIds), placeDressingSchema);
export type PlaceDressings = z.infer<typeof placeDressingsSchema>;

// The classes of railway service a world runs. Which class a train runs is behavior; how it looks is the skin's.
export const railServices = ["intercity", "sprinter", "high-speed"] as const;
export type RailService = (typeof railServices)[number];

// The train sets an engine can draw a railway service as, each after a real fleet: its cars, decks, nose and livery.
export const trainModels = [
  // A yellow double-deck intercity with blue doors and a blunt yellow cab (NS VIRM).
  "ns-virm",
  // A yellow single-deck intercity with a blue window band rising into a black cab mask (NS ICNG).
  "ns-icng",
  // A short articulated low-floor yellow sprinter on shared bogies (NS SNG).
  "ns-sng",
  // A white high-speed set with a red stripe and a long pointed nose (DB ICE 3neo).
  "db-ice-3neo",
  // A sixteen-car dark blue high-speed set with yellow accents (Eurostar e320).
  "eurostar-e320",
  // An eight-car coral-red and silver Italian high-speed train (Trenitalia Frecciarossa 1000 / ETR 400).
  "fs-frecciarossa-1000",
  // A seven-car metallic bordeaux high-speed train with gold stripe (Italo EVO / ETR 675).
  "italo-evo",
  // A five-car double-deck regional train in slate, cobalt blue and yellow-gold (Trenitalia Rock / ETR 521).
  "fs-rock",
  // A four-car single-deck regional train in slate, cobalt blue and yellow-gold (Trenitalia Pop / ETR 104).
  "fs-pop",
  // A ten-car double-deck high-speed set in Carmillon white, charcoal and carmine (SNCF TGV Duplex).
  "sncf-tgv-duplex",
  // An eight-car double-deck regional EMU in IDFM white, silver and sky blue (SNCF Regio 2N).
  "sncf-regio2n",
  // A five-car double-deck RER express set in IDFM/RATP white, carmine and sky blue (RATP MI 09).
  "ratp-mi09",
  // A four-car ochre-and-ruby-red Berlin S-Bahn half-train on third rail (BR 481/482).
  "sbahn-br481",
  // A four-car slate, yellow and green ODEG Desiro HC regional express (RE1).
  "odeg-desiro-hc",
  // A four-car traffic-red DB Regio double-deck regional train with light grey doors (Twindexx).
  "db-twindexx",
  // Tokaido Shinkansen N700S: 16-car pure white high-speed set with dual cobalt blue stripes.
  "jr-n700s",
  // Tohoku Shinkansen E5: 10-car Tokiwa teal-green and white high-speed set with Hayate pink stripe.
  "jr-e5",
  // JR East E235-0 Yamanote Line: 11-car stainless commuter set with uguisu yellow-green doors and mask.
  "jr-e235",
  // JR East E233-0 Chuo Rapid: 10-car stainless commuter set with vermilion orange stripe.
  "jr-e233",
  // JR East E233-1000 Keihin-Tohoku: 10-car stainless commuter set with sky blue stripe.
  "jr-e233-kt",
] as const;
export type TrainModel = (typeof trainModels)[number];

// How one transport kind is dressed: its display name and, optionally, the model its vehicles are drawn as. A
// railway kind may also name the train sets drawn for each service class, taken in turn by the trains of that class.
export const transportDressingSchema = z.strictObject({
  name: z.string().min(1),
  color: z.string().regex(/^#[0-9a-f]{6}$/, "Write a transport colour as #rrggbb.").optional(),
  model: z.enum(vehicleModels).optional(),
  trains: z.partialRecord(z.enum(railServices), z.array(z.enum(trainModels)).min(1)).optional(),
});
export type TransportDressing = z.infer<typeof transportDressingSchema>;
