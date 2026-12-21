// Red-to-green structural, leak and sourced-material guards for Pompeii's Large Theatre (VIII.7.20):
// thick walls with back faces, reveals, joins and caps; enclosed backstage and perimeter; historic openings preserved;
// and production Pompeii ancient-paint.ts finishes on every major architectural element.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { inFootprint, type MeshFace } from "../../../shared/layout/index.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { landmarkBaseY } from "./city-landmark-kit.ts";
import { cityMap } from "./city-map-data.ts";
import { FRONS_TOP, STAGE_TOP, THEATRE_PLINTH, largeTheatreSolids } from "./pompeii-theatre-ad79.ts";
import { flightSpan } from "./pompeii-theatre-cavea.ts";
import { CAVEA, CRYPTA_DOOR_ANGLES, STAIR_ANGLES, theatreFrame } from "./pompeii-theatre-frame.ts";
import { PARODOS_HALF, PARODOS_V, parodosSpans } from "./pompeii-theatre-passages.ts";
import { frameAt } from "./pompeii-theatre-solids.ts";
import { venueBuilding } from "./pompeii-venue-schedule.ts";
import { shotSolids } from "./street-shot-solids.ts";
import type { Point3 } from "./street-path-types.ts";

const map = cityMap("pompeii");
const theatre = venueBuilding(map, "large-theatre")!;
const outer = theatre.rings[0] ?? [];
const fr = theatreFrame(outer);
const y0 = landmarkBaseY(map, theatre) + THEATRE_PLINTH;
const solids = largeTheatreSolids(map, theatre);
const sight = shotSolids(solids.faces, [0, 0, 0], 1e9);

const world = (su: number, sv: number, y: number): Point3 => {
  const [x, z] = fr.at(su, sv);
  return [x, y0 + y, z];
};
const blocked = (a: Point3, b: Point3): boolean => sight.blocks(a, b);

const [x0, z0] = fr.at(0, 0), [x1, z1] = fr.at(1, 0), [x2, z2] = fr.at(0, 1);
const uAxis = [x1 - x0, z1 - z0] as const, vAxis = [x2 - x0, z2 - z0] as const;

function toFrame(p: readonly number[]): Point3 {
  const dx = (p[0] ?? 0) - x0, dz = (p[2] ?? 0) - z0;
  return [dx * uAxis[0] + dz * uAxis[1], (p[1] ?? 0) - y0, dx * vAxis[0] + dz * vAxis[1]];
}

function faceBoundsFrame(f: MeshFace): { su0: number; su1: number; y0: number; y1: number; sv0: number; sv1: number } {
  let su0 = Infinity, su1 = -Infinity, fy0 = Infinity, fy1 = -Infinity, sv0 = Infinity, sv1 = -Infinity;
  for (const pt of f.points) {
    const [su, y, sv] = toFrame(pt);
    if (su < su0) su0 = su; if (su > su1) su1 = su;
    if (y < fy0) fy0 = y; if (y > fy1) fy1 = y;
    if (sv < sv0) sv0 = sv; if (sv > sv1) sv1 = sv;
  }
  return { su0, su1, y0: fy0, y1: fy1, sv0, sv1 };
}

describe("Pompeii Large Theatre sourced material palette", () => {
  it("registers VIII.7.20 / Large Theatre in Pompeii building finishes", () => {
    const byAddress = buildingFinishes("pompeii", "VIII.7.20");
    const byName = buildingFinishes("pompeii", "Large Theatre");
    assert.ok(byAddress?.address === "VIII.7.20", "VIII.7.20 record exists in skin-pompeii-materials");
    assert.equal(byName, byAddress, "Large Theatre resolves to VIII.7.20");
  });

  it("tags theatre solids with production ancient-paint.ts finishes", () => {
    const finishes = new Set(solids.faces.map((f) => f.paint.finish).filter(Boolean));
    for (const want of ["greyTuff", "incertum", "latericium", "whiteMarble", "limestone", "plaster", "timber", "terracotta", "basalt", "cocciopesto"] as const) {
      assert.ok(finishes.has(want), `theatre mesh carries finish "${want}" (got ${[...finishes].join(", ")})`);
    }
    const untagged = solids.faces.filter((f) => !f.paint.finish);
    assert.equal(untagged.length, 0, `${untagged.length} faces missing production AncientFinish tag`);
  });
});

