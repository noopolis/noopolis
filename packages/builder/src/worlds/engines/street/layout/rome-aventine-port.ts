// Bespoke AD 320 Regio XIII Emporium, Testaccio and Aventine fortification landmark exteriors (pure CitySolids):
// - Emporium River Port (Marmorata stepped travertine quays, mooring rings, marble blocks, treadwheel cranes)
// - Porticus Aemilia (4-tier stepped opus incertum barrel-vaulted riverfront warehouse, 410 x 58 m)
// - Horrea Galbana & Horrea Lolliana (multi-courtyard imperial grain & oil warehouses with Genius shrine)
// - Monte Testaccio (terraced Dressel 20 amphora-sherd mound rising to ~35 m above the Emporium plain)
// - Pyramid of Gaius Cestius (29.6 x 29.6 m, 36.4 m white Luna marble pyramid integrated into the Aurelian Wall)
// - Arco di San Lazzaro, Porta Trigemina, Porta Naevia & Servian Wall Grotta Oscura tufa ashlar remnants.
import { ancientPaint, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { subRect } from "./ancient-building-kit.ts";
import { ancientFrame } from "./ancient-frame.ts";
import {
  band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { drawEmporiumBoats } from "./rome-aventine-boats.ts";
import {
  ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK,
} from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;

export const EMPORIUM_TOP = m2u(10.5);
export const PORTICUS_AEMILIA_TOP = m2u(17.0);
export const HORREA_GALBANA_TOP = m2u(14.8);
export const HORREA_LOLLIANA_TOP = m2u(14.0);
export const TESTACCIO_TOP = m2u(11.5);
export const PYRAMID_TOP = m2u(37.5);
export const ARCH_TOP = m2u(11.2);
export const SERVIAN_WALL_TOP = m2u(7.5);

function terrainY(map: CityMap, x: number, z: number, fallback: number): number {
  return map.hasTerrain ? GROUND_Y + map.groundOffset(x, z) : fallback;
}

/** Normalises landmarkFrame so +v always points inland SE (v[1] > 0) and -v faces the Tiber NW. */
function inlandFrame(outer: readonly [number, number][]): LandmarkFrame {
  const f = landmarkFrame(outer);
  if (f.v[1] >= 0) return f;
  return { ...f, u: [-f.u[0], -f.u[1]], v: [-f.v[0], -f.v[1]], yaw: f.yaw + Math.PI, at: (su, sv) => f.at(-su, -sv) };
}

/** Emporium River Port (Marmorata quays): stepped travertine landing ramps, mooring rings, marble blocks & cranes. */
export function drawEmporiumPort(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = inlandFrame(outer), y0 = landmarkBaseY(map, b);
  const L = ROME_TRAVERTINE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
  const trav = ancientPaint("limestone", L.stone), brick = ancientPaint("latericium", B.brick);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico);
  const timber = ancientPaint("timber", L.timber), bronze = ancientPaint("bronze", S.bronze);
  const deckH = m2u(2.6), quayH = m2u(4.2);

  retainingPlinth(m, map, outer, y0, trav);
  // Lower river-edge travertine landing apron (-v toward Tiber) stepping up to the upper brick unloading terrace (+v).
  prism(m, subRect(f, -f.halfU, f.halfU, -f.halfV, 0), y0, y0 + deckH, trav, trav);
  prism(m, subRect(f, -f.halfU, f.halfU, 0, f.halfV), y0, y0 + quayH, brick, trav);
  for (const e of edgesOf(outer)) band(m, e, y0 + deckH - m2u(0.38), m2u(0.38), 0.14, trav);

  // Carved travertine mooring bollards (anelli di ormeggio), stacked imported marble blocks & timber treadwheel cranes.
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  const lenM = f.halfU * 2 * M, depM = f.halfV * 2 * M;
  const slots = Math.max(5, Math.floor(lenM / 22));
  for (let i = 0; i < slots; i++) {
    const u = -lenM * 0.44 + (lenM * 0.88 * i) / Math.max(1, slots - 1);
    // Projecting perforated travertine mooring pier on river edge.
    fr.box(u, -depM * 0.44, 1.0, 1.2, 1.8, 1.8, trav);
    fr.box(u, -depM * 0.51, 1.9, 0.36, 0.24, 0.36, bronze);
    // Imported Proconnesian & Numidian marble quarry blocks stacked on the quay deck.
    if (i % 2 === 0) {
      fr.box(u + 3.2, depM * 0.16, 4.2, 3.6, 2.2, 1.8, marble);
      fr.box(u + 3.4, depM * 0.16, 6.0, 2.4, 1.6, 1.3, giallo);
    } else {
      // Amphorae stacks & customs booth roof.
      fr.box(u - 2.4, depM * 0.22, 4.2, 4.8, 2.8, 1.6, ancientPaint("terracotta", B.roof));
    }
    // Three Roman timber polyspaston treadwheel unloading cranes along the quay.
    if (i === 1 || i === Math.floor(slots / 2) || i === slots - 2) {
      fr.box(u, -depM * 0.12, 2.6, 2.2, 2.2, 0.45, trav);
      fr.box(u - 0.6, -depM * 0.12, 3.05, 0.28, 0.28, 6.4, timber);
      fr.box(u + 0.6, -depM * 0.12, 3.05, 0.28, 0.28, 6.4, timber);
      fr.box(u, -depM * 0.28, 8.6, 0.36, 4.6, 0.32, timber);
      // Circular wooden treadwheel drum beside the crane mast.
      const [wx, wz] = fr.at(u + 1.3, 0.4);
      lathe(m, wx, wz, [[m2u(1.4), y0 + m2u(4.3)], [m2u(1.4), y0 + m2u(5.1)]], 10, timber);
      // Night watch torch brazier beside each crane bay.
      fr.box(u - 2.2, -depM * 0.24, 2.6, 0.45, 0.45, 1.35, bronze);
      fr.box(u - 2.2, -depM * 0.24, 3.95, 0.34, 0.34, 0.28, illuminated("#ffba5a"));
    }
  }
  drawEmporiumBoats(m, map, (u, v) => f.at(u / M, v / M), f.yaw);
  return y0 + m2u(10.2);
}

/** Porticus Aemilia: colossal 4-tier stepped opus incertum vaulted river warehouse (410 x 58 m, 50 transverse bays). */
export function drawPorticusAemilia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = inlandFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, T = ROME_TUFF_LOOK;
  const incertum = ancientPaint("incertum", T.stone);
  const brick = ancientPaint("latericium", B.brick);
  const trav = ancientPaint("limestone", B.trim);
  const roof = ancientPaint("terracotta", B.roof);

  retainingPlinth(m, map, outer, y0, incertum);
  // Four parallel stepped longitudinal barrel-vaulted aisles climbing inland (+v) with clerestory lunettes!
  const tiers: readonly [v0: number, v1: number, hM: number][] = [
    [-1.0, -0.5, 9.2],
    [-0.5, 0.0, 11.4],
    [0.0, 0.5, 13.6],
    [0.5, 1.0, 15.8],
  ];
  for (const [f0, f1, hM] of tiers) {
    const tRing = subRect(f, -f.halfU, f.halfU, f.halfV * f0, f.halfV * f1);
    const hU = m2u(hM);
    prism(m, tRing, y0, y0 + hU, incertum, roof);
    // Dressed travertine stringcourse cornice + dark arched clerestory lunette band along each stepped tier face.
    const [cx, cz] = f.at(0, f.halfV * f0);
    m.box(cx, y0 + hU - m2u(0.45), cz, f.halfU * 2, m2u(0.45), m2u(0.45), trav, f.yaw);
    // Low curved barrel-vault crest running along each longitudinal tier.
    const crestRing = subRect(f, -f.halfU * 0.99, f.halfU * 0.99, f.halfV * (f0 + 0.08), f.halfV * (f1 - 0.08));
    prism(m, crestRing, y0 + hU, y0 + hU + m2u(0.85), roof, roof);
  }
  // Rhythmic transverse structural bay piers & vaulted loading doors along both 410 m facades (lean GPU-friendly spacing).
  const lenM = f.halfU * 2 * M, bays = 26;
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  for (let i = 0; i <= bays; i++) {
    const u = -lenM * 0.48 + (lenM * 0.96 * i) / bays;
    // Projecting tufa/brick buttress piers along the river-facing (-v) and inland (+v) facades.
    fr.box(u, -f.halfV * M - 0.35, 0, 1.15, 0.9, 9.2, brick);
    fr.box(u, f.halfV * M + 0.35, 0, 1.15, 0.9, 15.8, brick);
    if (i < bays && i % 2 === 0) {
      const midU = u + (lenM * 0.96) / (bays * 2);
      // Wide arched freight bay openings along the lower Emporium loading frontage.
      fr.box(midU, -f.halfV * M - 0.08, 0.2, 4.8, 0.36, 5.4, i % 4 === 0 ? illuminated(B.dark) : B.dark);
      // Clerestory arched lunettes lighting the stepped upper barrel vaults.
      fr.box(midU, 0, 11.9, 4.2, 0.32, 1.4, B.dark);
      fr.box(midU, f.halfV * M * 0.5, 14.1, 4.2, 0.32, 1.4, B.dark);
    }
  }
  return y0 + m2u(16.8);
}

