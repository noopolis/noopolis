import type { ObserverTimeline } from "@noopolis/model";

type Event = ObserverTimeline["minutes"][number]["events"][number];

/** This function is embedded in a single offline page. It must operate
 * only on the supplied public timeline and the page's controls. */
export function reviewPairs(r: ObserverTimeline, normalize: (text: string) => string,
  get: <T extends HTMLElement = HTMLElement>(id: string) => T, jump: (index: number, mark: string | Event) => void) {
  const query = get<HTMLInputElement>("query"), selector = get<HTMLSelectElement>("pair");
  const comparison = get("wording");
  get("pairs").hidden = !r.pairs.length;
  const link = () => {
    const row = selector.value ? r.pairs[Number(selector.value)] : undefined;
    for (const key of ["first", "last"]) get(key).hidden = !row;
    comparison.replaceChildren();
    comparison.hidden = !row?.wording;
    if (!row) { get("lead").textContent = "No matching moments in this recording."; return; }
    get("lead").textContent = row.label;
    for (const which of ["first", "last"] as const) {
      const point = row[which], button = get(which), quote = row.wording?.[which];
      button.textContent = (which === "first" ? "Earlier " : "Later ") + point.clock;
      const event = quote && r.minutes[point.index]?.events.find(e => e.spokenId === quote.line);
      button.onclick = () => jump(point.index, event ?? point.clock);
      if (!quote) continue;
      const line = document.createElement("p"), clock = document.createElement("time");
      clock.textContent = point.clock;
      line.append(clock, " “");
      let cursor = 0;
      for (const { start, end } of quote.spans) {
        const mark = document.createElement("mark");
        mark.textContent = quote.text.slice(start, end);
        line.append(quote.text.slice(cursor, start), mark);
        cursor = end;
      }
      line.append(quote.text.slice(cursor), "”");
      comparison.append(line);
    }
  };
  const filter = () => {
    const terms = normalize(query.value).trim().split(/\s+/u);
    selector.replaceChildren();
    r.pairs.forEach((row, j) => {
      const title = row.first.clock + " · " + row.label;
      const text = row.wording ? " " + row.wording.first.text + " " + row.wording.last.text : "";
      const value = normalize(title + " " + row.last.clock + text);
      if (terms.every(word => value.includes(word))) selector.add(new Option(title, String(j)));
    });
    selector.disabled = !selector.length;
    get("found").textContent = selector.length + " of " + r.pairs.length;
    link();
  };
  selector.onchange = link;
  query.oninput = filter;
  filter();
}
