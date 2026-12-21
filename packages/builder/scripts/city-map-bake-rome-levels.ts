// AD 320 ground levels that differ from the present bare ground (metres above sea level). Each entry is a published
// level or depth, or a dated SITAR excavation median (CC BY-SA 4.0); docs/cities/rome/terrain.md gives the full
// citation, the SITAR calibration and what stays unknown. Confidence: A measured, B measured but partial, C inferred.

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
    id: "arx", at: [41.89395, 12.48318], alongM: 28, acrossM: 28, bearingDeg: 0, featherM: 0,
    mode: "crest", levelM: 45.5, slope: 0.65, confidence: "B",
    source: "North summit at S. Maria in Aracoeli 39 m above the mean Tiber (Platner, Topography and Monuments of Ancient Rome, 1911) with the Tiber at about 6.5 m a.s.l.; steep tuff bluff clear of Insula dell'Ara Coeli at its western foot",
  },
  // Campus Martius and Via Lata alluvial valley floor calibrated to SITAR dated imperial floor medians (CC BY-SA 4.0).
  {
    id: "campus-martius-central", at: [41.8978, 12.4745], alongM: 520, acrossM: 640, bearingDeg: 10, featherM: 120,
    mode: "cap", levelM: 12.16, capModernM: 20.5, confidence: "A",
    source: "SITAR sitar:v_st_archaeo_part_altimetry (CC BY-SA 4.0, https://www.archeositarproject.it/open-data/) median 12.16 m a.s.l. across 18 central Campus Martius floors (Pantheon forecourt ~12.0 m, Largo Argentina ~11.0-11.9 m); Lazio CTRN DTM 16-19 m modern fill",
  },
  {
    id: "campus-martius-north", at: [41.9052, 12.4768], alongM: 360, acrossM: 540, bearingDeg: 18, featherM: 120,
    mode: "cap", levelM: 12.0, capModernM: 19.5, confidence: "B",
    source: "Excavated Augustan Mausoleum piazza (~10.6 m a.s.l.) and Domitianic Horologium/Hadrianic Ara Pacis (~12.0 m a.s.l.) below 16.5-18.5 m modern Campus Martius fill (Aldrete 2007; Claridge 2010; SITAR Via Lata North median 14.34 m east of the basin)",
  },
  {
    id: "campus-martius-south", at: [41.8932, 12.4775], alongM: 360, acrossM: 220, bearingDeg: -15, featherM: 90,
    mode: "cap", levelM: 12.02, capModernM: 20.0, confidence: "A",
    source: "SITAR sitar:v_st_archaeo_part_altimetry (CC BY-SA 4.0, https://www.archeositarproject.it/open-data/) median 12.02 m a.s.l. across 7 southern Campus Martius / Circus Flaminius floors (Porticus Octaviae and Theatre of Marcellus)",
  },
  {
    id: "piazza-venezia-via-lata", at: [41.8975, 12.4820], alongM: 160, acrossM: 340, bearingDeg: 14, featherM: 70,
    mode: "cap", levelM: 14.6, capModernM: 21.5, confidence: "A",
    source: "SITAR sitar:v_st_archaeo_part_altimetry (CC BY-SA 4.0, https://www.archeositarproject.it/open-data/) median 14.60 m a.s.l. across 210 Piazza Venezia / Via Lata / Athenaeum floors below modern ~20 m Piazza Venezia",
  },
  {
    id: "aracoeli-capitoline-foot", at: [41.89425, 12.48195], alongM: 52, acrossM: 64, bearingDeg: 18, featherM: 24,
    mode: "cap", levelM: 15.0, capModernM: 30.0, confidence: "A",
    source: "Excavated ground floor of Insula dell'Ara Coeli (Packer 1968; Claridge 2010) at ~15 m a.s.l. at the western foot of the Capitoline below modern 1885 Vittoriano stairway fill",
  },
  // Transtiberim (Regio XIV) alluvial flat calibrated to SITAR dated excavations (CC BY-SA 4.0) while leaving the steep
  // Janiculum ridge (Lucus Furrinae 42.8 m, Watermills 73.7 m, Porta Aurelia 82.5 m) at its surveyed hill elevations.
  {
    id: "transtiberim-plain", at: [41.8892, 12.4735], alongM: 420, acrossM: 390, bearingDeg: -10, featherM: 90,
    mode: "cap", levelM: 11.8, capModernM: 20.5, confidence: "A",
    source: "Excavated Excubitorium Cohortis VII Vigilum (~8 m below modern 18.6 m street), S. Cecilia and S. Crisogono crypts (~11.5-12.0 m a.s.l.), and SITAR sitar:v_st_archaeo_part_altimetry (CC BY-SA 4.0, https://www.archeositarproject.it/open-data/) Via G. Induno 4 (10.80 m) below modern 16.8-18.7 m Lazio CTRN DTM alluvial fill",
  },
  {
    id: "transtiberim-south-portuensis", at: [41.8824, 12.4716], alongM: 340, acrossM: 340, bearingDeg: 25, featherM: 90,
    mode: "cap", levelM: 12.0, capModernM: 19.0, confidence: "A",
    source: "SITAR sitar:v_st_archaeo_part_altimetry (CC BY-SA 4.0, https://www.archeositarproject.it/open-data/) Mura Portuensi / Via Portuense dated walls at 12.10-12.38 m a.s.l. and Via G. Induno 4 imperial strata at 10.8-13.4 m a.s.l., extending south to ancient Porta Portuensis",
  },
  {
    id: "transtiberim-north-farnesina", at: [41.8938, 12.4673], alongM: 210, acrossM: 120, bearingDeg: 40, featherM: 60,
    mode: "cap", levelM: 11.8, capModernM: 19.0, confidence: "B",
    source: "Excavated riverfront Cellae Vinariae Novae and Casa della Farnesina terrace levels along the Tiber right bank north of Porta Septimiana (Lanciani Tavola 20; Claridge 2010 facts)",
  },
  // Aventine / Emporium / Testaccio alluvial plain and Via Nova / Via Appia valley calibrated to SITAR dated excavations
  // (CC BY-SA 4.0) while leaving Greater Aventine (42-48 m), Lesser Aventine (37-41 m), Monte Testaccio sherd mound
  // (~39-42 m) and the Severan platform of Baths of Caracalla (~26 m) at their surveyed heights.
  {
    id: "aventine-emporium-plain", at: [41.8788, 12.4765], alongM: 420, acrossM: 320, bearingDeg: 25, featherM: 80,
    mode: "cap", levelM: 13.0, capModernM: 16.5, confidence: "A",
    source: "SITAR sitar:v_st_archaeo_part_altimetry (CC BY-SA 4.0, https://www.archeositarproject.it/open-data/) medians: Via Marmorata 13.26 m, Via Galvani 13.05 m, Piazza Ostiense 12.87 m (21 finds) below modern 14.4-15.7 m Emporium plain; capped so Monte Testaccio mound stays prominent",
  },
  {
    id: "aventine-caracalla-valley", at: [41.8820, 12.4922], alongM: 280, acrossM: 120, bearingDeg: -42, featherM: 55,
    mode: "cap", levelM: 18.5, capModernM: 23.0, confidence: "A",
    source: "SITAR sitar:v_st_archaeo_part_altimetry (CC BY-SA 4.0, https://www.archeositarproject.it/open-data/) medians: Via delle Terme di Caracalla 17.82 m (49 finds) and P.le Numa Pompilio 21.77 m (25 finds) below modern 22-25 m valley fill, leaving Baths of Caracalla terrace (~26 m) unlowered",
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
export function ad320Height(
  h: number, offsetOf: (zone: GroundZone) => [eastM: number, northM: number], withoutAventine = false,
): number {
  let out = h;
  for (const zone of AD320_ZONES) {
    if (withoutAventine && zone.id.startsWith("aventine-")) continue;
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
