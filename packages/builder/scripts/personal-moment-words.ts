// Plain words for the short moments at a till and at somebody's door, for a person without a written sheet of their own.

/** What can be said at a till or during a visit. The speaker's part in it is clear from the move. */
export type Move = "till.greet" | "till.greet.back" | "till.ask" | "till.ask.yes" | "till.ask.no" | "till.order" | "till.total" | "till.pay" | "till.thanks" | "till.bye" | "till.bye.back"
  | "visit.greet" | "visit.greet.back" | "visit.seat" | "visit.seat.yes" | "visit.seat.no" | "visit.drink" | "visit.drink.yes" | "visit.drink.no" | "visit.bye" | "visit.bye.back";
/** The speaker's part, seen from the place and not from a job title: who works the post where people pay, who is served there, who lives here, who came. */
export type Role = "customer" | "seller" | "guest" | "host";
/** `since`: when this meeting began. */
export interface MomentInfo { as?: Role; waiting?: boolean; item?: string; price?: string; drink?: string; method?: "cash" | "card"; since?: number }
/** Who words a moment. Undefined means that this person has no line for it and can only nod. */
export interface MomentWords {
  momentLines(move: Move, listener: string, info: MomentInfo): readonly string[] | undefined;
  /** `from`: who said the heard line. */
  momentOf(text: string, from?: string): string | undefined;
}
const plain: Readonly<Record<Move, readonly string[]>> = {
  "till.greet": ["Hello.", "Hi.", "Morning."], "till.greet.back": ["Hello.", "Hi there."],
  "till.ask": ["I couldn't find any {item}.", "No {item} today?"], "till.ask.yes": ["There's more at the back."], "till.ask.no": ["No, we're out of it."],
  "till.order": ["{item}, please."], "till.total": ["That's {price}.", "{price}, please."], "till.pay": ["Here you are."],
  "till.thanks": ["Thank you.", "Thanks."], "till.bye": ["Bye.", "See you."], "till.bye.back": ["Bye.", "Take care."],
  "visit.greet": ["Hello, {name}.", "Hi, {name}."], "visit.greet.back": ["Hello.", "Hi, {name}."],
  "visit.seat": ["Have a seat.", "Sit down, please."], "visit.seat.yes": ["Thanks."], "visit.seat.no": ["I'm fine, thanks."],
  "visit.drink": ["Some {drink}?", "Do you want some {drink}?"], "visit.drink.yes": ["Yes, please."], "visit.drink.no": ["No, thank you."],
  "visit.bye": ["I'm off. Bye, {name}.", "I have to go. Bye."], "visit.bye.back": ["Bye.", "Thanks for coming."],
};
const first = (name: string) => name.split(" ")[0] ?? name;
const shape = (line: string) => new RegExp("^" + line.replace(/[.?]/g, "\\$&").replace("{price}", "\\$\\d+").replace(/\{\w+\}/g, ".+") + "$", "i");
/** An order is no shape: the seller knows it from the own price list. */
const shapes = Object.entries(plain).filter(([move]) => move !== "till.order").flatMap(([move, lines]) => lines.map(line => [shape(line), move] as const));

export const plainMoments = (nameOf: (who: string) => string): MomentWords => ({
  momentLines(move, listener, { item, price, drink }) {
    const slots: Record<string, string | undefined> = { item, price, drink, name: first(nameOf(listener)) };
    const lines = plain[move].filter(line => [...line.matchAll(/\{(\w+)\}/g)].every(m => slots[m[1]!] !== undefined));
    return lines.length ? lines.map(line => line.replace(/\{(\w+)\}/g, (_, slot: string) => slots[slot]!)) : undefined;
  },
  momentOf: text => shapes.find(([re]) => re.test(text.trim()))?.[1],
});
/** A heard line by its kind alone. The same "Hi." serves at a till and at a door, and as an answer. */
export const kindOf = (move: string) => move.replace(/^(?:till|visit)\./, "").replace(/\.back$/, "");
