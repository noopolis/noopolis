import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { isCityFile } from "@noopolis/model";
import { cityMaps } from "./vite-city-maps.ts";

test("isCityFile serves roof-photos manifest and tiles and cityMaps copies them into the build", async () => {
  expect(isCityFile("cities/amsterdam/roof-photos.json")).toBe(true);
  expect(isCityFile("cities/amsterdam/roof-photos/120800_487600.webp")).toBe(true);
  expect(isCityFile("cities/amsterdam/roof-photos/120800_487600_far.webp")).toBe(true);
  expect(isCityFile("cities/amsterdam/roof-photos/120800_487600.json")).toBe(true);
  expect(isCityFile("cities/amsterdam/roof-photos/../city.json")).toBe(false);
  expect(isCityFile("cities/amsterdam/roof-photos/120800_487600.png")).toBe(false);

  const tmpOut = mkdtempSync(path.join(os.tmpdir(), "roof-photos-build-"));
  try {
    const plugin = cityMaps();
    const root = path.resolve(import.meta.dirname, "..");
    (plugin.configResolved as (c: { root: string; build: { outDir: string } }) => void)({ root, build: { outDir: tmpOut } });
    await (plugin.writeBundle as () => Promise<void>)();
    for (const rel of [
      "cities/amsterdam/roof-photos.json",
      "cities/amsterdam/roof-photos/120800_487600.webp",
      "cities/amsterdam/roof-photos/120800_487600_far.webp",
      "cities/amsterdam/roof-photos/120800_487600.json",
    ]) expect(existsSync(path.join(tmpOut, rel))).toBe(true);
  } finally {
    rmSync(tmpOut, { recursive: true, force: true });
  }
});
