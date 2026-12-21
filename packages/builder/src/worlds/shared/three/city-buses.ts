// City buses at their real size: a 12 m low-floor bus (GVB's), or a Buenos Aires colectivo on its high truck chassis,
// painted by the city's bus style (RoadVehicleStyle.bus). The body takes the instance's tint, so each bus wears one of
// the palette's colours; the window band and skirt are the city's. Local +X is the direction of travel, +Z the kerb
// side, and the figures are metres turned into model units (vehicle-sizes.ts).
import type { RoadVehicleStyle } from "@noopolis/model";
import { illuminated, selfLit, type Material, type MeshSink } from "./city-mesh.ts";
import { metres as u, VEHICLE_SIZES } from "../layout/index.ts";
import { instanceEnamel } from "./robot-body-geometry.ts";
import { chrome, profile, tyres, wheel } from "./vehicle-parts.ts";

export type BusStyle = NonNullable<RoadVehicleStyle["bus"]>;

export const DEFAULT_BUS_STYLE: BusStyle = { form: "low-floor", palette: ["#e7e9e6", "#d9a63a", "#4f7fa8"], band: "#22282d", skirt: "#3a4148" };

/** The colour one bus is painted, from its finish. */
export function cityBusColor(style: RoadVehicleStyle | undefined, finish: number): string {
  const palette = (style?.bus ?? DEFAULT_BUS_STYLE).palette;
  return palette[Math.abs(finish) % palette.length] ?? "#e7e9e6";
}

interface Form { floor: number; sill: number; head: number; roof: number; wheel: number; front: number; rear: number; doors: readonly number[] }

// The two forms by their floor, window sill and head, roof, wheel radius, axles in from each end and door middles.
const FORMS: Readonly<Record<BusStyle["form"], Form>> = {
  "low-floor": { floor: .34, sill: 1.02, head: 2.6, roof: 2.9, wheel: .48, front: 2.75, rear: 3.35, doors: [5, .1, -4.1] },
  colectivo: { floor: .98, sill: 1.55, head: 2.6, roof: 3.0, wheel: .5, front: 2.4, rear: 3.6, doors: [5.2, -1.1] },
};

const SEAT = "#7f6348", SEAT_BACK = "#674f39", FLOOR = "#2c393c";

/** Where a bus's riders sit: pairs of seats each side of the aisle, facing forward, in model units. */
export function busSeatPlaces(style: RoadVehicleStyle | undefined): { x: number; y: number; z: number }[] {
  const form = FORMS[(style?.bus ?? DEFAULT_BUS_STYLE).form], half = VEHICLE_SIZES.bus.length / 2, seats: { x: number; y: number; z: number }[] = [];
  for (let row = 0; row < 6; row++) for (const z of [-.86, -.44, .44, .86])
    seats.push({ x: u(half - 3.4 - row * .9), y: u(form.floor + .46), z: u(z) });
  return seats;
}

/**
 * A city bus, its brake lights lit when it brakes and an indicator on `signal`'s side. An `open` bus leaves out its
 * glass and roof, which its canopy (cityBusCanopy) draws faintly over the riders in their seats.
 */
