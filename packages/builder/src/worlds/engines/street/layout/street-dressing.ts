// The names a drawn street scene letters onto roofs, parks and station boards. The layout calls them where a name
// belongs, so a drawn mesh keeps its face order and shell spans; three/ supplies the lettering, which may need the
// browser's fonts. The live session builds without them: names take no room the session measures.
import type { FurnitureDressing, FurnitureKind, FurnitureStyle, HouseType, NetworkDressing, NetworkSurface, PlaceDressings, TransportNetwork } from "@noopolis/model";
import type { CitySolids, Material, MeshSink } from "../../../shared/layout/index.ts";
import type { StreetBuilding } from "./street-scene.ts";

// One line on a station board, in the shelter's own metres.
export interface BoardLine { y: number; z: number; width: number; height: number; depth: number; reverse: boolean; face: Material }

export function streetFamily(city?: string): "amsterdam" | "berlin" | "almagro" | undefined {
  if (city === "amsterdam" || city === "berlin") return city;
  if (city === "buenos-aires" || city === "buenos-aires-almagro") return "almagro";
  return undefined;
}

export interface StreetDressing {
  furnitureCity?: ReturnType<typeof streetFamily>;
  roofName(solids: CitySolids, place: StreetBuilding): void;
  parkName(solids: CitySolids, place: StreetBuilding, canopy: number): void;
  boardName(sink: MeshSink, name: string, line: BoardLine): void;
  // How the skin draws each network; rail drawn as water is a canal along the same track, a road can be laid in
  // stone. Colour only: the faces, and so everything the session measures, stay the same.
  networks?: Readonly<Partial<Record<TransportNetwork, NetworkDressing>>>;
  // The architecture the skin's art set paints when it dresses another skin's layout ("roman" for the Roman
  // Empire on a Metropolis). Paint only: lots, paths and stops keep the layout's own architecture.
  architecture?: string | undefined;
  // Generic grid-lot house style selected by a skin (e.g. classical-courtyard) without naming a city.
  houseType?: HouseType | undefined;
  forPlace?(id: string, district: string): StreetDressing | undefined;
  // The street furniture's style by kind (lamps, stops, stations, crossings). Drawn scenes only: the session builds
  // without a dressing, so a style that changes a model's shape moves nothing the simulation reads.
  furniture?: Readonly<FurnitureDressing> | undefined;
  // The model and name of each civic place kind (a city hall drawn as a curia). Drawn scenes only, like furniture.
  places?: Readonly<PlaceDressings> | undefined;
  // What the scene actually drew, as "kind:style" ("rail:cart-ruts", "lamp:torch"), for the view to report.
  inventory?: Set<string> | undefined;
  // The skin's name for a line's vehicles ("Carriage" for a bus), lettered on station boards.
  lineName?(mode: string): string;
  // The skin's accent colour for a transport mode's stop or station signage, if declared.
  lineColor?(mode: string): string | undefined;
}

// The layout's own style when the skin names none: what Roman and modern layouts drew before skins dressed them.
const nativeFurniture = {
  lamp: (roman: boolean) => roman ? "torch" : "lamp-post",
  stop: () => "sign-post",
  station: () => "shelter",
  crossing: () => "zebra",
} as const satisfies { [K in FurnitureKind]: (roman: boolean) => FurnitureStyle<K> };

/** The style a scene draws one kind of furniture in, noted in the dressing's inventory. */
export function furnitureStyle<K extends FurnitureKind>(dressing: StreetDressing | undefined, kind: K, roman: boolean): FurnitureStyle<K> {
  const chosen: FurnitureStyle<K> = dressing?.furniture?.[kind] ?? nativeFurniture[kind](roman);
  dressing?.inventory?.add(kind + ":" + chosen);
  return chosen;
}

type SurfacedNetwork = "road" | "foot" | "rail";
const nativeSurface: Readonly<Record<SurfacedNetwork, (roman: boolean, drawAs?: TransportNetwork) => NetworkSurface>> = {
  road: (roman) => roman ? "stone-paving" : "asphalt",
  foot: (roman) => roman ? "packed-earth" : "concrete",
  rail: (_roman, drawAs) => drawAs === "water" ? "canal" : "ballast",
};

/** The surface a scene paints a network in, noted in the dressing's inventory. */
export function networkSurface(dressing: StreetDressing | undefined, network: SurfacedNetwork, roman: boolean): NetworkSurface {
  const dressed = dressing?.networks?.[network];
  const chosen = dressed?.surface ?? nativeSurface[network](roman, dressed?.drawAs);
  dressing?.inventory?.add(network + ":" + chosen);
  return chosen;
}
