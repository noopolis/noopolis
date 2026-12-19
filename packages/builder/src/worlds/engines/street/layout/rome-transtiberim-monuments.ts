// Bespoke AD 320 Transtiberim (Regio XIV) and Insula Tiberina landmark exteriors (layout layer: pure CitySolids).
// Reuses generic kits (ancient-building-kit, ancient-basilica-kit, ancient-statue-kit) and models AD 320 forms:
// Tiber Island travertine ship-prow + obelisk mast, Temple of Aesculapius with healing porticoes, Faunus & Veiovis,
// Excubitorium Cohortis VII Vigilum, Lucus Furrinae Antonine/Severan Phase 2 spring court & Jupiter Heliopolitanus
// shrine, Constantinian Titulus San Crisogono, buried Casa della Farnesina foundation traces, dry silted Naumachia
// Augusti embankment ruins, and Balnea Ampelidis.
import { ancientPaint, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientVaultedBasilica } from "./ancient-basilica-kit.ts";
import { ancientColumnRow, ancientPedimentRoof, ancientPodiumTemple, subRect } from "./ancient-building-kit.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { egyptianObelisk, enthronedStatue, standingStatue } from "./ancient-statue-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth, walls } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;

export const PROW_TOP = m2u(15.5);
export const AESCULAPIUS_TOP = m2u(15.5);
export const FAUNUS_TOP = m2u(13.5);
export const VEIOVIS_TOP = m2u(12.5);
export const EXCUBITORIUM_TOP = m2u(12.5);
export const LUCUS_TOP = m2u(9.6);
export const CRISOGONO_TOP = m2u(16.0);
export const FARNESINA_TOP = m2u(2.6);
export const NAUMACHIA_TOP = m2u(2.8);
export const BALNEA_TOP = m2u(14.5);

/** Insula Tiberina SE travertine ship-prow embankment with sculpted Aesculapius relief & red-granite obelisk mast. */
export function drawTiberIslandProw(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const L = ROME_TRAVERTINE_LOOK, S = ROME_STONES;
  const trav = ancientPaint("limestone", L.stone), marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const granite = ancientPaint("limestone", S.pinkGranite), gilt = ancientPaint("bronze", S.giltBronze), bronze = ancientPaint("bronze", S.bronze);
  const deckH = m2u(3.2), railH = m2u(1.0);

  retainingPlinth(m, map, outer, y0, trav);
  // Tapered dressed-travertine ship-bow hull pointing SE (+u downstream) with curved gunwale mouldings.
  const prowRing = [
    f.at(-f.halfU, -f.halfV * 0.92),
    f.at(f.halfU * 0.28, -f.halfV * 0.86),
    f.at(f.halfU * 0.82, -f.halfV * 0.42),
    f.at(f.halfU * 1.02, 0),
    f.at(f.halfU * 0.82, f.halfV * 0.42),
    f.at(f.halfU * 0.28, f.halfV * 0.86),
    f.at(-f.halfU, f.halfV * 0.92),
  ];
  prism(m, prowRing, y0, y0 + deckH, trav, marble);
  for (const e of edgesOf(prowRing)) {
    band(m, e, y0 + deckH - m2u(0.42), m2u(0.42), 0.16, marble);
    band(m, e, y0 + deckH * 0.48, m2u(0.28), 0.14, trav);
  }
  // Low stone ship gunwale parapet along the starboard and port flanks.
  for (const side of [-1, 1] as const) {
    const gun = subRect(f, -f.halfU * 0.86, f.halfU * 0.48, side > 0 ? f.halfV * 0.68 : -f.halfV * 0.84,
      side > 0 ? f.halfV * 0.84 : -f.halfV * 0.68);
    prism(m, gun, y0 + deckH, y0 + deckH + railH, trav, marble);
  }
  // Carved relief plaque (serpent-staff & bull-head emblem) on the prow starboard flank + bronze braziers.
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  fr.box(f.halfU * M * 0.52, -f.halfV * M * 0.66, 1.35, 3.2, 0.28, 1.3, marble);
  fr.box(f.halfU * M * 0.52, -f.halfV * M * 0.72, 1.45, 0.26, 0.18, 1.05, gilt);
  fr.box(f.halfU * M * 0.52, -f.halfV * M * 0.72, 1.78, 0.95, 0.18, 0.22, bronze);
  for (const side of [-1, 1] as const) {
    fr.box(f.halfU * M * 0.72, side * 1.4, 3.2, 0.46, 0.46, 1.15, bronze);
    fr.box(f.halfU * M * 0.72, side * 1.4, 4.35, 0.34, 0.34, 0.26, illuminated("#ffba5a"));
  }
  // Axial Egyptian red-granite obelisk rising as the stone ship's mast on stepped marble base!
  return egyptianObelisk(m, f.at(-f.halfU * 0.18, 0), y0 + deckH, f.yaw, 9.6, granite, marble, gilt, true);
}

