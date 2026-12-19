import { bedPillows, bedQuilt, romanBedding } from "./city-beds.ts";
import type { MeshSink } from "./city-solids.ts";
import type { Person } from "@noopolis/model";
import type { Bed, PlanRoom, Pose } from "./interior-types.ts";

const wood = "#936343", timber = "#6e4b38", linen = "#eee0b6";

// Open rings keep the mouths of jars, baskets and millstones visible from above.
type Profile = readonly (readonly [number, number])[];

function vessel(m: MeshSink, x: number, y: number, z: number, profile: Profile, color: string, contents: string): void {
  const sides = 8;
  const rings = profile.map(([height, radius]) =>
    Array.from({ length: sides }, (_, i): [number, number, number] => {
      const a = i * Math.PI * 2 / sides;
      return [x + Math.cos(a) * radius, y + height, z + Math.sin(a) * radius];
    }));
  const ring = (j: number, i: number): [number, number, number] => rings[j]?.[i] ?? [x, y, z];
  for (let j = 1; j < rings.length; j++) {
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      m.face([ring(j - 1, i), ring(j - 1, next), ring(j, next), ring(j, i)], color, 0.84 + 0.14 * Math.cos(i * Math.PI / 4));
    }
  }
  const [top, rim] = profile.at(-1) ?? [0, 0];
  m.oval(x, y + top, z, rim, rim, color, sides);
  m.oval(x, y + top + 0.003, z, rim * 0.82, rim * 0.82, contents, sides);
}

function jar(m: MeshSink, x: number, z: number, size = 1): void {
  const profile: Profile = [[0,.16], [.17,.31], [.47,.36], [.65,.13], [.76,.15]];
  vessel(m, x, 0.15, z, profile.map(([h,r]): [number, number] => [h * size, r * size]), "#ba7451", "#775037");
}

function loom(m: MeshSink, x: number, z: number): void {
  for (const side of [-1,1]) {
    m.box(x + side * .7, .14, z, .13, 1.55, .15, timber);
    m.box(x + side * .7, .14, z, .28, .12, .64, wood);
  }
  m.box(x, 1.55, z, 1.66, .14, .17, wood);
  for (let i = 0; i < 9; i++) {
    const at = x + (i - 4) * .133;
    m.box(at, .37, z - .04, .025, 1.18, .035, linen);
    m.box(at, .27, z - .04, .09, .13, .095, "#af7756");
  }
  m.box(x, .76, z - .07, 1.17, .75, .07, "#ad5042");
  for (const h of [.81, .91, 1.36]) m.box(x, h, z - .074, 1.18, .045, .085, linen);
  m.box(x, .72, z - .16, 1.28, .05, .08, wood);
}

function hearth(m: MeshSink, x: number, z: number): void {
  m.box(x, .14, z, 1.48, .35, .99, "#a47d60");
  m.box(x, .49, z + .39, 1.48, .41, .2, "#b87552");
  m.oval(x, .5, z, .45, .28, "#594b40");
  m.crown(x - .18, .5, z, .17, .26, "#d77846");
  vessel(m, x + .14, .51, z, [[0,.18],[.18,.3],[.33,.24]], "#725142", "#c49062");
}

function mill(m: MeshSink, x: number, z: number): void {
  vessel(m, x, .14, z, [[0,.47],[.28,.5],[.39,.46]], "#b4a28c", "#9b8975");
  vessel(m, x, .54, z, [[0,.45],[.16,.42],[.25,.22]], "#877c70", "#584d40");
  m.box(x + .31, .73, z - .13, .52, .07, .09, timber);
  m.box(x + .54, .76, z - .13, .09, .18, .09, wood);
}

function workbench(m: MeshSink, x: number, z: number): void {
  for (const side of [-1,1]) m.box(x + side * .53, .14, z, .12, .66, .6, timber);
  m.box(x, .8, z, 1.4, .11, .83, wood);
}

function writingTable(m: MeshSink, x: number, z: number): Pose {
  workbench(m, x, z);
  for (const side of [-1,1]) {
    m.box(x + side * .17, .91, z - .1, .32, .04, .43, "#c69661");
    m.ground(x + side * .17, z - .1, .25, .34, .953, "#635042");
  }
  m.box(x + .44, .92, z - .1, .025, .035, .31, linen);
  m.box(x - .37, .92, z + .25, .48, .13, .14, "#e7c68e");
  m.box(x, .14, z - .72, .34, .34, .33, timber);
  const seatTop = .59;
  m.box(x, .48, z - .72, .6, seatTop - .48, .55, wood);
  return { station: "Writing table", seated: true, seatTop };
}

