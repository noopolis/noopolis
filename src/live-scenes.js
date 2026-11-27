import { buildingLocator, graphLocator, streetLocator } from "./live-anchors.js";
import { smooth } from "./live-frame.js";
import { liveLayer } from "./live-layer.js";
import { projectOrbit } from "./orbit-camera.js";

// Each world engine keeps its own camera and scene. These adapters say where its places are,
// which seated figures a live agent replaces, and where the weather has to stay outside.
const atSeat = (pose) => pose.seated && !pose.moving;
const avatarSize = (camera) => Math.max(18, Math.min(38, camera.scale * 1.3));
const raised = (perimeter, top) => [...perimeter, ...perimeter.map(([x, , z]) => [x, top, z])];

export function streetLive(canvas, city, project, resolve) {
  const layer = liveLayer(canvas, project),
    locate = streetLocator(city, project, resolve);
  const streetLevel = city.buildings.values().next().value?.shell.base || 0;
  let poses = [];
  return {
    set(frame) {
      layer.set(frame);
      poses = layer.poses(locate);
    },
    // An agent who left this floor must also disappear from its furnished seats.
    prepare(overlay) {
      if (!layer.frame || !overlay) return;
      const absent = floor => new Set(poses.filter(pose =>
        !atSeat(pose) || pose.inside.id !== overlay.id || pose.inside.floor !== floor).map(pose => pose.id));
      const floor = overlay.inside.index;
      overlay.hidden = absent(floor);
      for (const part of overlay.layers)
        if (part.floor !== undefined && part.floor !== floor) part.hidden = absent(part.floor);
    },
    paint(camera, overlay) {
      if (!layer.frame) return;
      const open = smooth(0.35, 0.8, overlay?.amount || 0),
        sprites = [];
      for (const pose of poses) {
        if (pose.offstage) continue;
        if (!pose.inside) {
          sprites.push({ pose, at: pose.at, alpha: 1 });
          continue;
        }
        if (open && pose.inside.id === overlay.id && pose.inside.floor === overlay.inside.index && !atSeat(pose))
          sprites.push({ pose, at: pose.at, alpha: open });
      }
      const masks = overlay && open > 0
        ? [{ points: raised(overlay.perimeter, overlay.inside.ceiling), alpha: open }] : [];
      layer.paint({ w: camera.w, h: camera.h, project: camera.project, ground: streetLevel + 0.02, masks,
        bounds: city.bounds, size: avatarSize(camera) }, sprites);
    },
    dispose: layer.dispose,
  };
}

export function buildingLive(canvas, b, project) {
  const layer = liveLayer(canvas, project);
  let shifts = new Map(),
    scene,
    poses = [];
  const locate = buildingLocator(b, project, (floor) => shifts.get(floor) || [0, 0]);
  return {
    set: layer.set,
    // Summit decks are drawn apart, so poses follow the scene that is about to be drawn.
    prepare(next) {
      if (!layer.frame) return null;
      if (scene !== next) {
        scene = next;
        shifts = new Map();
        if (b.summit)
          for (const { room, center } of scene.labels)
            if (center && !shifts.has(room.floor)) shifts.set(room.floor, [center[0] - room.x, center[2] - room.z]);
      }
      poses = layer.poses(locate);
      return new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
    },
    paint(camera, walls, position, bounds) {
      if (!layer.frame) return;
      const sprites = [];
      for (const pose of poses) {
        if (pose.offstage || atSeat(pose)) continue;
        const alpha = !pose.inside || b.summit ? 1 : 1 - Math.min(1, Math.abs(position - pose.inside.floor) * 1.6);
        sprites.push({ pose, at: pose.at, alpha });
      }
      const masks = walls.filter((wall) => wall.perimeter).map((wall) => ({
        points: raised(wall.perimeter, wall.perimeter[0][1] + (b.summit ? 2.2 : 1.9)),
        alpha: wall.outlineOpacity ?? 1,
      }));
      layer.paint({ w: camera.w, h: camera.h, project: camera.project, ground: 0.08, masks, bounds,
        outdoor: 1 - smooth(0.5, 0.95, (camera.scale * b.rw) / camera.w), size: avatarSize(camera) }, sprites);
    },
    dispose: layer.dispose,
  };
}

export function graphLive(canvas, project) {
  const layer = liveLayer(canvas, project);
  return {
    set: layer.set,
    paint(state, layout, visible, ownerId, elements) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      const poses = layer.poses(graphLocator(project, visible, ownerId));
      const away = new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
      for (const [id, el] of elements) el.classList.toggle("live-away", away.has(id));
      if (!layer.frame) return;
      const gain = layout.unit * state.zoom;
      const project3d = ([x, y, z]) => {
        const p = projectOrbit({ x, y, z }, state.yaw, state.tilt, state.orthographic);
        return { x: w / 2 + state.orbitPan.x + p.x * gain, y: h / 2 + state.orbitPan.y + p.y * gain, depth: p.z };
      };
      const sprites = poses.filter((pose) => !atSeat(pose) && !pose.offstage)
        .map((pose) => ({ pose, at: pose.at, alpha: 1 }));
      layer.paint({ w, h, project: project3d, place: ([x, , y]) => ({ x, y, depth: y }), ground: -2,
        bounds: [-184, 184, -184, 184], outdoor: 0.7,
        size: Math.max(20, Math.min(30, 24 * Math.sqrt(state.zoom))) }, sprites);
    },
    dispose: layer.dispose,
  };
}
