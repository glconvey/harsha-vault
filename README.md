# Finance Vault

## Project Overview
- **Name**: Finance Vault
- **Goal**: Personal finance tracker inspired by f.harsha.pro — track all your money in one dark, beautiful app
- **Tech Stack**: Hono + TypeScript + Cloudflare Pages + Vanilla JS

## Features Implemented
- 🏠 **Home Dashboard** — Net position hero card, monthly income/expense stats, bank & CC summary, recent transactions
- 🏦 **Banks** — Track all bank accounts (INR & NZD), balance management
- 💳 **Cards** — Credit card outstanding, credit limit, utilisation progress bar
- 🤝 **Loans** — Track money owed & lent, EMI, interest rate, repayment progress
- 📈 **Investments** — Stocks, MF, FD, Gold, Crypto etc. — invested vs current value, P&L
- 🛡️ **Insurance** — Policies, premium, coverage, due-date alerts
- 📋 **Transactions** — Full history with search, category filter, date grouping, delete
- 🎯 **Budget** — Monthly category budgets with progress bars, overspend alerts
- 💱 **INR ↔ NZD** — Toggle display currency; configurable FX rate
- ⬇️ **Export** — One-click JSON data export
- 💾 **LocalStorage** — All data persists in-browser, no login needed

## Navigation
| Tab | URL Hash | Description |
|-----|----------|-------------|
| Home | `#home` | Net position + quick overview |
| Banks | `#banks` | Savings/current accounts |
| Cards | `#cards` | Credit cards & utilisation |
| Loans | `#loans` | Borrowed & lent money |
| Invest | `#invest` | Portfolio tracker |
| Insure | `#insure` | Insurance policies |
| Txns | `#txns` | All transactions |
| Budget | `#budget` | Monthly spending limits |

## Data Architecture
- **Storage**: Browser LocalStorage (`finvault_data_v2`)
- **Data Models**: accounts, loans, transactions, investments, insurances, budgets
- **Currencies**: INR (₹) and NZD (NZ$) with configurable FX rate

## Deployment
- **Platform**: Cloudflare Pages (via Hono + Wrangler)
- **Status**: ✅ Active (local dev server)
- **Build**: `npm run build` → `dist/`
- **Dev**: `pm2 start ecosystem.config.cjs`

## Development
```bash
npm run build          # Build for production
pm2 start ecosystem.config.cjs   # Start dev server on :3000
npm run deploy         # Deploy to Cloudflare Pages
```
