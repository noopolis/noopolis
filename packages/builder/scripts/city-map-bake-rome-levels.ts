// AD 320 ground levels that differ from the present bare ground (metres above sea level). Each entry is a published
// level or depth, never a guess; docs/cities/rome/terrain.md gives the full citation, the check against SITAR
// excavation heights (used to check, not baked) and what stays unknown. Confidence: A measured, B measured but
// partial, C inferred from bounds.

/** Normal Tiber level at Rome, 5 to 7 m a.s.l. (Aldrete, Floods of the Tiber in Ancient Rome, 2007, ch. 1-2). */
export const TIBER_LEVEL_ASL = 6.0;

/** Bank top at the water's edge before the 1876-1926 embankment walls: floods of 10 m a.s.l. overran the Forum
 *  Boarium shore and Transtiberim only just held (Aldrete 2007, fig. 1.7). Confidence C. */
export const BANK_EDGE_ASL = 10.0;
/** Width over which the bank rises from BANK_EDGE_ASL to the surveyed ground behind the modern walls. */
export const BANK_WIDTH_M = 45;
/** Tiber Island ground above the river. Unknown; kept from the previous bake. Confidence C. */
export const ISLAND_ABOVE_RIVER_M = 4.0;

export interface GroundZone {
  id: string;
  /** Ellipse centre, WGS 84. */
  at: readonly [lat: number, lon: number];
  /** Full-strength half-axes in metres: along `bearingDeg` (degrees clockwise from east) and across it. */
  alongM: number;
  acrossM: number;
  bearingDeg: number;
  /** Fade from full strength to none beyond the ellipse, in metres. */
  featherM: number;
  /** `cap`: remove later fill down to `levelM`. `crest`: restore a summit the modern model lost under buildings, flat
   *  within `alongM` of the centre and falling by `slope` per metre beyond; it only ever raises ground. */
  mode: "cap" | "crest";
  levelM: number;
  /** cap: ground above this modern height is a hillside and is lowered only by the fill depth at this height. */
  capModernM?: number;
  slope?: number;
  confidence: "A" | "B" | "C";
  source: string;
}

export const AD320_ZONES: readonly GroundZone[] = [
  {
    id: "colosseum-valley", at: [41.8902, 12.4915], alongM: 230, acrossM: 105, bearingDeg: -8, featherM: 45,
    mode: "cap", levelM: 20.0, capModernM: 24, confidence: "A",
    source: "Neronian-Flavian walking level at about 20.00 m a.s.l. (Asciutti, FOLD&R Conservation 2015-2, after Panella)",
  },
  {
    id: "forum-romanum", at: [41.8923, 12.4855], alongM: 80, acrossM: 38, bearingDeg: -28, featherM: 25,
    mode: "cap", levelM: 13.0, capModernM: 16, confidence: "B",
    source: "Imperial paving near the Lacus Curtius at about 13 m a.s.l. (Nisio and Madonna, Mem. Descr. Carta Geol. d'It. 108, 2021); Augustan paving 11 to 14 m (Aldrete 2007)",
  },
  {
    id: "circus-maximus", at: [41.8861, 12.4859], alongM: 290, acrossM: 55, bearingDeg: 31, featherM: 35,
    mode: "cap", levelM: 11.0, capModernM: 21, confidence: "C",
    source: "Ancient ground 7.80 m below the modern street at the carceres (Bigot sounding, Notizie degli Scavi 1884) under about 18.5 m today; above the 10 m Augustan flood line (Aldrete 2007)",
  },
  {
    id: "velabrum", at: [41.8893, 12.4822], alongM: 90, acrossM: 50, bearingDeg: 40, featherM: 35,
    mode: "cap", levelM: 12.0, capModernM: 18, confidence: "C",
    source: "Augustan Velabrum above the 10 m flood line (Aldrete 2007); Forum Boarium raised to about 9 m by the mid-Republic with flood beds to 11 m (Brock, Motta, Terrenato, JRS 111, 2021)",
  },
  {
    id: "arx", at: [41.89395, 12.48318], alongM: 30, acrossM: 30, bearingDeg: 0, featherM: 0,
    mode: "crest", levelM: 45.5, slope: 0.35, confidence: "B",
    source: "North summit at S. Maria in Aracoeli 39 m above the mean Tiber (Platner, Topography and Monuments of Ancient Rome, 1911) with the Tiber at about 6.5 m a.s.l.; the DTM has no ground points under the church and the Vittoriano",
  },
];

/** Weight 1 inside the zone's ellipse, easing to 0 across its feather. */
export function zoneWeight(zone: GroundZone, eastM: number, northM: number): number {
  const a = (zone.bearingDeg * Math.PI) / 180, south = -northM;
  const u = eastM * Math.cos(a) + south * Math.sin(a), v = -eastM * Math.sin(a) + south * Math.cos(a);
  const r = Math.hypot(u / Math.max(1, zone.alongM), v / Math.max(1, zone.acrossM));
  if (r <= 1) return 1;
  const outM = (r - 1) * Math.min(zone.alongM, zone.acrossM);
  if (zone.featherM <= 0 || outM >= zone.featherM) return 0;
  const t = 1 - outM / zone.featherM;
  return t * t * (3 - 2 * t);
}

/** Applies every zone to a modern height `h` (m a.s.l.) at metres east/north of each zone centre. */
export function ad320Height(h: number, offsetOf: (zone: GroundZone) => [eastM: number, northM: number]): number {
  let out = h;
  for (const zone of AD320_ZONES) {
    const [e, n] = offsetOf(zone);
    if (zone.mode === "crest") {
      out = Math.max(out, zone.levelM - (zone.slope ?? 0.3) * Math.max(0, Math.hypot(e, n) - zone.alongM));
      continue;
    }
    const w = zoneWeight(zone, e, n);
    if (w <= 0) continue;
    const depth = Math.max(0, Math.min(out, zone.capModernM ?? Infinity) - zone.levelM);
    out -= w * depth;
  }
  return out;
}
