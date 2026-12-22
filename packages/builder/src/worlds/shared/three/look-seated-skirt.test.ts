// A skirt, a dress and the period clothes cut like them cover the lap of whoever sits: no thigh shows above the knee.
import { PerspectiveCamera } from "three";
import { beforeAll, expect, it } from "vitest";
import type { CityMesh } from "./city-mesh.ts";
import { preloadBodyModels } from "./body-models.ts";
import { ID_PALETTE, renderIdPass, type IdTriSource } from "./clothing-id-pass-test-support.ts";
import { authoredPerson } from "./look-authored-person.ts";
import { frameOf, personOf, type Person } from "./look-person-traits.ts";

beforeAll(() => preloadBodyModels(["far", "people-mid", "people-near"]));

const knee = .2;
function source(part: CityMesh, partId: number, keep: (x: number) => boolean = () => true): IdTriSource {
  const positions: number[] = [], indices: number[] = [];
  for (const { points } of part.faces) {
    if (!keep(points.reduce((sum, p) => sum + (p[0] ?? 0), 0) / points.length)) continue;
    const first = positions.length / 3;
    for (const p of points) positions.push(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
    for (let i = 1; i + 1 < points.length; i++) indices.push(first, first + i, first + i + 1);
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), partId, doubleSided: true };
}

it.each(["skirt", "dress"] as const)("covers the lap of everyone who sits in a %s", (garment) => {
  const bare: string[] = [];
  for (const child of [false, true]) for (const physique of ["slim", "average", "broad", "heavy"] as const) for (const close of [false, true]) {
    const person: Person = { ...personOf("seat", child), garment, physique };
    const { parts } = authoredPerson(person, frameOf(person.build, person.age, person.presents), "seated", person.scale, close, undefined)!;
    const legs = parts[2]!, sources = parts.map((part) => (part === legs ? source(part, 6, (x) => x >= knee) : source(part, 2)));
    sources.push(source(legs, 1, (x) => x < knee));
    for (const [yaw, lift] of [[0, .5], [45, .4], [90, .3], [270, .3], [315, .4], [0, 1.1]] as const) {
      const a = (yaw * Math.PI) / 180, camera = new PerspectiveCamera(24, 1, .01, 20);
      camera.position.set(.08 + Math.cos(a) * Math.cos(lift) * 2, .42 + Math.sin(lift) * 2, Math.sin(a) * Math.cos(lift) * 2);
      camera.lookAt(.08, .42, 0); camera.updateMatrixWorld(true);
      const { rgba } = renderIdPass(sources, camera, 200, { withRgba: true });
      let seen = 0;
      for (let p = 0; p < rgba!.length; p += 4) if (rgba![p] === ID_PALETTE[1]![0]) seen++;
      if (seen) bare.push(`${physique}${child ? " child" : ""} ${close ? "close" : "mid"} from ${yaw}: ${seen} px`);
    }
  }
  expect(bare).toEqual([]);
});
