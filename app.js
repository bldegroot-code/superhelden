/* Superheldenfilms — app.js
   Data in Firebase Firestore (collectie "films"), login met Google,
   posters/trailers via TMDb. Open de site met ?demo om zonder login
   te kijken met de startdata uit films.json (wijzigingen worden dan niet bewaard). */

import { FIREBASE, BEHEERDER, TMDB_KEY, FORMATEN, TYPES } from './config.js';

const DEMO = new URLSearchParams(location.search).has('demo');
const VANDAAG = new Date().toISOString().slice(0, 10);
const $app = document.getElementById('app');
let FILMS = [];
let fb = null; // firebase-functies (alleen buiten demo)

/* ============ hulpfuncties ============ */
const esc = s => (s ?? '').toString().replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => (s ?? '').toString().toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const som = (l, v) => l.reduce((a, f) => a + (f[v] ?? 0), 0);
const gem = (l, v) => { const w = l.filter(f => f[v] != null); return w.length ? som(w, v) / w.length : null; };
const groep = (l, fn) => l.reduce((g, f) => { const k = fn(f) || 'Overig'; (g[k] = g[k] || []).push(f); return g; }, {});
const geld = n => n == null ? '–' : n >= 1000 ? `$${(n / 1000).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mld` : `$${n.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} mln`;
const datumNL = d => d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const bronKleur = b => /marvel/i.test(b) ? 'var(--marvel)' : /^dc|vertigo/i.test(b) ? 'var(--dc)' : 'var(--overig)';
const bronGroep = b => /marvel/i.test(b) ? 'Marvel' : /^dc|vertigo/i.test(b) ? 'DC' : 'Overig';
const sterrenTekst = n => n ? '★'.repeat(n) : '';
const sorteerRelease = (a, b) => (a.release || `${a.jaar ?? 9999}-99`).localeCompare(b.release || `${b.jaar ?? 9999}-99`) || a.volgorde - b.volgorde;
const verschenen = () => FILMS.filter(f => f.status === 'verschenen');
const universums = () => groep(FILMS.filter(f => f.universum), f => f.universum);
const film = id => FILMS.find(f => f.id === id);
const imgUrl = (p, maat = 'w342') => p ? `https://image.tmdb.org/t/p/${maat}${p}` : null;

function toast(t) {
  const el = document.getElementById('toast');
  el.textContent = t; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2500);
}

function posterHtml(f, maat) {
  const img = imgUrl(f.poster, maat);
  const badges = [f.bezit?.length ? `<span class="badge">${esc(f.bezit.includes('4K UHD') ? '4K' : f.bezit[0] === 'Blu-ray' ? 'BD' : f.bezit[0])}</span>` : '',
    f.verlanglijst ? '<span class="badge">♡</span>' : ''].join('');
  return `<div class="poster">${img ? `<img src="${img}" alt="" loading="lazy">` :
    `<div class="nep" style="background:${bronKleur(f.bron)}"><span>${esc((f.bron || '').toUpperCase())}</span><b>${esc(f.titel)}</b></div>`}
    ${badges ? `<div class="badges">${badges}</div>` : ''}</div>`;
}

function kaart(f) {
  return `<a class="pkaart" href="#/film/${f.id}">${posterHtml(f)}
    <div class="ptitel">${esc(f.titel)}</div>
    <div class="pmeta"><span>${f.jaar ?? 'TBA'}${f.type !== 'film' ? ' · ' + TYPES[f.type] : ''}</span><span class="sterren-mini">${sterrenTekst(f.rating)}</span></div></a>`;
}

