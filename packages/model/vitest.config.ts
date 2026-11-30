import { defineProject } from "vitest/config";
import { project } from "../../vitest.shared.ts";

export default defineProject(project({
  test: { name: "model", include: ["src/**/*.test.ts", "scripts/**/*.test.ts"] },
}));
