// Floating DOM chrome for the Traffic Heatmap 2A layer: top-center coarse jump banner,
// top-right Flow layers legend & filter card, and reused hotspot callout badges.
import type { NormalizedLiveFrame } from "../../../contract/live-frame.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { TrafficFilter } from "../../../shared/view/map-layers-picker.ts";
import type { ActivityLoadSnapshot, TransitLoadSnapshot } from "../layout/street-heatmap-layers.ts";
import type { TrafficHotspot, TrafficLoadSnapshot } from "../layout/street-traffic-loads.ts";

export interface HeatmapLegendLayers {
  readonly traffic: boolean;
  readonly transit: boolean;
  readonly activity: boolean;
}

export interface TrafficHeatmapChrome {
  setCoarseState(frame: NormalizedLiveFrame | null | undefined, phase: "full" | "coarse" | "handoff"): void;
  setLegendVisible(layers: HeatmapLegendLayers): void;
  setTotals(load: TrafficLoadSnapshot): void;
  setTransitTotals(transit: TransitLoadSnapshot): void;
  setActivityTotals(activity: ActivityLoadSnapshot): void;
  syncFilter(filter: TrafficFilter): void;
  paintHotspots(hotspots: readonly TrafficHotspot[], camera: SceneCamera, alpha: number): void;
  hideHotspots(): void;
  dispose(): void;
}