function grainMeasure(m: MeshSink, x: number, z: number): Pose {
  vessel(m, x - .22, .14, z, [[0,.32],[.18,.44],[.51,.46],[.67,.43]], "#ad8050", "#e8bd64");
  m.crown(x - .22, .795, z, .28, .09, "#d7aa56");
  m.box(x + .45, .14, z + .1, .14, 1.01, .14, wood);
  m.box(x + .44, 1.09, z + .1, .8, .075, .09, "#70573d");
  for (const side of [-1,1]) {
    const at = x + .44 + side * .34;
    m.box(at, .86, z + .1, .025, .24, .025, timber);
    vessel(m, at, .79, z + .1, [[0,.07],[.08,.17]], "#b78e50", "#8e7346");
  }
  return { station: "Grain measure" };
}

function dyeVat(m: MeshSink, x: number, z: number): Pose {
  vessel(m, x - .19, .14, z, [[0,.35],[.48,.48],[.63,.46]], "#ab704f", "#734564");
  m.box(x - .17, .66, z - .33, .16, .2, .45, "#985879");
  for (const at of [x + .32, x + .83]) m.box(at, .14, z + .31, .07, 1.17, .09, wood);
  m.box(x + .575, 1.24, z + .31, .63, .07, .09, timber);
  m.box(x + .575, .61, z + .3, .42, .68, .095, "#99627e");
  return { station: "Dye vat" };
}

function surveyRods(m: MeshSink, x: number, z: number): Pose {
  workbench(m, x, z);
  m.box(x - .13, .91, z - .03, .84, .035, .55, linen);
  for (const offset of [0, .15]) {
    m.box(x + .04, .95, z + offset, 1.06, .06, .055, "#b58a52");
    for (const tick of [-.39, -.13, .13, .39]) m.box(x + tick, 1.01, z + offset, .045, .01, .055, timber);
  }
  m.box(x + .53, .91, z + .24, .06, .89, .06, timber);
  m.box(x + .53, 1.75, z + .24, .48, .06, .06, wood);
  for (const side of [-1, 1]) {
    const at = x + .53 + side * .21;
    m.box(at, 1.33, z + .24, .018, .42, .018, linen);
    m.crown(at, 1.24, z + .24, .065, .1, "#a67a43");
  }
  return { station: "Survey rods" };
}

function clothCounter(m: MeshSink, x: number, z: number): Pose {
  workbench(m, x, z);
  for (const [i, color] of ["#a3594c", "#e6c58a", "#96637b"].entries()) {
    m.box(x - .25, .91 + i * .085, z + .04, .68 - i * .04, .083, .56, color);
    m.box(x - .25, .92 + i * .085, z - .245, .58, .017, .03, linen);
  }
  m.box(x + .35, .913, z - .06, .36, .045, .44, "#bf945c");
  m.ground(x + .35, z - .06, .28, .34, .96, "#62503e");
  return { station: "Cloth counter" };
}

type Workstation = (m: MeshSink, x: number, z: number) => Pose;
const workstations = new Map<string, { common: Workstation; roles: Map<string, Workstation> }>([
  ["archive", { common: writingTable, roles: new Map([["surveyor", surveyRods]]) }],
  ["granary", { common: grainMeasure, roles: new Map([["harbor clerk", writingTable], ["surveyor", surveyRods]]) }],
  ["textiles", { common: dyeVat, roles: new Map([["cloth merchant", clothCounter]]) }],
]);
export function romanWorkstation(mesh: MeshSink, x: number, z: number, use: string, role?: string): Pose {
  const workplace = workstations.get(use);
  const furnish = workplace?.roles.get(role?.trim().toLowerCase() ?? "") || workplace?.common || writingTable;
  return furnish(mesh, x, z);
}

// Stage only residents on this floor. Their memberships and room plan stay authored.
export function romanHouseRooms(rooms: readonly PlanRoom[]): PlanRoom[] {
  const available = rooms.filter(r => r.type === "bedroom" && !r.child).flatMap(r => r.people);
  const assignments = new Map<PlanRoom, Person>();
  for (const room of rooms) {
    if ((room.type === "living" || room.type === "kitchen") && !room.people.length && available.length) {
      const resident = available.shift();
      if (resident) assignments.set(room, resident);
    }
  }
  const assigned = new Set(assignments.values());
  return rooms.map(room => {
    const resident = assignments.get(room);
    return {
      ...room, ...(room.type === "bedroom" && { sleepers: room.sleepers ?? room.people }),
      people: resident ? [resident] : room.people.filter(p => !assigned.has(p)),
    };
  });
}

