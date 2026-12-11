import './style.css';
import './pagenav.css';
import './memecoins.css';

const API = 'https://api.dexscreener.com';
const LOW = 3000;
const HIGH = 10000;
const REFRESH_S = 30;
const CHAIN_NAMES = {
  solana: 'Solana', base: 'Base', bsc: 'BNB Chain', ethereum: 'Ethereum', robinhood: 'Robinhood Chain',
  arbitrum: 'Arbitrum', polygon: 'Polygon', pulsechain: 'PulseChain', cronos: 'Cronos', scroll: 'Scroll',
  tron: 'Tron', avalanche: 'Avalanche', sui: 'Sui', ton: 'TON', hyperevm: 'HyperEVM', abstract: 'Abstract',
  blast: 'Blast', optimism: 'Optimism', sonic: 'Sonic', berachain: 'Berachain', stable: 'Stable',
};

const $ = (id) => document.getElementById(id);
const els = {
  stats: $('stats'), q: $('q'), chain: $('chain'), sort: $('sort'), inrange: $('inrange'), both: $('both'),
  reset: $('reset'), rows: $('rows'), cards: $('cards'), empty: $('empty'), count: $('count'),
  dot: $('live-dot'), status: $('live-status'), next: $('live-next'), auto: $('auto'), refresh: $('refresh'),
  scan: $('scan'), scanNote: $('scan-note'), toast: $('toast'), exportBtn: $('export'),
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const keyOf = (chain, addr) => `${chain}|${String(addr || '').startsWith('0x') ? String(addr).toLowerCase() : addr}`;
const chainName = (c) => CHAIN_NAMES[c] || (c ? c[0].toUpperCase() + c.slice(1) : 'Unknown');
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

function usd(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '–';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e5) return '$' + Math.round(n / 1e3) + 'k';
  return '$' + Math.round(n).toLocaleString('en-US');
}
function pct(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '<span class="muted">–</span>';
  const cls = n > 0 ? 'up' : n < 0 ? 'down' : '';
  return `<span class="chg ${cls}">${n > 0 ? '+' : ''}${n.toFixed(n >= 100 || n <= -100 ? 0 : 1)}%</span>`;
}
const timeStr = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

let toastT;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => els.toast.classList.remove('show'), 1600);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
  toast(`Copied ${text}`);
}

// ---- state ----
let COINS = [];            // entries from memecoins.json plus any found by the live scan
const LIVE = new Map();    // key -> live snapshot
const MISSING = new Set(); // keys DexScreener returned no pairs for on the last refresh
const state = { q: '', chain: '', sort: 'mcap-desc', inrange: false, both: false };
let lastUpdated = null;
let nextAt = 0;
let refreshing = false;
let lastError = '';

// Pick the pair where this token is the base token and liquidity is highest.
function bestPair(pairs, chain, addr) {
  const a = String(addr).toLowerCase();
  const mine = (pairs || []).filter((p) => p && p.chainId === chain && String(p.baseToken?.address || '').toLowerCase() === a);
  if (!mine.length) return null;
  return mine.reduce((best, p) => ((p.liquidity?.usd || 0) > (best.liquidity?.usd || 0) ? p : best), mine[0]);
}

