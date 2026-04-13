import argparse
import asyncio
import hashlib
import json
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

_SCRIPTS_DIR = Path(__file__).resolve().parent
if str(_SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS_DIR))

from playwright.async_api import async_playwright  # noqa: E402

import config  # noqa: E402
from parsers.airbnb import parse_airbnb  # noqa: E402
from parsers.generic import parse_generic  # noqa: E402
from parsers.zillow import parse_zillow  # noqa: E402

RAW_TEMPLATE: dict = {
    "source": None,
    "title": None,
    "price": {"amount": None, "currency": "USD", "period": "unknown"},
    "address": None,
    "description": None,
    "images": [],
    "beds": None,
    "baths": None,
    "sqft": None,
    "amenities": [],
    "parking": None,
    "petPolicy": None,
    "leaseTerms": None,
    "host": {
        "name": None,
        "memberSince": None,
        "isSuperhost": None,
        "identityVerified": None,
        "responseRate": None,
        "totalReviews": None,
    },
    "reviewSummary": {
        "overallRating": None,
        "totalReviews": None,
        "categoryBreakdown": [],
        "recentExcerpts": [],
    },
}


def _normalize_url(url: str) -> str:
    u = url.strip()
    if not u:
        return u
    p = urlparse(u)
    if p.scheme and p.netloc:
        return u
    if u.startswith("//"):
        return "https:" + u
    if not p.scheme:
        return "https://" + u
    return u


def detect_platform(url: str) -> str:
    host = urlparse(url).netloc.lower()
    if "airbnb." in host:
        return "airbnb"
    if "zillow." in host:
        return "zillow"
    return "generic"


def listing_source_slug(platform: str) -> str:
    return "other" if platform == "generic" else platform


def listing_id(source_slug: str, url: str) -> str:
    h = hashlib.sha256(url.strip().encode()).hexdigest()[:12]
    return f"{source_slug}_{h}"


def _merge_template(parsed: dict) -> dict:
    out = json.loads(json.dumps(RAW_TEMPLATE))
    for k, v in parsed.items():
        if k in out and isinstance(out[k], dict) and isinstance(v, dict):
            out[k].update(v)
        else:
            out[k] = v
    return out


def _update_index(filename: str) -> None:
    index_path = config.RAW_LISTINGS_DIR / "index.json"
    entries: list[str] = []
    if index_path.exists():
        try:
            entries = json.loads(index_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            entries = []
    if not isinstance(entries, list):
        entries = []
    if filename not in entries:
        entries.append(filename)
        entries.sort()
    index_path.write_text(json.dumps(entries, indent=2), encoding="utf-8")


def _print_summary(data: dict, out_path: Path | None = None) -> None:
    price = data.get("price") or {}
    print("Listing:", data.get("id"))
    print("  source:", data.get("source"))
    print("  title:", (data.get("title") or "")[:80])
    print("  price:", price.get("amount"), price.get("currency"), price.get("period"))
    print("  address:", (str(data.get("address") or ""))[:120])
    print("  beds/baths/sqft:", data.get("beds"), data.get("baths"), data.get("sqft"))
    print("  images:", len(data.get("images") or []))
    print("  amenities:", len(data.get("amenities") or []))
    desc = data.get("description") or ""
    print("  description chars:", len(desc))
    host = data.get("host") or {}
    if any(v is not None for v in host.values()):
        print("  host:", {k: v for k, v in host.items() if v is not None})
    rs = data.get("reviewSummary") or {}
    excerpts = rs.get("recentExcerpts") or []
    ex_n = len(excerpts)
    if rs.get("overallRating") is not None or rs.get("categoryBreakdown") or ex_n:
        print(
            "  reviews:",
            rs.get("overallRating"),
            "total:",
            rs.get("totalReviews"),
            "categories:",
            len(rs.get("categoryBreakdown") or []),
            "excerpts:",
            ex_n,
        )
    if out_path is not None:
        print("  saved:", out_path)


async def scrape_listing(url: str) -> dict:
    url = _normalize_url(url)
    if not url or not urlparse(url).netloc:
        raise ValueError("Invalid or empty listing URL")
    platform = detect_platform(url)
    source_slug = listing_source_slug(platform)
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        try:
            context = await browser.new_context(
                user_agent=(
                    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
                ),
                locale="en-US",
            )
            try:
                page = await context.new_page()
                try:
                    await page.goto(url, wait_until="domcontentloaded", timeout=90_000)
                    try:
                        await page.wait_for_load_state("networkidle", timeout=45_000)
                    except Exception:
                        await page.wait_for_load_state("load", timeout=30_000)
                except Exception:
                    await page.goto(url, wait_until="commit", timeout=90_000)
                try:
                    await page.wait_for_load_state("load", timeout=30_000)
                except Exception:
                    pass
                await asyncio.sleep(2.0)

                if platform == "airbnb":
                    parsed = await parse_airbnb(page)
                elif platform == "zillow":
                    parsed = await parse_zillow(page)
                else:
                    parsed = await parse_generic(page)
            finally:
                await context.close()
        finally:
            await browser.close()

    merged = _merge_template(parsed)
    merged["source"] = source_slug
    lid = listing_id(source_slug, url)
    merged["id"] = lid
    merged["url"] = url
    merged["scrapedAt"] = datetime.now(timezone.utc).isoformat()

    config.RAW_LISTINGS_DIR.mkdir(parents=True, exist_ok=True)
    fname = f"{lid}.json"
    out_path = config.RAW_LISTINGS_DIR / fname
    out_path.write_text(json.dumps(merged, indent=2, default=str), encoding="utf-8")
    _update_index(fname)
    return merged


async def _async_main(url: str) -> int:
    try:
        data = await scrape_listing(url)
    except Exception as exc:
        print(f"Scrape failed: {exc}", file=sys.stderr)
        traceback.print_exc()
        return 1
    out_path = config.RAW_LISTINGS_DIR / f"{data['id']}.json"
    _print_summary(data, out_path)
    return 0


def main() -> None:
    p = argparse.ArgumentParser(description="Scrape a rental listing URL.")
    p.add_argument("url", help="Listing page URL")
    args = p.parse_args()
    raise SystemExit(asyncio.run(_async_main(args.url)))


if __name__ == "__main__":
    main()
