from __future__ import annotations

import argparse
import json
import math
import re
import sys
from copy import deepcopy
from datetime import date, datetime, time, timedelta, timezone
from html import unescape
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import googlemaps
import requests
from bs4 import BeautifulSoup

import config

EASTERN = ZoneInfo("America/New_York")
METERS_PER_MILE = 1609.344
TRANSIT_NO_ROUTE_SCORE = 4.0
USE_CAUTION_REVIEW_PENALTY = 30.0

GRADE_TO_NUMERIC: dict[str, float] = {
    "A+": 100.0,
    "A": 95.0,
    "A-": 90.0,
    "B+": 85.0,
    "B": 80.0,
    "B-": 75.0,
    "C+": 70.0,
    "C": 65.0,
    "C-": 60.0,
    "D+": 55.0,
    "D": 50.0,
    "D-": 45.0,
    "F": 0.0,
}


def _clamp(n: float, lo: float, hi: float) -> float:
    return min(hi, max(lo, n))


def _haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 3958.7613
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(h)))


def _gmaps_client() -> googlemaps.Client | None:
    if not config.GOOGLE_MAPS_API_KEY:
        return None
    try:
        return googlemaps.Client(key=config.GOOGLE_MAPS_API_KEY)
    except Exception:
        return None


def _next_monday_at_hour_eastern(hour: int) -> datetime:
    now = datetime.now(EASTERN)
    for add in range(0, 21):
        d = now.date() + timedelta(days=add)
        if d.weekday() != 0:
            continue
        dt = datetime.combine(d, time(hour, 0, tzinfo=EASTERN))
        if dt > now:
            return dt
    d = now.date() + timedelta(days=(7 - now.weekday()) % 7 + 7)
    return datetime.combine(d, time(hour, 0, tzinfo=EASTERN))


def _strip_html(s: str) -> str:
    t = re.sub(r"<[^>]+>", " ", s)
    return unescape(re.sub(r"\s+", " ", t).strip())


def _parse_driving_leg(route: dict[str, Any] | None, depart_at: str) -> dict[str, Any]:
    if not route or not route.get("legs"):
        return {"departAt": depart_at, "durationMin": 0.0, "distanceMi": 0.0, "route": ""}
    leg = route["legs"][0]
    dur = leg.get("duration_in_traffic") or leg.get("duration") or {}
    sec = float(dur.get("value", 0) or 0)
    dist = leg.get("distance") or {}
    meters = float(dist.get("value", 0) or 0)
    summary = str(route.get("summary") or "")
    if not summary and leg.get("steps"):
        summary = "; ".join(
            _strip_html(str(s.get("html_instructions") or ""))[:80]
            for s in leg["steps"][:3]
            if s.get("html_instructions")
        )
    return {
        "departAt": depart_at,
        "durationMin": round(sec / 60.0, 1),
        "distanceMi": round(meters / METERS_PER_MILE, 2),
        "route": summary[:500],
    }


