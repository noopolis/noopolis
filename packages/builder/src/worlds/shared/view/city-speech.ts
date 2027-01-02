// Speech bubbles over the agents who speak: the line, the speaker's first name and a tail to their head, placed clear of
// faces, cards, labels and each other, each keeping its spot while it is read. One bubble per speaker, their current
// line; the newest few keep their text and the older ones fade back. A bubble fades in only once its speaker is near
// enough to read and fades out as the camera pulls away: far out, talk lives only in the chat. With the speaker behind
// a closed roof or on another floor, a small talking sign stands in. Clicking either opens the speaker's profile. While
// a place's chat window is open no bubble shows: the overlay only says who is talking now, for the speaking marks.
import type { Person, Society } from "@noopolis/model";
import type { SceneCamera } from "../layout/index.ts";
import type { AgentPoseOf, CityLabelUi, LabelInside } from "./city-labels.ts";
import type { Occupied } from "./scene-labels.ts";
import { bubblesShown, FADE_MS, hasSpeech, nearEnough, onePerSpeaker, shownLines, type ShownLine } from "./city-speech-lines.ts";
import { placeSpeech, type SpeechBox, type SpeechSpot } from "./city-speech-place.ts";

// Robot head top and the bottom of its face, in body heights (robot-body-head.ts).
const HEAD_TOP = 1.18, FACE_BOTTOM = 0.72;
const HEAD_GAP_PX = 6, TAIL_PX = 7;
// Faces clear of bubbles are those of robots drawn at least this many pixels tall.
const TEXT_MIN_PX = 4;
// The most lines that keep their text at once; older ones shrink to a talking sign, so a busy room stays readable.
const MAX_TEXT = 3;
const SIGN_W = 24, SIGN_H = 18;

interface SpeechNode {
  el: HTMLButtonElement;
  leader: HTMLSpanElement;
  tail: HTMLSpanElement;
  w: number;
  h: number;
  last: string;
  /** Where it sat from its speaker's head when last placed: a fading line stays there instead of moving. */
  off?: { x: number; y: number };
}

/** A line to draw: `ax, ay` is where its tail goes, kept inside the view; `hx, hy` the speaker's head, which an `off`
 * speaker (out of view or under a card) has outside it, so the bubble waits at the edge and its line points there. */
interface Laid { s: Speaking; node: SpeechNode; key: string }

interface Speaking {
  line: ShownLine; person: Person; ax: number; ay: number; hx: number; hy: number; off: boolean; text: boolean; focused: boolean;
}

// A line said this far outside the view (in view widths) still shows at its edge; the followed speaker's always does.
const OFF_REACH = 0.5;
// Lines this long get a wider bubble rather than many short rows.
const LONG_LINE = 140;
// The cards that float over the world (the HUD, the session activity panel and its dock, the map dock, the replay
// banner), besides the inspector: a line under one could not be read.
const FLOATING = ".world-hud, .live-panel, .live-strip, .map-dock, .live-replay-banner";

const firstName = (person: Person): string => person.name.split(/\s+/)[0] || person.name;

function bubbleNode(line: ShownLine, person: Person, sign: boolean): SpeechNode {
  const el = document.createElement("button");
  el.type = "button";
  el.className = (sign ? "city-speech-bubble is-sign" : line.text.length > LONG_LINE ? "city-speech-bubble is-long" : "city-speech-bubble") + (line.note ? " is-note" : "");
  el.dataset["action"] = "select";
  el.dataset["id"] = person.id;
  el.dataset["tab"] = "about";
  el.dataset["speechAgent"] = person.id;
  el.dataset["speechLine"] = String(line.id);
  // Clicking opens the speaker's profile (data-action select) at this line (the event the profile listens for).
  el.addEventListener("click", () => window.dispatchEvent(new CustomEvent("noopolis-speech-open", { detail: { agent: person.id, text: line.text } })));
  const said = person.name + (line.note ? ": " : " says: ") + line.text;
  el.title = said;
  el.setAttribute("aria-label", said + (/[.!?…]$/.test(said) ? " " : ". ") + "Open " + person.name + "'s profile");
  const leader = document.createElement("span"), tail = document.createElement("span");
  leader.className = "city-speech-leader";
  tail.className = "city-speech-tail";
  if (sign) {
    const dots = document.createElement("span");
    dots.className = "city-speech-dots";
    dots.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
    el.append(dots, tail, leader);
  } else {
    const name = document.createElement("span"), text = document.createElement("span");
    name.className = "city-speech-name";
    name.textContent = firstName(person);
    text.className = "city-speech-text";
    text.textContent = line.text;
    el.append(name, text, tail, leader);
  }
  return { el, leader, tail, w: 0, h: 0, last: "" };
}

