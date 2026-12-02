import type { Society } from "@noopolis/model";
import type { WorldDressing } from "../../../contract/world-engine.ts";
import { iconNode } from "../../../shared/view/icon-node.ts";
import { vehiclePlace, type TrackedVehicle } from "../layout/street-place-index.ts";
import type { StreetActor } from "../three/street-vehicle-picking.ts";
import { drawIcons } from "../../../../ui/index.ts";
import { streetVehicleNames } from "./street-names.ts";
import type { ActorPose, FollowEntry, FrameTarget, StreetUi } from "./street-view-types.ts";

// Where the live layer says the followed body is.
export interface TrackingSource { trackingPose(entry: FollowEntry): ActorPose | undefined }

// What the follow button asks of the view that owns the camera.
export interface FollowSteps {
  begin(): void;
  start(mark: FrameTarget): void;
  cancel(): void;
  signal: AbortSignal;
  dressing: WorldDressing;
}
export interface StreetFollow {
  select(entry: FollowEntry | null | undefined): void;
  sync(): boolean;
  stop(): void;
  follow(entry?: FollowEntry): void;
  pick(actor: StreetActor | null, inspect: (id: string) => void, show: () => void): boolean;
  readonly active: boolean;
}

// A moving body with a service or a driver is a vehicle; the rest are people on foot.
const isVehicle = (actor: StreetActor): actor is StreetActor & TrackedVehicle => !!(actor.service || actor.driver);

// The camera consumes the same interpolated pose as the model, including on a vehicle or stairs.
export function streetFollow(pane: HTMLElement, finderButton: HTMLElement, project: Society, ui: StreetUi, live: TrackingSource,
  { begin, start, cancel, signal, dressing }: FollowSteps): StreetFollow {
  const names = streetVehicleNames(project, dressing);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "street-follow";
  const label = document.createElement("span");
  button.append(iconNode("target"), label);
  button.hidden = true;
  finderButton.after(button);
  drawIcons(button);
  let selected: FollowEntry | undefined, active = false, waiting = false, framed = false;

  function describe(): void {
    button.hidden = !selected;
    window.dispatchEvent(new CustomEvent("noopolis:follow-state", { detail: { id: active ? selected?.id ?? null : null } }));
    if (!selected) return;
    const action = active ? "Stop following " : "Follow ";
    button.setAttribute("aria-label", action + selected.name);
    button.setAttribute("aria-pressed", String(active));
    button.title = action + selected.name + (waiting ? " · Waiting for location" : "");
    label.textContent = active ? (waiting ? "Waiting for " : "Following ") + selected.name : action + selected.name;
  }
  function stop(): void {
    if (!active) return;
    active = waiting = framed = false;
    cancel();
    delete pane.dataset["following"];
    describe();
  }
  function select(next: FollowEntry | null | undefined): void {
    const entry = next?.type === "agent" || next?.type === "vehicle" ? next : undefined;
    if (entry?.id === selected?.id && entry?.type === selected?.type) return;
    stop();
    selected = entry;
    describe();
  }
  function sync(): boolean {
    if (!active || !selected) return false;
    const pose = live.trackingPose(selected);
    const absent = !pose?.at || !!pose.offstage;
    if (waiting !== absent) { waiting = absent; describe(); }
    if (absent) return false;
    const scale = pose.scale ?? pose.interiorScale ?? 1;
    const [x = 0, y = 0, z = 0] = pose.at ?? [], anchor = [x, y + .55 * scale, z];
    const inside = pose.inside;
    const changed = ui.cityTarget !== (inside?.id ?? null) ||
      (!!inside && (ui.cityFloorPlace !== inside.id || ui.cityFloor !== inside.floor)) ||
      !ui.cityAnchor?.every((v, i) => v === anchor[i]);
    if (changed) {
      ui.cityAnchor = anchor;
      ui.cityTarget = inside?.id ?? null;
      if (inside) { ui.cityFloorPlace = inside.id; ui.cityFloor = inside.floor; }
    }
    if (!framed) {
      framed = true;
      start({ at: pose.at ?? anchor, anchor, span: 5.6 * scale });
    }
    return changed;
  }
  function follow(entry?: FollowEntry): void {
    if (entry) select(entry);
    if (!selected || active) return;
    active = true;
    pane.dataset["following"] = selected.vehicleId || selected.id;
    describe();
    begin();
    sync();
  }
  button.addEventListener("click", () => active ? stop() : follow(), { signal });
  window.addEventListener("noopolis:follow-agent", (event) => {
    const detail = (event as CustomEvent<{ id?: string | null; name?: string }>).detail;
    if (!detail?.id) {
      if (active) stop();
      return;
    }
    if (active && selected?.id === detail.id) stop();
    else follow({ id: detail.id, name: detail.name || detail.id, type: "agent" });
  }, { signal });
  pane.addEventListener("keydown", e => {
    if (active && e.key === "Escape" && !(e.target instanceof Element && e.target.closest("dialog"))) {
      e.preventDefault(); e.stopPropagation(); stop(); button.focus({ preventScroll: true });
    }
  }, { signal });
  signal.addEventListener("abort", () => { button.remove(); delete pane.dataset["following"]; }, { once: true });
  function pick(actor: StreetActor | null, inspect: (id: string) => void, show: () => void): boolean {
    if (!actor) return false;
    if (isVehicle(actor)) {
      if (actor.service) show();
      else inspect(String(actor.driver));
      select(vehiclePlace(actor, names));
    } else {
      const body = actor.body;
      const bodyId = typeof body === "object" && body !== null && "id" in body ? body.id : undefined;
      const person = project.people.find(p => p.id === bodyId);
      if (!person) return false;
      inspect(person.id);
      select({ id: person.id, name: person.name, type: "agent" });
    }
    return true;
  }
  return { select, sync, stop, follow, pick, get active() { return active; } };
}
