// The lamps' field (lamp-field.ts) on the graphics card: worked out a millisecond a frame from the first night
// frame that asks for it, then uploaded once. Lamps that come in later change only the rows they light.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from "three";
import { layPart, type LampField, type LightTexture } from "./lamp-field.ts";
import type { LightMap } from "./map-tiles.ts";

const STEP_MS = 1;

export class LampFieldTexture {
  private map: LightMap | null = null;
  private baking: Generator<void, LightMap> | null = null;
  private baked: LightMap | null = null;
  private steps: Generator<void, LampField> | null = null;
  private ready: LightTexture["lamps"] & { texture: DataTexture; field: LampField; sent: boolean } | null = null;

  /** Work left for the next frames. */
  pending(): boolean { return !!(this.steps || this.baking); }

  /** The baked light the lamps of a map ask for in place of its own: the map's until it is worked out. */
  light(map: LightMap): LightMap {
    this.take(map);
    const until = performance.now() + STEP_MS;
    while (this.baking && performance.now() < until) {
      const step = this.baking.next();
      if (step.done) [this.baking, this.baked] = [null, step.value];
    }
    return this.baked ?? map;
  }

  private take(map: LightMap): void {
    if (this.map === map) return;
    this.dispose();
    this.map = map;
    this.steps = map.lamps?.all() ?? null;
    this.baking = map.lamps?.light?.() ?? null;
  }

  /** The field of a map's lamps, or undefined while it is worked out or where the map has none. */
  of(map: LightMap): LightTexture["lamps"] {
    this.take(map);
    if (this.ready) this.steps ??= map.lamps?.more() ?? null;
    const until = performance.now() + STEP_MS;
    while (this.steps && performance.now() < until) {
      const step = this.steps.next();
      if (!step.done) continue;
      if (this.ready) this.lay(step.value);
      else this.start(step.value);
      this.steps = map.lamps?.more() ?? null;
      break; // Each row of a part is an upload of its own, so a frame takes one part.
    }
    return this.ready ?? undefined;
  }

  private start(field: LampField): void {
    const ready = { texture: textureOf(field), frame: field.frame, field, sent: false, ...(field.rise && { rise: field.rise }) };
    ready.texture.onUpdate = () => { ready.sent = true; };
    this.ready = ready;
  }

  private lay(part: LampField): void {
    const { texture, field, sent } = this.ready!;
    // The first upload takes the whole field, so it must not be told of single rows.
    for (const [start, count] of layPart(field, part)) if (sent) texture.addUpdateRange(start, count);
    texture.needsUpdate = true;
  }

  dispose(): void {
    this.ready?.texture.dispose();
    this.ready = this.steps = this.map = this.baking = this.baked = null;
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
