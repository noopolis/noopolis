// What a picture was drawn with is judged with that picture, whatever is drawn before its display frame has come.
import assert from "node:assert/strict";
import { DepthTexture, BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, WebGLRenderTarget, type WebGLRenderer } from "three";
import { onTestFinished, test, vi } from "vitest";
import { detailPressure, pinLook, pinQuality } from "../../core/index.ts";
import { AxisCamera } from "./axis-camera.ts";
import { MotionLevel } from "./motion-level.ts";
import { noteFrame, openDetail, streetPixelRatio, takePicture } from "./quality.ts";
import { StillLayer } from "./still-layer.ts";

let visits = 0;

/** A page of one display: what waits for its next frame runs in the order it was asked for. */
function page() {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { webdriver: true });
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("devicePixelRatio", 2);
  let waiting: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => waiting.push(run));
  const judged: [how: string, gap: number][] = [], abort = new AbortController();
  for (const how of ["note", "stood"] as const) {
    const real = MotionLevel.prototype[how] as (...all: unknown[]) => void;
    vi.spyOn(MotionLevel.prototype, how).mockImplementation(function (this: MotionLevel, ...all: unknown[]) { judged.push([how, Math.round(all[1] as number)]); real.apply(this, all); });
  }
  onTestFinished(() => { abort.abort(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); pinLook(null); pinQuality(null); });
  openDetail(`city ${visits++}`);
  /** The next display frame comes after `ms`. */
  const display = (ms = 16): void => { vi.advanceTimersByTime(ms); const now = waiting; waiting = []; for (const run of now) run(performance.now()); };

  /** A street view with its own kept city. Its scene is what the page leaves of the window. */
  const street = (h = 926, closed = abort.signal) => {
    const target = new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1) });
    let bound: WebGLRenderTarget | null = target, place = 0;
    const renderer = { domElement: { addEventListener() {}, removeEventListener() {} }, getRenderTarget: () => bound, setRenderTarget: (next: WebGLRenderTarget | null) => { bound = next; }, render() {} } as unknown as WebGLRenderer;
    const layer = new StillLayer(renderer), camera = new AxisCamera(), city = new Mesh(new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3)), new MeshBasicMaterial());
    let pan = 0, scale = 1;
    const repaint = vi.fn(), ratioOf = streetPixelRatio(repaint, closed), resize = (high: number): void => { h = high; }, drag = (): void => { pan++; }, zoom = (to: number): void => { scale = to; };
    const ask = (): number => ratioOf({ w: 1512, h, scale, ox: pan, oy: 0, right: [1, 0, 0], down: [0, 1, 0], front: [0, 0, 1] });
    /** Draws a picture as the renderer does, `anew` with another thing in the city. */
    const draw = (anew = false): { ratio: number; stood: boolean } => {
      const ratio = ask(), picture = takePicture();
      noteFrame(performance.now(), picture);
      target.setSize(1512 * ratio, h * ratio);
      let drawn = 0;
      layer.paint([city], 1, camera, [anew ? ++place : place], (objects) => { drawn += objects.length; });
      const stood = !drawn;
      if (picture) picture.stood = stood;
      return { ratio, stood };
    };
    return { ask, draw, repaint, resize, drag, zoom };
  };
  return { display, judged, street, abort, soon: (run: () => void) => { requestAnimationFrame(run); } };
}

test.each(["before", "after"] as const)("the next picture is drawn %s the last one is judged: each is judged by its own", (order) => {
  const { display, judged, street, soon } = page(), { draw } = street();
  for (let i = 0; i < 3; i++) { draw(); display(); }
  const seen: boolean[] = [];
  judged.length = 0;
  // The city runs: each picture asks for the next one, first or last. An older city stands in for some of them.
  const run = (left: number): void => {
    if (left && order === "before") soon(() => run(left - 1));
    seen.push(draw(left % 4 === 0).stood);
    if (left && order === "after") soon(() => run(left - 1));
  };
  run(11);
  for (let i = 0; i < 12; i++) display(16 + i);
  assert.ok(seen.some((stood, i) => stood && seen[i + 1] === false) && seen.some((stood, i) => !stood && seen[i + 1]), "one of each before the other");
  assert.deepEqual(judged, seen.map((stood, i) => [stood ? "stood" : "note", 16 + i]), "each by its own drawing and its own display frame");
});

