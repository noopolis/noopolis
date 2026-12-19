// The shape a customizable adult base takes (noopolis.person-custom.v1): face proportions, body proportions,
// complexion, hair cut and wardrobe colours, each a number from -1 to 1 around the base or a named pick. A seed fills
// every field nobody set, so a look is reproducible from the seed alone. Looks only.
import { z } from "zod";

/** The face controls, each moving one measure of a GNM Head v4 face and holding the others. */
export const FACE_CONTROLS = ["width", "length", "jaw", "chin", "cheeks", "nose", "noseWidth", "eyes", "brows", "lips"] as const;
export type FaceControl = (typeof FACE_CONTROLS)[number];
export const FACE_CONTROL_NAMES: Readonly<Record<FaceControl, string>> = {
  width: "Face width", length: "Face length", jaw: "Jaw width", chin: "Chin length", cheeks: "Cheek fullness", nose: "Nose length",
  noseWidth: "Nose width", eyes: "Eye spacing", brows: "Brow height", lips: "Lip fullness",
};

/** The body controls, each a bone edit on the 65-joint rig so garments follow. */
export const BODY_CONTROLS = ["height", "shoulders", "chest", "waist", "hips", "legs", "arms", "build"] as const;
export type BodyControl = (typeof BODY_CONTROLS)[number];
export const BODY_CONTROL_NAMES: Readonly<Record<BodyControl, string>> = {
  height: "Height", shoulders: "Shoulder width", chest: "Chest", waist: "Waist", hips: "Hip width", legs: "Leg length", arms: "Arm length",
  build: "Build",
};

/** How many GNM identity components a base carries as seeded variation. */
export const IDENTITY_COUNT = 12;
/** The largest identity weight a seed or a save may give. */
export const IDENTITY_LIMIT = 2.5;
/** The longest identity a look may draw: just past the longest of 10,000 seeds (5.2). Longer saved weights scale down
 * to it, so no face reaches shapes the neck join was not built for. */
export const IDENTITY_REACH = 5.5;

/** The hair cuts the customizable bases carry, by the CC0 hair asset each names. */
export const HAIR_CUTS = ["bob02", "ponytail01", "short02", "short03", "short03-side", "short04", "short02-swept", "bald"] as const;
export type HairCut = (typeof HAIR_CUTS)[number];
export const HAIR_CUT_NAMES: Readonly<Record<HairCut, string>> = {
  bob02: "Bob", ponytail01: "Ponytail", short02: "Crop", short03: "Buzz", "short03-side": "Side part", short04: "Short",
  "short02-swept": "Swept back", bald: "Shaved",
};

/** The optional layers a base can wear over its always worn top, trousers and shoes. */
export const WEAR_LAYERS = ["jacket", "hat"] as const;
export type WearLayer = (typeof WEAR_LAYERS)[number];
export const WEAR_SLOTS = ["top", "bottom", "shoes", "outer", "hat"] as const;
export type WearSlot = (typeof WEAR_SLOTS)[number];

const unit = z.number().min(-1).max(1);
const controls = <T extends readonly string[]>(names: T) => z.strictObject(Object.fromEntries(names.map((n) => [n, unit.optional()])) as
  { [K in T[number]]: z.ZodOptional<typeof unit> });

export const faceShapeSchema = controls(FACE_CONTROLS).extend({
  identity: z.array(z.number().min(-IDENTITY_LIMIT).max(IDENTITY_LIMIT)).length(IDENTITY_COUNT).optional(),
});
export type FaceShape = z.infer<typeof faceShapeSchema>;
export const bodyShapeSchema = controls(BODY_CONTROLS);
export type BodyShape = z.infer<typeof bodyShapeSchema>;
export const complexionSchema = z.strictObject({ shade: unit.optional(), undertone: unit.optional() });
export type Complexion = z.infer<typeof complexionSchema>;
export const seedSchema = z.number().int().min(0).max(0xffffffff);

/** Wardrobe colours by slot (clothes colour ids, checked where the colours live) and the optional layers worn. */
export const wearSchema = z.strictObject({
  ...Object.fromEntries(WEAR_SLOTS.map((slot) => [slot, z.string().min(1).optional()])) as { [K in WearSlot]: z.ZodOptional<z.ZodString> },
  layers: z.array(z.enum(WEAR_LAYERS)).optional(),
});
export type Wear = z.infer<typeof wearSchema>;
