const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const values = (v: unknown): string[] => {
  const all: unknown[] = object(v) && Array.isArray(v.enum) ? v.enum : [];
  return all.every((s): s is string => typeof s === "string") ? all : [];
};

// Only explicit enumerations. Never infer a destination from narrative text
// or treat a free string or a pattern as a closed set of available actions.
export function listedChoices(schema: unknown) {
  if (!object(schema) || !Array.isArray(schema.anyOf) || !schema.anyOf.length) return null;
  const actions = new Set<string>(), destinations = new Set<string>(), take = new Set<string>();
  let openTake = false, openPhone = false, openContacts = false, openUse = false;
  const contacts = new Set<string>();
  const byThing = new Map<string, Set<string>>();
  for (const variant of schema.anyOf as unknown[]) {
    if (!object(variant) || !object(variant.properties)) return null;
    const { name, arguments: args } = variant.properties;
    const verbs = values(name);
    if (verbs.length !== 1 || !object(args) || !object(args.properties)) return null;
    if (verbs[0] === "use") {
      const things = values(args.properties.thing);
      if (!values(args.properties.action).length) openUse = true;
      if (things.includes("phone") && (things.length !== 1 || !values(args.properties.action).length)) openPhone = true;
      for (const action of values(args.properties.action)) {
        actions.add(action);
        if (things.length !== 1 || !things[0]) continue;
        const choices = byThing.get(things[0]) ?? new Set<string>();
        choices.add(action);
        byThing.set(things[0], choices);
      }
    }
    if (verbs[0] === "say" && values(args.properties.on).includes("phone")) {
      const people = values(args.properties.to);
      if (!people.length || people.some(p => !/^@\S+$/u.test(p))) openContacts = true;
      for (const id of people) contacts.add(id);
    }
    if (verbs[0] === "take") {
      const items = values(args.properties.item);
      if (!items.length) openTake = true;
      for (const item of items) take.add(item);
    }
    if (verbs[0] === "go") for (const place of values(args.properties.to)) destinations.add(place);
  }
  return { actions, destinations, take, byThing, openTake, contacts, openContacts, openPhone, openUse };
}
