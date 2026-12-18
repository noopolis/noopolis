// Bespoke AD 320 Transtiberim (Regio XIV) and Insula Tiberina landmark exteriors (layout layer: pure CitySolids).
// Reuses generic kits (ancient-building-kit, ancient-basilica-kit, ancient-statue-kit) and models attested forms:
// Tiber Island travertine ship-prow + obelisk mast, Temple of Aesculapius with healing porticoes, Faunus & Veiovis,
// Excubitorium Cohortis VII Vigilum, Lucus Furrinae Syrian sanctuary (apsidal hall + octagonal chapel + cult statues),
// Constantinian Titulus San Crisogono, riverfront curved exedra of Casa della Farnesina, Naumachia & Balnea Ampelidis.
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
export const LUCUS_TOP = m2u(12.0);
export const CRISOGONO_TOP = m2u(16.0);
export const FARNESINA_TOP = m2u(11.0);
export const NAUMACHIA_TOP = m2u(6.5);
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
  const wingH = m2u(4.8);
  for (const side of [-1, 1] as const) {
    const v0 = side > 0 ? f.halfV * 0.64 : -f.halfV * 0.98;
    const v1 = side > 0 ? f.halfV * 0.98 : -f.halfV * 0.64;
    const wing = subRect(res.f, -res.f.halfU * 0.88, res.f.halfU * 0.56, v0, v1);
    prism(m, wing, y0, y0 + m2u(0.75), trav, marble);
    ancientColumnRow(
      m, res.f.at(-res.f.halfU * 0.8, side * res.f.halfV * 0.92), res.f.at(res.f.halfU * 0.48, side * res.f.halfV * 0.92),
      6, y0 + m2u(0.75), wingH, m2u(0.28), "ionic", marble, trav, res.f.yaw,
    );
    prism(m, wing, y0 + m2u(0.75) + wingH, y0 + m2u(0.75) + wingH + m2u(0.55), trav, L.roof);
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

/** Sanctuary of the Syrian Gods (Lucus Furrinae): walled spring court, western apsidal cult hall & eastern octagonal chapel. */
export function drawLucusFurrinae(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const stucco = ancientPaint("plaster", S.stucco), brick = ancientPaint("latericium", B.brick);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble), trav = ancientPaint("limestone", B.trim);
  const basalt = ancientPaint("basalt", "#3c3b3a"), gilt = ancientPaint("bronze", S.giltBronze);
  const wallH = m2u(4.4), hallH = m2u(7.6);

  // Steep Janiculum hillside podium (guaranteed grounded down to lowest corner!).
  retainingPlinth(m, map, outer, y0, ROME_TUFF_LOOK.wall);
  prism(m, outer, y0, y0 + m2u(0.4), trav, trav);
  walls(m, outer, y0 + m2u(0.4), y0 + wallH, stucco);
  for (const e of edgesOf(outer)) band(m, e, y0 + wallH - m2u(0.32), m2u(0.32), 0.14, trav);

  // Western three-aisled apsidal hall (-u end) housing Jupiter Heliopolitanus (Hadad) & flanking bulls!
  const westHall = subRect(f, -f.halfU * 0.96, -f.halfU * 0.24, -f.halfV * 0.88, f.halfV * 0.88);
  walls(m, westHall, y0 + m2u(0.4), y0 + hallH, stucco);
  const [wax, waz] = f.at(-f.halfU * 0.96, 0);
  const apseR = f.halfV * 0.44;
  lathe(m, wax, waz, [[apseR, y0 + m2u(0.4)], [apseR, y0 + hallH * 0.88]], 10, brick);
  lathe(m, wax, waz, [[apseR * 1.04, y0 + hallH * 0.88], [0, y0 + hallH + m2u(1.4)]], 10, B.roof);
  const westTop = ancientPedimentRoof(m, westHall, y0 + hallH, m2u(2.2), {
    roof: B.roof, rib: B.roofRib, gable: stucco, tympanum: trav, gold: gilt,
  });

  // Eastern octagonal domed mystery chapel (+u end) matching the excavated Villa Sciarra sanctuary!
  const [ocX, ocZ] = f.at(f.halfU * 0.56, 0);
  const octR = Math.min(f.halfV * 0.72, f.halfU * 0.36);
  lathe(m, ocX, ocZ, [[octR, y0 + m2u(0.4)], [octR, y0 + hallH * 0.92]], 8, brick);
  lathe(m, ocX, ocZ, [[octR * 1.04, y0 + hallH * 0.92], [octR * 0.62, y0 + hallH + m2u(1.4)], [0, y0 + hallH + m2u(2.3)]], 8, B.roof);

  // Central sacred spring basin of nymph Furrina + Syrian cult statues in the court!
  const [spX, spZ] = f.at(f.halfU * 0.04, 0);
  lathe(m, spX, spZ, [[m2u(2.6), y0 + m2u(0.4)], [m2u(2.6), y0 + m2u(1.3)], [m2u(2.2), y0 + m2u(1.3)]], 12, marble);
  m.oval(spX, y0 + m2u(1.22), spZ, m2u(2.1), m2u(2.1), B.water, 12);
  // Enthroned Jupiter Heliopolitanus in front of west hall + gilded Chronos-Aion & dark basalt Osiris by east chapel.
  enthronedStatue(m, {
    at: f.at(-f.halfU * 0.16, 0), y: y0 + m2u(0.4), yaw: f.yaw, heightM: 2.8,
    body: marble, drapery: gilt, throne: trav, accent: gilt, headgear: "modius", pedestalH: 0.7, pedestalStone: marble,
  });
  standingStatue(m, {
    at: f.at(f.halfU * 0.24, -f.halfV * 0.44), y: y0 + m2u(0.4), yaw: f.yaw + Math.PI, heightM: 2.1,
    pose: "draped", attribute: "sceptre", body: basalt, accent: gilt, pedestalH: 0.65, pedestalStone: marble,
  });
  standingStatue(m, {
    at: f.at(f.halfU * 0.24, f.halfV * 0.44), y: y0 + m2u(0.4), yaw: f.yaw + Math.PI, heightM: 2.1,
    pose: "standing", attribute: "serpent-staff", body: gilt, accent: gilt, pedestalH: 0.65, pedestalStone: marble,
  });
  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.4), f.yaw);
  fr.box(f.halfU * M * 0.04, -f.halfV * M * 0.76, 0, 0.5, 0.5, 1.15, gilt);
  fr.box(f.halfU * M * 0.04, -f.halfV * M * 0.76, 1.15, 0.34, 0.34, 0.24, illuminated("#ffba5a"));
  return Math.max(westTop, y0 + hallH + m2u(2.6));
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

