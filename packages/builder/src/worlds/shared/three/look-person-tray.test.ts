import assert from "node:assert/strict";
import { test } from "vitest";
import { clothesOf, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../simulation/catalog/index.ts";
import { profileLookOf } from "../../core/index.ts";
import type { CityMesh } from "./city-mesh.ts";
import { dressPerson } from "./look-person-dress.ts";
import { frameOf, personOf } from "./look-person-traits.ts";
import { personModel } from "./look-people.ts";
import { trafficInstances, type TrafficPose } from "./traffic-models.ts";
import { momentLook, wornKey } from "./worn-look.ts";

const points = (mesh: CityMesh, css?: string): number[][] =>
  mesh.faces.filter((face) => !css || face.paint.css === css).flatMap((face) => face.points.map((p) => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0]));
const added = (more: readonly CityMesh[], fewer: readonly CityMesh[]): CityMesh[] => more.filter((part) => !fewer.includes(part));

test("a runner carries the tray at the waist on a bent right arm that does not swing, the hanging arm gone", () => {
  const id = "max-blackwood", plain = personModel(id, false, "standing"), carrying = personModel(id, false, "standing", { tray: "full" });
  const f = frameOf(personOf(id, false).build, personOf(id, false).age, personOf(id, false).presents);
  for (const level of ["mid", "near"] as const) {
    const [tray, ...more] = added(carrying[level].slice(1), plain[level].slice(1));
    assert.ok(tray && !more.length, level + ": one tray part");
    assert.equal(tray.gait?.[1], 1, "the tray and the arm under it hold still while the legs walk");
    const top = points(tray, "rgb(59,54,52)");
    assert.ok(top.length, "the tray is drawn");
    for (const [x = 0, y = 0] of top) {
      assert.ok(y > .5 && y < .62, `the tray is at the waist (${y.toFixed(2)})`);
      assert.ok(x > .05 && x < .45, "ahead of the body");
    }
    assert.ok(top.reduce((sum, [, , z = 0]) => sum + z, 0) / top.length > f.armZ * .5, "over the right hand");
    // The body below the right shoulder: an arm hangs there without a tray, none with one.
    const rightArm = (body: CityMesh) => points(body).filter(([x = 0, y = 0, z = 0]) => z > f.armZ - f.armR * .5 && y > .42 && y < .7 && x < .06);
    assert.ok(rightArm(plain[level][0]!).length > 0 && rightArm(carrying[level][0]!).length === 0, level + ": no second right arm");
  }
  const empty = personModel(id, false, "standing", { tray: "empty" });
  assert.notEqual(empty.mid.at(-1), carrying.mid.at(-1), "an empty tray is drawn apart from a full one");
});

test("the tray reaches the runner's body from its live pose, and only while it stands or walks", () => {
  const looks = Object.assign((): "person" => "person", {});
  const pose = (more: Partial<TrafficPose>): TrafficPose => ({ id: "max", at: [0, 0, 0], mode: "walk", moving: true, stride: .4, inside: true, ...more });
  const [walking] = trafficInstances([pose({ tray: "full" })], "modern", {}, undefined, looks);
  const [free] = trafficInstances([pose({})], "modern", {}, undefined, looks);
  assert.equal(walking?.body?.tray, "full");
  assert.ok(walking?.body?.look && free?.body?.look && walking.body.look.mid !== free.body.look.mid, "the carrying body wears the tray");
  assert.deepEqual(momentLook("full", true, "seated"), { settled: "chair" }, "a seated body holds no tray");
});

