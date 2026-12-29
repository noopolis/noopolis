// The main clubhouse of Trump National Doral Miami (OpenStreetMap way 109228391), modelled from USGS NAIP aerial
// orthophotos and resort photography (2024-2026): two-storey cream limestone Italianate colonnade, balustraded upper
// verandas, flanking pale sandy-terracotta barrel-tile wings, southeast oval pavilion, circular Crystal Ballroom drum
// with fluted Corinthian pilasters, floor-to-ceiling illuminated French doors, flat balustraded roof with classical
// parapet statues, G20 flags along the curved terrace, grand red-carpeted family-photo staircase, quatrefoil fountain
// terrace with red flowerbeds, yellow-and-white striped patio umbrellas, giant US flagpole, clock pillar, and kiosk.
import { illuminated, inFootprint, type CitySolids } from "../../../shared/layout/index.ts";
import { band, cap, edgesOf, facing, hipRoof, landmarkBaseY, lathe, onEdge, opening, polygon, walls, type Edge } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { DORAL_RESORT_LOOK as LOOK } from "./doral-venue-resort.ts";

const m2u = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;
const TERRACE = "#e5dccb", HEDGE = "#2f5f2b", FLOWER_RED = "#c8242e", FLOWER_PINK = "#d84a76";
const UMBRELLA_GOLD = "#f0be2e", UMBRELLA_WHITE = "#f8f4ea", BRONZE = "#2d2a26";

/** Verified heights of the main clubhouse over its base, in scene units (1 unit = 2.4 m). */
export const DORAL_CLUBHOUSE_HEIGHTS = {
  arcade: m2u(4.5),
  eave: m2u(9.4),
  parapet: m2u(10.5),
  drum: m2u(5.8),
} as const;

// Multi-colour G20 summit flag triads arrayed along the Crystal Ballroom curved terrace (family photo backdrop).
const TERRACE_FLAGS: readonly (readonly [string, string, string])[] = [
  ["#3c3b6e", "#ffffff", "#b22234"], ["#de2910", "#ffde00", "#de2910"], ["#012169", "#ffffff", "#c8102e"],
  ["#009246", "#ffffff", "#ce2b37"], ["#0055a4", "#ffffff", "#ef4135"], ["#141414", "#dd0000", "#ffce00"],
  ["#ffffff", "#bc002d", "#ffffff"], ["#ffffff", "#003478", "#c60c30"], ["#ff9933", "#ffffff", "#138808"],
  ["#009c3b", "#ffdf00", "#002776"], ["#006847", "#ffffff", "#ce1126"], ["#d52b1e", "#ffffff", "#d52b1e"],
  ["#012169", "#ffffff", "#e4002b"], ["#ce1126", "#ffffff", "#ce1126"], ["#e30a17", "#ffffff", "#e30a17"],
  ["#006c35", "#ffffff", "#006c35"], ["#75aadb", "#ffffff", "#75aadb"], ["#ffffff", "#0039a6", "#d52b1e"],
  ["#003399", "#ffcc00", "#003399"], ["#078930", "#fcdd09", "#078930"], ["#0052b4", "#ffffff", "#d80027"],
  ["#d80027", "#ffda44", "#d80027"], ["#00732f", "#ffffff", "#141414"], ["#009900", "#ffffff", "#cc0000"],
];

function balustrade(m: CitySolids, e: Edge, y: number, out: number, height = 1.0): void {
  const h = m2u(height), rail = m2u(0.14), yaw = Math.atan2(e.u[1], e.u[0]);
  band(m, e, y, rail, out, LOOK.trim);
  band(m, e, y + h - rail, rail, out, LOOK.trim);
  const step = m2u(0.6);
  for (let t = step / 2; t < e.length; t += step) {
    const [x, z] = onEdge(e, t, out * 0.5);
    m.box(x, y + rail, z, m2u(0.11), h - rail * 2, m2u(0.11), LOOK.limestone, yaw);
  }
}

