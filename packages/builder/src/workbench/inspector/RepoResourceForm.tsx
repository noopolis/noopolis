// Modal form for attaching or editing a Git repository and its commands.
import * as React from "react";
import { Switch } from "@base-ui/react/switch";
import { normalizeGitResource, slugifyRepoId, type GitResource, type GraphNode } from "@noopolis/model";
import { SegmentedTabs, type TabOption } from "../../ui/components.ts";
import { modal } from "../shared/index.ts";

type RepoTab = "repository" | "commands";
type AccessMode = "readonly" | "mutable";

interface StarterRecipe {
  id: string;
  label: string;
  name: string;
  branch: string;
  mode: AccessMode;
  setup: string;
  lint: string;
  test: string;
  conventions: string;
}

const STARTER_RECIPES: readonly StarterRecipe[] = [
  {
    id: "node",
    label: "Node / TypeScript",
    name: "App codebase",
    branch: "main",
    mode: "mutable",
    setup: "pnpm install",
    lint: "pnpm lint",
    test: "pnpm test",
    conventions: "Work on a feature branch, run lint and tests before pushing, and open a pull request.",
  },
  {
    id: "python",
    label: "Python",
    name: "Python service",
    branch: "main",
    mode: "mutable",
    setup: "uv sync",
    lint: "ruff check .",
    test: "pytest",
    conventions: "Work on a feature branch, run ruff and pytest before pushing, and open a pull request.",
  },
  {
    id: "go",
    label: "Go",
    name: "Go service",
    branch: "main",
    mode: "mutable",
    setup: "go mod download",
    lint: "golangci-lint run",
    test: "go test ./...",
    conventions: "Work on a feature branch, run lint and go test before pushing, and open a pull request.",
  },
];

const FORM_TABS: readonly TabOption[] = [
  { value: "repository", label: "Repository" },
  { value: "commands", label: "Commands" },
];

const ACCESS_MODES: readonly TabOption[] = [
  { value: "readonly", label: "Read-only" },
  { value: "mutable", label: "Writable" },
];

interface TextFieldProps {
  title: string;
  name: string;
  value: string;
  placeholder?: string;
  area?: boolean;
  rows?: number;
  onChange: (value: string) => void;
}

function TextField({ title, name, value, placeholder, area, rows = 3, onChange }: TextFieldProps): React.JSX.Element {
  return (
    <label className="field">
      <span>{title}</span>
      {area ? (
        <textarea
          aria-label={title}
          name={name}
          rows={rows}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      ) : (
        <input
          aria-label={title}
          name={name}
          maxLength={240}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      )}
    </label>
  );
}

