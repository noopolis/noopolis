// Visual themes and HDR-boosted self-lit helper for live station departure boards
// across Builder cities: Berlin (DB S-Bahn), Amsterdam (NS CTA), Tokyo (JR East ATOS),
// Paris (RATP SIEL), New York (MTA), Buenos Aires (Subte) and Rome (Trenitalia/RFI).
import { selfLit, type CityMesh, type Material } from "../../../shared/three/index.ts";
import type { PlatformDepartureSpec } from "../layout/station-departures.ts";

export interface DepartureBoardMount {
  readonly id: string;
  readonly spec: PlatformDepartureSpec;
  /** World-space center of the board housing. */
  readonly at: readonly [number, number, number];
  /** Heading in radians: local +X runs along board width, local +Z faces the primary viewer. */
  readonly heading: number;
  readonly widthMetres: number;
  readonly heightMetres: number;
  readonly depthMetres: number;
  readonly doubleSided?: boolean | undefined;
  readonly maxEntries?: number | undefined;
  /** Suspended from overhead rods/poles (platforms) or twin ground posts (street subway entrances). */
  readonly mountStyle?: "suspended" | "totem" | "poles" | undefined;
  /** Berlin DB single-train 3.6:1 LCD layout vs standard two-row list layout. */
  readonly layout?: "list" | "db-lcd" | undefined;
  /** Mounts a compact platform CCTV camera on top of the screen case. */
  readonly hasCamera?: boolean | undefined;
  readonly theme: DepartureBoardTheme;
}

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

/** Authentic Berlin S-Bahn backlit teal-blue LCD Zugzielanzeiger, readable from 25 m by day with pale yellow-white text. */
export const BERLIN_SBAHN_BOARD_THEME: DepartureBoardTheme = {
  housing: "#131b26",
  face: selfLit("#1a486b"),
  headerBar: selfLit("#133450"),
  primaryText: selfLit("#f2f4e2"),
  secondaryText: selfLit("#dce6d8"),
  minuteText: selfLit("#f2f4e2"),
  delayedText: selfLit("#f0d066"),
  cancelledText: selfLit("#f08080"),
  emptyText: selfLit("#dce6d8"),
  sectionBar: selfLit("#246088"),
  dayBoost: 1.72,
  labels: DEFAULT_BOARD_LABELS,
};

/** Amsterdam Centraal modern NS CTA screen: deep NS blue display, crisp white rows, NS yellow accents. */
export const AMSTERDAM_NS_BOARD_THEME: DepartureBoardTheme = {
  housing: "#1d2638",
  face: selfLit("#0b2256"),
  headerBar: selfLit("#f5c800"),
  primaryText: selfLit("#ffffff"),
  secondaryText: selfLit("#dce8ff"),
  minuteText: selfLit("#ffe042"),
  delayedText: selfLit("#ffbe3b"),
  cancelledText: selfLit("#ff7676"),
  emptyText: selfLit("#e8f0ff"),
  sectionBar: selfLit("#f5c800"),
  dayBoost: 2.30,
  labels: {
    arriving: "0 min",
    minutesSuffix: "min",
    delayed: "vertraagd",
    cancelled: "vervallen",
  },
};

/** Tokyo JR East ATOS platform LED board: matte charcoal bezel, luminous green routes, amber minutes. */
export const TOKYO_JR_BOARD_THEME: DepartureBoardTheme = {
  housing: "#1c2024",
  face: selfLit("#0b1014"),
  headerBar: selfLit("#2d9e48"),
  primaryText: selfLit("#62f582"),
  secondaryText: selfLit("#e8f6ea"),
  minuteText: selfLit("#ffb836"),
  delayedText: selfLit("#ff6b4a"),
  cancelledText: selfLit("#ff4d4d"),
  emptyText: selfLit("#7ae890"),
  sectionBar: selfLit("#38a847"),
  dayBoost: 2.35,
  labels: {
    arriving: "0 min",
    minutesSuffix: "min",
    delayed: "delayed",
    cancelled: "cancelled",
  },
};

