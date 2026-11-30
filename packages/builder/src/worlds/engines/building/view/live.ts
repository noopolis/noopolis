// The building engine's live adapter: where its rooms are, which seated figures a live agent
// replaces, and where the weather has to stay outside.
import { sceneArchitecture, type Society } from "@noopolis/model";
import { buildingLocator } from "../../../shared/canvas2d/live-anchors.js";
import { footFlowState } from "../../../shared/canvas2d/street-foot-flow.js";
import { liveLayer } from "../../../shared/canvas2d/live-layer.js";
import { atSeat, type LiveLayer, type LivePose } from "../../../shared/canvas2d/live-pose.ts";
import { trafficInstances } from "../../../shared/canvas2d/traffic-models.js";
import { createCityWeather } from "../../../shared/canvas2d/city-weather.js";
import { buildingWeatherSurface } from "../../../shared/canvas2d/city-weather-surface.js";
import type { TrafficItem } from "../../../shared/view/scene-painter.ts";

// The parts of a building layout and its drawn scene the adapter reads.
interface BuildingShape { summit?: unknown }
interface DrawnScene {
  layout?: string;
  labels: { room: { floor: number; x: number; z: number }; center?: readonly number[] }[];
}
type Weather = (frame: unknown, camera: unknown) => unknown;
const placeWalkers: (poses: object[], architecture: string) => TrafficItem[] = trafficInstances;

export function buildingLive(canvas: HTMLCanvasElement, b: BuildingShape, project: Society) {
  const layer: LiveLayer = liveLayer(canvas, project), architecture = sceneArchitecture(project);
  const children = new Set(project.people.filter((p) => p.householdRole === "child").map((p) => p.id));
  let shifts = new Map<number, [number, number]>(), scene: DrawnScene | undefined, weather: Weather | undefined,
    weatherLayout: string | undefined, poses: LivePose[] = [];
  const locate = buildingLocator(b, project, b.summit ? (floor: number) => shifts.get(floor) || [0, 0] : undefined);
  return {
    set: layer.set,
    get lighting() { return layer.lighting; },
    get motion() { return layer.motion; },
    atmosphere(camera: unknown) {
      if (!layer.frame?.weather || !scene) return null;
      const layout = scene.layout || "building";
      if (weatherLayout !== layout || !weather) {
        weatherLayout = layout;
        weather = createCityWeather({ ...buildingWeatherSurface(b, scene), seed: project.id }) as Weather;
      }
      return weather(layer.frame, camera);
    },
    // Summit decks are drawn apart, so poses follow the scene that is about to be drawn.
    prepare(next: DrawnScene) {
      const frame = layer.frame;
      if (!frame) return null;
      if (scene !== next) {
        scene = next;
        shifts = new Map();
        if (b.summit)
          for (const { room, center } of scene.labels)
            if (center && !shifts.has(room.floor)) shifts.set(room.floor, [(center[0] ?? 0) - room.x, (center[2] ?? 0) - room.z]);
      }
      poses = layer.poses(locate);
      poses.forEach((pose, i) => { pose.footFlow = footFlowState(frame.agents[i]); });
      return new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
    },
    traffic(position: number) {
      if (!layer.frame) return [];
      const walkers = [];
      for (const pose of poses) {
        if (pose.offstage || atSeat(pose)) continue;
        const alpha = !pose.inside || b.summit ? 1 : 1 - Math.min(1, Math.abs(position - pose.inside.floor) * 1.6);
        if (alpha > .02) walkers.push({ ...pose, mode: "walk", child: children.has(pose.id), alpha });
      }
      const traffic = placeWalkers(walkers, architecture);
      layer.paint({ worldAgents: traffic.length }, []);
      return traffic;
    },
    dispose: layer.dispose,
  };
}
