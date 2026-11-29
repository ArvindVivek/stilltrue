#!/usr/bin/env node
// Rewrites only `app.id` in manifest.yml for the listed app or the judge copy (design 2.9: both are
// built from the same commit). IDs come from app-ids.json at the repo root, written by the owner after
// `forge register` (build-plan U4):  { "listed": "ari:cloud:ecosystem::app/...", "judge": "...", "stripMcpForListed": true }
// With "stripMcpForListed" (spike S5 / Q13), the listed copy drops the `rovo:mcp` module block.
// Usage: node scripts/set-app-id.mjs listed|judge [--manifest <path>] [--ids <path>]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function setAppId(manifest, id) {
  if (!/^ari:cloud:ecosystem::app\/[0-9a-f-]{36}$/.test(id)) throw new Error(`Not an app ID: ${id}`);
  const re = /^(\s*id:\s*)ari:cloud:ecosystem::app\/[^\s#]+/m;
  if (!re.test(manifest)) throw new Error('manifest.yml has no app.id line');
  return manifest.replace(re, `$1${id}`);
}

/** Removes the `rovo:mcp:` block under modules (two-space indented key through the next key at that depth). */
export function stripMcp(manifest) {
  const lines = manifest.split('\n');
  const start = lines.findIndex((l) => /^ {2}rovo:mcp:/.test(l));
  if (start < 0) return manifest;
  let end = start + 1;
  while (end < lines.length && (/^ {4,}/.test(lines[end]) || lines[end].trim() === '')) end++;
  return [...lines.slice(0, start), ...lines.slice(end)].join('\n');
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const which = process.argv[2];
  if (which !== 'listed' && which !== 'judge') {
    console.error('Usage: node scripts/set-app-id.mjs listed|judge');
    process.exit(2);
  }
  const manifestPath = resolve(arg('--manifest') ?? resolve(root, 'manifest.yml'));
  const idsPath = resolve(arg('--ids') ?? resolve(root, 'app-ids.json'));
  const ids = JSON.parse(readFileSync(idsPath, 'utf8'));
  let out = setAppId(readFileSync(manifestPath, 'utf8'), ids[which]);
  if (which === 'listed' && ids.stripMcpForListed) out = stripMcp(out);
  writeFileSync(manifestPath, out);
  console.log(`manifest.yml app.id set for ${which}${which === 'listed' && ids.stripMcpForListed ? ' (rovo:mcp removed)' : ''}`);
}
