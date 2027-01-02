import { expect, it } from "vitest";
import { HEAD_GAP_PX } from "./person-tags.ts";
import { placeLabel, type Occupied } from "./scene-labels.ts";

// A label as placeLabel reads it: its size, whether it shows, its class names and where it was moved to.
function tag(w: number, h: number): HTMLElement {
  const el = { offsetWidth: w, offsetHeight: h, hidden: true, textContent: "Mara", style: { transform: "" }, classList: { contains: () => false } };
  return el as unknown as HTMLElement;
}
const at = (el: HTMLElement): [number, number] => {
  const [, x = "NaN", y = "NaN"] = /translate\((-?[\d.]+)px,(-?[\d.]+)px\)/.exec(el.style.transform) ?? [];
  return [Number(x), Number(y)];
};
const view = { w: 800, h: 600 };

it("a name over a head is centred on it, its bottom a fixed gap above the top of the head", () => {
  const el = tag(60, 20);
  placeLabel(el, { x: 300, y: 250 }, view, [], { person: true, head: true });
  const [x, y] = at(el);
  expect(el.hidden).toBe(false);
  expect(x + 60 / 2).toBe(300);
  expect(y + 20 + HEAD_GAP_PX).toBe(250);
});

it("a name whose spot is taken rises straight up, still centred, and never steps beside the head", () => {
  const first = tag(60, 20), second = tag(60, 20), taken: Occupied[] = [];
  placeLabel(first, { x: 300, y: 250 }, view, taken, { person: true, head: true });
  placeLabel(second, { x: 302, y: 252 }, view, taken, { person: true, head: true });
  const [x, y] = at(second);
  expect(second.hidden).toBe(false);
  expect(x + 30).toBe(302);
  expect(y).toBeLessThan(at(first)[1]);
});

it("the indoor floor picker reserves an edge away from the toolbar, names and playback bar", () => {
  for (const [w, h] of [[360, 676], [384, 720], [1440, 844]] as const) {
    const picker = tag(160, 40), name = tag(58, 20);
    const occupied = [{ x: 0, y: 0, w, h: 60 }, { x: 0, y: h - 96, w, h: 96 }];
    placeLabel(picker, { x: 0, y: 0 }, { w, h }, occupied, { edge: true, anchor: 0 });
    const [x, y] = at(picker);
    expect(picker.hidden).toBe(false);
    expect(x).toBe(w - 170);
    expect(y).toBeGreaterThan(60);
    if (w <= 480) expect(y + 40).toBe(h - 116);
    else expect(y + 40).toBeLessThan(h / 3);
    placeLabel(name, { x: x + 80, y: y + 32 }, { w, h }, occupied, { person: true });
    expect(name.hidden || at(name)[1] + 20 <= y).toBe(true);
  }
});
