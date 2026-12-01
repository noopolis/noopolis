// Rome's civic buildings: the curia, basilica, guard and fire posts, hospital, post station, bank and archive here,
// temples, theatres, baths and the forum in civic-roman-public.ts. One builder per model id.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { colonnade, drum, plinth, streetGable } from "./civic-parts.ts";
import type { CivicBuilder, CivicBuilt, CivicLot } from "./civic-parts.ts";
import { romanPublicModels } from "./civic-roman-public.ts";
import { arcade, heightScale, roman, romanWindows, statue, tiledRoof, toStreet } from "./civic-roman-parts.ts";

// The senate house: a tall brick hall on steps with bronze doors, three high windows and a pediment to the street.
function curia(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f } = lot, k = heightScale(lot);
  const w = W * .62, d = D * .72, h = 3.5 * k;
  const base = plinth(m, lot, w + .7, d + .5, 3, roman.stone);
  m.box(x, base, lot.z, w, h, d, roman.brick);
  m.box(x, base, lot.z, w + .12, .3, d + .12, roman.marble);
  for (const side of [-1, 1]) m.box(x + side * (w / 2 + .05), base, lot.z + f * (d / 2 - .1), .3, h, .3, roman.warm);
  const faceZ = toStreet(lot, d / 2 + .02);
  m.box(x, base, faceZ, 1.05 * k, 1.9 * k, .1, roman.bronze);
  m.box(x, base + 1.9 * k, faceZ + f * .04, 1.4 * k, .22, .2, roman.marble);
  romanWindows(m, x, faceZ, f, base + h * .62, w * .62, 3, .8 * k, lot.seed);
  m.box(x, base + h, lot.z, w + .3, .3, d + .3, roman.marble);
  streetGable(m, x, base + h + .3, lot.z, w + .45, 1.05 * k, d + .45, roman.tile, roman.warm);
  m.box(x, base + h + .3 + 1.05 * k, toStreet(lot, d / 2 + .2), .22, .35, .22, roman.bronze);
  const top = base + h + .3 + 1.05 * k;
  return { top, anchor: [x, top + .45, lot.z] };
}

// The basilica (law courts): a long hall behind a colonnade, a clerestory over the nave and tiled roofs.
function basilica(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f, seed } = lot, k = heightScale(lot);
  const w = W * .92, d = D * .7, aisle = 1.9 * k;
  const base = plinth(m, lot, w + .3, d + .4, 2, roman.stone);
  m.box(x, base, lot.z, w, aisle, d, roman.wall);
  const porch = toStreet(lot, d / 2 + .25);
  colonnade(m, x - w / 2 + .2, x + w / 2 - .2, porch, base, aisle, Math.max(7, Math.round(w / .75)), roman.pale, roman.marble, .22);
  m.box(x, base + aisle, porch - f * .15, w + .1, .18, .7, roman.marble);
  m.box(x, base, toStreet(lot, d / 2 + .01), 1 * k, 1.4 * k, .06, roman.dark);
  // Lean-to aisle roofs, then the clerestory and the nave roof above them.
  m.box(x, base + aisle, lot.z, w + .2, .14, d + .2, roman.tile);
  const nave = d * .5, rise = 1.15 * k;
  m.box(x, base + aisle, lot.z, w * .94, rise, nave, roman.warm);
  romanWindows(m, x, lot.z + f * (nave / 2 + .02), f, base + aisle + .3, w * .8, 7, .45 * k, seed);
  romanWindows(m, x, lot.z - f * (nave / 2 + .02), -f, base + aisle + .3, w * .8, 7, .45 * k, seed + 1);
  const top = tiledRoof(m, x, base + aisle + rise, lot.z, w * .94, nave, .65 * k);
  return { top, anchor: [x, top + .4, lot.z] };
}

