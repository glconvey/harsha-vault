// ============================================================
//  HARSHA VAULT — Complete App Logic with Cross-Device Sync
//  Offline-first: localStorage → syncs to PHP/SQLite backend
//  No login required — uses a shareable Vault Key
// ============================================================

// ── STATE ─────────────────────────────────────────────────────
let displayCurrency = 'INR';
let currentTab      = 'home';
let fxRate          = 55.40;
let deferredInstallPrompt = null;

// Sync state
let vaultKey   = '';          // e.g. "ABCD-1234-XY78"
let apiBaseUrl = '';          // PHP API URL (set via window.HV_API_URL or auto-detected)
let syncStatus = 'idle';      // idle | syncing | synced | error | offline
let lastSyncAt = '';
let syncTimer  = null;
let pendingSync = false;

let allData = {
  accounts:     [],
  loans:        [],
  transactions: [],
  investments:  [],
  insurances:   [],
  budgets:      []
};

// ── API URL DETECTION ─────────────────────────────────────────
function getApiUrl() {
  // 1. Injected by PHP host (index.php sets window.HV_API_URL)
  if (window.HV_API_URL) return window.HV_API_URL;
  // 2. Auto-detect: same origin, /static/api.php or /api.php
  const origin = window.location.origin;
  const path   = window.location.pathname.replace(/\/[^/]*$/, '');
  // Try to detect if we're on PHP hosting
  if (window.location.pathname.endsWith('.php')) {
    return origin + path + '/api.php';
  }
  // Cloudflare/Node deployment — no PHP backend
  return '';
}

// ── LOCAL STORAGE ─────────────────────────────────────────────
const LS = {
  DATA:     'hv_data',
  CURRENCY: 'hv_currency',
  FX:       'hv_fx',
  VAULT:    'hv_vault_key',
  API:      'hv_api_url',
  SYNC_AT:  'hv_last_sync',
};

function saveLocal() {
  localStorage.setItem(LS.DATA, JSON.stringify(allData));
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(LS.DATA);
    if (raw) allData = { ...allData, ...JSON.parse(raw) };
  } catch(e) {}
  displayCurrency = localStorage.getItem(LS.CURRENCY) || 'INR';
  fxRate          = parseFloat(localStorage.getItem(LS.FX) || '55.40');
  vaultKey        = localStorage.getItem(LS.VAULT)   || '';
  lastSyncAt      = localStorage.getItem(LS.SYNC_AT) || '';
  apiBaseUrl      = localStorage.getItem(LS.API)     || getApiUrl();
}

// Persists a change immediately to localStorage, then queues a sync
function saveData() {
  saveLocal();
  queueSync();
}

// ── ID GENERATOR ──────────────────────────────────────────────
function nextId(arr) {
  if (!arr || arr.length === 0) return 1;
  return Math.max(...arr.map(x => parseInt(x.id) || 0)) + 1;
}

// ── CURRENCY HELPERS ──────────────────────────────────────────
function toINR(val, curr) { return curr === 'NZD' ? val * fxRate : val; }
function toDisplay(inrVal) { return displayCurrency === 'NZD' ? inrVal / fxRate : inrVal; }

function fmt(inrVal) {
  const v   = toDisplay(inrVal);
  const sym = displayCurrency === 'NZD' ? 'NZ$' : '₹';
  if (Math.abs(v) >= 1e7) return sym + (v/1e7).toFixed(2) + 'Cr';
  if (Math.abs(v) >= 1e5) return sym + (v/1e5).toFixed(2) + 'L';
  if (Math.abs(v) >= 1e3) return sym + (v/1e3).toFixed(1) + 'K';
  return sym + v.toFixed(2);
}
function fmtPlain(inrVal) {
  const v   = toDisplay(inrVal);
  const sym = displayCurrency === 'NZD' ? 'NZ$' : '₹';
  return sym + Math.abs(v).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function fmtRaw(val) {
  const sym = displayCurrency === 'NZD' ? 'NZ$' : '₹';
  return sym + Math.abs(val).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function esc(s) {
  return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function today() { return new Date().toISOString().split('T')[0]; }

// ── EMOJI HELPERS ─────────────────────────────────────────────
function getAccountEmoji(acc) {
  if (acc.type === 'cc') return '💳';
  if (acc.currency === 'NZD') return '🥝';
  const n = (acc.name||'').toLowerCase();
  if (n.includes('sbi'))     return '🏛️';
  if (n.includes('hdfc'))    return '🏦';
  if (n.includes('axis'))    return '💼';
  if (n.includes('amazon'))  return '📦';
  if (n.includes('fi'))      return '📱';
  if (n.includes('niyo'))    return '🌐';
  if (n.includes('jupiter')) return '🪐';
  if (n.includes('paytm'))   return '📲';
  if (n.includes('icici'))   return '🏢';
  if (n.includes('kotak'))   return '🏪';
  if (n.includes('cash'))    return '💵';
  return '🏦';
}
function getCategoryEmoji(cat) {
  const m = { 'Food':'🍔','Groceries':'🛒','Transport':'🚗','Fuel':'⛽',
    'Shopping':'🛍️','Entertainment':'🎬','Health':'💊','Education':'📚',
    'Utilities':'💡','Rent':'🏠','Salary':'💼','Investment':'📈',
    'Travel':'✈️','Dining':'🍽️','Subscription':'🔄','Insurance':'🛡️',
    'EMI':'📅','Transfer':'🔀','Other':'📌' };
  return m[cat] || '📌';
}
function getInvestEmoji(type) {
  const m = { 'Mutual Fund':'📊','Stocks':'📈','FD':'🏦','Gold':'🥇',
    'PPF':'📋','NPS':'🏛️','Crypto':'₿','Real Estate':'🏘️',
    'Bonds':'📜','ETF':'📉','Other':'💰' };
  return m[type] || '💰';
}

// ── NET POSITION ──────────────────────────────────────────────
function netPosition() {
  let cash=0, ccExp=0, owe=0, lent=0;
  (allData.accounts||[]).forEach(a => {
    if (a.type==='bank') cash  += toINR(parseFloat(a.balance||0), a.currency);
    else                 ccExp += toINR(parseFloat(a.expense||0), a.currency);
  });
  (allData.loans||[]).forEach(l => {
    if (l.loan_type==='owed') owe  += toINR(parseFloat(l.outstanding||0), l.currency);
    else                      lent += toINR(parseFloat(l.outstanding||0), l.currency);
  });
  const invest = (allData.investments||[]).reduce(
    (s,i) => s + toINR(parseFloat(i.current_value||0), i.currency||'INR'), 0);
  return { cash, ccExp, owe, lent, invest, net: cash - ccExp - owe + lent };
}

// ══════════════════════════════════════════════════════════════
//  SYNC ENGINE — Offline-first, vault-key based
// ══════════════════════════════════════════════════════════════

// Generate a new vault key: XXXX-XXXX-XXXX (uppercase alphanum)
function generateVaultKey() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () => Array.from({length:4}, () => chars[Math.floor(Math.random()*chars.length)]).join('');
  return `${seg()}-${seg()}-${seg()}`;
}

function setSyncStatus(status, msg = '') {
  syncStatus = status;
  const badge = document.getElementById('syncStatusBadge');
  const icon  = document.getElementById('syncIcon');
  if (!badge || !icon) return;

  badge.className = 'sync-badge sync-' + status;
  const icons = { idle:'☁️', syncing:'🔄', synced:'✅', error:'⚠️', offline:'📴', nokey:'🔑' };
  icon.textContent = icons[status] || '☁️';
  badge.title = msg || { idle:'Tap to set up sync', syncing:'Syncing…', synced:'Synced · ' + lastSyncAt,
    error:'Sync error — tap to retry', offline:'Offline', nokey:'No vault key — tap to set up sync' }[status] || '';
}

// Queue a debounced sync (waits 1.5 s after last change)
function queueSync() {
  pendingSync = true;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(doSync, 1500);
}

async function doSync() {
  if (!vaultKey || !apiBaseUrl) {
    setSyncStatus('nokey', 'No vault key — tap to set up sync');
    return;
  }
  if (!navigator.onLine) { setSyncStatus('offline', 'Offline — data saved locally'); return; }

  setSyncStatus('syncing', 'Syncing…');
  try {
    const resp = await fetch(apiBaseUrl + '?action=push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Vault-Key': vaultKey },
      body: JSON.stringify(allData),
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const json = await resp.json();
    if (json.error) throw new Error(json.error);

    lastSyncAt = new Date().toLocaleTimeString();
    localStorage.setItem(LS.SYNC_AT, lastSyncAt);
    pendingSync = false;
    setSyncStatus('synced', 'Synced at ' + lastSyncAt);
  } catch(e) {
    setSyncStatus('error', 'Sync error: ' + e.message);
  }
}

// Pull latest data from server (full pull)
async function pullFromServer(showNotice = true) {
  if (!vaultKey || !apiBaseUrl) return false;
  if (!navigator.onLine) { setSyncStatus('offline'); return false; }

  setSyncStatus('syncing', 'Pulling data…');
  try {
    const resp = await fetch(
      apiBaseUrl + '?action=pull_all&vault_key=' + encodeURIComponent(vaultKey),
      { headers: { 'X-Vault-Key': vaultKey } }
    );
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const json = await resp.json();
    if (json.error) throw new Error(json.error);

    // Merge server data — server wins for cross-device sync
    const serverData = json.data || {};
    const types = ['accounts','loans','transactions','investments','insurances','budgets'];
    types.forEach(type => {
      if (Array.isArray(serverData[type]) && serverData[type].length > 0) {
        // Merge: combine local + server, server record wins on same id
        const serverById = {};
        serverData[type].forEach(r => { serverById[r.id] = r; });
        const localOnly = (allData[type]||[]).filter(r => !serverById[r.id]);
        allData[type] = [...Object.values(serverById), ...localOnly];
      }
    });

    saveLocal();
    lastSyncAt = new Date().toLocaleTimeString();
    localStorage.setItem(LS.SYNC_AT, lastSyncAt);
    setSyncStatus('synced', 'Synced at ' + lastSyncAt);
    renderTab(currentTab);
    if (showNotice) showToast('Data synced from server', '☁️');
    return true;
  } catch(e) {
    setSyncStatus('error', 'Pull error: ' + e.message);
    return false;
  }
}

// ── NAVIGATION ────────────────────────────────────────────────
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + tab)?.classList.add('active');
  document.querySelectorAll('#sidebarNav .nav-item, #bottomNav .nav-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll(`[data-tab="${tab}"]`).forEach(n => n.classList.add('active'));
  updateFab();
  renderTab(tab);
}

function updateFab() {
  const fab = document.getElementById('fab');
  if (currentTab === 'home') fab.classList.add('hidden');
  else fab.classList.remove('hidden');
}

function fabClick() {
  switch (currentTab) {
    case 'banks':  openModal('add-account', { defaultType:'bank' }); break;
    case 'cards':  openModal('add-account', { defaultType:'cc' });   break;
    case 'loans':  openModal('add-loan');        break;
    case 'invest': openModal('add-investment');  break;
    case 'insure': openModal('add-insurance');   break;
    case 'budget': openModal('add-budget');      break;
    default:       openModal('add-transaction'); break;
  }
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', () => switchTab(item.dataset.tab));
});

