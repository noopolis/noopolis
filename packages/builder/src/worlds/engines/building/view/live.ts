// The building engine's live adapter: where its rooms are, which seated figures a live agent
// replaces, and where the weather has to stay outside.
import { sceneArchitecture, type Society } from "@noopolis/model";
import { buildingLocator } from "../../../shared/layout/live-anchors.ts";
import { footFlowState } from "../../../shared/view/street-foot-flow.ts";
import { liveLayer, type LiveLayer } from "../../../shared/view/live-layer.ts";
import type { AgentPose } from "../../../shared/layout/agent-pose.ts";
import { atSeat } from "../../../shared/layout/live-pose.ts";
import { trafficInstances, type TrafficInstance, type TrafficPose } from "../../../shared/three/traffic-models.ts";
import { createCityWeather } from "../../../shared/layout/city-weather.ts";
import { buildingWeatherSurface, type WeatherScene } from "../../../shared/three/city-weather-surface.ts";
import type { BuildingLayout } from "../../../shared/layout/building-layout.ts";

// The parts of the drawn scene the adapter reads.
interface DrawnScene extends WeatherScene {
  layout?: string;
  labels: { room: { floor: number; x: number; z: number }; center?: readonly number[] }[];
}
type Weather = (frame: unknown, camera: unknown) => unknown;

export function buildingLive(canvas: HTMLCanvasElement, b: BuildingLayout, project: Society) {
  const layer: LiveLayer = liveLayer(canvas, project), architecture = sceneArchitecture(project);
  const children = new Set(project.people.filter((p) => p.householdRole === "child").map((p) => p.id));
  let shifts = new Map<number, [number, number]>(), scene: DrawnScene | undefined, weather: Weather | undefined,
    weatherLayout: string | undefined, poses: AgentPose[] = [];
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
      poses.forEach((pose, i) => {
        const agent = frame.agents[i];
        pose.footFlow = agent && footFlowState(agent);
      });
      return new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
    },
    traffic(position: number): TrafficInstance[] {
      if (!layer.frame) return [];
      const walkers: TrafficPose[] = [];
      for (const pose of poses) {
        if (pose.offstage || atSeat(pose)) continue;
        const alpha = !pose.inside || b.summit ? 1 : 1 - Math.min(1, Math.abs(position - pose.inside.floor) * 1.6);
        if (alpha > .02) walkers.push({ ...pose, mode: "walk", child: children.has(pose.id), alpha });
      }
      const traffic = trafficInstances(walkers, architecture);
      layer.paint({ worldAgents: traffic.length }, []);
      return traffic;
    },
    dispose: layer.dispose,
  };
}
