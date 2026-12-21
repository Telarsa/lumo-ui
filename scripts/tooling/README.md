# Development tool compatibility

Every application and library uses the workspace TypeScript 7 compiler.
Only this private tooling directory installs TypeScript 6.0.3. The source
grader needs the synchronous classic compiler API. The ESLint parsers
require TypeScript below 6.1.0. Neither is a consumer runtime dependency.

Use the root compiler for type checks. Remove the compatibility package
when the grader has migrated and both lint configurations accept TypeScript 7.