// ── CURRENCY TOGGLE ───────────────────────────────────────────
function toggleCurrency() {
  displayCurrency = displayCurrency === 'INR' ? 'NZD' : 'INR';
  localStorage.setItem(LS.CURRENCY, displayCurrency);
  document.getElementById('pillINR').classList.toggle('active', displayCurrency === 'INR');
  document.getElementById('pillNZD').classList.toggle('active', displayCurrency === 'NZD');
  renderTab(currentTab);
}

// ── TOAST ─────────────────────────────────────────────────────
function showToast(msg, emoji = '✅') {
  const t = document.getElementById('toast');
  t.textContent = emoji + ' ' + msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2400);
}

// ── MODAL ─────────────────────────────────────────────────────
function openModal(type, data = null) {
  document.getElementById('modalContent').innerHTML = getModalHTML(type, data);
  document.getElementById('modalOverlay').classList.add('show');
  bindSegControls();
  bindModalSave(type, data);
  setTimeout(() => {
    const first = document.querySelector('#modalContent .form-input');
    if (first) first.focus();
  }, 360);
}

function closeModal(e) {
  if (e && e.target !== document.getElementById('modalOverlay')) return;
  document.getElementById('modalOverlay').classList.remove('show');
}
function closeModalDirect() {
  document.getElementById('modalOverlay').classList.remove('show');
}

function bindSegControls() {
  document.querySelectorAll('#modalContent .seg-control').forEach(seg => {
    seg.querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', function() {
        this.parentElement.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
      });
    });
  });
}

function getSegVal(id) {
  const seg = document.getElementById(id);
  if (!seg) return '';
  const active = seg.querySelector('.seg-btn.active');
  return active ? active.dataset.val : '';
}

