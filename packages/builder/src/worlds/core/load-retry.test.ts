import assert from "node:assert/strict";
import { afterEach, describe, it, vi } from "vitest";
import {
  createRetryFetch,
  createRetryImport,
  isHashedAssetPath,
  ownHttpUrl,
  RETRY_DELAYS,
  withRetryParam,
} from "./load-retry.ts";
import { clearRetryPause } from "./retry-pause.ts";

const ORIGIN = "https://noopolis.ai/builder/canvas/";

describe.sequential("load-retry", () => {
  afterEach(() => {
    vi.useRealTimers();
    clearRetryPause();
  });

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

  it("warms the chunk and static imports via fetch under their single bare URL, then imports once", async () => {
    const fetched: Array<{ url: string; credentials: RequestCredentials | undefined; cache: RequestCache | undefined }> = [];
    const imported: string[] = [];
    const attempts = new Map<string, number>();

    const retryImport = createRetryImport(
      async (url) => {
        imported.push(url);
        return { loaded: url };
      },
      async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        fetched.push({ url, credentials: init?.credentials, cache: init?.cache });
        const count = (attempts.get(url) ?? 0) + 1;
        attempts.set(url, count);
        if (count === 1) return new Response("busy", { status: 503 });
        return new Response("export const ok = 1;", { status: 200 });
      },
      { delays: [0, 0, 0], baseHref: ORIGIN },
    );

    const base = "https://noopolis.ai/builder/assets/manifest-AbCd1234.js";
    const mod = await retryImport("./street-car-models-9RLBQ6C5.js", base, ["./shared-dep-12345678.js"]);
    assert.deepEqual(mod, { loaded: "https://noopolis.ai/builder/assets/street-car-models-9RLBQ6C5.js" });

    assert.deepEqual(imported, ["https://noopolis.ai/builder/assets/street-car-models-9RLBQ6C5.js"]);
    assert.ok(fetched.every((entry) => !entry.url.includes("_r=")), "never appends ?_r to JS module URLs");
    assert.ok(fetched.every((entry) => entry.credentials === "same-origin"), "matches module credentials mode");
    const retries = fetched.filter((entry) => entry.cache === "reload");
    assert.equal(retries.length, 2, "retries both chunk and static dep with cache: reload");
  });

  it("enforces growing pause inside the importer: returns the same rejected promise during pause, <= 8 bursts in 10 min, and recovers after 8 s", async () => {
    vi.useFakeTimers();
    let fetchCalls = 0;
    let importCalls = 0;
    const retryImport = createRetryImport(
      async (url) => { importCalls++; return { url }; },
      async () => { fetchCalls++; return new Response("busy", { status: 503 }); },
      { baseHref: ORIGIN },
    );

    const base = "https://noopolis.ai/builder/assets/manifest-AbCd1234.js";
    const first = retryImport("./romans-AbCd1234.js", base);
    const sameInFlight = retryImport("./romans-AbCd1234.js", base);
    assert.equal(sameInFlight, first, "deduplicates concurrent in-flight imports");
    await vi.advanceTimersByTimeAsync(6_000);
    await assert.rejects(first);
    assert.equal(fetchCalls, 4, "one burst of 4 tries");
    assert.equal(importCalls, 0, "never calls import() while warm fetch fails");

    const duringPause = retryImport("./romans-AbCd1234.js", base);
    assert.equal(duringPause, first, "returns the same rejected promise during cooldown");
    assert.equal(fetchCalls, 4, "causes zero requests during cooldown");

    // Simulate a frame loop asking every 100 ms for 10 full minutes.
    for (let t = 0; t < 600_000; t += 100) {
      retryImport("./romans-AbCd1234.js", base).catch(() => {});
      await vi.advanceTimersByTimeAsync(100);
    }
    const bursts = fetchCalls / 4;
    assert.ok(bursts <= 8, `expected <= 8 bursts in 10 min, saw ${bursts} (${fetchCalls} fetches)`);
    assert.equal(importCalls, 0);

    // Recovery after an 8 s outage on a fresh chunk happens within 10 s more.
    clearRetryPause();
    let recoveredAt = 0;
    const start = performance.now();
    const recovering = createRetryImport(
      async (url) => ({ url }),
      async () => performance.now() - start >= 8_000
        ? new Response("export const ok = 1;", { status: 200 })
        : new Response("busy", { status: 503 }),
      { baseHref: ORIGIN },
    );
    for (let t = 0; t < 20_000 && !recoveredAt; t += 200) {
      void recovering("./street-car-layer-AbCd1234.js", base).then(() => {
        if (!recoveredAt) recoveredAt = performance.now() - start;
      }, () => {});
      await vi.advanceTimersByTimeAsync(200);
    }
    assert.ok(recoveredAt >= 8_000 && recoveredAt <= 18_000, `expected recovery between 8 s and 18 s, got ${recoveredAt} ms`);
  });

  it("notifies stale release and stops retrying permanently when a hashed chunk returns 404", async () => {
    const fetched: string[] = [];
    let imported = 0;
    let stale = 0;
    const retryImport = createRetryImport(
      async () => { imported++; return {}; },
      async (input) => {
        fetched.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
        return new Response(null, { status: 404 });
      },
      { delays: [0, 0, 0], baseHref: ORIGIN, onStaleRelease: () => { stale++; } },
    );

    await assert.rejects(
      retryImport("./workbench-OldHash1.js", "https://noopolis.ai/builder/assets/index-OldHash2.js"),
      /stale:/,
    );
    assert.equal(stale, 1);
    assert.equal(imported, 0);
    assert.equal(fetched.length, 1, "stops immediately on 404 without retrying");

    await assert.rejects(retryImport("./workbench-OldHash1.js", "https://noopolis.ai/builder/assets/index-OldHash2.js"));
    assert.equal(fetched.length, 1, "stays paused permanently after 404");
  });

  it("does not retry non-retryable 4xx module responses and passes importmap specifiers straight through", async () => {
    let calls403 = 0;
    const blocked = createRetryImport(
      async () => ({}),
      async () => { calls403++; return new Response("denied", { status: 403 }); },
      { delays: [50, 50, 50], baseHref: ORIGIN },
    );
    await assert.rejects(blocked("./secret-12345678.js", "https://noopolis.ai/builder/assets/index-OldHash2.js"), /403/);
    assert.equal(calls403, 1);

    const seen: string[] = [];
    let fetches = 0;
    const retryImport = createRetryImport(
      async (url) => { seen.push(url); return { ok: true }; },
      async () => { fetches++; return new Response("ok"); },
      { delays: [0, 0, 0], baseHref: ORIGIN },
    );

    assert.deepEqual(await retryImport("noopolis/assets/scene.js", "blob:http://127.0.0.1/123", ["./dep.js"]), { ok: true });
    assert.deepEqual(seen, ["noopolis/assets/scene.js"]);
    assert.equal(fetches, 0);
    assert.equal(ownHttpUrl("noopolis/assets/scene.js", "file:///app/offline.html"), null);
    assert.equal(withRetryParam("https://noopolis.ai/a.js?x=1", 2), "https://noopolis.ai/a.js?x=1&_r=2");
    assert.equal(isHashedAssetPath("/builder/assets/street-car-models-9RLBQ6C5.js"), true);
    assert.equal(isHashedAssetPath("/builder/cities/amsterdam/map.json"), false);
  });
});
