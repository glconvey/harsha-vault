// ============================================================
//  FINANCE VAULT — app.js
// ============================================================

// ========== STATE ==========
let displayCurrency = 'INR';
let currentTab = 'home';
let fxRate = 83.50; // INR per 1 NZD (default)
let txnFilter = 'all';
let txnSearch = '';

const STORAGE_KEY = 'finvault_data_v2';

let allData = {
  accounts: [],       // { id, name, type:'bank'|'cc', currency:'INR'|'NZD', balance, credit_limit, expense }
  loans: [],          // { id, name, loan_type:'owed'|'lent', currency, principal, outstanding, rate, emi, start_date, notes }
  transactions: [],   // { id, account_id, type:'credit'|'debit', amount, description, category, date }
  investments: [],    // { id, name, inv_type, currency, invested, current_value, units, notes }
  insurances: [],     // { id, name, ins_type, premium, frequency, coverage, next_due, notes }
  budgets: [],        // { id, category, monthly_limit, currency }
};

// ========== CATEGORIES ==========
const TXN_CATEGORIES = [
  { emoji: '🛒', label: 'Groceries' },
  { emoji: '🍽️', label: 'Dining' },
  { emoji: '🚗', label: 'Transport' },
  { emoji: '🏠', label: 'Housing' },
  { emoji: '💡', label: 'Utilities' },
  { emoji: '🏥', label: 'Health' },
  { emoji: '🎓', label: 'Education' },
  { emoji: '🎬', label: 'Entertainment' },
  { emoji: '👗', label: 'Shopping' },
  { emoji: '✈️', label: 'Travel' },
  { emoji: '💰', label: 'Income' },
  { emoji: '💸', label: 'Transfer' },
  { emoji: '📱', label: 'Subscriptions' },
  { emoji: '🏦', label: 'Banking' },
  { emoji: '📦', label: 'Other' },
];

const INV_TYPES = ['Stocks', 'Mutual Fund', 'Fixed Deposit', 'Gold', 'Crypto', 'Real Estate', 'PPF', 'NPS', 'Other'];
const INS_TYPES = ['Life', 'Health', 'Vehicle', 'Travel', 'Home', 'Term', 'ULIP', 'Other'];

// ========== PERSISTENCE ==========
function saveData() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(allData)); } catch(e) {}
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      allData = Object.assign({ accounts:[], loans:[], transactions:[], investments:[], insurances:[], budgets:[] }, parsed);
    }
  } catch(e) {}
}

// ========== ID GENERATOR ==========
function genId() { return Date.now() + Math.floor(Math.random() * 1000); }

// ========== CURRENCY HELPERS ==========
function toINR(val, curr) { return curr === 'NZD' ? parseFloat(val) * fxRate : parseFloat(val); }
function toDisplay(inrVal) { return displayCurrency === 'NZD' ? inrVal / fxRate : inrVal; }
function currSym() { return displayCurrency === 'NZD' ? 'NZ$' : '₹'; }

function fmt(inrVal) {
  const v = toDisplay(inrVal);
  const s = currSym();
  if (Math.abs(v) >= 1e7) return s + (v/1e7).toFixed(2) + 'Cr';
  if (Math.abs(v) >= 1e5) return s + (v/1e5).toFixed(2) + 'L';
  if (Math.abs(v) >= 1e3) return s + (v/1e3).toFixed(1) + 'K';
  return s + v.toFixed(2);
}

function fmtFull(inrVal) {
  const v = toDisplay(inrVal);
  const s = currSym();
  return s + Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtPlain(inrVal) {
  const v = toDisplay(inrVal);
  const s = currSym();
  const abs = Math.abs(v).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (v < 0 ? '-' : '') + s + abs;
}

// ========== HELPERS ==========
function esc(s) {
  return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function today() { return new Date().toISOString().split('T')[0]; }

function catEmoji(cat) {
  const c = TXN_CATEGORIES.find(x => x.label === cat);
  return c ? c.emoji : '📦';
}

function getAccountEmoji(acc) {
  if (!acc) return '🏦';
  if (acc.type === 'cc') return '💳';
  if (acc.currency === 'NZD') return '🥝';
  const n = (acc.name || '').toLowerCase();
  if (n.includes('sbi'))      return '🏛️';
  if (n.includes('hdfc'))     return '🏦';
  if (n.includes('icici'))    return '🏢';
  if (n.includes('axis'))     return '💼';
  if (n.includes('kotak'))    return '🏧';
  if (n.includes('amazon'))   return '📦';
  if (n.includes('fi'))       return '📱';
  if (n.includes('niyo'))     return '🌐';
  if (n.includes('jupiter'))  return '🪐';
  if (n.includes('paytm'))    return '💰';
  if (n.includes('saving'))   return '🏦';
  return '🏦';
}

function getLoanEmoji(loan) { return loan.loan_type === 'lent' ? '🤲' : '💸'; }

function getInvEmoji(type) {
  const map = { 'Stocks':'📈','Mutual Fund':'💹','Fixed Deposit':'🏦','Gold':'🥇','Crypto':'₿','Real Estate':'🏠','PPF':'📋','NPS':'👴','Other':'💰' };
  return map[type] || '📈';
}

function getInsEmoji(type) {
  const map = { 'Life':'❤️','Health':'🏥','Vehicle':'🚗','Travel':'✈️','Home':'🏠','Term':'⏳','ULIP':'📊','Other':'🛡️' };
  return map[type] || '🛡️';
}

// ========== NET POSITION ==========
function netPosition() {
  let cash = 0, ccExp = 0, owe = 0, lent = 0, invested = 0;
  (allData.accounts || []).forEach(a => {
    if (a.type === 'bank') cash += toINR(a.balance || 0, a.currency);
    else ccExp += toINR(a.expense || 0, a.currency);
  });
  (allData.loans || []).forEach(l => {
    if (l.loan_type === 'owed') owe += toINR(l.outstanding || 0, l.currency);
    else lent += toINR(l.outstanding || 0, l.currency);
  });
  (allData.investments || []).forEach(i => {
    invested += toINR(i.current_value || i.invested || 0, i.currency || 'INR');
  });
  return { cash, ccExp, owe, lent, invested, net: cash - ccExp - owe + lent };
}

// ========== NAVIGATION ==========
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + tab)?.classList.add('active');
  document.querySelectorAll('#sidebarNav .nav-item, #bottomNav .nav-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll(`[data-tab="${tab}"]`).forEach(n => n.classList.add('active'));
  updateFab();
  renderCurrentTab();
}

function updateFab() {
  const fab = document.getElementById('fab');
  if (currentTab === 'home') fab.classList.add('hidden');
  else fab.classList.remove('hidden');
}

function fabClick() {
  switch(currentTab) {
    case 'banks':  openModal('add-account', { defaultType: 'bank' }); break;
    case 'cards':  openModal('add-account', { defaultType: 'cc' }); break;
    case 'loans':  openModal('add-loan'); break;
    case 'invest': openModal('add-investment'); break;
    case 'insure': openModal('add-insurance'); break;
    case 'budget': openModal('add-budget'); break;
    default:       openModal('add-transaction');
  }
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', () => switchTab(item.dataset.tab));
});

// ========== CURRENCY TOGGLE ==========
function toggleCurrency() {
  displayCurrency = displayCurrency === 'INR' ? 'NZD' : 'INR';
  document.getElementById('pillINR').classList.toggle('active', displayCurrency === 'INR');
  document.getElementById('pillNZD').classList.toggle('active', displayCurrency === 'NZD');
  renderCurrentTab();
}

