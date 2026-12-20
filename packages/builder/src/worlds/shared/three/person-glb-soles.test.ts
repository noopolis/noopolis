import { describe, expect, it, vi } from "vitest";
import { SkinnedMesh, Vector3, type Object3D } from "three";
import { customLook } from "@noopolis/model";
import { restLegLength, rigTargets } from "../layout/index.ts";
import { drawnPositions, standingSkin, untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { peopleMotion } from "./people-motion.ts";
import type { BodyInstance } from "./scene-frame.ts";

// Through the live layer, as a page loads a customizable base: the base first, then each person's fitted clone. A
// clone fitted with longer or shorter legs shares the base's geometry, yet stands on its own soles: both shoes on the
// look's floor at either leg limit, wearers alternating on the same geometry, and again once the layer loads anew.
const adults = [["custom/man", "stage-man"], ["custom/woman", "stage-woman"]] as const;
const size = 1.4, lighting = { gain: [1, 1, 1] as const, glow: 0 };

describe("soles of fitted wearers", () => {
  for (const [character, look] of adults) it(`stands ${character}'s shoes on the floor at both leg limits`, async () => {
    const skin = await standingSkin(look), pose = peopleMotion(skin, 0, 0, [], {}), targets = rigTargets(skin.rest, pose);
    const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
    // The look's floor under each foot, in the world: its lowest sole point.
    const floor = targets.legs.map((leg) => Math.min(...leg.sole!.map((p) => p[1] * size)));
    const person = (id: string, legs?: number): BodyInstance => ({
      shape: new Float32Array(0), at: [0, 0, 0], scale: size, turn: [0, 1], step: 0, ink: [1, 1, 1], deformation: null,
      character: { character, id, rest: skin.rest, measures: skin.measures, pose, legs: restLegLength(skin.rest), time: 0, blink: false, talk: 0,
        custom: customLook({ id, age: 36, character, appearance: { wear: { layers: ["jacket"] }, ...(legs !== undefined && { body: { legs } }) } })! },
    });
    const off: string[] = [];
    const frame = async (layer: PersonLayer, label: string, people: BodyInstance[]): Promise<void> => {
      await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
      layer.begin();
      layer.others(people);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holders = drawn.filter((o) => o.type === "Group");
      expect(holders.length, label).toBe(people.length);
      holders.forEach((holder, n) => {
        const shoes = holder.getObjectByName("shoes") as SkinnedMesh, p = drawnPositions(shoes), low = [Infinity, Infinity], local = new Vector3();
        for (let i = 0; i < p.length; i += 3) {
          const f = holder.worldToLocal(local.set(p[i]!, p[i + 1]!, p[i + 2]!)).x > 0 ? 0 : 1;
          low[f] = Math.min(low[f]!, p[i + 1]!);
        }
        low.forEach((y, f) => {
          const gap = (y - floor[f]!) * 1e3;
          if (Math.abs(gap) > 5) off.push(`${label} person ${n} ${"LR"[f]} ${gap.toFixed(1)} mm`);
        });
      });
    };
    const source = { load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() };
    const layer = new PersonLayer(source);
    await frame(layer, "seeded", [person("a")]);
    await frame(layer, "shortest", [person("a", -1)]);
    await frame(layer, "longest", [person("a", 1)]);
    await frame(layer, "short and long together", [person("a", -1), person("b", 1)]);
    await frame(layer, "swapped", [person("a", 1), person("b", -1)]);
    layer.dispose();
    const again = new PersonLayer(source);
    await frame(again, "reloaded longest", [person("a", 1)]);
    await frame(again, "reloaded shortest", [person("a", -1)]);
    again.dispose();
    expect(off).toEqual([]);
  }, 120000);
});
