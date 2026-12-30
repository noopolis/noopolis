// Keep the vehicle lighting and the model loader off the other looks' entry path.
import type { Object3D } from "three";
import type { BodyInstance, CarHolder, SceneFrame } from "./scene-frame.ts";
import type { StreetCarLayer } from "./street-car-layer.ts";
import { drivingDistance, mirroredInView, parkedInView } from "./street-car-range.ts";
import { phoneTier } from "./quality.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";

const plainPlate = { color: "#eceeec" } as const;

export class StreetCarView {
  private layer: StreetCarLayer | undefined;
  private disposed = false;
  private failed: Promise<unknown> | undefined;
  loading = false;
  private readonly start: () => void;
  private readonly empty = new Set<never>();

  constructor(walls: TileOcclusion, ...args: ConstructorParameters<typeof StreetCarLayer>) {
    this.start = () => {
      if (this.loading || this.disposed) return;
      const request = import("./street-car-layer.ts");
      if (request === this.failed) return;
      this.loading = true;
      request.then(({ StreetCarLayer: Layer }) => {
        this.failed = undefined;
        if (!this.disposed) {
          this.layer = new Layer(...args);
          this.layer.walls = walls;
        }
      }).catch((error: unknown) => {
        this.failed = request;
        console.error("Could not load street vehicles", error);
      }).finally(() => { this.loading = false; });
    };
  }

  drive(...args: Parameters<StreetCarLayer["drive"]>) {
    if (this.layer) return this.layer.drive(...args);
    if (!phoneTier() && !this.loading && args[0].some(item => Number.isFinite(drivingDistance(item, args[2])))) this.start();
    return args[0];
  }
  get drawn() { return this.layer?.drawn ?? this.empty; }
  get change(): number { return this.layer?.change ?? 0; }
  draw({ backdrop, view, lighting }: SceneFrame, list: Object3D[], canal: Object3D[] | null, moving: (alpha: number, riders: readonly BodyInstance[]) => void, cars: readonly CarHolder[] = backdrop?.tiles ?? []): void {
    if (!backdrop || this.loading) return;
    if (!this.layer) {
      const lowTier = phoneTier();
      if (parkedInView(cars, view, lowTier) || !lowTier && lighting.glows?.length || canal && !lowTier && mirroredInView(backdrop.tiles, view)) this.start();
      return;
    }
    const city = backdrop.trafficCity;
    const dutch = city === "amsterdam" || city === "amsterdam-ndsm" || backdrop.amsterdamSurface;
    this.layer.emit(cars, view, lighting, list, backdrop.plates ?? (dutch ? undefined : plainPlate), backdrop.trees);
    moving(1, this.layer.drivers.riders);
    if (canal) this.layer.mirror(backdrop.tiles, view, lighting, canal);
  }
  dispose(): void { this.disposed = true; this.layer?.dispose(); }
}
