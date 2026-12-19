// Generic multi-storey Roman apartment block (insula) kit (layout layer: pure CitySolids, no city names).
// Models Packer (1968) / Insula dell'Ara Coeli & Ostia proportions: ground-floor barrel-vaulted brick tabernae
// behind grooved travertine thresholds with wooden pergula mezzanines, 2nd-floor piano nobile cenacula with
// wide windows and dining/living suites, floors 3-5 subdivided rental flats off corridors, corbelled maeniana
// balconies, and flat solarium terraces or terracotta tiled roofs.
import {
  ancientPaint, citySolids, illuminated, inFootprint, type CitySolids, type FloorFixtures, type Material, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { subRect, type AncientLook } from "./ancient-building-kit.ts";
import { jar, salesBench, shopThreshold } from "./ancient-shop-kit.ts";
import { band, edgesOf, landmarkBaseY, landmarkFrame, opening, prism, retainingPlinth, walls } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / M;

export interface AncientInsulaOptions {
  /** Number of storeys (4 or 5 typical in AD 320 Rome). */
  storeys?: number;
  /** Flat cocciopesto drying terrace (solarium) vs low-pitched terracotta tegulae roof. */
  flatRoof?: boolean;
  /** Add open ground-floor portico arcade with street-visible taberna counters & wares. */
  portico?: boolean;
  /** Include interior courtyard cistern / lightwell when building has an inner ring. */
  courtyard?: boolean;
  /** Wall finish colour override (e.g. opus latericium brick vs warm ochre stucco). */
  brickTone?: Material;
  /** Plaster / dado tone. */
  dadoTone?: Material;
  /** Opt-in leaner upper-floor window recesses to keep vertex cost bounded on newer districts (default false). */
  leanUpper?: boolean;
}

/** Draws a multi-storey Roman insula with open ground-floor tabernae, pergula windows, maeniana & upper cenacula. */
export function drawAncientInsula(
  m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook, opts: AncientInsulaOptions = {},
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const storeys = Math.max(3, Math.min(6, opts.storeys ?? 5));
  const brick = opts.brickTone ?? ancientPaint("latericium", look.brick);
  const dado = opts.dadoTone ?? ancientPaint("plaster", "#b45a3d");
  const trav = ancientPaint("limestone", look.trim);
  const plaster = ancientPaint("plaster", look.wall);
  const timber = ancientPaint("timber", look.timber);
  const shutter = ancientPaint("timber", look.shutter);
  const roofMat = ancientPaint("terracotta", look.roof);
  const coccio = ancientPaint("cocciopesto", "#ba876f");

  const groundH = m2u(4.5), floor2H = m2u(3.3), upperH = m2u(2.7);
  const totalH = groundH + floor2H + Math.max(0, storeys - 2) * upperH;
  const eave = y0 + totalH;
  const gTop = y0 + groundH, f2Top = gTop + floor2H;

  retainingPlinth(m, map, outer, y0, look.stone);

  // Ground floor recessed open tabernae behind brick piers & travertine portico thresholds (visible from street!).
  const inset = opts.portico ? m2u(2.0) : m2u(1.2);
  const coreRing = subRect(f, -f.halfU + inset, f.halfU - inset, -f.halfV + inset, f.halfV - inset);
  prism(m, outer, y0, y0 + m2u(0.18), trav, coccio);
  walls(m, coreRing, y0 + m2u(0.18), gTop, plaster);

  // Ground floor perimeter brick piers, grooved travertine thresholds, wooden folding shutters & street-open counters.
  const edges = edgesOf(outer);
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei]!;
    const yaw = Math.atan2(e.u[1], e.u[0]);
    const bays = Math.max(2, Math.round(e.length / m2u(opts.leanUpper ? 5.0 : 4.0)));
    const bayLen = e.length / bays;
    for (let i = 0; i <= bays; i++) {
      const t = (i * e.length) / bays;
      const px = e.a[0] + e.u[0] * t - e.n[0] * m2u(0.35);
      const pz = e.a[1] + e.u[1] * t - e.n[1] * m2u(0.35);
      if (opts.leanUpper) {
        m.box(px, y0 + m2u(0.18), pz, m2u(0.72), groundH - m2u(0.18), m2u(0.74), brick, yaw);
      } else {
        m.box(px, y0 + m2u(0.18), pz, m2u(0.75), m2u(0.65), m2u(0.78), trav, yaw);
        m.box(px, y0 + m2u(0.83), pz, m2u(0.66), groundH - m2u(0.83), m2u(0.68), brick, yaw);
      }
    }
    // Flat brick relieving lintel & pergula mezzanine band above ground tabernae.
    band(m, e, gTop - m2u(1.35), m2u(1.35), m2u(0.72), brick);
    band(m, e, gTop - m2u(0.24), m2u(0.28), m2u(0.86), trav);

    for (let i = 0; i < bays; i++) {
      const mid = ((i + 0.5) * e.length) / bays;
      const sx = e.a[0] + e.u[0] * mid - e.n[0] * m2u(0.55);
      const sz = e.a[1] + e.u[1] * mid - e.n[1] * m2u(0.55);
      // Square pergula (mezzanine sleeping loft) window above each taberna bay.
      const pgW = Math.min(m2u(1.4), bayLen * 0.45);
      const pgGlass = i % 2 === 0 ? illuminated(look.dark) : look.dark;
      if (opts.leanUpper) {
        m.box(e.a[0] + e.u[0] * mid + e.n[0] * m2u(0.08), gTop - m2u(1.05), e.a[1] + e.u[1] * mid + e.n[1] * m2u(0.08),
          pgW, m2u(0.75), m2u(0.1), pgGlass, yaw);
      } else {
        opening(m, e, {
          at: mid, y: gTop - m2u(1.05), width: pgW, height: m2u(0.75),
          head: "square", glass: pgGlass, frame: trav,
        });
      }
      // Inside every open front taberna: travertine threshold, masonry shop counter or stacked wine amphorae & warm lamp!
      if (ei % 2 === 0 || bays >= 3) {
        const cx = e.a[0] + e.u[0] * mid - e.n[0] * m2u(0.95);
        const cz = e.a[1] + e.u[1] * mid - e.n[1] * m2u(0.95);
        // Marble-topped popina/taberna counter visible from the street.
        m.box(cx, y0 + m2u(0.18), cz, Math.min(m2u(2.1), bayLen * 0.56), m2u(0.88), m2u(0.64), dado, yaw);
        m.box(cx, y0 + m2u(1.06), cz, Math.min(m2u(2.16), bayLen * 0.58), m2u(0.08), m2u(0.7), look.marble, yaw);
        // Hanging terracotta oil lamp glowing softly inside shop at night.
        m.box(sx, y0 + m2u(2.45), sz, m2u(0.18), m2u(0.18), m2u(0.18), illuminated("#ffba5a"), yaw);
        // Timber lintel beam & side shutter planks.
        m.box(sx + e.n[0] * m2u(0.28), y0 + m2u(3.05), sz + e.n[1] * m2u(0.28), bayLen - m2u(0.72), m2u(0.2), m2u(0.32), timber, yaw);
      }
    }
  }

  // Upper floors (2nd-floor piano nobile + 3rd to Nth floor cenacula) in opus latericium with travertine marcapiano bands.
  walls(m, outer, gTop, eave, brick);
  for (let ei = 0; ei < edges.length; ei++) {
    const e = edges[ei]!;
    const yaw = Math.atan2(e.u[1], e.u[0]);
    const bays = Math.max(2, Math.round(e.length / m2u(opts.leanUpper ? 4.6 : 3.4)));
    const bayLen = e.length / bays;

    // Projecting timber & brick maenianum balcony on travertine corbels along main facades at 2nd and 3rd floor.
    if (e.length >= m2u(10)) {
      for (const balY of [gTop + m2u(0.04), ...(storeys >= 4 ? [f2Top + m2u(0.04)] : [])]) {
        const bw = e.length * 0.78, depth = m2u(0.95);
        const mx = (e.a[0] + e.b[0]) * 0.5 + e.n[0] * (depth * 0.5);
        const mz = (e.a[1] + e.b[1]) * 0.5 + e.n[1] * (depth * 0.5);
        m.box(mx, balY, mz, bw, m2u(0.2), depth, timber, yaw);
        const rx = (e.a[0] + e.b[0]) * 0.5 + e.n[0] * (depth - m2u(0.08));
        const rz = (e.a[1] + e.b[1]) * 0.5 + e.n[1] * (depth - m2u(0.08));
        m.box(rx, balY + m2u(0.88), rz, bw, m2u(0.14), m2u(0.12), shutter, yaw);
        const corbels = Math.max(3, Math.round(bw / m2u(opts.leanUpper ? 3.8 : 2.2)) + 1);
        for (let c = 0; c < corbels; c++) {
          const offset = -bw * 0.45 + (c / (corbels - 1)) * bw * 0.9;
          m.box(mx + e.u[0] * offset, balY - m2u(0.32), mz + e.u[1] * offset, m2u(0.2), m2u(0.32), depth * 0.85, trav, yaw);
          m.box(rx + e.u[0] * offset, balY + m2u(0.2), rz + e.u[1] * offset, m2u(0.12), m2u(0.7), m2u(0.12), timber, yaw);
        }
      }
    }

    // Stringcourses & window tiers per floor (large arched/rectangular piano nobile windows; smaller shuttered upper flats).
    for (let fl = 1; fl < storeys; fl++) {
      const fy = fl === 1 ? gTop : f2Top + (fl - 2) * upperH;
      const fh = fl === 1 ? floor2H : upperH;
      band(m, e, fy + fh - m2u(0.18), m2u(0.2), m2u(0.16), trav);
      for (let i = 0; i < bays; i++) {
        const at = ((i + 0.5) * e.length) / bays;
        const lit = ((ei * 7 + fl * 5 + i * 3) % 5) < 2;
        const ww = Math.min(m2u(fl === 1 ? 1.55 : 1.15), bayLen * (fl === 1 ? 0.52 : 0.4));
        const wh = fh * (fl === 1 ? 0.58 : 0.48);
        const wy = fy + fh * (fl === 1 ? 0.24 : 0.3);
        const glass = lit ? illuminated(look.dark) : look.dark;
        if (opts.leanUpper) {
          const wx = e.a[0] + e.u[0] * at + e.n[0] * m2u(0.08);
          const wz = e.a[1] + e.u[1] * at + e.n[1] * m2u(0.08);
          if (fl === 1) m.box(wx, wy, wz, ww + m2u(0.18), wh + m2u(0.16), m2u(0.12), trav, yaw);
          m.box(wx + e.n[0] * m2u(0.05), wy + m2u(0.08), wz + e.n[1] * m2u(0.05), ww, wh, m2u(0.08), glass, yaw);
        } else {
          opening(m, e, {
            at, y: wy, width: ww, height: wh,
            head: fl === 1 ? "round" : "square",
            glass, frame: fl === 1 ? trav : timber, arcSteps: 4,
          });
        }
      }
    }
    band(m, e, eave - m2u(0.36), m2u(0.36), m2u(0.28), trav);
  }

  // Roof: cocciopesto solarium drying terrace with brick parapet, or low-pitched terracotta tegulae roof.
  if (opts.flatRoof) {
    prism(m, outer, eave, eave + m2u(0.25), trav, coccio);
    for (const e of edges) band(m, e, eave + m2u(0.25), m2u(0.85), m2u(0.32), brick);
    // Drying rail & pergola frame on top terrace.
    const [tx, tz] = f.at(0, 0);
    m.box(tx, eave + m2u(0.25), tz, f.halfU * 1.1, m2u(2.1), m2u(0.14), timber, f.yaw);
    return eave + m2u(2.4);
  }
  const rise = Math.min(m2u(2.6), f.halfV * 0.24);
  const [rx, rz] = f.at(0, 0);
  const eaveRing = subRect(f, -f.halfU * 1.03, f.halfU * 1.03, -f.halfV * 1.03, f.halfV * 1.03);
  prism(m, eaveRing, eave, eave + m2u(0.18), timber, roofMat);
  for (const side of [-1, 1] as const) {
    const p0 = f.at(-f.halfU * 1.03, side * f.halfV * 1.03);
    const p1 = f.at(f.halfU * 1.03, side * f.halfV * 1.03);
    const r0 = f.at(-f.halfU * 1.03, 0), r1 = f.at(f.halfU * 1.03, 0);
    m.face([[p0[0], eave + m2u(0.18), p0[1]], [p1[0], eave + m2u(0.18), p1[1]],
      [r1[0], eave + rise, r1[1]], [r0[0], eave + rise, r0[1]]], roofMat, side > 0 ? 0.96 : 0.84);
  }
  m.box(rx, eave + rise - m2u(0.05), rz, f.halfU * 2.06, m2u(0.22), m2u(0.32), look.roofRib, f.yaw);
  return eave + rise + m2u(0.25);
}

