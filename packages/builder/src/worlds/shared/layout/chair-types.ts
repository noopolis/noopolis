// A chair on casters that rolls out to meet whoever sits on it (chair-roll.ts): its measures, apart from the kit.
import type { Point3 } from "../../core/index.ts";

/** A chair that rolls and swivels, as it stands tucked under the desk: its base on the floor and the way its seat
 * faces; how far it rolls out and how far it swivels to the sitter's side (signed, about its column); its drawn
 * cushion's height over the floor and the heights its gas lift reaches. All in the room's units. */
export interface RollingChair {
  name: "office-chair"; at: Point3; heading: number; scale: readonly [number, number, number];
  out: number; swivel: number; cushion: number; travel: readonly [number, number];
  // How far behind its column the backrest's face stands, as drawn, over the height a seated back leans on.
  back: number;
  // The cushion height set for whoever sits on it, when not as drawn.
  height?: number | undefined;
  // The fixture id the room draws it under (as the figure `<id>/off`), so a view hides it while a moving copy shows.
  id?: string | undefined;
}
