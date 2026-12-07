// Floating DOM chrome for the Traffic Heatmap 2A layer: top-center coarse jump banner,
// top-right Flow layers legend & filter card, and reused hotspot callout badges.
import type { NormalizedLiveFrame } from "../../../contract/live-frame.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { TrafficFilter } from "../../../shared/view/map-layers-picker.ts";
import type { TrafficHotspot, TrafficLoadSnapshot } from "../layout/street-traffic-loads.ts";

export interface TrafficHeatmapChrome {
  setCoarseState(frame: NormalizedLiveFrame | null | undefined, phase: "full" | "coarse" | "handoff"): void;
  setLegendVisible(visible: boolean): void;
  setTotals(load: TrafficLoadSnapshot): void;
  syncFilter(filter: TrafficFilter): void;
  paintHotspots(hotspots: readonly TrafficHotspot[], camera: SceneCamera, alpha: number): void;
  hideHotspots(): void;
  dispose(): void;
}

const fmtClock = (minute: number | undefined): string => {
  if (minute === undefined || !Number.isFinite(minute)) return "--:--";
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

function makeEl<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

export function createTrafficHeatmapChrome(
  space: HTMLElement,
  pane: HTMLElement,
  signal: AbortSignal,
  onSelectFilter: (filter: TrafficFilter) => void,
): TrafficHeatmapChrome {
  const hotspotsLayer = makeEl("div", "traffic-hotspots-layer");
  hotspotsLayer.setAttribute("aria-hidden", "true");
  hotspotsLayer.hidden = true;
  const hotspotPool = Array.from({ length: 3 }, () => {
    const tag = makeEl("div", "traffic-hotspot-tag");
    const head = makeEl("span", "traffic-hotspot-head");
    const sub = makeEl("small", "traffic-hotspot-sub");
    tag.append(head, sub);
    tag.hidden = true;
    hotspotsLayer.append(tag);
    return { tag, head, sub };
  });
  space.append(hotspotsLayer);

  const jumpBanner = makeEl("div", "traffic-jump-banner");
  jumpBanner.setAttribute("role", "status");
  jumpBanner.setAttribute("aria-live", "polite");
  jumpBanner.hidden = true;
  const jbTitle = makeEl("div", "traffic-jb-title");
  const jbTitleText = makeEl("span", "traffic-jb-title-text");
  jbTitle.append(makeEl("span", "traffic-jb-dot"), jbTitleText);
  const jbProg = makeEl("div", "traffic-jb-prog");
  const jbFill = makeEl("div", "traffic-jb-fill");
  jbProg.append(jbFill);
  const jbSub = makeEl("div", "traffic-jb-sub");
  const jbStop = makeEl("button", "traffic-jb-stop", "Stop here");
  jbStop.type = "button";
  jbStop.addEventListener("click", () => {
    pane.closest(".map-panel")?.dispatchEvent(new CustomEvent("noopolis-cancel-seek", { bubbles: true }));
  }, { signal });
  jumpBanner.append(jbTitle, jbProg, jbSub, jbStop);
  pane.append(jumpBanner);

  const legendCard = makeEl("aside", "traffic-legend-card");
  legendCard.setAttribute("aria-label", "Traffic flow legend");
  legendCard.hidden = true;
  const lgTop = makeEl("div", "traffic-lg-top");
  const lgTabs = makeEl("div", "traffic-lg-tabs");
  const tabBtns = (["all", "people", "vehicles"] as const).map((mode) => {
    const btn = makeEl("button", "traffic-lg-tab", mode === "all" ? "All" : mode === "people" ? "People" : "Vehicles");
    btn.type = "button";
    btn.dataset["filter"] = mode;
    btn.addEventListener("click", () => onSelectFilter(mode), { signal });
    lgTabs.append(btn);
    return { mode, btn };
  });
  lgTop.append(makeEl("span", "traffic-lg-title", "Flow layers"), lgTabs);

  const lgPeopleRow = makeEl("div", "traffic-lg-row");
  const lgPeopleHead = makeEl("div", "traffic-lg-row-head");
  const lgPeopleCount = makeEl("span", "traffic-lg-count", "0 moving");
  lgPeopleHead.append(makeEl("span", "", "People (walk + bike)"), lgPeopleCount);
  lgPeopleRow.append(lgPeopleHead, makeEl("div", "traffic-ramp traffic-ramp-people"));

  const lgVehRow = makeEl("div", "traffic-lg-row");
  const lgVehHead = makeEl("div", "traffic-lg-row-head");
  const lgVehCount = makeEl("span", "traffic-lg-count", "0 active");
  lgVehHead.append(makeEl("span", "", "Vehicles (transit + cars)"), lgVehCount);
  lgVehRow.append(lgVehHead, makeEl("div", "traffic-ramp traffic-ramp-veh"));

  const lgSymbols = makeEl("div", "traffic-lg-symbols");
  const symPulse = makeEl("div", "traffic-lg-sym");
  symPulse.append(makeEl("span", "traffic-dash-line"), makeEl("span", "", "Active tram / bus line pulse"));
  const symHotspot = makeEl("div", "traffic-lg-sym");
  symHotspot.append(makeEl("span", "traffic-ring-sym"), makeEl("span", "", "Delay / congestion hotspot"));
  lgSymbols.append(symPulse, symHotspot);

  legendCard.append(lgTop, lgPeopleRow, lgVehRow, lgSymbols);
  pane.append(legendCard);

  return {
    setCoarseState(frame, phase) {
      if (phase === "full") {
        jumpBanner.hidden = true;
        jumpBanner.classList.remove("is-handoff");
        return;
      }
      jumpBanner.hidden = false;
      const nowMin = frame?.localMinute ?? frame?.daylight?.minute;
      if (phase === "coarse") {
        jumpBanner.classList.remove("is-handoff");
        const s = frame?.seeking;
        jbTitleText.textContent = s ? `Skipping ${fmtClock(s.fromMinute)} -> ${fmtClock(s.toMinute)}` : "Coarse time-jump";
        jbProg.hidden = !s;
        if (s) jbFill.style.width = `${Math.round(s.progress * 100)}%`;
        jbSub.textContent = `Now ${fmtClock(nowMin)} · Coarse link loads`;
        jbStop.hidden = false;
      } else {
        jumpBanner.classList.add("is-handoff");
        jbTitleText.textContent = `Arrived ${fmtClock(nowMin)} · Settling`;
        jbProg.hidden = true;
        jbSub.textContent = "Handoff: ribbons fading as individuals materialize";
        jbStop.hidden = true;
      }
    },
    setLegendVisible(visible) {
      legendCard.hidden = !visible;
    },
    setTotals(load) {
      lgPeopleCount.textContent = `${load.totalPeople} moving`;
      lgVehCount.textContent = `${load.totalVehicles} active`;
    },
    syncFilter(filter) {
      for (const item of tabBtns) item.btn.classList.toggle("is-active", item.mode === filter);
    },
    paintHotspots(hotspots, camera, alpha) {
      if (alpha < 0.05 || hotspots.length === 0) {
        hotspotsLayer.hidden = true;
        return;
      }
      hotspotsLayer.hidden = false;
      hotspotsLayer.style.opacity = alpha.toFixed(3);
      for (let i = 0; i < hotspotPool.length; i++) {
        const slot = hotspotPool[i]!;
        const h = hotspots[i];
        if (!h) { slot.tag.hidden = true; continue; }
        const p = camera.project(h.at);
        if (p.x < 40 || p.x > camera.w - 40 || p.y < 60 || p.y > camera.h - 60) {
          slot.tag.hidden = true;
          continue;
        }
        slot.tag.hidden = false;
        slot.tag.style.left = `${p.x.toFixed(1)}px`;
        slot.tag.style.top = `${(p.y - 16).toFixed(1)}px`;
        slot.tag.dataset["severity"] = h.loadPct >= 75 || h.delayed >= 2 ? "high" : "mid";
        slot.head.textContent = `${h.label} · ${h.loadPct}% load`;
        const parts: string[] = [];
        if (h.people > 0) parts.push(`${h.people} people`);
        if (h.vehicles > 0) parts.push(`${h.vehicles} veh`);
        if (h.delayed > 0) parts.push(`${h.delayed} delayed`);
        slot.sub.textContent = parts.join(" · ");
      }
    },
    hideHotspots() {
      hotspotsLayer.hidden = true;
    },
    dispose() {
      hotspotsLayer.remove();
      jumpBanner.remove();
      legendCard.remove();
    },
  };
}