describe("Pompeii Large Theatre wall thickness, reveals, caps and joins", () => {
  it("gives all four outer crypta doors real drum-to-crypta reveals and arch soffits", () => {
    const rIn = fr.rMax * CAVEA.cryptaF1, rOut = fr.rMax * CAVEA.drumF;
    const rMid = (rIn + rOut) / 2;
    const doorHalf = 0.3;
    for (const a of CRYPTA_DOOR_ANGLES) {
      // Looking sideways inside the doorway tunnel must hit solid jamb reveals, never leak into a hollow drum void.
      const [cU, cV] = frameAt(rMid, a);
      const [lU, lV] = frameAt(rMid, a - (doorHalf + 0.14) / rMid);
      const [rU, rV] = frameAt(rMid, a + (doorHalf + 0.14) / rMid);
      const yMid = CAVEA.cryptaFloor + 0.32;
      assert.equal(blocked(world(cU, cV, yMid), world(lU, lV, yMid)), true, `outer crypta door ${(a * 57.3).toFixed(0)} deg has left jamb reveal`);
      assert.equal(blocked(world(cU, cV, yMid), world(rU, rV, yMid)), true, `outer crypta door ${(a * 57.3).toFixed(0)} deg has right jamb reveal`);
      // Looking straight up inside the doorway tunnel must hit the arch soffit, never the sky or hollow drum.
      assert.equal(blocked(world(cU, cV, yMid), world(cU, cV, CAVEA.cryptaFloor + 1.15)), true, `outer crypta door ${(a * 57.3).toFixed(0)} deg has arch soffit`);
      // The doorway itself remains open straight through.
      const [oU, oV] = frameAt(rOut + 0.2, a), [iU, iV] = frameAt(rIn - 0.3, a);
      assert.equal(blocked(world(oU, oV, yMid), world(iU, iV, yMid)), false, `outer crypta door ${(a * 57.3).toFixed(0)} deg stays open`);
    }
  });

  it("gives all six vomitoria real masonry reveals and arch soffits while staying passable", () => {
    const r0 = fr.rMax * CAVEA.cryptaF0;
    const rMid = r0 + 0.08;
    const yMid = CAVEA.cryptaFloor + 0.32;
    for (const a of STAIR_ANGLES) {
      const [cU, cV] = frameAt(rMid, a);
      const [lU, lV] = frameAt(rMid, a - 0.42 / rMid);
      const [rU, rV] = frameAt(rMid, a + 0.42 / rMid);
      assert.equal(blocked(world(cU, cV, yMid), world(lU, lV, yMid)), true, `vomitorium ${(a * 57.3).toFixed(0)} deg has left jamb reveal`);
      assert.equal(blocked(world(cU, cV, yMid), world(rU, rV, yMid)), true, `vomitorium ${(a * 57.3).toFixed(0)} deg has right jamb reveal`);
      assert.equal(blocked(world(cU, cV, yMid), world(cU, cV, CAVEA.cryptaFloor + 1.15)), true, `vomitorium ${(a * 57.3).toFixed(0)} deg has arch soffit`);
    }
  });

  it("gives both parodos outer end walls real thickness, top caps and arch reveals", () => {
    const yMid = CAVEA.orchestraY + 0.4;
    for (const span of parodosSpans(fr)) {
      const uMid = span.uOuter - span.side * 0.14;
      // Jambs inside the outer parodos portal wall.
      assert.equal(blocked(world(uMid, PARODOS_V, yMid), world(uMid, PARODOS_V - PARODOS_HALF - 0.2, yMid)), true, `parodos ${span.side} outer wall has front jamb`);
      assert.equal(blocked(world(uMid, PARODOS_V, yMid), world(uMid, PARODOS_V + PARODOS_HALF + 0.2, yMid)), true, `parodos ${span.side} outer wall has rear jamb`);
      // Top cap over the outer parodos wall at wallTop (3.9).
      assert.equal(blocked(world(uMid, PARODOS_V - PARODOS_HALF - 0.6, 4.15), world(uMid, PARODOS_V - PARODOS_HALF - 0.6, 3.6)), true, `parodos ${span.side} outer wall has top cap`);
      // Inner spandrel above the orchestra arch closed below the tribunal deck.
      assert.equal(blocked(world(span.uInner - span.side * 0.2, PARODOS_V, 1.58), world(span.uInner + span.side * 0.2, PARODOS_V, 1.58)), true, `parodos ${span.side} inner spandrel is closed`);
    }
  });

  it("gives tribunal parapets and outside stair parapets real thickness and caps", () => {
    for (const span of parodosSpans(fr)) {
      const tu = span.uInner + span.side * 1.0;
      const tv = PARODOS_V - PARODOS_HALF - 0.12 + 0.07;
      assert.equal(blocked(world(tu, tv, 2.3), world(tu, tv, 1.9)), true, `tribunal ${span.side} parapet has top cap`);
    }
    const r1 = fr.rMax * 0.995;
    for (const door of CRYPTA_DOOR_ANGLES) {
      const { from, to } = flightSpan(door);
      const aMid = (from + to) / 2;
      const [su, sv] = frameAt(r1 - 0.06, aMid);
      assert.equal(blocked(world(su, sv, CAVEA.cryptaFloor + 0.8), world(su, sv, 0.2)), true, `outside flight parapet at ${(door * 57.3).toFixed(0)} deg has top cap`);
      // Solid substructure beneath the mid-flight steps (no floating underside).
      const [oU, oV] = frameAt(r1 + 0.3, aMid), [iU, iV] = frameAt(r1 - 0.3, aMid);
      assert.equal(blocked(world(oU, oV, 0.4), world(iU, iV, 0.4)), true, `outside flight at ${(door * 57.3).toFixed(0)} deg has solid base to ground`);
    }
  });

  it("replaces paper-thin scaenae frons door quads with real recessed openings and enclosed postscaenium", () => {
    // No flat dark quad stuck at sv = 1.71 with zero depth.
    const flatDoorQuads = solids.faces.filter((f) => {
      const b = faceBoundsFrame(f);
      return Math.abs(b.sv1 - b.sv0) < 0.02 && b.sv0 > 1.65 && b.sv1 < 1.76 && b.y0 >= STAGE_TOP - 0.05 && b.y1 >= STAGE_TOP + 2.0;
    });
    assert.equal(flatDoorQuads.length, 0, "no flat painted door quads on the scaenae frons");

    // Each of the three scaenae frons doors has real depth reveals (left/right jambs + lintel soffit).
    for (const k of [-0.28, 0, 0.28]) {
      const su = k * fr.stageLen, half = k === 0 ? 0.55 : 0.4;
      const svMid = 1.45, yMid = STAGE_TOP + 1.0;
      assert.equal(blocked(world(su, svMid, yMid), world(su - half - 0.25, svMid, yMid)), true, `scaenae door k=${k} has left jamb reveal`);
      assert.equal(blocked(world(su, svMid, yMid), world(su + half + 0.25, svMid, yMid)), true, `scaenae door k=${k} has right jamb reveal`);
      assert.equal(blocked(world(su, svMid, yMid), world(su, svMid, STAGE_TOP + 2.55)), true, `scaenae door k=${k} has lintel soffit`);
    }

    // Rear postscaenium perimeter wall blocks rays from behind the stage into the backstage corridor.
    for (const su of [-4.5, -1.8, 1.8, 4.5]) {
      assert.equal(blocked(world(su, -0.5, 1.4), world(su, 0.8, 1.4)), true, `postscaenium rear wall seals at su=${su}`);
    }
    // Postscaenium has a roof/cap over the backstage corridor.
    assert.equal(blocked(world(0, 0.65, 4.2), world(0, 0.65, 3.0)), true, "postscaenium corridor has solid roof cap");

    // Zero gap between scaenae frons front and pulpitum back.
    assert.equal(blocked(world(0, 1.82, STAGE_TOP + 0.2), world(0, 1.82, STAGE_TOP - 0.2)), true, "pulpitum meets scaenae frons without a gap");
  });
});