// ══════════════════════════════════════════════════════════════
//  MODAL HTML
// ══════════════════════════════════════════════════════════════
function getModalHTML(type, data) {
  const d = data || {};

  // ── ADD / EDIT ACCOUNT ────────────────────────────────────
  if (type === 'add-account') {
    const defType = d.defaultType || 'bank';
    return `
    <div class="modal-title">${d.id ? 'Edit' : 'Add'} Account</div>
    <div class="form-group"><label class="form-label">Account Name</label>
      <input class="form-input" id="mf-name" placeholder="e.g. SBI Savings, HDFC CC" value="${esc(d.name||'')}"></div>
    <div class="form-group"><label class="form-label">Type</label>
      <div class="seg-control" id="mf-type-seg">
        <span class="seg-btn ${defType==='bank'?'active':''}" data-val="bank">🏦 Bank</span>
        <span class="seg-btn ${defType==='cc'?'active':''}" data-val="cc">💳 Credit Card</span>
      </div></div>
    <div class="form-group"><label class="form-label">Currency</label>
      <div class="seg-control" id="mf-curr-seg">
        <span class="seg-btn ${(d.currency||'INR')==='INR'?'active':''}" data-val="INR">₹ INR</span>
        <span class="seg-btn ${d.currency==='NZD'?'active':''}" data-val="NZD">NZ$</span>
      </div></div>
    <div id="mf-bank-fields">
      <div class="form-group"><label class="form-label">Balance</label>
        <input class="form-input mono" id="mf-balance" type="number" value="${d.balance||0}" placeholder="0"></div>
    </div>
    <div id="mf-cc-fields" style="display:none">
      <div class="form-group"><label class="form-label">Credit Limit</label>
        <input class="form-input mono" id="mf-limit" type="number" value="${d.credit_limit||0}" placeholder="0"></div>
      <div class="form-group"><label class="form-label">Current Expense (Outstanding)</label>
        <input class="form-input mono" id="mf-expense" type="number" value="${d.expense||0}" placeholder="0"></div>
    </div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Account</button>`;
  }

  // ── ADD TRANSACTION ───────────────────────────────────────
  if (type === 'add-transaction') {
    const accOpts = (allData.accounts||[]).map(a =>
      `<option value="${a.id}">${esc(a.name)} (${a.currency})</option>`).join('');
    const cats = ['Food','Groceries','Transport','Fuel','Shopping','Entertainment','Health',
      'Education','Utilities','Rent','Salary','Investment','Travel','Dining','Subscription','Insurance','EMI','Transfer','Other'];
    const catOpts = cats.map(c =>
      `<option value="${c}" ${d.category===c?'selected':''}>${getCategoryEmoji(c)} ${c}</option>`).join('');
    return `
    <div class="modal-title">Add Transaction</div>
    <div class="form-group"><label class="form-label">Account</label>
      <select class="form-select" id="mf-tacc">${accOpts}</select></div>
    <div class="form-group"><label class="form-label">Type</label>
      <div class="seg-control" id="mf-ttype-seg">
        <span class="seg-btn active" data-val="debit">🔴 Debit</span>
        <span class="seg-btn" data-val="credit">🟢 Credit</span>
      </div></div>
    <div class="form-group"><label class="form-label">Amount</label>
      <input class="form-input mono" id="mf-tamount" type="number" placeholder="0" min="0"></div>
    <div class="form-group"><label class="form-label">Category</label>
      <select class="form-select" id="mf-tcat">${catOpts}</select></div>
    <div class="form-group"><label class="form-label">Description</label>
      <input class="form-input" id="mf-tdesc" placeholder="What was this for?" value="${esc(d.description||'')}"></div>
    <div class="form-group"><label class="form-label">Date</label>
      <input class="form-input" id="mf-tdate" type="date" value="${d.date||today()}"></div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Transaction</button>`;
  }

  // ── ADD / EDIT LOAN ───────────────────────────────────────
  if (type === 'add-loan') {
    const lt = d.loan_type || 'owed';
    return `
    <div class="modal-title">${d.id ? 'Edit' : 'Add'} Loan</div>
    <div class="form-group"><label class="form-label">Person / Bank Name</label>
      <input class="form-input" id="mf-lname" placeholder="e.g. Home Loan - SBI" value="${esc(d.name||'')}"></div>
    <div class="form-group"><label class="form-label">Type</label>
      <div class="seg-control" id="mf-ltype-seg">
        <span class="seg-btn ${lt==='owed'?'active':''}" data-val="owed">💸 I Owe</span>
        <span class="seg-btn ${lt==='lent'?'active':''}" data-val="lent">🤲 I Lent</span>
      </div></div>
    <div class="form-group"><label class="form-label">Currency</label>
      <div class="seg-control" id="mf-lcurr-seg">
        <span class="seg-btn ${(d.currency||'INR')==='INR'?'active':''}" data-val="INR">₹ INR</span>
        <span class="seg-btn ${d.currency==='NZD'?'active':''}" data-val="NZD">NZ$</span>
      </div></div>
    <div class="form-group"><label class="form-label">Principal Amount</label>
      <input class="form-input mono" id="mf-lprincipal" type="number" placeholder="0" value="${d.principal||0}"></div>
    <div class="form-group"><label class="form-label">Outstanding Balance</label>
      <input class="form-input mono" id="mf-loutstanding" type="number" placeholder="0" value="${d.outstanding||0}"></div>
    <div class="form-group"><label class="form-label">Interest Rate (% p.a.)</label>
      <input class="form-input mono" id="mf-lrate" type="number" placeholder="0" step="0.1" value="${d.rate||0}"></div>
    <div class="form-group"><label class="form-label">Monthly EMI</label>
      <input class="form-input mono" id="mf-lemi" type="number" placeholder="0" value="${d.emi||0}"></div>
    <div class="form-group"><label class="form-label">Notes</label>
      <input class="form-input" id="mf-lnotes" placeholder="Optional notes" value="${esc(d.notes||'')}"></div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Loan</button>`;
  }

  // ── ADD / EDIT INVESTMENT ─────────────────────────────────
  if (type === 'add-investment') {
    const itypes = ['Mutual Fund','Stocks','FD','Gold','PPF','NPS','Crypto','Real Estate','Bonds','ETF','Other'];
    const typeOpts = itypes.map(t =>
      `<option value="${t}" ${d.inv_type===t?'selected':''}>${getInvestEmoji(t)} ${t}</option>`).join('');
    return `
    <div class="modal-title">${d.id ? 'Edit' : 'Add'} Investment</div>
    <div class="form-group"><label class="form-label">Name</label>
      <input class="form-input" id="mf-iname" placeholder="e.g. Nifty 50 Index Fund" value="${esc(d.name||'')}"></div>
    <div class="form-group"><label class="form-label">Type</label>
      <select class="form-select" id="mf-itype">${typeOpts}</select></div>
    <div class="form-group"><label class="form-label">Currency</label>
      <div class="seg-control" id="mf-icurr-seg">
        <span class="seg-btn ${(d.currency||'INR')==='INR'?'active':''}" data-val="INR">₹ INR</span>
        <span class="seg-btn ${d.currency==='NZD'?'active':''}" data-val="NZD">NZ$</span>
      </div></div>
    <div class="form-group"><label class="form-label">Invested Amount</label>
      <input class="form-input mono" id="mf-iinvested" type="number" placeholder="0" value="${d.invested||0}"></div>
    <div class="form-group"><label class="form-label">Current Value</label>
      <input class="form-input mono" id="mf-icurrent" type="number" placeholder="0" value="${d.current_value||0}"></div>
    <div class="form-group"><label class="form-label">Platform / Broker</label>
      <input class="form-input" id="mf-iplatform" placeholder="e.g. Zerodha, Groww" value="${esc(d.platform||'')}"></div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Investment</button>`;
  }

  // ── ADD / EDIT INSURANCE ──────────────────────────────────
  if (type === 'add-insurance') {
    const itypes = ['Life','Health','Vehicle','Term','ULIP','Home','Travel','Other'];
    const typeOpts = itypes.map(t =>
      `<option value="${t}" ${d.ins_type===t?'selected':''}>${t}</option>`).join('');
    return `
    <div class="modal-title">${d.id ? 'Edit' : 'Add'} Insurance</div>
    <div class="form-group"><label class="form-label">Policy Name</label>
      <input class="form-input" id="mf-insname" placeholder="e.g. LIC Jeevan Umang" value="${esc(d.name||'')}"></div>
    <div class="form-group"><label class="form-label">Type</label>
      <select class="form-select" id="mf-instype">${typeOpts}</select></div>
    <div class="form-group"><label class="form-label">Insurer</label>
      <input class="form-input" id="mf-insurer" placeholder="e.g. LIC, HDFC ERGO" value="${esc(d.insurer||'')}"></div>
    <div class="form-group"><label class="form-label">Sum Assured</label>
      <input class="form-input mono" id="mf-inssum" type="number" placeholder="0" value="${d.sum_assured||0}"></div>
    <div class="form-group"><label class="form-label">Annual Premium</label>
      <input class="form-input mono" id="mf-inspremium" type="number" placeholder="0" value="${d.premium||0}"></div>
    <div class="form-group"><label class="form-label">Next Due Date</label>
      <input class="form-input" id="mf-insdue" type="date" value="${d.due_date||today()}"></div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Insurance</button>`;
  }

  // ── ADD BUDGET ────────────────────────────────────────────
  if (type === 'add-budget') {
    const cats = ['Food','Groceries','Transport','Fuel','Shopping','Entertainment','Health',
      'Education','Utilities','Rent','Travel','Dining','Subscription','Other'];
    const catOpts = cats.map(c =>
      `<option value="${c}" ${d.category===c?'selected':''}>${getCategoryEmoji(c)} ${c}</option>`).join('');
    const months = [];
    for (let i=0; i<12; i++) {
      const d2 = new Date(); d2.setMonth(d2.getMonth()+i);
      const val = d2.toISOString().slice(0,7);
      months.push(`<option value="${val}">${d2.toLocaleString('default',{month:'long',year:'numeric'})}</option>`);
    }
    return `
    <div class="modal-title">${d.id ? 'Edit' : 'Add'} Budget</div>
    <div class="form-group"><label class="form-label">Category</label>
      <select class="form-select" id="mf-bcat">${catOpts}</select></div>
    <div class="form-group"><label class="form-label">Month</label>
      <select class="form-select" id="mf-bmonth">${months}</select></div>
    <div class="form-group"><label class="form-label">Budget Amount (₹)</label>
      <input class="form-input mono" id="mf-bamount" type="number" placeholder="0" value="${d.amount||0}"></div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Budget</button>`;
  }

  // ── FX RATE ───────────────────────────────────────────────
  if (type === 'set-fx') {
    return `
    <div class="modal-title">⚙️ FX Rate Settings</div>
    <div class="form-group"><label class="form-label">1 NZD = ? INR</label>
      <input class="form-input mono" id="mf-fx" type="number" step="0.01" value="${fxRate}"></div>
    <p style="font-size:12px;color:var(--text3);margin-bottom:12px">Used for INR ↔ NZD conversion across all sections.</p>
    <button class="btn btn-gold" style="width:100%;margin-top:4px" id="mf-save">💾 Update Rate</button>`;
  }

  // ── SYNC SETTINGS ─────────────────────────────────────────
  if (type === 'sync-settings') {
    const hasApi  = !!apiBaseUrl;
    const hasKey  = !!vaultKey;
    const apiNote = hasApi
      ? `<div style="font-size:11px;color:var(--green);margin-top:4px">✅ API: ${esc(apiBaseUrl)}</div>`
      : `<div style="font-size:11px;color:var(--orange);margin-top:4px">⚠️ No PHP backend detected. Set the API URL below to enable sync.</div>`;
    return `
    <div class="modal-title">☁️ Cross-Device Sync</div>

    <div class="sync-info-box">
      <div style="font-size:13px;font-weight:700;color:var(--gold);margin-bottom:6px">How it works</div>
      <div style="font-size:12px;color:var(--text2);line-height:1.6">
        Your data is saved locally on this device. Set a <strong style="color:var(--text)">Vault Key</strong>
        to sync across multiple devices — no login required.<br><br>
        Share the same Vault Key on all your devices to keep data in sync.
        The key is like a password — keep it private.
      </div>
    </div>

    <div class="form-group" style="margin-top:14px">
      <label class="form-label">Your Vault Key</label>
      <div style="display:flex;gap:8px">
        <input class="form-input mono" id="mf-vkey" placeholder="XXXX-XXXX-XXXX"
          value="${esc(vaultKey)}" style="flex:1;text-transform:uppercase;letter-spacing:.12em">
        <button class="btn btn-outline btn-sm" style="flex-shrink:0" onclick="
          document.getElementById('mf-vkey').value='${generateVaultKey()}'">🎲 New</button>
      </div>
      <div style="font-size:11px;color:var(--text3);margin-top:4px">Format: XXXX-XXXX-XXXX (auto-generated or enter custom)</div>
    </div>

    <div class="form-group">
      <label class="form-label">PHP API URL (your hosting)</label>
      <input class="form-input mono" id="mf-apiurl" placeholder="https://yourdomain.com/api.php"
        value="${esc(apiBaseUrl)}" style="font-size:12px">
      ${apiNote}
    </div>

    ${hasKey ? `
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn btn-gold" style="flex:1" id="mf-save">💾 Save & Sync</button>
      <button class="btn btn-outline" style="flex:1" onclick="closeModalDirect();pullFromServer(true)">⬇️ Pull from Server</button>
    </div>
    <div style="margin-top:12px;padding:10px 14px;background:var(--card2);border-radius:10px;font-size:12px">
      <div style="color:var(--text2)">Current key: <span class="mono" style="color:var(--gold)">${esc(vaultKey)}</span></div>
      <div style="color:var(--text3);margin-top:2px">Last synced: ${lastSyncAt || 'Never'}</div>
    </div>` : `
    <button class="btn btn-gold" style="width:100%" id="mf-save">💾 Save & Enable Sync</button>`}

    <div style="margin-top:14px;border-top:1px solid var(--border);padding-top:12px">
      <div style="font-size:11px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px">Deploy PHP Backend</div>
      <div style="font-size:11px;color:var(--text3);line-height:1.6">
        Upload the <code style="color:var(--gold)">php-backend/</code> folder to your shared hosting.<br>
        Requires PHP 8.3+ with SQLite3 (available on all cPanel/Plesk hosts).<br>
        No MySQL or additional software needed.
      </div>
    </div>`;
  }

  return '<div class="modal-title">Coming soon</div>';
}

