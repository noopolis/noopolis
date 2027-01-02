// The editor's bundle checks (TOOLS_DESIGN.md section 6): one space bundle per place, every `needs` met, every
// bundle known and fit for where it is attached. Actions only come from bundles by construction: `use` reads them
// from the resolved setup and nowhere else.
import type { AttachedBundle } from "./bundle-schema.ts";
import { bundleParams, readJob } from "./place-setup.ts";
import { bundleById } from "./starter-bundles.ts";

export interface BundleProblem { bundle?: string; message: string }

/** What is wrong with a place's or an item's bundles; empty when nothing is. */
export function checkBundles(attached: readonly AttachedBundle[], on: "place" | "item"): BundleProblem[] {
  const problems: BundleProblem[] = [];
  const ids = attached.map((entry) => entry.bundle);
  for (const id of ids) {
    const bundle = bundleById(id);
    if (!bundle) { problems.push({ bundle: id, message: "No bundle " + id + " in the library." }); continue; }
    if (!bundle.on.includes(on)) problems.push({ bundle: id, message: bundle.name + " does not go on " + (on === "place" ? "a place" : "an item") + "." });
    for (const need of bundle.needs ?? []) {
      if (!ids.includes(need)) problems.push({ bundle: id, message: bundle.name + " needs " + (bundleById(need)?.name ?? need) + " on the same place." });
    }
  }
  for (const entry of attached) {
    const bundle = bundleById(entry.bundle), jobs = bundle?.work && bundleParams(bundle, entry)[bundle.work.jobs.slice(1, -1)];
    for (const job of Array.isArray(jobs) ? jobs : []) if (typeof job === "string" && job.trim() && !readJob(job)) {
      problems.push({ bundle: entry.bundle, message: bundle?.name + " cannot read the job “" + job.trim() + "”. Write: pack a kit: mask 2, soap 1 = kit 1, room for 3, 2m." });
    }
  }
  for (const [i, id] of ids.entries()) if (ids.indexOf(id) !== i) problems.push({ bundle: id, message: (bundleById(id)?.name ?? id) + " is attached twice." });
  if (on === "place" && attached.length) {
    const spaces = ids.filter((id) => bundleById(id)?.space);
    if (spaces.length === 0) problems.push({ message: "Add one space bundle: open space, a room with rules or a vehicle." });
    if (spaces.length > 1) problems.push({ message: "A place has exactly one space bundle; this one has " + spaces.map((id) => bundleById(id)?.name ?? id).join(" and ") + "." });
  }
  return problems;
}