/* ============ data ============ */
async function laad() {
  if (DEMO) {
    FILMS = await (await fetch('films.json')).json();
    return;
  }
  const snap = await fb.getDocs(fb.collection(fb.db, 'films'));
  FILMS = snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

async function bewaar(f, velden) {
  Object.assign(f, velden);
  if (!DEMO) await fb.setDoc(fb.doc(fb.db, 'films', f.id), velden, { merge: true });
}

async function nieuw(f) {
  FILMS.push(f);
  if (!DEMO) { const { id, ...rest } = f; await fb.setDoc(fb.doc(fb.db, 'films', id), rest); }
}

async function verwijder(f) {
  FILMS = FILMS.filter(x => x !== f);
  if (!DEMO) await fb.deleteDoc(fb.doc(fb.db, 'films', f.id));
}

/* ============ TMDb ============ */
async function tmdb(pad, params = {}) {
  const q = new URLSearchParams({ api_key: TMDB_KEY, language: 'en-US', ...params });
  const r = await fetch(`https://api.themoviedb.org/3/${pad}?${q}`);
  if (!r.ok) throw new Error('TMDb ' + r.status);
  return r.json();
}

function zoekTitel(t) {
  return t.replace(/\s*seizoen\s*\d+/i, '').replace(/\s*-\s*$/, '').replace(/\*.*$/, '').trim();
}

async function tmdbZoek(titel, jaar, type) {
  const q = zoekTitel(titel);
  if (type === 'tv') {
    let r = await tmdb('search/tv', { query: q });
    return r.results;
  }
  let r = await tmdb('search/movie', jaar ? { query: q, year: jaar } : { query: q });
  if (!r.results.length && jaar) r = await tmdb('search/movie', { query: q });
  return r.results;
}

async function tmdbDetails(id, type) {
  const d = await tmdb(`${type}/${id}`, { append_to_response: 'videos,credits,external_ids,images', include_video_language: 'en,nl,null', include_image_language: 'en,null' });
  const vids = (d.videos?.results || []).filter(v => v.site === 'YouTube');
  const trailer = vids.find(v => v.type === 'Trailer' && v.official) || vids.find(v => v.type === 'Trailer') || vids.find(v => v.type === 'Teaser');
  const regie = type === 'movie' ? (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).join(', ') : (d.created_by || []).map(c => c.name).join(', ');
  return {
    tmdbId: d.id, tmdbType: type,
    poster: d.poster_path || null,
    backdrop: d.backdrop_path || null,
    trailer: trailer?.key || null,
    speelduur: d.runtime || d.episode_run_time?.[0] || null,
    regisseur: regie || null,
    cast: (d.credits?.cast || []).slice(0, 8).map(c => c.name),
    imdbId: d.external_ids?.imdb_id || d.imdb_id || null,
    omschrijving: d.overview || '',
    logo: ((d.images?.logos || []).sort((a, b) => (b.iso_639_1 === 'en') - (a.iso_639_1 === 'en') || b.vote_average - a.vote_average)[0] || {}).file_path || null,
    tmdbBudget: d.budget ? Math.round(d.budget / 1e5) / 10 : null,
    tmdbOpbrengst: d.revenue ? Math.round(d.revenue / 1e5) / 10 : null,
  };
}

async function verrijk(f, tmdbId) {
  let id = tmdbId;
  if (!id) {
    const res = await tmdbZoek(f.titel, f.jaar, f.tmdbType);
    if (!res.length) return false;
    id = res[0].id;
  }
  const d = await tmdbDetails(id, f.tmdbType);
  const velden = { ...d };
  if (f.budget == null && d.tmdbBudget) velden.budget = d.tmdbBudget;
  if (f.wereldwijd == null && d.tmdbOpbrengst) velden.wereldwijd = d.tmdbOpbrengst;
  delete velden.tmdbBudget; delete velden.tmdbOpbrengst;
  await bewaar(f, velden);
  return true;
}

/* ============ pagina's ============ */
const ROUTES = {
  '': home, films: films, universums: universumLijst, universum: universum, film: filmPagina,
  collectie: collectie, kast: kast, statistieken: statistieken, toevoegen: toevoegen, beheer: beheer, bewerk: bewerk,
};

function route() {
  const [naam, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const arg = decodeURIComponent(rest.join('/'));
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('actief', a.dataset.r === (naam === 'universum' ? 'universums' : naam === 'film' ? 'films' : naam)));
  (ROUTES[naam] || home)(arg);
  window.scrollTo(0, 0);
}

/* ---------- Home ---------- */
function home() {
  const v = verschenen();
  const bezit = FILMS.filter(f => f.bezit?.length);
  const gezien = FILMS.filter(f => f.gezien);
  const binnenkort = FILMS.filter(f => f.release && f.release > VANDAAG).sort(sorteerRelease).slice(0, 6);
  const recent = v.filter(f => f.release && f.release <= VANDAAG).sort(sorteerRelease).slice(-6).reverse();
  const top = Object.entries(universums()).sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  $app.innerHTML = `
    ${binnenkort[0] ? (() => { const f = binnenkort[0], d = Math.ceil((new Date(f.release) - new Date(VANDAAG)) / 864e5); return `
    <section class="hero">
      <a class="hero-blok" href="#/film/${f.id}" style="background:${bronKleur(f.bron)}">
        <span class="sticker">NOG ${d} ${d === 1 ? 'DAG' : 'DAGEN'}!</span>
        <span class="hero-meta">${esc(f.deel || f.universum || '').toUpperCase()}</span>
        <span class="hero-titel">${esc(f.titel)}</span>
        <span class="hero-sub">${datumNL(f.release)}${f.universum ? ' · ' + esc(f.universum) : ''}</span>
        <span class="knop wit">${f.trailer ? '▶ BEKIJK DE TRAILER' : 'BEKIJK DETAILS'}</span>
      </a>
      <div class="hero-kpis">
        <div><b>${FILMS.filter(x => x.bezit?.length).length}</b>IN MIJN KAST</div>
        <div><b>${FILMS.filter(x => x.gezien).length}</b>GEZIEN</div>
        <div><b>${verschenen().length}</b>VERSCHENEN</div>
        <div class="zwart"><b>${(gem(FILMS.filter(x => x.rating), 'rating') ?? 0).toFixed(1).replace('.', ',')}★</b>MIJN GEMIDDELDE</div>
      </div>
    </section>`; })() : ''}
    <section style="margin-top:32px">
      <h1>Alle superheldenfilms op één plek</h1>
      <p class="muted" style="font-size:15px;margin:0 0 20px">Van ${esc(FILMS.slice().sort(sorteerRelease)[0]?.titel || '')} (${FILMS.slice().sort(sorteerRelease)[0]?.jaar || ''}) tot de aangekondigde titels van ${Math.max(...FILMS.map(f => f.jaar || 0))}.</p>
      <form id="snelzoek" class="filters" style="margin:0 0 24px"><input type="search" name="q" placeholder="Zoek een film, serie of universum"></form>
      <div class="kpis">
        <div class="kpi"><div class="l">Verschenen titels</div><div class="w">${v.length}</div><div class="s">${FILMS.length - v.length} aangekondigd</div></div>
        <div class="kpi"><div class="l">In mijn collectie</div><div class="w">${bezit.length}</div><div class="s">${Math.round(bezit.length / Math.max(v.length, 1) * 100)}% van wat er is</div></div>
        <div class="kpi"><div class="l">Gezien</div><div class="w">${gezien.length}</div></div>
        <div class="kpi"><div class="l">Mijn gem. rating</div><div class="w">${gem(FILMS.filter(f => f.rating), 'rating')?.toFixed(1) ?? '–'} ★</div></div>
        <div class="kpi"><div class="l">Totale opbrengst</div><div class="w">${geld(som(v, 'wereldwijd'))}</div><div class="s">wereldwijd</div></div>
      </div>
    </section>
    ${binnenkort.length > 1 ? `<section><h2>Binnenkort</h2><div class="posters">${binnenkort.slice(1).map(f => {
      const dagen = Math.ceil((new Date(f.release) - new Date(VANDAAG)) / 864e5);
      return kaart(f).replace('</a>', `<span class="label blauw">nog ${dagen} ${dagen === 1 ? 'dag' : 'dagen'}</span></a>`);
    }).join('')}</div></section>` : ''}
    <section><div style="display:flex;justify-content:space-between;align-items:baseline"><h2>Universums</h2><a href="#/universums">Alle universums →</a></div>
      <div class="utegels">${top.map(([n, l]) => utegel(n, l)).join('')}</div></section>
    <section><h2>Recent verschenen</h2><div class="posters">${recent.map(kaart).join('')}</div></section>`;
  document.getElementById('snelzoek').onsubmit = e => { e.preventDefault(); filterState.q = e.target.q.value; location.hash = '#/films'; };
}

function utegel(naam, lijst) {
  const v = lijst.filter(f => f.status === 'verschenen');
  const g = v.filter(f => f.gezien).length, b = v.filter(f => f.bezit?.length).length;
  const jaren = lijst.map(f => f.jaar).filter(Boolean);
  return `<a class="utegel" href="#/universum/${encodeURIComponent(naam)}">
    <div class="kop" style="background:${bronKleur(lijst[0].bron)}">${esc((lijst[0].bron || '').toUpperCase())} · SINDS ${Math.min(...jaren)}</div>
    <div class="rest"><div class="naam">${esc(naam)}</div>
      <div class="muted">${lijst.length} titels · ${g}/${v.length} gezien · ${b} in bezit</div>
      <div class="balk"><div style="width:${v.length ? g / v.length * 100 : 0}%"></div></div></div></a>`;
}

/* ---------- Films ---------- */
const filterState = { q: '', universum: '', bron: '', type: '', decennium: '', status: '', bezit: '', gezien: '', rating: '', sort: 'release', weergave: 'posters' };

function films() {
  const opties = (fn) => [...new Set(FILMS.map(fn).filter(Boolean))].sort();
  const sel = (k, label, lijst, tekst = x => x) => `<select data-f="${k}"><option value="">${label}</option>${lijst.map(o => `<option value="${esc(o)}" ${filterState[k] == o ? 'selected' : ''}>${esc(tekst(o))}</option>`).join('')}</select>`;
  $app.innerHTML = `
    <section style="margin-top:28px"><h1>Films en series</h1>
    <div class="filters">
      <input type="search" data-f="q" placeholder="Zoek op titel, cast of regisseur" value="${esc(filterState.q)}">
      ${sel('universum', 'Alle universums', opties(f => f.universum))}
      ${sel('bron', 'Alle uitgevers', opties(f => f.bron))}
      ${sel('type', 'Alle soorten', Object.keys(TYPES), t => TYPES[t])}
      ${sel('decennium', 'Alle decennia', opties(f => f.jaar ? Math.floor(f.jaar / 10) * 10 + 's' : ''))}
      ${sel('status', 'Alle statussen', ['verschenen', 'aangekondigd', 'pre-productie'])}
      ${sel('bezit', 'Bezit: alles', ['ja', 'nee', 'verlanglijst'], t => ({ ja: 'In bezit', nee: 'Niet in bezit', verlanglijst: 'Op verlanglijst' })[t])}
      ${sel('gezien', 'Gezien: alles', ['ja', 'nee'], t => t === 'ja' ? 'Gezien' : 'Niet gezien')}
      ${sel('rating', 'Alle ratings', ['5', '4', '3', '2', '1', 'geen'], t => t === 'geen' ? 'Zonder rating' : '★'.repeat(+t))}
      ${sel('sort', 'Sorteer', ['release', 'titel', 'rating', 'rt', 'wereldwijd'], t => ({ release: 'Op release', titel: 'Op titel', rating: 'Mijn rating', rt: 'RT-score', wereldwijd: 'Opbrengst' })[t])}
      <div class="chips"><button class="chip ${filterState.weergave === 'posters' ? 'aan' : ''}" data-w="posters">Posters</button><button class="chip ${filterState.weergave === 'tabel' ? 'aan' : ''}" data-w="tabel">Tabel</button></div>
      <button class="knop klein" id="wis">Wis filters</button>
    </div>
    <p class="muted" id="aantal"></p><div id="lijst"></div></section>`;
  $app.querySelectorAll('[data-f]').forEach(el => el.oninput = () => { filterState[el.dataset.f] = el.value; toonLijst(); });
  $app.querySelectorAll('[data-w]').forEach(el => el.onclick = () => { filterState.weergave = el.dataset.w; films(); });
  document.getElementById('wis').onclick = () => { Object.assign(filterState, { q: '', universum: '', bron: '', type: '', decennium: '', status: '', bezit: '', gezien: '', rating: '' }); films(); };
  toonLijst();
}

function gefilterd() {
  const s = filterState, q = norm(s.q);
  let l = FILMS.filter(f =>
    (!q || norm([f.titel, f.universum, f.regisseur, ...(f.cast || [])].join(' ')).includes(q)) &&
    (!s.universum || f.universum === s.universum) && (!s.bron || f.bron === s.bron) && (!s.type || f.type === s.type) &&
    (!s.decennium || (f.jaar && Math.floor(f.jaar / 10) * 10 + 's' === s.decennium)) && (!s.status || f.status === s.status) &&
    (!s.bezit || (s.bezit === 'ja' ? f.bezit?.length : s.bezit === 'nee' ? !f.bezit?.length : f.verlanglijst)) &&
    (!s.gezien || (s.gezien === 'ja') === !!f.gezien) &&
    (!s.rating || (s.rating === 'geen' ? !f.rating : f.rating == s.rating)));
  const srt = { release: sorteerRelease, titel: (a, b) => a.titel.localeCompare(b.titel), rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0), rt: (a, b) => (b.rt ?? -1) - (a.rt ?? -1), wereldwijd: (a, b) => (b.wereldwijd ?? -1) - (a.wereldwijd ?? -1) };
  return l.sort(srt[s.sort] || sorteerRelease);
}

