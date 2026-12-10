// The Live tab's holding (docs/clothing.md, docs/banking.md): what the agent holds, wears and carries in cards in the
// running world, edited in place with the same parts as the Tools tab. Each change goes to the world, which records it
// as an operator edit; a timeline replay shows the holding of its moment, read from the record, read-only. Each part
// shows only while its package is installed. The Tools tab's starting values never change here.
import * as React from "react";
import {
  CREDIT_CARD, DEBIT_CARD, clothingInstalled, findItem, offeredItemPresets, readBanking, uid, type Holding, type LiveEdit, type Person, type Society,
} from "@noopolis/model";
import { Card, Equipment, Inventory, Note, Row, Section, ToggleSwitch } from "@noopolis/ui/react";
import { editLiveHolding, mindRunning, onLiveFrame, onReplayTick, readLiveHolding, replayTick, runsInWorld, type LiveHolding } from "../shared/index.ts";
import { isClothingSlot, itemChoices, itemSlots, outfitSlots } from "./holding-looks.ts";

/** The agent's holding now, or at the tick a replay shows; asked again on every live frame, one question at a time. */
function useLiveHolding(projectId: string, agentId: string): { live: LiveHolding | null; replaying: boolean; refresh: () => void } {
  const [state, setState] = React.useState<{ key: string; live: LiveHolding | null; replaying: boolean }>({ key: "", live: null, replaying: false });
  const key = projectId + "/" + agentId;
  const asking = React.useRef(false), again = React.useRef(false), current = React.useRef(key);
  current.current = key;
  const refresh = React.useCallback(function ask(): void {
    if (asking.current) { again.current = true; return; }
    asking.current = true;
    const tick = replayTick(projectId), mine = projectId + "/" + agentId;
    const land = (live: LiveHolding | null): void => { if (current.current === mine) setState({ key: mine, live, replaying: tick !== undefined }); };
    void readLiveHolding(projectId, agentId, tick).then(land, () => land(null)).finally(() => {
      asking.current = false;
      if (again.current) { again.current = false; ask(); }
    });
  }, [projectId, agentId]);
  React.useEffect(() => {
    refresh();
    const offFrame = onLiveFrame((id) => { if (id === projectId) refresh(); });
    const offReplay = onReplayTick(refresh);
    return () => { offFrame(); offReplay(); };
  }, [refresh, projectId]);
  return state.key === key ? { live: state.live, replaying: state.replaying, refresh } : { live: null, replaying: false, refresh };
}

export function LiveHoldingSection({ society, person }: { society: Society; person: Person }): React.JSX.Element | null {
  const { live, replaying, refresh } = useLiveHolding(society.id, person.id);
  const [error, setError] = React.useState("");
  if (!live) {
    return mindRunning(society.id) && !runsInWorld(society)(person)
      ? <Note>Only agents with a mind set in the Mind tab, a card or a wage run in the live world, so this one has nothing to edit here.</Note>
      : null;
  }
  const edit = (change: LiveEdit): void => {
    setError("");
    void editLiveHolding(society.id, person.id, change).then(refresh, (failed: unknown) => setError(failed instanceof Error ? failed.message : String(failed)));
  };
  return <LiveHoldingView society={society} holding={live.holding} replaying={replaying} error={error} onEdit={edit} />;
}

export interface LiveHoldingViewProps { society: Society; holding: Holding; replaying: boolean; error: string; onEdit: (edit: LiveEdit) => void }

/** The holding's parts: items always, the outfit only with Clothing, the account and cards only with Banking. */
export function LiveHoldingView({ society, holding, replaying, error, onEdit: edit }: LiveHoldingViewProps): React.JSX.Element {
  const [selected, setSelected] = React.useState<string | undefined>();
  const presets = offeredItemPresets(society);
  const account = readBanking(society) ? holding.account : undefined;
  const clothes = clothingInstalled(society) ? holding.clothes : undefined;
  const holds = (label: string): boolean => !!findItem(holding.items, label);
  const cash = holding.items.filter((item) => item.kind === "money").reduce((sum, item) => sum + item.count, 0);
  return (
    <Section title={replaying ? "Held at this moment" : "Holding now"} label="Holding now">
      <Card>
        <Row label="Cash">{String(cash)}</Row>
        {account && <>
          <Row label="Bank balance" hint="What its account holds; it learns this only by checking.">{String(account.balance)}</Row>
          {account.limit > 0 && <Row label="Card debt">{account.owed + " of " + account.limit}</Row>}
          <div className="ds-switches">
            <ToggleSwitch label="Debit card" checked={holds(DEBIT_CARD)} disabled={replaying} onCheckedChange={(on) => edit({ op: "card", card: DEBIT_CARD, on })} />
            <ToggleSwitch label="Credit card" checked={holds(CREDIT_CARD)} disabled={replaying} onCheckedChange={(on) => edit({ op: "card", card: CREDIT_CARD, on })} />
          </div>
        </>}
      </Card>
      <Inventory label="Items held now" slots={itemSlots(holding.items)} selected={selected} onSelect={setSelected} readOnly={replaying}
        addLabel="Give item" choices={itemChoices(presets)}
        onAdd={(name) => { const make = presets[name]; if (make) edit({ op: "add", item: { id: uid(name), ...make() } }); }}
        onCount={(id, count) => edit({ op: "count", item: id, count })}
        onRemove={(id) => edit({ op: "remove", item: id })} />
      {clothes && (
        <Equipment label="Worn now" slots={outfitSlots(clothes)} readOnly={replaying}
          onPick={(_, garment) => edit({ op: "wear", garment })}
          onClear={(slot) => { if (isClothingSlot(slot)) edit({ op: "take-off", slot }); }} />
      )}
      {error && <Note error>{error}</Note>}
      <Note>{replaying
        ? "A replay shows what the record held at this moment. Go back to live to edit."
        : "Changes apply to the running world now and are recorded as operator edits. Starting values stay in the Tools tab."}</Note>
    </Section>
  );
}