function socialsFrom(info) {
  const s = info?.socials || [];
  const pick = (types) => {
    const hit = s.find((l) => types.includes(String(l.type || '').toLowerCase()) && safeUrl(l.url));
    return hit ? hit.url : '';
  };
  let x = pick(['twitter', 'x']);
  let tg = pick(['telegram']);
  // Some tokens only put their socials in the websites list.
  for (const w of info?.websites || []) {
    const u = safeUrl(w.url);
    if (!u) continue;
    if (!x && /^https?:\/\/(www\.)?(x|twitter)\.com\//i.test(u)) x = u;
    if (!tg && /^https?:\/\/(www\.)?(t|telegram)\.me\//i.test(u)) tg = u;
  }
  // DexScreener sometimes stores "x.com/@handle", which X does not resolve.
  x = x.replace(/^(https?:\/\/(?:www\.)?(?:x|twitter)\.com\/)@/i, '$1');
  const site = (info?.websites || []).map((w) => safeUrl(w.url))
    .find((u) => u && !/^https?:\/\/(www\.)?((x|twitter)\.com|(t|telegram)\.me)\//i.test(u)) || '';
  return { x, tg, site };
}

async function getJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function snapshot(p) {
  const mc = typeof p.marketCap === 'number' ? p.marketCap : (typeof p.fdv === 'number' ? p.fdv : null);
  return {
    mcap: mc,
    mcapIsFdv: typeof p.marketCap !== 'number' && typeof p.fdv === 'number',
    change24h: typeof p.priceChange?.h24 === 'number' ? p.priceChange.h24 : null,
    liquidity: typeof p.liquidity?.usd === 'number' ? p.liquidity.usd : (p.dexId === 'pumpfun' ? 0 : null),
    volume24h: typeof p.volume?.h24 === 'number' ? p.volume.h24 : null,
    txns24h: (p.txns?.h24?.buys || 0) + (p.txns?.h24?.sells || 0),
    pairAddress: p.pairAddress || '',
    dexUrl: p.url || '',
    dexId: p.dexId || '',
    name: p.baseToken?.name || '',
    symbol: p.baseToken?.symbol || '',
    image: p.info?.imageUrl || '',
    socials: socialsFrom(p.info),
    at: Date.now(),
  };
}

// Fetch live pair data for a list of coins, chunked by chain (max 30 addresses per call).
async function fetchLive(coins) {
  const byChain = new Map();
  coins.forEach((c) => {
    if (!byChain.has(c.chainId)) byChain.set(c.chainId, []);
    byChain.get(c.chainId).push(c.tokenAddress);
  });
  const jobs = [];
  for (const [chain, addrs] of byChain) {
    const uniq = [...new Set(addrs)];
    for (let i = 0; i < uniq.length; i += 30) {
      const chunk = uniq.slice(i, i + 30);
      jobs.push(
        getJson(`${API}/tokens/v1/${encodeURIComponent(chain)}/${chunk.map(encodeURIComponent).join(',')}`)
          .then((pairs) => ({ chain, chunk, pairs: Array.isArray(pairs) ? pairs : [] }))
          .catch((e) => ({ chain, chunk, error: e })),
      );
    }
  }
  return Promise.all(jobs);
}

function applyResults(results) {
  let ok = 0, failed = 0;
  for (const r of results) {
    if (r.error) { failed++; continue; }
    ok++;
    for (const addr of r.chunk) {
      const k = keyOf(r.chain, addr);
      const p = bestPair(r.pairs, r.chain, addr);
      if (p) { LIVE.set(k, snapshot(p)); MISSING.delete(k); }
      else MISSING.add(k);
    }
  }
  return { ok, failed };
}

function view(c) {
  const k = keyOf(c.chainId, c.tokenAddress);
  const l = LIVE.get(k);
  const mcap = l ? l.mcap : (typeof c.initial_mcap === 'number' ? c.initial_mcap : null);
  let status = 'na';
  if (MISSING.has(k) && !l) status = 'gone';
  else if (typeof mcap === 'number') status = mcap < LOW ? 'below' : mcap > HIGH ? 'above' : 'in';
  return {
    k, live: !!l, mcap, status,
    change24h: l ? l.change24h : null,
    liquidity: l ? l.liquidity : c.liquidity_usd,
    volume24h: l ? l.volume24h : c.volume_24h,
    x: c.x_url || l?.socials.x || '',
    tg: c.telegram_url || l?.socials.tg || '',
    dex: c.dexUrl || l?.dexUrl || `https://dexscreener.com/${c.chainId}/${c.tokenAddress}`,
    img: c.image_url || l?.image || '',
  };
}

const STATUS_LABEL = { in: 'In $3k–$10k', above: 'Above $10k', below: 'Below $3k', na: 'No mcap', gone: 'No pair data' };
const badge = (s) => `<span class="badge ${s === 'gone' ? 'na' : s}">${STATUS_LABEL[s]}</span>`;

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = COINS.map((c) => ({ c, v: view(c) }));
  if (q) list = list.filter(({ c, v }) => [c.name, c.symbol, c.tokenAddress, c.chainId, chainName(c.chainId), v.x, v.tg].some((s) => String(s || '').toLowerCase().includes(q)));
  if (state.chain) list = list.filter(({ c }) => c.chainId === state.chain);
  if (state.inrange) list = list.filter(({ v }) => v.status === 'in');
  if (state.both) list = list.filter(({ v }) => v.x && v.tg);
  const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
  const sorters = {
    'mcap-desc': (a, b) => num(b.v.mcap, -1) - num(a.v.mcap, -1),
    'mcap-asc': (a, b) => num(a.v.mcap, Infinity) - num(b.v.mcap, Infinity),
    'vol-desc': (a, b) => num(b.v.volume24h, -1) - num(a.v.volume24h, -1),
    'chg-desc': (a, b) => num(b.v.change24h, -Infinity) - num(a.v.change24h, -Infinity),
    'chg-asc': (a, b) => num(a.v.change24h, Infinity) - num(b.v.change24h, Infinity),
    'liq-desc': (a, b) => num(b.v.liquidity, -1) - num(a.v.liquidity, -1),
  };
  list.sort(sorters[state.sort] || sorters['mcap-desc']);
  return list;
}

const copyIcon = '<svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="8.5" height="8.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 5V3.5A1.5 1.5 0 009 2H3.5A1.5 1.5 0 002 3.5V9a1.5 1.5 0 001.5 1.5H5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
const short = (a) => (a && a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-4)}` : a || '');

function imgHtml(c, v) {
  const src = safeUrl(v.img);
  const ph = esc(String(c.symbol || c.name || '?').slice(0, 2).toUpperCase());
  return src
    ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:'${ph.replace(/'/g, '')}'}))" />`
    : `<span class="ph">${ph}</span>`;
}
function socialHtml(v) {
  const x = safeUrl(v.x), tg = safeUrl(v.tg);
  return `<div class="socials">${x ? `<a class="sl" href="${esc(x)}" target="_blank" rel="noopener noreferrer">X</a>` : '<span class="sl none" title="No X link listed on DexScreener">No X</span>'}` +
    `${tg ? `<a class="sl" href="${esc(tg)}" target="_blank" rel="noopener noreferrer">Telegram</a>` : '<span class="sl none" title="No Telegram link listed on DexScreener">No TG</span>'}</div>`;
}
function nameHtml(c) {
  return `<div class="tok">${imgHtml(c, view(c))}<div class="nm"><b>${esc(c.name || c.symbol)}${c.scanned ? '<span class="new">New</span>' : ''}</b><span>$${esc(c.symbol || '')}</span></div></div>`;
}
const mcapHtml = (c, v) => `<span class="mcap">${usd(v.mcap)}${v.live ? '' : '<small>at scan</small>'}</span>`;