def enrich_commute_driving(coords: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {"toWork": [], "fromWork": []}
    lat, lng = coords.get("lat"), coords.get("lng")
    if lat is None or lng is None:
        return out
    client = _gmaps_client()
    if not client:
        return out
    origin = f"{lat},{lng}"
    fm = config.FORT_MEADE
    dest = f"{fm['lat']},{fm['lng']}"
    for hour in config.DRIVING_DEPARTURE_HOURS:
        depart_dt = _next_monday_at_hour_eastern(hour)
        depart_at = depart_dt.isoformat()
        ts = int(depart_dt.timestamp())
        try:
            tw = client.directions(
                origin,
                dest,
                mode="driving",
                departure_time=ts,
                traffic_model="best_guess",
            )
            out["toWork"].append(_parse_driving_leg(tw[0] if tw else None, depart_at))
        except Exception:
            out["toWork"].append(
                {"departAt": depart_at, "durationMin": 0.0, "distanceMi": 0.0, "route": ""}
            )
        try:
            fw = client.directions(
                dest,
                origin,
                mode="driving",
                departure_time=ts,
                traffic_model="best_guess",
            )
            out["fromWork"].append(_parse_driving_leg(fw[0] if fw else None, depart_at))
        except Exception:
            out["fromWork"].append(
                {"departAt": depart_at, "durationMin": 0.0, "distanceMi": 0.0, "route": ""}
            )
    return out


def _google_travel_mode_to_step_mode(tm: str, vehicle_type: str | None) -> str:
    if tm == "WALKING":
        return "walk"
    vt = (vehicle_type or "").upper()
    if vt in ("SUBWAY"):
        return "subway"
    if vt in ("BUS", "INTERCITY_BUS", "TROLLEYBUS"):
        return "bus"
    if vt in ("RAIL", "HEAVY_RAIL", "COMMUTER_TRAIN", "HIGH_SPEED_TRAIN", "MONORAIL"):
        return "train"
    if vt in ("TRAM", "LIGHT_RAIL"):
        return "tram"
    if vt == "FERRY":
        return "ferry"
    if tm == "TRANSIT":
        return "bus"
    return "walk"


def _parse_transit_route(route: dict[str, Any] | None, depart_at: str) -> dict[str, Any]:
    empty = {"departAt": depart_at, "totalMin": 0, "transfers": 0, "walkMin": 0, "steps": []}
    if not route or not route.get("legs"):
        return empty
    steps_out: list[dict[str, Any]] = []
    total_sec = 0
    walk_sec = 0
    transit_segments = 0
    for leg in route["legs"]:
        for step in leg.get("steps") or []:
            tm = str(step.get("travel_mode") or "")
            dur = float((step.get("duration") or {}).get("value", 0) or 0)
            dist_m = float((step.get("distance") or {}).get("value", 0) or 0)
            total_sec += dur
            if tm == "WALKING":
                walk_sec += dur
            if tm == "TRANSIT":
                transit_segments += 1
            td = step.get("transit_details") or {}
            vehicle = (td.get("line") or {}).get("vehicle", {}).get("type")
            mode = _google_travel_mode_to_step_mode(tm, vehicle)
            instr = _strip_html(str(step.get("html_instructions") or step.get("instructions") or ""))
            if not instr and tm == "TRANSIT":
                line = (td.get("line") or {}).get("name") or (td.get("line") or {}).get("short_name")
                head = td.get("headsign")
                instr = " ".join(x for x in (line, head) if x)
            stops: int | None = None
            if isinstance(td.get("num_stops"), int):
                stops = td["num_stops"]
            step_d: dict[str, Any] = {
                "mode": mode,
                "instruction": instr[:500] or mode,
                "durationMin": round(dur / 60.0, 1),
                "distanceMi": round(dist_m / METERS_PER_MILE, 2) if dist_m else None,
            }
            if stops is not None:
                step_d["stops"] = stops
            steps_out.append(step_d)
    transfers = max(0, transit_segments - 1)
    return {
        "departAt": depart_at,
        "totalMin": int(round(total_sec / 60.0)),
        "transfers": transfers,
        "walkMin": int(round(walk_sec / 60.0)),
        "steps": steps_out,
    }


def enrich_commute_transit(coords: dict[str, Any]) -> dict[str, Any]:
    result: dict[str, Any] = {k: [] for k in config.TRANSIT_DESTINATIONS}
    lat, lng = coords.get("lat"), coords.get("lng")
    if lat is None or lng is None:
        return result
    client = _gmaps_client()
    if not client:
        return result
    origin = f"{lat},{lng}"
    for key, dest_info in config.TRANSIT_DESTINATIONS.items():
        dest = f"{dest_info['lat']},{dest_info['lng']}"
        for hour in config.TRANSIT_DEPARTURE_HOURS:
            depart_dt = _next_monday_at_hour_eastern(hour)
            depart_at = depart_dt.isoformat()
            ts = int(depart_dt.timestamp())
            try:
                routes = client.directions(
                    origin,
                    dest,
                    mode="transit",
                    departure_time=ts,
                    transit_mode="bus|subway|train|tram|rail",
                )
                result[key].append(_parse_transit_route(routes[0] if routes else None, depart_at))
            except Exception:
                result[key].append(
                    {
                        "departAt": depart_at,
                        "totalMin": 0,
                        "transfers": 0,
                        "walkMin": 0,
                        "steps": [],
                    }
                )
    return result


def enrich_nearby_amenities(coords: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {k: [] for k in config.AMENITY_TYPE_MAP}
    lat, lng = coords.get("lat"), coords.get("lng")
    if lat is None or lng is None:
        return out
    client = _gmaps_client()
    if not client:
        return out
    loc = (float(lat), float(lng))
    for key, place_type in config.AMENITY_TYPE_MAP.items():
        radius = int(config.AMENITY_SEARCH_RADII.get(key, 4828))
        try:
            resp = client.places_nearby(location=loc, radius=radius, type=place_type)
            places = list(resp.get("results") or [])[:12]
        except Exception:
            places = []
        rows: list[dict[str, Any]] = []
        for p in places:
            geo = (p.get("geometry") or {}).get("location") or {}
            plat, plng = geo.get("lat"), geo.get("lng")
            if plat is None or plng is None:
                continue
            dist_mi = _haversine_miles(float(lat), float(lng), float(plat), float(plng))
            drive_min = 0.0
            if key == "grocery":
                try:
                    dr = client.directions(
                        f"{lat},{lng}",
                        f"{plat},{plng}",
                        mode="driving",
                    )
                    if dr and dr[0].get("legs"):
                        sec = float((dr[0]["legs"][0].get("duration") or {}).get("value", 0) or 0)
                        drive_min = round(sec / 60.0, 1)
                except Exception:
                    drive_min = round(dist_mi / 25.0 * 60.0, 1)
            rows.append(
                {
                    "name": str(p.get("name") or "Unknown"),
                    "distanceMi": round(dist_mi, 2),
                    "driveMin": drive_min,
                    "rating": float(p.get("rating") or 0.0),
                }
            )
        rows.sort(key=lambda r: r["distanceMi"])
        out[key] = rows[:5]
    return out


def enrich_walkscore(address: dict[str, Any], coords: dict[str, Any]) -> dict[str, Any]:
    default = {"walkScore": 0, "transitScore": 0, "bikeScore": 0}
    if not config.WALKSCORE_API_KEY:
        return default
    lat, lon = coords.get("lat"), coords.get("lng")
    if lat is None or lon is None:
        return default
    parts = [address.get("street"), address.get("city"), address.get("state"), address.get("zip")]
    addr = ", ".join(str(p) for p in parts if p)
    if not addr:
        addr = f"{lat},{lon}"
    try:
        r = requests.get(
            "http://api.walkscore.com/score",
            params={
                "format": "json",
                "address": addr,
                "lat": lat,
                "lon": lon,
                "transit": 1,
                "bike": 1,
                "wsapikey": config.WALKSCORE_API_KEY,
            },
            timeout=20,
        )
        r.raise_for_status()
        data = r.json()
        if data.get("status") != 1:
            return default
        return {
            "walkScore": int(data.get("walkscore") or 0),
            "transitScore": int((data.get("transit") or {}).get("score") or 0),
            "bikeScore": int((data.get("bike") or {}).get("score") or 0),
        }
    except Exception:
        return default


def _crime_type_bucket(raw_type: str) -> str | None:
    t = raw_type.lower()
    if any(k in t for k in ("theft", "larceny", "robbery", "stolen")):
        return "theft"
    if "burgl" in t:
        return "burglary"
    if any(k in t for k in ("assault", "battery", "fight", "homicide", "murder")):
        return "assault"
    if any(k in t for k in ("vehicle", "auto theft", "motor vehicle", "car prowl", "auto ")):
        return "vehicleCrime"
    if "vandal" in t:
        return "vandalism"
    return None


def _spotcrime_fetch(lat: float, lng: float) -> list[dict[str, Any]]:
    if not config.SPOTCRIME_API_KEY:
        return []
    try:
        r = requests.get(
            "https://api.spotcrime.com/crimes.json",
            params={
                "lat": lat,
                "lon": lng,
                "radius": 0.02,
                "key": config.SPOTCRIME_API_KEY,
            },
            timeout=25,
        )
        r.raise_for_status()
        data = r.json()
        crimes = data.get("crimes")
        if isinstance(crimes, list):
            return crimes
    except Exception:
        pass
    return []


def _scrape_crime_grade(zip_code: str) -> tuple[str, str]:
    if not zip_code or not re.fullmatch(r"\d{5}", zip_code):
        return "C", "default"
    urls = [
        f"https://crimegrade.org/zip/{zip_code}/",
        f"https://www.crimegrade.org/zip/{zip_code}/",
    ]
    grade_pat = re.compile(r"\b([ABCDF][+-]?)\b")
    for url in urls:
        try:
            resp = requests.get(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; HousingChecker/1.0)"},
                timeout=18,
            )
            if not resp.ok:
                continue
            soup = BeautifulSoup(resp.text, "lxml")
            for el in soup.find_all(["h1", "h2", "strong"]):
                m = grade_pat.search(el.get_text(" ", strip=True))
                if m:
                    return m.group(1).upper(), "CrimeGrade.org"
            for el in soup.select(".grade, [class*='grade']"):
                m = grade_pat.search(el.get_text(" ", strip=True))
                if m:
                    return m.group(1).upper(), "CrimeGrade.org"
            m = grade_pat.search(soup.get_text(" ", strip=True))
            if m:
                return m.group(1).upper(), "CrimeGrade.org"
        except Exception:
            continue
    return "C", "default"


def _state_slug(state: str) -> str:
    s = (state or "md").strip().lower()
    return s[:2] if len(s) == 2 else "md"


def _scrape_areavibes_livability(zip_code: str, state: str) -> int:
    if not zip_code or not re.fullmatch(r"\d{5}", zip_code):
        return 50
    st = _state_slug(state)
    urls = [
        f"https://www.areavibes.com/{zip_code}-{st}/livability/",
        f"https://www.areavibes.com/{zip_code}-{st}/",
    ]
    num_pat = re.compile(r"livability[^0-9]{0,24}(\d{1,3})\b", re.I)
    for url in urls:
        try:
            resp = requests.get(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; HousingChecker/1.0)"},
                timeout=18,
            )
            if not resp.ok:
                continue
            soup = BeautifulSoup(resp.text, "lxml")
            m = num_pat.search(soup.get_text(" ", strip=True))
            if m:
                return _clamp(float(m.group(1)), 0, 100)
            el = soup.find(attrs={"data-score": True})
            if el and str(el.get("data-score")).isdigit():
                return int(_clamp(float(el["data-score"]), 0, 100))
        except Exception:
            continue
    return 50


