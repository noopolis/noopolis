import type { PaintOverlay } from "../../../shared/view/city-software-support.ts";
import type { UndergroundCutSpec } from "../../../shared/layout/place-frame.ts";
import type { MeshLayer } from "../../../shared/three/scene-input.ts";

// A cutaway layer: one floor's model, or the facade and roof fading out around it.
export interface StreetCutLayer extends MeshLayer { floor?: number }

// What the street view draws over the city: a building opened to one floor (amount says how far),
// or only the walkways and road closures a street edit adds.
export interface StreetCut extends PaintOverlay {
  amount?: number;
  inside?: { index: number; base?: number };
  underground?: UndergroundCutSpec | undefined;
  layers: StreetCutLayer[];
}
