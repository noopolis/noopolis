// What a person at rest uses (rest-poses.ts Prop), drawn in the model's rest frame and skinned whole to one bone: a
// phone (or one showing a meme), a fork, a spoon, a book, a game controller or a plate in the right hand at its rest
// wrist, and a laptop, a plate, a pot or a mixer under repair at the origin of the prop bone, which the acting places on
// the table or the stove. The phone and the controller are the interior kit's once it is in (`kitProp`), the phone
// showing its holder's Moltnet screen (phone-picture.ts), else a feed or a meme. Looks only.
import { bone, feedPicture, hasInteriorKit, memePicture, placeFixture, type MeshSink, type Picture, type Point, type Prop,
  type RestSkeleton } from "../layout/index.ts";
import { remapped } from "./look-rest.ts";

// The kit is in metres; the body's frame is about 0.6 of them.
const K = .6;

/** The props drawn from the interior kit's models once it is in, so their meshes change when it arrives. */
export const kitProp = (prop: Prop): boolean => prop === "phone" || prop === "meme" || prop === "controller";

// A kit phone lying in the palm, screen up; a controller held across both hands, sticks up.
function kitInHand(m: MeshSink, prop: Prop, [x = 0, y = 0, z = 0]: Point, screen?: Picture): boolean {
  if (!hasInteriorKit("near")) return false;
  const phone = prop !== "controller";
  // Both stand upright in the kit, their face to +z: laid down face up, their top ahead.
  const [cx, cy, cz, half] = phone ? [.05, .03, .03, .075] : [.035, .03, .05, .046];
  const map = ([px = 0, py = 0, pz = 0]: Point): Point => [x + cx + (py - half) * K, y - cy + pz * K, z - cz + px * K];
  remapped((into) => {
    if (phone) placeFixture(into, "phone", [0, 0, 0], Math.PI / 2, { detail: "near", image: screen ?? (prop === "meme" ? memePicture() : feedPicture()) });
    else placeFixture(into, "game-controller", [0, 0, 0], Math.PI / 2, { detail: "near" });
  }, map)(m);
  return true;
}

/** The bone a prop rides on. */
const inHand = new Set<Prop>(["phone", "fork", "spoon", "cup", "book", "controller", "meme", "dish", "flask", "thing"]);
export const propBone = (prop: Prop): number => prop === "thing-left" ? bone.hand[0]! : inHand.has(prop) ? bone.hand[1]! : bone.prop;

/** Shared anchor offsets (in body model units) for standing stove cooking props so pose, rendering and tests stay aligned. */
export const STOVE_SPOON_TIP = [-.050, -.165, -.045] as const;
export const STOVE_POT_FOOD = [0, .098, 0] as const;
export const STOVE_POT_HANDLE = [-.18, .085, -.05] as const;

type Hold = (ahead: number, up: number, across: number) => Point;
/** An open cup standing on its foot at `at` in the hand's own frame. */
export function tube(m: MeshSink, hold: Hold, [a = 0, u = 0, c = 0]: Point, radius: number, height: number, color: string, drink: string): void {
  const sides = 12, ring = (i: number, up: number, r = radius): Point =>
    hold(a + r * Math.cos(2 * Math.PI * i / sides), u + up, c + r * Math.sin(2 * Math.PI * i / sides));
  for (let i = 0; i < sides; i++) m.face([ring(i, 0), ring(i, height), ring(i + 1, height), ring(i + 1, 0)], color);
  m.face(Array.from({ length: sides }, (_, i) => ring(sides - i, height * .88, radius * .96)), drink);
  m.face(Array.from({ length: sides }, (_, i) => ring(i, 0)), color);
}
/** A box about `at` in the hand's own frame, `half` its half sizes. */
function slab(m: MeshSink, hold: Hold, at: Point, half: Point, color: string): void {
  for (const k of [0, 1, 2]) for (const side of [-1, 1]) {
    const corner = (p: number, q: number): Point => {
      const v = [0, 0, 0]; v[k] = side; v[(k + 1) % 3] = p * side; v[(k + 2) % 3] = q;
      return hold(...v.map((d, i) => at[i]! + d * half[i]!) as [number, number, number]);
    };
    m.face([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], color);
  }
}

