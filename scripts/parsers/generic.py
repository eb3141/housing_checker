import re
from typing import Any
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from parsers.airbnb import _all_meta_contents, _collect_jsonld, _infer_parking_pet, _meta, _walk_json

_PRICE_PATTERNS = [
    re.compile(r"\$\s*([\d,]+(?:\.\d{2})?)\s*/\s*mo(?:nth)?\b", re.I),
    re.compile(r"\$\s*([\d,]+(?:\.\d{2})?)\s*/\s*month\b", re.I),
    re.compile(r"\$\s*([\d,]+(?:\.\d{2})?)\s+per\s+month\b", re.I),
    re.compile(r"\$\s*([\d,]+(?:\.\d{2})?)\s*/\s*mon\b", re.I),
    re.compile(r"\$\s*([\d,]+(?:\.\d{2})?)\s*mo\b", re.I),
    re.compile(r"rent(?:al)?\s*[:]?\s*\$\s*([\d,]+(?:\.\d{2})?)", re.I),
    re.compile(r"\bUSD\s*[:]?\s*\$?\s*([\d,]+(?:\.\d{2})?)", re.I),
    re.compile(r"\$\s*([\d,]+(?:\.\d{2})?)\s*/\s*mo\.", re.I),
]

_AMENITY_HINTS = re.compile(
    r"\b(pool|gym|fitness|elevator|laundry|dishwasher|"
    r"hardwood|balcony|patio|central air|ac|heat|fireplace|"
    r"walk[- ]in closet|storage|doorman|concierge)\b",
    re.I,
)


def _extract_price(text: str) -> tuple[float | None, str]:
    for pat in _PRICE_PATTERNS:
        if m := pat.search(text):
            try:
                return float(m.group(1).replace(",", "")), "month"
            except ValueError:
                continue
    if m := re.search(r"\$\s*([\d,]+(?:\.\d{2})?)\s*/\s*n(?:ight)?", text, re.I):
        try:
            return float(m.group(1).replace(",", "")), "night"
        except ValueError:
            pass
    return None, "unknown"


def _address_from_ld(ld: list[dict[str, Any]]) -> str | None:
    for block in ld:
        addr = block.get("address")
        if isinstance(addr, dict):
            line = ", ".join(
                str(addr.get(k, ""))
                for k in ("streetAddress", "addressLocality", "addressRegion", "postalCode")
                if addr.get(k)
            ).strip(", ")
            if line:
                return line
        if isinstance(addr, str) and addr.strip():
            return addr.strip()
    return None


def _largest_text_block(soup: BeautifulSoup) -> str | None:
    candidates: list[tuple[int, str]] = []
    for tag in soup.find_all(["article", "main", "section", "div"]):
        t = tag.get_text(" ", strip=True)
        if len(t) > 200:
            candidates.append((len(t), t))
    if not candidates:
        return None
    candidates.sort(key=lambda x: x[0], reverse=True)
    return candidates[0][1][:8000]


def _amenities_from_text(description: str) -> list[str]:
    found: list[str] = []
    for m in _AMENITY_HINTS.finditer(description):
        chunk = m.group(0).strip()
        if chunk.lower() not in [x.lower() for x in found]:
            found.append(chunk)
    return found[:40]


def _full_address_from_meta(soup: BeautifulSoup) -> str | None:
    line1 = _meta(soup, property="og:street-address")
    locality = _meta(soup, property="og:locality")
    region = _meta(soup, property="og:region")
    postal = _meta(soup, property="og:postal-code") or _meta(soup, property="postal-code")
    parts = [p for p in (line1, locality, region, postal) if p]
    if parts:
        return ", ".join(parts)
    return None


def _parse_srcset(srcset: str | None, base_url: str) -> list[str]:
    if not srcset:
        return []
    urls: list[str] = []
    for part in srcset.split(","):
        p = part.strip().split()
        if not p:
            continue
        u = urljoin(base_url, p[0])
        if u.startswith("http") and u not in urls:
            urls.append(u)
    return urls


async def parse_generic(page) -> dict:
    html = await page.content()
    html_str = html.decode("utf-8", errors="replace") if isinstance(html, bytes) else str(html)
    soup = BeautifulSoup(html_str, "lxml")
    text_blob = soup.get_text("\n", strip=True)
    base_url = page.url

    ld = _collect_jsonld(soup)
    title = _meta(soup, property="og:title") or _meta(soup, name="title")
    description = _meta(soup, property="og:description") or _meta(soup, name="description") or None

    address = _full_address_from_meta(soup) or _address_from_ld(ld)
    if not description:
        description = _largest_text_block(soup)

    images: list[str] = []
    for u in _all_meta_contents(soup, "og:image"):
        if u not in images:
            images.append(u)

    def visit(node: dict[str, Any]) -> None:
        if "image" not in node:
            return
        im = node["image"]
        if isinstance(im, str) and im.startswith("http"):
            if im not in images:
                images.append(im)
        elif isinstance(im, list):
            for x in im:
                if isinstance(x, str) and x.startswith("http") and x not in images:
                    images.append(x)

    for block in ld:
        _walk_json(block, visit)

    for img in soup.find_all("img", src=True):
        src = urljoin(base_url, str(img["src"]))
        if src.startswith("http") and src not in images and not src.lower().endswith(".svg"):
            low = src.lower()
            if any(x in low for x in ("logo", "icon", "pixel", "tracking", "spacer")):
                continue
            images.append(src)
        for su in _parse_srcset(img.get("srcset"), base_url):
            if su not in images and not su.lower().endswith(".svg"):
                low = su.lower()
                if any(x in low for x in ("logo", "icon", "pixel", "tracking", "spacer")):
                    continue
                images.append(su)

    amount, period = _extract_price(text_blob)
    desc_for_policy = ((description or "") + "\n" + text_blob[:5000]).strip()
    parking, pet_policy = _infer_parking_pet(desc_for_policy or None)
    amenities = _amenities_from_text(desc_for_policy)

    beds = baths = None
    if m := re.search(r"(\d+(?:\.\d+)?)\s*(?:bd|bed|bedroom)\b", text_blob, re.I):
        try:
            beds = float(m.group(1))
        except ValueError:
            pass
    if m := re.search(r"(\d+(?:\.\d+)?)\s*(?:ba|bath|bathroom)\b", text_blob, re.I):
        try:
            baths = float(m.group(1))
        except ValueError:
            pass

    sqft = None
    if m := re.search(r"([\d,]+)\s*sq\.?\s*ft", text_blob, re.I):
        try:
            sqft = int(m.group(1).replace(",", ""))
        except ValueError:
            pass

    return {
        "source": "other",
        "title": title,
        "price": {"amount": amount, "currency": "USD", "period": period},
        "address": address,
        "description": description,
        "images": images[:50],
        "beds": beds,
        "baths": baths,
        "sqft": sqft,
        "amenities": amenities,
        "parking": parking,
        "petPolicy": pet_policy,
        "leaseTerms": None,
        "host": {},
        "reviewSummary": {},
    }
