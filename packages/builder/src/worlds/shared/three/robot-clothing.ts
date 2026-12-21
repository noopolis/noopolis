// Clothing garments (docs/clothing.md) over a robot body, in the chassis' own frame like the era outfits
// (robot-garments.ts): one shared part per garment, posture and chassis, so a street of dressed robots adds a draw per
// garment worn, never one per robot. Tops and legs take the era top's or lower garment's place; outerwear sits a size
// larger over everything; headwear goes with the helmet and never covers the visor.
import type { MeshSink, Posture } from "./city-mesh.ts";
import { shell } from "./robot-body-geometry.ts";
import { drawCut, type Cut } from "./robot-garments.ts";
import { limb } from "./look-kit.ts";
import { remapped } from "./look-rest.ts";
import type { WornCarry, WornFeet, WornHead, WornLegs, WornLook, WornOuter, WornTop } from "./worn-look.ts";

const cloth = {
  shirt: "#dfe5ea", tunic: "#c9a874", sweater: "#8e4b46", trousers: "#3d4a5e", skirt: "#6d5480", shorts: "#8a7a5a",
  coat: "#3a4150", cloak: "#5b4a3c", raincoat: "#e2b43a", jacket: "#6a5640", hat: "#3b3530", band: "#8c2f3a", cap: "#3f5a6e",
  hood: "#5b4a3c", headscarf: "#a8432f", bag: "#6b4a2e", strap: "#2c2622", basket: "#b08a4e", scarf: "#b8475f", apron: "#efe9de",
  umbrella: "#2e4a7a", shaft: "#2a2522", shoes: "#2a2522", boots: "#4a3324",
  bra: "#2a2024", briefs: "#2a2024", stockings: "#1d191b", robe: "#5b2a3e",
} as const;

const tops: Readonly<Record<WornTop, Cut>> = {
  shirt: { top: cloth.shirt },
  tunic: { top: cloth.tunic, skirt: cloth.tunic, hem: .25, belt: "#7a4f2e" },
  sweater: { top: cloth.sweater, long: true },
  bra: { top: cloth.bra },
};
const lowers: Readonly<Record<WornLegs, Cut>> = {
  trousers: { trousers: cloth.trousers },
  skirt: { skirt: cloth.skirt, hem: .17 },
  shorts: { trousers: cloth.shorts, shorts: true },
  briefs: { trousers: cloth.briefs, shorts: true },
};
// Outerwear, drawn a size larger than the body so it sits over whatever is under it.
const outers: Readonly<Record<WornOuter, { cut: Cut; size: number }>> = {
  coat: { cut: { top: cloth.coat, long: true, skirt: cloth.coat, hem: .2 }, size: 1.09 },
  raincoat: { cut: { top: cloth.raincoat, long: true, skirt: cloth.raincoat, hem: .22 }, size: 1.1 },
  jacket: { cut: { top: cloth.jacket, long: true }, size: 1.08 },
  cloak: { cut: { mantle: cloth.cloak, mantleHem: .16 }, size: 1.05 },
  robe: { cut: { top: cloth.robe, long: true, skirt: cloth.robe, hem: .2 }, size: 1.08 },
};

const seatedPose = (posture: Posture): boolean => posture === "seated" || posture === "riding";
const legZ = (trim: number): number => .136 * (trim > 1 ? 1.13 : 1);
const handZ = (trim: number): number => .244 * trim + .025;

function footwear(mesh: MeshSink, kind: WornFeet, posture: Posture, trim: number): void {
  if (kind === "sandals") { drawCut(mesh, { sandals: true }, posture, trim); return; }
  const x = seatedPose(posture) ? .22 : 0, paint = cloth[kind];
  for (const side of [-1, 1]) {
    const z = side * legZ(trim);
    shell(mesh, "y", [[x + .04, -.002, z, .142, .096], [x + .04, .07, z, .142, .098], [x + .01, .1, z, .08, .076]], paint, 8, .7);
    if (kind === "boots") shell(mesh, "y", [[x, .09, z, .078, .075], [x, .25, z, .08, .077]], paint, 8, .75);
  }
}

