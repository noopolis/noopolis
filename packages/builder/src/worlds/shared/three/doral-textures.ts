// Keep the full ground under the eye. Distant roofs and walls use smaller maps on phones.
import { Mesh, Texture, type Object3D } from "three";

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
