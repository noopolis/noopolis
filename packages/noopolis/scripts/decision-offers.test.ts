import { expect, test } from "vitest";
import { decisionOffers, listedChoices, visibleChoices, menuNote, transferCoverage } from "./decision-offers.ts";

const variant = (verb: string, field: string, value: string) => ({ properties: {
  name: { enum: [verb] }, arguments: { properties: { [field]: { enum: [value] } } },
} });
const fridge = variant("use", "action", "check fridge"), move = variant("go", "to", "kitchen");
const see = { tick: 1, kind: "say", line: "x", agent: "a", place: "home", text: "I'll check the fridge later." };
const first = { index: 3, tick: 1, agent: "a", round: 1, request: 37, action: { name: "say", arguments: { text: see.text } },
  menu: listedChoices({ anyOf: [move, variant("use", "action", "make coffee")] }) };
const next = { ...first, index: 7, tick: 5, round: 3, action: { name: "go", arguments: { to: "kitchen" } } };

test("the first later choice excludes simultaneous requests, other people, and unrelated menu entries", () => {
  const other = { ...next, menu: listedChoices({ anyOf: [fridge] }), action: { name: "use", arguments: { action: "check fridge" } } };
  const r = decisionOffers([see], 2, 10, [first, { ...other, tick: 1 }, { ...other, agent: "b" }, next, { ...other, tick: 6 }], "kitchen");
  expect(r.rows).toEqual([{ command: 4, activity: "check fridge", when: "deferred", listed: false,
    next: { command: 8, afterSec: 8, listed: false, choseAction: false, routeListed: true, choseRoute: true } }]);
  const direct = decisionOffers([see], 2, 10, [first, other]);
  expect(direct).toMatchObject({ linked: 1, listed: 0, next: 1, nextListed: 1, nextChose: 1 });
  expect(direct.rows[0]?.next).not.toHaveProperty("routeListed");
  expect(JSON.stringify(direct)).not.toContain(see.text);
});

test("do not turn unmapped language or absent evidence into a declined opportunity", () => {
  const r = decisionOffers([see, { ...see, line: "y", tick: 2, text: "I'll sort out the weekend." }], 1, 4, [{ ...first, menu: null }]);
  expect(r).toMatchObject({ possiblePlans: 2, unmapped: 1, linked: 1, next: 0, rows: [{ listed: null, next: null }] });
  for (const choices of [[], [first, first], [{ ...first, action: { name: "say", arguments: { on: "phone" } } }]])
    expect(decisionOffers([see], 1, 4, choices)).toMatchObject({ unlinked: 1, linked: 0 });
  expect(decisionOffers([see, { ...see, tick: 2 }], 1, 4, [first]).linked).toBe(0);
  expect(decisionOffers([see, { ...see, line: "duplicate" }], 1, 4, [first]).linked).toBe(0);
  expect(decisionOffers([see], 1, 4, [{ ...first, action: { name: "say", arguments: { text: "Different" } } }]).linked).toBe(0);
});

test("a schema pattern, a public place name and a field with the wrong verb are not explicit use actions", () => {
  const schema = { anyOf: [variant("go", "action", "make coffee"), variant("read", "to", "kitchen"), {
    properties: { name: { enum: ["use"] }, arguments: { properties: { action: { pattern: "check fridge" } } } },
  }] };
  expect(listedChoices(schema)).toMatchObject({ actions: new Set(), destinations: new Set() });
  for (const malformed of [null, {}, { anyOf: [] }, { anyOf: [fridge, null] }, { anyOf: [move, { properties: {} }] }])
    expect(listedChoices(malformed)).toBeNull();
});

test("read aloud only literal object and action pairs the actor could select, preserving the menu at this command", () => {
  const use = (things: string[], actions: string[]) => ({ properties: { name: { enum: ["use"] },
    arguments: { properties: { thing: { enum: things }, action: { enum: actions } } } } });
  const hidden = { properties: { name: { enum: ["take"] }, arguments: { properties: { item: { pattern: "hidden" } } } } };
  const choice = listedChoices({ anyOf: [move, move, variant("go", "to", "kitchen with @x"), variant("take", "item", "scissors"),
    variant("take", "item", "cash 205"), variant("go", "to", "none"), variant("say", "text", "hidden"), variant("read", "from", "hidden"),
    use(["kettle"], ["make tea"]), use(["kettle"], ["boil water", "make tea"]), use(["phone"], ["transfer 50 to @a", "check balance"]),
    use(["window", "kettle"], ["hidden"]), hidden, variant("hand", "item", "hidden"), variant("take", "item", "paper\nA hidden")] });
  expect(visibleChoices(choice)).toEqual({ go: ["kitchen"], take: ["scissors"], use: [{ thing: "kettle", actions: ["make tea", "boil water"] }] });
  const line = menuNote(choice);
  expect(line).toContain("kettle");
  expect(line).not.toMatch(/hidden|@|205|phone|balance|50/u);
  expect(menuNote(null)).toBe("");
  const mixed = { ...move, properties: { ...move.properties, name: { enum: ["go", 5] } } };
  expect(visibleChoices(listedChoices({ anyOf: [mixed] }))).toBeNull();
  expect(menuNote(listedChoices({ anyOf: [variant("say", "text", "private")] }))).toBe("");
});

