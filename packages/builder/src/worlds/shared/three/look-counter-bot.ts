// The counter barista robot: a body built into a café counter (barista frame, barista-gait.ts). A fixed column rises
// behind the counter to a torso with a sensor head and two jointed arms held out over the counter top: upper arms
// to x 0.17, forearms from x 0.19, a portafilter in the left gripper and a milk jug in the right. No wheels, no legs.
import { ball, illuminated, tinted, type MeshSink } from "./look-kit.ts";

const dark = "#2b3133", steel = "#bfc6c8", white = "#e9ecec", visor = illuminated("#8fe3ff"), wood = "#3b2a20";

export function counterBot(m: MeshSink, near: boolean): void {
  m.box(0, 0, 0, .3, .55, .3, dark);
  m.box(0, .53, 0, .34, .04, .32, steel);
  m.box(0, .57, 0, .32, .27, .3, tinted);
  // The chest panel stands proud of the torso's front (x .16), never in its plane, so the two never fight for depth.
  m.box(.168, .62, 0, .012, .14, .18, dark);
  m.box(0, .84, 0, .08, .03, .08, dark);
  ball(m, 0, .94, 0, .12, .075, .12, white, near ? 10 : 6);
  m.box(.1, .915, 0, .03, .035, .15, visor);
  for (const side of [-1, 1]) {
    const z = side * .24;
    m.box(0, .74, side * .205, .12, .12, .07, steel);
    m.box(.085, .77, z, .17, .065, .065, tinted);
    m.box(.16, .765, z, .04, .075, .075, dark);
    m.box(.29, .765, z, .2, .055, .055, tinted);
    for (const finger of [-1, 1]) m.box(.425, .755, z + finger * .022, .06, .03, .012, steel);
  }
  // Left: the portafilter's basket and handle; right: the steel milk jug.
  m.box(.42, .73, -.24, .07, .025, .07, steel);
  m.box(.4, .74, -.29, .025, .02, .07, wood);
  m.box(.42, .66, .24, .06, .085, .06, steel);
  if (!near) return;
  for (const side of [-1, 1]) m.box(.178, .7, side * .06, .006, .025, .025, illuminated("#ffb35c"));
  m.box(.455, .7, .24, .02, .02, .015, steel);
}