// ── MODAL SAVE HANDLERS ───────────────────────────────────────
function bindModalSave(type, data) {

  if (type === 'add-account') {
    const typeSeg = document.getElementById('mf-type-seg');
    if (typeSeg) {
      typeSeg.querySelectorAll('.seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.val;
          document.getElementById('mf-bank-fields').style.display = val==='bank' ? '' : 'none';
          document.getElementById('mf-cc-fields').style.display   = val==='cc'   ? '' : 'none';
        });
      });
      if ((data?.defaultType||data?.type) === 'cc') {
        document.getElementById('mf-bank-fields').style.display = 'none';
        document.getElementById('mf-cc-fields').style.display   = '';
      }
    }
  }

  const saveBtn = document.getElementById('mf-save');
  if (!saveBtn) return;

  saveBtn.addEventListener('click', () => {

    if (type === 'add-account') {
      const name = document.getElementById('mf-name').value.trim();
      if (!name) { showToast('Enter account name','⚠️'); return; }
      const accType = getSegVal('mf-type-seg');
      const curr    = getSegVal('mf-curr-seg');
      const acc = {
        id:           data?.id || nextId(allData.accounts),
        name, type: accType, currency: curr,
        balance:      parseFloat(document.getElementById('mf-balance')?.value  || 0),
        credit_limit: parseFloat(document.getElementById('mf-limit')?.value    || 0),
        expense:      parseFloat(document.getElementById('mf-expense')?.value  || 0),
        created_at:   data?.created_at || today()
      };
      if (data?.id) allData.accounts = allData.accounts.map(a => a.id===data.id ? acc : a);
      else allData.accounts.push(acc);
      saveData(); closeModalDirect(); showToast('Account saved'); renderTab(currentTab);

    } else if (type === 'add-transaction') {
      const amt = parseFloat(document.getElementById('mf-tamount').value || 0);
      if (!amt) { showToast('Enter amount','⚠️'); return; }
      const accId   = parseInt(document.getElementById('mf-tacc').value);
      const txnType = getSegVal('mf-ttype-seg');
      const txn = {
        id: nextId(allData.transactions), account_id: accId, type: txnType,
        amount: amt, category: document.getElementById('mf-tcat').value,
        description: document.getElementById('mf-tdesc').value.trim() || 'Transaction',
        date: document.getElementById('mf-tdate').value
      };
      allData.transactions.unshift(txn);
      const acc = allData.accounts.find(a => a.id === accId);
      if (acc) {
        if (acc.type === 'bank') {
          acc.balance = txnType==='credit'
            ? (parseFloat(acc.balance)||0) + amt
            : (parseFloat(acc.balance)||0) - amt;
        } else {
          acc.expense = txnType==='debit'
            ? (parseFloat(acc.expense)||0) + amt
            : Math.max(0, (parseFloat(acc.expense)||0) - amt);
        }
      }
      saveData(); closeModalDirect(); showToast('Transaction added'); renderTab(currentTab);

    } else if (type === 'add-loan') {
      const name = document.getElementById('mf-lname').value.trim();
      if (!name) { showToast('Enter a name','⚠️'); return; }
      const loan = {
        id:          data?.id || nextId(allData.loans), name,
        loan_type:   getSegVal('mf-ltype-seg'), currency: getSegVal('mf-lcurr-seg'),
        principal:   parseFloat(document.getElementById('mf-lprincipal').value   || 0),
        outstanding: parseFloat(document.getElementById('mf-loutstanding').value || 0),
        rate:        parseFloat(document.getElementById('mf-lrate').value        || 0),
        emi:         parseFloat(document.getElementById('mf-lemi').value         || 0),
        notes:       document.getElementById('mf-lnotes').value.trim(),
        created_at:  data?.created_at || today()
      };
      if (data?.id) allData.loans = allData.loans.map(l => l.id===data.id ? loan : l);
      else allData.loans.push(loan);
      saveData(); closeModalDirect(); showToast('Loan saved'); renderTab(currentTab);

    } else if (type === 'add-investment') {
      const name = document.getElementById('mf-iname').value.trim();
      if (!name) { showToast('Enter investment name','⚠️'); return; }
      const inv = {
        id:            data?.id || nextId(allData.investments), name,
        inv_type:      document.getElementById('mf-itype').value,
        currency:      getSegVal('mf-icurr-seg'),
        invested:      parseFloat(document.getElementById('mf-iinvested').value || 0),
        current_value: parseFloat(document.getElementById('mf-icurrent').value  || 0),
        platform:      document.getElementById('mf-iplatform').value.trim(),
        created_at:    data?.created_at || today()
      };
      if (data?.id) allData.investments = allData.investments.map(i => i.id===data.id ? inv : i);
      else allData.investments.push(inv);
      saveData(); closeModalDirect(); showToast('Investment saved'); renderTab(currentTab);

    } else if (type === 'add-insurance') {
      const name = document.getElementById('mf-insname').value.trim();
      if (!name) { showToast('Enter policy name','⚠️'); return; }
      const ins = {
        id:          data?.id || nextId(allData.insurances), name,
        ins_type:    document.getElementById('mf-instype').value,
        insurer:     document.getElementById('mf-insurer').value.trim(),
        sum_assured: parseFloat(document.getElementById('mf-inssum').value     || 0),
        premium:     parseFloat(document.getElementById('mf-inspremium').value || 0),
        due_date:    document.getElementById('mf-insdue').value,
        created_at:  data?.created_at || today()
      };
      if (data?.id) allData.insurances = allData.insurances.map(i => i.id===data.id ? ins : i);
      else allData.insurances.push(ins);
      saveData(); closeModalDirect(); showToast('Insurance saved'); renderTab(currentTab);

    } else if (type === 'add-budget') {
      const amt = parseFloat(document.getElementById('mf-bamount').value || 0);
      if (!amt) { showToast('Enter budget amount','⚠️'); return; }
      const bud = {
        id:       data?.id || nextId(allData.budgets),
        category: document.getElementById('mf-bcat').value,
        month:    document.getElementById('mf-bmonth').value,
        amount:   amt
      };
      if (data?.id) allData.budgets = allData.budgets.map(b => b.id===data.id ? bud : b);
      else allData.budgets.push(bud);
      saveData(); closeModalDirect(); showToast('Budget saved'); renderTab(currentTab);

    } else if (type === 'set-fx') {
      const rate = parseFloat(document.getElementById('mf-fx').value || 55.4);
      if (rate > 0) {
        fxRate = rate;
        localStorage.setItem(LS.FX, rate);
        saveData(); closeModalDirect(); showToast('FX rate updated'); renderTab(currentTab);
      }

    } else if (type === 'sync-settings') {
      const rawKey = document.getElementById('mf-vkey').value.trim().toUpperCase();
      const rawApi = document.getElementById('mf-apiurl').value.trim().replace(/\/$/, '');

      if (rawKey && !/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(rawKey)) {
        showToast('Key format must be XXXX-XXXX-XXXX','⚠️'); return;
      }
      vaultKey   = rawKey;
      apiBaseUrl = rawApi;
      localStorage.setItem(LS.VAULT, vaultKey);
      localStorage.setItem(LS.API,   apiBaseUrl);
      closeModalDirect();
      if (vaultKey && apiBaseUrl) {
        showToast('Sync enabled — connecting…','☁️');
        doSync();
      } else if (vaultKey) {
        showToast('Vault key saved (no API URL yet)','🔑');
        setSyncStatus('nokey','Set API URL to enable cloud sync');
      } else {
        showToast('Sync settings cleared');
        setSyncStatus('idle');
      }
    }
  });
}

