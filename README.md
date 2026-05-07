# Harsha Vault 💰

A personal finance tracker PWA inspired by [f.harsha.pro](https://f.harsha.pro) — works offline, syncs across devices with no login required.

## ✅ Features

- **🏠 Home** — Net position hero card (Cash − CC Due − Owe + Lent), monthly stats, quick actions
- **🏦 Banks** — Add/edit/delete bank accounts (INR & NZD)
- **💳 Cards** — Credit card utilization tracker with limit & outstanding
- **🤝 Loans** — Track "I Owe" and "I Lent" with interest rate, EMI, payoff %
- **📈 Investments** — Mutual Funds, Stocks, FD, Gold, Crypto, PPF, NPS, ETF, Bonds
- **🛡️ Insurance** — Life, Health, Vehicle, Term; due-date alerts
- **📋 Transactions** — Search, filter by type, group by date, auto-update account balance
- **🎯 Budget** — Monthly category budgets with progress bars
- **☁️ Cross-Device Sync** — No login; share a Vault Key between devices
- **📲 PWA / Install to Home Screen** — Works like a native app, fully offline via service worker
- **₹ ↔ NZ$** — Toggle between INR and NZD with adjustable FX rate
- **⬇️ JSON Export** — Download all your data as a JSON backup

## 🌐 Live URLs (PWA / Cloudflare Pages)

| Environment | URL |
|---|---|
| Sandbox preview | `https://3000-<sandbox-id>.sandbox.novita.ai` |
| Cloudflare Pages | *Deploy with `npm run deploy`* |

## 📂 Project Structure

```
webapp/
├── src/
│   └── index.tsx         # Hono app — HTML shell + static file serving
├── public/static/
│   ├── app.js            # Full app logic (offline-first + sync engine)
│   ├── style.css         # Dark-theme design system
│   ├── manifest.json     # PWA manifest (Harsha Vault)
│   ├── sw.js             # Service worker (cache-first, offline)
│   ├── icon-192.png      # PWA icon
│   └── icon-512.png      # PWA icon
├── php-backend/          # ← Deploy this to shared PHP 8.3 hosting
│   ├── index.php         # Frontend entry point for PHP hosting
│   ├── api.php           # REST API (SQLite, no MySQL needed)
│   ├── manifest.json     # PWA manifest for PHP hosting
│   ├── sw.js             # Service worker for PHP hosting
│   ├── style.css         # Copied CSS
│   ├── app.js            # Copied app logic
│   ├── icon-192.png      # Icons
│   ├── icon-512.png      # Icons
│   └── .htaccess         # Security rules (blocks DB access)
├── ecosystem.config.cjs  # PM2 config for sandbox
├── wrangler.jsonc        # Cloudflare Pages config
├── vite.config.ts        # Vite build config
└── package.json
```

## ☁️ Cross-Device Sync (No Login)

The sync system uses a **Vault Key** (format: `XXXX-XXXX-XXXX`) instead of user accounts.

### How it works
1. Each device stores data in `localStorage` — fully offline by default.
2. Set a Vault Key (tap the ☁️ badge in the header) and enter the PHP API URL.
3. All devices sharing the same Vault Key sync to the same SQLite database.
4. Data is pushed automatically 1.5 s after any change; pulled on startup.

### Setting up sync
1. Deploy `php-backend/` to your shared hosting (see below).
2. In the app, tap **☁️** → enter your Vault Key (or generate one) → enter your PHP API URL (e.g. `https://yourdomain.com/harsha-vault/api.php`).
3. Tap **Save & Sync** — done! All your devices with the same key stay in sync.

---

## 🖥️ Deployment Options

### Option A — Cloudflare Pages (free, CDN-global)

```bash
# 1. Install Wrangler globally (if not already)
npm install -g wrangler

# 2. Login to Cloudflare
npx wrangler login

# 3. Build & deploy
npm run deploy
```

The app will be live at `https://<project>.pages.dev`.
> **Note:** Cloudflare Pages only hosts the PWA frontend. For cross-device sync, you still need Option B for the PHP API backend.

---

### Option B — Shared PHP 8.3 Linux Hosting (cPanel / Plesk)

This hosts BOTH the app frontend **and** the sync API.

**Requirements:**
- PHP 8.3+ with `sqlite3` extension enabled *(available on all major hosts: Hostinger, SiteGround, Bluehost, etc.)*
- No MySQL, no extra software

**Steps:**
1. Upload the entire `php-backend/` folder to your hosting `public_html/` (or a subdirectory).
2. Make sure `php-backend/.htaccess` is uploaded — it protects the database file.
3. Open `https://yourdomain.com/harsha-vault/` (or wherever you put it) in your browser.
4. In the app, tap **☁️** → set your Vault Key → set API URL to `https://yourdomain.com/harsha-vault/api.php`.

**PHP API Endpoints:**

| Action | Method | Description |
|---|---|---|
| `?action=health` | GET | Health check |
| `?action=push` | POST | Upload all data from device |
| `?action=pull_all` | GET | Download all data to device |
| `?action=pull&since=<datetime>` | GET | Delta pull since last sync |
| `?action=create_vault` | POST | Create/verify vault key |
| `?action=delete_vault` | POST | Wipe all data for key |

**Security:**
- The SQLite database (`vault.db`) is stored **outside** webroot automatically.
- `.htaccess` blocks direct HTTP access to `.db` files as fallback.
- Rate limiting: 120 requests/minute per vault key.
- No user registration or passwords — vault key is the only secret.

---

### Option C — Android / iOS Install (PWA)

No app store needed:

**Android (Chrome/Edge):**
1. Open the app URL in Chrome.
2. Tap the **3-dot menu** → **Add to Home Screen** / **Install app**.
3. Tap **Install** — the app opens full-screen like a native APK.

**iOS (Safari):**
1. Open the app URL in Safari.
2. Tap the **Share** button → **Add to Home Screen**.
3. Tap **Add**.

---

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Start dev server (sandbox)
pm2 start ecosystem.config.cjs

# Test
curl http://localhost:3000
```

---

## 📊 Data Architecture

| Data Type | Storage |
|---|---|
| All app data | `localStorage` (offline-first) |
| Cross-device sync | PHP + SQLite via REST API |
| Static assets | Cloudflare CDN / PHP hosting |

**Data schema:**
- **accounts** — id, name, type (bank/cc), currency, balance, credit_limit, expense
- **loans** — id, name, loan_type (owed/lent), currency, principal, outstanding, rate, emi, notes
- **transactions** — id, account_id, type (debit/credit), amount, category, description, date
- **investments** — id, name, inv_type, currency, invested, current_value, platform
- **insurances** — id, name, ins_type, insurer, sum_assured, premium, due_date
- **budgets** — id, category, month, amount

---

## 🔧 Tech Stack

| Layer | Technology |
|---|---|
| Frontend framework | Hono (TypeScript) on Cloudflare Pages |
| Styling | Custom CSS (dark theme, gold accents) |
| Fonts | Google Fonts — Urbanist + JetBrains Mono |
| Build tool | Vite 6 |
| PHP backend | PHP 8.3 + SQLite3 |
| Offline | Service Worker (cache-first) |
| PWA | Web App Manifest |

---

## 📄 License

Personal use. Inspired by [f.harsha.pro](https://f.harsha.pro).
