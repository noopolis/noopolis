import type { Feeling, Zone } from "./personal-life-types.ts";

// Small fields of meaning. Each holds single words, never a phrase of a person or a scene.
const field = (s: string) => new Set(s.split(" "));
const verbs = field(`answer arrange ask bake boil borrow bring brush build buy call carry cheer check clean collect comfort compare complete cook start drink eat
copy count cut decide deliver design draw dry dust edit empty enjoy explain feed file fill find finish fix fold follow forget gather get give glue go grade
greet hand hang hear heat help hem hide hold hug invite iron join keep knead knit label lay learn leave let lie listen look make mark measure meet mend
mix move nap open order organise organize pack paint pay phone photograph pick plan plant play polish post pour practice practise prepare press print promise proofread protect put
read recite record recover rehearse relax remember remind repair reply repot rest return ring rinse sand save scan scrub sell send serve set sew share sharpen shop show
sing sit sketch sleep soak solve sort speak spend stay stop store stretch study support sweep take talk teach tell test think thank tidy tie translate trim try tune type
understand unpack untangle use visit wait wake walk breathe wash watch water wear win wipe wire work worry wrap write be do have mail thread sweep wind stitch oil swap trade`.split(/\s+/).join(" "));
export const isVerb = (w: string) => verbs.has(w);
/** The plain form of a finite verb. Undefined when it is not one that this list has. */
export const plain = (w: string) => [w, w.replace(/ies$/, "y"), w.replace(/s$/, ""), w.replace(/es$/, "")].find(v => verbs.has(v));
export const wish = field("want wants need needs plan plans hope hopes like likes love loves intend intends mean means promise promises aim aims try tries has have wishes wish wanted ought");
export const standing = field("keep stay remain be spare hold save wait protect");
export const thinking = field("decide think figure find know understand wonder choose plan see remember worry hope consider look seem appear forget settle");
export const resting = field("rest sleep nap relax recover doze lie sit slow unwind snooze breathe");
export const restful = field("nap rest sleep breath feet bed break lie-down siesta slowly easy");
export const moving = field("go walk run drive travel visit ride climb leave");
export const turning = field("stop avoid skip quit ignore forget resist refuse");
export const aloof = field("clear away out far distance");
export const hiding = field("secret secretly surprise hide hides hiding notice notices noticing unnoticed telling knowing quietly finds");
export const kin = field(`mother father mum mom dad son daughter wife husband brother sister grandson granddaughter grandmother grandfather grandma grandpa aunt uncle cousin partner
neighbour neighbours neighbor neighbors friend friends child children kids family household parents customers customer guests boss manager supervisor doctor nurse teacher coach director landlord landlady editor colleagues people everyone everybody somebody someone elders patient patients`.split(/\s+/).join(" "));
export const timeWords = field(`morning mornings afternoon evening evenings night nights noon midday midnight breakfast lunch lunchtime dinner supper today tonight tomorrow week weeks weekend day days hour hours minute minutes
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december later dawn sunrise sunset spring summer autumn winter bedtime while shift`.split(/\s+/).join(" "));
const trouble: [RegExp, 1 | 2 | 3][] = [
  [/^(?:fever|faint(?:ed|s)?|fall|fell|ill|sick|hospital|debt|debts|evicted|lost|died|dead|death|fired|quit|quitting|cancer|owes?|owed|overdue|crying|cries)$/, 3],
  [/^(?:afraid|scared|worr(?:y|ies|ied|ying)|cough|pain|hurts?|hurt|headache|ache|aches|sore|swollen|broken|broke|unpaid|paid|rent|loan|bill|bills|late|missing|wrong|bad|worse|upset|angry|fight|fights|fighting|argument|complain(?:ed|s)?|trouble|problem|lies?|lied|hiding|secret|infected|lose|losing|forgets?|forgot|gas|hate|hates|ashamed|unopened|cancelled|closed|anxious|nervous|hardly)$/, 2],
  [/^(?:tired|noise|noisy|alone|lonely|quiet|risk|risky|hard|proud|doubt|doubts|unsure|still|nobody|never|stop|stopped|spoil|stain|short|slow)$/, 1],
];
/** How much trouble a word carries: 0 for none. */
export const gravity = (w: string): 0 | 1 | 2 | 3 => trouble.find(([r]) => r.test(w))?.[1] ?? 0;
export const feelings: [Feeling, RegExp][] = [
  ["strain", /^(?:fight|fights|argue|argued|argument|dodge|hiding|hides|lied|lie|angry|snapped|strain|strained|stopped|complain(?:ed|s)?|avoid|avoids|loan|owes|jealous|quarrel)$/],
  ["owes", /^(?:owe|promised?|promises|borrowed|lent|return|debt|apologi[sz]e|thank)$/],
  ["worry", /^(?:worr(?:y|ied|ies)|cough|fever|ill|sick|pills|asthma|eats|hardly|frail|hurt|hurts|upset|afraid|protect)$/],
  ["joy", /^(?:laugh|laughs|laughed|jokes?|loves?|loved|fun|funny|play|plays|dance|danced|kiss|proud|sings?)$/],
  ["trust", /^(?:trust|trusts|confided?|confessed|relies|secret|told)$/],
  ["care", /^(?:care|cares|help|helps|support|feed|fed|check|brings|comfort|together|minds|watch(?:es)?)$/],
];
const rooms: [Zone, RegExp][] = [
  ["bathroom", /^(?:bath|shower|teeth|toilet|medicine|towels?|laundry|mirror|gargle)$/],
  ["bedroom", /^(?:bed|sheets|mattress|wardrobe|pillows?|drawers?|blankets?|clothes|suitcase)$/],
  ["kitchen", /^(?:kitchen|stove|oven|fridge|freezer|kettle|sink|dough|bread|loaf|loaves|cake|soup|meal|food|egg|eggs|flour|scales|jars?|spoons?|cups?|plates?|dishes|pots?|pans?|knives|knife|vegetables|fruit|cheese|beans|rice|pasta|lunch|dinner|breakfast|supper|jam|sauce|salt|starter|yeast|cupboard|groceries|spices?|hose|coffee|tea|mate|cookies|table)$/],
  ["living room", /^(?:sofa|window|balcony|tv|television|desk|living|plants?|flowers?|ferns?|books?|shelf|shelves|carpet|piano|records?|radio|track)$/],
];
/** The room that a thing is usually used in. A person without such a word picks a usual place. */
export const roomFor = (words: readonly string[]) => rooms.find(([, r]) => words.some(w => r.test(w)))?.[0];
export const workplace = /^(?:work|shop|shops?|workshop|office|school|till|counter|hospital|clinic|garage|queue|market|station|studio|library|stadium|park|street|church|café|cafe|bank|ward|lab|theatre|theater)$/;
/** Verbs that say nothing about what the hands do. */
export const bareAct = field("get have be win become let do wait");
/** Acts that need somebody who receives them. */
export const giving = field("hand tell give serve sell answer offer greet warn");
export const calling = field("call phone ring telephone message text write");
/** Acts done with words alone. What is said is the business of the talk, not of the act. */
export const saying = field("ask tell talk speak apologise apologize persuade convince confess say thank invite greet compliment");
/** People without a name or a single role. Nobody can be looked for among them. */
export const generic = field("neighbours neighbors neighbor neighbour friends children kids parents people everyone everybody somebody someone customers customer guests colleagues elders patients patient family household");
export const feelingNames = ["care", "worry", "strain", "owes", "trust", "joy"] as const;