/** Multi-courtyard brick imperial warehouse (Horrea Galbana triple courts; Horrea Lolliana Severan FUR twin courts). */
export function drawHorreaCourtyard(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  courts: 2 | 3,
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick), trav = ancientPaint("limestone", B.trim);
  const roof = ancientPaint("terracotta", B.roof), marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const bronze = ancientPaint("bronze", S.bronze);
  const wallH = m2u(courts === 3 ? 12.6 : 11.8);
  const ringW = m2u(courts === 3 ? 13.5 : 10.5);

  retainingPlinth(m, map, outer, y0, trav);
  // Four perimeter masonry wings framing the open colonnaded warehouse courts (true open sky!).
  const wU = Math.min(ringW, f.halfU * 0.42), wV = Math.min(ringW, f.halfV * 0.42);
  prism(m, subRect(f, -f.halfU, f.halfU, -f.halfV, -f.halfV + wV), y0, y0 + wallH, brick, roof);
  prism(m, subRect(f, -f.halfU, f.halfU, f.halfV - wV, f.halfV), y0, y0 + wallH, brick, roof);
  prism(m, subRect(f, -f.halfU, -f.halfU + wU, -f.halfV + wV, f.halfV - wV), y0, y0 + wallH, brick, roof);
  prism(m, subRect(f, f.halfU - wU, f.halfU, -f.halfV + wV, f.halfV - wV), y0, y0 + wallH, brick, roof);
  const inner = subRect(f, -f.halfU + wU, f.halfU - wU, -f.halfV + wV, f.halfV - wV);
  // Dressed travertine plinth & cornice bands around the fortified warehouse perimeter.
  for (const e of edgesOf(outer)) {
    band(m, e, y0, m2u(1.4), 0.14, trav);
    band(m, e, y0 + wallH - m2u(0.55), m2u(0.55), 0.16, trav);
    band(m, e, y0 + wallH * 0.52, m2u(0.38), 0.12, trav);
  }
  // Internal cross-wings dividing the courtyard into 3 (Galbana) or 2 (Lolliana) parallel colonnaded courts!
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  const lenM = f.halfU * 2 * M, depM = f.halfV * 2 * M;
  const inU = Math.max(12, lenM - (courts === 3 ? 27 : 21));
  const inV = Math.max(12, depM - (courts === 3 ? 27 : 21));
  // Travertine paved courtyard floor.
  cap(m, inner, y0 + m2u(0.18), trav, 1);
  for (let d = 1; d < courts; d++) {
    const dv = -inV * 0.5 + (inV * d) / courts;
    fr.box(0, dv, 0, inU, 7.6, courts === 3 ? 11.8 : 11.0, brick);
    fr.box(0, dv, courts === 3 ? 11.8 : 11.0, inU + 0.6, 8.2, 0.85, roof);
  }
  // Narrow slit ventilation windows (for dry grain storage) + monumental travertine loading gates & Genius shrine.
  const winCount = Math.max(6, Math.floor(lenM / 14));
  for (let i = 0; i < winCount; i++) {
    const u = -lenM * 0.44 + (lenM * 0.88 * i) / Math.max(1, winCount - 1);
    for (const side of [-1, 1] as const) {
      fr.box(u, side * (depM * 0.5 + 0.08), 8.2, 0.9, 0.24, 2.2, B.dark);
    }
  }
  // Monumental arched travertine main gate + Genius Horreorum shrine pavilion in the central courtyard.
  fr.box(0, -depM * 0.5 - 0.2, 0, 8.4, 1.0, 6.8, trav);
  fr.box(0, -depM * 0.5 - 0.35, 0.2, 4.4, 0.6, 5.0, illuminated(B.dark));
  fr.box(0, 0, 0.2, 4.6, 4.6, 1.1, trav);
  fr.box(0, 0, 1.3, 3.2, 3.2, 3.6, marble);
  fr.box(0, 0, 4.9, 3.8, 3.8, 0.9, roof);
  for (const side of [-1, 1] as const) {
    fr.box(side * 4.8, -depM * 0.5 - 1.1, 0, 0.52, 0.52, 1.4, bronze);
    fr.box(side * 4.8, -depM * 0.5 - 1.1, 1.4, 0.36, 0.36, 0.28, illuminated("#ffba5a"));
  }
  return y0 + wallH + m2u(1.4);
}

