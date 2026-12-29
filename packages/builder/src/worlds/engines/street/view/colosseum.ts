// Rome's Colosseum after its measured drawings stands in the Detailed look only, in place of the plain body that every look
// has in the scene. The plain body stays in the scene for picking, and comes back while its own inside is open. This file is
// all the other cities carry of it.
import { renderLook } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMesh, Span } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import type { DrawnStands } from "../three/pompeii-stands.ts";
import type { LiveColosseum } from "./colosseum-live.ts";

const NAME = "Amphitheatrum Flavium";
interface Place { readonly shell?: { readonly first?: number | undefined; readonly end?: number | undefined } | undefined }
interface Opened { readonly id?: string | null | undefined; readonly amount?: number | undefined }
interface Arena { readonly b: MapBuilding; live?: LiveColosseum; loading?: boolean }

const arenas = new WeakMap<CityMap, Arena | null>(), told = new WeakSet<HTMLElement>();
let standing = false;
const arenaOf = (map: CityMap | undefined): Arena | null => {
  if (map?.city !== "rome" || renderLook() !== "detailed") return null;
  let arena = arenas.get(map);
  if (arena === undefined) { const b = map.buildings.find(({ name }) => name === NAME); arenas.set(map, arena = b ? { b } : null); }
  return arena;
};

/** Fetches the code and prepares the models; settles once they can be drawn. */
export async function loadColosseum(map: CityMap): Promise<void> {
  const arena = arenaOf(map);
  if (!arena || arena.live) return;
  const { liveColosseum } = await import("./colosseum-live.ts");
  arena.live ??= liveColosseum(map, arena.b);
}

export interface ColosseumScene {
  readonly camera: SceneCamera; readonly pane: HTMLElement; readonly open: Opened | undefined; readonly ghosts: readonly Span[] | undefined;
  readonly minute: number | undefined; readonly weather: { sun?: number; rain?: number; wind?: number } | undefined; readonly sun: readonly number[] | undefined;
  /** The id its place opens by, and its body in the scene. */
  readonly id: string; readonly place: Place | undefined;
  again(): void;
}
export interface ColosseumDraw { readonly replacedSpans: readonly Span[]; readonly standIns: readonly { readonly mesh: CityMesh; readonly version: number }[] }

/** What to draw for the building this frame, or undefined where the plain body stays. Tells the pane how the awning is. */
export function colosseumDraw(map: CityMap | undefined, scene: (b: MapBuilding) => ColosseumScene): ColosseumDraw | undefined {
  const arena = arenaOf(map);
  if (!map || !arena) return undefined;
  const { camera, pane, open, ghosts, minute, weather, sun, id, place, again } = scene(arena.b), { first = 0, end = 0 } = place?.shell ?? {};
  standing = false;
  if (!arena.live) {
    if (!arena.loading) { arena.loading = true; void loadColosseum(map).then(again); }
    return undefined;
  }
  const { live } = arena;
  if (!told.has(pane)) { told.add(pane); pane.addEventListener("noopolis:awning", () => { arena.live?.toggle(); again(); }); }
  const { models, out, moving } = live.draw(camera, { minute: (minute ?? 0) % 1440, weather, sun: sun && [sun[0] ?? 0, sun[1] ?? 0, sun[2] ?? 0] });
  if (moving) setTimeout(again, 60);
  const word = `${out ? "out" : "in"} ${id}`;
  if (pane.dataset["awning"] !== word) pane.dataset["awning"] = word;
  if (!models || end <= first || (open?.amount ?? 0) > 0 && open?.id === id || ghosts?.some(([a, b]) => a < end && b > first)) return undefined;
  standing = true;
  return { replacedSpans: [[first, end]], standIns: models };
}

/** Does the new body stand in this city now? Then the seats of the plain one are not there. */
export const colosseumStands = (city: string | undefined): boolean => city === "rome" && standing && renderLook() === "detailed";

/** The people of the new body: in their seats, and on their way in and out. */
export function colosseumPeople(map: CityMap | undefined, minute: number, camera: SceneCamera): DrawnStands | undefined {
  const arena = arenaOf(map);
  return standing && arena?.live ? arena.live.people(camera, minute) : undefined;
}
