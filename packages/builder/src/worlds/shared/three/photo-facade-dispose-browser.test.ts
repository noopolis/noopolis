// A city with photo fronts gives its atlases, materials and tile vertices back when another city or look takes over
// and when the renderer goes.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";

test("photo front textures and tiles leave the GPU with their city, their look and the renderer", {
  skip: !driver,
  timeout: 45_000,
}, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { sceneRenderer } from "./scene-renderer.ts";
        import { MapTile } from "./map-tile.ts";
        import { pinLook } from "../../core/look.ts";

        window.__runPhotoDispose = async () => {
          const picture = document.createElement("canvas");
          picture.width = picture.height = 4;
          picture.getContext("2d").fillRect(0, 0, 4, 4);
          const blob = await new Promise((done) => picture.toBlob(done));
          let open = 0;
          const decode = window.createImageBitmap;
          window.createImageBitmap = async (...args) => {
            const bitmap = await decode(...args), close = bitmap.close.bind(bitmap);
            open++;
            bitmap.close = () => { open--; close(); };
            return bitmap;
          };
          window.fetch = async () => new Response(blob);

          const at = (x, y, u, v) => [x, y, 0, 0, 0, 1, u, v, 0, 0, 1, 0];
          const wall = () => new Float32Array([at(-4, 0, 0, 0), at(4, 0, 1, 0), at(4, 6, 1, 1), at(-4, 0, 0, 0), at(4, 6, 1, 1), at(-4, 6, 0, 1)].flat());
          const spec = { city: "a", baseUrl: "/", atlases: new Map([["z", { id: "z", box: [-4, 4, 0, 0], file: "z", phoneFile: "z", width: 4, height: 4 }]]) };
          const view = { right: [1, 0, 0], down: [0, -0.7, 0.7], front: [0, 0.7, 0.7], scale: 18, ox: 160, oy: 90, w: 320, h: 180 };
          const frame = (backdrop) => ({ view, reach: 64, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0.4 }, backdrop,
            base: null, districts: null, traffic: [], layers: [], atmosphere: null });

          const seen = [];
          for (const leave of ["city", "look", "renderer"]) {
            pinLook("detailed");
            const canvas = document.createElement("canvas");
            canvas.width = 320; canvas.height = 180;
            document.body.append(canvas);
            const renderer = sceneRenderer(canvas);
            renderer.prepare(320, 180, 1);
            await renderer.warm();
            while (!renderer.use());
            const empty = { tiles: [], released: [], ghosts: null };
            renderer.paint(frame(empty));
            const before = renderer.memory();
            const tile = new MapTile(4, 0, 0, { flats: new Float32Array(0), photoFacades: [{ zone: "z", spans: new Map(), vertices: wall() }] });
            const city = { ...empty, tiles: [{ tile, flats: [], facades: [] }], photoFacades: spec };
            renderer.paint(frame(city));
            for (let i = 0; i < 200 && renderer.uploading(); i++) await new Promise((done) => setTimeout(done, 10));
            renderer.paint(frame(city));
            const shown = renderer.memory(), held = open;
            if (leave !== "renderer") {
              if (leave === "look") pinLook("default");
              renderer.paint(frame({ ...empty, released: [tile] }));
            }
            const left = renderer.memory(), kept = open;
            renderer.dispose();
            seen.push({ leave, before, shown, held, left, kept, gone: renderer.memory(), open });
            canvas.remove();
          }
          pinLook(null);
          return seen;
        };
      `,
      resolveDir: new URL(".", import.meta.url).pathname,
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    write: false,
  });

  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });

  interface Memory { geometries: number; textures: number }
  interface Seen { leave: string; before: Memory; shown: Memory; held: number; left: Memory; kept: number; gone: Memory; open: number }
  const seen = await page.evaluate(() => (window as unknown as { __runPhotoDispose(): Promise<Seen[]> }).__runPhotoDispose());

  assert.deepEqual(errors, []);
  assert.equal(seen.length, 3);
  for (const { leave, shown, held, left, kept, gone, open } of seen) {
    assert.equal(held, 1, `${leave}: one atlas is open while its city shows`);
    if (leave !== "renderer") {
      assert.equal(kept, 0, `${leave}: the atlas closes when it is left`);
      assert.ok(left.textures < shown.textures, `${leave}: its texture leaves the GPU (${shown.textures} to ${left.textures})`);
      assert.ok(left.geometries < shown.geometries, `${leave}: its tile leaves the GPU (${shown.geometries} to ${left.geometries})`);
    }
    assert.deepEqual(gone, { geometries: 0, textures: 0 }, `${leave}: nothing stays after dispose`);
    assert.equal(open, 0);
  }
});
