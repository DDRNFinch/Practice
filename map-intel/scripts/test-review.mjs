#!/usr/bin/env node
// Engineering-review tests: versioning, stale annotations, calibration, import/export,
// verification evidence and URL safety. Runs the real store against the shipped data files.
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from '../js/store.js';
import { validateDataset, verificationProblems, isSafeUrl } from '../js/validate.js';
import { similarity, apply, rmsResidual } from '../js/geometry.js';
import { clone } from '../js/merge.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = async (p) => JSON.parse(await readFile(join(root, p), 'utf8'));
const manifest = await read('manifest.json');
const pristine = {};
for (const [k, p] of Object.entries(manifest.files)) pristine[k] = await read(p);
pristine.maps = await Promise.all(manifest.maps.map(read));

const FR = 'firing-range';
const goodEvidence = { media: 'https://example.org/clip.mp4', verifiedOn: '2026-12-01', verifiedBy: 'tester', season: 'S11', gameVersion: '1.0.52' };
const verifiedProv = (ev = goodEvidence, source = 'src-ingame') => ({ source, date: '2026-12-01', confidence: 'high', status: 'verified', evidence: ev });
const fr = () => S.map(FR);
const lineup = (id = 'l-fr-tower-smoke') => fr().lineups.find((l) => l.id === id);

beforeEach(() => {
  S.store.manifest = clone(manifest);
  S.store.base = clone(pristine);
  S.store.overlay = {};
  S.rebuild();
});

// ---------- shipped data honesty ----------
test('shipped data has no integrity errors and nothing is shown as verified', () => {
  assert.deepEqual(S.store.validation.errors, []);
  for (const m of S.maps()) for (const k of ['positions', 'routes', 'lineups']) for (const e of m[k]) {
    assert.notEqual(S.prov(e, m).status, 'verified', `${m.id}/${e.id}`);
  }
  for (const m of S.maps()) assert.equal(S.seasonStatus(m).ok, false);
});

test('no route publishes a length or travel time without a measurement record', () => {
  for (const m of S.maps()) for (const r of m.routes) assert.equal(r.measured, null, `${m.id}/${r.id}`);
});

// ---------- data versioning & stale annotations ----------
test('bumping a map version makes every annotation stale, hidden by default, warned by validator', () => {
  S.store.base.maps[0].version = 'fr-v2';
  S.rebuild();
  assert.ok(fr().positions.every((p) => S.isStale(p, fr())));
  assert.equal(S.all('positions').filter((p) => p._map.id === FR).length, 0);
  assert.equal(S.all('positions', { includeStale: true }).filter((p) => p._map.id === FR).length, fr().positions.length);
  const staleWarnings = S.store.validation.warnings.filter((w) => w.includes('stale') && w.includes(FR));
  assert.equal(staleWarnings.length, fr().positions.length + fr().routes.length + fr().lineups.length);
});

test('annotations re-tagged to the new map version are no longer stale', () => {
  S.store.base.maps[0].version = 'fr-v2';
  S.store.base.maps[0].positions[0].mapVersion = 'fr-v2';
  S.rebuild();
  assert.equal(S.isStale(fr().positions[0], fr()), false);
  assert.equal(S.isStale(fr().positions[1], fr()), true);
});

test('local edits are pinned to the map version they were made on', () => {
  S.editEntry(FR, 'callouts', 'c-tower', { pos: [1, 1] });
  assert.deepEqual(fr().callouts.find((c) => c.id === 'c-tower').pos, [1, 1]);
  assert.equal(S.store.overlay.maps[FR]._baseVersion, 'fr-schematic-1');
  S.store.base.maps[0].version = 'fr-v2';
  S.rebuild();
  assert.deepEqual(fr().callouts.find((c) => c.id === 'c-tower').pos, [500, 200], 'old-version edit must not move new-version geometry');
  assert.deepEqual(S.store.orphaned, [{ id: FR, editedFor: 'fr-schematic-1', current: 'fr-v2' }]);
  assert.ok(S.store.validation.warnings.some((w) => w.includes('edits not applied')));
});

test('a season check for a different season than the current one is reported stale', () => {
  S.store.base.maps[0].seasonVerification = { status: 'verified', season: 'S10', gameVersion: '1.0.50', date: '2026-10-01', by: 'x', source: 'src-ingame' };
  S.store.manifest.currentSeason = 'S11';
  S.rebuild();
  assert.equal(S.seasonStatus(fr()).stale, true);
  assert.ok(S.store.validation.warnings.some((w) => w.includes("current season is 'S11'")));
});

test('a verified season check must record season, game version, date, checker and source', () => {
  S.store.base.maps[0].seasonVerification = { status: 'verified', season: 'S11', date: '2026-12-01', by: 'x', source: 'src-ingame' };
  S.rebuild();
  assert.ok(S.store.validation.errors.some((e) => e.includes("must record 'gameVersion'")));
});

