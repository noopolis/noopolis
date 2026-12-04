import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { clockFace } from "./civic-parts.ts";
import { fanlight } from "./amsterdam-civic-art.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetBuilding } from "./street-scene.ts";

const stone = "#d1c3ac";
const copper = "#546e64";

export function amsterdamLandmark(m: CitySolids, p: StreetBuilding, church: boolean, dressing?: StreetDressing): void {
  const { x, z, shell: { width: w, depth: d, base, height: h } } = p;
  const [doorX, doorY, doorZ] = p.entrance;
  const out = p.side > 0 ? -1 : 1;
  const wallZ = z + out * d / 2;
  const eave = base + h * .42;
  p.shell.first = m.vertexCount;
  m.tag(p.id);
  const wall = church ? "#784538" : stone;
  m.box(x, .31, z, w, base - .31, d, "#777a75");
  m.box(x, base, z, w, eave - base, d, wall);
  m.box(x, eave - .09, z, w, .16, d + .05, stone);
  m.roof(x, eave + .07, z, w, h * .15, d, church ? "#424d50" : "#59605d", wall, church ? .12 : .61);

  for (const fraction of [-.38, -.2, .2, .38]) {
    const wx = x + w * fraction;
    const wy = base + .46;
    const wh = church ? h * .23 : h * .13;
    framedWindow(m, {
      axis: "z", wallPos: wallZ, out, along: wx, y: wy, width: .66, height: wh,
      frame: stone, glass: church ? "#8f8263" : "#556469", lit: church
    });
    fanlight(m, wx, wy + wh, wallZ, out, .66);
    if (!church) framedWindow(m, {
      axis: "z", wallPos: wallZ, out, along: wx, y: wy + wh + .5,
      width: .63, height: .69, frame: "#efe7d5", glass: "#566a70"
    });
  }
  for (const side of [-1, 1] as const) for (const fraction of [-.3, 0, .3])
    framedWindow(m, {
      axis: "x", wallPos: x + side * w / 2, out: side, along: z + fraction * d, y: base + .58,
      width: .61, height: h * .21, frame: stone, glass: "#847e63"
    });

  const towerX = church ? x - w * .26 : x;
  const towerZ = church ? z + out * d * .22 : z;
  const radius = church ? .52 : .68;
  const clockY = base + h * .68;
  m.box(towerX, eave, towerZ, radius * 2, clockY - eave + .29, radius * 2, wall);
  for (const face of [-1, 1]) clockFace(m, towerX, clockY, towerZ + face * (radius + .012), face, .24);
  m.box(towerX, clockY + .29, towerZ, radius * 2 + .15, .13, radius * 2 + .15, stone);
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    m.box(towerX + sx * radius * .68, clockY + .42, towerZ + sz * radius * .68, .105, h * .095, .105, stone);
  const domeY = clockY + .42 + h * .095;
  m.crown(towerX, domeY, towerZ, radius * 1.1, h * .11, copper);
  const spire = domeY + h * .11;
  m.roof(towerX, spire, towerZ, radius * .53, Math.max(.22, base + h - spire), radius * .53, copper, copper, radius * .265);

  if (!church) {
    for (const dx of [-.83, -.59, .59, .83]) m.box(x + dx, doorY, wallZ + out * .27, .15, 1.9, .18, stone);
    const y = doorY + 1.9, zz = wallZ + out * .43;
    m.box(x, y, zz - out * .18, 2.1, .12, .43, stone);
    m.face([[x - 1.09, y + .12, zz], [x + 1.09, y + .12, zz], [x, y + .64, zz]], "#e9ddc9");
  } else {
    m.box(doorX, doorY + 1.45, wallZ + out * .056, .28, .35, .035, illuminated("#b59b67"));
  }
  framedDoor(m, {
    axis: "z", wallPos: doorZ, out, along: doorX, y: doorY, width: .98, height: 1.24,
    style: "commercial", leaf: "#364438", frame: stone, threshold: "#777a75", glass: "#697777"
  });
  m.box(doorX, .31, wallZ + out * .3, 1.27, doorY - .31, .62, "#81837e");
  dressing?.roofName(m, p);
  p.anchor = [towerX, base + h + .4, towerZ];
  p.shell.end = m.vertexCount;
}
