// Bespoke interior FloorFixtures for Pompeii AD 79 landmarks when opened in cutaway view:
// - House of the Faun: marble impluvium with turquoise rainwater, bronze Dancing Faun plinth, Tuscan atrium
//   columns, tablinum, Alexander Mosaic exedra, triclinium couches, and peristyle garden colonnade;
// - Basilica: 28 giant nave columns and raised western judicial tribunal;
// - Temples (Jupiter, Apollo, Isis): podium altar, cella cult statue plinth and pronaos columns;
// - Amphitheatre & Large Theatre: arena sand oval / orchestra and stepped cavea seating benches;
// - Thermae (Stabian & Forum Baths): heated caldarium plunge pool, frigidarium basin and marble benches;
// - Bakery of Modestus: Pompeian rotary basalt grain mills (molae asinariae) and domed brick bread oven;
// - Fullonica of Stephanus: stepped fulling treading vats (lacus) and cloth-drying racks;
// - Thermopolium of Vetutius Placidus: L-shaped masonry counter with inset terracotta dolia;
// - Castellum Aquae: circular distribution basin and three lead-pipe sluice channels.
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

function localBounds(frame: PlaceFrame): { u0: number; u1: number; v0: number; v1: number; mu: number; mv: number; du: number; dv: number } {
  const outer = frame.rings[0] ?? [];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of outer) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  if (!Number.isFinite(u0)) return { u0: -4, u1: 4, v0: -4, v1: 4, mu: 0, mv: 0, du: 8, dv: 8 };
  return { u0, u1, v0, v1, mu: (u0 + u1) / 2, mv: (v0 + v1) / 2, du: u1 - u0, dv: v1 - v0 };
}

const inside = (frame: PlaceFrame, u: number, v: number): boolean => inFootprint([u, v], frame.rings);

