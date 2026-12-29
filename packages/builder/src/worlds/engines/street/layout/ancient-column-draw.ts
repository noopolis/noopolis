// A classical column of the period: base, fluted or edged shaft with a plain or painted foot, and a capital that reads
// as its order (Tuscan and Doric echinus, Ionic scrolls, Corinthian leaves). Drawn in the caller's units; `unit` is
// metres per unit, for the height rule of the taper. Used inside a column style scope (ancient-column-style.ts).
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { facing, lathe } from "./city-landmark-kit.ts";
import { fineCollector, plainColumns, taper, type ColumnLook } from "./ancient-column-style.ts";
import type { AncientOrder } from "./ancient-order-type.ts";

const TAU = Math.PI * 2;

// One shaft section between two heights with radii r0 (low) and r1 (high): smooth, or with `flutes` shallow channels.
function section(m: CitySolids, x: number, z: number, y0: number, y1: number, r0: number, r1: number, flutes: number, paint: Material): void {
  const sides = flutes || 16;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * TAU, a1 = ((i + 1) / sides) * TAU, am = (a0 + a1) / 2;
    const p = (a: number, r: number, y: number): [number, number, number] => [x + r * Math.cos(a), y, z + r * Math.sin(a)];
    if (!flutes) {
      m.face([p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1)], paint, facing([Math.cos(am), Math.sin(am)]));
      continue;
    }
    const d = .93;
    for (const [from, to, dir] of [[a0, am, 1], [am, a1, -1]] as const) {
      const lo = (a: number): [number, number, number] => p(a, a === am ? r0 * d : r0, y0);
      const hi = (a: number): [number, number, number] => p(a, a === am ? r1 * d : r1, y1);
      m.face([lo(from), lo(to), hi(to), hi(from)], paint, facing([Math.cos(from + (to - from) / 2), Math.sin(from + (to - from) / 2)]) - .06 * dir);
    }
  }
}

function base(m: CitySolids, x: number, y: number, z: number, r: number, h: number, paint: Material): void {
  // Plinth, lower torus, scotia and upper torus of the Attic base, in one lathe.
  lathe(m, x, z, [[r * 1.3, y], [r * 1.3, y + h * .3], [r * 1.22, y + h * .3], [r * 1.2, y + h * .62], [r * 1.05, y + h * .68],
    [r * 1.12, y + h * .84], [r * 1.0, y + h]], 16, paint);
}

function capital(m: CitySolids, order: AncientOrder, x: number, y: number, z: number, rTop: number, r: number, h: number,
  paint: Material, yaw: number): void {
  const abH = h * (order === "corinthian" ? .2 : .34), neck = y, top = y + h;
  if (order === "corinthian") {
    const tierH = (h - abH) * .5;
    lathe(m, x, z, [[rTop * 1.05, neck], [r * 1.12, neck + tierH]], 12, paint);
    lathe(m, x, z, [[r * .95, neck + tierH], [r * 1.3, top - abH]], 12, paint);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      m.box(x + Math.cos(a) * r * 1.12, neck + tierH * .5, z + Math.sin(a) * r * 1.12, r * .22, tierH * 1.05, r * .55, paint, -a);
    }
    m.box(x, top - abH, z, r * 2.5, abH, r * 2.5, paint, yaw);
    return;
  }
  const echinusTop = top - abH;
  lathe(m, x, z, [[rTop * 1.0, neck], [rTop * 1.12, neck + (echinusTop - neck) * .3], [r * (order === "ionic" ? 1.05 : 1.16), echinusTop]], 12, paint);
  if (order === "ionic") {
    // The scrolls at both ends of the cushion, under a thin abacus.
    for (const side of [-1, 1] as const) {
      const dx = Math.cos(yaw + Math.PI / 2) * side * r * 1.0, dz = Math.sin(yaw + Math.PI / 2) * side * r * 1.0;
      m.box(x + dx, echinusTop - h * .22, z + dz, r * 1.25, h * .46, r * .5, paint, yaw);
    }
    m.box(x, echinusTop, z, r * 2.2, abH, r * 2.5, paint, yaw);
    return;
  }
  m.box(x, echinusTop, z, r * 2.17, abH, r * 2.17, paint, yaw);
}

