// A reusable elliptical bowl: stepped seating, radial stairs and numbered entrances.
// Flavian figures below are published. Shares of a cited span are labelled as shares, not new surveys.
// Platner and Ashby, A Topographical Dictionary of Ancient Rome (1929), Amphitheatrum Flavium:
// exterior 188 m by 156 m, facade 48.50 m, arena 86 m by 54 m.
// Seats not above 45,000, plus standing room for about 5,000 (Platner, citing BC 1894, 312-324).
// Maenianum primum about twenty rows. Maenianum secundum, split into upper and lower, about sixteen (Platner).
// Podium about 4 m above the arena (Parco archeologico del Colosseo).
// Eighty ground arches: the four axial gates unnumbered, the other seventy-six numbered (Platner).
// The seat rise runs from that 4 m podium to 34.0 m, where Lancaster's attic storey begins
// (the same storey line the facade uses). The rows share that rise. They are not separate surveys.
// World History Encyclopedia gives the same building as 189 m by 156 m, arena 87.5 m by 54.8 m, about 50,000 spectators.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { LandmarkFrame } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";

export interface BowlTier {
  readonly id: string;
  readonly rows: number;
  /** Share of the span from the arena rim (0) to the outer wall (1). */
  readonly from: number;
  readonly to: number;
  /** Metres above the arena floor at the inner and outer edges of the band. */
  readonly y0: number;
  readonly y1: number;
}

export interface BowlPlan {
  readonly outerA: number;
  readonly outerB: number;
  readonly arenaA: number;
  readonly arenaB: number;
  readonly height: number;
  /** Cavea top, metres: the cited attic springing the seats rise to. */
  readonly caveaTop: number;
  /** Podium platform, metres above the arena. */
  readonly podium: number;
  readonly arches: number;
  readonly publicEntrances: number;
  readonly seated: number;
  readonly standing: number;
  readonly tiers: readonly BowlTier[];
}

const PODIUM_M = 4;
const CAVEA_TOP_M = 34;
const ROW_BANDS: readonly { id: string; rows: number }[] = [
  { id: "podium", rows: 1 },
  { id: "primum", rows: 20 },
  // Platner's sixteen secundum rows, shared evenly across the two parts he names.
  { id: "secundum-imum", rows: 8 },
  { id: "secundum-summum", rows: 8 },
];

function sharedTiers(): BowlTier[] {
  const total = ROW_BANDS.reduce((sum, band) => sum + band.rows, 0);
  const rise = CAVEA_TOP_M - PODIUM_M;
  let cursor = 0;
  return ROW_BANDS.map((band) => {
    const from = cursor / total;
    cursor += band.rows;
    const to = cursor / total;
    return { id: band.id, rows: band.rows, from, to, y0: PODIUM_M + rise * from, y1: PODIUM_M + rise * to };
  });
}

export const FLAVIAN_BOWL: BowlPlan = {
  outerA: 188, outerB: 156, arenaA: 86, arenaB: 54, height: 48.5,
  caveaTop: CAVEA_TOP_M, podium: PODIUM_M,
  arches: 80, publicEntrances: 76, seated: 45000, standing: 5000,
  tiers: sharedTiers(),
};

export interface BowlPose {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly tier: string;
  readonly seated: boolean;
}

const TAU = Math.PI * 2;
const metres = (m: number): number => m / CITY_UNIT;

function tierOf(plan: BowlPlan, index: number): { tier: BowlTier; along: number } {
  const rows = plan.tiers.reduce((sum, tier) => sum + tier.rows, 0);
  let n = index % rows;
  for (const tier of plan.tiers) {
    if (n < tier.rows) return { tier, along: tier.rows === 1 ? 1 : n / (tier.rows - 1) };
    n -= tier.rows;
  }
  const last = plan.tiers[plan.tiers.length - 1]!;
  return { tier: last, along: 1 };
}

/** The public arch for this spectator. Skips the four axial gates. */
export function publicArch(plan: BowlPlan, index: number): number {
  const slot = index % plan.publicEntrances;
  const skip = plan.arches / 4;
  let passed = 0;
  for (let i = 0; i < plan.arches; i++) {
    if (i % skip === 0) continue;
    if (passed === slot) return i;
    passed++;
  }
  return 1;
}

// The facade already draws its inner rim at 0.92 of the outer ellipse. Seats, stairs and
// vomitoria stop inside that, so nobody stands on the cornice.
const WALL_INNER = 0.9;