interface HouseRoom { label: string; station?: string; x?: number; z?: number; beds?: Bed[] }

const GENERIC_HOUSE_ROOMS = new Set(["", "living room", "kitchen", "bathroom", "bath", "front room", "back room"]);
const authoredName = (room: PlanRoom): string | undefined => {
  const trimmed = room.name?.trim() ?? "";
  return trimmed && !GENERIC_HOUSE_ROOMS.has(trimmed.toLowerCase()) ? trimmed : undefined;
};

function atriumImpluvium(m: MeshSink, x: number, z: number): void {
  // Travertine impluvium rim and shallow rainwater basin flanked by a household lararium altar.
  m.box(x, .15, z + .1, 2.05, .22, 1.55, "#d6cab2");
  m.box(x, .24, z + .1, 1.65, .1, 1.15, "#5c7a7c");
  m.box(x - 1.35, .15, z - .72, .56, .95, .44, "#dfd5c0");
  m.box(x - 1.35, 1.1, z - .72, .64, .1, .5, "#c68a54");
  vessel(m, x + 1.28, .15, z + .45, [[0, .2], [.34, .32]], "#bd975f", linen);
}

function tricliniumCouches(m: MeshSink, x: number, z: number): void {
  // Three dining lecti arranged in a U around a marble mensa table, plus a pedimented household lararium wall shrine.
  m.box(x, .15, z + .05, 1.0, .44, .88, "#dfd5c0");
  m.box(x, .59, z + .05, 1.06, .08, .94, "#eee6d8");
  for (const [cx, cz, w, d] of [[x, z - .88, 1.85, .64], [x - 1.18, z + .1, .64, 1.65], [x + 1.18, z + .1, .64, 1.65]] as const) {
    m.box(cx, .15, cz, w, .36, d, wood);
    m.box(cx, .51, cz, w - .08, .14, d - .08, "#9c483d");
  }
  vessel(m, x + .22, .67, z + .05, [[0, .09], [.2, .14]], "#b97f4d", "#88683d");
  // Household lararium shrine (altar pedestal, twin marble colonnettes, pediment & gilded Lares figurines) against back wall.
  const lx = x - 1.38, lz = z - 1.18;
  m.box(lx, .15, lz, .62, .78, .38, "#dfd5c0");
  m.box(lx, .93, lz, .68, .08, .44, "#eee6d8");
  for (const s of [-1, 1] as const) m.box(lx + s * .24, 1.01, lz, .07, .52, .07, "#ece4d4");
  m.box(lx, 1.53, lz, .7, .12, .44, "#c47148");
  m.box(lx - .09, 1.01, lz, .08, .28, .08, "#d2a246");
  m.box(lx + .09, 1.01, lz, .08, .28, .08, "#d2a246");
}

function tablinumStudy(m: MeshSink, x: number, z: number): void {
  // Senatorial marble reception desk, scroll chest (capsa) and curule seat.
  m.box(x, .15, z + .15, 1.75, .74, .76, "#dfd5c0");
  m.box(x, .89, z + .15, 1.82, .08, .82, "#eee6d8");
  m.box(x - .55, .97, z + .15, .42, .09, .24, linen);
  m.box(x + 1.18, .15, z + .38, .54, .46, .48, wood);
  m.box(x, .15, z - .58, .56, .46, .48, timber);
}

function peristyliumGarden(m: MeshSink, x: number, z: number): void {
  // Colonnaded peristyle garden court with marble water basin, green planting bed and stone bench.
  m.ground(x, z + .05, 1.8, 1.35, .152, "#627d4e");
  m.box(x, .15, z + .05, .92, .22, .72, "#e8e0d0");
  m.box(x, .24, z + .05, .66, .1, .48, "#5e8f8e");
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      m.box(x + sx * 1.05, .15, z + .05 + sz * .75, .24, 1.55, .24, "#ece4d4");
    }
  }
  m.box(x, .15, z - .92, 1.25, .42, .42, "#d6cab2");
}

function thermopoliumCounter(m: MeshSink, x: number, z: number): void {
  // Street-side masonry L-counter with inset terracotta dolia bowls, wooden stools and wine amphorae.
  m.box(x - .1, .15, z - .32, 1.85, .74, .62, "#d2c4ac");
  m.box(x - .1, .89, z - .32, 1.92, .08, .68, "#ece4d4");
  for (const dx of [-.62, -.1, .42]) {
    m.oval(x + dx, .975, z - .32, .18, .18, "#ba7451", 10);
    m.oval(x + dx, .98, z - .32, .13, .13, "#6d452d", 10);
  }
  for (const dx of [-.55, .35]) m.box(x + dx, .15, z + .52, .4, .44, .4, wood);
  jar(m, x + 1.08, z - .2, .95);
}

