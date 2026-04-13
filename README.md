# Housing Checker

A static rental comparison website that helps you evaluate listings from AirBnB, Zillow, and other rental platforms. Features commute tracking (driving + public transit), safety/crime analysis, reviews, nearby amenities, and a weighted scoring system. Designed to be browsable by ChatGPT for AI-assisted analysis.

Hosted on GitHub Pages.

## Quick Start

### Prerequisites

- **Node.js 18+** and npm
- **Python 3.11+**
- API keys (see below)

### 1. Install dependencies

```bash
# Frontend
cd site
npm install

# Python scripts
cd ../scripts
python3 -m venv ../.venv
source ../.venv/bin/activate
pip install -r requirements.txt
playwright install chromium
```

### 2. Configure API keys

```bash
cp scripts/.env.example scripts/.env
# Edit scripts/.env with your API keys
```

Required keys:
- **Google Maps Platform** — Directions API + Places API (powers commute tracking, transit routing, amenity search, Google reviews). Free $200/month credit.
- **Walk Score API** — Free tier at walkscore.com/professional
- **SpotCrime API** — Free tier for crime incident data

### 3. Add a listing

```bash
# Scrape + enrich in one command
python scripts/add_listing.py "https://www.zillow.com/homedetails/..."

# Or step by step
python scripts/scraper.py "https://www.airbnb.com/rooms/..."
python scripts/enricher.py site/public/data/listings/airbnb_abc123.json
```

### 4. Run the dev server

```bash
cd site
npm run dev
```

### 5. Build and deploy

Push to `main` — the GitHub Actions workflow builds and deploys to Pages automatically.

Or build manually:
```bash
cd site
npm run build
# Output in site/dist/
```

## Features

- **Dashboard** — Sortable/filterable grid of all listings with scoring badges, fraud warnings, and compare selection
- **Listing Detail** — 9 collapsible sections covering every aspect of a rental
- **Compare View** — Side-by-side comparison with radar chart
- **Data View** — Machine-readable tables and JSON for ChatGPT browsing

### Per-Listing Analysis

| Section | What it covers |
|---------|---------------|
| Commute (Driving) | Drive times to Fort Meade at 4 departure hours, both directions |
| Public Transit | Step-by-step routes to Fort Meade, DC National Mall, and Baltimore via MARC/MTA/Metro |
| Cost Breakdown | Rent, utilities, parking, pet fees, deposits, annual projection |
| Parking | Type, included/extra, spaces (mandatory — flagged if missing) |
| Pet Policy | Allowed/not, restrictions, deposits (shown only if listing mentions pets) |
| Nearby Amenities | Grocery stores (with commute times), bars, museums, parks, gyms |
| Safety & Crime | Crime grade, livability score, 90-day incident map, trend analysis |
| Reviews & Trust | Ratings, excerpts, sentiment analysis, AirBnB host fraud detection |
| Additional Factors | Walk/transit/bike scores, lease terms, laundry, noise |

### Scoring

Weighted 0-100 composite score:
- Driving Commute: 15%
- Transit: 10%
- Cost: 20%
- Safety: 15%
- Reviews: 15%
- Amenities: 10%
- Parking: 5%
- Walkability: 10%

## Project Structure

```
housing_checker/
  scripts/           # Python data pipeline
    scraper.py       # Playwright-based URL scraper
    enricher.py      # Google API enrichment + scoring
    add_listing.py   # One-shot: scrape + enrich
    config.py        # API keys, destinations, weights
    parsers/         # Platform-specific parsers
  site/              # React frontend (Vite + TypeScript + Tailwind)
    src/
      components/    # Shared UI components
      pages/         # Dashboard, ListingDetail, CompareView, DataView
      hooks/         # useListings, useCompare
      utils/         # scoring.ts
      types/         # TypeScript interfaces
    public/
      data/listings/ # Enriched listing JSON files
  .github/workflows/ # GitHub Pages deployment
```
