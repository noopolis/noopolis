import { expect, it } from "vitest";
import { socialContacts, validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { setup } from "./society-autonomy-fixture.ts";
import { callsByName } from "./society-spoken-address.ts";

it("accepts direct names, not possessives, email, quoted addresses or reports", () => {
  const called = (text: string) => callsByName(text, "Ana Ruiz", "a-ruiz", "a");
  for (const text of ["Ana, please help.", "Thanks Ana!", "¿Ana?", "Ana can you help?", "Here, Ana.", "@a-ruiz Can you help?"])
    expect(called(text), text).toBe(true);
  for (const text of ["Ana is there.", "Have you seen Ana?", "Ana's bag.", "Ana’s bag.", "I think Ana, Bea or Lee.",
    "I said “Ana, hi!”", "She said ‘Hi, Ana!’", "He said “Hello, Ana, ...", "email@a-ruiz", "@a-ruiz-2", "Ana... is here", "I'm going to help Ana with the bag."])
    expect(called(text), text).toBe(false);
});

it("uses the explicit parent ties in both directions, without guessing from a name", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const child = project.people.find(p => p.id === "bruno");
  if (!child) throw Error("Missing resident");
  expect(socialContacts(project, child).parents).toEqual([{ id: "vale", title: "mother" }, { id: "martin", title: "father" }]);
  const relations = project.relations.map(tie => tie.type !== "Is parent of" ? tie :
    { ...tie, from: tie.to, to: tie.from, type: "Is child of" });
  const reversed = { ...project, relations };
  const family = (story: string) => socialContacts(reversed, { ...child, story }).parents;
  expect(family("Su padre Valeria y su madre Martin.")).toEqual([{ id: "vale", title: "father" }, { id: "martin", title: "mother" }]);
  expect(family("Valeria and Martín")).toEqual([{ id: "vale" }, { id: "martin" }]);
  expect(family("Father Martín, mother Martín.")).toEqual([{ id: "vale" }, { id: "martin" }]);
  expect(socialContacts({ ...project, relations: [] }, child).parents).toBeUndefined();
  expect(callsByName("Dad!", "Sam", undefined, "s", [{ id: "s", title: "father" }, { id: "b", title: "father" }])).toBe(false);
});

it("says he or she of close family only from the tie or the portrait, never from a name", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const pronouns = (id: string, note: string, portrait = "") => {
    const people = project.people.map(p => ({ ...p, soul: "", story: p.id === "vale" ? portrait : "" }));
    return socialContacts({ ...project, people, relations: [{ id: "r", from: "vale", to: "bruno", type: "Is parent of", strength: 4, note }] }, people.find(p => p.id === id)!).pronouns;
  };
  expect(pronouns("bruno", "")).toBeUndefined();
  expect(pronouns("bruno", "Father and daughter")).toEqual({ vale: "he" });
  expect(pronouns("vale", "Father and daughter")).toEqual({ bruno: "she" });
  expect(pronouns("bruno", "", "She sews. Her shop is small, and she likes it.")).toEqual({ vale: "she" });
});

it("gives a person their own ties, traits and goal as facts, and which side of a tie they are on", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const facts = (id: string) => {
    const person = project.people.find(p => p.id === id);
    if (!person) throw Error("Missing resident");
    return socialContacts(project, person);
  };
  expect(facts("rosa").traits).toEqual(["Dignified", "Sharp-eyed", "Independent"]);
  expect(facts("rosa").goal).toBe(project.people.find(p => p.id === "rosa")?.goal);
  expect(facts("rosa").goal).toMatch(/^Stay well indoors/);
  expect(facts("rosa").ties).toContainEqual({ other: "lucia", type: "Relies on", strength: 4, note: "Lucía brings groceries; Rosa sews cotton masks in return." });
  expect(facts("lucia").ties).toContainEqual({ other: "rosa", type: "Relies on", strength: 4, note: "Lucía brings groceries; Rosa sews cotton masks in return.", inward: true });
  expect(facts("bruno").ties?.filter(t => t.type === "Is parent of").map(t => [t.other, t.inward])).toEqual([["vale", true], ["martin", true]]);
  // Nobody learns of a tie between two others, and nothing is invented for an unrated or silent one.
  expect(facts("nico").ties?.map(t => t.other).sort()).toEqual(["elena", "tomas"]);
  const person = project.people.find(p => p.id === "nico");
  if (!person) throw Error("Missing resident");
  const bare = { ...project, relations: [{ id: "t", from: "nico", to: "rosa", type: "Knows", note: " " }, { id: "u", from: "nico", to: "dia-market", type: "Works at", note: "" }] };
  const plain = { ...person, traits: [], goal: " " };
  expect(socialContacts(bare, plain).ties).toEqual([{ other: "rosa", type: "Knows" }]);
  expect(socialContacts(bare, plain)).not.toHaveProperty("traits");
  expect(socialContacts(bare, plain)).not.toHaveProperty("goal");
  expect(socialContacts({ ...project, relations: [] }, plain)).not.toHaveProperty("ties");
});

