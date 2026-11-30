// @ts-nocheck
import { cityLabels, citySymbols } from "./city-labels.ts";
import { placeLabel } from "./scene-labels.ts";
import { drawIcons, esc, iconMarkup as icon } from "../../../ui/index.ts";
import { roomIn } from "./street-rooms.ts";

function districtBounds(city, id) {
  const blocks = city.blocks.filter(block => block.district === id && block.sites.length);
  return blocks.length ? [
    Math.min(...blocks.map(b => b.x - b.width / 2 - 1)), Math.max(...blocks.map(b => b.x + b.width / 2 + 1)),
    Math.min(...blocks.map(b => b.z - b.depth / 2 - 1)), Math.max(...blocks.map(b => b.z + b.depth / 2 + 1)),
  ] : city.bounds;
}

export function streetNavigation(city, project) {
  const groups = new Map(project.teams.map(t => [t.id, t]));
  const districts = new Map([...city.districts].map(([id, d]) => [
    id, { ...d, parent: d.parent || project.id, bounds: d.bounds && (city.regions || !city.blocks.length) ? d.bounds : districtBounds(city, id) },
  ]));
  const parents = id => {
    const path = [];
    for (let d = districts.get(id); d && d.id !== project.id; d = districts.get(d.parent)) path.unshift(d);
    return path;
  };
  function resolve(id, key) {
    let group = groups.get(id);
    while (group && !city.places.has(group.id) && !districts.has(group.id)) group = groups.get(group.parentId);
    const site = city.places.get(group?.id || id), district = districts.get(site?.building.district || group?.id || id);
    const room = id !== site?.id && roomIn(site?.building, id, key);
    return { site, district: district?.id !== project.id ? district : null, room };
  }
  return { districts, parents, resolve };
}

// The world toolbox: a search bar, the tools for what you are looking at, then the
// changes an author can make to the running world (Intervene), grouped by what they touch.
// Ways of showing the world (street plan, walkways) sit with the camera at the bottom.
export function streetToolbar(pane, plan, ui = {}) {
  const bar = document.createElement("div");
  bar.className = "city-toolbar";
  const open = ui.cityTab === "act";
  bar.innerHTML = '<div class="city-toolbar-panel" data-city-panel="explore">' +
    '<button type="button" class="city-place-locator city-search" aria-label="Find a place" title="Find a place, person or vehicle">' +
    icon("search") + '<span>Search places and people</span></button></div>' +
    '<section class="city-intervene"><button type="button" class="city-intervene-toggle" aria-label="Intervene" aria-expanded="' + open +
    '" aria-controls="city-panel-act">' + icon("edit") + "<span>Intervene</span>" + icon("down") + "</button>" +
    '<div class="city-toolbar-panel" id="city-panel-act" data-city-panel="act"' + (open ? "" : " hidden") + "></div></section>";
  const toolbar = bar.querySelector('[data-city-panel="explore"]'), act = bar.querySelector('[data-city-panel="act"]');
  bar.querySelector(".city-intervene-toggle").addEventListener("click", event => {
    act.hidden = !act.hidden;
    ui.cityTab = act.hidden ? "explore" : "act";
    event.currentTarget.setAttribute("aria-expanded", String(!act.hidden));
  });
  (pane.querySelector(".world-hud") || pane).append(bar);
  const planToggle = viewLayerButton(pane, "grid", "Street plan", plan);
  planToggle.dataset.cityPlan = "";
  drawIcons(bar);
  return { toolbar, actions: act, finderButton: toolbar.querySelector(".city-place-locator"), planToggle };
}

// A toggle in the view controls beside Pan and Orbit: it changes what the render shows.
export function viewLayerButton(pane, symbol, label, pressed) {
  const layers = pane.querySelector(".view-layers") || pane;
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-pressed", String(!!pressed));
  button.setAttribute("aria-label", label);
  button.title = label;
  button.innerHTML = icon(symbol) + "<span></span>";
  button.lastChild.textContent = label;
  layers.append(button);
  drawIcons(button);
  return button;
}

