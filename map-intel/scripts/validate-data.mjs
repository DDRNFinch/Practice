#!/usr/bin/env node
// Validates the dataset in map-intel/data. Usage: node map-intel/scripts/validate-data.mjs [--strict]
// --strict also fails on warnings. Exit code 1 on errors.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDataset } from '../js/validate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = async (p) => JSON.parse(await readFile(join(root, p), 'utf8'));

const manifest = await read('manifest.json');
const ds = {};
for (const [k, p] of Object.entries(manifest.files)) ds[k] = await read(p);
ds.maps = await Promise.all(manifest.maps.map(read));

const { errors, warnings } = validateDataset(ds);
const strict = process.argv.includes('--strict');
for (const e of errors) console.log(`ERROR   ${e}`);
if (strict || process.argv.includes('--verbose')) for (const w of warnings) console.log(`warning ${w}`);

const n = (k) => ds.maps.reduce((s, m) => s + (m[k] || []).length, 0);
console.log(`\nData ${manifest.dataVersion}: ${ds.maps.length} detailed maps, ${ds.catalogue.maps.length} catalogued, ${n('callouts')} callouts, ${n('positions')} positions, ${n('routes')} routes, ${n('lineups')} lineups, ${ds.counters.length} counters.`);
console.log(`${errors.length} error(s), ${warnings.length} warning(s)${strict ? '' : ' (use --verbose to list warnings)'}.`);
process.exit(errors.length || (strict && warnings.length) ? 1 : 0);
