// Preserve the existing ESTree policy and the Next and React checks without native equivalents.
import { lumoRules } from "../packages/config/eslint/lumo.mjs";
import react from "eslint-plugin-react";
import hooks from "eslint-plugin-react-hooks";
import next from "@next/eslint-plugin-next";

const selectors = lumoRules["no-restricted-syntax"].filter((entry) => typeof entry !== "string");
// React exports compiler diagnostics dynamically, beyond the declared rule keys.
const hookRules = new Map(Object.entries(hooks.rules));
/** @param {string} name */
function hookRule(name) {
  const rule = hookRules.get(name);
  if (!rule) throw new Error(`Missing React compiler rule: ${name}`);
  return rule;
}
/** @type {{meta: {name: string}, rules: Record<string, {create: (context: never) => object, meta?: object}>}} */
const plugin = {
  meta: { name: "lumo" },
  rules: {
    policy: {
      meta: { schema: [] },
      /** @param {{report(issue: { node: unknown, message: string }): void}} context */
      create(context) {
        return Object.fromEntries(selectors.map(({ selector, message }) => [
          selector,
          /** @param {unknown} node */ (node) => context.report({ node, message }),
        ]));
      },
    },
    "no-deprecated": react.rules["no-deprecated"],
    config: hookRule("config"),
    gating: hookRule("gating"),
    "no-location-assign-relative-destination": next.rules["no-location-assign-relative-destination"],
  },
};

export default plugin;