def enrich_safety(coords: dict[str, Any], zip_code: str) -> dict[str, Any]:
    lat, lng = coords.get("lat"), coords.get("lng")
    default = {
        "crimeGrade": "C",
        "crimeGradeSource": "default",
        "areaVibesLivability": 50,
        "recentCrimes": [],
        "crimeCounts90d": {
            "theft": 0,
            "burglary": 0,
            "assault": 0,
            "vehicleCrime": 0,
            "vandalism": 0,
        },
        "crimeTrend": {"direction": "stable", "percentChange": 0.0},
        "sexOffendersWithin1mi": 0,
        "overallRisk": "moderate",
    }
    if lat is None or lng is None:
        return default
    crimes_raw: list[dict[str, Any]] = []
    try:
        crimes_raw = _spotcrime_fetch(float(lat), float(lng))
    except Exception:
        crimes_raw = []

    now = datetime.now(timezone.utc)
    recent: list[dict[str, Any]] = []
    counts: dict[str, int] = {k: 0 for k in default["crimeCounts90d"]}
    dates_30: list[datetime] = []
    dates_60_prior: list[datetime] = []

    for c in crimes_raw[:80]:
        typ = str(c.get("type") or c.get("crime") or "incident")
        raw_date = str(c.get("date") or c.get("timestamp") or "")[:32]
        clat = c.get("lat") or c.get("latitude")
        clng = c.get("lon") or c.get("lng") or c.get("longitude")
        try:
            clat_f = float(clat) if clat is not None else float(lat)
            clng_f = float(clng) if clng is not None else float(lng)
        except (TypeError, ValueError):
            clat_f, clng_f = float(lat), float(lng)
        dist = _haversine_miles(float(lat), float(lng), clat_f, clng_f)
        desc = str(c.get("description") or c.get("address") or "")
        recent.append(
            {
                "type": typ,
                "date": raw_date,
                "distance_mi": round(dist, 2),
                "lat": clat_f,
                "lng": clng_f,
                "description": desc[:500],
            }
        )
        try:
            dt = datetime.strptime(raw_date[:10], "%m/%d/%Y").replace(tzinfo=timezone.utc)
        except ValueError:
            try:
                dt = datetime.fromisoformat(raw_date.replace("Z", "+00:00"))
            except ValueError:
                dt = None
        if dt:
            age = (now - dt).days
            if 0 <= age <= 90:
                b = _crime_type_bucket(typ)
                if b and b in counts:
                    counts[b] += 1
            if 0 <= age <= 30:
                dates_30.append(dt)
            if 30 < age <= 90:
                dates_60_prior.append(dt)

    n30, n60 = len(dates_30), len(dates_60_prior)
    if n30 == 0 and n60 == 0:
        trend: dict[str, Any] = {"direction": "stable", "percentChange": 0.0}
    else:
        rate30 = n30 / 30.0
        rate60 = n60 / 60.0 if n60 else 0.0
        base = rate60 if rate60 > 0 else 0.5
        pct = round(100.0 * (rate30 - rate60) / base, 1) if base else 0.0
        if abs(pct) < 8:
            trend = {"direction": "stable", "percentChange": abs(pct)}
        elif pct > 0:
            trend = {"direction": "up", "percentChange": abs(pct)}
        else:
            trend = {"direction": "down", "percentChange": abs(pct)}

    grade, gsrc = _scrape_crime_grade(zip_code)
    liv = _scrape_areavibes_livability(zip_code, "")

    g_upper = grade.upper().strip()
    if g_upper.startswith("A") or g_upper.startswith("B"):
        risk = "low"
    elif g_upper.startswith("D") or g_upper == "F":
        risk = "high"
    else:
        risk = "moderate"

    return {
        "crimeGrade": grade,
        "crimeGradeSource": gsrc,
        "areaVibesLivability": int(liv),
        "recentCrimes": recent[:25],
        "crimeCounts90d": counts,
        "crimeTrend": trend,
        "sexOffendersWithin1mi": 0,
        "overallRisk": risk,
    }