function toonLijst() {
  const l = gefilterd();
  document.getElementById('aantal').textContent = `${l.length} titels`;
  const doel = document.getElementById('lijst');
  if (filterState.weergave === 'posters') { doel.innerHTML = `<div class="posters">${l.map(kaart).join('')}</div>`; return; }
  doel.innerHTML = `<div class="tabel-wrap"><table><thead><tr><th>Titel</th><th>Jaar</th><th>Universum</th><th>Deel</th><th>Bron</th><th>Bezit</th><th>Mijn</th><th class="num">Budget</th><th class="num">Opening VS</th><th class="num">Eindstand VS</th><th class="num">Wereldwijd</th><th class="num">RT</th></tr></thead><tbody>
    ${l.map(f => `<tr data-id="${f.id}"><td><b style="font-weight:500">${esc(f.titel)}</b></td><td>${f.jaar ?? ''}</td><td>${esc(f.universum)}</td><td>${esc(f.deel)}</td><td>${esc(f.bron)}</td><td>${esc((f.bezit || []).join(', '))}</td><td class="sterren-mini">${sterrenTekst(f.rating)}</td>
      <td class="num">${f.budget != null ? geld(f.budget) : ''}</td><td class="num">${f.openingVS != null ? geld(f.openingVS) : ''}</td><td class="num">${f.eindstandVS != null ? geld(f.eindstandVS) : ''}</td><td class="num">${f.wereldwijd != null ? geld(f.wereldwijd) : ''}</td><td class="num">${f.rt != null ? f.rt + '%' : ''}</td></tr>`).join('')}</tbody></table></div>`;
  doel.querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => location.hash = '#/film/' + tr.dataset.id);
}

/* ---------- Universums ---------- */
function universumLijst() {
  const u = Object.entries(universums()).sort((a, b) => a[0].localeCompare(b[0]));
  const los = FILMS.filter(f => !f.universum).length;
  $app.innerHTML = `<section style="margin-top:28px"><h1>Universums</h1><p class="muted">${u.length} universums en reeksen · ${los} losse titels</p>
    <div class="utegels" style="margin-top:20px">${u.map(([n, l]) => utegel(n, l)).join('')}</div></section>`;
}

function universum(naam) {
  const lijst = (universums()[naam] || []).slice().sort(sorteerRelease);
  if (!lijst.length) { $app.innerHTML = '<p class="laden">Universum niet gevonden.</p>'; return; }
  const v = lijst.filter(f => f.status === 'verschenen');
  const g = v.filter(f => f.gezien).length, b = v.filter(f => f.bezit?.length).length;
  const beste = v.filter(f => f.rt != null && f.type === 'film').sort((a, b) => b.rt - a.rt)[0];
  $app.innerHTML = `
    <div class="uheader" style="background:${bronKleur(lijst[0].bron)}">
      <a href="#/universums">Universums</a> ›
      <h1 style="margin-top:10px">${esc(naam)}</h1>
      <div style="font-size:14px">${esc([...new Set(lijst.map(f => f.studio).filter(Boolean))].slice(0, 3).join(', '))} · sinds ${Math.min(...lijst.map(f => f.jaar).filter(Boolean))}</div>
      <div class="stats">
        <div><b>${lijst.length}</b>titels</div>
        <div><b>${g}/${v.length}</b>gezien</div>
        <div><b>${b}/${v.length}</b>in bezit</div>
        <div><b>${geld(som(v, 'wereldwijd'))}</b>opbrengst</div>
        <div><b>${gem(v, 'rt') != null ? Math.round(gem(v, 'rt')) + '%' : '–'}</b>gem. RT</div>
        ${beste ? `<div><b>${esc(beste.titel)}</b>beste deel (${beste.rt}%)</div>` : ''}
      </div>
    </div>
    <h2>Kijkvolgorde</h2>
    <div class="tijdlijn">${lijst.map(f => `
      <a class="tregel" href="#/film/${f.id}">
        <span class="jaar">${f.jaar ?? 'TBA'}</span><span class="stip ${f.gezien ? 'gezien' : ''}" title="${f.gezien ? 'Gezien' : 'Niet gezien'}"></span>
        ${posterHtml(f, 'w154')}
        <span class="info"><b>${esc(f.titel)}</b><span class="muted">${esc([TYPES[f.type], f.deel, f.release ? datumNL(f.release) : ''].filter(Boolean).join(' · '))}</span></span>
        <span class="rechts">${f.rating ? `<span class="sterren-mini">${sterrenTekst(f.rating)}</span>` : ''}${f.rt != null ? `<span class="label ${f.rt >= 60 ? 'groen' : 'oranje'}">RT ${f.rt}%</span>` : ''}${(f.bezit || []).map(x => `<span class="label blauw">${esc(x)}</span>`).join('')}${f.status !== 'verschenen' ? `<span class="label">${esc(f.status)}</span>` : ''}</span>
      </a>`).join('')}</div>`;
}