/** Draws a prop where its bone lies at rest; a phone shows `screen` when given. */
export function drawProp(m: MeshSink, prop: Prop, rest: Pick<RestSkeleton, "kind" | "joints">, screen?: Picture): void {
  const [x, y, z] = rest.joints[bone.hand[1]!]!, seated = rest.kind === "seated";
  // From the wrist: along the fingers, up to the thumb and across; a standing body's hand hangs at rest, a sitter's points ahead.
  const hold = (ahead: number, up: number, across: number): Point => seated ? [x + ahead, y + up, z + across] : [x + up, y - ahead, z + across];
  if (kitProp(prop) && kitInHand(m, prop, [x, y, z], screen)) return;
  switch (prop) {
    case "phone":
      // Flat under the palm, reaching toward the other hand.
      m.box(x + .045, y - .024, z - .025, .075, .008, .042, "#1d2126");
      m.box(x + .045, y - .016, z - .025, .066, .001, .034, "#4f7fa8");
      break;
    case "fork":
      m.box(x + .07, y - .016, z, .12, .006, .012, "#c9ccd0");
      m.box(x + .14, y - .016, z, .03, .005, .022, "#c9ccd0");
      break;
    case "spoon":
      if (seated) m.box(x + .08, y - .016, z, .14, .008, .012, "#9a6b43");
      else {
        // Extends from the gripped right palm forward, inward and down into the simmering pot.
        const [dx, dy, dz] = STOVE_SPOON_TIP;
        for (const u of [.15, .45, .75]) m.box(x + dx * u, y + dy * u, z + dz * u, .022, .034, .028, "#9a6b43");
        m.oval(x + dx, y + dy, z + dz, .026, .02, "#8a5c37", 8);
      }
      break;
    case "cup":
      // Upright along the palm, the fingers round its far side and the thumb at the rim.
      tube(m, hold, [.056, -.042, -.033], .021, .056, "#e8e1d4", "#5a3a26");
      break;
    case "flask":
      // A steel flask held under its neck, as high at the lips as the cup.
      tube(m, hold, [.056, -.135, -.033], .025, .13, "#7f8b92", "#3c4347");
      tube(m, hold, [.056, -.005, -.033], .017, .019, "#3c4347", "#5a3a26");
      break;
    case "laptop":
      m.box(0, 0, 0, .21, .012, .3, "#8c9399");
      m.box(-.03, .012, 0, .1, .002, .26, "#2d3135");
      // The screen stands up at the far edge, a little open past upright.
      m.box(.1, .012, 0, .012, .2, .3, "#5f666c");
      m.box(.093, .03, 0, .002, .16, .26, "#9bc3e0");
      break;
    case "plate":
      m.oval(0, .004, 0, .11, .11, "#f1ede4", 14);
      m.oval(.01, .01, -.01, .06, .05, "#c98a4b", 10);
      m.oval(-.03, .012, .03, .03, .028, "#7da05a", 8);
      break;
    case "book":
      // Open in the hand, the pages up: two leaves on a red cover.
      m.box(x + .05, y - .03, z - .06, .1, .012, .15, "#9c3b34");
      for (const dz of [-.035, .035]) m.box(x + .05, y - .018, z - .06 + dz, .09, .006, .066, "#f2ead8");
      break;
    case "controller":
      // A game controller: the body, its two grips and the sticks.
      m.box(x + .035, y - .03, z - .05, .05, .02, .1, "#24272b");
      for (const dz of [-.04, .04]) m.box(x + .015, y - .034, z - .05 + dz, .04, .018, .028, "#1b1d20");
      for (const dz of [-.02, .02]) m.box(x + .04, y - .01, z - .05 + dz, .012, .008, .012, "#5a6068");
      break;
    case "meme":
      // A phone showing a picture: a white caption bar over a cartoon face laughing on a yellow ground. Drawn in the
      // engine (no image), big enough to read as a picture from across the sofa.
      m.box(x + .05, y - .026, z - .03, .1, .008, .056, "#1d2126");
      m.box(x + .05, y - .018, z - .03, .09, .001, .05, "#f4c430");
      m.box(x + .088, y - .0165, z - .03, .016, .001, .046, "#ffffff");
      m.box(x + .045, y - .0165, z - .03, .046, .001, .032, "#ffe9a8");
      for (const dz of [-.008, .008]) m.box(x + .055, y - .016, z - .03 + dz, .008, .001, .006, "#2b2b2b");
      m.box(x + .035, y - .016, z - .03, .01, .001, .02, "#c0392b");
      break;
    case "dish":
      m.oval(x + .06, y - .03, z - .03, .07, .07, "#f1ede4", 12);
      break;
    case "thing":
    case "thing-left": {
      // Whatever changes hands, as a small packet against the palm: the world names it, the body only holds it.
      const right = prop === "thing", [lx, ly, lz] = rest.joints[bone.hand[0]!]!;
      const palm: Hold = right ? hold : (ahead, up, across) => seated ? [lx + ahead, ly + up, lz + across] : [lx + up, ly - ahead, lz + across];
      for (const [half, color] of [[[.034, .022, .014], "#b08d63"], [[.006, .0225, .0145], "#7f6344"]] as const) slab(m, palm, [.06, -.004, right ? -.026 : .026], [...half], color);
      break;
    }
    case "mixer":
      // An old stand mixer on the table, its head tipped up for the repair: base, column, head and bowl.
      m.box(0, 0, 0, .18, .03, .11, "#e3d5b8");
      m.box(-.06, .03, 0, .05, .14, .07, "#e3d5b8");
      m.box(-.02, .15, 0, .16, .06, .08, "#d9c9a8");
      m.oval(.03, .03, 0, .05, .05, "#b9bec4", 12);
      m.box(.08, .04, .07, .06, .01, .015, "#7d8790");
      break;
    case "saucepan":
      // A small pan held up to bang: its body, its rim and the handle toward the holder.
      m.box(0, -.04, 0, .11, .07, .11, "#8d949b");
      m.box(0, .03, 0, .115, .006, .115, "#b9c0c6");
      m.box(-.1, .01, 0, .1, .012, .02, "#2b2f33");
      break;
    case "pot": {
      // A dark saucepan/skillet on the burner with metallic rim, simmering food and handle toward the cook's left hand.
      const [fx, fy, fz] = STOVE_POT_FOOD, [hx, hy, hz] = STOVE_POT_HANDLE;
      m.box(0, 0, 0, .20, .095, .20, "#373d44");
      m.box(0, .095, 0, .21, .012, .21, "#a9b1b8");
      m.box(fx, fy, fz, .165, .006, .165, "#c67e3b");
      m.box(hx + .02, hy, hz, .15, .016, .026, "#23262a");
      break;
    }
  }
}
