// Classical Greek civic buildings: Pentelic marble and Attic poros limestone halls, Doric/Ionic stoas,
// peripteral temples, horse-shoe theatron, stadion and palaistra. One builder per Greek model id.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { colonnade, drum, ovalWall, peristyle, plinth, streetGable, terraces, windowRow } from "./civic-parts.ts";
import type { CivicBuilder, CivicBuilt, CivicLot } from "./civic-parts.ts";

const greek = {
  marble: "#ece3d0",
  cream: "#e3d6bc",
  poros: "#cfc0a2",
  stone: "#b9a788",
  plaster: "#dfd2b8",
  tile: "#c4744c",
  marbleTile: "#e8dec9",
  blue: "#3d5e87",
  ochre: "#b84f39",
  wood: "#7c5838",
  bronze: "#6b6149",
  sand: "#cdb994",
  water: "#4c7f88",
  leaf: "#5d7348",
  dark: "#3b3228",
} as const;

const scale = (lot: CivicLot): number => Math.min(1.5, Math.max(.8, 0.72 + lot.floors * .22));
const toStreet = (lot: CivicLot, offset: number): number => lot.z + lot.front * offset;

function tiledGable(m: CitySolids, x: number, y: number, z: number, w: number, d: number, rise: number, tile: string = greek.tile): number {
  m.box(x, y, z, w + .24, .14, d + .24, greek.marble);
  m.roof(x, y + .14, z, w + .32, rise, d + .32, tile, greek.cream, .55);
  return y + .14 + rise;
}

// Bouleuterion: council hall on a 3-step crepidoma with Doric hexastyle porch, pediment and bronze doors.
function bouleuterion(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f } = lot, k = scale(lot);
  const w = W * .82, d = D * .74, h = 2.6 * k;
  const base = plinth(m, lot, w + .4, d + .3, 3, greek.marble, .13);
  m.box(x, base, lot.z - f * d * .08, w, h, d * .82, greek.poros);
  const porchZ = toStreet(lot, d * .42);
  colonnade(m, x - w * .44, x + w * .44, porchZ, base, h, 6, greek.marble, greek.cream, .22);
  m.box(x, base, toStreet(lot, d * .33), .95 * k, 1.55 * k, .08, greek.bronze);
  windowRow(m, x, toStreet(lot, d * .34), f, base + h * .64, w * .66, 4, greek.marble, "#5c4a39", lot.seed, .36, .42);
  m.box(x, base + h, lot.z, w + .25, .26, d + .15, greek.marble);
  streetGable(m, x, base + h + .26, lot.z, w + .38, .85 * k, d + .26, greek.tile, greek.blue);
  const top = base + h + .26 + .85 * k;
  return { top, anchor: [x, top + .4, lot.z] };
}

// Dikasterion (Heliaia): long Doric stoa court facing a paved judicial enclosure.
function dikasterion(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .92, d = D * .44, h = 2.1 * k, bz = z - f * D * .2;
  m.ground(x, z, W - .2, D - .2, y + .02, greek.sand);
  const base = plinth(m, { ...lot, z: bz }, w + .2, d + .2, 2, greek.marble, .12);
  m.box(x, base, bz - f * d * .12, w, h, d * .72, greek.poros);
  colonnade(m, x - w * .46, x + w * .46, bz + f * d * .42, base, h, Math.max(6, Math.round(w / .9)), greek.marble, greek.cream, .2);
  for (const side of [-1, 1]) m.box(x + side * (w / 2 - .12), y, z + f * D * .2, .24, .9 * k, D * .45, greek.stone);
  m.box(x, y, toStreet(lot, D * .34), w * .52, .38, .48, greek.marble);
  const top = tiledGable(m, x, base + h, bz, w, d, .62 * k);
  return { top, anchor: [x, top + .4, z] };
}