test("whoever comes in puts coat and bag by, on the chair while seated, and takes them up again to leave", () => {
  assert.deepEqual(momentLook(undefined, true, "seated"), { settled: "chair" });
  assert.deepEqual(momentLook(undefined, true, "working"), { settled: "hook" }, "staff at work hang theirs up");
  assert.equal(wornKey(momentLook(undefined, false, "seated")), "", "on a bench outdoors the coat stays on");
  assert.equal(wornKey(momentLook(undefined, false, "standing")), "", "out of the door to leave, everything is worn again");
  const gus = personOf("gus-ledger", false), worn = { outer: "coat", carry: "bag" } as const;
  const out = dressPerson(gus, worn), sat = dressPerson(gus, { ...worn, settled: "chair" }), hung = dressPerson(gus, { ...worn, settled: "hook" });
  assert.equal(out.garment, "coat");
  assert.equal(out.bag, "shoulder");
  assert.ok(sat.garment !== "coat" && sat.garment !== "jacket", "seated indoors the body wears the top beneath");
  assert.equal(sat.bag, "none");
  assert.deepEqual(sat.putBy, { coat: true, bag: "shoulder" });
  const hatted = { ...worn, head: "hat" } as const, hatSat = dressPerson(gus, { ...hatted, settled: "chair" });
  assert.equal(dressPerson(gus, hatted).hat, "brim", "out of doors Gus keeps his hat on");
  assert.equal(dressPerson(gus, { ...hatted, settled: "hook" }).hat, "none", "standing inside he has hung his hat up");
  assert.equal(hatSat.hat, "none", "seated inside his hat is off");
  assert.equal(hatSat.putBy?.hat, "brim", "and put by on the chair with his coat");
  assert.equal(dressPerson(gus, { head: "cap", settled: "hook" }).hat, "cap", "a cap stays on");
  assert.ok(hung.garment === sat.garment && hung.bag === "none" && !hung.putBy, "standing inside, coat and bag hang on a hook");
  const brolly = personModel("gus-ledger", false, "standing", { carry: "umbrella-furled", settled: "hook" });
  assert.equal(brolly.mid.length, personModel("gus-ledger", false, "standing", { settled: "hook" }).mid.length, "the umbrella waits by the door");
  const f = frameOf(gus.build, gus.age, gus.presents);
  const seated = personModel("gus-ledger", false, "seated", { ...worn, settled: "chair" }), plain = personModel("gus-ledger", false, "seated", {});
  const [putBy] = added(seated.mid, plain.mid).filter((part) => points(part).every(([x = 0]) => x < -f.depth));
  assert.ok(putBy, "the coat and bag hang behind the guest's back, on the chair");
});

test("Max Blackwood is drawn as a woman in a red diner dress and a short waist apron with long dark hair", () => {
  const project = validateSociety(registryDocument("society/scene-brewed-awakening"));
  const max = project.people.find((person) => person.id === "max-blackwood")!, profile = profileLookOf(max);
  assert.equal(profile?.presents, "woman", "her profile speaks of her as she");
  assert.deepEqual([profile?.picks.hair, profile?.picks.hairColor, profile?.picks.top], ["long", "black", "red"]);
  assert.ok(personOf(max.id, false, profile).diner);
  assert.equal(clothesOf(project, max).accessory, "apron");
  assert.equal(dressPerson(personOf(max.id, false, profile), { carry: "apron", settled: "hook" }).bag, "none", "at work she wears no bag");
  const f = frameOf(personOf(max.id, false, profile).build, "adult", "woman");
  const dressed = personModel(max.id, false, "standing", { top: "shirt", legs: "trousers", carry: "apron" }, profile);
  const plain = personModel(max.id, false, "standing", { top: "shirt", legs: "trousers" }, profile);
  const [apron, ...more] = added(dressed.mid, plain.mid);
  assert.ok(apron && !more.length, "the apron is one part over her clothes");
  const cloth = points(apron);
  for (const [, y = 0] of cloth) assert.ok(y > .26 && y < .5, "it hangs from the waist over her thighs");
  assert.ok(cloth.some(([x = 0, , z = 0]) => Math.abs(z) > f.hip * .8 && x < f.depth * .6), "it wraps round her hips to the sides");
  const middle = new Set(cloth.filter(([, , z = 0]) => Math.abs(z) < .01).map(([x = 0]) => x.toFixed(3)));
  assert.ok(middle.size >= 3, "from the side its front follows the body down from the waist, not one flat board");
});