def enrich_reviews_google(coords: dict[str, Any], address: str) -> dict[str, Any]:
    out: dict[str, Any] = {
        "googleMapsRating": None,
        "googleMapsReviewCount": 0,
        "googleReviewExcerpts": [],
    }
    lat, lng = coords.get("lat"), coords.get("lng")
    if (lat is None or lng is None) and not address.strip():
        return out
    client = _gmaps_client()
    if not client:
        return out
    q = address.strip() or f"{lat},{lng}"
    try:
        fp = client.find_place(
            input=q,
            input_type="textquery",
            fields=["place_id", "geometry", "name", "rating", "user_ratings_total"],
        )
        cands = fp.get("candidates") or []
        if not cands:
            return out
        pid = cands[0].get("place_id")
        if not pid:
            return out
        det = client.place(
            place_id=pid,
            fields=["rating", "user_ratings_total", "reviews", "name"],
        )
        res = det.get("result") or {}
        excerpts: list[dict[str, Any]] = []
        for rv in (res.get("reviews") or [])[:5]:
            excerpts.append(
                {
                    "author": str(rv.get("author_name") or ""),
                    "date": str(rv.get("relative_time_description") or rv.get("time") or ""),
                    "rating": float(rv.get("rating") or 0),
                    "text": str(rv.get("text") or "")[:800],
                }
            )
        rating = res.get("rating")
        out["googleMapsRating"] = float(rating) if rating is not None else None
        out["googleMapsReviewCount"] = int(res.get("user_ratings_total") or 0)
        out["googleReviewExcerpts"] = excerpts
    except Exception:
        pass
    return out


