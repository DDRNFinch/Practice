// Data management: versions, sources, validation, import/export, verification, image calibration, submissions.
import * as S from '../store.js';
import { esc, options, toast, download, $ } from '../ui.js';
import { LINEUP_CATEGORIES, isSafeUrl, verificationProblems } from '../validate.js';
import { similarity } from '../geometry.js';

export function render(el) {
  const ds = S.store.ds;
  const v = S.store.validation;
  const counts = statusCounts();
  el.innerHTML = `
    <section class="panel security">
      <h2>Security &amp; fair play</h2>
      <ul>
        <li>This module is a study tool used <b>away from active CODM gameplay</b>. It has no connection to the game client, servers, memory or network traffic.</li>
        <li>No live enemy tracking, radar manipulation, wallhacks, hidden information, automated inputs or anti-cheat circumvention. Data fields that imply live game data are rejected by the validator.</li>
        <li>Overlays show only static map knowledge available through normal play (layouts, callouts, common positions, practised lineups).</li>
      </ul>
    </section>
    <div class="twin">
      <section class="panel">
        <h2>Dataset</h2>
        <p>Version <b>${esc(S.store.manifest.dataVersion)}</b> · updated ${esc(S.store.manifest.updated)} · local overlay: ${Object.keys(S.store.overlay || {}).length ? '<span class="badge mid">active</span>' : '<span class="badge">none</span>'}</p>
        <p class="small muted">All tactical data loads from <code>data/*.json</code> at runtime. Update content by editing those files (no build step), or import a pack below to layer changes in this browser.</p>
        <h3>Map versions</h3>
        <table class="tbl"><tr><th>Map</th><th>Version</th><th>Season check</th><th>Image</th><th>Stale annotations</th></tr>
          ${ds.maps.map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.version)}<div class="tiny muted">${(m.versionHistory || []).map((h) => `${esc(h.version)} (${esc(h.date)})`).join(' &larr; ')}</div></td>
            <td>${m.seasonVerification?.status === 'verified' ? `<span class="badge ok">${esc(m.seasonVerification.season)} ${esc(m.seasonVerification.date)}</span>` : '<span class="badge warn">unverified</span>'}</td>
            <td>${m.image?.type === 'raster' ? 'calibrated' : 'schematic'}</td>
            <td>${['positions', 'routes', 'lineups'].reduce((n, k) => n + (m[k] || []).filter((e) => S.isStale(e, m)).length, 0)}</td></tr>`).join('')}</table>
        <h3>Changelog</h3><ul class="small">${(S.store.manifest.changelog || []).map((c) => `<li><b>${esc(c.version)}</b> ${esc(c.date)} - ${esc(c.notes)}</li>`).join('')}</ul>
        <h3>Season check</h3>
        <form id="dt-season" class="form inline">
          <select name="map" aria-label="Map">${options(ds.maps.map((m) => [m.id, m.name]))}</select>
          <input name="season" aria-label="Season" placeholder="Season (e.g. S11 2026)" required>
          <input name="gameVersion" aria-label="CODM Global game version" placeholder="Game version (e.g. 1.0.52)" required>
          <input name="by" aria-label="Checked by" placeholder="Checked by" required>
          <button>Record in-game season check</button>
        </form>
      </section>
      <section class="panel">
        <h2>Sources &amp; confidence</h2>
        <table class="tbl"><tr><th>Source</th><th>Type</th><th>Reliability</th><th>Entries</th></tr>
          ${ds.sources.map((s) => `<tr><td>${esc(s.title)}<div class="tiny muted">${esc(s.note || '')}</div></td><td>${esc(s.type)}</td><td>${esc(s.reliability)}</td><td>${counts.bySource[s.id] || 0}</td></tr>`).join('')}</table>
        <p class="small">Annotations by status: ${Object.entries(counts.byStatus).map(([k, n]) => `<span class="badge ${k === 'verified' ? 'ok' : 'warn'}">${esc(k)}: ${n}</span>`).join(' ')}</p>
        <h3>Validation</h3>
        ${v.errors.length ? `<div class="alert bad"><b>${v.errors.length} error(s)</b><ul class="small">${v.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '<div class="alert ok">No integrity errors.</div>'}
        <details><summary>${v.warnings.length} warning(s)</summary><ul class="small">${v.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>
      </section>
    </div>
    <div class="twin">
      <section class="panel">
        <h2>Import / export</h2>
        <p class="small muted">A pack is JSON with any of: <code>maps</code> (array or keyed by id; full or partial map objects), <code>counters</code>, <code>playstyles</code>, <code>coachRules</code>, <code>sources</code>, <code>catalogue</code>. Entries merge by <code>id</code>; <code>"_delete": true</code> removes one. A full map file can be imported directly. Packs are validated before they are accepted.</p>
        <label class="small">Import a pack file <input type="file" id="dt-file" accept="application/json,.json"></label>
        <textarea aria-label="Paste a JSON pack" id="dt-paste" rows="5" placeholder='{"maps": {"firing-range": {"callouts": [{"id": "c-tower", "pos": [505, 198]}]}}}'></textarea>
        <div class="row"><button id="dt-import" class="primary">Import pasted pack</button>
          <button id="dt-export-overlay">Export my overlay</button>
          <select id="dt-export-map" aria-label="Map to export">${options(ds.maps.map((m) => [m.id, m.name]))}</select><button id="dt-export-merged">Export merged map file</button>
          <button id="dt-reset" class="danger">Discard local overlay</button></div>
        <div id="dt-import-res"></div>
      </section>
      <section class="panel">
        <h2>Verify an entry</h2>
        <p class="small muted">Only mark an entry verified after testing it in-game. A demonstration (image/video URL or repo path) and date are required; otherwise the app keeps showing it as unverified.</p>
        <form id="dt-verify" class="form">
          <select name="ref" aria-label="Entry to verify">${allRefs()}</select>
          <input name="media" aria-label="Demonstration URL" placeholder="Demonstration URL (https://…) or media/… path" required>
          <select name="mtype" aria-label="Evidence type">${options([['video', 'Video'], ['image', 'Image']], 'video')}</select>
          <input name="date" type="date" aria-label="Verification date" required>
          <input name="by" aria-label="Verified by" placeholder="Verified by" required>
          <input name="season" aria-label="Season" placeholder="Season tested in (required)" required>
          <input name="gameVersion" aria-label="CODM Global game version" placeholder="CODM Global version tested on (required)" required>
          <p class="small muted">Verification made here is stored locally and shown as <b>pending review</b>. It only counts as verified once the exported data is committed through a reviewed pull request.</p>
          <button class="primary">Mark verified</button>
        </form>
      </section>
    </div>
    <div class="twin">
      <section class="panel">
        <h2>Calibrate a map image</h2>
        <p class="small muted">Two-point similarity fit (scale, rotation, offset). It cannot correct mirroring, non-uniform stretch, perspective or lens distortion, and with only two points it has no error check. It also aligns the image to the current <b>unverified</b> reference coordinates - it never verifies any annotation. Use an unrotated, uncropped full-map overhead capture.</p>
        <div class="form inline">
          <select id="cb-map" aria-label="Map to calibrate">${options(ds.maps.map((m) => [m.id, m.name]))}</select>
          <input type="file" id="cb-file" accept="image/*" aria-label="Image file"> <input id="cb-url" aria-label="Image path or URL" placeholder="…or image path/URL">
          <input id="cb-season" aria-label="Season of capture" placeholder="Season of capture"> <input id="cb-capture" aria-label="Capture type" placeholder="Capture type (e.g. full-map overview)"><button id="cb-load">Load</button>
        </div>
        <div class="form inline"><label>Ref 1 <select id="cb-r1"></select></label><label>Ref 2 <select id="cb-r2"></select></label>
          <span class="small" id="cb-status">Load an image to start.</span></div>
        <div id="cb-stage" class="cb-stage"></div>
        <div class="row"><button id="cb-save" class="primary" disabled>Save calibration</button><button id="cb-clear">Remove image (back to schematic)</button></div>
      </section>
      <section class="panel">
        <h2>Submit a lineup</h2>
        <p class="small muted">Submissions are stored in your local overlay as <b>unverified</b> (source: user submission) until verified with a demonstration. Set positions afterwards with Explorer edit mode.</p>
        <form id="dt-submit" class="form">
          <select name="map" aria-label="Map">${options(ds.maps.map((m) => [m.id, m.name]))}</select>
          <input name="name" placeholder="Lineup name" required>
          <select name="category" aria-label="Category">${options(LINEUP_CATEGORIES.map((c) => [c, c]))}</select>
          <select name="equipment" aria-label="Equipment">${options(ds.equipment.map((e) => [e.id, e.name]))}</select>
          <select name="side" aria-label="Side">${options([['attack', 'Attacking'], ['defend', 'Defending'], ['any', 'Either']])}</select>
          <input name="modes" placeholder="Modes (comma separated ids, e.g. snd,ctrl)" required>
          <input name="startDesc" placeholder="Starting position" required>
          <input name="orientation" placeholder="Player orientation" required>
          <input name="landmark" placeholder="Visual landmark" required>
          <input name="aim" placeholder="Aim reference" required>
          <input name="throw" placeholder="Throw type (standard, cooked 1 s, underhand…)" required>
          <select name="stance" aria-label="Stance">${options([['standing', 'Standing'], ['crouch', 'Crouch'], ['jump', 'Jump'], ['running', 'Running']])}</select>
          <input name="landDesc" placeholder="Intended landing position" required>
          <input name="effect" placeholder="Intended effect" required>
          <input name="timing" placeholder="Suitable round / timing" required>
          <input name="counter" placeholder="Defensive counter" required>
          <input name="media" placeholder="Demonstration URL (optional)">
          <button class="primary">Submit lineup</button>
        </form>
      </section>
    </div>`;

  wireImport(el);
  wireVerify(el);
  wireSubmit(el);
  wireSeason(el);
  wireCalibrate(el);
}

