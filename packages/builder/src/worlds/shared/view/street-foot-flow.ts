import { cityMesh } from "../three/city-mesh.ts";
import type { CityMesh } from "../three/city-mesh.ts";
import type { Point } from "../layout/scene-camera.ts";
import { viewLayerButton } from "./street-world-navigation.ts";

export type FootFlow = "waiting" | "walking";

// What decides whether a walker is moving on foot, queuing or off the street.
export interface FootAgent {
  moving?: boolean | undefined;
  stage?: string | undefined;
  at?: unknown;
  footMoving?: boolean | undefined;
  navigation?: unknown;
}

// A moving model and its flow mark share this shape.
export interface FlowItem {
  id: string;
  mode: string;
  mesh: CityMesh;
  at: Point;
  scale: number;
  turn: readonly number[];
  heading?: number | undefined;
  ink: readonly number[];
  step: number;
  alpha?: number | undefined;
  footFlow?: string | undefined;
}

export function footFlowState(agent: FootAgent): FootFlow | undefined {
  if (!agent.moving || agent.stage === "riding" || (!agent.at && agent.stage !== "waiting")) return;
  const advancing = agent.footMoving ?? (agent.navigation !== "crowded" && agent.navigation !== "blocked");
  return agent.stage === "waiting" || !advancing ? "waiting" : "walking";
}

export function walkingLayerButton(pane: HTMLElement, ui: { showWalkways?: boolean | undefined }, redraw: () => void, label: string,
  short: string = label): HTMLButtonElement {
  const button = viewLayerButton(pane, "walkway", short, ui.showWalkways);
  button.setAttribute("aria-label", label);
  button.title = "Arrows show walking direction. Rings mark pedestrians waiting for space or transport.";
  button.setAttribute("aria-description", button.title);
  button.onclick = () => {
    ui.showWalkways = !ui.showWalkways;
    button.setAttribute("aria-pressed", String(ui.showWalkways));
    redraw();
  };
  return button;
}

// Both marks sit on the walker's floor and participate in ordinary scene depth.
// Their two shared meshes can be drawn with instancing even in a large crowd.
let direction: CityMesh | undefined, waiting: CityMesh | undefined;
function mark(stopped: boolean): CityMesh {
  if (!stopped) {
    if (direction) return direction;
    const mesh = cityMesh(), point = (x: number, z: number): Point => [x, .035, z];
    for (const side of [-1, 1])
      mesh.face([point(.26, side * .19), point(.36, side * .20), point(.60, 0), point(.46, 0)], "#38856f");
    mesh.radius = .61;
    return direction = mesh;
  }
  if (waiting) return waiting;
  const mesh = cityMesh(), point = (angle: number, r: number): Point => [r * Math.cos(angle), .035, r * Math.sin(angle)];
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6;
    mesh.face([point(a, .24), point(a, .31), point(b, .31), point(b, .24)], "#b57934");
  }
  mesh.radius = .32;
  return waiting = mesh;
}

export function pedestrianFlow<T extends FlowItem>(traffic: readonly T[]): (T | FlowItem)[] {
  const result: (T | FlowItem)[] = [...traffic];
  for (const item of traffic) {
    if (item.mode !== "walk" || !item.footFlow) continue;
    result.push({ id: "@flow/" + item.id, mode: "foot-flow", mesh: mark(item.footFlow === "waiting"),
      at: item.at, scale: item.scale, turn: item.turn, heading: item.heading, ink: item.ink,
      step: 0, alpha: item.alpha });
  }
  return result;
}
