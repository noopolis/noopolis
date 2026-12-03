import { drawCityPark } from "./city-parks.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { citySolids, illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point3 } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";
import { civicBuilding, placeModel } from "./civic-models.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
const modernWalls = ["#e0bc88", "#c3846f", "#b4cbc4", "#cfaa8f", "#c0b8a5", "#91aeba", "#c8a58f"];
const romanWalls = ["#edc695", "#d39875", "#e0b48b", "#d9a17a", "#e6cba3"];
const terracotta = ["#bd694b", "#b76349", "#cf805b", "#bc7354"];

function arches(m: CitySolids, x: number, z: number, width: number): void {
  const bays = Math.round(width / 1.45);
  const span = width / bays;
  for (let i = 0; i <= bays; i++) {
    const xx = x - width / 2 + span * i;
    m.box(xx, .52, z, .22, 1.51, .23, "#e8d5b0");
    m.box(xx, .53, z, .35, .15, .35, "#f4e1b5");
    m.box(xx, 1.98, z, .35, .13, .35, "#f2dcad");
    if (i === bays) continue;
    const center = xx + span / 2;
    for (let k = 0; k < 7; k++) {
      const a = Math.PI * k / 7, b = Math.PI * (k + 1) / 7;
      const point = (angle: number, radius: number): Point3 => [center + radius * Math.cos(angle), 1.92 + radius * Math.sin(angle), z];
      m.face([point(a, .66), point(b, .66), point(b, .49), point(a, .49)], k % 2 ? "#ead1aa" : "#f2dab0");
    }
  }
}

function romanRoof(m: CitySolids, p: StreetBuilding, top: number, wall: string): void {
  const { x, z, shell: { width, depth } } = p, variant = p.variant ?? 0;
  const roof = terracotta[variant % terracotta.length] ?? "";
  m.box(x, top, z, width + .38, .21, depth + .36, "#eed3a4");
  m.roof(x, top + .21, z, width + .55, 1.45, depth + .49, roof, wall);
  // Long runs of curved roof tiles read as terracotta even at street scale.
  for (let i = 1; i < 15; i++) {
    const xx = x - width / 2 + width * i / 15;
    for (const side of [-1, 1]) {
      const zz = z + side * (depth / 2 + .24);
      m.face([[xx, top + 1.68, z], [xx + .11, top + 1.68, z],
        [xx + .11, top + .23, zz], [xx, top + .23, zz]], "#a55840", .93);
    }
  }
  m.box(x, top + 1.64, z, width + .52, .12, .19, roof);
}

function modernRoof(m: CitySolids, p: StreetBuilding, top: number): void {
  const { x, z, kind, use, shell: { width, depth } } = p, variant = p.variant ?? 0;
  m.box(x, top, z, width + .26, .19, depth + .28, "#ecddc5");
  m.box(x, top + .19, z, width - .35, .07, depth - .35, use === "hospital" ? "#659c89" : "#75898e");
  if (kind === "school") {
    m.box(x - width * .29, top + .2, z, 1.63, 1.27, 1.6, "#bc8860");
    m.box(x - width * .29, top + 1.47, z, 1.89, .18, 1.86, "#e4c899");
    m.oval(x + width * .22, top + .28, z, .64, .64, "#c0b983");
  } else if (use === "workshop") {
    for (const dx of [-2.6, 0, 2.6])
      m.roof(x + dx, top + .26, z, 2.5, .86, depth - .65, "#aeb8a9", "#55777d");
    m.box(x + width * .38, top + .2, z - depth * .33, .57, 1.74, .56, "#a25f4b");
  } else {
    const dx = variant % 2 ? 1 : -1;
    m.box(x + dx * width * .25, top + .24, z - 1.45, 2.7, .86, 2.35, "#a0aeb0");
    m.box(x + dx * width * .25, top + 1.08, z - 1.45, 2.89, .14, 2.49, "#ced1c2");
    for (let i = 0; i < 3; i++)
      m.ground(x - dx * width * .21, z - 1.5 + i * .61, 2.95, .46, top + .29, "#526e83");
    if (kind === "house" && variant % 3 === 0) {
      m.box(x, top + .23, z + 2.45, 4.5, .26, .9, "#c4c8a6");
      for (const i of [-1, 0, 1])
        m.crown(x + i * 1.45, top + .5, z + 2.45, .45, .66, "#68947c");
    }
  }
}

