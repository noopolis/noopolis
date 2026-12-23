// The lamps' field (lamp-field.ts) on the graphics card: worked out a few milliseconds a frame on the first night
// frame that asks for it, then uploaded once.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from "three";
import type { LampField, LightTexture } from "./lamp-field.ts";
import type { LightMap } from "./map-tiles.ts";

const STEP_MS = 3;

export class LampFieldTexture {
  private map: LightMap | null = null;
  private steps: Generator<void, LampField> | null = null;
  private ready: LightTexture["lamps"] & { texture: DataTexture } | null = null;

  /** Work left for the next frames. */
  pending(): boolean { return !!this.steps; }

  /** The field of a map's lamps, or undefined while it is worked out or where the map has none. */
  of(map: LightMap): LightTexture["lamps"] {
    if (this.map !== map) {
      this.dispose();
      this.map = map;
      this.steps = map.lamps?.() ?? null;
    }
    const until = performance.now() + STEP_MS;
    while (this.steps && performance.now() < until) {
      const step = this.steps.next();
      if (!step.done) continue;
      this.steps = null;
      this.ready = { texture: textureOf(step.value), frame: step.value.frame };
    }
    return this.ready ?? undefined;
  }

  dispose(): void {
    this.ready?.texture.dispose();
    this.ready = this.steps = this.map = null;
  }
}

function textureOf({ data, width, height }: LampField): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 4;
  texture.needsUpdate = true;
  return texture;
}