// ========== TOAST ==========
let toastTimer;
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.borderColor = type === 'error' ? 'var(--red)' : type === 'success' ? 'var(--green)' : '';
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// ========== MODAL ==========
function openModal(type, data = null) {
  const overlay = document.getElementById('modalOverlay');
  document.getElementById('modalContent').innerHTML = buildModalHTML(type, data);
  overlay.classList.add('show');
  bindModalEvents(type, data);
  // Focus first input
  setTimeout(() => {
    const first = document.querySelector('#modalContent .form-input, #modalContent .form-select');
    if (first) first.focus();
  }, 100);
}

function closeModal(e) {
  if (e && e.target !== document.getElementById('modalOverlay')) return;
  document.getElementById('modalOverlay').classList.remove('show');
}

function closeModalDirect() {
  document.getElementById('modalOverlay').classList.remove('show');
}

// ========== MODAL HTML BUILDERS ==========
function buildModalHTML(type, data) {
  const d = data || {};

  if (type === 'add-account') {
    const isCC = d.defaultType === 'cc';
    return `
    <div class="modal-title">${isCC ? '💳 Add Credit Card' : '🏦 Add Account'}</div>
    <div class="form-group">
      <label class="form-label">Account Name</label>
      <input class="form-input" id="mf-name" placeholder="e.g. SBI Savings, HDFC CC">
    </div>
    <div class="form-group">
      <label class="form-label">Type</label>
      <div class="seg-control" id="mf-type-seg">
        <span class="seg-btn ${!isCC ? 'active' : ''}" data-val="bank">🏦 Bank</span>
        <span class="seg-btn ${isCC ? 'active' : ''}" data-val="cc">💳 Credit Card</span>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Currency</label>
      <div class="seg-control" id="mf-curr-seg">
        <span class="seg-btn active" data-val="INR">₹ INR</span>
        <span class="seg-btn" data-val="NZD">NZ$ NZD</span>
      </div>
    </div>
    <div id="mf-bank-fields">
      <div class="form-group">
        <label class="form-label">Current Balance</label>
        <input class="form-input mono" id="mf-balance" type="number" placeholder="0.00" value="0">
      </div>
    </div>
    <div id="mf-cc-fields" style="display:none">
      <div class="form-group">
        <label class="form-label">Current Outstanding / Expense</label>
        <input class="form-input mono" id="mf-expense" type="number" placeholder="0.00" value="0">
      </div>
      <div class="form-group">
        <label class="form-label">Credit Limit</label>
        <input class="form-input mono" id="mf-limit" type="number" placeholder="0.00" value="0">
      </div>
    </div>
    <button class="btn btn-gold" style="width:100%;margin-top:4px;justify-content:center" id="mf-save">Save Account</button>`;
  }

  if (type === 'add-transaction') {
    const accOpts = (allData.accounts || []).map(a =>
      `<option value="${a.id}">${esc(a.name)}</option>`).join('');
    const catOpts = TXN_CATEGORIES.map(c =>
      `<option value="${c.label}">${c.emoji} ${c.label}</option>`).join('');
    if (!accOpts) return `<div class="modal-title">💸 Add Transaction</div><div class="empty-state">Please add an account first.</div>`;
    return `
    <div class="modal-title">💸 Transaction</div>
    <div class="form-group">
      <label class="form-label">Account</label>
      <select class="form-select" id="mf-tacc">${accOpts}</select>
    </div>
    <div class="form-group">
      <label class="form-label">Type</label>
      <div class="seg-control" id="mf-ttype-seg">
        <span class="seg-btn active" data-val="debit">🔴 Debit / Expense</span>
        <span class="seg-btn" data-val="credit">🟢 Credit / Income</span>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Amount</label>
      <input class="form-input mono" id="mf-tamount" type="number" placeholder="0.00" min="0">
    </div>
    <div class="form-group">
      <label class="form-label">Description</label>
      <input class="form-input" id="mf-tdesc" placeholder="What was this for?">
    </div>
    <div class="form-group">
      <label class="form-label">Category</label>
      <select class="form-select" id="mf-tcat">${catOpts}</select>
    </div>
    <div class="form-group">
      <label class="form-label">Date</label>
      <input class="form-input" id="mf-tdate" type="date" value="${today()}">
    </div>
    <button class="btn btn-gold" style="width:100%;margin-top:4px;justify-content:center" id="mf-save">Save Transaction</button>`;
  }

  if (type === 'add-loan') {
    return `
    <div class="modal-title">🤝 Add Loan</div>
    <div class="form-group">
      <label class="form-label">Person / Lender Name</label>
      <input class="form-input" id="mf-lname" placeholder="Name">
    </div>
    <div class="form-group">
      <label class="form-label">Type</label>
      <div class="seg-control" id="mf-ltype-seg">
        <span class="seg-btn active" data-val="owed">💸 I Owe</span>
        <span class="seg-btn" data-val="lent">🤲 I Lent</span>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Currency</label>
      <div class="seg-control" id="mf-lcurr-seg">
        <span class="seg-btn active" data-val="INR">₹ INR</span>
        <span class="seg-btn" data-val="NZD">NZ$ NZD</span>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Principal Amount</label>
      <input class="form-input mono" id="mf-lprincipal" type="number" placeholder="0.00">
    </div>
    <div class="form-group">
      <label class="form-label">Outstanding Amount</label>
      <input class="form-input mono" id="mf-loutstanding" type="number" placeholder="0.00">
    </div>
    <div class="form-group">
      <label class="form-label">Interest Rate (% p.a.)</label>
      <input class="form-input mono" id="mf-lrate" type="number" placeholder="0" step="0.1">
    </div>
    <div class="form-group">
      <label class="form-label">Monthly EMI / Payment</label>
      <input class="form-input mono" id="mf-lemi" type="number" placeholder="0.00">
    </div>
    <div class="form-group">
      <label class="form-label">Notes</label>
      <input class="form-input" id="mf-lnotes" placeholder="Optional notes">
    </div>
    <button class="btn btn-gold" style="width:100%;margin-top:4px;justify-content:center" id="mf-save">Save Loan</button>`;
  }

  if (type === 'add-investment') {
    const typeOpts = INV_TYPES.map(t => `<option>${t}</option>`).join('');
    return `
    <div class="modal-title">📈 Add Investment</div>
    <div class="form-group">
      <label class="form-label">Name</label>
      <input class="form-input" id="mf-iname" placeholder="e.g. HDFC Nifty 50 Fund">
    </div>
    <div class="form-group">
      <label class="form-label">Type</label>
      <select class="form-select" id="mf-itype">${typeOpts}</select>
    </div>
    <div class="form-group">
      <label class="form-label">Currency</label>
      <div class="seg-control" id="mf-icurr-seg">
        <span class="seg-btn active" data-val="INR">₹ INR</span>
        <span class="seg-btn" data-val="NZD">NZ$ NZD</span>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Amount Invested</label>
      <input class="form-input mono" id="mf-iinvested" type="number" placeholder="0.00">
    </div>
    <div class="form-group">
      <label class="form-label">Current Value</label>
      <input class="form-input mono" id="mf-ivalue" type="number" placeholder="0.00">
    </div>
    <div class="form-group">
      <label class="form-label">Units / Quantity (optional)</label>
      <input class="form-input mono" id="mf-iunits" type="number" placeholder="0">
    </div>
    <div class="form-group">
      <label class="form-label">Notes</label>
      <input class="form-input" id="mf-inotes" placeholder="Optional notes">
    </div>
    <button class="btn btn-gold" style="width:100%;margin-top:4px;justify-content:center" id="mf-save">Save Investment</button>`;
  }

  if (type === 'add-insurance') {
    const typeOpts = INS_TYPES.map(t => `<option>${t}</option>`).join('');
    return `
    <div class="modal-title">🛡️ Add Insurance</div>
    <div class="form-group">
      <label class="form-label">Policy Name</label>
      <input class="form-input" id="mf-pname" placeholder="e.g. LIC Term Plan">
    </div>
    <div class="form-group">
      <label class="form-label">Type</label>
      <select class="form-select" id="mf-ptype">${typeOpts}</select>
    </div>
    <div class="form-group">
      <label class="form-label">Premium Amount (₹)</label>
      <input class="form-input mono" id="mf-ppremium" type="number" placeholder="0.00">
    </div>
    <div class="form-group">
      <label class="form-label">Frequency</label>
      <div class="seg-control" id="mf-pfreq-seg">
        <span class="seg-btn active" data-val="Monthly">Monthly</span>
        <span class="seg-btn" data-val="Quarterly">Quarterly</span>
        <span class="seg-btn" data-val="Yearly">Yearly</span>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Coverage Amount (₹)</label>
      <input class="form-input mono" id="mf-pcoverage" type="number" placeholder="0.00">
    </div>
    <div class="form-group">
      <label class="form-label">Next Due Date</label>
      <input class="form-input" id="mf-pdue" type="date" value="${today()}">
    </div>
    <div class="form-group">
      <label class="form-label">Notes</label>
      <input class="form-input" id="mf-pnotes" placeholder="Policy number, provider, etc.">
    </div>
    <button class="btn btn-gold" style="width:100%;margin-top:4px;justify-content:center" id="mf-save">Save Insurance</button>`;
  }

  if (type === 'add-budget') {
    const catOpts = TXN_CATEGORIES.map(c =>
      `<option value="${c.label}">${c.emoji} ${c.label}</option>`).join('');
    return `
    <div class="modal-title">🎯 Add Budget</div>
    <div class="form-group">
      <label class="form-label">Category</label>
      <select class="form-select" id="mf-bcat">${catOpts}</select>
    </div>
    <div class="form-group">
      <label class="form-label">Monthly Limit (₹)</label>
      <input class="form-input mono" id="mf-blimit" type="number" placeholder="0.00">
    </div>
    <button class="btn btn-gold" style="width:100%;margin-top:4px;justify-content:center" id="mf-save">Save Budget</button>`;
  }

  if (type === 'edit-balance') {
    const acc = (allData.accounts || []).find(a => a.id == d.id);
    if (!acc) return '';
    const isCC = acc.type === 'cc';
    return `
    <div class="modal-title">✏️ Edit ${esc(acc.name)}</div>
    ${isCC ? `
    <div class="form-group">
      <label class="form-label">Outstanding / Expense</label>
      <input class="form-input mono" id="mf-expense" type="number" value="${acc.expense || 0}">
    </div>
    <div class="form-group">
      <label class="form-label">Credit Limit</label>
      <input class="form-input mono" id="mf-limit" type="number" value="${acc.credit_limit || 0}">
    </div>` : `
    <div class="form-group">
      <label class="form-label">Current Balance</label>
      <input class="form-input mono" id="mf-balance" type="number" value="${acc.balance || 0}">
    </div>`}
    <div style="display:flex;gap:10px;margin-top:4px">
      <button class="btn btn-gold" style="flex:1;justify-content:center" id="mf-save">Update</button>
      <button class="btn btn-red btn-sm" style="justify-content:center" onclick="confirmDelete('account',${acc.id})">🗑️ Delete</button>
    </div>`;
  }

  if (type === 'edit-loan') {
    const loan = (allData.loans || []).find(l => l.id == d.id);
    if (!loan) return '';
    return `
    <div class="modal-title">✏️ Edit Loan — ${esc(loan.name)}</div>
    <div class="form-group">
      <label class="form-label">Outstanding Amount</label>
      <input class="form-input mono" id="mf-loutstanding" type="number" value="${loan.outstanding || 0}">
    </div>
    <div class="form-group">
      <label class="form-label">Monthly EMI</label>
      <input class="form-input mono" id="mf-lemi" type="number" value="${loan.emi || 0}">
    </div>
    <div class="form-group">
      <label class="form-label">Notes</label>
      <input class="form-input" id="mf-lnotes" value="${esc(loan.notes || '')}">
    </div>
    <div style="display:flex;gap:10px;margin-top:4px">
      <button class="btn btn-gold" style="flex:1;justify-content:center" id="mf-save">Update</button>
      <button class="btn btn-red btn-sm" style="justify-content:center" onclick="confirmDelete('loan',${loan.id})">🗑️ Delete</button>
    </div>`;
  }

  if (type === 'edit-investment') {
    const inv = (allData.investments || []).find(i => i.id == d.id);
    if (!inv) return '';
    return `
    <div class="modal-title">✏️ Edit — ${esc(inv.name)}</div>
    <div class="form-group">
      <label class="form-label">Current Value</label>
      <input class="form-input mono" id="mf-ivalue" type="number" value="${inv.current_value || inv.invested || 0}">
    </div>
    <div class="form-group">
      <label class="form-label">Amount Invested</label>
      <input class="form-input mono" id="mf-iinvested" type="number" value="${inv.invested || 0}">
    </div>
    <div class="form-group">
      <label class="form-label">Notes</label>
      <input class="form-input" id="mf-inotes" value="${esc(inv.notes || '')}">
    </div>
    <div style="display:flex;gap:10px;margin-top:4px">
      <button class="btn btn-gold" style="flex:1;justify-content:center" id="mf-save">Update</button>
      <button class="btn btn-red btn-sm" style="justify-content:center" onclick="confirmDelete('investment',${inv.id})">🗑️ Delete</button>
    </div>`;
  }

  if (type === 'edit-insurance') {
    const ins = (allData.insurances || []).find(i => i.id == d.id);
    if (!ins) return '';
    return `
    <div class="modal-title">✏️ Edit — ${esc(ins.name)}</div>
    <div class="form-group">
      <label class="form-label">Premium Amount</label>
      <input class="form-input mono" id="mf-ppremium" type="number" value="${ins.premium || 0}">
    </div>
    <div class="form-group">
      <label class="form-label">Next Due Date</label>
      <input class="form-input" id="mf-pdue" type="date" value="${ins.next_due || today()}">
    </div>
    <div class="form-group">
      <label class="form-label">Notes</label>
      <input class="form-input" id="mf-pnotes" value="${esc(ins.notes || '')}">
    </div>
    <div style="display:flex;gap:10px;margin-top:4px">
      <button class="btn btn-gold" style="flex:1;justify-content:center" id="mf-save">Update</button>
      <button class="btn btn-red btn-sm" style="justify-content:center" onclick="confirmDelete('insurance',${ins.id})">🗑️ Delete</button>
    </div>`;
  }

  if (type === 'fx-rate') {
    return `
    <div class="modal-title">💱 FX Rate (INR per NZD)</div>
    <div class="form-group">
      <label class="form-label">1 NZD = ? INR</label>
      <input class="form-input mono" id="mf-fxrate" type="number" step="0.01" value="${fxRate}">
    </div>
    <p style="font-size:12px;color:var(--text2);margin-bottom:14px">Update the exchange rate to get accurate cross-currency totals.</p>
    <button class="btn btn-gold" style="width:100%;justify-content:center" id="mf-save">Update Rate</button>`;
  }

  if (type === 'confirm-delete') {
    return `
    <div class="modal-title">🗑️ Confirm Delete</div>
    <p style="color:var(--text2);font-size:14px;margin-bottom:4px">Are you sure you want to delete this item? This cannot be undone.</p>
    <div class="confirm-actions">
      <button class="btn btn-outline" style="justify-content:center" onclick="closeModalDirect()">Cancel</button>
      <button class="btn btn-red" style="justify-content:center" id="mf-confirm-delete" data-type="${d.itemType}" data-id="${d.id}">Delete</button>
    </div>`;
  }

  return '<div class="empty-state">Unknown form.</div>';
}

