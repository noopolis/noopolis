import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "vitest";
import { hasCharacterFile, loadCharacterFile } from "#person-characters";
import { arkitShapes, glbJson, personGlbContract, personGlbInfo, personJoints } from "./person-glb.ts";

const folder = new URL("./characters/", import.meta.url);
const project = new URL("../../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
// Crowd detail, meshopt geometry and WebP pictures keep each person under a megabyte, the child smaller. A
// customizable base carries every face control, its identity morphs and a hair library for everyone who wears it.
const adultBytes = 1_000_000, childBytes = 650_000, baseBytes = 2_750_000, allBytes = 10_000_000;

const bytesOf = async (id: string): Promise<Uint8Array> => {
  const bytes = await loadCharacterFile(id);
  assert.ok(bytes, id);
  return bytes;
};
const ids = async (): Promise<string[]> =>
  (await readdir(folder)).filter((name) => name.endsWith(".glb")).map((name) => name.slice(0, -4).replace("-", "/")).sort();

test("every committed character keeps the noopolis.person-glb.v1 contract, packed lean", async () => {
  let total = 0;
  const found = await ids();
  assert.ok(found.length >= 11, "the Almagro residents and the child");
  for (const id of found) {
    const bytes = await bytesOf(id), doc = glbJson(bytes), info = personGlbInfo(doc), child = info.kind === "child";
    if (info.customization) {
      assert.ok(bytes.byteLength <= baseBytes, `${id}: ${bytes.byteLength} bytes`);
      assert.equal(info.customization.identity.length, 12, id);
      assert.ok(Object.keys(info.customization.face).length >= 10 && Object.keys(info.customization.hair).length >= 7, id);
      continue;
    }
    total += bytes.byteLength;
    assert.equal(info.detail, "crowd", id);
    assert.equal(info.headModel, child ? "mpfb2-child" : "gnm-head-v4", id);
    assert.ok(bytes.byteLength <= (child ? childBytes : adultBytes), `${id}: ${bytes.byteLength} bytes`);
    const required = (doc as { extensionsRequired?: string[] }).extensionsRequired ?? [];
    assert.ok(required.includes("EXT_meshopt_compression") && required.includes("EXT_texture_webp"), id);
  }
  assert.ok(total <= allBytes, `${total} bytes in all`);
});

test("the contract check names the rule a file breaks", async () => {
  const doc = glbJson(await bytesOf("almagro/mara"));
  assert.equal(personJoints.length, 27);
  assert.equal(arkitShapes.length, 52);
  const broken = (change: (d: typeof doc) => void): () => void => () => {
    const copy = structuredClone(doc);
    change(copy);
    personGlbInfo(copy);
  };
  assert.throws(broken((d) => { d.asset!.extras!["exportContract"] = "other"; }), /exportContract/);
  assert.throws(broken((d) => { d.skins![0]!.joints.pop(); }), /65 skin joints/);
  assert.throws(broken((d) => { for (const m of d.meshes ?? []) if (m.extras?.targetNames) m.extras.targetNames = m.extras.targetNames.filter((n) => n !== "jawOpen"); }),
    /52 ARKit/);
  assert.throws(broken((d) => { d.buffers![0]!.uri = "outside.bin"; }), /embedded/);
  assert.throws(() => glbJson(new TextEncoder().encode("not a glb at all, sorry")), /binary glTF/);
  assert.equal(personGlbContract, "noopolis.person-glb.v1");
});

test("the Almagro residents each wear a character the build carries, the children the child's", async () => {
  const { people: cast, teams } = (JSON.parse(await readFile(project, "utf8")) as {
    society: { people: { id: string; teamIds: string[]; character?: string }[]; teams: { id: string; groupType?: string }[] };
  }).society;
  const homes = new Set(teams.filter(t => t.groupType === "Household").map(t => t.id));
  const people = cast.filter(p => p.teamIds.some(id => homes.has(id)));
  assert.equal(people.length, cast.length);
  const worn = new Set<string>();
  // The paramedic has no character of their own yet and wears the plain body.
  for (const person of people.filter(p => p.id !== "elena")) {
    assert.ok(person.character && hasCharacterFile(person.character), person.id);
    const info = personGlbInfo(glbJson(await bytesOf(person.character)));
    assert.equal(info.kind === "child", ["alma", "bruno"].includes(person.id), person.id);
    if (info.kind === "adult") {
      assert.ok(!worn.has(person.character), "each adult is their own person: " + person.id);
      worn.add(person.character);
    }
  }
  assert.equal(worn.size, 10);
});
