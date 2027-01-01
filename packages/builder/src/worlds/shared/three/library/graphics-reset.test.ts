// What the page lets go of once the graphics card has it, and how it comes back after a graphics reset.
import { CompressedTexture, type Camera, type DataTexture, type WebGLRenderer } from "three";
import { beforeAll, expect, it, vi } from "vitest";
import { LibraryCrowd } from "./crowd.ts";
import { figureCrown } from "./crown.ts";
import { guest, holding, type Figure } from "./frame.ts";
import { loadPeopleFile } from "./files-node.ts";
import { readPeople, type PeopleData } from "./pack.ts";
import { romansIn } from "./romans.ts";
import type { PeopleTextures } from "./textures.ts";

let data: PeopleData;
beforeAll(async () => { data = await readPeople((await loadPeopleFile("people"))!); });

const reader = { dispose() {}, open: async () => new CompressedTexture([{ data: new Uint8Array(16), width: 4, height: 4 }], 4, 4) };
const crowdOn = (domElement: EventTarget, people = data): LibraryCrowd =>
  new LibraryCrowd(people, {}, { compileAsync: () => Promise.resolve(), domElement } as unknown as WebGLRenderer, {} as Camera, reader);
const view = { right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], scale: 1, ox: 0, oy: 0, w: 1280, h: 720 } as never;
const frameOf = (crowd: LibraryCrowd) => (): unknown => crowd.emit([], view, 1, [], null);
/** Draws until the card of the canvas holds the people. */
const settled = async (frame: () => unknown, canvas: EventTarget): Promise<void> => {
  await vi.waitFor(() => { frame(); expect(holding.has(canvas)).toBe(true); }, { timeout: 10_000, interval: 5 });
};

it("lets go of its pictures once the card has them, and opens them again after a graphics reset", async () => {
  const canvas = new EventTarget(), crowd = crowdOn(canvas), { textures } = crowd as unknown as { textures: PeopleTextures };
  const frame = frameOf(crowd), taken = crowd.bytes();
  await settled(frame, canvas);
  const pictures = () => [textures.picture.value, textures.zones.value] as CompressedTexture[], held = () => pictures().map(({ mipmaps }) => mipmaps[0]!.data.byteLength);
  const first = pictures(), sizes = held(), bytes = crowd.bytes();
  expect(bytes).toBeGreaterThan(taken);
  for (const picture of first) picture.onUpdate!(picture); // As three.js does after an upload.
  expect(held()).toEqual([0, 0]);
  expect(crowd.bytes(), "the card still holds as much").toBe(bytes);
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  expect(holding.has(canvas), "until then everybody is drawn as before").toBe(false);
  expect(crowd.waiting()).toBe(true);
  await settled(frame, canvas);
  expect(held()).toEqual(sizes);
  for (const picture of pictures()) expect(first).not.toContain(picture);
  crowd.dispose();
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  expect(textures.picture.value).toBeNull();
});

it("lets go of the shapes of all people once the card has them, and reads them again from the file when it needs them", async () => {
  const again = vi.fn(async () => (await readPeople((await loadPeopleFile("people"))!)).shape);
  const lent: PeopleData = { ...data, persons: [...data.persons], again }, canvas = new EventTarget(), whole = Buffer.from(data.shape.buffer);
  const shapeOf = (crowd: LibraryCrowd): DataTexture | null => (crowd as unknown as { textures: PeopleTextures }).textures.shape.value as DataTexture | null;
  const upload = (crowd: LibraryCrowd): void => { const t = shapeOf(crowd)!; expect(Buffer.from((t.image.data as Uint32Array).buffer).equals(whole)).toBe(true); t.onUpdate!(t); };
  const crowd = crowdOn(canvas, lent), frame = frameOf(crowd);
  await settled(frame, canvas);
  const bytes = crowd.bytes();
  upload(crowd);
  expect([lent.shape.length, (shapeOf(crowd)!.image.data as Uint32Array).length], "no copy is left in the page").toEqual([0, 0]);
  expect(crowd.bytes()).toBe(bytes);
  expect(again).not.toHaveBeenCalled();
  // The names over their heads stand where they did.
  const figure = { id: "someone", x: 1, y: 0, z: 2, ahead: 1, across: 0, unit: 1, act: "stand", stride: 0, room: 0 } as Figure, down = { down: [0, -1, 0] } as never;
  expect(figureCrown(figure, lent, 3, down)).toEqual(figureCrown(figure, data, 3, down));
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  expect(holding.has(canvas)).toBe(false);
  await settled(frame, canvas);
  expect(again).toHaveBeenCalledOnce();
  upload(crowd);
  crowd.dispose();
  // Whoever comes back to the street later gets a crowd of its own, in the same triangles.
  const next = new EventTarget(), later = crowdOn(next, lent), index = (c: LibraryCrowd): unknown => c.sizes.map(({ geometry }) => geometry.index && Array.from(geometry.index.array));
  await settled(frameOf(later), next);
  expect(index(later)).toEqual(index(crowd));
  upload(later);
  later.dispose();
});

it("reads the same Romans again, children and far bodies among them", async () => {
  await new Promise<void>((done) => { romansIn(done); });
  const { data: romans } = guest.library!, again = await romans.again!();
  expect(romans.persons.some(({ id }) => id.endsWith("-child"))).toBe(true);
  expect(Buffer.from(again.buffer, again.byteOffset, again.byteLength).equals(Buffer.from(romans.shape.buffer, romans.shape.byteOffset, romans.shape.byteLength))).toBe(true);
});
