// Roman period clothing on human people (look-people.ts): maps every Roman OutfitId (both the 11 Pompeii AD 79 sets
// and the 7 existing Roman ids) to authentic period garments, colours and visible 3D overlays (toga sash, palla/sagum
// mantle, clavus stripes, bulla, leather apron, gladiator armour, helmets, laurel wreath, headcloth), with zero modern
// accessories (no glasses, bags, caps or trousers).
import type { OutfitId } from "@noopolis/model";
import { packRgb, type Palette, type Point } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { headOf, level } from "./look-person-head.ts";
import { shell, type Material, type MeshSink } from "./look-kit.ts";
import { skinTones, type Age, type Frame, type Garment, type Person } from "./look-person-traits.ts";

export interface PeriodStyle {
  garment: Garment;
  cloth: string;
  accent: string;
  long?: boolean;
  barefoot?: boolean;
  sandals?: string;
  belt?: string;
  toga?: string;
  border?: string;
  mantle?: string;
  clavus?: string;
  apron?: string;
  bulla?: string;
  loinBelt?: string;
  greaves?: string;
  armGuard?: string;
  shoulderGuard?: string;
  bucket?: string;
  head?: "wreath" | "galea" | "galea-thraex" | "headcloth";
}

const leather = "#7a4f2e", bronze = "#a9824a", linen = "#efe3c4", wool = "#e9e1cc";
const styles: Partial<Record<OutfitId, PeriodStyle>> = {
  "tunica-poor": { garment: "dress", cloth: "#b9a98a", accent: "#8a7a5a", belt: "#8a7a5a" },
  "tunica-citizen": { garment: "dress", cloth: "#c4a45a", accent: "#7a2f3a", belt: leather, clavus: "#7a2f3a" },
  "tunica-puer": { garment: "dress", cloth: "#e8dfc6", accent: "#d4af37", belt: "#b7a77f", bulla: "#d4af37" },
  "tunica-servus": { garment: "dress", cloth: "#8d8068", accent: "#6d6150", belt: "#6d6150", barefoot: true },
  "tunica-opifex": { garment: "dress", cloth: "#a79877", accent: "#6a4a2e", belt: leather, apron: "#6a4a2e" },
  "tunica-femina": { garment: "dress", cloth: "#a8836a", accent: linen, belt: "#d9c9a0", head: "headcloth" },
  "sacerdos-linen": { garment: "dress", cloth: "#f4efe2", accent: "#e4dcc8", long: true, belt: "#dfd5bc" },
  "miles-sagum": { garment: "dress", cloth: "#9a4a35", accent: "#7e2d26", belt: "#3b2a1c", mantle: "#7e2d26", sandals: "#3b2a1c", head: "galea" },
  histrio: { garment: "dress", cloth: "#c0412f", accent: "#3f6aa3", long: true, belt: "#e3c35a", mantle: "#3f6aa3" },
  "gladiator-thraex": { garment: "skirt", cloth: "#e5dcc5", accent: bronze, loinBelt: leather, greaves: bronze, armGuard: bronze, head: "galea-thraex" },
  "gladiator-retiarius": { garment: "skirt", cloth: "#d9cfb8", accent: bronze, loinBelt: leather, shoulderGuard: bronze, armGuard: "#6a4a2e" },
  tunic: { garment: "dress", cloth: "#c9a874", accent: leather, belt: leather },
  toga: { garment: "dress", cloth: linen, accent: wool, toga: wool },
  "toga-praetexta": { garment: "dress", cloth: linen, accent: "#6b2a68", toga: wool, border: "#6b2a68", head: "wreath" },
  "magistrate-toga": { garment: "dress", cloth: "#d8cdb2", accent: "#8e2b2b", long: true, toga: "#f3eddd", border: "#8e2b2b" },
  "stola-palla": { garment: "dress", cloth: "#b5644e", accent: "#d8b993", belt: "#d9b260", mantle: "#d8b993" },
  "worker-cloak": { garment: "dress", cloth: "#9b8a6a", accent: "#6f5a43", belt: leather, mantle: "#6f5a43" },
  "vigiles-kit": { garment: "dress", cloth: "#9e3b2f", accent: leather, belt: leather, bucket: leather },
};

