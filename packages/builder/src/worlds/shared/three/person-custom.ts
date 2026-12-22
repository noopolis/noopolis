// Draws one person's custom look (model appearance-custom.ts) on a clone of a customizable base
// (noopolis.person-custom.v1, person-glb.ts Customization): face controls and GNM identity weights as morph
// influences, the hair cut and optional layers as visibility, complexion, hair and wardrobe colours as per-clone
// material tints over the colours baked into the base, and body proportions as bone edits. Lengths move child
// joints; each leg binding stretches with its joints, so every garment skinned to the 65 joints follows with no data of
// its own. Run it on a fresh clone at rest, before the rig reads its rest places (person-glb-rig.ts).
import { Bone, Color, Matrix4, Mesh, PropertyBinding, SkinnedMesh, Vector3, type Material, type Object3D, type Skeleton } from "three";
import type { CustomLook } from "@noopolis/model";
import type { Customization } from "./person-glb.ts";

/** How far each body control (at 1) moves its part: lengths and girths as fractions. */
export const BODY_RANGE = { legs: .07, arms: .06, shoulders: .08, hips: .08, chest: .07, waist: .1, build: .1 } as const;

const sides = ["L", "R"] as const;
const name = (n: string): string => PropertyBinding.sanitizeNodeName(n);

/** The colour turning a texture baked in `base` into `target`, channel by channel in linear light. */
export function tint(target: string, base: string | undefined, shade = 0, undertone = 0): Color {
  const t = new Color(target), b = new Color(base ?? target), out = new Color(t.r / Math.max(b.r, 1e-3), t.g / Math.max(b.g, 1e-3), t.b / Math.max(b.b, 1e-3));
  const light = Math.pow(2, shade * .45);
  return out.setRGB(out.r * light * (1 + .07 * undertone), out.g * light, out.b * light * (1 - .09 * undertone));
}

/** Applies a look to a fresh clone of a base. Returns the clone's materials, owned by the clone (dispose them with it). */
export function applyCustomLook(scene: Object3D, c: Customization, look: CustomLook): Material[] {
  const owned: Material[] = [];
  const hairNodes = new Map(Object.values(c.hair).map((node) => [name(node), node]));
  const wornHair = look.hairCut === "bald" ? undefined : c.hair[look.hairCut];
  const layerOf = new Map(Object.entries(c.wardrobe).map(([layer, node]) => [name(node), layer]));
  const faceMorphs = Object.entries(c.face), identity = c.identity;
  const skin = tint(look.skin, c.base["skin"], look.shade, look.undertone);
  const slotOf: Readonly<Record<string, keyof CustomLook["wear"]>> = { top: "top", trousers: "bottom", shoes: "shoes", jacket: "outer", hat: "hat" };
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const hairNode = hairNodes.get(node.name), layer = layerOf.get(node.name);
    if (hairNode) node.visible = hairNode === wornHair;
    if (layer && c.optional.includes(layer)) node.visible = look.layers.includes(layer as CustomLook["layers"][number]);
    const dictionary = node.morphTargetDictionary, influences = node.morphTargetInfluences;
    if (dictionary && influences) {
      for (const [control, morph] of faceMorphs) {
        const index = dictionary[morph];
        if (index !== undefined) influences[index] = look.face[control as keyof CustomLook["face"]] ?? 0;
      }
      identity.forEach((morph, i) => {
        const index = dictionary[morph];
        if (index !== undefined) influences[index] = look.identity[i] ?? 0;
      });
    }
    const colour = hairNode ? tint(look.hairColor, c.base[hairNode]) : node.name === "Brows" ? tint(look.hairColor, c.base["Hair"])
      : node.name === "Skin" ? skin : node.name === "Exposed" ? skin.clone().multiply(new Color(...c.exposedBase))
        : layer && slotOf[layer] ? tint(look.wear[slotOf[layer]], c.base[layer]) : undefined;
    if (!colour || Array.isArray(node.material) || !("color" in node.material)) return;
    const material = node.material.clone();
    (material as Material & { color: Color }).color.copy(colour);
    // A hair cut-out's edge aliases into a jagged hairline; with multisampling, alpha to coverage draws it smooth.
    if (hairNode && material.alphaTest > 0) material.alphaToCoverage = true;
    node.material = material;
    owned.push(material);
  });
  shapeBody(scene, look.body);
  return owned;
}

