import { mountCity } from "./city-view.js";
import { mountBuilding } from "./building-view.js";
import { orbit } from "./orbit.js";
import { sceneBranch, sceneKind, sceneHash, skinOwner } from "./scene-kind.js";
import { rendererRegistry } from "./renderers/index.js";
import { cityLayout } from "./city-layout.js";
import { mountMetropolis } from "./metropolis-view.js";
import { metropolisLayout } from "./metropolis-layout.js";
import { mountRomanEmpire } from "./roman-empire-view.js";

function otherMemberships(pane, project, branch, selected, go) {
  const person = branch.people.find((p) => p.id === selected);
  if (!person) return;
  const localGroups = new Set([branch.id, ...branch.teams.map((g) => g.id)]);
  const groups = new Map(project.teams.map((g) => [g.id, g]));
  const seen = new Set();
  let links = pane.querySelector(".city-connections");
  for (const id of person.teamIds) {
    if (localGroups.has(id)) continue;
    let group = groups.get(id);
    const destination = sceneBranch(project, id);
    const skin = sceneKind(destination);
    if (skin === "city" || skin === "metropolis") {
      const { places } = skin === "city" ? cityLayout(destination) : metropolisLayout(destination);
      while (group && !places.has(group.id)) group = groups.get(group.parentId);
    }
    if (!group || seen.has(group.id)) continue;
    seen.add(group.id);
    if (!links) {
      links = document.createElement("div");
      links.className = "city-connections";
      links.setAttribute("aria-label", "Other places for " + person.name);
      pane.append(links);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = group.name;
    button.onclick = () => go(group.id, person.id);
    links.append(button);
  }
}

const worldRenderer = rendererRegistry.bind({
  city: mountCity, metropolis: mountMetropolis, "roman-empire": mountRomanEmpire,
  building: mountBuilding, hierarchy: orbit,
});

export function mountScene(canvas, project, u, inspect, actions) {
  const branch = sceneBranch(project, u.focus),
    renderer = worldRenderer(branch),
    skin = renderer.id,
    key = JSON.stringify([project.id, branch.id, skin]);
  if (u.focus !== project.id) u.cityTourSeen = true;
  if (u.mountedSkin && u.mountedSkin !== key)
    Object.assign(u, {
      zoom: 1,
      orbitPan: { x: 0, y: 0 },
      ...renderer.camera(branch),
      cityScope: null,
      cityAnchor: null,
      cityTarget: null,
      cityPlan: false,
      cityFloor: 0,
      cityFloorPlace: null,
      buildingFloor: null,
      buildingRoom: null,
      summitCamera: null,
      orbitPage: 0,
      orbitMembers: false,
    });
  if (u.floorEntry?.id === branch.id && (skin === "building" || skin === "summit")) {
    u.buildingFloor = u.floorEntry.index;
    if (skin === "summit") u.summitCamera = { pending: "@floor/" + u.floorEntry.index };
  }
  delete u.floorEntry;
  u.mountedSkin = key;
  const scopedActions = { ...actions, sameSkin: id => skinOwner(project, id).id === branch.id };
  if (branch !== project && actions.dropPreset)
    scopedActions.dropPreset = (id, parent, point) => actions.dropPreset(id, parent || branch.id, point);
  const graph = renderer.mount(canvas, branch, u, inspect, scopedActions);
  const pane = canvas.closest(".orbit-pane");
  pane.dataset.skin = skin;
  pane.dataset.skinOwner = branch.id;
  let select = graph.select;
  if (branch !== project) {
    const group = project.teams.find((t) => t.id === branch.id);
    const parent = project.teams.find((t) => t.id === group.parentId) || project;
    const back = document.createElement("button");
    back.className = "skin-back";
    back.type = "button";
    back.setAttribute("aria-label", "Back to " + parent.name);
    back.textContent = "‹ " + parent.name;
    pane.closest(".map-panel").querySelector(".title-line").prepend(back);
    const go = (id, person) => {
      u.focus = id;
      actions.visitScene?.(id === project.id ? null : id, sceneHash(project, id));
      inspect(person || id, false, !!person);
    };
    back.onclick = () => go(parent.id);
    select = () => {
      pane.querySelector(".city-connections")?.remove();
      graph.select?.();
      otherMemberships(pane, project, branch, u.selected, go);
    };
    select();
  }
  actions.visitScene?.(u.focus === project.id ? null : u.focus, sceneHash(project, u.focus), branch === project);
  return { ...graph, select, owner: branch.id };
}
