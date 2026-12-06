// Floating speech bubbles showing one built-in emoji glyph for an agent's current sentiment.
// Follows the crowd LOD rule (hidden when far, full detail near the camera focus and followed agents),
// scales with zoom, never covers labels or vitals badges, and renders identical vector glyphs on every OS.
import type { Person, Society } from "@noopolis/model";
import { smooth } from "../../contract/live-frame.ts";
import { SENTIMENT_META, type AgentSentiment, type LiveAgentSentiment } from "../../contract/live-sentiment.ts";
import type { SceneCamera } from "../layout/scene-camera.ts";
import { WALKER_FAR_FULL_PX, WALKER_NEAR_FULL_PX } from "../layout/walker-markers.ts";
import type { AgentPoseOf, CityLabelUi, LabelInside } from "./city-labels.ts";
import type { Occupied } from "./scene-labels.ts";

export type AgentSentimentsOf = () => Readonly<Record<string, LiveAgentSentiment>> | undefined;

const SVG_NS = "http://www.w3.org/2000/svg";
const BUBBLE_BASE_W = 26;
const BUBBLE_BASE_H = 27; // 23px pill + 4px speech tail

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const cutout = "var(--sentiment-bubble-fill)";
const highlight = "var(--sentiment-bubble-ink)";

// Builds one crisp 20x20 vector emoji glyph. Using built-in vector paths instead of system emoji fonts
// guarantees identical rendering in headless Chrome and on macOS, and crisp scaling at any zoom.
export function createSentimentGlyph(sentiment: AgentSentiment): SVGSVGElement {
  const svg = svgEl("svg", {
    class: "city-sentiment-glyph",
    viewBox: "0 0 20 20",
    "aria-hidden": "true",
    focusable: "false",
  });

  switch (sentiment) {
    case "love":
      svg.append(
        svgEl("path", {
          d: "M10 17.2C10 17.2 3 12.6 3 7.6C3 5.1 4.9 3.3 7.2 3.3C8.6 3.3 9.5 4.1 10 5.1C10.5 4.1 11.4 3.3 12.8 3.3C15.1 3.3 17 5.1 17 7.6C17 12.6 10 17.2 10 17.2Z",
          fill: "currentColor",
        }),
        svgEl("circle", { cx: "6.8", cy: "6.8", r: "1.05", fill: highlight, opacity: "0.7" }),
      );
      return svg;

    case "excited":
      svg.append(
        svgEl("path", {
          d: "M10 2L11.8 7.5L17.4 9.4L11.8 11.3L10 17L8.2 11.3L2.6 9.4L8.2 7.5Z",
          fill: "currentColor",
        }),
        svgEl("path", {
          d: "M15.8 2.4L16.4 4.1L18.1 4.7L16.4 5.3L15.8 7L15.2 5.3L13.5 4.7L15.2 4.1Z",
          fill: highlight,
          opacity: "0.9",
        }),
        svgEl("circle", { cx: "4.4", cy: "15.2", r: "1.1", fill: "currentColor" }),
      );
      return svg;

    case "happy":
      svg.append(
        svgEl("circle", { cx: "10", cy: "10", r: "7.8", fill: "currentColor" }),
        svgEl("circle", { cx: "7.2", cy: "8.4", r: "1.15", fill: cutout }),
        svgEl("circle", { cx: "12.8", cy: "8.4", r: "1.15", fill: cutout }),
        svgEl("path", {
          d: "M6.5 11.5Q10 15.1 13.5 11.5",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.75",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "tired":
      svg.append(
        svgEl("path", {
          d: "M3.8 7.2H10.8L3.8 14.8H10.8",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2.1",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
        svgEl("path", {
          d: "M12.2 3.8H16.8L12.2 8.6H16.8",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.65",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );
      return svg;

    case "hungry":
      svg.append(
        svgEl("path", {
          d: "M3.2 10.6H16.8C16.5 14.4 13.7 16.6 10 16.6C6.3 16.6 3.5 14.4 3.2 10.6Z",
          fill: "currentColor",
        }),
        svgEl("path", {
          d: "M7.4 17.2H12.6",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.6",
          "stroke-linecap": "round",
        }),
        svgEl("path", {
          d: "M7.2 8.4Q6.1 6.4 7.4 4.4M10.2 8.0Q9.1 6.0 10.4 4.0M13.0 8.4Q11.9 6.4 13.2 4.4",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.45",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "lonely":
      svg.append(
        svgEl("circle", {
          cx: "10",
          cy: "10",
          r: "7.3",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.75",
        }),
        svgEl("path", {
          d: "M6.2 9.0Q7.5 10.4 8.8 9.0M11.2 9.0Q12.5 10.4 13.8 9.0",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.5",
          "stroke-linecap": "round",
        }),
        svgEl("path", {
          d: "M7.8 13.4H12.2",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.55",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "annoyed":
      svg.append(
        svgEl("circle", { cx: "10", cy: "10", r: "7.8", fill: "currentColor" }),
        svgEl("path", {
          d: "M5.8 6.8L8.9 8.2M14.2 6.8L11.1 8.2",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.55",
          "stroke-linecap": "round",
        }),
        svgEl("circle", { cx: "7.3", cy: "9.6", r: "1.05", fill: cutout }),
        svgEl("circle", { cx: "12.7", cy: "9.6", r: "1.05", fill: cutout }),
        svgEl("path", {
          d: "M6.7 13.8Q10 11.7 13.3 13.8",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.65",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "doubtful":
      svg.append(
        svgEl("path", {
          d: "M6.9 6.9C6.9 4.7 8.3 3.4 10.2 3.4C12.1 3.4 13.4 4.6 13.4 6.3C13.4 8.1 11.4 8.8 10.4 9.8C9.9 10.3 9.9 11.0 9.9 11.8",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2.35",
          "stroke-linecap": "round",
        }),
        svgEl("circle", { cx: "10", cy: "15.7", r: "1.45", fill: "currentColor" }),
      );
      return svg;

    case "sad":
      svg.append(
        svgEl("circle", { cx: "10", cy: "10", r: "7.8", fill: "currentColor" }),
        svgEl("circle", { cx: "7.2", cy: "8.5", r: "1.1", fill: cutout }),
        svgEl("circle", { cx: "12.8", cy: "8.5", r: "1.1", fill: cutout }),
        svgEl("path", {
          d: "M6.6 13.9Q10 10.8 13.4 13.9",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.65",
          "stroke-linecap": "round",
        }),
        svgEl("path", {
          d: "M14.7 10.6C14.7 10.6 13.4 12.6 13.4 13.6A1.3 1.3 0 0 0 16.0 13.6C16.0 12.6 14.7 10.6 14.7 10.6Z",
          fill: highlight,
        }),
      );
      return svg;
  }
}

interface SentimentBubbleNode {
  el: HTMLButtonElement;
  lastSentiment: AgentSentiment | "";
  lastTitle: string;
  lastTransform: string;
  lastOpacity: string;
}

interface BubbleCandidate {
  person: Person;
  entry: LiveAgentSentiment;
  x: number;
  y: number;
  scale: number;
  priority: number;
  centerDist: number;
  focused: boolean;
  inOpenFloor: boolean;
  opacity: number;
}

function createBubbleNode(person: Person): SentimentBubbleNode {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "city-sentiment-bubble";
  el.hidden = true;
  el.dataset["orbitId"] = person.id;
  el.dataset["sentimentAgent"] = person.id;
  return { el, lastSentiment: "", lastTitle: "", lastTransform: "", lastOpacity: "" };
}

export function citySentimentOverlay(
  layer: HTMLElement,
  society: Society,
  ui: CityLabelUi,
  agentPose?: AgentPoseOf,
  sentimentsOf?: AgentSentimentsOf,
): (camera: SceneCamera, inside: LabelInside | null | undefined, reserved?: readonly Occupied[] | null) => void {
  const pool = new Map<string, SentimentBubbleNode>();
  const pane = layer.closest<HTMLElement>(".orbit-pane");

  const setCount = (n: number): void => {
    const text = String(n);
    if (pane && pane.dataset["visibleSentiments"] !== text) pane.dataset["visibleSentiments"] = text;
  };

  return (camera, inside, reserved) => {
    const enabled = ui.showSentiments !== false;
    const sentimentsMap = enabled ? sentimentsOf?.() : undefined;
    if (!enabled || !sentimentsMap) {
      if (!layer.hidden) layer.hidden = true;
      setCount(0);
      return;
    }
    if (layer.hidden) layer.hidden = false;

    const w = camera.w;
    const h = camera.h;
    const camScale = camera.scale;
    const followingId = pane?.dataset["following"] ?? null;
    const focusRadius = Math.min(w, h) * 0.44;
    const candidates: BubbleCandidate[] = [];

    for (const person of society.people) {
      const entry = sentimentsMap[person.id];
      if (!entry) continue;
      const focused = person.id === ui.selected || person.id === followingId;
      if (!entry.visible && !focused) continue;

      const pose = agentPose?.(person.id);
      if (!pose?.at || pose.offstage) continue;

      const inOpenFloor = Boolean(inside && pose.inside && pose.inside.id === inside.id && pose.inside.floor === inside.index);
      const outdoors = !pose.inside;
      if (!focused && !inOpenFloor && !outdoors) continue;

      const pScale = pose.scale ?? 1;
      const robotPx = 1.2 * pScale * camScale;
      if (!focused && robotPx < WALKER_NEAR_FULL_PX) continue;
      if (focused && !inOpenFloor && robotPx < WALKER_FAR_FULL_PX) continue;

      const [px = 0, py = 0, pz = 0] = pose.at;
      const lift = pose.posture === "sleeping" ? 0.85 : 1.72;
      const pt = camera.project([px, py + lift * pScale, pz]);
      if (pt.x < 16 || pt.y < 28 || pt.x > w - 16 || pt.y > h - 12) continue;

      const centerDist = Math.hypot(pt.x - w / 2, pt.y - h / 2);
      // Follow the crowd LOD rule: mid-zoom shows bubbles near the camera focus and followed agents.
      if (!focused && !inOpenFloor && robotPx < 9.5 && centerDist > focusRadius) continue;

      const bubbleScale = 0.78 + smooth(WALKER_NEAR_FULL_PX, 24, robotPx) * 0.4;
      const opacity = focused || inOpenFloor || robotPx >= 9.5
        ? 1
        : 0.65 + smooth(WALKER_NEAR_FULL_PX, 9.5, robotPx) * 0.35;
      const priority = focused ? 100 : inOpenFloor ? 70 : entry.intensity === "strong" ? 50 : 35;

      candidates.push({
        person,
        entry,
        x: pt.x,
        y: pt.y,
        scale: bubbleScale,
        priority,
        centerDist,
        focused,
        inOpenFloor,
        opacity,
      });
    }

    candidates.sort((a, b) => b.priority - a.priority || a.centerDist - b.centerDist);
    const maxCount = camScale >= 16 ? 12 : camScale >= 10 ? 9 : 6;
    const taken: Occupied[] = [...(reserved || [])];
    const shown = new Set<string>();
    let count = 0;

    for (const c of candidates) {
      if (!c.focused && count >= maxCount) continue;
      const bw = Math.round(BUBBLE_BASE_W * c.scale);
      const bh = Math.round(BUBBLE_BASE_H * c.scale);
      const pad = 4;
      const fits = (tx: number, ty: number): boolean =>
        !taken.some((b) => tx < b.x + b.w + pad && tx + bw > b.x - pad && ty < b.y + b.h + pad && ty + bh > b.y - pad);

      // Never cover the followed agent's label, resident pills or vitals badges: strictly require fits().
      const offsets: readonly [number, number][] = c.focused || c.inOpenFloor
        ? [
            [0, 0],
            [0, -14],
            [0, -24],
            [bw + 8, -4],
            [-(bw + 8), -4],
            [0, -(bh + 14)],
            [bw + 12, -(bh + 8)],
            [-(bw + 12), -(bh + 8)],
            [0, -(bh * 2 + 16)],
          ]
        : [
            [0, 0],
            [0, -14],
            [bw + 6, -2],
            [-(bw + 6), -2],
            [0, -(bh + 8)],
          ];

      let x = 0;
      let y = 0;
      let placed = false;
      for (const [dx, dy] of offsets) {
        const tx = Math.max(4, Math.min(w - bw - 4, Math.round(c.x - bw / 2 + dx)));
        const ty = Math.max(4, Math.min(h - bh - 4, Math.round(c.y - bh - 4 + dy)));
        if (fits(tx, ty)) {
          x = tx;
          y = ty;
          placed = true;
          break;
        }
      }
      if (!placed) continue;

      taken.push({ x, y, w: bw, h: bh });
      shown.add(c.person.id);
      count++;

      let node = pool.get(c.person.id);
      if (!node) {
        node = createBubbleNode(c.person);
        pool.set(c.person.id, node);
        layer.append(node.el);
      }

      const { el } = node;
      el.classList.toggle("is-focused", c.focused);
      if (node.lastSentiment !== c.entry.sentiment) {
        node.lastSentiment = c.entry.sentiment;
        el.dataset["sentiment"] = c.entry.sentiment;
        el.replaceChildren(createSentimentGlyph(c.entry.sentiment));
      }
      if (el.dataset["sentimentReason"] !== c.entry.reason) {
        el.dataset["sentimentReason"] = c.entry.reason;
      }

      const meta = SENTIMENT_META[c.entry.sentiment];
      const title = c.entry.reason
        ? `${c.person.name}: ${meta.label} (${c.entry.reason})`
        : `${c.person.name}: ${meta.label}`;
      if (node.lastTitle !== title) {
        node.lastTitle = title;
        el.title = title;
        el.setAttribute("aria-label", title);
      }

      // Position top-left of unscaled box so scaling around bottom-center (50% 100%) lands on (x, y, bw, bh).
      const baseLeft = Math.round(x + (bw - BUBBLE_BASE_W) / 2);
      const baseTop = Math.round(y + (bh - BUBBLE_BASE_H));
      const transform = `translate3d(${baseLeft}px,${baseTop}px,0) scale(${c.scale.toFixed(2)})`;
      if (node.lastTransform !== transform) {
        node.lastTransform = transform;
        el.style.transform = transform;
      }
      const opacity = c.opacity < 0.99 ? c.opacity.toFixed(2) : "";
      if (node.lastOpacity !== opacity) {
        node.lastOpacity = opacity;
        el.style.opacity = opacity;
      }
      if (el.hidden) el.hidden = false;
    }

    for (const [id, node] of pool) {
      if (!shown.has(id) && !node.el.hidden) node.el.hidden = true;
    }
    setCount(count);
  };
}
