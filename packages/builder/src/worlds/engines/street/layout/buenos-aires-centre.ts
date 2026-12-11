import { illuminated, selfLit, type CitySolids } from "../../../shared/layout/index.ts";
import { ironBalcony, metres } from "./buenos-aires-landmark-kit.ts";
import { band, colonnade, edgesOf, hipRoof, landmarkFrame, lathe, onEdge, opening, pilaster, polygon, prism, pyramid, type Edge } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { spareProgram, type RoomName } from "./landmark-program.ts";
import { ALMAGRO_PALETTE as stone, RAGGIO_FINISH } from "./skin-buenos-aires-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const copper = "#517f73", pink = "#d89182", ivory = "#f4e3cc", piedraParis = "#fff2d6";
const slate = stone.slate, gold = stone.gold, deep = stone.slateDark;

function landmark(height: number, eave: number, what: string, program: RoomName[][], draw: MapLandmark["draw"]): MapLandmark {
  return {
    top: metres(height), noRoofName: true, draw,
    plan(_map, building, own) {
      const frame = landmarkFrame(building.rings[0]!);
      const floors = program.map(level => level.map(([kind, name]) => room(kind, name)));
      floors[0]!.push(...own.flat());
      return {
        what, floors, spare: spareProgram(program), storeys: floors.length, eave: metres(eave),
        axis: frame.u, hall: { width: Math.min(2.4, frame.halfV * .55), through: [frame.cx, frame.cz] },
        finish: RAGGIO_FINISH, fixtures: () => [],
      };
    },
  };
}

function shaft(centre: Point2, half: number) {
  const [east, south] = centre;
  return [[east - half, south - half], [east + half, south - half], [east + half, south + half],
    [east - half, south + half]] as Point2[];
}

export const obelisco = landmark(67.5, 62, "Obelisco, Alberto Prebisch, 1936", [
  [["lobby", "Acceso"]], [["gallery", "Mirador"]],
], (mesh, _map, building) => {
  const { cx, cz } = landmarkFrame(building.rings[0]!);
  const base = shaft([cx, cz], metres(3.4)), tip = shaft([cx, cz], metres(1.76));
  const shoulder = metres(62), top = metres(67.5);
  for (let step = 0; step < 3; step++) {
    const side = 5.86 - step * .7;
    mesh.box(cx, .31 + step * .055, cz, side, .055, side, step === 1 ? "#ae9980" : "#dfcdb4");
  }
  for (const edge of edgesOf(shaft([cx, cz], 3.04))) {
    band(mesh, edge, .69, .04, .035, stone.iron);
    for (let post = 0; post < 32; post++) {
      const [east, south] = onEdge(edge, edge.length * post / 32);
      mesh.box(east, .33, south, .024, .42, .024, stone.iron);
    }
  }
  for (const [index, edge] of edgesOf(base).entries()) {
    const next = tip[(index + 1) % 4]!, point = tip[index]!;
    const corner = (a: Point2, b: Point2, fraction: number) =>
      [a[0] + (b[0] - a[0]) * fraction, shoulder * fraction, a[1] + (b[1] - a[1]) * fraction];
    for (let lift = 0; lift < 21; lift++) {
      const bottom = lift / 21, upper = (lift + 1) / 21;
      mesh.face([corner(edge.a, point, bottom), corner(edge.b, next, bottom), corner(edge.b, next, upper), corner(edge.a, point, upper)],
        piedraParis, .96 + .12 * edge.n[0] + .08 * edge.n[1] + .011 * Math.cos(lift * 4) - .16 * Math.exp(-lift));
    }
    const [east, south] = onEdge(edge, edge.length / 2, -.64), yaw = Math.atan2(edge.u[1], edge.u[0]);
    mesh.box(east, shoulder - 1.02, south, .48, .73, .11, "#8c806f", yaw);
    mesh.box(east, shoulder - .98, south, .37, .64, .126, "#17202a", yaw);
    mesh.box(east, shoulder - 1.05, south, .54, .06, .18, piedraParis, yaw);
    if (edge.n[0] > .8) opening(mesh, edge, { at: edge.length / 2, y: .46, width: .58, height: 1.18, head: "square", glass: deep });
    else for (let line = 0; line < 6; line++)
      band(mesh, edge, 2.15 + line * .1, .029, .016, "#947e64", .97 + line % 3 * .06, edge.length - .97 - line % 3 * .06);
  }
  pyramid(mesh, tip, shoulder, top, piedraParis);
  return top;
});