/** What an outfit is made of, or undefined for one that is no Roman dress. */
export const periodStyle = (outfit: OutfitId): PeriodStyle | undefined => styles[outfit];

// Palette slots (look-person-traits.ts): skin, hair, lower, accent, sleeve, shin, shoes, eyes.
const SKIN = 0, HAIR = 1, LOWER = 2, ACCENT = 3, SLEEVE = 4, SHIN = 5, SHOES = 6;

/** The skin of people of the Bay of Naples, one for each of `skinTones`: weathered and olive, none so pale that the sun
 * burns it white. Their hair is black to brown, fair and red hair as brown as it is there, and white hair a light grey. */
const SOUTHERN_SKIN = ["#dcb596", "#d6ab89", "#cfa17d", "#c99872", "#c28f69", "#ba8560", "#b27c57", "#a9734f", "#a06a47", "#966040", "#8a5639", "#7a4a30", "#653c27", "#4f2f20"] as const;
const SOUTHERN_HAIR = { "#efece6": "#c9c5bc", "#d9d6d0": "#bdb8ae", "#cfc7b8": "#b8afa0", "#a77d4a": "#5c4029", "#c9a466": "#6e4e31", "#e0c98f": "#8a6640",
  "#8f3f22": "#432619", "#b4572a": "#633a22" } as const;
const southern = new Map<number, number>([...skinTones.map((tone, i) => [packRgb(tone), packRgb(SOUTHERN_SKIN[i]!)] as const),
  ...Object.entries(SOUTHERN_HAIR).map(([from, to]) => [packRgb(from), packRgb(to)] as const)]);

/** Dress a human `Person` in a Roman period outfit: authentic cloth colours, tunic/robe silhouette, zero modern gear. */
export function dressPeriodPerson(person: Person, outfit: OutfitId): Person {
  const s = styles[outfit];
  if (!s) return person;
  const palette: number[] = [...person.palette];
  for (const slot of [SKIN, HAIR]) palette[slot] = southern.get(palette[slot]!) ?? palette[slot]!;
  const bareTorso = s.garment === "skirt";
  palette[LOWER] = packRgb(s.cloth);
  palette[ACCENT] = packRgb(s.accent);
  palette[SLEEVE] = s.long ? packRgb(s.cloth) : palette[SKIN]!;
  palette[SHIN] = palette[SKIN]!;
  palette[SHOES] = s.barefoot ? palette[SKIN]! : packRgb(s.sandals ?? leather);
  return {
    ...person,
    garment: s.garment,
    ownCut: false,
    shirt: bareTorso ? "#" + (palette[SKIN]! & 0xffffff).toString(16).padStart(6, "0") : s.cloth,
    palette: palette as Palette,
    glasses: "none",
    bag: "none",
    hat: "none",
    scarf: false,
    cane: false,
    ...(s.head === "headcloth" && { hair: "short" as const }),
    period: outfit,
  };
}

export const hasPersonPeriodHead = (outfit: OutfitId): boolean => Boolean(styles[outfit]?.head);

/** How far a plain body reaches before (`side` 1) or behind (-1) its middle at a height and breadth. */
function reachOf(body: (mesh: MeshSink) => void): (y: number, z: number, side: 1 | -1) => number {
  const probe = cityMesh();
  body(probe);
  return (y, z, side) => {
    let far = 0;
    for (const { points: [a, ...rest] } of probe.faces) for (let i = 1; i < rest.length; i++) {
      const b = rest[i - 1]!, c = rest[i]!, by = b[1]! - a![1]!, bz = b[2]! - a![2]!, cy = c[1]! - a![1]!, cz = c[2]! - a![2]!;
      const area = by * cz - bz * cy, u = ((y - a![1]!) * cz - (z - a![2]!) * cy) / area, v = (by * (z - a![2]!) - bz * (y - a![1]!)) / area;
      if (Math.abs(area) > 1e-9 && u >= 0 && v >= 0 && u + v <= 1) far = Math.max(far, side * (a![0]! + u * (b[0]! - a![0]!) + v * (c[0]! - a![0]!)));
    }
    return far;
  };
}

