// Actions that take what the agent names: "withdraw {amount}" is said as "withdraw 20", "transfer {amount} to {person}"
// as "transfer 20 to @max". One matcher for every bundle, and the choices a small model's grammar may pick from.

/** The sums the decoding grammar offers for "{amount}"; a model with free text may name any whole sum. */
export const AMOUNT_CHOICES = [5, 10, 20, 50] as const;

const escape = (text: string): string => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
const norm = (text: string): string => text.trim().toLowerCase().replace(/\s+/g, " ");

/** The action an agent's words name, with the amount and person it filled in. */
export function matchAction<A extends { name: string }>(actions: readonly A[], said: string): { action: A; amount?: number; person?: string } | undefined {
  const want = norm(said);
  for (const action of actions) {
    const name = norm(action.name);
    if (!name.includes("{")) {
      if (name === want) return { action };
      continue;
    }
    const order: string[] = [];
    const pattern = escape(name).replace(/\\?\{(amount|person)\\?\}/g, (_whole, arg: string) => {
      order.push(arg);
      return arg === "amount" ? "(\\d+)" : "(@?[\\w .'-]+?)";
    });
    const match = new RegExp("^" + pattern + "$").exec(want);
    if (!match) continue;
    const found: { action: A; amount?: number; person?: string } = { action };
    order.forEach((arg, i) => {
      const value = match[i + 1] ?? "";
      if (arg === "amount") found.amount = Number(value);
      else found.person = value.trim();
    });
    return found;
  }
  return undefined;
}

/** Every way to say an action: each amount choice and each person filled in. */
export function actionChoices(name: string, people: readonly string[]): string[] {
  let out = [name];
  if (name.includes("{amount}")) out = out.flatMap((each) => AMOUNT_CHOICES.map((sum) => each.replace("{amount}", String(sum))));
  if (name.includes("{person}")) out = out.flatMap((each) => people.map((person) => each.replace("{person}", person)));
  return out;
}
