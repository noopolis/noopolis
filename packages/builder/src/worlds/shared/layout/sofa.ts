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
  const { contacts } = fixtureSheet("sofa-seat");
  const forward = contacts.seat![2]!, back = forward - contacts.back![2]!, front = contacts.front![2]! - forward;
  const backTop = Math.round(1000 * (contacts.backTop![1]! - contacts.seat![1]!)) / 1000;
  const arm = Math.min(.13, width * .08), lane = (width - 2 * arm) / 2, pad = .1;
  const kit = kitSofa(m, x, z, width, top, heading, arm), draw: typeof box = kit ? () => {} : box;
  draw(0, -.05, FLOOR, width, top - FLOOR - pad, .74, "#a26c59");
  draw(0, -.28, top - pad, width, .59, .28, "#ce8c70");
  return [-1, 1].map(side => {
    draw(side * (width - arm) / 2, -.02, top - pad, arm, .23, .79, "#c7876b");
    const along = side * lane / 2;
    draw(along, forward, top - pad, lane - .025, pad, .46, "#e4a586");
    const [cx, cz] = centre(along, forward);
    return { at: [cx, top, cz], heading, aisleX: centre(side * (width / 2 - .13), .61)[0], posture: "seated",
      // The arm is on the cushion's outer side: the sitter's left (-Z) on the +along cushion.
      rest: { kind: "sofa", armrest: side > 0 ? -1 : 1, back, backTop, front, arm: lane / 2, armTop: .13 } };
  });
}
