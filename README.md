# BangBuck — The "Worth-It" Index

**Stop guessing which groceries are actually worth the money.** BangBuck scrapes live prices from Instacart across nearby stores, cross-references USDA nutrition data, and ranks every result into tiers — from **ELITE FUEL** down to **PROCESSED TRAP** — so you can optimize protein and electrolytes per dollar in real time.

---

## Demo

![Results page: ground beef search in Jersey City, ranked by Worth-It score](.github/assets/results.png)

*Search "ground beef" for a location and BangBuck ranks every result by a 0–1 Worth-It score, with $/g protein, macros, and a link to the retailer.*

> Not currently deployed: the scraper drives headless Chromium, so it runs locally. A short screen recording is on the to-do list.

---

## Features

- **Live price scraping** — intercepts Instacart's internal GraphQL API (no official API needed) to pull real-time prices across Safeway, Kroger, Whole Foods, Aldi, Target, and more
- **USDA nutrition lookup** — cross-references the FoodData Central database for protein, calories, sodium, and potassium on every result
- **Worth-It scoring engine** — composite 0–1 score weighted across protein density, whole-food modifier, cost efficiency, and electrolyte balance
- **Interactive map** — drop a pin or search by city/zip; store markers are clickable to toggle selection
- **No account required** — search and results are fully public; auth only unlocks the saved shopping list
- **Location memory** — recent searches persist in localStorage with keyboard-navigable autocomplete

---

## Tech Stack

| Layer | Tech |
|---|---|
| Scraping | Playwright + playwright-stealth (headless Chromium) |
| Store/product data | Instacart GraphQL interception (network hooks) |
| Nutrition | USDA FoodData Central API |
| Geocoding | Nominatim / OpenStreetMap |
| Backend | FastAPI + SQLite (SQLAlchemy) |
| Auth | JWT (python-jose + passlib/bcrypt) |
| Frontend | React (Vite) + TailwindCSS + Leaflet |

---

## How It Works

```
Location (Leaflet map) → zip code → POST /stores/find
  → store list → select stores + enter query → POST /search
  → Instacart scrape + USDA lookup + scoring
  → ranked tier cards → optional save → POST /list/items → SQLite
```

### Instacart API Interception

Instacart has no public API. The scraper uses Playwright's network hooks to intercept the store's internal GraphQL traffic at runtime:

- **Store discovery:** `HomepageShopCollection` → `data.shopCollection.shops[]`
- **Product search:** `Items` operation → `data.items[]` (fires repeatedly with paginated results)

A `postal_code` cookie is injected into the browser context so Instacart returns results for the correct region.

---

## Worth-It Scoring

Each product is scored 0–1 across four criteria:

| Criterion | Weight | Signal |
|---|---|---|
| Protein density | 35% | Target: 1g protein per 10 calories |
| Whole food modifier | 30% | Bonus for single-ingredient foods; penalty for ultra-processed additives (HFCS, BHA, BHT, etc.) |
| Cost efficiency | 25% | Price per gram of protein ($0.05/g = excellent, $0.20/g = poor) |
| Electrolyte balance | 10% | Bonus for K:Na ratio ≥ 2:1 |

| Score | Tier |
|---|---|
| ≥ 0.80 | ELITE FUEL |
| ≥ 0.50 | SOLID CHOICE |
| ≥ 0.20 | BUDGET COMPROMISE |
| ≥ 0.00 | USE SPARINGLY |
| < 0.00 | PROCESSED TRAP |

Results can be re-sorted by score, protein per serving, protein density, or $/g protein.

---

## Known limitations

Being upfront about what this is and isn't:

- **It depends on an undocumented API.** Instacart's internal GraphQL operation names and response shapes can change without notice, which breaks the scraper. `CLAUDE.md` documents how to re-discover them. Check Instacart's terms before using this beyond personal/educational use.
- **Nutrition matching is approximate.** Each product name is matched to the first USDA Foundation/SR Legacy search hit, so branded and prepared foods can be matched to the wrong generic entry. Scores are a heuristic, not nutrition advice.
- **Unit handling is imperfect.** Prices quoted per oz, g, or each are normalised to $/g protein, and some edge cases still produce implausible values (e.g. near-zero $/g). Treat those results with suspicion.
- **Tests hit the live network** (Nominatim, Instacart) rather than mocking, so they are slow and can fail when those services change.
- **Local only.** SQLite, CORS pinned to `localhost:5173`, no deployment config yet.

---

## Setup

```bash
# Python dependencies + browser
pip install -r requirements.txt
playwright install chromium

# Frontend
cd frontend && npm install

# Copy the env template and set SECRET_KEY (used to sign JWTs)
cp .env.example .env
```

`USDA_API_KEY` is optional — `DEMO_KEY` works for development but is heavily rate limited. Get a free key at [fdc.nal.usda.gov](https://fdc.nal.usda.gov/api-key-signup.html) and set it in `.env`.

---

## Running

```bash
# Backend (from backend/)
uvicorn main:app --reload

# Frontend (from frontend/)
npm run dev
```

Backend: `http://localhost:8000` (interactive docs at `/docs`) · Frontend: `http://localhost:5173`

### Tests

```bash
pytest tests/ -v   # live-network tests, see limitations above
```

---

## Planned (Phase 3)

- Mocked/recorded fixtures so tests run offline and in CI
- Better product-to-USDA matching and unit normalisation
- Redis + Celery for async background scraping
- PostgreSQL for production persistence
- Price history tracking and trend alerts