function renderStats() {
  const vs = COINS.map(view);
  const n = (s) => vs.filter((v) => v.status === s).length;
  const both = COINS.filter((c) => { const v = view(c); return v.x && v.tg; }).length;
  const chains = new Set(COINS.map((c) => c.chainId)).size;
  const items = [
    [COINS.length, 'Listed'],
    [n('in'), 'In $3k–$10k now'],
    [n('above'), 'Above $10k'],
    [n('below'), 'Below $3k'],
    [both, 'Have X & TG'],
    [chains, 'Chains'],
  ];
  els.stats.innerHTML = items.map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');
}

function renderChains() {
  const counts = new Map();
  COINS.forEach((c) => counts.set(c.chainId, (counts.get(c.chainId) || 0) + 1));
  const cur = state.chain;
  els.chain.innerHTML = `<option value="">All chains (${COINS.length})</option>` +
    [...counts].sort((a, b) => b[1] - a[1]).map(([c, n]) => `<option value="${esc(c)}">${esc(chainName(c))} (${n})</option>`).join('');
  els.chain.value = counts.has(cur) ? cur : '';
  state.chain = els.chain.value;
}

function render() {
  const list = filtered();
  els.rows.innerHTML = list.map(({ c, v }, i) => `<tr>
      <td><span class="rank">${i + 1}</span></td>
      <td>${nameHtml(c)}</td>
      <td><span class="chain-badge">${esc(chainName(c.chainId))}</span></td>
      <td class="num">${mcapHtml(c, v)}</td>
      <td>${badge(v.status)}</td>
      <td class="num">${pct(v.change24h)}</td>
      <td class="num"><span class="eng">${usd(v.liquidity)}</span></td>
      <td class="num"><span class="eng">${usd(v.volume24h)}</span></td>
      <td>${socialHtml(v)}</td>
      <td><span class="ca"><code title="${esc(c.tokenAddress)}">${esc(short(c.tokenAddress))}</code><button class="copy" type="button" data-copy="${esc(c.tokenAddress)}" aria-label="Copy contract address" title="Copy contract address">${copyIcon}</button></span></td>
      <td><a class="lnk" href="${esc(v.dex)}" target="_blank" rel="noopener noreferrer">DexScreener ↗</a></td>
    </tr>`).join('');
  els.cards.innerHTML = list.map(({ c, v }) => `<li class="card">
      <div class="card-top">
        ${nameHtml(c)}
        <div class="right"><span class="mcap">${usd(v.mcap)}</span>${badge(v.status)}</div>
      </div>
      <div class="card-meta"><span class="chain-badge">${esc(chainName(c.chainId))}</span><span>24h ${pct(v.change24h)}</span>${c.scanned ? '<span>Found by live scan</span>' : ''}</div>
      <div class="m-stats">
        <div><span class="k">Liquidity</span><span class="v">${usd(v.liquidity)}</span></div>
        <div><span class="k">24h volume</span><span class="v">${usd(v.volume24h)}</span></div>
        <div><span class="k">Mcap at scan</span><span class="v">${usd(c.initial_mcap)}</span></div>
        <div><span class="k">Contract</span><span class="v">${esc(short(c.tokenAddress))}</span></div>
      </div>
      <div class="m-links">${socialHtml(v)}
        <button class="sl" type="button" data-copy="${esc(c.tokenAddress)}">Copy CA</button>
        <a class="sl" href="${esc(v.dex)}" target="_blank" rel="noopener noreferrer">DexScreener ↗</a>
      </div>
    </li>`).join('');
  els.empty.hidden = list.length > 0;
  els.count.textContent = `${list.length} of ${COINS.length} memecoins shown`;
  renderStats();
}