/** Casa della Farnesina riverfront villa: semicircular colonnaded Tiber exedra, Third-Style wings & courtyard garden. */
export function drawCasaFarnesina(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const stucco = ancientPaint("plaster", S.stucco);
  const redPlaster = ancientPaint("plaster", S.pompeianRed);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const trav = ancientPaint("limestone", B.trim);
  const h = m2u(8.6), wingH = m2u(7.2);

  retainingPlinth(m, map, outer, y0, ROME_TUFF_LOOK.wall);
  prism(m, outer, y0, y0 + m2u(0.6), trav, marble);

  // Two terraced courtyard wings + rear painted reception block framing the curved Tiber exedra!
  const rear = subRect(f, -f.halfU * 0.96, f.halfU * 0.96, f.halfV * 0.18, f.halfV * 0.96);
  walls(m, rear, y0 + m2u(0.6), y0 + h, stucco);
  prism(m, rear, y0 + h, y0 + h + m2u(0.4), trav, B.roof);
  for (const side of [-1, 1] as const) {
    const u0 = side < 0 ? -f.halfU * 0.96 : f.halfU * 0.56;
    const u1 = side < 0 ? -f.halfU * 0.56 : f.halfU * 0.96;
    const wing = subRect(f, u0, u1, -f.halfV * 0.92, f.halfV * 0.22);
    walls(m, wing, y0 + m2u(0.6), y0 + wingH, stucco);
    prism(m, wing, y0 + wingH, y0 + wingH + m2u(0.32), trav, B.roof);
  }
  // Semicircular riverfront exedra arcade opening NE (-v) onto the Tiber with Third-Style Pompeian red backdrop!
  const exR = Math.min(f.halfU * 0.52, f.halfV * 0.84);
  const [exX, exZ] = f.at(0, -f.halfV * 0.12);
  const arcCols = 7;
  for (let i = 0; i <= arcCols; i++) {
    const ang = f.yaw - Math.PI + (Math.PI * i) / arcCols;
    const cx = exX + Math.cos(ang) * exR, cz = exZ + Math.sin(ang) * exR;
    m.box(cx, y0 + m2u(0.6), cz, m2u(0.48), m2u(4.4), m2u(0.48), marble, ang);
    if (i < arcCols) {
      const aMid = f.yaw - Math.PI + (Math.PI * (i + 0.5)) / arcCols;
      m.box(exX + Math.cos(aMid) * (exR * 0.92), y0 + m2u(0.6), exZ + Math.sin(aMid) * (exR * 0.92),
        m2u(1.4), m2u(2.1), m2u(0.24), redPlaster, aMid + Math.PI / 2);
    }
  }
  m.oval(exX, y0 + m2u(0.68), exZ, exR * 0.62, exR * 0.62, B.water, 12);
  standingStatue(m, {
    at: [exX, exZ], y: y0 + m2u(0.72), yaw: f.yaw - Math.PI / 2, heightM: 2.0,
    pose: "draped", attribute: "patera", body: marble, pedestalH: 0.7, pedestalStone: trav,
  });
  return y0 + h + m2u(1.6);
}