def _average(nums: list[float]) -> float | None:
    vals = [n for n in nums if math.isfinite(n) and n > 0]
    if not vals:
        return None
    return sum(vals) / len(vals)


def _inverse_duration_score(avg_minutes: float, half_life: float) -> float:
    if avg_minutes is None or not math.isfinite(avg_minutes) or avg_minutes <= 0:
        return 100.0
    return _clamp(100.0 * (half_life / (avg_minutes + half_life)), 0.0, 100.0)


def _crime_grade_to_numeric(grade: str) -> float:
    g = grade.strip().upper()
    if g in GRADE_TO_NUMERIC:
        return GRADE_TO_NUMERIC[g]
    m = re.match(r"^([ABCDF])([+-])?$", g)
    if m:
        base = m.group(1)
        suf = m.group(2) or ""
        key = base + suf if suf else base
        if key in GRADE_TO_NUMERIC:
            return GRADE_TO_NUMERIC[key]
        if base in ("A", "B", "C", "D"):
            return GRADE_TO_NUMERIC.get(base + "-", 55.0)
    return 55.0


def _crime_trend_score(trend: dict[str, Any]) -> float:
    direction = str(trend.get("direction") or "stable")
    p = min(40.0, abs(float(trend.get("percentChange") or 0)))
    if direction == "stable":
        return 72.0
    if direction == "down":
        return _clamp(72.0 + p * 0.7, 0.0, 100.0)
    return _clamp(72.0 - p * 0.9, 0.0, 100.0)


def _sex_offender_score(count: int) -> float:
    if not math.isfinite(float(count)) or count <= 0:
        return 100.0
    return _clamp(100.0 - float(count) * 18.0, 0.0, 100.0)


def _monthly_recurring_cost(cb: dict[str, Any]) -> float:
    return float(
        sum(
            float(cb.get(k) or 0)
            for k in ("rent", "utilities", "parking", "petRent")
        )
    )


def _score_commute_driving(listing: dict[str, Any]) -> float:
    driving = ((listing.get("commute") or {}).get("driving")) or {}
    durs: list[float] = []
    for row in driving.get("toWork") or []:
        durs.append(float(row.get("durationMin") or 0))
    for row in driving.get("fromWork") or []:
        durs.append(float(row.get("durationMin") or 0))
    avg = _average(durs)
    if avg is None:
        return 32.0
    return _inverse_duration_score(avg, 28.0)


def _score_commute_transit(listing: dict[str, Any]) -> float:
    tr = ((listing.get("commute") or {}).get("transit")) or {}
    all_routes: list[dict[str, Any]] = []
    for k in ("fortMeade", "washingtonMallDC", "baltimoreMD"):
        all_routes.extend(tr.get(k) or [])
    routes = [r for r in all_routes if int(r.get("totalMin") or 0) > 0]
    if not routes:
        return TRANSIT_NO_ROUTE_SCORE
    avg = _average([float(r["totalMin"]) for r in routes]) or 0.0
    base = _inverse_duration_score(avg, 35.0)
    viable = any(int(r.get("totalMin") or 0) > 0 and int(r.get("totalMin") or 0) <= 95 for r in routes)
    if viable:
        base = _clamp(base * 1.14, 0.0, 100.0)
    return base


