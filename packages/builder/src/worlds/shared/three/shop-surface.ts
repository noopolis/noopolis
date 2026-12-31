// The map of a city's shops for the facade shader in the Detailed look (shop-front-chunks.ts): four bytes a cell of
// the ground along the fronts: the kind and variant of the shop there, its sign, and where the middle of its front lies. Made from shops.json once, freed when the city or the
// look goes. The other looks and cities without the file load nothing.
import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, type Texture } from "three";
import type { RenderLook } from "../../core/index.ts";
import { SHOP_AWNING, SHOP_CELL } from "../layout/index.ts";
import { cityFileUrl } from "./house-colors.ts";
import type { SceneFrame, ShopFrontSpec } from "./scene-frame.ts";
import { shopSignPicture } from "./shop-signs.ts";

/** How far a front reaches into its house, in units: the shader reads half a unit behind the wall. */
const DEEP = 1.3;
/** The middle of a front is written from its cell in these parts of a unit, 128 for none. */
export const SHOP_MIDDLE = 8;
/** A front too narrow for words, in units. */
const NARROW = 1.6;

/** The cells of all fronts: five numbers each, code with sign and two ends in tenths of a unit. */
export function shopCells(fronts: readonly number[], [minX, maxX, minZ, maxZ]: ShopFrontSpec["bounds"]): { data: Uint8Array; width: number; depth: number } {
  const width = Math.ceil((maxX - minX) / SHOP_CELL), depth = Math.ceil((maxZ - minZ) / SHOP_CELL), data = new Uint8Array(width * depth * 4);
  const longOf = (i: number): number => Math.hypot(fronts[i + 3]! - fronts[i + 1]!, fronts[i + 4]! - fronts[i + 2]!) / 10;
  let middle: readonly [number, number] = [0, 0], room = 0;
  for (let i = 0; i + 4 < fronts.length; i += 5) {
    const x0 = fronts[i + 1]! / 10, z0 = fronts[i + 2]! / 10, dx = fronts[i + 3]! / 10 - x0, dz = fronts[i + 4]! / 10 - z0, long = Math.hypot(dx, dz);
    if (!long) continue;
    if (fronts[i] !== fronts[i - 5]) {
      // The words stand on the longest piece of a front that goes round a bend.
      let best = i;
      for (let j = i + 5; fronts[j] === fronts[i]; j += 5) if (longOf(j) > longOf(best)) best = j;
      middle = [(fronts[best + 1]! + fronts[best + 3]!) / 20 - minX, (fronts[best + 2]! + fronts[best + 4]!) / 20 - minZ];
      room = longOf(best);
    }
    const front = fronts[i]!, sign = (room < NARROW ? 0 : front >> 8 & 127) + (front >= SHOP_AWNING ? 128 : 0);
    const across = Math.ceil(long / .3);
    for (let a = 0; a <= across; a++) for (let d = .1; d <= DEEP; d += .3) {
      // The house lies to the left of the way, seen from above with z to the south.
      const column = Math.floor((x0 + dx * a / across + dz / long * d - minX) / SHOP_CELL), row = Math.floor((z0 + dz * a / across - dx / long * d - minZ) / SHOP_CELL);
      if (column >= 0 && row >= 0 && column < width && row < depth) data.set([fronts[i]! & 255, sign, ...[middle[0] - column * SHOP_CELL, middle[1] - row * SHOP_CELL].map((v) => Math.max(0, Math.min(255, Math.round(v * SHOP_MIDDLE) + 128)))], (row * width + column) * 4);
    }
  }
  return { data, width, depth };
}

/** A page of the map is this many cells wide and deep. */
export const SHOP_PAGE = 8;
/** The cells without the empty ground between the shops: first where each page lies, counted from 1 on (0: no shop there),
 *  then the pages that hold one, as many in a row as the ground has across. */