test.each(["kept", "whole"] as const)("another view beside it, with the %s one drawn last, neither hides an older city from its pause nor lends it one", (last) => {
  const { display, street } = page(), views = { kept: street(), whole: street() }, { kept, whole } = views;
  const draw = { kept: () => kept.draw(), whole: () => whole.draw(true) }, first = last === "kept" ? "whole" : "kept";
  let stood = {};
  for (let i = 0; i < 4; i++) { stood = { [first]: draw[first]().stood, [last]: draw[last]().stood }; display(); }
  assert.deepEqual(stood, { kept: true, whole: false });
  kept.repaint.mockImplementation(() => { assert.equal(kept.draw().stood, false, "a city of its own time"); });
  for (let i = 0; i < 300; i++) display();
  assert.deepEqual([kept.repaint.mock.calls.length, whole.repaint.mock.calls.length], [1, 0], "one refresh, and only where an older city was shown");
});

test("a picture that is asked for and not painted leaves the older city of the last one on the canvas", () => {
  const { display, street } = page(), { ask, draw, repaint } = street();
  for (let i = 0; i < 3; i++) { draw(); display(); }
  assert.ok(draw().stood);
  ask();
  repaint.mockImplementation(() => { draw(); });
  for (let i = 0; i < 300; i++) display();
  assert.equal(repaint.mock.calls.length, 1);
});

test.each([["when it stops", 1], ["and its last picture was not painted either", 2]] as const)("a view that cannot paint asks once for its whole city, not each second, %s", (_, unpainted) => {
  const { display, street } = page(), { ask, draw, repaint } = street();
  for (let i = 0; i < 3; i++) { draw(); display(); }
  assert.ok(draw().stood);
  for (let i = 1; i < unpainted; i++) ask();
  // As the renderer does without a size, or while a hall is held: it takes the picture and paints nothing.
  const refuse = (): void => { ask(); takePicture(); };
  repaint.mockImplementation(refuse);
  for (let i = 0; i < 400; i++) display();
  assert.equal(repaint.mock.calls.length, 1, "within six seconds");
  // It can paint again: its pictures are judged as before, and an older city is made whole once more.
  repaint.mockImplementation(() => { draw(); });
  for (let i = 0; i < 40 && !draw().stood; i++) display();
  for (let i = 0; i < 400; i++) display();
  assert.equal(repaint.mock.calls.length, 2);
});

test.each([["city", () => openDetail("another city")], ["display", () => vi.stubGlobal("devicePixelRatio", 1)]] as const)("another %s drops what was still to be judged, and the next picture is judged by itself", (_, change) => {
  const { display, judged, street } = page(), { draw } = street();
  for (let i = 0; i < 3; i++) { draw(); display(); }
  judged.length = 0;
  assert.ok(draw().stood);
  change();
  display();
  assert.deepEqual(judged, []);
  assert.ok(!draw(true).stood);
  display(17);
  assert.deepEqual(judged, [["note", 17]]);
});

test.each(["held", "closed"] as const)("a picture that was asked for and not painted, its view %s, is nobody else's", (how) => {
  const { display, judged, street } = page(), closed = new AbortController(), { ask } = street(926, closed.signal);
  ask();
  if (how === "held") takePicture(); else closed.abort(); // A painter takes it and paints nothing, or never comes to it.
  noteFrame(performance.now()); // Another engine, which asks for no street picture.
  display();
  const next = street(); // And another street, whose first picture is its own.
  assert.equal(takePicture(), undefined);
  next.draw(true);
  display(17);
  assert.deepEqual(judged, [["note", 17]]);
});

test.each([[926, 2], [982, 1]] as const)("in one window the size of the scene decides whether a kept city makes a soft view sharp again: %i high", (h, back) => {
  const { display, street } = page(), { draw } = street(h);
  let ratio = 2;
  for (let i = 0; i < 60 && ratio === 2; i++) { ({ ratio } = draw(true)); display(50); }
  assert.equal(ratio, 1, "too heavy to draw whole");
  for (let i = 0; i < 4; i++) { ({ ratio } = draw()); display(); }
  assert.equal(draw().ratio, back);
});

