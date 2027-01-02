import { expect, test } from "vitest";
import { withSavedLives } from "./saved-lives.ts";

const scene = { people: [{ id: "ada" }, { id: "ben", life: { person: "ben" } }] }, file = (...lives: unknown[]) => JSON.stringify({ form: "life-2", lives });
test("a record beside the scene comes to its person", () => {
  expect(withSavedLives(scene, file({ person: "ada", aims: [] })).people).toEqual([{ id: "ada", life: { person: "ada", aims: [] } }, scene.people[1]]);
  expect(withSavedLives(scene, undefined)).toBe(scene);
});
test("nobody has two records, and no record is without a person", () => {
  expect(() => withSavedLives(scene, file({ person: "ben" }))).toThrow("Two life records of ben");
  expect(() => withSavedLives(scene, file({ person: "ada" }, { person: "ada" }))).toThrow("Two life records of ada");
  expect(() => withSavedLives(scene, file({ person: "cleo" }))).toThrow("not in the scene");
});
