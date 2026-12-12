// Orthographic samples of the upper hemisphere. Rotate the octahedron's diamond
// onto a square so samples at the horizon wrap without wasting half the atlas.
export const STEPS = 32, TEXELS = 20;
export const MAX_DIAMETER = 10;
export const LANDMARK_STEPS = 256, LANDMARK_TEXELS = 128, LANDMARK_DIAMETER = 56;
export interface Bounds { x: number; y: number; z: number; radius: number }

export function boundsOf(vertices: Float32Array): Bounds {
  let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity, n = Infinity, f = -Infinity;
  for (let i = 0; i < vertices.length; i += 6) {
    const x = vertices[i]!, y = vertices[i + 1]!, z = vertices[i + 2]!;
    l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y); n = Math.min(n, z); f = Math.max(f, z);
  }
  const x = (l + r) / 2, y = (b + t) / 2, z = (n + f) / 2;
  let square = 0;
  for (let i = 0; i < vertices.length; i += 6) {
    square = Math.max(square, (vertices[i]! - x) ** 2 + (vertices[i + 1]! - y) ** 2 + (vertices[i + 2]! - z) ** 2);
  }
  return { x, y, z, radius: Math.sqrt(square) * 1.001 };
}

// Signed shares use the same complementary Bayer masks as tile fades.
// Spend the outer third of the permitted diameter blending back to the mesh.
export function meshShare(diameter: number, limit = MAX_DIAMETER): number {
  return Math.max(0, Math.min(1, 3 * diameter / limit - 2));
}

// In the middle tree band the quad and the original often draw together.
// End the overview fade before a shallow view or a close-up reaches the
// per-instance walk. frontY is the sine of the camera's elevation.
export function viewMeshShare(scale: number, frontY: number): number {
  return Math.max(meshShare(scale, 3.3), Math.min(1, Math.max(0, (.4 - frontY) * 10)));
}