it("gives bystanders the words without directing a parent's call at them", () => {
  const { world, wakes } = setup();
  world.speak("alma", "Thanks Dad!", "normal");
  expect(wakes).toEqual(["diego:called"]);
  expect(world.of("lucia").heard.at(-1)).toMatchObject({ called: false, text: "Thanks Dad!" });
  wakes.length = 0;
  world.speak("alma", "Where is the string, Mamá?", "normal");
  expect(wakes).toEqual(["lucia:called?"]);
  wakes.length = 0;
  world.speak("alma", "Hey Mom, Dad! Look!", "normal");
  expect(wakes.toSorted()).toEqual(["diego:called", "lucia:called"]);
  wakes.length = 0;
  world.speak("alma", "Dad said we could help Mom.", "normal");
  expect(wakes.toSorted()).toEqual(["diego:heard", "lucia:heard"]);
  wakes.length = 0;
  world.speak("lucia", "Good morning Diego! We're looking at Alma's drawing.", "normal");
  expect(wakes).toEqual(["diego:called"]);
  expect(world.of("alma").heard.at(-1)?.called).toBe(false);
});

it("only reacts to an inferred call if the name was still audible before departure", () => {
  const listen = (text: string, recipient?: string) => {
    const { world, view, where, wakes } = setup();
    view.simTimeSec = 300;
    world.speak("lucia", text, "normal", recipient);
    view.simTimeSec += 2;
    where.diego = { moving: true, to: "shop" };
    world.clock(2);
    return { heard: world.of("diego").heard.at(-1), calls: wakes.filter(w => w.startsWith("diego:called")) };
  };
  const long = "Can you get the envelope and put the papers in the drawer before lunch";
  expect(listen(long + ", Diego?")).toMatchObject({ heard: { band: "partial", called: false }, calls: [] });
  expect(listen("Diego, " + long + "?")).toMatchObject({ heard: { band: "partial", called: true }, calls: ["diego:called"] });
  expect(listen(long + "?", "diego")).toMatchObject({ heard: { band: "partial", called: true }, calls: ["diego:called"] });
});

it("recognizes a greeting or acknowledgment without turning a report into a call", () => {
  const parents = [{ id: "p", title: "mother" }, { id: "q", title: "father" }] as const;
  const call = (text: string, id: string) => callsByName(text, id === "p" ? "Mina" : "Lou", undefined, id, parents);
  for (const words of ["Mom and Dad!", "Thanks Mom and Dad!", "Mamá y Papá, ¿qué hora es?", "Hey Dad and Mum."])
    for (const id of ["p", "q"]) expect(call(words, id), words).toBe(true);
  for (const words of ["Mom and Dad are leaving.", "Thank Mom and Dad.", "I'll call Mom and Dad.", "Sounds good for Mum.", "Great idea for Dad!"])
    for (const id of ["p", "q"]) expect(call(words, id), words).toBe(false);
  for (const words of ["Alright Mina!", "All right Mina.", "Got it Mina!", "Sure thing Mum!", "I'm on it right away Mom.", "Great idea Mina!", "Sounds good Mina."])
    expect(call(words, "p"), words).toBe(true);
});

it("records a joint greeting for both listeners and leaves references as ordinary speech", () => {
  for (const words of ["Another day. Good morning, Diego and Alma!", "¡Hola Alma y Diego!"]) {
    const { world, wakes } = setup();
    world.speak("lucia", words, "normal");
    expect(wakes.toSorted()).toEqual(["alma:called", "diego:called"]);
  }
  for (const words of ["I saw Diego and Alma.", "She said “Good morning, Diego and Alma!”", "Diego and Alma are here.",
    "Hello, Diego and Alma’s friends.", "What a good morning Diego and Alma had."]) {
    for (const name of ["Diego", "Alma"]) expect(callsByName(words, name, undefined, "d"), words).toBe(false);
  }
});