/** Visible 3D Roman period body geometry in the person frame (metres, +X forward, Y up), laid on the plain `body` it dresses. */
export function drawPersonPeriodBody(mesh: MeshSink, f: Frame, outfit: OutfitId, seated: boolean, near: boolean, body: (mesh: MeshSink) => void): void {
  const s = styles[outfit];
  if (!s) return;
  const reach = s.toga || s.mantle || s.clavus || s.apron ? reachOf(body) : (): number => 0;
  /** A strip down the front or back, on the cloth at every step. */
  const strip = (side: 1 | -1, steps: number, at: (t: number) => readonly [y: number, from: number, to: number], paint: Material, light: number, lift: number): void => {
    const row = (t: number): [Point, Point] => {
      const [y, from, to] = at(t), x = side * (Math.max(...[from, (from + to) / 2, to].map((z) => reach(y, z, side))) + lift);
      return [[x, y, from], [x, y, to]];
    };
    for (let i = 0; i < steps; i++) { const [a, b] = row(i / steps), [c, d] = row((i + 1) / steps); mesh.face([a, b, d, c], paint, light); }
  };
  const sides = near ? 12 : 6, rx = f.depth + .018, rz = f.waist + .018;
  const beltPaint = s.loinBelt ?? s.belt;
  if (beltPaint) {
    const lo = s.loinBelt ? .43 : .46, hi = s.loinBelt ? .5 : .492;
    shell(mesh, "y", [[0, lo, 0, rx, rz], [0, hi, 0, rx + .004, rz + .004]], beltPaint, sides, .75);
  }
  if (s.toga) {
    const zl = -(f.shoulder + .015), zr = f.hip + .012;
    for (const side of [1, -1] as const) {
      const from = (t: number): number => zl + (zr - zl - .05) * t, y = (t: number): number => .75 - .29 * t, steps = near ? 6 : 4;
      strip(side, steps, (t) => [y(t), from(t), from(t) + .065], s.toga, side > 0 ? .88 : .74, .008);
      if (s.border) strip(side, steps, (t) => [y(t), from(t) + .043, from(t) + .065], s.border, side > 0 ? .9 : .76, .012);
    }
    shell(mesh, "y", [[0, .71, zl, .09, .045], [0, .775, zl + .01, .085, .042]], s.toga, near ? 8 : 6, .8);
  }
  if (s.mantle) {
    const sw = f.shoulder + .014, hem = seated ? .44 : .34;
    shell(mesh, "y", [[-.01, .69, 0, f.depth + .014, sw], [-.01, .765, 0, f.depth + .008, sw * .95]], s.mantle, sides, .75);
    for (const side of [-1, 1]) strip(-1, 3, (t) => [.75 - (.75 - hem) * t, 0, side * sw * .8], s.mantle, .74, .012);
  }
  if (s.clavus) {
    const bot = seated ? .46 : .28;
    for (const side of [-1, 1]) strip(1, near ? 8 : 5, (t) => [.75 - (.75 - bot) * t, side * .038 - .009, side * .038 + .009], s.clavus, 1.02, .005);
  }
  if (s.apron && !seated) {
    const half = f.waist * .75;
    strip(1, near ? 8 : 5, (t) => [.66 - .38 * t, -half, half], s.apron, .9, .01);
  }
  if (s.bulla) mesh.box(f.depth * 1.14 + .012, .65, 0, .022, .028, .026, s.bulla);
  if (s.greaves && !seated) {
    for (const side of [-1, 1]) {
      const z = side * f.legZ, r = f.legR + .012;
      shell(mesh, "y", [[0, .08, z, r, r], [0, .26, z, r * 1.06, r * 1.04]], s.greaves, near ? 8 : 6, .82);
    }
  }
  if (s.armGuard && !seated) {
    const z = (s.shoulderGuard ? -1 : 1) * f.armZ, r = f.armR + .012;
    shell(mesh, "y", [[.015, .47, z, r, r], [0, .68, z, r * 1.05, r * 1.05]], s.armGuard, near ? 8 : 6, .82);
  }
  if (s.shoulderGuard) {
    const z = -f.armZ, r = f.armR + .026;
    shell(mesh, "y", [[-.004, .7, z, r, r], [-.008, .775, z, r * 1.04, r * 1.04]], s.shoulderGuard, near ? 8 : 6, .8);
    mesh.face([[-.01, .77, z - .02], [-.01, .77, z + .02], [-.01, .89, z + .02], [-.01, .89, z - .02]], s.shoulderGuard, .9);
  }
  if (s.bucket && !seated) {
    const z = f.armZ + .02;
    shell(mesh, "y", [[.03, .22, z, .038, .038], [.03, .34, z, .048, .048]], s.bucket, 8, .9);
  }
}

