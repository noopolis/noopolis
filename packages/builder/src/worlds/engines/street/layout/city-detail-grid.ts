export const GROUND_TILE = 192;
export const HOUSE_TILE = 96;

// At these portrait ratios the opening zoom is proportional to the viewport height. One wide phone aperture covers
// the narrower supported phones. Other views keep the normal complete city load.
export const OPENING_DETAIL_RATIO = .60;
export function openingDetailViewport(width: number, height: number): boolean {
  return width >= 320 && width <= 440 && width / height <= OPENING_DETAIL_RATIO && height / width <= 2.2;
}
