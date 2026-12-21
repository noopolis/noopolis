// Scene guards for the sacred archaeology lane. They read only the built Pompeii scene (cutaway meshes and labels),
// so they fail on the old proxy statues and unlabelled boxes, not only on the new record modules.
import { describe, expect, it } from "vitest";
import { floorInWorld, isFramed, type MeshFace } from "../../../shared/layout/index.ts";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { isisToUv } from "./pompeii-landmark-isis.ts";

interface Box { u: readonly [number, number]; v: readonly [number, number] }

const STATUS_TAG = /\[(attested|inferred|reconstructed)[\],]/;
// Cutaway floor sits 0.14 scene units above floor.base for every Pompeii sanctuary cutaway.
const FLOOR_LIFT = 0.14;

/** Faces whose centroid is inside the Isis-local box and whose top is above minYM metres over the cutaway floor. */
function facesAbove(faces: readonly MeshFace[], baseY: number, box: Box, minYM: number): MeshFace[] {
  return faces.filter((f) => {
    if (f.points.length < 3) return false;
    const uv = f.points.map((p) => isisToUv([p[0] ?? 0, p[2] ?? 0]));
    const cu = uv.reduce((s, p) => s + p[0], 0) / uv.length;
    const cv = uv.reduce((s, p) => s + p[1], 0) / uv.length;
    const top = Math.max(...f.points.map((p) => ((p[1] ?? 0) - baseY) * M));
    return cu >= box.u[0] && cu <= box.u[1] && cv >= box.v[0] && cv <= box.v[1] && top > minYM;
  });
}

describe("Pompeii sacred scene", () => {
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const place = (name: string) => {
    const hit = [...scene.buildings.values()].find((b) => b.name === name);
    if (!hit || !isFramed(hit)) throw new Error(`no framed place ${name}`);
    return hit;
  };

  describe("Temple of Isis cutaway", () => {
    const frame = place("Temple of Isis");
    const floor = floorInWorld(frame, 0);
    const baseY = floor.base + FLOOR_LIFT;
    // Cella rear base: top at 2.15 + 1.83 m (six feet, Mau 1899), carrying two attested 0.35 m tufa pedestals.
    // The northern pedestal carries the explicitly [reconstructed] Isis cult statue; the southern companion
    // pedestal and centre of the base carry no statue (no cult image was found in the cella).
    const CELLA_BASE_TOP_M = 2.15 + 1.83;
    const CELLA_PEDESTAL_TOP_M = CELLA_BASE_TOP_M + 0.35;

    it("draws the reconstructed cult Isis on the north cella pedestal while keeping the south pedestal and centre empty", () => {
      const northCult = facesAbove(floor.faces, baseY, { u: [-5.0, -4.1], v: [-1.4, -0.4] }, CELLA_PEDESTAL_TOP_M + 0.15);
      const southCompanion = facesAbove(floor.faces, baseY, { u: [-5.0, -4.1], v: [0.4, 1.4] }, CELLA_PEDESTAL_TOP_M + 0.15);
      const centre = facesAbove(floor.faces, baseY, { u: [-5.0, -4.2], v: [-0.4, 0.4] }, CELLA_BASE_TOP_M + 0.15);
      console.info(`cella north cult faces: ${northCult.length}, south companion: ${southCompanion.length}, centre: ${centre.length}`);
      expect(northCult.length, "reconstructed Isis cult statue on north cella pedestal").toBeGreaterThan(20);
      expect(southCompanion, "south companion pedestal stays empty (image lost)").toHaveLength(0);
      expect(centre, "no centred Naples 976 proxy on the cella base").toHaveLength(0);
    });

    it("draws the Isis statue at the north-west end of the west portico, where Mau and the photo captions put it", () => {
      const nw = facesAbove(floor.faces, baseY, { u: [-11.95, -11.0], v: [-9.8, -8.9] }, 1.2);
      console.info(`NW pedestal figure faces: ${nw.length}`);
      expect(nw.length, "no statue faces at the NW portico pedestal").toBeGreaterThan(20);
    });

    it("keeps the north-east end of the portico free of a statue (regression guard: also passes on the base)", () => {
      const ne = facesAbove(floor.faces, baseY, { u: [11.0, 11.95], v: [-9.8, -8.9] }, 1.2);
      console.info(`NE corner faces above 1.2 m: ${ne.length}`);
      // One architectural face (the corner pilaster) reaches 1.2 m there; a statue adds 20 or more.
      expect(ne.length).toBeLessThan(5);
    });

    it("draws the Venus at the south-west end of the west portico", () => {
      const sw = facesAbove(floor.faces, baseY, { u: [-11.95, -11.0], v: [8.1, 8.9] }, 1.2);
      console.info(`SW pedestal figure faces: ${sw.length}`);
      expect(sw.length, "no statue faces at the SW portico pedestal").toBeGreaterThan(20);
    });

    it("tags every statue label with its evidence status and names the portico find by inventory number", () => {
      const names = floor.labels.map((l) => l.name);
      const tagged = names.filter((n) => STATUS_TAG.test(n));
      console.info(`Isis labels: ${JSON.stringify(tagged)}`);
      expect(tagged.length, "statue labels carrying [attested|inferred|reconstructed]").toBeGreaterThanOrEqual(4);
      expect(names.some((n) => /MANN 976\)? \[attested\]/.test(n))).toBe(true);
      expect(names.some((n) => /Isis/.test(n) && /\[reconstructed\]/.test(n) && !/MANN 976/.test(n))).toBe(true);
    });
  });

  describe("Temple of Apollo cutaway", () => {
    const labels = floorInWorld(place("Temple of Apollo"), 0).labels.map((l) => l.name);

    it("labels the court statues as inferred placements, not as finds", () => {
      console.info(`Apollo labels: ${JSON.stringify(labels.filter((n) => STATUS_TAG.test(n)))}`);
      expect(labels.some((n) => /Apollo/.test(n) && /\[inferred\]/.test(n))).toBe(true);
      expect(labels.some((n) => /Diana/.test(n) && /\[inferred\]/.test(n))).toBe(true);
    });

    it("marks the lost cella image as a lost image, not a statue", () => {
      expect(labels.some((n) => /image lost/.test(n) && /\[attested\]/.test(n))).toBe(true);
    });
  });
});