// ══════════════════════════════════════════════════════════════
//  RENDER FUNCTIONS
// ══════════════════════════════════════════════════════════════
function renderTab(tab) {
  switch(tab) {
    case 'home':   renderHome();   break;
    case 'banks':  renderBanks();  break;
    case 'cards':  renderCards();  break;
    case 'loans':  renderLoans();  break;
    case 'invest': renderInvest(); break;
    case 'insure': renderInsure(); break;
    case 'txns':   renderTxns();   break;
    case 'budget': renderBudget(); break;
  }
}

// ── HOME ──────────────────────────────────────────────────────
function renderHome() {
  const np      = netPosition();
  const page    = document.getElementById('page-home');
  const altSym  = displayCurrency==='INR' ? 'NZ$' : '₹';
  const altVal  = displayCurrency==='INR' ? (np.net/fxRate).toFixed(2) : (np.net*fxRate).toFixed(2);
  const altCurr = displayCurrency==='INR' ? 'NZD' : 'INR';

  const installBanner = deferredInstallPrompt ? `
    <div class="install-banner" onclick="installPWA()">
      <div class="ib-icon">📲</div>
      <div class="ib-text">
        <div class="ib-title">Install Harsha Vault</div>
        Tap to install as an app — works offline!
      </div>
      <button class="btn btn-sm btn-gold">Install</button>
    </div>` : '';

  const syncBanner = !vaultKey ? `
    <div class="install-banner" onclick="openModal('sync-settings')" style="border-color:rgba(59,130,246,.3);background:var(--blue-dim)">
      <div class="ib-icon">☁️</div>
      <div class="ib-text">
        <div class="ib-title" style="color:var(--blue)">Enable Cross-Device Sync</div>
        Set a Vault Key to sync data between devices — no login needed.
      </div>
      <button class="btn btn-sm btn-outline" style="border-color:var(--blue);color:var(--blue)">Set up</button>
    </div>` : '';

  page.innerHTML = `
    ${installBanner}${syncBanner}
    <div class="hero-card">
      <div class="hero-label">NET POSITION</div>
      <div class="hero-amount mono">${fmt(np.net)}</div>
      <div class="hero-sub mono">${altSym}${altVal} · ${altCurr} &nbsp;|&nbsp; FX: 1 NZD = ₹${fxRate}
        <span style="cursor:pointer;margin-left:6px;color:var(--gold)" onclick="openModal('set-fx')" title="Edit FX rate">⚙️</span>
      </div>
      <div class="chips-row">
        <span class="chip chip-green">💵 Cash ${fmt(np.cash)}</span>
        <span class="chip chip-red">💳 CC Due ${fmt(np.ccExp)}</span>
        <span class="chip chip-orange">💸 Owe ${fmt(np.owe)}</span>
        <span class="chip chip-purple">🤲 Lent ${fmt(np.lent)}</span>
        <span class="chip chip-blue">📈 Invest ${fmt(np.invest)}</span>
      </div>
    </div>
    <div class="quick-actions">
      <button class="btn btn-outline" onclick="openModal('add-account',{defaultType:'bank'})">➕ Account</button>
      <button class="btn btn-outline" onclick="openModal('add-loan')">🤝 Loan</button>
      <button class="btn btn-outline" onclick="openModal('add-transaction')">💸 Txn</button>
      <button class="btn btn-outline" onclick="openModal('add-investment')">📈 Invest</button>
    </div>`;

  const thisMonth   = new Date().toISOString().slice(0,7);
  const monthTxns   = allData.transactions.filter(t => (t.date||'').startsWith(thisMonth));
  const monthDebit  = monthTxns.filter(t=>t.type==='debit').reduce((s,t)=>s+parseFloat(t.amount||0),0);
  const monthCredit = monthTxns.filter(t=>t.type==='credit').reduce((s,t)=>s+parseFloat(t.amount||0),0);

  page.innerHTML += `
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">This Month Spent</div>
        <div class="stat-val" style="color:var(--red)">${fmt(monthDebit)}</div></div>
      <div class="stat-card"><div class="stat-label">This Month Income</div>
        <div class="stat-val" style="color:var(--green)">${fmt(monthCredit)}</div></div>
      <div class="stat-card"><div class="stat-label">Transactions</div>
        <div class="stat-val">${allData.transactions.length}</div></div>
      <div class="stat-card"><div class="stat-label">Accounts</div>
        <div class="stat-val">${allData.accounts.length}</div></div>
    </div>`;

  const banks = (allData.accounts||[]).filter(a => a.type==='bank');
  if (banks.length > 0) {
    page.innerHTML += '<div class="section-title">🏦 Bank Accounts</div><div class="card" style="padding:8px 14px">';
    banks.forEach(a => {
      const bal = toINR(parseFloat(a.balance||0), a.currency);
      page.innerHTML += `
        <div class="list-item">
          <div class="item-icon">${getAccountEmoji(a)}</div>
          <div class="item-info"><strong>${esc(a.name)}</strong>
            <div class="item-meta"><span class="tag tag-${a.currency==='NZD'?'nzd':'inr'}">${a.currency}</span></div></div>
          <span class="item-amount mono">${fmtPlain(bal)}</span>
        </div>`;
    });
    page.innerHTML += '</div>';
  }

  const recent = (allData.transactions||[]).slice(0, 8);
  if (recent.length > 0) {
    page.innerHTML += '<div class="section-title">📋 Recent Transactions</div><div class="card" style="padding:8px 14px">';
    recent.forEach(t => {
      const acc      = (allData.accounts||[]).find(a => a.id == t.account_id);
      const isCredit = t.type==='credit';
      page.innerHTML += `
        <div class="list-item">
          <div class="item-icon" style="background:${isCredit?'var(--green-dim)':'var(--red-dim)'}">${getCategoryEmoji(t.category||'Other')}</div>
          <div class="item-info"><strong>${esc(t.description||'Transaction')}</strong>
            <div class="item-meta">${acc?esc(acc.name):'Unknown'} · ${t.date}</div></div>
          <span class="item-amount mono" style="color:${isCredit?'var(--green)':'var(--red)'}">
            ${isCredit?'+':'−'}${fmt(parseFloat(t.amount||0))}</span>
        </div>`;
    });
    page.innerHTML += '</div>';
  }

  if (!banks.length && !recent.length) {
    page.innerHTML += `<div class="empty-state"><div class="empty-icon">🏦</div>
      Welcome to Harsha Vault!<br>Add your first account to get started.</div>`;
  }
}

