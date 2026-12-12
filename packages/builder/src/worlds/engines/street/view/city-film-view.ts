// The tour film (city-film.ts) as the street view hosts it: the story the design tells (city-film-story.ts) and its shots,
// the poses its aerial shots take over this city's map, the tram or train its transit beat glances at, and the clock it
// asks to jump (`noopolis:tour-seek`) and to pace (`noopolis:tour-pace`). A design with no family story has no film.
import { bodyLook, bodyLookResolver, daylightLight, type Society } from "@noopolis/model";
import { cityLighting, sceneCamera as cityCamera, type Point } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { ShotMode } from "../layout/street-shot.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { filmCamera, type AerialPose } from "./city-film-camera.ts";
import { filmChat, type FilmChat } from "./city-film-chat.ts";
import type { FilmWriter } from "./city-film-messages.ts";
import { filmPlan } from "./city-film-plan.ts";
import { filmStory, goldenMinute, type FilmStory } from "./city-film-story.ts";
import { cityFilm, type CityFilm } from "./city-film.ts";
import type { StoryCard } from "./city-story-card.ts";
import { frameMinute } from "./city-tour-cast.ts";
import { streetSunContext } from "./street-live-helpers.ts";
import type { FollowEntry, StreetUi } from "./street-view-types.ts";

export interface CityFilmViewDeps {
  pane: HTMLElement;
  space: HTMLElement;
  ui: StreetUi;
  project: Society;
  city: DrawnStreetScene;
  follow: { follow(entry: FollowEntry): void; stop(): void };
  shot(mode: ShotMode, cut: boolean): void;
  vehicles(): ReadonlyMap<string, TrafficPose>;
  /** The place whose inside a person's body is in, if any. */
  inside(id: string): string | undefined;
  draw(): void;
  writer?: FilmWriter | undefined;
  signal: AbortSignal;
}

// The modes the transit beat may show, best first, and how far from the meeting place it looks for one, in units.
const BEAT_MODES = ["tram", "train", "rail", "subway", "bus", "ferry"], BEAT_REACH = 600;
// The opening's and the closing rise's share of the map, and their tilts: low, so the evening light rakes the roofs.
const OPENING_SPAN = .2, CLOSING_SPAN = .32, OPENING_TILT = .42, CLOSING_TILT = .5;

const pace = (speed: number | null): void => { window.dispatchEvent(new CustomEvent("noopolis:tour-pace", { detail: { speed } })); };

/** The film for a design, or undefined when it has no family story to tell. */
export function cityFilmFor(d: CityFilmViewDeps): ((card: StoryCard, ended: () => void, steer: (move: () => void) => void) => CityFilm) | undefined {
  const { project, city, ui, space } = d, sun = streetSunContext(project, city.mapCity);
  // The sun as the view lights it: the simulation's daylight sets how high it stands, so its dusk is the film's gold.
  const lit = (minute: number) => cityLighting({ minute, light: daylightLight(minute) }, null, sun).sun?.elevation ?? 90;
  // The family are people: a story whose cast the design draws as robots or animals is not told.
  const looks = bodyLookResolver(project), person = looks && ((id: string) => bodyLook(looks(id)).family === "people");
  const golden = goldenMinute(lit), tell = (now?: number) => filmStory(project.people, project.teams, { golden, now, person });
  // Any story at any time of day: which one plays is chosen when it starts, by the clock then.
  if (!tell(0)) return undefined;
  const home = city.frame || city.bounds, [l = 0, r = 0, b = 0, t = 0] = home, extent = Math.max(r - l, t - b);
  const building = (id: string) => city.places.get(id)?.building;
  const middle = (id: string): Point | undefined => { const p = building(id); return p && [p.x, p.shell.base + p.shell.height * .5, p.z]; };
  const transit = (near: string): FollowEntry | undefined => {
    const at = middle(near);
    if (!at) return undefined;
    let best: FollowEntry | undefined, score = Infinity;
    for (const [id, v] of d.vehicles()) {
      const rank = BEAT_MODES.indexOf(String(v.mode)), far = v.at ? Math.hypot((v.at[0] ?? 0) - (at[0] ?? 0), (v.at[2] ?? 0) - (at[2] ?? 0)) : Infinity;
      if (rank < 0 || far > BEAT_REACH || far + rank * 80 >= score) continue;
      score = far + rank * 80;
      best = { id, vehicleId: id, type: "vehicle", name: String(v.mode) };
    }
    return best;
  };
  const camera = filmCamera({ ui, draw: d.draw, signal: d.signal, zoomFor(pose) {
    const w = space.clientWidth, h = space.clientHeight, [x = 0, , z = 0] = pose.at, s = pose.span;
    const view = { ...ui, yaw: pose.yaw, tilt: pose.tilt, zoom: 1, orbitPan: { x: 0, y: 0 } };
    return cityCamera([x - s, x + s, z - s, z + s], s * .45, view, w, h, ui.cityPlan).fit / cityCamera(home, city.height, view, w, h, ui.cityPlan).fit;
  } });
  const make = (story: FilmStory, now: number | undefined, card: StoryCard, chat: FilmChat, ended: () => void, steer: (move: () => void) => void, signal: AbortSignal): CityFilm => {
    const homeAt = middle(story.home.id);
    return cityFilm({
      pane: d.pane, city: project.name, story, shots: filmPlan(story, project.name, { golden, now }), card, chat, camera, writer: d.writer,
      follow: { follow: entry => steer(() => d.follow.follow(entry)), stop: () => steer(() => d.follow.stop()) },
      shot: (mode, cut) => steer(() => d.shot(mode, cut)),
      overview(high) {
        // The opening looks across the city toward the family's home; the closing rise pulls back over the whole of it.
        const [cx, cz] = [(l + r) / 2, (b + t) / 2], [hx = cx, , hz = cz] = homeAt ?? [];
        const at: Point = high ? [cx, 0, cz] : [(cx + hx) / 2, 0, (cz + hz) / 2];
        return { at, span: extent * (high ? CLOSING_SPAN : OPENING_SPAN), yaw: ui.yaw, tilt: high ? CLOSING_TILT : OPENING_TILT };
      },
      placePose(id, close): AerialPose | undefined {
        const p = building(id), at = middle(id);
        if (!p || !at) return undefined;
        const size = Math.max(p.shell.width, p.shell.depth, p.shell.height);
        return { at, span: size * (close ? 1.7 : 4.5), yaw: ui.yaw, tilt: close ? .74 : .62 };
      },
      transit,
      tilt(tilt) { ui.tilt = tilt; },
      tilesPending: () => Number(d.pane.dataset["mapTilesPending"] ?? 0),
      inside: d.inside,
      pace,
      seek(minute) { window.dispatchEvent(new CustomEvent("noopolis:tour-seek", { detail: { minute } })); },
      ended,
      signal,
    });
  };
  // Each play tells the story the clock reaches soonest then, so its jump to it is short.
  return (card, ended, steer) => {
    const chat = filmChat(d.pane);
    let film: CityFilm | undefined, done: AbortController | undefined, raw: unknown;
    return {
      play() {
        const now = frameMinute(raw), story = tell(now) ?? tell(0);
        if (!story) return ended();
        film?.stop();
        done?.abort();
        done = new AbortController();
        film = make(story, now, card, chat, ended, steer, AbortSignal.any([d.signal, done.signal]));
        film.frame(raw);
        film.play();
      },
      stop() { film?.stop(); },
      frame(next) { raw = next; film?.frame(next); },
      viewerShot() { film?.viewerShot(); },
      get playing() { return film?.playing ?? false; },
    };
  };
}