// An urban cohort post: a walled compound with a gate, a barrack block and a watchtower at the corner.
function statioUrbana(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = heightScale(lot);
  const w = W * .9, d = D * .86, wall = 1.35 * k, t = .3;
  m.ground(x, z, w, d, y + .02, roman.sand);
  m.box(x, y, z - f * (d / 2 - t / 2), w, wall, t, roman.warm);
  for (const side of [-1, 1]) {
    m.box(x + side * (w / 2 - t / 2), y, z, t, wall, d, roman.warm);
    m.box(x + side * (w / 4 + .55), y, toStreet(lot, d / 2 - t / 2), w / 2 - 1.1, wall, t, roman.warm);
    m.box(x + side * .75, y, toStreet(lot, d / 2 - t / 2), .5, wall + .5 * k, .5, roman.stone);
  }
  m.box(x, y + wall + .1 * k, toStreet(lot, d / 2 - t / 2), 2, .3, .55, roman.marble);
  m.box(x, y, toStreet(lot, d / 2 - .1), 1, wall * .85, .06, roman.wood);
  for (let i = 0; i < Math.round(w / .5); i++)
    m.box(x - w / 2 + .25 + i * .5, y + wall, z - f * (d / 2 - t / 2), .25, .22, t, roman.stone);
  const bz = z - f * d * .18;
  m.box(x - w * .1, y, bz, w * .62, 1.6 * k, d * .36, roman.wall);
  romanWindows(m, x - w * .1, bz + f * d * .18, f, y + .55 * k, w * .5, 4, .45 * k, lot.seed);
  tiledRoof(m, x - w * .1, y + 1.6 * k, bz, w * .62, d * .36, .55 * k);
  // The watchtower stands in the street corner of the compound.
  const tx = x + w / 2 - .55, tz = toStreet(lot, d / 2 - .55), th = 3.4 * k;
  m.box(tx, y, tz, 1, th, 1, roman.stone);
  romanWindows(m, tx, tz + f * .51, f, y + th * .6, .4, 1, .45, lot.seed);
  m.box(tx, y + th, tz, 1.25, .12, 1.25, roman.marble);
  for (const [dx, dz] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]] as const) m.box(tx + dx, y + th + .12, tz + dz, .12, .6, .12, roman.wood);
  m.roof(tx, y + th + .72, tz, 1.35, .45, 1.35, roman.tile, roman.tile, .55);
  m.box(tx, y + th + 1.2, tz, .06, .5, .06, roman.wood);
  m.box(tx + .18, y + th + 1.45, tz, .3, .2, .02, roman.purple);
  return { top: y + th + 1.17, anchor: [x, y + th + 1.6, z] };
}

// The vigiles' fire watch: a barrack hall, a tall open lookout, a cistern, water troughs and bucket racks.
function vigilesStation(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = heightScale(lot);
  const w = W * .7, d = D * .5, h = 1.9 * k, bx = x - W * .1, bz = z - f * D * .16;
  m.ground(x, z, W - .2, D - .2, y + .02, roman.sand);
  m.box(bx, y, bz, w, h, d, roman.brick);
  arcade(m, bx, bz + f * d / 2, y, w * .82, 4, h * .78, f, roman.wall);
  tiledRoof(m, bx, y + h, bz, w, d, .55 * k);
  const tx = x + W / 2 - .7, tz = z - f * D * .2, th = 4.2 * k;
  m.box(tx, y, tz, 1.1, th * .72, 1.1, roman.warm);
  for (const [dx, dz] of [[-.45, -.45], [.45, -.45], [-.45, .45], [.45, .45]] as const)
    m.box(tx + dx, y + th * .72, tz + dz, .12, th * .2, .12, roman.wood);
  m.box(tx, y + th * .72, tz, 1.2, .1, 1.2, roman.wood);
  m.box(tx, y + th * .72 + .1, tz, .36, .3, .36, illuminated("#e79a4f"));
  m.roof(tx, y + th * .92, tz, 1.4, .5, 1.4, roman.tile, roman.tile, .6);
  drum(m, tx, y, toStreet(lot, D * .22), .45, .7 * k, roman.stone, 10);
  m.oval(tx, y + .7 * k + .01, toStreet(lot, D * .22), .38, .38, roman.water, 10);
  // Troughs and buckets along the street side, ready for the next fire.
  const sz = toStreet(lot, D * .36);
  for (const dx of [-.3, .1]) {
    m.box(bx + dx * w, y, sz, w * .32, .35, .4, roman.stone);
    m.ground(bx + dx * w, sz, w * .28, .3, y + .36, roman.water);
  }
  for (let i = 0; i < 5; i++) {
    m.box(bx + w * .32 + i * .2, y, sz, .14, .18, .14, roman.wood);
    m.box(bx + w * .32 + i * .2, y + .18, sz, .1, .04, .02, roman.bronze);
  }
  return { top: y + th * .92 + .5, anchor: [x, y + th + .7, z] };
}

