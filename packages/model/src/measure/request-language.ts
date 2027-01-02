/** A small English vocabulary. One concrete noun per request. No inferred pronouns,
 * automatic grading of intent or requirement that the other person comply. */
const concrete = /^(?:(?:colou?red|colour|red|blue|green|black|white|drawing|shopping|paper|plastic|cloth|face|clean|spare|house|car|front door|kitchen|sewing) )?(?:pencils?|pens?|crayons?|markers?|books?|notebooks?|keys?|bags?|totes?|masks?|cups?|mugs?|plates?|glass(?:es)?|forks?|spoons?|knife|knives|scissors|tape|towels?|phones?|chargers?|bottles?|water|milk|coffee|tea|bread|butter|salt|sugar|rice|flour|eggs?|tickets?|napkins?|tissues?|bowls?|sauce|pepper|cheese|beer|wine)$/iu;
const article = /^(?:the|an?|my|our|your|some|that|this|those|these) /iu;
type Form = "question" | "imperative" | "first-person" | "fragment";

function parseClause(input: string): { item: string; form: Form } | undefined {
  // One optional vocative. Longer conditionals or reported speech stay out.
  const clause = input.toLowerCase().trim().replace(/^(?!(?:please|if|when|no|never|don't)\b)\p{L}+, +/u, "");
  const please = /^please[,]? |,? please$/u.test(clause);
  const bare = clause.replace(/^please[,]? /u, "").replace(/,? please$/u, "");
  const question = /^(?:can|could|will|would) you (?:please )?/u.exec(bare);
  const words = bare.slice(question?.[0].length ?? 0);
  const transfer = /^(pass|hand|bring|fetch|get|give|grab|reach) (me |us )?/u.exec(words);
  const self = /^(?:can|could|may) (?:i|we) (?:please )?(?:borrow|have|get|use|take) /u.exec(words);
  let form: Form, object: string;
  if (transfer) {
    if (!question && !please && !transfer[2] && !["hand", "pass"].includes(transfer[1] ?? "")) return;
    if (words === "get the phone") return;
    form = question ? "question" : "imperative";
    object = words.slice(transfer[0].length).replace(/ (?:down|over|over here|here|for me|to me)$/u, "");
  } else if (question) return;
  else if (self) {
    form = "first-person";
    object = words.slice(self[0].length);
  } else if (please) {
    form = "fragment";
    object = words;
  } else return;
  const item = object.replace(article, "");
  if (concrete.test(item)) return { form, item };
}

export function requestLanguage(text: string) {
  for (const clause of text.normalize("NFC").replace(/\s+/gu, " ").split(/[?!.;]+/u)) {
    const result = parseClause(clause);
    if (result) return result;
  }
}

export const itemKey = (text: string) => text.toLowerCase().normalize("NFC").replace(/coloured/g, "colored")
  .replace(/['’]s\b/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()
  .replace(/\bknives$/u, "knife").replace(/\bglasses$/u, "glass").replace(/(?<!s)s$/u, "");

export function matchingItem(item: string, name: string) {
  const label = itemKey(item), noun = itemKey(name);
  if (label === noun) return true;
  if (!label.endsWith(" " + noun)) return false;
  // Avoid credit for a different compound sold as a separate product.
  if (noun === "butter" && /\b(?:peanut|almond|cashew|sunflower|cocoa|apple) butter$/u.test(label)) return false;
  return true;
}