interface Shape { r: number; baseH: number; capH: number; y0: number; y2: number; rTop: number; shaftH: number }
// Hold the caller's height; take the radius from the ratio, within a quarter of the caller's own.
function shapeOf(r0: number, y: number, h: number, order: AncientOrder, look: ColumnLook, unit: number): Shape {
  const r = Math.min(r0 * 1.3, Math.max(r0 * .75, h / (2 * look.ratio)));
  const baseH = look.base ? Math.min(r * .9, h * .07) : 0, capH = Math.min(order === "corinthian" ? 2 * r : r * (order === "ionic" ? .7 : 1), h * .2);
  const y0 = y + baseH, y2 = y + h - capH, shaftH = y2 - y0;
  return { r, baseH, capH, y0, y2, rTop: r * taper(order, shaftH * unit), shaftH };
}

/** The whole column in every scope, for the few that stand free at eye height. */
export function fineColumn(m: CitySolids, x: number, y: number, z: number, r0: number, h: number, order: AncientOrder, look: ColumnLook,
  shaft: Material, cap: Material, yaw: number, unit: number): void {
  const { r, baseH, capH, y0, y2, rTop, shaftH } = shapeOf(r0, y, h, order, look, unit);
  const coat = look.stucco ?? shaft;
  if (look.base) base(m, x, y, z, r, baseH, look.lower ?? coat);
  const y1 = y0 + shaftH * (look.lower || look.plain ? Math.max(look.plain, look.lower ? 1 / 3 : 0) : 0);
  const rAt = (yy: number): number => r + (rTop - r) * ((yy - y0) / shaftH);
  if (y1 > y0) section(m, x, z, y0, y1, r, rAt(y1), 0, look.lower ?? coat);
  section(m, x, z, y1, y2, rAt(y1), rTop, look.flutes, coat);
  capital(m, look.capitalOrder ?? order, x, y2, z, rTop, r, capH, look.capital ?? cap, yaw);
}

// The plain stand-in: a ten-sided shaft in the coat's colour (the painted foot kept), a bell and an abacus, all inside the
// fine column so that, drawn together, only the fine one shows. About as light as the column the base drew.
function plainColumn(m: CitySolids, x: number, y: number, z: number, r0: number, h: number, order: AncientOrder, look: ColumnLook,
  shaft: Material, cap: Material, yaw: number, unit: number): void {
  const { r, y0, y2, capH, rTop, shaftH } = shapeOf(r0, y, h, order, look, unit);
  const coat = look.stucco ?? shaft, k = .93;
  const foot = look.lower || look.plain ? Math.max(look.plain, look.lower ? 1 / 3 : 0) : 0, rAt = (yy: number): number => r + (rTop - r) * ((yy - y0) / shaftH);
  const y1 = y0 + shaftH * foot;
  if (foot > 0) lathe(m, x, z, [[r * k, y0], [rAt(y1) * k, y1]], 10, look.lower ?? coat);
  lathe(m, x, z, [[rAt(y1) * k, y1], [rTop * k, y2]], 10, coat);
  const form = look.capitalOrder ?? order, paint = look.capital ?? cap;
  lathe(m, x, z, [[rTop * k, y2], [r * (form === "ionic" ? 1.05 : form === "corinthian" ? 1.12 : 1.16) * k, y2 + capH * .66]], 8, paint);
  m.box(x, y2 + capH * .66, z, r * 2.1 * k, capH * .32, r * 2.1 * k, paint, yaw);
}

/** One column in the active style. `r`, `h` and `y` are in the caller's units; the shaft is thinned or thickened toward its Vitruvian ratio.
 *  In a plain scope (withPlainColumns) it is the light stand-in, and the fine column goes to the collector when one is set. */
export function drawStyledColumn(m: CitySolids, x: number, y: number, z: number, r0: number, h: number, order: AncientOrder, look: ColumnLook,
  shaft: Material, cap: Material, yaw: number, unit: number): void {
  const taken = fineCollector();
  if (taken) {
    const from = taken.m.faces.length;
    fineColumn(taken.m, x, y, z, r0, h, order, look, shaft, cap, yaw, unit);
    taken.columns.push({ x, z, from, to: taken.m.faces.length });
    return;
  }
  (plainColumns() ? plainColumn : fineColumn)(m, x, y, z, r0, h, order, look, shaft, cap, yaw, unit);
}
