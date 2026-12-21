import { describe, expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { designFiles, loadExportTools } from "../simulation/export/index.ts";
import { designContents, designCounts, zipContents } from "./ExportSheet.tsx";

describe("export sheet contents", () => {
  it("counts the design's own people, households, places and rules", () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const counts = designCounts(amsterdam);
    expect(counts.people).toBe(amsterdam.people.length);
    expect(counts.households + counts.places).toBe(amsterdam.teams.length);
    expect(designContents(amsterdam)[0]?.title).toMatch(/^\d+ residents? and \d+ households?$/u);
  });

  it("lists what the project ZIP really holds", async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    await loadExportTools(amsterdam);
    const items = zipContents(Object.keys(designFiles(amsterdam)));
    expect(items[0]).toEqual({ title: "Editable design · noopolis.json", ok: true });
    expect(zipContents(["noopolis.json"]).map((i) => i.ok)).toEqual([true, false, false, false]);
    expect(zipContents(["noopolis.json", "Spawnfile", "teams/a/Spawnfile", "Simfile"])[1]?.title).toBe("1 Simfile and 2 Spawnfiles");
  });
});