/** Temple of Aesculapius on Insula Tiberina: marble prostyle podium temple, flanking incubation porticoes & cult statue. */
export function drawTempleAesculapius(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const marble = ancientPaint("whiteMarble", L.marble), trav = ancientPaint("limestone", L.stone);
  const gilt = ancientPaint("bronze", S.giltBronze), bronze = ancientPaint("bronze", S.bronze);

  // Core marble prostyle hexastyle temple facing NW toward Vicus Censorius (Lanciani Tavola 28), flanked by incubation wings!
  const coreRing = subRect(f, -f.halfU * 0.96, f.halfU * 0.96, -f.halfV * 0.62, f.halfV * 0.62);
  const coreB: MapBuilding = { ...b, rings: [coreRing] };
  const res = ancientPodiumTemple(m, map, coreB, L, {
    podiumM: 2.8, colM: 6.8, riseM: 2.6, colsFront: 6, colsFlank: 7, order: "corinthian",
    peripteral: false, goldAcroteria: true, flipFront: true,
  });

  // Flanking covered incubation porticoes (abaton) on both sides where suppliants slept awaiting healing dreams.
  // Align wing columns on the full outer footprint (f.halfV * 0.90) directly beneath the wing entablature and roof!
  const wingH = m2u(4.8);
  const styloTop = y0 + m2u(0.75);
  const wingEave = styloTop + wingH;
  for (const side of [-1, 1] as const) {
    const vInner = side * f.halfV * 0.62;
    const vOuter = side * f.halfV * 0.98;
    const v0 = Math.min(vInner, vOuter), v1 = Math.max(vInner, vOuter);
    const wing = subRect(res.f, -res.f.halfU * 0.88, res.f.halfU * 0.56, v0, v1);
    prism(m, wing, y0, styloTop, trav, marble);
    // Solid masonry rear end wall closing the abaton wing back against the cella flank.
    const backWall = subRect(res.f, -res.f.halfU * 0.88, -res.f.halfU * 0.78, v0, v1);
    prism(m, backWall, styloTop, wingEave, marble, trav);
    // Six Ionic marble columns standing directly under the outer wing eaves (f.halfV * 0.90).
    ancientColumnRow(
      m, res.f.at(-res.f.halfU * 0.80, side * f.halfV * 0.90), res.f.at(res.f.halfU * 0.48, side * f.halfV * 0.90),
      6, styloTop, wingH, m2u(0.28), "ionic", marble, trav, res.f.yaw,
    );
    // Entablature beam & lean-to terracotta roof sloping down from the cella flank to the outer colonnade.
    prism(m, wing, wingEave, wingEave + m2u(0.42), trav, L.roof);
    const rOuter0 = res.f.at(-res.f.halfU * 0.88, vOuter), rOuter1 = res.f.at(res.f.halfU * 0.56, vOuter);
    const rInner0 = res.f.at(-res.f.halfU * 0.88, vInner), rInner1 = res.f.at(res.f.halfU * 0.56, vInner);
    const loY = wingEave + m2u(0.42), hiY = wingEave + m2u(1.25);
    m.face([[rOuter0[0], loY, rOuter0[1]], [rOuter1[0], loY, rOuter1[1]],
      [rInner1[0], hiY, rInner1[1]], [rInner0[0], hiY, rInner0[1]]], L.roof, side > 0 ? 0.96 : 0.86);
  }

  // Monumental standing marble Aesculapius with serpent-entwined staff + altar & night braziers facing Vicus Censorius.
  standingStatue(m, {
    at: res.f.at(res.f.halfU * 0.42, 0), y: y0 + m2u(2.8), yaw: res.f.yaw, heightM: 3.4,
    pose: "draped", attribute: "serpent-staff", body: marble, drapery: marble, accent: gilt, pedestalH: 0.9, pedestalStone: trav,
  });
  const fr = ancientFrame(m, res.f.at(0, 0), y0, res.f.yaw);
  for (const side of [-1, 1] as const) {
    fr.box(res.f.halfU * M * 0.9, side * 3.8, 0, 0.52, 0.52, 1.15, bronze);
    fr.box(res.f.halfU * M * 0.9, side * 3.8, 1.15, 0.36, 0.36, 0.26, illuminated("#ffba5a"));
  }
  return res.top;
}

