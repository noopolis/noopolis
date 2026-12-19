import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { cityMap, type CityMap } from "./city-map-data.ts";
import { paintHouseSolids } from "./ancient-paintings-house.ts";
import {
  PAINTED_LAYER_OFFSET, applyPaintingsToSolids, extractSurfacesFromSolids, inscriptionSlotUv,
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
    expect(byId.get("CIL X 846")!.buildingName).toBe("Temple of Isis");

    // Multiple inscriptions on the same wall (e.g. Basilica or Eumachia) must occupy distinct world centers.
    const eumachia1 = byId.get("CIL IV 113")!.worldPos;
    const eumachia2 = byId.get("CIL IV 710")!.worldPos;
    expect(Math.hypot(eumachia1[0] - eumachia2[0], eumachia1[1] - eumachia2[1])).toBeGreaterThan(0.5);
  });

  it("orders painted layer offsets and places every Pompeii inscription strictly in front of overlapping wall frescoes", () => {
    expect(PAINTED_LAYER_OFFSET.floorBase).toBeGreaterThan(0);
    expect(PAINTED_LAYER_OFFSET.floorEmblema).toBeGreaterThan(PAINTED_LAYER_OFFSET.floorBase);
    expect(PAINTED_LAYER_OFFSET.wallFresco).toBeGreaterThan(0);
    expect(PAINTED_LAYER_OFFSET.wallInsetArtwork).toBeGreaterThan(PAINTED_LAYER_OFFSET.wallFresco);
    expect(PAINTED_LAYER_OFFSET.wallInscription).toBeGreaterThan(PAINTED_LAYER_OFFSET.wallInsetArtwork);

    // Even if a caller passes a lower wallOffset, inscriptions clamp to stay above wall frescoes and inset artworks.
    const wall = makeWallSurface("synth/wall/0", [0, 0], [4, 0], [0, 1], 0, 3, false)!;
    const [fresco, artwork] = paintWallSurface(wall, {
      surfaceId: wall.surfaceId, address: "VIII.1.1", style: "first",
      insetArtwork: PaintingAtlasLayer.artworkStillLife, status: "excavated", source: "test", notes: "order check",
    }, 0, "street", POMPEII_EXCLUDED_ADDRESSES);
    const insDefault = paintInscriptionOnWall([0, 0], [4, 0], [0, 1], 0, POMPEII_INSCRIPTIONS[0]!, 0, 0, "street", false, POMPEII_EXCLUDED_ADDRESSES)!;
    const insClamped = paintInscriptionOnWall([0, 0], [4, 0], [0, 1], 0, POMPEII_INSCRIPTIONS[0]!, 0, 0, "street", false, POMPEII_EXCLUDED_ADDRESSES, 0.5, 0.01)!;
    expect(artwork!.corners[0][2]).toBeGreaterThan(fresco!.corners[0][2]);
    expect(insDefault.corners[0][2]).toBeGreaterThan(artwork!.corners[0][2]);
    expect(insClamped.corners[0][2]).toBe(insDefault.corners[0][2]);

    const placed = resolveCityPaintings(pompeiiMap)!;
    const opaqueWalls = placed.quads.filter((q) => !q.alphaBlend && Math.abs(q.normal[1]) < 0.5);
    let overlapCount = 0;
    for (const ins of placed.inscriptions) {
      const iq = ins.quad;
      const ic = [0, 1, 2].map((axis) => iq.corners.reduce((sum, c) => sum + c[axis]!, 0) / iq.corners.length);
      const iyMin = Math.min(...iq.corners.map((c) => c[1]));
      const iyMax = Math.max(...iq.corners.map((c) => c[1]));
      for (const wq of opaqueWalls) {
        if (wq.buildingIndex !== iq.buildingIndex) continue;
        const dotN = iq.normal[0] * wq.normal[0] + iq.normal[1] * wq.normal[1] + iq.normal[2] * wq.normal[2];
        if (dotN < 0.95) continue;
        const w0 = wq.corners[0]!, w1 = wq.corners[1]!;
        const signedDist = (ic[0]! - w0[0]) * wq.normal[0] + (ic[1]! - w0[1]) * wq.normal[1] + (ic[2]! - w0[2]) * wq.normal[2];
        if (Math.abs(signedDist) > 0.25) continue;
        const wyMin = Math.min(...wq.corners.map((c) => c[1]));
        const wyMax = Math.max(...wq.corners.map((c) => c[1]));
        if (iyMax <= wyMin || iyMin >= wyMax) continue;
        const tx = w1[0] - w0[0], tz = w1[2] - w0[2], tLen = Math.hypot(tx, tz) || 1;
        const ux = tx / tLen, uz = tz / tLen;
        const iProj = iq.corners.map((c) => (c[0] - w0[0]) * ux + (c[2] - w0[2]) * uz);
        const wProj = wq.corners.map((c) => (c[0] - w0[0]) * ux + (c[2] - w0[2]) * uz);
        if (Math.max(...iProj) <= Math.min(...wProj) || Math.min(...iProj) >= Math.max(...wProj)) continue;
        overlapCount++;
        expect(signedDist, `${ins.record.id} occluded behind ${wq.recordId}`).toBeGreaterThan(0.002);
      }
    }
    expect(overlapCount).toBeGreaterThanOrEqual(8);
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
    expect(POMPEII_PAINTING_CREDITS).toHaveLength(24);
    const seen = new Set<number>();
    for (const credit of POMPEII_PAINTING_CREDITS) {
      expect(seen.has(credit.layer)).toBe(false);
      seen.add(credit.layer);
      expect(isValidShippedCredit(credit), `Invalid credit on layer ${credit.layer}`).toBe(true);
    }
    for (let layer = 0; layer < 24; layer++) expect(seen.has(layer)).toBe(true);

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
    // NC, ND, unversioned licences, missing licenceUrl and missing changes stay rejected.
    expect(isValidShippedCredit({ ...achilles, licence: "CC BY-NC 4.0" })).toBe(false);
    expect(isValidShippedCredit({ ...achilles, licence: "CC BY-ND 4.0" })).toBe(false);
    expect(isValidShippedCredit({ ...achilles, licence: "Public domain" })).toBe(false);
    expect(isValidShippedCredit({ ...achilles, licence: "CC0" })).toBe(false);
    expect(isValidShippedCredit({ ...achilles, licence: "CC BY-SA" })).toBe(false);
    const { licenceUrl: achillesLicUrl, ...withoutLicenceUrl } = achilles;
    const { changes: achillesChanges, ...withoutChanges } = achilles;
    expect(achillesLicUrl).toBeTruthy();
    expect(achillesChanges).toBeTruthy();
    expect(isValidShippedCredit(withoutLicenceUrl)).toBe(false);
    expect(isValidShippedCredit(withoutChanges)).toBe(false);
    expect(isValidShippedCredit({ ...achilles, changes: "   " })).toBe(false);

    // Every shipped open-image credit carries a versioned licence, HTTPS licenceUrl and sourceUrl, and changes.
    const openCredits = POMPEII_PAINTING_CREDITS.filter((c) => c.origin === "open-image");
    expect(openCredits.length).toBeGreaterThanOrEqual(14);
    for (const credit of openCredits) {
      expect(credit.licence, `Unversioned licence on ${credit.id}`).toMatch(/\d+\.\d+$/);
      expect(credit.licenceUrl, `Missing HTTPS licenceUrl on ${credit.id}`).toMatch(/^https:\/\//);
      expect(credit.sourceUrl, `Missing HTTPS sourceUrl on ${credit.id}`).toMatch(/^https:\/\//);
      expect(credit.changes?.trim().length ?? 0, `Missing changes on ${credit.id}`).toBeGreaterThan(0);
    }

    // Layer 14 (Admetus & Alcestis) uses Gary Todd's Flickr Public Domain Mark 1.0 photo, not the newspaper upload.
    const admetus = POMPEII_PAINTING_CREDITS.find((c) => c.layer === PaintingAtlasLayer.artworkAdmetusAlcestis)!;
    expect(admetus.author).toContain("Gary Todd");
    expect(admetus.licence).toBe("Public Domain Mark 1.0");
    expect(admetus.licenceUrl).toBe("https://creativecommons.org/publicdomain/mark/1.0/");
    expect(admetus.sourceUrl).toContain("48452647967");
    expect(admetus.sourceUrl).not.toContain("alcesti_e_admeto2");
    expect(POMPEII_PAINTING_REJECTED.some((r) => r.candidate.includes("alcesti e admeto2"))).toBe(true);

    // Layers 20..23 (Temple of Isis MANN frescoes) cite verified Wikimedia Commons URLs, Public Domain Mark 1.0 and changes.
    const isisExpected: ReadonlyArray<[number, string]> = [
      [PaintingAtlasLayer.artworkIsisPorticoPriest, "48452085592"],
      [PaintingAtlasLayer.artworkIsisIoCanopus, "48451916801"],
      [PaintingAtlasLayer.artworkIsisNavigium, "48452126807"],
      [PaintingAtlasLayer.artworkIsisOsiris, "48451971331"],
    ];
    for (const [layer, flickrId] of isisExpected) {
      const credit = POMPEII_PAINTING_CREDITS.find((c) => c.layer === layer)!;
      expect(credit.licence).toBe("Public Domain Mark 1.0");
      expect(credit.licenceUrl).toBe("https://creativecommons.org/publicdomain/mark/1.0/");
      expect(credit.sourceUrl).toContain(flickrId);
      expect(credit.changes).toContain(`KTX2 layer ${layer}`);
    }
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

  it("registers Pompeii and Rome paintings while leaving Amsterdam and Athens controls unchanged", () => {
    expect(hasCityPaintings("pompeii")).toBe(true);
    expect(hasCityPaintings("rome")).toBe(true);
    expect(cityPaintingsData("rome")?.inscriptions.length).toBeGreaterThanOrEqual(10);
    expect(hasCityPaintings("amsterdam")).toBe(false);
    expect(hasCityPaintings("athens")).toBe(false);
    expect(cityPaintingsData("amsterdam")).toBeUndefined();
    expect(resolveCityPaintings({ ...pompeiiMap, city: "amsterdam" } as CityMap)).toBeNull();
  });
});