// Toxotai Post: walled public archers' compound with limestone perimeter, barrack stoa and stone watchtower.
function toxotaiPost(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .88, d = D * .84, wall = 1.25 * k, t = .28;
  m.ground(x, z, w, d, y + .02, greek.sand);
  m.box(x, y, z - f * (d / 2 - t / 2), w, wall, t, greek.stone);
  for (const side of [-1, 1]) {
    m.box(x + side * (w / 2 - t / 2), y, z, t, wall, d, greek.stone);
    m.box(x + side * (w / 4 + .45), y, toStreet(lot, d / 2 - t / 2), w / 2 - .9, wall, t, greek.stone);
  }
  const bz = z - f * d * .16;
  m.box(x - w * .12, y, bz, w * .6, 1.55 * k, d * .36, greek.plaster);
  colonnade(m, x - w * .38, x + w * .14, bz + f * d * .22, y, 1.55 * k, 4, greek.poros, greek.marble, .18);
  tiledGable(m, x - w * .12, y + 1.55 * k, bz, w * .6, d * .38, .48 * k);
  const tx = x + w / 2 - .65, tz = toStreet(lot, d / 2 - .65), th = 3.6 * k;
  m.box(tx, y, tz, 1.05, th, 1.05, greek.poros);
  m.box(tx, y + th, tz, 1.25, .14, 1.25, greek.marble);
  m.roof(tx, y + th + .14, tz, 1.35, .45, 1.35, greek.tile, greek.cream, .55);
  m.box(tx, y + th + .58, tz, .22, .22, .22, illuminated("#e89a4a"));
  return { top: y + th + .6, anchor: [x, y + th + 1, z] };
}

// Krene Station (Astynomoi Cistern): civic fountain house with colonnaded draw-basin and twin stone cisterns.
function kreneStation(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .82, d = D * .52, h = 1.85 * k, bz = z - f * D * .16;
  m.ground(x, z, W - .2, D - .2, y + .02, greek.sand);
  const base = plinth(m, { ...lot, z: bz }, w + .2, d + .2, 2, greek.stone, .12);
  m.box(x, base, bz - f * d * .15, w, h, d * .65, greek.poros);
  colonnade(m, x - w * .44, x + w * .44, bz + f * d * .38, base, h, 5, greek.marble, greek.cream, .2);
  const top = tiledGable(m, x, base + h, bz, w, d, .55 * k);
  const basinZ = toStreet(lot, D * .24);
  m.box(x, y, basinZ, w * .72, .45, .75, greek.marble);
  m.ground(x, basinZ, w * .62, .56, y + .46, greek.water);
  for (const side of [-1, 1]) drum(m, x + side * w * .42, y, basinZ, .36, .62 * k, greek.stone, 10);
  return { top, anchor: [x, top + .45, z] };
}

// Asklepieion: healing sanctuary with abaton sleeping stoa, sacred spring and cypress grove.
function asklepieion(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .9, d = D * .82, wing = Math.min(1.25 * k, d * .3), h = 1.75 * k;
  m.ground(x, z, w, d, y + .02, greek.leaf);
  const backZ = z - f * (d / 2 - wing / 2);
  m.box(x, y, backZ, w, h, wing, greek.plaster);
  colonnade(m, x - w * .45, x + w * .45, backZ + f * (wing / 2 + .18), y, h, 7, greek.marble, greek.cream, .18);
  const top = tiledGable(m, x, y + h, backZ, w, wing + .3, .52 * k);
  for (const side of [-1, 1]) {
    const sx = x + side * (w / 2 - wing * .45);
    m.box(sx, y, z + f * wing * .2, wing * .85, h * .9, d - wing * 1.4, greek.poros);
    tiledGable(m, sx, y + h * .9, z + f * wing * .2, wing * .85, d - wing * 1.4, .4 * k);
    m.crown(x + side * w * .18, y + .03, toStreet(lot, d * .16), .35, .85, greek.leaf);
  }
  drum(m, x, y, toStreet(lot, d * .16), .38, .42, greek.marble, 10);
  m.oval(x, y + .43, toStreet(lot, d * .16), .3, .3, greek.water, 10);
  return { top, anchor: [x, top + .45, z] };
}

