import type { Society } from "@noopolis/model";
import { renderLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import type { SceneCamera, streetLocator } from "../../../shared/layout/index.ts";
import { coupleFlat, modernHome, nearHome, pilotHome, preloadHome } from "./street-home-range.ts";
import type { StreetPose } from "../three/street-movement.ts";
import type { streetLinen } from "./street-linen.ts";
import type { StreetCut } from "./street-playback-types.ts";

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
        const lockdown = coupleFlat(project), residents = pilotHome(project, cut.id);
        const near = nearHome(cut, camera, lockdown || residents, false), preload = near || preloadHome(cut, camera, lockdown || residents);
        if (!preload) {
          cut.flat = { beds: [], fixtures: [], near: false };
          return;
        }
        if (!requested) {
          requested = true;
          void import("./street-linen.ts").then(m => { linen = m.streetLinen(project, schedule); }, () => { failed = true; });
        }
        cut.flat = { beds: [], fixtures: [], near, preload, pending: true, ...(residents && { residents: true }) };
        return;
      }
      linen.open(cut, camera, frame, interior);
      if (cut?.flat?.near) for (const [i, pose] of interior.entries())
        interior[i] = linen.place(pose, frame?.daylight?.minute ?? frame?.localMinute);
    },
  };
}
