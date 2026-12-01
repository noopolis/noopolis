// Rome's buildings for worship, shows, bathing and learning, and the forum. One builder per model id.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { colonnade, dome, drum, ovalWall, plinth, streetGable } from "./civic-parts.ts";
import type { CivicBuilt, CivicLot } from "./civic-parts.ts";
import { arcade, cavea, halfRingWall, heightScale, roman, romanWindows, statue, tiledRoof, toStreet } from "./civic-roman-parts.ts";

// A temple on a podium: steps across the front, a pronaos of columns and a pediment facing the street.
function pedimentTemple(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f } = lot, k = heightScale(lot);
  const w = Math.min(W * .66, D * 1.1), d = D * .86, podium = .78 * k;
  m.ground(x, lot.z, W - .2, D - .2, lot.y + .01, roman.sand);
  m.box(x, lot.y, lot.z - f * .2, w, podium, d - .4, roman.stone);
  const steps = 5;
  for (let i = 0; i < steps; i++)
    m.box(x, lot.y + i * podium / steps, toStreet(lot, d / 2 - .2 - i * .14), w * .82, podium / steps, .3 + (steps - i) * .14, roman.marble);
  const floor = lot.y + podium, colH = 2.3 * k;
  m.box(x, floor, lot.z - f * d * .2, w * .78, colH, d * .5, roman.wall);
  m.box(x, floor, toStreet(lot, d * .05), .7, colH * .7, .06, roman.bronze);
  const porch = toStreet(lot, d * .28);
  colonnade(m, x - w / 2 + .25, x + w / 2 - .25, porch, floor, colH, 6, roman.pale, roman.marble);
  colonnade(m, x - w / 2 + .25, x + w / 2 - .25, porch - f * .75, floor, colH, 4, roman.pale, roman.marble);
  for (const side of [-1, 1]) colonnade(m, x + side * (w / 2 - .25), x + side * (w / 2 - .25), lot.z - f * d * .2, floor, colH, 1, roman.pale);
  const eave = floor + colH;
  m.box(x, eave, lot.z - f * .2, w + .1, .32, d - .4, roman.marble);
  streetGable(m, x, eave + .32, lot.z - f * .2, w + .3, 1 * k, d - .2, roman.tile, roman.pale);
  m.box(x, lot.y, toStreet(lot, d / 2 + .55), .6, .5, .45, roman.marble);
  m.box(x, lot.y + .5, toStreet(lot, d / 2 + .55), .7, .08, .55, roman.stone);
  const top = eave + .32 + k;
  return { top, anchor: [x, top + .35, lot.z] };
}

// A Roman theatre: its arcaded curve and gate face the street; inside, the seats fall to a stage building at the
// back whose columned front (the scaenae frons) faces the audience.
function theatrum(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f, y } = lot, k = heightScale(lot);
  const stage = toStreet(lot, -D * .32), r = Math.min(W * .48, D * .8), top = y + 1.9 * k;
  m.ground(x, lot.z, W - .2, D - .2, y + .01, roman.sand);
  cavea(m, x, y + .25, stage, r, 6, top, -f, roman.stone);
  halfRingWall(m, x, y, stage, r, top - y, -f);
  m.box(x, y, stage + f * r, 1 * k, 1.25 * k, .35, roman.dark);
  m.box(x, y + 1.25 * k, stage + f * r, 1.3 * k, .22, .45, roman.marble);
  m.oval(x, y + .2, stage + f * .55, r * .22, r * .22, roman.marble, 10);
  const frons = 2.7 * k, sw = Math.min(W * .9, r * 2.05);
  m.box(x, y, stage - f * .35, sw, frons, .9, roman.wall);
  m.box(x, y + .32, stage + f * .3, sw * .86, .3, .5, roman.wood);
  colonnade(m, x - sw * .42, x + sw * .42, stage + f * .2, y + .62, 1.2 * k, 8, roman.pale, roman.marble, .16);
  colonnade(m, x - sw * .38, x + sw * .38, stage + f * .2, y + .62 + 1.2 * k, frons - .62 - 1.2 * k, 6, roman.pale, roman.marble, .14);
  arcade(m, x, stage - f * .82, y, sw * .7, 3, 1.5 * k, -f);
  const roofTop = tiledRoof(m, x, y + frons, stage - f * .35, sw, .9, .45);
  return { top: roofTop, anchor: [x, roofTop + .5, stage] };
}

