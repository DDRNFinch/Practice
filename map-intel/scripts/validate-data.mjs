#!/usr/bin/env node
// Validates the dataset in map-intel/data. Usage: node map-intel/scripts/validate-data.mjs [--strict]
// --strict also fails on warnings. Exit code 1 on errors.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { access } from 'node:fs/promises';
import { validateDataset, provOf } from '../js/validate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = async (p) => JSON.parse(await readFile(join(root, p), 'utf8'));

const manifest = await read('manifest.json');
const ds = {};
for (const [k, p] of Object.entries(manifest.files)) ds[k] = await read(p);
ds.maps = await Promise.all(manifest.maps.map(read));
ds.manifest = manifest;

const { errors, warnings } = validateDataset(ds);

// Evidence must be independently checkable: a repo-relative media path must exist in the repo.
const appRoot = join(root, '..');
for (const m of ds.maps) for (const k of ['positions', 'routes', 'lineups']) for (const e of m[k] || []) {
  const ev = provOf(e, m).evidence;
  if (provOf(e, m).status === 'verified' && ev?.media && !/^https?:/i.test(ev.media)) {
    try { await access(join(appRoot, ev.media)); } catch { errors.push(`map:${m.id}.${k} ${e.id}: evidence file '${ev.media}' not found in repo`); }
  }
}
const strict = process.argv.includes('--strict');
for (const e of errors) console.log(`ERROR   ${e}`);
if (strict || process.argv.includes('--verbose')) for (const w of warnings) console.log(`warning ${w}`);

const n = (k) => ds.maps.reduce((s, m) => s + (m[k] || []).length, 0);
console.log(`\nData ${manifest.dataVersion}: ${ds.maps.length} detailed maps, ${ds.catalogue.maps.length} catalogued, ${n('callouts')} callouts, ${n('positions')} positions, ${n('routes')} routes, ${n('lineups')} lineups, ${ds.counters.length} counters.`);
console.log(`${errors.length} error(s), ${warnings.length} warning(s)${strict ? '' : ' (use --verbose to list warnings)'}.`);
process.exit(errors.length || (strict && warnings.length) ? 1 : 0);
