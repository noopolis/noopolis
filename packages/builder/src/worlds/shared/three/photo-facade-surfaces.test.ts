import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { PhotoFacadeSurfaces } from "./photo-facade-surfaces.ts";
import type { PhotoFacadeAtlasSpec } from "./photo-facade-types.ts";

const spec: PhotoFacadeAtlasSpec = { city: "a", baseUrl: "/", atlases: new Map([["z", { id: "z", box: [0, 1, 0, 1], file: "z.webp", phoneFile: "z_sm.webp", width: 4, height: 4 }]]) };
const card = { capabilities: { getMaxAnisotropy: () => 1 }, initTexture: vi.fn() };

describe("photo-facade-surfaces", () => {
  let asked: string[], answer: () => Promise<Response>;
  beforeEach(() => {
    vi.useFakeTimers();
    asked = [];
    vi.stubGlobal("fetch", (url: string) => { asked.push(url); return answer(); });
    vi.stubGlobal("createImageBitmap", async () => ({ close() {} }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("draws nothing of a zone until its picture is on the graphics card", async () => {
    let arrive = (): void => {};
    answer = () => new Promise((done) => { arrive = () => done(new Response("picture")); });
    const surfaces = new PhotoFacadeSurfaces(), ready = new Set<string>(), ask = () => surfaces.materialFor("z", card as never, {}, false);
    surfaces.configure(spec, ready);
    assert.equal(ask(), null);
    await vi.advanceTimersByTimeAsync(12_000);
    assert.equal(ask(), null);
    assert.deepEqual([...ready], []);
    arrive();
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(card.initTexture.mock.calls.length, 1);
    assert.deepEqual([...ready], ["z"]);
    assert.ok(ask());
    assert.deepEqual(asked, ["/z_sm.webp"]);
    const other = new Set<string>();
    surfaces.configure(spec, other);
    assert.deepEqual([...other], ["z"], "another painter learns what is there");
    surfaces.configure(null);
    assert.equal(other.size, 0);
    surfaces.dispose();
  });

  it("draws the night with materials of its own that read the same picture", async () => {
    answer = async () => new Response("picture");
    const surfaces = new PhotoFacadeSurfaces(), ask = (night: boolean) => surfaces.materialFor("z", card as never, {}, false, night);
    surfaces.configure(spec);
    ask(false);
    await vi.advanceTimersByTimeAsync(0);
    const [day, night] = [ask(false)!, ask(true)!];
    assert.deepEqual([day.defines, night.defines].map((d) => !!d && "NIGHT_LAMPS" in d), [false, true]);
    assert.ok(day.uniforms["photoAtlas"]!.value);
    assert.equal(day.uniforms["photoAtlas"], night.uniforms["photoAtlas"], "a sharper picture reaches both");
    surfaces.dispose();
  });

  it("asks for a failed picture again after 5 and 30 seconds, then never", async () => {
    answer = async () => new Response("", { status: 503 });
    const surfaces = new PhotoFacadeSurfaces(), ready = new Set<string>(), times: number[] = [];
    surfaces.configure(spec, ready);
    for (let second = 0, before = 0; second < 120; second++) {
      assert.equal(surfaces.materialFor("z", card as never, {}, true), null);
      if (asked.length > before) { times.push(second); before = asked.length; }
      await vi.advanceTimersByTimeAsync(1_000);
    }
    assert.deepEqual(times, [0, 5, 35]);
    assert.equal(ready.size, 0);
    assert.equal(surfaces.pending(), false);
    surfaces.dispose();
  });

  it("gives the house back to its built walls when its picture leaves the memory", async () => {
    answer = async () => new Response("picture");
    const surfaces = new PhotoFacadeSurfaces(), ready = new Set<string>();
    surfaces.configure(spec, ready);
    surfaces.materialFor("z", card as never, {}, false);
    await vi.advanceTimersByTimeAsync(0);
    assert.deepEqual([...ready], ["z"]);
    assert.equal(surfaces.keep([5_000, 5_000], true).get("z"), "none");
    assert.deepEqual([...ready], []);
    surfaces.dispose();
  });
});