/* ---------- Filmpagina ---------- */
function filmPagina(id) {
  const f = film(id);
  if (!f) { $app.innerHTML = '<p class="laden">Titel niet gevonden.</p>'; return; }
  const imdb = f.imdbId ? `https://www.imdb.com/title/${f.imdbId}/` : null;
  const rend = f.budget && f.wereldwijd ? (f.wereldwijd / f.budget).toFixed(1).replace('.', ',') + '×' : '–';
  $app.innerHTML = `
    <div class="film">
      <div class="zij">
        ${posterHtml(f, 'w500')}
        <div class="mijn">
          <h3 style="margin:0">Mijn gegevens</h3>
          <div><div class="muted" style="margin-bottom:4px">Mijn rating</div><div class="sterren">${[1, 2, 3, 4, 5].map(n => `<button data-ster="${n}" class="${f.rating >= n ? 'aan' : ''}" aria-label="${n} sterren">★</button>`).join('')}</div></div>
          <label class="schakel">Gezien <input type="checkbox" id="gezien" ${f.gezien ? 'checked' : ''}></label>
          <label class="veld">Gezien op <input type="date" id="gezienOp" value="${f.gezienOp || ''}"></label>
          <div><div class="muted" style="margin-bottom:6px">In bezit op</div><div class="chips">${FORMATEN.map(x => `<button class="chip ${f.bezit?.includes(x) ? 'aan' : ''}" data-fmt="${x}">${x}</button>`).join('')}</div></div>
          <label class="schakel">Op verlanglijst <input type="checkbox" id="verlang" ${f.verlanglijst ? 'checked' : ''}></label>
          <label class="veld">Notitie <textarea id="notitie" placeholder="Wat vond je ervan?">${esc(f.notitie)}</textarea></label>
        </div>
      </div>
      <div>
        <div class="muted">${f.universum ? `<a href="#/universum/${encodeURIComponent(f.universum)}">${esc(f.universum)}</a>` : 'Losse titel'}${f.deel ? ' · ' + esc(f.deel) : ''}</div>
        <h1 style="font-size:34px;margin-top:6px">${esc(f.titel)}</h1>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="label">${TYPES[f.type]}</span><span class="label">${f.jaar ?? 'TBA'}</span>
          ${f.speelduur ? `<span class="label">${f.speelduur} min</span>` : ''}
          ${f.status !== 'verschenen' ? `<span class="label oranje">${esc(f.status)}</span>` : ''}
          ${f.rt != null ? `<span class="label ${f.rt >= 60 ? 'groen' : 'oranje'}">RT ${f.rt}%</span>` : ''}
          ${imdb ? `<a class="label blauw" href="${imdb}" target="_blank" rel="noopener">IMDb ↗</a>` : ''}
        </div>
        ${f.omschrijving ? `<p style="line-height:1.6;max-width:760px">${esc(f.omschrijving)}</p>` : ''}
        ${f.trailer ? `<div class="trailer"><iframe src="https://www.youtube-nocookie.com/embed/${esc(f.trailer)}" title="Trailer" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>`
          : `<p class="muted" style="margin:20px 0">Nog geen trailer. ${f.tmdbId ? '' : 'Koppel deze titel aan TMDb om poster en trailer op te halen.'}</p>`}
        <div class="cijfers">
          <div><div class="l">Budget</div><div class="w">${geld(f.budget)}</div></div>
          <div><div class="l">Openingsweekend VS</div><div class="w">${geld(f.openingVS)}</div></div>
          <div><div class="l">Eindstand VS</div><div class="w">${geld(f.eindstandVS)}</div></div>
          <div><div class="l">Eindstand wereldwijd</div><div class="w">${geld(f.wereldwijd)}</div></div>
          <div><div class="l">Rendement</div><div class="w">${rend}</div></div>
          <div><div class="l">Rotten Tomatoes</div><div class="w">${f.rt != null ? f.rt + '%' : '–'}</div></div>
        </div>
        <dl class="feiten">
          <dt>Release</dt><dd>${f.release ? datumNL(f.release) : f.jaar ?? 'Onbekend'}</dd>
          <dt>Studio</dt><dd>${esc(f.studio) || '–'}</dd>
          <dt>Bronmateriaal</dt><dd>${esc(f.bron) || '–'}</dd>
          <dt>${f.type === 'film' ? 'Regie' : 'Bedenker(s)'}</dt><dd>${esc(f.regisseur) || '–'}</dd>
          <dt>Cast</dt><dd>${esc((f.cast || []).join(', ')) || '–'}</dd>
        </dl>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:24px">
          <a class="knop" href="#/bewerk/${f.id}">Gegevens bewerken</a>
          <button class="knop" id="koppel">${f.tmdbId ? 'Opnieuw ophalen via TMDb' : 'Koppelen aan TMDb'}</button>
        </div>
        <div id="koppelres"></div>
      </div>
    </div>`;

  $app.querySelectorAll('[data-ster]').forEach(b => b.onclick = async () => {
    const n = +b.dataset.ster; await bewaar(f, { rating: f.rating === n ? null : n, gezien: true }); filmPagina(id); toast('Rating bewaard');
  });
  document.getElementById('gezien').onchange = async e => { await bewaar(f, { gezien: e.target.checked }); toast('Bewaard'); };
  document.getElementById('gezienOp').onchange = async e => { await bewaar(f, { gezienOp: e.target.value || null, gezien: true }); document.getElementById('gezien').checked = true; toast('Bewaard'); };
  document.getElementById('verlang').onchange = async e => { await bewaar(f, { verlanglijst: e.target.checked }); toast('Bewaard'); };
  document.getElementById('notitie').onblur = async e => { if (e.target.value !== (f.notitie || '')) { await bewaar(f, { notitie: e.target.value }); toast('Notitie bewaard'); } };
  $app.querySelectorAll('[data-fmt]').forEach(b => b.onclick = async () => {
    const x = b.dataset.fmt, l = new Set(f.bezit || []); l.has(x) ? l.delete(x) : l.add(x);
    await bewaar(f, { bezit: [...l], verlanglijst: l.size ? false : f.verlanglijst }); filmPagina(id);
  });
  document.getElementById('koppel').onclick = () => koppelKeuze(f);
}

async function koppelKeuze(f) {
  const doel = document.getElementById('koppelres');
  doel.innerHTML = '<p class="muted">Zoeken op TMDb…</p>';
  try {
    const res = (await tmdbZoek(f.titel, f.jaar, f.tmdbType)).slice(0, 8);
    if (!res.length) { doel.innerHTML = '<p class="muted">Niets gevonden. Pas eventueel de titel aan via "Gegevens bewerken".</p>'; return; }
    doel.innerHTML = `<p class="muted" style="margin-top:20px">Kies de juiste titel:</p><div class="tmdb-res">${res.map(r => `
      <button data-tid="${r.id}">${posterHtml({ poster: r.poster_path, titel: r.title || r.name, bron: f.bron }, 'w185')}
      <span class="ptitel">${esc(r.title || r.name)}</span><span class="muted">${esc((r.release_date || r.first_air_date || '').slice(0, 4))}</span></button>`).join('')}</div>`;
    doel.querySelectorAll('[data-tid]').forEach(b => b.onclick = async () => { doel.innerHTML = '<p class="muted">Ophalen…</p>'; await verrijk(f, +b.dataset.tid); filmPagina(f.id); toast('Gegevens opgehaald'); });
  } catch (e) { doel.innerHTML = `<p class="muted">TMDb gaf een fout: ${esc(e.message)}</p>`; }
}

