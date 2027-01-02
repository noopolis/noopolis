import { DOT_INSTANCE_FLOATS } from "../../../shared/layout/index.ts";
import type { DotDraw } from "../../../shared/three/index.ts";
import type { LanePoint } from "../layout/street-crowd-lanes.ts";

export interface StreetDots extends DotDraw {
  readonly ids?: readonly string[] | undefined;
  readonly walks?: ReadonlyMap<string, LanePoint> | undefined;
  readonly cars?: ReadonlySet<string> | undefined;
}

// A map reuses the draw buffer. Only distant phone views need identities for motion.
export function streetDots() {
  const ids: string[] = [];
  let data = new Float32Array(128 * DOT_INSTANCE_FLOATS);
  return {
    get data() { return data; },
    trace: () => ({ ids, walks: new Map<string, LanePoint>(), cars: new Set<string>() }),
    ensure(count: number) {
      if (count * DOT_INSTANCE_FLOATS > data.length) {
        const grown = new Float32Array(2 ** Math.ceil(Math.log2(count)) * DOT_INSTANCE_FLOATS);
        grown.set(data);
        data = grown;
      }
      return data;
    },
  };
}
