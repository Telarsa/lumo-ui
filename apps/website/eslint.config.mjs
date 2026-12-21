import { defineConfig, globalIgnores } from "eslint/config";
import { nextVitals, nextTypescript } from "../../scripts/tooling/next.mjs";
import lumo from "lumo-ui/config/eslint";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  ...lumo,
  globalIgnores([".next/**", "out/**", "next-env.d.ts", "docs/verification/**"]),
]);