def _score_cost(listing: dict[str, Any]) -> float:
    monthly = _monthly_recurring_cost(listing.get("costBreakdown") or {})
    if not math.isfinite(monthly) or monthly <= 0:
        return 40.0
    return _clamp(100.0 * (2400.0 / (monthly + 2400.0)), 0.0, 100.0)


def _score_safety(listing: dict[str, Any]) -> float:
    s = listing.get("safety") or {}
    grade = _crime_grade_to_numeric(str(s.get("crimeGrade") or "C"))
    liv = _clamp(float(s.get("areaVibesLivability") or 0), 0.0, 100.0)
    trend = _crime_trend_score(s.get("crimeTrend") or {})
    off = _sex_offender_score(int(s.get("sexOffendersWithin1mi") or 0))
    composite = 0.4 * grade + 0.3 * liv + 0.2 * trend + 0.1 * off
    return _clamp(composite, 0.0, 100.0)


def _review_count_score(total: int) -> float:
    t = max(0, int(total))
    if t <= 0:
        return 0.0
    return _clamp((math.log10(t + 1) / math.log10(120)) * 100.0, 0.0, 100.0)


def _sentiment_score(sent: dict[str, Any]) -> float:
    pos = float(sent.get("positive") or 0)
    neu = float(sent.get("neutral") or 0)
    neg = float(sent.get("negative") or 0)
    s = pos + neu + neg
    if s <= 0:
        return 55.0
    return _clamp((pos * 100.0 + neu * 58.0 + neg * 18.0) / s, 0.0, 100.0)


def _score_reviews(listing: dict[str, Any]) -> float:
    r = listing.get("reviews") or {}
    rating = _clamp((float(r.get("overallRating") or 0) / 5.0) * 100.0, 0.0, 100.0)
    count = _review_count_score(int(r.get("totalReviews") or 0))
    sentiment = _sentiment_score(r.get("sentiment") or {})
    composite = 0.5 * rating + 0.25 * count + 0.25 * sentiment
    ht = listing.get("hostTrust") or {}
    if isinstance(ht, dict) and ht.get("trustLevel") == "use_caution":
        composite -= USE_CAUTION_REVIEW_PENALTY
    return _clamp(composite, 0.0, 100.0)


def _amenities_count(listing: dict[str, Any]) -> int:
    n = listing.get("nearbyAmenities") or {}
    keys = ("grocery", "bars", "museums", "parks", "gyms")
    return sum(len(n.get(k) or []) if isinstance(n.get(k), list) else 0 for k in keys) + len(
        listing.get("propertyAmenities") or []
    )


def _score_amenities(listing: dict[str, Any]) -> float:
    c = _amenities_count(listing)
    return _clamp((c / 45.0) * 100.0, 0.0, 100.0)


def _score_parking_from_parking(parking: dict[str, Any]) -> float:
    if not parking.get("available") or parking.get("type") == "none":
        return 18.0
    spaces = int(parking.get("spaces") or 0)
    cost = float(parking.get("cost") or 0)
    if parking.get("included"):
        return _clamp(78.0 + min(spaces, 3) * 7.0, 0.0, 100.0)
    cost_penalty = _clamp(cost / 8.0, 0.0, 24.0)
    return _clamp(48.0 + min(spaces, 2) * 6.0 - cost_penalty, 0.0, 100.0)


def _score_parking(listing: dict[str, Any]) -> float:
    return _score_parking_from_parking(listing.get("parking") or {})


def _score_walkability(listing: dict[str, Any]) -> float:
    w = listing.get("walkability") or {}
    parts = [float(w.get(k)) for k in ("walkScore", "transitScore", "bikeScore") if math.isfinite(float(w.get(k) or 0))]
    if not parts:
        return 50.0
    return _clamp(sum(parts) / len(parts), 0.0, 100.0)


def calculate_scores(listing: dict[str, Any]) -> dict[str, Any]:
    w = config.SCORING_WEIGHTS
    drive = _score_commute_driving(listing)
    transit = _score_commute_transit(listing)
    cost = _score_cost(listing)
    safety = _score_safety(listing)
    reviews = _score_reviews(listing)
    amenities = _score_amenities(listing)
    parking = _score_parking(listing)
    walk = _score_walkability(listing)
    overall = (
        w["commute_driving"] * drive
        + w["commute_transit"] * transit
        + w["cost"] * cost
        + w["safety"] * safety
        + w["reviews"] * reviews
        + w["amenities"] * amenities
        + w["parking"] * parking
        + w["walkability"] * walk
    )
    return {
        "overall": round(_clamp(overall, 0.0, 100.0), 1),
        "commute": round(drive, 1),
        "cost": round(cost, 1),
        "amenities": round(amenities, 1),
        "safety": round(safety, 1),
        "reviews": round(reviews, 1),
        "transit": round(transit, 1),
    }