function ringBalustrade(m: CitySolids, x: number, z: number, r: number, y: number, statues = false): void {
  const sides = Math.max(24, Math.round((TAU * r) / m2u(2.1)));
  const ring = polygon(x, z, r, sides);
  for (const e of edgesOf([...ring].reverse())) balustrade(m, e, y, m2u(0.28), 1.05);
  if (statues) {
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16;
      const sx = x + Math.cos(a) * (r + m2u(0.1)), sz = z + Math.sin(a) * (r + m2u(0.1));
      m.box(sx, y + m2u(1.0), sz, m2u(0.45), m2u(0.35), m2u(0.45), LOOK.trim, a);
      lathe(m, sx, sz, [[m2u(0.18), y + m2u(1.35)], [m2u(0.24), y + m2u(2.1)], [m2u(0.14), y + m2u(2.6)], [0, y + m2u(2.85)]], 6, LOOK.stucco);
    }
  }
}

function fitRadius(rings: MapBuilding["rings"], x: number, z: number, r: number): number {
  for (let k = r; k > m2u(4); k -= m2u(0.5)) {
    if (polygon(x, z, k, 24).every((p) => inFootprint(p, rings))) return k;
  }
  return m2u(4);
}

function patioUmbrella(m: CitySolids, x: number, z: number, y0: number): void {
  m.box(x, y0, z, m2u(0.08), m2u(2.5), m2u(0.08), BRONZE);
  m.oval(x, y0 + m2u(0.75), z, m2u(0.65), m2u(0.65), LOOK.trim, 10);
  // Striped yellow-and-white octagonal resort umbrella canopy (matching aerial clubhouse photo).
  const r = m2u(1.55), top = y0 + m2u(2.65), rim = y0 + m2u(2.15);
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8, b = ((i + 1) * TAU) / 8;
    const col = i % 2 === 0 ? UMBRELLA_GOLD : UMBRELLA_WHITE;
    m.face([
      [x, top, z],
      [x + Math.cos(a) * r, rim, z + Math.sin(a) * r],
      [x + Math.cos(b) * r, rim, z + Math.sin(b) * r],
    ], col, 0.96);
  }
}

