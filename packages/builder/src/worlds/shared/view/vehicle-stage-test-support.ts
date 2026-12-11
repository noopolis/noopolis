// A street stage for vehicles, loaded into a page by the dev server (scripts/vehicle-stage.ts imports it by URL): the
// vehicles of one shot on a stretch of road, drawn through the real scene painter and its shaders at a moment of their
// motion (vehicle-rig.ts), by day or by night, one PNG per frame.
import { cityMesh, DEFAULT_ROAD_VEHICLE_STYLE, trafficInstances, type TrafficPose } from "../three/index.ts";
import { cityLighting, eyeCamera, type Point, type VehicleMotion } from "../layout/index.ts";
import { scenePainter } from "./scene-painter.ts";
import type { RoadVehicleStyle } from "@noopolis/model";

/** One vehicle on the stage: where it stands and how it moves at each frame. */
export interface StageVehicle {
  mode: string; vehicleModel?: string; at: Point; heading?: number; scale?: number; parked?: boolean;
  /** The car form its city dresses cars in, and whether its taxi is the tall kind. */
  carForm?: RoadVehicleStyle["carForm"]; tallTaxi?: boolean;
  /** The motion at frame i of the shot's frames. */
  motion?: readonly VehicleMotion[];
}
export interface VehicleShot { vehicles: readonly StageVehicle[]; frames: number; minute: number; eye: Point; yaw: number; tilt: number;
  fov: number; width: number; height: number }

const amsterdam = { lat: 52.37, lon: 4.9, dayOfYear: 110, utcOffsetMinutes: 120 };
// Riders and passengers are people, as on a real street.
const looks = Object.assign((): "person" => "person", {});

const styles = new Map<string, RoadVehicleStyle>();
// One style object per form, so the models' cache keys stay few.
function styleOf(v: StageVehicle): RoadVehicleStyle {
  const key = `${v.carForm ?? ""}/${v.tallTaxi ? 1 : 0}`;
  let style = styles.get(key);
  if (!style) {
    const base = DEFAULT_ROAD_VEHICLE_STYLE;
    style = { ...base, ...(v.carForm && { carForm: v.carForm }), ...(v.tallTaxi && { taxi: { ...base.taxi, tall: true } }) };
    styles.set(key, style);
  }
  return style;
}

function road(): ReturnType<typeof cityMesh> {
  const m = cityMesh();
  m.box(0, -.06, 0, 80, .06, 40, "#8f9396");
  m.box(0, -.055, 0, 80, .06, 4.4, "#55595d");
  for (let x = -38; x < 40; x += 3) m.box(x, -.02, 0, 1.4, .02, .08, "#e8e4d8");
  for (const side of [-1, 1]) m.box(0, -.02, side * 2.25, 80, .05, .14, "#b9b4a8");
  return m;
}

/** Draws each frame of a shot and returns them as PNG data URLs. */
export function renderVehicleStage(shot: VehicleShot): string[] {
  const canvas = document.createElement("canvas");
  canvas.width = shot.width; canvas.height = shot.height;
  canvas.style.width = shot.width + "px"; canvas.style.height = shot.height + "px";
  document.body.append(canvas);
  const painter = scenePainter(canvas), mesh = road(), frames: string[] = [];
  const camera = eyeCamera(shot.eye, shot.yaw, shot.tilt, shot.fov, shot.width, shot.height);
  const lighting = cityLighting({ minute: shot.minute, light: shot.minute > 360 && shot.minute < 1200 ? 1 : 0 }, null, amsterdam);
  try {
    for (let i = 0; i < shot.frames; i++) {
      const traffic = shot.vehicles.flatMap((v, k) => {
        const motion = v.motion?.[Math.min(i, v.motion.length - 1)];
        const pose: TrafficPose = { id: `stage/${k}`, mode: v.mode, at: v.at, heading: v.heading ?? 0, scale: v.scale ?? 1,
          driver: `rider-${k}`, moving: !v.parked, ...(v.parked && { parked: true }), ...(v.vehicleModel && { vehicleModel: v.vehicleModel }),
          ...(motion && { motion: () => motion }) };
        return trafficInstances([pose], "modern", {}, styleOf(v), looks);
      });
      painter.paint({ camera, ratio: 1, mesh, traffic, lighting, motion: { tick: i } });
      frames.push(canvas.toDataURL("image/png"));
    }
  } finally {
    painter.dispose();
    canvas.remove();
  }
  return frames;
}