function civicFront(m: CitySolids, p: StreetBuilding, roman: boolean): void {
  const { x, z, side, use, kind, shell: { width, depth } } = p;
  const front = z + side * (depth / 2 + .06);
  if (roman) {
    const span = kind === "house" ? 4.35 : width - .55;
    p.entrance = [x, .5, front + side * 1.14];
    arches(m, x, p.entrance[2], span);
    m.box(x, .29, front + side * .58, span + .47, .21, 1.27, "#d1b38c");
    m.box(x, 2.6, front + side * .62, span + .67, .18, 1.59, "#f2d9ab");
    if (kind !== "house")
      m.roof(x, 2.78, front + side * .62, span + .79, .83, 1.73, "#bc6e50", "#f1dab5");
    return;
  }
  const trim = use === "hospital" ? "#70a99a"
    : use === "market" || use === "workshop" ? "#c46e54"
      : kind === "school" ? "#e1b75e" : "#87ada1";
  const span = kind === "house" ? 3.3 : width * .67;
  m.box(x, 2.04, front + side * .46, span, .19, 1.23, trim);
  p.entrance = [x, .5, front + side * .05];
  framedDoor(m, {
    axis: "z", wallPos: z + side * (depth / 2), out: side > 0 ? 1 : -1, along: x, y: .5,
    width: kind === "house" ? 1.2 : 2.18, height: 1.46,
    style: kind === "house" ? "residential" : "commercial",
    leaf: "#436e74", frame: "#d9d4bc", threshold: "#c9bfa6", glass: "#79a3aa", lit: true,
  });
  if (use === "hospital") {
    m.box(x, 2.48, front + side * .17, .36, .87, .16, "#c5ecda");
    m.box(x, 2.72, front + side * .2, .88, .36, .16, "#c5ecda");
  }
  if (kind === "school") {
    const pitch = z - side * (depth / 2 + 1.05);
    m.ground(x, pitch, width - 1.7, 1.8, .32, "#659e83");
    m.ground(x, pitch, .055, 1.69, .325, "#e9e4bc");
    for (const offset of [-.79, .79])
      m.ground(x, pitch + offset, width - 1.85, .06, .324, "#e9e4bc");
  }
}

function officeTower(m: CitySolids, p: StreetBuilding): void {
  const { x, z, shell: { width, depth, base, height } } = p;
  const tower = p.tower ?? 0, primary = tower === 1;
  const wall = primary ? "#527b8f" : "#709989";
  const glass = primary ? "#95c1cf" : "#aacea9";
  const stone = primary ? "#b9cdc3" : "#edc996";
  const dark = primary ? "#3e5d6c" : "#476c66";
  const top = base + height;
  const story = height / p.plan.floors.length;
  m.box(x, .27, z, width + 1.04, base - .27, depth + .78, stone);
  m.box(x, base, z, width, height, depth, wall);
  for (let floor = 0; floor < p.plan.floors.length; floor++) {
    const y = base + floor * story;
    for (const side of [-1, 1]) {
      const zz = z + side * (depth / 2 + .04);
      const xx = x + side * (width / 2 + .04);
      m.box(x, y + .49, zz, width - .38, story - .74, .1, glass);
      m.box(xx, y + .49, z, .1, story - .74, depth - .38, glass);
      const bay = ((floor + tower + side + 5) % 4 - 1.5) * .19;
      m.box(x + bay * width, y + .49, zz + side * .055, width * .17, story - .74, .015, illuminated(glass));
      m.box(xx + side * .055, y + .49, z - bay * depth, .015, story - .74, depth * .17, illuminated(glass));
      for (const mullion of [-.38, -.19, 0, .19, .38]) {
        m.box(x + mullion * width, y + .42, zz + side * .083, .125, story - .57, .07, dark);
        m.box(xx + side * .083, y + .42, z + mullion * depth, .07, story - .57, .125, dark);
      }
    }
    m.box(x, y, z, width + .27, .18, depth + .27, floor === 0 ? stone : dark);
  }
  for (const xx of [-1, 1]) for (const zz of [-1, 1])
    m.box(x + xx * (width / 2 - .14), base, z + zz * (depth / 2 - .14), .46, height, .46, stone);
  civicFront(m, p, false);
  m.box(x, top, z, width + .3, .3, depth + .3, stone);
  m.box(x, top + .3, z, width * .72, 1.05, depth * .8, dark);
  m.box(x, top + 1.35, z, width * .76, .2, depth * .84, stone);
  const rise = primary ? 2.2 : 1.25;
  m.box(x, top + 1.55, z, width * .45, rise, depth * .57, wall);
  m.box(x, top + 1.55 + rise, z, width * .48, .26, depth * .6, stone);
  if (primary) {
    m.box(x, top + 4.01, z, .38, .34, .41, dark);
    m.box(x, top + 4.35, z, .13, 1.05, .13, stone);
  }
  p.anchor = [x, top + 1.55 + rise, z];
}

