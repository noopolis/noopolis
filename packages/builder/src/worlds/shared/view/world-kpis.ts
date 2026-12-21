import {
  crowdCounts, liveCounts, type CrowdCounts, type LiveEconomySummary, type NormalizedLiveFrame,
} from "../../core/index.ts";

// Live indicators for the world toolbox: what the run looks like now, how much each
// figure changed over the last simulated hour, and, expanded, each figure over the run.
export type KpiKey = "moving" | "staying" | "vehicles";
export type KpiValues = Record<KpiKey, number>;
export const WORLD_KPIS: readonly (readonly [KpiKey, string])[] = [
  ["moving", "Travelling"],
  ["staying", "In place"],
  ["vehicles", "Vehicles"],
];
const WINDOW = 60, TIMELINE = 24 * 60;
const svgNs = "http://www.w3.org/2000/svg";

// What the indicators read of a live frame.
export type KpiFrame = Pick<NormalizedLiveFrame, "tick" | "loop" | "agents"> &
  Partial<Pick<NormalizedLiveFrame, "crowd" | "flows" | "vehicles" | "localMinute" | "daylight" | "economy">>;
export interface KpiSample { tick: number; loop: number; minute: number; elapsed: number; values: KpiValues }
export interface TimelinePoint { elapsed: number; minute: number; values: KpiValues }
export interface KpiTrend { change: number; minutes: number }
export interface Spark { line: string; area: string; max: number; end?: [number, number] | undefined }

export function frameKpis(frame: Pick<KpiFrame, "agents" | "vehicles">): KpiValues {
  return { ...liveCounts(frame), vehicles: frame.vehicles?.length ?? 0 };
}

// History entries carry the simulated minutes elapsed since the run started, so the
// window survives midnight. A restart or a new loop begins a fresh history.
export function recordKpis(history: KpiSample[], frame: KpiFrame): KpiSample[] {
  const minute = frame.localMinute ?? frame.daylight?.minute;
  const last = history.at(-1);
  if (minute === undefined || !Number.isFinite(minute) || (last && (frame.tick < last.tick || frame.loop !== last.loop))) history.length = 0;
  if (minute === undefined || !Number.isFinite(minute)) return history;
  const prev = history.at(-1);
  if (prev?.tick === frame.tick) history.pop();
  const before = history.at(-1);
  const elapsed = before ? before.elapsed + ((minute - before.minute + 1440) % 1440) : 0;
  history.push({ tick: frame.tick, loop: frame.loop, minute, elapsed, values: frameKpis(frame) });
  while (history.length > 2 && (history[1]?.elapsed ?? Infinity) <= elapsed - WINDOW) history.shift();
  return history;
}

// The whole run at one point per simulated minute, for the expanded charts. It follows
// the same restarts as the trend history and keeps the last simulated day.
export function recordTimeline(timeline: TimelinePoint[], history: readonly KpiSample[]): TimelinePoint[] {
  const now = history.at(-1);
  if (!now) return (timeline.length = 0, timeline);
  const last = timeline.at(-1);
  if (last && now.elapsed < last.elapsed) timeline.length = 0;
  const point = { elapsed: now.elapsed, minute: now.minute, values: now.values };
  if (timeline.at(-1)?.elapsed === now.elapsed) timeline[timeline.length - 1] = point;
  else timeline.push(point);
  while (timeline.length > 2 && (timeline[0]?.elapsed ?? Infinity) < now.elapsed - TIMELINE) timeline.shift();
  return timeline;
}

// Change over the trailing window (up to one simulated hour), with the window it covers.
// Extrapolating a short window to an hour would turn a quarter-hour rush into a false rate.
export function kpiTrend(history: readonly KpiSample[], key: KpiKey): KpiTrend | null {
  const now = history.at(-1), then = history[0];
  const span = now && then ? now.elapsed - then.elapsed : 0;
  if (!now || !then || span < 5) return null;
  return { change: now.values[key] - then.values[key], minutes: Math.min(span, WINDOW) };
}

export function changeText(trend: KpiTrend | null): string {
  if (!trend) return "–";
  if (!trend.change) return "±0";
  return (trend.change > 0 ? "+" : "−") + Math.abs(trend.change);
}

export function windowText(trend: KpiTrend | null): string {
  if (!trend) return "Just started";
  return "Last " + (trend.minutes >= WINDOW ? "hour" : Math.round(trend.minutes) + " min");
}

const clock = (minute: number): string =>
  String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(Math.floor(minute % 60)).padStart(2, "0");

