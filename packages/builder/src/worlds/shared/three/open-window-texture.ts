// The facade shader's opened windows (scene-frame.ts OpenWindows) as uniforms: the grid's place and size, and its storey
// bits as a texture read texel by texel. One placeholder texel while no window stands open. A grid that changes as
// people come and go (a new key) uploads into the same texture.
import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType } from "three";
import type { OpenWindows } from "./scene-frame.ts";

export class OpenWindowTexture {
  private texture = OpenWindowTexture.grid(new Uint8Array(4), 1);
  private key = "";
  readonly uniforms: { openArea: { value: number[] }; openGrid: { value: DataTexture } } = { openArea: { value: [0, 0, 1, 0] }, openGrid: { value: this.texture } };

  private static grid(bits: Uint8Array, size: number): DataTexture {
    const texture = new DataTexture(bits, size, size, RGBAFormat, UnsignedByteType);
    texture.magFilter = texture.minFilter = NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  }

  set(open: OpenWindows | null | undefined): void {
    if (!open) { this.uniforms.openArea.value = [0, 0, 1, 0]; return; }
    if (open.key !== this.key) {
      this.key = open.key;
      // A grid of the same size uploads into the texture it has; another size takes a new one.
      const image = this.texture.image as { data: Uint8Array; width: number };
      if (image.width === open.size) [image.data, this.texture.needsUpdate] = [open.bits, true];
      else {
        this.texture.dispose();
        this.uniforms.openGrid.value = this.texture = OpenWindowTexture.grid(open.bits, open.size);
      }
    }
    this.uniforms.openArea.value = [open.origin[0], open.origin[1], open.cell, open.size];
  }

  dispose(): void {
    this.texture.dispose();
  }
}
