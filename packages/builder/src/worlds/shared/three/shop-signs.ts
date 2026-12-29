// The words on the boards over the shops, lettered once into one grey picture of 4 by 17 fields (SHOP_SIGNS in their
// order), which the facade shader reads (shop-front-chunks.ts).
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, UnsignedByteType } from "three";
import { SHOP_SIGNS, type SignLetters } from "../layout/index.ts";

export const SIGN_COLUMNS = 4, SIGN_ROWS = Math.ceil(SHOP_SIGNS.length / SIGN_COLUMNS);
const WIDE = 256, HIGH = 64, ROOM = 14;
const FONTS: Readonly<Record<SignLetters, string>> = {
  plain: "700 44px Arial, Helvetica, sans-serif", serif: "600 45px Georgia, 'Times New Roman', serif",
  capitals: "700 42px 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif", slanting: "italic 600 47px Georgia, 'Times New Roman', serif",
};

export function shopSignPicture(): DataTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas"), width = canvas.width = WIDE * SIGN_COLUMNS, height = canvas.height = HIGH * SIGN_ROWS;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return null;
  pen.fillStyle = "#fff";
  pen.textAlign = "center";
  pen.textBaseline = "alphabetic";
  SHOP_SIGNS.forEach(([words, letters], i) => {
    pen.font = FONTS[letters];
    pen.fillText(letters === "capitals" ? words.toUpperCase() : words, (i % SIGN_COLUMNS + .5) * WIDE, Math.floor(i / SIGN_COLUMNS) * HIGH + 47, WIDE - 2 * ROOM);
  });
  const ink = pen.getImageData(0, 0, width, height).data, grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = ink[i * 4 + 3]!;
  const picture = new DataTexture(grey, width, height, RedFormat, UnsignedByteType);
  picture.minFilter = LinearMipmapLinearFilter;
  picture.magFilter = LinearFilter;
  picture.generateMipmaps = true;
  picture.unpackAlignment = 1;
  picture.needsUpdate = true;
  return picture;
}
