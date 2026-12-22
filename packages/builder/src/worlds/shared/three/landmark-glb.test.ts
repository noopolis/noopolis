import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { hasLandmarkFile, loadLandmarkFile } from "#landmark-models";

describe("Authored landmark GLB catalog", () => {
  it("packs Berlin Hauptbahnhof near and phone GLBs with meshopt compression and all four cutaway groups", async () => {
    for (const id of ["berlin-hbf-near", "berlin-hbf-phone"]) {
      assert.equal(hasLandmarkFile(id), true, id + " exists in landmarks/");
      const bytes = await loadLandmarkFile(id);
      assert.ok(bytes && bytes.byteLength > 100_000, id + " loads non-empty GLB bytes");
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      assert.equal(view.getUint32(0, true), 0x46546c67, id + " has glTF magic header");
      const jsonLen = view.getUint32(12, true);
      const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen))) as {
        nodes?: { name?: string }[];
        extensionsUsed?: string[];
      };
      const names = new Set((doc.nodes ?? []).map((n) => n.name));
      for (const group of ["Hbf_UpperStadtbahn", "Hbf_MainHall", "Hbf_Exterior", "Hbf_Tiefbahnhof"]) {
        assert.ok(names.has(group), id + " contains group " + group);
      }
      assert.ok(doc.extensionsUsed?.includes("EXT_meshopt_compression"), id + " is meshopt compressed");
    }
  });
});
