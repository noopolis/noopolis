// Arc de Triomphe de l'Etoile (Jean Chalgrin, 1806-1836):
// 50 m tall, 45 m wide, 22 m deep triumphal arch at the centre of Place Charles de Gaulle (the Etoile
// roundabout of twelve radiating avenues). Features four massive limestone piers, open barrel-vaulted
// grand arch and transverse side arches, suggested high-relief sculptural pier groups (La Marseillaise),
// continuous entablature frieze, attic with 30 circular sculpted shields, Tomb of the Unknown Soldier
// with glowing Eternal Flame beneath the vault, interior memorial museum, and rooftop viewing terrace
// reachable by stairs.
import { citySolids, illuminated, selfLit, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { centreOf, lathe } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { ARC_DE_TRIOMPHE_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const ARC_TOP = metres(50);
export const ARC_MUSEUM_Y = metres(36);
export const ARC_TERRACE_Y = metres(48.6);

const FLOOR = 0.136;
const STONE = LOOK.stone;
const TRIM = LOOK.trim;
const RELIEF = LOOK.brick;
const SHADOW = LOOK.inlay;
const BRONZE = "#4a4035";
const FLAME_OUTER = "#ff9830";
const FLAME_CORE = "#ffe896";

interface ArcFrame {
  cx: number;
  cz: number;
  u: Point2; // Long axis (~45 m width, transverse to Champs-Elysees)
  v: Point2; // Short axis (~22 m depth, along Champs-Elysees)
  yaw: number;
  at: (su: number, y: number, sv: number) => Point3;
  box: (m: CitySolids, su: number, y: number, sv: number, du: number, h: number, dv: number, color: Material) => void;
}

function arcFrame(b: MapBuilding): ArcFrame {
  const ring = b.rings[0] ?? [];
  const ob = orientedBox(ring);
  const u: Point2 = ob.u;
  const v: Point2 = [-u[1], u[0]];
  const [cx, cz] = ring.length >= 3 ? centreOf(ring) : b.centre;
  const yaw = Math.atan2(u[1], u[0]);
  const at = (su: number, y: number, sv: number): Point3 => [
    cx + u[0] * su + v[0] * sv,
    y,
    cz + u[1] * su + v[1] * sv,
  ];
  const box = (m: CitySolids, su: number, y: number, sv: number, du: number, h: number, dv: number, color: Material): void => {
    const [x, , z] = at(su, y, sv);
    m.box(x, y, z, du, h, dv, color, yaw);
  };
  return { cx, cz, u, v, yaw, at, box };
}

// Draws a semicircular arch spandrel & coffered barrel vault spanning `halfSpan` along `axis` across `depth`.
function drawVaultSpandrel(
  m: CitySolids, f: ArcFrame, axis: "u" | "v",
  springY: number, topY: number, halfSpan: number, halfDepth: number,
  uShift: number, vShift: number,
): void {
  const segs = 10;
  const glow = illuminated(LOOK.vault, true);
  const p3 = (along: number, y: number, across: number): Point3 =>
    axis === "u" ? f.at(uShift + along, y, vShift + across) : f.at(uShift + across, y, vShift + along);

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI, a1 = ((i + 1) / segs) * Math.PI;
    const s0 = -Math.cos(a0) * halfSpan, y0 = springY + Math.sin(a0) * halfSpan;
    const s1 = -Math.cos(a1) * halfSpan, y1 = springY + Math.sin(a1) * halfSpan;
    // Coffered barrel vault underside with warm golden floodlighting at night.
    const soffitCol: Material = i % 2 === 0 ? glow : LOOK.vault;
    m.face([p3(s0, y0, -halfDepth), p3(s1, y1, -halfDepth), p3(s1, y1, halfDepth), p3(s0, y0, halfDepth)], soffitCol, 0.82);
    // Front and rear spandrel masonry faces above the arch curve up to `topY`.
    for (const faceSign of [-1, 1] as const) {
      const d = faceSign * halfDepth;
      m.face([p3(s0, y0, d), p3(s1, y1, d), p3(s1, topY, d), p3(s0, topY, d)], STONE, faceSign > 0 ? 0.92 : 0.78);
      // Molded stone archivolt trim band hugging the arch curve.
      const rOut = halfSpan + metres(0.85);
      const o0 = -Math.cos(a0) * rOut, oy0 = springY + Math.sin(a0) * rOut;
      const o1 = -Math.cos(a1) * rOut, oy1 = springY + Math.sin(a1) * rOut;
      const dd = d + faceSign * 0.08;
      m.face([p3(s0, y0, dd), p3(s1, y1, dd), p3(o1, oy1, dd), p3(o0, oy0, dd)], TRIM, 0.98);
    }
  }
}

// Draws one monumental high-relief sculptural pier group (such as Rude's La Marseillaise) on a main facade.
function drawPierRelief(m: CitySolids, f: ArcFrame, su: number, svFace: number, faceSign: 1 | -1): void {
  const out = (d: number): number => svFace + faceSign * d;
  // Stepped classical stone plinth and relief backing frame.
  f.box(m, su, metres(1.8), out(metres(0.55)), metres(9.6), metres(2.2), metres(1.1), TRIM);
  f.box(m, su, metres(4.0), out(metres(0.32)), metres(8.4), metres(10.8), metres(0.64), RELIEF);
  // Sculpted lower cluster of warriors/citizens and upper winged allegorical figure (Bellona / Victory).
  f.box(m, su, metres(4.2), out(metres(0.68)), metres(6.8), metres(4.4), metres(0.75), TRIM);
  f.box(m, su - metres(1.8), metres(8.6), out(metres(0.62)), metres(2.6), metres(3.4), metres(0.65), STONE);
  f.box(m, su + metres(1.8), metres(8.6), out(metres(0.62)), metres(2.6), metres(3.4), metres(0.65), STONE);
  f.box(m, su, metres(8.8), out(metres(0.82)), metres(3.2), metres(5.4), metres(0.82), TRIM);
  // Swept wings of the crowning figure.
  for (const ws of [-1, 1] as const) {
    f.box(m, su + ws * metres(2.4), metres(11.6), out(metres(0.68)), metres(2.4), metres(2.0), metres(0.45), TRIM);
  }
  // Rectangular narrative bas-relief tablet above the impost cornice (y = 16.5 m to 20.6 m).
  f.box(m, su, metres(16.4), out(metres(0.24)), metres(8.8), metres(4.2), metres(0.48), TRIM);
  f.box(m, su, metres(16.9), out(metres(0.38)), metres(7.8), metres(3.2), metres(0.3), RELIEF);
}

/** Exterior of the Arc de Triomphe de l'Etoile at real dimensions (50 m x 45 m x 22 m). */
export function drawArcDeTriomphe(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const f = arcFrame(b);
  const halfW = metres(22.5), halfD = metres(11.0);
  const mainHalfSpan = metres(7.31), sideHalfSpan = metres(4.22);
  const pierMidU = (mainHalfSpan + halfW) / 2, pierW = halfW - mainHalfSpan;
  const pierMidV = (sideHalfSpan + halfD) / 2, pierD = halfD - sideHalfSpan;
  const sideSpring = metres(14.46), mainSpring = metres(21.88), entabY = metres(33.5);

  // 1. Paved circular Place de l'Etoile monument plinth apron beneath the arch.
  lathe(m, f.cx, f.cz, [[metres(27.5), 0], [metres(27.5), metres(0.35)]], 24, LOOK.slabs[0]!);

  // 2. Four massive Lutetian limestone corner piers framing both the grand and transverse arches.
  for (const su of [-1, 1] as const) {
    for (const sv of [-1, 1] as const) {
      f.box(m, su * pierMidU, 0, sv * pierMidV, pierW + metres(0.8), metres(2.0), pierD + metres(0.8), TRIM);
      // Corner piers rise continuously from plinth (2 m) to upper pier mass (19 m), closing the spandrel corners.
      f.box(m, su * pierMidU, metres(2.0), sv * pierMidV, pierW, metres(19.0) - metres(2.0), pierD, STONE);
      f.box(m, su * pierMidU, sideSpring, sv * pierMidV, pierW + metres(0.5), metres(1.1), pierD + metres(0.5), TRIM);
    }
    // Upper pier mass above the transverse side arch up to the entablature (19.0 m to 33.5 m).
    f.box(m, su * pierMidU, metres(19.0), 0, pierW, entabY - metres(19.0), halfD * 2, STONE);
    // Molded grand-arch impost cornice at 21.88 m wrapping each main pier.
    f.box(m, su * pierMidU, mainSpring - metres(0.6), 0, pierW + metres(0.9), metres(1.2), halfD * 2 + metres(0.9), TRIM);
    // Transverse side arch vault & spandrels piercing each main pier along the u axis.
    drawVaultSpandrel(m, f, "v", sideSpring, metres(19.1), sideHalfSpan, pierW / 2, su * pierMidU, 0);
  }

  // 3. Grand central triumphal arch barrel vault & spandrels (14.62 m span, 29.19 m crown).
  drawVaultSpandrel(m, f, "u", mainSpring, entabY, mainHalfSpan, halfD, 0, 0);
  // Solid core masonry between the arch crown (29.19 m) and the entablature base (33.5 m).
  f.box(m, 0, metres(29.3), 0, mainHalfSpan * 2, entabY - metres(29.3), halfD * 2, STONE);

  // 4. Four monumental high-relief sculptural groups on the Champs-Elysees and Grande-Armee pier faces.
  for (const su of [-1, 1] as const) {
    for (const sv of [-1, 1] as const) {
      drawPierRelief(m, f, su * pierMidU, sv * halfD, sv);
    }
  }

  // 5. Continuous entablature, sculpted battle frieze, dentil cornice (33.5 m to 41.0 m) + golden night uplight.
  f.box(m, 0, entabY, 0, halfW * 2 + metres(1.2), metres(1.1), halfD * 2 + metres(1.2), TRIM);
  f.box(m, 0, entabY + metres(1.1), 0, halfW * 2 + metres(0.4), metres(4.0), halfD * 2 + metres(0.4), RELIEF);
  // Subtle warm floodlight strip tucking under the main cornice (limestone by day, warm gold after dusk).
  f.box(m, 0, entabY + metres(5.1), 0, halfW * 2 + metres(0.7), metres(0.6), halfD * 2 + metres(0.7), illuminated(TRIM, true));
  f.box(m, 0, entabY + metres(5.7), 0, halfW * 2 + metres(2.2), metres(1.8), halfD * 2 + metres(2.2), TRIM);

  // 6. Attic storey (41.0 m to 48.6 m) with 30 engraved circular shields set between pilasters.
  const atticY = metres(41.0), atticH = metres(7.6);
  f.box(m, 0, atticY, 0, halfW * 2, atticH, halfD * 2, STONE);
  // 11 shields across each wide face (+v / -v) and 4 across each narrow face (+u / -u) = 30 shields.
  for (const sv of [-1, 1] as const) {
    for (let i = 0; i < 11; i++) {
      const su = -halfW + metres(2.4) + (i + 0.5) * ((halfW * 2 - metres(4.8)) / 11);
      f.box(m, su, atticY + metres(2.1), sv * (halfD + 0.14), metres(2.1), metres(2.1), 0.24, TRIM);
      f.box(m, su, atticY + metres(2.5), sv * (halfD + 0.24), metres(1.3), metres(1.3), 0.16, SHADOW);
    }
  }
  for (const su of [-1, 1] as const) {
    for (let i = 0; i < 4; i++) {
      const sv = -halfD + metres(2.0) + (i + 0.5) * ((halfD * 2 - metres(4.0)) / 4);
      f.box(m, su * (halfW + 0.14), atticY + metres(2.1), sv, 0.24, metres(2.1), metres(2.1), TRIM);
      f.box(m, su * (halfW + 0.24), atticY + metres(2.5), sv, 0.16, metres(1.3), metres(1.3), SHADOW);
    }
  }

  // 7. Rooftop viewing terrace (48.6 m) enclosed by the 50 m limestone crown parapet.
  const parW = metres(1.15), parH = ARC_TOP - ARC_TERRACE_Y;
  f.box(m, 0, ARC_TERRACE_Y - metres(0.4), 0, halfW * 2, metres(0.4), halfD * 2, LOOK.slabs[2]!);
  for (const sv of [-1, 1] as const) f.box(m, 0, ARC_TERRACE_Y, sv * (halfD - parW / 2), halfW * 2 + metres(0.6), parH, parW, TRIM);
  for (const su of [-1, 1] as const) f.box(m, su * (halfW - parW / 2), ARC_TERRACE_Y, 0, parW, parH, halfD * 2 - parW * 2, TRIM);

  // 8. Tomb of the Unknown Soldier & glowing Eternal Flame centered beneath the grand vault.
  f.box(m, 0, metres(0.35), 0, metres(3.6), metres(0.22), metres(2.2), BRONZE);
  lathe(m, f.cx, f.cz, [[metres(0.55), metres(0.57)], [metres(0.35), metres(0.95)], [metres(0.08), metres(1.65)]], 8, selfLit(FLAME_OUTER, true));
  lathe(m, f.cx, f.cz, [[metres(0.24), metres(0.65)], [metres(0.06), metres(1.35)]], 6, selfLit(FLAME_CORE, true));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [bx, , bz] = f.at(Math.cos(a) * metres(3.2), metres(0.35), Math.sin(a) * metres(2.4));
    m.box(bx, metres(0.35), bz, metres(0.25), metres(0.85), metres(0.25), BRONZE, f.yaw);
  }
  return ARC_TOP;
}