const FLOOR = 0.136;
type Rings = readonly (readonly Point2[])[];
function fits(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], rings));
}

/** Multi-storey insula cutaway fixtures: floor 0 tabernae + stairs, floor 1 piano nobile triclinium/armarium/lararium,
 *  upper floors subdivided working-class cenacula with beds, stools, braziers, strongboxes & corridor. */
export function insulaInteriorFixtures(frame: PlaceFrame, look: AncientLook, storeys = 4): FloorFixtures[] {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(2.0, x1 - x0 - 0.8), spanZ = Math.max(1.4, z1 - z0);
  const coccio = ancientPaint("cocciopesto", "#ba876f");
  const mosaic = ancientPaint("tesserae", "#dcd3c0");
  const timber = ancientPaint("timber", look.timber);
  const marble = ancientPaint("whiteMarble", look.marble);
  const red = ancientPaint("plaster", "#9e3824");
  const linen = "#efe4c8";
  const out: FloorFixtures[] = [];

  for (let fl = 0; fl < storeys; fl++) {
    const m = citySolids();
    // Floor surface per storey: cocciopesto ground, geometric mosaic piano nobile, timber planks upper cenacula.
    const floorMat = fl === 0 ? coccio : fl === 1 ? mosaic : timber;
    if (fits(frame.rings, cx, cz, spanX, spanZ)) m.ground(cx, cz, spanX, spanZ, FLOOR, floorMat);

    // Brick stairwell on the west end across all floors.
    const stairX = x0 + 0.55;
    if (fits(frame.rings, stairX, cz, 0.9, 1.3)) {
      for (let s = 0; s < 5; s++) {
        m.box(stairX - 0.32 + s * 0.16, FLOOR, cz, 0.16, 0.16 * (s + 1), 1.05, fl === 0 ? look.stone : timber);
      }
    }

    if (fl === 0) {
      // Ground-floor vaulted tabernae: popina counter with inset dolia, timber shelving & wine amphorae.
      if (fits(frame.rings, cx + 0.35, cz - 0.2, 1.9, 1.2)) {
        const sub = citySolids();
        salesBench(sub, 0, 0, 4, false, true);
        shopThreshold(sub, 0, -0.7, 2.2, 0);
        jar(sub, -1.1, 0, 0.4, 0.18, "#b7653d");
        jar(sub, 1.05, 0, 0.5, 0.16, "#965f35");
        for (const face of sub.faces) {
          m.faces.push({
            ...face,
            points: face.points.map(([px = 0, py = 0, pz = 0]) => [cx + 0.35 + px / M, FLOOR + py / M, cz - 0.2 + pz / M]),
          });
        }
      }
      if (fits(frame.rings, cx - 0.8, cz + 0.45, 0.6, 0.6)) {
        m.box(cx - 0.8, FLOOR, cz + 0.45, 0.5, 0.62, 0.42, look.stone);
        m.box(cx - 0.8, FLOOR + 0.62, cz + 0.45, 0.22, 0.1, 0.22, illuminated("#ffae48"));
      }
      out.push({
        faces: m.faces,
        labels: [
          { name: "Ground Taberna & Popina", at: [cx + 0.35, 1.0, cz] },
          { name: "Travertine Street Stair", at: [stairX, 0.9, cz] },
        ],
      });
    } else if (fl === 1) {
      // 2nd floor piano nobile: sunlit medianum, three-couch triclinium around round mensa delphica, armarium, candelabrum, lararium.
      if (fits(frame.rings, cx + 0.25, cz, 1.8, 1.5)) {
        m.box(cx + 0.25, FLOOR, cz, 0.48, 0.32, 0.48, marble);
        for (const [dx, dz, w, d] of [[0, -0.58, 1.1, 0.36], [-0.66, 0.04, 0.36, 0.96], [0.66, 0.04, 0.36, 0.96]] as const) {
          m.box(cx + 0.25 + dx, FLOOR, cz + dz, w, 0.24, d, timber);
          m.box(cx + 0.25 + dx, FLOOR + 0.24, cz + dz, w - 0.04, 0.1, d - 0.04, red);
        }
      }
      if (fits(frame.rings, cx - 0.95, cz - 0.35, 0.6, 0.45)) {
        // Panelled wooden clothes cupboard (armarium) & bronze candelabrum lampstand.
        m.box(cx - 0.95, FLOOR, cz - 0.35, 0.56, 0.82, 0.34, timber);
        m.box(cx - 0.45, FLOOR, cz - 0.35, 0.12, 0.68, 0.12, look.gold);
        m.box(cx - 0.45, FLOOR + 0.68, cz - 0.35, 0.14, 0.12, 0.14, illuminated("#ffbe5c"));
      }
      out.push({
        faces: m.faces,
        labels: [
          { name: "Piano Nobile Triclinium", at: [cx + 0.25, 0.9, cz] },
          { name: "Armarium & Candelabrum", at: [cx - 0.95, 1.0, cz - 0.35] },
        ],
      });
    } else {
      // Upper floors 3-5 (cenacula / meritoria): subdivided rental flats with plank beds, arca strongbox, stool & foculus brazier.
      if (fits(frame.rings, cx + 0.3, cz - 0.35, 1.1, 0.65)) {
        m.box(cx + 0.3, FLOOR, cz - 0.35, 0.85, 0.22, 0.46, timber);
        m.box(cx + 0.3, FLOOR + 0.22, cz - 0.35, 0.82, 0.08, 0.44, linen);
      }
      if (fits(frame.rings, cx - 0.3, cz + 0.35, 1.1, 0.65)) {
        m.box(cx - 0.3, FLOOR, cz + 0.35, 0.62, 0.32, 0.4, timber);
        m.box(cx + 0.28, FLOOR, cz + 0.35, 0.28, 0.24, 0.28, look.stone);
        m.box(cx + 0.28, FLOOR + 0.24, cz + 0.35, 0.16, 0.08, 0.16, illuminated("#ff9b42"));
      }
      out.push({
        faces: m.faces,
        labels: [{ name: `Floor ${fl + 1} Cenaculum Flats`, at: [cx, 0.9, cz] }],
      });
    }
  }
  return out;
}