// ---------- invalid verification evidence ----------
test('each missing evidence field rejects a verified claim', () => {
  for (const k of ['media', 'verifiedOn', 'verifiedBy', 'season', 'gameVersion']) {
    const ev = { ...goodEvidence }; delete ev[k];
    assert.ok(verificationProblems(verifiedProv(ev), S.store.ds.sources).some((p) => p.includes(k)), k);
  }
});

test('seed source, unsafe media and malformed dates are rejected as evidence', () => {
  const srcs = S.store.ds.sources;
  assert.ok(verificationProblems(verifiedProv(goodEvidence, 'src-seed'), srcs).includes('seed source cannot verify'));
  assert.ok(verificationProblems(verifiedProv({ ...goodEvidence, media: 'javascript:alert(1)' }), srcs).some((p) => p.includes('media')));
  assert.ok(verificationProblems(verifiedProv({ ...goodEvidence, verifiedOn: '1 Dec 2026' }), srcs).some((p) => p.includes('YYYY-MM-DD')));
});

test('a verified claim in shipped data with bad evidence is a validation error and displays as unverified', () => {
  S.store.base.maps[0].lineups[0].prov = verifiedProv({ media: 'x' });
  S.rebuild();
  assert.ok(S.store.validation.errors.some((e) => e.includes('invalid evidence')));
  const p = S.prov(lineup(), fr());
  assert.equal(p.status, 'unverified');
  assert.equal(p.downgraded, true);
});

test('a well-evidenced verified claim in reviewed repo data displays as verified', () => {
  S.store.base.maps[0].lineups[0].prov = verifiedProv();
  S.rebuild();
  assert.deepEqual(S.store.validation.errors, []);
  assert.equal(S.prov(lineup(), fr()).status, 'verified');
});

test('a verified claim that exists only in the local overlay stays unverified (pending review)', () => {
  S.editEntry(FR, 'lineups', 'l-fr-tower-smoke', { prov: verifiedProv() });
  const p = S.prov(lineup(), fr());
  assert.equal(p.status, 'unverified');
  assert.equal(p.localClaim, true);
});

test('importing a pack that self-declares verification with fake evidence is rejected', () => {
  const res = S.importPack({ maps: { [FR]: { lineups: [{ id: 'l-fr-tower-smoke', prov: verifiedProv({ media: 'x', verifiedOn: '2026-12-01' }) }] } } });
  assert.equal(res.ok, false);
  assert.deepEqual(S.store.overlay, {});
});

// ---------- import / export ----------
test('export -> import round trip reproduces the map exactly', () => {
  const exported = JSON.parse(JSON.stringify(fr()));
  const before = JSON.stringify(fr());
  const res = S.importPack(exported);
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify(fr()), before);
});

test('a partial pack merges by id and records the base version it targets', () => {
  const res = S.importPack({ maps: { [FR]: { callouts: [{ id: 'c-tower', pos: [505, 198] }] } } });
  assert.equal(res.ok, true);
  assert.deepEqual(fr().callouts.find((c) => c.id === 'c-tower').pos, [505, 198]);
  assert.equal(fr().callouts.length, pristine.maps[0].callouts.length);
  assert.equal(S.store.overlay.maps[FR]._baseVersion, 'fr-schematic-1');
});

test('invalid packs are rejected and leave the overlay untouched', () => {
  const bad = [
    { maps: { [FR]: { routes: [{ id: 'r-fr-fast-a', modes: ['ffa'] }] } } },
    { maps: { [FR]: { callouts: [{ id: 'c-tower', pos: [5000, 1] }] } } },
    { sources: [{ id: 'evil', title: 'x', type: 'community', reliability: 'low', url: 'javascript:alert(1)' }] },
    { maps: { [FR]: { liveEnemy: [] } } },
  ];
  for (const pack of bad) {
    const res = S.importPack(pack);
    assert.equal(res.ok, false, JSON.stringify(pack));
  }
  assert.deepEqual(S.store.overlay, {});
  assert.throws(() => S.importPack([1, 2]));
});

test('_delete removes an unreferenced entry but cannot break playbook references', () => {
  const ref = S.importPack({ maps: { [FR]: { lineups: [{ id: 'l-fr-escape-smoke', _delete: true }] } } });
  assert.equal(ref.ok, false, 'lineup is linked from an S&D play');
  assert.ok(ref.errors.some((e) => e.includes("unknown lineups reference 'l-fr-escape-smoke'")));
  assert.equal(S.importPack({ maps: { [FR]: { lineups: [{ id: 'l-fr-hp-cage-frag', _delete: true }] } } }).ok, true);
  assert.equal(fr().lineups.find((l) => l.id === 'l-fr-hp-cage-frag'), undefined);
});

// ---------- calibration ----------
const refs = () => [fr().callouts.find((c) => c.id === 'c-bunker').pos, fr().callouts.find((c) => c.id === 'c-range').pos];

