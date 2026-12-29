// The map of a city's shops for the facade shader in the Detailed look (shop-front-chunks.ts): one byte a cell of the
// ground along the fronts, the kind and variant of the shop there. Made from shops.json once, freed when the city or the
// look goes. The other looks and cities without the file load nothing.
import { DataTexture, NearestFilter, RedFormat, UnsignedByteType, type Texture } from "three";
import type { RenderLook } from "../../core/index.ts";
import { SHOP_CELL } from "../layout/index.ts";
import { cityFileUrl } from "./house-colors.ts";
import type { SceneFrame, ShopFrontSpec } from "./scene-frame.ts";

/** How far a front reaches into its house, in units: the shader reads half a unit behind the wall. */
const DEEP = 1.3;

/** The cells of all fronts: five numbers each, code and two ends in tenths of a unit. */
export function shopCells(fronts: readonly number[], [minX, maxX, minZ, maxZ]: ShopFrontSpec["bounds"]): { data: Uint8Array; width: number; depth: number } {
  const width = Math.ceil((maxX - minX) / SHOP_CELL), depth = Math.ceil((maxZ - minZ) / SHOP_CELL), data = new Uint8Array(width * depth);
  for (let i = 0; i + 4 < fronts.length; i += 5) {
    const x0 = fronts[i + 1]! / 10, z0 = fronts[i + 2]! / 10, dx = fronts[i + 3]! / 10 - x0, dz = fronts[i + 4]! / 10 - z0, long = Math.hypot(dx, dz);
    if (!long) continue;
    const across = Math.ceil(long / .3);
    for (let a = 0; a <= across; a++) for (let d = .1; d <= DEEP; d += .3) {
      // The house lies to the left of the way, seen from above with z to the south.
      const column = Math.floor((x0 + dx * a / across + dz / long * d - minX) / SHOP_CELL), row = Math.floor((z0 + dz * a / across - dx / long * d - minZ) / SHOP_CELL);
      if (column >= 0 && row >= 0 && column < width && row < depth) data[row * width + column] = fronts[i]!;
    }
  }
  return { data, width, depth };
}

export class ShopSurface {
  readonly uniforms = { shopMap: { value: null as Texture | null }, shopFrame: { value: [0, 0, 0, 0] }, shopOn: { value: 0 } };
  private city = "";
  private loading = false;

  update(frame: SceneFrame, look: RenderLook): void {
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
    this.uniforms.shopOn.value = 0;
  }

  private load({ city, bounds }: ShopFrontSpec): void {
    this.city = city;
    const url = cityFileUrl(city, "shops.json");
    if (!url || typeof fetch !== "function") return;
    this.loading = true;
    fetch(url).then((res) => res.ok ? res.json() as Promise<{ fronts: number[] }> : Promise.reject(Error("HTTP " + res.status))).then(({ fronts }) => {
      if (this.city !== city) return;
      const { data, width, depth } = shopCells(fronts, bounds), map = new DataTexture(data, width, depth, RedFormat, UnsignedByteType);
      map.minFilter = map.magFilter = NearestFilter;
      map.unpackAlignment = 1;
      map.needsUpdate = true;
      this.uniforms.shopMap.value = map;
      this.uniforms.shopFrame.value = [bounds[0], bounds[2], width, depth];
      this.uniforms.shopOn.value = 1;
    }).catch(() => undefined).finally(() => { if (this.city === city) this.loading = false; });
  }
}