const inside = (frame: PlaceFrame, x: number, z: number, pad = 0.2): boolean =>
  [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx, dz]) => inFootprint([x + dx!, z + dz!], frame.rings));

/** Three-level visitable interior: Vault & Eternal Flame, Attic Museum Hall, and 50 m Rooftop Terrace by stairs. */
export function arcDeTriompheFixtures(frame: PlaceFrame): FloorFixtures[] {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const midZ = (z0 + z1) / 2, cx = (x0 + x1) / 2;

  // Floor 0: Memorial vault with Tomb of the Unknown Soldier, Eternal Flame, and stair entrance.
  const f0 = citySolids();
  if (inside(frame, cx, midZ + 1.2, 0.45)) {
    f0.box(cx, FLOOR, midZ + 1.2, 1.4, 0.14, 0.9, BRONZE);
    lathe(f0, cx, midZ + 1.2, [[0.22, FLOOR + 0.14], [0.05, FLOOR + 0.65]], 8, selfLit(FLAME_OUTER, true));
  }
  if (inside(frame, x0 + 1.6, midZ - 1.2, 0.35)) {
    f0.box(x0 + 1.6, FLOOR, midZ - 1.2, 1.4, 0.72, 0.48, LOOK.oak);
    f0.box(x0 + 1.6, FLOOR + 0.72, midZ - 1.2, 1.46, 0.05, 0.54, TRIM);
  }

  // Floor 1 (36 m): Attic exhibition hall (relief casts, Place de l'Etoile model, archival vitrines).
  const f1 = citySolids();
  if (inside(frame, cx, midZ + 1.25, 0.45)) {
    f1.box(cx, FLOOR, midZ + 1.25, 1.8, 0.68, 1.0, LOOK.oak);
    f1.box(cx, FLOOR + 0.68, midZ + 1.25, 1.5, 0.25, 0.75, TRIM);
  }
  for (const sx of [cx - 2.6, cx + 2.6]) {
    if (inside(frame, sx, midZ - 1.2, 0.35)) {
      f1.box(sx, FLOOR, midZ - 1.2, 1.2, 1.35, 0.28, RELIEF);
      f1.box(sx, FLOOR + 1.35, midZ - 1.2, 0.32, 0.14, 0.18, illuminated(LOOK.lamp, true));
    }
  }

  // Floor 2 (48.6 m): Open-air panoramic rooftop terrace overlooking all 12 Etoile avenues.
  const f2 = citySolids();
  for (const sx of [-3.0, 0, 3.0]) {
    for (const side of [-1, 1]) {
      const oz = midZ + side * 1.45;
      if (!inside(frame, sx, oz, 0.3)) continue;
      // Bronze orientation tables pointing along the Champs-Elysees and the twelve avenues.
      f2.box(sx, FLOOR, oz, 0.75, 0.68, 0.36, TRIM);
      f2.box(sx, FLOOR + 0.68, oz, 0.78, 0.05, 0.38, BRONZE);
    }
  }

  return [
    { faces: f0.faces, labels: [{ name: "Tombe du Soldat Inconnu", at: [cx, 1.0, midZ + 1.2] }, { name: "Escalier (284 marches)", at: [x0 + 1.6, 1.1, midZ - 1.1] }] },
    { faces: f1.faces, labels: [{ name: "Musee de l'Arc (36 m)", at: [cx, 1.2, midZ + 1.2] }] },
    { faces: f2.faces, labels: [{ name: "Terrasse Panoramique (50 m)", at: [cx, 1.2, midZ + 1.4] }] },
  ];
}

