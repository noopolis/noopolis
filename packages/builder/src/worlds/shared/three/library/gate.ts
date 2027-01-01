// Where the library people are worn, and their file: the Detailed look of the cities listed here. The file is asked for
// after the first picture of such a city; until it is in, everybody stays as they were.
import { chosenLook, renderLook } from "../../../core/index.ts";
import { phoneTier, zoomDetail, type ZoomView } from "../quality.ts";
import type { SceneCamera } from "../../layout/index.ts";
import { guest, holding, notifyLibrary, SEEN_PX, type Library, type PeopleDraws } from "./frame.ts";

const cities: ReadonlySet<string> = new Set(["berlin", "paris", "amsterdam", "tokyo", "florence", "doral"]);
/** The cities of the Romans (romans.ts), whose dress follows the period; those of them who wear a chiton live in Athens. */
const roman: ReadonlySet<string> = new Set(["rome", "pompeii", "athens"]);
type Loaded = Library & { readonly waitingForBike: () => boolean; readonly pedals: typeof import("./pedals.ts").pedals };
/** Roman cities whose crowd keeps its dots from afar, in the colour of their cloth. */
const dotted: ReadonlySet<string> = new Set(["pompeii", "athens"]);
let asked: Promise<void> | undefined, library: Loaded | undefined, waiting = false;
let activeCrowds = 0, releaseTimer: ReturnType<typeof setTimeout> | undefined;

/** Drops the decoded people library from JS memory when no crowd is active (phones resting at overview or switching cities). */
export function releaseLibrary(): void {
  clearTimeout(releaseTimer); releaseTimer = undefined;
  if (activeCrowds === 0 && !waiting) { library = undefined; asked = undefined; }
}

/** Whether a city uses the library people in the Detailed look regardless of current zoom. */
export const wantsLibrary = (city: string | undefined): boolean =>
  city !== undefined && (cities.has(city) || roman.has(city)) && renderLook() === "detailed";

/** Whether the far crowd of a city fades to small figures until the library people are in. */
export const calmsCrowd = (city: string | undefined): boolean => wantsLibrary(city) && !dotted.has(city!);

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
/** Whether somebody `away` units from the eye is tall enough in the picture to be seen; `unit`: how long a metre is. */
export const tallEnough = ({ perspective, scale }: Pick<SceneCamera, "perspective" | "scale">, away: number, unit: number): boolean => 1.75 * unit * (perspective ? perspective.focal / Math.max(1, away) : scale) >= SEEN_PX;
/** Whether the file is on its way, so a still picture asks for another. */
export const libraryWaiting = (): boolean => waiting || !!guest.waiting || !!library?.waitingForBike();

/** Asks for the file, once. A page without it keeps the people it has. */
export function requestLibrary(romans = false): void {
  if (romans) return void import("./romans.ts").then(({ romansIn }) => romansIn(() => notifyLibrary()), () => notifyLibrary());
  if (asked) return;
  waiting = true;
  asked = (async () => {
    const { loadPeopleFile } = await import("#library-people"), bytes = await loadPeopleFile("people");
    if (!bytes) return;
    const [{ readPeople }, { LibraryCrowd: Crowd }, { figureCrown: crown }, { withChildren }, { pedals, waitingForBike }] = await Promise.all([import("./pack.ts"), import("./crowd.ts"), import("./crown.ts"), import("./child.ts"), import("./pedals.ts")]);
    const again = async (): Promise<Uint32Array> => withChildren(await readPeople((await loadPeopleFile("people"))!)).shape;
    library = { data: { ...withChildren(await readPeople(bytes)), again }, Crowd, crown, pedals, waitingForBike };
  })().catch(() => {}).finally(() => { waiting = false; notifyLibrary(); });
}

// Use the same twelve-second retention as the bounded pool of close bodies. Dropping
// the whole renderer on every turn otherwise downloads the same faces on the next step.
export class StreetPeople {
  private crowd?: PeopleDraws;
  private timer?: ReturnType<typeof setTimeout>;
  use(load: () => PeopleDraws): PeopleDraws {
    if (this.timer !== undefined) { clearTimeout(this.timer); delete this.timer; }
    clearTimeout(releaseTimer); releaseTimer = undefined;
    if (!this.crowd) { this.crowd = load(); activeCrowds++; }
    return this.crowd;
  }
  away(detailed: boolean, immediate = false): void {
    if (!this.crowd) return;
    if (!detailed || immediate) {
      this.dispose();
      if (immediate && activeCrowds === 0 && !chosenLook() && phoneTier()) {
        releaseTimer ??= setTimeout(() => { releaseTimer = undefined; releaseLibrary(); }, 8000);
      }
    } else this.timer ??= setTimeout(() => this.dispose(), 12000);
  }
  dispose(): void {
    clearTimeout(this.timer); delete this.timer;
    if (this.crowd) {
      activeCrowds = Math.max(0, activeCrowds - 1);
      this.crowd.dispose(); delete this.crowd;
    }
  }
}
