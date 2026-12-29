// Keep the vehicle lighting and the model loader off the other looks' entry path.
import type { Object3D } from "three";
import type { BodyInstance, SceneFrame } from "./scene-frame.ts";
import type { StreetCarLayer } from "./street-car-layer.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";

const plainPlate = { color: "#eceeec" } as const;

export class StreetCarView {
  private layer: StreetCarLayer | undefined;
  private disposed = false;
  loading = true;
  private readonly empty = new Set<never>();

  constructor(walls: TileOcclusion, ...args: ConstructorParameters<typeof StreetCarLayer>) {
    import("./street-car-layer.ts").then(({ StreetCarLayer: Layer }) => {
      if (!this.disposed) {
        this.layer = new Layer(...args);
        this.layer.walls = walls;
      }
    }).catch((error: unknown) => { console.error("Could not load street vehicles", error); }).finally(() => { this.loading = false; });
  }

  drive(...args: Parameters<StreetCarLayer["drive"]>) { return this.layer?.drive(...args); }
  get drawn() { return this.layer?.drawn ?? this.empty; }
  get change(): number { return this.layer?.change ?? 0; }
  draw({ backdrop, view, lighting }: SceneFrame, list: Object3D[], canal: Object3D[] | null, moving: (alpha: number, riders: readonly BodyInstance[]) => void): void {
    if (!backdrop || !this.layer) return;
    const city = backdrop.streetSurface?.city;
    const dutch = city === "amsterdam" || city === "amsterdam-ndsm" || backdrop.amsterdamSurface;
    this.layer.emit(backdrop.tiles, view, lighting, list, backdrop.plates ?? (dutch ? undefined : plainPlate));
    moving(1, this.layer.drivers.riders);
    if (canal) this.layer.mirror(backdrop.tiles, view, lighting, canal);
  }
  dispose(): void { this.disposed = true; this.layer?.dispose(); }
}