const SPARES: readonly (readonly (readonly [string, string])[])[] = [
  [["reception", "Vestibule du Pilier"], ["waiting", "Voute du Souvenir"], ["waiting", "Flamme Eternelle"]],
  [["hall", "Salle des Palmes"], ["archive", "Galerie de l'Attique"], ["hall", "Salle des Boucliers"]],
  [["waiting", "Vue Champs-Elysees"], ["waiting", "Vue Grande Armee"], ["waiting", "Vue Tour Eiffel"], ["waiting", "Vue Montmartre"]],
];

/** Bespoke MapLandmark for Arc de Triomphe: 50 m triumphal arch, 3 floors, rooftop terrace reachable by stairs. */
export const ARC_DE_TRIOMPHE: MapLandmark = {
  top: ARC_TOP + 1,
  noRoofName: true,
  draw: drawArcDeTriomphe,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    const allPeople = own.flat().flatMap((r) => r.people);
    const terraceStaff = allPeople.filter((p) => /guide|terrace|belvedere/i.test(p.role ?? ""));
    const museumStaff = allPeople.filter((p) => !terraceStaff.includes(p));
    return {
      floors: [
        [room("reception", "Voute & Billetterie", 2), room("waiting", "Tombe du Soldat Inconnu", 2)],
        [{ type: "hall", name: "Musee de l'Arc (36 m)", people: museumStaff, share: 3 }, room("archive", "Salle de l'Attique", 2)],
        [{ type: "waiting", name: "Terrasse Panoramique (50 m)", people: terraceStaff, share: 3 }, room("waiting", "Belvedere de l'Etoile", 2)],
      ],
      spare(floor, slot) {
        const list = SPARES[Math.min(floor, SPARES.length - 1)]!;
        const [type, name] = list[slot % list.length]!;
        return room(type, name);
      },
      storeys: 3,
      eave: metres(12),
      levels: [0.34, ARC_MUSEUM_Y, ARC_TERRACE_Y, ARC_TOP + metres(2)],
      ceilings: [metres(16), metres(44), ARC_TOP + metres(2)],
      guestFloor: 2,
      axis: u,
      hall: { width: 3.4, through: b.centre },
      finish: LOOK.finish,
      what: "Arc de Triomphe de l'Etoile (50 m): triumphal arch, reliefs, Eternal Flame, attic museum and rooftop terrace by stairs",
      fixtures: arcDeTriompheFixtures,
    };
  },
};
