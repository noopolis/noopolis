// Imperial Rome (AD 320) temples and Imperial Fora landmarks: Temple of Saturn, Temple of Jupiter Optimus Maximus,
// Temple of Mars Ultor (with Subura firewall), Temple of Venus and Roma, and Basilica Ulpia with Trajan's Column.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { band, colonnade, edgesOf, lathe, onEdge, opening, prism, ridgeRoof, walls } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { landmarkFrame } from "./rome-landmark-arena.ts";
import { ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const TEMPLE_SATURN_TOP = metres(23);
export const TEMPLE_JUPITER_TOP = metres(34);
export const TEMPLE_MARS_TOP = metres(34);
export const TEMPLE_VENUS_ROMA_TOP = metres(32);
export const BASILICA_ULPIA_TOP = metres(42);

function subRect(f: ReturnType<typeof landmarkFrame>, u0: number, u1: number, v0: number, v1: number): Point2[] {
  return [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
}

/** Shared classical Roman podium temple: stepped podium, peripteral/pronaos columns, cella, entablature & gabled roof. */
function drawPodiumTemple(
  m: CitySolids,
  outer: readonly Point2[],
  opts: { podiumM: number; colM: number; riseM: number; colsU: number; colsV: number; wall: string; marble: string; roof: string; gold?: boolean },
): ReturnType<typeof landmarkFrame> {
  const f = landmarkFrame(outer);
  const podium = metres(opts.podiumM), colH = metres(opts.colM), eave = podium + colH, entab = metres(1.8), rise = metres(opts.riseM);
  // Stepped travertine/marble podium with grand front stair at +u end.
  prism(m, outer, 0, podium, opts.wall, opts.marble);
  for (let s = 0; s < 4; s++) {
    const stepU0 = f.halfU * (0.72 + s * 0.065), stepU1 = f.halfU * 1.04;
    prism(m, subRect(f, stepU0, stepU1, -f.halfV * 0.82, f.halfV * 0.82), 0, podium * (1 - s * 0.22), opts.marble, opts.marble);
  }
  // Cella recessed behind the pronaos colonnade.
  const cella = subRect(f, -f.halfU * 0.78, f.halfU * 0.22, -f.halfV * 0.66, f.halfV * 0.66);
  prism(m, cella, podium, eave, opts.marble, opts.marble);
  // Bronze cella portal facing the pronaos.
  const [dx, dz] = f.at(f.halfU * 0.23, 0);
  m.box(dx, podium, dz, metres(0.5), colH * 0.65, metres(4.2), "#6e5032", f.yaw);
  // Perimeter & pronaos marble columns.
  const colW = metres(1.25);
  for (let i = 0; i < opts.colsV; i++) {
    const sv = -f.halfV * 0.86 + (f.halfV * 1.72 * i) / Math.max(1, opts.colsV - 1);
    const [fx, fz] = f.at(f.halfU * 0.78, sv);
    m.box(fx, podium, fz, colW, colH, colW, opts.marble, f.yaw);
    if (i === 0 || i === opts.colsV - 1) {
      for (let j = 1; j < opts.colsU; j++) {
        const su = f.halfU * 0.78 - (f.halfU * 1.6 * j) / Math.max(1, opts.colsU - 1);
        const [sx, sz] = f.at(su, sv);
        m.box(sx, podium, sz, colW, colH, colW, opts.marble, f.yaw);
      }
    }
  }
  // Entablature and classical triangular pediment roof.
  const roofRing = subRect(f, -f.halfU * 0.88, f.halfU * 0.88, -f.halfV * 0.94, f.halfV * 0.94);
  prism(m, roofRing, eave, eave + entab, opts.marble, opts.marble);
  ridgeRoof(m, roofRing, eave + entab, rise, opts.roof, opts.marble, opts.gold ? "#dfb048" : opts.marble);
  if (opts.gold) {
    const [qx, qz] = f.at(f.halfU * 0.8, 0);
    m.box(qx, eave + entab + rise, qz, metres(3.2), metres(3.0), metres(4.8), "#dfb048", f.yaw);
  }
  return f;
}

/** Temple of Saturn (Aerarium treasury): high travertine podium, hexastyle Ionic granite-and-marble pronaos. */
export function drawTempleSaturn(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK;
  drawPodiumTemple(m, b.rings[0] ?? [], { podiumM: 5.5, colM: 11.0, riseM: 4.0, colsU: 6, colsV: 6, wall: L.stone, marble: L.marble, roof: L.roof });
  return TEMPLE_SATURN_TOP;
}

/** Temple of Jupiter Optimus Maximus on the Capitoline: colossal 62 x 53 m hexastyle marble temple with gilt quadriga. */
export function drawTempleJupiter(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  drawPodiumTemple(m, b.rings[0] ?? [], { podiumM: 6.0, colM: 16.0, riseM: 6.8, colsU: 7, colsV: 6, wall: L.stone, marble: L.marble, roof: L.gold, gold: true });
  return TEMPLE_JUPITER_TOP;
}

/** Temple of Mars Ultor & the iconic 33 m dark peperino firewall separating the Forum of Augustus from the Subura. */
export function drawTempleMarsUltor(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [];
  const f = drawPodiumTemple(m, outer, { podiumM: 4.5, colM: 15.0, riseM: 5.0, colsU: 7, colsV: 8, wall: L.stone, marble: L.marble, roof: L.roof, gold: true });
  // Famous 33 m dark peperino Subura firewall curving directly behind the temple apse (-u end).
  const fw = subRect(f, -f.halfU * 1.12, -f.halfU * 0.94, -f.halfV * 1.65, f.halfV * 1.65);
  prism(m, fw, 0, metres(31), ROME_TUFF_LOOK.wall, ROME_TUFF_LOOK.stone);
  for (const e of edgesOf(fw)) {
    band(m, e, metres(10), metres(0.7), 0.1, L.stone);
    band(m, e, metres(21), metres(0.7), 0.1, L.stone);
  }
  return TEMPLE_MARS_TOP;
}

/** Temple of Venus and Roma (Maxentian vaulted restoration): vast 134 x 90 m terrace, double-apsed decastyle temple. */
export function drawTempleVenusRoma(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const terraceH = metres(4.5), colH = metres(16.0), eave = terraceH + colH, rise = metres(5.5);
  // Vast elevated travertine & marble platform with perimeter granite porticoes.
  prism(m, outer, 0, terraceH, L.stone, L.marble);
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 16; i++) {
      const su = -f.halfU * 0.9 + (f.halfU * 1.8 * i) / 15;
      const [cx, cz] = f.at(su, side * f.halfV * 0.88);
      m.box(cx, terraceH, cz, metres(1.1), metres(10.5), metres(1.1), L.stone, f.yaw);
    }
    prism(m, subRect(f, -f.halfU * 0.92, f.halfU * 0.92, side > 0 ? f.halfV * 0.82 : -f.halfV * 0.94, side > 0 ? f.halfV * 0.94 : -f.halfV * 0.82),
      terraceH + metres(10.5), terraceH + metres(12.2), L.marble, L.roof);
  }
  // Central decastyle double-cella temple.
  const cella = subRect(f, -f.halfU * 0.56, f.halfU * 0.56, -f.halfV * 0.48, f.halfV * 0.48);
  prism(m, cella, terraceH, eave, L.marble, L.marble);
  ridgeRoof(m, cella, eave, rise, L.gold, L.marble, L.gold);
  for (const end of [-1, 1] as const) {
    for (let i = 0; i < 8; i++) {
      const sv = -f.halfV * 0.5 + (f.halfV * i) / 7;
      const [cx, cz] = f.at(end * f.halfU * 0.68, sv);
      m.box(cx, terraceH, cz, metres(1.3), colH, metres(1.3), L.marble, f.yaw);
    }
  }
  return TEMPLE_VENUS_ROMA_TOP;
}