/** A matron's mantle drawn up over the back of the head: it falls behind the shoulders and leaves the face and the
 * hair over the brow free. Each row is a height of the head and how far from straight ahead the cloth begins. */
const VEIL = [[-.3, 1.95, .98, 1.14], [.02, 1.72, .98, 1.12], [.3, 1.5, 1, 1.06], [.52, 1.34, 1.06, 1.06], [.72, 1.14, 1.05, 1.06], [.9, .86, 1, 1.02], [1.08, .6, .8, .8]] as const;
function drawVeil(mesh: MeshSink, age: Age, near: boolean): void {
  const h = headOf(age, near), steps = near ? 14 : 8;
  const rows = VEIL.map(([t, open, deep, wide]) => Array.from({ length: steps + 1 }, (_, i): Point => {
    const a = open + ((2 * Math.PI - 2 * open) * i) / steps;
    return [h.x - .012 + Math.cos(a) * h.rx * deep * 1.17, level(h, t), Math.sin(a) * h.rz * wide * 1.17];
  }));
  const top: Point = [h.x - .02, level(h, 1.19), 0];
  for (let i = 0; i < steps; i++) {
    rows.slice(1).forEach((row, k) => { mesh.face([rows[k]![i]!, rows[k]![i + 1]!, row[i + 1]!, row[i]!], linen, .8 + .03 * k); });
    mesh.face([rows.at(-1)![i]!, rows.at(-1)![i + 1]!, top], linen, 1);
  }
  mesh.face([rows.at(-1)![steps]!, rows.at(-1)![0]!, top], linen, 1);
}

/** Visible 3D Roman period headwear in the head frame (before headSized), skinned to bone.head. */
export function drawPersonPeriodHead(mesh: MeshSink, age: Age, outfit: OutfitId, near: boolean): void {
  const head = styles[outfit]?.head;
  if (!head) return;
  const r = age === "child" ? .096 : .106, y = .955, sides = near ? 12 : 6;
  if (head === "headcloth") {
    drawVeil(mesh, age, near);
    return;
  }
  if (head === "wreath") {
    const leaves = near ? 12 : 8;
    for (let i = 0; i < leaves; i++) {
      const a = Math.PI * .2 + (Math.PI * 1.6 * i) / (leaves - 1);
      mesh.box(.01 + Math.cos(a) * r * 1.06, y + .005 + (i % 2) * .008, Math.sin(a) * r * 1.06, .028, .018, .018, i % 2 ? "#5d8b45" : "#77a55a", a);
    }
    return;
  }
  // Bronze galea helmet with neck guard, red crest, and for thraex a tall crest and brim.
  shell(mesh, "y", [[.008, y - .01, 0, r * 1.14, r * 1.1], [.005, y + .055, 0, r * 1.08, r * 1.04], [0, y + .1, 0, r * .82, r * .8]], bronze, sides, .75);
  mesh.face([[-r * .95, y, -r], [-r * .95, y, r], [-r * 1.35, y - .07, r * .85], [-r * 1.35, y - .07, -r * .85]], bronze, .82);
  if (head === "galea") {
    mesh.box(0, y + .09, 0, .07, .03, .02, "#9a3b2f");
    return;
  }
  mesh.face([[r * 1.05, y - .005, -r * .9], [r * 1.05, y - .005, r * .9], [r * 1.5, y - .025, r * .7], [r * 1.5, y - .025, -r * .7]], bronze);
  mesh.box(0, y + .085, 0, .14, .055, .02, "#9a3b2f");
}
