// The phone uses the same tree pictures, starting one mip level lower. These UASTC levels are
// independent, so copying them keeps the authored leaf coverage and needs no texture encoder.
import { read, write } from "ktx-parse";
import type { Plugin } from "vite";

export function treeAtlases(): Plugin {
  return {
    name: "noopolis-tree-atlases",
    apply: "build",
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "asset" || !/\/(crowns|foliage)-[\w-]+\.ktx2$/.test(file.fileName)) continue;
        if (typeof file.source === "string") throw Error("Expected a binary tree atlas.");
        const atlas = read(file.source);
        if (atlas.supercompressionScheme !== 2 || atlas.levelCount < 2) throw Error("Expected separate Zstd tree levels.");
        atlas.pixelWidth /= 2;
        atlas.pixelHeight /= 2;
        atlas.levelCount--;
        atlas.levels.shift();
        this.emitFile({ type: "asset", fileName: file.fileName.replace(/\.ktx2$/, ".small.ktx2"), source: write(atlas, { keepWriter: true }) });
      }
    },
  };
}