function tabernaShop(m: MeshSink, x: number, z: number, store: boolean): void {
  if (store) {
    for (const [dx, dz, s] of [[-.82, -.35, 1.05], [-.18, -.42, .92], [.48, -.32, 1.0], [.92, .28, .85]] as const) {
      jar(m, x + dx, z + dz, s);
    }
    m.box(x - .55, .15, z + .45, .82, .48, .54, wood);
    return;
  }
  workbench(m, x - .1, z - .25);
  m.box(x - .42, .91, z - .25, .56, .14, .42, "#a3594c");
  m.box(x + .2, .91, z - .25, .48, .12, .38, "#e6c58a");
  jar(m, x + .95, z - .15, .95);
  jar(m, x - .98, z + .42, .85);
}

export function romanHouseRoom(m: MeshSink, room: PlanRoom, x: number, z: number): HouseRoom {
  const custom = authoredName(room);
  const key = custom?.toLowerCase() ?? "";
  switch (room.type) {
    case "living":
      if (key.includes("atrium")) { atriumImpluvium(m, x, z); return { label: custom!, z: -.68 }; }
      if (key.includes("triclinium")) { tricliniumCouches(m, x, z); return { label: custom!, z: .95 }; }
      if (key.includes("tablinum")) { tablinumStudy(m, x, z); return { label: custom!, z: -.62 }; }
      if (key.includes("peristyl")) { peristyliumGarden(m, x, z); return { label: custom!, z: -.72 }; }
      if (custom) {
        // Cenaculum, Exedra, Vestibulum: timber Roman table, benches, lamp and storage amphora.
        m.box(x, .15, z + .08, 1.28, .66, .7, wood);
        m.box(x - .98, .15, z + .14, .44, .42, .92, key === "cenaculum" ? timber : "#d6cab2");
        m.box(x + .98, .15, z + .14, .44, .42, .92, key === "cenaculum" ? timber : "#d6cab2");
        jar(m, x + 1.05, z - .55, .85);
        return { label: custom, z: -.48 };
      }
      loom(m, x, z + .08);
      vessel(m, x + 1.03, .14, z + .3, [[0,.22],[.33,.34]], "#bd975f", linen);
      return { label: "Weaving room", station: "Upright loom", z: -.46 };
    case "kitchen":
      if (key === "focus") {
        hearth(m, x - .45, z + .15);
        jar(m, x + .82, z + .18, .92);
        return { label: custom!, station: "Hearth", z: -.52 };
      }
      hearth(m, x - 1.28, z + 1.02);
      mill(m, x, z);
      jar(m, x + 1.2, z + .85);
      return custom ? { label: custom, station: "Hearth", z: -.53 } : { label: "Hearth and hand mill", station: "Hand mill", z: -.53 };
    case "bath":
      vessel(m, x, .14, z, [[0,.36],[.53,.32],[.65,.72],[.88,.69]], "#d3be9f", "#8ca9a3");
      jar(m, x + 1.07, z + .23, .86);
      return { label: custom ?? "Washroom" };
    case "storage":
      if (key.includes("thermopolium") || key.includes("popina")) {
        thermopoliumCounter(m, x, z);
        return { label: custom ?? "Thermopolium", z: .62 };
      }
      tabernaShop(m, x, z, key.includes("horreum") || key.includes("cella") || key.includes("store"));
      return { label: custom ?? "Taberna", z: .58 };
    case "bedroom": {
      const cx = x - .66, width = (room.sleepers ?? room.people).length > 1 ? 2.08 : 1.43;
      for (const side of [-1,1]) m.box(cx, .15, z + side * .81, width + .02, .32, .14, timber);
      m.box(cx, .47, z, width + .07, .16, 2.03, wood);
      m.box(cx, .63, z, width, romanBedding.mattress - .63, romanBedding.depth, linen);
      bedQuilt(m, cx, z, width, romanBedding, -.18, "#ad604d");
      const beds = bedPillows(m, room, cx, z, width, romanBedding);
      const table = cx + width / 2 + .375;
      m.box(table, .15, z - .56, .5, .43, .5, wood);
      vessel(m, table, .58, z - .56, [[0,.1],[.1,.15]], "#b97f4d", "#88683d");
      return { label: room.name, x: .57, z: .53, beds };
    }
    default:
      return { label: room.name };
  }
}