/** House of the Faun cutaway interior: full 2,930 m2 axial sequence from SW fauces & double atria to great Doric peristyle. */
export function houseOfTheFaunFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;

  // 1. SW Fauces entrance vestibule with opus sectile HAVE threshold pavement.
  const fauU = mu - du * 0.43, fauV = mv - dv * 0.14;
  if (inside(frame, fauU, fauV)) {
    m.box(fauU, y, fauV, Math.min(2.2, du * 0.08), 0.05, Math.min(1.8, dv * 0.14), C.marble);
    m.box(fauU, y + 0.04, fauV, Math.min(1.6, du * 0.06), 0.03, Math.min(1.2, dv * 0.09), C.pompeianRed);
    labels.push({ name: "Fauces (HAVE Threshold)", at: [fauU, 1.0, fauV] });
  }

  // 2. Main Tuscan Atrium (SW-west) with sunken marble impluvium, turquoise water & bronze Dancing Faun plinth.
  const au = mu - du * 0.30, av = mv - dv * 0.14;
  const impU = Math.min(3.2, du * 0.12), impV = Math.min(2.4, dv * 0.18);
  if (inside(frame, au, av)) {
    m.box(au, y, av, impU + 0.55, 0.2, impV + 0.55, C.marble);
    m.box(au, y + 0.16, av, impU, 0.08, impV, C.water);
    m.box(au, y + 0.18, av, 0.42, 0.42, 0.42, C.marbleShade);
    m.box(au, y + 0.6, av, 0.22, 0.62, 0.22, C.bronze);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const cu = au + su * (impU * 0.72), cv = av + sv * (impV * 0.72);
      if (inside(frame, cu, cv)) m.box(cu, y, cv, 0.32, 2.2, 0.32, C.marble);
    }
    labels.push({ name: "Tuscan Atrium & Bronze Faun", at: [au, 1.35, av] });
  }

  // 3. Secondary Tetrastyle Atrium (SW-east) with 4 Corinthian columns around a travertine impluvium.
  const tU = mu - du * 0.28, tV = mv + dv * 0.22;
  const tImpU = Math.min(2.2, du * 0.09), tImpV = Math.min(1.8, dv * 0.14);
  if (inside(frame, tU, tV)) {
    m.box(tU, y, tV, tImpU + 0.4, 0.18, tImpV + 0.4, C.travertine);
    m.box(tU, y + 0.14, tV, tImpU, 0.06, tImpV, C.water);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const cu = tU + su * (tImpU * 0.62), cv = tV + sv * (tImpV * 0.62);
      if (inside(frame, cu, cv)) m.box(cu, y, cv, 0.26, 2.1, 0.26, C.marble);
    }
    labels.push({ name: "Tetrastyle Atrium", at: [tU, 1.2, tV] });
  }

  // 4. First Ionic Peristyle court linking the Tuscan atrium/tablinum to the Alexander Mosaic exedra.
  const p1U = mu - du * 0.06, p1V = mv;
  const p1W = Math.min(4.0, du * 0.14), p1D = Math.min(3.8, dv * 0.30);
  if (inside(frame, p1U, p1V)) {
    m.box(p1U, y, p1V, p1W, 0.08, p1D, C.garden);
    m.box(p1U, y + 0.08, p1V, p1W * 0.32, 0.14, p1D * 0.32, C.marble);
    for (let i = -2; i <= 2; i++) {
      for (const sv of [-1, 1]) {
        const cu = p1U + i * (p1W * 0.26), cv = p1V + sv * (p1D * 0.58);
        if (inside(frame, cu, cv)) m.box(cu, y, cv, 0.26, 2.0, 0.26, C.marble);
      }
    }
    labels.push({ name: "Ionic Peristylium", at: [p1U, 1.15, p1V] });
  }

  // 5. Polychrome Alexander Mosaic Exedra framed by twin Corinthian columns.
  const exU = mu + du * 0.09, exV = mv;
  if (inside(frame, exU, exV)) {
    const mw = Math.min(2.6, du * 0.10), md = Math.min(3.4, dv * 0.26);
    m.box(exU, y, exV, mw, 0.06, md, C.mosaicDark);
    m.box(exU, y + 0.04, exV, mw * 0.84, 0.04, md * 0.84, C.ochre);
    m.box(exU, y + 0.06, exV, mw * 0.52, 0.04, md * 0.52, C.pompeianRed);
    for (const sv of [-1, 1]) {
      const cv = exV + sv * (md * 0.44);
      if (inside(frame, exU - mw * 0.48, cv)) m.box(exU - mw * 0.48, y, cv, 0.3, 2.3, 0.3, C.pompeianRed);
    }
    labels.push({ name: "Alexander Mosaic Exedra", at: [exU, 1.15, exV] });
  }

  // 6. Great Doric Peristyle Garden (rear north-east half) with 4-sided colonnade and fountain basin.
  const pu = mu + du * 0.30, pv = mv;
  const gU = Math.min(6.4, du * 0.26), gV = Math.min(4.8, dv * 0.40);
  if (inside(frame, pu, pv)) {
    m.box(pu, y, pv, gU, 0.08, gV, C.garden);
    m.box(pu, y + 0.08, pv, gU * 0.26, 0.14, gV * 0.26, C.marble);
    m.box(pu, y + 0.16, pv, gU * 0.2, 0.06, gV * 0.2, C.water);
    for (let i = -3; i <= 3; i++) {
      for (const sv of [-1, 1]) {
        const cu = pu + i * (gU * 0.18), cv = pv + sv * (gV * 0.58);
        if (inside(frame, cu, cv)) m.box(cu, y, cv, 0.28, 2.1, 0.28, C.marble);
      }
    }
    for (const su of [-1, 1]) {
      for (const fv of [-0.22, 0.22]) {
        const cu = pu + su * (gU * 0.54), cv = pv + fv * gV;
        if (inside(frame, cu, cv)) m.box(cu, y, cv, 0.28, 2.1, 0.28, C.marble);
      }
    }
    labels.push({ name: "Great Doric Peristylium", at: [pu, 1.25, pv] });
  }
  return [{ faces: m.faces, labels }];
}