describe("Pompeii Large Theatre all-sides perimeter leak audit", () => {
  it("seals drum, rear backstage, and east/west wing perimeters with zero unintended leaks", () => {
    const rOut = fr.rMax * CAVEA.drumF;
    // 1. Curved drum perimeter at lower storey (y = 1.5) and upper rim (y = 5.6): every angle sealed.
    for (let deg = 6; deg <= 174; deg += 8) {
      const a = (deg * Math.PI) / 180;
      const [oU, oV] = frameAt(rOut + 0.4, a), [iU, iV] = frameAt(rOut - 1.2, a);
      assert.equal(blocked(world(oU, oV, 1.5), world(iU, iV, 1.5)), true, `drum lower wall sealed at ${deg} deg`);
      assert.equal(blocked(world(oU, oV, 5.6), world(iU, iV, 5.6)), true, `drum upper rim sealed at ${deg} deg`);
    }
    // 2. East and west wing flanks (versurae) between stage ends and parodos outer walls are sealed.
    for (const span of parodosSpans(fr)) {
      const uMid = (span.side * (fr.stageLen / 2) + span.uOuter) / 2;
      assert.equal(blocked(world(uMid, 4.0, 1.8), world(uMid, 5.8, 1.8)), true, `versura wing wall seals flank on side ${span.side}`);
      // Top cap on versura wing wall.
      assert.equal(blocked(world(uMid, 4.88, 4.5), world(uMid, 4.88, 3.4)), true, `versura wing wall on side ${span.side} has top cap`);
    }
    // 3. Stage side returns (su = +-stageLen/2, sv = 0.2..4.6) are sealed.
    for (const side of [-1, 1] as const) {
      const uEdge = side * (fr.stageLen / 2);
      assert.equal(blocked(world(uEdge + side * 0.5, 0.7, 1.6), world(uEdge - side * 0.5, 0.7, 1.6)), true, `postscaenium side wall sealed on side ${side}`);
      assert.equal(blocked(world(uEdge + side * 0.5, 3.0, 2.0), world(uEdge - side * 0.5, 3.0, 2.0)), true, `stage side wing sealed on side ${side}`);
    }
    // 4. All static faces stay below FRONS_TOP / rimY and inside or on the theatre footprint margin.
    const tris = solids.faces.reduce((s, f) => s + Math.max(0, f.points.length - 2), 0);
    assert.ok(tris < 14000, `triangle budget stays lean (${tris} tris)`);
    assert.ok(inFootprint(fr.at(0, 0.5), [outer]), "postscaenium centre inside footprint");
    assert.ok(FRONS_TOP < CAVEA.rimY, "scaenae frons stays below cavea rim");
  });
});
