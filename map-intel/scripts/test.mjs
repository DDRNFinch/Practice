#!/usr/bin/env node
// Unit tests for pure modules. Usage: node map-intel/scripts/test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deepMerge, buildDataset, normalisePack } from '../js/merge.js';
import { validateDataset, isVerifiedClaimValid } from '../js/validate.js';
import { similarity, apply } from '../js/geometry.js';

const sources = [{ id: 'src-seed', type: 'seed' }, { id: 'src-ingame', type: 'in-game' }];

test('mergeById replaces, adds and deletes by id', () => {
  const out = deepMerge({ a: [{ id: 'x', v: 1, keep: true }, { id: 'y', v: 2 }] }, { a: [{ id: 'x', v: 9 }, { id: 'y', _delete: true }, { id: 'z', v: 3 }] });
  assert.deepEqual(out.a, [{ id: 'x', v: 9, keep: true }, { id: 'z', v: 3 }]);
});

test('empty overlay arrays do not wipe base data', () => {
  assert.deepEqual(deepMerge({ a: [{ id: 'x' }] }, { a: [] }).a, [{ id: 'x' }]);
});

test('buildDataset layers overlay maps by id and adds new maps', () => {
  const ds = buildDataset({ maps: [{ id: 'm', name: 'M', callouts: [{ id: 'c', pos: [1, 1] }] }], counters: [] }, { maps: { m: { callouts: [{ id: 'c', pos: [5, 5] }] }, n: { id: 'n', name: 'N' } } });
  assert.deepEqual(ds.maps[0].callouts[0].pos, [5, 5]);
  assert.equal(ds.maps[1].id, 'n');
});

test('normalisePack wraps a bare map file', () => {
  assert.deepEqual(Object.keys(normalisePack({ id: 'm', version: '1', layout: {} }).maps), ['m']);
});

test('verified claims require evidence and a non-seed source', () => {
  assert.equal(isVerifiedClaimValid({ status: 'verified', source: 'src-seed' }, sources, { media: { url: 'x' }, verifiedOn: '2026-01-01' }), false);
  assert.equal(isVerifiedClaimValid({ status: 'verified', source: 'src-ingame' }, sources, {}), false);
  // Media + date alone is no longer enough: season, game version and verifier are required too.
  assert.equal(isVerifiedClaimValid({ status: 'verified', source: 'src-ingame', evidence: { media: 'v.mp4', verifiedOn: '2026-01-01' } }, sources), false);
  assert.equal(isVerifiedClaimValid({ status: 'verified', source: 'src-ingame', evidence: { media: 'media/v.mp4', verifiedOn: '2026-01-01', verifiedBy: 'a', season: 'S1', gameVersion: '1.0' } }, sources), true);
  assert.equal(isVerifiedClaimValid({ status: 'unverified', source: 'src-seed' }, sources, {}), true);
});

function tinyDs(extra = {}) {
  return {
    modes: [{ id: 'snd' }], equipment: [{ id: 'frag' }], sources: [{ id: 'src-seed', type: 'seed' }], playstyles: [{ id: 'assassin' }], counters: [], coachRules: [], catalogue: { maps: [] },
    maps: [{ id: 'm', name: 'M', version: 'v2', defaultProv: { source: 'src-seed', date: '2026-12-02', confidence: 'low', status: 'unverified' }, modes: [{ id: 'snd' }], callouts: [], positions: [], routes: [], lineups: [], ...extra }],
  };
}

test('validator rejects modes not recorded for the map', () => {
  const ds = tinyDs({ routes: [{ id: 'r', mapVersion: 'v2', type: 'safe', side: 'attack', modes: ['hp'], path: [[1, 1], [2, 2]] }] });
  assert.ok(validateDataset(ds).errors.some((e) => e.includes("mode 'hp' is not recorded")));
});

test('validator flags annotations tied to an older map version', () => {
  const ds = tinyDs({ routes: [{ id: 'r', mapVersion: 'v1', type: 'safe', side: 'attack', modes: ['snd'], path: [[1, 1], [2, 2]] }] });
  assert.ok(validateDataset(ds).warnings.some((w) => w.includes('stale')));
});

test('validator rejects live-gameplay fields', () => {
  const ds = tinyDs({ liveEnemy: true });
  assert.ok(validateDataset(ds).errors.some((e) => e.includes('security rule')));
});

test('validator requires measurement method/date for route lengths', () => {
  const ds = tinyDs({ routes: [{ id: 'r', mapVersion: 'v2', type: 'safe', side: 'attack', modes: ['snd'], path: [[1, 1]], measured: { length_m: 40 } }] });
  assert.ok(validateDataset(ds).errors.some((e) => e.includes('measured')));
});

test('calibration maps both reference points exactly (with rotation and scale)', () => {
  const p1 = [100, 50]; const p2 = [300, 400]; const q1 = [235, 330]; const q2 = [750, 335];
  const m = similarity(p1, p2, q1, q2);
  for (const [p, q] of [[p1, q1], [p2, q2]]) apply(m, p).forEach((v, i) => assert.ok(Math.abs(v - q[i]) < 1e-3));
});