// An amphitheatre: an oval wall of arcaded tiers around stepped seats and a sand arena.
function amphitheatrum(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, y } = lot, k = heightScale(lot);
  const rx = W * .5, rz = D * .5, h = 2.6 * k;
  ovalWall(m, x, y, z, rx, rz, h, roman.wall, 26, roman.dark, 3);
  for (let t = 1; t < 3; t++) ovalWall(m, x, y + h * t / 3 - .06, z, rx * 1.012, rz * 1.012, .12, roman.marble, 26);
  ovalWall(m, x, y + h, z, rx * 1.02, rz * 1.02, .18, roman.marble, 26);
  // Seats fall from the rim to the arena wall; the sand floor lies inside it.
  cavea(m, x, y + .6, z, rx * .98, 5, y + h, 1, roman.stone, 26, rz * .98, Math.PI * 2, rx * .5);
  ovalWall(m, x, y + .4, z, rx * .5, rz * .5, .2 + .2 * k, roman.pale, 18);
  m.oval(x, y + .42, z, rx * .5, rz * .5, roman.sand, 18);
  m.box(x, y, toStreet(lot, rz - .15), 1.1 * k, 1.5 * k, .5, roman.dark);
  m.box(x, y + 1.5 * k, toStreet(lot, rz - .1), 1.4 * k, .3, .6, roman.marble);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    m.box(x + rx * Math.cos(a), y + h, z + rz * Math.sin(a), .08, .9, .08, roman.wood);
  }
  m.box(x, y + h + .55, toStreet(lot, -rz * .96), .5, .35, .04, roman.purple);
  return { top: y + h + .18, anchor: [x, y + h + .9, z] };
}

// Public baths: a domed caldarium, a vaulted hall, a palaestra yard and an open pool.
function thermae(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = heightScale(lot), seed = lot.seed;
  const hall = 2.2 * k, hx = x - W * .12, hw = W * .62, hd = D * .62, hz = lot.z - f * D * .1;
  m.ground(x, z, W - .1, D - .1, y + .01, roman.sand);
  m.box(hx, y, hz, hw, hall, hd, roman.brick);
  romanWindows(m, hx, hz + f * hd / 2, f, y + hall * .5, hw * .8, 4, .62 * k, seed);
  arcade(m, hx, hz + f * hd / 2, y, hw * .7, 3, hall * .42, f, roman.wall);
  const r = Math.min(hw, hd) * .34;
  drum(m, hx, y + hall, hz, r, .45 * k, roman.wall, 14);
  dome(m, hx, y + hall + .45 * k, hz, r, "#d9c6a3", r * .85, 14);
  m.oval(hx, y + hall + .45 * k + r * .85 + .01, hz, .22, .22, roman.marble, 8);
  for (const side of [-1, 1]) tiledRoof(m, hx + side * hw * .34, y + hall, hz, hw * .28, hd, .5);
  // The palaestra and its pool beside the halls.
  const px = x + W * .33, pw = W * .3;
  m.ground(px, z, pw, D * .85, y + .03, "#dcc49a");
  m.ground(px, z + f * D * .12, pw * .8, D * .38, y + .05, roman.stone);
  m.ground(px, z + f * D * .12, pw * .68, D * .3, y + .07, illuminated(roman.water, false));
  colonnade(m, px - pw / 2, px + pw / 2, z - f * D * .38, y, 1.3 * k, 4, roman.pale, roman.marble, .18);
  m.box(px, y + 1.3 * k, z - f * D * .38, pw + .2, .14, .5, roman.tile);
  const top = y + hall + .45 * k + r * .85;
  return { top, anchor: [hx, top + .4, hz] };
}

// A picture gallery: a long wing behind a columned portico under a pediment, statues in front.
function pinacotheca(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f } = lot, k = heightScale(lot);
  const base = plinth(m, lot, W * .92, D * .82, 2, roman.stone);
  const w = W * .86, d = D * .5, h = 2.1 * k, bz = lot.z - f * D * .1;
  m.box(x, base, bz, w, h, d, roman.wall);
  romanWindows(m, x, bz + f * d / 2, f, base + h * .55, w * .9, 6, .42 * k, lot.seed);
  m.box(x, base, bz + f * d / 2, .8, 1.25 * k, .08, roman.bronze);
  const roofTop = tiledRoof(m, x, base + h, bz, w, d, .7 * k);
  const porch = toStreet(lot, D * .3), pw = w * .46;
  colonnade(m, x - pw / 2, x + pw / 2, porch, base, h, 4, roman.pale, roman.marble);
  m.box(x, base + h, bz + f * (d / 2 + .5), pw + .3, .26, 1.3, roman.marble);
  streetGable(m, x, base + h + .26, bz + f * (d / 2 + .55), pw + .4, .62 * k, 1.4, roman.tile, roman.pale);
  for (const side of [-1, 1]) statue(m, x + side * w * .38, base, toStreet(lot, D * .32), .9 * k, roman.marble);
  return { top: roofTop, anchor: [x, roofTop + .4, bz] };
}

