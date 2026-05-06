// ============================================================
//  FINANCE VAULT — Complete App Logic
// ============================================================

// ---- STATE ----
let displayCurrency = 'INR';
let currentTab = 'home';
let fxRate = 55.40;
let deferredInstallPrompt = null;

let allData = {
  accounts: [],
  loans: [],
  transactions: [],
  investments: [],
  insurances: [],
  budgets: []
};

// ---- LOCAL STORAGE ----
function saveData() {
  localStorage.setItem('finvault_data', JSON.stringify(allData));
}

function loadData() {
  const raw = localStorage.getItem('finvault_data');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      allData = { ...allData, ...parsed };
    } catch(e) {}
  }
  const savedCurr = localStorage.getItem('finvault_currency');
  if (savedCurr) displayCurrency = savedCurr;
  const savedFx = localStorage.getItem('finvault_fx');
  if (savedFx) fxRate = parseFloat(savedFx);
}

// ---- ID GENERATOR ----
function nextId(arr) {
  return arr.length === 0 ? 1 : Math.max(...arr.map(x => x.id || 0)) + 1;
}

// ---- CURRENCY HELPERS ----
function toINR(val, curr) {
  return curr === 'NZD' ? val * fxRate : val;
}

function toDisplay(inrVal) {
  return displayCurrency === 'NZD' ? inrVal / fxRate : inrVal;
}

function fmt(inrVal) {
  const v = toDisplay(inrVal);
  const sym = displayCurrency === 'NZD' ? 'NZ$' : '₹';
  if (Math.abs(v) >= 1e7) return sym + (v / 1e7).toFixed(2) + 'Cr';
  if (Math.abs(v) >= 1e5) return sym + (v / 1e5).toFixed(2) + 'L';
  if (Math.abs(v) >= 1e3) return sym + (v / 1e3).toFixed(1) + 'K';
  return sym + v.toFixed(2);
}

function fmtPlain(inrVal) {
  const v = toDisplay(inrVal);
  const sym = displayCurrency === 'NZD' ? 'NZ$' : '₹';
  return sym + Math.abs(v).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtRaw(val) {
  const sym = displayCurrency === 'NZD' ? 'NZ$' : '₹';
  return sym + Math.abs(val).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function esc(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function today() {
  return new Date().toISOString().split('T')[0];
}

// ---- ACCOUNT EMOJI ----
function getAccountEmoji(acc) {
  if (acc.type === 'cc') return '💳';
  if (acc.currency === 'NZD') return '🥝';
  const n = (acc.name || '').toLowerCase();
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
  const map = {
    'Food': '🍔', 'Groceries': '🛒', 'Transport': '🚗', 'Fuel': '⛽',
    'Shopping': '🛍️', 'Entertainment': '🎬', 'Health': '💊', 'Education': '📚',
    'Utilities': '💡', 'Rent': '🏠', 'Salary': '💼', 'Investment': '📈',
    'Travel': '✈️', 'Dining': '🍽️', 'Subscription': '🔄', 'Insurance': '🛡️',
    'EMI': '📅', 'Transfer': '🔀', 'Other': '📌'
  };
  return map[cat] || '📌';
}

function getInvestEmoji(type) {
  const map = {
    'Mutual Fund': '📊', 'Stocks': '📈', 'FD': '🏦', 'Gold': '🥇',
    'PPF': '📋', 'NPS': '🏛️', 'Crypto': '₿', 'Real Estate': '🏘️',
    'Bonds': '📜', 'ETF': '📉', 'Other': '💰'
  };
  return map[type] || '💰';
}

// ---- NET POSITION ----
function netPosition() {
  let cash = 0, ccExp = 0, owe = 0, lent = 0;
  (allData.accounts || []).forEach(a => {
    if (a.type === 'bank')
      cash += toINR(parseFloat(a.balance || 0), a.currency);
    else
      ccExp += toINR(parseFloat(a.expense || 0), a.currency);
  });
  (allData.loans || []).forEach(l => {
    if (l.loan_type === 'owed')
      owe  += toINR(parseFloat(l.outstanding || 0), l.currency);
    else
      lent += toINR(parseFloat(l.outstanding || 0), l.currency);
  });
  const invest = (allData.investments || []).reduce((s, i) =>
    s + toINR(parseFloat(i.current_value || 0), i.currency || 'INR'), 0);
  return { cash, ccExp, owe, lent, invest, net: cash - ccExp - owe + lent };
}

// ---- NAVIGATION ----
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
    case 'banks':  openModal('add-account', { defaultType: 'bank' }); break;
    case 'cards':  openModal('add-account', { defaultType: 'cc' });   break;
    case 'loans':  openModal('add-loan');         break;
    case 'invest': openModal('add-investment');   break;
    case 'insure': openModal('add-insurance');    break;
    case 'budget': openModal('add-budget');       break;
    default:       openModal('add-transaction');  break;
  }
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', () => switchTab(item.dataset.tab));
});

// ---- CURRENCY TOGGLE ----
function toggleCurrency() {
  displayCurrency = displayCurrency === 'INR' ? 'NZD' : 'INR';
  localStorage.setItem('finvault_currency', displayCurrency);
  document.getElementById('pillINR').classList.toggle('active', displayCurrency === 'INR');
  document.getElementById('pillNZD').classList.toggle('active', displayCurrency === 'NZD');
  renderTab(currentTab);
}

// ---- TOAST ----
function showToast(msg, emoji = '✅') {
  const t = document.getElementById('toast');
  t.textContent = emoji + ' ' + msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2200);
}