/** Temple of Faunus (Vitruvius 3.2.3 prostyle exemplar) & Temple of Veiovis / Jupiter Jurarius on NW Tiber Island. */
export function drawIslandTemple(m: CitySolids, map: CityMap, b: MapBuilding, kind: "faunus" | "veiovis"): number {
  const L = kind === "faunus" ? ROME_TRAVERTINE_LOOK : ROME_MARBLE_LOOK;
  const S = ROME_STONES;
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const res = ancientPodiumTemple(m, map, b, L, {
    podiumM: kind === "faunus" ? 2.4 : 2.1,
    colM: kind === "faunus" ? 6.2 : 5.6,
    riseM: 2.2,
    colsFront: kind === "faunus" ? 6 : 4,
    colsFlank: kind === "faunus" ? 5 : 4,
    order: "ionic",
    peripteral: false,
    goldAcroteria: kind === "veiovis",
  });
  standingStatue(m, {
    at: res.f.at(res.f.halfU * 0.38, 0), y: res.y0 + m2u(kind === "faunus" ? 2.4 : 2.1), yaw: res.f.yaw,
    heightM: 2.7, pose: kind === "faunus" ? "standing" : "armed", attribute: kind === "faunus" ? "sceptre" : "spear",
    body: marble, accent: gilt, pedestalH: 0.75, pedestalStone: marble,
  });
  return res.top;
}

/** Excubitorium Cohortis VII Vigilum: two-storey brick courtyard guardhouse, hexagonal fountain, lararium & watch torches. */
export function drawExcubitoriumVigilum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick), trav = ancientPaint("limestone", B.trim);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const bronze = ancientPaint("bronze", S.bronze), gilt = ancientPaint("bronze", S.giltBronze);
  const wallH = m2u(9.6);

  retainingPlinth(m, map, outer, y0, ROME_TUFF_LOOK.wall);
  prism(m, outer, y0, y0 + m2u(0.35), trav, ancientPaint("tesserae", "#dcd4c4"));

  // Four brick courtyard wings enclosing the central excavated B&W marine mosaic court!
  const wU = Math.min(f.halfU * 0.44, m2u(6.4)), wV = Math.min(f.halfV * 0.44, m2u(6.0));
  const wings = [
    subRect(f, -f.halfU, -f.halfU + wU, -f.halfV, f.halfV),
    subRect(f, f.halfU - wU, f.halfU, -f.halfV, f.halfV),
    subRect(f, -f.halfU + wU, f.halfU - wU, -f.halfV, -f.halfV + wV),
    subRect(f, -f.halfU + wU, f.halfU - wU, f.halfV - wV, f.halfV),
  ];
  for (const w of wings) {
    walls(m, w, y0 + m2u(0.35), y0 + wallH, brick);
    for (const e of edgesOf(w)) {
      band(m, e, y0 + m2u(4.9), m2u(0.36), 0.14, trav);
      band(m, e, y0 + wallH - m2u(0.45), m2u(0.45), 0.16, trav);
      const bays = Math.max(2, Math.round(e.length / m2u(4.6)));
      for (let i = 0; i < bays; i++) {
        const at = ((i + 0.5) * e.length) / bays;
        opening(m, e, {
          at, y: y0 + m2u(5.8), width: m2u(1.4), height: m2u(2.1), head: "round",
          glass: i % 2 === 0 ? illuminated(B.dark) : B.dark, frame: trav, arcSteps: 4,
        });
      }
    }
    prism(m, w, y0 + wallH, y0 + wallH + m2u(0.35), trav, B.roof);
  }
  // Central hexagonal marble-rimmed fountain basin + bichrome brick lararium shrine + bronze Genius statue!
  const [cx, cz] = f.at(0, 0);
  lathe(m, cx, cz, [[m2u(2.1), y0 + m2u(0.35)], [m2u(2.1), y0 + m2u(1.25)], [m2u(1.8), y0 + m2u(1.25)]], 6, trav);
  m.oval(cx, y0 + m2u(1.15), cz, m2u(1.65), m2u(1.65), B.water, 6);
  const [lx, lz] = f.at(-f.halfU + wU + m2u(0.8), 0);
  m.box(lx, y0 + m2u(0.35), lz, m2u(1.4), m2u(3.2), m2u(2.8), brick, f.yaw);
  m.box(lx, y0 + m2u(3.55), lz, m2u(1.6), m2u(0.36), m2u(3.1), marble, f.yaw);
  standingStatue(m, {
    at: f.at(-f.halfU + wU + m2u(1.7), 0), y: y0 + m2u(0.35), yaw: f.yaw, heightM: 1.9,
    pose: "draped", attribute: "patera", body: bronze, accent: gilt, pedestalH: 0.7, pedestalStone: marble,
  });
  // Vigiles fire-watch night braziers flanking street entrance.
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  for (const side of [-1, 1] as const) {
    fr.box(side * 3.2, f.halfV * M + 0.6, 0, 0.5, 0.5, 1.25, bronze);
    fr.box(side * 3.2, f.halfV * M + 0.6, 1.25, 0.36, 0.36, 0.28, illuminated("#ffaa48"));
  }
  return y0 + wallH + m2u(1.8);
}