def _format_address_string(addr: Any) -> str:
    if isinstance(addr, dict):
        parts = [addr.get("street"), addr.get("city"), addr.get("state"), addr.get("zip")]
        return ", ".join(str(p) for p in parts if p)
    return str(addr or "").strip()


def _zip_from_listing(listing: dict[str, Any]) -> str:
    addr = listing.get("address")
    if isinstance(addr, dict):
        z = addr.get("zip")
        if z:
            m = re.search(r"\d{5}", str(z))
            return m.group(0) if m else ""
    m = re.search(r"\b(\d{5})\b", _format_address_string(addr))
    return m.group(1) if m else ""


def _geocode_if_needed(listing: dict[str, Any], client: googlemaps.Client | None) -> dict[str, float]:
    coords = listing.get("coordinates")
    if isinstance(coords, dict) and coords.get("lat") is not None and coords.get("lng") is not None:
        try:
            return {"lat": float(coords["lat"]), "lng": float(coords["lng"])}
        except (TypeError, ValueError):
            pass
    addr = _format_address_string(listing.get("address"))
    if not client or not addr:
        return {"lat": 0.0, "lng": 0.0}
    try:
        geo = client.geocode(addr)
        if geo and geo[0].get("geometry", {}).get("location"):
            loc = geo[0]["geometry"]["location"]
            return {"lat": float(loc["lat"]), "lng": float(loc["lng"])}
    except Exception:
        pass
    return {"lat": 0.0, "lng": 0.0}


def _normalize_address_dict(listing: dict[str, Any]) -> dict[str, str]:
    addr = listing.get("address")
    if isinstance(addr, dict):
        return {
            "street": str(addr.get("street") or ""),
            "city": str(addr.get("city") or ""),
            "state": str(addr.get("state") or ""),
            "zip": str(addr.get("zip") or ""),
        }
    s = str(addr or "")
    z = _zip_from_listing(listing)
    return {"street": s, "city": "", "state": "", "zip": z}


def _normalize_listing_for_scoring(raw: dict[str, Any]) -> dict[str, Any]:
    out = deepcopy(raw)
    client = _gmaps_client()
    coords = _geocode_if_needed(out, client)
    out["coordinates"] = coords

    addr_dict = _normalize_address_dict(out)
    out["address"] = addr_dict

    price = out.get("price") or {}
    amount = float(price.get("amount") or 0)
    period = str(price.get("period") or "month")
    if period == "night":
        rent = amount * 30.0
    elif period == "week":
        rent = amount * (52.0 / 12.0)
    else:
        rent = amount

    out.setdefault(
        "costBreakdown",
        {
            "rent": round(rent, 2),
            "utilities": 120.0,
            "parking": float((out.get("parking") or {}).get("cost") or 0),
            "petRent": 0.0,
            "securityDeposit": 0.0,
            "applicationFee": 0.0,
        },
    )

    out.setdefault(
        "parking",
        {
            "available": True,
            "type": "unknown",
            "included": True,
            "spaces": 1,
            "cost": 0.0,
        },
    )

    out.setdefault("propertyAmenities", out.get("amenities") if isinstance(out.get("amenities"), list) else [])
    out.setdefault("images", out.get("images") or [])
    out.setdefault("description", str(out.get("description") or out.get("title") or ""))
    out.setdefault("beds", float(out.get("beds") or 0))
    out.setdefault("baths", float(out.get("baths") or 0))
    out.setdefault("sqft", out.get("sqft"))
    out.setdefault("pets", {"mentioned": False, "allowed": None, "restrictions": "", "deposit": 0.0, "monthlyRent": 0.0})
    out.setdefault("lease", {"minMonths": None, "availableDate": None})

    rs = out.get("reviewSummary") or {}
    if "reviews" not in out or not isinstance(out["reviews"], dict):
        excerpts = rs.get("recentExcerpts") or []
        cats = rs.get("categoryBreakdown") or []
        breakdown: dict[str, float] | None
        if isinstance(cats, list) and cats:
            breakdown = {}
            for item in cats:
                if isinstance(item, dict) and item.get("label"):
                    try:
                        breakdown[str(item["label"]).lower()] = float(item.get("score") or 0)
                    except (TypeError, ValueError):
                        continue
            if not breakdown:
                breakdown = None
        else:
            breakdown = None
        out["reviews"] = {
            "overallRating": float(rs.get("overallRating") or 0),
            "totalReviews": int(rs.get("totalReviews") or 0),
            "breakdown": breakdown,
            "recentExcerpts": excerpts if isinstance(excerpts, list) else [],
            "sentiment": {"positive": 0, "neutral": 0, "negative": 0},
            "googleMapsRating": None,
            "googleMapsReviewCount": 0,
        }

    host = out.get("host") or {}
    if out.get("hostTrust") is None and any(host.values()):
        out["hostTrust"] = {
            "platform": out.get("source") or "other",
            "hostName": str(host.get("name") or ""),
            "memberSince": str(host.get("memberSince") or ""),
            "isSuperhost": bool(host.get("isSuperhost")),
            "identityVerified": bool(host.get("identityVerified")),
            "totalHostReviews": int(host.get("totalReviews") or 0),
            "responseRate": float(host.get("responseRate") or 0),
            "responseTime": "",
            "fraudFlags": [],
            "trustLevel": "new_verified",
        }

    out.setdefault("nearbyAmenities", {k: [] for k in config.AMENITY_TYPE_MAP})
    out.setdefault(
        "commute",
        {
            "driving": {"toWork": [], "fromWork": []},
            "transit": {k: [] for k in config.TRANSIT_DESTINATIONS},
        },
    )
    out.setdefault("walkability", {"walkScore": 0, "transitScore": 0, "bikeScore": 0})
    out.setdefault(
        "safety",
        {
            "crimeGrade": "C",
            "crimeGradeSource": "default",
            "areaVibesLivability": 50,
            "recentCrimes": [],
            "crimeCounts90d": {
                "theft": 0,
                "burglary": 0,
                "assault": 0,
                "vehicleCrime": 0,
                "vandalism": 0,
            },
            "crimeTrend": {"direction": "stable", "percentChange": 0.0},
            "sexOffendersWithin1mi": 0,
            "overallRisk": "moderate",
        },
    )
    return out


