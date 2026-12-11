// Lay out the frame and both cushions in the sofa's own axes. Each cushion supplies its sitter's origin.
import type { MeshSink } from "./city-solids.ts";
import type { HomePlace } from "./home-place.ts";
import { FLOOR } from "./furniture.ts";
import { kitSofa } from "./kit-furnish.ts";
import { fixtureSheet } from "./interior-kit.ts";

export function sofa(m: MeshSink, x: number, z: number, width: number, top: number, heading: number): HomePlace[] {
  const c = Math.cos(heading), s = Math.sin(heading), yaw = heading - Math.PI / 2;
  const centre = (along: number, forward: number) => [x + along * s + forward * c, z - along * c + forward * s] as const;
  const box = (along: number, forward: number, y: number, w: number, h: number, d: number, colour: string) => {
    const [cx, cz] = centre(along, forward);
    m.box(cx, y, cz, w, h, d, colour, yaw);
  };
  const cushion = fixtureSheet("sofa-seat"), armSheet = fixtureSheet("sofa-arm");
  const [, height = .44, forward = .1] = cushion.contacts["seat"]!, sy = (top - FLOOR) / height;
  const arm = armSheet.size[0]!, lane = (width - 2 * arm) / 2, pad = .1, depth = cushion.size[2]!;
  const back = forward - (cushion.contacts["back"]?.[2] ?? -depth * .2);
  const front = (cushion.contacts["front"]?.[2] ?? depth / 2) - forward;
  const armTop = (Math.max(armSheet.size[1]!, armSheet.contacts["armrest"]![1]!) - height) * sy;
  const kit = kitSofa(m, centre(0, 0)[0], centre(0, 0)[1], width, top, heading), draw: typeof box = kit ? () => {} : box;
  draw(0, -.05, FLOOR, width, top - FLOOR - pad, .74, "#a26c59");
  draw(0, -.28, top - pad, width, .59, .28, "#ce8c70");
  return [-1, 1].map(side => {
    draw(side * (width - arm) / 2, -.02, top - pad, arm, .23, .79, "#c7876b");
    const along = side * lane / 2;
    draw(along, forward, top - pad, lane - .025, pad, .46, "#e4a586");
    const [cx, cz] = centre(along, forward);
    return { at: [cx, top, cz], heading, aisleX: centre(side * (width / 2 - .13), .61)[0], posture: "seated",
      // The arm is on the cushion's outer side: the sitter's left (-Z) on the +along cushion.
      rest: { kind: "sofa", armrest: side > 0 ? -1 : 1, back, backTop: (cushion.size[1]! - height) * sy, front, arm: lane / 2, armTop } };
  });
}
