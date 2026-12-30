import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  createRetryFetch,
  createRetryImport,
  isHashedAssetPath,
  ownHttpUrl,
  RETRY_DELAYS,
  withRetryParam,
} from "./load-retry.ts";

const ORIGIN = "https://noopolis.ai/builder/canvas/";

describe("load-retry", () => {
  it("uses three retries around 0.4, 1.5 and 4 seconds", () => {
    assert.deepEqual([...RETRY_DELAYS], [400, 1500, 4000]);
  });

  it("retries own-origin GET fetches on 429/5xx and lost connections with a changed URL", async () => {
    for (const status of [429, 500, 502, 503, 504]) {
      const seen: string[] = [];
      const wrapped = createRetryFetch(async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        seen.push(url);
        if (seen.length === 1) return new Response("busy", { status });
        return new Response("ok", { status: 200 });
      }, { delays: [0, 0, 0], baseHref: ORIGIN });

      const res = await wrapped("/builder/cities/amsterdam/map.json");
      assert.equal(res.status, 200, `status ${status} should recover`);
      assert.equal(seen.length, 2);
      assert.equal(seen[0], "/builder/cities/amsterdam/map.json");
      assert.equal(seen[1], "https://noopolis.ai/builder/cities/amsterdam/map.json?_r=1");
    }

    const lost: string[] = [];
    const wrappedLost = createRetryFetch(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      lost.push(url);
      if (lost.length <= 3) throw new TypeError("Failed to fetch");
      return new Response("recovered", { status: 200 });
    }, { delays: [0, 0, 0], baseHref: ORIGIN });

    const res = await wrappedLost(new Request("https://noopolis.ai/builder/assets/saloon-near-AbCd1234.glb"));
    assert.equal(res.status, 200);
    assert.deepEqual(lost, [
      "https://noopolis.ai/builder/assets/saloon-near-AbCd1234.glb",
      "https://noopolis.ai/builder/assets/saloon-near-AbCd1234.glb?_r=1",
      "https://noopolis.ai/builder/assets/saloon-near-AbCd1234.glb?_r=2",
      "https://noopolis.ai/builder/assets/saloon-near-AbCd1234.glb?_r=3",
    ]);
  });

  it("leaves successful, non-GET, cross-origin, /api/, and file:// fetches untouched with zero extra requests", async () => {
    const calls: string[] = [];
    const wrapped = createRetryFetch(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(`${(init?.method ?? "GET").toUpperCase()} ${url}`);
      return new Response("err", { status: 503 });
    }, { delays: [0, 0, 0], baseHref: ORIGIN });

    await wrapped("/builder/cities/amsterdam/map.json", { method: "POST" });
    await wrapped("https://other.example/data.json");
    await wrapped("/api/workspace");
    await wrapped("data:application/json,{}");

    const fileWrapped = createRetryFetch(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(`FILE ${url}`);
      return new Response("err", { status: 503 });
    }, { delays: [0, 0, 0], baseHref: "file:///app/offline.html" });
    await fileWrapped("./assets/hero.glb");

    assert.deepEqual(calls, [
      "POST /builder/cities/amsterdam/map.json",
      "GET https://other.example/data.json",
      "GET /api/workspace",
      "GET data:application/json,{}",
      "FILE ./assets/hero.glb",
    ]);
  });

  it("does not retry an aborted fetch", async () => {
    let count = 0;
    const controller = new AbortController();
    const wrapped = createRetryFetch(async () => {
      count++;
      controller.abort();
      return new Response("busy", { status: 503 });
    }, { delays: [50, 50, 50], baseHref: ORIGIN });

    const res = await wrapped("/builder/cities/amsterdam/map.json", { signal: controller.signal });
    assert.equal(res.status, 503);
    assert.equal(count, 1);
  });

  it("notifies stale release on 404 of a hashed asset but not on non-hashed 404s", async () => {
    let stale = 0;
    let calls = 0;
    const wrapped = createRetryFetch(async () => {
      calls++;
      return new Response("gone", { status: 404 });
    }, { delays: [0, 0, 0], baseHref: ORIGIN, onStaleRelease: () => { stale++; } });

    const optional = await wrapped("/builder/cities/amsterdam/optional.json");
    assert.equal(optional.status, 404);
    assert.equal(stale, 0);
    assert.equal(calls, 1);

    const hashed = await wrapped("/builder/assets/saloon-near-9RLBQ6C5.glb");
    assert.equal(hashed.status, 404);
    assert.equal(stale, 1);
    assert.equal(calls, 2);
  });

  it("retries dynamic imports with backoff and a changed query string", async () => {
    const seen: string[] = [];
    const retryImport = createRetryImport(async (url) => {
      seen.push(url);
      if (seen.length < 3) throw new TypeError("Failed to fetch dynamically imported module: " + url);
      return { loaded: true };
    }, undefined, { delays: [0, 0, 0], baseHref: ORIGIN });

    const mod = await retryImport("./street-car-models-9RLBQ6C5.js", "https://noopolis.ai/builder/assets/manifest-AbCd1234.js");
    assert.deepEqual(mod, { loaded: true });
    assert.deepEqual(seen, [
      "https://noopolis.ai/builder/assets/street-car-models-9RLBQ6C5.js",
      "https://noopolis.ai/builder/assets/street-car-models-9RLBQ6C5.js?_r=1",
      "https://noopolis.ai/builder/assets/street-car-models-9RLBQ6C5.js?_r=2",
    ]);
  });

  it("notifies stale release and stops retrying when a hashed chunk returns 404", async () => {
    const seen: string[] = [];
    let stale = 0;
    const retryImport = createRetryImport(
      async (url) => {
        seen.push(url);
        throw new TypeError("Failed to fetch dynamically imported module: " + url);
      },
      async () => new Response(null, { status: 404 }),
      { delays: [0, 0, 0], baseHref: ORIGIN, onStaleRelease: () => { stale++; } },
    );

    await assert.rejects(
      retryImport("./workbench-OldHash1.js", "https://noopolis.ai/builder/assets/index-OldHash2.js"),
      /Failed to fetch dynamically imported module/,
    );
    assert.equal(stale, 1);
    assert.equal(seen.length, 2, "stops after first retry sees 404 instead of waiting for all 3 retries");
  });

  it("passes offline importmap specifiers straight through without rewriting", async () => {
    const seen: string[] = [];
    const retryImport = createRetryImport(async (url) => {
      seen.push(url);
      return { ok: true };
    }, undefined, { delays: [0, 0, 0], baseHref: "file:///app/offline.html" });

    assert.deepEqual(await retryImport("noopolis/assets/scene.js", "blob:file:///123"), { ok: true });
    assert.deepEqual(seen, ["noopolis/assets/scene.js"]);
    assert.equal(ownHttpUrl("noopolis/assets/scene.js", "file:///app/offline.html"), null);
    assert.equal(withRetryParam("https://noopolis.ai/a.js?x=1", 2), "https://noopolis.ai/a.js?x=1&_r=2");
    assert.equal(isHashedAssetPath("/builder/assets/street-car-models-9RLBQ6C5.js"), true);
    assert.equal(isHashedAssetPath("/builder/cities/amsterdam/map.json"), false);
  });
});
