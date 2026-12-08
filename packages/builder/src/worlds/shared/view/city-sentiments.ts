// Floating speech bubbles showing one built-in emoji glyph for an agent's current sentiment.
// Follows the crowd LOD rule (hidden when far, full detail near the camera focus and followed agents),
// anchors to the robot's head top with a fixed screen-pixel gap, never floats indoor bubbles over
// closed roofs, never covers labels or vitals badges, and renders identical vector glyphs on every OS.
import type { Person, Society } from "@noopolis/model";
import { smooth } from "../../contract/live-frame.ts";
import { SENTIMENT_META, type AgentSentiment, type LiveAgentSentiment } from "../../contract/live-sentiment.ts";
import type { SceneCamera } from "../layout/scene-camera.ts";
import { WALKER_FAR_FULL_PX, WALKER_NEAR_FULL_PX } from "../layout/walker-markers.ts";
import type { AgentPoseOf, CityLabelUi, LabelInside } from "./city-labels.ts";
import type { Occupied } from "./scene-labels.ts";
import { createSentimentGlyph } from "./sentiment-glyphs.ts";
import { hasVoices, voiceExtraHeight, voiceOf, voiceWidth } from "./city-voices.ts";

export type AgentSentimentsOf = () => Readonly<Record<string, LiveAgentSentiment>> | undefined;

const BUBBLE_BASE_W = 26;
const PILL_BASE_H = 23;
const TAIL_BASE_H = 4;
const BUBBLE_BASE_H = PILL_BASE_H + TAIL_BASE_H;
// Robot helmet crown is y = 0.933 + 0.184 = 1.117 and aerial tip ~1.22 (robot-body-head.ts:16,143).
const ROBOT_HEAD_TOP = 1.18;
const SLEEPING_HEAD_TOP = 0.65;
const HEAD_GAP_PX = 4;
// Caps how long an unchanged bubble stays on screen during slow 1x playback (never expires while paused).
const MAX_PLAYING_WALL_MS = 5500;

interface SentimentBubbleNode {
  el: HTMLButtonElement;
  lastSentiment: AgentSentiment | "";
  lastVoice: string;
  lastTitle: string;
  lastTransform: string;
  lastOpacity: string;
}

interface WallDisplayTrack {
  changedAtTick: number;
  sentiment: AgentSentiment;
  shownAtMs: number;
}

interface BubbleCandidate {
  person: Person;
  entry: LiveAgentSentiment;
  voice: string | undefined;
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
  return { el, lastSentiment: "", lastVoice: "", lastTitle: "", lastTransform: "", lastOpacity: "" };
}

