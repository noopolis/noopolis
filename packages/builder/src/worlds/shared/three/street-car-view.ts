// Keep the vehicle lighting and the model loader off the other looks' entry path.
import type { StreetCarLayer } from "./street-car-layer.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";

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

  get drawn() { return this.layer?.drawn ?? this.empty; }
  get change(): number { return this.layer?.change ?? 0; }
  emit(...args: Parameters<StreetCarLayer["emit"]>): void { this.layer?.emit(...args); }
  mirror(...args: Parameters<StreetCarLayer["mirror"]>): void { this.layer?.mirror(...args); }
  dispose(): void { this.disposed = true; this.layer?.dispose(); }
}
