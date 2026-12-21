// Reusable isolated inspection stage for Pompeii's Large Theatre (VIII.7.20): renders the actual production
// drawLargeTheatre geometry through scenePainter with ancientMaterial = 3 (Pompeii's 18-finish procedural shader)
// and Pompeii sun/sky lighting. No disconnected demo geometry or duplicate materials.
import { cityLighting, citySolids, eyeCamera, type Point3 } from "../../../shared/layout/index.ts";
import { asMesh, type Backdrop } from "../../../shared/three/index.ts";
import { scenePainter } from "../../../shared/view/index.ts";
import { landmarkBaseY } from "../layout/city-landmark-kit.ts";
import { cityMap, loadCityMap } from "../layout/city-map-data.ts";
import { drawLargeTheatre, THEATRE_PLINTH } from "../layout/pompeii-theatre-ad79.ts";
import { CAVEA, THEATRE_ORG_U, THEATRE_ORG_V, theatreFrame } from "../layout/pompeii-theatre-frame.ts";
import { venueBuilding } from "../layout/pompeii-venue-schedule.ts";

export type TheatreViewId = "front" | "rear" | "oblique" | "crypta-close" | "parodos-close";

export interface TheatreStageShot {
  readonly view: TheatreViewId;
  readonly minute?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface TheatreStageResult {
  readonly png: string;
  readonly faces: number;
  readonly triangles: number;
  readonly finishes: readonly string[];
}

const pompeiiSun = { lat: 40.75, lon: 14.49, dayOfYear: 236, utcOffsetMinutes: 120 };

function lookCamera(eye: Point3, target: Point3, width: number, height: number, fov = 44) {
  const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
  const dist = Math.hypot(dx, dy, dz);
  const yaw = Math.atan2(-dx, -dz);
  const tilt = Math.asin(-dy / dist);
  return eyeCamera(eye, yaw, tilt, fov, width, height, 600);
}

function emptyPompeiiBackdrop(reach: number): Backdrop {
  return {
    tiles: { left: -reach, near: -reach, width: reach * 2, depth: reach * 2, levels: [] },
    reach,
    land: new Float32Array(0),
    buildingsOf: () => [],
    ancientMaterial: 3,
  };
}

/** Camera poses for inspecting the Large Theatre (front, rear, oblique) inside the normal Builder Pompeii scene. */
export async function pompeiiTheatreBuilderPoses(): Promise<Record<"front" | "rear" | "oblique", { cityAnchor: [number, number, number]; yaw: number; tilt: number; zoom: number }>> {
  await loadCityMap("pompeii");
  const map = cityMap("pompeii");
  const theatre = venueBuilding(map, "large-theatre");
  if (!theatre) throw new Error("Large Theatre missing from Pompeii map");
  const fr = theatreFrame(theatre.rings[0] ?? []);
  const y0 = landmarkBaseY(map, theatre) + THEATRE_PLINTH;
  const [cx, cz] = fr.at(THEATRE_ORG_U, THEATRE_ORG_V);
  const [x0, z0] = fr.at(0, 0), [xV, zV] = fr.at(0, 1);
  const vAngle = Math.atan2(-(xV - x0), -(zV - z0));
  return {
    front: { cityAnchor: [cx, y0 + 2.5, cz], yaw: vAngle, tilt: 0.42, zoom: 17 },
    rear: { cityAnchor: [cx, y0 + 2.5, cz], yaw: vAngle + Math.PI, tilt: 0.44, zoom: 17 },
    oblique: { cityAnchor: [cx, y0 + 2.5, cz], yaw: vAngle + Math.PI * 0.72, tilt: 0.48, zoom: 18 },
  };
}

/** Renders the actual Large Theatre geometry in isolation with production Pompeii materials and lighting. */
export async function renderPompeiiTheatreStage(shot: TheatreStageShot): Promise<TheatreStageResult> {
  const width = shot.width ?? 1280, height = shot.height ?? 800, minute = shot.minute ?? 10 * 60 + 30;
  await loadCityMap("pompeii");
  const map = cityMap("pompeii");
  const theatre = venueBuilding(map, "large-theatre");
  if (!theatre) throw new Error("Large Theatre missing from Pompeii map");
  const outer = theatre.rings[0] ?? [];
  const fr = theatreFrame(outer);
  const base = landmarkBaseY(map, theatre), y0 = base + THEATRE_PLINTH;

  const solids = citySolids();
  // Neutral travertine inspection apron strictly beneath the plinth so shadows and base joins read cleanly.
  const [cx, cz] = fr.at(THEATRE_ORG_U, THEATRE_ORG_V + 1.5);
  solids.ground(cx, cz, 48, 48, base - 0.04, "#c8bfa8");
  const beforeFaces = solids.faces.length;
  drawLargeTheatre(solids, map, theatre);
  const theatreFaces = solids.faces.slice(beforeFaces);
  const triangles = theatreFaces.reduce((s, f) => s + Math.max(0, f.points.length - 2), 0);
  const finishes = [...new Set(theatreFaces.map((f) => f.paint.finish ?? "none"))].sort();

  const mesh = asMesh(solids);
  mesh.deriveVertices(solids.faces.length);
  mesh.backdrop = emptyPompeiiBackdrop(80);

  const world = (su: number, sv: number, y: number): Point3 => {
    const [x, z] = fr.at(su, sv);
    return [x, y0 + y, z];
  };
  const presets: Record<TheatreViewId, { eye: Point3; target: Point3; fov?: number }> = {
    front: { eye: world(0, -14, 10.5), target: world(0, 7.0, 2.5), fov: 46 },
    rear: { eye: world(-1.5, 29.5, 11.5), target: world(-0.5, 10.5, 3.4), fov: 46 },
    oblique: { eye: world(-20, 22, 13.5), target: world(-0.5, 7.2, 2.8), fov: 44 },
    "crypta-close": { eye: world(4.5, 22.8, 5.2), target: world(1.5, 17.5, CAVEA.cryptaFloor + 0.5), fov: 40 },
    "parodos-close": { eye: world(-17.5, 4.5, 3.8), target: world(-9.5, 6.8, 2.2), fov: 42 },
  };
  const pose = presets[shot.view];
  const camera = lookCamera(pose.eye, pose.target, width, height, pose.fov ?? 44);
  const lighting = cityLighting({ minute, light: 1 }, null, pompeiiSun);

  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
  document.body.append(canvas);
  const painter = scenePainter(canvas);
  try {
    painter.load(mesh);
    painter.warmAncient?.();
    painter.paint({ camera, ratio: 1, mesh, lighting });
    return { png: canvas.toDataURL("image/png"), faces: theatreFaces.length, triangles, finishes };
  } finally {
    painter.dispose();
    canvas.remove();
  }
}
