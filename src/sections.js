import './style.css';
import './pagenav.css';
import './sections.css';

const MODE = document.body.dataset.section; // 'gold' | 'affiliates'
const CFG = {
  gold: { file: './gold-ai.json', catKey: 'ai_category', empty: 'No projects match these filters.' },
  affiliates: { file: './affiliates.json', catKey: 'crypto_category', empty: 'No projects match these filters.' },
}[MODE];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : '–');
const isUrl = (u) => /^https?:\/\//i.test(String(u || ''));
const GOLD = '<svg class="goldtick" width="14" height="14" viewBox="0 0 24 24" aria-label="Gold verified" role="img"><path fill="#e2b719" d="M12 1.5l2.6 2.1 3.3-.4 1.2 3.1 2.9 1.6-.9 3.2.9 3.2-2.9 1.6-1.2 3.1-3.3-.4L12 20.7l-2.6-2.1-3.3.4-1.2-3.1L1.9 14.3l.9-3.2-.9-3.2 2.9-1.6 1.2-3.1 3.3.4z"/><path fill="#fff" d="M10.6 14.6l-2.3-2.3-1.3 1.3 3.6 3.6 6.4-6.4-1.3-1.3z"/></svg>';

let DATA = [];
const state = { q: '', cat: '', sort: MODE === 'gold' ? 'fasc' : 'aff' };

function webCell(u) {
  if (!isUrl(u)) return `<span class="muted">${esc(u || 'Not verified')}</span>`;
  const label = u.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return `<a href="${esc(u)}" target="_blank" rel="noopener" class="web">${esc(label.length > 34 ? label.slice(0, 32) + '…' : label)}</a>`;
}
function eng(p) {
  return (p.recent_posts || []).map((e) => `${e.likes ?? '–'}`).join(' / ') || '–';
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = DATA.filter((p) => {
    if (state.cat && p[CFG.catKey] !== state.cat) return false;
    if (!q) return true;
    return [p.name, p.handle, p.bio, p[CFG.catKey], p.website, p.location].some((v) => String(v || '').toLowerCase().includes(q));
  });
  const s = state.sort;
  list = list.slice().sort((a, b) => {
    if (s === 'fasc') return a.followers - b.followers;
    if (s === 'fdesc') return b.followers - a.followers;
    if (s === 'aff') return (b.affiliates_count || 0) - (a.affiliates_count || 0) || a.followers - b.followers;
    if (s === 'recent') return String(b.last_post_iso || '').localeCompare(String(a.last_post_iso || ''));
    if (s === 'name') return a.name.localeCompare(b.name);
    return 0;
  });
  return list;
}

function renderCats() {
  const counts = new Map();
  DATA.forEach((p) => counts.set(p[CFG.catKey], (counts.get(p[CFG.catKey]) || 0) + 1));
  const cats = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  $('cats').innerHTML = [`<button class="pill" type="button" data-cat="" aria-pressed="${state.cat === ''}">All <span class="n">${DATA.length}</span></button>`]
    .concat(cats.map(([c, n]) => `<button class="pill" type="button" data-cat="${esc(c)}" aria-pressed="${state.cat === c}">${esc(c)} <span class="n">${n}</span></button>`)).join('');
}

function renderStats() {
  const fs = DATA.map((p) => p.followers);
  const parts = [
    [`<b>${DATA.length}</b>`, MODE === 'gold' ? 'Gold tick AI projects' : 'Potential affiliate projects'],
    [`<b>${fmt(Math.min(...fs))}–${fmt(Math.max(...fs))}</b>`, 'Followers range'],
  ];
  if (MODE === 'affiliates') {
    const a = DATA.map((p) => p.affiliates_count);
    parts.push([`<b>${fmt(Math.min(...a))}–${fmt(Math.max(...a))}</b>`, 'Affiliated accounts']);
    parts.push([`<b>${fmt(a.reduce((x, y) => x + y, 0))}</b>`, 'Affiliates total']);
  } else {
    parts.push([`<b>${new Set(DATA.map((p) => p.ai_category)).size}</b>`, 'AI categories']);
  }
  parts.push([`<b>${esc(DATA[0]?.verified_on || '')}</b>`, 'Badges & counts checked']);
  $('stats').innerHTML = parts.map(([b, l]) => `<div class="stat">${b}<span>${l}</span></div>`).join('');
}

