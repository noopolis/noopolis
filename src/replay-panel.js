import { esc as e, icon, drawIcons } from "./visuals.js";
import { downloadZip } from "./io.js";
import { topics, publicBriefs, archiveURL } from "./summit-archive.js";
import { forecastBrief, leadersIn, setInterests } from "./summit-replay.js";
import { evaluationFiles, overlap, practice, validationCases, summitRecord } from "./summit-evaluation.js";

const button = (action, label, cls = "button outline") =>
  `<button type="button" class="${cls}" data-replay="${action}">${e(label)}</button>`;
const link = (title, url) => `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(title)} ↗</a>`;
const themeList = (keys) =>
  keys
    .map((k) => topics[k]?.[0])
    .filter(Boolean)
    .join(" · ");
const formatDay = (value) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(value + "T12:00:00Z"),
  );
const groups = { news: "News week", forecast: "Forecast", data: "Training data" };

function newsView(s, state) {
  const archive = s.newsReplay.archive,
    days = [...new Set(archive.map((n) => n.day))].sort();
  const selected = days.includes(state.day) ? state.day : days[0];
  const reports = archive.filter((n) => n.day === selected);
  return `<div class="replay-days" role="group" aria-label="News by day">${days.map((d) => `<button type="button" data-day="${e(d)}" aria-pressed="${selected === d}">${e(formatDay(d))}</button>`).join("")}</div>
    <div class="replay-dispatches">${reports.map((n) => `<article class="replay-dispatch"><small>${e(n.publisher)} · ${e(n.day)}</small><h3>${e(n.title)}</h3><p>${e(n.summary)}</p><footer>${link("Original report", n.url)} ${link("GDELT " + n.id, archiveURL(n.day))}</footer></article>`).join("")}</div>
    <div class="replay-bottom"><span>${archive.length} selected reports · GDELT archive</span>${button("forecast", "Forecast a statement", "button coral-action")}</div>`;
}
function checks(name, selected) {
  return Object.entries(topics)
    .map(
      ([k, [title]]) =>
        `<label><input type="checkbox" name="${name}" value="${k}" ${selected.includes(k) ? "checked" : ""}>${e(title)}</label>`,
    )
    .join("");
}
function compareCard(record, saved) {
  if (!record) return "<p>No historical comparison is available for this speaker.</p>";
  if (!saved.revealed) return button("reveal", "Reveal summit record", "button coral-action");
  const score = overlap(saved.themes, record.themes);
  return `<section class="replay-record"><small>Historical record · ${e(record.date)}</small><h3>What was said</h3><p>${e(record.text)}</p>
  <p>${e(themeList(record.themes))}</p><strong>${score.hits} of ${score.expected} reference topics matched · F1 ${Math.round(score.f1 * 100)}%</strong>
  ${link("Read the public record", record.url)}</section>`;
}
function forecastView(s, state) {
  const leaders = leadersIn(s).filter((p) => Object.hasOwn(summitRecord, p.id));
  if (!leaders.length) return "<p>Add a historical leader back to this project to make a forecast.</p>";
  const p = leaders.find((p) => p.id === state.id) || leaders[0];
  state.id = p.id;
  const group = p.teamIds[0],
    g = s.teams.find((t) => t.id === group),
    brief = publicBriefs[group],
    baseline = forecastBrief(s, p);
  const interests = (s.newsReplay.interests[group] || []).filter((k) => Object.hasOwn(topics, k));
  const saved = s.newsReplay.forecasts[p.id],
    draft = state.drafts[p.id] || baseline;
  const field = `<label class="replay-leader">Speaker<select id="replay-leader">${leaders.map((v) => `<option value="${e(v.id)}" ${v.id === p.id ? "selected" : ""}>${e(v.name)} · ${e(s.teams.find((t) => t.id === v.teamIds[0])?.name || v.role)}</option>`).join("")}</select></label>`;
  if (saved)
    return (
      field +
      `<article class="replay-dispatch"><small>Recorded forecast · ${e(g.name)}</small><h3>${e(p.name)}</h3><p>${e(saved.statement)}</p><small>${e(themeList(saved.themes))}</small></article>${compareCard(summitRecord[p.id], saved)}`
    );
  return (
    field +
    `<details class="replay-prior" ${state.priorOpen ? "open" : ""}><summary>Delegation interests · ${e(themeList(interests) || "Choose interests")}</summary>
    <p>Editable scenario assumptions. ${link(brief.title, brief.url)}</p><div class="replay-checks">${checks("interest", interests)}</div></details>
    <div class="replay-advice"><section><small>Representative’s brief</small><p>${e(baseline.representative)}</p></section>
    <section><small>Policy commission’s advice</small><p>${e(baseline.commission)}</p></section></div>
    <form id="replay-forecast-form"><label class="replay-leader">Predicted statement<textarea id="replay-statement" required maxlength="1600" rows="2">${e(draft.statement)}</textarea></label>
    <fieldset><legend>Predicted topics · choose one or two</legend><div class="replay-checks">${checks("predicted", draft.themes)}</div></fieldset>
    <p class="replay-error" role="alert"></p><div class="replay-bottom"><span>Rule-based forecast · editable</span><button class="button coral-action" type="submit">Record forecast</button></div></form>`
  );
}
function dataView() {
  const groups = [
    ["Training", "Hiroshima 2023 and Apulia 2024", practice.length],
    ["Validation", "Kananaskis 2025", validationCases.length],
    ["Held-out test", "Évian 2026", Object.keys(summitRecord).length],
  ];
  return `<h3>Historical forecast cases</h3><div class="replay-splits">${groups.map(([label, detail, num]) => `<section><small>${label}</small><strong>${num}</strong><span>${detail}</span></section>`).join("")}</div>
    <p>Each case pairs a pre-summit brief with themes coded from an official public statement or readout. The reference answers travel in the evaluation download.</p>
    <div class="replay-bottom"><span>Paideia YAML and JSONL</span>${button("download", "Download evaluation data", "button coral-action")}</div>`;
}
export function openReplay(society, persist) {
  const d = document.querySelector("#dialog"),
    state = { tab: "news", day: "", id: "", drafts: {}, priorOpen: false };
  const selection = (name) => [...d.querySelectorAll('input[name="' + name + '"]:checked')].map((n) => n.value);
  function render() {
    const s = society();
    d.innerHTML = `<section class="replay-panel"><header class="replay-header"><div><small>Évian · 15 June 2026</small><h2 id="replay-title">G7 newsroom replay</h2></div><button type="button" class="icon-btn" data-replay="close" aria-label="Close replay">${icon("x")}</button></header>
    <div class="replay-tabs" role="group" aria-label="Replay sections">${Object.entries(groups)
      .map(([id, label]) => `<button data-replay="${id}" aria-pressed="${state.tab === id}">${label}</button>`)
      .join("")}</div>
    <div class="replay-scroll">${state.tab === "news" ? newsView(s, state) : state.tab === "data" ? dataView() : forecastView(s, state)}</div></section>`;
    drawIcons(d);
  }
  const controller = new AbortController(),
    opts = { signal: controller.signal };
  d.onclick = null;
  d.addEventListener(
    "click",
    (ev) => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.day) {
        state.day = b.dataset.day;
        render();
        d.querySelector('[data-day="' + state.day + '"]').focus();
        return;
      }
      const action = b.dataset.replay;
      if (action === "close") {
        d.close();
        return;
      }
      if (action === "download") {
        downloadZip("evian-forecast-evaluation.zip", evaluationFiles());
        return;
      }
      if (action === "reveal") {
        society().newsReplay.forecasts[state.id].revealed = true;
        persist();
        render();
        return;
      }
      if (Object.hasOwn(groups, action)) {
        state.tab = action;
        render();
        d.querySelector('[data-replay="' + action + '"]').focus();
      }
    },
    opts,
  );
  d.addEventListener(
    "change",
    (ev) => {
      const t = ev.target;
      if (t.id === "replay-leader") {
        state.id = t.value;
        state.priorOpen = false;
        render();
        d.querySelector("#replay-leader").focus();
      }
      if (t.name === "interest") {
        const s = society(),
          leader = leadersIn(s).find((p) => p.id === state.id);
        setInterests(s, leader.teamIds[0], selection("interest"));
        state.priorOpen = true;
        persist();
        render();
        d.querySelector('input[name="interest"][value="' + t.value + '"]').focus();
      }
    },
    opts,
  );
  d.addEventListener(
    "input",
    (ev) => {
      if (ev.target.name === "predicted" || ev.target.id === "replay-statement") {
        state.drafts[state.id] = {
          statement: d.querySelector("#replay-statement").value,
          themes: selection("predicted"),
        };
      }
    },
    opts,
  );
  d.addEventListener(
    "submit",
    (ev) => {
      if (ev.target.id !== "replay-forecast-form") return;
      ev.preventDefault();
      const themes = selection("predicted"),
        statement = d.querySelector("#replay-statement").value.trim();
      if (!statement || !themes.length || themes.length > 2) {
        d.querySelector(".replay-error").textContent = "Write a statement and choose one or two topics.";
        return;
      }
      const s = society(),
        p = leadersIn(s).find((p) => p.id === state.id);
      s.newsReplay.forecasts[p.id] = { statement, themes, evidence: forecastBrief(s, p).evidence, revealed: false };
      persist();
      render();
      d.querySelector('[data-replay="reveal"]')?.focus();
    },
    opts,
  );
  d.addEventListener(
    "close",
    () => {
      controller.abort();
      d.removeAttribute("aria-labelledby");
    },
    { once: true },
  );
  d.setAttribute("aria-labelledby", "replay-title");
  render();
  d.showModal();
}
