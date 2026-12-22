import type { Society } from "@noopolis/model";
import type { WorldDressing } from "../../../core/index.ts";
import { iconNode } from "../../../shared/view/index.ts";
import { vehiclePlace, type TrackedVehicle } from "../layout/street-place-index.ts";
import type { StreetActor } from "../three/street-vehicle-picking.ts";
import { streetVehicleNames } from "./street-names.ts";
import type { ActorPose, FollowEntry, FrameTarget, StreetUi } from "./street-view-types.ts";

// Where the live layer says the followed body is.
export interface TrackingSource { trackingPose(entry: FollowEntry): ActorPose | undefined }

// What the follow control asks of the view that owns the camera.
export interface FollowSteps {
  begin(): void;
  start(mark: FrameTarget): void;
  cancel(): void;
  draw?: () => void;
  inspect?: (id: string) => void;
  signal: AbortSignal;
  dressing: WorldDressing;
}
export interface StreetFollow {
  select(entry: FollowEntry | null | undefined): void;
  sync(): boolean;
  stop(): void;
  dismissInterior(): void;
  follow(entry?: FollowEntry): void;
  pick(actor: StreetActor | null, inspect: (id: string) => void, show: () => void): boolean;
  position(): readonly number[] | undefined;
  agentPoint(): readonly [number, number, number] | undefined;
  /** The body followed now, and the building and floor it is in. */
  entry(): FollowEntry | undefined;
  selection(): FollowEntry | undefined;
  place(): { id: string; floor: number } | undefined;
  readonly active: boolean;
}

// A moving body with a service or a driver is a vehicle; the rest are people on foot.
const isVehicle = (actor: StreetActor): actor is StreetActor & TrackedVehicle => !!(actor.service || actor.driver);

