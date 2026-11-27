import { buildingLayout } from "./building-layout.js";
import { buildingMesh } from "./building-mesh.js";
import { house, streetMesh } from "./city-blocks.js";
import { cityMesh } from "./city-mesh.js";
import { placeBounds } from "./city-cutaway.js";
import { cityLayout } from "./city-layout.js";
import { cityCamera, cityPainter } from "./city-painter.js";
import { cityHome } from "./orbit-camera.js";
import { orbitLayout } from "./orbit-layout.js";
import { drawOrbitScene } from "./orbit-paint.js";
import { orbitScope } from "./orbit-scope.js";
import { rendererRegistry } from "./renderers/index.js";
import { neutralFace } from "./robot-avatars.js";
import { sceneKind } from "./scene-kind.js";
import { summitScene } from "./summit-scene.js";
import { metropolisScene, neighborhoodScene } from "./street-models.js";
import { romanEmpireScene } from "./roman-empire-scene.js";

const pictures = new WeakMap();
let surface, painter;

function thumbnailCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 330;
  return canvas;
}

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
    cityArchitecture: root.cityArchitecture || item.projectSettings?.cityArchitecture,
  };
}

export function coverKind(project, category) {
  if (category === "families") return "house";
  if (category === "teams") return "chart";
  const skin = project && sceneKind(project);
  if (skin && skin !== "hierarchy") return skin;
  return category === "organizations" ? "building" : "city";
}

function hierarchyThumbnail(project, skin) {
  const canvas = thumbnailCanvas();
  const ctx = canvas.getContext("2d");
  const scale = 1.5, w = canvas.width / scale, h = canvas.height / scale;
  ctx.scale(scale, scale);
  const scene = orbitScope(project);
  const pose = { ...skin.camera(project), zoom: 1, orbitPan: { x: 0, y: 0 } };
  const layout = orbitLayout(scene, w, h, 0, pose);
  const boxes = drawOrbitScene(ctx, pose, scene, layout, w, h).map(n => n.body);
  if (boxes.length) {
    const left = Math.min(...boxes.map(b => b.x)), right = Math.max(...boxes.map(b => b.x + b.w));
    const top = Math.min(...boxes.map(b => b.y)), bottom = Math.max(...boxes.map(b => b.y + b.h));
    pose.orbitPan = { x: (w - left - right) / 2, y: (h - top - bottom) / 2 };
  }
  ctx.clearRect(0, 0, w, h);
  for (const { id, type, body } of drawOrbitScene(ctx, pose, scene, layout, w, h)) {
    if (type !== "person") continue;
    const { x, y, w, h } = body;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, w * .28);
    ctx.fillStyle = "#313c3b";
    ctx.fill();
    ctx.clip();
    ctx.drawImage(neutralFace(id, 144), x, y, w, h);
    ctx.restore();
  }
  return canvas;
}

function worldThumbnail(project, kind, skin) {
  let scene;
  const town = skin?.id === "city" || kind === "house";
  const pose = { ...(skin ? skin.camera(project) : cityHome), zoom: 1.04, orbitPan: { x: 0, y: 0 } };
  if (kind === "metropolis") scene = metropolisScene(project);
  else if (kind === "roman-empire") scene = romanEmpireScene(project);
  else if (town) {
    const city = kind === "house" ? cityLayout(project) : neighborhoodScene(project);
    const home = kind === "house" && city.places.get(project.rootGroupId);
    const mesh = home ? cityMesh() : city.mesh || streetMesh(city);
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
  surface ??= thumbnailCanvas();
  if (painter) painter.replace(scene.mesh);
  else painter = cityPainter(surface, scene.mesh);
  const camera = framedCamera(scene, pose, surface.width, surface.height);
  painter.draw(camera, 1);
  return surface;
}

// The cards and expanded previews reuse snapshots of the World drawing engines.
export function sceneThumbnail(project, kind) {
  let views = pictures.get(project.teams);
  if (!views) {
    views = new Map();
    pictures.set(project.teams, views);
  }
  const key = kind + "/" + (project.cityArchitecture || "");
  if (!views.has(key)) {
    const skin = rendererRegistry.get(kind);
    const canvas = skin?.engine === "hierarchy" ? hierarchyThumbnail(project, skin) : worldThumbnail(project, kind, skin);
    views.set(key, canvas.toDataURL("image/webp", .88));
  }
  return views.get(key);
}
