// Draws an OrbitFrame with three.js: the screen strokes first (grid, links, relations, shadows),
// then the landmark models in the orbit camera with a depth buffer. People are DOM portraits and
// draw nothing here.
import { Group, Scene } from "three";
import { OrbitCamera } from "../../../shared/three/orbit-camera.ts";
import { ScreenStrokes } from "../../../shared/three/strokes.ts";
import { createSurface, rgba, type GpuMemory } from "../../../shared/three/surface.ts";
import { LandmarkMeshes } from "./landmark-mesh.ts";
import type { OrbitFrame, OrbitPose } from "./orbit-frame.ts";
import { noteFrame } from "../../../shared/three/quality.ts";

export interface OrbitRenderer {
  paint(frame: OrbitFrame, pose: OrbitPose, width: number, height: number, ratio?: number): void;
  // GPU geometries and textures the renderer still holds; zero after dispose. Null without WebGL.
  memory(): GpuMemory | null;
  dispose(): void;
}

const SHADOW = rgba("#08101455"), RING = rgba("#c3d89fbd");

export function orbitRenderer(canvas: HTMLCanvasElement): OrbitRenderer {
  const surface = createSurface(canvas);
  const world = new Scene(), camera = new OrbitCamera(), strokes = new ScreenStrokes(), meshes = new LandmarkMeshes();
  const placed = new Map<string, { key: string; object: Group }>();
  const colors = new Map<string, ReturnType<typeof rgba>>();
  const ink = (hex: string): ReturnType<typeof rgba> => {
    let color = colors.get(hex);
    if (!color) colors.set(hex, (color = rgba(hex)));
    return color;
  };
  return {
    paint(frame, pose, width, height, ratio) {
      if (!surface?.resize(width, height, ratio)) return;
      noteFrame();
      camera.set(pose, { width, height, scale: frame.scale, pan: pose.orbitPan });
      strokes.begin(width, height);
      for (const { a, b, color, width: line, dash } of frame.lines) strokes.line(a, b, line, ink(color), dash);
      for (const s of frame.shadows) {
        strokes.ellipse(s, s.rx, s.ry, SHADOW);
        if (s.ring) strokes.ring(s, s.rx, s.ry, 1.5, RING);
      }
      strokes.end();
      const seen = new Set<string>();
      for (const n of frame.drawn) {
        if (n.type === "person") continue;
        const color = "color" in n.entry.node ? n.entry.node.color : undefined, key = n.type + "/" + String(color);
        let slot = placed.get(n.id);
        if (slot?.key !== key) {
          if (slot) world.remove(slot.object);
          slot = { key, object: meshes.create(n.type, color) };
          placed.set(n.id, slot);
          world.add(slot.object);
        }
        slot.object.position.set(n.at.x, 0, n.at.z);
        slot.object.scale.setScalar(n.size);
        seen.add(n.id);
      }
      // Shared geometry stays cached, so a group that leaves the frame just leaves the scene.
      for (const [id, slot] of placed)
        if (!seen.has(id)) {
          world.remove(slot.object);
          placed.delete(id);
        }
      const { renderer } = surface;
      renderer.clear();
      renderer.render(strokes.scene, strokes.camera);
      renderer.render(world, camera);
    },
    memory: () => surface?.memory() ?? null,
    dispose() {
      meshes.dispose();
      surface?.dispose(strokes.scene, world);
      placed.clear();
    },
  };
}
