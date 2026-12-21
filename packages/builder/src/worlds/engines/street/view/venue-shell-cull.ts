// Does a venue's outer wall hide a figure inside it from an eye outside? The wall is taken as a cylinder (centre x, z,
// radius, top height, all world units), which is how a theatre drum stands. An eye inside it, or above the line over the
// wall's top, sees the figure; a street eye does not. Plain geometry, no allocation, so a few hundred figures a frame cost nothing.
export type VenueShell = readonly [x: number, z: number, radius: number, top: number];

/** The figure's head height above its feet, world units: the ray runs to the head so a body half over the rim still shows. */
const HEAD = 0.5;

export function shellHides(shell: VenueShell, eye: ArrayLike<number>, fx: number, fy: number, fz: number): boolean {
  const [cx, cz, radius, top] = shell, ex = eye[0] ?? 0, ey = eye[1] ?? 0, ez = eye[2] ?? 0;
  const dx = ex - fx, dz = ez - fz, px = fx - cx, pz = fz - cz;
  const a = dx * dx + dz * dz, c = px * px + pz * pz - radius * radius;
  if (a < 1e-9 || c > 0) return false;
  const b = 2 * (px * dx + pz * dz), t = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return t < 1 && fy + HEAD + t * (ey - fy - HEAD) < top;
}

function isVenueShell(value: unknown): value is VenueShell {
  return Array.isArray(value) && value.length === 4
    && Number.isFinite(value[0]) && Number.isFinite(value[1])
    && Number.isFinite(value[2]) && Number.isFinite(value[3]);
}

/** The shell of a pose as it travels in the pose's open detail bag, or undefined when it has none. */
export const shellOf = (pose: { readonly [detail: string]: unknown } | undefined): VenueShell | undefined => {
  const s = pose?.["shell"];
  return isVenueShell(s) ? s : undefined;
};

/** A venue's scenery figure below this many pixels tall is not worth a draw: a far or zoomed-out view skips it. */
const VENUE_MIN_PX = 8;

/** Should this pose be skipped: it belongs to a venue and is a speck on screen, or an outside eye cannot see over the wall? */
export function venueCulled(
  pose: { readonly [detail: string]: unknown } | undefined, tall: number, eye: ArrayLike<number> | undefined, x: number, y: number, z: number,
): boolean {
  if (pose?.["venue"] === undefined) return false;
  if (tall < VENUE_MIN_PX) return true;
  const shell = shellOf(pose);
  return eye !== undefined && shell !== undefined && shellHides(shell, eye, x, y, z);
}