/** Sanctuary of the Syrian Gods (Lucus Furrinae, AD 320 Antonine/Severan Phase 2): walled spring court, western
 *  rectangular shrine of Jupiter Heliopolitanus & Atargatis, central sacred spring of Nymph Furrina & stone altar.
 *  Excludes Gauckler Phase 3 octagonal mystery chapel / Chronos-Aion / Osiris (dated c. AD 350-363 under Julian). */
export function drawLucusFurrinae(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const stucco = ancientPaint("plaster", S.stucco), brick = ancientPaint("latericium", B.brick);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble), trav = ancientPaint("limestone", B.trim);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const wallH = m2u(3.8), cellaH = m2u(6.2);

  // Steep Janiculum hillside podium (grounded down to lowest terrain corner).
  retainingPlinth(m, map, outer, y0, ROME_TUFF_LOOK.wall);
  prism(m, outer, y0, y0 + m2u(0.4), trav, trav);
  walls(m, outer, y0 + m2u(0.4), y0 + wallH, stucco);
  for (const e of edgesOf(outer)) band(m, e, y0 + wallH - m2u(0.32), m2u(0.32), 0.14, trav);

  // Western Antonine rectangular shrine (-u end) housing Jupiter Heliopolitanus (Hadad) & Atargatis.
  const westShrine = subRect(f, -f.halfU * 0.94, -f.halfU * 0.28, -f.halfV * 0.68, f.halfV * 0.68);
  walls(m, westShrine, y0 + m2u(0.4), y0 + cellaH, brick);
  for (const e of edgesOf(westShrine)) band(m, e, y0 + cellaH - m2u(0.36), m2u(0.36), 0.14, trav);
  const westTop = ancientPedimentRoof(m, westShrine, y0 + cellaH, m2u(1.9), {
    roof: B.roof, rib: B.roofRib, gable: stucco, tympanum: trav, gold: gilt,
  });
  // Tetrastyle travertine/marble shrine porch columns fronting the sacred spring court.
  ancientColumnRow(
    m, f.at(-f.halfU * 0.20, -f.halfV * 0.56), f.at(-f.halfU * 0.20, f.halfV * 0.56),
    4, y0 + m2u(0.4), m2u(5.2), m2u(0.26), "corinthian", marble, trav, f.yaw + Math.PI / 2,
  );

  // Central sacred spring basin of Nymph Furrina + eastern stone sacrificial altar & votive stele (no AD 360 chapel!).
  const [spX, spZ] = f.at(f.halfU * 0.12, 0);
  lathe(m, spX, spZ, [[m2u(2.3), y0 + m2u(0.4)], [m2u(2.3), y0 + m2u(1.2)], [m2u(1.95), y0 + m2u(1.2)]], 12, marble);
  m.oval(spX, y0 + m2u(1.12), spZ, m2u(1.88), m2u(1.88), B.water, 12);

  // Enthroned marble Jupiter Heliopolitanus (Hadad) facing east from the Antonine shrine + stone offering altar.
  enthronedStatue(m, {
    at: f.at(-f.halfU * 0.08, 0), y: y0 + m2u(0.4), yaw: f.yaw, heightM: 2.6,
    body: marble, drapery: gilt, throne: trav, accent: gilt, headgear: "modius", pedestalH: 0.65, pedestalStone: marble,
  });
  const [alX, alZ] = f.at(f.halfU * 0.56, 0);
  m.box(alX, y0 + m2u(0.4), alZ, m2u(1.6), m2u(1.2), m2u(1.6), marble, f.yaw);
  m.box(alX, y0 + m2u(1.6), alZ, m2u(1.85), m2u(0.24), m2u(1.85), trav, f.yaw);
  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.4), f.yaw);
  fr.box(f.halfU * M * 0.56, -f.halfV * M * 0.54, 0, 0.48, 0.48, 1.15, gilt);
  fr.box(f.halfU * M * 0.56, -f.halfV * M * 0.54, 1.15, 0.34, 0.34, 0.24, illuminated("#ffba5a"));
  return Math.max(westTop, y0 + m2u(8.6));
}

