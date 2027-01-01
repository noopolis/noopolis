/** Requests name a thing. Do not copy motives, pronouns or a private goal into a line. */
export function loanLabel(label: string) {
  const name = label.trim().toLowerCase().replace(/^\p{Lu}[\p{L}-]*['’]s\s+/iu,"");
  return /^(?:(?:colou?red )?pencils?|crayons?)$/.test(name) ? "pencils" : name;
}
export function requestedItem(text: string) {
  const item = /\b(?:can i (?:borrow|have|take)|could i borrow|could you pass(?: me)?|can you (?:pass|lend)(?: me)?|do you still have|have you got|do you happen to have) (?:any |some |the |those |your |an? )?([^?!.]+?)\?/i.exec(text)?.[1];
  return item ? loanLabel(item.replace(/ to (?:draw|cut some cardboard)$/i,"")) : undefined;
}
export function personalItem(goal?: string) {
  // A deliberately narrow self-declaration. A person's biography is not a request.
  const item = /^I (?:need|want to borrow) (?:an?|some|the) ([\p{L}\d'-]+(?: [\p{L}\d'-]+){0,3})[.!]?$/iu.exec(goal?.trim() ?? "")?.[1];
  return item && !/\b(for|with|to|of|my|your|their|her|his|our)\b|['’]s\b/i.test(item) ? loanLabel(item) : undefined;
}
export function missingSupply(drawing:boolean, cutting:boolean, named:string|undefined, holds:(label:string)=>boolean) {
  if (drawing && !holds("pencils")) return "pencils";
  if (cutting && !holds("scissors")) return "scissors";
  if (named && !holds(named)) return named;
  return undefined;
}
