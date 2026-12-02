import * as S from '../store.js';
import { suitability, recommend, reviewMatch } from '../coach.js';
import { esc, mapSelect, options, toast, $ } from '../ui.js';
import { load, save, KEYS } from '../storage.js';

export function render(el, params, state) {
  let m = S.map(state.mapId) || S.maps()[0];
  let modeId = m.modes.find((x) => x.id === state.mode) ? state.mode : m.modes[0]?.id;
  let side = state.side || 'attack';
  let profileId = params.profile || load(KEYS.prefs, {}).profile || 'assassin';

  el.innerHTML = `
    <section class="panel">
      <h2>Playstyle coach</h2>
      <div class="filters">${mapSelect('co-map', m.id)}<select id="co-mode" aria-label="Mode"></select>
        <div class="seg" id="co-side"><button data-side="attack">Attacking</button><button data-side="defend">Defending</button></div></div>
      <div class="profiles" id="co-profiles"></div>
    </section>
    <div class="twin">
      <section class="panel" id="co-rec"></section>
      <section class="panel">
        <h2>Match review</h2>
        <p class="muted small">Log a finished match (after playing - never during). The coach compares your result against the review rules and recent history and may recommend switching playstyle.</p>
        <form id="co-form" class="form">
          <label>Map ${mapSelect('mr-map', m.id)}</label>
          <label>Mode <select name="mode">${options(S.modes().map((x) => [x.id, x.name]), modeId)}</select></label>
          <label>Playstyle used <select name="profile">${options(S.playstyles().map((p) => [p.id, p.name]), profileId)}</select></label>
          <label>Kills <input name="kills" type="number" min="0" value="10" required></label>
          <label>Deaths <input name="deaths" type="number" min="0" value="10" required></label>
          <label>Objective contribution % <input name="objScore" type="number" min="0" max="100" value="30"></label>
          <label>Most deaths came from <select name="deathsFrom">${options([['front', 'In front'], ['flank', 'The flank'], ['behind', 'Behind'], ['grenade', 'Grenades / equipment'], ['sniper', 'Snipers'], ['unknown', 'Not sure']], 'unknown')}</select></label>
          <label>Most fights at <select name="range">${options([['close', 'Close range'], ['mid', 'Mid range'], ['long', 'Long range'], ['unknown', 'Not sure']], 'unknown')}</select></label>
          <label class="chk"><input type="checkbox" name="won"> Match won</label>
          <button type="submit" class="primary">Review match</button>
        </form>
        <div id="co-review"></div>
        <h3>History</h3><div id="co-hist"></div>
      </section>
    </div>`;

  function fillModes() {
    if (!m.modes.find((x) => x.id === modeId)) modeId = m.modes[0]?.id;
    $('#co-mode', el).innerHTML = options(m.modes.map((x) => [x.id, S.mode(x.id)?.name || x.id]), modeId);
  }

  function draw() {
    el.querySelectorAll('#co-side button').forEach((b) => b.classList.toggle('on', b.dataset.side === side));
    const ranked = S.playstyles().map((p) => ({ p, ...suitability(p, m, modeId) })).sort((a, b) => b.score - a.score);
    $('#co-profiles', el).innerHTML = ranked.map(({ p, score, reasons }, i) => `
      <button class="profile ${p.id === profileId ? 'sel' : ''}" data-profile="${esc(p.id)}">
        <b>${esc(p.name)}</b> ${i === 0 ? '<span class="badge ok">best fit</span>' : ''}<span class="small muted">${esc(p.tagline)}</span>
        <span class="bar"><span style="width:${score}%"></span></span><span class="small">${score}/100 suitability</span>
        <span class="tiny muted">${esc(reasons.slice(0, 2).join('; '))}</span>
      </button>`).join('');
    const p = S.playstyle(profileId);
    const r = recommend(p, m, modeId, side);
    const sided = S.mode(modeId)?.sided;
    $('#co-rec', el).innerHTML = `
      <h2>${esc(p.name)} on ${esc(m.name)} - ${esc(S.mode(modeId)?.name || '')}${sided ? ` (${side === 'attack' ? 'attacking' : 'defending'})` : ''}</h2>
      <p>${esc(p.summary)}</p>
      <dl class="kv">
        <dt>Weapon class</dt><dd>${esc(r.weapon)}</dd>
        <dt>Preferred route</dt><dd>${r.route ? `<a href="#/explorer?map=${esc(m.id)}&focus=${esc(r.route.id)}">${esc(r.route.name)}</a> <span class="muted small">(${esc(r.route.type)}, risk ${r.route.risk}/5)</span>` : '<span class="muted">No suitable route recorded for this mode/side.</span>'}</dd>
        <dt>Starting position</dt><dd>${r.position ? `<a href="#/explorer?map=${esc(m.id)}&focus=${esc(r.position.id)}">${esc(r.position.name)}</a>` : '<span class="muted">No suitable position recorded.</span>'}</dd>
        <dt>Main objective</dt><dd>${esc(r.main || '-')}</dd>
        <dt>Secondary objective</dt><dd>${esc(r.secondary || '-')}</dd>
        <dt>Risks</dt><dd><ul>${r.risks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></dd>
        <dt>How opponents counter you</dt><dd><ul>${r.counters.map((c) => `<li><a href="#/counters?id=${esc(c.id)}">${esc(c.title)}</a></li>`).join('') || '<li class="muted">-</li>'}</ul></dd>
      </dl>
      <p class="small muted">Recommendations are generated from the map's recorded annotations, which are currently unverified seed data.</p>`;
    drawHistory();
  }

  function drawHistory() {
    const hist = load(KEYS.matches, []);
    $('#co-hist', el).innerHTML = hist.length ? `<table class="tbl"><tr><th>Date</th><th>Map</th><th>Mode</th><th>Style</th><th>K/D</th><th>Obj %</th><th>Result</th></tr>
      ${hist.slice(-10).reverse().map((h) => `<tr><td>${esc(h.date)}</td><td>${esc(S.map(h.map)?.name || h.map)}</td><td>${esc(S.mode(h.mode)?.short || h.mode)}</td><td>${esc(S.playstyle(h.profile)?.name || h.profile)}</td><td>${(h.kills / Math.max(1, h.deaths)).toFixed(2)}</td><td>${esc(h.objScore)}</td><td>${h.won ? 'W' : 'L'}</td></tr>`).join('')}</table>
      <button class="link" id="co-clear">Clear history</button>` : '<p class="muted small">No matches logged yet.</p>';
    $('#co-clear', el)?.addEventListener('click', () => { save(KEYS.matches, []); drawHistory(); });
  }

  $('#co-form', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const match = { date: new Date().toISOString().slice(0, 10), map: $('#mr-map', el).value, mode: fd.get('mode'), profile: fd.get('profile'), kills: +fd.get('kills'), deaths: +fd.get('deaths'), objScore: +fd.get('objScore'), deathsFrom: fd.get('deathsFrom'), range: fd.get('range'), won: fd.get('won') === 'on' };
    const hist = load(KEYS.matches, []);
    const res = reviewMatch(match, hist);
    hist.push(match);
    save(KEYS.matches, hist.slice(-200));
    $('#co-review', el).innerHTML = `<div class="review"><p>K/D <b>${res.metrics.kd}</b> · objective ${res.metrics.objScore}% · ${match.won ? 'won' : 'lost'}</p>
      ${res.suggestions.length ? res.suggestions.map((s) => `<div class="alert"><b>Consider switching to ${esc(S.playstyle(s.profile)?.name)}</b><br>${esc(s.reason)}
        <button class="chip toggle" data-switch="${esc(s.profile)}">Use ${esc(S.playstyle(s.profile)?.name)}</button></div>`).join('')
        : '<div class="alert ok">No change recommended - your result fits your chosen playstyle.</div>'}</div>`;
    drawHistory();
    toast('Match logged');
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-profile],[data-switch]');
    if (!b) return;
    profileId = b.dataset.profile || b.dataset.switch;
    save(KEYS.prefs, { ...load(KEYS.prefs, {}), profile: profileId });
    draw();
  });
  $('#co-map', el).addEventListener('change', (e) => { m = S.map(e.target.value); state.mapId = m.id; state.save(); fillModes(); draw(); });
  $('#co-mode', el).addEventListener('change', (e) => { modeId = e.target.value; draw(); });
  $('#co-side', el).addEventListener('click', (e) => { if (e.target.dataset.side) { side = e.target.dataset.side; draw(); } });
  fillModes();
  draw();
}