// ── BANKS ─────────────────────────────────────────────────────
function renderBanks() {
  const page  = document.getElementById('page-banks');
  const banks = (allData.accounts||[]).filter(a => a.type==='bank');
  let total   = 0;
  banks.forEach(a => total += toINR(parseFloat(a.balance||0), a.currency));

  let html = `<div style="display:flex;align-items:center;justify-content:space-between">
    <div class="section-title" style="margin-top:4px">Bank Accounts</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-account',{defaultType:'bank'})">+ Add</button></div>`;

  if (!banks.length) {
    html += '<div class="empty-state"><div class="empty-icon">🏦</div>No bank accounts yet</div>';
  } else {
    banks.forEach(a => {
      const bal = toINR(parseFloat(a.balance||0), a.currency);
      html += `<div class="card">
        <div style="display:flex;align-items:center;gap:12px">
          <div class="item-icon" style="width:44px;height:44px;font-size:22px">${getAccountEmoji(a)}</div>
          <div class="item-info"><strong style="font-size:15px">${esc(a.name)}</strong>
            <div class="item-meta"><span class="tag tag-bank">BANK</span> <span class="tag tag-${a.currency==='NZD'?'nzd':'inr'}">${a.currency}</span></div></div>
          <div style="text-align:right">
            <div class="mono" style="font-size:17px;font-weight:700">${fmtPlain(bal)}</div>
            ${a.currency==='NZD'?`<div style="font-size:10px;color:var(--text3)">NZD ${a.balance}</div>`:''}
          </div></div>
        <div style="display:flex;gap:8px;margin-top:12px">
          <button class="btn btn-sm btn-outline" onclick="openModal('add-transaction')">+ Txn</button>
          <button class="btn btn-sm btn-outline" onclick="editAccount(${a.id})">✏️ Edit</button>
          <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteAccount(${a.id})">🗑️</button>
        </div></div>`;
    });
    html += `<div class="total-pill">🏦 Total: <span class="mono">&nbsp;${fmtPlain(total)}</span></div>`;
  }
  page.innerHTML = html;
}

function editAccount(id)   { const a = allData.accounts.find(a=>a.id===id); if(a) openModal('add-account',a); }
function deleteAccount(id) {
  if (!confirm('Delete this account? Related transactions will remain.')) return;
  allData.accounts = allData.accounts.filter(a=>a.id!==id);
  saveData(); showToast('Account deleted','🗑️'); renderTab(currentTab);
}

// ── CARDS ─────────────────────────────────────────────────────
function renderCards() {
  const page = document.getElementById('page-cards');
  const ccs  = (allData.accounts||[]).filter(a => a.type==='cc');
  let total  = 0; ccs.forEach(a => total += toINR(parseFloat(a.expense||0), a.currency));

  let html = `<div style="display:flex;align-items:center;justify-content:space-between">
    <div class="section-title" style="margin-top:4px">Credit Cards</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-account',{defaultType:'cc'})">+ Add</button></div>`;

  if (!ccs.length) {
    html += '<div class="empty-state"><div class="empty-icon">💳</div>No credit cards yet</div>';
  } else {
    ccs.forEach(a => {
      const exp   = toINR(parseFloat(a.expense||0),      a.currency);
      const lim   = toINR(parseFloat(a.credit_limit||0), a.currency);
      const pct   = lim > 0 ? Math.min(100,(exp/lim)*100) : 0;
      const col   = pct>80?'var(--red)':pct>50?'var(--orange)':'var(--green)';
      html += `<div class="card">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
          <div class="item-icon" style="width:44px;height:44px;font-size:22px">💳</div>
          <div class="item-info"><strong style="font-size:15px">${esc(a.name)}</strong>
            <div class="item-meta"><span class="tag tag-cc">CREDIT CARD</span> <span class="tag tag-${a.currency==='NZD'?'nzd':'inr'}">${a.currency}</span></div></div></div>
        <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px">
          <span style="color:var(--text2)">Outstanding</span><span class="mono" style="color:var(--red);font-weight:700">${fmtPlain(exp)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:10px">
          <span style="color:var(--text2)">Credit Limit</span><span class="mono" style="color:var(--green);font-weight:700">${fmtPlain(lim)}</span></div>
        ${lim>0?`<div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${col}"></div></div>
          <div style="font-size:10px;color:var(--text3);text-align:right;margin-top:3px">${pct.toFixed(0)}% utilized</div>`:''}
        <div style="display:flex;gap:8px;margin-top:12px">
          <button class="btn btn-sm btn-outline" onclick="editAccount(${a.id})">✏️ Edit</button>
          <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteAccount(${a.id})">🗑️</button>
        </div></div>`;
    });
    html += `<div class="total-pill" style="background:var(--red-dim);color:var(--red)">💳 Total Due: <span class="mono">&nbsp;${fmtPlain(total)}</span></div>`;
  }
  page.innerHTML = html;
}

// ── LOANS ─────────────────────────────────────────────────────
function renderLoans() {
  const page  = document.getElementById('page-loans');
  const loans = allData.loans||[];
  const owed  = loans.filter(l=>l.loan_type==='owed');
  const lent  = loans.filter(l=>l.loan_type==='lent');
  const tOwed = owed.reduce((s,l)=>s+toINR(parseFloat(l.outstanding||0),l.currency),0);
  const tLent = lent.reduce((s,l)=>s+toINR(parseFloat(l.outstanding||0),l.currency),0);

  let html = `<div style="display:flex;align-items:center;justify-content:space-between">
    <div class="section-title" style="margin-top:4px">Loans & Dues</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-loan')">+ Add</button></div>
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">💸 I Owe</div>
        <div class="stat-val" style="color:var(--orange)">${fmt(tOwed)}</div></div>
      <div class="stat-card"><div class="stat-label">🤲 I Lent</div>
        <div class="stat-val" style="color:var(--purple)">${fmt(tLent)}</div></div>
    </div>`;

  if (!loans.length) { html += '<div class="empty-state"><div class="empty-icon">🤝</div>No loans yet</div>'; }
  else {
    if (owed.length) { html += '<div class="section-title">💸 I Owe</div>'; owed.forEach(l=>html+=loanCard(l)); }
    if (lent.length) { html += '<div class="section-title">🤲 I Lent</div>'; lent.forEach(l=>html+=loanCard(l)); }
  }
  page.innerHTML = html;
}

function loanCard(l) {
  const out   = toINR(parseFloat(l.outstanding||0), l.currency);
  const prin  = toINR(parseFloat(l.principal||0),   l.currency);
  const pct   = prin>0 ? Math.min(100,((prin-out)/prin)*100) : 0;
  const isOwed = l.loan_type==='owed';
  return `<div class="card">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
      <div class="item-icon" style="font-size:22px">${isOwed?'💸':'🤲'}</div>
      <div class="item-info"><strong>${esc(l.name)}</strong>
        <div class="item-meta">
          <span class="chip chip-${isOwed?'orange':'purple'}" style="font-size:10px;padding:2px 8px">${isOwed?'I Owe':'I Lent'}</span>
          &nbsp;<span class="tag tag-${l.currency==='NZD'?'nzd':'inr'}">${l.currency}</span></div></div>
      <div class="mono" style="font-size:17px;font-weight:700;color:${isOwed?'var(--orange)':'var(--purple)'}">${fmtPlain(out)}</div></div>
    ${l.rate>0||l.emi>0?`<div style="display:flex;gap:16px;font-size:12px;color:var(--text2);margin-bottom:10px">
      ${l.rate>0?`<span>📊 ${l.rate}% p.a.</span>`:''}
      ${l.emi>0?`<span>📅 EMI: ${fmtRaw(toDisplay(toINR(l.emi,l.currency)))}/mo</span>`:''}
      ${l.notes?`<span>📝 ${esc(l.notes)}</span>`:''}</div>`:''}
    ${prin>0?`<div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:var(--green)"></div></div>
      <div style="font-size:10px;color:var(--text3);text-align:right;margin-top:3px">${pct.toFixed(0)}% paid off</div>`:''}
    <div style="display:flex;gap:8px;margin-top:12px">
      <button class="btn btn-sm btn-outline" onclick="editLoan(${l.id})">✏️ Edit</button>
      <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteLoan(${l.id})">🗑️</button>
    </div></div>`;
}
function editLoan(id)   { const l=allData.loans.find(l=>l.id===id); if(l) openModal('add-loan',l); }
function deleteLoan(id) {
  if(!confirm('Delete this loan?')) return;
  allData.loans=allData.loans.filter(l=>l.id!==id);
  saveData(); showToast('Loan deleted','🗑️'); renderTab(currentTab);
}