/** Paris RATP SIEL departure display: dark slate housing, RATP jade accent, crisp white & golden-amber LEDs. */
export const PARIS_RATP_BOARD_THEME: DepartureBoardTheme = {
  housing: "#1d252c",
  face: selfLit("#0d1522"),
  headerBar: selfLit("#00a88f"),
  primaryText: selfLit("#ffffff"),
  secondaryText: selfLit("#dce6f2"),
  minuteText: selfLit("#ffd046"),
  delayedText: selfLit("#ffaa33"),
  cancelledText: selfLit("#ff6b6b"),
  emptyText: selfLit("#d6e4f0"),
  sectionBar: selfLit("#00a88f"),
  dayBoost: 2.30,
  labels: {
    arriving: "0 min",
    minutesSuffix: "min",
    delayed: "retard",
    cancelled: "suppr.",
  },
};

/** New York MTA subway countdown clock: matte black housing, MTA blue accent, glowing amber-orange minutes. */
export const NEW_YORK_MTA_BOARD_THEME: DepartureBoardTheme = {
  housing: "#171a1e",
  face: selfLit("#090c10"),
  headerBar: selfLit("#0048b8"),
  primaryText: selfLit("#eef8ee"),
  secondaryText: selfLit("#c9e8d2"),
  minuteText: selfLit("#ffaa22"),
  delayedText: selfLit("#ff7733"),
  cancelledText: selfLit("#ff5252"),
  emptyText: selfLit("#ffe2a8"),
  sectionBar: selfLit("#e8eef6"),
  dayBoost: 2.35,
  labels: DEFAULT_BOARD_LABELS,
};

/** Buenos Aires Subte (Emova) digital display: deep navy panel, Linea A celeste accent, golden minutes. */
export const BUENOS_AIRES_SUBTE_BOARD_THEME: DepartureBoardTheme = {
  housing: "#1e242c",
  face: selfLit("#0d1726"),
  headerBar: selfLit("#1ca4cb"),
  primaryText: selfLit("#ffffff"),
  secondaryText: selfLit("#d8ebf5"),
  minuteText: selfLit("#ffd43b"),
  delayedText: selfLit("#ffa534"),
  cancelledText: selfLit("#ff6b6b"),
  emptyText: selfLit("#cde8f5"),
  sectionBar: selfLit("#1ca4cb"),
  dayBoost: 2.30,
  labels: {
    arriving: "0 min",
    minutesSuffix: "min",
    delayed: "demorado",
    cancelled: "cancelado",
  },
};

/** Rome / Trenitalia RFI platform Tabellone: dark TFT panel, RFI red header, white and yellow-amber times. */
export const ROME_RFI_BOARD_THEME: DepartureBoardTheme = {
  housing: "#24292e",
  face: selfLit("#0e1a30"),
  headerBar: selfLit("#c82333"),
  primaryText: selfLit("#ffffff"),
  secondaryText: selfLit("#e6eef8"),
  minuteText: selfLit("#ffd23f"),
  delayedText: selfLit("#ff9933"),
  cancelledText: selfLit("#ff5c5c"),
  emptyText: selfLit("#dce6f2"),
  sectionBar: selfLit("#ffd23f"),
  dayBoost: 2.30,
  labels: {
    arriving: "0 min",
    minutesSuffix: "min",
    delayed: "ritardo",
    cancelled: "cancellato",
  },
};

export const CITY_DEPARTURE_THEMES: Readonly<Record<string, DepartureBoardTheme>> = {
  berlin: BERLIN_SBAHN_BOARD_THEME,
  "berlin-zehlendorf": BERLIN_SBAHN_BOARD_THEME,
  amsterdam: AMSTERDAM_NS_BOARD_THEME,
  tokyo: TOKYO_JR_BOARD_THEME,
  paris: PARIS_RATP_BOARD_THEME,
  "new-york": NEW_YORK_MTA_BOARD_THEME,
  "buenos-aires": BUENOS_AIRES_SUBTE_BOARD_THEME,
  "buenos-aires-almagro": BUENOS_AIRES_SUBTE_BOARD_THEME,
  rome: ROME_RFI_BOARD_THEME,
};

export function cityDepartureTheme(cityId: string | undefined): DepartureBoardTheme {
  return (cityId && CITY_DEPARTURE_THEMES[cityId]) || BERLIN_SBAHN_BOARD_THEME;
}