/** Constantinian Domus & Titulus beneath San Crisogono: single-nave stuccoed brick basilica hall with apse. */
export function drawDomusSanCrisogono(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const S = ROME_STONES;
  return ancientVaultedBasilica(m, map, b, ROME_BRICK_LOOK, {
    stucco: ancientPaint("plaster", S.stucco),
    columnStone: ancientPaint("limestone", S.greyGranite),
    frieze: ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble),
  });
}

/** Casa della Farnesina site in AD 320: low buried/overbuilt 1st-century foundation ruin stubs beside the Tiber
 *  (the Augustan villa was flooded and buried ~250 years before AD 320; no standing villa, exedra pool or residents). */
export function drawCasaFarnesina(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK;
  const ret = ancientPaint("reticulatum", "#a08264");
  const brick = ancientPaint("latericium", B.brick);
  const earth = ancientPaint("limestone", "#a8987a");

  retainingPlinth(m, map, outer, y0, ROME_TUFF_LOOK.wall);
  // Compacted riverside earth terrace over the buried Augustan foundations.
  prism(m, outer, y0, y0 + m2u(0.45), ret, earth);
  // Broken low opus reticulatum and brick foundation wall stubs (0.7 to 1.7 m high) marking the overbuilt footprint.
  const stubs = [
    subRect(f, -f.halfU * 0.94, f.halfU * 0.32, f.halfV * 0.72, f.halfV * 0.94),
    subRect(f, -f.halfU * 0.94, -f.halfU * 0.72, -f.halfV * 0.56, f.halfV * 0.72),
    subRect(f, f.halfU * 0.52, f.halfU * 0.92, -f.halfV * 0.25, f.halfV * 0.65),
  ];
  const heights = [m2u(1.7), m2u(1.35), m2u(1.15)];
  stubs.forEach((stub, i) => prism(m, stub, y0 + m2u(0.45), y0 + heights[i]!, i === 1 ? brick : ret, ret));
  // Partially buried semicircular masonry footing trace along the Tiber side.
  const [exX, exZ] = f.at(0, -f.halfV * 0.14);
  const exR = Math.min(f.halfU * 0.44, f.halfV * 0.68);
  for (let i = 0; i < 6; i++) {
    const ang = f.yaw - Math.PI + (Math.PI * (i + 0.5)) / 6;
    m.box(exX + Math.cos(ang) * exR, y0 + m2u(0.45), exZ + Math.sin(ang) * exR,
      m2u(1.3), m2u(0.75), m2u(0.55), ret, ang + Math.PI / 2);
  }
  return y0 + m2u(2.1);
}

/** Naumachia Augusti in AD 320 (Nemus Caesarum): dry silted sunken depression framed by low weathered opus reticulatum
 *  embankment ruin walls. No water basin, no kiosks, no braziers (long defunct by early 3rd c., Cassius Dio 55.10.7). */
