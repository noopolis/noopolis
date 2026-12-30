// Keep the full ground under the eye. Distant roofs and walls use smaller maps on phones.
import { Box3, Frustum, Mesh, Texture, type Object3D } from "three";
import { AxisCamera, type AxisView } from "./axis-camera.ts";

export async function limitPicture(texture: Texture, limit: number): Promise<void> {
  const img = texture.image as HTMLImageElement | ImageBitmap | null;
  if (!img || typeof createImageBitmap === "undefined" || !(img instanceof ImageBitmap || img instanceof HTMLImageElement)) return;
  const scale = limit / Math.max(img.width, img.height);
  if (scale >= 1) return;
  const small = await createImageBitmap(img, {
    resizeWidth: Math.max(1, Math.round(img.width * scale)), resizeHeight: Math.max(1, Math.round(img.height * scale)),
    resizeQuality: "high", imageOrientation: texture.flipY ? "flipY" : "from-image", colorSpaceConversion: "none",
  });
  texture.flipY = false;
  texture.image = small;
  if (img instanceof ImageBitmap) img.close();
}

export async function limitCourt(root: Object3D, limit: number): Promise<void> {
  const maps = new Map<Texture["source"], Texture>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const value of Object.values(mat)) if (value instanceof Texture) maps.set(value.source, value);
    }
  });
  for (const tex of maps.values()) await limitPicture(tex, limit);
}

/** Separate buildings of the same court can stand hundreds of metres apart.
 *  Retain some space around their bounds so a small turn does not reload the same buffer. */
export class CourtView {
  private readonly camera = new AxisCamera();
  private readonly frustum = new Frustum();
  private readonly bounds = new WeakMap<Object3D, Box3>();

  set(view: AxisView, root: Object3D, release: (part: Object3D) => void): void {
    if (view.w < 640) {
      this.camera.set(view, 1); // A perspective view supplies its own far plane.
      this.frustum.setFromProjectionMatrix(this.camera.projectionMatrix);
    }
    for (const part of root.children) {
      if (!part.name.startsWith("Venue_")) continue;
      if (view.w >= 640) { part.visible = true; continue; }
      let box = this.bounds.get(part);
      if (!box) {
        box = new Box3().setFromObject(part).expandByScalar(4);
        this.bounds.set(part, box);
      }
      const show = this.frustum.intersectsBox(box);
      if (!show && part.visible) release(part);
      part.visible = show;
    }
  }
}