export function metropolisBuilding(m: CitySolids, p: StreetBuilding, roman: boolean, dressing?: StreetDressing): void {
  if (p.kind === "park") return drawCityPark(m, p, true, dressing);
  const { x, z, side, kind, shell } = p, variant = p.variant ?? 0;
  const model = placeModel(dressing, p.use);
  if (model) {
    // The plain building's height frames the scene's camera, so a dressed scene frames exactly like the session's.
    const plain = citySolids();
    metropolisBuilding(plain, p, roman, dressing && { ...dressing, places: undefined, inventory: undefined });
    p.plainTop = plain.owners.get(p.id)?.max[1];
    // The plain building's door (civicFront), so a drawn civic building keeps the entrance the session walks to.
    const front = z + side * (shell.depth / 2 + .06);
    p.entrance = [x, .5, front + side * (roman ? 1.14 : .05)];
    civicBuilding(m, p, model, { x, z, front: side, width: shell.width, depth: shell.depth, y: .27,
      floors: p.plan.floors.length, seed: variant }, dressing);
    return;
  }
  const wallColors = roman ? romanWalls : modernWalls;
  const wall = wallColors[variant % wallColors.length] ?? "";
  const { width, depth, base, height } = shell;
  const top = base + height;
  const story = height / p.plan.floors.length;
  shell.first = m.vertexCount;
  m.tag(p.id);
  // A Roman art set builds a laid-out tower as a tall stone block like any other.
  if (p.tower && !roman) {
    officeTower(m, p);
    dressing?.roofName(m, p);
    m.tag(null);
    shell.end = m.vertexCount;
    return;
  }
  m.box(x, .27, z, width + .35, base - .27, depth + .35, roman ? "#d7b893" : "#b1b7a9");
  m.box(x, base, z, width, height, depth, wall);
  for (let f = 0; f < p.plan.floors.length; f++) {
    const y = base + f * story;
    const stone = roman ? "#ecd0a5" : "#d9d4bc";
    m.box(x, y + .11, z, width + .08, .09, depth + .09, stone);
    for (const face of [-1, 1] as const) {
      const fz = z + face * (depth / 2 + .035);
      for (let i = -3; i <= 3; i++) {
        if (i === 0 && face === side && f === 0) continue;
        const xx = x + i * width / 8.1;
        framedWindow(m, {
          axis: "z", wallPos: z + face * (depth / 2), out: face, along: xx, y: y + .66,
          width: roman ? .82 : 1.16, height: 1.1, frame: stone, sill: roman ? "#d8ba8f" : "#c6bfa6",
          glass: roman ? "#745747" : (f + i + variant) % 5 === 0 ? "#a1b7a8" : "#537987",
          lit: (f + i + variant + face) % (roman ? 5 : 3) === 0,
          mullions: roman ? "vertical" : "cross",
        });
        if (kind === "house" && !roman && f && i % 3 === 0) {
          m.box(xx, y + .58, fz + face * .31, 1.42, .11, .63, "#dfceb2");
          m.box(xx, y + .68, fz + face * .58, 1.43, .32, .06, "#7a9188");
        }
      }
      for (const dz of [-.32, -.1, .13, .34]) {
        framedWindow(m, {
          axis: "x", wallPos: x + face * (width / 2), out: face, along: z + dz * depth, y: y + .7,
          width: roman ? .64 : .98, height: 1, frame: stone, sill: roman ? "#d8ba8f" : "#c6bfa6",
          glass: roman ? "#8b6650" : "#658692",
          lit: (f + Math.round(dz * 100) + variant + face) % 3 === 0,
          mullions: roman ? "vertical" : "cross",
        });
      }
    }
  }
  if (roman) romanRoof(m, p, top, wall);
  else modernRoof(m, p, top);
  civicFront(m, p, roman);
  dressing?.roofName(m, p);
  m.tag(null);
  shell.end = m.vertexCount;
  p.anchor = [x, top + (roman ? 1.75 : .42), z];
}
