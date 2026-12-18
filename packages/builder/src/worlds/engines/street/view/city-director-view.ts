// The real map's tour (city-director.ts) as the street view hosts it: the still shots it asks for (a stop, framed as the
// follow frames a body), what counts as in the shot, and the point the view clears buildings and trees in front of.
import type { Society } from "@noopolis/model";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CameraFlight } from "../../../shared/view/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { ShotMode } from "../layout/street-shot.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { cityDirector, type CityDirector } from "./city-director.ts";
import type { FilmWriter } from "./city-film-messages.ts";
import { cityFilmFor } from "./city-film-view.ts";
import type { MomentSubject } from "./city-moments.ts";
import type { StoryTeller } from "./city-story-voice.ts";
import type { StreetCamera } from "./street-camera-modes.ts";
import { frameStreetLandmark } from "./street-station-view.ts";
import type { ActorPose, FollowEntry, StreetUi } from "./street-view-types.ts";

// The follow's own shot of a body, in resident heights (street-follow.ts), and the share of the canvas round its middle
// a subject must stand in to count as shown.
const FOLLOW_SPAN = 5.6, MARGIN_X = .06, MARGIN_TOP = .08, MARGIN_BOTTOM = .1;
// How far from a stop's own place its platform may stand, and from a transfer hub's (a square with stops round it), in
// resident heights.
const STOP_REACH = 14, HUB_REACH = 40, PLATFORM_GAP = .05;

export interface CityDirectorViewDeps {
  pane: HTMLElement;
  space: HTMLElement;
  ui: StreetUi;
  project: Society;
  city: DrawnStreetScene;
  follow: { follow(entry: FollowEntry): void; stop(): void };
  flight: CameraFlight;
  shots: Pick<StreetCamera, "shot" | "place" | "gliding" | "mode" | "inset">;
  trackingPose(entry: FollowEntry): ActorPose | undefined;
  vehicles(): ReadonlyMap<string, TrafficPose>;
  camera(): SceneCamera | undefined;
  draw(): void;
  offer: boolean;
  tell?: StoryTeller | undefined;
  /** The browser model the tour film's family messages are written on. */
  writer?: FilmWriter | undefined;
  signal: AbortSignal;
}

/** Whether a screen point lies inside the shot, clear of the canvas edges and of the bottom `covered` pixels (the story
 * card). */
export const inShot = (p: { x: number; y: number }, w: number, h: number, covered = 0): boolean =>
  p.x > w * MARGIN_X && p.x < w * (1 - MARGIN_X) && p.y > h * MARGIN_TOP && p.y < Math.min(h * (1 - MARGIN_BOTTOM), h - covered);

type Spot = readonly [number, number, number];

export function mountCityDirector(d: CityDirectorViewDeps): { director: CityDirector; focus(): Spot | undefined } {
  const { city, ui, space, flight, draw } = d, scale = city.residentScale ?? 1;
  let spot: Spot | undefined, want: ShotMode = "sky";
  const director = cityDirector({
    pane: d.pane, ui, project: d.project, transit: city.transit, offer: d.offer, tell: d.tell, signal: d.signal,
    follow: { follow(entry) { spot = undefined; d.follow.follow(entry); }, stop: d.follow.stop },
    shot(mode) { want = mode; if (mode !== "platform") d.shots.shot(mode); },
    look(subject) {
      if (!subject.at) return;
      spot = [subject.at[0], 0, subject.at[1]];
      // A placed camera on the stop's platform when it has one; else the eye in the sky frames the stop.
      const platform = want === "platform" ? nearestStation(spot, subject.id.startsWith("hub/") ? HUB_REACH : STOP_REACH, subject.id) : undefined;
      if (platform) return d.shots.place(platform);
      d.shots.place(null);
      frameStreetLandmark({ at: [...spot], span: FOLLOW_SPAN * scale * (subject.span ?? 1) }, city, space, ui, d.camera(), flight, draw);
    },
    visible,
    flying: () => flight.active || d.shots.gliding,
    drawn: id => d.vehicles().has(id),
    film: (card, ended, steer) => cityFilmFor({ pane: d.pane, space, ui, project: d.project, city, follow: d.follow, shot: (mode, cut) => d.shots.shot(mode, cut),
      vehicles: d.vehicles, inside: id => d.trackingPose({ id, name: id, type: "agent" })?.inside?.id, draw, writer: d.writer, signal: d.signal }, card, ended, steer),
  });
  function visible(subject: MomentSubject, covered: number): boolean {
    if (subject.type === "spot") return !!subject.at;
    const pose = d.trackingPose({ id: subject.id, name: subject.name, type: subject.type, ...(subject.vehicleId && { vehicleId: subject.vehicleId }) });
    const camera = d.camera();
    if (!pose?.at || pose.offstage || !camera || (subject.vehicleId && !d.vehicles().has(subject.vehicleId))) return false;
    // The shot keeps its subject above the story card.
    d.shots.inset(covered);
    // The body's middle, at its own size (people stand smaller indoors): a street eye's feet may stand below the frame
    // while the body fills it.
    const [x = 0, y = 0, z = 0] = pose.at;
    return inShot(camera.project([x, y + .5 * (pose.scale ?? scale), z]), camera.w, camera.h, covered);
  }
  // The stop's platform: its waiting edge and the track beside it, within a short walk of the spot.
  // The platform nearest a stop: its own when it has one, else any within reach. Terminals of trains and ferries and
  // underground entrances are places to find, not platforms (their edge and track are one point), so they never count.
  function nearestStation([x, , z]: Spot, reach: number, id: string): { walk: Spot; ride: Spot } | undefined {
    let best: { walk: Spot; ride: Spot } | undefined, near = reach * scale;
    for (const s of city.transit?.stations.values() ?? []) {
      if (Math.hypot(s.ride[0] - s.walk[0], s.ride[2] - s.walk[2]) < PLATFORM_GAP * scale) continue;
      const far = id === "stop/" + s.line + "/" + s.stop ? -1 : Math.hypot(s.at[0] - x, s.at[2] - z);
      if (far < near) { near = far; best = { walk: s.walk, ride: s.ride }; }
    }
    return best;
  }
  return { director, focus: () => (director.active ? spot : undefined) };
}
