// Pictures that the page holds only until the graphics card has them. No three.js call may upload them again: whoever
// shows one loads it anew after a graphics reset, and until it is in draws as before the first one came.
import type { CompressedTexture } from "three";

const EMPTY = new Uint8Array(0);

/** What the levels of a compressed picture take on the card. */
export const levelBytes = ({ mipmaps, userData }: CompressedTexture): number =>
  (userData["levelBytes"] as number | undefined) ?? mipmaps.reduce((all, { data }) => all + data.byteLength, 0);

/** Lets go of the levels of a picture once they are on the card. */
export function dropLevels<T extends CompressedTexture>(picture: T): T {
  picture.onUpdate = () => {
    picture.userData["levelBytes"] = levelBytes(picture);
    for (const level of picture.mipmaps) level.data = EMPTY;
  };
  return picture;
}
