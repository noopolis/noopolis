// The real Doral in the renderer: the entrance and the air picture (doral-entrance-host.ts) and the baked venues
// (venue-glb-layer.ts), one behind the other. Only this city loads it (doral-scene-load.ts).
import { VILLA_WINDOW } from "./doral-room-glass.ts";
import { clayRows } from "./doral-clay.ts";
import type { Object3D, WebGLRenderer } from "three";
import type { AxisView } from "./axis-camera.ts";
import { DoralSceneHost } from "./doral-entrance-host.ts";
import type { CarHolder, PlainRest, SceneFrame, VenueScene } from "./scene-frame.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import { VenueGlbLayer } from "./venue-glb-layer.ts";

export { FOYER_GUESTS } from "./doral-exits.ts";
export { hallSpot, foyerSpot } from "./venue-zones.ts";

/** Under this height, metres, its own trees and street things stand instead of the map's. */
const BARE_UNDER = 18;

export class DoralScene implements VenueScene {
  readonly villaWindow = VILLA_WINDOW;
  readonly roofTiles = clayRows("(lightPoint - vec3(-151.5, .334, -13.5)) * 2.4", "N", "ink", "sunDir", "roofLay").replace(/\s+/g, " ");
  private readonly host: DoralSceneHost;
  private readonly venues: VenueGlbLayer;

  constructor(renderer: WebGLRenderer) {
    this.host = new DoralSceneHost(renderer);
    this.venues = new VenueGlbLayer(renderer);
  }

  hold(view: AxisView): boolean { return this.venues.hold(view); }

  begin(frame: SceneFrame): PlainRest {
    this.host.begin();
    const { view, base } = frame, backdrop = frame.backdrop!, court = this.venues.hiddenIds();
    return {
      tiles: this.host.maskTiles(backdrop.tiles, true, view, backdrop.venue?.opened, court),
      base: base && this.host.maskVenues(base, backdrop, view, court),
      bare: this.bare(frame),
    };
  }

  private bare({ view, backdrop }: SceneFrame): boolean {
    return !!view.perspective && !backdrop?.venue?.opened && (view.perspective.eye[1] ?? 0) * 2.4 < BARE_UNDER;
  }

  emit(frame: SceneFrame, list: Object3D[]): readonly CarHolder[] {
    this.venues.emit(list, frame.lighting, frame.view, !!frame.backdrop?.venue?.opened);
    this.host.indoors = this.venues.indoors;
    return this.host.carHolders(frame.backdrop?.tiles ?? [], this.bare(frame));
  }

  drawSky(frame: SceneFrame, view: AxisView): void {
    this.host.renderSky(true, view, frame.reach, frame.lighting, frame.backdrop?.venue?.opened, frame.atmosphere?.sky?.wet);
  }

  draw(frame: SceneFrame, view: AxisView, cars: ReadonlySet<StreetCarPlacement> | undefined): void {
    this.host.render(true, view, frame.reach, frame.lighting, frame.water?.clock ?? 0, frame.backdrop?.venue?.opened, frame.atmosphere?.sky?.wet, cars);
  }

  pending(): boolean {
    const venues = this.venues.pending();
    return this.host.pending() || venues;
  }

  dispose(): void {
    this.host.dispose();
    this.venues.dispose();
  }
}
