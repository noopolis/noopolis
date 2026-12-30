import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { classicWorker } from "./offline-workers.ts";
import { retryDynamicImports } from "./vite-retry-imports.ts";

describe("vite-retry-imports", () => {
  it("wraps ES dynamic imports through globalThis.__nImp and skips opaque/load-retry imports", () => {
    const plugin = retryDynamicImports();
    const render = plugin.renderDynamicImport as (opts: { format: string; moduleId: string; targetModuleId: string | null }) => { left: string; right: string } | null;

    assert.deepEqual(
      render({ format: "es", moduleId: "/repo/packages/builder/src/worlds/shared/three/street-car-layer.ts", targetModuleId: "/repo/packages/builder/src/worlds/shared/three/street-car-models.ts" }),
      { left: "globalThis.__nImp(", right: ",import.meta.url)" },
    );
    assert.equal(render({ format: "es", moduleId: "/repo/packages/builder/src/simulation/live/module-script.ts", targetModuleId: null }), null);
    assert.equal(render({ format: "es", moduleId: "/repo/packages/builder/src/worlds/core/load-retry.ts", targetModuleId: "/repo/x.ts" }), null);
    assert.equal(render({ format: "cjs", moduleId: "/repo/packages/builder/src/app/main.ts", targetModuleId: "/repo/x.ts" }), null);
  });

  it("attaches transitive static imports excluding entry and caller static deps, leaving leaf chunks compact", () => {
    const plugin = retryDynamicImports();
    const generate = plugin.generateBundle as (_opts: unknown, bundle: Record<string, unknown>) => void;
    const bundle = {
      "assets/index-111.js": {
        type: "chunk",
        fileName: "assets/index-111.js",
        isEntry: true,
        imports: ["assets/boot-dep-222.js"],
        code: 'globalThis.__nImp("./lazy-333.js",import.meta.url);globalThis.__nImp("./leaf-666.js",import.meta.url);',
      },
      "assets/boot-dep-222.js": { type: "chunk", fileName: "assets/boot-dep-222.js", imports: [], code: "" },
      "assets/lazy-333.js": { type: "chunk", fileName: "assets/lazy-333.js", imports: ["assets/boot-dep-222.js", "assets/mid-444.js"], code: "" },
      "assets/mid-444.js": { type: "chunk", fileName: "assets/mid-444.js", imports: ["assets/deep-555.js"], code: "" },
      "assets/deep-555.js": { type: "chunk", fileName: "assets/deep-555.js", imports: [], code: "" },
      "assets/leaf-666.js": { type: "chunk", fileName: "assets/leaf-666.js", imports: ["assets/boot-dep-222.js"], code: "" },
    };
    generate({}, bundle);
    assert.equal(
      bundle["assets/index-111.js"].code,
      'globalThis.__nImp("./lazy-333.js",import.meta.url,["./mid-444.js","./deep-555.js"]);globalThis.__nImp("./leaf-666.js",import.meta.url);',
    );
  });

  it("keeps offline worker classic-script inlining valid when dynamic imports are wrapped with or without static deps", async () => {
    const worker = await classicWorker(
      'self.done=globalThis.__nImp("./payload.js",import.meta.url,["./shared.js"]).then(e=>e.loadPayload())',
      "arm-worker.js",
      () => 'const v={ok:1},L=()=>Promise.resolve(v);export{L as loadPayload};',
      async () => null,
    );
    assert.ok(!worker.includes("__nImp"));
    assert.ok(!worker.includes("import.meta"));
    const scope: { done?: Promise<unknown> } = {};
    new Function("self", worker)(scope);
    assert.deepEqual(await scope.done, { ok: 1 });
  });
});
