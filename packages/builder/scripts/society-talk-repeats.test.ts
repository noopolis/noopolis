import { describe, expect, it } from "vitest";
import { asksOnly, avoidRule, vocabulary, notAReply, opening, talkedAbout, type PlaceLine } from "./society-talk-repeats.ts";

const mara = (text: string): PlaceLine => ({ who: "mara", text });
const julian = (text: string): PlaceLine => ({ who: "julian", text });

describe("what is no reply", () => {
  it("turns down a question that answers a question, and lets an answer through", () => {
    const today = [mara("Julián, did you see the phone this morning?")];
    expect(notAReply("Mara, where were you when you went to bed?", "julian", today)).toBe("it answers a question with another question");
    expect(notAReply("It was on the table. I moved it to charge.", "julian", today)).toBe("");
    expect(notAReply("It was on the table. Why?", "julian", today)).toBe("");
  });

  it("turns down a line that opens like a recent one, the way the couple circled one question", () => {
    const today = [mara("Julián, did you see the notebook in the sink?"), julian("I left the kettle on, it is still warm.")];
    expect(notAReply("Did you see the fridge yesterday when you paid rent? I ask because it smells.", "mara", today)).toBe("it opens like a recent line (\"did you see...\")");
    expect(notAReply("Mara, did you see the rent receipt? I found it.", "julian", today)).toBe("it opens like a recent line (\"did you see...\")");
  });

  it("turns down a speaker opening the way its own last line did", () => {
    const today = [mara("Julián, how much did you spend on gear?"), julian("Not much, a cable.")];
    expect(notAReply("How much is a cable then, honestly, Julián?", "mara", today)).toBe("it opens like your last line (\"how much...\")");
    expect(notAReply("Fine. A cable is cheap.", "mara", today)).toBe("");
  });

  it("turns down a line that leans on what the talk kept coming back to", () => {
    const today = ["The rent is due Wednesday.", "Who has the rent receipt?", "The receipt is in the drawer, rent paid.", "Rent first, receipt later.", "Show me the receipt."]
      .map((text, index) => (index % 2 ? julian(text) : mara(text)));
    expect(notAReply("Where exactly is that receipt for the rent now?", "julian", today)).toBe("it goes over receipt and rent again");
    expect(notAReply("Lunch at one, I will make milanesas.", "julian", today)).toBe("");
  });

  it("never counts a place's own work words as old ground: a café comes back to its menu all day", () => {
    const today = ["Flat white for Gus.", "Is the flat white ready?", "Flat white needs olive oil.", "Olive oil is out, flat white waits.", "Make the flat white now."]
      .map((text, index) => (index % 2 ? julian(text) : mara(text)));
    expect(notAReply("Gus paid cash for his flat white at the counter, finally.", "julian", today)).toBe("it goes over flat and white again");
    const menu = vocabulary("Here: counter (buy espresso, buy olive-oil flat white v7).");
    expect(notAReply("Gus paid cash for his flat white at the counter, finally.", "julian", today, menu)).toBe("");
  });

  it("counts short words that carry the talk, such as the app and the time it shows", () => {
    const today = ["Show me the app now.", "The app says 11:30, same time.", "What time does the app show?", "Check the app, tell me the time.", "Fine, the app time is right."]
      .map((text, index) => (index % 2 ? julian(text) : mara(text)));
    expect(notAReply("Julián, look at the app again and read me the time.", "mara", today)).toBe("it goes over app and time again");
  });

  it("turns down what was said earlier today, however far back", () => {
    const today = [mara("The kettle is on and the yerba is fresh."), ...["Class at nine.", "Mixer works.", "Lunch at one.", "Nico called.", "Clap at nine.", "Rain later.", "Bread is gone."].map(julian)];
    expect(notAReply("The kettle is on and the yerba is fresh!", "julian", today)).toBe("it says again what was already said today");
  });

  it("names each turned-down line with its reason", () => {
    expect(avoidRule([{ text: "Did you see it?", why: "it answers a question with another question" }]))
      .toBe(" You already came up with these, and none was a reply: \"Did you see it?\" (it answers a question with another question). Say something new instead.");
    expect(avoidRule([])).toBe("");
  });

  it("reads openings, questions and what was talked about", () => {
    expect(opening("Mara, did you see the phone?")).toBe("did you see");
    expect(opening("So, when you woke up")).toBe("when you woke");
    expect(opening("Fine.")).toBe("");
    expect(asksOnly("Did you? Really?")).toBe(true);
    expect(asksOnly("I did. Did you?")).toBe(false);
    expect(talkedAbout([mara("The rent is late."), julian("Rent, rent, always the rent and the phone."), mara("Your phone rang.")], ["Mara", "Julián"])).toEqual(["rent", "phone"]);
  });
});