/** Draws the golf-course terrace, quatrefoil fountain, red-carpet family-photo staircase, US flag, clock, and kiosk. */
function drawClubhouseGolfTerrace(m: CitySolids, y0: number, tx: number, tz: number): void {
  const yaw = -0.68; // Northwest-facing golf course elevation axis
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pt = (u: number, v: number): [number, number] => [tx + c * u - s * v, tz + s * u + c * v];

  // Travertine stone terrace deck cleanly elevated above ground grass (top at y0 + 0.40m, below all terrace fixtures).
  m.box(tx, y0 + m2u(0.06), tz, m2u(34), m2u(0.34), m2u(22), TERRACE, yaw);
  const [hx, hz] = pt(0, -m2u(10.8));
  m.box(hx, y0 + m2u(0.41), hz, m2u(33), m2u(0.95), m2u(1.1), HEDGE, yaw);

  // Grand crimson red-carpeted G20 Family Photo staircase descending from the clubhouse colonnade toward the terrace.
  const [stX, stZ] = pt(m2u(0.5), m2u(6.2));
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const stepY = y0 + m2u(0.42 + i * 0.24);
    const [sx, sz] = pt(m2u(0.5), m2u(4.0 + i * 0.65));
    m.box(sx, stepY, sz, m2u(11.0), m2u(0.24), m2u(0.8), LOOK.trim, yaw);
    m.box(sx, stepY + m2u(0.25), sz, m2u(9.6), m2u(0.03), m2u(0.75), LOOK.carpetRed, yaw);
  }
  // Red carpet apron + freestanding G20 MIAMI 2026 sculptural emblem at the foot of the stairs.
  const [apX, apZ] = pt(m2u(0.5), m2u(1.8));
  m.box(apX, y0 + m2u(0.44), apZ, m2u(11.6), m2u(0.04), m2u(4.4), LOOK.carpetRed, yaw);
  const [sgX, sgZ] = pt(-m2u(2.0), m2u(0.8));
  m.box(sgX, y0 + m2u(0.48), sgZ, m2u(2.4), m2u(0.45), m2u(0.48), "#1c2434", yaw);
  m.box(sgX, y0 + m2u(0.93), sgZ, m2u(2.1), m2u(0.95), m2u(0.18), "#d86428", yaw);
  // Wrought-iron scrollwork stair railings with brass finials on both sides.
  for (const side of [-1, 1]) {
    const [rx, rz] = pt(m2u(0.5) + side * m2u(5.4), m2u(5.8));
    m.box(rx, y0 + m2u(0.44), rz, m2u(0.18), m2u(1.35), m2u(4.4), LOOK.iron, yaw);
    m.box(stX + c * side * m2u(5.4), y0 + m2u(0.44), stZ + s * side * m2u(5.4), m2u(0.38), m2u(1.55), m2u(0.38), LOOK.limestone, yaw);
  }

  // Quatrefoil turquoise garden fountain framed by vibrant red/pink flowerbeds and clipped hedges.
  const [fx, fz] = pt(0, -m2u(4.4));
  m.oval(fx, y0 + m2u(0.45), fz, m2u(7.6), m2u(5.2), HEDGE, 24);
  m.oval(fx, y0 + m2u(0.56), fz, m2u(6.8), m2u(4.4), FLOWER_RED, 24);
  m.oval(fx, y0 + m2u(0.62), fz, m2u(5.7), m2u(3.5), FLOWER_PINK, 20);
  m.oval(fx, y0 + m2u(0.68), fz, m2u(4.7), m2u(2.8), LOOK.trim, 20);
  m.oval(fx, y0 + m2u(0.74), fz, m2u(4.2), m2u(2.35), LOOK.pool, 20);
  lathe(m, fx, fz, [
    [m2u(0.9), y0 + m2u(0.75)], [m2u(0.42), y0 + m2u(1.6)], [m2u(1.25), y0 + m2u(1.95)],
    [m2u(0.35), y0 + m2u(2.7)], [m2u(0.8), y0 + m2u(3.0)], [m2u(0.22), y0 + m2u(3.6)], [0, y0 + m2u(3.9)],
  ], 12, LOOK.limestone);

  // Yellow-and-white striped patio umbrellas on both flanking travertine terraces.
  for (const [u, v] of [
    [-11.5, -2.5], [-13.5, 1.5], [-10.0, 2.5], [-14.0, -5.5],
    [11.5, -2.5], [13.5, 1.5], [10.0, 2.5], [14.0, -5.5],
  ] as const) {
    const [ux, uz] = pt(m2u(u), m2u(v));
    patioUmbrella(m, ux, uz, y0 + m2u(0.44));
  }

  // Tall white US flagpole on the golf-course terrace edge (visible in all terrace/aerial photos).
  const [usX, usZ] = pt(m2u(14.0), -m2u(14.5));
  m.box(usX, y0, usZ, m2u(0.9), m2u(0.6), m2u(0.9), LOOK.trim);
  lathe(m, usX, usZ, [[m2u(0.18), y0 + m2u(0.6)], [m2u(0.08), y0 + m2u(21.0)], [0, y0 + m2u(21.4)]], 8, "#f5f4f0");
  // Flying US flag (blue canton + red/white stripes).
  const fy = y0 + m2u(17.8);
  for (let i = 0; i < 5; i++) {
    m.box(usX + m2u(2.1), fy + m2u(i * 0.56), usZ, m2u(4.2), m2u(0.56), m2u(0.08), i % 2 === 0 ? "#b22234" : "#f7f6f2");
  }
  m.box(usX + m2u(0.9), fy + m2u(1.4), usZ + m2u(0.02), m2u(1.8), m2u(1.4), m2u(0.1), "#263a68");

  // Dark bronze resort clock pillar and octagonal terracotta starter kiosk on the cart plaza.
  const [ckX, ckZ] = pt(-m2u(15.5), -m2u(13.5));
  m.box(ckX, y0, ckZ, m2u(0.85), m2u(1.6), m2u(0.85), BRONZE);
  m.box(ckX, y0 + m2u(1.6), ckZ, m2u(0.32), m2u(3.2), m2u(0.32), BRONZE);
  m.oval(ckX, y0 + m2u(5.1), ckZ, m2u(0.7), m2u(0.7), BRONZE, 12);
  m.box(ckX, y0 + m2u(4.7), ckZ, m2u(1.1), m2u(1.1), m2u(0.35), illuminated("#f7f4e8", true), yaw);

  const [ksX, ksZ] = pt(-m2u(18.5), -m2u(5.0));
  const ksRing = polygon(ksX, ksZ, m2u(2.6), 8);
  walls(m, ksRing, y0, y0 + m2u(1.1), LOOK.limestone);
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    m.box(ksX + Math.cos(a) * m2u(2.3), y0 + m2u(1.1), ksZ + Math.sin(a) * m2u(2.3), m2u(0.24), m2u(1.7), m2u(0.24), LOOK.trim, a);
  }
  hipRoof(m, polygon(ksX, ksZ, m2u(3.2), 8), y0 + m2u(2.8), m2u(1.5), LOOK.terracotta);
}

