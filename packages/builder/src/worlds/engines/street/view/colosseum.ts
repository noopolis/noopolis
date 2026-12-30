// Rome's Colosseum after its measured drawings stands in the Detailed look only, in place of the plain body that every look
// has in the scene. The plain body stays in the scene for picking, and comes back while its own inside is open. This file is
// all the other cities carry of it.
import { clearRetryPause, nextRetryAt, nowMs, renderLook } from "../../../core/index.ts";
import type { Point, SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMesh, OwnDraw, Span } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import type { DrawnStands } from "../three/pompeii-stands.ts";
import type { ArenaView, LiveColosseum, LiveGround, LiveModels } from "./colosseum-live.ts";

const NAME = "Amphitheatrum Flavium";
interface Place { readonly shell?: { readonly first?: number | undefined; readonly end?: number | undefined } | undefined }
interface Opened { readonly id?: string | null | undefined; readonly amount?: number | undefined; readonly inside?: { readonly index: number } | undefined }
interface Arena { readonly b: MapBuilding; id?: string; live?: LiveColosseum; loading?: boolean; retryAt?: number }

const arenas = new WeakMap<CityMap, Arena | null>(), told = new WeakSet<HTMLElement>();
/** Whether the house of the new body is in the picture, and whether the new body or its opened ground floor hides the plain one's seats. */
let standing = false, instead = false, bare = false;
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

function fetchFor(map: CityMap, arena: Arena, again: () => void): void {
  if (!arena.loading && (arena.retryAt ?? 0) <= nowMs()) {
    arena.loading = true;
    void loadColosseum(map).then(() => { clearRetryPause("colosseum"); again(); }, () => { arena.loading = false; arena.retryAt = nextRetryAt("colosseum"); });
  }
}

export interface ColosseumScene {
  readonly camera: SceneCamera; readonly pane: HTMLElement; readonly open: Opened | undefined; readonly ghosts: readonly Span[] | undefined;
  readonly minute: number | undefined; readonly weather: { sun?: number; rain?: number; wind?: number } | undefined; readonly sun: readonly number[] | undefined;
  /** The id its place opens by, and its body in the scene. */
  readonly id: string; readonly place: Place | undefined;
  /** The square round it. A plain sheet for the pointer lies under its paving, also under the arena. */
  readonly square?: Place | undefined;
  again(): void;
}
export interface ColosseumDraw { readonly replacedSpans?: readonly Span[]; readonly standIns?: LiveModels; readonly groundCut?: LiveGround; readonly own?: OwnDraw }

/** What to draw for the building this frame, or undefined where the plain body stays. Tells the pane how the awning is. */
export function colosseumDraw(map: CityMap | undefined, scene: (b: MapBuilding) => ColosseumScene): ColosseumDraw | undefined {
  const arena = arenaOf(map);
  if (!map || !arena) return undefined;
  const { camera, pane, open, ghosts, minute, weather, sun, id, place, square, again } = scene(arena.b), spanOf = (of: Place | undefined): Span => [of?.shell?.first ?? 0, of?.shell?.end ?? 0], [first, end] = spanOf(place);
  standing = instead = bare = false;
  arena.id = id;
  if (!arena.live) { fetchFor(map, arena, again); return undefined; }
  const { live } = arena;
  if (!told.has(pane)) { told.add(pane); for (const [name, order] of [["awning", "toggle"], ["ships", "ships"]] as const) pane.addEventListener("noopolis:" + name, () => { arena.live?.[order](again); again(); }); }
  const { models, out, moving, ships, groundCut } = live.draw(camera, { minute: (minute ?? 0) % 1440, weather, sun: sun && [sun[0] ?? 0, sun[1] ?? 0, sun[2] ?? 0] }, again);
  if (moving) setTimeout(again, ships === "on" ? 16 : 60);
  const word = `${out ? "out" : "in"} ${id}`;
  if (pane.dataset["awning"] !== word) pane.dataset["awning"] = word;
  const opened = (open?.amount ?? 0) > 0 && open?.id === id, show = `${ships} ${id}`;
  if (pane.dataset["ships"] !== show) pane.dataset["ships"] = show;
  // The upper floor of the opened building is the seats, with everyone in them.
  if (opened) { bare = true; instead = !!models; standing = instead && (open?.inside?.index ?? 0) > 0; }
  const own = models && live.own(camera), near = own && { own };
  if (opened) return instead && (open?.inside?.index ?? 0) > 0 ? near : undefined;
  if (!models || end <= first || ghosts?.some(([a, b]) => a < end && b > first)) return undefined;
  standing = instead = true;
  return { ...near, replacedSpans: [[first, end], ...(groundCut ? [spanOf(square)] : [])], standIns: models, ...(groundCut && { groundCut }) };
}

interface OpenFloor {
  readonly id: string; readonly amount: number; layers: { mesh: CityMesh; alpha: number }[]; walls: readonly object[]; stairs: { at: Point } | null | undefined;
  readonly inside: { readonly index: number; readonly labels: readonly { readonly name: string; at: Point }[] };
}
/** The opened floor of the building after its drawings, in place of the plain one; every other building's floor as it is. */
export function colosseumOpened<T extends OpenFloor>(map: CityMap | undefined, floor: T, camera: SceneCamera, again: () => void): T {
  const arena = arenaOf(map);
  if (!map || !arena || arena.id !== floor.id) return floor;
  if (!arena.live) { fetchFor(map, arena, again); return floor; }
  const { index, labels } = floor.inside, open = arena.live.opened(index, floor.amount, camera, floor.layers[0]?.mesh.robotBodies ?? []);
  if (!open) { setTimeout(again, 0); return floor; }
  const rooms = labels.flatMap((label) => { const at = open.rooms.get(label.name); return at ? [{ ...label, at }] : []; });
  return { ...floor, layers: open.layers, walls: [], stairs: floor.stairs && { ...floor.stairs, at: open.stair }, inside: { ...floor.inside, labels: [...rooms, ...open.labels] }, groundCut: open.cavity && { cavity: open.cavity } };
}

/** From where a visitor in the sky sees the show that begins now; the awning goes in for it. */
export const colosseumView = (map: CityMap | undefined): ArenaView | undefined => arenaOf(map)?.live?.over();

/** Does the new body stand or lie open in this city now? Then the seats of the plain one are not there. */
export const colosseumStands = (city: string | undefined): boolean => city === "rome" && instead && renderLook() === "detailed";

/** The people of the new body: in their seats, and on their way in and out. */
export function colosseumPeople(map: CityMap | undefined, minute: number, camera: SceneCamera): DrawnStands | undefined {
  const arena = arenaOf(map);
  return standing && arena?.live ? arena.live.people(camera, minute, bare) : undefined;
}