// ---- MODAL ----
function openModal(type, data = null) {
  document.getElementById('modalContent').innerHTML = getModalHTML(type, data);
  document.getElementById('modalOverlay').classList.add('show');
  bindSegControls();
  bindModalSave(type, data);
  // Focus first input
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

// ---- SEG CONTROL ----
function bindSegControls() {
  document.querySelectorAll('.seg-control').forEach(seg => {
    seg.querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', function () {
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

// ============================================================
//  MODAL HTML BUILDERS
// ============================================================
function getModalHTML(type, data) {
  const d = data || {};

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
        <span class="seg-btn active" data-val="INR">₹ INR</span>
        <span class="seg-btn" data-val="NZD">NZ$</span>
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

  if (type === 'add-transaction') {
    const accOpts = (allData.accounts || []).map(a =>
      `<option value="${a.id}">${a.name} (${a.currency})</option>`).join('');
    const cats = ['Food','Groceries','Transport','Fuel','Shopping','Entertainment','Health',
      'Education','Utilities','Rent','Salary','Investment','Travel','Dining','Subscription','Insurance','EMI','Transfer','Other'];
    const catOpts = cats.map(c => `<option value="${c}" ${d.category===c?'selected':''}>${getCategoryEmoji(c)} ${c}</option>`).join('');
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

  if (type === 'add-loan') {
    return `
    <div class="modal-title">${d.id ? 'Edit' : 'Add'} Loan</div>
    <div class="form-group"><label class="form-label">Person / Bank Name</label>
      <input class="form-input" id="mf-lname" placeholder="e.g. Home Loan - SBI" value="${esc(d.name||'')}"></div>
    <div class="form-group"><label class="form-label">Type</label>
      <div class="seg-control" id="mf-ltype-seg">
        <span class="seg-btn active" data-val="owed">💸 I Owe</span>
        <span class="seg-btn" data-val="lent">🤲 I Lent</span>
      </div></div>
    <div class="form-group"><label class="form-label">Currency</label>
      <div class="seg-control" id="mf-lcurr-seg">
        <span class="seg-btn active" data-val="INR">₹ INR</span>
        <span class="seg-btn" data-val="NZD">NZ$</span>
      </div></div>
    <div class="form-group"><label class="form-label">Principal Amount</label>
      <input class="form-input mono" id="mf-lprincipal" type="number" placeholder="0" value="${d.principal||0}"></div>
    <div class="form-group"><label class="form-label">Outstanding Balance</label>
      <input class="form-input mono" id="mf-loutstanding" type="number" placeholder="0" value="${d.outstanding||0}"></div>
    <div class="form-group"><label class="form-label">Interest Rate (% per annum)</label>
      <input class="form-input mono" id="mf-lrate" type="number" placeholder="0" step="0.1" value="${d.rate||0}"></div>
    <div class="form-group"><label class="form-label">Monthly EMI</label>
      <input class="form-input mono" id="mf-lemi" type="number" placeholder="0" value="${d.emi||0}"></div>
    <div class="form-group"><label class="form-label">Notes</label>
      <input class="form-input" id="mf-lnotes" placeholder="Optional notes" value="${esc(d.notes||'')}"></div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Loan</button>`;
  }

  if (type === 'add-investment') {
    const types = ['Mutual Fund','Stocks','FD','Gold','PPF','NPS','Crypto','Real Estate','Bonds','ETF','Other'];
    const typeOpts = types.map(t => `<option value="${t}" ${d.inv_type===t?'selected':''}>${getInvestEmoji(t)} ${t}</option>`).join('');
    return `
    <div class="modal-title">${d.id ? 'Edit' : 'Add'} Investment</div>
    <div class="form-group"><label class="form-label">Name</label>
      <input class="form-input" id="mf-iname" placeholder="e.g. Nifty 50 Index Fund" value="${esc(d.name||'')}"></div>
    <div class="form-group"><label class="form-label">Type</label>
      <select class="form-select" id="mf-itype">${typeOpts}</select></div>
    <div class="form-group"><label class="form-label">Currency</label>
      <div class="seg-control" id="mf-icurr-seg">
        <span class="seg-btn active" data-val="INR">₹ INR</span>
        <span class="seg-btn" data-val="NZD">NZ$</span>
      </div></div>
    <div class="form-group"><label class="form-label">Invested Amount</label>
      <input class="form-input mono" id="mf-iinvested" type="number" placeholder="0" value="${d.invested||0}"></div>
    <div class="form-group"><label class="form-label">Current Value</label>
      <input class="form-input mono" id="mf-icurrent" type="number" placeholder="0" value="${d.current_value||0}"></div>
    <div class="form-group"><label class="form-label">Platform / Broker</label>
      <input class="form-input" id="mf-iplatform" placeholder="e.g. Zerodha, Groww" value="${esc(d.platform||'')}"></div>
    <button class="btn btn-gold" style="width:100%;margin-top:10px" id="mf-save">💾 Save Investment</button>`;
  }

  if (type === 'add-insurance') {
    const types = ['Life','Health','Vehicle','Term','ULIP','Home','Travel','Other'];
    const typeOpts = types.map(t => `<option value="${t}" ${d.ins_type===t?'selected':''}>${t}</option>`).join('');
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

  if (type === 'add-budget') {
    const cats = ['Food','Groceries','Transport','Fuel','Shopping','Entertainment','Health',
      'Education','Utilities','Rent','Travel','Dining','Subscription','Other'];
    const catOpts = cats.map(c => `<option value="${c}" ${d.category===c?'selected':''}>${getCategoryEmoji(c)} ${c}</option>`).join('');
    const months = [];
    for (let i = 0; i < 12; i++) {
      const d2 = new Date(); d2.setMonth(d2.getMonth() + i);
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

  if (type === 'set-fx') {
    return `
    <div class="modal-title">⚙️ FX Rate Settings</div>
    <div class="form-group"><label class="form-label">1 NZD = ? INR</label>
      <input class="form-input mono" id="mf-fx" type="number" step="0.01" value="${fxRate}"></div>
    <p style="font-size:12px;color:var(--text3);margin-bottom:12px">Used for INR ↔ NZD conversion across all sections.</p>
    <button class="btn btn-gold" style="width:100%;margin-top:4px" id="mf-save">💾 Update Rate</button>`;
  }

  return '<div class="modal-title">Coming soon</div>';
}

// ---- BIND MODAL SAVE ----
function bindModalSave(type, data) {
  // Wire up account type toggle
  if (type === 'add-account') {
    const typeSeg = document.getElementById('mf-type-seg');
    if (typeSeg) {
      typeSeg.querySelectorAll('.seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.val;
          document.getElementById('mf-bank-fields').style.display = val === 'bank' ? '' : 'none';
          document.getElementById('mf-cc-fields').style.display   = val === 'cc'   ? '' : 'none';
        });
      });
      // Set initial state
      const defType = data?.defaultType || 'bank';
      if (defType === 'cc') {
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
      if (!name) { showToast('Enter account name', '⚠️'); return; }
      const accType = getSegVal('mf-type-seg');
      const curr    = getSegVal('mf-curr-seg');
      const acc = {
        id:           data?.id || nextId(allData.accounts),
        name,
        type:         accType,
        currency:     curr,
        balance:      parseFloat(document.getElementById('mf-balance')?.value || 0),
        credit_limit: parseFloat(document.getElementById('mf-limit')?.value   || 0),
        expense:      parseFloat(document.getElementById('mf-expense')?.value || 0),
        created_at:   data?.created_at || today()
      };
      if (data?.id) {
        allData.accounts = allData.accounts.map(a => a.id === data.id ? acc : a);
      } else {
        allData.accounts.push(acc);
      }
      saveData(); closeModalDirect(); showToast('Account saved'); renderTab(currentTab);

    } else if (type === 'add-transaction') {
      const amt = parseFloat(document.getElementById('mf-tamount').value || 0);
      if (!amt) { showToast('Enter amount', '⚠️'); return; }
      const accId = parseInt(document.getElementById('mf-tacc').value);
      const txnType = getSegVal('mf-ttype-seg');
      const txn = {
        id:          nextId(allData.transactions),
        account_id:  accId,
        type:        txnType,
        amount:      amt,
        category:    document.getElementById('mf-tcat').value,
        description: document.getElementById('mf-tdesc').value.trim() || 'Transaction',
        date:        document.getElementById('mf-tdate').value
      };
      allData.transactions.unshift(txn);
      // Auto-update account balance
      const acc = allData.accounts.find(a => a.id === accId);
      if (acc) {
        if (acc.type === 'bank') {
          if (txnType === 'credit') acc.balance = (parseFloat(acc.balance)||0) + amt;
          else acc.balance = (parseFloat(acc.balance)||0) - amt;
        } else {
          if (txnType === 'debit') acc.expense = (parseFloat(acc.expense)||0) + amt;
          else acc.expense = Math.max(0, (parseFloat(acc.expense)||0) - amt);
        }
      }
      saveData(); closeModalDirect(); showToast('Transaction added'); renderTab(currentTab);

    } else if (type === 'add-loan') {
      const name = document.getElementById('mf-lname').value.trim();
      if (!name) { showToast('Enter a name', '⚠️'); return; }
      const loan = {
        id:          data?.id || nextId(allData.loans),
        name,
        loan_type:   getSegVal('mf-ltype-seg'),
        currency:    getSegVal('mf-lcurr-seg'),
        principal:   parseFloat(document.getElementById('mf-lprincipal').value   || 0),
        outstanding: parseFloat(document.getElementById('mf-loutstanding').value || 0),
        rate:        parseFloat(document.getElementById('mf-lrate').value        || 0),
        emi:         parseFloat(document.getElementById('mf-lemi').value         || 0),
        notes:       document.getElementById('mf-lnotes').value.trim(),
        created_at:  data?.created_at || today()
      };
      if (data?.id) {
        allData.loans = allData.loans.map(l => l.id === data.id ? loan : l);
      } else {
        allData.loans.push(loan);
      }
      saveData(); closeModalDirect(); showToast('Loan saved'); renderTab(currentTab);

    } else if (type === 'add-investment') {
      const name = document.getElementById('mf-iname').value.trim();
      if (!name) { showToast('Enter investment name', '⚠️'); return; }
      const inv = {
        id:            data?.id || nextId(allData.investments),
        name,
        inv_type:      document.getElementById('mf-itype').value,
        currency:      getSegVal('mf-icurr-seg'),
        invested:      parseFloat(document.getElementById('mf-iinvested').value || 0),
        current_value: parseFloat(document.getElementById('mf-icurrent').value  || 0),
        platform:      document.getElementById('mf-iplatform').value.trim(),
        created_at:    data?.created_at || today()
      };
      if (data?.id) {
        allData.investments = allData.investments.map(i => i.id === data.id ? inv : i);
      } else {
        allData.investments.push(inv);
      }
      saveData(); closeModalDirect(); showToast('Investment saved'); renderTab(currentTab);

    } else if (type === 'add-insurance') {
      const name = document.getElementById('mf-insname').value.trim();
      if (!name) { showToast('Enter policy name', '⚠️'); return; }
      const ins = {
        id:          data?.id || nextId(allData.insurances),
        name,
        ins_type:    document.getElementById('mf-instype').value,
        insurer:     document.getElementById('mf-insurer').value.trim(),
        sum_assured: parseFloat(document.getElementById('mf-inssum').value     || 0),
        premium:     parseFloat(document.getElementById('mf-inspremium').value || 0),
        due_date:    document.getElementById('mf-insdue').value,
        created_at:  data?.created_at || today()
      };
      if (data?.id) {
        allData.insurances = allData.insurances.map(i => i.id === data.id ? ins : i);
      } else {
        allData.insurances.push(ins);
      }
      saveData(); closeModalDirect(); showToast('Insurance saved'); renderTab(currentTab);

    } else if (type === 'add-budget') {
      const amt = parseFloat(document.getElementById('mf-bamount').value || 0);
      if (!amt) { showToast('Enter budget amount', '⚠️'); return; }
      const bud = {
        id:       data?.id || nextId(allData.budgets),
        category: document.getElementById('mf-bcat').value,
        month:    document.getElementById('mf-bmonth').value,
        amount:   amt
      };
      if (data?.id) {
        allData.budgets = allData.budgets.map(b => b.id === data.id ? bud : b);
      } else {
        allData.budgets.push(bud);
      }
      saveData(); closeModalDirect(); showToast('Budget saved'); renderTab(currentTab);

    } else if (type === 'set-fx') {
      const rate = parseFloat(document.getElementById('mf-fx').value || 55.4);
      if (rate > 0) {
        fxRate = rate;
        localStorage.setItem('finvault_fx', rate);
        saveData(); closeModalDirect(); showToast('FX rate updated'); renderTab(currentTab);
      }
    }
  });
}

// ============================================================
//  RENDER FUNCTIONS
// ============================================================

function renderTab(tab) {
  switch (tab) {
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

// ---- HOME ----
function renderHome() {
  const np = netPosition();
  const page = document.getElementById('page-home');
  const altSym  = displayCurrency === 'INR' ? 'NZ$' : '₹';
  const altVal  = displayCurrency === 'INR' ? (np.net / fxRate).toFixed(2) : (np.net * fxRate).toFixed(2);
  const altCurr = displayCurrency === 'INR' ? 'NZD' : 'INR';

  // Install banner
  const installBanner = deferredInstallPrompt ? `
    <div class="install-banner" onclick="installPWA()">
      <div class="ib-icon">📲</div>
      <div class="ib-text">
        <div class="ib-title">Install Finance Vault</div>
        Tap to install as an app on your device — works offline!
      </div>
      <button class="btn btn-sm btn-gold">Install</button>
    </div>` : '';

  page.innerHTML = `
    ${installBanner}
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

  // Summary Stats
  const totalTxns = allData.transactions.length;
  const thisMonth = new Date().toISOString().slice(0,7);
  const monthTxns = allData.transactions.filter(t => (t.date||'').startsWith(thisMonth));
  const monthDebit  = monthTxns.filter(t=>t.type==='debit').reduce((s,t)=>s+parseFloat(t.amount||0),0);
  const monthCredit = monthTxns.filter(t=>t.type==='credit').reduce((s,t)=>s+parseFloat(t.amount||0),0);

  page.innerHTML += `
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-label">This Month Spent</div>
        <div class="stat-val" style="color:var(--red)">${fmt(monthDebit)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">This Month Income</div>
        <div class="stat-val" style="color:var(--green)">${fmt(monthCredit)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Transactions</div>
        <div class="stat-val">${totalTxns}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Accounts</div>
        <div class="stat-val">${allData.accounts.length}</div>
      </div>
    </div>`;

  // Bank Accounts
  const banks = (allData.accounts || []).filter(a => a.type === 'bank');
  if (banks.length > 0) {
    page.innerHTML += '<div class="section-title">🏦 Bank Accounts</div><div class="card" style="padding:8px 14px">';
    banks.forEach(a => {
      const inrBal = toINR(parseFloat(a.balance || 0), a.currency);
      page.innerHTML += `
        <div class="list-item">
          <div class="item-icon">${getAccountEmoji(a)}</div>
          <div class="item-info">
            <strong>${esc(a.name)}</strong>
            <div class="item-meta"><span class="tag tag-${a.currency==='NZD'?'nzd':'inr'}">${a.currency}</span></div>
          </div>
          <span class="item-amount mono">${fmtPlain(inrBal)}</span>
        </div>`;
    });
    page.innerHTML += '</div>';
  }

  // Recent Transactions
  const recent = (allData.transactions || []).slice(0, 8);
  if (recent.length > 0) {
    page.innerHTML += '<div class="section-title">📋 Recent Transactions</div><div class="card" style="padding:8px 14px">';
    recent.forEach(t => {
      const acc = (allData.accounts || []).find(a => a.id == t.account_id);
      const isCredit = t.type === 'credit';
      const sign  = isCredit ? '+' : '−';
      const color = isCredit ? 'var(--green)' : 'var(--red)';
      const icon  = getCategoryEmoji(t.category || 'Other');
      page.innerHTML += `
        <div class="list-item">
          <div class="item-icon" style="background:${isCredit?'var(--green-dim)':'var(--red-dim)'}">${icon}</div>
          <div class="item-info">
            <strong>${esc(t.description || 'Transaction')}</strong>
            <div class="item-meta">${acc ? esc(acc.name) : 'Unknown'} · ${t.date}</div>
          </div>
          <span class="item-amount mono" style="color:${color}">${sign}${fmt(parseFloat(t.amount||0))}</span>
        </div>`;
    });
    page.innerHTML += '</div>';
  }

  if (banks.length === 0 && recent.length === 0) {
    page.innerHTML += `
      <div class="empty-state">
        <div class="empty-icon">🏦</div>
        Welcome to Finance Vault!<br>Add your first account to get started.
      </div>`;
  }
}

// ---- BANKS ----
function renderBanks() {
  const page = document.getElementById('page-banks');
  const banks = (allData.accounts || []).filter(a => a.type === 'bank');
  let totalINR = 0;
  banks.forEach(a => totalINR += toINR(parseFloat(a.balance || 0), a.currency));

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div class="section-title" style="margin-top:4px">Bank Accounts</div>
      <button class="btn btn-sm btn-gold" onclick="openModal('add-account',{defaultType:'bank'})">+ Add</button>
    </div>`;

  if (banks.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">🏦</div>No bank accounts yet</div>';
  } else {
    banks.forEach(a => {
      const inrBal = toINR(parseFloat(a.balance || 0), a.currency);
      html += `
        <div class="card">
          <div style="display:flex;align-items:center;gap:12px">
            <div class="item-icon" style="width:44px;height:44px;font-size:22px">${getAccountEmoji(a)}</div>
            <div class="item-info">
              <strong style="font-size:15px">${esc(a.name)}</strong>
              <div class="item-meta"><span class="tag tag-bank">BANK</span> <span class="tag tag-${a.currency==='NZD'?'nzd':'inr'}">${a.currency}</span></div>
            </div>
            <div style="text-align:right">
              <div class="mono" style="font-size:17px;font-weight:700">${fmtPlain(inrBal)}</div>
              ${a.currency==='NZD'?`<div style="font-size:10px;color:var(--text3)">${a.currency} ${a.balance}</div>`:''}
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="btn btn-sm btn-outline" onclick="openModal('add-transaction')">+ Txn</button>
            <button class="btn btn-sm btn-outline" onclick="editAccount(${a.id})">✏️ Edit</button>
            <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteAccount(${a.id})">🗑️</button>
          </div>
        </div>`;
    });
    html += `<div class="total-pill">🏦 Total: <span class="mono">&nbsp;${fmtPlain(totalINR)}</span></div>`;
  }
  page.innerHTML = html;
}

function editAccount(id) {
  const acc = allData.accounts.find(a => a.id === id);
  if (acc) openModal('add-account', acc);
}

function deleteAccount(id) {
  if (!confirm('Delete this account? Related transactions will remain.')) return;
  allData.accounts = allData.accounts.filter(a => a.id !== id);
  saveData(); showToast('Account deleted', '🗑️'); renderTab(currentTab);
}

// ---- CARDS ----
function renderCards() {
  const page = document.getElementById('page-cards');
  const ccs = (allData.accounts || []).filter(a => a.type === 'cc');
  let totalExp = 0;
  ccs.forEach(a => totalExp += toINR(parseFloat(a.expense || 0), a.currency));

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div class="section-title" style="margin-top:4px">Credit Cards</div>
      <button class="btn btn-sm btn-gold" onclick="openModal('add-account',{defaultType:'cc'})">+ Add</button>
    </div>`;

  if (ccs.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">💳</div>No credit cards yet</div>';
  } else {
    ccs.forEach(a => {
      const inrExp   = toINR(parseFloat(a.expense       || 0), a.currency);
      const inrLimit = toINR(parseFloat(a.credit_limit  || 0), a.currency);
      const utilPct  = inrLimit > 0 ? Math.min(100, (inrExp / inrLimit) * 100) : 0;
      const utilColor = utilPct > 80 ? 'var(--red)' : utilPct > 50 ? 'var(--orange)' : 'var(--green)';

      html += `
        <div class="card">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
            <div class="item-icon" style="width:44px;height:44px;font-size:22px">💳</div>
            <div class="item-info">
              <strong style="font-size:15px">${esc(a.name)}</strong>
              <div class="item-meta"><span class="tag tag-cc">CREDIT CARD</span> <span class="tag tag-${a.currency==='NZD'?'nzd':'inr'}">${a.currency}</span></div>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px">
            <span style="color:var(--text2)">Outstanding</span>
            <span class="mono" style="color:var(--red);font-weight:700">${fmtPlain(inrExp)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:10px">
            <span style="color:var(--text2)">Credit Limit</span>
            <span class="mono" style="color:var(--green);font-weight:700">${fmtPlain(inrLimit)}</span>
          </div>
          ${inrLimit > 0 ? `
          <div class="progress-bar">
            <div class="progress-fill" style="width:${utilPct}%;background:${utilColor}"></div>
          </div>
          <div style="font-size:10px;color:var(--text3);text-align:right;margin-top:3px">${utilPct.toFixed(0)}% utilized</div>` : ''}
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="btn btn-sm btn-outline" onclick="editAccount(${a.id})">✏️ Edit</button>
            <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteAccount(${a.id})">🗑️</button>
          </div>
        </div>`;
    });
    html += `<div class="total-pill" style="background:var(--red-dim);color:var(--red)">💳 Total Due: <span class="mono">&nbsp;${fmtPlain(totalExp)}</span></div>`;
  }
  page.innerHTML = html;
}

// ---- LOANS ----
function renderLoans() {
  const page = document.getElementById('page-loans');
  const loans = allData.loans || [];
  const owed = loans.filter(l => l.loan_type === 'owed');
  const lent = loans.filter(l => l.loan_type === 'lent');
  const totalOwed = owed.reduce((s,l) => s + toINR(parseFloat(l.outstanding||0), l.currency), 0);
  const totalLent = lent.reduce((s,l) => s + toINR(parseFloat(l.outstanding||0), l.currency), 0);

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div class="section-title" style="margin-top:4px">Loans & Dues</div>
      <button class="btn btn-sm btn-gold" onclick="openModal('add-loan')">+ Add</button>
    </div>
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-label">💸 I Owe</div>
        <div class="stat-val" style="color:var(--orange)">${fmt(totalOwed)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">🤲 I Lent</div>
        <div class="stat-val" style="color:var(--purple)">${fmt(totalLent)}</div>
      </div>
    </div>`;

  if (loans.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">🤝</div>No loans yet</div>';
  } else {
    if (owed.length > 0) {
      html += '<div class="section-title">💸 I Owe</div>';
      owed.forEach(l => html += loanCard(l));
    }
    if (lent.length > 0) {
      html += '<div class="section-title">🤲 I Lent</div>';
      lent.forEach(l => html += loanCard(l));
    }
  }
  page.innerHTML = html;
}

function loanCard(l) {
  const inrOut  = toINR(parseFloat(l.outstanding || 0), l.currency);
  const inrPrin = toINR(parseFloat(l.principal    || 0), l.currency);
  const paidPct = inrPrin > 0 ? Math.min(100, ((inrPrin - inrOut) / inrPrin) * 100) : 0;
  const isOwed  = l.loan_type === 'owed';

  return `
    <div class="card">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
        <div class="item-icon" style="font-size:22px">${isOwed ? '💸' : '🤲'}</div>
        <div class="item-info">
          <strong>${esc(l.name)}</strong>
          <div class="item-meta">
            <span class="chip chip-${isOwed?'orange':'purple'}" style="font-size:10px;padding:2px 8px">${isOwed?'I Owe':'I Lent'}</span>
            &nbsp;<span class="tag tag-${l.currency==='NZD'?'nzd':'inr'}">${l.currency}</span>
          </div>
        </div>
        <div class="mono" style="font-size:17px;font-weight:700;color:${isOwed?'var(--orange)':'var(--purple)'}">${fmtPlain(inrOut)}</div>
      </div>
      ${l.rate > 0 || l.emi > 0 ? `
      <div style="display:flex;gap:16px;font-size:12px;color:var(--text2);margin-bottom:10px">
        ${l.rate > 0 ? `<span>📊 ${l.rate}% p.a.</span>` : ''}
        ${l.emi  > 0 ? `<span>📅 EMI: ${fmtRaw(toDisplay(toINR(l.emi, l.currency)))}/mo</span>` : ''}
        ${l.notes ? `<span>📝 ${esc(l.notes)}</span>` : ''}
      </div>` : ''}
      ${inrPrin > 0 ? `
      <div class="progress-bar">
        <div class="progress-fill" style="width:${paidPct}%;background:var(--green)"></div>
      </div>
      <div style="font-size:10px;color:var(--text3);text-align:right;margin-top:3px">${paidPct.toFixed(0)}% paid off</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px">
        <button class="btn btn-sm btn-outline" onclick="editLoan(${l.id})">✏️ Edit</button>
        <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteLoan(${l.id})">🗑️</button>
      </div>
    </div>`;
}

function editLoan(id) {
  const loan = allData.loans.find(l => l.id === id);
  if (loan) openModal('add-loan', loan);
}

function deleteLoan(id) {
  if (!confirm('Delete this loan?')) return;
  allData.loans = allData.loans.filter(l => l.id !== id);
  saveData(); showToast('Loan deleted', '🗑️'); renderTab(currentTab);
}

// ---- INVESTMENTS ----
function renderInvest() {
  const page = document.getElementById('page-invest');
  const invs = allData.investments || [];
  const totalInvested = invs.reduce((s,i) => s + toINR(parseFloat(i.invested||0), i.currency||'INR'), 0);
  const totalCurrent  = invs.reduce((s,i) => s + toINR(parseFloat(i.current_value||0), i.currency||'INR'), 0);
  const totalGain     = totalCurrent - totalInvested;
  const gainPct       = totalInvested > 0 ? ((totalGain / totalInvested) * 100).toFixed(2) : 0;
  const isGain        = totalGain >= 0;

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div class="section-title" style="margin-top:4px">Investments</div>
      <button class="btn btn-sm btn-gold" onclick="openModal('add-investment')">+ Add</button>
    </div>`;

  if (invs.length > 0) {
    html += `
      <div class="hero-card" style="margin-bottom:12px">
        <div class="hero-label">PORTFOLIO VALUE</div>
        <div class="hero-amount mono">${fmt(totalCurrent)}</div>
        <div class="hero-sub mono">Invested: ${fmt(totalInvested)}</div>
        <div class="chips-row">
          <span class="chip chip-${isGain?'green':'red'}">${isGain?'📈':'📉'} ${isGain?'+':''}${fmt(totalGain)} (${gainPct}%)</span>
        </div>
      </div>`;
  }

  if (invs.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">📈</div>No investments yet</div>';
  } else {
    // Group by type
    const types = [...new Set(invs.map(i => i.inv_type))];
    types.forEach(type => {
      const group = invs.filter(i => i.inv_type === type);
      html += `<div class="section-title">${getInvestEmoji(type)} ${type}</div>`;
      group.forEach(i => {
        const invested = toINR(parseFloat(i.invested||0), i.currency||'INR');
        const current  = toINR(parseFloat(i.current_value||0), i.currency||'INR');
        const gain     = current - invested;
        const isG      = gain >= 0;
        const gPct     = invested > 0 ? ((gain/invested)*100).toFixed(1) : '0.0';

        html += `
          <div class="inv-card">
            <div class="inv-header">
              <div>
                <div class="inv-name">${esc(i.name)}</div>
                <div class="inv-type">${i.platform ? esc(i.platform) : i.inv_type}</div>
              </div>
              <span class="chip chip-${isG?'green':'red'}" style="font-size:11px">${isG?'+':''}${gPct}%</span>
            </div>
            <div class="inv-row">
              <span>Invested</span><span class="inv-val">${fmtPlain(invested)}</span>
            </div>
            <div class="inv-row">
              <span>Current Value</span>
              <span class="inv-val" style="color:${isG?'var(--green)':'var(--red)'}">${fmtPlain(current)}</span>
            </div>
            <div class="inv-row">
              <span>Gain / Loss</span>
              <span class="inv-val" style="color:${isG?'var(--green)':'var(--red)'}">${isG?'+':''}${fmt(gain)}</span>
            </div>
            <div style="display:flex;gap:8px;margin-top:10px">
              <button class="btn btn-sm btn-outline" onclick="editInvestment(${i.id})">✏️ Edit</button>
              <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteInvestment(${i.id})">🗑️</button>
            </div>
          </div>`;
      });
    });
  }
  page.innerHTML = html;
}

function editInvestment(id) {
  const inv = allData.investments.find(i => i.id === id);
  if (inv) openModal('add-investment', inv);
}

function deleteInvestment(id) {
  if (!confirm('Delete this investment?')) return;
  allData.investments = allData.investments.filter(i => i.id !== id);
  saveData(); showToast('Investment deleted', '🗑️'); renderTab(currentTab);
}

// ---- INSURANCE ----
function renderInsure() {
  const page = document.getElementById('page-insure');
  const ins = allData.insurances || [];
  const totalPremium   = ins.reduce((s,i) => s + parseFloat(i.premium||0), 0);
  const totalSumAssured = ins.reduce((s,i) => s + parseFloat(i.sum_assured||0), 0);
  const insIcons = { Life:'🧬', Health:'🏥', Vehicle:'🚗', Term:'📋', ULIP:'📊', Home:'🏠', Travel:'✈️', Other:'🛡️' };

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div class="section-title" style="margin-top:4px">Insurance</div>
      <button class="btn btn-sm btn-gold" onclick="openModal('add-insurance')">+ Add</button>
    </div>`;

  if (ins.length > 0) {
    html += `
      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">Annual Premium</div>
          <div class="stat-val" style="color:var(--orange)">₹${totalPremium.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',')}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Total Cover</div>
          <div class="stat-val" style="color:var(--green)">${fmt(totalSumAssured)}</div>
        </div>
      </div>`;
  }

  if (ins.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">🛡️</div>No insurance policies yet</div>';
  } else {
    ins.forEach(i => {
      const daysLeft = i.due_date ? Math.ceil((new Date(i.due_date) - new Date()) / 86400000) : null;
      const dueSoon  = daysLeft !== null && daysLeft <= 30;
      html += `
        <div class="card">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
            <div class="item-icon" style="font-size:22px">${insIcons[i.ins_type] || '🛡️'}</div>
            <div class="item-info">
              <strong>${esc(i.name)}</strong>
              <div class="item-meta">${esc(i.insurer||'')} · <span class="chip chip-blue" style="font-size:10px;padding:1px 7px">${i.ins_type}</span></div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;margin-bottom:10px">
            <div><span style="color:var(--text2)">Sum Assured</span><br>
              <span class="mono" style="color:var(--green);font-weight:700">${fmtRaw(toDisplay(parseFloat(i.sum_assured||0)))}</span></div>
            <div><span style="color:var(--text2)">Annual Premium</span><br>
              <span class="mono" style="color:var(--orange);font-weight:700">${fmtRaw(toDisplay(parseFloat(i.premium||0)))}</span></div>
          </div>
          ${i.due_date ? `<div style="font-size:12px;color:${dueSoon?'var(--red)':'var(--text2)'}">
            📅 Next Due: ${i.due_date}${daysLeft !== null ? ` (${daysLeft > 0 ? daysLeft + ' days' : 'TODAY'})` : ''}</div>` : ''}
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="btn btn-sm btn-outline" onclick="editInsurance(${i.id})">✏️ Edit</button>
            <button class="btn btn-sm btn-outline" style="color:var(--red);border-color:var(--red-dim)" onclick="deleteInsurance(${i.id})">🗑️</button>
          </div>
        </div>`;
    });
  }
  page.innerHTML = html;
}

function editInsurance(id) {
  const ins = allData.insurances.find(i => i.id === id);
  if (ins) openModal('add-insurance', ins);
}

function deleteInsurance(id) {
  if (!confirm('Delete this policy?')) return;
  allData.insurances = allData.insurances.filter(i => i.id !== id);
  saveData(); showToast('Insurance deleted', '🗑️'); renderTab(currentTab);
}

// ---- TRANSACTIONS ----
let txnSearchQuery = '';
let txnFilterType = 'all';

function renderTxns() {
  const page = document.getElementById('page-txns');
  let txns = [...(allData.transactions || [])];

  // Apply search
  if (txnSearchQuery) {
    const q = txnSearchQuery.toLowerCase();
    txns = txns.filter(t =>
      (t.description||'').toLowerCase().includes(q) ||
      (t.category||'').toLowerCase().includes(q)
    );
  }

  // Apply filter
  if (txnFilterType !== 'all') txns = txns.filter(t => t.type === txnFilterType);

  const totalDebit  = txns.filter(t=>t.type==='debit').reduce((s,t)=>s+parseFloat(t.amount||0),0);
  const totalCredit = txns.filter(t=>t.type==='credit').reduce((s,t)=>s+parseFloat(t.amount||0),0);

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div class="section-title" style="margin-top:4px">Transactions</div>
      <button class="btn btn-sm btn-gold" onclick="openModal('add-transaction')">+ Add</button>
    </div>
    <div class="search-bar">
      <span>🔍</span>
      <input id="txn-search" placeholder="Search transactions..." value="${esc(txnSearchQuery)}"
        oninput="txnSearchQuery=this.value;renderTxns()">
    </div>
    <div class="seg-control" style="margin-bottom:12px" id="txn-filter-seg">
      <span class="seg-btn ${txnFilterType==='all'?'active':''}" data-val="all" onclick="txnFilterType='all';renderTxns()">All</span>
      <span class="seg-btn ${txnFilterType==='debit'?'active':''}" data-val="debit" onclick="txnFilterType='debit';renderTxns()">🔴 Debits</span>
      <span class="seg-btn ${txnFilterType==='credit'?'active':''}" data-val="credit" onclick="txnFilterType='credit';renderTxns()">🟢 Credits</span>
    </div>
    <div class="stat-grid" style="margin-bottom:12px">
      <div class="stat-card"><div class="stat-label">Total Debit</div>
        <div class="stat-val" style="color:var(--red)">${fmt(totalDebit)}</div></div>
      <div class="stat-card"><div class="stat-label">Total Credit</div>
        <div class="stat-val" style="color:var(--green)">${fmt(totalCredit)}</div></div>
    </div>`;

  if (txns.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">📋</div>No transactions found</div>';
  } else {
    // Group by date
    const grouped = {};
    txns.forEach(t => {
      const d = t.date || 'Unknown';
      if (!grouped[d]) grouped[d] = [];
      grouped[d].push(t);
    });
    Object.keys(grouped).sort((a,b)=>b.localeCompare(a)).forEach(date => {
      html += `<div style="font-size:11px;font-weight:700;color:var(--text3);letter-spacing:.06em;text-transform:uppercase;padding:10px 0 4px">${date}</div>
               <div class="card" style="padding:8px 14px">`;
      grouped[date].forEach(t => {
        const acc     = (allData.accounts||[]).find(a => a.id == t.account_id);
        const isCredit = t.type === 'credit';
        const sign    = isCredit ? '+' : '−';
        const color   = isCredit ? 'var(--green)' : 'var(--red)';
        const icon    = getCategoryEmoji(t.category||'Other');
        html += `
          <div class="list-item">
            <div class="item-icon" style="background:${isCredit?'var(--green-dim)':'var(--red-dim)'}">${icon}</div>
            <div class="item-info">
              <strong>${esc(t.description||'Transaction')}</strong>
              <div class="item-meta">${acc?esc(acc.name):'Deleted'} · ${t.category||'Other'}</div>
            </div>
            <div style="text-align:right">
              <div class="mono" style="color:${color};font-weight:700">${sign}${fmt(parseFloat(t.amount||0))}</div>
              <button class="btn btn-sm" style="padding:2px 8px;font-size:10px;color:var(--red);background:transparent;border:none;cursor:pointer" onclick="deleteTxn(${t.id})">🗑️</button>
            </div>
          </div>`;
      });
      html += '</div>';
    });
  }
  page.innerHTML = html;
}

function deleteTxn(id) {
  if (!confirm('Delete this transaction?')) return;
  allData.transactions = allData.transactions.filter(t => t.id !== id);
  saveData(); showToast('Transaction deleted', '🗑️'); renderTxns();
}

// ---- BUDGET ----
function renderBudget() {
  const page = document.getElementById('page-budget');
  const thisMonth = new Date().toISOString().slice(0,7);
  const monthBudgets = (allData.budgets||[]).filter(b => b.month === thisMonth);
  const monthTxns = (allData.transactions||[]).filter(t => (t.date||'').startsWith(thisMonth) && t.type === 'debit');

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div class="section-title" style="margin-top:4px">Budget — ${new Date().toLocaleString('default',{month:'long',year:'numeric'})}</div>
      <button class="btn btn-sm btn-gold" onclick="openModal('add-budget')">+ Add</button>
    </div>`;

  const totalBudgeted = monthBudgets.reduce((s,b) => s + parseFloat(b.amount||0), 0);
  const totalSpent    = monthTxns.reduce((s,t) => s + parseFloat(t.amount||0), 0);
  const remaining     = totalBudgeted - totalSpent;

  if (monthBudgets.length > 0) {
    html += `
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-label">Budgeted</div>
          <div class="stat-val" style="color:var(--gold)">${fmt(totalBudgeted)}</div></div>
        <div class="stat-card"><div class="stat-label">Spent</div>
          <div class="stat-val" style="color:var(--red)">${fmt(totalSpent)}</div></div>
        <div class="stat-card"><div class="stat-label">Remaining</div>
          <div class="stat-val" style="color:${remaining>=0?'var(--green)':'var(--red)'}">${fmt(remaining)}</div></div>
        <div class="stat-card"><div class="stat-label">% Used</div>
          <div class="stat-val" style="color:${totalBudgeted>0&&totalSpent/totalBudgeted>0.8?'var(--red)':'var(--text)'}">${totalBudgeted>0?((totalSpent/totalBudgeted)*100).toFixed(0):0}%</div></div>
      </div>`;

    monthBudgets.forEach(b => {
      const catSpent = monthTxns.filter(t => t.category === b.category).reduce((s,t) => s+parseFloat(t.amount||0), 0);
      const pct      = b.amount > 0 ? Math.min(100, (catSpent / b.amount) * 100) : 0;
      const barColor = pct > 90 ? 'var(--red)' : pct > 70 ? 'var(--orange)' : 'var(--green)';
      html += `
        <div class="card">
          <div class="budget-row">
            <span class="budget-name">${getCategoryEmoji(b.category)} ${b.category}</span>
            <span class="budget-nums">${fmt(catSpent)} / ${fmt(parseFloat(b.amount))}</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width:${pct}%;background:${barColor}"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text3);margin-top:4px">
            <span>${pct.toFixed(0)}% used</span>
            <span>${fmt(parseFloat(b.amount) - catSpent)} left</span>
          </div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <button class="btn btn-sm btn-outline" onclick="deleteBudget(${b.id})">🗑️ Remove</button>
          </div>
        </div>`;
    });
  } else {
    html += '<div class="empty-state"><div class="empty-icon">🎯</div>No budgets set for this month.<br>Tap + Add to set category budgets.</div>';
  }
  page.innerHTML = html;
}

function deleteBudget(id) {
  allData.budgets = allData.budgets.filter(b => b.id !== id);
  saveData(); showToast('Budget removed', '🗑️'); renderBudget();
}

// ---- EXPORT ----
function exportData() {
  const json = JSON.stringify(allData, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `finance-vault-${today()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Data exported!', '⬇️');
}

// ---- PWA INSTALL ----
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  // Re-render home to show install banner
  if (currentTab === 'home') renderHome();
});

async function installPWA() {
  if (!deferredInstallPrompt) {
    showToast('Open in Chrome/Edge for install', 'ℹ️');
    return;
  }
  deferredInstallPrompt.prompt();
  const result = await deferredInstallPrompt.userChoice;
  if (result.outcome === 'accepted') {
    showToast('App installed! 🎉', '✅');
    deferredInstallPrompt = null;
  }
}

window.addEventListener('appinstalled', () => {
  showToast('Finance Vault installed!', '🎉');
  deferredInstallPrompt = null;
});

// ---- SERVICE WORKER REGISTRATION ----
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/static/sw.js').catch(() => {});
  });
}

// ---- INIT ----
loadData();
switchTab('home');
