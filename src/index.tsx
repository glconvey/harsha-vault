import { Hono } from 'hono'
import { serveStatic } from 'hono/cloudflare-workers'

const app = new Hono()

app.use('/static/*', serveStatic({ root: './public' }))

app.get('/', (c) => {
  return c.html(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=no, viewport-fit=cover">
  <title>Finance Vault</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23d4a843'/%3E%3Ctext x='32' y='46' text-anchor='middle' font-family='serif' font-weight='bold' font-size='42' fill='white'%3E₹%3C/text%3E%3C/svg%3E">
  <link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@300;400;500;600;700;800;900&family=JetBrains+Mono:wght@300;400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/static/style.css">
</head>
<body>
<div class="app-shell">

  <!-- HEADER -->
  <header>
    <div class="logo-area">
      <div class="logo-icon">₹</div>
      <div>
        <span class="logo-text">Finance</span>
        <span class="logo-sub">VAULT</span>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:10px">
      <div class="currency-pill" onclick="toggleCurrency()" title="Toggle currency">
        <span id="pillINR" class="active">₹ INR</span>
        <span id="pillNZD">NZ$</span>
      </div>
      <button class="btn btn-sm btn-outline" onclick="exportData()" title="Export data">⬇️</button>
    </div>
  </header>

  <div style="display:flex;flex:1;min-height:0">

    <!-- SIDEBAR (desktop) -->
    <nav class="sidebar" id="sidebarNav">
      <div class="nav-item active" data-tab="home"><span class="nav-icon">🏠</span>Home</div>
      <div class="nav-item" data-tab="banks"><span class="nav-icon">🏦</span>Banks</div>
      <div class="nav-item" data-tab="cards"><span class="nav-icon">💳</span>Cards</div>
      <div class="nav-item" data-tab="loans"><span class="nav-icon">🤝</span>Loans</div>
      <div class="nav-item" data-tab="invest"><span class="nav-icon">📈</span>Invest</div>
      <div class="nav-item" data-tab="insure"><span class="nav-icon">🛡️</span>Insure</div>
      <div class="nav-item" data-tab="txns"><span class="nav-icon">📋</span>Txns</div>
      <div class="nav-item" data-tab="budget"><span class="nav-icon">🎯</span>Budget</div>
    </nav>

    <!-- MAIN CONTENT -->
    <div class="content-area">
      <div id="page-home"   class="page active"></div>
      <div id="page-banks"  class="page"></div>
      <div id="page-cards"  class="page"></div>
      <div id="page-loans"  class="page"></div>
      <div id="page-invest" class="page"></div>
      <div id="page-insure" class="page"></div>
      <div id="page-txns"   class="page"></div>
      <div id="page-budget" class="page"></div>
    </div>
  </div>

  <!-- BOTTOM NAV (mobile) -->
  <nav class="bottom-nav" id="bottomNav">
    <div class="nav-item active" data-tab="home"><span class="nav-icon">🏠</span></div>
    <div class="nav-item" data-tab="banks"><span class="nav-icon">🏦</span></div>
    <div class="nav-item" data-tab="cards"><span class="nav-icon">💳</span></div>
    <div class="nav-item" data-tab="loans"><span class="nav-icon">🤝</span></div>
    <div class="nav-item" data-tab="invest"><span class="nav-icon">📈</span></div>
    <div class="nav-item" data-tab="insure"><span class="nav-icon">🛡️</span></div>
    <div class="nav-item" data-tab="txns"><span class="nav-icon">📋</span></div>
    <div class="nav-item" data-tab="budget"><span class="nav-icon">🎯</span></div>
  </nav>

  <!-- FAB -->
  <button class="fab hidden" id="fab" onclick="fabClick()">+</button>

  <!-- MODAL -->
  <div class="modal-overlay" id="modalOverlay" onclick="closeModal(event)">
    <div class="modal-sheet" id="modalSheet" onclick="event.stopPropagation()">
      <div class="modal-handle"></div>
      <div id="modalContent"></div>
    </div>
  </div>

  <!-- TOAST -->
  <div class="toast" id="toast"></div>
</div>

<script src="/static/app.js"></script>
</body>
</html>`)
})

export default app