// Kerykeion: heralds' stoa and courier yard with milestone stele and waiting cart.
function kerykeion(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .56, d = D * .62, h = 1.9 * k, hx = x - W * .18, hz = z - f * D * .08;
  m.ground(x, z, W - .2, D - .2, y + .02, greek.sand);
  m.box(hx, y, hz, w, h, d, greek.poros);
  colonnade(m, hx - w * .42, hx + w * .42, hz + f * (d / 2 + .2), y, h, 4, greek.marble, greek.cream, .18);
  const top = tiledGable(m, hx, y + h, hz, w, d + .3, .55 * k);
  const yx = x + W * .28;
  m.box(yx, y + .3, z, .72, .26, 1.05, greek.wood);
  for (const s of [-1, 1]) m.box(yx + s * .42, y, z, .06, .46, .46, greek.dark);
  m.box(yx, y, toStreet(lot, D * .32), .26, .95, .26, greek.marble);
  return { top, anchor: [hx, top + .4, hz] };
}

// Doric Temple: 3-step outward crepidoma, hexastyle peristyle, recessed blue tympanum and marble-ribbed roof.
function doricTemple(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = Math.min(W * .66, D * 1.05), d = D * .78, h = 2.4 * k;
  m.ground(x, z, W - .2, D - .2, y + .01, greek.sand);
  const base = plinth(m, lot, w + .66, d + .66, 3, greek.marble, .15);
  m.box(x, base, z - f * .08, w * .64, h, d * .58, greek.cream);
  m.box(x, base, toStreet(lot, d * .22), .68, h * .72, .06, greek.bronze);
  peristyle(m, x, z, w - .24, d - .24, base, h, 6, 7, greek.marble, greek.cream);
  const eave = base + h;
  m.box(x, eave, z, w + .18, .28, d + .18, greek.marble);
  m.box(x, eave + .28, z, w + .28, .12, d + .28, greek.cream);
  streetGable(m, x, eave + .4, z, w + .36, .95 * k, d + .34, greek.marbleTile, greek.blue);
  m.box(x, y, toStreet(lot, d / 2 + .48), .58, .46, .42, greek.marble);
  const top = eave + .4 + .95 * k;
  return { top, anchor: [x, top + .4, z] };
}

// Theatron: Classical Greek concentric koilon seating around a circular orchestra and timber skene.
function theatron(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const rx = W * .46, rz = D * .42, h = 2.0 * k;
  m.ground(x, z, W - .2, D - .2, y + .02, greek.sand);
  ovalWall(m, x, y, z - f * D * .06, rx, rz, h, greek.stone, 18);
  terraces(m, x, y + .22, z - f * D * .06, rx * .95, rz * .95, 5, y + h, greek.poros, greek.sand, 18);
  m.oval(x, y + .24, z - f * D * .02, rx * .36, rz * .36, greek.cream, 14);
  const skeneZ = toStreet(lot, D * .34);
  m.box(x, y, skeneZ, W * .68, 1.45 * k, .68, greek.wood);
  colonnade(m, x - W * .28, x + W * .28, skeneZ - f * .38, y, 1.45 * k, 5, greek.cream, greek.marble, .15);
  const top = tiledGable(m, x, y + 1.45 * k, skeneZ, W * .68, .72, .42 * k);
  return { top: Math.max(top, y + h), anchor: [x, Math.max(top, y + h) + .5, z] };
}

