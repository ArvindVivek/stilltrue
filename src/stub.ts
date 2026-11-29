// WP-00 stub helper. Each work package replaces the bodies of its own stubs; once the last stub is
// gone, Main deletes this file. Passing the arguments keeps strict "unused parameter" checks quiet.
export function notImplemented(wp: string, ..._args: unknown[]): never {
  throw new Error(`${wp}: not implemented yet`);
}
