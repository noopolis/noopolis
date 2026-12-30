import { Mesh, type Material, type Object3D } from "three";
import { lodFadeChunk } from "./shader-chunks.ts";

// Both sides draw through the current camera. Positive and negative shares
// select complementary cells of the same screen-space matrix.
export class RoomFade {
  readonly near = { value: 0 };
  readonly far = { value: -1 };
  private updated = 0;
  private toward = false;
  private readonly originals = new Map<Mesh, Material | Material[]>();
  private readonly copies = new Map<Material, Material>();

  get active(): boolean { return this.near.value !== Number(this.toward); }

  request(close: boolean, now = performance.now()): number {
    const delta = Math.max(0, now - this.updated) / 220;
    this.updated = now;
    if (this.active) this.near.value = Math.max(0, Math.min(1, this.near.value + (this.toward ? delta : -delta)));
    this.toward = close;
    this.far.value = this.near.value - 1;
    if (!this.active) this.dispose();
    return this.near.value;
  }

  // Authored characters can share materials with a second instance outside.
  // Borrow a private copy only for the frames in which both bodies draw.
  mask(holder: Object3D): void {
    const masked = (base: Material): Material => {
      const known = this.copies.get(base);
      if (known) return known;
      const copy = base.clone();
      copy.customProgramCacheKey = () => base.customProgramCacheKey() + "/room";
      copy.onBeforeCompile = (shader, renderer) => {
        base.onBeforeCompile(shader, renderer);
        shader.uniforms["lodFade"] = this.far;
        shader.uniforms["lodOrigin"] = { value: [0, 0] };
        shader.fragmentShader = shader.fragmentShader.replace(/void main\s*\(\s*\)\s*\{/,
          lodFadeChunk + "\nvoid main(){ if(lodHidden()) discard;");
      };
      this.copies.set(base, copy);
      return copy;
    };
    holder.traverse(object => {
      if (!(object instanceof Mesh) || this.originals.has(object)) return;
      this.originals.set(object, object.material);
      object.material = Array.isArray(object.material) ? object.material.map(masked) : masked(object.material);
    });
  }

  dispose(): void {
    for (const [mesh, material] of this.originals) mesh.material = material;
    for (const copy of this.copies.values()) copy.dispose();
    this.originals.clear();
    this.copies.clear();
  }
}
