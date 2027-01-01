// For tests: a paused page over the bed of an ordinary Berlin household at three in the morning, all of them asleep. The
// painter, the room, its people, the repaint queue and the retry wakes are the real ones.
import { expect, vi } from "vitest";
import { projectFromTemplate, registryTemplate } from "../../../../simulation/catalog/index.ts";
import { clearRetryPause, liveBodyLooks, onRetryWake, setRenderLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import { bedMotion, eyeCamera, floorInWorld, streetLocator, streetNavigation, type SceneCamera } from "../../../shared/layout/index.ts";
import { HomeCard } from "../../../shared/three/flat-card-test-support.ts";
import { Pictures } from "../../../shared/three/library/pictures-test-support.ts";
import { cityMesh, loadedPeople, onLibraryLoaded, requestLibrary, trafficInstances } from "../../../shared/three/index.ts";
import { scenePainter } from "../../../shared/view/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { streetLinen } from "./street-linen.ts";
import type { StreetCut } from "./street-playback-types.ts";
import { StreetRepaint } from "./street-repaint.ts";

const MINUTE = 180, later = setTimeout, open = new Set<{ close(): void }>();
type Looks = ReturnType<typeof liveBodyLooks>;
type House = ReturnType<typeof houseOf>;
const society = { ...projectFromTemplate(registryTemplate("society/berlin"), "Berlin"), id: "paused-home", bodyLooks: { mix: [{ look: "person" as const, share: 1 }] } };
const houses = new Map<string, House>();
let looks: Looks, schedule: ReturnType<typeof streetLocator>;
/** The folds of the cloth are opened by the page: one count for all canvases. */
export const folds = new Pictures();
/** What cut a frame off: it reaches nobody in the browser, and that frame asks for no other. */
export const cut: unknown[] = [];

function houseOf(id: string) {
  const home = streetContext(society)()!.city.places.get(id)!, { beds, fixtures } = floorInWorld(home.building, home.floor!);
  const sleepers = beds.map((b) => ({ id: b.id, mode: "walk", at: b.at, heading: b.heading, scale: b.scale, posture: "sleeping" as const, bed: bedMotion(b.cover, b.id, MINUTE), inside: true }));
  const from = (steps: number): SceneCamera => { const [x, y, z] = beds[0]!.at, { scale } = beds[0]!; return eyeCamera([x, y + .8 * scale, z + steps * scale], 0, .3, 60, 1280, 720, 4000); };
  return { id: home.building.id, floor: home.floor!, beds, fixtures, sleepers, unit: beds[0]!.scale * .709, near: from(1.2), away: from(60) };
}

export async function loadHomes(): Promise<void> {
  setRenderLook("detailed"); folds.folds();
  await loadStreetData(society);
  const { city } = streetContext(society)()!;
  schedule = streetLocator(city, society, streetNavigation(city, society).resolve); looks = liveBodyLooks(society);
  for (const id of ["home-becker", "home-hoffmann"]) houses.set(id, houseOf(id));
  requestLibrary(); while (!loadedPeople()) await new Promise((next) => later(next, 10));
}

/** It draws when it is asked to: by the painter, by the library and by a retry wake. */
export function homePage() {
  const canvas = new EventTarget() as HTMLCanvasElement, card = new HomeCard(canvas), painter = scenePainter(canvas), mesh = cityMesh(), linen = streetLinen(society, schedule), crew = houses.get("home-becker")!;
  mesh.looks = looks;
  const paint = (): void => {
    page.paints++;
    const { house } = page;
    let home: StreetCut | undefined;
    if (house) {
      home = { id: house.id, amount: 1, layers: [], inside: { index: house.floor, beds: house.beds, fixtures: house.fixtures } };
      linen.open(home, page.away ? house.away : house.near, { localMinute: MINUTE, tickSeconds: 60, renderTick: 5 } as NormalizedLiveFrame);
    }
    try { painter.paint({ again: () => { repaint.queue(); }, camera: page.away ? (house ?? crew).away : (house ?? crew).near, ratio: 1, mesh, ...(home && { overlay: home }),
      traffic: house ? trafficInstances(house.sleepers, "modern", {}, undefined, mesh.looks) : [], people: { unit: (house ?? crew).unit, romans: false, far: [] } }); } catch (e) { cut.push(e); }
  };
  const repaint = new StreetRepaint(paint, (next) => setTimeout(next, 16) as never, (id) => { clearTimeout(id); });
  const stops = [onLibraryLoaded(() => { repaint.queue(); }), onRetryWake(() => { repaint.queue(); })];
  const page = { card, paints: 0, away: false, house: crew as House | undefined, draw: (): void => { repaint.queue(); },
    enter(id?: string): void { page.house = id === undefined ? undefined : houses.get(id); repaint.queue(); },
    /** The grown-ups are taken for children, other people of the library, from the next picture on. */
    recast(): void { mesh.looks = Object.assign((id: string) => looks(id), looks, { child: () => true }); repaint.queue(); },
    /** Pictures and decoders on the card. */
    holds: (): readonly [number, number] => [card.pictures.left, card.decoders],
    close(): void { for (const stop of stops) stop(); repaint.cancel(); painter.dispose(); open.delete(page); } };
  open.add(page); repaint.queue();
  return page;
}
export type HomePage = ReturnType<typeof homePage>;
export function closeHomes(): void { for (const page of [...open]) page.close(); clearRetryPause(); }

/** Whether files are being read and unpacked: that takes real time, however slow the machine is. */
export const disk = { busy: (): boolean => false };
/** The page's time in steps. It stands still while the disk is busy. */
export async function pass(ms: number, step = 200): Promise<void> {
  for (let t = 0; t < ms; t += step) { await new Promise((next) => later(next, 1)); await vi.advanceTimersByTimeAsync(Math.min(step, ms - t)); while (disk.busy()) await new Promise((next) => later(next, 1)); }
}
/** A few milliseconds of the page at a time until `done`. */
export async function comes(done: () => boolean): Promise<void> {
  for (let i = 0; i < 600 && !done(); i++) await pass(4, 4);
  expect(done()).toBe(true);
}
