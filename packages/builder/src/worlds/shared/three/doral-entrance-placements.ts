// Exact Doral Main Entrance placements in glTF metres relative to the Lion Fountain
// center (Builder [-151.5, GROUND_Y, -13.5], 1 scene unit = 2.4 m), plus grounded contact-shadow decals.
import { DORAL_ARRIVAL_CROWNS } from "./doral-arrival-crowns.ts";

export type DoralLod = "near" | "mid" | "far";

export interface DoralPlacement {
  readonly key: string;
  readonly part: string;
  // glTF metres relative to Lion Fountain center: +X East, +Y Up, +Z South.
  readonly pos: readonly [number, number, number];
  // Optional physical center [x, z] in glTF metres for LOD distance on origin-baked meshes.
  readonly lodCenter?: readonly [number, number];
  readonly rotY: number;
  readonly scale: number;
  // Optional slimmer horizontal X/Z scale (for slender realistic royal palm trunks) & natural trunk lean [rotX, rotZ].
  readonly scaleXZ?: number;
  readonly lean?: readonly [number, number];
  // Optional body colour for a car that shares its model with others.
  readonly paint?: number;
  // A palm crown without its own trunk: it stands on a trunk of another part.
  readonly crownOnly?: boolean;
  readonly nearDist: number;
  readonly midDist: number;
  readonly maxDist: number;
  readonly phoneMaxLod?: DoralLod;
  readonly skipOnPhone?: boolean;
  // Optional procedural backdrop building indices replaced once this placement is visible.
  readonly replacesBuildings?: readonly number[];
  readonly shadowCaster?: boolean;
  readonly shadowReceiver?: boolean;
}

export interface ContactShadowSpec {
  readonly x: number;
  readonly z: number;
  /** Height above the layer's ground; 0.055 when left out. */
  readonly y?: number;
  readonly rx: number;
  readonly rz: number;
  readonly rotY: number;
  readonly opacity: number;
  readonly softness: number;
  readonly shape: "ellipse" | "rect";
}

// Mounted at y=0.334 (cleanly above Builder WAY_Y=0.31 & WALK_Y=0.33 so procedural grey tiles never poke through).
export const DORAL_ORIGIN_BUILDER = [-151.5, 0.334, -13.5] as const;
export const DORAL_METRE_SCALE = 1 / 2.4;

// Entrance procedural palm exclusion radius (metres) once our real 3D palm groves are loaded.
export const DORAL_ENTRANCE_TREE_CLEAR_M = 46;
// Sentinel id added to backdrop.hidden once the 3D Lion Fountain + motorcade are active.
export const DORAL_DETAIL_ENTRANCE_ID = 999001;

// Blender (+X East, +Y North, +Z Up) -> glTF (+X East, +Y Up, +Z South).
const b = (bx: number, by: number, bz = 0): readonly [number, number, number] => [bx, bz, -by];