function renderLive() {
  els.dot.className = 'dot' + (refreshing ? ' busy' : lastError ? ' err' : lastUpdated ? ' ok' : '');
  if (refreshing) els.status.textContent = 'Updating from DexScreener…';
  else if (lastError) els.status.textContent = `${lastError}${lastUpdated ? ` · last good update ${timeStr(lastUpdated)} WAT` : ''}`;
  else if (lastUpdated) els.status.textContent = `Live · last updated ${timeStr(lastUpdated)} WAT`;
  else els.status.textContent = 'Waiting for live data…';
  if (!els.auto.checked) els.next.textContent = 'Auto-refresh paused';
  else if (nextAt) els.next.textContent = `Next refresh in ${Math.max(0, Math.ceil((nextAt - Date.now()) / 1000))}s`;
  else els.next.textContent = '';
  els.refresh.disabled = refreshing;
}

async function refreshLive() {
  if (refreshing || !COINS.length) return;
  refreshing = true;
  renderLive();
  try {
    const res = await fetchLive(COINS);
    const { ok, failed } = applyResults(res);
    if (ok) { lastUpdated = new Date(); lastError = failed ? `Live update partly failed (${failed} request${failed > 1 ? 's' : ''})` : ''; }
    else lastError = 'Could not reach DexScreener, retrying';
  } catch (e) {
    lastError = 'Could not reach DexScreener, retrying';
  }
  refreshing = false;
  nextAt = Date.now() + REFRESH_S * 1000;
  render();
  renderLive();
}

