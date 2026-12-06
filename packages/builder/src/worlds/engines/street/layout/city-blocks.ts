import {
  amsterdamCanalBridge, amsterdamCanalQuay, amsterdamCivicPlot,
  amsterdamResidentialPlot, amsterdamTreePit, amsterdamArchedBridge, amsterdamBikeLanes, amsterdamCanalBoats, amsterdamQuayBikeStrips,
} from "./amsterdam-streetscape.ts";
import { drawCityPark, layOutPark } from "./city-parks.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { house, workplace } from "./city-buildings.ts";
export { house } from "./city-buildings.ts";
import { neighborhoodPaths } from "./street-path-city.ts";
import { installTransitHub } from "./street-transit-hub.ts";
import { transitHubMesh } from "./street-transit-hub-mesh.ts";
import { transitSize } from "./street-transit-fleet.ts";
import { drawn } from "./street-scene.ts";
import type { NeighborhoodLayout } from "./street-scene.ts";
import { paintStreetPaths } from "./street-paths-paint.ts";
import { pavingBox, pavingGround } from "./street-paving.ts";
import { romanCanalBridge, romanParkPavilion } from "./roman-street-masonry.ts";
import {
  AMSTERDAM_CURB, AMSTERDAM_ROAD, AMSTERDAM_WATER, AMSTERDAM_WATER_DEEP, AMSTERDAM_WATER_LIGHT,
  amsterdamElmColor, isAmsterdamArt,
} from "./skin-amsterdam.ts";
import {
  FLORENCE_CURB, FLORENCE_ROAD, FLORENCE_WATER, FLORENCE_WATER_DEEP, FLORENCE_WATER_LIGHT, isFlorenceArt,
} from "./skin-florence.ts";
import {
  BERLIN_LINDEN_FOLIAGE, BERLIN_ROAD, BERLIN_SIDE_LANE, BERLIN_SPREE_WATER,
  berlinBlockSurface, berlinCanalBridge, berlinCanalQuay, berlinCivicPlot,
  berlinParkPavilion, berlinResidentialPlot, berlinTreePit,
} from "./skin-berlin.ts";
import {
  TOKYO_FOLIAGE, TOKYO_MARK, TOKYO_ROAD, tokyoBlockBase, tokyoCanalBridge, tokyoCanalQuay,
  tokyoCivicPlot, tokyoResidentialPlot, tokyoTreePit,
} from "./skin-tokyo.ts";
import { neighborhoodBlockTrees } from "./street-trees.ts";
import type { StreetTree } from "./street-trees.ts";

const foliage = ["#83a96d", "#9db571", "#63947d", "#aec67e", "#75a889"];
const isRomanArt = (dressing?: StreetDressing, fallback = false): boolean =>
  dressing?.architecture ? dressing.architecture === "roman" : fallback;