export const DORAL_PLACEMENTS: readonly DoralPlacement[] = [
  // Hotel front of the drive: valet house, canopy, coral hall, wing and golf shop.
  { key: "arrival-houses", part: "doral-arrival-houses", pos: [0, 0.012, 0], lodCenter: [-30, -10], rotY: 0, scale: 1, nearDist: 58, midDist: 170, maxDist: 420,
    phoneMaxLod: "mid", replacesBuildings: [128, 183, 121, 124, 122, 123, 125], shadowCaster: true, shadowReceiver: true },

  // Hero paving, Lion Fountain, flowerbed collar, horizon ring (paving keeps near on phone so East approach drive never clips)
  { key: "paving", part: "entrance-paving", pos: [0, 0.015, 0], rotY: 0, scale: 1, nearDist: 65, midDist: 160, maxDist: 320,
    shadowCaster: false, shadowReceiver: true },
  { key: "arrival-details", part: "doral-arrival-details", pos: [0, 0.012, 0], rotY: 0, scale: 1, nearDist: 65, midDist: 140, maxDist: 260,
    phoneMaxLod: "mid", shadowCaster: false, shadowReceiver: true },
  { key: "fountain", part: "lion-fountain", pos: [0, 0.015, 0], rotY: 0, scale: 1.04, nearDist: 55, midDist: 130, maxDist: 280,
    phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  // Flanking tall slim royal palms framing the fountain column against the low red-tile porch
  { key: "palm-fountain-flank-s", part: "royal-palm-a", pos: b(-4.2, -5.0), rotY: 0.4, scale: 1.05, scaleXZ: 0.48, lean: [0.02, 0.01], nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-fountain-flank-n", part: "royal-palm-c", pos: b(-4.2, 5.2), rotY: 2.1, scale: 1.05, scaleXZ: 0.48, lean: [-0.02, 0.01], nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "flowerbed", part: "doral-fountain-flowerbed", pos: [0, -1.25, 0], rotY: 0, scale: 0.65, nearDist: 55, midDist: 130, maxDist: 260,
    phoneMaxLod: "mid", shadowCaster: false, shadowReceiver: true },
  { key: "horizon", part: "miami-sky", pos: [0, -2.6, 0], rotY: 0, scale: 1, nearDist: 0, midDist: 0, maxDist: 600,
    phoneMaxLod: "far", shadowCaster: false, shadowReceiver: false },

  // Motorcade + other arrivals
  { key: "limousine", part: "limousine", pos: [-23.28, 0.27, 3.6], rotY: 1.06, scale: 1, nearDist: 34, midDist: 130, maxDist: 260,
    phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "escort-1", part: "escort-suv", pos: [-17.04, 0.27, 13.68], rotY: 0.85, scale: 1, nearDist: 34, midDist: 130, maxDist: 260,
    phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "escort-2", part: "escort-suv", pos: [-28.56, 0.27, -7.92], rotY: 1.24, scale: 1, nearDist: 34, midDist: 130, maxDist: 260,
    phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },
  { key: "arrival-sedan-1", part: "sedan-black", pos: b(15.5, -18.8, 0.27), rotY: 0.52, scale: 1, paint: 0x3b4046, nearDist: 17, midDist: 95, maxDist: 220,
    phoneMaxLod: "far", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },
  { key: "arrival-sedan-2", part: "sedan-black", pos: b(8.5, -16.4, 0.27), rotY: 0.72, scale: 1, paint: 0x7a8087, nearDist: 17, midDist: 95, maxDist: 220,
    phoneMaxLod: "far", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },
  { key: "arrival-sedan-3", part: "sedan-black", pos: b(16.6, -24.5, 0.27), rotY: 0.44, scale: 1, paint: 0xa9adb0, nearDist: 17, midDist: 95, maxDist: 220,
    phoneMaxLod: "far", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },
  { key: "arrival-suv-1", part: "suv-black", pos: b(-1.5, 17.5, 0.27), rotY: 1.54, scale: 1, nearDist: 17, midDist: 95, maxDist: 220,
    phoneMaxLod: "far", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },
  { key: "arrival-taxi", part: "sedan-black", pos: b(-1.8, 14.5, 0.27), rotY: 1.54, scale: 1, paint: 0xd98312, nearDist: 17, midDist: 95, maxDist: 220,
    phoneMaxLod: "far", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },
  { key: "porch-golfcart-s", part: "golf-cart", pos: b(-10.2, -9.2, 0.27), rotY: 0.25, scale: 1, nearDist: 17, midDist: 100, maxDist: 180,
    phoneMaxLod: "far", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },
  { key: "porch-golfcart-n", part: "golf-cart", pos: b(-10.2, 9.6, 0.27), rotY: -0.35, scale: 1, nearDist: 17, midDist: 100, maxDist: 180,
    phoneMaxLod: "far", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },

  // Dense palm groves + south-east approach palms casting long 33-deg sun shadows across the brick drive
  { key: "palm-sw-1", part: "royal-palm-a", pos: b(-14.3, -19.9), rotY: 0.4, scale: 1.02, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-sw-2", part: "royal-palm-a", pos: b(-9.0, -18.5), rotY: 1.9, scale: 1.08, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-sw-3", part: "royal-palm-d", pos: b(-11.0, -16.8), rotY: 3.1, scale: 0.96, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-sw-4", part: "royal-palm-d", pos: b(-8.8, -23.1), rotY: 4.5, scale: 1.04, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: true },
  { key: "palm-sw-date", part: "date-palm", pos: b(-16.2, -18.2), rotY: 0.8, scale: 0.96, nearDist: 40, midDist: 130, maxDist: 300, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-nw-1", part: "royal-palm-c", pos: b(-14.8, 14.5), rotY: 2.1, scale: 1.05, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-nw-2", part: "royal-palm-a", pos: b(-19.8, 16.0), rotY: 0.9, scale: 1.08, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-nw-3", part: "royal-palm-c", pos: b(-10.2, 16.4), rotY: 4.8, scale: 0.94, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-nw-4", part: "royal-palm-d", pos: b(-24.0, 18.2), rotY: 1.4, scale: 1.02, nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: true },
  { key: "palm-nw-date", part: "date-palm", pos: b(-16.5, 18.4), rotY: 2.7, scale: 0.95, nearDist: 40, midDist: 130, maxDist: 300, phoneMaxLod: "mid", shadowCaster: true },
  // Iconic pair of SLIM tall grey-trunk royal palms framing the Lion Fountain cleanly behind its outer lions
  { key: "palm-fnt-s", part: "royal-palm-a", pos: b(-6.8, -5.8), rotY: 0.9, scale: 1.02, lean: [0.02, -0.02], nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  { key: "palm-fnt-n", part: "royal-palm-c", pos: b(-6.8, 5.8), rotY: 3.4, scale: 1.04, lean: [-0.02, 0.02], nearDist: 55, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true },
  // The palms of the photo: trunks read from the photo (in doral-arrival-details), a library crown on each.
  ...DORAL_ARRIVAL_CROWNS.map(([key, part, x, y, z, turn, scale]): DoralPlacement => ({
    key: `palm-arr-${key}`, part, pos: [x, y, z], rotY: turn, scale, scaleXZ: scale * 1.28, crownOnly: true, nearDist: 27, midDist: 140, maxDist: 320, phoneMaxLod: "mid", shadowCaster: true,
  })),

  // The second row stands inside the grass island, behind the measured trunks at the curb.
  ...([[31.5, 5.75, .91], [34.1, 4.12, .95], [36.45, 3.4, .87], [32.75, -.64, 1.04]] as const).map(([x, z, scale], i): DoralPlacement => ({
    key: `island-${i}`, part: i % 2 ? "royal-palm-c" : "royal-palm-a", pos: [x, 0, z], rotY: i * 2.21,
    scale, nearDist: 42, midDist: 96, maxDist: 180, phoneMaxLod: "far", shadowCaster: true,
  })),
  // Lush backdrop palm treeline behind and flanking the clubhouse (zero lime broadleaf dots!)
  { key: "palm-bg-1", part: "royal-palm-a", pos: b(-63.84, 36.96), rotY: 0.7, scale: 1.24, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", shadowCaster: false },
  { key: "palm-bg-2", part: "royal-palm-d", pos: b(-84.96, 21.12), rotY: 2.4, scale: 1.28, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", shadowCaster: false },
  { key: "palm-bg-3", part: "royal-palm-a", pos: b(-95.04, -7.44), rotY: 3.9, scale: 1.32, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", shadowCaster: false },
  { key: "palm-bg-4", part: "royal-palm-d", pos: b(-45.36, -40.08), rotY: 5.2, scale: 1.22, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", shadowCaster: false },
  { key: "palm-bg-5", part: "royal-palm-c", pos: b(-40.08, -35.04), rotY: 1.5, scale: 1.18, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: false },
  { key: "palm-bg-6", part: "royal-palm-c", pos: b(-36.0, 36.0), rotY: 4.1, scale: 1.16, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: false },
  { key: "palm-bg-7", part: "royal-palm-d", pos: b(-28.0, 42.0), rotY: 0.9, scale: 1.12, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: false },
  { key: "palm-bg-8", part: "royal-palm-a", pos: b(-26.0, -40.0), rotY: 2.8, scale: 1.14, nearDist: 20, midDist: 140, maxDist: 340, phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: false },
  // Dense two-tier hedges, tropical bromeliad beds, classical limestone urn planters (kept clear of foreground valet drive!)
  { key: "hedge-nw-1", part: "doral-hedge", pos: b(-10.8, 16.2), rotY: 0.20, scale: 1.17, nearDist: 50, midDist: 120, maxDist: 240, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "hedge-nw-2", part: "doral-hedge", pos: b(-15.5, 15.2), rotY: 0.05, scale: 1.17, nearDist: 50, midDist: 120, maxDist: 240, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "hedge-sw-1", part: "doral-hedge", pos: b(-10.8, -16.4), rotY: -0.20, scale: 1.17, nearDist: 50, midDist: 120, maxDist: 240, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "hedge-sw-2", part: "doral-hedge", pos: b(-15.5, -15.4), rotY: -0.05, scale: 1.17, nearDist: 50, midDist: 120, maxDist: 240, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },

  { key: "bed-nw-1", part: "doral-tropical-bed", pos: b(-8.2, 15.4), rotY: 0.25, scale: 1.17, nearDist: 22, midDist: 110, maxDist: 220, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "bed-nw-2", part: "doral-tropical-bed", pos: b(-13.2, 14.4), rotY: 0.12, scale: 1.17, nearDist: 22, midDist: 110, maxDist: 220, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "bed-sw-1", part: "doral-tropical-bed", pos: b(-8.2, -15.6), rotY: -0.25, scale: 1.17, nearDist: 22, midDist: 110, maxDist: 220, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "bed-sw-2", part: "doral-tropical-bed", pos: b(-13.2, -14.6), rotY: -0.12, scale: 1.17, nearDist: 22, midDist: 110, maxDist: 220, phoneMaxLod: "mid", shadowCaster: true, shadowReceiver: true },
  { key: "bed-ne", part: "doral-tropical-bed", pos: b(6.5, 16.0), rotY: -0.22, scale: 1.17, nearDist: 20, midDist: 110, maxDist: 220, phoneMaxLod: "mid", skipOnPhone: true, shadowCaster: true, shadowReceiver: true },

  { key: "urn-nw", part: "doral-urn-planter", pos: b(-14.2, 8.8, 0.02), rotY: 0, scale: 1.05, nearDist: 65, midDist: 65, maxDist: 180, shadowCaster: true, shadowReceiver: true },
];

// The court of the oval house in glTF metres relative to DORAL_ORIGIN_BUILDER.
export const DORAL_WELCOME_ORIGIN_M = [-73.2, 0.0, 70.8] as const;

// Grounded dark contact shadows & deep architectural canopy shade (glTF metres on the drive/lawn plane).
// Multiply-blended over the pavers and lawn so grout & grass stay crisp while objects sit solidly grounded.
export const DORAL_CONTACT_SHADOWS: readonly ContactShadowSpec[] = [
  // Deep architectural shade beneath the canopy roof
  { x: -18.8, z: 6.8, rx: 8.6, rz: 9.6, rotY: -0.42, opacity: 0.88, softness: 0.28, shape: "rect" },
  // Dark tight contact ring under the Lion Fountain flowerbed collar + kerb
  { x: 0.0, z: 0.0, rx: 7.6, rz: 7.6, rotY: 0, opacity: 0.76, softness: 0.20, shape: "ellipse" },
  // Dark underbody contact shadows directly beneath every hero vehicle
  { x: -23.28, z: 3.6, y: 0.30, rx: 1.75, rz: 3.55, rotY: 1.06, opacity: 0.90, softness: 0.30, shape: "ellipse" },
  { x: -17.04, z: 13.68, y: 0.30, rx: 1.70, rz: 3.45, rotY: 0.85, opacity: 0.88, softness: 0.30, shape: "ellipse" },
  { x: -28.56, z: -7.92, y: 0.30, rx: 1.70, rz: 3.45, rotY: 1.24, opacity: 0.86, softness: 0.30, shape: "ellipse" },
  // Dense dark ground occlusion under hedges & tropical planting beds
  { x: -10.8, z: -16.2, rx: 4.5, rz: 2.2, rotY: 0.20, opacity: 0.64, softness: 0.40, shape: "ellipse" },
  { x: -15.5, z: -15.2, rx: 4.5, rz: 2.2, rotY: 0.05, opacity: 0.64, softness: 0.40, shape: "ellipse" },
  { x: -10.8, z: 16.4, rx: 4.5, rz: 2.2, rotY: -0.20, opacity: 0.64, softness: 0.40, shape: "ellipse" },
  { x: -15.5, z: 15.4, rx: 4.5, rz: 2.2, rotY: -0.05, opacity: 0.64, softness: 0.40, shape: "ellipse" },
  { x: 12.5, z: -16.8, rx: 4.2, rz: 2.0, rotY: -0.35, opacity: 0.60, softness: 0.40, shape: "ellipse" },
  { x: 12.5, z: 16.8, rx: 4.2, rz: 2.0, rotY: 0.35, opacity: 0.60, softness: 0.40, shape: "ellipse" },
  // Urn planter bases & foreground palm trunk root contact occlusion
  { x: -14.2, z: -8.8, rx: 1.0, rz: 1.0, rotY: 0, opacity: 0.68, softness: 0.34, shape: "ellipse" },
  { x: -14.2, z: 11.2, rx: 1.0, rz: 1.0, rotY: 0, opacity: 0.68, softness: 0.34, shape: "ellipse" },
  { x: 16.4, z: -7.6, rx: 1.0, rz: 1.0, rotY: 0, opacity: 0.68, softness: 0.34, shape: "ellipse" },
  { x: 16.4, z: 7.6, rx: 1.0, rz: 1.0, rotY: 0, opacity: 0.68, softness: 0.34, shape: "ellipse" },
  { x: -14.5, z: 14.8, rx: 1.6, rz: 1.6, rotY: 0, opacity: 0.56, softness: 0.42, shape: "ellipse" },
  { x: -14.8, z: -14.5, rx: 1.6, rz: 1.6, rotY: 0, opacity: 0.56, softness: 0.42, shape: "ellipse" },
  { x: 4.8, z: -17.5, rx: 1.6, rz: 1.6, rotY: 0, opacity: 0.56, softness: 0.42, shape: "ellipse" },
  { x: 5.6, z: 17.6, rx: 1.6, rz: 1.6, rotY: 0, opacity: 0.56, softness: 0.42, shape: "ellipse" },
];