/** Draws the Trump National Doral Main Clubhouse with its Crystal Ballroom drum, colonnade, flags, and terrace. */
export function drawDoralMainClubhouse(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const H = DORAL_CLUBHOUSE_HEIGHTS;
  const arcade = y0 + H.arcade, eave = y0 + H.eave, roof = y0 + H.parapet;

  // Main Italianate pale limestone palazzo walls and flat concrete/travertine roof deck.
  walls(m, outer, y0, arcade, LOOK.limestone);
  walls(m, outer, arcade, roof, LOOK.stucco);
  cap(m, outer, roof - m2u(0.08), LOOK.roofDeck, 0.92);

  const edges = edgesOf(outer, m2u(3.2));
  for (const [idx, e] of edges.entries()) {
    band(m, e, y0, m2u(0.65), m2u(0.2), LOOK.base);
    band(m, e, arcade - m2u(0.24), m2u(0.34), m2u(0.62), LOOK.trim);
    band(m, e, eave - m2u(0.2), m2u(0.45), m2u(0.68), LOOK.trim);
    balustrade(m, e, roof, m2u(0.28), 1.0);

    const bays = Math.max(1, Math.round(e.length / m2u(4.5))), step = e.length / bays;
    const yaw = Math.atan2(e.u[1], e.u[0]);
    for (let i = 0; i <= bays; i++) {
      // Fluted classical limestone pilasters and ground-floor colonnade piers.
      const [px, pz] = onEdge(e, i * step, m2u(0.45));
      m.box(px, y0, pz, m2u(0.62), H.arcade, m2u(0.62), LOOK.trim, yaw);
      m.box(px, arcade, pz, m2u(0.48), H.eave - H.arcade, m2u(0.48), LOOK.trim, yaw);
    }
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * step;
      // Ground-floor classical colonnade French doors onto the veranda.
      opening(m, e, {
        at, y: y0 + m2u(0.3), width: Math.min(step * 0.68, m2u(3.1)), height: m2u(3.7), head: "square",
        glass: illuminated(LOOK.glass, true), frame: LOOK.trim, mullions: 2, transoms: 1,
      });
      // Upper-storey floor-to-ceiling terrace doors behind continuous white balustrades.
      opening(m, e, {
        at, y: arcade + m2u(0.35), width: Math.min(step * 0.62, m2u(2.7)), height: m2u(3.7), head: "square",
        glass: illuminated(LOOK.glass, (i + idx) % 2 === 0), frame: LOOK.trim, mullions: 2, transoms: 1,
      });
      const [bx, bz] = onEdge(e, at, m2u(0.55));
      m.box(bx, arcade + m2u(0.1), bz, step * 0.96, m2u(0.2), m2u(1.05), LOOK.trim, yaw);
      m.box(bx, arcade + m2u(0.3), bz, step * 0.92, m2u(0.85), m2u(0.1), LOOK.limestone, yaw);
    }

    // Flanking pale sandy-terracotta barrel-tile hipped wing accents along the side wings.
    if (e.length > m2u(18) && idx % 3 === 1) {
      const over = m2u(0.55), depth = m2u(5.2), rise = m2u(2.1);
      const atP = (t: number, out: number, y: number): [number, number, number] => {
        const [x, z] = onEdge(e, t, out);
        return [x, y, z];
      };
      m.face([atP(0, over, roof), atP(e.length, over, roof), atP(e.length, -depth, roof + rise), atP(0, -depth, roof + rise)], LOOK.terracotta, facing(e.n) - 0.03);
    }
  }

  // Circular Crystal Ballroom drum on the NW clubhouse roof (exact position verified in USGS NAIP aerial):
  // flat white balustraded roof with classical parapet statues and 24 G20 flags arrayed along its curved terrace.
  const [cx, cz] = b.centre;
  const drumX = cx - m2u(1.8), drumZ = cz - m2u(3.2);
  const ballR = fitRadius(b.rings, drumX, drumZ, m2u(13.8));
  const terraceR = fitRadius(b.rings, drumX, drumZ, ballR + m2u(4.2));
  const drumTop = roof + H.drum, sides = 32;

  // Glazed drum with warm chandelier interior glow + fluted Corinthian pilasters + classical entablature.
  lathe(m, drumX, drumZ, [[ballR - m2u(0.2), roof], [ballR - m2u(0.2), drumTop]], sides, illuminated("#50687a", true));
  for (let i = 0; i < sides; i++) {
    const a = (i * TAU) / sides;
    const px = drumX + Math.cos(a) * ballR, pz = drumZ + Math.sin(a) * ballR;
    m.box(px, roof, pz, m2u(0.45), H.drum, m2u(0.45), LOOK.trim, a);
    // Warm golden transom glow bands suggesting crystal chandeliers inside at dusk.
    if (i % 2 === 0) {
      const aMid = ((i + 0.5) * TAU) / sides;
      m.box(drumX + Math.cos(aMid) * (ballR - m2u(0.05)), roof + m2u(1.2), drumZ + Math.sin(aMid) * (ballR - m2u(0.05)),
        m2u(0.08), H.drum - m2u(1.8), m2u(1.6), illuminated("#f4d692", true), aMid);
    }
  }
  // Classical molded cornice & weathered light-grey membrane drum roof (matching NAIP aerial, NO blinding white!).
  lathe(m, drumX, drumZ, [
    [ballR + m2u(0.55), drumTop - m2u(0.3)],
    [ballR + m2u(0.75), drumTop + m2u(0.35)],
    [ballR + m2u(0.45), drumTop + m2u(0.55)],
    [0, drumTop + m2u(0.55)],
  ], sides, LOOK.roofLightGrey);
  ringBalustrade(m, drumX, drumZ, ballR + m2u(0.3), drumTop + m2u(0.55), true);

  // Curved Crystal Ballroom terrace balustrade with all 24 G20 national flags facing the golf course (family photo!).
  if (terraceR > ballR + m2u(1.4)) {
    lathe(m, drumX, drumZ, [[terraceR, roof], [terraceR, roof + m2u(0.28)], [0, roof + m2u(0.28)]], sides, TERRACE);
    ringBalustrade(m, drumX, drumZ, terraceR, roof + m2u(0.28), false);
    for (let i = 0; i < TERRACE_FLAGS.length; i++) {
      const a = Math.PI * 0.65 + (i / (TERRACE_FLAGS.length - 1)) * Math.PI * 1.15;
      const fx = drumX + Math.cos(a) * (terraceR - m2u(0.5)), fz = drumZ + Math.sin(a) * (terraceR - m2u(0.5));
      const [c1, c2, c3] = TERRACE_FLAGS[i]!;
      m.box(fx, roof + m2u(0.3), fz, m2u(0.08), m2u(3.6), m2u(0.08), LOOK.gold);
      const tx = fx + Math.cos(a + 0.3) * m2u(0.55), tz = fz + Math.sin(a + 0.3) * m2u(0.55);
      m.box(tx, roof + m2u(2.35), tz, m2u(0.95), m2u(0.4), m2u(0.06), c1, a);
      m.box(tx, roof + m2u(2.75), tz, m2u(0.95), m2u(0.4), m2u(0.06), c2, a);
      m.box(tx, roof + m2u(3.15), tz, m2u(0.95), m2u(0.4), m2u(0.06), c3, a);
    }
  }

  // Main pale sandy-terracotta hipped barrel-tile roofs over the central-south & flanking clubhouse wings (NAIP aerial!).
  const hipWing = (wx: number, wz: number, w: number, d: number, yaw: number, rise: number): void => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hw = m2u(w / 2), hd = m2u(d / 2);
    const ring: [number, number][] = [
      [wx + c * (-hw) - s * (-hd), wz + s * (-hw) + c * (-hd)],
      [wx + c * hw - s * (-hd), wz + s * hw + c * (-hd)],
      [wx + c * hw - s * hd, wz + s * hw + c * hd],
      [wx + c * (-hw) - s * hd, wz + s * (-hw) + c * hd],
    ];
    hipRoof(m, ring, roof + m2u(0.06), m2u(rise), LOOK.terracotta);
  };
  hipWing(cx - m2u(6.5), cz + m2u(14.5), 42, 21, -0.68, 3.6);
  hipWing(cx - m2u(24.0), cz + m2u(24.0), 26, 16, -0.68, 2.9);
  hipWing(cx + m2u(2.0), cz + m2u(30.0), 34, 18, -0.25, 3.2);
  hipWing(cx + m2u(11.0), cz - m2u(22.0), 24, 15, 0.12, 2.8);
  hipWing(cx + m2u(18.0), cz - m2u(6.0), 22, 16, -0.45, 2.8);
  hipWing(cx - m2u(18.0), cz + m2u(2.0), 28, 16, -0.68, 3.0);

  // Rooftop HVAC chillers & mechanical units on the weathered grey flat sections beside the Crystal Ballroom drum
  for (const [hx, hz, hw, hd, hh] of [
    [8.0, 2.5, 4.4, 2.8, 1.3], [14.5, 5.5, 3.8, 2.4, 1.1], [4.5, -14.0, 4.2, 2.6, 1.2], [-10.0, -14.5, 3.6, 2.2, 1.1],
  ] as const) {
    const ux = cx + m2u(hx), uz = cz + m2u(hz);
    if (!inFootprint([ux, uz], b.rings)) continue;
    m.box(ux, roof - m2u(0.05), uz, m2u(hw), m2u(hh), m2u(hd), LOOK.hvacLight, -0.68);
    m.box(ux, roof + m2u(hh - 0.08), uz, m2u(hw * 0.76), m2u(0.14), m2u(hd * 0.72), LOOK.hvacDark, -0.68);
  }

  // Southeast oval pale-terracotta pavilion wing (clearly visible on the southeast corner in USGS NAIP aerial).
  const ovX = cx + m2u(15.5), ovZ = cz + m2u(16.5);
  if (inFootprint([ovX, ovZ], b.rings)) {
    lathe(m, ovX, ovZ, [[m2u(11.0), roof], [m2u(11.0), roof + m2u(0.4)], [m2u(3.0), roof + m2u(3.2)], [0, roof + m2u(3.4)]], 22, LOOK.terracotta);
  }

  // Golf-course terrace, red-carpet family photo stairs, quatrefoil fountain, umbrellas, US flag, clock, kiosk.
  drawClubhouseGolfTerrace(m, y0, cx - m2u(30.0), cz - m2u(15.0));

  return drumTop + m2u(3.6);
}
