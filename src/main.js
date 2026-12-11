import './style.css';
import './pagenav.css';

const CATEGORIES = [
  [1, 'Perps & derivatives', 'Perpetual futures & derivatives exchanges'],
  [2, 'Exchanges', 'Centralized & decentralized exchanges'],
  [3, 'Trading bots', 'Trading bots & automated trading tools'],
  [4, 'Terminals', 'Trading terminals & on-chain trading interfaces'],
  [5, 'Casinos & prediction', 'Casinos, sportsbooks & prediction markets'],
  [6, 'DeFi & yield', 'DeFi, lending, yield & liquidity'],
  [7, 'Launchpads', 'Launchpads & token launch infrastructure'],
  [8, 'Wallets & analytics', 'Wallets, trackers, analytics & emerging tools'],
  [9, 'Ecosystem', 'Blockchain ecosystem projects'],
  [10, 'Cards & Packs', 'Crypto Cards & Packs'],
];

// Chain strings are free text, so the filter groups them by keyword.
const CHAIN_GROUPS = [
  ['Solana', /solana|pump\.fun|raydium/i],
  ['Base', /\bbase\b/i],
  ['Ethereum', /ethereum|\beth\b|vyper/i],
  ['BNB Chain', /bnb|\bbsc\b/i],
  ['Arbitrum', /arbitrum/i],
  ['Sui', /\bsui\b/i],
  ['Hyperliquid', /hyperliquid|hypercore/i],
  ['Elysium', /elysium/i],
  ['Robinhood Chain', /robinhood/i],
  ['Starknet', /starknet/i],
  ['Multi-chain', /multi/i],
];

const $ = (id) => document.getElementById(id);
const els = {
  stats: $('stats'), cats: $('cats'), q: $('q'), chain: $('chain'), tier: $('tier'), batch: $('batch'),
  fmin: $('fmin'), fmax: $('fmax'), sort: $('sort'), reset: $('reset'), rows: $('rows'), cards: $('cards'),
  empty: $('empty'), count: $('count'), drawer: $('drawer'), scrim: $('scrim'), dBody: $('d-body'),
  dTitle: $('d-title'), dKicker: $('d-kicker'), toast: $('toast'),
};

let DATA = [];
let META = null;
const state = { cat: 0, q: '', chain: '', tier: '', batch: '', fmin: 50, fmax: 999, sort: 'rank' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : esc(n));
const isUrl = (s) => /^https?:\/\//i.test(String(s || '').trim());

// Linkify URLs, bare domains with paths, and @handles without changing the text itself.
function linkify(text) {
  const src = String(text ?? '');
  const re = /(https?:\/\/[^\s·,;)]+)|\b((?:t\.me|github\.com|linktr\.ee|discord\.gg)\/[^\s·,;)]+)|(^|[^\w@/.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_…])/g;
  let out = '', last = 0, m;
  while ((m = re.exec(src))) {
    out += esc(src.slice(last, m.index));
    if (m[1]) out += `<a href="${esc(m[1])}" target="_blank" rel="noopener">${esc(m[1])}</a>`;
    else if (m[2]) out += `<a href="https://${esc(m[2])}" target="_blank" rel="noopener">${esc(m[2])}</a>`;
    else out += `${esc(m[3])}<a href="https://x.com/${esc(m[4])}" target="_blank" rel="noopener">@${esc(m[4])}</a>`;
    last = re.lastIndex;
  }
  return out + esc(src.slice(last));
}

const catLabel = (p) => (CATEGORIES.find((c) => c[0] === p.category_id) || [0, p.category])[1];
const chainGroups = (p) => {
  const g = CHAIN_GROUPS.filter(([, re]) => re.test(p.chain || '')).map(([n]) => n);
  if (!g.length) g.push(/^not verified/i.test(p.chain || '') ? 'Not verified' : 'Other');
  return g;
};
const totals = (p) => (p.engagement || []).reduce((a, e) => [a[0] + (e.likes || 0), a[1] + (e.replies || 0), a[2] + (e.reposts || 0)], [0, 0, 0]);
const avgLikes = (p) => {
  if (typeof p.avg_likes === 'number') return p.avg_likes;
  const e = p.engagement || [];
  return e.length ? totals(p)[0] / e.length : 0;
};
const postTime = (p) => Date.parse(p.last_post_iso || '') || 0;
const shortDate = (p) => {
  const t = postTime(p);
  if (!t) return esc(p.last_post_date || 'Not verified');
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Africa/Lagos' });
};
const rankOf = (p) => (typeof p.priority_rank === 'number' ? p.priority_rank : 1e9);

