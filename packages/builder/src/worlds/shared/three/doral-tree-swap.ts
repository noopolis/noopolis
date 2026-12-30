// Which measured palms of Doral stand near the eye. The light copies of the air layer step aside for those that stand finished.
import { CITY_UNIT } from "@noopolis/model";
import { DORAL_ORIGIN_BUILDER } from "./doral-entrance-placements.ts";
import { GROUND_Y } from "./doral-aerial-geo.ts";
import { SITE_PALMS_M, type SitePalm } from "./doral-site-palms.ts";

interface Held { readonly palm: SitePalm; readonly x: number; readonly z: number }

const NONE: readonly SitePalm[] = [], STEP_M = 6;

export class DoralTreeSwap {
  private readonly held: Held[] = [];
  private from: readonly [number, number] = [1e9, 1e9];
  private found: readonly SitePalm[] = NONE;
  /** The palms that stand finished now. */
  standing: ReadonlySet<SitePalm> = new Set();

  /** Notes the palm `t` (city units, height and crown too). */
  add(t: { x: number; z: number; h: number; cr: number; yaw: number }, kind: number): SitePalm {
    const [ox = 0, oy = 0, oz = 0] = DORAL_ORIGIN_BUILDER;
    const palm: SitePalm = {
      x: (t.x - ox) * CITY_UNIT, y: (GROUND_Y - oy) * CITY_UNIT, z: (t.z - oz) * CITY_UNIT, high: t.h * CITY_UNIT * 1.12, crown: t.cr * CITY_UNIT * 1.12, kind, yaw: t.yaw,
    };
    this.held.push({ palm, x: t.x, z: t.z });
    return palm;
  }

  /** The palms around an eye, nearest first; the same list until it has moved a few steps. */
  near(eye: readonly (number | undefined)[] | undefined): readonly SitePalm[] {
    if (!eye) return NONE;
    const [ex = 0, , ez = 0] = eye, away = (h: Held): number => Math.hypot(h.x - ex, h.z - ez) * CITY_UNIT;
    if (this.held.length && Math.hypot(ex - this.from[0], ez - this.from[1]) * CITY_UNIT > STEP_M) {
      this.from = [ex, ez];
      this.found = this.held.filter((h) => away(h) < SITE_PALMS_M).sort((a, b) => away(a) - away(b)).map((h) => h.palm);
    }
    return this.found;
  }
}