// ── INVESTMENTS ───────────────────────────────────────────────
function renderInvest() {
  const page = document.getElementById('page-invest');
  const invs = allData.investments||[];
  const tInv = invs.reduce((s,i)=>s+toINR(parseFloat(i.invested||0),     i.currency||'INR'),0);
  const tCur = invs.reduce((s,i)=>s+toINR(parseFloat(i.current_value||0),i.currency||'INR'),0);
  const gain = tCur-tInv; const isGain=gain>=0;
  const gPct = tInv>0?((gain/tInv)*100).toFixed(2):0;

  let html = `<div style="display:flex;align-items:center;justify-content:space-between">
    <div class="section-title" style="margin-top:4px">Investments</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-investment')">+ Add</button></div>`;

  if (invs.length) {
    html += `<div class="hero-card" style="margin-bottom:12px">
      <div class="hero-label">PORTFOLIO VALUE</div>
      <div class="hero-amount mono">${fmt(tCur)}</div>
      <div class="hero-sub mono">Invested: ${fmt(tInv)}</div>
      <div class="chips-row">
        <span class="chip chip-${isGain?'green':'red'}">${isGain?'📈':'📉'} ${isGain?'+':''}${fmt(gain)} (${gPct}%)</span>
      </div></div>`;
    const types = [...new Set(invs.map(i=>i.inv_type))];
    types.forEach(type => {
      html += `<div class="section-title">${getInvestEmoji(type)} ${type}</div>`;
      invs.filter(i=>i.inv_type===type).forEach(i => {
        const inv  = toINR(parseFloat(i.invested||0),     i.currency||'INR');
        const cur  = toINR(parseFloat(i.current_value||0),i.currency||'INR');
        const g    = cur-inv; const isG=g>=0;
        const gp   = inv>0?((g/inv)*100).toFixed(1):'0.0';
        html += `<div class="inv-card">
          <div class="inv-header">
            <div><div class="inv-name">${esc(i.name)}</div>
              <div class="inv-type">${i.platform?esc(i.platform):i.inv_type}</div></div>
            <span class="chip chip-${isG?'green':'red'}" style="font-size:11px">${isG?'+':''}${gp}%</span></div>
          <div class="inv-row"><span>Invested</span><span class="inv-val">${fmtPlain(inv)}</span></div>
          <div class="inv-row"><span>Current Value</span>
            <span class="inv-val" style="color:${isG?'var(--green)':'var(--red)'}">${fmtPlain(cur)}</span></div>
          <div class="inv-row"><span>Gain / Loss</span>
            <span class="inv-val" style="color:${isG?'var(--green)':'var(--red)'}">${isG?'+':''}${fmt(g)}</span></div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <button class="btn btn-sm btn-outline" onclick="editInvestment(${i.id})">✏️ Edit</button>
            <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteInvestment(${i.id})">🗑️</button>
          </div></div>`;
      });
    });
  } else { html += '<div class="empty-state"><div class="empty-icon">📈</div>No investments yet</div>'; }
  page.innerHTML = html;
}
function editInvestment(id)   { const i=allData.investments.find(i=>i.id===id); if(i) openModal('add-investment',i); }
function deleteInvestment(id) {
  if(!confirm('Delete this investment?')) return;
  allData.investments=allData.investments.filter(i=>i.id!==id);
  saveData(); showToast('Investment deleted','🗑️'); renderTab(currentTab);
}

// ── INSURANCE ─────────────────────────────────────────────────
function renderInsure() {
  const page = document.getElementById('page-insure');
  const ins  = allData.insurances||[];
  const tPrem = ins.reduce((s,i)=>s+parseFloat(i.premium||0),0);
  const tCov  = ins.reduce((s,i)=>s+parseFloat(i.sum_assured||0),0);
  const icons = {Life:'🧬',Health:'🏥',Vehicle:'🚗',Term:'📋',ULIP:'📊',Home:'🏠',Travel:'✈️',Other:'🛡️'};

  let html = `<div style="display:flex;align-items:center;justify-content:space-between">
    <div class="section-title" style="margin-top:4px">Insurance</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-insurance')">+ Add</button></div>`;

  if (ins.length) {
    html += `<div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Annual Premium</div>
        <div class="stat-val" style="color:var(--orange)">₹${tPrem.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</div></div>
      <div class="stat-card"><div class="stat-label">Total Cover</div>
        <div class="stat-val" style="color:var(--green)">${fmt(tCov)}</div></div></div>`;
    ins.forEach(i => {
      const dl = i.due_date ? Math.ceil((new Date(i.due_date)-new Date())/86400000) : null;
      html += `<div class="card">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
          <div class="item-icon" style="font-size:22px">${icons[i.ins_type]||'🛡️'}</div>
          <div class="item-info"><strong>${esc(i.name)}</strong>
            <div class="item-meta">${esc(i.insurer||'')} · <span class="chip chip-blue" style="font-size:10px;padding:1px 7px">${i.ins_type}</span></div></div></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;margin-bottom:10px">
          <div><span style="color:var(--text2)">Sum Assured</span><br>
            <span class="mono" style="color:var(--green);font-weight:700">${fmtRaw(toDisplay(parseFloat(i.sum_assured||0)))}</span></div>
          <div><span style="color:var(--text2)">Annual Premium</span><br>
            <span class="mono" style="color:var(--orange);font-weight:700">${fmtRaw(toDisplay(parseFloat(i.premium||0)))}</span></div></div>
        ${i.due_date?`<div style="font-size:12px;color:${dl!==null&&dl<=30?'var(--red)':'var(--text2)'}">
          📅 Next Due: ${i.due_date}${dl!==null?` (${dl>0?dl+' days':'TODAY'})`:''}</div>`:''}
        <div style="display:flex;gap:8px;margin-top:12px">
          <button class="btn btn-sm btn-outline" onclick="editInsurance(${i.id})">✏️ Edit</button>
          <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteInsurance(${i.id})">🗑️</button>
        </div></div>`;
    });
  } else { html += '<div class="empty-state"><div class="empty-icon">🛡️</div>No insurance policies yet</div>'; }
  page.innerHTML = html;
}
function editInsurance(id)   { const i=allData.insurances.find(i=>i.id===id); if(i) openModal('add-insurance',i); }
function deleteInsurance(id) {
  if(!confirm('Delete this policy?')) return;
  allData.insurances=allData.insurances.filter(i=>i.id!==id);
  saveData(); showToast('Insurance deleted','🗑️'); renderTab(currentTab);
}

// ── TRANSACTIONS ──────────────────────────────────────────────
let txnSearchQuery = '';
let txnFilterType  = 'all';