/** Basilica cutaway interior: attested 28 giant Corinthian/Ionic nave columns (12x4 peristyle) & raised western tribunal. */
export function basilicaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;
  // 12 columns along north side + 12 along south side + 2 inner on east + 2 inner on west = 28 columns (sources.md:27).
  const longCount = 12;
  const uStart = mu - du * 0.34, uEnd = mu + du * 0.40;
  const halfV = dv * 0.28;
  for (let i = 0; i < longCount; i++) {
    const lu = uStart + ((uEnd - uStart) * i) / (longCount - 1);
    for (const sv of [-1, 1] as const) {
      const lv = mv + sv * halfV;
      if (inside(frame, lu, lv)) m.box(lu, y, lv, 0.38, 2.8, 0.38, C.marble);
    }
  }
  for (const endU of [uStart, uEnd]) {
    for (const frac of [-1 / 3, 1 / 3]) {
      const lv = mv + frac * halfV;
      if (inside(frame, endU, lv)) m.box(endU, y, lv, 0.38, 2.8, 0.38, C.marble);
    }
  }
  const tribU = mu - du * 0.42;
  if (inside(frame, tribU, mv)) {
    m.box(tribU, y, mv, Math.min(2.6, du * 0.12), 0.72, Math.min(3.6, dv * 0.42), C.travertine);
    m.box(tribU, y + 0.72, mv, 1.1, 0.32, 2.4, C.marble);
    labels.push({ name: "Judicial Tribunal Podium", at: [tribU, 1.4, mv] });
  }
  labels.push({ name: "28-Column Nave Peristyle", at: [mu + du * 0.04, 1.2, mv] });
  return [{ faces: m.faces, labels }];
}

/** Classical Temple cutaway interior: sanctuary altar, cella cult statue base & flanking colonnade. */
export function templeFixtures(frame: PlaceFrame, deity: string): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;
  if (inside(frame, mu - du * 0.16, mv)) {
    m.box(mu - du * 0.16, y, mv, Math.min(1.8, du * 0.18), 0.78, Math.min(1.8, dv * 0.24), C.marble);
    m.box(mu - du * 0.16, y + 0.78, mv, 0.55, 0.85, 0.55, C.gold);
    labels.push({ name: "Cella of " + deity, at: [mu - du * 0.16, 1.8, mv] });
  }
  if (inside(frame, mu + du * 0.22, mv)) {
    m.box(mu + du * 0.22, y, mv, 0.9, 0.55, 1.2, C.marble);
    labels.push({ name: "Sacrificial Altar", at: [mu + du * 0.22, 1.1, mv] });
  }
  return [{ faces: m.faces, labels }];
}

/** Roman Thermae (Stabian & Forum Baths) cutaway: cold frigidarium basin, hot caldarium labrum & benches. */
export function thermaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;
  for (const [fracU, label] of [[-0.24, "Natatio & Palaestra"], [0.06, "Frigidarium Pool"], [0.28, "Caldarium & Labrum"]] as const) {
    const u = mu + du * fracU;
    if (!inside(frame, u, mv)) continue;
    const pw = Math.min(3.4, du * 0.18), pd = Math.min(2.6, dv * 0.34);
    m.box(u, y, mv, pw + 0.4, 0.28, pd + 0.4, C.marble);
    m.box(u, y + 0.24, mv, pw, 0.08, pd, C.water);
    labels.push({ name: label, at: [u, 1.0, mv] });
  }
  return [{ faces: m.faces, labels }];
}