/* ---------- Bewerken ---------- */
function bewerk(id) {
  const f = film(id);
  if (!f) { $app.innerHTML = '<p class="laden">Titel niet gevonden.</p>'; return; }
  const tekst = [['titel', 'Titel'], ['universum', 'Universum / reeks'], ['deel', 'Deel'], ['studio', "Studio('s)"], ['bron', 'Bronmateriaal'], ['regisseur', 'Regie']];
  const getal = [['jaar', 'Jaar'], ['budget', 'Budget (mln $)'], ['openingVS', 'Openingsweekend VS (mln $)'], ['eindstandVS', 'Eindstand VS (mln $)'], ['wereldwijd', 'Eindstand wereldwijd (mln $)'], ['rt', 'RT-score (%)'], ['speelduur', 'Speelduur (min)']];
  const lijst = (k) => [...new Set(FILMS.map(x => x[k]).filter(Boolean))].sort().map(o => `<option value="${esc(o)}">`).join('');
  $app.innerHTML = `<section style="margin-top:28px"><a href="#/film/${f.id}">← Terug</a><h1 style="margin-top:12px">${esc(f.titel)} bewerken</h1>
    <form id="bf" class="formulier" style="margin-top:20px">
      ${tekst.map(([k, l]) => `<label class="veld">${l}<input name="${k}" value="${esc(f[k])}" list="dl-${k}"><datalist id="dl-${k}">${['universum', 'studio', 'bron'].includes(k) ? lijst(k) : ''}</datalist></label>`).join('')}
      ${getal.map(([k, l]) => `<label class="veld">${l}<input name="${k}" type="number" step="0.1" value="${f[k] ?? ''}"></label>`).join('')}
      <label class="veld">Releasedatum<input name="release" type="date" value="${f.release || ''}"></label>
      <label class="veld">Soort<select name="type">${Object.entries(TYPES).map(([k, l]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="veld">Status<select name="status">${['verschenen', 'aangekondigd', 'pre-productie'].map(s => `<option ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="veld">YouTube-code trailer<input name="trailer" value="${esc(f.trailer)}" placeholder="bijv. 8ugaeA-nMTc"></label>
      <div style="grid-column:1/-1;display:flex;gap:8px;margin-top:8px"><button class="knop primair">Opslaan</button><a class="knop" href="#/film/${f.id}">Annuleren</a><button type="button" class="knop gevaar" id="weg" style="margin-left:auto">Verwijderen</button></div>
    </form></section>`;
  document.getElementById('bf').onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const velden = {};
    tekst.forEach(([k]) => velden[k] = d[k].trim());
    getal.forEach(([k]) => velden[k] = d[k] === '' ? null : +d[k]);
    Object.assign(velden, { release: d.release || null, type: d.type, status: d.status, trailer: d.trailer.trim() || null, tmdbType: ['serie', 'animatieserie'].includes(d.type) ? 'tv' : 'movie' });
    await bewaar(f, velden); toast('Opgeslagen'); location.hash = '#/film/' + f.id;
  };
  document.getElementById('weg').onclick = async () => { if (confirm(`"${f.titel}" verwijderen?`)) { await verwijder(f); toast('Verwijderd'); location.hash = '#/films'; } };
}

/* ---------- Mijn kast ---------- */
const kastState = { ontbrekend: true, bron: '', keuze: null };
const FORMAAT_BAND = { '4K UHD': ['#111', '4K UHD'], 'Blu-ray': ['#1d4ed8', 'BLU-RAY'], DVD: ['#9ca3af', 'DVD'], Steelbook: ['#6b7280', 'STEEL'], Digitaal: ['#0f766e', 'DIGI'] };

function kastLijst() {
  const inBezit = FILMS.filter(f => f.bezit?.some(x => x !== 'Digitaal'));
  const mist = kastState.ontbrekend ? FILMS.filter(f => f.status === 'verschenen' && f.type === 'film' && !f.bezit?.length) : [];
  let l = [...inBezit, ...mist];
  if (kastState.bron) l = l.filter(f => bronGroep(f.bron) === kastState.bron);
  // eigen volgorde eerst; titels zonder plek volgen op release
  return l.sort((a, b) => (a.kastPlek ?? 1e6) - (b.kastPlek ?? 1e6) || sorteerRelease(a, b));
}

function rugHtml(f) {
  const heb = f.bezit?.length;
  const fmt = heb ? (f.bezit.includes('4K UHD') ? '4K UHD' : f.bezit.includes('Blu-ray') ? 'Blu-ray' : f.bezit[0]) : null;
  const [band, label] = fmt ? FORMAAT_BAND[fmt] || ['#111', fmt] : ['transparent', '+'];
  const kleur = heb ? (f.rugKleur || '#1b1b1b') : 'transparent';
  const logo = f.logo ? `<span class="logo"><img src="https://image.tmdb.org/t/p/w300${f.logo}" alt="${esc(f.titel)}" loading="lazy"></span>` : `<span class="tekst">${esc(f.titel)}</span>`;
  return `<div class="rug ${heb ? '' : 'mist'} ${kastState.keuze === f.id ? 'gekozen' : ''} ${fmt === '4K UHD' ? 'breed' : ''}" draggable="true" data-id="${f.id}" title="${esc(f.titel)} (${f.jaar ?? ''})" style="background:${kleur}">
    <span class="band" style="background:${band}">${label}</span>${logo}<span class="jr">'${String(f.jaar ?? '').slice(2)}</span></div>`;
}

