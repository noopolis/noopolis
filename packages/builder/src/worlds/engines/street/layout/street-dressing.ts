// The names a drawn street scene letters onto roofs, parks and station boards. The layout calls them where a name
// belongs, so a drawn mesh keeps its face order and shell spans; three/ supplies the lettering, which may need the
// browser's fonts. The live session builds without them: names take no room the session measures.
import type { CitySolids, Material, MeshSink } from "../../../shared/layout/city-solids.ts";
import type { StreetBuilding } from "./street-scene.ts";

// One line on a station board, in the shelter's own metres.
export interface BoardLine { y: number; z: number; width: number; height: number; depth: number; reverse: boolean; face: Material }

export interface StreetDressing {
  roofName(solids: CitySolids, place: StreetBuilding): void;
  parkName(solids: CitySolids, place: StreetBuilding, canopy: number): void;
  boardName(sink: MeshSink, name: string, line: BoardLine): void;
}
