import { readFileSync } from "node:fs";
import { read } from "ktx-parse";
import { expect, test } from "vitest";
import type { Plugin } from "vite";
import config from "../vite.config.ts";

test("the build ships smaller tree arrays with all the original layers and lower mips", () => {
  const plugin = (config.plugins as Plugin[]).find(p => p.name === "noopolis-tree-atlases")!;
  const build = plugin.generateBundle as (this: unknown, options: object, bundle: object) => void;
  for (const [file, name, limit] of [["crowns", "crowns", 480_000], ["grown/foliage", "foliage", 1_500_000]] as const) {
    const source = readFileSync(new URL("../src/worlds/shared/three/trees/" + file + ".ktx2", import.meta.url));
    const full = read(source), fileName = "assets/" + name + "-abc_123.ktx2";
    const emitted = new Map<string, Uint8Array>();
    build.call({ emitFile: (asset: { fileName: string; source: Uint8Array }) => emitted.set(asset.fileName, asset.source) },
      {}, { [fileName]: { type: "asset", fileName, source } });
    const bytes = emitted.get("assets/" + name + "-abc_123.small.ktx2")!;
    expect(bytes.byteLength).toBeLessThan(limit);
    const small = read(bytes);
    expect(small.pixelWidth * 2).toBe(full.pixelWidth);
    expect(small.pixelHeight * 2).toBe(full.pixelHeight);
    expect(small.layerCount).toBe(full.layerCount);
    expect(small.levelCount).toBe(full.levelCount - 1);
    small.levels.forEach(({ levelData }, index) => {
      expect(Buffer.from(levelData).equals(full.levels[index + 1]!.levelData)).toBe(true);
    });
  }
});
