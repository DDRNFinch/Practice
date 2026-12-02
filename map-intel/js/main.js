import * as S from './store.js';
import { load, save, KEYS } from './storage.js';
import { esc, toast } from './ui.js';
import * as maps from './views/maps.js';
import * as explorer from './views/explorer.js';
import * as lineups from './views/lineups.js';
import * as positions from './views/positions.js';
import * as routes from './views/routes.js';
import * as snd from './views/snd.js';
import * as coach from './views/coach.js';
import * as counters from './views/counters.js';
import * as training from './views/training.js';
import * as data from './views/data.js';

const VIEWS = {
  maps: ['Maps', maps], explorer: ['Explorer', explorer], lineups: ['Lineups', lineups], positions: ['Positions', positions],
  routes: ['Routes', routes], snd: ['S&D Playbook', snd], coach: ['Coach', coach], counters: ['Counters', counters],
  training: ['Training', training], data: ['Data & Sources', data],
};

const prefs = load(KEYS.prefs, {});
const state = {
  mapId: prefs.mapId || 'firing-range',
  mode: prefs.mode ?? 'snd',
  side: prefs.side || 'attack',
  save() { save(KEYS.prefs, { ...load(KEYS.prefs, {}), mapId: this.mapId, mode: this.mode, side: this.side }); },
};

function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  return { tab: VIEWS[path] ? path : 'explorer', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function route() {
  const { tab, params } = parseHash();
  document.querySelectorAll('nav a').forEach((a) => { a.classList.toggle('on', a.dataset.tab === tab); a.toggleAttribute('aria-current', a.dataset.tab === tab); if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); });
  const old = document.getElementById('view');
  const view = old.cloneNode(false); // drop listeners from the previous view
  old.replaceWith(view);
  try {
    VIEWS[tab][1].render(view, params, state);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<section class="panel"><div class="alert bad">This view failed to render: ${esc(e.message)}</div></section>`;
  }
  view.focus({ preventScroll: true });
}

// Delegated actions available in every view (favourites, practice checklist).
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action="fav"]');
  if (!b) return;
  const favs = new Set(load(KEYS.favourites, []));
  favs.has(b.dataset.id) ? favs.delete(b.dataset.id) : favs.add(b.dataset.id);
  save(KEYS.favourites, [...favs]);
  b.classList.toggle('on', favs.has(b.dataset.id));
  toast(favs.has(b.dataset.id) ? 'Added to favourites' : 'Removed from favourites');
});
document.addEventListener('change', (e) => {
  const c = e.target.closest('[data-action="practice"]');
  if (!c) return;
  const all = load(KEYS.practice, {});
  const set = new Set(all[c.dataset.id] || []);
  c.checked ? set.add(+c.dataset.step) : set.delete(+c.dataset.step);
  all[c.dataset.id] = [...set].sort();
  save(KEYS.practice, all);
});

async function boot() {
  document.getElementById('nav').innerHTML = Object.entries(VIEWS).map(([k, [name]]) => `<a href="#/${k}" data-tab="${k}">${esc(name)}</a>`).join('');
  try {
    await S.init();
  } catch (e) {
    document.getElementById('view').innerHTML = `<section class="panel"><div class="alert bad"><b>Could not load map data.</b> ${esc(e.message)}<br>
      Serve this folder over HTTP (e.g. <code>python3 -m http.server</code> inside <code>map-intel/</code>) - browsers block data loading from <code>file://</code>.</div></section>`;
    return;
  }
  const v = S.store.validation;
  if (S.store.orphaned.length) toast(`${S.store.orphaned.length} map overlay(s) were made for an older map version and were not applied - see Data & Sources.`);
  document.getElementById('dataver').textContent = `data ${S.store.manifest.dataVersion}${v.errors.length ? ` · ${v.errors.length} data errors` : ''}`;
  window.addEventListener('hashchange', route);
  route();
}

boot();
