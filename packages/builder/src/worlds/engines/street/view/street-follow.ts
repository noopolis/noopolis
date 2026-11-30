// @ts-nocheck
import { vehiclePlace } from "../layout/street-place-index.ts";
import { vehicleNames } from "../layout/vehicle-inspection.ts";
import { drawIcons, iconMarkup as icon } from "../../../../ui/index.ts";

// The camera consumes the same interpolated pose as the model, including on a vehicle or stairs.
export function streetFollow(pane, finderButton, project, ui, live, { begin, start, cancel, signal, dressing }) {
  const names = vehicleNames(project, null, dressing);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "street-follow";
  button.innerHTML = icon("target") + "<span></span>";
  button.hidden = true;
  finderButton.after(button);
  drawIcons(button);
  const label = button.querySelector("span");
  let selected, active = false, waiting = false, framed = false;

  function describe() {
    button.hidden = !selected;
    if (!selected) return;
    const action = active ? "Stop following " : "Follow ";
    button.setAttribute("aria-label", action + selected.name);
    button.setAttribute("aria-pressed", String(active));
    button.title = action + selected.name + (waiting ? " · Waiting for location" : "");
    label.textContent = active ? (waiting ? "Waiting for " : "Following ") + selected.name : action + selected.name;
  }
  function stop() {
    if (!active) return;
    active = waiting = framed = false;
    cancel();
    delete pane.dataset.following;
    describe();
  }
  function select(entry) {
    if (entry?.type !== "agent" && entry?.type !== "vehicle") entry = undefined;
    if (entry?.id === selected?.id && entry?.type === selected?.type) return;
    stop();
    selected = entry;
    describe();
  }
  function sync() {
    if (!active) return false;
    const pose = live.trackingPose(selected);
    const absent = !pose?.at || !!pose.offstage;
    if (waiting !== absent) { waiting = absent; describe(); }
    if (absent) return false;
    const scale = pose.scale ?? pose.interiorScale ?? 1;
    const [x, y, z] = pose.at, anchor = [x, y + .55 * scale, z];
    const inside = pose.inside;
    const changed = ui.cityTarget !== (inside?.id ?? null) || (inside && ui.cityFloor !== inside.floor) ||
      !ui.cityAnchor?.every((v, i) => v === anchor[i]);
    if (changed) {
      ui.cityAnchor = anchor;
      ui.cityTarget = inside?.id ?? null;
      if (inside) { ui.cityFloorPlace = inside.id; ui.cityFloor = inside.floor; }
    }
    if (!framed) {
      framed = true;
      start({ at: pose.at, anchor, span: 5.6 * scale });
    }
    return changed;
  }
  function follow(entry) {
    if (entry) select(entry);
    if (!selected || active) return;
    active = true;
    pane.dataset.following = selected.vehicleId || selected.id;
    describe();
    begin();
    sync();
  }
  button.addEventListener("click", () => active ? stop() : follow(), { signal });
  pane.addEventListener("keydown", e => {
    if (active && e.key === "Escape" && !e.target.closest("dialog")) {
      e.preventDefault(); e.stopPropagation(); stop(); button.focus({ preventScroll: true });
    }
  }, { signal });
  signal.addEventListener("abort", () => { button.remove(); delete pane.dataset.following; }, { once: true });
  function pick(actor, inspect, show) {
    if (!actor) return false;
    if (actor.service || actor.driver) {
      if (actor.service) show();
      else inspect(actor.driver);
      select(vehiclePlace(actor, names));
    } else {
      const person = project.people.find(p => p.id === actor.body?.id);
      if (!person) return false;
      inspect(person.id);
      select({ id: person.id, name: person.name, type: "agent" });
    }
    return true;
  }
  return { select, sync, stop, follow, pick, get active() { return active; } };
}
