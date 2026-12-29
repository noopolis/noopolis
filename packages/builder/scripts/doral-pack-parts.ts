// The parts of the Doral scene: their source files, picture sizes and what the first view loads.
export type LodKey = "near" | "mid" | "far";
export interface PartSpec {
  readonly id: string;
  readonly firstView?: LodKey;
  readonly nearMaxPx?: number;
  readonly midMaxPx?: number;
  readonly farMaxPx?: number;
  readonly files: Partial<Record<LodKey, string>>;
}

export const PARTS: readonly PartSpec[] = [
  // First-view entrance parts: exact LOD loaded at the entrance hero camera by distance, total < 12 MB
  { id: "doral-arrival-houses", firstView: "near", nearMaxPx: 1024,
    files: { near: "doral-arrival-houses/doral-arrival-houses-near.glb" } },
  { id: "lion-fountain", firstView: "mid", nearMaxPx: 1024, midMaxPx: 512, farMaxPx: 256,
    files: { near: "entrance-porch/doral-lion-fountain-near.glb", mid: "entrance-porch/doral-lion-fountain-mid.glb", far: "entrance-porch/doral-lion-fountain-far.glb" } },
  { id: "entrance-paving", firstView: "mid", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "entrance-paving/entrance-paving-near.glb", mid: "entrance-paving/entrance-paving-mid.glb", far: "entrance-paving/entrance-paving-far.glb" } },
  { id: "doral-fountain-flowerbed", firstView: "mid", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "doral-fountain-flowerbed/doral-fountain-flowerbed-near.glb", mid: "doral-fountain-flowerbed/doral-fountain-flowerbed-mid.glb", far: "doral-fountain-flowerbed/doral-fountain-flowerbed-far.glb" } },
  { id: "doral-hedge", firstView: "mid", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "doral-hedge/doral-hedge-near.glb", mid: "doral-hedge/doral-hedge-mid.glb", far: "doral-hedge/doral-hedge-far.glb" } },
  { id: "doral-tropical-bed", firstView: "mid", nearMaxPx: 512, midMaxPx: 256,
    files: { near: "doral-tropical-bed/doral-tropical-bed-near.glb", mid: "doral-tropical-bed/doral-tropical-bed-mid.glb" } },
  { id: "doral-urn-planter", firstView: "near", nearMaxPx: 256,
    files: { near: "doral-urn-planter/doral-urn-planter-near.glb" } },
  { id: "doral-broadleaf-tree", firstView: "near", nearMaxPx: 256,
    files: { near: "doral-broadleaf-tree/doral-broadleaf-tree-near.glb" } },
  { id: "doral-arrival-details", firstView: "near", nearMaxPx: 1024,
    files: { near: "entrance-porch/doral-arrival-details-near.glb" } },
  { id: "royal-palm-a", firstView: "mid", nearMaxPx: 256, midMaxPx: 256, farMaxPx: 128,
    files: { near: "royal-palm-a/royal-palm-a-near.glb", mid: "royal-palm-a/royal-palm-a-mid.glb", far: "royal-palm-a/royal-palm-a-far.glb" } },
  { id: "royal-palm-b", firstView: "mid", nearMaxPx: 256, midMaxPx: 256, farMaxPx: 128,
    files: { near: "royal-palm-b/royal-palm-b-near.glb", mid: "royal-palm-b/royal-palm-b-mid.glb", far: "royal-palm-b/royal-palm-b-far.glb" } },
  { id: "royal-palm-c", firstView: "mid", nearMaxPx: 256, midMaxPx: 256, farMaxPx: 128,
    files: { near: "royal-palm-c/royal-palm-c-near.glb", mid: "royal-palm-c/royal-palm-c-mid.glb", far: "royal-palm-c/royal-palm-c-far.glb" } },
  { id: "royal-palm-d", firstView: "mid", nearMaxPx: 256, midMaxPx: 256, farMaxPx: 128,
    files: { near: "royal-palm-d/royal-palm-d-near.glb", mid: "royal-palm-d/royal-palm-d-mid.glb", far: "royal-palm-d/royal-palm-d-far.glb" } },
  { id: "royal-palm-e", firstView: "mid", nearMaxPx: 256, midMaxPx: 256, farMaxPx: 128,
    files: { near: "royal-palm-e/royal-palm-e-near.glb", mid: "royal-palm-e/royal-palm-e-mid.glb", far: "royal-palm-e/royal-palm-e-far.glb" } },
  { id: "royal-palm-f", firstView: "mid", nearMaxPx: 256, midMaxPx: 256, farMaxPx: 128,
    files: { near: "royal-palm-f/royal-palm-f-near.glb", mid: "royal-palm-f/royal-palm-f-mid.glb", far: "royal-palm-f/royal-palm-f-far.glb" } },
  { id: "date-palm", firstView: "mid", nearMaxPx: 256, midMaxPx: 256, farMaxPx: 128,
    files: { near: "date-palm/date-palm-near.glb", mid: "date-palm/date-palm-mid.glb", far: "date-palm/date-palm-far.glb" } },
  { id: "the-beast", firstView: "mid", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "the-beast/the-beast-near.glb", mid: "the-beast/the-beast-middle.glb", far: "the-beast/the-beast-far.glb" } },
  { id: "suburban-escort", firstView: "mid", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "suburban-escort/suburban-escort-near.glb", mid: "suburban-escort/suburban-escort-middle.glb", far: "suburban-escort/suburban-escort-far.glb" } },
  { id: "sedan-black", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { mid: "sedan-black/sedan-black-middle.glb", far: "sedan-black/sedan-black-far.glb" } },
  { id: "suv-black", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { mid: "suv-black/suv-black-middle.glb", far: "suv-black/suv-black-far.glb" } },
  { id: "golf-cart", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { mid: "golf-cart/golf-cart-middle.glb", far: "golf-cart/golf-cart-far.glb" } },
  { id: "press-van", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { mid: "press-van/press-van-middle.glb", far: "press-van/press-van-far.glb" } },
  { id: "miami-sky", firstView: "far", farMaxPx: 512,
    files: { far: "miami-sky/miami-horizon-far.glb" } },

  // Background & Phase 2 parts (loaded on proximity, included in < 60 MB total budget)
  { id: "police-motorcycle", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "police-motorcycle/police-motorcycle-near.glb", mid: "police-motorcycle/police-motorcycle-middle.glb", far: "police-motorcycle/police-motorcycle-far.glb" } },
  { id: "venue-lodges-north", midMaxPx: 256, farMaxPx: 128,
    files: { mid: "venue-lodges-north/venue-lodges-north-mid.glb", far: "venue-lodges-north/venue-lodges-north-far.glb" } },
  { id: "date-palm-b", nearMaxPx: 256, midMaxPx: 128, farMaxPx: 128,
    files: { near: "date-palm-b/date-palm-b-near.glb", mid: "date-palm-b/date-palm-b-mid.glb", far: "date-palm-b/date-palm-b-far.glb" } },
  { id: "coconut-palm", nearMaxPx: 256, midMaxPx: 128, farMaxPx: 128,
    files: { near: "coconut-palm/coconut-palm-near.glb", mid: "coconut-palm/coconut-palm-mid.glb", far: "coconut-palm/coconut-palm-far.glb" } },
  { id: "doral-wall-plants", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "doral-wall-plants/doral-wall-plants-near.glb", mid: "doral-wall-plants/doral-wall-plants-mid.glb", far: "doral-wall-plants/doral-wall-plants-far.glb" } },
  { id: "lagoon-bridge", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "lagoon-bridge/lagoon-bridge-near.glb", mid: "lagoon-bridge/lagoon-bridge-mid.glb", far: "lagoon-bridge/lagoon-bridge-far.glb" } },
  { id: "doral-golf-course", nearMaxPx: 512, midMaxPx: 256, farMaxPx: 128,
    files: { near: "doral-golf-course/doral-golf-course-near.glb", mid: "doral-golf-course/doral-golf-course-mid.glb", far: "doral-golf-course/doral-golf-course-far.glb" } },
  { id: "doral-lake-water", nearMaxPx: 512,
    files: { near: "doral-lake-water/doral-lake-water-near.glb" } },
  { id: "doral-street-kit", nearMaxPx: 256,
    files: { near: "doral-street-kit/doral-street-kit-near.glb" } },
];