function caveaPoint(plan: BowlPlan, t: number): { a: number; b: number; y: number } {
  const u = Math.max(0, Math.min(1, t));
  const a1 = (plan.outerA / 2) * WALL_INNER;
  const b1 = (plan.outerB / 2) * WALL_INNER;
  return {
    a: plan.arenaA / 2 + (a1 - plan.arenaA / 2) * u,
    b: plan.arenaB / 2 + (b1 - plan.arenaB / 2) * u,
    y: plan.podium + (plan.caveaTop - plan.podium) * u,
  };
}

function radii(plan: BowlPlan, tier: BowlTier, along: number): { a: number; b: number; y: number } {
  const t = tier.from + (tier.to - tier.from) * along;
  const at = caveaPoint(plan, t);
  return { a: at.a, b: at.b, y: tier.y0 + (tier.y1 - tier.y0) * along };
}

/** One spectator. `progress` 0 is at their numbered arch. 1 is on their seat, facing the arena. */
export function bowlSpectator(plan: BowlPlan, index: number, progress: number): BowlPose {
  const { tier, along } = tierOf(plan, index);
  const seat = radii(plan, tier, along);
  const arch = publicArch(plan, index);
  const angle = (arch / plan.arches) * TAU;
  const doorA = plan.outerA / 2;
  const doorB = plan.outerB / 2;
  const p = Math.max(0, Math.min(1, progress));
  const a = doorA + (seat.a - doorA) * p;
  const b = doorB + (seat.b - doorB) * p;
  const x = a * Math.cos(angle);
  const z = b * Math.sin(angle);
  return {
    id: `spectator.${index}`, x, y: seat.y * p, z,
    heading: Math.atan2(-z, -x), tier: tier.id, seated: p >= 1,
  };
}

export interface BowlFrame {
  readonly seated: number;
  readonly onStairs: number;
  readonly standing: number;
  readonly drawn: readonly BowlPose[];
}

/** Full-house counts, plus the few bodies a frame may draw. Counts ignore the camera. */
export function bowlFrame(plan: BowlPlan, progress: number, draw: number): BowlFrame {
  const p = Math.max(0, Math.min(1, progress));
  const seated = Math.round(plan.seated * p);
  const onStairs = plan.seated - seated;
  const standing = p >= 1 ? plan.standing : 0;
  const drawn: BowlPose[] = [];
  const half = Math.max(1, Math.floor(draw / 2));
  for (let i = 0; i < half; i++) drawn.push(bowlSpectator(plan, Math.floor(i * plan.seated / half), 1));
  const climbers = Math.max(0, draw - half);
  for (let i = 0; i < climbers; i++) {
    const index = (seated + Math.floor(i * Math.max(1, onStairs) / Math.max(1, climbers))) % plan.seated;
    drawn.push(bowlSpectator(plan, index, p < 1 ? p : 0.5));
  }
  return { seated, onStairs, standing, drawn };
}

export function inArena(plan: BowlPlan, x: number, z: number): boolean {
  const nx = x / (plan.arenaA / 2), nz = z / (plan.arenaB / 2);
  return nx * nx + nz * nz < 0.98;
}

const SEAT_SPACING_M = 1.5;

function onStairBay(plan: BowlPlan, angle: number): boolean {
  const arch = ((angle / TAU) * plan.arches) % plan.arches;
  const nearest = Math.round(arch / 10) * 10;
  return Math.abs(arch - nearest) < 0.55 || Math.abs(arch - (nearest - plan.arches)) < 0.55;
}

/** Packed seats, one person per 1.5 m of each row, plus climbers on the radial stairs and people at the vomitoria. */
export function bowlHouse(plan: BowlPlan): BowlPose[] {
  const people: BowlPose[] = [];
  const rows = plan.tiers.reduce((sum, tier) => sum + tier.rows, 0);
  let n = 0;
  for (const tier of plan.tiers) {
    for (let row = 0; row < tier.rows; row++) {
      const along = tier.rows === 1 ? 1 : row / Math.max(1, tier.rows - 1);
      const seat = radii(plan, tier, along);
      const count = Math.max(12, Math.round((Math.PI * (seat.a + seat.b)) / SEAT_SPACING_M));
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * TAU;
        if (onStairBay(plan, angle)) continue;
        const x = seat.a * Math.cos(angle), z = seat.b * Math.sin(angle);
        people.push({ id: `seat.${n++}`, x, y: seat.y, z, heading: Math.atan2(-z, -x), tier: tier.id, seated: true });
      }
    }
  }
  for (let arch = 0; arch < plan.arches; arch += 10) {
    const angle = (arch / plan.arches) * TAU;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let step = 0; step < rows; step += 3) {
      const at = caveaPoint(plan, (step + 1) / rows);
      people.push({
        id: `stair.${arch}.${step}`, x: at.a * cos, y: at.y, z: at.b * sin,
        heading: angle + Math.PI, tier: "stair", seated: false,
      });
    }
    for (let v = 0; v < 4; v++) {
      const at = caveaPoint(plan, 0.98 - v * 0.03);
      people.push({
        id: `gate.${arch}.${v}`, x: at.a * cos, y: at.y, z: at.b * sin,
        heading: angle, tier: "vomitorium", seated: false,
      });
    }
  }
  return people;
}