/** Monte Testaccio (Mons Testaceus): the surveyed DTM hill skinned in terraced amphora sherds, 120 m wide, about 30 m above the plain. */
export function drawMonteTestaccio(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const sherds = [ancientPaint("terracotta", "#b66846"), ancientPaint("terracotta", "#9d573a"), ancientPaint("cocciopesto", "#c47c58")];
  const lime = ancientPaint("limestone", "#cfc2a8");
  if (!map.hasTerrain) {
    prism(m, outer, y0 - m2u(1.5), y0 + m2u(2.4), sherds[0]!, lime);
    return y0 + m2u(11.0);
  }
  // The mound is the terrain itself: a skin of cells laid 0.5 m over it, banded by height into the sherd terraces the
  // excavations found, with the lime-dusted mule track climbing the west flank. Cells over the plain are left bare.
  const step = m2u(8), lift = m2u(0.5), plain = 11;
  let xs = Infinity, xe = -Infinity, zs = Infinity, ze = -Infinity;
  for (const [x, z] of outer) { xs = Math.min(xs, x); xe = Math.max(xe, x); zs = Math.min(zs, z); ze = Math.max(ze, z); }
  const grow = 0.22, cx = (xs + xe) / 2, cz = (zs + ze) / 2;
  const x0 = cx - ((xe - xs) / 2) * (1 + grow), z0 = cz - ((ze - zs) / 2) * (1 + grow);
  const nx = Math.ceil(((xe - xs) * (1 + grow)) / step), nz = Math.ceil(((ze - zs) * (1 + grow)) / step);
  const high = (x: number, z: number): number => map.groundOffset(x, z) * M;
  const lift3 = (x: number, z: number): [number, number, number] => [x, GROUND_Y + map.groundOffset(x, z) + lift, z];
  const [ux, uz] = f.u;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const xa = x0 + i * step, xb = xa + step, za = z0 + j * step, zb = za + step;
      const lows = [high(xa, za), high(xb, za), high(xb, zb), high(xa, zb)], top = Math.max(...lows);
      if (Math.min(...lows) < plain) continue;
      const rise = Math.floor((top - plain) / 3.2);
      const du = ((xa + xb) / 2 - f.cx) * ux + ((za + zb) / 2 - f.cz) * uz;
      const dv = (((xa + xb) / 2 - f.cx) * f.v[0] + ((za + zb) / 2 - f.cz) * f.v[1]) * M;
      const track = du * M > -34 && du * M < 18 && Math.abs(dv - (-18 + (du * M + 28) * 0.45)) < 3.2;
      m.face([lift3(xa, za), lift3(xb, za), lift3(xb, zb), lift3(xa, zb)], track ? lime : sherds[rise % 3]!, 0.86 + 0.05 * (rise % 3));
    }
  }
  return y0 + m2u(11.0);
}

