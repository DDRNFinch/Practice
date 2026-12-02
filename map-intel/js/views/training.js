import * as S from '../store.js';
import { MapView } from '../mapview.js';
import { generate, TYPES } from '../training.js';
import { esc, options, $ } from '../ui.js';
import { load, save, KEYS } from '../storage.js';

export function render(el, params, state) {
  let mapId = state.mapId;
  let type = 'mixed';
  let q = null;
  let answered = false;

  el.innerHTML = `
    <div class="twin">
      <section class="panel">
        <h2>Map knowledge training</h2>
        <div class="filters">
          <select id="tr-map" aria-label="Map">${options(S.maps().map((m) => [m.id, m.name]), mapId, 'All maps')}</select>
          <select id="tr-type" aria-label="Question type">${options([['mixed', 'Mixed questions'], ...Object.entries(TYPES)], type)}</select>
          <button id="tr-next" class="primary">New question</button>
        </div>
        <div id="tr-q" class="quiz"></div>
        <div id="tr-map-view"></div>
        <p class="small muted">Questions are generated from the current dataset. While map data is unverified seed data, treat scores as practice with this app, not proof of in-game knowledge.</p>
      </section>
      <section class="panel"><h2>Progress</h2><div id="tr-stats"></div></section>
    </div>`;

  const mv = new MapView($('#tr-map-view', el), {
    onPick: (pos) => {
      if (!q?.pick || answered) return;
      const d = Math.hypot(pos[0] - q.pick.pos[0], pos[1] - q.pick.pos[1]);
      finish(d <= q.pick.radius, `You tapped ${Math.round(d)} units away (within ${q.pick.radius} counts).`, pos);
    },
  });

  function next() {
    answered = false;
    const pool = mapId ? [S.map(mapId)] : S.maps();
    const types = type === 'mixed' ? Object.keys(TYPES) : [type];
    q = null;
    for (let i = 0; i < 20 && !q; i++) q = generate(types[Math.floor(Math.random() * types.length)], pool[Math.floor(Math.random() * pool.length)]);
    if (!q) { $('#tr-q', el).innerHTML = '<p class="muted">Not enough data on this map for that question type yet.</p>'; return; }
    const m = S.map(q.map);
    mv.render(m, { layers: new Set(q.show.layers), filter: q.show.filter, temp: q.show.temp, includeStale: false });
    mv.setVB({ x: 0, y: 0, w: 1000, h: 1000 });
    $('#tr-q', el).innerHTML = `<div class="small muted">${esc(TYPES[q.type])} · ${esc(m.name)}</div><h3>${esc(q.prompt)}</h3>
      ${q.options ? `<div class="answers">${q.options.map((o) => `<button data-ans="${esc(o.id)}">${esc(o.text)}</button>`).join('')}</div>` : '<p class="muted">Tap on the map.</p>'}
      <div id="tr-fb"></div>`;
  }

  function finish(ok, extra = '', pos = null) {
    answered = true;
    const rec = load(KEYS.training, { attempts: [] });
    rec.attempts.push({ t: Date.now(), type: q.type, map: q.map, ok });
    rec.attempts = rec.attempts.slice(-1000);
    save(KEYS.training, rec);
    $('#tr-fb', el).innerHTML = `<div class="alert ${ok ? 'ok' : 'bad'}"><b>${ok ? 'Correct' : 'Not quite'}.</b> ${esc(q.explain)} ${esc(extra)}</div>`;
    el.querySelectorAll('[data-ans]').forEach((b) => { b.disabled = true; if (b.dataset.ans === q.answer) b.classList.add('correct'); });
    if (q.pick) {
      const m = S.map(q.map);
      mv.render(m, { layers: new Set(['grid']), temp: [{ pos: q.pick.pos, cls: 'answer', r: q.pick.radius, label: S.calloutName(m, q.answer) }, ...(pos ? [{ pos, cls: ok ? 'ok' : 'bad', r: 10 }] : [])] });
    }
    stats();
  }

  function stats() {
    const rec = load(KEYS.training, { attempts: [] });
    const a = rec.attempts;
    if (!a.length) { $('#tr-stats', el).innerHTML = '<p class="muted">No answers recorded yet.</p>'; return; }
    const pct = (xs) => (xs.length ? Math.round((xs.filter((x) => x.ok).length / xs.length) * 100) : 0);
    let streak = 0; for (let i = a.length - 1; i >= 0 && a[i].ok; i--) streak++;
    const last20 = a.slice(-20);
    const row = (name, xs) => `<tr><td>${esc(name)}</td><td>${xs.length}</td><td><span class="bar"><span style="width:${pct(xs)}%"></span></span> ${pct(xs)}%</td><td>${mastery(xs)}</td></tr>`;
    $('#tr-stats', el).innerHTML = `
      <div class="stats"><div><b>${a.length}</b><span>answers</span></div><div><b>${pct(a)}%</b><span>overall</span></div><div><b>${pct(last20)}%</b><span>last 20</span></div><div><b>${streak}</b><span>streak</span></div></div>
      <h3>By skill</h3><table class="tbl"><tr><th>Skill</th><th>Tries</th><th>Accuracy</th><th>Level</th></tr>${Object.entries(TYPES).map(([k, n]) => row(n, a.filter((x) => x.type === k))).join('')}</table>
      <h3>By map</h3><table class="tbl"><tr><th>Map</th><th>Tries</th><th>Accuracy</th><th>Level</th></tr>${S.maps().map((m) => row(m.name, a.filter((x) => x.map === m.id))).join('')}</table>
      <button class="link" id="tr-reset">Reset training record</button>`;
    $('#tr-reset', el).addEventListener('click', () => { if (confirm('Reset all training results?')) { save(KEYS.training, { attempts: [] }); stats(); } });
  }

  function mastery(xs) {
    const recent = xs.slice(-10);
    if (recent.length < 5) return '<span class="muted">learning</span>';
    const p = recent.filter((x) => x.ok).length / recent.length;
    return p >= 0.9 ? '<span class="badge ok">mastered</span>' : p >= 0.7 ? '<span class="badge mid">proficient</span>' : '<span class="badge warn">practising</span>';
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ans]');
    if (b && !answered) finish(b.dataset.ans === q.answer);
  });
  $('#tr-next', el).addEventListener('click', next);
  $('#tr-map', el).addEventListener('change', (e) => { mapId = e.target.value; next(); });
  $('#tr-type', el).addEventListener('change', (e) => { type = e.target.value; next(); });
  next();
  stats();
}
