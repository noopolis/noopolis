// The people's textures on the GPU: corners and bones as whole numbers, pictures compressed.
import { CompressedTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RedFormat, RGBAIntegerFormat, ShortType, Texture, UnsignedIntType, type IUniform, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MOTION_WIDTH, SHAPE_WIDTH, type PeopleData } from "./pack.ts";

/** What a texture takes on the card. */
export const textureBytes = (t: Texture | null): number => {
  if (!t) return 0;
  if (t instanceof CompressedTexture) return t.mipmaps.reduce((all, m) => all + m.data.byteLength, 0);
  const { width, height } = t.image as { width: number; height: number };
  return Math.round(width * height * (t.internalFormat === "RGBA32UI" ? 16 : t.internalFormat === "RGBA16I" ? 8 : 1) * (t.generateMipmaps ? 4 / 3 : 1));
};

/** Leaves out the largest size of a picture: a quarter of the memory. */
export function halved(texture: CompressedTexture): CompressedTexture {
  const { mipmaps } = texture;
  if (mipmaps.length > 1) { mipmaps.shift(); texture.image = { width: mipmaps[0]!.width, height: mipmaps[0]!.height }; }
  return texture;
}

/** Reads the pictures that stay compressed on the card: a quarter of the memory of open ones. `small`: the near
 *  bodies take theirs at half size. */
export interface PictureReader { readonly small?: boolean; open(bytes: Uint8Array, half?: boolean): Promise<Texture>; dispose(): void }
export function pictureReader(renderer: WebGLRenderer, small = false): PictureReader {
  let loader: KTX2Loader | undefined;
  return {
    small,
    open: (bytes, half) => new Promise((done, failed) => { (loader ??= new KTX2Loader().setWorkerLimit(1).detectSupport(renderer)).parse(bytes.slice().buffer, (texture) => done(half ? halved(texture) : texture), failed); }),
    dispose() { loader?.dispose(); loader = undefined; },
  };
}

/** The folds of the cloth, two gray pictures side by side. The open picture stays with the texture, so a card that was lost
 *  gets it again; it is closed when the texture is given up. */
export async function openFolds(bytes: Uint8Array, small = false): Promise<Texture> {
  const as = { premultiplyAlpha: "none", colorSpaceConversion: "none" } as const;
  let image = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/webp" }), as);
  if (small) {
    const full = image;
    try { image = await createImageBitmap(full, { ...as, resizeWidth: full.width >> 1, resizeHeight: full.height >> 1, resizeQuality: "high" }); } finally { full.close(); }
  }
  const texture = new Texture(image);
  texture.addEventListener("dispose", () => image.close());
  texture.format = RedFormat; texture.flipY = false; texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A picture on its way, unpacked beside the page's own work; `value` stays null until it is in. */
export function pictureOf(coming: Promise<Texture>, sharp = 1, onDone?: () => void): IUniform<Texture | null> & { readonly failed: boolean; dispose(): void } {
  const made = { value: null as Texture | null, failed: false, gone: false, dispose(): void { made.gone = true; made.value?.dispose(); made.value = null; } };
  coming.then((texture) => {
    if (made.gone) return texture.dispose();
    texture.anisotropy = sharp;
    made.value = texture;
    onDone?.();
  }, () => {
    if (made.gone) return;
    made.failed = true;
    onDone?.();
  });
  return made;
}

/** The picture without its finest step, a quarter of the memory: enough for bodies of a few hundred points. */
export function lighter(texture: Texture): Texture {
  if (texture instanceof CompressedTexture && texture.mipmaps.length > 1) {
    const [, next] = texture.mipmaps;
    texture.mipmaps = texture.mipmaps.slice(1);
    texture.image = { width: next!.width, height: next!.height };
  }
  return texture;
}

export interface PeopleTextures {
  readonly motion: DataTexture; readonly shape: DataTexture;
  readonly picture: IUniform<Texture | null>; readonly zones: IUniform<Texture | null>;
  ready(): boolean;
  failed(): boolean;
  dispose(): void;
}

export function peopleTextures(data: PeopleData, reader: PictureReader, onDone?: () => void, light = false): PeopleTextures {
  const whole = (array: Int16Array | Uint32Array, width: number, type: typeof ShortType | typeof UnsignedIntType, name: "RGBA16I" | "RGBA32UI"): DataTexture => {
    const t = new DataTexture(array as Int16Array<ArrayBuffer>, width, array.length / 4 / width, RGBAIntegerFormat, type);
    t.internalFormat = name; t.minFilter = t.magFilter = NearestFilter; t.unpackAlignment = 4; t.needsUpdate = true;
    return t;
  };
  const motion = whole(data.motion, MOTION_WIDTH, ShortType, "RGBA16I"), shape = whole(data.shape, SHAPE_WIDTH, UnsignedIntType, "RGBA32UI");
  const open = (bytes: Uint8Array): Promise<Texture> => light ? reader.open(bytes).then(lighter) : reader.open(bytes);
  // One without the other draws nobody: it is given back, also when it comes late.
  const failed = (): boolean => picture.failed || zones.failed, done = (): void => { if (failed()) { picture.dispose(); zones.dispose(); } onDone?.(); };
  const picture = pictureOf(open(data.picture), 4, done), zones = pictureOf(open(data.zones), 4, done);
  return { motion, shape, picture, zones, ready: () => !!picture.value && !!zones.value, failed,
    dispose() { for (const t of [motion, shape, picture, zones]) t.dispose(); } };
}
