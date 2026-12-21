import { configDefaults, defineProject } from "vitest/config";
import { performanceTests, project, serialTests } from "../../vitest.shared.ts";

export default defineProject(project({
  test: {
    name: "builder",
    include: ["src/**/*.test.{js,ts}", "scripts/**/*.test.{js,ts}", "styles/**/*.test.ts"],
    exclude: [...configDefaults.exclude, ...serialTests, ...performanceTests],
  },
}));
