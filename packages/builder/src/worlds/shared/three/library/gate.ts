// Where the library people are worn, and their file: the Detailed look of the cities listed here. The file is asked for
// after the first picture of such a city; until it is in, everybody stays as they were.
import { renderLook } from "../../../core/index.ts";
import { zoomDetail, type ZoomView } from "../quality.ts";
import { guest, holding, type Library, type PeopleDraws } from "./frame.ts";

const cities: ReadonlySet<string> = new Set(["berlin", "paris", "amsterdam", "tokyo", "florence", "doral"]);
/** The cities of the Romans (romans.ts), whose dress follows the period. */
const roman: ReadonlySet<string> = new Set(["rome"]);
type Loaded = Library & { readonly waitingForBike: () => boolean; readonly pedals: typeof import("./pedals.ts").pedals };
let asked: Promise<void> | undefined, library: Loaded | undefined, waiting = false;
const listeners = new Set<() => void>();

/** Notifies mounted views that people library assets or GPU state changed. */
export function notifyLibrary(): void { for (const fn of [...listeners]) fn(); }

/** Subscribes to people library readiness and failure events so quiet views repaint immediately. */
export function onLibraryLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Whether a city uses the library people in the Detailed look regardless of current zoom. */
export const wantsLibrary = (city: string | undefined): boolean =>
  city !== undefined && (cities.has(city) || roman.has(city)) && renderLook() === "detailed";

/** Whether a city wears the library people in the look drawn now. */
export const wearsLibrary = (city: string | undefined, canvas?: HTMLCanvasElement, view: ZoomView = 0): boolean =>
  wantsLibrary(city) && (!canvas || zoomDetail(canvas, view) === 2);

/** Whether a city wears the Romans. */
export const wearsRomans = (city: string | undefined): boolean => city !== undefined && roman.has(city);

/** Everybody of the library, once the card of a canvas holds them (crowd.ts): from then on the crowd on it wears them. */
export const libraryPeople = (canvas: HTMLCanvasElement, romans = false): Library | undefined => { const people = loadedPeople(romans); return people && holding.get(canvas) === people.data ? people : undefined; };
/** Their file, as soon as it is in: a picture that carries it gets them ready while everybody is still drawn as before. */
export function loadedPeople(romans?: false): Loaded | undefined;
export function loadedPeople(romans: boolean): Library | undefined;
export function loadedPeople(romans = false): Library | undefined { return romans ? guest.library : library; }
/** Whether the file is on its way, so a still picture asks for another. */
export const libraryWaiting = (): boolean => waiting || !!guest.waiting || !!library?.waitingForBike();

/** Asks for the file, once. A page without it keeps the people it has. */
export function requestLibrary(romans = false): void {
  if (romans) return void import("./romans.ts").then(({ romansIn }) => romansIn(() => notifyLibrary()), () => notifyLibrary());
  if (asked) return;
  waiting = true;
  asked = (async () => {
    const bytes = await (await import("#library-people")).loadPeopleFile("people");
    if (!bytes) return;
    const [{ readPeople }, { LibraryCrowd: Crowd }, { figureCrown: crown }, { withChildren }, { pedals, waitingForBike }] = await Promise.all([import("./pack.ts"), import("./crowd.ts"), import("./crown.ts"), import("./child.ts"), import("./pedals.ts")]);
    library = { data: withChildren(await readPeople(bytes)), Crowd, crown, pedals, waitingForBike };
  })().catch(() => {}).finally(() => { waiting = false; notifyLibrary(); });
}

// Use the same twelve-second retention as the bounded pool of close bodies. Dropping
// the whole renderer on every turn otherwise downloads the same faces on the next step.
export class StreetPeople {
  private crowd?: PeopleDraws;
  private timer?: ReturnType<typeof setTimeout>;
  use(load: () => PeopleDraws): PeopleDraws {
    if (this.timer !== undefined) { clearTimeout(this.timer); delete this.timer; }
    return this.crowd ??= load();
  }
  away(detailed: boolean, immediate = false): void {
    if (!this.crowd) return;
    if (!detailed || immediate) this.dispose();
    else this.timer ??= setTimeout(() => this.dispose(), 12000);
  }
  dispose(): void {
    clearTimeout(this.timer); delete this.timer;
    this.crowd?.dispose(); delete this.crowd;
  }
}