/** Pyramid of Gaius Cestius (12 BC): true 29.6 x 29.6 m, 36.4 m white Luna marble pyramid embedded in the Aurelian Wall. */
export function drawPyramidCestius(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const trav = ancientPaint("limestone", L.stone);
  const marble = ancientPaint("whiteMarble", L.marble);
  const bronze = ancientPaint("bronze", S.bronze);
  const baseH = m2u(1.8), peakH = m2u(36.4);

  retainingPlinth(m, map, outer, y0, trav);
  // Dressed travertine foundation plinth (29.6 x 29.6 m).
  prism(m, outer, y0, y0 + baseH, trav, marble);
  // True four-sided steep white Luna marble pyramid rising from plinth (y0 + 1.8 m) to sharp apex (y0 + 36.4 m)!
  const hw = Math.min(f.halfU, f.halfV) * 0.96;
  const corners = [
    f.at(-hw, -hw),
    f.at(hw, -hw),
    f.at(hw, hw),
    f.at(-hw, hw),
  ];
  const [ax, az] = f.at(0, 0);
  const apex: [number, number, number] = [ax, y0 + peakH, az];
  const baseY = y0 + baseH;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const c0 = corners[i]!, c1 = corners[j]!;
    const shade = [0.96, 0.84, 0.78, 0.90][i]!;
    m.face([[c0[0], baseY, c0[1]], [c1[0], baseY, c1[1]], apex], marble, shade);
  }
  // Flanking travertine column pedestals & inscription band (CIL VI 1374) on the west/east faces.
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  for (const side of [-1, 1] as const) {
    fr.box(side * 12.6, -15.4, 0, 1.8, 1.8, 2.2, trav);
    fr.box(side * 12.6, -15.4, 2.2, 0.8, 0.8, 4.6, marble);
    fr.box(side * 12.6, -15.4, 6.8, 0.9, 0.9, 0.45, bronze);
  }
  return y0 + peakH + m2u(0.6);
}

