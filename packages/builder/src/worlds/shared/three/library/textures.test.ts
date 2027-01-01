import { CompressedTexture, RGBA_S3TC_DXT5_Format } from "three";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { readPeople, type PeopleData } from "./pack.ts";
import { openFolds, peopleTextures, pictureOf, textureBytes, type PictureReader } from "./textures.ts";

let data: PeopleData;
beforeAll(async () => { data = await readPeople((await loadPeopleFile("people"))!); });
const steps = (width: number, height: number): { data: Uint8Array; width: number; height: number }[] =>
  [0, 1, 2].map((n) => ({ width: width >> n, height: height >> n, data: new Uint8Array((width >> n) * (height >> n)) }));
const reader: PictureReader = { open: () => Promise.resolve(new CompressedTexture(steps(1024, 1024), 1024, 1024, RGBA_S3TC_DXT5_Format)), dispose() {} };

it("a phone holds the pictures of the people without their finest step, in a quarter of the memory", async () => {
  const full = peopleTextures(data, reader), light = peopleTextures(data, reader, undefined, true);
  await expect.poll(() => full.ready() && light.ready()).toBe(true);
  for (const name of ["picture", "zones"] as const) {
    expect(textureBytes(light[name].value)).toBeLessThan(textureBytes(full[name].value) * .26);
    // The card takes its size from the image, so the first step it gets has to be as large as the image says.
    const { image, mipmaps } = light[name].value as CompressedTexture;
    expect([image.width, image.height]).toEqual([512, 512]);
    expect([mipmaps![0]!.width, mipmaps![0]!.height]).toEqual([512, 512]);
  }
  full.dispose(); light.dispose();
});

/** Every open picture this page makes, and whether it is closed; `fails`: the smaller one can not be made. */
function openPictures(fails = false): { width: number; closed: number }[] {
  const all: { width: number; height: number; closed: number; close(): void }[] = [];
  vi.stubGlobal("createImageBitmap", async (_: unknown, { resizeWidth, resizeHeight }: ImageBitmapOptions) => {
    if (resizeWidth && fails) throw new Error("no memory");
    const one = { width: resizeWidth ?? 64, height: resizeHeight ?? 32, closed: 0, close: () => { one.closed++; } };
    all.push(one); return one;
  });
  return all;
}
afterEach(() => vi.unstubAllGlobals());
it("closes the full picture of the folds, also when the smaller one can not be made", async () => {
  const all = openPictures(true);
  await expect(openFolds(new Uint8Array(4), true)).rejects.toThrow("no memory");
  expect(all.map(({ closed }) => closed)).toEqual([1]);
});
it("keeps the folds open for a card that comes back, and closes them once at the end", async () => {
  for (const small of [false, true]) {
    const all = openPictures(), held = pictureOf(() => openFolds(new Uint8Array(4), small));
    await expect.poll(() => held.value).toBeTruthy();
    const kept = all.at(-1)!;
    expect(held.value!.image, "a new card is given the same picture").toBe(kept); expect(all.map(({ closed }) => closed)).toEqual(small ? [1, 0] : [0]);
    held.dispose(); held.dispose(); expect(all.map(({ closed }) => closed)).toEqual(small ? [1, 1] : [1]);
  }
});
it("closes folds that arrive after their body is gone", async () => {
  const all = openPictures(), late = pictureOf(() => openFolds(new Uint8Array(4), true));
  late.dispose();
  await expect.poll(() => all.map(({ closed }) => closed)).toEqual([1, 1]); expect(late.value).toBeNull();
});