// A library: a reading hall with an apse at each end and a portico on the street.
function bibliotheca(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, width: W, depth: D, front: f } = lot, k = heightScale(lot);
  const base = plinth(m, lot, W * .8, D * .84, 2, roman.stone);
  const w = W * .6, d = D * .56, h = 2.5 * k, bz = lot.z - f * D * .08;
  m.box(x, base, bz, w, h, d, roman.warm);
  for (const side of [-1, 1]) {
    drum(m, x + side * w / 2, base, bz, d * .42, h * .8, roman.warm, 14);
    m.oval(x + side * w / 2, base + h * .8 + .02, bz, d * .44, d * .44, roman.tile, 14);
  }
  romanWindows(m, x, bz + f * d / 2, f, base + h * .58, w * .8, 4, .5 * k, lot.seed);
  const roofTop = tiledRoof(m, x, base + h, bz, w, d, .75 * k);
  const porch = toStreet(lot, D * .34);
  colonnade(m, x - w / 2 + .2, x + w / 2 - .2, porch, base, h * .72, 6, roman.pale, roman.marble, .22);
  m.box(x, base + h * .72, (porch + bz + f * d / 2) / 2, w + .1, .2, Math.abs(porch - bz) - d / 2 + .5, roman.marble);
  m.box(x, base, bz + f * (d / 2 + .02), .75, 1.2 * k, .08, roman.dark);
  return { top: roofTop, anchor: [x, roofTop + .4, bz] };
}

// The forum: an open paved square with colonnades on three sides, the rostra, a statue and a small shrine.
function forum(m: CitySolids, lot: CivicLot): CivicBuilt {
  const { x, z, width: W, depth: D, front: f, y } = lot, k = heightScale(lot);
  m.ground(x, z, W, D, y + .02, roman.pale);
  for (let i = 1; i < 6; i++) m.ground(x - W / 2 + W * i / 6, z, .05, D - .2, y + .03, roman.stone);
  const colH = 1.45 * k, back = z - f * (D / 2 - .4), sideX = W / 2 - .4;
  colonnade(m, x - sideX, x + sideX, back, y, colH, Math.max(5, Math.round(W / 1.1)), roman.pale, roman.marble, .2);
  m.box(x, y, back - f * .55, W - .4, colH, .2, roman.wall);
  m.box(x, y + colH, back - f * .25, W - .2, .16, .9, roman.marble);
  m.roof(x, y + colH + .16, back - f * .25, W - .1, .4, 1, roman.tile, roman.wall);
  for (const side of [-1, 1]) {
    const cx = x + side * sideX;
    for (let i = 0; i < 5; i++) colonnade(m, cx, cx, back + f * (.9 + i * (D - 1.6) / 4), y, colH, 1, roman.pale, roman.marble, .2);
    m.box(cx + side * .1, y + colH, z + f * .05, .9, .16, D - .7, roman.marble);
    streetGable(m, cx + side * .1, y + colH + .16, z + f * .05, 1, .32, D - .7, roman.tile, roman.wall);
  }
  // The rostra: a speaker's platform with bronze prows, and the shrine behind it.
  const rz = z - f * D * .12;
  m.box(x, y, rz, W * .34, .7 * k, .9, roman.stone);
  for (const dx of [-.3, 0, .3]) m.box(x + dx * W * .34 * 1.2, y + .2, rz + f * .5, .16, .22, .2, roman.bronze);
  m.box(x, y + .7 * k, rz, W * .36, .08, 1, roman.marble);
  const sx = x + W * .28, sz = z - f * D * .28;
  m.box(sx, y, sz, .95, .35, 1.1, roman.stone);
  colonnade(m, sx - .32, sx + .32, sz + f * .35, y + .35, .9 * k, 2, roman.pale, roman.marble, .12);
  m.box(sx, y + .35, sz - f * .15, .7, .9 * k, .6, roman.wall);
  streetGable(m, sx, y + .35 + .9 * k, sz, 1.05, .4, 1.15, roman.tile, roman.pale);
  statue(m, x - W * .25, y, z + f * D * .12, 1.1 * k);
  const top = y + colH + .56;
  return { top, anchor: [x, top + .5, z] };
}

export const romanPublicModels = {
  "pediment-temple": pedimentTemple, theatrum, amphitheatrum, thermae, pinacotheca, bibliotheca, forum,
} as const;