function render() {
  const list = filtered();
  $('count').textContent = `${list.length} of ${DATA.length} projects`;
  $('empty').hidden = list.length > 0;
  $('rows').innerHTML = list.map((p, i) => `<tr tabindex="0" data-h="${esc(p.handle)}">
      <td class="c-rank"><span class="rank">${i + 1}</span></td>
      <td><div class="pname">${esc(p.name)} ${GOLD}</div><a class="handle" href="${esc(p.profile_url)}" target="_blank" rel="noopener">${esc(p.handle)}</a></td>
      <td class="num">${fmt(p.followers)}</td>
      ${MODE === 'affiliates' ? `<td class="num"><b>${fmt(p.affiliates_count)}</b></td>` : ''}
      <td><span class="cat-tag">${esc(p[CFG.catKey])}</span></td>
      <td>${webCell(p.website)}</td>
      <td><span class="date">${esc(p.last_post_date)}</span></td>
      <td class="num"><span class="eng">${esc(eng(p))}</span></td>
      <td class="c-copy"><button class="copy" type="button" data-copy="${esc(p.handle)}" aria-label="Copy ${esc(p.handle)}" title="Copy handle"><svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M11 5V3.5A1.5 1.5 0 009.5 2h-6A1.5 1.5 0 002 3.5v6A1.5 1.5 0 003.5 11H5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></button></td>
    </tr>`).join('');
  $('cards').innerHTML = list.map((p, i) => `<li class="card" tabindex="0" data-h="${esc(p.handle)}">
      <div class="card-top"><div><div class="pname">${i + 1}. ${esc(p.name)} ${GOLD}</div><a class="handle" href="${esc(p.profile_url)}" target="_blank" rel="noopener">${esc(p.handle)}</a></div><div class="num">${fmt(p.followers)} followers</div></div>
      <div class="card-meta"><span>${esc(p[CFG.catKey])}</span>${MODE === 'affiliates' ? `<span><span class="k">Affiliates</span> ${fmt(p.affiliates_count)}</span>` : ''}<span><span class="k">Last post</span> ${esc(p.last_post_date)}</span></div>
    </li>`).join('');
}

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 1600); }
async function copy(text) { try { await navigator.clipboard.writeText(text); toast(`Copied ${text}`); } catch { toast(text); } }

let lastFocus = null;
function openDrawer(h) {
  const p = DATA.find((x) => x.handle === h); if (!p) return;
  lastFocus = document.activeElement;
  $('d-kicker').innerHTML = `${GOLD} Gold tick · ${esc(p[CFG.catKey])}`;
  $('d-title').innerHTML = `${esc(p.name)} <a class="handle" href="${esc(p.profile_url)}" target="_blank" rel="noopener">${esc(p.handle)}</a>`;
  const fld = (k, v) => `<div class="fld"><div></div><div><div class="k">${k}</div><div class="v">${v}</div></div></div>`;
  const posts = (p.recent_posts || []).map((e) => `<div class="post"><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.date)}</a> · ${e.likes ?? '–'} likes · ${e.replies ?? '–'} replies · ${e.reposts ?? '–'} reposts · ${e.views ?? '–'} views<div class="ptext">${esc(e.text)}</div></div>`).join('') || '<span class="muted">No posts shown on the public profile.</span>';
  $('d-body').innerHTML =
    fld('Followers', fmt(p.followers)) +
    (MODE === 'affiliates' ? fld('Affiliated accounts', fmt(p.affiliates_count)) : '') +
    fld('Badge', `${GOLD} ${esc(p.badge)} (verified_type Business)`) +
    fld(MODE === 'gold' ? 'AI category' : 'Crypto category', esc(p[CFG.catKey])) +
    fld('Website', webCell(p.website)) +
    fld('Location', esc(p.location)) +
    fld('Joined X', esc(p.joined)) +
    fld('Bio', esc(p.bio).replace(/\n/g, '<br>') || '<span class="muted">–</span>') +
    fld('Last post', esc(p.last_post_date)) +
    fld('Recent posts', posts) +
    fld('Checked', `${esc(p.verified_on)} on the public X profile`);
  $('scrim').hidden = false; $('drawer').hidden = false;
  requestAnimationFrame(() => $('drawer').classList.add('open'));
  $('d-close').focus();
}
function closeDrawer() {
  $('drawer').classList.remove('open'); $('scrim').hidden = true;
  setTimeout(() => { $('drawer').hidden = true; }, 180);
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

function exportCsv() {
  const cols = MODE === 'gold'
    ? ['name', 'handle', 'profile_url', 'followers', 'badge', 'ai_category', 'website', 'location', 'joined', 'last_post_date', 'bio']
    : ['name', 'handle', 'profile_url', 'followers', 'affiliates_count', 'badge', 'crypto_category', 'website', 'location', 'joined', 'last_post_date', 'bio'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(',')].concat(filtered().map((p) => cols.map((c) => q(p[c])).join(','))).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = MODE === 'gold' ? 'gold-tick-ai-projects.csv' : 'potential-affiliate-projects.csv';
  a.click(); URL.revokeObjectURL(a.href);
}

function bind() {
  $('q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
  $('sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
  $('cats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; state.cat = b.dataset.cat; renderCats(); render(); });
  $('reset').addEventListener('click', () => { state.q = ''; state.cat = ''; state.sort = MODE === 'gold' ? 'fasc' : 'aff'; $('q').value = ''; $('sort').value = state.sort; renderCats(); render(); });
  $('export').addEventListener('click', exportCsv);
  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) { e.stopPropagation(); copy(c.dataset.copy); return; }
    if (e.target.closest('a')) return;
    const row = e.target.closest('[data-h]');
    if (row) openDrawer(row.dataset.h);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('drawer').hidden) closeDrawer();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-h]')) { e.preventDefault(); openDrawer(e.target.dataset.h); }
  });
  $('d-close').addEventListener('click', closeDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  $('theme').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t; localStorage.setItem('theme', t);
  });
}

async function main() {
  bind();
  try {
    const r = await fetch(CFG.file, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    DATA = await r.json();
  } catch (e) {
    $('count').textContent = 'Could not load the data. Please reload.';
    return;
  }
  $('sort').value = state.sort;
  renderStats(); renderCats(); render();
}
main();