/** Spanning street archways & Republican Servian gates (Arco di San Lazzaro, Porta Trigemina, Porta Naevia). */
export function drawAventineArch(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  kind: "san-lazzaro" | "trigemina" | "naevia",
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const T = ROME_TUFF_LOOK, B = ROME_BRICK_LOOK;
  const stone = kind === "san-lazzaro"
    ? ancientPaint("latericium", B.brick)
    : kind === "trigemina"
      ? ancientPaint("limestone", ROME_TRAVERTINE_LOOK.stone)
      : ancientPaint("greyTuff", T.wall);
  const trim = ancientPaint("limestone", ROME_TRAVERTINE_LOOK.trim);
  const arches = kind === "trigemina" ? 3 : 1;
  const roadTop = y0 + m2u(kind === "san-lazzaro" ? 5.6 : 6.0);
  const topY = y0 + m2u(kind === "trigemina" ? 10.6 : kind === "san-lazzaro" ? 9.4 : 9.0);
  const depth = Math.min(f.halfV * 1.8, m2u(6.4));
  const footY = Math.min(y0, ...outer.map((p) => terrainY(map, p[0], p[1], y0))) - m2u(1.0);

  // Piers keeping the basalt roadway completely unobstructed beneath the arch span(s).
  const piers = arches === 3
    ? [-f.halfU * 0.86, -f.halfU * 0.30, f.halfU * 0.30, f.halfU * 0.86]
    : [-f.halfU * 0.72, f.halfU * 0.72];
  const pierW = arches === 3 ? m2u(1.8) : Math.max(m2u(2.1), f.halfU * 0.46);
  for (const u of piers) {
    const [px, pz] = f.at(u, 0);
    m.box(px, footY, pz, pierW, roadTop - footY, depth, stone, f.yaw);
    m.box(px, roadTop - m2u(0.38), pz, pierW + m2u(0.28), m2u(0.38), depth + m2u(0.28), trim, f.yaw);
  }
  // Spanning entablature, arched spandrel fascia and crowning Republican attic.
  const [cx, cz] = f.at(0, 0);
  m.box(cx, roadTop, cz, f.halfU * 2, topY - roadTop, depth, stone, f.yaw);
  m.box(cx, roadTop, cz, f.halfU * 2.04, m2u(0.45), depth + m2u(0.32), trim, f.yaw);
  m.box(cx, topY - m2u(0.55), cz, f.halfU * 2.06, m2u(0.55), depth + m2u(0.38), trim, f.yaw);
  return topY + m2u(0.4);
}

