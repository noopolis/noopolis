import { buildingLayout } from "./building-layout.js";
import { buildingMesh } from "./building-mesh.js";
import { house, streetMesh } from "./city-blocks.js";
import { cityMesh } from "./city-mesh.js";
import { placeBounds } from "./city-cutaway.js";
import { cityLayout } from "./city-layout.js";
import { cityCamera, cityPainter } from "./city-painter.js";
import { cityHome, isometric } from "./orbit-camera.js";
import { sceneKind } from "./scene-kind.js";
import { summitScene } from "./summit-scene.js";

const pictures = new WeakMap();
let surface, painter;

function framedCamera(scene, pose, w, h) {
  const camera = () => cityCamera(scene.bounds, scene.height, pose, w, h, false, scene.center, scene.points);
  const first = camera();
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const face of scene.mesh.faces) for (const point of face.points) {
    const { x, y } = first.project(point);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right <= left || bottom <= top) return first;
  const fit = Math.min(w * .92 / (right - left), h * .89 / (bottom - top));
  pose.zoom *= fit;
  pose.orbitPan = { x: (w - left - right) * fit / 2, y: (h - top - bottom) * fit / 2 };
  return camera();
}

export function libraryDesign(item) {
  if (item.societyPreset) return item.societyPreset;
  if (!item.teams) return (item.definition || item.cached)?.society;
  const root = item.teams.find(t => t.id === item.root);
  return {
    ...item.projectSettings, id: item.id, name: item.name,
    projectType: root.groupType === "Organization" || item.marketplaceSlug ? "organization" : "team",
    rootGroupId: root.id, teams: item.teams, people: item.people, relations: item.relations,
    sceneRenderer: root.sceneRenderer || item.projectSettings?.sceneRenderer,
    cityLandscape: root.cityLandscape || item.projectSettings?.cityLandscape,
  };
}

export function coverKind(project, category) {
  if (category === "families") return "house";
  if (category === "teams") return "chart";
  if (project && sceneKind(project) === "summit") return "summit";
  if (project?.sceneRenderer === "city" || project?.sceneRenderer === "building") return project.sceneRenderer;
  return category === "organizations" ? "building" : "city";
}

// Snapshot the same geometry used by World. Every card shares one drawing context.
export function sceneThumbnail(project, kind) {
  const key = project.teams;
  const prior = pictures.get(key);
  if (prior?.kind === kind) return prior.url;
  let scene;
  const town = kind === "city" || kind === "house";
  const pose = { ...(town ? cityHome : isometric), zoom: 1.04, orbitPan: { x: 0, y: 0 } };
  if (town) {
    const city = cityLayout(project);
    const home = kind === "house" && city.places.get(project.rootGroupId);
    const mesh = home ? cityMesh() : streetMesh(city);
    if (home) {
      mesh.box(home.x, 0, home.z, 5.2, .31, 6.5, "#afbe91");
      house(mesh, home);
    }
    scene = { mesh, bounds: home ? placeBounds(home) : city.bounds, height: home ? home.shell.height : 5.1 };
  } else {
    const building = buildingLayout(project);
    scene = kind === "summit" ? summitScene(building, pose.yaw, false, false)
      : buildingMesh(building, building.floors.length - 1, pose.yaw);
  }
  if (!surface) {
    surface = document.createElement("canvas");
    surface.width = 720;
    surface.height = 330;
  }
  if (painter) painter.replace(scene.mesh);
  else painter = cityPainter(surface, scene.mesh);
  const camera = framedCamera(scene, pose, surface.width, surface.height);
  painter.draw(camera, 1);
  const url = surface.toDataURL("image/webp", .88);
  pictures.set(key, { kind, url });
  return url;
}