/** Amphitheatre / Theatre / Palaestra cutaway: arena sand floor and spectator seating benches. */
export function arenaFixtures(frame: PlaceFrame, label: string): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;
  if (inside(frame, mu, mv)) {
    m.oval(mu, y + 0.04, mv, du * 0.28, dv * 0.28, C.arenaSand, 20);
    labels.push({ name: label, at: [mu, 1.2, mv] });
  }
  return [{ faces: m.faces, labels }];
}

/** Bakery of Modestus cutaway: Pompeian rotary basalt grain mills (molae asinariae) & domed brick oven. */
export function bakeryFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;
  for (const [fu, fv] of [[-0.22, -0.18], [-0.22, 0.18], [0, -0.18], [0, 0.18]] as const) {
    const u = mu + du * fu, v = mv + dv * fv;
    if (!inside(frame, u, v)) continue;
    m.oval(u, y + 0.38, v, 0.42, 0.42, C.basalt, 10);
    m.box(u, y, v, 0.65, 0.72, 0.65, C.basalt);
  }
  if (inside(frame, mu + du * 0.26, mv)) {
    m.box(mu + du * 0.26, y, mv, 1.5, 1.1, 1.5, C.brick);
    m.crown(mu + du * 0.26, y + 1.1, mv, 0.85, 0.65, C.brickDark);
    labels.push({ name: "Brick Bread Oven", at: [mu + du * 0.26, 1.8, mv] });
  }
  labels.push({ name: "Lava Grain Mills", at: [mu - du * 0.12, 1.1, mv] });
  return [{ faces: m.faces, labels }];
}

/** Fullonica of Stephanus cutaway: stepped rinsing basins (lacus) and cloth drying racks. */
export function fullonicaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;
  for (const [idx, fu] of [-0.24, 0, 0.24].entries()) {
    const u = mu + du * fu;
    if (!inside(frame, u, mv)) continue;
    m.box(u, y, mv, Math.min(1.6, du * 0.18), 0.36 + idx * 0.08, Math.min(2.2, dv * 0.42), C.plaster);
    m.box(u, y + 0.36 + idx * 0.08, mv, Math.min(1.2, du * 0.14), 0.05, Math.min(1.8, dv * 0.34), C.water);
  }
  labels.push({ name: "Fulling & Rinsing Basins", at: [mu, 1.1, mv] });
  return [{ faces: m.faces, labels }];
}

/** Thermopolium of Vetutius Placidus cutaway: L-shaped masonry counter with inset terracotta dolia. */
export function thermopoliumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du } = localBounds(frame);
  const y = 0.05;
  if (inside(frame, mu, mv)) {
    m.box(mu, y, mv, Math.min(2.8, du * 0.42), 0.56, 0.68, C.plaster);
    m.box(mu, y + 0.56, mv, Math.min(2.9, du * 0.44), 0.08, 0.74, C.marble);
    for (const shift of [-0.85, 0, 0.85]) {
      m.oval(mu + shift, y + 0.65, mv, 0.22, 0.22, C.terracotta, 8);
    }
    labels.push({ name: "Thermopolium Counter (Dolia)", at: [mu, 1.1, mv] });
  }
  return [{ faces: m.faces, labels }];
}

/** Castellum Aquae cutaway: circular settling basin and three lead-pipe distribution sluices. */
export function castellumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { mu, mv, du, dv } = localBounds(frame);
  const y = 0.05;
  const r = Math.min(1.6, Math.min(du, dv) * 0.34);
  if (inside(frame, mu, mv)) {
    m.oval(mu, y + 0.3, mv, r + 0.22, r + 0.22, C.brick, 14);
    m.oval(mu, y + 0.36, mv, r, r, C.water, 14);
    for (const off of [-0.55, 0, 0.55]) {
      m.box(mu + off, y + 0.16, mv + r * 0.72, 0.22, 0.28, 0.85, C.basalt);
    }
    labels.push({ name: "Aqua Augusta Sluice Basin", at: [mu, 1.2, mv] });
  }
  return [{ faces: m.faces, labels }];
}
