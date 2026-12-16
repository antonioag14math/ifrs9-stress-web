# IFRS 9 & Basel III IRB Stress Testing — Executive Web Platform

Institutional full-stack frontend built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Recharts**, designed as the executive web interface for the [`ifrs9-stress-engine`](https://github.com/antonioag14math/ifrs9-stress-engine) quantitative credit risk platform.

---

## Hybrid Quantitative Architecture

To guarantee zero-latency interactivity on **Vercel** even when no Python backend container is active, the platform operates in a dual execution mode:

1. **Live FastAPI Mode (`NEXT_PUBLIC_API_URL`):** Automatically checks `GET /health`. When reachable, routes stress tests, custom CSV loan tapes, DuckDB audit logging, and ReportLab PDF / 5-sheet Excel exports through the Python FastAPI service.
2. **Client Quant Core Fallback (TypeScript):** When deployed statically on Vercel without an active API server, executes an exact TypeScript implementation of the **Vasicek PiT PD**, **Frye–Jacobs Downturn LGD**, **IFRS 9 SICR & Lifetime ECL**, and **Basel III IRB RWA / CET1** equations directly in the browser with reproducible deterministic seeding.

---

## Key Features

- **5 Executive KPI Cards:** Probability-Weighted ECL, Stage 1 → 2 SICR Migration, Jensen Convexity Uplift, Stressed RWA, and Stressed CET1 Ratio with real-time SREP Pass/Breach status badge.
- **Interactive Risk Control Panel:** Switch between 3 European macro presets (*EBA Severe Tail*, *Moderate Recession*, *Rate Shock & Stagflation*), tune Year-1 GDP / Unemployment / HPI shocks, and adjust Initial CET1, SREP hurdle, and SICR PD multiplier.
- **Institutional Visualizations:**
  - Basel III **CET1 Capital Ratio Waterfall** (Initial CET1 → Post-Tax ECL Shock → RWA Inflation → Stressed CET1 vs. SREP line).
  - **IFRS 9 ECL Stacked Bar Chart** by scenario and asset class (`Mortgage`, `SME Corporate`, `Consumer`).
  - **3×3 IFRS 9 Stage Transition Heatmap** and EAD vs. ECL stage concentration breakdown.
  - **Jensen's Inequality Convexity Curve** sweeping systematic factor $Z$.
- **Loan-Level Explorer & Custom CSV Ingestion:** Filter top stressed exposures by loan ID, segment, country, and stage; download a 250-loan European template; upload and validate custom CSV tapes; and export filtered results or audit snapshots.

---

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. To connect against your local Python FastAPI engine, create `.env.local`:

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

## Production Verification & Vercel Deployment

```bash
npx tsc --noEmit
npm run lint
npm run build
```

Deploy directly on [Vercel](https://vercel.com) by importing this GitHub repository (framework preset: **Next.js**, root directory: `./`).

---

## Author

**Antonio Aguilera González** — Quantitative Risk & Data Engineering
- GitHub: [github.com/antonioag14math](https://github.com/antonioag14math)
- LinkedIn: [linkedin.com/in/antonioag14](https://www.linkedin.com/in/antonioag14)