const COPY_ICON = '<svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M11 5V3.5A1.5 1.5 0 009.5 2h-6A1.5 1.5 0 002 3.5v6A1.5 1.5 0 003.5 11H5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

function matches(p, ignoreCat = false) {
  if (!ignoreCat && state.cat && p.category_id !== state.cat) return false;
  if (state.tier && p.priority_tier !== state.tier) return false;
  if (state.batch && String(p.batch) !== state.batch) return false;
  if (state.chain && !chainGroups(p).includes(state.chain)) return false;
  if (p.followers < state.fmin || p.followers > state.fmax) return false;
  if (state.q) {
    const hay = [p.name, p.handle, p.chain, p.building_evidence, p.why_potential_client, p.category, p.bio].join(' ').toLowerCase();
    if (!state.q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

const SORTS = {
  rank: (a, b) => rankOf(a) - rankOf(b),
  likes: (a, b) => avgLikes(a) - avgLikes(b) || rankOf(a) - rankOf(b),
  fasc: (a, b) => a.followers - b.followers,
  fdesc: (a, b) => b.followers - a.followers,
  recent: (a, b) => postTime(b) - postTime(a),
};

function filtered() {
  return DATA.filter((p) => matches(p)).sort(SORTS[state.sort] || SORTS.rank);
}

function renderStats() {
  const cats = new Set(DATA.map((p) => p.category_id)).size;
  const tierA = DATA.filter((p) => p.priority_tier === 'A').length;
  const batches = new Set(DATA.map((p) => p.batch)).size;
  let updated = 'Not available';
  if (META && META.built_at) {
    updated = new Date(META.built_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' }) + ' WAT';
  }
  const s = [[fmt(DATA.length), 'Verified prospects'], [fmt(tierA), 'Tier A'], [`${cats}/${CATEGORIES.length}`, 'Categories'], [fmt(batches), 'Batches'], [esc(updated), 'Last updated']];
  els.stats.innerHTML = s.map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
}

function renderCats() {
  const base = DATA.filter((p) => matches(p, true));
  const pills = [[0, 'All', base.length]].concat(CATEGORIES.map(([id, label]) => [id, label, base.filter((p) => p.category_id === id).length]));
  els.cats.innerHTML = pills.map(([id, label, n]) => {
    const full = id ? CATEGORIES.find((c) => c[0] === id)[2] : 'All categories';
    return `<button type="button" class="pill" data-cat="${id}" aria-pressed="${state.cat === id}" title="${esc(full)}">${esc(label)}<span class="n">${n}</span></button>`;
  }).join('');
}

function engCell(p) {
  const [l, r, rp] = totals(p);
  return `<span class="eng" title="Last ${(p.engagement || []).length} posts: ${l} likes, ${r} replies, ${rp} reposts">${l}<span class="sep">/</span>${r}<span class="sep">/</span>${rp}</span>`;
}

function renderList() {
  const list = filtered();
  els.count.textContent = `${list.length} of ${DATA.length} prospects`;
  els.empty.hidden = list.length > 0;
  els.rows.innerHTML = list.map((p) => `
    <tr data-h="${esc(p.handle)}" tabindex="0">
      <td><span class="rank"><span class="tier ${esc(p.priority_tier)}">${esc(p.priority_tier || '–')}</span>${esc(p.priority_rank ?? '')}</span></td>
      <td><div class="pname">${esc(p.name)}</div><a class="handle" href="${esc(p.profile_url)}" target="_blank" rel="noopener" data-stop>${esc(p.handle)}</a></td>
      <td class="num">${fmt(p.followers)}</td>
      <td><span class="cat-tag">${esc(catLabel(p))}</span></td>
      <td><span class="clip muted" title="${esc(p.chain)}">${esc(p.chain)}</span></td>
      <td><span class="date" title="${esc(p.last_post_date)}">${shortDate(p)}</span></td>
      <td class="num">${engCell(p)}</td>
      <td><span class="clip" title="${esc(p.contact_route)}">${esc(p.contact_route)}</span></td>
      <td><button class="copy" type="button" data-copy="${esc(p.handle)}" aria-label="Copy ${esc(p.handle)}" title="Copy handle">${COPY_ICON}</button></td>
    </tr>`).join('');
  els.cards.innerHTML = list.map((p) => `
    <li class="card" data-h="${esc(p.handle)}" tabindex="0">
      <div class="card-top">
        <div>
          <div class="pname">${esc(p.name)}</div>
          <a class="handle" href="${esc(p.profile_url)}" target="_blank" rel="noopener" data-stop>${esc(p.handle)}</a>
        </div>
        <div class="rank"><span class="tier ${esc(p.priority_tier)}">${esc(p.priority_tier || '–')}</span>${esc(p.priority_rank ?? '')}
          <button class="copy" type="button" data-copy="${esc(p.handle)}" aria-label="Copy ${esc(p.handle)}">${COPY_ICON}</button></div>
      </div>
      <div class="card-meta">
        <span><span class="k">Followers</span> <span class="mono">${fmt(p.followers)}</span></span>
        <span><span class="k">L/R/RP</span> ${engCell(p)}</span>
        <span><span class="k">Last</span> <span class="date">${shortDate(p)}</span></span>
      </div>
      <div class="card-meta"><span>${esc(catLabel(p))}</span><span class="muted">${esc(p.chain)}</span></div>
      <div class="card-meta"><span class="clip">${esc(p.contact_route)}</span></div>
    </li>`).join('');
}

function render() { renderCats(); renderList(); }

function field(i, label, html) {
  return `<div class="fld"><span class="i">${String(i).padStart(2, '0')}</span><span class="l">${label}</span><div class="v">${html}</div></div>`;
}

function openDrawer(handle, push = true) {
  const p = DATA.find((x) => x.handle === handle);
  if (!p) return;
  els.dKicker.innerHTML = `<span class="tier ${esc(p.priority_tier)}">${esc(p.priority_tier || '–')}</span>Rank ${esc(p.priority_rank ?? '–')} · Batch ${esc(p.batch ?? '–')}`;
  els.dTitle.textContent = p.name;
  const posts = (p.engagement || []).map((e, i) => `<tr>
      <td>${isUrl(e.url) ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">Post ${i + 1}</a>` : `Post ${i + 1}`} <span class="muted">${esc(e.date)}</span></td>
      <td>${fmt(e.likes)}</td><td>${fmt(e.replies)}</td><td>${fmt(e.reposts)}</td><td>${e.views != null ? fmt(e.views) : '–'}</td></tr>`).join('');
  const site = isUrl(p.website) ? `<a href="${esc(p.website)}" target="_blank" rel="noopener">${esc(p.website)}</a>` : esc(p.website);
  els.dBody.innerHTML = [
    field(1, 'Project name', esc(p.name)),
    field(2, 'Official X account', `<a href="${esc(p.profile_url)}" target="_blank" rel="noopener">${esc(p.handle)}</a> <span class="muted">${esc(p.profile_url)}</span>${p.bio ? `<div class="bio">${linkify(p.bio)}</div>` : ''}`),
    field(3, 'Followers', `<span class="big">${fmt(p.followers)}</span>`),
    field(4, 'Category', esc(p.category)),
    field(5, 'Blockchain / ecosystem', esc(p.chain)),
    field(6, 'Website or app', site),
    field(7, 'Most recent X post', `<span class="mono">${esc(p.last_post_date)}</span>`),
    field(8, `Last ${(p.engagement || []).length} posts`, posts ? `<table class="posts"><thead><tr><th>Post</th><th>Likes</th><th>Replies</th><th>Reposts</th><th>Views</th></tr></thead><tbody>${posts}</tbody></table>` : 'Not verified'),
    field(9, 'Why engagement is low', esc(p.why_low_engagement)),
    field(10, 'Evidence of building', linkify(p.building_evidence)),
    field(11, 'Founder / key team', linkify(p.founder)),
    field(12, 'Best contact route', linkify(p.contact_route)),
    field(13, 'Why a potential paid client', esc(p.why_potential_client)),
  ].join('');
  els.dBody.scrollTop = 0;
  els.scrim.hidden = false;
  els.drawer.hidden = false;
  document.body.classList.add('locked');
  requestAnimationFrame(() => els.drawer.classList.add('open'));
  if (push) history.replaceState(null, '', '#' + encodeURIComponent(p.handle.replace(/^@/, '')));
  $('d-close').focus();
}

let lastFocus = null;
function closeDrawer() {
  els.drawer.classList.remove('open');
  els.scrim.hidden = true;
  document.body.classList.remove('locked');
  setTimeout(() => { if (!els.drawer.classList.contains('open')) els.drawer.hidden = true; }, 200);
  history.replaceState(null, '', location.pathname + location.search);
  if (lastFocus) lastFocus.focus();
}

let toastT;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => els.toast.classList.remove('show'), 1400);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    document.execCommand('copy'); t.remove();
  }
  toast(`Copied ${text}`);
}

function exportCsv() {
  const list = filtered();
  const max = Math.max(3, ...list.map((p) => (p.engagement || []).length));
  const head = ['priority_rank', 'priority_tier', 'batch', 'name', 'handle', 'profile_url', 'followers', 'category', 'chain', 'website', 'last_post_date', 'avg_likes'];
  for (let i = 1; i <= max; i++) head.push(`post${i}_date`, `post${i}_url`, `post${i}_likes`, `post${i}_replies`, `post${i}_reposts`, `post${i}_views`);
  head.push('why_low_engagement', 'building_evidence', 'founder', 'contact_route', 'why_potential_client');
  const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = list.map((p) => {
    const r = [p.priority_rank, p.priority_tier, p.batch, p.name, p.handle, p.profile_url, p.followers, p.category, p.chain, p.website, p.last_post_date, p.avg_likes];
    for (let i = 0; i < max; i++) { const e = (p.engagement || [])[i] || {}; r.push(e.date, e.url, e.likes, e.replies, e.reposts, e.views); }
    r.push(p.why_low_engagement, p.building_evidence, p.founder, p.contact_route, p.why_potential_client);
    return r.map(cell).join(',');
  });
  const blob = new Blob(['\ufeff' + [head.join(','), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `web3-prospects-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exported ${list.length} rows`);
}

function initControls() {
  const chains = new Map();
  DATA.forEach((p) => chainGroups(p).forEach((g) => chains.set(g, (chains.get(g) || 0) + 1)));
  const order = CHAIN_GROUPS.map(([n]) => n).concat(['Other', 'Not verified']);
  els.chain.innerHTML = '<option value="">All</option>' + order.filter((n) => chains.has(n)).map((n) => `<option value="${esc(n)}">${esc(n)} (${chains.get(n)})</option>`).join('');
  const batches = [...new Set(DATA.map((p) => p.batch))].sort((a, b) => a - b);
  els.batch.innerHTML = '<option value="">All</option>' + batches.map((b) => `<option value="${esc(b)}">Batch ${esc(b)}</option>`).join('');

  let qT;
  els.q.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { state.q = els.q.value.trim().toLowerCase(); render(); }, 60); });
  for (const k of ['chain', 'tier', 'batch', 'sort']) els[k].addEventListener('change', () => { state[k] = els[k].value; render(); });
  for (const k of ['fmin', 'fmax']) els[k].addEventListener('input', () => {
    const v = parseInt(els[k].value, 10);
    state[k] = Number.isFinite(v) ? v : (k === 'fmin' ? 0 : Infinity);
    render();
  });
  els.reset.addEventListener('click', () => {
    Object.assign(state, { cat: 0, q: '', chain: '', tier: '', batch: '', fmin: 50, fmax: 999, sort: 'rank' });
    els.q.value = ''; els.chain.value = ''; els.tier.value = ''; els.batch.value = ''; els.sort.value = 'rank';
    els.fmin.value = 50; els.fmax.value = 999;
    render();
  });
  els.cats.addEventListener('click', (e) => {
    const b = e.target.closest('.pill'); if (!b) return;
    state.cat = Number(b.dataset.cat); render();
  });

  const onPick = (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) { e.stopPropagation(); copy(c.dataset.copy); return; }
    if (e.target.closest('[data-stop]')) return;
    const row = e.target.closest('[data-h]');
    if (row) { lastFocus = row; openDrawer(row.dataset.h); }
  };
  const onKey = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.closest('button, a')) return;
    const row = e.target.closest('[data-h]');
    if (row) { e.preventDefault(); lastFocus = row; openDrawer(row.dataset.h); }
  };
  [els.rows, els.cards].forEach((el) => { el.addEventListener('click', onPick); el.addEventListener('keydown', onKey); });

  $('d-close').addEventListener('click', closeDrawer);
  els.scrim.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.drawer.hidden) closeDrawer();
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && els.drawer.hidden) { e.preventDefault(); els.q.focus(); }
  });
  $('export').addEventListener('click', exportCsv);
  $('theme').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    localStorage.setItem('theme', t);
  });
}

async function load() {
  els.count.textContent = 'Loading…';
  try {
    const [d, m] = await Promise.all([
      fetch('/prospects.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch('/meta.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    DATA = Array.isArray(d) ? d : [];
    META = m;
  } catch (e) {
    els.count.textContent = 'Could not load prospects.json';
    return;
  }
  renderStats();
  initControls();
  render();
  const h = decodeURIComponent(location.hash.slice(1));
  if (h) openDrawer('@' + h.replace(/^@/, ''), false);
}

load();
