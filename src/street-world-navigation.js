import { cityLabels } from "./city-labels.js";
import { placeLabel } from "./scene-labels.js";
import { drawIcons, esc, icon } from "./visuals.js";
import { roomIn } from "./street-rooms.js";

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
  let options = "";
  const option = (id, name) => '<option value="' + esc(id) + '">' + esc(name) + '</option>';
  const group = (name, rows) => rows ? '<optgroup label="' + esc(name) + '">' + rows + '</optgroup>' : "";
  if (city.regions) {
    options += group("Regions and cities", [...city.regions.values()]
      .filter(d => !city.places.has(d.id)).map(d => option(d.id, d.name)).join(""));
  }
  for (const d of districts.values()) {
    const district = d.id === project.id || city.regions?.has(d.id) ? "" : option(d.id, d.name + " district");
    const sites = [...city.places.values()].filter(site => site.building.district === d.id);
    options += group(d.name, district + sites.map(site => option(site.id, site.name)).join(""));
  }
  if (city.regions) options += group("Residents", project.people.map(p => option(p.id, p.name)).join(""));
  const stations = [...(city.transit?.stations.values() || [])].filter(spot => spot.terminal);
  options += group("Public transport",stations.map(spot => option(spot.id,spot.name)).join(""));
  return { districts, parents, resolve, options };
}

export function streetToolbar(pane, options, regional, plan) {
  const toolbar = document.createElement("div"), lookup = regional ? "Find a place or resident" : "Find a place";
  toolbar.className = "city-toolbar";
  toolbar.innerHTML = (options ? '<label class="city-locator city-place-locator">' + icon("compass") +
    '<select aria-label="' + lookup + '"><option value="">' + lookup + '</option>' + options + "</select></label>" : "") +
    '<button type="button" data-city-plan aria-pressed="' + !!plan + '">' + icon("grid") + "<span>Street plan</span></button>";
  pane.append(toolbar);
  drawIcons(toolbar);
  return { toolbar, locator: toolbar.querySelector("select"), planToggle: toolbar.querySelector("[data-city-plan]") };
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
export function streetWorldLabels(layer, project, ui, city, districts) {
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
        !city.regions && !local, sites);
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
