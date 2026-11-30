// Moves each node button over the box its drawing covers and places the captions that fit.
import { placeLabels, type LabelNode } from "../layout/orbit-layout.ts";
import type { DrawnNode } from "../three/orbit-frame.ts";

let measure: CanvasRenderingContext2D | null | undefined;
// Caption widths from the caption font, measured off screen since the world canvas is WebGL.
function textWidth(font: string, text: string): number {
  measure ??= document.createElement("canvas").getContext("2d");
  if (!measure) return text.length * 7;
  measure.font = font;
  return measure.measureText(text).width;
}

export function placeNodes(frame: { visible: DrawnNode[] }, elements: Map<string, HTMLElement>, w: number, h: number,
  fallback: Element): void {
  const visibleIds = new Set(frame.visible.map((n) => n.id));
  for (const [id, el] of elements) el.hidden = !visibleIds.has(id);
  const first = elements.values().next().value?.lastElementChild;
  const type = getComputedStyle(first ?? fallback);
  const font = type.fontSize + " " + type.fontFamily;
  const lineHeight = parseFloat(type.lineHeight) || parseFloat(type.fontSize) * 1.1;
  const labelled: LabelNode[] = [];
  for (const n of frame.visible) {
    const el = elements.get(n.id);
    if (!el) continue;
    const { body } = n, person = n.type === "person";
    el.style.transform = "translate(" + body.x + "px," + body.y + "px)";
    el.style.width = body.w + "px";
    el.style.height = body.h + "px";
    el.style.zIndex = String(500 + Math.round(n.z));
    el.classList.toggle("is-active", n.active);
    const titleWidth = textWidth((person ? "550 " : "650 ") + font, n.entry.node.name) + 12;
    const detailsWidth = person ? 0 : textWidth(font, el.lastElementChild?.lastElementChild?.textContent ?? "") + 12;
    labelled.push({
      ...n,
      labelWidth: Math.min(w - 4, 158, Math.ceil(Math.max(titleWidth, detailsWidth))),
      labelHeight: Math.ceil(person ? lineHeight + 5 : 2 * lineHeight + 5),
    });
  }
  const labels = placeLabels(labelled, w, h);
  for (const n of frame.visible) {
    const caption = elements.get(n.id)?.lastElementChild, box = labels.get(n.id);
    if (!(caption instanceof HTMLElement)) continue;
    caption.hidden = !box;
    if (!box) continue;
    caption.style.left = box.x - n.body.x + "px";
    caption.style.top = box.y - n.body.y + "px";
    caption.style.width = box.w + "px";
    caption.style.height = box.h + "px";
  }
}