function kast() {
  const lijst = kastLijst();
  const heb = lijst.filter(f => f.bezit?.length).length;
  const k = film(kastState.keuze);
  $app.innerHTML = `<section style="margin-top:28px">
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap">
      <div><h1>Mijn kast</h1><p class="muted" style="margin:0">${heb} in bezit · ${lijst.length - heb} ontbreken · sleep een schijf naar een andere plek, of klik erop en gebruik de pijlen.</p></div>
      <div class="chips">
        ${['', 'Marvel', 'DC', 'Overig'].map(b => `<button class="chip ${kastState.bron === b ? 'aan' : ''}" data-bron="${b}">${b || 'Alles'}</button>`).join('')}
        <button class="chip ${kastState.ontbrekend ? 'aan' : ''}" id="kOnt">Ontbrekende ${kastState.ontbrekend ? 'aan' : 'uit'}</button>
        <button class="chip" id="kRel">Zet op release</button>
      </div>
    </div>
    <div class="legenda"><span><i style="background:#1d4ed8"></i>Blu-ray</span><span><i style="background:#111"></i>4K Ultra HD</span><span><i style="background:#9ca3af"></i>DVD</span><span><i class="stip"></i>Nog niet in bezit</span></div>
    ${k ? `<div class="kast-keuze">
      <div style="flex:1 1 300px"><div class="muted" style="color:#111">${k.bezit?.length ? 'IN BEZIT · ' + esc(k.bezit.join(', ').toUpperCase()) : 'NOG NIET IN BEZIT'}</div>
        <div class="hero-titel" style="font-size:34px">${esc(k.titel)}</div><div style="font-weight:600">${k.jaar ?? ''} · plek ${lijst.indexOf(k) + 1} in je kast</div></div>
      <div class="chips">
        <button class="knop" data-stap="-1">← Naar links</button><button class="knop" data-stap="1">Naar rechts →</button>
        ${k.bezit?.length ? '' : '<button class="knop primair" data-koop="Blu-ray">Gekocht: Blu-ray</button><button class="knop primair" data-koop="4K UHD">Gekocht: 4K</button>'}
        <a class="knop" href="#/film/${k.id}">Filmpagina</a><button class="knop" id="kSluit">✕</button>
      </div></div>` : ''}
    <div class="kast" id="kast"><div class="plank">${lijst.map(rugHtml).join('')}</div></div>
  </section>`;

  $app.querySelectorAll('[data-bron]').forEach(b => b.onclick = () => { kastState.bron = b.dataset.bron; kast(); });
  document.getElementById('kOnt').onclick = () => { kastState.ontbrekend = !kastState.ontbrekend; kast(); };
  document.getElementById('kRel').onclick = async () => {
    if (!confirm('Je eigen volgorde vervangen door de volgorde op releasedatum?')) return;
    await bewaarVolgorde(lijst.slice().sort(sorteerRelease)); kast(); toast('Kast staat op release');
  };
  if (k) {
    document.getElementById('kSluit').onclick = () => { kastState.keuze = null; kast(); };
    $app.querySelectorAll('[data-stap]').forEach(b => b.onclick = async () => {
      const i = lijst.indexOf(k), j = i + +b.dataset.stap;
      if (j < 0 || j >= lijst.length) return;
      const l = lijst.slice(); [l[i], l[j]] = [l[j], l[i]]; await bewaarVolgorde(l); kast();
    });
    $app.querySelectorAll('[data-koop]').forEach(b => b.onclick = async () => { await bewaar(k, { bezit: [b.dataset.koop], verlanglijst: false }); toast('Toegevoegd aan je kast'); kast(); });
  }
  let sleep = null;
  $app.querySelectorAll('.rug').forEach(el => {
    el.onclick = () => { kastState.keuze = kastState.keuze === el.dataset.id ? null : el.dataset.id; kast(); };
    el.ondragstart = e => { sleep = el.dataset.id; el.classList.add('sleept'); e.dataTransfer.effectAllowed = 'move'; };
    el.ondragend = () => el.classList.remove('sleept');
    el.ondragover = e => { e.preventDefault(); el.classList.add('doel'); };
    el.ondragleave = () => el.classList.remove('doel');
    el.ondrop = async e => {
      e.preventDefault(); el.classList.remove('doel');
      if (!sleep || sleep === el.dataset.id) return;
      const l = lijst.filter(f => f.id !== sleep);
      l.splice(l.findIndex(f => f.id === el.dataset.id), 0, film(sleep));
      await bewaarVolgorde(l); kast();
    };
  });
}

async function bewaarVolgorde(l) {
  const wijzig = l.map((f, i) => [f, i]).filter(([f, i]) => f.kastPlek !== i);
  wijzig.forEach(([f, i]) => f.kastPlek = i);
  if (DEMO || !wijzig.length) return;
  for (let i = 0; i < wijzig.length; i += 400) {
    const b = fb.writeBatch(fb.db);
    wijzig.slice(i, i + 400).forEach(([f, p]) => b.set(fb.doc(fb.db, 'films', f.id), { kastPlek: p }, { merge: true }));
    await b.commit();
  }
}

async function tmdbLogo(f) {
  const r = await tmdb(`${f.tmdbType}/${f.tmdbId}/images`, { include_image_language: 'en,null' });
  const logos = (r.logos || []).sort((a, b) => (b.iso_639_1 === 'en') - (a.iso_639_1 === 'en') || b.vote_average - a.vote_average);
  return logos[0]?.file_path || null;
}

/* ---------- Collectie ---------- */
let collTab = 'bezit';
function collectie() {
  const v = verschenen();
  const tabs = {
    bezit: ['In bezit', FILMS.filter(f => f.bezit?.length)],
    verlang: ['Verlanglijst', FILMS.filter(f => f.verlanglijst)],
    upgrade: ['Upgrade naar 4K', FILMS.filter(f => f.bezit?.length && !f.bezit.includes('4K UHD') && f.type === 'film' && f.rating >= 4)],
    ongezien: ['In bezit, niet gezien', FILMS.filter(f => f.bezit?.length && !f.gezien)],
    mist: ['Nog niet in bezit (films)', v.filter(f => !f.bezit?.length && f.type === 'film')],
  };
  const perFmt = FORMATEN.map(x => [x, FILMS.filter(f => f.bezit?.includes(x)).length]);
  $app.innerHTML = `<section style="margin-top:28px"><h1>Mijn collectie</h1>
    <div class="kpis" style="margin-top:16px">${perFmt.map(([x, n]) => `<div class="kpi"><div class="l">${x}</div><div class="w">${n}</div></div>`).join('')}
      <div class="kpi"><div class="l">Speelduur collectie</div><div class="w">${Math.round(som(tabs.bezit[1], 'speelduur') / 60)} uur</div><div class="s">van titels met bekende speelduur</div></div></div>
    <div class="chips" style="margin-bottom:20px">${Object.entries(tabs).map(([k, [l, lijst]]) => `<button class="chip ${collTab === k ? 'aan' : ''}" data-t="${k}">${l} (${lijst.length})</button>`).join('')}</div>
    <div class="posters">${tabs[collTab][1].sort(sorteerRelease).map(kaart).join('') || '<p class="muted">Niets in deze lijst.</p>'}</div></section>`;
  $app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { collTab = b.dataset.t; collectie(); });
}

/* ---------- Statistieken ---------- */
const grafieken = [];
const KLEUR = { Marvel: '#d00000', DC: '#1d4ed8', Overig: '#111111' };

