import { CompressedTexture, RGBA_S3TC_DXT5_Format } from "three";
import { beforeAll, expect, it } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { readPeople, type PeopleData } from "./pack.ts";
import { peopleTextures, textureBytes, type PictureReader } from "./textures.ts";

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
