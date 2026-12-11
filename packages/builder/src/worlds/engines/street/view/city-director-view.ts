// The real map's tour (city-director.ts) as the street view hosts it: the still shots it asks for (a stop, framed as the
// follow frames a body), what counts as in the shot, and the point the view clears buildings and trees in front of.
import type { Society } from "@noopolis/model";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CameraFlight } from "../../../shared/view/index.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { cityDirector, type CityDirector } from "./city-director.ts";
import type { MomentSubject } from "./city-moments.ts";
import type { StoryTeller } from "./city-story-voice.ts";
import { frameStreetLandmark } from "./street-station-view.ts";
import type { ActorPose, FollowEntry, StreetUi } from "./street-view-types.ts";

// The follow's own shot of a body, in resident heights (street-follow.ts), and the share of the canvas round its middle
// a subject must stand in to count as shown.
const FOLLOW_SPAN = 5.6, MARGIN_X = .06, MARGIN_TOP = .08, MARGIN_BOTTOM = .1;

export interface CityDirectorViewDeps {
  pane: HTMLElement;
  space: HTMLElement;
  ui: StreetUi;
  project: Society;
  city: DrawnStreetScene;
  follow: { follow(entry: FollowEntry): void; stop(): void };
  flight: CameraFlight;
  trackingPose(entry: FollowEntry): ActorPose | undefined;
  vehicles(): ReadonlyMap<string, unknown>;
  camera(): SceneCamera | undefined;
  draw(): void;
  offer: boolean;
  tell?: StoryTeller | undefined;
  signal: AbortSignal;
}

/** Whether a screen point lies inside the shot, clear of the canvas edges and of the bottom `covered` pixels (the story
 * card). */
export const inShot = (p: { x: number; y: number }, w: number, h: number, covered = 0): boolean =>
  p.x > w * MARGIN_X && p.x < w * (1 - MARGIN_X) && p.y > h * MARGIN_TOP && p.y < Math.min(h * (1 - MARGIN_BOTTOM), h - covered);

type Spot = readonly [number, number, number];

export function mountCityDirector(d: CityDirectorViewDeps): { director: CityDirector; focus(): Spot | undefined } {
  const { city, ui, space, flight, draw } = d, scale = city.residentScale ?? 1;
  let spot: Spot | undefined;
  const director = cityDirector({
    pane: d.pane, ui, project: d.project, transit: city.transit, offer: d.offer, tell: d.tell, signal: d.signal,
    follow: { follow(entry) { spot = undefined; d.follow.follow(entry); }, stop: d.follow.stop },
    look(subject) {
      if (!subject.at) return;
      spot = [subject.at[0], 0, subject.at[1]];
      frameStreetLandmark({ at: [...spot], span: FOLLOW_SPAN * scale * (subject.span ?? 1) }, city, space, ui, d.camera(), flight, draw);
    },
    visible,
    flying: () => flight.active,
    drawn: id => d.vehicles().has(id),
  });
  function visible(subject: MomentSubject, covered: number): boolean {
    if (subject.type === "spot") return !!subject.at;
    const pose = d.trackingPose({ id: subject.id, name: subject.name, type: subject.type, ...(subject.vehicleId && { vehicleId: subject.vehicleId }) });
    const camera = d.camera();
    if (!pose?.at || pose.offstage || !camera || (subject.vehicleId && !d.vehicles().has(subject.vehicleId))) return false;
    return inShot(camera.project(pose.at), camera.w, camera.h, covered);
  }
  return { director, focus: () => (director.active ? spot : undefined) };
}
