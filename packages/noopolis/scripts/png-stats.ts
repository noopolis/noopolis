// Reads an 8-bit PNG (what Chrome's screenshots are) into RGBA pixels with Node built-ins, and measures how much a
// picture varies and how far two pictures differ. Enough to tell a drawn scene from a blank canvas.
import { inflateSync } from "node:zlib";

export interface Image { width: number; height: number; rgba: Uint8Array }

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** The pixels of a non-interlaced 8-bit RGB or RGBA PNG. */
export function decodePng(png: Uint8Array): Image {
  const view = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (view.readUInt32BE(0) !== 0x89504e47) throw Error("Not a PNG.");
  let offset = 8, width = 0, height = 0, channels = 0;
  const data: Buffer[] = [];
  while (offset < view.length) {
    const length = view.readUInt32BE(offset), type = view.toString("latin1", offset + 4, offset + 8), body = view.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8], color = body[9], interlace = body[12];
      if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) throw Error("Only 8-bit, non-interlaced RGB or RGBA PNGs are read.");
      channels = color === 6 ? 4 : 3;
    } else if (type === "IDAT") data.push(body);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data)), stride = width * channels, rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0, line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = new Uint8Array(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? row[x - channels] ?? 0 : 0, b = previous[x] ?? 0, c = x >= channels ? previous[x - channels] ?? 0 : 0;
      const value = line[x] ?? 0;
      row[x] = (value + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0)) & 255;
    }
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = row[x * channels] ?? 0;
      rgba[i + 1] = row[x * channels + 1] ?? 0;
      rgba[i + 2] = row[x * channels + 2] ?? 0;
      rgba[i + 3] = channels === 4 ? row[x * channels + 3] ?? 255 : 255;
    }
    previous = row;
  }
  return { width, height, rgba };
}

export interface Variety { width: number; height: number; colors: number; luminanceSd: number }

/** How varied a picture is: distinct colours (to 5 bits a channel) and the spread of its brightness. */
export function variety(image: Image): Variety {
  const colors = new Set<number>();
  let sum = 0, squares = 0;
  const n = image.width * image.height;
  for (let i = 0; i < n; i++) {
    const r = image.rgba[i * 4] ?? 0, g = image.rgba[i * 4 + 1] ?? 0, b = image.rgba[i * 4 + 2] ?? 0;
    colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += l;
    squares += l * l;
  }
  const mean = n ? sum / n : 0;
  return { width: image.width, height: image.height, colors: colors.size, luminanceSd: n ? Math.sqrt(Math.max(0, squares / n - mean * mean)) : 0 };
}

/** The share of pixels whose colour moved by more than `threshold` in any channel between two same-size pictures. */
export function changedShare(a: Image, b: Image, threshold = 24): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let changed = 0;
  const n = a.width * a.height;
  for (let i = 0; i < n * 4; i += 4)
    if (Math.abs((a.rgba[i] ?? 0) - (b.rgba[i] ?? 0)) > threshold || Math.abs((a.rgba[i + 1] ?? 0) - (b.rgba[i + 1] ?? 0)) > threshold
      || Math.abs((a.rgba[i + 2] ?? 0) - (b.rgba[i + 2] ?? 0)) > threshold) changed++;
  return n ? changed / n : 0;
}
