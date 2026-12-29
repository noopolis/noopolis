// Who wears which Roman garment set in a city dressed by period (`characters.period`, character-dressing.ts). Named
// people are dressed by role, means, age and sex; everyone else, the unnamed crowd, by a stable share drawn from the
// id. Looks only. Every rule here is RECONSTRUCTED: the people's sex comes from the given name's Latin ending (an
// inference), their means from the household (a salutatio household is a rich one), their trade from the role text,
// and the crowd shares are an estimate of a street, not a census.
import type { Person, Society } from "../project/schema.ts";
import { dressOf } from "../civics/civics-rules.ts";
import { dressHash, type CharacterDressing, type OutfitId } from "./character-dressing.ts";

// Given names the Pompeii and Rome data use for women (Latin -a and Greek -e, -io and -is endings that name a woman; Dama
// and Geta are men). Inferred.
const women = new Set([
  // Pompeii.
  "aegle", "ascula", "asellina", "caecilia", "caesia", "caprasia", "clodia", "cornelia", "doris", "fortunata",
  "iucunda", "iulia", "iunia", "livia", "meroe", "mustia", "nysa", "octavia", "optata", "philematio", "prima", "sabina", "salvia",
  "secunda", "thalia", "tullia", "verania", "vibia", "zmyrina",
  // Rome.
  "anicia", "antonia", "arruntia", "atilia", "aurelia", "chloe", "claudia", "daphne", "didia", "fabia", "flavia", "gellia",
  "helena", "helvia", "licinia", "petronia", "phyllis", "pompeia", "postumia", "sentia", "sergia", "statilia", "turrania",
  "ulpia", "valeria", "vergilia", "vipsania",
]);

/** What the role text and household say about a person: used by periodOutfit and its tests. */
export interface PeriodFacts { role: string; woman: boolean; child: boolean; wealthy: boolean }

const has = (role: string, words: RegExp): boolean => words.test(role);

/** The garment set of one person of the period. Order matters: trade and station first, then sex and age. */
export function periodOutfit({ role, woman, child, wealthy }: PeriodFacts): OutfitId {
  if (child) return "tunica-puer";
  if (has(role, /\bretiarius\b/i)) return "gladiator-retiarius";
  if (has(role, /\b(gladiator|thracian|murmillo|secutor|hoplomachus)\b/i)) return "gladiator-thraex";
  // The cult of Isis wore white linen. The state cults' priests wore the toga praetexta, their priestesses the stola.
  if (has(role, /\b(isis|acolyte|choir)\b/i)) return "sacerdos-linen";
  if (has(role, /\bpriestess\b/i)) return "stola-palla";
  if (has(role, /\b(priest|flamen)\b/i)) return "toga-praetexta";
  if (has(role, /\b(actor|mime|performer|musician|dancer)\b/i)) return "histrio";
  if (has(role, /\b(soldier|centurion|legionary|auxiliary|guardsman)\b/i)) return "miles-sagum";
  if (has(role, /\bwatchman\b/i)) return "worker-cloak";
  if (woman) return wealthy || has(role, /\b(matrona|domina|patron|proprietor|merchant|banker)\b/i) ? "stola-palla" : "tunica-femina";
  // Magistrates and the town council wore the toga on public business.
  if (has(role, /\b(duovir|aedile|decurion)\b/i)) return "toga";
  const free = has(role, /\bfreed\b/i);
  if (!free && has(role, /\b(carrier|porter|stoker|treader|presser|miller|plumber|carter|server|cellar|usher)\b/i)) return "tunica-servus";
  if (has(role, /\b(baker|fuller|weaver|keeper|cook|vendor|seller|stall|vineyard|muleteer|foreman|smith|lamp|inspector)\b/i)) return "tunica-opifex";
  return wealthy || has(role, /\b(merchant|banker|broker|factor|advocate|patron|manager|steward|host|overseer|proprietor|clerk|scribe)\b/i) ? "tunica-citizen" : "tunica-poor";
}

// The crowd's shares of a street, in per cent (reconstructed): men of small means, citizens and freedmen, a few in the
// toga, children, slaves, workers, women of the working households and matrons, and a few of the trades and callings
// the city had (priests of Isis, soldiers passing through; actors and gladiators in their own places only).
const crowd: readonly (readonly [OutfitId, number])[] = [
  ["tunica-poor", 16], ["tunica-citizen", 15], ["toga", 4], ["tunica-puer", 13], ["tunica-servus", 13], ["tunica-opifex", 13],
  ["tunica-femina", 12], ["stola-palla", 5], ["worker-cloak", 3], ["miles-sagum", 2], ["sacerdos-linen", 1], ["histrio", 1],
  ["gladiator-thraex", 1], ["gladiator-retiarius", 1],
];
const cumulative = (() => {
  let sum = 0;
  return crowd.map(([id, share]) => [id, (sum += share)] as const);
})();

// Stage dress stays in the theatre, and arms in the arena and the gladiators' school. The figures of those places have
// an id picked for its dress, which ends in "~" and a number.
const venueDress: readonly OutfitId[] = ["histrio", "gladiator-thraex", "gladiator-retiarius"];

/** The garment set of an unnamed figure, by its id: the same id always wears the same. */
export function periodCrowdOutfit(id: string): OutfitId {
  const roll = dressHash(id) % 100, outfit = cumulative.find(([, upTo]) => roll < upTo)?.[0] ?? "tunica-poor";
  return venueDress.includes(outfit) && !/~\d+$/.test(id) ? "tunica-citizen" : outfit;
}

/** The outfits of the unnamed crowd, with their per cent shares (for a check that adds up and wears no modern dress). */
export const periodCrowdShares: readonly (readonly [OutfitId, number])[] = crowd;

/** Person ids to outfits for a city dressed by period. `get` answers any id: a named person's own set, else the crowd's. */
export class PeriodOutfits extends Map<string, OutfitId> {
  override get(id: string): OutfitId {
    return super.get(id) ?? periodCrowdOutfit(id);
  }
}

const salutatio = (project: Pick<Society, "teams">, person: Person): boolean =>
  person.teamIds.some((id) => project.teams.find((team) => team.id === id)?.affordances?.some((a) => a.kind === "salutatio"));

/** The outfit of every person in a project under a period dressing, and of the crowd by `get`. */
export function periodOutfits(project: Pick<Society, "teams" | "people" | "civics">, dressing: CharacterDressing): PeriodOutfits {
  const outfits = new PeriodOutfits();
  for (const person of project.people) {
    const civic = dressOf(project, person);
    const role = civic && civic !== "civilian" ? dressing.roles[civic]?.outfit : undefined;
    if (role) { outfits.set(person.id, role); continue; }
    const given = person.name.split(" ")[0]?.toLowerCase() ?? "";
    outfits.set(person.id, periodOutfit({
      role: person.role, woman: women.has(given), child: person.householdRole === "child", wealthy: salutatio(project, person),
    }));
  }
  return outfits;
}
