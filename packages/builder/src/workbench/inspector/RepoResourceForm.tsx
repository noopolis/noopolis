// Modal form for attaching or editing a Git repository workspace resource and its harness contract.
import * as React from "react";
import {
  normalizeGitResource, repoHarnessPresets, slugifyRepoId, type GitResource, type GraphNode,
} from "@noopolis/model";
import { Choice, Field, SelectField, type Choices } from "../../ui/components.ts";
import { modal } from "../shared/index.ts";

const modes: Choices = [["mutable", "Writable (agents can edit and commit)"], ["readonly", "Read-only (agents can inspect only)"]];
const sharings: Choices = [["team", "Shared across team"], ["per_agent", "One working copy per agent"]];

function RepoFields({ existing }: { existing: GitResource | undefined }): React.JSX.Element {
  const [name, setName] = React.useState(existing?.name ?? "");
  const [url, setUrl] = React.useState(existing?.url ?? "");
  const [branch, setBranch] = React.useState(existing?.branch ?? "main");
  const [mount, setMount] = React.useState(existing?.mount ?? "");
  const [mode, setMode] = React.useState<"mutable" | "readonly">(existing?.mode ?? "mutable");
  const [sharing, setSharing] = React.useState<"team" | "per_agent">(existing?.sharing ?? "team");
  const [setup, setSetup] = React.useState(existing?.harness?.setup ?? "");
  const [lint, setLint] = React.useState(existing?.harness?.lint ?? "");
  const [testCmd, setTestCmd] = React.useState(existing?.harness?.test ?? "");
  const [conventions, setConventions] = React.useState(existing?.harness?.conventions ?? "");
  const [mcpTool, setMcpTool] = React.useState(existing?.harness?.mcpTool ?? true);

  function applyPreset(index: number): void {
    const preset = repoHarnessPresets[index];
    if (!preset) return;
    const d = preset.defaults;
    if (!name) setName(d.name);
    setBranch(d.branch ?? "main");
    setMount(d.mount);
    setMode(d.mode);
    setSharing(d.sharing);
    setSetup(d.harness?.setup ?? "");
    setLint(d.harness?.lint ?? "");
    setTestCmd(d.harness?.test ?? "");
    setConventions(d.harness?.conventions ?? "");
    setMcpTool(Boolean(d.harness?.mcpTool));
  }

  return (
    <>
      {!existing && (
        <div className="repo-presets" role="group" aria-label="Starter harness recipes">
          <span className="repo-presets-label">Starter recipes</span>
          <div className="repo-preset-chips">
            {repoHarnessPresets.map((preset, i) => (
              <button key={preset.label} type="button" className="repo-preset-chip" title={preset.description} onClick={() => applyPreset(i)}>
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <Field title="Repository name" name="name" value={name} placeholder="e.g. App codebase or Newsroom archive"
        onChange={(e) => setName(e.currentTarget.value)} required />
      <Field title="Git URL" name="url" value={url} placeholder="https://github.com/org/repo.git"
        onChange={(e) => setUrl(e.currentTarget.value)} required />
      <div className="repo-two-col">
        <Field title="Branch" name="branch" value={branch} placeholder="main" onChange={(e) => setBranch(e.currentTarget.value)} />
        <Field title="Workspace mount" name="mount" value={mount} placeholder={"${workspace}/repos/" + slugifyRepoId(name || "repo")}
          onChange={(e) => setMount(e.currentTarget.value)} />
      </div>
      <div className="repo-two-col">
        <SelectField title="Access mode" name="mode" choices={modes} value={mode}
          onChange={(e) => setMode(e.currentTarget.value === "readonly" ? "readonly" : "mutable")} />
        <SelectField title="Sharing" name="sharing" choices={sharings} value={sharing}
          onChange={(e) => setSharing(e.currentTarget.value === "per_agent" ? "per_agent" : "team")} />
      </div>
      <fieldset className="repo-harness-group">
        <legend>Repository harness</legend>
        <p className="setting-note">
          These commands and rules are written into TEAM.md so every agent follows your repo’s test and CI workflow.
        </p>
        <Choice name="mcpTool" checked={mcpTool} onChange={(e) => setMcpTool(e.currentTarget.checked)}>
          Expose MCP repo tool (let agents read/search files through a tool instead of raw git CLI)
        </Choice>
        <Field title="Setup command" name="setup" value={setup} placeholder="pnpm install" onChange={(e) => setSetup(e.currentTarget.value)} />
        <div className="repo-two-col">
          <Field title="Lint / check command" name="lint" value={lint} placeholder="pnpm lint" onChange={(e) => setLint(e.currentTarget.value)} />
          <Field title="Test command" name="test" value={testCmd} placeholder="pnpm test" onChange={(e) => setTestCmd(e.currentTarget.value)} />
        </div>
        <Field title="Operating conventions" name="conventions" value={conventions} area rows={3}
          placeholder="Work on a feature branch, run tests before pushing, and open a PR."
          onChange={(e) => setConventions(e.currentTarget.value)} />
      </fieldset>
    </>
  );
}

export function openRepoResourceForm(
  node: GraphNode,
  existing: GitResource | undefined,
  onSave: (resource: GitResource) => void,
  onRemove?: (() => void) | null,
): void {
  modal(
    existing ? "Edit repository" : "Attach git repository to " + node.name,
    <RepoFields existing={existing} />,
    existing ? "Save repository" : "Attach repository",
    (form) => {
      const get = (key: string): string => String(form.get(key) || "").trim();
      const name = get("name");
      const url = get("url");
      if (!name) throw Error("Enter a repository name.");
      if (!url) throw Error("Enter a git repository URL.");
      const resource = normalizeGitResource({
        id: existing?.id || slugifyRepoId(name),
        name,
        url,
        branch: get("branch") || undefined,
        mount: get("mount"),
        mode: get("mode") === "readonly" ? "readonly" : "mutable",
        sharing: get("sharing") === "per_agent" ? "per_agent" : "team",
        harness: {
          setup: get("setup") || undefined,
          lint: get("lint") || undefined,
          test: get("test") || undefined,
          conventions: get("conventions") || undefined,
          mcpTool: form.has("mcpTool"),
        },
      });
      onSave(resource);
    },
    existing ? onRemove ?? null : null,
  );
}
