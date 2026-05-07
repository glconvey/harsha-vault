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
  <title>Harsha Vault</title>
  <meta name="description" content="Harsha Vault — Personal Finance Tracker. Track accounts, loans, investments & more">
  <meta name="theme-color" content="#d4a843">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="Harsha Vault">

  <!-- PWA Manifest -->
  <link rel="manifest" href="/static/manifest.json">

  <!-- Apple Touch Icons -->
  <link rel="apple-touch-icon" href="/static/icon-192.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/static/icon-192.png">
  <link rel="icon" type="image/png" sizes="512x512" href="/static/icon-512.png">

  <!-- Fonts -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@300;400;500;600;700;800;900&family=JetBrains+Mono:wght@300;400;500;600&display=swap" rel="stylesheet">

  <!-- App Styles -->
  <link rel="stylesheet" href="/static/style.css">
</head>
<body>
<div class="app-shell">

  <!-- ══ HEADER ══ -->
  <header>
    <div class="logo-area">
      <div class="logo-icon">₹</div>
      <div>
        <span class="logo-text">Harsha Vault</span>
        <span class="logo-sub">PERSONAL TRACKER</span>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:8px">
      <div id="syncStatusBadge" class="sync-badge sync-idle" onclick="openModal('sync-settings')" title="Cross-device sync settings">
        <span id="syncIcon">☁️</span>
      </div>
      <div class="currency-pill" onclick="toggleCurrency()" title="Toggle currency display">
        <span id="pillINR" class="active">₹ INR</span>
        <span id="pillNZD">NZ$</span>
      </div>
      <button class="btn btn-sm btn-outline" onclick="exportData()" title="Export data as JSON" style="padding:6px 10px">⬇️</button>
    </div>
  </header>

  <!-- ══ BODY ROW ══ -->
  <div class="body-row">

    <!-- Sidebar — desktop -->
    <nav class="sidebar" id="sidebarNav">
      <div class="nav-item active" data-tab="home">   <span class="nav-icon">🏠</span>Home</div>
      <div class="nav-item"        data-tab="banks">  <span class="nav-icon">🏦</span>Banks</div>
      <div class="nav-item"        data-tab="cards">  <span class="nav-icon">💳</span>Cards</div>
      <div class="nav-item"        data-tab="loans">  <span class="nav-icon">🤝</span>Loans</div>
      <div class="nav-item"        data-tab="invest"> <span class="nav-icon">📈</span>Invest</div>
      <div class="nav-item"        data-tab="insure"> <span class="nav-icon">🛡️</span>Insure</div>
      <div class="nav-item"        data-tab="txns">   <span class="nav-icon">📋</span>Txns</div>
      <div class="nav-item"        data-tab="budget"> <span class="nav-icon">🎯</span>Budget</div>
    </nav>

    <!-- Content pages -->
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

  <!-- ══ BOTTOM NAV — mobile ══ -->
  <nav class="bottom-nav" id="bottomNav">
    <div class="nav-item active" data-tab="home">   <span class="nav-icon">🏠</span></div>
    <div class="nav-item"        data-tab="banks">  <span class="nav-icon">🏦</span></div>
    <div class="nav-item"        data-tab="cards">  <span class="nav-icon">💳</span></div>
    <div class="nav-item"        data-tab="loans">  <span class="nav-icon">🤝</span></div>
    <div class="nav-item"        data-tab="invest"> <span class="nav-icon">📈</span></div>
    <div class="nav-item"        data-tab="insure"> <span class="nav-icon">🛡️</span></div>
    <div class="nav-item"        data-tab="txns">   <span class="nav-icon">📋</span></div>
    <div class="nav-item"        data-tab="budget"> <span class="nav-icon">🎯</span></div>
  </nav>

  <!-- ══ FAB ══ -->
  <button class="fab hidden" id="fab" onclick="fabClick()">+</button>

  <!-- ══ MODAL SHEET ══ -->
  <div class="modal-overlay" id="modalOverlay" onclick="closeModal(event)">
    <div class="modal-sheet" id="modalSheet" onclick="event.stopPropagation()">
      <div class="modal-handle"></div>
      <div id="modalContent"></div>
    </div>
  </div>

  <!-- ══ TOAST ══ -->
  <div class="toast" id="toast"></div>

</div><!-- /app-shell -->

<script src="/static/app.js"></script>
</body>
</html>`)
})

export default app