// Stadion: Greek running course between stepped limestone seating embankments.
function stadion(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, y } = lot, k = scale(lot);
  const w = W * .92, d = D * .86, h = 1.65 * k;
  m.ground(x, z, w, d, y + .02, greek.sand);
  for (const side of [-1, 1]) {
    for (let r = 0; r < 4; r++) {
      const yy = y + r * (h / 4), inset = r * .22;
      m.box(x, yy, z + side * (d * .46 - inset), w * .94, h / 4, .26, r % 2 ? greek.poros : greek.stone);
    }
  }
  for (const sx of [-w * .42, w * .42]) m.box(x + sx, y + .03, z, .24, .18, d * .42, greek.marble);
  colonnade(m, x - w * .38, x + w * .38, z - d * .47, y + h, .9 * k, 6, greek.marble, greek.cream, .16);
  return { top: y + h + .9 * k, anchor: [x, y + h + 1.3 * k, z] };
}

// Palaistra: colonnaded peristyle exercise courtyard around a sanded wrestling floor and wash trough.
function palaistra(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .9, d = D * .84, wing = Math.min(1.1 * k, d * .26), h = 1.7 * k;
  m.ground(x, z, w, d, y + .02, "#d8c39b");
  m.box(x, y, z - f * (d / 2 - wing / 2), w, h, wing, greek.poros);
  tiledGable(m, x, y + h, z - f * (d / 2 - wing / 2), w, wing, .45 * k);
  for (const side of [-1, 1]) {
    const sx = x + side * (w / 2 - wing / 2);
    m.box(sx, y, z, wing, h * .92, d - wing, greek.plaster);
    tiledGable(m, sx, y + h * .92, z, wing, d - wing, .38 * k);
  }
  peristyle(m, x, z + f * wing * .1, w - wing * 2.2, d - wing * 2.1, y, h * .88, 5, 4, greek.marble, greek.cream);
  m.box(x, y, toStreet(lot, d * .36), w * .34, .36, .48, greek.marble);
  m.ground(x, toStreet(lot, d * .36), w * .28, .36, y + .37, greek.water);
  return { top: y + h + .6 * k, anchor: [x, y + h + 1.1 * k, z] };
}

// Argyrokopeion (Mint): walled silver mint compound with furnace chimney, stoa front and coin tables.
function argyrokopeion(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .86, d = D * .64, h = 2.1 * k, bz = z - f * D * .08;
  m.ground(x, z, W - .2, D - .2, y + .02, greek.sand);
  m.box(x, y, bz, w, h, d, greek.stone);
  colonnade(m, x - w * .42, x + w * .42, bz + f * (d / 2 + .2), y, h, 5, greek.poros, greek.marble, .2);
  windowRow(m, x, bz + f * (d / 2 + .02), f, y + h * .58, w * .72, 4, greek.marble, "#5c4a39", lot.seed, .34, .42);
  const top = tiledGable(m, x, y + h, bz, w, d + .28, .58 * k);
  m.box(x + w * .34, y + h, bz - f * d * .2, .52, 1.05 * k, .52, greek.ochre);
  for (const dx of [-w * .24, 0, w * .24]) {
    m.box(x + dx, y, toStreet(lot, D * .34), .62, .45, .36, greek.marble);
    m.box(x + dx, y + .45, toStreet(lot, D * .34), .18, .06, .18, "#d4b054");
  }
  return { top: Math.max(top, y + h + 1.05 * k), anchor: [x, top + .5, z] };
}

// Pinakotheke: painted panel gallery with Doric porch, pediment and terracotta frieze.
function pinakotheke(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f } = lot, k = scale(lot);
  const w = W * .78, d = D * .7, h = 2.35 * k;
  const base = plinth(m, lot, w + .3, d + .3, 3, greek.marble, .12);
  m.box(x, base, z - f * d * .08, w, h, d * .82, greek.cream);
  colonnade(m, x - w * .4, x + w * .4, toStreet(lot, d * .4), base, h, 4, greek.marble, greek.cream, .22);
  m.box(x, base + h * .42, toStreet(lot, d * .34), w * .56, .62 * k, .05, greek.ochre);
  m.box(x, base + h, z, w + .24, .22, d + .14, greek.marble);
  streetGable(m, x, base + h + .22, z, w + .36, .78 * k, d + .24, greek.marbleTile, greek.blue);
  const top = base + h + .22 + .78 * k;
  return { top, anchor: [x, top + .4, z] };
}