/** Naumachia Augusti embankment terrace & sunken reflecting basin (Nemus Caesarum, AD 320 state). */
export function drawNaumachiaAugusti(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const ret = ancientPaint("reticulatum", "#a88464");
  const trav = ancientPaint("limestone", B.trim);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const terrH = m2u(2.4);

  retainingPlinth(m, map, outer, y0, ret);
  // Opus reticulatum stepped perimeter embankment framing a tranquil sunken reflecting pool & corner columnar kiosks.
  const rimU = m2u(4.5), rimV = m2u(4.2);
  for (const r of [
    subRect(f, -f.halfU, -f.halfU + rimU, -f.halfV, f.halfV),
    subRect(f, f.halfU - rimU, f.halfU, -f.halfV, f.halfV),
    subRect(f, -f.halfU + rimU, f.halfU - rimU, -f.halfV, -f.halfV + rimV),
    subRect(f, -f.halfU + rimU, f.halfU - rimU, f.halfV - rimV, f.halfV),
  ]) {
    prism(m, r, y0, y0 + terrH, ret, trav);
  }
  const pool = subRect(f, -f.halfU + rimU, f.halfU - rimU, -f.halfV + rimV, f.halfV - rimV);
  cap(m, pool, y0 + m2u(0.85), B.water, 1.0);
  // Four corner stone terrace pavilions with travertine columns & warm bronze braziers (lifts top cleanly > 6 m).
  for (const su of [-1, 1] as const) {
    for (const sv of [-1, 1] as const) {
      const pu = su * (f.halfU - m2u(2.4)), pv = sv * (f.halfV - m2u(2.4));
      const [px, pz] = f.at(pu, pv);
      m.box(px, y0 + terrH, pz, m2u(2.6), m2u(3.2), m2u(2.6), trav, f.yaw);
      m.box(px, y0 + terrH + m2u(3.2), pz, m2u(3.1), m2u(0.42), m2u(3.1), marble, f.yaw);
      m.box(px, y0 + terrH + m2u(3.62), pz, m2u(0.45), m2u(0.65), m2u(0.45), gilt, f.yaw);
      m.box(px, y0 + terrH + m2u(4.27), pz, m2u(0.32), m2u(0.24), m2u(0.32), illuminated("#ffba5a"), f.yaw);
    }
  }
  return y0 + terrH + m2u(4.6);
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