function renderTxns() {
  const page = document.getElementById('page-txns');
  let txns   = [...(allData.transactions||[])];
  if (txnSearchQuery) {
    const q = txnSearchQuery.toLowerCase();
    txns = txns.filter(t=>(t.description||'').toLowerCase().includes(q)||(t.category||'').toLowerCase().includes(q));
  }
  if (txnFilterType !== 'all') txns = txns.filter(t=>t.type===txnFilterType);

  const tDeb = txns.filter(t=>t.type==='debit').reduce((s,t)=>s+parseFloat(t.amount||0),0);
  const tCre = txns.filter(t=>t.type==='credit').reduce((s,t)=>s+parseFloat(t.amount||0),0);

  let html = `<div style="display:flex;align-items:center;justify-content:space-between">
    <div class="section-title" style="margin-top:4px">Transactions</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-transaction')">+ Add</button></div>
    <div class="search-bar"><span>🔍</span>
      <input id="txn-search" placeholder="Search transactions…" value="${esc(txnSearchQuery)}"
        oninput="txnSearchQuery=this.value;renderTxns()"></div>
    <div class="seg-control" style="margin-bottom:12px">
      <span class="seg-btn ${txnFilterType==='all'?'active':''}"    onclick="txnFilterType='all';renderTxns()">All</span>
      <span class="seg-btn ${txnFilterType==='debit'?'active':''}"  onclick="txnFilterType='debit';renderTxns()">🔴 Debits</span>
      <span class="seg-btn ${txnFilterType==='credit'?'active':''}" onclick="txnFilterType='credit';renderTxns()">🟢 Credits</span>
    </div>
    <div class="stat-grid" style="margin-bottom:12px">
      <div class="stat-card"><div class="stat-label">Total Debit</div>
        <div class="stat-val" style="color:var(--red)">${fmt(tDeb)}</div></div>
      <div class="stat-card"><div class="stat-label">Total Credit</div>
        <div class="stat-val" style="color:var(--green)">${fmt(tCre)}</div></div>
    </div>`;

  if (!txns.length) {
    html += '<div class="empty-state"><div class="empty-icon">📋</div>No transactions found</div>';
  } else {
    const grouped = {};
    txns.forEach(t => { const d=t.date||'Unknown'; if(!grouped[d]) grouped[d]=[]; grouped[d].push(t); });
    Object.keys(grouped).sort((a,b)=>b.localeCompare(a)).forEach(date => {
      html += `<div style="font-size:11px;font-weight:700;color:var(--text3);letter-spacing:.06em;text-transform:uppercase;padding:10px 0 4px">${date}</div>
               <div class="card" style="padding:8px 14px">`;
      grouped[date].forEach(t => {
        const acc = (allData.accounts||[]).find(a=>a.id==t.account_id);
        const isC = t.type==='credit';
        html += `<div class="list-item">
          <div class="item-icon" style="background:${isC?'var(--green-dim)':'var(--red-dim)'}">${getCategoryEmoji(t.category||'Other')}</div>
          <div class="item-info"><strong>${esc(t.description||'Transaction')}</strong>
            <div class="item-meta">${acc?esc(acc.name):'Deleted'} · ${t.category||'Other'}</div></div>
          <div style="text-align:right">
            <div class="mono" style="color:${isC?'var(--green)':'var(--red)'};font-weight:700">${isC?'+':'−'}${fmt(parseFloat(t.amount||0))}</div>
            <button class="btn btn-sm" style="padding:2px 8px;font-size:10px;color:var(--red);background:transparent;border:none;cursor:pointer" onclick="deleteTxn(${t.id})">🗑️</button>
          </div></div>`;
      });
      html += '</div>';
    });
  }
  page.innerHTML = html;
}
function deleteTxn(id) {
  if(!confirm('Delete this transaction?')) return;
  allData.transactions=allData.transactions.filter(t=>t.id!==id);
  saveData(); showToast('Transaction deleted','🗑️'); renderTxns();
}

// ── BUDGET ────────────────────────────────────────────────────
function renderBudget() {
  const page      = document.getElementById('page-budget');
  const thisMonth = new Date().toISOString().slice(0,7);
  const mBuds     = (allData.budgets||[]).filter(b=>b.month===thisMonth);
  const mTxns     = (allData.transactions||[]).filter(t=>(t.date||'').startsWith(thisMonth)&&t.type==='debit');
  const tBud      = mBuds.reduce((s,b)=>s+parseFloat(b.amount||0),0);
  const tSpt      = mTxns.reduce((s,t)=>s+parseFloat(t.amount||0),0);
  const rem       = tBud - tSpt;

  let html = `<div style="display:flex;align-items:center;justify-content:space-between">
    <div class="section-title" style="margin-top:4px">Budget — ${new Date().toLocaleString('default',{month:'long',year:'numeric'})}</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-budget')">+ Add</button></div>`;

  if (mBuds.length) {
    html += `<div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Budgeted</div>
        <div class="stat-val" style="color:var(--gold)">${fmt(tBud)}</div></div>
      <div class="stat-card"><div class="stat-label">Spent</div>
        <div class="stat-val" style="color:var(--red)">${fmt(tSpt)}</div></div>
      <div class="stat-card"><div class="stat-label">Remaining</div>
        <div class="stat-val" style="color:${rem>=0?'var(--green)':'var(--red)'}">${fmt(rem)}</div></div>
      <div class="stat-card"><div class="stat-label">% Used</div>
        <div class="stat-val" style="color:${tBud>0&&tSpt/tBud>0.8?'var(--red)':'var(--text)'}">${tBud>0?((tSpt/tBud)*100).toFixed(0):0}%</div></div>
    </div>`;
    mBuds.forEach(b => {
      const spt = mTxns.filter(t=>t.category===b.category).reduce((s,t)=>s+parseFloat(t.amount||0),0);
      const pct = b.amount>0?Math.min(100,(spt/b.amount)*100):0;
      const col = pct>90?'var(--red)':pct>70?'var(--orange)':'var(--green)';
      html += `<div class="card">
        <div class="budget-row"><span class="budget-name">${getCategoryEmoji(b.category)} ${b.category}</span>
          <span class="budget-nums">${fmt(spt)} / ${fmt(parseFloat(b.amount))}</span></div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${col}"></div></div>
        <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text3);margin-top:4px">
          <span>${pct.toFixed(0)}% used</span><span>${fmt(parseFloat(b.amount)-spt)} left</span></div>
        <div style="display:flex;gap:8px;margin-top:10px">
          <button class="btn btn-sm btn-outline" onclick="deleteBudget(${b.id})">🗑️ Remove</button>
        </div></div>`;
    });
  } else {
    html += '<div class="empty-state"><div class="empty-icon">🎯</div>No budgets set for this month.<br>Tap + Add to set category budgets.</div>';
  }
  page.innerHTML = html;
}
function deleteBudget(id) {
  allData.budgets=allData.budgets.filter(b=>b.id!==id);
  saveData(); showToast('Budget removed','🗑️'); renderBudget();
}

// ── EXPORT ────────────────────────────────────────────────────
function exportData() {
  const json = JSON.stringify(allData, null, 2);
  const blob = new Blob([json], {type:'application/json'});
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `harsha-vault-${today()}.json`; a.click();
  URL.revokeObjectURL(url);
  showToast('Data exported!','⬇️');
}

// ── PWA INSTALL ───────────────────────────────────────────────
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredInstallPrompt = e;
  if (currentTab==='home') renderHome();
});
async function installPWA() {
  if (!deferredInstallPrompt) { showToast('Open in Chrome/Edge to install','ℹ️'); return; }
  deferredInstallPrompt.prompt();
  const r = await deferredInstallPrompt.userChoice;
  if (r.outcome==='accepted') { showToast('App installed! 🎉'); deferredInstallPrompt=null; }
}
window.addEventListener('appinstalled', () => {
  showToast('Harsha Vault installed!','🎉'); deferredInstallPrompt=null;
});

// ── ONLINE / OFFLINE EVENTS ───────────────────────────────────
window.addEventListener('online',  () => { if(vaultKey) doSync(); else setSyncStatus('idle'); });
window.addEventListener('offline', () => setSyncStatus('offline','Offline — data saved locally'));

// ── SERVICE WORKER ────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () =>
    navigator.serviceWorker.register('/static/sw.js').catch(()=>{})
  );
}

// ── INIT ──────────────────────────────────────────────────────
loadLocal();

// Update currency pills
document.getElementById('pillINR').classList.toggle('active', displayCurrency==='INR');
document.getElementById('pillNZD').classList.toggle('active', displayCurrency==='NZD');

// Set initial sync status
if (!vaultKey)   setSyncStatus('nokey', 'No vault key — tap ☁️ to set up sync');
else if (!apiBaseUrl) setSyncStatus('nokey', 'Tap ☁️ to configure API URL');
else             setSyncStatus('idle',  'Tap ☁️ to sync now');

switchTab('home');

// Auto-pull on startup if vault key and API are configured
if (vaultKey && apiBaseUrl && navigator.onLine) {
  setTimeout(() => pullFromServer(false), 2000);
}

// Periodic sync every 5 minutes when app is in use
setInterval(() => {
  if (vaultKey && apiBaseUrl && pendingSync && navigator.onLine) doSync();
}, 5 * 60 * 1000);
