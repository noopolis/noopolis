// Roman period clothing on human people (look-people.ts): maps every Roman OutfitId (both the 11 Pompeii AD 79 sets
// and the 7 existing Roman ids) to authentic period garments, colours and visible 3D overlays (toga sash, palla/sagum
// mantle, clavus stripes, bulla, leather apron, gladiator armour, helmets, laurel wreath, headcloth), with zero modern
// accessories (no glasses, bags, caps or trousers).
import type { OutfitId } from "@noopolis/model";
import { packRgb, type Palette } from "../layout/index.ts";
import { shell, type Material, type MeshSink } from "./look-kit.ts";
import type { Age, Frame, Garment, Person } from "./look-person-traits.ts";

interface PeriodStyle {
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
  bucket?: boolean;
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
  "vigiles-kit": { garment: "dress", cloth: "#9e3b2f", accent: leather, belt: leather, bucket: true },
};

// Palette slots (look-person-traits.ts): skin, hair, lower, accent, sleeve, shin, shoes, eyes.
const SKIN = 0, LOWER = 2, ACCENT = 3, SLEEVE = 4, SHIN = 5, SHOES = 6;

/** Dress a human `Person` in a Roman period outfit: authentic cloth colours, tunic/robe silhouette, zero modern gear. */
export function dressPeriodPerson(person: Person, outfit: OutfitId): Person {
  const s = styles[outfit];
  if (!s) return person;
  const palette: number[] = [...person.palette];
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
    ...(s.head === "headcloth" && { hair: "headscarf" as const }),
    ...(s.apron && { apron: true }),
    period: outfit,
  };
}

export const hasPersonPeriodHead = (outfit: OutfitId): boolean => Boolean(styles[outfit]?.head);

/** Visible 3D Roman period body geometry in the person frame (metres, +X forward, Y up). */
export function drawPersonPeriodBody(mesh: MeshSink, f: Frame, outfit: OutfitId, seated: boolean, near: boolean): void {
  const s = styles[outfit];
  if (!s) return;
  const sides = near ? 12 : 6, rx = f.depth + .018, rz = f.waist + .018;
  const beltPaint = s.loinBelt ?? s.belt;
  if (beltPaint) {
    const lo = s.loinBelt ? .43 : .46, hi = s.loinBelt ? .5 : .492;
    shell(mesh, "y", [[0, lo, 0, rx, rz], [0, hi, 0, rx + .004, rz + .004]], beltPaint, sides, .75);
  }
  if (s.toga) {
    const zl = -(f.shoulder + .015), zr = f.hip + .012;
    for (const sign of [1, -1] as const) {
      const fx = sign * (f.depth * 1.15 + f.belly * .35 + .014);
      const steps = near ? 4 : 2;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps;
        const zA0 = zl + (zr - zl - .05) * t0, zB0 = zA0 + .065;
        const zA1 = zl + (zr - zl - .05) * t1, zB1 = zA1 + .065;
        const y0 = .76 - .3 * t0, y1 = .76 - .3 * t1;
        mesh.face([[fx, y0, zA0], [fx, y0, zB0], [fx, y1, zB1], [fx, y1, zA1]], s.toga, sign > 0 ? .88 : .74);
        if (s.border) {
          const b0 = zB0 - .022, b1 = zB1 - .022, bx = fx + sign * .003;
          mesh.face([[bx, y0, b0], [bx, y0, zB0], [bx, y1, zB1], [bx, y1, b1]], s.border, sign > 0 ? .9 : .76);
        }
      }
    }
    shell(mesh, "y", [[0, .71, zl, .09, .045], [0, .775, zl + .01, .085, .042]], s.toga, near ? 8 : 6, .8);
  }
  if (s.mantle) {
    const sw = f.shoulder + .028, hem = seated ? .44 : .34, back = -(f.depth + .024);
    shell(mesh, "y", [[-.01, .69, 0, f.depth + .022, sw], [-.01, .765, 0, f.depth + .016, sw * .95]], s.mantle, sides, .75);
    mesh.face([[back + .01, .75, -sw], [back + .01, .75, sw], [back - .02, hem, sw * 1.05], [back - .02, hem, -sw * 1.05]], s.mantle, .74);
  }
  if (s.clavus) {
    const fx = f.depth * 1.12 + f.belly * .35 + .012, bot = seated ? .46 : .28;
    for (const side of [-1, 1]) {
      const z = side * .038;
      mesh.face([[fx, .75, z - .009], [fx, .75, z + .009], [fx, bot, z + .009], [fx, bot, z - .009]], s.clavus, 1.02);
    }
  }
  if (s.apron && !seated) {
    const fx = f.depth * 1.14 + f.belly * .35 + .014, hw = f.waist * .75;
    mesh.face([[fx, .66, -hw], [fx, .66, hw], [fx + .008, .28, hw * 1.05], [fx + .008, .28, -hw * 1.05]], s.apron, .9);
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
    shell(mesh, "y", [[.03, .22, z, .038, .038], [.03, .34, z, .048, .048]], leather, 8, .9);
  }
}

/** Visible 3D Roman period headwear in the head frame (before headSized), skinned to bone.head. */
export function drawPersonPeriodHead(mesh: MeshSink, age: Age, outfit: OutfitId, near: boolean): void {
  const head = styles[outfit]?.head;
  if (!head) return;
  const r = age === "child" ? .096 : .106, y = .955, sides = near ? 12 : 6;
  if (head === "headcloth") {
    const cloth: Material = linen;
    shell(mesh, "y", [[.005, y, 0, r * 1.12, r * 1.08], [0, y + .05, 0, r * .95, r * .92]], cloth, sides, .72);
    mesh.face([[-r * 1.05, y + .02, -r * .95], [-r * 1.05, y + .02, r * .95], [-r * 1.12, y - .19, r * .85], [-r * 1.12, y - .19, -r * .85]], cloth, .8);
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