export function shopPages({ data, width, depth }: ReturnType<typeof shopCells>): { data: Uint8Array; width: number; height: number } {
  const across = Math.ceil(width / SHOP_PAGE), down = Math.ceil(depth / SHOP_PAGE), wide = across * SHOP_PAGE, cells = new Uint32Array(data.buffer, data.byteOffset, width * depth);
  const place = new Uint32Array(across * down);
  let used = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i]) {
    const page = Math.floor(Math.floor(i / width) / SHOP_PAGE) * across + Math.floor(i % width / SHOP_PAGE);
    place[page] ||= ++used;
  }
  const first = Math.ceil(place.length / wide), height = first + Math.ceil(used / across) * SHOP_PAGE, out = new Uint8Array(wide * height * 4), rows = new Uint32Array(out.buffer);
  place.forEach((page, i) => {
    if (!page) return;
    out[i * 4] = page & 255; out[i * 4 + 1] = page >> 8;
    const left = i % across * SHOP_PAGE, near = Math.floor(i / across) * SHOP_PAGE, to = (first + Math.floor((page - 1) / across) * SHOP_PAGE) * wide + (page - 1) % across * SHOP_PAGE;
    for (let z = 0; z < SHOP_PAGE && near + z < depth; z++)
      rows.set(cells.subarray((near + z) * width + left, (near + z) * width + Math.min(width, left + SHOP_PAGE)), to + z * wide);
  });
  return { data: out, width: wide, height };
}

let asked: { readonly city: string; readonly fronts: Promise<readonly number[]> } | undefined;
/** The fronts of a city's shops.json, five numbers each. The walls and the night's lamps share one request. */
export function shopFrontsOf(city: string): Promise<readonly number[]> | undefined {
  if (asked?.city === city) return asked.fronts;
  const url = cityFileUrl(city, "shops.json");
  if (!url || url.startsWith("file:") || typeof fetch !== "function") return undefined;
  const fronts = fetch(url).then((res) => res.ok ? res.json() as Promise<{ fronts: number[] }> : Promise.reject(Error("HTTP " + res.status))).then((file) => file.fronts);
  const request = asked = { city, fronts };
  fronts.catch(() => { if (asked === request) asked = undefined; });
  return fronts;
}

export class ShopSurface {
  readonly uniforms = { shopMap: { value: null as Texture | null }, shopSigns: { value: null as Texture | null }, shopFrame: { value: [0, 0, 0, 0] }, shopOn: { value: 0 }, shopClock: { value: 1320 } };
  private city = "";
  private loading = false;

  update(frame: SceneFrame, look: RenderLook): void {
    this.uniforms.shopClock.value = frame.lighting?.minute ?? 1320;
    const spec = look === "detailed" ? frame.backdrop?.shopFronts : undefined;
    if ((spec?.city ?? "") === this.city) return;
    this.dispose();
    if (spec) this.load(spec);
  }

  pending(): boolean { return this.loading; }

  dispose(): void {
    this.city = "";
    this.loading = false;
    this.uniforms.shopMap.value?.dispose();
    this.uniforms.shopMap.value = null;
    this.uniforms.shopSigns.value?.dispose();
    this.uniforms.shopSigns.value = null;
    this.uniforms.shopOn.value = 0;
  }

  private load({ city, bounds }: ShopFrontSpec): void {
    this.city = city;
    const asked = shopFrontsOf(city);
    if (!asked) return;
    this.loading = true;
    asked.then((fronts) => {
      if (this.city !== city) return;
      const cells = shopCells(fronts, bounds), { width, depth } = cells, pages = shopPages(cells), map = new DataTexture(pages.data as Uint8Array<ArrayBuffer>, pages.width, pages.height, RGBAFormat, UnsignedByteType);
      map.minFilter = map.magFilter = NearestFilter;
      map.needsUpdate = true;
      this.uniforms.shopMap.value = map;
      this.uniforms.shopSigns.value = shopSignPicture();
      this.uniforms.shopFrame.value = [bounds[0], bounds[2], width, depth];
      this.uniforms.shopOn.value = 1;
    }).catch(() => undefined).finally(() => { if (this.city === city) this.loading = false; });
  }
}
