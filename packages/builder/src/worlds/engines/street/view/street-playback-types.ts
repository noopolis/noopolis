import type { PaintOverlay } from "../../../shared/view/index.ts";
import type { KitDetail, OpenFlat, PlacedBed, PlacedFixture, UndergroundCutSpec } from "../../../shared/layout/index.ts";
import type { MeshLayer } from "../../../shared/three/index.ts";

// A cutaway layer: one floor's model, or the facade and roof fading out around it.
export interface StreetCutLayer extends MeshLayer { floor?: number }

// What the street view draws over the city: a building opened to one floor (amount says how far),
// or only the walkways and road closures a street edit adds.
export interface StreetCut extends PaintOverlay {
  amount?: number;
  detail?: KitDetail | undefined;
  // The open floor: its index, its walk level and the kit fixtures people use on it.
  inside?: OpenFlat["floor"] & { index: number; base?: number; beds?: readonly PlacedBed[]; fixtures?: readonly PlacedFixture[] | undefined };
  underground?: UndergroundCutSpec | undefined;
  layers: StreetCutLayer[];
}