/** What the overlay drew: the boxes it took, who shows a line in a bubble (the sentiment bubbles stay clear of both)
 * and who is talking now in view, bubbles or not (their names light up, everyone else's dims). */
export interface SpeechDrawn { occupied: Occupied[]; speaking: ReadonlySet<string>; talking: ReadonlySet<string> }

/** Draws what agents say over the world each frame. */
export function citySpeechOverlay(layer: HTMLElement, society: Society, ui: CityLabelUi, agentPose?: AgentPoseOf):
  (camera: SceneCamera, inside: LabelInside | null | undefined, reserved?: readonly Occupied[] | null) => SpeechDrawn {
  const nodes = new Map<string, SpeechNode>();
  // Lines that found no room for their text: they stay talking signs until they go.
  const signed = new Set<number>();
  const pane = layer.closest<HTMLElement>(".orbit-pane");
  const people = new Map(society.people.map((person) => [person.id, person]));

  const cardBox = (card: Element | null | undefined): Occupied | null => {
    if (!(card instanceof HTMLElement) || card.hidden) return null;
    const a = card.getBoundingClientRect(), b = layer.getBoundingClientRect();
    return a.width ? { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height } : null;
  };

  // A bubble whose speaker went out of reading range fades out where it stands instead of vanishing.
  const fading = new Set<HTMLElement>();
  const drop = (key: string, fade = false): void => {
    const el = nodes.get(key)?.el;
    nodes.delete(key);
    if (!el) return;
    if (!fade) { el.remove(); return; }
    el.classList.add("is-leaving");
    fading.add(el);
    setTimeout(() => { el.remove(); fading.delete(el); if (!nodes.size && !fading.size) layer.hidden = true; }, FADE_MS);
  };
  // Speakers near enough to read, kept from frame to frame so the range has some give.
  const near = new Set<string>();

  // Puts each speaker's bubble (or sign) on the page and works out where it goes; a fading line stays where it was and
  // gives its room to the next.
  const lay = (
    speakers: readonly Speaking[], obstacles: readonly Occupied[], cards: readonly Occupied[], right: number, camera: SceneCamera,
  ): { shown: Laid[]; spots: SpeechSpot[] } => {
    const boxes: SpeechBox[] = [];
    const shown: Laid[] = [], fading: Laid[] = [];
    const firm = [...cards];
    for (const s of speakers) {
      const key = s.line.id + (s.text ? "" : ":sign");
      let node = nodes.get(key);
      if (!node) {
        node = bubbleNode(s.line, s.person, !s.text);
        nodes.set(key, node);
        layer.append(node.el);
        if (layer.hidden) layer.hidden = false;
        // Measured once, as it goes up: the line's box never changes after.
        node.w = s.text ? node.el.offsetWidth : SIGN_W;
        node.h = s.text ? node.el.offsetHeight : SIGN_H;
      }
      if (s.line.leaving && node.off) {
        fading.push({ s, node, key });
        // A fading line keeps its spot until it is gone, and nothing new goes over it.
        firm.push({ x: s.ax + node.off.x, y: s.ay + node.off.y, w: node.w, h: node.h });
      }
      else {
        const yields = s.text && !s.focused;
        boxes.push({ w: node.w, h: node.h, ax: s.ax, ay: s.ay, yields, ...(node.off ? { kept: node.off } : {}) });
        shown.push({ s, node, key });
      }
    }
    const spots = placeSpeech(boxes, obstacles, { w: camera.w, h: camera.h, right }, firm);
    for (const [i, { s, node }] of shown.entries()) node.off = { x: spots[i]!.x - s.ax, y: spots[i]!.y - s.ay };
    for (const f of fading) {
      spots.push({ x: f.s.ax + f.node.off!.x, y: f.s.ay + f.node.off!.y, fits: true });
      shown.push(f);
    }
    return { shown, spots };
  };

  return (camera, inside, reserved) => {
    const occupied: Occupied[] = [...(reserved || [])];
    const shows = bubblesShown(pane?.dataset["chatOpen"]);
    if (pane && pane.dataset["speechBubbles"] !== (shows ? "on" : "off")) pane.dataset["speechBubbles"] = shows ? "on" : "off";
    const quiet = (talking: ReadonlySet<string> = new Set()): SpeechDrawn => {
      if (!layer.hidden && !fading.size) layer.hidden = true;
      if (pane && pane.dataset["visibleSpeech"] !== "0") pane.dataset["visibleSpeech"] = "0";
      return { occupied, speaking: new Set(), talking };
    };
    if (!shows) for (const key of [...nodes.keys()]) drop(key);
    if (!hasSpeech() && !nodes.size) return quiet();
    const lines = onePerSpeaker(shownLines());
    const following = pane?.dataset["following"] ?? null;
    const faces: Occupied[] = [];
    const speakers: Speaking[] = [];
    const where = (id: string): { inView: boolean; px: number; x: number; y: number; face: Occupied } | null => {
      const pose = agentPose?.(id);
      if (!pose?.at || pose.offstage || (pose.posture === "sleeping" && !pose.awake)) return null;
      const scale = pose.scale ?? 1, [px = 0, py = 0, pz = 0] = pose.at;
      const top = camera.project([px, py + (pose.awake ? .65 : HEAD_TOP) * scale, pz]);
      const chin = camera.project([px, py + (pose.awake ? .2 : FACE_BOTTOM) * scale, pz]);
      const robotPx = 1.2 * scale * camera.scale;
      const inView = !pose.inside || Boolean(inside && pose.inside.id === inside.id && pose.inside.floor === inside.index);
      const half = Math.max(5, robotPx * 0.3);
      return { inView, px: robotPx, x: top.x, y: top.y, face: { x: top.x - half, y: top.y, w: half * 2, h: Math.max(6, chin.y - top.y) } };
    };

    // Every agent drawn on this view keeps its face clear.
    if (shows) for (const person of society.people) {
      const at = where(person.id);
      if (at?.inView && at.px >= TEXT_MIN_PX) faces.push(at.face);
    }
    const inspector = cardBox(document.querySelector("#inspector"));
    const cards = [inspector, ...[...(pane?.closest(".map-panel") ?? document).querySelectorAll(FLOATING)].map(cardBox)]
      .filter((box): box is Occupied => !!box);
    const right = inspector && inspector.x > camera.w / 2 ? Math.min(camera.w, inspector.x) - 4 : camera.w - 4;
    const reachX = camera.w * OFF_REACH, reachY = camera.h * OFF_REACH, EDGE = 8;
    const talking = new Set<string>();
    for (const line of lines) {
      const person = people.get(line.agent);
      const at = person && where(person.id);
      if (!person || !at) continue;
      if (!nearEnough(at.px, near.has(person.id))) { near.delete(person.id); continue; }
      near.add(person.id);
      if (!line.leaving && at.inView) talking.add(person.id);
      if (!shows) continue;
      const focused = person.id === following || (!following && person.id === ui.selected);
      const hx = at.x, hy = at.y - HEAD_GAP_PX - TAIL_PX;
      if (!focused && (hx < -reachX || hx > camera.w + reachX || hy < -reachY || hy > camera.h + reachY)) continue;
      let ax = Math.max(EDGE, Math.min(right - EDGE, hx));
      const ay = Math.max(EDGE, Math.min(camera.h - EDGE, hy));
      // A head under a floating card counts as out of view: its bubble waits at the card's nearer side.
      const card = cards.find((c) => ax > c.x && ax < c.x + c.w && ay > c.y && ay < c.y + c.h);
      if (card) ax = ax - card.x < card.x + card.w - ax ? card.x - EDGE : card.x + card.w + EDGE;
      const text = at.inView || focused;
      speakers.push({ line, person, ax, ay, hx, hy, off: ax !== hx || ay !== hy, text, focused });
    }
    for (const id of near) if (!lines.some((line) => line.agent === id)) near.delete(id);
    if (!shows) return quiet(talking);
    // The followed speaker and the newest lines keep their text; past the cap, older lines shrink to a talking sign.
    speakers.sort((a, b) => Number(b.focused) - Number(a.focused) || b.line.since - a.line.since);
    let texts = 0;
    for (const s of speakers) if (s.text && !s.focused && (++texts > MAX_TEXT || signed.has(s.line.id))) s.text = false;
    // Placed oldest first, so a line keeps its spot while it is read and a newer one fits around it.
    speakers.sort((a, b) => a.line.since - b.line.since);
    const obstacles = [...occupied, ...faces];
    let laid = lay(speakers, obstacles, cards, right, camera);
    // A line with no room left clear of the cards and the other bubbles shows as a talking sign until it goes.
    const misfits = laid.shown.filter(({ s }, i) => !laid.spots[i]!.fits && s.text);
    if (misfits.length) {
      for (const { s } of misfits) {
        signed.add(s.line.id);
        s.text = false;
      }
      laid = lay(speakers, obstacles, cards, right, camera);
    }
    const { shown, spots } = laid;
    for (const id of signed) if (!lines.some((line) => line.id === id)) signed.delete(id);
    // The newest line reads in full; the ones before it step back.
    const newest = Math.max(-Infinity, ...shown.filter(({ s }) => s.text && !s.line.leaving).map(({ s }) => s.line.since));

    const speaking = new Set<string>();
    shown.forEach(({ s, node }, i) => {
      const { x, y } = spots[i]!;
      const tailX = Math.max(10, Math.min(node.w - 10, s.hx - x));
      // A bubble lifted or pushed aside draws a thin line from its tail down to the head it belongs to; one below the
      // head (no room above) or waiting at the edge for a speaker out of view has no tail and points the way from its
      // top when the speaker is above it.
      const below = s.hy < y, untailed = s.off || below;
      const fromY = below ? 0 : node.h + (untailed ? 0 : TAIL_PX - 2);
      const dx = s.hx - (x + tailX), dy = s.hy - (y + fromY);
      const reach = Math.hypot(dx, dy);
      const order = shown.length - i, older = s.line.since < newest;
      const state = `${x},${y},${Math.round(tailX)},${Math.round(dx)},${Math.round(dy)},${s.line.leaving},${s.focused},${untailed},${order},${older}`;
      if (state !== node.last) {
        node.last = state;
        node.el.style.setProperty("--speech-order", String(order));
        node.el.style.transform = `translate3d(${x}px,${y}px,0)`;
        node.tail.style.left = `${Math.round(tailX)}px`;
        node.leader.hidden = reach < 4;
        if (reach >= 4) {
          node.leader.style.transform = `translate(${Math.round(tailX)}px,${fromY}px) rotate(${Math.atan2(dy, dx)}rad)`;
          node.leader.style.width = `${Math.round(reach)}px`;
        }
        node.el.classList.toggle("is-leaving", s.line.leaving);
        node.el.classList.toggle("is-focused", s.focused);
        node.el.classList.toggle("is-untailed", untailed);
        node.el.classList.toggle("is-older", older);
      }
      if (s.text) speaking.add(s.person.id);
      if (!s.line.leaving) occupied.push({ x, y, w: node.w, h: node.h });
    });
    const kept = new Set(shown.map(({ key }) => key));
    const up = new Set(lines.map((line) => line.id));
    // A line still up whose bubble left was dropped by distance: it fades. One that ended was already faded, and one its
    // speaker followed with a newer line goes at once, so their two bubbles never stand together.
    for (const key of [...nodes.keys()]) if (!kept.has(key)) drop(key, up.has(Number.parseInt(key, 10)));
    if (!nodes.size && !fading.size && !layer.hidden) layer.hidden = true;
    if (pane) {
      const count = String(speaking.size);
      if (pane.dataset["visibleSpeech"] !== count) pane.dataset["visibleSpeech"] = count;
    }
    return { occupied, speaking, talking };
  };
}