function statusCounts() {
  const bySource = {}; const byStatus = {};
  for (const m of S.maps()) for (const k of ['positions', 'routes', 'lineups']) for (const e of m[k] || []) {
    const p = S.prov(e, m);
    bySource[p.source] = (bySource[p.source] || 0) + 1;
    byStatus[p.status] = (byStatus[p.status] || 0) + 1;
  }
  return { bySource, byStatus };
}

function allRefs() {
  const out = [];
  for (const m of S.maps()) for (const k of ['lineups', 'positions', 'routes']) for (const e of m[k] || []) out.push([`${m.id}|${k}|${e.id}`, `${m.name} - ${k.slice(0, -1)}: ${e.name}`]);
  return options(out);
}

const parseJson = (txt) => { try { return JSON.parse(txt); } catch (e) { throw new Error(`Invalid JSON: ${e.message}`); } };

function wireImport(el) {
  const show = (res) => {
    $('#dt-import-res', el).innerHTML = res.ok
      ? `<div class="alert ok">Pack imported.${res.warnings.length ? ` ${res.warnings.length} warning(s) - see Validation.` : ''}</div>`
      : `<div class="alert bad"><b>Rejected:</b><ul class="small">${res.errors.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    if (res.ok) setTimeout(() => render(el), 600);
  };
  const doImport = (txt) => { try { show(S.importPack(parseJson(txt))); } catch (e) { show({ ok: false, errors: [e.message] }); } };
  $('#dt-import', el).addEventListener('click', () => doImport($('#dt-paste', el).value));
  $('#dt-file', el).addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) doImport(await f.text()); });
  $('#dt-export-overlay', el).addEventListener('click', () => download('map-intel-overlay.json', S.store.overlay));
  $('#dt-export-merged', el).addEventListener('click', () => { const id = $('#dt-export-map', el).value; download(`${id}.json`, S.map(id)); });
  $('#dt-reset', el).addEventListener('click', () => { if (confirm('Discard all local edits, imports and calibrations?')) { S.resetOverlay(); render(el); } });
}

function wireVerify(el) {
  $('#dt-verify', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const [mapId, kind, id] = fd.get('ref').split('|');
    const media = { type: fd.get('mtype'), url: String(fd.get('media')).trim() };
    const prov = { source: 'src-ingame', date: fd.get('date'), confidence: 'high', status: 'verified', evidence: { media: media.url, verifiedOn: fd.get('date'), verifiedBy: fd.get('by'), season: fd.get('season'), gameVersion: fd.get('gameVersion') } };
    const problems = verificationProblems(prov, S.store.ds.sources);
    if (problems.length) return toast(`Not recorded: ${problems.join('; ')}`);
    const patch = { prov };
    if (kind === 'lineups') { patch.media = media; patch.verifiedOn = fd.get('date'); }
    if (kind === 'positions') patch.image = media.type === 'image' ? media.url : null;
    if (!S.editEntry(mapId, kind, id, patch)) return toast('Browser storage refused the save - export your overlay now.');
    toast('Recorded as pending review. Export and commit it through a pull request to publish.');
    render(el);
  });
}

function wireSeason(el) {
  $('#dt-season', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const ok = S.setMapField(fd.get('map'), 'seasonVerification', { status: 'verified', season: fd.get('season'), gameVersion: fd.get('gameVersion'), date: new Date().toISOString().slice(0, 10), by: fd.get('by'), source: 'src-ingame' });
    toast(ok ? 'Season check recorded (pending review until committed)' : 'Browser storage refused the save - export your overlay now.');
    render(el);
  });
}

function wireSubmit(el) {
  $('#dt-submit', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const m = S.map(fd.get('map'));
    const modes = String(fd.get('modes')).split(',').map((s) => s.trim()).filter(Boolean);
    const bad = modes.filter((x) => !m.modes.find((y) => y.id === x));
    if (bad.length) return toast(`Not recorded on ${m.name}: ${bad.join(', ')}`);
    const entry = {
      id: `l-user-${Date.now().toString(36)}`, mapVersion: m.version, name: fd.get('name'), category: fd.get('category'), equipment: fd.get('equipment'),
      modes, side: fd.get('side'), start: { pos: [500, 500], desc: fd.get('startDesc') }, orientation: fd.get('orientation'), landmark: fd.get('landmark'),
      aim: fd.get('aim'), throw: fd.get('throw'), stance: fd.get('stance'), land: { pos: [520, 450], desc: fd.get('landDesc') }, effect: fd.get('effect'),
      timing: fd.get('timing'), counter: fd.get('counter'), media: fd.get('media') ? { type: 'video', url: fd.get('media') } : null, verifiedOn: null,
      prov: { source: 'src-user', date: new Date().toISOString().slice(0, 10), confidence: 'low', status: 'unverified' },
    };
    if (!S.addEntry(m.id, 'lineups', entry)) toast('Browser storage refused the save - export your overlay now.');
    toast('Lineup submitted. Opening explorer - use edit mode to place start and landing points.');
    location.hash = `#/explorer?map=${m.id}&focus=${entry.id}`;
  });
}

