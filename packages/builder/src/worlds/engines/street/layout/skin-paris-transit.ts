// Parisian RATP / Guimard Art Nouveau Metro & RER entrance portal and RATP bus stop pole.
// Local +Z faces the street / approaching riders; dimensions in street model metres (scaled by residentScale).
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { PARIS_IDFM_BLUE, PARIS_LIMESTONE, PARIS_RATP_GREEN, PARIS_VERT_WAGON } from "./skin-paris.ts";
import type { StreetDressing } from "./street-dressing.ts";

const STONE_KERB = "#c9bfa8";
const STAIR_WELL = "#181d22";
const STAIR_STEP = "#484e54";
const IRON_ACCENT = "#2f4d43";
const AMBER_GLOBE = "#f8d47c";
const SIGN_BG = "#1b302a";
const SIGN_GOLD = "#f5df9c";
const RER_NAVY = "#1d3a6d";

/**
 * Iconic Parisian Art Nouveau (Guimard / classic RATP) Metro or RER sidewalk entrance:
 * stone kerb surround, descending dark stair well, vert-wagon cast-iron balustrade on three sides,
 * twin glowing amber glass globes and an overhead illuminated METRO / RER sign arch.
 */
export function drawParisMetroEntrance(m: CitySolids, mode: string, dressing?: StreetDressing): void {
  const rer = mode === "train";
  const w = 1.76, d = 0.78, hw = w / 2, hd = d / 2;
  // Stone kerb surround, recessed dark stairwell and descending steps.
  m.box(0, -0.02, 0, w + 0.14, 0.08, d + 0.12, STONE_KERB);
  m.ground(0, 0, w - 0.14, d - 0.14, 0.024, STAIR_WELL);
  m.box(-hw + 0.42, 0.012, 0, 0.34, 0.022, d - 0.22, STAIR_STEP);
  m.box(-hw + 0.92, 0.002, 0, 0.34, 0.022, d - 0.22, STAIR_STEP);
  // Vert-wagon cast-iron Art Nouveau balustrade along back (-Z) and both ends (-X, +X).
  const railH = 0.68;
  m.box(0, 0.06, -hd + 0.03, w, 0.06, 0.05, PARIS_VERT_WAGON);
  m.box(0, railH, -hd + 0.03, w + 0.04, 0.055, 0.06, IRON_ACCENT);
  m.box(0, 0.10, -hd + 0.03, 0.045, railH - 0.10, 0.045, PARIS_VERT_WAGON);
  for (const sx of [-hw + 0.03, hw - 0.03]) {
    m.box(sx, 0.06, 0, 0.05, 0.06, d, PARIS_VERT_WAGON);
    m.box(sx, railH, 0, 0.06, 0.055, d + 0.04, IRON_ACCENT);
    m.box(sx, 0.10, hd - 0.04, 0.05, railH - 0.08, 0.05, PARIS_VERT_WAGON);
  }
  // Twin tall cast-iron entrance standards flanking the arch with glowing amber globes.
  const archH = 1.88;
  for (const side of [-1, 1]) {
    const px = side * (hw - 0.06), pz = -hd + 0.04;
    m.box(px, 0.06, pz, 0.08, archH - 0.06, 0.08, PARIS_VERT_WAGON);
    m.box(px, archH - 0.08, pz + 0.18, 0.17, 0.19, 0.17, illuminated(AMBER_GLOBE));
  }
  // Overhead illuminated sign fascia (vert-wagon + gold M for Metro, navy + IDFM blue RER for RER).
  const panelColor = rer ? RER_NAVY : SIGN_BG;
  const trimColor = rer ? PARIS_IDFM_BLUE : PARIS_RATP_GREEN;
  const label = rer ? "RER" : "M";
  m.box(0, archH - 0.16, -hd + 0.04, w - 0.04, 0.34, 0.08, PARIS_VERT_WAGON);
  m.box(0, archH - 0.13, -hd + 0.04, w - 0.18, 0.26, 0.095, panelColor);
  m.box(0, archH + 0.17, -hd + 0.04, w + 0.06, 0.055, 0.11, trimColor);
  if (dressing) {
    dressing.boardName(m, label, {
      y: archH - 0.07, z: -hd + 0.094,
      width: w * (rer ? 0.56 : 0.30), height: 0.17, depth: 0, reverse: false,
      face: illuminated(rer ? "#ffffff" : SIGN_GOLD),
    });
  }
}

/** Parisian RATP / IDFM bus stop pole: dark vert-wagon mast, jade-green and sky-blue route flag, timetable case. */
export function drawParisBusPole(m: CitySolids, px: number, pz: number): void {
  m.box(px, -0.02, pz, 0.20, 0.05, 0.20, PARIS_LIMESTONE);
  m.box(px, 0, pz, 0.05, 1.80, 0.05, PARIS_VERT_WAGON);
  // Top RATP jade-green + IDFM sky-blue route flag.
  m.box(px, 1.46, pz, 0.34, 0.30, 0.05, PARIS_RATP_GREEN);
  m.box(px, 1.66, pz, 0.34, 0.10, 0.055, PARIS_IDFM_BLUE);
  for (const side of [-1, 1]) {
    m.box(px, 1.50, pz + side * 0.028, 0.26, 0.12, 0.01, illuminated("#eef4f2"));
  }
  // Timetable and route map case mid-pole.
  m.box(px, 0.80, pz, 0.22, 0.32, 0.044, PARIS_VERT_WAGON);
  for (const side of [-1, 1]) m.box(px, 0.83, pz + side * 0.025, 0.16, 0.22, 0.008, "#eef0f2");
}
