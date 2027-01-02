import { SAVED_FORM } from "@noopolis/builder/society";

interface Population { people: { id: string; [key: string]: unknown }[] }
export const LIVES_FILE = "lives.json";
const row = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The records in a file: one record, a list, or { form, lives }. */
export function livesIn(text: string): Record<string, unknown>[] {
  const data: unknown = JSON.parse(text), list = row(data) && Array.isArray(data.lives) ? data.lives as unknown[] : Array.isArray(data) ? data as unknown[] : [data];
  if (!list.every(row)) throw Error(LIVES_FILE + " holds a list of life records of the form " + SAVED_FORM);
  return list;
}
/** Saved records stand with the person in the scene, or in a file beside it. One person never has two. */
export function withSavedLives<P extends Population>(project: P, file: string | undefined): P {
  if (file === undefined) return project;
  const lives = new Map<string, unknown>();
  for (const life of livesIn(file)) {
    const person = project.people.find(p => p.id === life.person);
    if (!person) throw Error(LIVES_FILE + " has a record of somebody who is not in the scene: " + String(life.person));
    if (lives.has(person.id) || person["life"] !== undefined) throw Error("Two life records of " + person.id);
    lives.set(person.id, life);
  }
  return { ...project, people: project.people.map(p => lives.has(p.id) ? { ...p, life: lives.get(p.id) } : p) };
}
