// Google Maps-style unified Map Layers picker: holds Traffic (with All/People/Vehicles filter),
// Walkways, Vitals, and Moods in one floating popover beside the Street plan projection switch.
import { drawIcons } from "../../../ui/index.ts";
import { iconNode } from "./icon-node.ts";

export type TrafficFilter = "all" | "people" | "vehicles";

export interface MapLayersUi {
  showTraffic?: boolean | undefined;
  trafficFilter?: TrafficFilter | undefined;
  showTransit?: boolean | undefined;
  showActivity?: boolean | undefined;
  showWalkways?: boolean | undefined;
  showVitals?: boolean | undefined;
  showSentiments?: boolean | undefined;
}

export interface MapLayersPicker {
  sync(): void;
  open(): void;
  close(): void;
  dispose(): void;
}

function makeText(tag: "span" | "strong" | "small", text: string, className?: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function mountMapLayersPicker(
  pane: HTMLElement,
  ui: MapLayersUi,
  callbacks: {
    onTrafficChange(): void;
    onTransitChange(): void;
    onActivityChange(): void;
    onWalkwaysChange(): void;
    onVitalsChange(): void;
    onSentimentsChange(): void;
  },
): MapLayersPicker {
  const host = pane.querySelector<HTMLElement>(".view-layers") || pane;
  const abort = new AbortController(), { signal } = abort;

  const wrap = document.createElement("div");
  wrap.className = "map-layers-wrap";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "map-layers-trigger";
  trigger.dataset["mapLayersTrigger"] = "";
  trigger.setAttribute("aria-label", "Map layers");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-haspopup", "true");
  trigger.title = "Toggle traffic, transit, activity, walkways, vitals and moods";

  const countPill = makeText("span", "", "map-layers-count");
  trigger.append(iconNode("layers"), makeText("span", "Layers"), countPill);

  const popover = document.createElement("div");
  popover.className = "map-layers-popover";
  popover.setAttribute("role", "region");
  popover.setAttribute("aria-label", "Map layers");
  popover.hidden = true;

  const head = document.createElement("div");
  head.className = "map-layers-head";
  head.append(makeText("strong", "Map layers"));
  popover.append(head);

  const list = document.createElement("div");
  list.className = "map-layers-list";
  popover.append(list);

  function buildItem(opts: {
    icon: string;
    title: string;
    subtitle: string;
    ariaLabel: string;
    dataKey: string;
    pressed: boolean;
    onClick: () => void;
  }): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "map-layer-item";
    btn.dataset[opts.dataKey] = "";
    btn.setAttribute("aria-label", opts.ariaLabel);
    btn.setAttribute("aria-pressed", String(opts.pressed));
    const copy = document.createElement("span");
    copy.className = "map-layer-copy";
    copy.append(makeText("strong", opts.title), makeText("small", opts.subtitle));
    const state = document.createElement("span");
    state.className = "map-layer-switch";
    state.setAttribute("aria-hidden", "true");
    btn.append(iconNode(opts.icon), copy, state);
    btn.addEventListener("click", opts.onClick, { signal });
    list.append(btn);
    return btn;
  }

  const trafficBtn = buildItem({
    icon: "traffic",
    title: "Traffic",
    subtitle: "People & vehicle flow ribbons",
    ariaLabel: "Show traffic heatmap",
    dataKey: "trafficToggle",
    pressed: !!ui.showTraffic,
    onClick: () => {
      ui.showTraffic = !ui.showTraffic;
      sync();
      callbacks.onTrafficChange();
    },
  });

  // Compact sub-filter for Traffic (All | People | Vehicles) shown when Traffic is ON.
  const filterRow = document.createElement("div");
  filterRow.className = "map-layers-traffic-filter";
  filterRow.setAttribute("role", "group");
  filterRow.setAttribute("aria-label", "Traffic layer filter");
  const filterButtons = (["all", "people", "vehicles"] as const).map((mode) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "map-layers-filter-btn";
    b.dataset["trafficFilter"] = mode;
    b.textContent = mode === "all" ? "All" : mode === "people" ? "People" : "Vehicles";
    b.addEventListener("click", () => {
      ui.trafficFilter = mode;
      sync();
      callbacks.onTrafficChange();
    }, { signal });
    filterRow.append(b);
    return { mode, button: b };
  });
  list.append(filterRow);

  const transitBtn = buildItem({
    icon: "train",
    title: "Transit",
    subtitle: "Trams, buses, trains & metro load",
    ariaLabel: "Show transit heatmap",
    dataKey: "transitToggle",
    pressed: !!ui.showTransit,
    onClick: () => {
      ui.showTransit = !ui.showTransit;
      sync();
      callbacks.onTransitChange();
    },
  });

  const activityBtn = buildItem({
    icon: "people",
    title: "Activity",
    subtitle: "Homes, workplaces, squares & venues",
    ariaLabel: "Show activity heatmap",
    dataKey: "activityToggle",
    pressed: !!ui.showActivity,
    onClick: () => {
      ui.showActivity = !ui.showActivity;
      sync();
      callbacks.onActivityChange();
    },
  });

  const walkwaysBtn = buildItem({
    icon: "walkway",
    title: "Walkways",
    subtitle: "Paths & walking direction arrows",
    ariaLabel: "Show walkways",
    dataKey: "walkwaysToggle",
    pressed: !!ui.showWalkways,
    onClick: () => {
      ui.showWalkways = !ui.showWalkways;
      sync();
      callbacks.onWalkwaysChange();
    },
  });

  const vitalsBtn = buildItem({
    icon: "vitals",
    title: "Vitals",
    subtitle: "Energy, hunger, social & mood bars",
    ariaLabel: "Show agent vitals",
    dataKey: "vitalsToggle",
    pressed: !!ui.showVitals,
    onClick: () => {
      ui.showVitals = !ui.showVitals;
      pane.dataset["showVitals"] = String(!!ui.showVitals);
      sync();
      callbacks.onVitalsChange();
    },
  });

  const moodsBtn = buildItem({
    icon: "sentiment",
    title: "Moods",
    subtitle: "Floating agent mood bubbles",
    ariaLabel: "Show agent sentiments",
    dataKey: "sentimentToggle",
    pressed: ui.showSentiments !== false,
    onClick: () => {
      const next = ui.showSentiments === false;
      ui.showSentiments = next;
      pane.dataset["showSentiments"] = String(next);
      sync();
      callbacks.onSentimentsChange();
    },
  });

  wrap.append(trigger, popover);
  host.append(wrap);
  drawIcons(wrap);

  function setOpen(open: boolean): void {
    popover.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
    if (open) drawIcons(popover);
  }

  function sync(): void {
    const trafficOn = !!ui.showTraffic;
    const transitOn = !!ui.showTransit;
    const activityOn = !!ui.showActivity;
    const walkwaysOn = !!ui.showWalkways;
    const vitalsOn = !!ui.showVitals;
    const moodsOn = ui.showSentiments !== false;
    const filter: TrafficFilter = ui.trafficFilter ?? "all";

    trafficBtn.setAttribute("aria-pressed", String(trafficOn));
    transitBtn.setAttribute("aria-pressed", String(transitOn));
    activityBtn.setAttribute("aria-pressed", String(activityOn));
    walkwaysBtn.setAttribute("aria-pressed", String(walkwaysOn));
    vitalsBtn.setAttribute("aria-pressed", String(vitalsOn));
    moodsBtn.setAttribute("aria-pressed", String(moodsOn));
    filterRow.hidden = !trafficOn;
    for (const item of filterButtons) {
      item.button.setAttribute("aria-pressed", String(item.mode === filter));
    }

    const activeCount = Number(trafficOn) + Number(transitOn) + Number(activityOn)
      + Number(walkwaysOn) + Number(vitalsOn) + Number(moodsOn);
    countPill.textContent = String(activeCount);
    countPill.hidden = activeCount === 0;
    trigger.dataset["hasTraffic"] = String(trafficOn || transitOn || activityOn);
    pane.dataset["showTraffic"] = String(trafficOn);
    pane.dataset["showTransit"] = String(transitOn);
    pane.dataset["showActivity"] = String(activityOn);
    pane.dataset["trafficFilter"] = filter;
    pane.dataset["showVitals"] = String(vitalsOn);
    pane.dataset["showSentiments"] = String(moodsOn);
  }

  trigger.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpen(popover.hidden);
  }, { signal });

  document.addEventListener("pointerdown", (event) => {
    if (popover.hidden) return;
    if (event.target instanceof Node && wrap.contains(event.target)) return;
    setOpen(false);
  }, { signal });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !popover.hidden) {
      event.stopPropagation();
      setOpen(false);
      trigger.focus({ preventScroll: true });
    }
  }, { signal });

  sync();

  return {
    sync,
    open: () => setOpen(true),
    close: () => setOpen(false),
    dispose() {
      abort.abort();
      wrap.remove();
    },
  };
}