function palace(mesh: CitySolids, building: MapBuilding, height: number, paint: string, levels: number) {
  const ring = building.rings[0]!, top = metres(height), step = top / levels;
  prism(mesh, ring, 0, top, paint, slate);
  for (const edge of edgesOf(ring, .7)) {
    band(mesh, edge, top - .26, .26, .22, ivory);
    const count = Math.floor(edge.length / 1.65);
    if (!count) continue;
    for (let floor = 0; floor < levels; floor++) {
      const bottom = floor * step;
      band(mesh, edge, bottom + .05, .09, .1, stone.stoneShade);
      for (let slot = 0; slot < count; slot++) {
        const at = edge.length * (slot + .5) / count;
        opening(mesh, edge, { at, y: bottom + .23, height: step * .69, width: floor ? .62 : .9, head: floor > 1 ? "square" : "round",
          glass: illuminated(stone.glass, (slot + floor) % 3 === 1), frame: ivory, mullions: 1 });
        if (floor === 1 && slot % 2 === 0) pilaster(mesh, edge, at - .73, bottom, top - bottom - .25, .16, .11, ivory);
      }
    }
  }
  return landmarkFrame(ring);
}

function portal(mesh: CitySolids, edge: Edge, bottom: number, width: number, height: number) {
  const at = edge.length / 2;
  opening(mesh, edge, { at, y: bottom, width, height, head: "round", frame: ivory, glass: deep, mullions: 2, transoms: 1 });
  for (const side of [-1, 1]) pilaster(mesh, edge, at + side * (width / 2 + .26), bottom, height, .4, .38, ivory);
  band(mesh, edge, bottom + height, .24, .45, ivory, at - width * .7, at + width * .7);
}

function facade(building: MapBuilding, east: number, south: number): Edge {
  const score = (edge: Edge) => (edge.n[0] * east + edge.n[1] * south) * edge.length;
  return edgesOf(building.rings[0]!).sort((left, right) => score(right) - score(left))[0]!;
}

export const casaRosada = landmark(26, 22, "Casa Rosada, the two wings joined by Tamburini's arch", [
  [["lobby", "Hall de Honor"], ["gallery", "Patio de las Palmeras"]], [["office", "Despacho presidencial"], ["gallery", "Salón Blanco"]],
], (mesh, _map, building) => {
  const frame = palace(mesh, building, 22, pink, 4), front = facade(building, -1, 0);
  portal(mesh, front, 0, 3.9, 6.7);
  ironBalcony(mesh, front, front.length * .23, 4.7, 4.55, .54, ivory);
  for (const side of [-1, 1]) {
    const [east, south] = frame.at(side * frame.halfU * .55, frame.halfV * .65);
    mesh.box(east, metres(22), south, frame.halfU * .62, .86, frame.halfV * .43, pink, frame.yaw);
    mesh.box(east, metres(22) + .86, south, frame.halfU * .62 + .25, .16, frame.halfV * .43 + .25, ivory, frame.yaw);
  }
  mesh.box(frame.cx, metres(22), frame.cz, .05, metres(4), .05, ivory);
  return metres(26);
});

export const congreso = landmark(80, 24, "Congreso de la Nación, the legislative palace beneath its copper dome", [
  [["lobby", "Salón de los Pasos Perdidos"], ["gallery", "Cámara de Diputados"]], [["gallery", "Senado"], ["office", "Biblioteca"]],
], (mesh, _map, building) => {
  const frame = palace(mesh, building, 24, stone.stone, 4), { cx, cz } = frame;
  const drum = metres(43), top = metres(80), radius = metres(12.5);
  prism(mesh, polygon(cx, cz, radius, 24), metres(24), drum, stone.stone);
  colonnade(mesh, cx, cz, radius + .2, 24, metres(27), metres(15), .22, ivory);
  lathe(mesh, cx, cz, [[radius + .5, drum], [radius, drum + .6], [radius * .94, metres(52)], [radius * .8, metres(59)],
    [radius * .48, metres(65)], [radius * .25, metres(68)], [radius * .25, metres(73)], [.36, metres(76)], [0, top]], 24, copper);
  for (const side of [-1, 1]) {
    const [east, south] = frame.at(side * frame.halfU * .76, -frame.halfV * .75);
    lathe(mesh, east, south, [[2.3, metres(24)], [2, metres(28)], [1, metres(31)], [0, metres(33)]], 12, copper);
  }
  const [east, south] = frame.at(0, -frame.halfV);
  for (let column = -3; column <= 3; column++) {
    const [columnEast, columnSouth] = frame.at(column * 1.9, -frame.halfV - .2);
    prism(mesh, polygon(columnEast, columnSouth, .33, 8), 1.4, 9.4, ivory);
  }
  mesh.box(east, 9.4, south, 14, .5, 2, ivory, frame.yaw);
  const apex = frame.at(0, -frame.halfV - 1), left = frame.at(-7, -frame.halfV - 1), right = frame.at(7, -frame.halfV - 1);
  mesh.face([[left[0], 9.9, left[1]], [right[0], 9.9, right[1]], [apex[0], 12, apex[1]]], stone.stoneShade);
  return top;
});

