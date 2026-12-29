import type { Society } from "@noopolis/model";
import { renderLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import { MODEL_PER_METRE, type SceneCamera, type streetLocator } from "../../../shared/layout/index.ts";
import { flatDetail } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import type { streetLinen } from "./street-linen.ts";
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

// Until a modern floor is close, the normal household schedule is enough.
export function linenView(project: Society, schedule: ReturnType<typeof streetLocator>) {
  let linen: ReturnType<typeof streetLinen> | undefined, requested = false, failed = false;
  return {
    get routine() { return renderLook() === "detailed" && linen || schedule; },
    open(cut: StreetCut | undefined, camera: SceneCamera, frame: NormalizedLiveFrame | null | undefined, interior: StreetPose[]) {
      if (!linen) {
        if (!cut || !frame || failed || (cut.amount ?? 1) < .99 || !modernHome(project) || !cut.inside?.beds?.length || renderLook() !== "detailed") {
          if (cut) delete cut.flat;
          return;
        }
        if (!nearHome(cut, camera, project.id === "society-scene-covid-couple", false)) {
          cut.flat = { beds: [], fixtures: [], near: false };
          return;
        }
        if (!requested) {
          requested = true;
          void import("./street-linen.ts").then(m => { linen = m.streetLinen(project, schedule); }, () => { failed = true; });
        }
        cut.flat = { beds: [], fixtures: [], near: true, pending: true };
        return;
      }
      linen.open(cut, camera, frame);
      if (cut?.flat?.near) for (const [i, pose] of interior.entries())
        interior[i] = linen.place(pose, frame?.daylight?.minute ?? frame?.localMinute);
    },
  };
}