// ========== SEGMENT CONTROL HELPER ==========
function getSegVal(id) {
  const seg = document.getElementById(id);
  if (!seg) return '';
  const active = seg.querySelector('.seg-btn.active');
  return active ? active.dataset.val : '';
}

// ========== BIND MODAL EVENTS ==========
function bindModalEvents(type, data) {
  const d = data || {};

  // Bind all segmented controls
  document.querySelectorAll('#modalContent .seg-control').forEach(seg => {
    seg.querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', function() {
        this.parentElement.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        // Toggle bank/cc fields in add-account
        if (seg.id === 'mf-type-seg') {
          const isCCNow = this.dataset.val === 'cc';
          const bf = document.getElementById('mf-bank-fields');
          const cf = document.getElementById('mf-cc-fields');
          if (bf) bf.style.display = isCCNow ? 'none' : '';
          if (cf) cf.style.display = isCCNow ? '' : 'none';
        }
      });
    });
  });

  // Initialize cc/bank field visibility
  if (type === 'add-account') {
    const isCCInit = d.defaultType === 'cc';
    const bf = document.getElementById('mf-bank-fields');
    const cf = document.getElementById('mf-cc-fields');
    if (bf) bf.style.display = isCCInit ? 'none' : '';
    if (cf) cf.style.display = isCCInit ? '' : 'none';
  }

  const saveBtn = document.getElementById('mf-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => handleSave(type, data));
  }

  const delBtn = document.getElementById('mf-confirm-delete');
  if (delBtn) {
    delBtn.addEventListener('click', () => {
      doDelete(delBtn.dataset.type, parseInt(delBtn.dataset.id));
    });
  }
}

