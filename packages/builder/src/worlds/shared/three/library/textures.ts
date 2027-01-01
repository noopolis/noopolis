// The people's textures on the GPU: corners and bones as whole numbers, pictures compressed.
import { CompressedTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RedFormat, RGBAIntegerFormat, ShortType, Texture, UnsignedIntType, type IUniform, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { dropLevels, levelBytes } from "../card-pictures.ts";
import { findTops } from "./crown.ts";
import { MOTION_WIDTH, SHAPE_WIDTH, type PeopleData } from "./pack.ts";

/** What a texture takes on the card. */
export const textureBytes = (t: Texture | null): number => {
  if (!t) return 0;
  if (t instanceof CompressedTexture) return levelBytes(t);
  const { width, height } = t.image as { width: number; height: number };
  return Math.round(width * height * (t.internalFormat === "RGBA32UI" ? 16 : t.internalFormat === "RGBA16I" ? 8 : 1) * (t.generateMipmaps ? 4 / 3 : 1));
};

/** Reads the pictures that stay compressed on the card: a quarter of the memory of open ones. */
export interface PictureReader { open(bytes: Uint8Array): Promise<Texture>; dispose(): void }
export function pictureReader(renderer: WebGLRenderer): PictureReader {
  let loader: KTX2Loader | undefined;
  return {
    open: (bytes) => new Promise((done, failed) => { (loader ??= new KTX2Loader().setWorkerLimit(1).detectSupport(renderer)).parse(bytes.slice().buffer, done, failed); }),
    dispose() { loader?.dispose(); loader = undefined; },
  };
}

/** The folds of the cloth, two gray pictures side by side. */
export async function openFolds(bytes: Uint8Array): Promise<Texture> {
  const texture = new Texture(await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/webp" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
  texture.format = RedFormat; texture.flipY = false; texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export interface ComingPicture extends IUniform<Texture | null> {
  readonly failed: boolean;
  /** Opens it once more, as the card needs after a graphics reset. */
  again(): void;
  dispose(): void;
}
/** A picture on its way, unpacked beside the page's own work; `value` stays null until it is in. */
export function pictureOf(open: () => Promise<Texture>, sharp = 1, onDone?: () => void): ComingPicture {
  let turn = 0;
  const made = {
    value: null as Texture | null, failed: false,
    dispose(): void { turn++; made.value?.dispose(); made.value = null; },
    again(): void {
      made.dispose();
      made.failed = false;
      const mine = turn;
      open().then((texture) => {
        if (mine !== turn) return texture.dispose();
        texture.anisotropy = sharp;
        made.value = texture;
        onDone?.();
      }, () => {
        if (mine !== turn) return;
        made.failed = true;
        onDone?.();
      });
    },
  };
  made.again();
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

const NONE = new Uint32Array(0);

export interface PeopleTextures {
  readonly motion: DataTexture; readonly shape: IUniform<Texture | null>;
  readonly picture: IUniform<Texture | null>; readonly zones: IUniform<Texture | null>;
  ready(): boolean;
  failed(): boolean;
  /** Opens again what the page let go of, after a graphics reset. */
  again(): void;
  dispose(): void;
}

export function peopleTextures(data: PeopleData, reader: PictureReader, onDone?: () => void, light = false): PeopleTextures {
  const whole = (array: Int16Array | Uint32Array, width: number, type: typeof ShortType | typeof UnsignedIntType, name: "RGBA16I" | "RGBA32UI"): DataTexture => {
    const t = new DataTexture(array as Int16Array<ArrayBuffer>, width, array.length / 4 / width, RGBAIntegerFormat, type);
    t.internalFormat = name; t.minFilter = t.magFilter = NearestFilter; t.unpackAlignment = 4; t.needsUpdate = true;
    return t;
  };
  const motion = whole(data.motion, MOTION_WIDTH, ShortType, "RGBA16I");
  const shape = pictureOf(async () => {
    const t = whole(data.shape.length || !data.again ? data.shape : await data.again(), SHAPE_WIDTH, UnsignedIntType, "RGBA32UI");
    if (data.again) t.onUpdate = () => {
      findTops(data);
      data.shape = NONE; t.image.data = NONE;
    };
    return t;
  }, 1, onDone);
  const open = async (bytes: Uint8Array): Promise<Texture> => {
    const texture = await reader.open(bytes);
    if (light) lighter(texture);
    return texture instanceof CompressedTexture ? dropLevels(texture) : texture;
  };
  const picture = pictureOf(() => open(data.picture), 4, onDone), zones = pictureOf(() => open(data.zones), 4, onDone);
  return { motion, shape, picture, zones, ready: () => !!shape.value && !!picture.value && !!zones.value, failed: () => shape.failed || picture.failed || zones.failed,
    again() { for (const p of [shape, picture, zones]) p.again(); },
    dispose() { for (const t of [motion, shape, picture, zones]) t.dispose(); } };
}
