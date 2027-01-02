import type { BehaviorTrace } from "./behavior-types.ts";

function parentTitles() {
  return new Map([
    ...["mom", "mum", "mother", "mama", "mommy", "mummy", "madre"].map(s => [s, "mother"] as const),
    ...["dad", "father", "papa", "daddy", "padre"].map(s => [s, "father"] as const),
  ]);
}
const titles = /* @__PURE__ */ parentTitles();
const greeting = /(?:^|[,.!?¡¿\u2014:]\s*)(?:hey|hi|hello|look|listen|great(?: idea)?|good morning|morning|thanks|thank you|yes|no|please|okay|ok|alright|all right|got it|sure(?: thing)?|sounds good|hola|gracias|si|dale|claro|bueno)$/u;
const closing = /(?:^|\s)(?:right away|right now|in a minute|see you later|good night)$/u;
const direct = /^(?:(?:can|may|shall|could|should|will|would|do|are|did|have) (?:you|we|i)\b|is it\b|(?:please|look|listen|mira|escucha|podes|puedes)\b)/u;

/** A title used to address someone, not a prediction of their relationship.
 * Keep both calls in a joint greeting distinct from a single title. */
export function parentalTitle(text: string) {
  const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/“[^”]*”|"[^"]*"|«[^»]*»/gu, " ");
  const roles = new Set<"mother" | "father">();
  for (const m of plain.matchAll(/@?[\p{L}\p{N}_'’-]+/gu)) {
    const title = titles.get(m[0]);
    if (!title) continue;
    const lead = plain.slice(0, m.index).trimEnd(), tail = plain.slice(m.index + m[0].length).trimStart();
    if (lead && !/[.,!?¡¿\u2014:]$/u.test(lead) && !greeting.test(lead) && !closing.test(lead)) continue;
    // A tentative identification can look exactly like a call when
    // "Who is there?" precedes "Dad, perhaps." Leave it unassigned.
    if (/^,\s*(?:maybe|perhaps|probably|i think|i guess|creo|tal vez)[.!?]?$/u.test(tail)) return "uncertain";
    const joint = /^(?:and|y)\s+([\p{L}]+)(?=[,.!?\u2014:]|$)/u.exec(tail);
    if (joint?.[1] && titles.has(joint[1])) return titles.get(joint[1]) === title ? "uncertain" : "both";
    if (!tail || /^[,!?\u2014:]/u.test(tail) || /^\.(?!\.)/u.test(tail) || direct.test(tail)) roles.add(title);
  }
  return roles.size > 1 ? "both" : roles.values().next().value;
}

type Call = { agent: string; to: string; title: "father" | "mother"; clock: string; t: number; seq?: number | undefined };

/** Review a change in the recorded addressee, a title switch, or two
 * speakers using parental titles for each other. These can be ordinary
 * between co-parents, in a group or when speaking for a child. */
export function familyAddress(trace: BehaviorTrace) {
  const prior: Call[] = [], rows = [], toChild = [];
  let sameHousehold = 0;
  let joint = 0, uncertain = 0, single = 0, sameTitle = 0, samePair = 0;
  for (const s of trace.speech) {
    if (s.kind !== "say" || !s.agent) continue;
    const title = parentalTitle(s.text);
    if (!title) continue;
    if (title === "both") { joint++; continue; }
    if (title === "uncertain") { uncertain++; continue; }
    single++;
    if (!s.to || s.to === s.agent || !Number.isFinite(s.t)) continue;
    const call = { agent: s.agent, to: s.to, t: s.t, seq: s.seq, clock: s.clock, title };
    // Match an explicit addressee even if the child hasn't spoken first.
    // A household role doesn't establish kinship or what the child heard.
    const shared = trace.households?.filter(h => h.members.includes(call.agent) && h.members.includes(call.to));
    const home = shared?.length === 1 ? shared[0] : undefined;
    if (home) {
      sameHousehold++;
      if (home.children.includes(call.to)) toChild.push({ ...call, home: home.home,
        heard: s.heardBy && Object.hasOwn(s.heardBy, call.to) ? s.heardBy[call.to] ?? null : null });
    }
    const recent = (p: Call) => s.t - p.t <= 300 && (p.t < s.t ||
      (s.t === p.t && p.seq !== undefined && s.seq !== undefined && p.seq < s.seq));
    const earlier = prior.findLast(p => recent(p) && p.agent === call.agent && p.title === title);
    const paired = prior.findLast(p => recent(p) && ((p.agent === call.agent && p.to === call.to)
      || (p.to === call.agent && p.agent === call.to)));
    const link = (p: Call, change: "listener" | "title" | "reciprocal") => ({
      earlier: p.t, t: s.t, first: p, last: call, change,
    });
    if (earlier) {
      sameTitle++;
      if (earlier.to !== call.to) rows.push(link(earlier, "listener"));
    }
    if (paired) {
      samePair++;
      if (paired.agent !== call.agent) rows.push(link(paired, "reciprocal"));
      else if (paired.title !== title) rows.push(link(paired, "title"));
    }
    prior.push(call);
  }
  return { single, joint, uncertain, directed: prior.length, sameTitle, samePair, rows, toChild,
    summary: { directed: prior.length, sameHousehold, toChild: toChild.length, clear: toChild.filter(r => r.heard === "clear").length } };
}