export function citySentimentOverlay(
  layer: HTMLElement,
  society: Society,
  ui: CityLabelUi,
  agentPose?: AgentPoseOf,
  sentimentsOf?: AgentSentimentsOf,
): (camera: SceneCamera, inside: LabelInside | null | undefined, reserved?: readonly Occupied[] | null) => void {
  const pool = new Map<string, SentimentBubbleNode>();
  const wallTrack = new Map<string, WallDisplayTrack>();
  const pane = layer.closest<HTMLElement>(".orbit-pane");

  // The HUD card and the inspector float over the canvas; a narrator line placed under one could not be read.
  const cardBox = (card: HTMLElement | null | undefined): Occupied | null => {
    if (!card || card.hidden) return null;
    const a = card.getBoundingClientRect(), b = layer.getBoundingClientRect();
    return a.width ? { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height } : null;
  };

  const setCount = (n: number): void => {
    const text = String(n);
    if (pane && pane.dataset["visibleSentiments"] !== text) pane.dataset["visibleSentiments"] = text;
  };

  return (camera, inside, reserved) => {
    const enabled = ui.showSentiments !== false;
    const sentimentsMap = enabled ? sentimentsOf?.() : undefined;
    const voices = hasVoices();
    if (!voices && (!enabled || !sentimentsMap)) {
      if (!layer.hidden) layer.hidden = true;
      setCount(0);
      return;
    }
    if (layer.hidden) layer.hidden = false;

    const w = camera.w;
    const h = camera.h;
    const camScale = camera.scale;
    const followingId = pane?.dataset["following"] ?? null;
    const currentTick = Number(pane?.dataset["liveTick"] ?? "0");
    const nowMs = typeof performance !== "undefined" ? performance.now() : 0;
    const focusRadius = Math.min(w, h) * 0.44;
    const candidates: BubbleCandidate[] = [];
    const hud = voices ? cardBox(pane?.querySelector<HTMLElement>(".world-hud")) : null;
    const inspector = voices ? cardBox(document.querySelector<HTMLElement>("#inspector")) : null;
    const right = inspector && inspector.x > w / 2 ? Math.min(w, inspector.x) : w;

    for (const person of society.people) {
      const voice = voices ? voiceOf(person.id) : undefined;
      const felt = sentimentsMap?.[person.id];
      // A narrator line takes the bubble while it is fresh, with or without a sentiment.
      const entry: LiveAgentSentiment | undefined = voice
        ? { sentiment: felt?.sentiment ?? "happy", visible: true, changedAtTick: currentTick, untilTick: currentTick, intensity: "strong", reason: "" }
        : felt;
      if (!entry) {
        wallTrack.delete(person.id);
        continue;
      }
      const focused = person.id === followingId || (person.id === ui.selected && !followingId);

      // Wall-clock cap for slow 1x playback so unchanged bubbles hide after ~5.5 s while ticks advance,
      // while paused/sought ticks (currentTick === changedAtTick) remain deterministic.
      let visibleNow = entry.visible;
      if (visibleNow && !voice) {
        let track = wallTrack.get(person.id);
        if (!track || track.changedAtTick !== entry.changedAtTick || track.sentiment !== entry.sentiment) {
          track = { changedAtTick: entry.changedAtTick, sentiment: entry.sentiment, shownAtMs: nowMs };
          wallTrack.set(person.id, track);
        } else if (!focused && currentTick > entry.changedAtTick && nowMs - track.shownAtMs > MAX_PLAYING_WALL_MS) {
          visibleNow = false;
        }
      } else {
        wallTrack.delete(person.id);
      }
      if (!visibleNow && !focused) continue;

      const pose = agentPose?.(person.id);
      if (!pose?.at || pose.offstage) continue;

      const inOpenFloor = Boolean(inside && pose.inside && pose.inside.id === inside.id && pose.inside.floor === inside.index);
      const outdoors = !pose.inside;
      // Only show indoor bubbles when that floor is open; never float indoor bubbles over closed roofs.
      if (!outdoors && !inOpenFloor && !(voice && focused)) continue;
      if (pose.posture === "sleeping" && entry.sentiment !== "tired") continue;

      const pScale = pose.scale ?? 1;
      const robotPx = 1.2 * pScale * camScale;
      if (!focused && robotPx < WALKER_NEAR_FULL_PX) continue;
      if (focused && !inOpenFloor && robotPx < WALKER_FAR_FULL_PX) continue;

      const [px = 0, py = 0, pz = 0] = pose.at;
      const headTop = pose.posture === "sleeping" ? SLEEPING_HEAD_TOP : ROBOT_HEAD_TOP;
      const pt = camera.project([px, py + headTop * pScale, pz]);
      if (pt.x < 16 || pt.y < 28 || pt.x > w - 16 || pt.y > h - 12) continue;

      const centerDist = Math.hypot(pt.x - w / 2, pt.y - h / 2);
      if (!focused && !inOpenFloor && robotPx < 9.5 && centerDist > focusRadius) continue;

      const bubbleScale = 0.78 + smooth(WALKER_NEAR_FULL_PX, 24, robotPx) * 0.4;
      const opacity = focused || inOpenFloor || robotPx >= 9.5
        ? 1
        : 0.65 + smooth(WALKER_NEAR_FULL_PX, 9.5, robotPx) * 0.35;
      const priority = focused ? 100 : voice ? 80 : inOpenFloor ? 70 : entry.intensity === "strong" ? 50 : 35;

      candidates.push({
        person, entry, voice, x: pt.x, y: pt.y, scale: bubbleScale,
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
      const bw = Math.round((c.voice ? voiceWidth(c.voice) : BUBBLE_BASE_W) * c.scale);
      const bh = Math.round((BUBBLE_BASE_H + (c.voice ? voiceExtraHeight(c.voice) : 0)) * c.scale);
      const pad = 4;
      const fits = (tx: number, ty: number): boolean =>
        !(c.voice && (tx + bw > right - 4 || (hud && tx < hud.x + hud.w && tx + bw > hud.x && ty < hud.y + hud.h && ty + bh > hud.y))) && !taken.some((b) => tx < b.x + b.w + pad && tx + bw > b.x - pad && ty < b.y + b.h + pad && ty + bh > b.y - pad);

      // Anchor tail tip HEAD_GAP_PX above head top; strictly require fits() so labels and vitals stay clear.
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
        const ty = Math.max(4, Math.min(h - bh - 4, Math.round(c.y - bh - HEAD_GAP_PX + dy)));
        if (fits(tx, ty)) {
          x = tx;
          y = ty;
          placed = true;
          break;
        }
      }
      if (!placed && c.voice) {
        // A narrator line is what the viewer asked to hear: it sits above the head even when labels crowd it.
        x = Math.max(4, Math.min(right - bw - 4, Math.round(c.x - bw / 2)));
        y = Math.max(4, Math.round(c.y - bh - HEAD_GAP_PX - 14));
        if (hud && x < hud.x + hud.w && y < hud.y + hud.h) x = Math.min(right - bw - 4, hud.x + hud.w + 6);
        placed = true;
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
      const voiceText = c.voice ?? "";
      if (node.lastSentiment !== c.entry.sentiment || node.lastVoice !== voiceText) {
        node.lastSentiment = c.entry.sentiment;
        node.lastVoice = voiceText;
        el.dataset["sentiment"] = c.entry.sentiment;
        el.classList.toggle("is-voice", voiceText !== "");
        if (voiceText) {
          el.dataset["voice"] = voiceText;
          const line = document.createElement("span");
          line.className = "city-voice-line";
          line.textContent = voiceText;
          el.replaceChildren(line);
        } else {
          delete el.dataset["voice"];
          el.replaceChildren(createSentimentGlyph(c.entry.sentiment));
        }
      }
      if (el.dataset["sentimentReason"] !== c.entry.reason) {
        el.dataset["sentimentReason"] = c.entry.reason;
      }

      const meta = SENTIMENT_META[c.entry.sentiment];
      const title = c.voice
        ? `${c.person.name}: ${c.voice}`
        : c.entry.reason
        ? `${c.person.name}: ${meta.label} (${c.entry.reason})`
        : `${c.person.name}: ${meta.label}`;
      if (node.lastTitle !== title) {
        node.lastTitle = title;
        el.title = title;
        el.setAttribute("aria-label", title);
      }

      // Align scaled tail tip (baseTop + PILL_BASE_H + TAIL_BASE_H * scale) to bottom of (x, y, bw, bh).
      const baseLeft = c.voice ? x : Math.round(x + (bw - BUBBLE_BASE_W) / 2);
      const baseTop = Math.round(y + bh - PILL_BASE_H - TAIL_BASE_H * c.scale);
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
