import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { cityMap, type CityMap } from "./city-map-data.ts";
import { paintHouseSolids } from "./ancient-paintings-house.ts";
import {
  applyPaintingsToSolids, extractSurfacesFromSolids, inscriptionSlotUv,
  makeFloorSurface, makeWallSurface, paintFloorSurface, paintInscriptionOnWall, paintWallSurface,
} from "./ancient-paintings-kit.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { cityPaintingsData, hasCityPaintings, resolveCityPaintings } from "./ancient-paintings-registry.ts";
import {
  PaintingAtlasLayer, isSafeInscription, isSafePaintingText, isValidShippedCredit,
  type InscriptionRecord,
} from "./ancient-paintings-types.ts";
import { POMPEII_PAINTINGS_ATLAS_LICENCE, POMPEII_PAINTING_CREDITS, POMPEII_PAINTING_REJECTED } from "./pompeii-paintings-credits.ts";
import { POMPEII_EXCLUDED_ADDRESSES, POMPEII_INSCRIPTIONS } from "./pompeii-paintings-inscriptions.ts";
import { POMPEII_PAINTINGS_DATA } from "./pompeii-paintings-rooms.ts";

const pompeiiMap = cityMap("pompeii");

describe("ancient paintings kit: Pompeii placements, safety, credits, and surface interface", () => {
  it("places every attested Pompeii inscription at its recorded address and landmark without overlap", () => {
    const placed = resolveCityPaintings(pompeiiMap);
    expect(placed).not.toBeNull();
    expect(placed!.inscriptions).toHaveLength(POMPEII_INSCRIPTIONS.length);
    const byId = new Map(placed!.inscriptions.map((entry) => [entry.record.id, entry]));
    for (const rec of POMPEII_INSCRIPTIONS) {
      const hit = byId.get(rec.id);
      expect(hit, `Missing placed inscription ${rec.id}`).toBeDefined();
      expect(hit!.buildingIndex).toBeGreaterThanOrEqual(0);
      expect(hit!.quad.address).toBe(rec.address);
      expect(hit!.quad.recordId).toBe(rec.id);
    }
    expect(byId.get("CIL IV 113")!.buildingName).toBe("Building of Eumachia");
    expect(byId.get("CIL IV 1904")!.buildingName).toBe("Basilica of Pompeii");
    expect(byId.get("CIL IV 230")!.buildingName).toBe("Casa col Cave canem");
    expect(byId.get("CIL IV 230")!.quad.normal[2]).toBeGreaterThan(0.75);
    expect(byId.get("CIL IV 235")!.quad.normal[2]).toBeGreaterThan(0.75);
    expect(byId.get("CIL IV 119")!.buildingName).toBe("Forum Baths");
    expect(byId.get("CIL IV 183")!.buildingName).toBe("Macellum");
    expect(byId.get("CIL IV 117")!.buildingName).toBe("Temple of Fortuna Augusta");
    expect(byId.get("CIL IV 875")!.buildingName).toBe("Bakery of Modestus");
    expect(byId.get("CIL IV 2487")!.buildingName).toBe("Amphitheatre of Pompeii");

    // Multiple inscriptions on the same wall (e.g. Basilica or Eumachia) must occupy distinct world centers.
    const eumachia1 = byId.get("CIL IV 113")!.worldPos;
    const eumachia2 = byId.get("CIL IV 710")!.worldPos;
    expect(Math.hypot(eumachia1[0] - eumachia2[0], eumachia1[1] - eumachia2[1])).toBeGreaterThan(0.5);
  });

  it("places zero sexual content and restricts Lupanar (VII.12.18-20) strictly to neutral plaster", () => {
    const placed = resolveCityPaintings(pompeiiMap)!;
    for (const ins of placed.inscriptions) {
      expect(POMPEII_EXCLUDED_ADDRESSES.has(ins.record.address.toUpperCase())).toBe(false);
      expect(isSafePaintingText(`${ins.record.text} ${ins.record.translation}`)).toBe(true);
    }
    const lupanarQuads = placed.quads.filter((q) => POMPEII_EXCLUDED_ADDRESSES.has(q.address.toUpperCase()));
    expect(lupanarQuads).toHaveLength(0);
    expect(POMPEII_EXCLUDED_ADDRESSES.has("VII.4.42")).toBe(true);

    // Synthetic excluded / sexual inputs must be rejected or downgraded by the kit.
    const blockedRec: InscriptionRecord = {
      id: "SYNTH-LUPANAR-1", kind: "graffito", text: "HIC EGO PUELLAS", translation: "Brothel graffiti test",
      address: "VII.12.18", plodId: "urn:p-lod:id:r7-i12-p18", lon: 14.486796, lat: 40.750249,
      wallFace: "Lupanar cell wall", paint: "scratched_graffito", district: true, source: "test", licence: "PD", status: "excavated",
    };
    expect(isSafeInscription(blockedRec, POMPEII_EXCLUDED_ADDRESSES)).toBe(false);
    expect(paintInscriptionOnWall([0, 0], [3, 0], [0, 1], 1, blockedRec, 0, 1, "room", true, POMPEII_EXCLUDED_ADDRESSES)).toBeNull();

    const eroticText: InscriptionRecord = {
      ...blockedRec, id: "SYNTH-EROTIC-2", address: "VI.8.5", text: "PRIAPUS EROTIC PANEL", translation: "Erotic scene",
    };
    expect(isSafeInscription(eroticText, POMPEII_EXCLUDED_ADDRESSES)).toBe(false);
    expect(paintInscriptionOnWall([0, 0], [3, 0], [0, 1], 1, eroticText, 0, 1, "room", true, POMPEII_EXCLUDED_ADDRESSES)).toBeNull();

    const wall = makeWallSurface("r7-i12-p18/a/wall/0", [0, 0], [2, 0], [0, 1], 0, 2, true)!;
    const paintedWall = paintWallSurface(wall, {
      surfaceId: wall.surfaceId, address: "VII.12.18", style: "fourth-red-yellow",
      insetArtwork: PaintingAtlasLayer.artworkZeusHera, status: "excavated", source: "test", notes: "brothel panel",
    }, 561, "room", POMPEII_EXCLUDED_ADDRESSES);
    expect(paintedWall).toHaveLength(1);
    expect(paintedWall[0]!.layer).toBe(PaintingAtlasLayer.plasterNeutralDado);

    const floor = makeFloorSurface("r7-i12-p18/a/floor", 0, 0, 0, 2, 2, [1, 0], [0, 1], true)!;
    const paintedFloor = paintFloorSurface(floor, {
      surfaceId: floor.surfaceId, address: "VII.12.18", kind: "emblema",
      emblema: PaintingAtlasLayer.artworkCaveCanem, status: "excavated", source: "test", notes: "brothel floor",
    }, 561, "room", POMPEII_EXCLUDED_ADDRESSES);
    expect(paintedFloor).toHaveLength(1);
    expect(paintedFloor[0]!.layer).toBe(PaintingAtlasLayer.floorCocciopesto);
  });

  it("records a valid licence and credit for every shipped atlas layer and logs rejected images", () => {
    expect(POMPEII_PAINTING_CREDITS).toHaveLength(20);
    const seen = new Set<number>();
    for (const credit of POMPEII_PAINTING_CREDITS) {
      expect(seen.has(credit.layer)).toBe(false);
      seen.add(credit.layer);
      expect(isValidShippedCredit(credit), `Invalid credit on layer ${credit.layer}`).toBe(true);
    }
    for (let layer = 0; layer < 20; layer++) expect(seen.has(layer)).toBe(true);

    const caveCanem = POMPEII_PAINTING_CREDITS.find((c) => c.layer === PaintingAtlasLayer.artworkCaveCanem)!;
    expect(caveCanem.origin).toBe("repainted");
    expect(POMPEII_PAINTING_REJECTED.some((r) => r.candidate.includes("tragic-poet-cave-canem.jpg"))).toBe(true);

    // Layer 12 (Achilles & Briseis) credits Sailko under CC BY-SA 3.0 with original Commons URL, licence link and changes.
    const achilles = POMPEII_PAINTING_CREDITS.find((c) => c.layer === PaintingAtlasLayer.artworkAchillesBriseis)!;
    expect(achilles.author).toBe("Sailko");
    expect(achilles.licence).toBe("CC BY-SA 3.0");
    expect(achilles.licenceUrl).toBe("https://creativecommons.org/licenses/by-sa/3.0/");
    expect(achilles.sourceUrl).toContain("File:Achille_costretto_a_cedere_briseide_a_ad_agamennone,_9105,_01.JPG");
    expect(achilles.changes).toContain("crop");
    expect(achilles.changes).toContain("KTX2 layer 12");
    expect(POMPEII_PAINTINGS_ATLAS_LICENCE).toContain("CC BY-SA 3.0");
    expect(POMPEII_PAINTINGS_ATLAS_LICENCE).toContain("Sailko");
    expect(pompeiiMap.attribution).toContain("Sailko, CC BY-SA 3.0");
    expect(pompeiiMap.attribution).toContain("https://creativecommons.org/licenses/by-sa/3.0/");
    expect(pompeiiMap.attribution).toContain("crop, KTX2 layer 12");
    // NC and ND licences stay rejected.
    expect(isValidShippedCredit({ ...achilles, licence: "CC BY-NC 4.0" })).toBe(false);
    expect(isValidShippedCredit({ ...achilles, licence: "CC BY-ND 4.0" })).toBe(false);

    // Layer 14 (Admetus & Alcestis) uses Gary Todd's Flickr Public Domain Mark photo, not the newspaper upload.
    const admetus = POMPEII_PAINTING_CREDITS.find((c) => c.layer === PaintingAtlasLayer.artworkAdmetusAlcestis)!;
    expect(admetus.author).toContain("Gary Todd");
    expect(admetus.licence).toBe("Public domain");
    expect(admetus.sourceUrl).toContain("48452647967");
    expect(admetus.sourceUrl).not.toContain("alcesti_e_admeto2");
    expect(POMPEII_PAINTING_REJECTED.some((r) => r.candidate.includes("alcesti e admeto2"))).toBe(true);
  });

  it("orients wall inscriptions and Cave Canem floor left-to-right and front-facing without mirroring", () => {
    const rec = POMPEII_INSCRIPTIONS[9]!; // CIL IV 113
    const quad = paintInscriptionOnWall([-2, 0], [2, 0], [0, 1], 1, rec, 9, 766, "street", false, POMPEII_EXCLUDED_ADDRESSES)!;
    const [bl, br, , tl] = quad.corners;
    const r = [br[0] - bl[0], br[1] - bl[1], br[2] - bl[2]] as const;
    const u = [tl[0] - bl[0], tl[1] - bl[1], tl[2] - bl[2]] as const;
    const cx = r[1] * u[2] - r[2] * u[1];
    const cy = r[2] * u[0] - r[0] * u[2];
    const cz = r[0] * u[1] - r[1] * u[0];
    // Right x Up must point along +normal = (0, 0, +1), so text reads left-to-right from the street.
    expect(cx * quad.normal[0] + cy * quad.normal[1] + cz * quad.normal[2]).toBeGreaterThan(0);
    // Slot UV places bottom at larger v (vBot > vTop) for canvas flipY=false.
    const [u0, v0, u1, v1] = inscriptionSlotUv(9);
    expect(quad.uv).toEqual([u0, v1, u1, v0]);
    expect(quad.uv[1]).toBeGreaterThan(quad.uv[3]);

    const placed = resolveCityPaintings(pompeiiMap)!;
    const caveQuad = placed.quads.find((q) => q.recordId === "r6-i8-p5/1/cave-canem");
    expect(caveQuad).toBeDefined();
    expect(caveQuad!.layer).toBe(PaintingAtlasLayer.artworkCaveCanem);
    const [fbl, fbr, , ftl] = caveQuad!.corners;
    const fr = [fbr[0] - fbl[0], 0, fbr[2] - fbl[2]] as const;
    const fu = [ftl[0] - fbl[0], 0, ftl[2] - fbl[2]] as const;
    // On a floor (y up), right x forward = (fr.z*fu.x - fr.x*fu.z) in +Y.
    expect(fr[2] * fu[0] - fr[0] * fu[2]).toBeGreaterThan(0);
  });

  it("binds House of the Tragic Poet frescoes and mosaics directly onto real housekit surface IDs", () => {
    const tpRooms = POMPEII_PAINTINGS_DATA.roomMappings.filter((m) => m.plotId === "r6-i8-p5");
    expect(tpRooms).toHaveLength(20);
    const poet = pompeiiMap.buildings.find((b) => pompeiiHouse(b)?.special === "poet");
    expect(poet).toBeDefined();
    const plan = pompeiiHouse(poet!)!;
    const realMesh = pompeiiHouseMesh(plan, true);
    const realBound = paintHouseSolids(
      realMesh,
      POMPEII_PAINTINGS_DATA.wallBindings,
      POMPEII_PAINTINGS_DATA.floorBindings,
      poet!.index,
      POMPEII_EXCLUDED_ADDRESSES,
      (p) => housePoint(plan, poet!.base, p),
    );
    expect(realBound.some((q) => q.recordId === "r6-i8-p5/1/cave-canem" && q.layer === PaintingAtlasLayer.artworkCaveCanem)).toBe(true);
    expect(realBound.some((q) => q.recordId === "r6-i8-p5/3/wall/5#artwork" && q.layer === PaintingAtlasLayer.artworkZeusHera)).toBe(true);
    expect(realBound.some((q) => q.recordId === "r6-i8-p5/3/wall/8#artwork" && q.layer === PaintingAtlasLayer.artworkAchillesBriseis)).toBe(true);
    expect(realBound.some((q) => q.recordId === "r6-i8-p5/8/wall/6#artwork" && q.layer === PaintingAtlasLayer.artworkAdmetusAlcestis)).toBe(true);
    expect(realBound.some((q) => q.recordId === "r6-i8-p5/8/floor#emblema" && q.layer === PaintingAtlasLayer.artworkChoregosMosaic)).toBe(true);
    expect(realBound.some((q) => q.recordId === "r6-i8-p5/10/wall/17#artwork" && q.layer === PaintingAtlasLayer.artworkIphigenia)).toBe(true);
    expect(realBound.some((q) => q.recordId === "r6-i8-p5/15/wall/7#artwork" && q.layer === PaintingAtlasLayer.artworkStillLife)).toBe(true);
    // Inner panel filter must exclude the outer gold frame behind it (exactly 2 bays on wall/6, 4 bays on wall/7).
    expect(realBound.filter((q) => q.recordId.startsWith("r6-i8-p5/8/wall/6"))).toHaveLength(2);
    expect(realBound.filter((q) => q.recordId.startsWith("r6-i8-p5/15/wall/7"))).toHaveLength(4);

    // Street notices on Tragic Poet exterior piers must stay clear of projecting doorway jambs.
    const jambBoxes = [...realMesh.owners.entries()]
      .filter(([oid]) => oid.endsWith("/jambs"))
      .map(([, owner]) => {
        const pts = owner.faces.flatMap((f) => f.points.map((p) => housePoint(plan, poet!.base, p)));
        return {
          minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])),
          minZ: Math.min(...pts.map((p) => p[2])), maxZ: Math.max(...pts.map((p) => p[2])),
        };
      });
    const placed = resolveCityPaintings(pompeiiMap)!;
    // Walk-in housekit floors and walls sit in sunShade/lightMap tiles; never mark them indoor-self-lit.
    expect(placed.quads.every((q) => !q.indoor)).toBe(true);
    for (const id of ["CIL IV 230", "CIL IV 235"]) {
      const ins = placed.inscriptions.find((i) => i.record.id === id);
      expect(ins).toBeDefined();
      for (const corner of ins!.quad.corners) {
        expect(jambBoxes.some((j) => corner[0] >= j.minX && corner[0] <= j.maxX && corner[2] >= j.minZ && corner[2] <= j.maxZ)).toBe(false);
      }
    }

    // Also verify generic world-space applyPaintingsToSolids contract for synthetic house solids & Lupanar guard.
    const solids = citySolids();
    solids.tag("r6-i8-p5/1/cave-canem");
    solids.face([[0, 0, 0], [2, 0, 0], [2, 0, 2.5], [0, 0, 2.5]], "#d8ceb8");
    solids.tag("r6-i8-p5/3/wall/5");
    solids.face([[0, 0, 0], [4, 0, 0], [4, 2.2, 0], [0, 2.2, 0]], "#d8ceb8");
    solids.tag("r6-i8-p5/10/wall/17");
    solids.face([[0, 0, 0], [4, 0, 0], [4, 2.2, 0], [0, 2.2, 0]], "#d8ceb8");
    solids.tag("r7-i12-p18/a/wall/0");
    solids.face([[0, 0, 0], [2.5, 0, 0], [2.5, 2.0, 0], [0, 2.0, 0]], "#d8ceb8");
    solids.tag(null);

    const surfaces = extractSurfacesFromSolids(solids, [
      "r6-i8-p5/1/cave-canem", "r6-i8-p5/3/wall/5", "r6-i8-p5/10/wall/17", "r7-i12-p18/a/wall/0",
    ], true);
    expect(surfaces).toHaveLength(4);

    const bound = applyPaintingsToSolids(
      solids,
      POMPEII_PAINTINGS_DATA.wallBindings,
      POMPEII_PAINTINGS_DATA.floorBindings,
      poet!.index,
      POMPEII_EXCLUDED_ADDRESSES,
    );
    expect(bound.some((q) => q.layer === PaintingAtlasLayer.artworkCaveCanem)).toBe(true);
    expect(bound.some((q) => q.layer === PaintingAtlasLayer.artworkZeusHera)).toBe(true);
    expect(bound.some((q) => q.layer === PaintingAtlasLayer.artworkIphigenia)).toBe(true);
    const lupanarBound = bound.filter((q) => q.recordId.startsWith("r7-i12-p18/"));
    expect(lupanarBound).toHaveLength(1);
    expect(lupanarBound[0]!.layer).toBe(PaintingAtlasLayer.plasterNeutralDado);
  });

  it("leaves Rome and Amsterdam control cities unchanged", () => {
    expect(hasCityPaintings("pompeii")).toBe(true);
    expect(hasCityPaintings("rome")).toBe(false);
    expect(hasCityPaintings("amsterdam")).toBe(false);
    expect(cityPaintingsData("rome")).toBeUndefined();
    expect(cityPaintingsData("amsterdam")).toBeUndefined();
    expect(resolveCityPaintings({ ...pompeiiMap, city: "rome" } as CityMap)).toBeNull();
    expect(resolveCityPaintings({ ...pompeiiMap, city: "amsterdam" } as CityMap)).toBeNull();
  });
});