function carried(mesh: MeshSink, kind: WornCarry, posture: Posture, trim: number): void {
  const standing = !seatedPose(posture), z = handZ(trim);
  if (kind === "bag") {
    if (!standing) {
      // Seated, the bag rests on the lap inside the armrests rather than hanging through them.
      mesh.box(.12, .47, 0, .13, .11, .09, cloth.bag);
      mesh.box(.06, .58, 0, .014, .18, .012, cloth.strap);
      return;
    }
    const side = -(z + .05);
    mesh.box(-.01, .33, side, .15, .14, .05, cloth.bag);
    mesh.box(-.01, .47, side, .014, .3, .012, cloth.strap);
    return;
  }
  if (kind === "scarf") {
    shell(mesh, "y", [[-.01, .74, 0, .175, .21 * trim], [-.01, .79, 0, .15, .18 * trim], [-.01, .82, 0, .1, .13 * trim]], cloth.scarf, 12, .8);
    mesh.box(.17, .55, .05, .025, .21, .055, cloth.scarf);
    return;
  }
  if (kind === "apron") {
    // A waist apron: its band round the front of the hips and the bib of cloth down over the thighs.
    mesh.box(.15, standing ? .27 : .44, 0, .02, standing ? .25 : .08, .2 * trim + .08, cloth.apron);
    return;
  }
  if (!standing) return;
  if (kind === "basket") {
    shell(mesh, "y", [[.04, .22, z + .01, .09, .07], [.04, .34, z + .01, .12, .085]], cloth.basket, 10, .8);
    mesh.box(.04, .34, z + .01, .014, .09, .14, cloth.strap);
    return;
  }
  if (kind === "umbrella-furled") {
    limb(mesh, [.04, .44, z, .012], [.13, .02, z, .009], cloth.shaft, 6);
    limb(mesh, [.06, .36, z, .032], [.11, .1, z, .012], cloth.umbrella, 8);
    return;
  }
  // Open: held from the hand to over the head, the canopy clear of the helmet.
  limb(mesh, [.05, .44, z * .8, .013], [.02, 1.5, 0, .011], cloth.shaft, 6);
  shell(mesh, "y", [[.02, 1.34, 0, .64, .64], [.02, 1.45, 0, .46, .46], [.02, 1.52, 0, .2, .2], [.02, 1.545, 0, .03, .03]], cloth.umbrella, 16, .9);
  mesh.oval(.02, 1.34, 0, .64, .64, cloth.umbrella, 16);
  limb(mesh, [.02, 1.54, 0, .012], [.02, 1.6, 0, .006], cloth.shaft, 6);
}

/** One garment of a look over a robot body in a posture. `part` is a name from wornParts (worn-look.ts); headwear is
 * drawn with the helmet instead (drawClothingHead). `trim` is the chassis' width factor. */
export function drawClothingPart(mesh: MeshSink, part: string, posture: Posture, trim: number): void {
  const [slot, kind] = part.split(":") as [keyof WornLook, string];
  if (slot === "top") drawCut(mesh, tops[kind as WornTop], posture, trim);
  else if (slot === "legs") drawCut(mesh, lowers[kind as WornLegs], posture, trim);
  else if (slot === "feet") footwear(mesh, kind as WornFeet, posture, trim);
  else if (slot === "outer") {
    const { cut, size } = outers[kind as WornOuter];
    remapped((m) => drawCut(m, cut, posture, trim), ([x = 0, y = 0, z = 0]) => [(x + .01) * size - .01, y, z * size])(mesh);
  } else if (slot === "carry") carried(mesh, kind as WornCarry, posture, trim);
}

/** Headwear over a helmet `width` wide (half width in metres), clear of the visor at the front. */
export function drawClothingHead(mesh: MeshSink, kind: WornHead, width: number): void {
  const y = 1.06;
  if (kind === "hat") {
    mesh.oval(-.01, y, 0, .3, width * 1.45, cloth.hat, 16);
    shell(mesh, "y", [[-.01, y - .01, 0, .2, width * 1.04], [-.01, y + .1, 0, .19, width * 1.0], [-.01, y + .15, 0, .17, width * .9]], cloth.hat, 14, .7);
    mesh.oval(-.01, y + .15, 0, .17, width * .9, cloth.hat, 14);
    shell(mesh, "y", [[-.01, y, 0, .205, width * 1.05], [-.01, y + .035, 0, .205, width * 1.05]], cloth.band, 14, .7);
    return;
  }
  if (kind === "cap") {
    shell(mesh, "y", [[-.012, y - .01, 0, .2, width * 1.04], [-.012, y + .06, 0, .19, width], [-.02, y + .09, 0, .14, width * .8]], cloth.cap, 12, .6);
    mesh.face([[.15, y - .005, -width * .7], [.15, y - .005, width * .7], [.28, y - .03, width * .5], [.28, y - .03, -width * .5]], cloth.cap);
    return;
  }
  if (kind === "hood") {
    // Around the back and sides of the head and down to the shoulders, open where the visor looks out.
    shell(mesh, "y", [[-.1, .76, 0, .2, width * 1.2], [-.09, .9, 0, .23, width * 1.16], [-.08, 1.06, 0, .22, width * 1.1],
      [-.08, 1.14, 0, .16, width * .85], [-.08, 1.17, 0, .05, width * .3]], cloth.hood, 14, .75);
    return;
  }
  shell(mesh, "y", [[-.04, .95, 0, .21, width * 1.07], [-.04, 1.07, 0, .2, width * 1.04], [-.04, 1.13, 0, .13, width * .7],
    [-.04, 1.15, 0, .04, width * .2]], cloth.headscarf, 14, .75);
  mesh.box(-.25, .9, 0, .06, .08, .07, cloth.headscarf);
}
