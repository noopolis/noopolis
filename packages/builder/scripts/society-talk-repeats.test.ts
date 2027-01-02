import { describe, expect, it } from "vitest";
import { asksOnly, avoidRule, vocabulary, notAReply, opening, repeats, talkedAbout, type PlaceLine } from "./society-talk-repeats.ts";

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
    expect(talkedAbout([mara("Rosa Paz called twice."), julian("Rosa Paz left tea on the counter.")], ["Rosa Paz", "Mara Delgado"])).toEqual([]);
  });

  it("uses Jaccard similarity for long teacher-mode replies and excludes resident names from worn words", () => {
    const shortLine = "The kettle is boiling and the yerba is fresh.";
    const longStory = "The kettle is boiling and the yerba is fresh, which reminds me of that rainy afternoon at the 2016 Buenos Aires Book Fair when we ducked under the tent, shared soggy empanadas, laughed at the leaking awning, and promised we would visit Mar del Plata before winter.";
    expect(repeats(longStory, shortLine)).toBe(false);
    expect(repeats(longStory, longStory.replace("before winter", "next autumn"))).toBe(true);

    const today = [
      mara("Rosa Paz brought bread from the bakery."),
      julian("Rosa Paz always wakes up early on Thursdays."),
      mara("Did Rosa Paz say anything about Nico Costa?"),
      julian("Rosa Paz waved to Nico Costa at the stairs."),
    ];
    expect(notAReply("Rosa Paz left lemons for Nico Costa by the door.", "mara", today, new Set(), { names: ["Rosa Paz", "Nico Costa"] })).toBe("");
    // Relaxed teacher-mode worn threshold (6) lets a sustained 4-line topic continue naturally.
    const topicLines = ["The pharmacy line stretched down Medrano.", "Pharmacy closed early today.", "Did the pharmacy have paracetamol?", "Pharmacy assistant checked the shelf."].map((t, i) => (i % 2 ? julian(t) : mara(t)));
    expect(notAReply("Let us try the pharmacy on Corrientes before the line grows.", "mara", topicLines, new Set(), { wornAt: 6 })).toBe("");
  });
});
