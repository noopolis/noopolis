import { stringify } from "yaml";
import { cutoff, archiveURL, archiveDigests, asStory, isTopic, italianPresidency, publicBriefs, topicKeys, topics, type TopicKey } from "./summit-archive.ts";
import { evianReplay } from "./summit-replay.ts";

// A dated public account of what a leader emphasized, coded as topics.
export interface SummitReference {
  date: string;
  themes: TopicKey[];
  text: string;
  url: string;
}
// A pre-summit brief from an earlier G7, the input for a training or validation case.
interface EarlierBrief {
  group: string;
  cutoff: string;
  date: string;
  text: string;
  url: string;
}
// One historical forecasting case: who spoke, the brief they had and what they emphasized.
export interface SummitCase extends EarlierBrief {
  id: string;
  speaker: string;
  office: string;
  reference: SummitReference;
}
interface DatasetRecord {
  id: string;
  group: string;
  input: { prompt: string };
  reference: SummitReference;
}

const label = (date: string, themes: TopicKey[], text: string, url: string): SummitReference => ({ date, themes, text, url });
// Evaluator-side only. The playable world and its exported agents contain no reference answers.
export const summitRecord: Record<string, SummitReference> = {
  "mark-carney": label(
    "2026-06-17",
    ["minerals", "ai"],
    "Canada’s summit account records Carney’s work on the minerals alliance and his intervention on Canada’s AI strategy.",
    "https://www.pm.gc.ca/en/news/news-releases/2026/06/17/prime-minister-carney-secures-new-partnerships-defence-and-critical",
  ),
  "emmanuel-macron": label(
    "2026-06-17",
    ["trade", "partnerships"],
    "Macron’s closing account discussed global economic imbalances and the declaration on international partnerships.",
    "https://www.elysee.fr/front/pdf/elysee-module-26942-fr.pdf",
  ),
  "friedrich-merz": label(
    "2026-06-17",
    ["ukraine", "trade"],
    "Merz highlighted the G7’s common position on Ukraine and progress in discussing economic imbalances.",
    "https://www.bundesregierung.de/breg-de/suche/merz-g7-abschlussstatement-2442036",
  ),
  "giorgia-meloni": label(
    "2026-06-16",
    ["minerals", "partnerships"],
    "In the Italian readout, Meloni thanked Carney for priority access to mineral stocks and the two leaders agreed to strengthen their partnership.",
    "https://ambottawa.esteri.it/it/news/dall_ambasciata/2026/06/vertice-g7-2026-colloquio-del-presidente-meloni-con-il-primo-ministro-del-canada/",
  ),
  "sanae-takaichi": label(
    "2026-06-17",
    ["ai"],
    "At the working lunch Takaichi called for investment in trustworthy AI and attention to risks for children.",
    "https://www.mofa.go.jp/ecm/epc/pageite_000001_00004.html",
  ),
  "keir-starmer": label(
    "2026-06-15",
    ["ukraine", "energy"],
    "Starmer linked support for Ukraine to keeping its electricity system running through future winters.",
    "https://www.gov.uk/government/news/pressure-piled-on-russia-as-prime-minister-steps-up-support-to-power-ukraine-at-g7-summit",
  ),
  "donald-trump": label(
    "2026-06-15",
    ["diplomacy", "energy"],
    "Speaking alongside Macron, Trump discussed the agreement with Iran and connected it with lower oil prices.",
    "https://www.govinfo.gov/content/pkg/DCPD-202600404/pdf/DCPD-202600404.pdf",
  ),
  "antonio-costa": label(
    "2026-06-15",
    ["ukraine", "diplomacy"],
    "Costa called for sustained support for Ukraine and welcomed the US-Iran agreement while discussing navigation through Hormuz.",
    "https://www.consilium.europa.eu/en/press/press-releases/2026/06/15/remarks-by-president-antonio-costa-at-the-press-conference-ahead-of-the-g7-summit-in-evian/",
  ),
  "ursula-von-der-leyen": label(
    "2026-06-15",
    ["trade", "energy"],
    "Von der Leyen discussed excess production and trade imbalances, then called for more resilient energy transit routes.",
    "https://europa.eu/newsroom/ecpc-failover/pdf/statement-26-1365_en.pdf",
  ),
};
const earlierBriefs: Record<"hiroshima" | "apulia" | "kananaskis", EarlierBrief> = {
  hiroshima: {
    group: "hiroshima-2023",
    cutoff: "2023-05-19",
    date: "2023-05-18",
    text: "Ahead of Hiroshima, the British and Japanese prime ministers discussed closer ties, economic security and support for Ukraine.",
    url: "https://www.gov.uk/government/news/pm-meets-with-prime-minister-fumio-kishida-of-japan-18-may-2023",
  },
  apulia: {
    group: "apulia-2024",
    cutoff: "2024-06-13",
    date: "2024-01-02",
    text: "Italy’s presidency named Ukraine, relations with Africa, trade and artificial intelligence in its programme.",
    url: italianPresidency,
  },
  kananaskis: {
    group: "kananaskis-2025",
    cutoff: "2025-06-15",
    date: "2025-06-07",
    text: "Canada’s pre-summit programme covered community security, critical minerals, digital technology and partnerships.",
    url: "https://www.pm.gc.ca/en/news/news-releases/2025/06/07/prime-minister-carney-announces-canadas-g7-priorities",
  },
};
function example(
  summit: keyof typeof earlierBriefs, id: string, speaker: string, office: string, reference: SummitReference,
): SummitCase {
  return { id, speaker, office, ...earlierBriefs[summit], reference };
}
export const practice: SummitCase[] = [
  example(
    "hiroshima",
    "hiroshima-trudeau",
    "Justin Trudeau",
    "Prime Minister of Canada",
    label(
      "2023-05-21",
      ["ukraine", "partnerships"],
      "Canada’s summit account emphasized continued support for Ukraine and stronger ties with partners.",
      "https://www.pm.gc.ca/en/news/news-releases/2023/05/21/prime-minister-strengthens-ties-our-international-partners-g7-summit",
    ),
  ),
  example(
    "hiroshima",
    "hiroshima-kishida",
    "Fumio Kishida",
    "Prime Minister of Japan",
    label(
      "2023-05-21",
      ["ukraine", "partnerships"],
      "Kishida discussed Ukraine and direct dialogue with invited partner countries in his closing remarks.",
      "https://www.mofa.go.jp/policy/economy/summit/hiroshima23/en/topics/detail048/",
    ),
  ),
  example(
    "apulia",
    "apulia-sunak",
    "Rishi Sunak",
    "Prime Minister of the United Kingdom",
    label(
      "2024-06-14",
      ["ukraine", "ai"],
      "Sunak’s press remarks addressed help for Ukraine and international coordination on AI safety.",
      "https://www.gov.uk/government/speeches/prime-ministers-remarks-at-the-g7-press-conference",
    ),
  ),
  example(
    "apulia",
    "apulia-trudeau",
    "Justin Trudeau",
    "Prime Minister of Canada",
    label(
      "2024-06-14",
      ["energy", "partnerships"],
      "Canada’s second-day account described clean energy work and cooperation with partners on international development.",
      "https://www.pm.gc.ca/en/news/news-releases/2024/06/14/prime-minister-trudeau-advances-shared-progress-and-prosperity-g7-summit",
    ),
  ),
];
export const validationCases: SummitCase[] = [
  example(
    "kananaskis",
    "kananaskis-carney",
    "Mark Carney",
    "Prime Minister of Canada",
    label(
      "2025-06-17",
      ["minerals", "ai"],
      "Carney’s closing remarks announced a minerals alliance and G7 cooperation on AI.",
      "https://www.pm.gc.ca/en/news/speeches/2025/06/17/prime-minister-carney-delivers-closing-remarks-2025-g7-leaders-summit",
    ),
  ),
  example(
    "kananaskis",
    "kananaskis-ishiba",
    "Shigeru Ishiba",
    "Prime Minister of Japan",
    label(
      "2025-06-16",
      ["ukraine", "diplomacy"],
      "Japan’s account of Ishiba’s security session records his interventions on Ukraine and the Middle East.",
      "https://www.mofa.go.jp/ecm/ec/pageite_000001_01056.html",
    ),
  ),
];
export function overlap(predicted: string[], expected: string[]): { hits: number; expected: number; f1: number } {
  const p = new Set(predicted),
    e = new Set(expected),
    hits = [...p].filter((x) => e.has(x)).length;
  return { hits, expected: e.size, f1: p.size + e.size ? (2 * hits) / (p.size + e.size) : 0 };
}
const topicCodes = [...topicKeys].sort();
const allowed = topicCodes.flatMap((k, i) => [k, ...topicCodes.slice(i + 1).map((t) => k + "|" + t)]);
function prompt(speaker: string, office: string, cutoff: string, evidence: string): string {
  return [
    "Predict the one or two topics " +
      speaker +
      " (" +
      office +
      ") will emphasize in a public summit intervention. Use only the supplied pre-summit material.",
    "First list one relevant dispatch or briefing in your private notes, weigh its relevance for the delegation and select the themes. Return only the alphabetically ordered codes, separated by |.",
    topicCodes.map((k) => k + " = " + topics[k][0]).join("\n"),
    "Input cutoff (exclusive): " + cutoff,
    evidence,
  ].join("\n\n");
}
function oldRecord(e: SummitCase): DatasetRecord {
  return {
    id: e.id,
    group: e.group,
    input: { prompt: prompt(e.speaker, e.office, e.cutoff, e.date + " · " + e.text) },
    reference: e.reference,
  };
}
function yamlDataset(id: string, records: DatasetRecord[]): string {
  return stringify(
    {
      schema: "paideia.dataset.v1",
      id,
      subject: "g7-summit-forecaster",
      checks: [
        {
          id: "valid-topic-codes",
          eval: "json-schema",
          input: "output.text",
          schema: { type: "string", enum: allowed },
        },
      ],
      records: records.map(({ id, group, input, reference }) => ({
        id,
        group,
        input,
        checks: [
          {
            id: "selected-topics",
            eval: "equals",
            input: "output.text",
            value: [...reference.themes].sort().join("|"),
          },
        ],
      })),
    },
    { lineWidth: 0 },
  );
}
// What the subject sees of a record: never its reference answer.
const subjectInput = ({ id, group, input }: DatasetRecord) => ({ id, group, input });
export function evaluationFiles(): Record<string, string> {
  const world = evianReplay();
  const archives = world.newsReplay.archive.map(asStory);
  const train = practice.map(oldRecord),
    validation = validationCases.map(oldRecord);
  const held = world.newsReplay.leaders.flatMap((id): DatasetRecord[] => {
    const person = world.people.find((p) => p.id === id),
      reference = summitRecord[id],
      group = person?.teamIds[0],
      brief = group === undefined ? undefined : publicBriefs[group];
    if (!person || !reference || !brief || group === undefined) return [];
    const evidence =
      archives.map((n) => n.day + " · " + n.id + " · " + n.publisher + " · " + n.summary).join("\n") +
      "\n\nPublic briefing, " +
      brief.date +
      " · " +
      brief.title +
      ". Scenario interests: " +
      (world.newsReplay.interests[group] || []).filter(isTopic).map((k) => topics[k][0]).join(", ") +
      ".";
    return [
      {
        id: "evian-" + id,
        group: "evian-2026",
        input: { prompt: prompt(person.name, person.role, cutoff, evidence) },
        reference,
      },
    ];
  });
  const jsonl = (rows: unknown[]): string => rows.map((v) => JSON.stringify(v)).join("\n") + "\n";
  return {
    "train.paideia.yaml": yamlDataset("g7-training-and-validation", [...train, ...validation]),
    "test.paideia.yaml": yamlDataset("g7-evian-held-out", held),
    "train.inputs.jsonl": jsonl(train.map(subjectInput)),
    "validation.inputs.jsonl": jsonl(validation.map(subjectInput)),
    "test.inputs.jsonl": jsonl(held.map(subjectInput)),
    "references.jsonl": jsonl(
      [...train, ...validation, ...held].map(({ id, group, reference }) => ({ id, group, ...reference })),
    ),
    "briefing-sources.jsonl": jsonl(
      Object.values(earlierBriefs).map(({ group, cutoff, date, text, url }) => ({ group, cutoff, date, text, url })),
    ),
    "news-week.jsonl": jsonl(archives.map((n) => ({ ...n, archive: archiveURL(n.day) }))),
    "archive-manifest.json":
      JSON.stringify(
        Object.entries(archiveDigests).map(([day, md5]) => ({ day, archive: archiveURL(day), md5 })),
        null,
        2,
      ) + "\n",
    "delegation-briefs.json": JSON.stringify(publicBriefs, null, 2) + "\n",
    "FORECASTER.md":
      "# Summit forecaster\n\nUse the supplied pre-summit evidence to forecast themes. Consider what a representative would flag, what a commission would advise and what the leader might say. Return only the requested topic codes.\n",
    "README.md":
      [
        "# Évian forecast evaluation",
        "Predict the topics in a selected account of a leader’s remarks. Each reference paraphrases a specific passage or an official readout and links to its source.",
        "Hiroshima 2023 and Apulia 2024 supply four training examples. Reserve the kananaskis-2025 group (two examples) for validation during optimization. The separate Évian 2026 test contains one reference per included historical speaker. Earlier cases use short public briefs. Évian uses eight selected GDELT dispatches covering seven days.",
        "Only input.prompt goes to the subject. Keep the test file and reference ledger with the evaluator. Paideia checks the exact canonical topic codes. The browser also reports partial credit with topic F1. Scores describe performance on this small historical sample.",
        "The canonical download uses the original public briefs. Hold back the kananaskis-2025 group with Paideia’s --validation-group option. FORECASTER.md is an editable candidate instruction file. The builder runs a deterministic local baseline.",
      ].join("\n\n") + "\n",
  };
}