// The camera consumes the same interpolated pose as the model, including on a vehicle or stairs.
export function streetFollow(pane: HTMLElement, finderButton: HTMLElement, project: Society, ui: StreetUi, live: TrackingSource,
  { begin, start, cancel, draw, inspect, signal, dressing }: FollowSteps): StreetFollow {
  const names = streetVehicleNames(project, dressing);
  const root = document.createElement("div");
  root.className = "street-follow";
  root.hidden = true;
  const mainButton = document.createElement("button");
  mainButton.type = "button";
  mainButton.className = "street-follow-main";
  const dot = document.createElement("span");
  dot.className = "street-follow-dot";
  dot.setAttribute("aria-hidden", "true");
  dot.hidden = true;
  const targetIcon = iconNode("target");
  const label = document.createElement("span");
  label.className = "street-follow-label";
  mainButton.append(dot, targetIcon, label);
  const stopButton = document.createElement("button");
  stopButton.type = "button";
  stopButton.className = "street-follow-stop";
  stopButton.append(iconNode("x"));
  stopButton.hidden = true;
  // A person with inner parts: one click goes inside their head (the sidebar's inner view, the app's "inside" action).
  const insideButton = document.createElement("button");
  insideButton.type = "button";
  insideButton.className = "street-follow-main street-follow-inside";
  insideButton.dataset["action"] = "inside";
  insideButton.hidden = true;
  const insideLabel = document.createElement("span");
  insideButton.append(iconNode("people"), insideLabel);
  root.append(mainButton, stopButton, insideButton);
  const card = typeof pane.querySelector === "function" ? pane.querySelector(".world-hud > .world-card") : null;
  if (card) card.after(root);
  else finderButton.after(root);
  const hintButton = document.createElement("button");
  hintButton.type = "button";
  hintButton.className = "street-follow-hint";
  hintButton.dataset["followInterior"] = "";
  hintButton.hidden = true;
  root.after(hintButton);
  let selected: FollowEntry | undefined, followed: FollowEntry | undefined;
  let active = false, waiting = false, framed = false;
  let lastAt: readonly number[] | undefined;
  let lastAgentPoint: readonly [number, number, number] | undefined;
  let insidePlace: { id: string; floor: number } | undefined;
  let autoTarget: string | null = null;
  let dismissedTarget: string | null = null;

  // A person's name as the design gives it: whoever asks to follow may hand over only their id.
  function nameOf(entry: FollowEntry): string {
    return entry.type === "agent" ? project.people.find((person) => person.id === entry.id)?.name ?? entry.name : entry.name;
  }
  function syncHint(): void {
    const show = active && !!followed && !!insidePlace && ui.cityTarget !== insidePlace.id;
    hintButton.hidden = !show;
    if (!show || !followed) return;
    const text = nameOf(followed) + " is inside: show interior";
    hintButton.textContent = text;
    hintButton.setAttribute("aria-label", text);
    hintButton.title = text;
  }

  function describe(): void {
    const entry = active ? followed : selected;
    root.hidden = !entry;
    root.dataset["active"] = active ? "true" : "false";
    root.dataset["kind"] = entry?.type ?? "";
    window.dispatchEvent(new CustomEvent("noopolis:follow-state", { detail: { id: active ? followed?.id ?? null : null } }));
    if (!entry) { syncHint(); return; }
    const name = nameOf(entry);
    const minded = entry.type === "agent" && !!project.people.find((person) => person.id === entry.id)?.mind?.parts?.length;
    insideButton.hidden = !minded;
    if (minded) {
      insideButton.dataset["id"] = "enter:" + entry.id;
      insideLabel.textContent = "Inside " + name + "'s head";
      insideButton.setAttribute("aria-label", "Go inside " + name + "'s head");
      insideButton.title = "Watch " + name + "'s inner parts talk";
    }
    dot.hidden = !active;
    targetIcon.setAttribute("display", active ? "none" : "inline");
    stopButton.hidden = !active;
    if (active) {
      const text = (waiting ? "Waiting for " : "Following ") + name;
      label.textContent = text;
      mainButton.setAttribute("aria-label", text);
      mainButton.setAttribute("aria-pressed", "true");
      mainButton.title = entry.type === "agent"
        ? "Show " + name + " in Inspector" + (waiting ? " · Waiting for location" : "")
        : text + (waiting ? " · Waiting for location" : "");
      stopButton.setAttribute("aria-label", "Stop following " + name);
      stopButton.title = "Stop following " + name;
    } else {
      const text = "Follow " + name;
      label.textContent = text;
      mainButton.setAttribute("aria-label", text);
      mainButton.setAttribute("aria-pressed", "false");
      mainButton.title = text;
    }
    syncHint();
  }
  function stop(): void {
    if (!active) return;
    const shouldClose = !!autoTarget && ui.cityTarget === autoTarget;
    active = waiting = framed = false;
    followed = undefined;
    lastAt = undefined;
    lastAgentPoint = undefined;
    insidePlace = undefined;
    autoTarget = null;
    dismissedTarget = null;
    if (shouldClose) ui.cityTarget = null;
    cancel();
    delete pane.dataset["following"];
    delete pane.dataset["followAt"];
    describe();
    if (shouldClose) draw?.();
  }
  function dismissInterior(): void {
    if (!active) return;
    dismissedTarget = insidePlace?.id ?? null;
    autoTarget = null;
  }
  function select(next: FollowEntry | null | undefined): void {
    const entry = next?.type === "agent" || next?.type === "vehicle" ? next : undefined;
    if (entry?.id === selected?.id && entry?.type === selected?.type) return;
    selected = entry;
    describe();
  }
  function sync(): boolean {
    if (!active || !followed) { syncHint(); return false; }
    const pose = live.trackingPose(followed);
    const absent = !pose?.at || !!pose.offstage;
    if (waiting !== absent) { waiting = absent; describe(); }
    if (absent) {
      lastAt = undefined;
      lastAgentPoint = undefined;
      insidePlace = undefined;
      const shouldClose = !!autoTarget && ui.cityTarget === autoTarget;
      if (shouldClose) {
        ui.cityTarget = null;
        autoTarget = null;
      }
      syncHint();
      return shouldClose;
    }
    const scale = pose.scale ?? pose.interiorScale ?? 1;
    const [x = 0, y = 0, z = 0] = pose.at ?? [], anchor: [number, number, number] = [x, y + .55 * scale, z];
    lastAt = pose.at ?? anchor;
    lastAgentPoint = anchor;
    const where = anchor.map(n => n.toFixed(1)).join(" "); // for tests and captures: where the followed body is
    if (pane.dataset["followAt"] !== where) pane.dataset["followAt"] = where;
    const inside = pose.inside;
    insidePlace = inside;
    if (!inside || dismissedTarget !== inside.id) dismissedTarget = null;
    const wantTarget = inside && dismissedTarget !== inside.id ? inside.id : null;
    const clearTarget = !!ui.cityTarget && ui.cityTarget !== inside?.id;
    const openTarget = !!wantTarget && ui.cityTarget !== wantTarget;
    const changed = clearTarget || openTarget ||
      (!!inside && (ui.cityFloorPlace !== inside.id || ui.cityFloor !== inside.floor)) ||
      !ui.cityAnchor?.every((v, i) => v === anchor[i]);
    if (changed) {
      ui.cityAnchor = [...anchor];
      if (clearTarget) {
        ui.cityTarget = null;
        autoTarget = null;
      }
      if (openTarget) {
        ui.cityTarget = wantTarget;
        autoTarget = wantTarget;
      }
      if (inside) { ui.cityFloorPlace = inside.id; ui.cityFloor = inside.floor; }
    }
    syncHint();
    if (!framed) {
      framed = true;
      start({ at: pose.at ?? anchor, anchor: [...anchor], span: 5.6 * scale * (followed.span ?? 1) });
    }
    return changed;
  }
  function follow(entry?: FollowEntry): void {
    const target = entry ?? selected;
    if (!target) return;
    if (active && followed?.id === target.id && followed?.type === target.type) {
      if (dismissedTarget && insidePlace && ui.cityTarget !== insidePlace.id) {
        dismissedTarget = null;
        sync();
        draw?.();
      }
      return;
    }
    if (active) {
      waiting = framed = false;
      dismissedTarget = null;
      autoTarget = null;
      cancel();
    }
    followed = target;
    active = true;
    dismissedTarget = null;
    pane.dataset["following"] = target.vehicleId || target.id;
    describe();
    begin();
    sync();
  }
  mainButton.addEventListener("click", () => {
    if (active) {
      if (followed?.type === "agent") inspect?.(followed.id);
    } else {
      follow();
    }
  }, { signal });
  stopButton.addEventListener("click", () => stop(), { signal });
  hintButton.addEventListener("click", () => {
    if (!active || !insidePlace) return;
    dismissedTarget = null;
    ui.cityTarget = insidePlace.id;
    autoTarget = insidePlace.id;
    ui.cityFloorPlace = insidePlace.id;
    ui.cityFloor = insidePlace.floor;
    syncHint();
    draw?.();
  }, { signal });
  window.addEventListener("noopolis:follow-agent", (event) => {
    const detail = (event as CustomEvent<{ id?: string | null; name?: string }>).detail;
    if (!detail?.id) {
      if (active) stop();
      return;
    }
    if (active && followed?.id === detail.id) stop();
    else follow({ id: detail.id, name: detail.name || detail.id, type: "agent" });
  }, { signal });
  pane.addEventListener("keydown", e => {
    if (active && !ui.cityTarget && e.key === "Escape" && !(e.target instanceof Element && e.target.closest("dialog"))) {
      e.preventDefault(); e.stopPropagation(); stop(); mainButton.focus({ preventScroll: true });
    }
  }, { signal });
  signal.addEventListener("abort", () => { root.remove(); hintButton.remove(); delete pane.dataset["following"]; }, { once: true });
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
  return {
    select,
    sync,
    stop,
    dismissInterior,
    follow,
    pick,
    position: () => (active && !waiting ? lastAt : undefined),
    entry: () => (active ? followed : undefined),
    selection: () => active ? followed : selected,
    place: () => (active && !waiting ? insidePlace : undefined),
    agentPoint: () => (active && !waiting && (!insidePlace || ui.cityTarget === insidePlace.id) ? lastAgentPoint : undefined),
    get active() { return active; },
  };
}
