// A place's Visitor history (Design-Board v33 shopvisits): who came in, read from the session's recording only. Staff
// arrivals and visitors are listed apart; a run not recorded yet, a quiet place and stretches the recording no longer
// holds each say so instead of showing a number.
import * as React from "react";
import type { Society, Team } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { onSessionRecords, sessionRecords, timeText } from "../shared/index.ts";
import { addVisits, emptyVisits, type PlaceVisit, type PlaceVisits } from "./place-visits.ts";

const PAGE = 200, POLL_MS = 2000, SHOWN = 40;

/** The place's history so far, read page by page from the recording and kept up to date while the sheet is open. */
function useVisits(s: Society, team: Team): { visits: PlaceVisits; recording: boolean } {
  const [state, setState] = React.useState<{ visits: PlaceVisits; recording: boolean }>({ visits: emptyVisits(), recording: false });
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => onSessionRecords((id) => { if (id === s.id) setVersion((n) => n + 1); }), [s.id]);
  React.useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout> | undefined, visits = emptyVisits(), last = -1;
    const read = async (): Promise<void> => {
      const records = sessionRecords(s.id);
      // Tick 0 only sets everyone down where their day starts: until the clock moves, nothing has been recorded.
      if (!records || records.range().last <= 0) { if (!stop) setState({ visits, recording: false }); }
      else {
        // A session started again (its range starts below what was read) is read from its start.
        if (records.range().first <= visits.first && records.range().last < last) { visits = emptyVisits(); last = -1; }
        for (let page = await records.scan(last, PAGE); page.length && !stop; page = await records.scan(last, PAGE)) {
          visits = addVisits(s, team, visits, page);
          last = page.at(-1)?.tick ?? last;
          if (page.length < PAGE) break;
        }
        if (!stop) setState({ visits, recording: true });
      }
      if (!stop) timer = setTimeout(() => void read(), POLL_MS);
    };
    void read();
    return () => { stop = true; clearTimeout(timer); };
  }, [s, team, version]);
  return state;
}

const at = (minute: number | undefined): string => (minute === undefined ? "" : timeText(minute));

function VisitList({ s, title, visits, empty }: { s: Society; title: string; visits: PlaceVisit[]; empty: string }): React.JSX.Element {
  const shown = visits.slice(-SHOWN).reverse();
  return <section className="v33-visits-group" aria-label={title}>
    <small className="v33-visits-label">{title}<span>{visits.length}</span></small>
    {shown.length ? shown.map((visit) => {
      const name = s.people.find((p) => p.id === visit.person)?.name ?? visit.person;
      return <button key={visit.tick + "/" + visit.person} type="button" className="v33-row v33-visit" data-action="select" data-id={visit.person}>
        <i><Icon name={visit.staff ? "desk" : "footsteps"} /></i>
        <span><b>{name}</b><small>{visit.staff ? "Arrived for work" : "Came in"}</small></span>
        <time>{at(visit.minute)}</time>
      </button>;
    }) : <p className="v33-visits-empty">{empty}</p>}
    {visits.length > SHOWN && <p className="v33-visits-empty">The latest {SHOWN} shown.</p>}
  </section>;
}

export function PlaceVisitsView({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const { visits, recording } = useVisits(s, team);
  const guests = visits.visits.filter((v) => !v.staff), staff = visits.visits.filter((v) => v.staff);
  const people = new Set(guests.map((v) => v.person)).size;
  return (
    <PanelBody label={team.name + " visitor history"}>
      <div className="v33-visits" data-v33-visits={recording ? "recorded" : "none"}>
        {!recording ? (
          <p className="v33-flow-note" role="status"><Icon name="clock" />No run recorded yet. Play the city to record who comes in.</p>
        ) : <>
          <div className="v33-visits-total" role="status">
            <b>{guests.length}</b><span>{guests.length === 1 ? "entry" : "entries"} · {people} {people === 1 ? "person" : "people"}</span>
            <small>Recorded {at(visits.firstMinute)} to {at(visits.lastMinute)}</small>
          </div>
          {visits.gaps.length > 0 && (
            <p className="v33-flow-note" data-v33-visits-gaps={visits.gaps.length}><Icon name="clock" />
              Not kept: {visits.gaps.slice(0, 2).map((gap) => at(gap.fromMinute) + " to " + at(gap.toMinute)).join(", ")}
              {visits.gaps.length > 2 ? " and " + (visits.gaps.length - 2) + " more" : ""}. Entries then are missing.</p>
          )}
          <VisitList s={s} title="Visitors" visits={guests} empty="No visitors recorded yet." />
          <VisitList s={s} title="Staff" visits={staff} empty="No staff arrivals recorded yet." />
        </>}
      </div>
    </PanelBody>
  );
}