export const colon = landmark(37, 22, "Teatro Colón, foyer, horseshoe auditorium and stage house", [
  [["lobby", "Foyer"], ["gallery", "Platea"], ["storage", "Escenario"]], [["gallery", "Salón Dorado"], ["gallery", "Palcos"]],
], (mesh, _map, building) => {
  const frame = palace(mesh, building, 22, "#d5b997", 3);
  const [east, south] = frame.at(-frame.halfU * .32, 0);
  mesh.box(east, metres(22), south, 13, metres(12), 15, stone.rustic, frame.yaw);
  const roof = [[-7, -8], [7, -8], [7, 8], [-7, 8]].map(([along, across]) => frame.at(-frame.halfU * .32 + along!, across!));
  hipRoof(mesh, roof, metres(34), metres(3), slate);
  const front = facade(building, -1, 0), yaw = Math.atan2(front.u[1], front.u[0]);
  const [doorEast, doorSouth] = onEdge(front, front.length / 2, .75);
  mesh.box(doorEast, 2.5, doorSouth, front.length, .13, 1.6, "#62858a", yaw);
  for (let beam = 0; beam <= 8; beam++) {
    const point = onEdge(front, front.length * beam / 8, .75);
    mesh.box(point[0], 2.63, point[1], .05, .05, 1.6, stone.iron, yaw);
  }
  return metres(37);
});

export const barolo = landmark(100, 34, "Palacio Barolo, Mario Palanti's stepped tower and lighthouse", [
  [["lobby", "Pasaje Barolo"], ["cafe", "Café"]], [["office", "Oficinas"]], [["gallery", "Faro"]],
], (mesh, _map, building) => {
  const frame = palace(mesh, building, 34, "#d8bf99", 9);
  const front = facade(building, 0, -1);
  portal(mesh, front, 0, 3.5, 4.3);
  const [east, south] = frame.at(0, -frame.halfV * .33);
  for (let level = 0; level < 6; level++) {
    const base = metres(34 + level * 7), radius = 6.3 - level * .78;
    const ring = polygon(east, south, radius, 12);
    prism(mesh, ring, base, base + metres(7), stone.cream, stone.stoneShade);
    for (const edge of edgesOf(ring)) {
      band(mesh, edge, base + 2.6, .18, .2, selfLit("#f9d798"));
      band(mesh, edge, base + .12, .09, .11, selfLit("#c69555"));
      pilaster(mesh, edge, edge.length * .06, base + .21, 2.38, .12, .12, selfLit("#d4a970"));
      opening(mesh, edge, { at: edge.length / 2, y: base + .3, width: .76, height: 1.95, head: "round",
        glass: illuminated(stone.glass, level % 2 === 0), frame: stone.stoneShade, mullions: 1 });
    }
  }
  lathe(mesh, east, south, [[2.5, metres(76)], [2, metres(81)], [1.35, metres(85)], [.85, metres(89)]], 16, slate);
  const lantern = polygon(east, south, .89, 12);
  prism(mesh, lantern, metres(89), metres(94), selfLit("#fff2bd"));
  for (const edge of edgesOf(lantern)) {
    pilaster(mesh, edge, 0, metres(89), metres(5), .055, .045, deep);
    band(mesh, edge, metres(89), .11, .26, selfLit("#ffc164"));
  }
  lathe(mesh, east, south, [[1.1, metres(94)], [.65, metres(96)], [.08, metres(100)]], 12, gold);
  return metres(100);
});