export function cityBus(m: MeshSink, style: RoadVehicleStyle | undefined, braking = false, signal = 0, open = false): void {
  const bus = style?.bus ?? DEFAULT_BUS_STYLE, form = FORMS[bus.form], size = VEHICLE_SIZES.bus;
  const half = size.length / 2, side = size.width / 2, body: Material = instanceEnamel, glass = illuminated("#1b232a");
  const P = (x: number, y: number): [number, number] => [u(x), u(y)];
  if (!open) {
    // The body: square sides, a gently raked windscreen and the roof's rounded edges.
    profile(m, [P(-half, form.floor - .05), P(-half, form.roof - .1), P(-half + .12, form.roof), P(half - .3, form.roof),
      P(half, form.roof - .3), P(half, form.floor - .05)], u(size.width), body, [body, body, body, body, body, body]);
  } else {
    // The lower body to the sill, the ends, the rails along the roof's edges and the floor with its seats.
    for (const z of [-1, 1]) m.box(0, u(form.floor - .05), z * u(side - .04), u(size.length), u(form.sill - form.floor + .05), u(.08), body);
    m.box(u(half - .45), u(form.floor - .05), 0, u(.9), u(form.sill - form.floor + .05), u(size.width), body);
    m.box(0, u(form.floor - .3), 0, u(size.length), u(.25), u(size.width), body);
    m.box(u(-half + .15), u(form.sill), 0, u(.3), u(form.roof - form.sill), u(size.width), body);
    m.box(u(half - .1), u(form.head), 0, u(.2), u(form.roof - form.head), u(size.width), body);
    for (const z of [-1, 1]) m.box(0, u(form.roof - .14), z * u(side - .07), u(size.length), u(.14), u(.14), body);
    m.box(0, u(form.floor - .05), 0, u(size.length - .6), u(.05), u(size.width - .2), FLOOR);
    for (const seat of busSeatPlaces(style)) {
      m.box(seat.x, seat.y - u(.08), seat.z, u(.44), u(.08), u(.42), SEAT);
      m.box(seat.x - u(.22), seat.y - u(.04), seat.z, u(.07), u(.62), u(.42), SEAT_BACK);
    }
  }
  // The skirt along the foot, cut by the wheel arches.
  for (const z of [-1, 1]) m.box(0, u(form.floor - .05), z * u(side + .004), u(size.length - .1), u(.32), u(.012), bus.skirt);
  // The window band: glass from sill to head with the city's band round it, broken by narrow pillars.
  for (const z of [-1, 1]) {
    if (!open) {
      m.box(u(.15), u(form.sill - .06), z * u(side + .006), u(size.length - .9), u(form.head - form.sill + .14), u(.01), bus.band);
      m.box(u(.15), u(form.sill), z * u(side + .012), u(size.length - 1.1), u(form.head - form.sill), u(.01), glass);
    } else for (const y of [form.sill - .06, form.head]) m.box(u(.15), u(y), z * u(side - .02), u(size.length - .9), u(.08), u(.06), bus.band);
    for (let x = -half + 1.2; x < half - 1; x += 1.45) m.box(u(x), u(form.sill), z * u(side - (open ? .02 : -.016)), u(.09), u(form.head - form.sill), u(open ? .06 : .01), body);
  }
  // Doors on the kerb side: glazed leaves in dark frames, floor to head.
  for (const x of form.doors) {
    m.box(u(x), u(form.floor), u(side + .02), u(1.3), u(form.head - form.floor + .05), u(.012), "#2b3136");
    for (const leaf of [-1, 1]) m.box(u(x + leaf * .31), u(form.floor + .2), u(side + .028), u(.5), u(form.head - form.floor - .35), u(.008), glass);
  }
  if (bus.form === "colectivo") {
    // The white upper band over the windows and the two-pane windscreen with its pillar.
    for (const z of [-1, 1]) m.box(0, u(form.head + .08), z * u(side + .008), u(size.length - .2), u(form.roof - form.head - .2), u(.01), bus.band);
    if (!open) m.box(u(half + .01), u(form.sill - .25), 0, u(.02), u(form.head - form.sill + .15), u(size.width - .3), glass);
    m.box(u(half + .02), u(form.sill - .25), 0, u(.02), u(form.head - form.sill + .15), u(.08), body);
  } else {
    if (!open) m.box(u(half - .12), u(1.0), 0, u(.26), u(form.head - 1.0), u(size.width - .22), glass);
    // The roof's cooling pod.
    m.box(u(-.6), u(form.roof), 0, u(3.2), u(.15), u(1.8), "#c9ced1");
  }
  // The destination sign over the windscreen and the route number at the door.
  m.box(u(half + .015), u(form.head + .03), 0, u(.02), u(.2), u(size.width * .62), illuminated("#ffb84a"));
  // Wheels under arches, the front pair steering.
  for (const z of [-1, 1]) {
    for (const x of [half - form.front, -half + form.rear]) {
      m.box(u(x), u(form.wheel * .8), z * u(side - .2), u(form.wheel * 2.35), u(form.wheel * 1.3), u(.42), "#15191c");
      wheel(m, u(x), u(form.wheel), z * u(side - .28), u(form.wheel), u(.3));
    }
  }
  m.box(0, u(.18), 0, u(size.length - 2), u(.3), u(size.width - .5), tyres);
  // Lamps: head lamps low in the front, tail lamps and brake lights, and the indicators.
  for (const z of [-1, 1]) {
    m.box(u(half + .01), u(.75), z * u(side - .32), u(.04), u(.2), u(.4), illuminated("#fff2ba"));
    m.box(u(-half - .01), u(1.0), z * u(side - .2), u(.04), u(.5), u(.18), braking ? selfLit("#ff2a1a") : selfLit("#8e2219"));
    const lamp: Material = signal === z ? selfLit("#ffa21f") : "#c7893f";
    m.box(u(half + .01), u(1.02), z * u(side - .12), u(.04), u(.1), u(.16), lamp);
    m.box(u(-half - .01), u(1.6), z * u(side - .2), u(.04), u(.12), u(.18), lamp);
    // Mirrors on their arms ahead of the windscreen.
    m.box(u(half + .25), u(2.15), z * u(side + .12), u(.06), u(.42), u(.2), "#20252a");
    m.box(u(half + .12), u(2.45), z * u(side + .02), u(.3), u(.04), u(.04), chrome);
  }
}

/** The glass and roof an open bus draws faintly over its riders. */
export function cityBusCanopy(m: MeshSink, style: RoadVehicleStyle | undefined): void {
  const form = FORMS[(style?.bus ?? DEFAULT_BUS_STYLE).form], size = VEHICLE_SIZES.bus, half = size.length / 2, side = size.width / 2;
  for (const z of [-1, 1]) m.box(u(.15), u(form.sill), z * u(side - .01), u(size.length - 1.1), u(form.head - form.sill), u(.02), "#385b64");
  m.box(u(half - .05), u(form.sill - .25), 0, u(.04), u(form.head - form.sill + .25), u(size.width - .3), "#385b64");
  m.box(0, u(form.roof - .06), 0, u(size.length - .3), u(.06), u(size.width - .2), "#d9dcdc");
}
