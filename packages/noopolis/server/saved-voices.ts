export const VOICES_FILE = "voices.json";
const row = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The voice sheets in a file beside the scene: one sheet, a list, or { form, voices }. The run checks each line again. */
export function voicesIn(text: string): Record<string, unknown>[] {
  const data: unknown = JSON.parse(text), list = row(data) && Array.isArray(data.voices) ? data.voices as unknown[] : Array.isArray(data) ? data as unknown[] : [data];
  if (!list.every(row)) throw Error(VOICES_FILE + " holds a list of voice sheets of the form voice-1");
  const people = list.map(v => v.person);
  if (new Set(people).size !== people.length) throw Error(VOICES_FILE + " has two sheets of one person");
  return list;
}