export function townAt(regions, camera) {
  let nearest, distance = Infinity;
  for (const region of regions.values()) {
    if (region.type === "province") continue;
    const span = (region.bounds[1] - region.bounds[0]) * camera.scale;
    if (span < Math.min(185, camera.w * .32)) continue;
    const p = camera.project(region.anchor);
    const d = Math.hypot(p.x - camera.w / 2, p.y - camera.h / 2);
    if (d < distance && d < Math.hypot(camera.w, camera.h) * .55 + span * .55) {
      nearest = region;
      distance = d;
    }
  }
  return nearest;
}

// Only labels change with distance. The streets, rooftops and landmarks always occupy the same mesh.
export function streetWorldLabels(layer, project, ui, city, districts, agentPose) {
  const cityLayer = document.createElement("div"), mapLayer = document.createElement("div");
  for (const el of [cityLayer, mapLayer]) el.className = "orbit-nodes";
  layer.replaceChildren(cityLayer, mapLayer);
  const labels = Array.from(city.regions?.values() || []).map(region => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "roman-place roman-" + region.type;
    el.dataset.orbitId = region.id;
    el.textContent = region.name;
    mapLayer.append(el);
    return { region, el };
  });
  let previous, position;
  return (camera, inside, district, away, reserved) => {
    const local = city.regions ? townAt(city.regions, camera) : district;
    const key = local?.id || "";
    if (previous !== key) {
      previous = key;
      const sites = [...city.buildings.values()].filter(b => !local || (city.regions ? b.cityId === key : b.district === key));
      position = cityLabels(cityLayer, project, ui, { places: city.buildings, districts, footprints: city.districtFootprints },
        !city.regions && !local, sites, agentPose);
    }
    cityLayer.hidden = !!city.regions && !local && !inside;
    const occupied = cityLayer.hidden ? [...(reserved || [])] : position(camera, camera.w, camera.h, inside, away, reserved);
    for (const { region, el } of labels) {
      const p = camera.project(region.anchor);
      el.hidden = !!inside || local?.id === region.id || p.x < 0 || p.x > camera.w || p.y < 0 || p.y > camera.h;
      if (!el.hidden) {
        el.setAttribute("aria-pressed", String(region.id === ui.selected));
        placeLabel(el, p, camera, occupied, { anchor: 1 });
      }
    }
    return occupied;
  };
}

export function bindStreetDrop(space, project, city, actions, classic, context, signal) {
  const buildings = city.buildings, districtViews = city.districts;
  space.addEventListener("dragover", event => {
    if (actions.drop && event.dataTransfer.types.includes("application/x-noopolis")) event.preventDefault();
  }, { signal });
  space.addEventListener("drop", event => {
    const payload = event.dataTransfer.getData("application/x-noopolis");
    if (!actions.drop || !payload) return;
    event.preventDefault();
    const { hit, target, site, district } = context(event);
    const ground = target?.use === "apartments" && hit === target.id ? site : buildings.get(hit)?.unitSites[0];
    const area = hit?.startsWith("@region/") ? hit.slice(8) : hit;
    const parent = site?.id || (classic ? ground?.district : ground?.id) || (districtViews.has(area) && area)
      || district?.id || project.rootGroupId || project.id;
    const group = ground?.id || (project.teams.some(t => t.id === hit) && hit) || parent;
    const entity = project.people.some(p => p.id === hit) ? hit : group;
    if (payload.startsWith("preset:")) actions.dropPreset(payload.slice(7), parent === project.id ? null : parent);
    else if (payload.startsWith("asset:")) actions.dropAsset(payload.slice(6), entity);
    else if (payload.startsWith("skin:")) actions.dropSkin(payload.slice(5), group);
    else actions.drop(payload, entity);
  }, { signal });
}

export function renderMembershipLinks(travel, destinations, person, pane) {
  travel.remove();
  if (!destinations.length) return;
  travel.className = "city-connections";
  travel.setAttribute("aria-label", "Other places for " + person.name);
  travel.innerHTML = destinations.map(p =>
    '<button type="button" data-city-go="' + esc(p.id) +
    '" data-city-person="' + esc(person.id) + '">' + icon(citySymbols[p.kind]) +
    "<span>" + esc(p.name) + "</span>" + icon("right") + "</button>").join("");
  pane.append(travel);
  drawIcons(travel);
}