/** Republican Servian Wall remnant in Grotta Oscura tufa opus quadratum (with Piazza Albania catapult arch). */
export function drawServianWall(m: CitySolids, map: CityMap, b: MapBuilding, hasCatapultArch: boolean): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const tufa = ancientPaint("yellowTuff", "#a89268");
  const peperino = ancientPaint("greyTuff", ROME_TUFF_LOOK.wall);
  const brick = ancientPaint("latericium", ROME_BRICK_LOOK.brick);
  const thick = Math.max(m2u(3.8), f.halfV * 2);
  const hU = m2u(hasCatapultArch ? 6.4 : 5.8);
  const segCount = Math.max(4, Math.ceil((f.halfU * 2 * M) / 20));
  const segLen = (f.halfU * 2) / segCount;
  let peak = y0 + hU;

  for (let i = 0; i < segCount; i++) {
    const uMid = -f.halfU + (i + 0.5) * segLen;
    const [mx, mz] = f.at(uMid, 0);
    const g = terrainY(map, mx, mz, y0);
    const foot = g - m2u(1.6);
    const top = g + hU * (i === 0 || i === segCount - 1 ? 0.82 : 1.0);
    m.box(mx, foot, mz, segLen + m2u(0.25), top - foot, thick, i % 2 === 0 ? tufa : peperino, f.yaw);
    // Horizontal ashlar course ledge.
    m.box(mx, top - m2u(0.4), mz, segLen + m2u(0.25), m2u(0.35), thick + m2u(0.18), peperino, f.yaw);
    if (top > peak) peak = top;
  }
  if (hasCatapultArch) {
    // Extant 87 BC Sullan/Marian concrete-and-tufa ballista arch recessed into the Piazza Albania wall.
    const [ax, az] = f.at(0, 0);
    const ga = terrainY(map, ax, az, y0);
    m.box(ax, ga + m2u(2.2), az, m2u(4.2), m2u(3.2), thick + m2u(0.24), ROME_BRICK_LOOK.dark, f.yaw);
    m.box(ax, ga + m2u(5.4), az, m2u(5.2), m2u(0.95), thick + m2u(0.32), brick, f.yaw);
  }
  return peak + m2u(0.4);
}