/** A window that changes its size is drawn again in the same display frame, after the picture that is still to be judged. */
const sizes = [["to another size", (h: number) => [h - 20]], ["to another size and back", (h: number) => [h - 20, h]]] as const;

test.each(sizes)("a slow picture of a drag says nothing about the window that changed %s after it", (_, to) => {
  const { display, judged, street } = page(), { draw, drag, resize } = street(400);
  for (let i = 0; i < 3; i++) { drag(); assert.equal(draw(true).ratio, 2); display(); }
  drag(); draw(true);
  for (const h of to(400)) { resize(h); draw(true); }
  judged.length = 0;
  display(200);
  assert.deepEqual(judged, [["note", 200]], "one measurement for one display frame, however often it was drawn");
  for (let i = 0; i < 4; i++) { drag(); assert.equal(draw(true).ratio, 2, `${i} late pictures of its own are no reason`); display(120); }
  drag(); assert.equal(draw(true).ratio, 1, "and more of them still are");
});

test.each(sizes)("a stall at rest does not make the window soft that changed %s after it", (_, to) => {
  const { display, street } = page(), { draw, resize } = street();
  draw(true);
  for (const h of to(926)) { resize(h); draw(true); }
  display(1450);
  draw(true); display(60);
  assert.equal(draw(true).ratio, 2);
});

test.each([["again in the same display frame at its size", 1], ["in the next display frame at another size", 2]] as const)("a slow picture of a drag is followed by one %s: ratio %i", (next, ratio) => {
  const { display, street } = page(), { draw, drag, resize } = street(400);
  for (let i = 0; i < 3; i++) { drag(); draw(true); display(); }
  drag(); draw(true);
  if (ratio === 1) draw(true);
  display(200);
  if (ratio === 2) resize(380);
  for (let i = 0; i < 3; i++) { drag(); draw(true); display(120); }
  drag(); assert.equal(draw(true).ratio, ratio, next);
});

test("what is too slow over the whole city says nothing about a street, and is remembered over the city", () => {
  const { display, street } = page(), { draw, drag, zoom } = street(400), stop = (): void => { for (let i = 0; i < 20; i++) { draw(true); display(); } };
  const move = (ms: number): number => { let ratio = 0; for (let i = 0; i < 12; i++) { drag(); ({ ratio } = draw(true)); display(ms); } return ratio; };
  assert.equal(move(50), 1);
  stop(); zoom(16); stop();
  assert.equal(move(16), 2);
  stop(); zoom(1); stop();
  drag(); assert.equal(draw(true).ratio, 1);
});

test("whole pictures in time at rest let a street move sharp, and not the whole city", () => {
  const { display, street } = page(), { draw, drag, zoom } = street(926), stop = (): void => { for (let i = 0; i < 100; i++) { draw(true); display(); } };
  stop(); drag();
  assert.equal(draw(true).ratio, 1, "the city");
  zoom(16); stop(); drag();
  assert.equal(draw(true).ratio, 2, "a street");
});

test("an older city that stood in before the window changed its size leaves the new one sharp, and its pause gets one whole picture", () => {
  const { display, street } = page(), { draw, repaint, resize } = street();
  for (let i = 0; i < 4; i++) { draw(); display(); }
  assert.ok(draw().stood);
  resize(900);
  draw(true);
  display(200);
  for (let i = 0; i < 4; i++) { assert.equal(draw().ratio, 2); display(); }
  assert.ok(draw().stood);
  repaint.mockImplementation(() => { draw(true); });
  for (let i = 0; i < 300; i++) display();
  assert.equal(repaint.mock.calls.length, 1);
});

test("a machine that is too slow with the fewest pixels still gives up detail while its window changes its size", () => {
  const { display, street } = page(), { draw, drag, resize } = street();
  assert.equal(detailPressure.strain, 0);
  for (let i = 0; i < 40; i++) { drag(); assert.equal(draw(true).ratio, i ? 1 : 2); resize(926 - i % 2); draw(true); display(100); }
  assert.equal(detailPressure.strain, 1);
});