// Gymnasion Hall (Scroll Hall): colonnaded exedra hall for philosophy, rhetoric and scrolls.
function gymnasionHall(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .88, d = D * .62, h = 2.15 * k, bz = z - f * D * .1;
  m.ground(x, z, W - .2, D - .2, y + .02, greek.leaf);
  const base = plinth(m, { ...lot, z: bz }, w + .2, d + .2, 2, greek.marble, .12);
  m.box(x, base, bz - f * d * .12, w, h, d * .74, greek.cream);
  colonnade(m, x - w * .44, x + w * .44, bz + f * d * .42, base, h, 6, greek.marble, greek.cream, .19);
  windowRow(m, x, bz + f * d * .26, f, base + h * .52, w * .72, 5, greek.marble, "#5c4a39", lot.seed, .34, .44);
  const top = tiledGable(m, x, base + h, bz, w, d, .58 * k);
  for (const sx of [-w * .32, w * .32]) m.crown(x + sx, y + .03, toStreet(lot, D * .34), .34, .75, greek.leaf);
  return { top, anchor: [x, top + .4, z] };
}

// Metroon: Ionic archive sanctuary on a stepped terrace with records stoa and bronze doors.
function metroon(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f } = lot, k = scale(lot);
  const w = W * .9, d = D * .72, h = 2.5 * k;
  const base = plinth(m, lot, w + .3, d + .3, 3, greek.stone, .14);
  m.box(x, base, z - f * d * .1, w * .94, h, d * .76, greek.poros);
  colonnade(m, x - w * .45, x + w * .45, toStreet(lot, d * .4), base, h, Math.max(6, Math.round(w / .9)), greek.marble, greek.cream, .19);
  m.box(x, base, toStreet(lot, d * .28), .9 * k, 1.5 * k, .07, greek.bronze);
  windowRow(m, x, toStreet(lot, d * .29), f, base + h * .65, w * .76, 5, greek.marble, "#5c4a39", lot.seed, .32, .38);
  const top = tiledGable(m, x, base + h, z, w, d, .64 * k, greek.marbleTile);
  return { top, anchor: [x, top + .45, z] };
}

// Agora: open paved market square bordered by a back stoa, side colonnade, altar and shade plane trees.
function agora(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = scale(lot);
  const w = W * .94, d = D * .88, sw = Math.min(1.15 * k, d * .28), h = 1.8 * k;
  m.ground(x, z, w, d, y + .02, greek.sand);
  const bz = z - f * (d / 2 - sw / 2);
  m.box(x, y, bz, w, h, sw, greek.poros);
  colonnade(m, x - w * .45, x + w * .45, bz + f * (sw / 2 + .18), y, h, 7, greek.marble, greek.cream, .18);
  const top = tiledGable(m, x, y + h, bz, w, sw + .28, .48 * k);
  m.box(x, y, z + f * d * .1, .85, .52, .65, greek.marble);
  m.box(x, y + .52, z + f * d * .1, .98, .1, .78, greek.cream);
  for (const side of [-1, 1]) m.crown(x + side * w * .34, y + .03, toStreet(lot, d * .26), .38, .85, greek.leaf);
  return { top, anchor: [x, top + .5, z] };
}

export const greekModels = {
  bouleuterion, dikasterion, "toxotai-post": toxotaiPost, "krene-station": kreneStation, asklepieion,
  kerykeion, "doric-temple": doricTemple, theatron, stadion, palaistra, argyrokopeion,
  pinakotheke, "gymnasion-hall": gymnasionHall, metroon, agora,
} as const satisfies Record<string, CivicBuilder>;