function wireCalibrate(el) {
  const st = { src: null, size: null, p: [null, null], active: 0 };
  const fillRefs = () => {
    const m = S.map($('#cb-map', el).value);
    const opts = options((m.callouts || []).map((c) => [c.id, c.name]));
    $('#cb-r1', el).innerHTML = opts; $('#cb-r2', el).innerHTML = opts;
    if (m.callouts?.length > 1) $('#cb-r2', el).selectedIndex = Math.min(m.callouts.length - 1, 5);
  };
  const status = () => {
    $('#cb-status', el).textContent = !st.src ? 'Load an image to start.' : st.p[0] && st.p[1] ? 'Both references placed - save to apply.' : `Tap the image where Ref ${st.active + 1} is.`;
    $('#cb-save', el).disabled = !(st.p[0] && st.p[1]);
  };
  const stage = () => {
    if (!st.src) { $('#cb-stage', el).innerHTML = ''; return; }
    const [w, h] = st.size;
    $('#cb-stage', el).innerHTML = `<svg viewBox="0 0 ${w} ${h}"><image href="${esc(st.src)}" width="${w}" height="${h}"/>${st.p.map((p, i) => (p ? `<circle cx="${p[0]}" cy="${p[1]}" r="${Math.max(w, h) / 80}" class="cb-pt"/><text x="${p[0]}" y="${p[1] - Math.max(w, h) / 50}" class="cb-lbl" font-size="${Math.max(w, h) / 30}">${i + 1}</text>` : '')).join('')}</svg>`;
    const svg = $('#cb-stage svg', el);
    svg.addEventListener('click', (e) => {
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      st.p[st.active] = [p.x, p.y];
      st.active = st.active === 0 ? 1 : 0;
      stage(); status();
    });
  };
  const loadImg = (src) => {
    const img = new Image();
    img.onload = () => { st.src = src; st.size = [img.naturalWidth, img.naturalHeight]; st.p = [null, null]; st.active = 0; stage(); status(); };
    img.onerror = () => toast('Could not load that image');
    img.src = src;
  };
  $('#cb-map', el).addEventListener('change', fillRefs);
  $('#cb-file', el).addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 2.5e6) toast('Large image: it may not fit in browser storage - prefer placing it in media/ and using a path.');
    const r = new FileReader(); r.onload = () => loadImg(r.result); r.readAsDataURL(f);
  });
  $('#cb-load', el).addEventListener('click', () => {
    const u = $('#cb-url', el).value.trim();
    if (u && !isSafeUrl(u)) return toast('Only https URLs or repo paths (media/…) are allowed');
    if (u) loadImg(u);
  });
  $('#cb-save', el).addEventListener('click', () => {
    const m = S.map($('#cb-map', el).value);
    const c1 = m.callouts.find((c) => c.id === $('#cb-r1', el).value);
    const c2 = m.callouts.find((c) => c.id === $('#cb-r2', el).value);
    if (!c1 || !c2 || c1.id === c2.id) return toast('Pick two different reference callouts');
    const matrix = similarity(st.p[0], st.p[1], c1.pos, c2.pos);
    const ok = S.setMapField(m.id, 'image', { type: 'raster', src: st.src, calibration: {
      method: 'two-point-similarity', imageSize: st.size, matrix, mapVersion: m.version,
      refs: [{ callout: c1.id, img: st.p[0], map: c1.pos }, { callout: c2.id, img: st.p[1], map: c2.pos }],
      refStatus: m.defaultProv?.status || 'unverified', captureSeason: $('#cb-season', el).value.trim() || null,
      captureType: $('#cb-capture', el).value.trim() || null, date: new Date().toISOString().slice(0, 10),
    } });
    toast(ok ? 'Image aligned. Annotation positions are still unverified.' : 'Browser storage refused the image - place it in media/ and load it by path.');
  });
  $('#cb-clear', el).addEventListener('click', () => { S.setMapField($('#cb-map', el).value, 'image', { type: 'schematic', src: null, calibration: null }); toast('Image removed'); });
  fillRefs();
}
