// The only file that imports the seeder's optional modules (v0.2.9, contract C15). sync-kit drops
// every line that ends in a "kit-module:" marker naming a module the app's kit.config.json
// excludes, together with that module's file, so the app never ships code it does not call.
// Keep one import or one entry per line, each with its marker. src/kit-modules.test.ts checks it.
import * as confluence from './confluence'; // kit-module: seed/confluence
import * as jira from './jira'; // kit-module: seed/jira
import type { SeedModules } from './modules';

export const modules: SeedModules = {
  confluence, // kit-module: seed/confluence
  jira, // kit-module: seed/jira
};