/** Basilica Ulpia (158 x 54 m five-aisled marble basilica of Trajan's Forum) + 38 m Trajan's Column beside it. */
export function drawBasilicaUlpia(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const podium = metres(2.2), aisleTop = metres(15.5), naveTop = metres(22.5), rise = metres(4.5);
  prism(m, outer, 0, podium, L.marble, L.marble);
  prism(m, outer, podium, aisleTop, L.wall, L.gold);
  for (const e of edgesOf(outer)) {
    band(m, e, aisleTop - metres(1.0), metres(1.0), 0.16, L.marble);
    const bays = Math.max(5, Math.round(e.length / metres(6.8)));
    for (let i = 0; i < bays; i++) {
      const [cx, cz] = onEdge(e, (i + 0.5) * e.length / bays, 0.14);
      m.box(cx, podium, cz, metres(0.95), aisleTop - podium - metres(1.0), metres(0.95), L.marble, f.yaw);
    }
    opening(m, e, { at: e.length * 0.5, y: podium, width: metres(6.5), height: metres(8.5), head: "square", glass: "#6e5032", frame: L.marble });
  }
  // Elevated central marble clerestory nave with gilded bronze roof tiles.
  const nave = subRect(f, -f.halfU * 0.72, f.halfU * 0.72, -f.halfV * 0.46, f.halfV * 0.46);
  walls(m, nave, aisleTop, naveTop, L.marble);
  for (const e of edgesOf(nave)) {
    const bays = Math.max(3, Math.round(e.length / metres(8.5)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: aisleTop + metres(1.4), width: metres(3.0), height: metres(3.8), head: "round",
        glass: illuminated(L.lamp, i % 2 === 0), frame: L.trim });
    }
  }
  ridgeRoof(m, nave, naveTop, rise, L.gold, L.marble, L.gold);
  // Trajan's Column (38 m tall Carrara marble triumphal shaft with relief pedestal & gilded bronze imperial statue).
  const [colX, colZ] = f.at(-f.halfU * 0.15, -f.halfV - metres(6.5));
  m.box(colX, 0, colZ, metres(6.2), metres(5.8), metres(6.2), L.marble, f.yaw);
  lathe(m, colX, colZ, [[metres(2.1), metres(5.8)], [metres(1.85), metres(35.0)], [metres(2.4), metres(36.2)], [metres(1.4), metres(37.5)]], 12, L.marble);
  colonnade(m, colX, colZ, metres(0.9), 4, metres(37.5), metres(3.5), metres(0.75), L.gold);
  return BASILICA_ULPIA_TOP;
}