def enrich_listing(raw_listing: dict[str, Any]) -> dict[str, Any]:
    listing = _normalize_listing_for_scoring(raw_listing)
    coords = listing["coordinates"]
    addr_dict = listing["address"]
    addr_str = _format_address_string(addr_dict)
    zip_code = _zip_from_listing(listing)

    safe_coords = coords
    if not coords.get("lat") and not coords.get("lng"):
        safe_coords = {"lat": 39.0, "lng": -76.7}

    listing["commute"] = {"driving": enrich_commute_driving(safe_coords), "transit": enrich_commute_transit(safe_coords)}
    listing["nearbyAmenities"] = enrich_nearby_amenities(safe_coords)
    listing["walkability"] = enrich_walkscore(addr_dict, safe_coords)
    listing["safety"] = enrich_safety(safe_coords, zip_code)

    g_rev = enrich_reviews_google(safe_coords, addr_str)
    rev = listing.setdefault("reviews", {})
    if g_rev.get("googleMapsRating") is not None:
        rev["googleMapsRating"] = g_rev["googleMapsRating"]
    rev["googleMapsReviewCount"] = int(g_rev.get("googleMapsReviewCount") or 0)
    existing = rev.setdefault("recentExcerpts", [])
    seen = {(str(e.get("author")), str(e.get("text"))[:160]) for e in existing if isinstance(e, dict)}
    for ex in g_rev.get("googleReviewExcerpts") or []:
        if not isinstance(ex, dict):
            continue
        key = (str(ex.get("author")), str(ex.get("text"))[:160])
        if key not in seen:
            seen.add(key)
            existing.append(ex)

    listing["score"] = calculate_scores(listing)
    listing["enrichedAt"] = datetime.now(timezone.utc).isoformat()
    return listing


def _print_enrich_summary(listing: dict[str, Any]) -> None:
    sc = listing.get("score") or {}
    print("Enriched listing:", listing.get("id"))
    print("  overall score:", sc.get("overall"))
    print("  commute (drive):", sc.get("commute"), " transit:", sc.get("transit"))
    print("  walk / transit / bike:", listing.get("walkability"))
    print("  safety risk:", (listing.get("safety") or {}).get("overallRisk"))
    print("  google maps:", (listing.get("reviews") or {}).get("googleMapsRating"), "reviews count:", (listing.get("reviews") or {}).get("googleMapsReviewCount"))


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Enrich a listing JSON file in place.")
    p.add_argument("path", type=Path, help="Path to listing.json")
    args = p.parse_args(argv)
    path = args.path.expanduser().resolve()
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"Failed to read JSON: {exc}", file=sys.stderr)
        return 1
    enriched = enrich_listing(raw)
    path.write_text(json.dumps(enriched, indent=2, default=str), encoding="utf-8")
    _print_enrich_summary(enriched)
    print("  wrote:", path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
