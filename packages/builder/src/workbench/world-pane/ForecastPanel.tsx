// The weather office and the newsroom (Design-Board v33 weather, ancient, forecast, news, announcer, comparison and the
// Forecast accuracy evidence): two forecast methods read the run's own weather, the modern 11:00 bulletin and the
// ancient noon announcement, then both are set against the rain that fell. Each page names its method, its issue time
// and what was observed. A page without its readings says what it waits for. Delivery to residents is not here.
import * as React from "react";
import { MODERN_MODEL, wetBetween, type Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";
import { RainChart, Stations, Vane } from "./ForecastArt.tsx";
import type { ForecastLog } from "./forecast-log.ts";
import { bulletinLine, bulletinText, calibration, clockText, clockTime, forecastDay, headline, isWait, percent, type ForecastDay } from "./forecast-products.ts";
import type { IssueSeed } from "./intervention-model.ts";
import { newsroomOf, type Newsroom } from "./newsroom-model.ts";

export type ForecastPage = "weather" | "ancient" | "forecast" | "news" | "announcer" | "comparison" | "evidence";
const PARENT: Record<ForecastPage, ForecastPage | "services"> = {
  weather: "services", ancient: "services", news: "services", forecast: "weather", announcer: "ancient", comparison: "weather", evidence: "comparison",
};

export interface ForecastPanelProps {
  project: Society;
  log: ForecastLog;
  start: ForecastPage;
  /** Leaves for a Systems panel page: back to Services, on to Interventions, or to a form filled with an issued report. */
  leave(page: "services" | "interventions" | "broadcast" | "message", seed?: IssueSeed): void;
  close(): void;
  /** Opens the run's Weather settings. */
  settings(): void;
}

interface Cta { label: string; icon: IconName; go?: ForecastPage | "interventions"; why?: string }

const Row = ({ name, value, go, id }: { name: string; value: string; id: string; go?: (() => void) | undefined }): React.JSX.Element =>
  go ? <button type="button" className="v33-sys-field" data-fc-row={id} onClick={go}><small>{name}</small><b>{value}</b><Icon name="right" /></button>
    : <div className="v33-sys-field" data-fc-row={id}><small>{name}</small><b>{value}</b></div>;
const Quote = ({ text, note }: { text: string; note: string }): React.JSX.Element => <div className="v33-fc-quote"><strong>{text}</strong><small>{note}</small></div>;
/** The day's bulletin as the forms take it: its text, the newsroom as sender, its issue and genuine issue minute. */
export function bulletinSeed(day: ForecastDay, room: Newsroom): IssueSeed | undefined {
  const text = bulletinText(day), issue = day.issue.modern, at = day.issued.modern;
  return text && issue && at !== undefined ? { text, sender: room.name, issue: { ...issue, issuer: "Weather office" }, issued: day.day * 1440 + Math.floor(at) } : undefined;
}

const Wait = ({ text }: { text: string }): React.JSX.Element => <p className="v33-fc-wait" role="status">{text}</p>;

export function ForecastPanel({ project, log, start, leave, close, settings }: ForecastPanelProps): React.JSX.Element {
  const [page, setPage] = React.useState<ForecastPage>(start);
  const back = React.useCallback((): void => {
    const parent = PARENT[page];
    if (parent === "services") leave("services"); else setPage(parent);
  }, [page, leave]);
  React.useEffect(() => {
    // Ahead of the Systems panel's own Escape: one step back inside these pages.
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      back();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [back]);

  const state = forecastDay(project, log);
  const room = newsroomOf(project);
  const cal = calibration(project);
  const day = isWait(state) ? null : state;
  const dated = (d: ForecastDay): string => [d.when, d.date].filter(Boolean).join(" · ");
  const go = (to: ForecastPage) => () => setPage(to);
  // Each report's actual issue time: the frame that reached its hour, which a skipped frame makes later.
  const issuedAt = (d: ForecastDay, kind: "modern" | "ancient"): string => {
    const at = d.issued[kind];
    return at === undefined ? (kind === "modern" ? "11:00" : "Noon") : kind === "ancient" && at === 720 ? "Noon" : clockTime(at);
  };
  const rainText = (d: ForecastDay): string => d.rainAt !== null ? `Rain at ${clockText(d.rainAt)}` : d.closed ? "No rain before dusk" : "No rain yet";
  const { title, subtitle, body, cta } = ((): { title: string; subtitle: string; body: React.ReactNode; cta?: Cta } => {
    const methods = <div className="v33-fc-choice" role="group" aria-label="Forecast method">
      {(["ancient", "weather"] as const).map((id) => <button key={id} type="button" aria-pressed={page === id} onClick={go(id)}>{id === "ancient" ? "Ancient" : "Modern"}</button>)}
    </div>;
    const wait = isWait(state) ? <Wait text={`${state.wait} ${state.readings ? `${state.readings} readings so far.` : ""}`.trim()} /> : null;
    switch (page) {
      case "weather": {
        const m = day?.modern, now = day && m ? day : null;
        const at = now ? log.day(now.day).readings.filter((r) => r.minute <= (m?.readAt ?? 0)).at(-1) : undefined;
        return { title: "Weather service", subtitle: day ? `${dated(day)} · ${day.closed ? "Day closed" : "Live"}` : "Modern method", cta: { label: "Preview bulletin", icon: "document", go: "forecast" }, body: <>
          {methods}
          {at && <Stations readings={[{ label: "Air", value: `${Math.round(at.temperature)}°` }, { label: "Humidity", value: percent(at.humidity) }, { label: "Cloud", value: `${Math.round(at.cloud * 8)}/8` }]} />}
          <Row id="inputs" name="Inputs" value="Cloud, humidity, wind and rain" />
          <Row id="observation" name="Observation" value="Every 15 minutes" />
          <Row id="compare" name="Compare methods" value="Same day · Both reports" go={go("comparison")} />
          <Row id="settings" name="Weather settings" value="Set up the forecast" go={settings} />
          {wait ?? (m ? <Quote text={`${percent(m.peak.chance)} chance of rain at ${m.peak.hour}:00`} note="Forecast from available evidence only" /> : <Wait text={day?.why.modern ?? ""} />)}
        </> };
      }
      case "ancient": {
        const a = day?.ancient;
        return { title: "Ancient weather", subtitle: day ? `${dated(day)} · ${day.closed ? "Day closed" : "Live"}` : "Wind vane and sky log", cta: { label: "Read town announcement", icon: "document", go: "announcer" }, body: <>
          {methods}
          {a && day && <Vane from={lastFrom(log, day)} wind={a.wind} sky={a.sky} />}
          <Row id="inputs" name="Inputs" value="Wind vane + sky log" />
          <Row id="observation" name="Observation" value={day?.observed.sunrise !== undefined && day.observed.noon !== undefined
            ? `${clockTime(day.observed.sunrise)} and ${clockTime(day.observed.noon)}` : "At sunrise and noon"} />
          <Row id="compare" name="Compare methods" value="Same day · Both reports" go={go("comparison")} />
          {wait ?? (a ? <Quote text={a.headline} note="Forecast from available evidence only" /> : <Wait text={day?.why.ancient ?? ""} />)}
        </> };
      }
      case "forecast": {
        const m = day?.modern;
        return { title: "Forecast bulletin", subtitle: day ? `${dated(day)} · ${bulletinLine(day)}` : bulletinLine(state),
          cta: !room ? { label: "Preview on TV", icon: "eye", why: "This world has no newsroom to air it" }
            : !m ? { label: "Preview on TV", icon: "eye", why: "There is no bulletin to air yet" } : { label: "Preview on TV", icon: "eye", go: "news" }, body: wait ?? (m && day ? <>
            <div className="v33-fc-plot"><strong>Chance of rain by hour</strong><RainChart modern={m} /><small data-fc-note="readings">Modern method · Readings {clockTime(m.earlierAt)} and {clockTime(m.readAt)} · Local time</small>
              <small data-fc-note="calibration">Calibrated on {cal.short}</small></div>
            <div className="v33-fc-clock">
              {([[clockTime(m.readAt), "Ground readings"], [day.issued.modern !== undefined ? clockTime(day.issued.modern) : "11:00", "Forecast issued"], [`${m.peak.hour}:00`, `${percent(m.peak.chance)} rain`]] as const).map(([t, l]) => <div key={l}><b>{t}</b><span>{l}</span></div>)}
            </div>
            <Row id="compare" name="Compare methods" value="Same day · Both reports" go={go("comparison")} />
            <Row id="review" name="Admin review" value="Compare forecast with reality" go={go("evidence")} />
          </> : <Wait text={day?.why.modern ?? ""} />) };
      }
      case "news": {
        if (!room) return { title: "Newsroom", subtitle: "No newsroom", body: <Wait text="This world has no newsroom: no organization with editors or reporters." /> };
        const m = day?.modern, seed = day ? bulletinSeed(day, room) : undefined;
        return { title: "Newsroom", subtitle: `${room.name}${day?.date ? " · " + day.date : ""}`, cta: { label: "Configure external story", icon: "plus", go: "interventions" }, body: <>
          <div className="v33-fc-feed"><i aria-hidden="true" /><b>{room.name} · Bulletin</b><strong>{m ? headline(m) : "No bulletin yet"}</strong></div>
          {m ? <Row id="bulletin" name={clockTime(day?.issued.modern ?? 660)} value="Weather office" go={go("forecast")} /> : wait ?? <Wait text={day?.why.modern ?? ""} />}
          {seed && <>
            <Row id="air-tv" name="Air this bulletin" value="Schedule on City TV" go={() => leave("broadcast", seed)} />
            <Row id="send-chat" name="Send this bulletin" value="Schedule in a building chat" go={() => leave("message", seed)} />
          </>}
          {day?.ancient && <Row id="announcement" name={clockTime(day.issued.ancient ?? 720)} value="Town announcer" go={go("announcer")} />}
          <Row id="audience" name="Audience" value={`${project.people.length} residents can tune in`} />
          <small className="v33-fc-note">Publication does not guarantee that anyone watches.</small>
        </> };
      }
      case "announcer": {
        const a = day?.ancient;
        return { title: "Town announcer", subtitle: day ? `${dated(day)} · ${day.closed ? "Day closed" : "Live"}` : "Noon", cta: { label: "Compare forecasts", icon: "layers", go: "comparison" }, body: wait ?? (a && day ? <>
          <Vane from={lastFrom(log, day)} wind={a.wind} sky={a.sky} />
          <Quote text={`“${a.quote}”`} note={`Town announcer · ${issuedAt(day, "ancient")} · Ancient method`} />
          <Row id="earlier" name="Earlier reading" value={day.observed.sunrise !== undefined ? `${a.earlier} · ${clockTime(day.observed.sunrise)}` : a.earlier} />
          <Row id="replay" name="Admin replay" value={rainText(day)} go={go("comparison")} />
        </> : <Wait text={day?.why.ancient ?? ""} />) };
      }
      case "comparison": {
        const a = day?.ancient, m = day?.modern;
        return { title: "Forecast comparison", subtitle: day ? `${dated(day)} · Same weather` : "Same weather", body: wait ?? (day ? <>
          <div className="v33-fc-methods">
            <button type="button" data-method="ancient" onClick={go("announcer")}><b>Ancient<Icon name="right" /></b><span>Wind & sky · {issuedAt(day, "ancient")}</span>
              <strong>{a ? a.headline.replace(" before dusk", "") : "Not yet"}</strong><small>{a ? "Before dusk" : day.why.ancient}</small></button>
            <button type="button" data-method="modern" onClick={go("forecast")}><b>Modern<Icon name="right" /></b><span>Readings · {issuedAt(day, "modern")}</span>
              <strong>{m ? `${percent(m.peak.chance)} rain` : "Not yet"}</strong><small>{m ? `At ${m.peak.hour}:00` : day.why.modern}</small></button>
          </div>
          <Quote text={`Observed · ${day.rainAt !== null ? `Rain started at ${clockText(day.rainAt)}` : day.closed ? "No rain before dusk" : "No rain yet"}`}
            note={day.verdict ? day.verdict.sentence : day.why.verdict ?? ""} />
          <small className="v33-fc-note" data-fc-note="calibration">{cal.limit}</small>
          <Row id="evidence" name="Admin view" value="Hourly evidence" go={go("evidence")} />
        </> : null) };
      }
      case "evidence": {
        const m = day?.modern, e = MODERN_MODEL.evidence;
        const rate = (call: "dry" | "possible" | "likely"): string => `${percent(e.ancient[call].rained / Math.max(1, e.ancient[call].days))} of ${e.ancient[call].days} days`;
        return { title: "Forecast accuracy", subtitle: day ? `${dated(day)} · Admin replay` : "Admin replay", body: <>
          {m && day ? <div className="v33-fc-plot"><strong>Chance of rain by hour</strong><RainChart modern={m} rainAt={day.rainAt} /><small>Bars · Modern forecast | Line · Rain began</small></div> : wait ?? <Wait text={day?.why.modern ?? ""} />}
          {day && <Row id="first-rain" name={day.rainAt !== null ? clockText(day.rainAt) : "Rain"} value={day.rainAt !== null ? "First rain observed" : day.closed ? "None before dusk" : "None yet"} />}
          {m && day?.closed && <Row id="peak" name={`${m.peak.hour}:00`} value={`${percent(m.peak.chance)} predicted · ${hourWet(log, day, m.peak.hour) ? "Raining" : "Dry"}`} />}
          <Row id="methods" name="Methods" value="Compare both reports" go={go("comparison")} />
          <Row id="real-modern" name="Schiphol records" value={`Modern ${percent(e.skill)} better than climatology`} />
          <Row id="real-ancient" name="Ancient at Schiphol" value={`Likely ${rate("likely")} · Dry ${rate("dry")}`} />
          <small className="v33-fc-note" data-fc-note="calibration">{cal.limit} Held out {e.period}; another day's readings score {percent(e.controlSkill)}.</small>
        </> };
      }
    }
  })();

  const press = (c: Cta): void => {
    if (c.go === "interventions") leave("interventions");
    else if (c.go) setPage(c.go);
  };
  return (
    <section className="v33-systems-panel v33-forecast-panel" role="region" aria-label={title} data-sys-page={page}>
      <header>
        <button type="button" className="v33-sys-icon" aria-label="Back" onClick={back}><Icon name="left" /></button>
        <div><strong>{title}</strong><small>{subtitle}</small></div>
        <button type="button" className="v33-sys-icon" aria-label="Close Systems overview" onClick={close}><Icon name="x" /></button>
      </header>
      <div className="v33-sys-body">{body}</div>
      {cta && <footer className="v33-fc-footer">
        <button type="button" className="v33-fc-cta" disabled={!!cta.why} title={cta.why} onClick={() => press(cta)}><Icon name={cta.icon} />{cta.label}</button>
        {cta.why && <small>{cta.why}</small>}
      </footer>}
    </section>
  );
}

/** Where the wind came from at noon on the day, for the vane (NaN in calm air). */
function lastFrom(log: ForecastLog, day: ForecastDay): number {
  return log.day(day.day).readings.filter((r) => r.minute <= 720).at(-1)?.from ?? Number.NaN;
}

const hourWet = (log: ForecastLog, day: ForecastDay, hour: number): boolean => wetBetween(log.day(day.day).readings, hour * 60, hour * 60 + 60) === true;
