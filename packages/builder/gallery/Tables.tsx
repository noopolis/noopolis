import * as React from "react";
import { DataTable, Modal, Panel, PanelBody, PanelHeader, Section, type TableColumn } from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const columns: readonly TableColumn[] = [
  { label: "Model" }, { label: "Kind", width: "6rem" }, { label: "Downloads", width: "7rem", align: "end", optional: true },
  { label: "", width: "6.5rem", align: "end", hidden: true },
];
const names = ["Qwen2.5 0.5B Instruct", "Llama 3.2 1B Instruct", "SmolLM2 360M", "Phi 3.5 mini", "Gemma 2 2B", "TinyLlama 1.1B Chat",
  "all-MiniLM-L6-v2", "bge-small-en-v1.5", "nomic-embed-text", "Mistral 7B Instruct", "DeepSeek R1 Distill 1.5B", "Hermes 3 3B"];
const rows = (count: number): React.JSX.Element[] => Array.from({ length: count }, (_, n) => {
  const name = names[n % names.length] ?? "Model";
  const embedding = /MiniLM|bge|embed/.test(name);
  return (
    <tr key={n}>
      <td className="t-clip" title={name}>{name}</td>
      <td>{embedding ? "Embedding" : "Chat"}</td>
      <td className="is-end is-optional">{(98_000 - n * 6_133).toLocaleString("en")}</td>
      <td className="is-end">{n % 4 === 0 ? <span className="providers-tag">Installed</span> : <button type="button" className="button outline">Install</button>}</td>
    </tr>
  );
});
const toolbar = (
  <>
    <input type="search" aria-label="Search models" placeholder="Search models" />
    <select aria-label="Model kind" defaultValue="chat"><option value="chat">Chat</option><option value="embedding">Embedding</option></select>
  </>
);

// Tables where they live: on a settings page, in a narrow sidebar and in a modal, each scrolling inside its own box.
export function Tables(): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  return (
    <Group id="tables" title="Tables" intro="DataTable everywhere: a toolbar, a sticky head, its own scroll and a foot. In a narrow box (a sidebar) each row folds into two lines and optional columns hide.">
      <Item label="On a settings page (Providers)" wide>
        <DataTable label="Browser models" columns={columns} toolbar={toolbar} footer="12 of 1,204 models">{rows(12)}</DataTable>
      </Item>
      <Item label="In a sidebar (Panel)">
        <Panel className="gallery-panel" aria-label="Table in a sidebar">
          <PanelHeader title="Browser models" subtitle="Run in this browser" icon="cube" />
          <PanelBody>
            <Section title="Installed">
              <DataTable label="Installed models" columns={columns} footer="20 models">{rows(20)}</DataTable>
            </Section>
          </PanelBody>
        </Panel>
      </Item>
      <Item label="Empty">
        <div className="gallery-sim"><DataTable label="No models" columns={columns} empty="No models match that search.">{[]}</DataTable></div>
      </Item>
      <Item label="In a modal">
        <button type="button" className="button outline" onClick={() => setOpen(true)}>Open a table in a modal</button>
        <Modal open={open} onOpenChange={setOpen} title="Choose a model" subtitle="Models this browser can run" footer={<button type="button" className="button ink" onClick={() => setOpen(false)}>Done</button>}>
          <DataTable label="Models" columns={columns} toolbar={toolbar} footer="40 models">{rows(40)}</DataTable>
        </Modal>
      </Item>
    </Group>
  );
}
