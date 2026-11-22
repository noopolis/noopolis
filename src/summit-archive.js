export const edition = "evian-2026";
export const cutoff = "2026-06-15";
export const topics = {
  trade: ["Trade and imbalances", "address persistent trade imbalances"],
  energy: ["Energy security", "protect access to affordable energy"],
  ukraine: ["Ukraine", "coordinate support for Ukraine"],
  diplomacy: ["Middle East diplomacy", "seek a diplomatic settlement in the Middle East"],
  minerals: ["Supply chains", "diversify critical supply chains"],
  ai: ["Artificial intelligence", "agree on safeguards for AI adoption"],
  partnerships: ["International partnerships", "work with partners beyond the G7"],
  civic: ["Public accountability", "respond to public scrutiny of the summit"],
};
export const archiveURL = (day) =>
  "https://data.gdeltproject.org/events/" + day.replaceAll("-", "") + ".export.CSV.zip";
export const archiveDigests = {
  "2026-06-08": "94475dfe0c60c5fe167f1389ed659bc5",
  "2026-06-09": "c49ca8296abd8a7e431d885450462aae",
  "2026-06-10": "d7e8743cae550da938936415fd88bdf1",
  "2026-06-11": "bf3d4ff329b68cdfb4b8dc626e25ae03",
  "2026-06-12": "497953cca008eafdc07dcbae4b746510",
  "2026-06-13": "109bf1b96b344d43d3bd52ee39c0876b",
  "2026-06-14": "a8b52b2c9e242ed951df5d254512c8e8",
};

function story(day, id, publisher, title, summary, themes, url) {
  const date = "2026-06-" + day;
  return { day: date, id, publisher, title, summary, themes, url, archive: archiveURL(date) };
}
export const newsWeek = [
  story(
    "08",
    "1307961321",
    "Euronews",
    "Europe prepares its loan for Ukraine",
    "Reporting examined how the EU planned to disburse its €90 billion loan to Ukraine.",
    ["ukraine"],
    "https://www.euronews.com/my-europe/2026/06/08/ukraines-90bn-eu-loan-is-ready-to-roll-out-but-where-will-the-money-go",
  ),
  story(
    "09",
    "1308160488",
    "The Guardian",
    "Banks face scrutiny over fossil fuel financing",
    "A report tracked increased financing for fossil fuel companies by large banks during 2025.",
    ["energy"],
    "https://www.theguardian.com/environment/2026/jun/09/world-banks-pledge-billions-fossil-fuel-industry-2025",
  ),
  story(
    "10",
    "1308410536",
    "Euronews",
    "EU and South Korea deepen economic ties",
    "European and South Korean leaders discussed trade and security cooperation at their summit.",
    ["trade", "partnerships"],
    "https://www.euronews.com/my-europe/2026/06/10/partners-and-friends-trade-and-defence-top-of-agenda-at-eu-south-korea-summit",
  ),
  story(
    "11",
    "1308589046",
    "CNA",
    "France brings China into a discussion on global imbalances",
    "China joined a French-led virtual meeting on economic imbalances ahead of the G7.",
    ["trade", "partnerships"],
    "https://www.channelnewsasia.com/watch/g7-summit-china-joins-virtual-meeting-hosted-france-global-economic-imbalance-6177071",
  ),
  story(
    "12",
    "1308756763",
    "The Guardian",
    "Civil society groups ask G7 leaders to act on Gaza",
    "Palestinian and Israeli groups called on the summit to support a political response to the crisis in Gaza.",
    ["diplomacy"],
    "https://www.theguardian.com/world/2026/jun/12/palestinian-israeli-civil-society-groups-g7-summit-gaza",
  ),
  story(
    "13",
    "1308896501",
    "Al Jazeera",
    "Carney calls for closer Canada-EU cooperation",
    "Speaking in Dublin, the Canadian prime minister argued that middle powers could act together as the international order changed.",
    ["partnerships", "trade"],
    "https://www.aljazeera.com/news/2026/6/13/a-global-rupture-carney-calls-for-canada-eu-unity-before-g7-summit",
  ),
  story(
    "14",
    "1308967899",
    "Euronews",
    "Summit preview puts tariffs and AI on the agenda",
    "A preview of Évian identified economic disputes and the governance of AI among the topics facing leaders.",
    ["trade", "ai"],
    "https://www.euronews.com/my-europe/2026/06/14/wars-tariffs-and-ai-what-to-expect-from-the-g7-summit-in-evian",
  ),
  story(
    "14",
    "1308999327",
    "Euronews",
    "Protesters gather in Geneva ahead of the summit",
    "Demonstrators near the French summit called attention to criticism of the G7 and its economic influence.",
    ["civic"],
    "https://www.euronews.com/my-europe/2026/06/14/thousands-protest-g7-in-geneva-as-trump-other-leaders-ready-for-summit-in-france",
  ),
];
export const programme = "https://www.elysee.fr/en/G7evian/2026/06/14/g7-program";
export const sherpas = "https://www.elysee.fr/en/G7evian/2026/06/01/third-sherpa-meeting-in-toulouse";
export const euBrief =
  "https://www.consilium.europa.eu/en/press/press-releases/2026/06/12/president-costa-to-travel-to-evian-france-for-the-g7-summit-on-15-17-june-2026/";
const ukJapan = "https://www.gov.uk/government/news/uk-japan-joint-declaration-on-economic-security-cooperation";
const minerals = "https://www.pm.gc.ca/en/news/statements/2025/06/17/g7-critical-minerals-action-plan";
function brief(themes, date, title, url) {
  return { themes, date, title, url };
}
// These choices are adjustable scenario inputs. The sources document public agendas, not measured preferences.
export const publicBriefs = {
  canada: brief(
    ["partnerships", "minerals"],
    "2026-06-13",
    "Carney’s Dublin address",
    "https://www.pm.gc.ca/en/news/speeches/2026/06/13/atlantic-bridge-prime-minister-carney-delivers-remarks-trinity-college",
  ),
  france: brief(["trade", "diplomacy"], "2026-06-14", "French presidency’s published agenda", programme),
  germany: brief(["trade", "ukraine"], "2026-06-14", "G7 programme agreed under the French presidency", programme),
  italy: brief(
    ["partnerships", "ai"],
    "2024-01-02",
    "Italy’s G7 presidency agenda",
    "https://www.esteri.it/en/sala_stampa/archivionotizie/comunicati/2024/01/al-via-la-presidenza-italiana-del-g7-oggi-telefonata-tajani-blinken/",
  ),
  japan: brief(["minerals", "trade"], "2026-06-14", "Japan-UK economic security declaration", ukJapan),
  "united-kingdom": brief(["trade", "minerals"], "2026-06-14", "UK-Japan economic security declaration", ukJapan),
  "united-states": brief(["minerals", "energy"], "2025-06-17", "G7 critical minerals action plan", minerals),
  "european-union": brief(["ukraine", "trade"], "2026-06-12", "European Council’s pre-summit briefing", euBrief),
};
export function newsroomPacket() {
  return (
    [
      "# Évian press file",
      "Dispatches published 8 to 14 June 2026. The selection contains original summaries of reports indexed by GDELT.",
      ...newsWeek.map(
        (n) =>
          "## " +
          n.day +
          " · " +
          n.title +
          "\n\n" +
          n.summary +
          "\n\n[" +
          n.publisher +
          "](" +
          n.url +
          ") · [GDELT " +
          n.id +
          "](" +
          archiveURL(n.day) +
          ")",
      ),
    ].join("\n\n") + "\n"
  );
}
