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
import { createSentimentGlyph } from "./sentiment-glyphs.ts";

export type AgentSentimentsOf = () => Readonly<Record<string, LiveAgentSentiment>> | undefined;

const BUBBLE_BASE_W = 26;
const BUBBLE_BASE_H = 27; // 23px pill + 4px speech tail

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
      if (!focused && !inOpenFloor && robotPx < 9.5 && centerDist > focusRadius) continue;

      const bubbleScale = 0.78 + smooth(WALKER_NEAR_FULL_PX, 24, robotPx) * 0.4;
      const opacity = focused || inOpenFloor || robotPx >= 9.5
        ? 1
        : 0.65 + smooth(WALKER_NEAR_FULL_PX, 9.5, robotPx) * 0.35;
      const priority = focused ? 100 : inOpenFloor ? 70 : entry.intensity === "strong" ? 50 : 35;

      candidates.push({
        person, entry, x: pt.x, y: pt.y, scale: bubbleScale,
        priority, centerDist, focused, inOpenFloor, opacity,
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
