// The Open a folder starter panel: open a local Noopolis folder or design file in the browser, or launch with the CLI.
import * as React from "react";
import { Action, Icon } from "../../ui/components.ts";
import type { ViewState } from "../shared/index.ts";

const CLI_COMMAND = "npx noopolis ./your-folder";

export function OpenFolder({ ui }: { ui: ViewState }): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);

  function copyCommand(): void {
    void navigator.clipboard?.writeText(CLI_COMMAND).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => {},
    );
  }

  return (
    <div id="open-folder-panel" className="open-folder-panel">
      <p className="form-hint">
        Open an exported Noopolis folder directly in your browser, or connect any Spawnfile and Simfile folder for live
        two-way saving with the local CLI.
      </p>
      <div className="open-folder-actions">
        <Action action="open-folder" label="Choose a folder" icon="open" className="button coral-action" />
        <Action action="import" label="Import ZIP or JSON" icon="open" className="button outline" />
        {ui.folder?.society && (
          <Action action="reopen-folder" label="Open connected folder" icon="globe" className="button outline" />
        )}
      </div>
      <div className="open-folder-cli">
        <div className="open-folder-cli-head">
          <strong>Live two-way folder sync</strong>
          <span>Edits Spawnfile and Simfile folders on disk</span>
        </div>
        <div className="open-folder-cmd">
          <code>{CLI_COMMAND}</code>
          <button type="button" className="button outline" onClick={copyCommand}>
            <Icon name="copy" />
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