test('two-point fit is exact on its own reference points (so it cannot detect its own error)', () => {
  const [q1, q2] = refs();
  const m = similarity([100, 100], [500, 120], q1, q2);
  assert.ok(rmsResidual(m, [{ img: [100, 100], map: q1 }, { img: [500, 120], map: q2 }]) < 1e-3);
});

test('rotation and uniform scale are recovered exactly (checked on an independent third point)', () => {
  // Screenshot rotated 90 degrees and scaled x0.5 relative to map coordinates.
  const toImg = ([x, y]) => [1000 - y * 0.5, x * 0.5];
  const [q1, q2] = refs(); const q3 = fr().callouts.find((c) => c.id === 'c-shed').pos;
  const m = similarity(toImg(q1), toImg(q2), q1, q2);
  assert.ok(rmsResidual(m, [{ img: toImg(q3), map: q3 }]) < 1e-6);
});

test('a mirrored screenshot cannot be calibrated: independent check point lands far off', () => {
  const toImg = ([x, y]) => [1000 - x, y]; // horizontal flip
  const [q1, q2] = refs(); const q3 = fr().callouts.find((c) => c.id === 'c-shed').pos;
  const m = similarity(toImg(q1), toImg(q2), q1, q2);
  assert.ok(rmsResidual(m, [{ img: toImg(q3), map: q3 }]) > 100);
});

test('non-uniform stretch (aspect change) leaves residual error a two-point fit cannot remove', () => {
  const toImg = ([x, y]) => [x * 1.0, y * 0.75];
  const [q1, q2] = refs(); const q3 = fr().callouts.find((c) => c.id === 'c-shed').pos;
  const m = similarity(toImg(q1), toImg(q2), q1, q2);
  assert.ok(rmsResidual(m, [{ img: toImg(q3), map: q3 }]) > 20);
});

test('crop and offset are recovered exactly (translation only)', () => {
  const toImg = ([x, y]) => [x - 120, y - 40];
  const [q1, q2] = refs(); const q3 = fr().callouts.find((c) => c.id === 'c-shed').pos;
  const m = similarity(toImg(q1), toImg(q2), q1, q2);
  assert.ok(rmsResidual(m, [{ img: toImg(q3), map: q3 }]) < 1e-6);
});

test('saving a calibration never changes any annotation status', () => {
  const before = S.maps().flatMap((m) => ['positions', 'routes', 'lineups'].flatMap((k) => m[k].map((e) => S.prov(e, m).status)));
  S.setMapField(FR, 'image', { type: 'raster', src: 'media/x.png', calibration: { method: 'two-point-similarity', imageSize: [10, 10], matrix: [1, 0, 0, 1, 0, 0], refs: [], date: '2026-12-02', mapVersion: 'fr-schematic-1' } });
  const after = S.maps().flatMap((m) => ['positions', 'routes', 'lineups'].flatMap((k) => m[k].map((e) => S.prov(e, m).status)));
  assert.deepEqual(after, before);
  assert.ok(S.store.validation.warnings.some((w) => w.includes('does not verify any annotation')));
});

test('calibrations must record method, date and reference points; old-version calibrations are flagged', () => {
  S.store.base.maps[0].image = { type: 'raster', src: 'media/x.png', calibration: { imageSize: [10, 10], matrix: [1, 0, 0, 1, 0, 0] } };
  S.rebuild();
  for (const k of ['method', 'date', 'refs']) assert.ok(S.store.validation.errors.some((e) => e.includes(`must record '${k}'`)), k);
  S.store.base.maps[0].image.calibration = { method: 'two-point-similarity', date: '2026-12-02', refs: [], imageSize: [10, 10], matrix: [1, 0, 0, 1, 0, 0], mapVersion: 'old' };
  S.rebuild();
  assert.ok(S.store.validation.warnings.some((w) => w.includes('stale calibration')));
});

// ---------- URL policy ----------
test('URL policy allows https and repo paths, rejects script and file schemes', () => {
  for (const ok of ['https://a.b/c.mp4', 'media/x.png', 'http://a.b', '', null]) assert.equal(isSafeUrl(ok), true, String(ok));
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'vbscript:x', 'file:///etc/passwd', 'data:text/html,<b>', '//evil.example/x', '../../secret', 'blob:x']) assert.equal(isSafeUrl(bad), false, bad);
  assert.equal(isSafeUrl('data:image/png;base64,AAAA', { allowData: true }), true);
  assert.equal(isSafeUrl('data:image/png;base64,AAAA'), false);
});

test('validator rejects unsafe URLs in lineup media and position images', () => {
  const ds = clone(pristine); ds.manifest = manifest;
  ds.maps[0].lineups[0].media = { type: 'video', url: 'javascript:alert(1)' };
  ds.maps[0].positions[0].image = 'javascript:alert(1)';
  const errs = validateDataset(ds).errors;
  assert.ok(errs.some((e) => e.includes('unsafe media URL')));
  assert.ok(errs.some((e) => e.includes('unsafe image URL')));
});
