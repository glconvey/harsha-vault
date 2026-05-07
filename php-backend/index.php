<?php
/**
 * Harsha Vault — PHP 8.3 Frontend Entry Point
 * This file serves the full PWA when deployed on shared PHP hosting.
 * Deploy the entire php-backend/ folder to your hosting public_html/
 */
$apiUrl = (isset($_SERVER['HTTPS']) ? 'https' : 'http') . '://' . $_SERVER['HTTP_HOST'] . dirname($_SERVER['PHP_SELF']) . '/api.php';
?><!DOCTYPE html>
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
  <link rel="manifest" href="manifest.json">
  <link rel="apple-touch-icon" href="icon-192.png">
  <link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">
  <link rel="icon" type="image/png" sizes="512x512" href="icon-512.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@300;400;500;600;700;800;900&family=JetBrains+Mono:wght@300;400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css">
  <!-- Inject the API URL so app.js can find the backend -->
  <script>window.HV_API_URL = <?= json_encode($apiUrl) ?>;</script>
</head>
<body>
<div class="app-shell">
  <header>
    <div class="logo-area">
      <div class="logo-icon">H</div>
      <div>
        <span class="logo-text">Harsha Vault</span>
        <span class="logo-sub">PERSONAL TRACKER</span>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:8px">
      <div id="syncStatusBadge" class="sync-badge sync-idle" onclick="openModal('sync-settings')" title="Sync settings">
        <span id="syncIcon">☁️</span>
      </div>
      <div class="currency-pill" onclick="toggleCurrency()" title="Toggle currency">
        <span id="pillINR" class="active">₹ INR</span>
        <span id="pillNZD">NZ$</span>
      </div>
      <button class="btn btn-sm btn-outline" onclick="exportData()" title="Export JSON" style="padding:6px 10px">⬇️</button>
    </div>
  </header>
  <div class="body-row">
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
  <button class="fab hidden" id="fab" onclick="fabClick()">+</button>
  <div class="modal-overlay" id="modalOverlay" onclick="closeModal(event)">
    <div class="modal-sheet" id="modalSheet" onclick="event.stopPropagation()">
      <div class="modal-handle"></div>
      <div id="modalContent"></div>
    </div>
  </div>
  <div class="toast" id="toast"></div>
</div>
<script src="app.js"></script>
<script>
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () =>
      navigator.serviceWorker.register('sw.js').catch(() => {})
    );
  }
</script>
</body>
</html>
