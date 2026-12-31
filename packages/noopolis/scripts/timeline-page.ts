import { reviewPairs } from "./timeline-pairs.ts";
import { timelineApp, type TimelineRun } from "./timeline-app.ts";
export type { TimelineRun } from "./timeline-app.ts";

/** Text from speech, names and scene descriptions must never be parsed as page markup or executable code. */
export function timelineHtml(runs: TimelineRun[]) {
  const json = JSON.stringify(runs).replaceAll("<", "\\u003c").replaceAll("&", "\\u0026");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline'">
<title>Noopolis · Recorded interactions</title>
<style>
:root{color-scheme:light dark;--ink:var(--foreground,light-dark(#182328,#e0e8ed));--soft:var(--muted-foreground,light-dark(#536470,#a5b3bc));
--line:var(--border,light-dark(#d9e0e2,#3a484f));--quiet:color-mix(in srgb,var(--ink) 9%,transparent);
--sea:var(--chart-2,light-dark(#107579,#49b4ae));--speech:var(--chart-1,light-dark(#305cac,#7faaf1));
--walk:var(--chart-4,light-dark(#ac6c0e,#eac068));--fault:var(--destructive,light-dark(#ac3d2a,#fa9884));
--sleep:color-mix(in srgb,var(--soft),transparent 53%);--round:var(--radius,9px)}
*{box-sizing:border-box}body{margin:0;color:var(--ink);font:14px/1.45 var(--font-sans,system-ui,sans-serif)}
main{max-width:1040px;margin:auto}h2,h3,p{margin:0}h2{font-size:16px;font-weight:650}
h3{font-size:14px}small,.meta,.legend,.guide{font-size:12px;color:var(--soft)}
.guide{margin:5px 0}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
header{justify-content:space-between;margin-bottom:10px}.grow{flex:1}
select,button,input[type=search]{font:inherit;color:inherit;border:1px solid var(--line);background:transparent;border-radius:var(--round);padding:5px 9px}
select{max-width:100%;font-size:13px}option{color:CanvasText;background:Canvas}
button{cursor:pointer}button:hover{background:var(--quiet)}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
button:disabled{opacity:.4;cursor:default}.metric{display:grid;grid-template-columns:minmax(85px,24%) minmax(40px,1fr) 128px;
gap:11px;align-items:center;width:100%;border:0;text-align:left;border-radius:4px;padding:6px 0;font-size:13px}
.metric[aria-pressed=true]{font-weight:680}.label{overflow-wrap:anywhere}.value{text-align:right;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.track{height:13px;display:block;background:var(--quiet);border-radius:3px;overflow:hidden}
.bar{display:block;height:100%;background:var(--speech);border-radius:3px}.reference .bar{background:var(--sea)}
.reference{color:var(--soft);font-size:12px;margin-top:1px}.section{padding-top:16px;margin-top:16px;border-top:1px solid var(--line)}
#result{padding:7px 0;color:var(--soft);font-size:13px}.legend{display:flex;gap:7px 13px;margin:5px 0 8px;flex-wrap:wrap}
.legend span{display:flex;gap:5px;align-items:center}.legend i{height:10px;width:10px;border-radius:2px}
#view{display:flex;gap:5px}#names{font-size:12px;line-height:17px;max-width:23%;flex-shrink:0;overflow:hidden}
#names div{height:19px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-transform:capitalize}
#scroll{flex:1;overflow-x:auto;overscroll-behavior-x:contain}#map{display:flex;padding:1px;min-width:100%}
.column{display:flex;flex-direction:column;gap:2px;flex:1;min-width:16px;border:0;padding:0 1px;border-radius:3px}
.column:hover,.column[aria-pressed=true]{outline:1px solid var(--ink);outline-offset:0}
.column small{height:17px;font-size:10px;text-align:center}.column i{height:17px;width:100%;border-radius:2px;display:block}
.spoken{background:var(--speech)}.active{background:var(--sea)}.away{background:var(--walk)}
.stopped{background:repeating-linear-gradient(135deg,var(--walk),var(--walk) 2px,var(--quiet) 2px,var(--quiet) 5px)}
.asleep{background:var(--sleep)}.quiet{background:var(--quiet)}.refused{background:var(--fault)}
.gap{background:repeating-linear-gradient(135deg,var(--quiet),var(--quiet) 2px,var(--soft) 2px,var(--soft) 3px)}
#clock{font-weight:650;min-width:94px}#spoken-places{white-space:pre-line;overflow-wrap:anywhere}#details{font-size:13px;margin:6px 0}#events{height:183px;overflow:auto;border-block:1px solid var(--line);padding:5px 0}
#events p{padding:3px 4px;overflow-wrap:anywhere;font-size:13px}#events p:first-child{padding-top:0}
#events time{font:12px var(--font-mono,monospace);color:var(--soft);margin-right:7px}#events .fault{color:var(--fault)}
#events .locate{border:0;padding:2px 0;border-radius:3px}#events .locate time{color:var(--speech);text-decoration:underline;text-underline-offset:3px}
#locations{border:1px solid var(--line);border-radius:12px;width:min(700px,96vw);max-width:96vw;max-height:85vh;color:var(--ink);background:Canvas;padding:0 13px 12px}
#locations::backdrop{background:rgb(14 24 40/.46)}#locations header{display:flex;position:sticky;top:0;align-items:center;background:Canvas;padding:12px 0 6px}
#locations table{border-collapse:collapse;table-layout:fixed;width:100%;font-size:12px;font-variant-numeric:tabular-nums;text-align:left}
#locations td,#locations th{border-bottom:1px solid var(--line);padding:6px 4px;overflow-wrap:anywhere;vertical-align:top}
#locations th:first-child{width:21%}#locations td:nth-child(2){color:var(--soft)}#event-text{font-size:13px;overflow-wrap:anywhere}
#events .action{color:var(--soft)}
#conflicts button{display:block;color:var(--fault);font-size:12px;white-space:normal;text-align:left;margin-bottom:5px;overflow-wrap:anywhere;max-width:100%}
#input-control{cursor:pointer;display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--soft);padding:4px 0}
#input-control[hidden],#input-note[hidden]{display:none}#input-control input{accent-color:var(--speech)}
#events .heard{border-left:2px solid var(--speech);margin:2px 0 8px 4px;padding:2px 6px;font-size:12px;color:var(--soft)}details{margin-top:9px;font-size:13px}summary{cursor:pointer}
#searchbox{padding:6px 0}#searchbox .row{margin-top:6px}#events-query{flex:1;min-width:min(100%,144px);max-width:100%}
#at-start,#hits{font-size:12px;color:var(--soft);overflow-wrap:anywhere}#at-start:not(:empty){margin-top:6px}
#pairs{margin-top:11px;padding-block:9px;border-block:1px solid var(--line)}#pair{max-width:100%;flex:1;min-width:min(100%,250px)}
#seek{display:flex;align-items:center;gap:10px;margin:8px 0;font-size:12px;color:var(--soft);font-variant-numeric:tabular-nums}
#partners[hidden],#seek[hidden],#pairs[hidden],#first[hidden],#last[hidden]{display:none}
#scrub{flex:1;min-width:60px;margin:0;accent-color:var(--speech);cursor:pointer}
#query{font-size:12px;min-width:0;max-width:100%;width:142px}#found{font-size:12px;color:var(--soft);white-space:nowrap}
#wording{font-size:13px;overflow-wrap:anywhere;white-space:pre-wrap}#wording p{margin:5px 0}
#wording time{color:var(--soft);font-variant-numeric:tabular-nums}#wording mark{color:inherit;background:light-dark(#ffedaa,#715122)}
#lead{font-size:13px;overflow-wrap:anywhere;margin-top:6px}#pairs button{font-size:12px;font-variant-numeric:tabular-nums}#events .marked{box-shadow:inset 3px 0 var(--walk);padding-left:9px}
#partners{font-size:13px;display:flex;align-items:center;gap:8px;margin:8px 0}#household{min-width:0}
details p{padding-top:4px}.nav{margin-top:12px}.nav button{font-size:12px}
@media(max-width:510px){.metric{font-size:12px;gap:7px;grid-template-columns:minmax(70px,29%) minmax(0,1fr) 116px}
#names{font-size:11px}.nav{gap:5px}.nav button{padding:5px 7px}h2{font-size:15px}}
</style></head><body><main>
<header class="row"><h2>Recorded interactions</h2><select id="metric" aria-label="Measure"></select></header>
<label id="partners" hidden>Residents <select id="household" aria-label="Two residents"></select></label>
<div id="compare"></div><p id="guide" class="guide"></p>
<div class="section"><div class="row"><h2 class="grow" id="window">Minute by minute</h2><select id="run" aria-label="Recording"></select></div>
<p id="result"></p><div id="legend" class="legend"></div>
<div id="view"><div id="names"></div><div id="scroll"><div id="map"></div></div></div>
<div id="seek" hidden><span id="begin"></span><input type="range" id="scrub" aria-label="Recording minute" min="1" step="1"><span id="end"></span></div>
<p class="guide">Choose a minute or use the arrow keys. Each cell highlights one activity. Select a person’s cell for the counts.</p>
<p id="align" class="guide" aria-live="polite"></p>
<div id="pairs" hidden><div class="row"><strong>Review together</strong>
<input type="search" id="query" placeholder="Name, topic or time" aria-label="Find related moments">
<span id="found" aria-live="polite"></span><select id="pair" aria-label="Related moments" aria-describedby="lead"></select>
<button id="first"></button><button id="last"></button></div><p id="lead" aria-live="polite"></p>
<div id="wording" role="group" aria-label="Compare the earlier and later wording" hidden></div>
<p class="guide">Choose a time to inspect it. The two events may be unrelated.</p></div>
<details id="searchbox"><summary>Search all events and opening tools</summary>
<div class="row"><input type="search" id="events-query" placeholder="Item, place, phrase or time" aria-label="Find any public event" aria-describedby="find-note">
<button id="hit-back">Previous match</button><button id="hit-next">Next match</button><span id="hits" aria-live="polite"></span></div>
<p id="at-start"></p><p id="find-note" class="guide">Press Enter or Shift + Enter to move between events. A mention alone cannot establish that an item was present.</p></details>
<div class="row nav"><strong id="clock"></strong><button id="prev" aria-label="Previous minute">←</button><button id="next" aria-label="Next minute">→</button>
<button id="issue" hidden>Next body conflict</button><button id="jump">Next refusal</button><span class="grow"></span><select id="actor" aria-label="Person"></select></div>
<p id="details" aria-live="polite"></p><p id="spoken-places" class="guide" hidden></p><div id="conflicts" aria-live="polite"></div>
<label id="input-control" hidden><input id="inputs" type="checkbox" aria-describedby="input-note">Show spoken words in the speaker’s prompt</label>
<p class="guide" id="input-note" hidden>Only verified quotes in that decision are shown. A speaker may remember an earlier exchange or speak for another reason.</p>
<div id="events" tabindex="0" aria-label="Observed events in this minute"></div>
<p class="guide">Select an underlined time to see everyone’s recorded location. Times mark speech starts. Offers, deposits and receipts have different meanings. Quiet can include rest. A recorded wait is a choice.</p>
<details id="stock"><summary>What happened to the items</summary><div id="goods"></div></details>
</div></main>
<dialog id="locations" aria-labelledby="where"><header><h3 id="where">Recorded locations</h3><form method="dialog"><button autofocus>Close</button></form></header>
<p id="event-text"></p><p class="guide">The event tick can include a later move. A timer shows an intended destination. Neither frame establishes who heard the words.</p>
<table aria-label="People in the prior frame and event tick"><thead><tr><th scope="col">Person</th><th scope="col" id="prior"></th><th scope="col" id="same"></th></tr></thead>
<tbody id="positions"></tbody></table></dialog>
<script type="application/json" id="records">${json}</script><script>(${timelineApp.toString()})(${reviewPairs.toString()});</script></body></html>`;
}