/** Stepped treads and a stair in every tenth bay. Other bowls pass their own plan. */
export function drawBowl(m: CitySolids, frame: LandmarkFrame, y0: number, plan: BowlPlan, tread: string, stair: string): void {
  const sides = 40;
  const ring = (a: number, b: number): [number, number][] => Array.from({ length: sides }, (_, i) => {
    const t = (i / sides) * TAU;
    return frame.at((a / (plan.outerA / 2)) * frame.halfU * Math.cos(t), (b / (plan.outerB / 2)) * frame.halfV * Math.sin(t));
  });
  for (const tier of plan.tiers) {
    for (let row = 0; row < tier.rows; row++) {
      const t0 = tier.from + (tier.to - tier.from) * (row / tier.rows);
      const t1 = tier.from + (tier.to - tier.from) * ((row + 1) / tier.rows);
      const outer = ring(caveaPoint(plan, t1).a, caveaPoint(plan, t1).b);
      const inner = ring(caveaPoint(plan, t0).a, caveaPoint(plan, t0).b);
      const y = y0 + metres(tier.y0 + (tier.y1 - tier.y0) * ((row + 1) / tier.rows));
      const yIn = y0 + metres(tier.y0 + (tier.y1 - tier.y0) * (row / tier.rows));
      for (let i = 0; i < sides; i++) {
        const angle = ((i + 0.5) / sides) * TAU;
        if (onStairBay(plan, angle)) continue;
        const j = (i + 1) % sides;
        const o0 = outer[i]!, o1 = outer[j]!, n0 = inner[i]!, n1 = inner[j]!;
        m.face([[o0[0], y, o0[1]], [o1[0], y, o1[1]], [n1[0], y, n1[1]], [n0[0], y, n0[1]]], tread, 0.9);
        m.face([[n0[0], yIn, n0[1]], [n1[0], yIn, n1[1]], [n1[0], y, n1[1]], [n0[0], y, n0[1]]], stair, 0.75);
      }
    }
  }
  // One tread per seat-row, cut into the bays the seats skip. The rise is that row's share of 4 m to 34 m.
  const bay = Math.PI * ((plan.outerA + plan.outerB) / 2) / plan.arches;
  const flights = plan.tiers.reduce((sum, tier) => sum + tier.rows, 0);
  for (let arch = 0; arch < plan.arches; arch += 10) {
    const angle = arch / plan.arches * TAU;
    for (let step = 0; step < flights; step++) {
      const lo = caveaPoint(plan, step / flights);
      const hi = caveaPoint(plan, (step + 1) / flights);
      const [x, z] = frame.at(
        ((lo.a + hi.a) / 2 / (plan.outerA / 2)) * frame.halfU * Math.cos(angle),
        ((lo.b + hi.b) / 2 / (plan.outerB / 2)) * frame.halfV * Math.sin(angle),
      );
      const rise = Math.max(0.2, hi.y - lo.y);
      const depth = Math.max(0.5, Math.hypot(hi.a - lo.a, hi.b - lo.b));
      m.box(x, y0 + metres(lo.y), z, metres(bay / 2.4), metres(rise), metres(depth), stair, frame.yaw + angle);
    }
    const mouth = caveaPoint(plan, 0.98);
    const [vx, vz] = frame.at(
      (mouth.a / (plan.outerA / 2)) * frame.halfU * Math.cos(angle),
      (mouth.b / (plan.outerB / 2)) * frame.halfV * Math.sin(angle),
    );
    m.box(vx, y0 + metres(mouth.y), vz, metres(bay / 2.8), metres(2.2), metres(1.4), "#241c14", frame.yaw + angle);
  }
}

export function poseOnFrame(frame: LandmarkFrame, y0: number, plan: BowlPlan, pose: BowlPose): { x: number; y: number; z: number; heading: number } {
  const [x, z] = frame.at((pose.x / (plan.outerA / 2)) * frame.halfU, (pose.z / (plan.outerB / 2)) * frame.halfV);
  return { x, y: y0 + metres(pose.y), z, heading: pose.heading + frame.yaw };
}
