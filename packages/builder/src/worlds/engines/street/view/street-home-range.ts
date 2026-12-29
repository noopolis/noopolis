import type { Society } from "@noopolis/model";
import { MODEL_PER_METRE, type SceneCamera } from "../../../shared/layout/index.ts";
import { flatDetail } from "../../../shared/three/index.ts";
import type { StreetCut } from "./street-playback-types.ts";

export const modernHome = (project: Society): boolean =>
  ["buenos-aires-almagro", "berlin", "amsterdam", "paris", "tokyo", "new-york"].includes(project.worldLayout ?? "");

export function nearHome(cut: StreetCut, camera: SceneCamera, lockdown: boolean, open: boolean): boolean {
  const eye = camera.perspective?.eye, beds = cut.inside?.beds;
  if (!beds?.length) return false;
  const close = (at: readonly number[], scale: number) => flatDetail((eye
    ? Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!) : camera.h / camera.scale) / (scale * MODEL_PER_METRE), open);
  return beds.some(b => close(b.at, b.scale))
    || !!(lockdown && eye && cut.inside?.fixtures?.some(f => close(f.at, beds[0]!.scale)));
}
