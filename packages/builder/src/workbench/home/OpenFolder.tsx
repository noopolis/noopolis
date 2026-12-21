// The Open a folder starter panel: open a local Noopolis folder or design file in the browser, or launch with the CLI.
import * as React from "react";
import { Action, Card, CopyButton, Note, Row, Section } from "@noopolis/ui/react";
import type { ViewState } from "../shared/index.ts";

const CLI_COMMAND = "npx noopolis ./your-folder";

export function OpenFolder({ ui }: { ui: ViewState }): React.JSX.Element {
  return (
    <div id="open-folder-panel" className="open-folder-panel">
      <Note>
        Open an exported Noopolis folder directly in your browser, or connect any Spawnfile and Simfile folder for live
        two-way saving with the local CLI.
      </Note>
      <div className="open-folder-actions">
        <Action action="open-folder" label="Choose a folder" icon="open" className="button coral-action" />
        <Action action="import" label="Import ZIP or JSON" icon="open" className="button outline" />
        {ui.folder?.society && (
          <Action action="reopen-folder" label="Open connected folder" icon="globe" className="button outline" />
        )}
      </div>
      <Section title="Live two-way folder sync">
        <Note>Edits Spawnfile and Simfile folders on disk</Note>
        <Card>
          <Row label="Command">
            <span className="insp-controls">
              <code className="open-folder-cmd">{CLI_COMMAND}</code>
              <CopyButton text={CLI_COMMAND} className="button outline" />
            </span>
          </Row>
        </Card>
      </Section>
    </div>
  );
}
