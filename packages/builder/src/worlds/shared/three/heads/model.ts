// What one head file is on the graphics card: point pictures, skin pictures, hairs and the shapes of eyes and mouth.
import {
  BufferAttribute, BufferGeometry, DataArrayTexture, DataTexture, FloatType, HalfFloatType, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter,
  NearestFilter, NoColorSpace, RGBAFormat, RGBAIntegerFormat, SRGBColorSpace, Texture, UnsignedIntType,
} from "three";
import type { HeadFile, HeadList } from "./file.ts";

const srgb = new Set(["colour", "lidskin", "iris"]);

async function picture(file: HeadFile, name: string): Promise<Texture> {
  const bitmap = await file.picture(name), t = new Texture(bitmap);
  t.flipY = false; t.colorSpace = srgb.has(name) ? SRGBColorSpace : NoColorSpace; t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4;
  t.onUpdate = () => { bitmap.close(); t.onUpdate = null; };
  t.needsUpdate = true;
  return t;
}

export interface HeadModel {
  readonly list: HeadList;
  readonly pictures: Readonly<Record<string, Texture>>;
  readonly base: DataArrayTexture; readonly shapes: DataArrayTexture; readonly lids: DataArrayTexture; readonly hair: DataTexture;
  readonly shine: readonly [DataTexture, DataTexture];
  readonly skin: BufferGeometry; readonly coarse: BufferGeometry; readonly shell: BufferGeometry;
  readonly teeth: BufferGeometry; readonly tongue: BufferGeometry; readonly ball: InstancedBufferGeometry;
  dispose(): void;
}

export async function headModel(file: HeadFile): Promise<HeadModel> {
  const { list, part } = file, { tw, th } = list, n = list.shapes.length;
  const names = Object.keys(list.pictures), made = await Promise.all(names.map((name) => picture(file, name)));
  const pictures = Object.fromEntries(names.map((name, i) => [name, made[i]!]));
  const points = (name: string, layers: number, type: typeof FloatType | typeof HalfFloatType): DataArrayTexture => {
    const t = new DataArrayTexture(part(name) as Float32Array<ArrayBuffer>, tw, th, layers);
    t.type = type; t.format = RGBAFormat; t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true;
    return t;
  };
  const hair = new DataTexture(part("hair") as Uint32Array<ArrayBuffer>, list.hair.width, list.hair.rows, RGBAIntegerFormat, UnsignedIntType);
  hair.internalFormat = "RGBA32UI"; hair.minFilter = hair.magFilter = NearestFilter; hair.needsUpdate = true;
  const lids = new DataArrayTexture(part("lidmap") as Uint8Array<ArrayBuffer>, 128, 96, 10);
  lids.format = RGBAFormat; lids.minFilter = lids.magFilter = LinearFilter; lids.needsUpdate = true;
  const shine = (name: string): DataTexture => {
    const t = new DataTexture(part(name) as Uint16Array<ArrayBuffer>, 64, 64, RGBAFormat, HalfFloatType);
    t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
    return t;
  };
  const attribute = (name: string, size: number, whole = false): BufferAttribute => new BufferAttribute(part(name), size, whole);
  const skin = new BufferGeometry(), coarse = new BufferGeometry();
  skin.setIndex(attribute("skinIdx", 1)); skin.setAttribute("uv", attribute("skinUv", 2, true)); skin.setAttribute("st", attribute("stretch", 2));
  coarse.setIndex(attribute("shadowIdx", 1)); coarse.setAttribute("uv", skin.getAttribute("uv"));
  const solid = (name: string, jaw: boolean): BufferGeometry => {
    const g = new BufferGeometry();
    g.setIndex(attribute(name + "Idx", 1)); g.setAttribute("position", attribute(name + "Pos", 3));
    if (jaw) { g.setAttribute("normal", attribute(name + "Nor", 3, true)); g.setAttribute("jaw", attribute(name + "Jaw", 3)); }
    return g;
  };
  const ball = new InstancedBufferGeometry();
  ball.setIndex(attribute("BallIdx", 1)); ball.setAttribute("position", attribute("BallPos", 3)); ball.instanceCount = 2;
  const model = { list, pictures, base: points("base", 2, FloatType), shapes: points("shapes", 2 * n, HalfFloatType), lids, hair,
    shine: [shine("shine1"), shine("shine2")] as const, skin, coarse, shell: solid("shell", false), teeth: solid("Teeth", true), tongue: solid("Tongue", true), ball };
  return { ...model, dispose() {
    for (const part of [...made, model.base, model.shapes, lids, hair, ...model.shine, skin, coarse, model.shell, model.teeth, model.tongue, ball]) part.dispose();
  } };
}