/** Bone edits for the body controls on a clone at rest. */
export function shapeBody(scene: Object3D, body: CustomLook["body"]): void {
  scene.updateMatrixWorld(true);
  const bones = new Map<string, Bone>(), at = new Map<string, Vector3>();
  scene.traverse((node) => {
    if (node instanceof Bone && !bones.has(node.name)) {
      bones.set(node.name, node);
      at.set(node.name, node.getWorldPosition(new Vector3()));
    }
  });
  const bone = (n: string): Bone | undefined => bones.get(name(n));
  const restOf = (n: string): Vector3 | undefined => at.get(name(n));
  // Girth: a scale in the bone's own (unrotated) frame, about its joint, on the skin binding only.
  const fitting = new Map<string, Matrix4>();
  const widen = (n: string, x: number, y: number, z: number): void => {
    const m = fitting.get(name(n)) ?? new Matrix4();
    fitting.set(name(n), new Matrix4().makeScale(x, y, z).multiply(m));
  };
  const around = (n: string, child: string, k: number, along = 1): void => {
    const a = restOf(n), b = restOf(child);
    if (!a || !b || k === 1 && along === 1) return;
    // Both bindings must map their common endpoint to the fitted joint. Moving the shin alone would
    // stretch or pinch all the added length into the narrow strip of cloth shared by the two bones.
    const d = b.clone().sub(a).normalize(), e = along - k;
    const m = new Matrix4().set(k + e * d.x * d.x, e * d.x * d.y, e * d.x * d.z, 0,
      e * d.y * d.x, k + e * d.y * d.y, e * d.y * d.z, 0, e * d.z * d.x, e * d.z * d.y, k + e * d.z * d.z, 0, 0, 0, 0, 1);
    fitting.set(name(n), m.multiply(fitting.get(name(n)) ?? new Matrix4()));
  };
  const stretch = (n: string, k: number, axis?: "x"): void => {
    const b = bone(n);
    if (!b || k === 1) return;
    if (axis) b.position.x *= k;
    else b.position.multiplyScalar(k);
  };
  const legs = 1 + BODY_RANGE.legs * body.legs, arms = 1 + BODY_RANGE.arms * body.arms, shoulders = 1 + BODY_RANGE.shoulders * body.shoulders;
  const hips = 1 + BODY_RANGE.hips * body.hips, chest = 1 + BODY_RANGE.chest * body.chest, waist = 1 + BODY_RANGE.waist * body.waist;
  const build = 1 + BODY_RANGE.build * body.build;
  for (const s of sides) {
    stretch("shin." + s, legs); stretch("foot." + s, legs);
    stretch("lowerarm." + s, arms); stretch("twist." + s, arms); stretch("wrist." + s, arms);
    stretch("clavicle." + s, shoulders, "x"); stretch("upperarm." + s, shoulders, "x");
    stretch("thigh." + s, hips, "x");
    widen("clavicle." + s, shoulders, 1, 1);
    around("upperarm." + s, "lowerarm." + s, build); around("lowerarm." + s, "wrist." + s, build);
    around("thigh." + s, "shin." + s, build, legs); around("shin." + s, "foot." + s, build, legs);
  }
  widen("root", hips * build, 1, build);
  widen("spine04", waist * build, 1, waist * build);
  widen("spine02", waist * build, 1, waist * build);
  widen("spine01", chest * build, 1, chest * build);
  if (!fitting.size) return;
  const skeletons = new Set<Skeleton>();
  scene.traverse((node) => { if (node instanceof SkinnedMesh) skeletons.add(node.skeleton); });
  for (const skeleton of skeletons) {
    skeleton.boneInverses = skeleton.boneInverses.map((inverse, i) => {
      const scale = fitting.get(skeleton.bones[i]?.name ?? "");
      return scale ? scale.clone().multiply(inverse) : inverse.clone();
    });
  }
}