// ========== SAVE HANDLERS ==========
function handleSave(type, data) {
  const d = data || {};

  if (type === 'add-account') {
    const name = document.getElementById('mf-name').value.trim();
    if (!name) { showToast('Please enter account name', 'error'); return; }
    const accType = getSegVal('mf-type-seg');
    const curr    = getSegVal('mf-curr-seg');
    const isCC    = accType === 'cc';
    const acc = {
      id: genId(),
      name,
      type: accType,
      currency: curr,
      balance: isCC ? 0 : parseFloat(document.getElementById('mf-balance').value || 0),
      expense: isCC ? parseFloat(document.getElementById('mf-expense').value || 0) : 0,
      credit_limit: isCC ? parseFloat(document.getElementById('mf-limit').value || 0) : 0,
    };
    allData.accounts.push(acc);
    saveData();
    showToast('Account saved ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'add-transaction') {
    const amount = parseFloat(document.getElementById('mf-tamount').value || 0);
    if (!amount || amount <= 0) { showToast('Enter a valid amount', 'error'); return; }
    const accId = parseInt(document.getElementById('mf-tacc').value);
    const txnType = getSegVal('mf-ttype-seg');
    const txn = {
      id: genId(),
      account_id: accId,
      type: txnType,
      amount,
      description: document.getElementById('mf-tdesc').value.trim() || 'Transaction',
      category: document.getElementById('mf-tcat').value,
      date: document.getElementById('mf-tdate').value,
    };
    allData.transactions.unshift(txn);
    // Update account balance
    const acc = allData.accounts.find(a => a.id === accId);
    if (acc) {
      if (acc.type === 'bank') {
        acc.balance = parseFloat(acc.balance || 0) + (txnType === 'credit' ? amount : -amount);
      } else {
        acc.expense = parseFloat(acc.expense || 0) + (txnType === 'debit' ? amount : -amount);
        if (acc.expense < 0) acc.expense = 0;
      }
    }
    saveData();
    showToast('Transaction saved ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'add-loan') {
    const name = document.getElementById('mf-lname').value.trim();
    if (!name) { showToast('Enter person name', 'error'); return; }
    const loan = {
      id: genId(),
      name,
      loan_type: getSegVal('mf-ltype-seg'),
      currency: getSegVal('mf-lcurr-seg'),
      principal: parseFloat(document.getElementById('mf-lprincipal').value || 0),
      outstanding: parseFloat(document.getElementById('mf-loutstanding').value || 0),
      rate: parseFloat(document.getElementById('mf-lrate').value || 0),
      emi: parseFloat(document.getElementById('mf-lemi').value || 0),
      notes: document.getElementById('mf-lnotes').value.trim(),
    };
    allData.loans.push(loan);
    saveData();
    showToast('Loan saved ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'add-investment') {
    const name = document.getElementById('mf-iname').value.trim();
    if (!name) { showToast('Enter investment name', 'error'); return; }
    const inv = {
      id: genId(),
      name,
      inv_type: document.getElementById('mf-itype').value,
      currency: getSegVal('mf-icurr-seg'),
      invested: parseFloat(document.getElementById('mf-iinvested').value || 0),
      current_value: parseFloat(document.getElementById('mf-ivalue').value || 0),
      units: parseFloat(document.getElementById('mf-iunits').value || 0),
      notes: document.getElementById('mf-inotes').value.trim(),
    };
    allData.investments.push(inv);
    saveData();
    showToast('Investment saved ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'add-insurance') {
    const name = document.getElementById('mf-pname').value.trim();
    if (!name) { showToast('Enter policy name', 'error'); return; }
    const ins = {
      id: genId(),
      name,
      ins_type: document.getElementById('mf-ptype').value,
      premium: parseFloat(document.getElementById('mf-ppremium').value || 0),
      frequency: getSegVal('mf-pfreq-seg'),
      coverage: parseFloat(document.getElementById('mf-pcoverage').value || 0),
      next_due: document.getElementById('mf-pdue').value,
      notes: document.getElementById('mf-pnotes').value.trim(),
    };
    allData.insurances.push(ins);
    saveData();
    showToast('Insurance saved ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'add-budget') {
    const cat = document.getElementById('mf-bcat').value;
    const limit = parseFloat(document.getElementById('mf-blimit').value || 0);
    if (!limit || limit <= 0) { showToast('Enter a valid limit', 'error'); return; }
    const existing = allData.budgets.findIndex(b => b.category === cat);
    if (existing >= 0) {
      allData.budgets[existing].monthly_limit = limit;
    } else {
      allData.budgets.push({ id: genId(), category: cat, monthly_limit: limit });
    }
    saveData();
    showToast('Budget saved ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'edit-balance') {
    const acc = allData.accounts.find(a => a.id == d.id);
    if (!acc) return;
    if (acc.type === 'cc') {
      acc.expense      = parseFloat(document.getElementById('mf-expense').value || 0);
      acc.credit_limit = parseFloat(document.getElementById('mf-limit').value || 0);
    } else {
      acc.balance = parseFloat(document.getElementById('mf-balance').value || 0);
    }
    saveData();
    showToast('Updated ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'edit-loan') {
    const loan = allData.loans.find(l => l.id == d.id);
    if (!loan) return;
    loan.outstanding = parseFloat(document.getElementById('mf-loutstanding').value || 0);
    loan.emi         = parseFloat(document.getElementById('mf-lemi').value || 0);
    loan.notes       = document.getElementById('mf-lnotes').value.trim();
    saveData();
    showToast('Loan updated ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'edit-investment') {
    const inv = allData.investments.find(i => i.id == d.id);
    if (!inv) return;
    inv.current_value = parseFloat(document.getElementById('mf-ivalue').value || 0);
    inv.invested      = parseFloat(document.getElementById('mf-iinvested').value || 0);
    inv.notes         = document.getElementById('mf-inotes').value.trim();
    saveData();
    showToast('Investment updated ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'edit-insurance') {
    const ins = allData.insurances.find(i => i.id == d.id);
    if (!ins) return;
    ins.premium  = parseFloat(document.getElementById('mf-ppremium').value || 0);
    ins.next_due = document.getElementById('mf-pdue').value;
    ins.notes    = document.getElementById('mf-pnotes').value.trim();
    saveData();
    showToast('Insurance updated ✓', 'success');
    closeModalDirect();
    renderCurrentTab();
    return;
  }

  if (type === 'fx-rate') {
    const rate = parseFloat(document.getElementById('mf-fxrate').value || fxRate);
    if (rate > 0) {
      fxRate = rate;
      localStorage.setItem('finvault_fxrate', rate);
      showToast(`FX rate updated: 1 NZD = ₹${rate}`, 'success');
      closeModalDirect();
      renderCurrentTab();
    }
    return;
  }
}

// ========== DELETE HELPERS ==========
function confirmDelete(itemType, id) {
  closeModalDirect();
  setTimeout(() => openModal('confirm-delete', { itemType, id }), 200);
}

function doDelete(itemType, id) {
  if (itemType === 'account') {
    allData.accounts = allData.accounts.filter(a => a.id !== id);
    allData.transactions = allData.transactions.filter(t => t.account_id !== id);
  } else if (itemType === 'loan') {
    allData.loans = allData.loans.filter(l => l.id !== id);
  } else if (itemType === 'transaction') {
    allData.transactions = allData.transactions.filter(t => t.id !== id);
  } else if (itemType === 'investment') {
    allData.investments = allData.investments.filter(i => i.id !== id);
  } else if (itemType === 'insurance') {
    allData.insurances = allData.insurances.filter(i => i.id !== id);
  } else if (itemType === 'budget') {
    allData.budgets = allData.budgets.filter(b => b.id !== id);
  }
  saveData();
  showToast('Deleted', 'success');
  closeModalDirect();
  renderCurrentTab();
}

function deleteTransaction(id) {
  confirmDelete('transaction', id);
}

// ========== RENDER DISPATCH ==========
function renderCurrentTab() {
  switch(currentTab) {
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

// ========== HOME ==========
function renderHome() {
  const np = netPosition();
  const page = document.getElementById('page-home');

  const secSym   = displayCurrency === 'INR' ? 'NZ$' : '₹';
  const secVal   = displayCurrency === 'INR'
    ? (np.net / fxRate).toFixed(2)
    : (np.net * fxRate).toFixed(2);
  const secLabel = displayCurrency === 'INR' ? 'NZD' : 'INR';

  // Monthly summary
  const now = new Date();
  const ym  = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const thisMonth = (allData.transactions || []).filter(t => (t.date || '').startsWith(ym));
  const monthIncome  = thisMonth.filter(t => t.type === 'credit').reduce((s, t) => s + parseFloat(t.amount), 0);
  const monthExpense = thisMonth.filter(t => t.type === 'debit').reduce((s, t) => s + parseFloat(t.amount), 0);

  let html = `
  <div class="hero-card">
    <div class="hero-label">NET POSITION</div>
    <div class="hero-amount mono">${fmt(np.net)}</div>
    <div class="hero-sub mono">${secSym}${secVal} · ${secLabel}
      &nbsp;·&nbsp; <span style="color:var(--text3);cursor:pointer;font-size:11px" onclick="openModal('fx-rate')">⚙️ 1 NZD = ₹${fxRate}</span>
    </div>
    <div class="chips-row">
      <span class="chip chip-green">💵 Cash ${fmt(np.cash)}</span>
      <span class="chip chip-red">💳 CC Due ${fmt(np.ccExp)}</span>
      <span class="chip chip-orange">💸 Owe ${fmt(np.owe)}</span>
      <span class="chip chip-purple">🤲 Lent ${fmt(np.lent)}</span>
      ${np.invested > 0 ? `<span class="chip chip-teal">📈 Invested ${fmt(np.invested)}</span>` : ''}
    </div>
  </div>

  <div class="stats-row">
    <div class="stat-card">
      <div class="stat-label">📅 This Month Income</div>
      <div class="stat-value" style="color:var(--green)">${fmt(monthIncome)}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">📅 This Month Expense</div>
      <div class="stat-value" style="color:var(--red)">${fmt(monthExpense)}</div>
    </div>
  </div>

  <div class="quick-actions">
    <button class="btn btn-outline" onclick="openModal('add-account')">➕ Account</button>
    <button class="btn btn-outline" onclick="openModal('add-loan')">🤝 Loan</button>
    <button class="btn btn-outline" onclick="openModal('add-transaction')">💸 Txn</button>
    <button class="btn btn-outline" onclick="openModal('add-investment')">📈 Invest</button>
  </div>`;

  // Bank accounts
  const banks = (allData.accounts || []).filter(a => a.type === 'bank');
  if (banks.length > 0) {
    html += '<div class="section-title">🏦 Bank Accounts</div>';
    banks.forEach(a => {
      const inrBal = toINR(a.balance || 0, a.currency);
      html += `
      <div class="list-item" onclick="openModal('edit-balance',{id:${a.id}})" style="cursor:pointer">
        <div class="item-icon">${getAccountEmoji(a)}</div>
        <div class="item-info">
          <strong>${esc(a.name)}</strong>
          <small>${a.currency} Account</small>
        </div>
        <span class="item-amount mono" style="color:var(--green)">${fmtPlain(inrBal)}</span>
      </div>`;
    });
  }

  // Credit cards
  const ccs = (allData.accounts || []).filter(a => a.type === 'cc');
  if (ccs.length > 0) {
    html += '<div class="section-title">💳 Credit Cards</div>';
    ccs.forEach(a => {
      const inrExp = toINR(a.expense || 0, a.currency);
      html += `
      <div class="list-item" onclick="openModal('edit-balance',{id:${a.id}})" style="cursor:pointer">
        <div class="item-icon">💳</div>
        <div class="item-info">
          <strong>${esc(a.name)}</strong>
          <small>Due</small>
        </div>
        <span class="item-amount mono" style="color:var(--red)">${fmtPlain(inrExp)}</span>
      </div>`;
    });
  }

  // Recent transactions
  const recent = (allData.transactions || []).slice(0, 8);
  if (recent.length > 0) {
    html += '<div class="section-title">📋 Recent Transactions</div>';
    recent.forEach(t => {
      const acc   = (allData.accounts || []).find(a => a.id == t.account_id);
      const color = t.type === 'credit' ? 'var(--green)' : 'var(--red)';
      const sign  = t.type === 'credit' ? '+' : '−';
      html += `
      <div class="list-item">
        <div class="item-icon">${catEmoji(t.category)}</div>
        <div class="item-info">
          <strong>${esc(t.description)}</strong>
          <small>${acc ? esc(acc.name) : 'Deleted'} · ${t.date}</small>
        </div>
        <span class="item-amount mono" style="color:${color}">${sign}${fmtPlain(parseFloat(t.amount))}</span>
      </div>`;
    });
    if ((allData.transactions || []).length > 8) {
      html += `<div style="text-align:center;margin-top:10px">
        <button class="btn btn-sm btn-outline" onclick="switchTab('txns')">View All Transactions →</button>
      </div>`;
    }
  }

  if (banks.length === 0 && ccs.length === 0 && recent.length === 0) {
    html += `<div class="empty-state">
      <span class="empty-icon">💰</span>
      Welcome to Finance Vault!<br>Add your first account or transaction to get started.
    </div>`;
  }

  page.innerHTML = html;
}

// ========== BANKS ==========
function renderBanks() {
  const page  = document.getElementById('page-banks');
  const banks = (allData.accounts || []).filter(a => a.type === 'bank');
  let totalINR = 0;
  banks.forEach(a => totalINR += toINR(a.balance || 0, a.currency));

  let html = '';
  if (banks.length === 0) {
    html = `<div class="empty-state"><span class="empty-icon">🏦</span>No bank accounts yet.<br>Tap + to add one.</div>`;
  } else {
    html = `<div class="section-title">Bank Accounts</div>`;
    banks.forEach(a => {
      const inrBal = toINR(a.balance || 0, a.currency);
      html += `
      <div class="card" style="cursor:pointer" onclick="openModal('edit-balance',{id:${a.id}})">
        <div style="display:flex;align-items:center;gap:12px">
          <div class="item-icon" style="width:44px;height:44px;font-size:22px">${getAccountEmoji(a)}</div>
          <div class="item-info">
            <strong style="font-size:15px">${esc(a.name)}</strong>
            <small>${a.currency} Savings Account</small>
          </div>
          <div style="text-align:right">
            <div class="mono" style="font-size:16px;font-weight:700;color:var(--green)">${fmtPlain(inrBal)}</div>
            ${a.currency === 'NZD' ? `<div style="font-size:10px;color:var(--text3)">NZ$${parseFloat(a.balance||0).toFixed(2)}</div>` : ''}
          </div>
        </div>
      </div>`;
    });
    html += `<div class="total-pill">🏦 Total Cash: <span class="mono">${fmtPlain(totalINR)}</span></div>`;
  }
  page.innerHTML = html;
}

// ========== CARDS ==========
function renderCards() {
  const page = document.getElementById('page-cards');
  const ccs  = (allData.accounts || []).filter(a => a.type === 'cc');
  let totalDue = 0;
  ccs.forEach(a => totalDue += toINR(a.expense || 0, a.currency));

  let html = '';
  if (ccs.length === 0) {
    html = `<div class="empty-state"><span class="empty-icon">💳</span>No credit cards yet.<br>Tap + to add one.</div>`;
  } else {
    html = `<div class="section-title">Credit Cards</div>`;
    ccs.forEach(a => {
      const inrExp   = toINR(a.expense || 0, a.currency);
      const inrLimit = toINR(a.credit_limit || 0, a.currency);
      const utilPct  = inrLimit > 0 ? Math.min(100, (inrExp / inrLimit) * 100) : 0;
      const utilColor = utilPct > 80 ? 'var(--red)' : utilPct > 50 ? 'var(--orange)' : 'var(--green)';
      html += `
      <div class="card" style="cursor:pointer" onclick="openModal('edit-balance',{id:${a.id}})">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
          <div class="item-icon" style="width:44px;height:44px;font-size:22px">💳</div>
          <div class="item-info">
            <strong style="font-size:15px">${esc(a.name)}</strong>
            <small>${a.currency} Credit Card</small>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:8px">
          <div>
            <div style="font-size:10px;color:var(--text2);text-transform:uppercase;letter-spacing:.06em;font-weight:700">Outstanding</div>
            <div class="mono" style="font-size:20px;font-weight:700;color:var(--red)">${fmtPlain(inrExp)}</div>
          </div>
          ${inrLimit > 0 ? `<div style="text-align:right">
            <div style="font-size:10px;color:var(--text2);text-transform:uppercase;letter-spacing:.06em;font-weight:700">Credit Limit</div>
            <div class="mono" style="font-size:14px;color:var(--text2)">${fmtPlain(inrLimit)}</div>
          </div>` : ''}
        </div>
        ${inrLimit > 0 ? `
        <div class="progress-bar">
          <div class="progress-fill" style="width:${utilPct.toFixed(1)}%;background:${utilColor}"></div>
        </div>
        <div style="font-size:10px;color:${utilColor};margin-top:4px;font-weight:600">${utilPct.toFixed(0)}% utilised</div>` : ''}
      </div>`;
    });
    html += `<div class="total-pill" style="background:var(--red-dim);color:var(--red)">💳 Total Due: <span class="mono">${fmtPlain(totalDue)}</span></div>`;
  }
  page.innerHTML = html;
}

// ========== LOANS ==========
function renderLoans() {
  const page  = document.getElementById('page-loans');
  const loans = allData.loans || [];
  let oweTotal = 0, lentTotal = 0;
  loans.forEach(l => {
    if (l.loan_type === 'owed') oweTotal  += toINR(l.outstanding || 0, l.currency);
    else                        lentTotal += toINR(l.outstanding || 0, l.currency);
  });

  let html = '';
  if (loans.length === 0) {
    html = `<div class="empty-state"><span class="empty-icon">🤝</span>No loans tracked yet.<br>Tap + to add one.</div>`;
  } else {
    const owed = loans.filter(l => l.loan_type === 'owed');
    const lent = loans.filter(l => l.loan_type === 'lent');

    if (owed.length > 0) {
      html += '<div class="section-title">💸 I Owe</div>';
      owed.forEach(l => {
        const inrOut = toINR(l.outstanding || 0, l.currency);
        const pct    = l.principal > 0 ? Math.min(100, ((l.principal - l.outstanding) / l.principal) * 100) : 0;
        html += `
        <div class="card" style="cursor:pointer" onclick="openModal('edit-loan',{id:${l.id}})">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">
            <div class="item-icon" style="width:44px;height:44px;font-size:22px">💸</div>
            <div class="item-info">
              <strong style="font-size:15px">${esc(l.name)}</strong>
              ${l.rate > 0 ? `<small>${l.rate}% p.a. · EMI ${fmtPlain(toINR(l.emi||0, l.currency))}/mo</small>` : '<small>No interest</small>'}
            </div>
            <div class="mono" style="font-size:16px;font-weight:700;color:var(--orange)">${fmtPlain(inrOut)}</div>
          </div>
          ${l.principal > 0 ? `
          <div class="progress-bar">
            <div class="progress-fill" style="width:${pct.toFixed(1)}%;background:var(--green)"></div>
          </div>
          <div style="font-size:10px;color:var(--text2);margin-top:4px">${pct.toFixed(0)}% repaid of ${fmtPlain(toINR(l.principal,l.currency))}</div>` : ''}
          ${l.notes ? `<div style="font-size:11px;color:var(--text3);margin-top:6px">📝 ${esc(l.notes)}</div>` : ''}
        </div>`;
      });
    }

    if (lent.length > 0) {
      html += '<div class="section-title">🤲 I Lent</div>';
      lent.forEach(l => {
        const inrOut = toINR(l.outstanding || 0, l.currency);
        html += `
        <div class="card" style="cursor:pointer" onclick="openModal('edit-loan',{id:${l.id}})">
          <div style="display:flex;align-items:center;gap:12px">
            <div class="item-icon" style="width:44px;height:44px;font-size:22px">🤲</div>
            <div class="item-info">
              <strong style="font-size:15px">${esc(l.name)}</strong>
              ${l.rate > 0 ? `<small>${l.rate}% p.a.</small>` : ''}
            </div>
            <div class="mono" style="font-size:16px;font-weight:700;color:var(--purple)">${fmtPlain(inrOut)}</div>
          </div>
          ${l.notes ? `<div style="font-size:11px;color:var(--text3);margin-top:8px">📝 ${esc(l.notes)}</div>` : ''}
        </div>`;
      });
    }

    html += `
    <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap">
      ${oweTotal > 0 ? `<div class="total-pill" style="background:var(--orange-dim);color:var(--orange)">💸 Total Owed: <span class="mono">${fmtPlain(oweTotal)}</span></div>` : ''}
      ${lentTotal > 0 ? `<div class="total-pill" style="background:var(--purple-dim);color:var(--purple)">🤲 Total Lent: <span class="mono">${fmtPlain(lentTotal)}</span></div>` : ''}
    </div>`;
  }
  page.innerHTML = html;
}

// ========== INVESTMENTS ==========
function renderInvest() {
  const page = document.getElementById('page-invest');
  const invs = allData.investments || [];
  let totalInvested = 0, totalCurrent = 0;
  invs.forEach(i => {
    totalInvested += toINR(i.invested || 0, i.currency || 'INR');
    totalCurrent  += toINR(i.current_value || i.invested || 0, i.currency || 'INR');
  });
  const gainLoss = totalCurrent - totalInvested;
  const gainPct  = totalInvested > 0 ? ((gainLoss / totalInvested) * 100) : 0;

  let html = '';
  if (invs.length > 0) {
    html += `
    <div class="hero-card" style="margin-bottom:14px">
      <div class="hero-label">PORTFOLIO VALUE</div>
      <div class="hero-amount mono">${fmt(totalCurrent)}</div>
      <div class="hero-sub mono">Invested: ${fmt(totalInvested)}</div>
      <div class="chips-row">
        <span class="chip ${gainLoss >= 0 ? 'chip-green' : 'chip-red'}">${gainLoss >= 0 ? '📈' : '📉'} ${gainLoss >= 0 ? '+' : ''}${fmt(gainLoss)} (${gainPct.toFixed(2)}%)</span>
      </div>
    </div>`;
  }

  // Group by type
  const byType = {};
  invs.forEach(i => {
    if (!byType[i.inv_type]) byType[i.inv_type] = [];
    byType[i.inv_type].push(i);
  });

  if (Object.keys(byType).length === 0) {
    html += `<div class="empty-state"><span class="empty-icon">📈</span>No investments yet.<br>Tap + to add one.</div>`;
  } else {
    Object.keys(byType).forEach(type => {
      html += `<div class="section-title">${getInvEmoji(type)} ${type}</div>`;
      byType[type].forEach(i => {
        const inrInv = toINR(i.invested || 0, i.currency || 'INR');
        const inrCur = toINR(i.current_value || i.invested || 0, i.currency || 'INR');
        const gl     = inrCur - inrInv;
        const glPct  = inrInv > 0 ? ((gl / inrInv) * 100) : 0;
        const glColor = gl >= 0 ? 'var(--green)' : 'var(--red)';
        html += `
        <div class="card" style="cursor:pointer" onclick="openModal('edit-investment',{id:${i.id}})">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px">
            <div class="item-info">
              <strong style="font-size:14px">${esc(i.name)}</strong>
              ${i.units ? `<small>${i.units} units</small>` : ''}
            </div>
            <div style="text-align:right">
              <div class="mono" style="font-size:15px;font-weight:700">${fmt(inrCur)}</div>
              <div style="font-size:11px;color:${glColor};font-weight:600">${gl >= 0 ? '+' : ''}${fmt(gl)} (${glPct.toFixed(1)}%)</div>
            </div>
          </div>
          ${i.notes ? `<div style="font-size:11px;color:var(--text3)">📝 ${esc(i.notes)}</div>` : ''}
        </div>`;
      });
    });
    html += `
    <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap">
      <div class="total-pill" style="background:var(--teal-dim);color:var(--teal)">📈 Portfolio: <span class="mono">${fmtPlain(totalCurrent)}</span></div>
      <div class="total-pill" style="background:${gainLoss>=0?'var(--green-dim)':'var(--red-dim)'};color:${gainLoss>=0?'var(--green)':'var(--red)'}">
        ${gainLoss >= 0 ? '📈' : '📉'} P&L: <span class="mono">${gainLoss>=0?'+':''}${fmtPlain(gainLoss)}</span>
      </div>
    </div>`;
  }
  page.innerHTML = html;
}

// ========== INSURANCE ==========
function renderInsure() {
  const page = document.getElementById('page-insure');
  const inss = allData.insurances || [];

  let html = '';
  if (inss.length === 0) {
    html = `<div class="empty-state"><span class="empty-icon">🛡️</span>No insurance policies yet.<br>Tap + to add one.</div>`;
  } else {
    let yearlyTotal = 0;
    inss.forEach(i => {
      const mult = i.frequency === 'Monthly' ? 12 : i.frequency === 'Quarterly' ? 4 : 1;
      yearlyTotal += parseFloat(i.premium || 0) * mult;
    });

    html = `
    <div class="stats-row">
      <div class="stat-card">
        <div class="stat-label">🛡️ Policies</div>
        <div class="stat-value">${inss.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">💸 Yearly Premium</div>
        <div class="stat-value" style="color:var(--orange);font-size:16px">₹${yearlyTotal.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</div>
      </div>
    </div>`;

    html += '<div class="section-title">🛡️ All Policies</div>';
    inss.forEach(i => {
      const daysLeft = i.next_due
        ? Math.ceil((new Date(i.next_due) - new Date()) / 86400000)
        : null;
      const dueColor = daysLeft !== null
        ? (daysLeft <= 7 ? 'var(--red)' : daysLeft <= 30 ? 'var(--orange)' : 'var(--green)')
        : 'var(--text3)';
      html += `
      <div class="card" style="cursor:pointer" onclick="openModal('edit-insurance',{id:${i.id}})">
        <div style="display:flex;align-items:center;gap:12px">
          <div class="item-icon" style="width:44px;height:44px;font-size:22px">${getInsEmoji(i.ins_type)}</div>
          <div class="item-info">
            <strong style="font-size:14px">${esc(i.name)}</strong>
            <small>${i.ins_type} · ${i.frequency}</small>
          </div>
          <div style="text-align:right">
            <div class="mono" style="font-size:14px;font-weight:700">₹${parseFloat(i.premium||0).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</div>
            ${daysLeft !== null ? `<div style="font-size:10px;font-weight:700;color:${dueColor}">
              ${daysLeft < 0 ? '⚠️ Overdue' : daysLeft === 0 ? '⚠️ Due today' : `Due in ${daysLeft}d`}
            </div>` : ''}
          </div>
        </div>
        ${i.coverage > 0 ? `<div style="font-size:11px;color:var(--text2);margin-top:8px">Coverage: ₹${parseFloat(i.coverage).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</div>` : ''}
        ${i.notes ? `<div style="font-size:11px;color:var(--text3);margin-top:4px">📝 ${esc(i.notes)}</div>` : ''}
      </div>`;
    });
  }
  page.innerHTML = html;
}

// ========== TRANSACTIONS ==========
function renderTxns() {
  const page = document.getElementById('page-txns');
  let txns = allData.transactions || [];

  // Filter
  if (txnFilter !== 'all') txns = txns.filter(t => t.type === txnFilter || t.category === txnFilter);
  if (txnSearch) {
    const q = txnSearch.toLowerCase();
    txns = txns.filter(t =>
      (t.description || '').toLowerCase().includes(q) ||
      (t.category    || '').toLowerCase().includes(q)
    );
  }

  let html = `
  <div class="search-wrap">
    <input class="search-input" id="txnSearchInput" placeholder="Search transactions…" value="${esc(txnSearch)}" oninput="setTxnSearch(this.value)">
    <span class="search-icon">🔍</span>
  </div>
  <div class="filter-row">
    <button class="filter-chip ${txnFilter==='all'?'active':''}" onclick="setTxnFilter('all')">All</button>
    <button class="filter-chip ${txnFilter==='credit'?'active':''}" onclick="setTxnFilter('credit')">🟢 Income</button>
    <button class="filter-chip ${txnFilter==='debit'?'active':''}" onclick="setTxnFilter('debit')">🔴 Expense</button>
    ${TXN_CATEGORIES.slice(0,6).map(c =>
      `<button class="filter-chip ${txnFilter===c.label?'active':''}" onclick="setTxnFilter('${c.label}')">${c.emoji} ${c.label}</button>`
    ).join('')}
  </div>`;

  if (txns.length === 0) {
    html += `<div class="empty-state"><span class="empty-icon">📋</span>No transactions found.</div>`;
  } else {
    // Group by date
    const byDate = {};
    txns.forEach(t => {
      const d = t.date || 'Unknown';
      if (!byDate[d]) byDate[d] = [];
      byDate[d].push(t);
    });

    Object.keys(byDate).sort((a,b) => b.localeCompare(a)).forEach(date => {
      const dayTxns  = byDate[date];
      const dayTotal = dayTxns.reduce((s, t) => s + (t.type === 'credit' ? parseFloat(t.amount) : -parseFloat(t.amount)), 0);
      const dayColor = dayTotal >= 0 ? 'var(--green)' : 'var(--red)';
      const formattedDate = new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' });

      html += `
      <div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 6px">
        <div style="font-size:11px;font-weight:700;color:var(--text2);letter-spacing:.06em;text-transform:uppercase">${formattedDate}</div>
        <div style="font-size:12px;font-weight:700;color:${dayColor};font-family:'JetBrains Mono',monospace">${dayTotal >= 0 ? '+' : ''}${fmtPlain(dayTotal)}</div>
      </div>`;

      dayTxns.forEach(t => {
        const acc   = (allData.accounts || []).find(a => a.id == t.account_id);
        const color = t.type === 'credit' ? 'var(--green)' : 'var(--red)';
        const sign  = t.type === 'credit' ? '+' : '−';
        html += `
        <div class="list-item">
          <div class="item-icon">${catEmoji(t.category)}</div>
          <div class="item-info">
            <strong>${esc(t.description)}</strong>
            <small>${t.category || 'Other'} · ${acc ? esc(acc.name) : 'Deleted account'}</small>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="item-amount mono" style="color:${color}">${sign}${fmtPlain(parseFloat(t.amount))}</span>
            <button class="btn btn-sm" style="background:transparent;color:var(--text3);padding:4px;border-radius:6px" onclick="deleteTransaction(${t.id})" title="Delete">🗑️</button>
          </div>
        </div>`;
      });
    });
  }

  page.innerHTML = html;
}

function setTxnFilter(f) { txnFilter = f; renderTxns(); }
function setTxnSearch(v) { txnSearch = v; renderTxns(); }

// ========== BUDGET ==========
function renderBudget() {
  const page    = document.getElementById('page-budget');
  const budgets = allData.budgets || [];

  // Current month spend per category
  const now = new Date();
  const ym  = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const thisMonth = (allData.transactions || []).filter(t => (t.date || '').startsWith(ym) && t.type === 'debit');
  const spendBycat = {};
  thisMonth.forEach(t => {
    const cat = t.category || 'Other';
    spendBycat[cat] = (spendBycat[cat] || 0) + parseFloat(t.amount);
  });

  const totalBudget = budgets.reduce((s, b) => s + parseFloat(b.monthly_limit || 0), 0);
  const totalSpent  = budgets.reduce((s, b) => s + (spendBycat[b.category] || 0), 0);
  const totalPct    = totalBudget > 0 ? Math.min(100, (totalSpent / totalBudget) * 100) : 0;

  let html = '';

  if (budgets.length > 0) {
    html += `
    <div class="hero-card" style="margin-bottom:14px">
      <div class="hero-label">MONTHLY BUDGET</div>
      <div class="hero-amount mono">₹${totalBudget.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</div>
      <div class="hero-sub mono">Spent ₹${totalSpent.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')} (${totalPct.toFixed(0)}%)</div>
      <div class="progress-bar" style="height:8px;margin-top:4px">
        <div class="progress-fill" style="width:${totalPct}%;background:${totalPct>90?'var(--red)':totalPct>70?'var(--orange)':'var(--gold)'}"></div>
      </div>
    </div>`;
  }

  html += `
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
    <div class="section-title" style="margin:0">🎯 Budget Categories</div>
    <button class="btn btn-sm btn-gold" onclick="openModal('add-budget')">+ Add</button>
  </div>`;

  if (budgets.length === 0) {
    html += `<div class="empty-state"><span class="empty-icon">🎯</span>No budgets set.<br>Add category limits to track your spending.</div>`;
  } else {
    budgets.forEach(b => {
      const spent  = spendBycat[b.category] || 0;
      const limit  = parseFloat(b.monthly_limit || 1);
      const pct    = Math.min(100, (spent / limit) * 100);
      const rem    = limit - spent;
      const barColor = pct > 90 ? 'var(--red)' : pct > 70 ? 'var(--orange)' : 'var(--green)';
      html += `
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:20px">${catEmoji(b.category)}</span>
            <strong>${esc(b.category)}</strong>
          </div>
          <div style="display:flex;align-items:center;gap:10px">
            <span class="mono" style="font-size:13px;color:var(--text2)">₹${limit.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</span>
            <button class="btn btn-sm" style="background:transparent;color:var(--text3);padding:4px;border-radius:6px" onclick="confirmDelete('budget',${b.id})">🗑️</button>
          </div>
        </div>
        <div class="progress-bar">
          <div class="progress-fill" style="width:${pct.toFixed(1)}%;background:${barColor}"></div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px">
          <span style="color:${barColor};font-weight:700">₹${spent.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')} spent</span>
          <span style="color:${rem >= 0 ? 'var(--text2)' : 'var(--red)'};font-weight:600">${rem >= 0 ? `₹${rem.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')} left` : `₹${Math.abs(rem).toFixed(0)} over`}</span>
        </div>
      </div>`;
    });
  }

  // Unbudgeted categories with spend
  const budgetedCats = budgets.map(b => b.category);
  const unbudgeted   = Object.keys(spendBycat).filter(c => !budgetedCats.includes(c));
  if (unbudgeted.length > 0) {
    html += '<div class="section-title">📊 Unbudgeted Spending</div>';
    unbudgeted.forEach(cat => {
      html += `
      <div class="list-item">
        <div class="item-icon">${catEmoji(cat)}</div>
        <div class="item-info"><strong>${esc(cat)}</strong></div>
        <span class="item-amount mono" style="color:var(--text2)">₹${spendBycat[cat].toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</span>
      </div>`;
    });
  }

  page.innerHTML = html;
}

// ========== EXPORT ==========
function exportData() {
  const json = JSON.stringify(allData, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `finance-vault-${today()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Data exported ✓', 'success');
}

// ========== INIT ==========
function init() {
  loadData();
  const savedFx = localStorage.getItem('finvault_fxrate');
  if (savedFx) fxRate = parseFloat(savedFx);
  switchTab('home');
}

init();
