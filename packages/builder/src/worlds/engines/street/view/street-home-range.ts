import type { Society } from "@noopolis/model";
import { MODEL_PER_METRE, type SceneCamera } from "../../../shared/layout/index.ts";
import { flatDetail, flatPreload } from "../../../shared/three/index.ts";
import type { StreetCut } from "./street-playback-types.ts";

export const modernHome = (project: Society): boolean =>
  ["buenos-aires-almagro", "berlin", "amsterdam", "paris", "tokyo", "new-york"].includes(project.worldLayout ?? "");

const couple = ["almagro/mara", "almagro/julian"] as const;
const pilotHomes = new Set(["home-becker", "home-hoffmann", "home-yilmaz"]);

// Bind to the assigned characters, never a project id, a display name or an order.
export const coupleFlat = (project: Society): boolean =>
  couple.every(character => project.people.some(person => person.character === character));

// Bind to layout and building place, never a project id, display name or order.
export const pilotHome = (project: Society, cutId?: string): boolean =>
  project.worldLayout === "berlin" && !!cutId && pilotHomes.has(cutId);

function inRange(cut: StreetCut, camera: SceneCamera, lockdown: boolean, check: (m: number) => boolean): boolean {
  const eye = camera.perspective?.eye, beds = cut.inside?.beds;
  if (!beds?.length) return false;
  const within = (at: readonly number[], scale: number) => check((eye
    ? Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!) : camera.h / camera.scale) / (scale * MODEL_PER_METRE));
  return beds.some(b => within(b.at, b.scale))
    || !!(lockdown && eye && cut.inside?.fixtures?.some(f => within(f.at, beds[0]!.scale)));
}

export const nearHome = (cut: StreetCut, camera: SceneCamera, lockdown: boolean, open: boolean): boolean =>
  inRange(cut, camera, lockdown, m => flatDetail(m, open));

export const preloadHome = (cut: StreetCut, camera: SceneCamera, lockdown: boolean): boolean =>
  inRange(cut, camera, lockdown, flatPreload);