// The valetudinarium: a ring of ward wings around a garden court, entered through a gate on the street.
function valetudinarium(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = heightScale(lot);
  const w = W * .92, d = D * .86, wing = Math.min(1.4 * k, d * .3), h = 1.7 * k;
  m.ground(x, z, w - wing * 2, d - wing * 2, y + .03, roman.leaf);
  for (const side of [-1, 1]) {
    // Back and front wings run along X; the front one is split by the gate.
    const wz = z + side * (d / 2 - wing / 2), street = side === f;
    if (street) for (const s of [-1, 1]) {
      const half = (w - 1.4) / 2, cx = x + s * (.7 + half / 2);
      m.box(cx, y, wz, half, h, wing, roman.wall);
      romanWindows(m, cx, wz + side * (wing / 2 + .01), side, y + h * .45, half * .8, 3, .4 * k, lot.seed);
      tiledRoof(m, cx, y + h, wz, half, wing, .45 * k);
    } else {
      m.box(x, y, wz, w, h, wing, roman.wall);
      romanWindows(m, x, wz + side * (wing / 2 + .01), side, y + h * .45, w * .85, 6, .4 * k, lot.seed + 1);
      tiledRoof(m, x, y + h, wz, w, wing, .45 * k);
    }
    // The side wings run along Z under gables of their own.
    const sx = x + side * (w / 2 - wing / 2), inner = d - wing * 2;
    m.box(sx, y, z, wing, h, inner, roman.warm);
    m.box(sx, y + h, z, wing + .2, .14, inner, roman.marble);
    streetGable(m, sx, y + h + .14, z, wing + .3, .45 * k, inner, roman.tile, roman.warm);
  }
  const gz = toStreet(lot, d / 2 - wing / 2);
  m.box(x - .75, y, gz, .3, h + .3, wing, roman.stone);
  m.box(x + .75, y, gz, .3, h + .3, wing, roman.stone);
  m.box(x, y + h, gz, 1.8, .3, wing, roman.marble);
  for (let i = 0; i < 4; i++) m.crown(x + (i % 2 ? .8 : -.8), y + .03, z + (i < 2 ? -.4 : .4), .35, .7, roman.leaf);
  drum(m, x, y, z, .3, .4, roman.stone, 8);
  return { top: y + h + .6 * k, anchor: [x, y + h + 1.2, z] };
}

// The post station: a hall behind an arcade, a stable yard with a fence, a waiting cart and a trough.
function cursusStatio(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = heightScale(lot);
  const w = W * .58, d = D * .62, h = 2 * k, hx = x - W * .18, hz = z - f * D * .08;
  m.box(hx, y, hz, w, h, d, roman.wall);
  arcade(m, hx, hz + f * d / 2, y, w * .9, 3, h * .8, f);
  romanWindows(m, hx, hz - f * (d / 2 + .02), -f, y + h * .4, w * .7, 3, .45 * k, lot.seed);
  const top = tiledRoof(m, hx, y + h, hz, w, d, .6 * k);
  const yx = x + W * .3, yw = W * .36;
  m.ground(yx, z, yw, D * .86, y + .02, "#cbb488");
  for (let i = 0; i < 6; i++) {
    const fx = yx - yw / 2 + yw * i / 5;
    m.box(fx, y, z - f * D * .42, .08, .7, .08, roman.wood);
  }
  m.box(yx, y + .55, z - f * D * .42, yw, .07, .05, roman.wood);
  m.box(yx + yw / 2, y + .55, z, .05, .07, D * .84, roman.wood);
  m.box(yx + yw / 2, y, z - f * D * .2, .08, .7, .08, roman.wood);
  // A cart with spoked wheels, shafts toward the street.
  const cz = z + f * D * .05;
  m.box(yx, y + .35, cz, .8, .3, 1.2, roman.wood);
  for (const s of [-1, 1]) {
    m.box(yx + s * .45, y, cz, .06, .5, .5, roman.dark);
    m.box(yx + s * .2, y + .4, cz + f * .9, .05, .05, .7, roman.wood);
  }
  m.box(yx, y, z - f * D * .3, .9, .3, .35, roman.stone);
  m.ground(yx, z - f * D * .3, .78, .25, y + .31, roman.water);
  m.box(x + W / 2 - .3, y, toStreet(lot, D / 2 - .3), .3, .8, .3, roman.marble);
  return { top, anchor: [hx, top + .4, hz] };
}

