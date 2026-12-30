// The canal boats' meshes, from the triangles scripts/canal-boats-blender.py writes (canal-boats.json): fetched as a
// chunk of their own the first time a city with boats asks for them, each model built once and shared by every boat
// drawn as it. A triangle's shade follows which way it faces, as the city's boxes are shaded; a lit palette entry glows
// after dusk.
import { clearRetryPause, nextRetryAt, nowMs } from "../../../core/index.ts";
import { bindFleetPart, cityMesh, finishTintedMesh, illuminated, type CityMesh, type Material } from "../../../shared/three/index.ts";
import type { CanalBoatModel } from "../layout/city-canal-boats.ts";

interface BoatTriangles { palette: (string | string[])[]; triangles: number[]; colours: number[] }
export type CanalBoatMeshes = Readonly<Record<CanalBoatModel, CityMesh>>;

let loading: Promise<void> | undefined, ready: CanalBoatMeshes | undefined, retryAt = 0;

/** The boats' meshes once their chunk is in; the first call starts fetching it. */
export function canalBoatMeshes(): CanalBoatMeshes | undefined {
  if (!ready && !loading && nowMs() >= retryAt) {
    loading = import("./canal-boat-data.ts").then(({ canalBoatData: models }) => {
      const built: Partial<Record<CanalBoatModel, CityMesh>> = {};
      for (const [name, model] of Object.entries(models)) built[name as CanalBoatModel] = bindFleetPart(boatMesh(model), { name, section: "body", unit: 1 });
      ready = built as CanalBoatMeshes;
      clearRetryPause("canal-boats");
    }).catch(() => { loading = undefined; retryAt = nextRetryAt("canal-boats"); });
  }
  return ready;
}

/** One model's mesh, in metres, +X ahead. */
export function boatMesh({ palette, triangles, colours }: BoatTriangles): CityMesh {
  const m = cityMesh(), paints: Material[] = palette.map((entry) => (typeof entry === "string" ? entry : illuminated(entry[0]!)));
  let radius = 0;
  colours.forEach((colour, t) => {
    const p = triangles.slice(t * 9, t * 9 + 9), corners = [[p[0]!, p[1]!, p[2]!], [p[3]!, p[4]!, p[5]!], [p[6]!, p[7]!, p[8]!]];
    const ux = p[3]! - p[0]!, uy = p[4]! - p[1]!, uz = p[5]! - p[2]!, vx = p[6]! - p[0]!, vy = p[7]! - p[1]!, vz = p[8]! - p[2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz) || 1;
    // Lit from above and a little from the side, as the city's boxes are.
    const light = 0.7 + 0.3 * Math.abs(ny / length) + 0.06 * (nx / length) - 0.04 * Math.abs(nz / length);
    m.face(corners, paints[colour]!, light);
    for (const c of corners) radius = Math.max(radius, Math.hypot(c[0]!, c[1]!, c[2]!));
  });
  return finishTintedMesh(m, radius);
}