test("compare each phone transfer list with that request's explicit phone contacts, once per recipient", () => {
  const menu = (to: string[], action: string[], thing = "phone") => listedChoices({ anyOf: [
    { properties: { name: { enum: ["say"] }, arguments: { properties: { on: { enum: ["phone"] }, to: { enum: to } } } } },
    { properties: { name: { enum: ["use"] }, arguments: { properties: { thing: { enum: [thing] }, action: { enum: action } } } } },
  ] });
  const book = ["@alpha", "@beta", "@alpha"];
  const limited = ["transfer 1234 to @alpha", "transfer 10 to @alpha", "check balance"];
  const both = [...limited, "transfer 10 to @beta"];
  const stats = transferCoverage([menu(book, limited), menu(book, both), menu(book, [...both, "transfer 10 to @other"]),
    menu(book, limited, "cash machine"), menu(book, ["check balance"]), menu([], limited), menu(book, []),
    menu(["none"], both), menu(book, ["transfer any amount"]), null].map(m => ({ menu: m })));
  expect(stats).toEqual({ commands: 10, comparable: 3, limited: 1, unverified: 5, contacts: 6, absent: 1, additional: 1 });
  expect(JSON.stringify(stats)).not.toMatch(/alpha|beta|1234|transfer/);
});

test("a free form phone option prevents inferring a closed list from a second alternative", () => {
  const phone = (verb: string, fields: object) => ({ properties: {
    name: { enum: [verb] }, arguments: { properties: fields },
  } });
  const say = phone("say", { on: { enum: ["phone"] }, to: { enum: ["@a", "@b"] } });
  const use = phone("use", { thing: { enum: ["phone"] }, action: { enum: ["transfer 5 to @a"] } });
  for (const extra of [phone("say", { on: { enum: ["phone"] } }),
    phone("use", { thing: { enum: ["phone"] }, action: { pattern: ".*" } }),
    phone("use", { thing: { enum: ["phone", "bank"] }, action: { enum: ["transfer 10 to @b"] } })]) {
    const entry = { menu: listedChoices({ anyOf: [say, use, extra] }) };
    expect(transferCoverage([entry])).toMatchObject({ comparable: 0, limited: 0, unverified: 1 });
  }
});

test("follow a named activity across later menus and count several rounds at one tick only once", () => {
  const speech = { ...see, text: "I'm going to make some coffee." };
  const say = { ...first, action: { name: "say", arguments: { text: speech.text } }, menu: listedChoices({ anyOf: [move] }) };
  const offered = { ...next, index: 8, tick: 6, menu: first.menu };
  const chose = { ...offered, index: 10, tick: 8, action: { name: "use", arguments: { action: "make coffee" } } };
  const work = { kind: "used", tick: 8, agent: "a", action: "make coffee", thing: "kettle", room: "kitchen", taskId: "c", durationSec: 75 };
  const events = [speech, work, { ...work, kind: "task_end", status: "completed", tick: 83 }];
  const options = [say, { ...offered, tick: 1 }, { ...offered, tick: 2, agent: "b" }, { ...next, menu: say.menu }, offered,
    { ...offered, index: 9 }, chose, { ...offered, tick: 302 }];
  const result = decisionOffers(events, 1, 400, options);
  expect(result.windows).toMatchObject([{ command: 4, activity: "make coffee", when: "unspecified", fullWindow: true,
    laterTicks: 3, listedTicks: 2, firstListedSec: 5, firstChosenSec: 7, starts: 1, completions: 1, interruptions: 0 }]);
  const noWork = decisionOffers([speech], 1, 7, [say, { ...next, menu: null }, offered, chose]);
  expect(noWork.windows).toMatchObject([{ laterTicks: 2, listedTicks: 1, missingMenus: 1, firstChosenSec: null, fullWindow: false, starts: 0 }]);
  expect(JSON.stringify(noWork.windows)).not.toContain(speech.text);
});