export function drawNaumachiaAugusti(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const ret = ancientPaint("reticulatum", "#a48262");
  const trav = ancientPaint("limestone", ROME_BRICK_LOOK.trim);
  const dryEarth = "#9c9074";
  const meadow = "#7e8d62";
  const terrH = m2u(1.85);

  retainingPlinth(m, map, outer, y0, ret);
  // Low weathered opus reticulatum perimeter embankment walls enclosing a dry silted grass/earth depression.
  const rimU = m2u(4.2), rimV = m2u(3.8);
  const rims = [
    subRect(f, -f.halfU, -f.halfU + rimU, -f.halfV, f.halfV),
    subRect(f, f.halfU - rimU, f.halfU, -f.halfV, f.halfV),
    subRect(f, -f.halfU + rimU, f.halfU - rimU, -f.halfV, -f.halfV + rimV),
    subRect(f, -f.halfU + rimU, f.halfU - rimU, f.halfV - rimV, f.halfV),
  ];
  rims.forEach((r, i) => prism(m, r, y0, y0 + terrH * (i % 2 === 0 ? 1.0 : 0.82), ret, trav));
  const basin = subRect(f, -f.halfU + rimU, f.halfU - rimU, -f.halfV + rimV, f.halfV - rimV);
  cap(m, basin, y0 + m2u(0.32), dryEarth, 0.96);
  const scrub = subRect(f, -f.halfU + rimU * 1.4, f.halfU - rimU * 1.4, -f.halfV + rimV * 1.4, f.halfV - rimV * 1.4);
  cap(m, scrub, y0 + m2u(0.38), meadow, 0.94);
  // Scattered weathered embankment buttress stubs (no pavilions, no water, no lights).
  for (const su of [-0.6, 0, 0.6] as const) {
    for (const sv of [-1, 1] as const) {
      const [bx, bz] = f.at(su * f.halfU, sv * (f.halfV - m2u(1.8)));
      m.box(bx, y0 + terrH * 0.8, bz, m2u(2.1), m2u(0.75), m2u(1.4), ret, f.yaw);
    }
  }
  return y0 + terrH + m2u(0.95);
}

/** Balnea Ampelidis, Prisci et Dianae: neighbourhood brick baths with circular domed caldarium & Diana statue. */
export function drawBalneaAmpelidis(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick);
  const stucco = ancientPaint("plaster", S.stucco);
  const trav = ancientPaint("limestone", B.trim);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const hallH = m2u(8.4);

  retainingPlinth(m, map, outer, y0, ROME_TUFF_LOOK.wall);
  prism(m, outer, y0, y0 + m2u(0.45), trav, marble);

  // Main brick bath hall (vestibule + frigidarium + tepidarium) occupying -u half.
  const mainRing = subRect(f, -f.halfU * 0.96, f.halfU * 0.24, -f.halfV * 0.92, f.halfV * 0.92);
  walls(m, mainRing, y0 + m2u(0.45), y0 + hallH, brick);
  for (const e of edgesOf(mainRing)) {
    band(m, e, y0 + hallH - m2u(0.45), m2u(0.45), 0.14, trav);
    if (e.length > m2u(8)) {
      for (let i = 0; i < 3; i++) {
        opening(m, e, {
          at: ((i + 0.5) * e.length) / 3, y: y0 + m2u(4.4), width: m2u(2.1), height: m2u(2.4),
          head: "round", glass: i === 1 ? illuminated(B.dark) : B.dark, frame: trav, arcSteps: 4,
        });
      }
    }
  }
  prism(m, mainRing, y0 + hallH, y0 + hallH + m2u(0.45), trav, B.roof);

  // Domed circular caldarium drum on sunlit +u flank!
  const domeR = Math.min(f.halfV * 0.78, f.halfU * 0.38);
  const [dx, dz] = f.at(f.halfU * 0.56, 0);
  lathe(m, dx, dz, [[domeR, y0 + m2u(0.45)], [domeR, y0 + m2u(8.8)]], 16, stucco);
  lathe(m, dx, dz, [[domeR * 1.04, y0 + m2u(8.8)], [domeR * 0.78, y0 + m2u(11.4)], [domeR * 0.25, y0 + m2u(13.2)], [0, y0 + m2u(13.6)]], 16, B.roof);

  // Street colonnade porch + marble statue of Diana holding her bow (Balnea Ampelidis, Prisci et Dianae)!
  ancientColumnRow(m, f.at(-f.halfU * 0.85, -f.halfV * 0.95), f.at(f.halfU * 0.15, -f.halfV * 0.95), 4,
    y0 + m2u(0.45), m2u(5.2), m2u(0.28), "ionic", marble, trav, f.yaw);
  standingStatue(m, {
    at: f.at(-f.halfU * 0.35, -f.halfV * 0.98), y: y0 + m2u(0.45), yaw: f.yaw - Math.PI / 2, heightM: 2.2,
    pose: "draped", attribute: "bow", headgear: "diadem", body: marble, accent: gilt, pedestalH: 0.75, pedestalStone: trav,
  });
  return y0 + m2u(14.0);
}
