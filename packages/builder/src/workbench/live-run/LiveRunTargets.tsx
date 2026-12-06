// "Where to run" section of the floating Live Run drawer: detected local machine plus project-declared LAN/cloud targets.
import * as React from "react";
import type { DeclaredRunTarget, RunTargetsFile } from "@noopolis/model";
import type { LiveRunMachineInfo } from "../../simulation/export/index.ts";

export interface LiveRunTargetsProps {
  machine: LiveRunMachineInfo | null;
  targets: RunTargetsFile;
  saving: boolean;
  onSelect(targetId: string): void;
  onSaveTarget(updated: DeclaredRunTarget): void;
}

function localMachineSubtitle(machine: LiveRunMachineInfo | null): string {
  if (!machine) return "Detecting local machine...";
  const docker = machine.docker.running
    ? "Docker running"
    : machine.docker.installed
      ? "Docker stopped"
      : "No Docker";
  return `${machine.osLabel} · ${machine.cpuModel} · ${docker}`;
}

function localMachineName(machine: LiveRunMachineInfo | null): string {
  if (!machine) return "This machine";
  return machine.platform === "darwin" ? "This Mac" : "This machine";
}

export function LiveRunTargets({ machine, targets, saving, onSelect, onSaveTarget }: LiveRunTargetsProps): React.JSX.Element {
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draftName, setDraftName] = React.useState("");
  const [draftHost, setDraftHost] = React.useState("");
  const [draftDetail, setDraftDetail] = React.useState("");

  function beginEdit(target: DeclaredRunTarget): void {
    setEditingId(target.id);
    setDraftName(target.name);
    setDraftHost(target.host);
    setDraftDetail(target.detail);
  }

  function submitEdit(event: React.FormEvent, target: DeclaredRunTarget): void {
    event.preventDefault();
    const name = draftName.trim() || target.name;
    onSaveTarget({
      ...target,
      name,
      host: draftHost.trim(),
      detail: draftDetail.trim() || target.detail,
    });
    setEditingId(null);
  }

  const selectedRemote = targets.targets.find((t) => t.id === targets.selectedTargetId) ?? null;

  return (
    <section className="lr-section" aria-label="Where to run">
      <div className="lr-sec-head">
        <span className="lr-sec-label">Where to run</span>
        <span className="lr-sec-hint">Spawnfile + Simfile</span>
      </div>
      <div className="lr-target-list" role="radiogroup" aria-label="Run target">
        <button
          type="button"
          role="radio"
          aria-checked={targets.selectedTargetId === "local"}
          className={"lr-target-btn" + (targets.selectedTargetId === "local" ? " active" : "")}
          onClick={() => onSelect("local")}
        >
          <div className="lr-target-copy">
            <div className="lr-target-name">{localMachineName(machine)}</div>
            <div className="lr-target-sub">{localMachineSubtitle(machine)}</div>
          </div>
          <span className="lr-target-radio" aria-hidden="true" />
        </button>

        {targets.targets.map((target) => {
          const active = targets.selectedTargetId === target.id;
          const editing = editingId === target.id;
          const sub = [target.kind === "lan" ? "LAN" : "Cloud", target.host || "No host set", target.detail]
            .filter(Boolean)
            .join(" · ");
          return (
            <div key={target.id} className="lr-target-item">
              <div className={"lr-target-btn" + (active ? " active" : "")}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className="lr-target-hit"
                  onClick={() => onSelect(target.id)}
                >
                  <div className="lr-target-copy">
                    <div className="lr-target-name-row">
                      <span className="lr-target-name">{target.name}</span>
                      <span className="lr-target-tag">Later slice</span>
                    </div>
                    <div className="lr-target-sub">{sub}</div>
                  </div>
                </button>
                <div className="lr-target-end">
                  <button
                    type="button"
                    className="lr-mini-btn"
                    onClick={() => (editing ? setEditingId(null) : beginEdit(target))}
                    aria-label={editing ? `Cancel editing ${target.name}` : `Edit ${target.name}`}
                  >
                    {editing ? "Done" : "Edit"}
                  </button>
                  <span className="lr-target-radio" aria-hidden="true" />
                </div>
              </div>
              {editing && (
                <form className="lr-target-form" onSubmit={(e) => submitEdit(e, target)}>
                  <label className="lr-field">
                    <span>Label</span>
                    <input
                      type="text"
                      value={draftName}
                      maxLength={64}
                      onChange={(e) => setDraftName(e.target.value)}
                      required
                    />
                  </label>
                  <label className="lr-field">
                    <span>Host or address</span>
                    <input
                      type="text"
                      value={draftHost}
                      maxLength={160}
                      placeholder={target.kind === "lan" ? "192.168.1.42" : "fsn1-box.example"}
                      onChange={(e) => setDraftHost(e.target.value)}
                    />
                  </label>
                  <label className="lr-field">
                    <span>Notes</span>
                    <input
                      type="text"
                      value={draftDetail}
                      maxLength={120}
                      onChange={(e) => setDraftDetail(e.target.value)}
                    />
                  </label>
                  <div className="lr-form-actions">
                    <button type="submit" className="lr-action-btn primary" disabled={saving}>
                      {saving ? "Saving..." : "Save to project"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>
      {selectedRemote && (
        <p className="lr-note" role="status">
          Declared target saved in this project folder. Connecting to {selectedRemote.name} is coming in a later slice.
        </p>
      )}
    </section>
  );
}