export interface HotspotRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface HotspotBadgeInput {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface HotspotBadgePlacement {
  readonly left: number;
  readonly top: number;
  readonly visible: boolean;
}

const BADGE_GAP = 8;

const rectsOverlap = (a: HotspotRect, b: HotspotRect, gap: number): boolean =>
  !(a.right + gap <= b.left || b.right + gap <= a.left || a.bottom + gap <= b.top || b.bottom + gap <= a.top);

/** Places hotspot callout anchors (CSS translate(-50%, -100%)) without overlapping each other or obstacles. */
export function layoutHotspotBadges(
  inputs: readonly HotspotBadgeInput[],
  viewport: { readonly width: number; readonly height: number },
  obstacles: readonly HotspotRect[] = [],
): HotspotBadgePlacement[] {
  const placed: HotspotRect[] = [...obstacles];
  const minX = 16;
  const maxX = viewport.width - 16;
  const minY = 58;
  const maxY = viewport.height - 20;
  return inputs.map((item) => {
    const hw = item.width * 0.5;
    const h = item.height;
    const candidates: [number, number][] = [
      [item.x, item.y - 16],
      [item.x, item.y + h + 18],
      [item.x - hw - 18, item.y + h * 0.5],
      [item.x + hw + 18, item.y + h * 0.5],
      [item.x - hw - 10, item.y - 16],
      [item.x + hw + 10, item.y - 16],
      [item.x - hw - 10, item.y + h + 18],
      [item.x + hw + 10, item.y + h + 18],
      [item.x, item.y - h - 26],
      [item.x, item.y + h * 2 + 26],
    ];
    for (const [cx, cy] of candidates) {
      const clampedX = Math.max(minX + hw, Math.min(maxX - hw, cx));
      const clampedY = Math.max(minY + h, Math.min(maxY, cy));
      const rect: HotspotRect = {
        left: clampedX - hw,
        top: clampedY - h,
        right: clampedX + hw,
        bottom: clampedY,
      };
      if (placed.every((other) => !rectsOverlap(rect, other, BADGE_GAP))) {
        placed.push(rect);
        return { left: clampedX, top: clampedY, visible: true };
      }
    }
    return { left: item.x, top: item.y - 16, visible: false };
  });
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
  legendCard.setAttribute("aria-label", "Map heatmap legend");
  legendCard.hidden = true;

  const trafficSection = makeEl("div", "traffic-lg-section");
  trafficSection.dataset["legendSection"] = "traffic";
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
  trafficSection.append(lgTop, lgPeopleRow, lgVehRow, lgSymbols);

  const transitSection = makeEl("div", "traffic-lg-section");
  transitSection.dataset["legendSection"] = "transit";
  transitSection.hidden = true;
  const trTop = makeEl("div", "traffic-lg-top");
  const trCount = makeEl("span", "traffic-lg-count", "0 riders");
  trTop.append(makeEl("span", "traffic-lg-title", "Transit load"), trCount);
  const trRow = makeEl("div", "traffic-lg-row");
  const trHead = makeEl("div", "traffic-lg-row-head");
  trHead.append(makeEl("span", "", "Light"), makeEl("span", "", "Heavy"));
  trRow.append(trHead, makeEl("div", "traffic-ramp traffic-ramp-transit"));
  const trSymbols = makeEl("div", "traffic-lg-symbols");
  const trLineSym = makeEl("div", "traffic-lg-sym");
  trLineSym.append(makeEl("span", "traffic-dash-line"), makeEl("span", "", "Line rider load"));
  const trStopSym = makeEl("div", "traffic-lg-sym");
  trStopSym.append(makeEl("span", "traffic-stop-sym"), makeEl("span", "", "Stop & hub load"));
  trSymbols.append(trLineSym, trStopSym);
  transitSection.append(trTop, trRow, trSymbols);

  const activitySection = makeEl("div", "traffic-lg-section");
  activitySection.dataset["legendSection"] = "activity";
  activitySection.hidden = true;
  const actTop = makeEl("div", "traffic-lg-top");
  const actCount = makeEl("span", "traffic-lg-count", "0 people");
  actTop.append(makeEl("span", "traffic-lg-title", "Activity density"), actCount);
  const actRow = makeEl("div", "traffic-lg-row");
  const actHead = makeEl("div", "traffic-lg-row-head");
  actHead.append(makeEl("span", "", "Sparse"), makeEl("span", "", "Dense"));
  actRow.append(actHead, makeEl("div", "traffic-ramp traffic-ramp-activity"));
  const actBreakdown = makeEl("div", "traffic-lg-breakdown", "Homes 0 · Work 0 · Squares 0 · Venues 0");
  const actSymbols = makeEl("div", "traffic-lg-symbols");
  const actSym = makeEl("div", "traffic-lg-sym");
  actSym.append(makeEl("span", "traffic-activity-sym"), makeEl("span", "", "Resident & crowd presence"));
  actSymbols.append(actSym);
  activitySection.append(actTop, actRow, actBreakdown, actSymbols);

  legendCard.append(trafficSection, transitSection, activitySection);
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
    setLegendVisible(layers) {
      trafficSection.hidden = !layers.traffic;
      transitSection.hidden = !layers.transit;
      activitySection.hidden = !layers.activity;
      legendCard.hidden = !(layers.traffic || layers.transit || layers.activity);
    },
    setTotals(load) {
      lgPeopleCount.textContent = `${load.totalPeople} moving`;
      lgVehCount.textContent = `${load.totalVehicles} active`;
    },
    setTransitTotals(transit) {
      trCount.textContent = `${transit.totalRiders} riders · ${transit.activeVehicles} veh`;
    },
    setActivityTotals(activity) {
      actCount.textContent = `${activity.totalPeople} people`;
      actBreakdown.textContent = `Homes ${activity.atHomes} · Work ${activity.atWork} · Squares ${activity.atSquares} · Venues ${activity.atVenues}`;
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
      const activeSlots: { slot: (typeof hotspotPool)[number]; x: number; y: number }[] = [];
      for (let i = 0; i < hotspotPool.length; i++) {
        const slot = hotspotPool[i]!;
        const h = hotspots[i];
        if (!h) { slot.tag.hidden = true; continue; }
        const p = camera.project(h.at);
        if (p.x < 40 || p.x > camera.w - 40 || p.y < 60 || p.y > camera.h - 60) {
          slot.tag.hidden = true;
          continue;
        }
        slot.tag.dataset["severity"] = h.loadPct >= 75 || h.delayed >= 2 ? "high" : "mid";
        slot.head.textContent = `${h.label} · ${h.loadPct}% load`;
        const parts: string[] = [];
        if (h.people > 0) parts.push(`${h.people} people`);
        if (h.vehicles > 0) parts.push(`${h.vehicles} veh`);
        if (h.delayed > 0) parts.push(`${h.delayed} delayed`);
        slot.sub.textContent = parts.join(" · ");
        slot.tag.hidden = false;
        activeSlots.push({ slot, x: p.x, y: p.y });
      }
      if (!activeSlots.length) return;
      const obstacles: HotspotRect[] = [];
      const spaceRect = space.getBoundingClientRect();
      for (const el of [jumpBanner, legendCard]) {
        if (el.hidden) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          obstacles.push({
            left: r.left - spaceRect.left,
            top: r.top - spaceRect.top,
            right: r.right - spaceRect.left,
            bottom: r.bottom - spaceRect.top,
          });
        }
      }
      const inputs: HotspotBadgeInput[] = activeSlots.map(({ slot, x, y }) => ({
        x,
        y,
        width: slot.tag.offsetWidth || Math.max(150, (slot.head.textContent?.length ?? 20) * 6.5 + 20),
        height: slot.tag.offsetHeight || 36,
      }));
      const placements = layoutHotspotBadges(inputs, { width: camera.w, height: camera.h }, obstacles);
      for (let i = 0; i < activeSlots.length; i++) {
        const { slot } = activeSlots[i]!;
        const pos = placements[i]!;
        if (!pos.visible) {
          slot.tag.hidden = true;
          continue;
        }
        slot.tag.style.left = `${pos.left.toFixed(1)}px`;
        slot.tag.style.top = `${pos.top.toFixed(1)}px`;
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