function RepoFields({ existing }: { existing: GitResource | undefined }): React.JSX.Element {
  const [tab, setTab] = React.useState<RepoTab>("repository");
  const [recipeId, setRecipeId] = React.useState<string>("");
  const [name, setName] = React.useState(existing?.name ?? "");
  const [url, setUrl] = React.useState(existing?.url ?? "");
  const [branch, setBranch] = React.useState(existing?.branch ?? "main");
  const [mount, setMount] = React.useState(existing?.mount ?? "");
  const [mode, setMode] = React.useState<AccessMode>(existing?.mode ?? "mutable");
  const [setup, setSetup] = React.useState(existing?.harness?.setup ?? "");
  const [lint, setLint] = React.useState(existing?.harness?.lint ?? "");
  const [testCmd, setTestCmd] = React.useState(existing?.harness?.test ?? "");
  const [conventions, setConventions] = React.useState(existing?.harness?.conventions ?? "");
  const [mcpTool, setMcpTool] = React.useState(existing?.harness?.mcpTool ?? true);

  function applyRecipe(recipe: StarterRecipe): void {
    setRecipeId(recipe.id);
    if (!name.trim()) setName(recipe.name);
    setBranch(recipe.branch);
    setMode(recipe.mode);
    setSetup(recipe.setup);
    setLint(recipe.lint);
    setTestCmd(recipe.test);
    setConventions(recipe.conventions);
    setMcpTool(true);
  }

  return (
    <div className="repo-form">
      <SegmentedTabs
        label="Repository settings"
        className="repo-tabs"
        value={tab}
        onChange={(next) => setTab(next === "commands" ? "commands" : "repository")}
        options={FORM_TABS}
      />

      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="mcpTool" value={mcpTool ? "1" : ""} />

      {tab === "repository" ? (
        <div className="repo-panel">
          {!existing && (
            <div className="repo-presets" role="group" aria-label="Starter recipes">
              <span className="repo-presets-label">Starter recipes</span>
              <div className="repo-preset-chips">
                {STARTER_RECIPES.map((recipe) => (
                  <button
                    key={recipe.id}
                    type="button"
                    className="repo-preset-chip"
                    aria-pressed={recipeId === recipe.id}
                    onClick={() => applyRecipe(recipe)}
                  >
                    {recipe.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <TextField
            title="Repo name"
            name="name"
            value={name}
            placeholder="e.g. App codebase"
            onChange={setName}
          />
          <TextField
            title="Git URL"
            name="url"
            value={url}
            placeholder="https://github.com/org/repo.git"
            onChange={setUrl}
          />
          <div className="repo-two-col">
            <TextField
              title="Branch"
              name="branch"
              value={branch}
              placeholder="main"
              onChange={setBranch}
            />
            <TextField
              title="Folder path"
              name="mount"
              value={mount}
              placeholder={"${workspace}/repos/" + slugifyRepoId(name || "repo")}
              onChange={setMount}
            />
          </div>

          <div className="repo-mode-field">
            <span className="repo-field-label">Access mode</span>
            <SegmentedTabs
              label="Access mode"
              className="repo-mode-tabs"
              value={mode}
              onChange={(next) => setMode(next === "readonly" ? "readonly" : "mutable")}
              options={ACCESS_MODES}
            />
            <p className="repo-note">Each agent gets its own working copy so edits do not collide.</p>
          </div>

          <input type="hidden" name="setup" value={setup} />
          <input type="hidden" name="lint" value={lint} />
          <input type="hidden" name="test" value={testCmd} />
          <input type="hidden" name="conventions" value={conventions} />
        </div>
      ) : (
        <div className="repo-panel">
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name="url" value={url} />
          <input type="hidden" name="branch" value={branch} />
          <input type="hidden" name="mount" value={mount} />

          <TextField
            title="Setup"
            name="setup"
            value={setup}
            placeholder="pnpm install"
            onChange={setSetup}
          />
          <div className="repo-two-col">
            <TextField
              title="Lint"
              name="lint"
              value={lint}
              placeholder="pnpm lint"
              onChange={setLint}
            />
            <TextField
              title="Test"
              name="test"
              value={testCmd}
              placeholder="pnpm test"
              onChange={setTestCmd}
            />
          </div>
          <TextField
            title="Rules"
            name="conventions"
            value={conventions}
            area
            rows={3}
            placeholder="Work on a feature branch, run tests before pushing, and open a PR."
            onChange={setConventions}
          />

          <label className="repo-switch-row">
            <span className="repo-switch-copy">
              <strong>Allow file search tool (MCP)</strong>
              <small>Let agents search and read files without raw git commands.</small>
            </span>
            <Switch.Root
              className="repo-switch"
              checked={mcpTool}
              onCheckedChange={setMcpTool}
              aria-label="Allow file search tool (MCP)"
            >
              <Switch.Thumb className="repo-switch-thumb" />
            </Switch.Root>
          </label>
        </div>
      )}
    </div>
  );
}

export function openRepoResourceForm(
  node: GraphNode,
  existing: GitResource | undefined,
  onSave: (resource: GitResource) => void,
  onRemove?: (() => void) | null,
): void {
  modal(
    existing ? "Edit repository" : "Attach repository to " + node.name,
    <RepoFields existing={existing} />,
    existing ? "Save changes" : "Attach repository",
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
        sharing: "per_agent",
        harness: {
          setup: get("setup") || undefined,
          lint: get("lint") || undefined,
          test: get("test") || undefined,
          conventions: get("conventions") || undefined,
          mcpTool: get("mcpTool") === "1",
        },
      });
      onSave(resource);
    },
    existing ? onRemove ?? null : null,
  );
}
