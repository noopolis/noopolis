// Per-frame pooled faded clones for SceneMaterials.faded(): avoids caching an unbounded
// number of RawShaderMaterial clones across continuous lodFade values or transient sources.
import type { RawShaderMaterial } from "three";
import { anchorLod } from "./lod-mask.ts";

interface FadedBucket {
  used: number;
  idleFrames: number;
  readonly list: RawShaderMaterial[];
}

export class FadedMaterialPool {
  private readonly buckets = new Map<RawShaderMaterial, FadedBucket>();

  /** Resets per-frame usage and disposes clones for sources idle for more than one frame. */
  begin(): void {
    for (const [source, bucket] of this.buckets) {
      if (bucket.used === 0) {
        if (++bucket.idleFrames >= 1) {
          for (const material of bucket.list) material.dispose();
          this.buckets.delete(source);
        }
      } else {
        bucket.used = 0;
        bucket.idleFrames = 0;
      }
    }
  }

  /** Returns a pooled clone sharing `source`'s program and uniforms with its own `lodFade` value. */
  get(source: RawShaderMaterial, share: number): RawShaderMaterial {
    if (share >= 1) return source;
    let bucket = this.buckets.get(source);
    if (!bucket) this.buckets.set(source, (bucket = { used: 0, idleFrames: 0, list: [] }));
    bucket.idleFrames = 0;
    for (let i = 0; i < bucket.used; i++) {
      const reused = bucket.list[i]!;
      if (reused.uniforms["lodFade"]?.value === share) return reused;
    }
    let material = bucket.list[bucket.used];
    if (!material) {
      material = source.clone();
      material.uniforms = { ...source.uniforms, lodFade: { value: share } };
      anchorLod(material);
      bucket.list.push(material);
    } else {
      material.uniforms["lodFade"]!.value = share;
    }
    bucket.used++;
    return material;
  }

  /** Number of live cloned faded materials currently retained in the pool. */
  size(): number {
    let total = 0;
    for (const bucket of this.buckets.values()) total += bucket.list.length;
    return total;
  }

  dispose(): void {
    for (const bucket of this.buckets.values()) {
      for (const material of bucket.list) material.dispose();
    }
    this.buckets.clear();
  }
}