const isBerlinArt = (dressing?: StreetDressing): boolean => dressing?.architecture === "berlin";
const isTokyoArt = (dressing?: StreetDressing): boolean => dressing?.architecture === "tokyo";
function tree(m: CitySolids, { x, z, base, size, variant: k }: StreetTree, roman = false, tokyo = false, berlin = false, amsterdam = false): void {
  const col = amsterdam
    ? amsterdamElmColor(k)
    : tokyo
      ? (TOKYO_FOLIAGE[k % TOKYO_FOLIAGE.length] ?? "")
      : berlin
        ? (BERLIN_LINDEN_FOLIAGE[k % BERLIN_LINDEN_FOLIAGE.length] ?? "")
        : (foliage[k % foliage.length] ?? "");
  if (tokyo && base >= 0.25) tokyoTreePit(m, x, base, z, size);
  else if (berlin && base >= 0.25) berlinTreePit(m, x, base, z, size);
  else if (!roman && base >= 0.25) amsterdamTreePit(m, x, base, z, size);
  else m.oval(x + 0.32 * size, base + 0.015, z + 0.2 * size, 0.92 * size, 0.59 * size, "#97a581");
  m.box(x, base, z, 0.22 * size, 1.05 * size, 0.21 * size, amsterdam ? "#62503e" : berlin ? "#6b5844" : "#8f7759");
  m.crown(x, base + 0.66 * size, z, (berlin ? 1.12 : 0.97) * size, (berlin ? 1.88 : 1.78) * size, col);
}
function bench(m: CitySolids, x: number, z: number): void {
  for (const side of [-0.52, 0.52]) {
    m.box(x + side, 0.29, z, 0.055, 0.26, 0.26, "#556460");
    m.box(x + side, 0.55, z - 0.12, 0.04, 0.26, 0.04, "#556460");
  }
  m.box(x, 0.55, z, 1.44, 0.045, 0.28, "#bf9264");
  m.box(x, 0.69, z - 0.12, 1.44, 0.11, 0.04, "#cca371");
}
function boat(m: CitySolids, x: number, z: number, col: Material): void {
  m.box(x, -0.25, z, 1.05, 0.33, 3.7, "#554f49");
  m.box(x, 0.04, z, 1.04, 0.14, 3.45, "#d1ac78");
  m.box(x, 0.18, z - 0.16, 0.92, 0.55, 2.46, col);
  m.box(x, 0.72, z - 0.16, 1.01, 0.1, 2.56, "#e1d5ae");
  for (const side of [-1, 1])
    for (const offset of [-0.83, -0.18, 0.46])
      m.box(x + 0.47 * side, 0.38, z + offset, 0.024, 0.18, 0.38, "#a7d2cb");
}
function park(m: CitySolids, x: number, z: number, w: number, d: number, roman = false, berlin = false): void {
  m.box(x, 0.07, z, w, 0.22, d, roman ? "#d8c7a6" : "#719763");
  m.ground(x, z, w - 0.55, 0.93, 0.315, "#ddcfaf");
  m.ground(x, z, 1.1, d - 0.55, 0.32, "#ddcfaf");
  for (const side of [-1, 1]) bench(m, x + side * 2.3, z + 0.79);
  m.oval(x, 0.333, z, 2.05, 1.47, "#e7d8b7");
  m.oval(x, 0.344, z, 1.61, 1.11, "#70afa8");
  const gx = x + w * 0.25,
    gz = z + d * 0.2;
  if (roman) {
    romanParkPavilion(m, gx, gz);
  } else if (berlin) {
    berlinParkPavilion(m, gx, gz);
  } else {
    m.box(gx, 0.32, gz, 3.32, 0.19, 2.76, "#d3b78c");
    for (const a of [-1, 1])
      for (const b of [-1, 1]) m.box(gx + a * 1.29, 0.5, gz + b * 1.04, 0.12, 1.59, 0.12, "#ae9065");
    m.roof(gx, 2.06, gz, 3.65, 0.94, 3.16, "#78918a", "#bda37b", 1.24);
  }
}
function flankPark(m: CitySolids, x: number, z: number, w: number, d: number, roman = false): void {
  pavingBox(m, x, 0.04, z, w, 0.22, d, roman ? "#e5d5b5" : "#d6cdbc");
  m.ground(x, z, w - 0.55, d - 0.56, 0.274, roman ? "#d8c7a6" : "#719763");
  m.ground(x, z, w - 0.55, 0.93, 0.285, "#ddcfaf");
  m.ground(x, z, 1.0, d - 0.56, 0.287, "#ddcfaf");
  const rx = Math.min(1.85, w * 0.16), rz = Math.min(1.4, d * 0.09);
  m.oval(x, 0.3, z, rx, rz, "#e7d8b7");
  m.oval(x, 0.31, z, rx * 0.78, rz * 0.75, "#70afa8");
  for (const side of [-1, 1]) bench(m, x + side * Math.min(2.4, w * 0.24), z + 0.85);
}
export function streetMesh(city: NeighborhoodLayout, dressing?: StreetDressing): CitySolids {
  const romanLayout = city.architecture === "roman";
  installTransitHub(city, false, romanLayout);
  for (const place of city.places.values()) if (place.kind === "park") layOutPark(drawn(place), false);
  const paths = city.streetPaths = neighborhoodPaths(city, romanLayout);
  const m = citySolids(),
    roman = isRomanArt(dressing, city.architecture === "roman"),
    amsterdam = isAmsterdamArt(dressing),
    florence = isFlorenceArt(dressing),
    berlin = isBerlinArt(dressing),
    tokyo = isTokyoArt(dressing),
    [l, r, b, t] = city.bounds,
    cx = (l + r) / 2,
    cz = (b + t) / 2;
  const road = roman ? "#b8a382" : amsterdam ? AMSTERDAM_ROAD : florence ? FLORENCE_ROAD : tokyo ? TOKYO_ROAD : berlin ? BERLIN_ROAD : "#818a88",
    half = city.channelWidth / 2,
    ch = city.channelX;
  m.box(cx, -1.42, cz, r - l, 1.23, t - b, "#b4a58a");
  pavingBox(m, cx, -0.25, cz, r - l + 0.08, 0.27, t - b + 0.08, road);
  // The recessed canal has its own bed, quays and crossings.
  const crossZ = [b + 1.65, ...city.zs.map((z) => z + city.depth / 2 + city.gap / 2)];
  const dockZs = city.zs.map((z, row) => z + (row % 2 ? 1 : -1) * city.depth * 0.12);
  m.ground(ch, cz, 2 * half, t - b, 0.044, city.canal ? (amsterdam ? AMSTERDAM_WATER : florence ? FLORENCE_WATER : berlin ? BERLIN_SPREE_WATER : "#6ba9a8") : "#789b6b");
  if (city.canal && !roman) {
    if (berlin) berlinCanalQuay(m, ch, half, b, t, crossZ, dockZs);
    else if (tokyo) tokyoCanalQuay(m, ch, half, b, t, crossZ, dockZs);
    else amsterdamCanalQuay(m, ch, half, b, t, crossZ, dockZs);
    if (amsterdam) amsterdamQuayBikeStrips(m, ch, half, b, t);
  } else {
    for (const side of [-1, 1]) {
      m.box(ch + side * (half + 0.08), 0.05, cz, 0.95, 0.25, t - b, "#ded0b0");
      m.box(ch + side * (half - 0.45), 0.065, cz, 0.17, 0.24, t - b, "#c5b995");
    }
  }
  if (city.canal) {
    for (let i = 0; i < Math.floor((t - b) * 1.4); i++) {
      const z = b + 1 + ((i * 0.71) % (t - b - 2)),
        x = ch - 2.83 + (((i * 137) % 110) / 110) * 5.66;
      const ripple = amsterdam
        ? (i % 3 === 0 ? AMSTERDAM_WATER_LIGHT : AMSTERDAM_WATER_DEEP)
        : florence
          ? (i % 3 === 0 ? FLORENCE_WATER_LIGHT : FLORENCE_WATER_DEEP)
          : (i % 3 === 0 ? "#a4cfbf" : "#82bab1");
      m.ground(x, z, 0.15 + (i % 4) * 0.18, 0.045, 0.065, ripple);
    }
    if (amsterdam) {
      amsterdamCanalBoats(m, ch, half, b, t, crossZ, dockZs);
    } else {
      for (let row = 0; row < city.zs.length; row++)
        boat(m, ch + (row % 2 ? 1.9 : -1.9), (city.zs[row] ?? 0) + 2, row % 2 ? "#9d684f" : "#447e83");
    }
  } else {
    m.ground(ch, cz, 1.2, t - b, 0.065, "#dcccb0");
  }
  for (const z of crossZ) {
    if (roman) romanCanalBridge(m, ch, z, city.channelWidth, road);
    else if (amsterdam) amsterdamArchedBridge(m, ch, z, b, city.channelWidth, road);
    else if (berlin) berlinCanalBridge(m, ch, z, b, city.channelWidth, road);
    else if (tokyo) tokyoCanalBridge(m, ch, z, b, city.channelWidth, road);
    else amsterdamCanalBridge(m, ch, z, b, city.channelWidth, road);
  }
  for (let row = 0; row < city.zs.length; row++)
    for (let col = 0; col < city.xs.length; col++) {
      const index = row * city.xs.length + col,
        block = city.blocks[index],
        x = city.xs[col] ?? 0,
        z = city.zs[row] ?? 0,
        w = city.width,
        d = city.depth;
      if (!block) {
        park(m, x, z, w, d, roman, berlin);
        continue;
      }
      m.tag(block.district.id);
      if (tokyo) {
        tokyoBlockBase(m, x, z, w, d, road);
      } else {
        pavingBox(m, x, 0.04, z, w, 0.22, d, roman ? "#e5d5b5" : amsterdam ? AMSTERDAM_CURB : florence ? FLORENCE_CURB : berlin ? "#d8d2c5" : "#d6cdbc");
        if (roman) m.ground(x, z, w - 0.55, d - 0.56, 0.274, "#d8c7a6");
        else if (berlin) berlinBlockSurface(m, x, z, w, d);
        else pavingGround(m, x, z, w - 0.55, d - 0.56, 0.274, "#b68d76");
        pavingGround(m, x, z, w - 0.1, 2.52, 0.283, roman ? "#dfcfa9" : berlin ? "#d8d2c5" : "#d9ccb0");
        pavingGround(m, x, z, w + 0.12, 1.65, 0.29, berlin ? BERLIN_SIDE_LANE : road);
      }
      if (amsterdam) amsterdamBikeLanes(m, x, z, w, d);
      for (const { side, plots, civicX } of block.frontages) {
        if (roman) m.ground(civicX, z + side * 4.7, 8.58, 6.47, 0.305, "#d5c29e");
        else if (berlin) berlinCivicPlot(m, civicX, z, side);
        else if (tokyo) tokyoCivicPlot(m, civicX, z, side);
        else amsterdamCivicPlot(m, civicX, z, side);
        bench(m, civicX + 2.78, z + side * 1.39);
        for (const [i, xx] of plots.entries()) {
          if (roman) {
            m.ground(xx, z + side * 4.65, 4.71, 6.54, 0.303, i % 3 === 0 ? "#dac9a8" : "#d2c09d");
          } else {
            const hasHouse = block.homes.some((h) => Math.abs(h.x - xx) < 1.5 && h.side === side);
            if (berlin) berlinResidentialPlot(m, xx, z, side, hasHouse, i + index);
            else if (tokyo) tokyoResidentialPlot(m, xx, z, side, hasHouse, i + index);
            else amsterdamResidentialPlot(m, xx, z, side, hasHouse, i + index);
          }
        }
      }
      for (let i = 0; i < 4; i++) m.ground(x - 11 + i * 6.7, z + d / 2 + 2, 0.96, 0.075, 0.085, tokyo ? TOKYO_MARK : "#d7cfaf");
      block.homes.forEach(p => house(m, drawn(p), dressing?.forPlace?.(p.id, p.district) ?? dressing));
      m.tag(null);
      block.civic.forEach(p => {
        const art = dressing?.forPlace?.(p.id, p.district) ?? dressing;
        if (p.kind === "park") drawCityPark(m, drawn(p), false, art);
        else workplace(m, drawn(p), art);
      });
      m.tag(null);
    }
  for (const placed of neighborhoodBlockTrees(city)) {
    m.tag(placed.tag ?? null);
    tree(m, placed, roman, tokyo, berlin, amsterdam);
  }
  m.tag(null);
  if (city.hub) {
    for (const flank of city.hub.flanks) flankPark(m, flank.x, flank.z, flank.width, flank.depth, roman);
    transitHubMesh(m, city.hub, transitSize("bus", city.hub.scale), dressing?.architecture);
  }
  paintStreetPaths(m, paths, city, false, roman, dressing);
  return m;
}
