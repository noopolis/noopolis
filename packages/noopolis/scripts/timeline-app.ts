import type { reviewPairs } from "./timeline-pairs.ts";
import type { BehaviorEvalReport, ObserverTimeline } from "@noopolis/model";

export type TimelineRun = ObserverTimeline & { name: string } &
  Pick<BehaviorEvalReport, "packId" | "passed" | "coverage" | "failedGates" | "missingEvidence">;

// Serialized for offline review. Pass other embedded functions explicitly.
export function timelineApp(pairs: typeof reviewPairs) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => {
    const e = document.getElementById(id);
    if (!e) throw Error("Missing " + id);
    return e as T;
  };
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  };
  const runs = JSON.parse(get("records").textContent ?? "[]") as TimelineRun[];
  type Person = TimelineRun["minutes"][number]["actors"][number];
  type Summary = TimelineRun["summary"];
  const conflicts = (m: TimelineRun["minutes"][number]) => [...m.bodyConflicts, ...m.pantryConflicts];
  const pct = (a: number, b: number) => b ? (100 * a / b).toFixed(1) + "%" : "n/a";
  const metric = get<HTMLSelectElement>("metric"), select = get<HTMLSelectElement>("run"), person = get<HTMLSelectElement>("actor");
  const metrics = [
    { title: "Short speech", note: "Share of utterances with 1–3 words. The reference pools eight real dinner parties. Activity and transcript segmentation differ.",
      values: (s: Summary) => [s.short, s.lengthProfiles[0]?.samples ?? 0] },
    { title: "After joining fragments", note: "Same speaker, same room, within six seconds, no intervening speaker. Reference from eight CHiME-6 parties.",
      values: (s: Summary) => [s.lengthProfiles[1]?.counts[0] ?? 0, s.lengthProfiles[1]?.samples ?? 0] },
    { title: "Rapid exchanges", note: "Adjacent mutual turns within 30s that would need over 240 words per minute to finish before the next onset. Possible overlap.",
      values: (s: Summary) => [s.fast, s.reciprocal] },
    { title: "Early access to words", note: "Word position in a listener’s prompt would require over 300 words/min, even allowing an extra tick. Older recordings use unique quotes, newer ones use verified IDs. A review cue, independent of any reply.",
      values: (s: Summary) => [s.wordAccess.over300, s.wordAccess.checked] },
    { title: "Delayed reconsideration", note: "Over 30s and more than one tick without another prompt after a refusal. Recordings ending too soon are excluded. Another person may have helped.",
      values: (s: Summary) => [s.delayed, s.recoveryOpportunities] },
    { title: "No words got through", note: "Normal-volume lines where nobody caught words. Includes faint voices. Only lines with a hearing record identifier are counted.",
      values: (s: Summary) => { const h = s.normalHearing, none = h.voiceOnly + h.unheard; return [none, none + h.clear + h.partialOnly]; } },
    { title: "Unpacking verified", note: "Completed tasks linked to itemized goods and stock increases by task, person, place, time, item and count. Legacy household totals and disabled pantries are excluded.",
      values: (s: Summary) => [s.storage.verified, s.storage.required] },
    { title: "Reconciled checkouts", note: "Attempts matched to a charge without a conflict for that customer, store and tick. Older records may supply only the total. A dash means no observed attempts.",
      values: (s: Summary) => [s.paid, s.attempts] },
    { title: "Minutes with body conflicts", note: "At least one inconsistent record in a minute. Includes only intervals with body frames for the whole cast. A partial last minute counts once.",
      values: (s: Summary) => [s.bodyMinutes.affected, s.bodyMinutes.complete] },
  ];
  const conflictIndex = metrics.length - 1;
  metrics.push({ title: "Brief turns between two lines",
    note: "A speaks, B speaks, A speaks again. Share of B’s turns with 1–3 words after joining fragments, without modeled overlap. At most 30s between adjacent starts. Ends are estimates.",
    values: (s: Summary) => {
      const p = s.middleTurns[1]?.modeled.separate;
      return p ? [p.brief, p.n] : [0, 0];
    } });
  if (runs.some(r => r.summary.roomEvidence.total)) metrics.push({
    title: "Room checks for home speech",
    note: "Spoken starts at home with a comparable room in the settled frame. A movement later in the same tick can leave only earlier evidence.",
    values: (s: Summary) => [s.roomEvidence.current, s.roomEvidence.total],
  });
  const occupants = get<HTMLSelectElement>("household");
  const pairKey = (r: Summary["householdPairs"][number]) => JSON.stringify([r.home, ...[r.first, r.second].sort()]);
  const residents = (s: Summary) => s.householdPairs.find(h => pairKey(h) === occupants.value);
  metrics.push(
    { title: "Repeated wording", note: "One person reused six consecutive words within five minutes. Both lines must be long enough. Check what listeners actually heard and whether they asked for clarification.",
      values: (s: Summary) => [s.continuity.phrases.hits, s.continuity.phrases.opportunities] },
    { title: "Repeated future wording", note: "Same speaker, first-person future, verb and detail word within five minutes. Search for own future to check who heard both lines. The detail can be a modifier. A repeat can help a new listener.",
      values: (s: Summary) => [s.continuity.repeatedWork.matches, s.continuity.repeatedWork.opportunities] },
    { title: "Same refusal", note: "Same person, command, arguments and refusal within one tick, with no new decision recorded between attempts. Some also count as retries of open offers.",
      values: (s: Summary) => [s.continuity.immediateRetries.repeatedRefusals, s.continuity.immediateRetries.comparable] },
    { title: "Two personal offers", note: "Different people in the same room each mentioned doing the same job within five minutes. Of lines with an earlier action phrase from someone else. Check if they are helping, correcting or taking over.",
      values: (s: Summary) => [s.continuity.sharedWork.personal, s.continuity.sharedWork.opportunities] },
    { title: "Future wording across three turns", note: "Adjacent English future or suggestion wording across two changes of speaker in the same room, up to 30 seconds apart. Triples can overlap. Search for future wording to read each sequence together.",
      values: (s: Summary) => [s.continuity.futureSequences.triples, s.continuity.futureSequences.opportunities] },
    { title: "Repeated action phrases", note: "Same speaker, verb and more complete object within five minutes. Includes coordinated and joint plans. Pairs already listed under own future appear once. These patterns can overlap.",
      values: (s: Summary) => [s.continuity.workPhrase.matches, s.continuity.workPhrase.opportunities] },
    { title: "Lines from the busiest place", note: "Share of located spoken starts from the place with the most lines, including visitors and all its rooms. Select a minute to see counts by place. A busy household can be ordinary.",
      values: (s: Summary) => [s.continuity.locations.peak, s.continuity.locations.placed] },
    { title: "Only one place speaking", note: "Full minutes with at least two spoken starts, all located. Counts minutes where every line started in the same place. A single conversation can span several rooms.",
      values: (s: Summary) => [s.continuity.locations.single, s.continuity.locations.minutes] },
    { title: "Repeated wording when only one place spoke", note: "Within those minutes, how often did a speaker reuse six words from the previous five minutes? Counts chances to repeat, even if the earlier line was elsewhere.",
      values: (s: Summary) => [s.continuity.locations.singleHits, s.continuity.locations.singleOpportunities] },
    { title: "Repeated wording after joining", note: "Same check after joining nearby fragments by the same speaker in the same room. Joining cannot establish who heard the words.",
      values: (s: Summary) => [s.continuity.phrases.joined.hits, s.continuity.phrases.joined.opportunities] },
    { title: "Three voices sharing wording", note: "Two other people in this place spoke at least six words each in the previous five minutes. Counts later lines with the same six words in all three voices, even across rooms. Shared wording alone does not prove hearing.",
      values: (s: Summary) => [s.continuity.several.hits, s.continuity.several.opportunities] },
    { title: "Both speakers reused wording", note: "Two local turns of at least four words each, with an earlier exchange in the same order and room within five minutes. Each speaker reuses at least four consecutive words. This can include ordinary clarification.",
      values: (s: Summary) => [s.continuity.pairs.hits, s.continuity.pairs.opportunities] },
    { title: "No words for the named listener", note: "A unique name in a possible address, with a known hearing outcome. Someone else may have heard. A mention can look like an address.",
      values: (s: Summary) => [s.continuity.names.missed, s.continuity.names.known] },
    { title: "Spoken name at another place", note: "Names in possible calls without that selected recipient. Counts each listener separately when both locations are stable. A mention can look like a call. Check the actual words and receipts.",
      values: (s: Summary) => { const n = s.continuity.names.spokenOnly; return [n.elsewhere, n.addressed - n.uncertain]; } },
    { title: "Decisions without a clear outcome", note: "Includes missing, empty, unknown and inconsistent results. An intentional wait counts as a decision.",
      values: (s: Summary) => [s.continuity.unresolved, s.continuity.decisions] },
    { title: "Refused attempts", note: "A decision can include a rejected attempt and a successful retry. Counts each explicit command result, including reads and waits. Inferred outcomes and separate effects are excluded.",
      values: (s: Summary) => [s.continuity.commands.explicit.refused, s.continuity.commands.explicit.total] },
    { title: "Retries of an open offer", note: "Refused repeats after successfully offering that item to the same person at the same recorded time. Denominator includes all explicit hand commands, including deposits.",
      values: (s: Summary) => [s.continuity.immediateRetries.open, s.continuity.immediateRetries.hands] },
    { title: "Named plans with a matching start", note: "Spoken first-person plans mapped to a task, including conditional or deferred plans. Looks up to five minutes ahead. Short recordings can miss later work.",
      values: (s: Summary) => [s.continuity.plans.started, s.continuity.plans.mapped] },
    { title: "Matching work completed", note: "Of those plans with a matching start, how many have a linked completion by the speaker in the same window? A missing end or a short recording can hide completion.",
      values: (s: Summary) => [s.continuity.plans.completed, s.continuity.plans.started] },
    { title: "Trips refused by the world", note: "Walks or boarding requests submitted to the world with a confirmed answer. An accepted request starts the trip. Check the later arrival separately.",
      values: (s: Summary) => [s.continuity.trips.rejected, s.continuity.trips.accepted + s.continuity.trips.rejected] },
    { title: "Trips without a clear answer", note: "Submitted requests with no unique matching result. The recording may stop before a response. Older runs lack this evidence.",
      values: (s: Summary) => [s.continuity.trips.unknown, s.continuity.trips.submitted] },
    { title: "Further moves in one tick", note: "Additional accepted go or leave commands in the same decision and tick. Companion waits are excluded. Check the tick duration and actual distance before judging the move.",
      values: (s: Summary) => [s.continuity.immediateRetries.additionalMoves, s.continuity.immediateRetries.comparableMoves] },
    { title: "New choices in the same tick", note: "Of all extra object or account actions for one person in one tick, how many came from a later model response in the same decision? Check the tick duration. Several objects can move together.",
      values: (s: Summary) => [s.continuity.handlingRounds.newRound, s.continuity.handlingRounds.extra] },
    { title: "Same display in consecutive responses", note: "Among verified back-to-back balance checks by one person in one decision, how many show identical figures on the same device? Includes later ticks. A recheck can be deliberate.",
      values: (s: Summary) => [s.continuity.immediateRetries.displays.same, s.continuity.immediateRetries.displays.consecutive] },
    { title: "Repeated balance checks", note: "Successful checks yielding the same result on the same device at the same recorded time. Out of all explicit balance checks.",
      values: (s: Summary) => [s.continuity.immediateRetries.unchanged, s.continuity.immediateRetries.balances] },
    { title: "No decision after leaving work", note: "Moves that interrupted work with a prior prompt and 30s recorded after the walk timer. Counts no further prompt, change of location, task start or specific wait. Conversation while approaching can come earlier.",
      values: (s: Summary) => [s.continuity.arrivals.noPromptAfterWork, s.continuity.arrivals.afterWork] },
    { title: "Routine attention in planned work", note: "Verified routine wake by 440s for work planned longer, with recording through that tick. Early stops stay in the count, including a decision just before an interruption. Missing sources can hide wakes.",
      values: (s: Summary) => [s.continuity.work.onset.routine, s.continuity.work.onset.eligible] },
  );
  const roster = new Map(runs.flatMap(r => r.summary.householdPairs.map(p => [pairKey(p), p] as const)));
  for (const [key, p] of roster) occupants.add(new Option(p.first + " & " + p.second + " · " + p.home, key));
  const sharedIndex = metrics.length;
  if (roster.size) metrics.push({ title: "Awake in the same room",
    note: "Seconds awake in the same room at home, out of time with known status for both residents. The frame shows the destination from the start of indoor travel.",
    values: (s: Summary) => {
      const p = residents(s);
      return p ? [p.seconds.sameRoom, s.seconds - p.seconds.missing] : [0, 0];
    } });
  const keys = [["refused", "Refusal"], ["gap", "Missing"], ["spoken", "Speech"], ["away", "Walking"], ["stopped", "Stopped en route"],
    ["active", "Activity"], ["asleep", "Sleep"], ["quiet", "Quiet"]];
  for (const [key, name] of keys) {
    const entry = el("span");
    entry.append(el("i", "", key), name ?? "");
    get("legend").append(entry);
  }
  const picked = () => {
    const run = runs[select.selectedIndex];
    if (!run) throw Error("Missing recording");
    return run;
  };
  const refusals = (n: number) => n + (n === 1 ? " refusal" : " refusals");
  const paint = (p: Person, seconds: number) => p.refusals ? "refused" : p.observed < seconds ? "gap" :
    p.lines ? "spoken" : p.stationary && p.stationary >= p.walking ? "stopped" : p.walking || p.approaching ? "away" : p.busy ? "active" : p.asleep ? "asleep" : "quiet";
  const describe = (p: Person, seconds: number) => [p.places.join(" → "), p.activities.join(", "),
    p.observed < seconds ? (seconds - p.observed) + "s missing" : "", p.asleep ? p.asleep + "s sleeping" : "",
    p.approaching ? p.approaching + "s indoor travel (timer, destination shown)" : "", p.busy ? p.busy + "s activity" : "", p.walking ? p.walking + "s walking" : "", p.stationary ? p.stationary + "s stopped en route" : "",
    p.lines + " lines (" + p.words + " words)", p.wakes + " prompts", p.waits + " waits", refusals(p.refusals)].filter(Boolean).join(" · ");
  const chart = () => {
    const host = get("compare"), choice = metrics[metric.selectedIndex];
    if (!choice) return;
    host.replaceChildren();
    const together = metric.selectedIndex === sharedIndex;
    get("partners").hidden = !together;
    const p = together && residents(picked().summary);
    const detail = p ? " Selected recording · " + p.seconds.sleeping + "s at least one asleep · " + p.seconds.outsideHome
      + "s outside or at the door · " + p.seconds.differentRooms + "s in different rooms · " + p.seconds.missing
      + "s unknown. The same room includes " + p.sameRoom.approaching + "s of declared indoor travel. Otherwise both show activity for " + p.sameRoom.bothActive + "s, one for " + p.sameRoom.oneActive
      + "s and neither for " + p.sameRoom.neitherShown + "s. After a minute together without either starting a line, "
      + p.afterQuietMinute.length + " prompts (" + p.afterQuietMinute.filter(w => w.approaching).length + " during indoor travel), "
      + p.afterQuietMinute.filter(w => w.waited).length + " recorded waits and "
      + p.afterQuietMinute.filter(w => w.spoke).length + " spoken starts. Other people may be talking." : "";
    get("guide").textContent = choice.note + detail;
    const row = (label: string, [num = 0, den = 0]: number[], i?: number) => {
      const r = el(i === undefined ? "div" : "button", "", i === undefined ? "metric reference" : "metric");
      const bar = el("span", "", "bar"), track = el("span", "", "track");
      bar.style.width = den ? pct(num, den) : "0%";
      track.append(bar);
      r.append(el("span", label, "label"), track, el("span", den ? num + "/" + den + " · " + pct(num, den) : "n/a", "value"));
      if (i !== undefined) {
        r.setAttribute("aria-pressed", String(i === select.selectedIndex));
        r.onclick = () => { select.selectedIndex = i; load(); };
      }
      host.append(r);
    };
    runs.forEach((r, i) => row(r.name, choice.values(r.summary), i));
    if (metric.selectedIndex < 2) {
      const counts = picked().summary.lengthProfiles[metric.selectedIndex]?.reference;
      if (counts) row("CHiME-6", [counts[0] ?? 0, counts.reduce((a, b) => a + b, 0)]);
    }
  };
  const inputs = get<HTMLInputElement>("inputs");
  let current = 0, priorRun: TimelineRun | undefined;
  const scrub = get<HTMLInputElement>("scrub");
  type Event = TimelineRun["minutes"][number]["events"][number];
  const locate = (event: Event) => {
    const { frame } = event;
    const time = el("time", event.text.slice(0, 8));
    if (!frame) return time;
    const run = picked(), currentFrame = run.frames[frame.current];
    if (!currentFrame) return time;
    const button = el("button", "", "locate");
    button.setAttribute("aria-label", "Where was everyone at " + currentFrame.clock + "?");
    button.setAttribute("aria-haspopup", "dialog");
    button.append(time);
    button.onclick = () => {
      const prior = frame.previous === null ? undefined : run.frames[frame.previous];
      const host = get("positions");
      get("event-text").textContent = event.text;
      get("prior").textContent = prior ? "Prior · " + prior.clock : "Before start";
      get("same").textContent = "Tick · " + currentFrame.clock;
      host.replaceChildren();
      run.cast.forEach((name, j) => {
        const row = el("tr"), label = el("th", name);
        label.scope = "row";
        row.append(label, el("td", prior ? prior.positions[j] ?? "No frame" : "n/a"), el("td", currentFrame.positions[j] ?? "No frame"));
        host.append(row);
      });
      const dialog = get<HTMLDialogElement>("locations");
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    return button;
  };
  const show = (i: number, focus = false, mark: string | Event = "") => {
    const r = picked(), m = r.minutes[i];
    if (!m) return;
    if (current !== i) get("align").textContent = "";
    current = i;
    scrub.value = String(i + 1);
    scrub.setAttribute("aria-valuetext", m.clock + ", minute " + (i + 1) + " of " + r.minutes.length);
    const buttons = get("map").querySelectorAll("button");
    buttons.forEach((b, j) => { b.setAttribute("aria-pressed", String(j === i)); b.tabIndex = j === i ? 0 : -1; });
    const button = buttons[i];
    if (button) {
      if (focus) button.focus({ preventScroll: true });
      const area = get("scroll"), edge = button.getBoundingClientRect().left - area.getBoundingClientRect().left;
      if (edge < 0 || edge + button.offsetWidth > area.clientWidth) area.scrollLeft += edge - area.clientWidth / 2;
    }
    get("clock").textContent = m.clock + " · " + m.seconds + "s";
    get<HTMLButtonElement>("prev").disabled = i === 0;
    get<HTMLButtonElement>("next").disabled = i === r.minutes.length - 1;
    const p = m.actors[person.selectedIndex - 1];
    get("details").textContent = p ? describe(p, m.seconds) :
      m.utterances + " lines · " + m.wakes + " prompts · " + m.tasksStarted + " tasks started · " + m.tasksEnded + " ended · " + refusals(m.refused);
    const places = get("spoken-places");
    places.hidden = !!p || !m.speechPlaces.length;
    places.textContent = places.hidden ? "" : m.speechPlaces.map(row => [
      row.place ?? "Place unknown", row.lines + (row.lines === 1 ? " spoken line" : " spoken lines"),
      row.speakers + (row.speakers === 1 ? " speaker" : " speakers"),
      row.opportunities ? row.hits + "/" + row.opportunities + " reused wording" : "",
    ].filter(Boolean).join(" · ")).join("\\n");
    const transcript = get("events");
    transcript.replaceChildren();
    const who = r.cast[person.selectedIndex - 1];
    const flags = get("conflicts");
    flags.replaceChildren();
    for (const issue of conflicts(m)) {
      const button = el("button", issue.clock + " · " + issue.agent + " · " + issue.explanation);
      button.onclick = () => { person.selectedIndex = 0; show(i, false, issue.clock); };
      flags.append(button);
    }
    const relevant = m.events.filter(e => !who || e.participants.includes(who));
    if (!relevant.length) transcript.append(el("p", "No matching event in this minute. Ongoing activity may continue.", "action"));
    for (const event of relevant) {
      const { text: s, received } = event;
      const line = el("p", "", s.includes("(failed:") ? "fault" : s.includes("] *") ? "action" : "");
      line.append(locate(event), s.slice(9).replace(/\*$/u, "").replace("] *", "] "));
      if (mark && (typeof mark === "string" ? s.startsWith(mark) : mark === event)) line.classList.add("marked");
      transcript.append(line);
      if (inputs.checked && received) {
        const words = received.map(source => source.clock + " " + source.agent + (source.partial ? " (partial)" : "") + " “" + source.text + "”");
        transcript.append(el("p", words.length ? "Prompt included " + words.join(" · ") : "No new spoken words verified for this prompt.", "heard"));
      }
    }
    transcript.scrollTop = 0;
    const marked = transcript.querySelector(".marked");
    if (marked) transcript.scrollTop = marked.getBoundingClientRect().top - transcript.getBoundingClientRect().top - 20;
  };
  function load() {
    chart();
    const r = picked(), m = r.summary, names = get("names"), map = get("map"), items = get("goods");
    const supported = r.minutes.some(row => row.events.some(event => event.received));
    get("input-control").hidden = !supported;
    get("input-note").hidden = !supported || !inputs.checked;
    const oldClock = priorRun?.minutes[current]?.clock;
    const match = oldClock ? r.minutes.findIndex(v => v.clock === oldClock) : -1;
    get("align").textContent = "";
    if (priorRun && priorRun !== r && oldClock) {
      if (match >= 0 && r.minutes.findLastIndex(v => v.clock === oldClock) === match) {
        current = match;
        get("align").textContent = "Matched " + oldClock + " in both recordings.";
      } else get("align").textContent = "No unique match for " + oldClock + ". Showing the closest minute from the start.";
    }
    current = Math.min(current, r.minutes.length - 1);
    priorRun = r;
    get("seek").hidden = r.minutes.length < 10;
    get("begin").textContent = r.minutes[0]?.clock.slice(0, 5) ?? "";
    get("end").textContent = r.minutes.at(-1)?.clock.slice(0, 5) ?? "";
    scrub.max = String(Math.max(1, r.minutes.length));
    get("window").textContent = m.start.slice(0, 5) + " · " + (m.seconds / 60).toLocaleString(undefined, { maximumFractionDigits: 1 }) + " min";
    const outcome = r.failedGates.length ? "Issues: " + r.failedGates.join(", ") : r.passed ? "Checks passed" : "Incomplete";
    get("result").textContent = [outcome + " (" + r.coverage.checkedRules + "/" + r.coverage.totalRules + " observed)",
      ...r.missingEvidence.map(v => "Missing " + v), m.lines + " lines", refusals(m.refusals),
      m.bodyErrors ? m.bodyErrors + " body conflict" + (m.bodyErrors === 1 ? "" : "s") : "",
      m.storage.errors ? m.storage.errors + " pantry conflict" + (m.storage.errors === 1 ? "" : "s") : "",
      m.linked.samples ? "Between speech starts when the prior words reached the next speaker · median " + m.linked.p50 + "s · p95 " + m.linked.p95 + "s (" + m.linked.samples + " switches)" : ""].filter(Boolean).join(" · ");
    const old = person.value;
    person.replaceChildren(new Option("All people", ""));
    names.replaceChildren(el("div", "Minute"));
    for (const name of r.cast) { person.add(new Option(name, name)); names.append(el("div", name)); }
    if (old && r.cast.includes(old)) person.value = old;
    map.replaceChildren();
    r.minutes.forEach((minute, i) => {
      const b = el("button", "", "column");
      b.setAttribute("aria-label", "Minute " + (i + 1) + ", " + minute.clock + ", " + refusals(minute.refused));
      b.append(el("small", !i || (i + 1) % 5 === 0 ? String(i + 1) : ""));
      minute.actors.forEach((p, j) => {
        const cell = el("i", "", paint(p, minute.seconds));
        cell.title = minute.clock + " · " + r.cast[j] + " · " + describe(p, minute.seconds);
        cell.onclick = () => { person.selectedIndex = j + 1; };
        b.append(cell);
      });
      b.onclick = () => show(i);
      b.onkeydown = e => {
        if (e.key === "Home" || e.key === "End") { e.preventDefault(); show(e.key === "Home" ? 0 : r.minutes.length - 1, true); }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show(i + (e.key === "ArrowLeft" ? -1 : 1), true); }
      };
      map.append(b);
    });
    get("issue").hidden = !r.minutes.some(m => conflicts(m).length);
    get("issue").textContent = m.storage.errors ? m.bodyErrors ? "Next conflict" : "Next pantry conflict" : "Next body conflict";
    get<HTMLButtonElement>("jump").disabled = !r.minutes.some(row => row.refused);
    const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    // Search all public rows, including words outside any detected pair.
    // Keep the opening list separate from the trajectory, and never count
    // later recollections or a duplicate listener quote as a new event.
    const search = get<HTMLInputElement>("events-query");
    const back = get<HTMLButtonElement>("hit-back"), forward = get<HTMLButtonElement>("hit-next");
    const all = r.minutes.flatMap((minute, i) => minute.events.map(event => ({ i, event, text: normalize(event.text) })));
    const searchRows = () => {
      const q = normalize(search.value).trim();
      const terms = q.split(/\s+/u);
      const matches = (text: string) => terms.every(word => text.includes(word));
      const hits = q ? all.filter(row => matches(row.text)) : [];
      const inventory = q ? m.openingTools?.filter(item => matches(normalize(
        [item.item, item.owner, item.place, item.spot].join(" ")))) : [];
      const start = get("at-start");
      start.textContent = !q ? "" : inventory == null ? "Opening tool list unavailable."
        : inventory.length ? "Opening tool list · " + inventory.map(t =>
          [t.item, t.owner || t.place, t.spot].filter(Boolean).join(" · ")).join(" / ")
        : "No match in the opening tool list. Items may enter later.";
      const count = get("hits"), n = hits.length;
      forward.disabled = back.disabled = !n;
      const minutes = new Set(hits.map(h => h.i)).size;
      count.textContent = !q ? "" : n + (n === 1 ? " event" : " events") + " in " + minutes + (minutes === 1 ? " minute" : " minutes");
      let index = -1;
      const advance = (offset: number) => {
        if (!n) return;
        index = index === -1 && offset < 0 ? n - 1 : (index + offset + n) % n;
        const entry = hits[index];
        if (!entry) return;
        person.selectedIndex = 0;
        show(entry.i, false, entry.event);
        count.textContent = "Event " + (index + 1) + " of " + n + " · " + entry.event.text.slice(0, 8);
      };
      forward.onclick = () => advance(1);
      back.onclick = () => advance(-1);
      search.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); advance(e.shiftKey ? -1 : 1); } };
    };
    search.oninput = () => { searchRows(); show(current); };
    searchRows();
    pairs(r, normalize, get, (index, mark) => { person.selectedIndex = 0; show(index, false, mark); });
    get("stock").hidden = !m.itemHistory.length;
    items.replaceChildren();
    for (const line of m.itemHistory) {
      const label = [line.count + " × " + line.item, line.note].filter(Boolean).join(" ");
      const path = line.steps.map(s => [s.clock, s.agent, s.kind, s.place, s.spot].filter(Boolean).join(" ")).join(" → ");
      items.append(el("p", label + " · " + path + " · " + line.observedAfterSec + "s to cutoff" + (line.ambiguous ? " · ambiguous match" : "")));
    }
    if (m.itemHistory.length) items.prepend(el("p", "Matches use labels and event order. Identical items may be pooled.", "guide"));
    show(current);
  }
  runs.forEach(r => select.add(new Option(r.name)));
  metrics.forEach(m => metric.add(new Option(m.title)));
  select.selectedIndex = runs.length - 1;
  if (runs.some(r => r.summary.bodyMinutes.affected)) metric.selectedIndex = conflictIndex;
  scrub.oninput = () => show(Number(scrub.value) - 1);
  inputs.onchange = () => { get("input-note").hidden = !inputs.checked; show(current); };
  select.onchange = load;
  metric.onchange = chart;
  occupants.onchange = chart;
  person.onchange = () => show(current);
  get("prev").onclick = () => show(current - 1);
  get("next").onclick = () => show(current + 1);
  get("issue").onclick = () => {
    const rows = picked().minutes;
    const next = rows.findIndex((m, i) => i > current && conflicts(m).length);
    const at = next >= 0 ? next : rows.findIndex(m => conflicts(m).length);
    const minute = rows[at];
    if (!minute) return;
    person.selectedIndex = 0;
    show(at, false, conflicts(minute)[0]?.clock);
  };
  get("jump").onclick = () => {
    const r = picked();
    person.selectedIndex = 0;
    const next = r.minutes.findIndex((m, i) => i > current && m.refused > 0);
    show(next >= 0 ? next : r.minutes.findIndex(m => m.refused > 0));
  };
  current = Math.max(0, picked().minutes.findIndex(m => m.refused > 0));
  load();
}