// One series as a filled line on a fixed 0..max scale, so a flat line means a steady figure.
export function sparkPath(points: readonly TimelinePoint[], key: KpiKey, width: number, height: number): Spark {
  const [head] = points, tail = points.at(-1);
  if (!head || !tail) return { line: "", area: "", max: 0 };
  const max = Math.max(1, ...points.map(p => p.values[key]));
  const first = head.elapsed, span = Math.max(1, tail.elapsed - first);
  const xy = points.map((p): [number, number] => [((p.elapsed - first) / span) * width, height - 2 - (p.values[key] / max) * (height - 4)]);
  const only = xy[0];
  if (xy.length === 1 && only) xy.push([width, only[1]]);
  const line = xy.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join("");
  return { line, area: line + "L" + width + " " + height + "L0 " + height + "Z", max, end: xy.at(-1) };
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function path(className: string): SVGPathElement {
  const el = document.createElementNS(svgNs, "path");
  el.setAttribute("class", className);
  return el;
}

// toLocaleString() makes a number format on every call; the caption formats every drawn frame.
let wholeNumber: Intl.NumberFormat | undefined;
const fmtWhole = (value: number): string => (wholeNumber ??= new Intl.NumberFormat()).format(Math.round(value));

export function crowdCaption(crowd: CrowdCounts | null): string {
  if (!crowd || crowd.total <= 0) return "";
  // Only what is happening: a count of nobody says nothing.
  const parts = [`${fmtWhole(crowd.total)} in the crowd`];
  if (crowd.moving > 0) parts.push(`${fmtWhole(crowd.moving)} on the move`);
  if (crowd.riding > 0) parts.push(`${fmtWhole(crowd.riding)} riding`);
  if (crowd.groups) parts.push(`${fmtWhole(crowd.groups)} ${crowd.groups === 1 ? "group" : "groups"}`);
  if (crowd.driving) parts.push(`${fmtWhole(crowd.driving)} driving`);
  return parts.join(" · ");
}

function economyCaption(economy: LiveEconomySummary | undefined): { text: string; title: string } | null {
  if (!economy?.monetary || economy.totalCredits === undefined || economy.bodyCount === 0) return null;
  const total = fmtWhole(economy.totalCredits);
  const mood = Math.round(economy.averageMood), energy = Math.round(economy.averageEnergy);
  return {
    text: `${total} credits`,
    title: `Money held by all ${economy.bodyCount} ${economy.bodyCount === 1 ? "person" : "people"}: ${total} credits · average mood ${mood}% · average energy ${energy}%`,
  };
}

// The expanded choice outlives a remount of the world view.
let trendsOpen = false;
export function worldKpiPanel(expectCrowd = false): { element: HTMLElement; update(frame: KpiFrame): void } {
  const element = node("div", "world-kpis-block");
  const list = node("dl", "world-kpis"), caption = node("span");
  const crowdLine = node("p", "world-kpis-crowd");
  crowdLine.dataset["crowdCounter"] = "";
  // A first live frame can arrive before the crowd. Keep the placeholder until counts arrive.
  crowdLine.hidden = !expectCrowd;
  if (expectCrowd) crowdLine.textContent = "– in the crowd";
  const economyBadge = node("span", "world-kpis-economy");
  economyBadge.hidden = true;
  const toggle = node("button", "world-kpis-expand ds-chip is-button", "Trends");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  const foot = node("div", "world-kpis-foot");
  foot.append(caption, economyBadge, toggle);
  element.append(list, crowdLine, foot);
  const cells = new Map(WORLD_KPIS.map(([key, label]) => {
    const cell = node("div", "stat-tile");
    cell.dataset["kpi"] = key;
    const value = node("b"), trend = node("small"), range = node("span", "world-kpi-range");
    const chart = document.createElementNS(svgNs, "svg"), area = path("area"), line = path("line");
    chart.setAttribute("class", "world-kpi-chart");
    chart.setAttribute("viewBox", "0 0 200 44");
    chart.setAttribute("preserveAspectRatio", "none");
    chart.setAttribute("aria-hidden", "true");
    chart.append(area, line);
    const dd = node("dd");
    dd.append(value, trend, chart, range);
    cell.append(node("dt", undefined, label), dd);
    list.append(cell);
    return [key, { value, trend, area, line, range }] as const;
  }));
  const history: KpiSample[] = [], timeline: TimelinePoint[] = [];
  let expanded = false, latest: KpiFrame | undefined;
  function expand(on: boolean): void {
    expanded = on;
    trendsOpen = on;
    list.classList.toggle("expanded", on);
    toggle.setAttribute("aria-expanded", String(on));
    toggle.textContent = on ? "Less" : "Trends";
    if (on && latest) charts();
  }
  function charts(): void {
    const from = timeline[0], to = timeline.at(-1);
    for (const [key, { area, line, range }] of cells) {
      const spark = sparkPath(timeline, key, 200, 44);
      line.setAttribute("d", spark.line);
      area.setAttribute("d", spark.area);
      range.textContent = from && to ? clock(from.minute) + " – " + clock(to.minute) + " · peak " + spark.max : "";
    }
  }
  toggle.addEventListener("click", () => expand(!expanded));
  if (trendsOpen) expand(true);
  return {
    element,
    update(frame) {
      recordKpis(history, frame);
      recordTimeline(timeline, history);
      latest = frame;
      const values = frameKpis(frame);
      let overall: KpiTrend | null = null;
      for (const [key, { value, trend: label }] of cells) {
        const text = String(values[key]), trend = kpiTrend(history, key), change = changeText(trend);
        overall ??= trend;
        if (value.textContent !== text) value.textContent = text;
        if (label.textContent !== change) label.textContent = change;
        const direction = (trend?.change ?? 0) > 0 ? "up" : (trend?.change ?? 0) < 0 ? "down" : "flat";
        if (label.dataset["direction"] !== direction) label.dataset["direction"] = direction;
      }
      const text = windowText(overall);
      if (caption.textContent !== text) caption.textContent = text;
      const crowdText = crowdCaption(crowdCounts(frame));
      if (crowdText) {
        if (crowdLine.hidden) crowdLine.hidden = false;
        // One line that never wraps (nothing below it moves); the whole line shows as its tooltip.
        if (crowdLine.textContent !== crowdText) { crowdLine.textContent = crowdText; crowdLine.title = crowdText; }
      } else if (expectCrowd) {
        if (crowdLine.title) { crowdLine.textContent = "– in the crowd"; crowdLine.title = ""; }
      } else if (!crowdLine.hidden) {
        crowdLine.hidden = true;
      }
      const econ = economyCaption(frame.economy);
      if (econ) {
        if (economyBadge.hidden) economyBadge.hidden = false;
        if (economyBadge.textContent !== econ.text) economyBadge.textContent = econ.text;
        if (economyBadge.title !== econ.title) economyBadge.title = econ.title;
      } else if (!economyBadge.hidden) {
        economyBadge.hidden = true;
      }
      if (expanded) charts();
    },
  };
}
