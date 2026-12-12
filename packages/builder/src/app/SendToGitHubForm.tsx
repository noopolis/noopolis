// Static client-side "Send to GitHub" form: creates a GitHub repository directly from the browser
// using a user-provided fine-grained personal access token (never persisted).
import * as React from "react";
import { slugifyRepoId, type Society } from "@noopolis/model";
import { designFiles, loadExportTools, sendProjectToGitHub } from "../simulation/export/index.ts";
import { Choice, Field } from "@noopolis/ui/react";
import { modal } from "../workbench/shared/index.ts";

function GitHubFormBody({ project }: { project: Society }): React.JSX.Element {
  return (
    <>
      <p className="setting-note">
        Creates a new GitHub repository directly from your browser and pushes your Spawnfile, Simfile, README, and
        attached repository harnesses. Your token is used once in memory and never saved.
      </p>
      <Field title="Repository name" name="repoName" value={slugifyRepoId(project.id || project.name)} required />
      <Field title="Description" name="description" value={project.description || "Exported from Noopolis"} />
      <Choice name="private" defaultChecked>Private repository</Choice>
      <label className="field">
        <span>GitHub personal access token</span>
        <input
          name="token"
          type="password"
          required
          autoComplete="off"
          placeholder="github_pat_..."
        />
      </label>
      <p className="field-hint">
        Needs <strong>Administration (Read &amp; write)</strong> and <strong>Contents (Read &amp; write)</strong>.{" "}
        <a
          className="library-example"
          href="https://github.com/settings/personal-access-tokens/new"
          target="_blank"
          rel="noopener noreferrer"
        >
          Create a fine-grained token on GitHub
        </a>
      </p>
    </>
  );
}

export function openSendToGitHub(project: Society, toast: (message: string) => void): void {
  modal(
    "Send to GitHub",
    <GitHubFormBody project={project} />,
    "Create & push repository",
    async (form) => {
      const repoName = String(form.get("repoName") || "").trim();
      const description = String(form.get("description") || "").trim();
      const token = String(form.get("token") || "").trim();
      const isPrivate = form.has("private");
      await loadExportTools(project);
      const files = designFiles(project);
      const result = await sendProjectToGitHub({ token, repoName, description, isPrivate, files });
      toast(`Created ${result.fullName} (${result.filesCount} files).`);
      window.open(result.url, "_blank", "noopener,noreferrer");
    },
  );
}