// ---- Scan new tokens straight from DexScreener in the browser ----
async function scanNew() {
  els.scan.disabled = true;
  els.scanNote.hidden = false;
  els.scanNote.textContent = 'Scanning latest DexScreener token profiles, boosts and community takeovers…';
  try {
    const feeds = await Promise.all(['token-profiles/latest/v1', 'token-boosts/latest/v1', 'token-boosts/top/v1', 'community-takeovers/latest/v1']
      .map((ep) => getJson(`${API}/${ep}`).catch(() => [])));
    const known = new Set(COINS.map((c) => keyOf(c.chainId, c.tokenAddress)));
    const cand = new Map();
    feeds.flat().forEach((t) => {
      if (!t?.chainId || !t?.tokenAddress) return;
      const k = keyOf(t.chainId, t.tokenAddress);
      if (!known.has(k) && !cand.has(k)) cand.set(k, { chainId: t.chainId, tokenAddress: t.tokenAddress });
    });
    const results = await fetchLive([...cand.values()]);
    const found = [];
    let checked = 0;
    for (const r of results) {
      if (r.error) continue;
      for (const addr of r.chunk) {
        checked++;
        const p = bestPair(r.pairs, r.chain, addr);
        if (!p) continue;
        const s = snapshot(p);
        const active = (s.liquidity || 0) > 0 || (s.volume24h || 0) > 0 || s.txns24h > 0;
        if (typeof s.mcap !== 'number' || s.mcap < LOW || s.mcap > HIGH) continue;
        if (!s.socials.x && !s.socials.tg) continue;
        if (!active) continue;
        const k = keyOf(r.chain, addr);
        LIVE.set(k, s);
        found.push({
          name: s.name, symbol: s.symbol, chainId: r.chain, tokenAddress: addr, pairAddress: s.pairAddress,
          dexUrl: s.dexUrl || `https://dexscreener.com/${r.chain}/${addr}`,
          x_url: s.socials.x, telegram_url: s.socials.tg, website_url: s.socials.site, image_url: s.image,
          initial_mcap: s.mcap, liquidity_usd: s.liquidity, volume_24h: s.volume24h,
          discovered_at: new Date().toISOString(), scanned: true,
        });
      }
    }
    COINS = COINS.concat(found);
    renderChains();
    render();
    const both = found.filter((c) => c.x_url && c.telegram_url).length;
    els.scanNote.textContent = found.length
      ? `Scan checked ${checked} new tokens from DexScreener's latest feeds and added ${found.length} in the $3k–$10k range with X or Telegram (${both} with both). New finds are marked “New” and stay on this page until you reload.`
      : `Scan checked ${checked} new tokens from DexScreener's latest feeds. None are in the $3k–$10k range with an X or Telegram link right now. Try again in a few minutes.`;
  } catch (e) {
    els.scanNote.textContent = 'The DexScreener scan failed. Please try again shortly.';
  }
  els.scan.disabled = false;
}

function exportCsv() {
  const list = filtered();
  const cols = ['name', 'symbol', 'chain', 'live_mcap', 'status', 'change_24h', 'liquidity_usd', 'volume_24h', 'x_url', 'telegram_url', 'dexscreener_url', 'token_address'];
  const cell = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.join(',')].concat(list.map(({ c, v }) => [c.name, c.symbol, chainName(c.chainId), v.mcap ?? '', STATUS_LABEL[v.status],
    v.change24h ?? '', v.liquidity ?? '', v.volume24h ?? '', v.x, v.tg, v.dex, c.tokenAddress].map(cell).join(',')));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'memecoins.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exported ${list.length} rows`);
}

function bind() {
  els.q.addEventListener('input', () => { state.q = els.q.value; render(); });
  els.chain.addEventListener('change', () => { state.chain = els.chain.value; render(); });
  els.sort.addEventListener('change', () => { state.sort = els.sort.value; render(); });
  els.inrange.addEventListener('change', () => { state.inrange = els.inrange.checked; render(); });
  els.both.addEventListener('change', () => { state.both = els.both.checked; render(); });
  els.reset.addEventListener('click', () => {
    Object.assign(state, { q: '', chain: '', sort: 'mcap-desc', inrange: false, both: false });
    els.q.value = ''; els.chain.value = ''; els.sort.value = 'mcap-desc'; els.inrange.checked = false; els.both.checked = false;
    render();
  });
  els.refresh.addEventListener('click', () => refreshLive());
  els.scan.addEventListener('click', () => scanNew());
  els.auto.addEventListener('change', () => { nextAt = Date.now() + REFRESH_S * 1000; renderLive(); });
  els.exportBtn.addEventListener('click', exportCsv);
  const onCopy = (e) => { const b = e.target.closest('[data-copy]'); if (b) copyText(b.dataset.copy); };
  els.rows.addEventListener('click', onCopy);
  els.cards.addEventListener('click', onCopy);
  $('theme').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    localStorage.setItem('theme', t);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); els.q.focus(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && els.auto.checked && Date.now() >= nextAt) refreshLive();
  });
  setInterval(() => {
    if (els.auto.checked && !refreshing && nextAt && Date.now() >= nextAt && !document.hidden) refreshLive();
    renderLive();
  }, 1000);
}

async function load() {
  els.count.textContent = 'Loading…';
  bind();
  try {
    const d = await getJson('/memecoins.json');
    COINS = (Array.isArray(d) ? d : d.memecoins || []).filter((c) => c && c.chainId && c.tokenAddress);
  } catch (e) {
    els.count.textContent = 'Could not load memecoins.json';
    return;
  }
  renderChains();
  render();
  renderLive();
  await refreshLive();
}

load();
