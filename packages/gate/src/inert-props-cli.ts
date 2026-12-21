#!/usr/bin/env node
/**
 * `lumo-inert-props <dir> [dir…]` — the source half of the gate. A separate
 * binary from `cli.ts` because it grades sources, not built HTML. The test suite exercises it against inherited props.
 * Run explicitly to check component source directories.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import * as ts from "typescript/ast";
import { API, TypeFormatFlags } from "typescript/sync";
import {
  formatPropViolations,
  formatRootViolations,
  gradeRootContract,
  gradeSource,
  type PropViolation,
  type RootViolation,
} from "./inert-props.ts";

const roots = process.argv.slice(2);
if (roots.length === 0) {
  console.error("usage: lumo-inert-props <component-src-dir> [more dirs…]");
  process.exit(2);
}

/** Component files only: a `.ts` module declares no components, so every prop in it is unreferenced by construction. */
async function sources(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await sources(path)));
    else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test.")) out.push(path);
  }
  return out;
}

const files: string[] = [];
for (const root of roots) files.push(...(await sources(root)));

// The same refusal `cli.ts` makes: a gate that grades nothing must not print "clean".
if (files.length === 0) {
  console.error(`  lumo-inert-props found no component sources under ${roots.join(", ")}.`);
  console.error("  Refusing to report success on nothing.");
  process.exit(2);
}

// TWO RULES, ONE PASS: `gradeSource` grades the props a file DECLARES,
// `gradeRootContract` the DOM surface it INHERITS. Reported separately, exit together.
const violations: PropViolation[] = [];
const roots_: RootViolation[] = [];

const configPath = join(process.cwd(), "tsconfig.base.json");
using api = new API();
const config = api.parseConfigFile(configPath);
if (config.errors.length) throw new Error(JSON.stringify(config.errors));
using program = api.createProgram(files.map((file) => resolve(file)), config.options);
const checker = program.getProject().checker;
const GRADED_CORE_OWNERS = new Set([
  "Validation",
  "InputBase",
  "ValueBase",
  "HelpTextProps",
  "KeyboardEvents",
  "FocusEvents",
  "FocusWithinEvents",
  "HoverEvents",
  "PressEvents",
  "FocusableProps",
  "FocusableDOMProps",
  "AriaValidationProps",
  "SlotProps",
  "ToggleFieldPropsBase",
  "OverlayTriggerProps",
  "DialogPropsBase",
  "ModalOverlayPropsBase",
  "PositionProps",
  "CollectionStateBase",
  "MultipleSelection",
  "Expandable",
  "ButtonAriaProps",
  "ButtonPropsBase",
  // Link attributes inherited by non-anchor components (`<Tab hrefLang>` on a `<button>`).
  "LinkDOMProps",
]);

const resolvedInheritedProps = (source: ts.SourceFile) => {
  const inherited: Array<{ iface: string; name: string; typeText: string; line: number }> = [];
  const isExported = (node: ts.Node) =>
    (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Export) !== 0;

  for (const statement of source.statements) {
    if (
      (!ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)) ||
      !isExported(statement) ||
      !statement.name.text.endsWith("Props")
    ) continue;

    const publicType = checker.getTypeAtLocation(statement.name);
    const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
    for (const property of checker.getPropertiesOfType(publicType)) {
      const declarations = property.declarations.map((handle) => handle.resolve());
      const comesFromCoreContract = declarations.some((declaration) =>
        declaration !== undefined && declaration.getSourceFile().fileName.replaceAll("\\", "/").endsWith("/packages/core/src/props.ts") &&
        declaration.parent !== undefined &&
        (ts.isInterfaceDeclaration(declaration.parent) || ts.isTypeAliasDeclaration(declaration.parent)) &&
        GRADED_CORE_OWNERS.has(declaration.parent.name.text),
      );
      if (!comesFromCoreContract) continue;
      inherited.push({
        iface: statement.name.text,
        name: property.name,
        typeText: checker.typeToString(
          checker.getTypeOfSymbolAtLocation(property, statement),
          statement,
          TypeFormatFlags.NoTruncation,
        ),
        line,
      });
    }
  }
  return inherited;
};

for (const file of files) {
  const path = relative(process.cwd(), file);
  const text = await readFile(file, "utf8");
  const source = program.getSourceFile(resolve(file));
  if (!source) throw new Error(`Missing component source in TypeScript program: ${path}`);
  violations.push(...gradeSource(path, text, resolvedInheritedProps(source)));
  roots_.push(...gradeRootContract(path, text));
}

console.log(formatPropViolations(violations));
console.log(formatRootViolations(roots_));
const total = violations.length + roots_.length;
console.log(
  `  ${String(files.length)} component file(s) graded, ${String(violations.length)} inert-prop ` +
    `violation(s), ${String(roots_.length)} root-contract violation(s)`,
);
process.exitCode = total ? 1 : 0;
