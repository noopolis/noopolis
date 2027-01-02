import { expect, test } from "vitest";
import { lifeSubjects, ownSentence, pronounOf, properWords, type LifeForTalk } from "./personal-talk-life.ts";

const story = "Mara teaches third grade. Her bandmate Fede called from Palermo. She is tired of the screen. When Julián goes quiet, she waits. "
  + "An envelope from the landlord has been on the table unopened since 21 March. She always reads before sleep. Diego locked the print shop and he kept the key. He never called back.";
const mara = { names: ["Mara"], pronoun: pronounOf(story), proper: properWords([story], ["Diego", "Julián"]) };

test("a sentence of the profile becomes the owner's own words, or is left out", () => {
  expect(mara.pronoun).toBe("she");
  expect(ownSentence("Her bandmate Fede called from Palermo.", mara)).toBe("my bandmate Fede called from Palermo");
  expect(ownSentence("She has kept six hundred dollars in a box since 2014.", mara)).toBe("I have kept six hundred dollars in a box since 2014");
  // Nothing to hold on to for a listener: no name, no date, nothing of the speaker's own.
  expect(ownSentence("She is tired of the screen.", mara)).toBeUndefined();
  expect(ownSentence("An envelope from the landlord has been on the table unopened since 21 March.", mara)).toBe("an envelope from the landlord has been on the table unopened since 21 March");
  expect(ownSentence("Diego locked the print shop and he kept the key.", mara)).toBe("Diego locked the print shop and he kept the key");
  // A verb form this can not make, a clause that hangs, a pronoun without an owner, a speech too long for one breath.
  expect(ownSentence("She always reads before sleep.", mara)).toBeUndefined();
  expect(ownSentence("When Julián goes quiet, she waits.", mara)).toBeUndefined();
  expect(ownSentence("He never called back.", mara)).toBeUndefined();
  expect(ownSentence("Julián told her mother about it.", mara)).toBeUndefined();
  expect(ownSentence("She has kept every letter that came from the coast since the year the school moved to the new building by the park.", mara)).toBeUndefined();
});

test("a life record gives talk its subjects, hidden ones stay marked, and words never leave the speaker's own profile", () => {
  const at = (part: string) => ["story", story.indexOf(part), story.indexOf(part) + part.length] as const;
  const life: LifeForTalk = {
    worries: [{ id: "worry-1", words: at("An envelope from the landlord has been on the table unopened since 21 March."), weight: 3 },
      { id: "worry-2", words: at("When Julián goes quiet, she waits."), weight: 2, who: { words: at("Julián"), id: "julian" }, hidden: true }],
    mind: [{ id: "mind-1", words: at("Her bandmate Fede called from Palermo."), who: { words: at("Fede") } }, { id: "mind-2", words: at("She always reads before sleep.") }],
  };
  expect(lifeSubjects(life, ([, from, to]) => story.slice(from, to), mara, id => id === "julian" ? "Julián" : undefined)).toEqual([
    { id: "worry-1", kind: "worry", form: "clause", words: "an envelope from the landlord has been on the table unopened since 21 March", weight: 3 },
    { id: "mind-1", kind: "mind", form: "clause", words: "my bandmate Fede called from Palermo", about: "Fede" },
  ]);
});
