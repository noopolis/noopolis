// Visual themes and HDR-boosted self-lit helper for live station departure boards.
// Boosting self-lit vertices keeps backlit panels and white lettering crisp in shaded
// daytime train halls while clamping cleanly to [0, 1] at night.
import { selfLit, type CityMesh, type Material } from "../../../shared/three/index.ts";

export interface DepartureBoardLabels {
  readonly arriving: string;
  readonly minutesSuffix: string;
  readonly delayed: string;
  readonly cancelled: string;
}

export interface DepartureBoardTheme {
  readonly housing: Material;
  readonly face: Material;
  readonly headerBar: Material;
  readonly primaryText: Material;
  readonly secondaryText: Material;
  readonly minuteText: Material;
  readonly delayedText: Material;
  readonly cancelledText: Material;
  readonly emptyText: Material;
  readonly sectionBar: Material;
  /** Daytime HDR multiplier applied to self-lit screen vertices (default 2.25). */
  readonly dayBoost?: number | undefined;
  readonly labels?: DepartureBoardLabels | undefined;
}

/** Boosts self-lit vertices (blue < -2.5) so shaded daytime boards stay bright and readable from 15 m. */
export function boostSelfLitMesh(mesh: CityMesh, boost = 2.25): CityMesh {
  const v = mesh.vertices;
  for (let i = 0; i < v.length; i += 6) {
    const bEnc = v[i + 5]!;
    if (bEnc >= -2.5) continue;
    const b = -3 - bEnc;
    v[i + 3] = v[i + 3]! * boost;
    v[i + 4] = v[i + 4]! * boost;
    v[i + 5] = -3 - b * boost;
  }
  return mesh;
}

export const DEFAULT_BOARD_LABELS: DepartureBoardLabels = {
  arriving: "0 min",
  minutesSuffix: "min",
  delayed: "delayed",
  cancelled: "cancelled",
};

/** Authentic DB Berlin S-Bahn backlit blue Zugzielanzeiger with crisp bright white lettering. */
export const BERLIN_SBAHN_BOARD_THEME: DepartureBoardTheme = {
  housing: "#252b30",
  face: selfLit("#0f3382"),
  headerBar: selfLit("#1746a6"),
  primaryText: selfLit("#ffffff"),
  secondaryText: selfLit("#eef5ff"),
  minuteText: selfLit("#ffffff"),
  delayedText: selfLit("#ffe066"),
  cancelledText: selfLit("#ff7b7b"),
  emptyText: selfLit("#dceaff"),
  sectionBar: selfLit("#d8e6fa"),
  dayBoost: 2.25,
  labels: {
    arriving: "0 min",
    minutesSuffix: "min",
    delayed: "delayed",
    cancelled: "cancelled",
  },
};
