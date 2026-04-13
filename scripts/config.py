"""Central configuration for the Housing Checker data pipeline."""

import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

GOOGLE_MAPS_API_KEY = os.getenv("GOOGLE_MAPS_API_KEY", "")
WALKSCORE_API_KEY = os.getenv("WALKSCORE_API_KEY", "")
SPOTCRIME_API_KEY = os.getenv("SPOTCRIME_API_KEY", "")

FORT_MEADE = {"lat": 39.1086, "lng": -76.7275, "label": "Fort Meade, MD"}
WASHINGTON_MALL = {"lat": 38.8895, "lng": -77.0353, "label": "National Mall, Washington D.C."}
BALTIMORE = {"lat": 39.2860, "lng": -76.6122, "label": "Baltimore Inner Harbor, MD"}

TRANSIT_DESTINATIONS = {
    "fortMeade": FORT_MEADE,
    "washingtonMallDC": WASHINGTON_MALL,
    "baltimoreMD": BALTIMORE,
}

DRIVING_DEPARTURE_HOURS = [7, 9, 12, 17]
TRANSIT_DEPARTURE_HOURS = [8, 12, 18]

AMENITY_SEARCH_RADII = {
    "grocery": 8047,     # 5 mi in meters
    "bars": 4828,        # 3 mi
    "museums": 8047,     # 5 mi
    "parks": 3219,       # 2 mi
    "gyms": 4828,        # 3 mi
}

AMENITY_TYPE_MAP = {
    "grocery": "supermarket",
    "bars": "bar",
    "museums": "museum",
    "parks": "park",
    "gyms": "gym",
}

SCORING_WEIGHTS = {
    "commute_driving": 0.15,
    "commute_transit": 0.10,
    "cost": 0.20,
    "safety": 0.15,
    "reviews": 0.15,
    "amenities": 0.10,
    "parking": 0.05,
    "walkability": 0.10,
}

RAW_LISTINGS_DIR = Path(__file__).parent.parent / "site" / "public" / "data" / "listings"
RAW_LISTINGS_DIR.mkdir(parents=True, exist_ok=True)
