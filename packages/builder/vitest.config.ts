import { configDefaults, defineProject } from "vitest/config";
import { project, timedTests } from "../../vitest.shared.ts";

export default defineProject(project({
  test: {
    name: "builder",
    include: ["src/**/*.test.{js,ts}", "scripts/**/*.test.{js,ts}"],
    exclude: [...configDefaults.exclude, ...timedTests],
  },
}));