// A bank of money changers: tabernae under an arcade with counters and awnings, rooms above, a strongbox.
function argentaria(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f, y, seed } = lot, k = heightScale(lot);
  const w = W * .9, d = D * .6, story = 1.6 * k, bz = lot.z - f * D * .05;
  m.box(x, y, bz, w, story * 2, d, roman.warm);
  const faceZ = bz + f * d / 2, bays = Math.max(3, Math.round(w / 1.6));
  arcade(m, x, faceZ, y, w * .94, bays, story * .9, f, roman.stone);
  for (let i = 0; i < bays; i++) {
    const cx = x - w * .47 + w * .94 * (i + .5) / bays;
    m.box(cx, y, faceZ + f * .45, w * .94 / bays * .62, .55, .35, roman.wood);
    m.box(cx, y + .55, faceZ + f * .45, w * .94 / bays * .66, .05, .4, roman.marble);
    for (const dx of [-.12, .05, .18]) m.box(cx + dx, y + .6, faceZ + f * .45, .07, .03 + (i + 1) * .01, .07, "#d6b24f");
  }
  m.box(x, y + story, faceZ + f * .55, w, .08, .9, roman.tile);
  romanWindows(m, x, faceZ, f, y + story * 1.25, w * .86, bays + 1, .55 * k, seed);
  const top = tiledRoof(m, x, y + story * 2, bz, w, d, .65 * k);
  m.box(x + w * .42, y, toStreet(lot, D * .4), .55, .45, .4, roman.bronze);
  m.box(x + w * .42, y + .45, toStreet(lot, D * .4), .6, .06, .45, roman.dark);
  return { top, anchor: [x, top + .4, bz] };
}

// The tabularium: a massive archive on a high substructure, an arcaded gallery and an attic storey above.
function tabularium(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y, seed } = lot, k = heightScale(lot);
  const w = W * .94, d = D * .8, sub = 1.7 * k, gallery = 1.5 * k, attic = .9 * k;
  m.box(x, y, z, w, sub, d, roman.stone);
  for (let i = 0; i < 7; i++) m.box(x - w * .42 + w * .84 * i / 6, y + sub * .45, z + f * (d / 2 + .02), .22, .32, .05, illuminated("#5b4334", i === 3));
  m.box(x, y, z + f * (d / 2 + .02), .9 * k, 1.1 * k, .06, roman.dark);
  const gd = d * .92;
  m.box(x, y + sub, z - f * .1, w * .96, gallery, gd - .3, roman.wall);
  arcade(m, x, z - f * .1 + f * ((gd - .3) / 2), y + sub, w * .9, Math.max(5, Math.round(w / 1.1)), gallery * .92, f, roman.marble);
  colonnade(m, x - w * .45, x + w * .45, z - f * .1 + f * ((gd - .3) / 2 + .2), y + sub, gallery, Math.max(6, Math.round(w / 1.1)) + 1,
    roman.pale, roman.marble, .16);
  m.box(x, y + sub + gallery, z, w * .98, .2, d * .96, roman.marble);
  m.box(x, y + sub + gallery + .2, z - f * .2, w * .84, attic, d * .7, roman.warm);
  romanWindows(m, x, z - f * .2 + f * (d * .35 + .01), f, y + sub + gallery + .4, w * .7, 6, attic * .45, seed);
  const top = tiledRoof(m, x, y + sub + gallery + .2 + attic, z - f * .2, w * .84, d * .7, .55 * k);
  statue(m, x + w * .42, y + sub + gallery + .2, z + f * (d * .42), .55 * k);
  return { top, anchor: [x, top + .4, z] };
}

export const romanModels = {
  curia, basilica, "statio-urbana": statioUrbana, "vigiles-station": vigilesStation, valetudinarium,
  "cursus-statio": cursusStatio, argentaria, tabularium, ...romanPublicModels,
} as const satisfies Record<string, CivicBuilder>;