function statistieken() {
  grafieken.forEach(g => g.destroy()); grafieken.length = 0;
  const v = verschenen().filter(f => f.type === 'film');
  const metGeld = v.filter(f => f.wereldwijd != null);
  const beoordeeld = v.filter(f => f.rating && f.rt != null);
  const verschil = beoordeeld.map(f => ({ f, d: f.rating * 20 - f.rt })).sort((a, b) => b.d - a.d);
  const lijstje = (titel, items, fmt) => `<div class="blok"><h3>${titel}</h3><ol class="top">${items.map(f => `<li><a href="#/film/${f.id}">${esc(f.titel)} (${f.jaar})</a><span>${fmt(f)}</span></li>`).join('')}</ol></div>`;
  $app.innerHTML = `<section style="margin-top:28px"><h1>Statistieken</h1><p class="muted">Op basis van ${v.length} verschenen films (zonder series).</p>
    <div class="kpis" style="margin-top:16px">
      <div class="kpi"><div class="l">Totale opbrengst</div><div class="w">${geld(som(v, 'wereldwijd'))}</div></div>
      <div class="kpi"><div class="l">Gem. opbrengst</div><div class="w">${geld(gem(metGeld, 'wereldwijd'))}</div></div>
      <div class="kpi"><div class="l">Gem. budget</div><div class="w">${geld(gem(v, 'budget'))}</div></div>
      <div class="kpi"><div class="l">Gem. RT-score</div><div class="w">${Math.round(gem(v, 'rt') ?? 0)}%</div></div>
      <div class="kpi"><div class="l">Films boven $1 mld</div><div class="w">${v.filter(f => f.wereldwijd >= 1000).length}</div></div>
    </div>
    <div class="raster">
      <div class="blok" style="grid-column:1/-1"><h3>Titels per jaar</h3><canvas id="c1"></canvas></div>
      <div class="blok"><h3>Opbrengst per universum (top 10, mln $)</h3><canvas id="c2"></canvas></div>
      <div class="blok"><h3>Marvel tegenover DC: opbrengst per decennium (mln $)</h3><canvas id="c3"></canvas></div>
      <div class="blok"><h3>Mijn rating tegenover RT-score</h3><canvas id="c4"></canvas></div>
      <div class="blok"><h3>Budget tegenover opbrengst</h3><canvas id="c5"></canvas></div>
    </div>
    <div class="raster" style="margin-top:16px">
      ${lijstje('Hoogste opbrengst', metGeld.slice().sort((a, b) => b.wereldwijd - a.wereldwijd).slice(0, 10), f => geld(f.wereldwijd))}
      ${lijstje('Beste RT-score', v.filter(f => f.rt != null).sort((a, b) => b.rt - a.rt).slice(0, 10), f => f.rt + '%')}
      ${lijstje('Beste rendement', v.filter(f => f.budget && f.wereldwijd).sort((a, b) => b.wereldwijd / b.budget - a.wereldwijd / a.budget).slice(0, 10), f => (f.wereldwijd / f.budget).toFixed(1).replace('.', ',') + '×')}
      ${lijstje('Grootste openingsweekend VS', v.filter(f => f.openingVS != null).sort((a, b) => b.openingVS - a.openingVS).slice(0, 10), f => geld(f.openingVS))}
      ${lijstje('Ik vind ze beter dan de critici', verschil.slice(0, 10).map(x => x.f), f => `${sterrenTekst(f.rating)} · RT ${f.rt}%`)}
      ${lijstje('Ik vind ze slechter dan de critici', verschil.slice(-10).reverse().map(x => x.f), f => `${sterrenTekst(f.rating)} · RT ${f.rt}%`)}
    </div></section>`;

  if (!window.Chart) return;
  Chart.defaults.font.family = 'Inter, Arial, sans-serif'; Chart.defaults.color = '#111'; Chart.defaults.font.weight = 600;
  const maak = (id, cfg) => grafieken.push(new Chart(document.getElementById(id), { ...cfg, options: { maintainAspectRatio: false, ...cfg.options } }));

  const jaren = [...new Set(verschenen().map(f => f.jaar).filter(Boolean))].sort();
  maak('c1', { type: 'bar', data: { labels: jaren, datasets: ['Marvel', 'DC', 'Overig'].map(b => ({ label: b, backgroundColor: KLEUR[b], data: jaren.map(j => verschenen().filter(f => f.jaar === j && bronGroep(f.bron) === b).length) })) },
    options: { scales: { x: { stacked: true }, y: { stacked: true } } } });

  const pu = Object.entries(groep(v.filter(f => f.universum), f => f.universum)).map(([k, l]) => [k, Math.round(som(l, 'wereldwijd')), bronGroep(l[0].bron)]).sort((a, b) => b[1] - a[1]).slice(0, 10);
  maak('c2', { type: 'bar', data: { labels: pu.map(x => x[0]), datasets: [{ data: pu.map(x => x[1]), backgroundColor: pu.map(x => KLEUR[x[2]]), borderRadius: 4 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });

  const dec = [...new Set(v.map(f => Math.floor(f.jaar / 10) * 10))].sort().filter(d => d >= 1970);
  maak('c3', { type: 'bar', data: { labels: dec.map(d => d + 's'), datasets: ['Marvel', 'DC'].map(b => ({ label: b, backgroundColor: KLEUR[b], borderRadius: 4, data: dec.map(d => Math.round(som(v.filter(f => Math.floor(f.jaar / 10) * 10 === d && bronGroep(f.bron) === b), 'wereldwijd'))) })) } });

  maak('c4', { type: 'bar', data: { labels: ['1 ★', '2 ★', '3 ★', '4 ★', '5 ★'], datasets: [{ label: 'Gem. RT-score bij mijn rating', backgroundColor: '#ffd400', borderColor: '#111', borderWidth: 2, data: [1, 2, 3, 4, 5].map(n => Math.round(gem(beoordeeld.filter(f => f.rating === n), 'rt') ?? 0)) }] },
    options: { plugins: { legend: { display: false } }, scales: { y: { max: 100, title: { display: true, text: 'Gem. RT-score (%)' } } } } });

  const pnt = v.filter(f => f.budget && f.wereldwijd);
  maak('c5', { type: 'scatter', data: { datasets: ['Marvel', 'DC', 'Overig'].map(b => ({ label: b, backgroundColor: KLEUR[b] + 'cc', data: pnt.filter(f => bronGroep(f.bron) === b).map(f => ({ x: f.budget, y: f.wereldwijd, t: f.titel })) })) },
    options: { plugins: { tooltip: { callbacks: { label: c => `${c.raw.t}: budget ${geld(c.raw.x)}, opbrengst ${geld(c.raw.y)}` } } }, scales: { x: { title: { display: true, text: 'Budget (mln $)' } }, y: { title: { display: true, text: 'Wereldwijd (mln $)' } } } } });
}

/* ---------- Toevoegen ---------- */
function toevoegen() {
  $app.innerHTML = `<section style="margin-top:28px"><h1>Titel toevoegen</h1><p class="muted">Zoek op TMDb. Poster, trailer, cast en speelduur worden automatisch ingevuld.</p>
    <form id="zf" class="filters"><input type="search" name="q" placeholder="Bijv. Avengers: Doomsday" required><select name="type"><option value="movie">Film</option><option value="tv">Serie</option></select><button class="knop primair">Zoeken</button></form>
    <div id="zres"></div></section>`;
  document.getElementById('zf').onsubmit = async e => {
    e.preventDefault();
    const q = e.target.q.value, type = e.target.type.value, doel = document.getElementById('zres');
    doel.innerHTML = '<p class="muted">Zoeken…</p>';
    try {
      const res = (await tmdbZoek(q, null, type)).slice(0, 12);
      doel.innerHTML = res.length ? `<div class="tmdb-res">${res.map(r => `<button data-tid="${r.id}">${posterHtml({ poster: r.poster_path, titel: r.title || r.name, bron: '' }, 'w185')}
        <span class="ptitel">${esc(r.title || r.name)}</span><span class="muted">${esc((r.release_date || r.first_air_date || 'TBA').slice(0, 4))}${FILMS.some(f => f.tmdbId === r.id) ? ' · al in je lijst' : ''}</span></button>`).join('')}</div>` : '<p class="muted">Niets gevonden.</p>';
      doel.querySelectorAll('[data-tid]').forEach(b => b.onclick = async () => {
        const r = res.find(x => x.id == b.dataset.tid);
        const datum = r.release_date || r.first_air_date || null;
        const titel = r.title || r.name;
        const jaar = datum ? +datum.slice(0, 4) : null;
        let id = norm(titel).slice(0, 40) + '-' + (jaar || 'tba'); while (film(id)) id += 'x';
        const f = { id, titel, type: type === 'tv' ? 'serie' : 'film', jaar, release: datum, status: datum && datum <= VANDAAG ? 'verschenen' : 'aangekondigd',
          universum: '', deel: '', studio: '', bron: '', bezit: [], verlanglijst: false, rating: null, gezien: false, gezienOp: null, notitie: '',
          budget: null, openingVS: null, eindstandVS: null, wereldwijd: null, rt: null, tmdbType: type, volgorde: FILMS.length };
        Object.assign(f, await tmdbDetails(r.id, type));
        if (f.tmdbBudget) f.budget = f.tmdbBudget; if (f.tmdbOpbrengst) f.wereldwijd = f.tmdbOpbrengst;
        delete f.tmdbBudget; delete f.tmdbOpbrengst;
        await nieuw(f); toast('Toegevoegd. Vul nu universum en bron aan.'); location.hash = '#/bewerk/' + f.id;
      });
    } catch (err) { doel.innerHTML = `<p class="muted">TMDb gaf een fout: ${esc(err.message)}</p>`; }
  };
}

/* ---------- Beheer ---------- */
function beheer() {
  const zonder = FILMS.filter(f => !f.tmdbId);
  $app.innerHTML = `<section style="margin-top:28px"><h1>Beheer</h1>
    ${DEMO ? '<p class="label oranje">Demomodus: wijzigingen worden niet bewaard.</p>' : `<p class="muted">Ingelogd als ${esc(fb.auth.currentUser?.email)} · <a href="#" id="uit">Uitloggen</a></p>`}
    <div class="raster" style="margin-top:20px">
      <div class="blok"><h3>1. Startdata importeren</h3><p class="muted">Zet de ${FILMS.length ? 'opgeschoonde sheet' : 'opgeschoonde sheet (films.json)'} in je database. Doe dit één keer. Bestaande titels met dezelfde code worden overschreven.</p>
        <p>In de database: <b>${FILMS.length}</b> titels</p><button class="knop" id="imp">Importeer films.json</button></div>
      <div class="blok"><h3>2. Posters en trailers ophalen</h3><p class="muted">Koppelt elke titel zonder TMDb-gegevens automatisch aan de beste zoekmatch. Controleer daarna twijfelgevallen op de filmpagina.</p>
        <p>Nog te koppelen: <b id="nz">${zonder.length}</b></p><button class="knop" id="verr">Start ophalen</button><div class="voortgang"><div id="vb"></div></div><p class="muted" id="vt"></p></div>
      <div class="blok"><h3>3. Logo's voor de kast</h3><p class="muted">Haalt het titellogo op voor titels die al aan TMDb gekoppeld zijn.</p>
        <p>Zonder logo: <b id="nl">${FILMS.filter(f => f.tmdbId && f.logo === undefined).length}</b></p><button class="knop" id="logos">Logo's ophalen</button><div class="voortgang"><div id="lb"></div></div><p class="muted" id="lt"></p></div>
      <div class="blok"><h3>Back-up</h3><p class="muted">Download al je gegevens als JSON-bestand.</p><button class="knop" id="exp">Download back-up</button></div>
    </div></section>`;
  if (!DEMO) document.getElementById('uit').onclick = e => { e.preventDefault(); fb.signOut(fb.auth); };
  document.getElementById('imp').onclick = async () => {
    if (!confirm('films.json importeren in de database?')) return;
    const data = await (await fetch('films.json')).json();
    if (!DEMO) {
      for (let i = 0; i < data.length; i += 400) {
        const b = fb.writeBatch(fb.db);
        data.slice(i, i + 400).forEach(({ id, ...rest }) => b.set(fb.doc(fb.db, 'films', id), rest));
        await b.commit();
      }
    }
    await laad(); toast(`${data.length} titels geïmporteerd`); beheer();
  };
  document.getElementById('verr').onclick = async e => {
    e.target.disabled = true;
    const lijst = FILMS.filter(f => !f.tmdbId && !/^untitled/i.test(f.titel));
    let ok = 0, mis = [];
    for (let i = 0; i < lijst.length; i++) {
      const f = lijst[i];
      try { (await verrijk(f)) ? ok++ : mis.push(f.titel); } catch { mis.push(f.titel); }
      document.getElementById('vb').style.width = ((i + 1) / lijst.length * 100) + '%';
      document.getElementById('vt').textContent = `${i + 1}/${lijst.length} · ${f.titel}`;
      await new Promise(r => setTimeout(r, 120));
    }
    document.getElementById('vt').innerHTML = `${ok} gekoppeld. ${mis.length ? 'Niet gevonden: ' + esc(mis.join(', ')) : ''}`;
    document.getElementById('nz').textContent = FILMS.filter(f => !f.tmdbId).length;
    e.target.disabled = false;
  };
  document.getElementById('logos').onclick = async e => {
    e.target.disabled = true;
    const lijst = FILMS.filter(f => f.tmdbId && f.logo === undefined);
    let ok = 0;
    for (let i = 0; i < lijst.length; i++) {
      const f = lijst[i];
      try { const logo = await tmdbLogo(f); await bewaar(f, { logo }); if (logo) ok++; } catch {}
      document.getElementById('lb').style.width = ((i + 1) / lijst.length * 100) + '%';
      document.getElementById('lt').textContent = `${i + 1}/${lijst.length} · ${f.titel}`;
      await new Promise(r => setTimeout(r, 100));
    }
    document.getElementById('lt').textContent = `${ok} logo's gevonden, ${lijst.length - ok} titels zonder logo (die tonen de titel als tekst).`;
    e.target.disabled = false;
  };
  document.getElementById('exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(FILMS, null, 1)], { type: 'application/json' }));
    a.download = `superhelden-backup-${VANDAAG}.json`; a.click();
  };
}

/* ============ start ============ */
function inlogScherm(melding = '') {
  $app.innerHTML = `<div class="inlog"><div class="logo-s" style="margin:0 auto 16px;width:48px;height:48px;font-size:22px">S</div>
    <h1 style="font-size:24px">Superheldenfilms</h1><p class="muted" style="margin-bottom:24px">Log in met je Google-account.</p>
    ${melding ? `<p class="label oranje" style="margin-bottom:16px">${esc(melding)}</p>` : ''}
    <button class="knop primair" id="in">Inloggen met Google</button></div>`;
  document.getElementById('in').onclick = () => fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider()).catch(e => inlogScherm(e.message));
}

async function start() {
  if (DEMO) { await laad(); window.onhashchange = route; route(); return; }
  const V = '10.12.2', base = `https://www.gstatic.com/firebasejs/${V}`;
  const [app, auth, store] = await Promise.all([import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`)]);
  const fapp = app.initializeApp(FIREBASE);
  fb = { ...auth, ...store, auth: auth.getAuth(fapp), db: store.getFirestore(fapp) };
  fb.onAuthStateChanged(fb.auth, async user => {
    if (!user) return inlogScherm();
    if (user.email !== BEHEERDER) { await fb.signOut(fb.auth); return inlogScherm(`${user.email} heeft geen toegang.`); }
    $app.innerHTML = '<p class="laden">Films laden…</p>';
    try { await laad(); } catch (e) { $app.innerHTML = `<p class="laden">Kon de database niet lezen: ${esc(e.message)}. Staan de Firestore-regels goed?</p>`; return; }
    window.onhashchange = route;
    if (!FILMS.length && !location.hash.includes('beheer')) location.hash = '#/beheer';
    route();
  });
}

start();
