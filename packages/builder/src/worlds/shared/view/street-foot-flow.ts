// @ts-nocheck
import { cityMesh } from "../three/city-mesh.ts";
import { viewLayerButton } from "./street-world-navigation.ts";

export function footFlowState(agent) {
  if (!agent.moving || agent.stage === "riding" || (!agent.at && agent.stage !== "waiting")) return;
  const advancing = agent.footMoving ?? (agent.navigation !== "crowded" && agent.navigation !== "blocked");
  return agent.stage === "waiting" || !advancing ? "waiting" : "walking";
}

export function walkingLayerButton(pane, ui, redraw, label, short = label) {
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
let direction, waiting;
function mark(stopped) {
  if (!stopped) {
    if (direction) return direction;
    const mesh = cityMesh(), point = (x, z) => [x, .035, z];
    for (const side of [-1, 1])
      mesh.face([point(.26, side * .19), point(.36, side * .20), point(.60, 0), point(.46, 0)], "#38856f");
    mesh.radius = .61;
    return direction = mesh;
  }
  if (waiting) return waiting;
  const mesh = cityMesh(), point = (angle, r) => [r * Math.cos(angle), .035, r * Math.sin(angle)];
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6;
    mesh.face([point(a, .24), point(a, .31), point(b, .31), point(b, .24)], "#b57934");
  }
  mesh.radius = .32;
  return waiting = mesh;
}

export function pedestrianFlow(traffic) {
  const result = [...traffic];
  for (const item of traffic) {
    if (item.mode !== "walk" || !item.footFlow) continue;
    result.push({ id: "@flow/" + item.id, mode: "foot-flow", mesh: mark(item.footFlow === "waiting"),
      at: item.at, scale: item.scale, turn: item.turn, heading: item.heading, ink: item.ink,
      step: 0, alpha: item.alpha });
  }
  return result;
}
